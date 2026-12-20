// quiet time — cat nap: writes quiet-time/catnap-daily.js, the puzzles everyone shares each day
// (one per level per day, in order, starting again at the top when they run out). They are made
// ahead of time because a puzzle made on the spot could differ between two devices.
//   node scripts/catnap-daily.mjs [days, default 366]
//   node scripts/catnap-daily.mjs check     (checks every puzzle in the file again from scratch)
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
const require = createRequire(import.meta.url);
const E = require('../quiet-time/catnap-engine.js');
const FILE = new URL('../quiet-time/catnap-daily.js', import.meta.url);

if (!isMainThread) {
  parentPort.on('message', ({ level, k }) => {
    for (let t = 0; ; t++) {
      const { puzzle } = E.generate(level, `daily${k}.${t}`, { maxMs: 120000 });
      if (puzzle && !E.validate(puzzle).length) return parentPort.postMessage({ level, k, row: puzzle.regions + '.' + puzzle.solution.map(c => c.toString(36)).join('') });
    }
  });
} else if (process.argv[2] === 'check') {
  require('../quiet-time/catnap-daily.js');
  let bad = 0, n = 0;
  for (const level of E.LEVEL_ORDER) {
    const rows = globalThis.CatNapDaily.rows[level];
    if (new Set(rows).size !== rows.length) { bad++; console.log(level, 'repeats a puzzle'); }
    rows.forEach((_, i) => { n++; const p = globalThis.CatNapDaily.at(level, i), why = E.validate(p); if (why.length) { bad++; console.log(level, i, why); } });
  }
  console.log(n, 'puzzles checked,', bad, 'problems');
  process.exitCode = bad ? 1 : 0;
} else {
  const DAYS = +(process.argv[2] || 366), rows = {}, queue = [];
  for (const level of [...E.LEVEL_ORDER].reverse()) { rows[level] = []; for (let k = 0; k < DAYS; k++) queue.push({ level, k }); }
  const total = queue.length; let done = 0;
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 1) }, () => new Promise(resolve => {
    const w = new Worker(new URL(import.meta.url));
    const next = () => { const job = queue.shift(); if (job) w.postMessage(job); else { w.terminate(); resolve(); } };
    w.on('message', ({ level, k, row }) => { rows[level][k] = row; if (++done % 100 === 0) console.log(done, '/', total); next(); });
    next();
  })));
  const ordered = Object.fromEntries(E.LEVEL_ORDER.map(l => [l, rows[l]]));
  writeFileSync(FILE, `/* quiet time — cat nap: the shared daily puzzles, made and checked ahead of time
   (scripts/catnap-daily.mjs). Each row is the regions, a dot, then the answer's column per row.
   Don't reorder or remove rows: a day's puzzle is found by its place in the list. */
(function (root) {
  const rows = ${JSON.stringify(ordered).replace(/","/g, '",\n"')};
  const at = (level, i) => {
    const list = rows[level], k = ((i % list.length) + list.length) % list.length, [regions, sol] = list[k].split('.');
    return { v: 1, id: 'daily-' + level + '-' + k, level, n: sol.length, regions, solution: Array.from(sol, c => parseInt(c, 36)) };
  };
  root.CatNapDaily = { rows, at };
})(typeof self !== 'undefined' ? self : globalThis);
`);
  console.log('wrote', done, 'puzzles');
}
