// makes quiet-time/dominoes-seeds.js: extra tricky dominoes puzzles that are quick to make.
// Every puzzle is made on the player's device from its seed. Most extra tricky seeds take a while,
// so the shared ones (today's puzzle and rounds with friends) come from this list of quick ones.
//   node scripts/dominoes-seeds.mjs          make the list
//   node scripts/dominoes-seeds.mjs check    make every puzzle on it again and look it over
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const DIR = fileURLToPath(new URL('../quiet-time/', import.meta.url)), LEVEL = 'extra tricky', WANT = 500, QUICK = 100, THREADS = 6;
const require = createRequire(import.meta.url);
globalThis.self = globalThis;
for (const f of ['puzzles', 'solver', 'generator']) require(DIR + `dominoes-${f}.js`);

if (!isMainThread) {
  for (let seed = 1000 + workerData; ; seed += THREADS) {
    const t = performance.now(), p = DMGenerator.generate(LEVEL, seed);
    if (p && p.level === LEVEL && p.unique && performance.now() - t < QUICK) parentPort.postMessage(seed);
  }
} else if (process.argv[2] === 'check') {
  require(DIR + 'dominoes-seeds.js');
  let bad = 0, slowest = 0; const seen = new Set();
  for (const seed of DMSeeds) {
    const t = performance.now(), p = DMGenerator.generate(LEVEL, seed), again = DMGenerator.generate(LEVEL, seed);
    slowest = Math.max(slowest, (performance.now() - t) / 2);
    const same = JSON.stringify([p.regions, p.pieces]); seen.add(same);
    if (p.level !== LEVEL || !p.unique || same !== JSON.stringify([again.regions, again.pieces])) bad++;
  }
  console.log(`${DMSeeds.length} puzzles, ${seen.size} different, ${bad} problems, slowest ${Math.round(slowest)} ms`);
} else {
  const seeds = [];
  for (let i = 0; i < THREADS; i++) new Worker(fileURLToPath(import.meta.url), { workerData: i }).on('message', seed => {
    if (seeds.length < WANT) seeds.push(seed);
    if (seeds.length === WANT) {
      writeFileSync(DIR + 'dominoes-seeds.js', `/* quiet time — dominoes: seeds of extra tricky puzzles that are quick to make, for playing with\n   friends. Made by scripts/dominoes-seeds.mjs. The first 366 are the daily ones. */\n(typeof self !== 'undefined' ? self : globalThis).DMSeeds = [${seeds.join(',')}];\n`);
      process.exit();
    }
  });
}
