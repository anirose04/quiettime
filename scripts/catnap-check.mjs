// quiet time — cat nap: engine checks and a generation report.
//   node scripts/catnap-check.mjs            (default: 200 puzzles per level)
//   node scripts/catnap-check.mjs 500        (a bigger sample)
// Every accepted puzzle is re-checked from scratch: regions cover the board and are connected,
// the stored answer obeys the rules, an exhaustive search finds exactly one answer, the logical
// solver finishes it without guessing, and no logical step ever rules out a cell of the answer.
// Also checks that the same seed rebuilds the same puzzle, and that hints from part-way boards
// (including ones with mistakes) are always sound.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../quiet-time/catnap-engine.js');
const H = require('../quiet-time/catnap-hints.js');

const PER = +(process.argv[2] || 200);
let failures = 0;
const fail = (...m) => { failures++; console.log('  FAIL', ...m); };

function soundSteps(p) {
  const reg = E.decodeRegions(p.regions), geo = E.geometry(p.n, reg);
  const ans = new Set(p.solution.map((c, r) => r * p.n + c));
  const res = E.solveLogically(geo);
  const st = E.emptyState(geo);
  for (const s of res.steps) {
    if (s.place != null && !ans.has(s.place)) return 'placed a cat off the answer';
    for (const i of s.elim || []) if (ans.has(i)) return `${s.tech} ruled out an answer cell`;
    E.applyStep(st, s);
  }
  return null;
}

function hintChecks(p, rand) {
  const n = p.n, reg = E.decodeRegions(p.regions), geo = E.geometry(n, reg);
  const ans = p.solution.map((c, r) => r * n + c);
  // a board part-way through, built from true deductions plus some manual x marks that are right
  const res = E.solveLogically(geo);
  const cut = Math.floor(rand() * res.steps.length);
  const cats = new Set(), marks = new Set();
  for (const s of res.steps.slice(0, cut)) { if (s.place != null) cats.add(s.place); else for (const i of s.elim) if (rand() < .7) marks.add(i); }
  const board = { cats: [...cats], marks: [...marks] };
  let h = H.hint(p, board, { auto: rand() < .5 });
  if (!h || h.kind === 'problem') return 'a sound board got no usable hint: ' + JSON.stringify(h);
  if (h.place != null && !ans.includes(h.place)) return 'hint placed a wrong cat';
  if ((h.elim || []).some(i => ans.includes(i))) return 'hint ruled out an answer cell';
  // the same board with one mistake must be explained, not hinted over
  const wrong = { cats: [...cats], marks: [...marks, ans[Math.floor(rand() * n)]].filter(i => !cats.has(i)) };
  if (wrong.marks.length > marks.size) {
    h = H.hint(p, wrong, { auto: false });
    if (!h || h.kind !== 'problem') return 'a wrong x mark was not pointed out';
  }
  return null;
}

const report = {};
for (const level of E.LEVEL_ORDER) {
  const t = [], hardest = {}, techs = {}, sizes = {}, regionSizes = [];
  let attempts = 0, notUnique = 0, notLogical = 0, wrongLevel = 0, tooPlain = 0, gaveUp = 0, singles = 0;
  const rand = E.rngFrom('check-hints-' + level);
  for (let k = 0; k < PER; k++) {
    const seed = `check-${level}-${k}`;
    const { puzzle: p, stats } = E.generate(level, seed);
    attempts += stats.attempts; notUnique += stats.notUnique; notLogical += stats.notLogical; wrongLevel += stats.wrongLevel; tooPlain += stats.tooPlain;
    if (!p) { gaveUp++; continue; }
    t.push(stats.ms);
    const problems = E.validate(p);
    if (problems.length) fail(level, seed, problems.join('; '));
    const bad = soundSteps(p); if (bad) fail(level, seed, bad);
    const hb = hintChecks(p, rand); if (hb) fail(level, seed, hb);
    if (k < 10) { const again = E.generate(level, seed).puzzle; if (!again || again.regions !== p.regions) fail(level, seed, 'seed did not rebuild the same puzzle'); }
    hardest[p.grade.hardest] = (hardest[p.grade.hardest] || 0) + 1;
    for (const [k2, v] of Object.entries(p.grade.counts)) techs[k2] = (techs[k2] || 0) + v;
    sizes[p.n] = (sizes[p.n] || 0) + 1;
    const rs = new Array(p.n).fill(0); for (const ch of p.regions) rs[parseInt(ch, 36)]++;
    regionSizes.push(...rs); singles += rs.filter(x => x === 1).length;
  }
  t.sort((a, b) => a - b);
  const q = f => t.length ? t[Math.min(t.length - 1, Math.floor(f * t.length))] : NaN;
  report[level] = {
    made: t.length, gaveUp, boardsTried: attempts,
    acceptRate: (t.length / attempts * 100).toFixed(2) + '%',
    rejected: { notUnique, tooPlain, notLogical, wrongLevel },
    ms: { median: q(.5), p90: q(.9), max: t.at(-1) },
    sizes, hardestTechnique: hardest,
    stepsPerPuzzle: Object.fromEntries(Object.entries(techs).map(([k2, v]) => [k2, +(v / t.length).toFixed(1)])),
    regionSize: { min: Math.min(...regionSizes), max: Math.max(...regionSizes), singleCellRegionsPerPuzzle: +(singles / t.length).toFixed(2) }
  };
  console.log(level, JSON.stringify(report[level], null, 1));
}
console.log(failures ? `\n${failures} failure(s)` : '\nall checks passed');
process.exit(failures ? 1 : 0);
