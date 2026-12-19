/* A reel is considered complete only when each expected position occurs exactly once. */
const Frameproof = (() => {
  'use strict';
  const TC = typeof module === 'undefined' ? Timecode : require('./timecode.js');
  const limits = Object.freeze({chars: 524288, rows: 5000, width: 128, lines: 10001});

  function read(text) {
    if (typeof text !== 'string' || text.length > limits.chars)
      throw new Error('Use plain text up to 524,288 characters.');
    const lines = text.split(/\r\n|\n/);
    if (text.endsWith('\n')) lines.pop(); // The final terminator does not start another row.
    if (lines.length > limits.lines) throw new Error('Too many physical lines (maximum 10,001).');
    const clips = [], ids = new Set();
    let clock, expected;
    for (let i = 0; i < lines.length; i++) {
      const row = lines[i];
      try {
        if (row.length > limits.width || /[^\t\x20-\x7E]/.test(row))
          throw new Error('Use printable ASCII and tabs, up to 128 characters per line.');
        if (!row.trim()) continue;
        const cells = row.trim().split(/[ \t]+/);
        if (!clock) {
          if (cells.length !== 4 || cells[0] !== '@')
            throw new Error('Start with @ RATE IN OUT to define the expected reel.');
          clock = TC.clock(cells[1]);
        } else {
          if (clips.length === limits.rows) throw new Error('Use at most 5,000 clips.');
          if (cells.length !== 3 || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,31}$/.test(cells[0]))
            throw new Error('Use ID IN OUT. Start IDs with a letter or digit. Maximum 32 letters, digits, dots, dashes or underscores.');
          if (ids.has(cells[0])) throw new Error('Repeated clip ID. Give each row its own name.');
        }
        const start = clock.parse(cells.at(-2)), end = clock.parse(cells.at(-1));
        if (start >= end)
          throw new Error('OUT must be after IN. For a midnight crossing, prefix the next day with +1/.');
        if (!expected) expected = {start, end};
        else {
          ids.add(cells[0]);
          clips.push({id: cells[0], start, end, line: i + 1});
        }
      } catch (e) {
        throw new Error('Line ' + (i + 1) + '. ' + e.message);
      }
    }
    if (!expected) throw new Error('Add a reel header and at least one clip.');
    if (!clips.length) throw new Error('Add at least one clip below the header.');
    return {clock, expected, clips};
  }

  function audit(text) {
    const {clock, expected, clips} = read(text);
    const events = new Map();
    function add(frame, change) { events.set(frame, (events.get(frame) || 0) + change); }
    add(expected.start, 0);
    add(expected.end, 0);
    let supplied = 0;
    for (const clip of clips) {
      add(clip.start, 1);
      add(clip.end, -1);
      supplied += clip.end - clip.start;
    }
    const edges = Array.from(events.keys()).sort((a,b) => a - b);
    const spans = [];
    let missing = 0, repeated = 0, outside = 0, depth = 0;
    for (let i = 0; i < edges.length - 1; i++) {
      const start = edges[i], end = edges[i + 1], size = end - start;
      depth += events.get(start);
      const inside = start >= expected.start && start < expected.end;
      let kind;
      if (!inside) {
        if (!depth) continue;
        kind = 'outside';
        outside += size * depth;
      } else if (depth === 0) {
        kind = 'missing';
        missing += size;
      } else if (depth > 1) {
        kind = 'repeated';
        repeated += size * (depth - 1);
      } else kind = 'clean';
      // Do not store active sets at every edge. Nested clips would require quadratic space.
      spans.push({start, end, size, kind, depth});
    }
    const target = expected.end - expected.start;
    if (supplied !== target - missing + repeated + outside) throw new Error('Coverage check failed.');
    return {rate:clock.rate, expected, clips, spans, target, supplied, missing, repeated, outside,
            pass: !missing && !repeated && !outside};
  }

  // Evidence for one interval. Every contributing row covers the entire span.
  function witness(result, index) {
    if (!Number.isInteger(index) || index < 0 || index >= result.spans.length)
      throw new Error('Choose an interval from the report.');
    const {start,end} = result.spans[index];
    return result.clips.filter(c => c.start <= start && c.end >= end);
  }
  return Object.freeze({audit, witness, limits, rates: TC.rates});
})();
if (typeof module !== 'undefined') module.exports = Frameproof;
