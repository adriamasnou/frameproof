/* Timecodes are labels for integer frame positions. No floating-point FPS. */
const Timecode = (() => {
  'use strict';
  const formats = Object.freeze({
    '23.976': [24, 0, 24000, 1001],
    '24': [24, 0, 24, 1],
    '25': [25, 0, 25, 1],
    '29.97ndf': [30, 0, 30000, 1001],
    '29.97df': [30, 2, 30000, 1001],
    '30': [30, 0, 30, 1],
    '50': [50, 0, 50, 1],
    '59.94ndf': [60, 0, 60000, 1001],
    '59.94df': [60, 4, 60000, 1001],
    '60': [60, 0, 60, 1]
  });
  const digits = n => String(n).padStart(2, '0');
  function clock(rate) {
    if (typeof rate !== 'string' || !Object.hasOwn(formats, rate))
      throw new Error('Use an exact rate from the format list, including df or ndf where needed.');
    const [base, drop, numerator, denominator] = formats[rate];
    const sep = drop ? ';' : ':';
    const ordinary = 60 * base;
    const short = ordinary - drop;
    const block = ordinary + 9 * short;
    const day = block * 144;

    function parse(label) {
      const match = typeof label === 'string' && label.length <= 14 &&
        /^(\+1\/)?(\d\d):(\d\d):(\d\d)([:;])(\d\d)$/.exec(label);
      if (!match) throw new Error('Use HH:MM:SS' + sep + 'FF, optionally prefixed with +1/ for tomorrow.');
      const [, tomorrow, hh, mm, ss, delimiter, ff] = match;
      if (delimiter !== sep) throw new Error('For ' + rate + ' use ' + sep + ' before the frame number.');
      const h = +hh, m = +mm, s = +ss, f = +ff;
      if (h >= 24 || m >= 60 || s >= 60 || f >= base)
        throw new Error('Out of range. Hours 00–23, minutes and seconds 00–59, frames 00–' + digits(base - 1) + '.');
      if (m % 10 && s === 0 && f < drop)
        throw new Error('Skipped label. The first valid frame here is ' + label.slice(0, -2) + digits(drop) + '.');
      const minutes = 60 * h + m;
      return (tomorrow ? day : 0) + (minutes * 60 + s) * base + f
        - drop * (minutes - Math.floor(minutes / 10));
    }

    function format(frame) {
      if (!Number.isSafeInteger(frame) || frame < 0 || frame >= day * 2)
        throw new Error('Frame outside the two-day label window.');
      const offset = frame % day;
      const tens = Math.floor(offset / block);
      const rem = offset % block;
      // The first minute of each block keeps all labels. The other nine are shorter.
      const minute = rem < ordinary ? 0 : 1 + Math.floor((rem - ordinary) / short);
      const within = minute === 0 ? rem : (rem - ordinary) % short + drop;
      const minutes = tens * 10 + minute;
      return (frame >= day ? '+1/' : '') + digits(Math.floor(minutes / 60)) + ':' +
        digits(minutes % 60) + ':' + digits(Math.floor(within / base)) + sep + digits(within % base);
    }

    function seconds(frames) {
      if (!Number.isSafeInteger(frames) || frames < 0) throw new Error('Expected a non-negative frame count.');
      // Integer via BigInt to preserve milliseconds even on long, heavily overlapping lists.
      const ms = (BigInt(frames) * BigInt(denominator) * 1000n + BigInt(numerator / 2 | 0)) / BigInt(numerator);
      return String(ms / 1000n) + '.' + String(ms % 1000n).padStart(3, '0');
    }
    return Object.freeze({rate, day, parse, format, seconds});
  }
  return Object.freeze({clock, rates: Object.freeze(Object.keys(formats))});
})();
if (typeof module !== 'undefined') module.exports = Timecode;
