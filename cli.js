'use strict';
const {audit, limits} = require('./audit.js');
const {clock} = require('./timecode.js');

async function main() {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== '--json'))
    throw new Error('Usage: node cli.js [--json] < reel.txt');
  let text = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) {
    if (text.length + chunk.length > limits.chars) throw new Error('Input exceeds 524,288 characters.');
    text += chunk;
  }
  const r = audit(text), c = clock(r.rate);
  if (args[0] === '--json') console.log(JSON.stringify(r));
  else {
    console.log(r.pass ? 'PASS' : 'CHECK', r.rate, '| expected', r.target, '| supplied', r.supplied);
    console.log('Missing', r.missing, '| repeated', r.repeated, '| outside', r.outside);
    for (const span of r.spans) if (span.kind !== 'clean')
      console.log(span.kind, c.format(span.start), 'to', c.format(span.end), 'exclusive | depth', span.depth);
  }
  process.exitCode = r.pass ? 0 : 1;
}
main().catch(e => { console.error(e.message); process.exitCode = 2; });
