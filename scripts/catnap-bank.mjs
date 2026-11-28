// quiet time — cat nap: writes quiet-time/catnap-bank.js, a few puzzles per level made and fully
// checked ahead of time. The page only uses them if making a new puzzle fails or takes too long.
//   node scripts/catnap-bank.mjs [per-level, default 12]
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const E = require('../quiet-time/catnap-engine.js');
const PER = +(process.argv[2] || 12), bank = {};
for (const level of E.LEVEL_ORDER) {
  bank[level] = [];
  for (let k = 0; bank[level].length < PER; k++) {
    const { puzzle } = E.generate(level, `bank${k}`);
    if (!puzzle || E.validate(puzzle).length) continue;
    puzzle.id = 'b' + puzzle.id;
    bank[level].push(puzzle);
  }
}
const body = JSON.stringify(bank).replace(/\},\{/g, '},\n{');
writeFileSync(new URL('../quiet-time/catnap-bank.js', import.meta.url),
  `/* quiet time — cat nap: puzzles made and checked ahead of time (scripts/catnap-bank.mjs).\n   Used only when a new puzzle can't be made quickly on the device. */\n(function (root) { root.CatNapBank = ${body}; })(typeof self !== 'undefined' ? self : globalThis);\n`);
console.log('wrote', Object.values(bank).flat().length, 'puzzles');
