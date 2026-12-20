// quiet time — solitaire: writes quiet-time/solitaire-deals.js, deals that can certainly be won, for
// the shared daily game and for playing together. A solver that can see every card looks for a full
// winning game under each level's own rules; the moves it finds are then replayed by a separate,
// plainer copy of the page's rules, and only deals that end with every card home are kept.
//   node scripts/solitaire-deals.mjs [per level, default 366]
//   node scripts/solitaire-deals.mjs check     (solves and replays every deal in the file again)
import { createRequire } from 'node:module';
import { writeFileSync, existsSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
const require = createRequire(import.meta.url);
const FILE = new URL('../quiet-time/solitaire-deals.js', import.meta.url);
const LEVELS = {  // as SOL_LEVELS in app.js
  breezy: { draw: 1, passes: Infinity, anyEmpty: true },
  gentle: { draw: 1, passes: Infinity, anyEmpty: false },
  thoughtful: { draw: 3, passes: Infinity, anyEmpty: false },
  tricky: { draw: 3, passes: 3, anyEmpty: false },
  challenging: { draw: 3, passes: 1, anyEmpty: false }
};
const DEAL_SRC = `
  // a card is 0–51: suit (spades, hearts, clubs, diamonds) times 13, plus rank less one
  function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  // the eight ways to rename suits that keep which suits match in colour: each is a deal that looks
  // new and plays exactly the same, so it can be won too
  const SUITS = [[0, 1, 2, 3], [2, 1, 0, 3], [0, 3, 2, 1], [2, 3, 0, 1], [1, 0, 3, 2], [1, 2, 3, 0], [3, 0, 1, 2], [3, 2, 1, 0]];
  // the pack in order; dealt from the end, as a real pack is dealt from the top
  function pack(seed, variant = 0) {
    const rand = rng(seed), d = Array.from({ length: 52 }, (_, i) => i);
    for (let i = 51; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
    return d.map(c => SUITS[variant][Math.floor(c / 13)] * 13 + c % 13);
  }`;
const pack = new Function(DEAL_SRC + '\nreturn pack;')();

const suit = c => (c / 13) | 0, rank = c => c % 13, redOf = c => suit(c) & 1;
function deal(order) {
  const d = order.slice(), cols = [], down = [];
  for (let i = 0; i < 7; i++) { cols.push([]); for (let j = 0; j <= i; j++) cols[i].push(d.pop()); down.push(i); }
  return { cols, down, stock: d, waste: [], found: [0, 0, 0, 0], pass: 1 };
}

// ---------------------------------------------------------------- the solver
function solve(order, L, limit, rand) {
  const seen = new Set(); let nodes = 0;
  const key = s => s.found.join() + '|' + s.cols.map((c, i) => String.fromCharCode(...c.map(x => x + 48)) + s.down[i]).sort().join('/') + '|' + String.fromCharCode(...s.waste.map(x => x + 48)) + '/' + String.fromCharCode(...s.stock.map(x => x + 48)) + (L.passes < Infinity ? s.pass : '');
  const copy = s => ({ cols: s.cols.map(c => c.slice()), down: s.down.slice(), stock: s.stock.slice(), waste: s.waste.slice(), found: s.found.slice(), pass: s.pass });
  const home = (s, c) => s.found[suit(c)] === rank(c);
  // safe to send home at once: nothing still in play could need to sit on it
  const safe = (s, c) => { const r = rank(c), o = redOf(c) ? [0, 2] : [1, 3]; return r <= 1 || o.every(k => s.found[k] >= r); };
  const fits = (s, c, t) => { const col = s.cols[t]; if (!col.length) return L.anyEmpty || rank(c) === 12; const d = col[col.length - 1]; return rank(d) === rank(c) + 1 && redOf(d) !== redOf(c); };
  const take = (s, i, k) => { const run = s.cols[i].splice(k); if (s.cols[i].length && s.down[i] >= s.cols[i].length) s.down[i] = s.cols[i].length - 1; return run; };
  function click(s) {  // one press of the stock
    if (s.stock.length) for (let k = 0; k < L.draw && s.stock.length; k++) s.waste.push(s.stock.pop());
    else if (s.waste.length && s.pass < L.passes) { s.stock = s.waste.reverse(); s.waste = []; s.pass++; }
    else return false;
    return true;
  }
  function moves(s) {
    const out = [], cols = s.cols;
    for (let i = 0; i < 7; i++) {
      const c = cols[i][cols[i].length - 1];
      if (c !== undefined && home(s, c)) { const m = { p: safe(s, c) ? 1000 : s.down[i] === cols[i].length - 1 && s.down[i] ? 85 : 55, ops: [['t' + i, cols[i].length - 1, 'f']] }; if (m.p === 1000) return [m]; out.push(m); }
    }
    const firstEmpty = cols.findIndex(c => !c.length);
    for (let i = 0; i < 7; i++) {
      const col = cols[i], d = s.down[i];
      for (let k = d; k < col.length; k++) for (let t = 0; t < 7; t++) {
        if (t === i || (!cols[t].length && t !== firstEmpty) || !fits(s, col[k], t)) continue;
        if (k === 0 && !cols[t].length) continue;  // an empty column for an empty column
        if (k > d && !(home(s, col[k - 1]) || (L.anyEmpty && cols[t].length))) continue;  // splitting a run only helps to free the card under it
        out.push({ p: k === d && d > 0 ? 80 + d : k === 0 ? 45 : 25, ops: [['t' + i, k, 't' + t]] });
      }
    }
    // every waste card that can be reached by pressing the stock, up to once round
    const w = { stock: s.stock.slice(), waste: s.waste.slice(), pass: s.pass }, total = w.stock.length + w.waste.length;
    const tops = new Set(); let turned = false;
    for (let presses = 0; presses <= 2 * total + 2; presses++) {
      const c = w.waste[w.waste.length - 1];
      if (c !== undefined && !(tops.has(c) && L.passes === Infinity)) {
        tops.add(c);
        const late = L.passes < Infinity ? (w.pass - s.pass) * 30 + presses : presses / 4;
        if (home(s, c)) out.push({ p: (safe(s, c) ? 90 : 60) - late, ops: [['draw', presses], ['waste', 0, 'f']] });
        for (let t = 0; t < 7; t++) if ((cols[t].length || t === firstEmpty) && fits(s, c, t)) out.push({ p: (cols[t].length ? 50 : 40) - late, ops: [['draw', presses], ['waste', 0, 't' + t]] });
      }
      const again = !w.stock.length; if (again && turned) break;
      if (!click(w)) break;
      if (again) turned = true;
    }
    for (const m of out) m.p += rand() * 12;
    return out.sort((a, b) => b.p - a.p);
  }
  function apply(s, ops) {
    for (const [a, k, to] of ops) {
      if (a === 'draw') { for (let n = 0; n < k; n++) click(s); continue; }
      const run = a === 'waste' ? [s.waste.pop()] : take(s, +a[1], k);
      if (to === 'f') s.found[suit(run[0])]++; else s.cols[+to[1]].push(...run);
    }
  }
  const stack = [{ s: deal(order), list: null, i: 0, ops: null }];
  while (stack.length) {
    const top = stack[stack.length - 1];
    if (!top.list) {
      if (top.s.found.every(f => f === 13)) return stack.flatMap(x => x.ops || []);
      if (++nodes > limit) return null;
      top.list = moves(top.s);
    }
    if (top.i >= top.list.length) { stack.pop(); continue; }
    const m = top.list[top.i++], n = copy(top.s);
    apply(n, m.ops);
    const k = key(n); if (seen.has(k)) continue; seen.add(k);
    stack.push({ s: n, list: null, i: 0, ops: m.ops });
  }
  return null;
}

// ---------------------------------------------------------------- the replay: the page's rules, card by card
function replay(order, L, ops) {
  const d = order.map(c => ({ suit: suit(c), rank: rank(c) + 1, up: false })), cols = Array.from({ length: 7 }, () => []);
  for (let i = 0; i < 7; i++) for (let j = 0; j <= i; j++) { const c = d.pop(); c.up = j === i; cols[i].push(c); }
  let stock = d, waste = [], pass = 1; const found = [[], [], [], []];
  for (const [a, k, to] of ops) {
    if (a === 'draw') {
      for (let n = 0; n < k; n++) {
        if (stock.length) for (let q = 0; q < L.draw && stock.length; q++) { const c = stock.pop(); c.up = true; waste.push(c); }
        else { if (!waste.length || pass >= L.passes) return false; stock = waste.reverse(); waste = []; pass++; }
      }
      continue;
    }
    const src = a === 'waste' ? waste : cols[+a[1]], from = a === 'waste' ? waste.length - 1 : k;
    if (from < 0 || !src[from]?.up) return false;
    const moving = src.slice(from), c = moving[0];
    if (to === 'f') { const f = found[c.suit]; if (moving.length !== 1 || f.length + 1 !== c.rank) return false; f.push(...src.splice(from)); }
    else {
      const dst = cols[+to[1]], last = dst[dst.length - 1];
      if (last ? !(last.up && last.rank === c.rank + 1 && (last.suit & 1) !== (c.suit & 1)) : !(c.rank === 13 || L.anyEmpty)) return false;
      dst.push(...src.splice(from));
    }
    if (a !== 'waste' && src.length) src[src.length - 1].up = true;
  }
  return found.every(f => f.length === 13);
}
function winnable(level, seed, tries = 3, limit = 12000) {
  const L = LEVELS[level], order = pack(seed);
  for (let t = 0; t < tries; t++) {
    let s = seed * 31 + t; const rand = () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9E3779B9 | 0) >>> 0) / 4294967296;
    const ops = solve(order, L, limit, rand);
    if (ops) { if (!replay(order, L, ops)) throw new Error(`the replay disagrees: ${level} ${seed}`); return true; }
  }
  return false;
}

if (!isMainThread) {
  parentPort.on('message', ({ level, seed, tries }) => parentPort.postMessage({ level, seed, ok: winnable(level, seed, tries) }));
} else {
  const checking = process.argv[2] === 'check', WANT = checking ? 0 : +(process.argv[2] || 366);
  const pool = async (nextJob, onDone) => Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 1) }, () => new Promise((resolve, reject) => {
    const w = new Worker(new URL(import.meta.url));
    const next = () => { const job = nextJob(); if (job) w.postMessage(job); else { w.terminate(); resolve(); } };
    w.on('message', r => { onDone(r); next(); }); w.on('error', reject); next();
  })));
  if (checking) {
    require('../quiet-time/solitaire-deals.js');
    const jobs = Object.entries(globalThis.SolDeals.seeds).flatMap(([level, list]) => list.map(seed => ({ level, seed, tries: 3 }))), total = jobs.length; let bad = 0;
    for (const [l, list] of Object.entries(globalThis.SolDeals.seeds)) if (new Set(list).size !== list.length) { bad++; console.log(l, 'repeats a deal'); }
    for (const s of [1, 77, 123456]) if (globalThis.SolDeals.pack(s).join() !== pack(s).join()) { bad++; console.log('the file deals differently'); }
    await pool(() => jobs.shift(), r => { if (!r.ok) { bad++; console.log('not won:', r.level, r.seed); } });
    console.log(total, 'deals won and replayed,', bad, 'problems'); process.exitCode = bad ? 1 : 0;
  } else {
    const out = {};
    for (const level of Object.keys(LEVELS)) {
      const won = []; let seed = 1000, tried = 0; const t0 = Date.now();
      await pool(() => won.length < WANT ? { level, seed: ++seed, tries: 3 } : null, r => { tried++; if (r.ok) won.push(r.seed); });
      out[level] = won.sort((a, b) => a - b).slice(0, WANT);
      console.log(level, `${out[level].length} kept, ${Math.round(100 * won.length / tried)}% of ${tried} won, ${Math.round((Date.now() - t0) / 1000)}s`);
    }
    if (process.argv[3] !== 'dry') writeFileSync(FILE, `/* quiet time — solitaire: deals that can be won, found ahead of time (scripts/solitaire-deals.mjs).
   Each number is the seed of a shuffle. Don't reorder the lists: a day's deal is found by its place. */
(function (root) {${DEAL_SRC}
  const seeds = ${JSON.stringify(out).replace(/\],"/g, '],\n"')};
  root.SolDeals = { seeds, pack, VARIANTS: SUITS.length };
})(typeof self !== 'undefined' ? self : globalThis);
`);
  }
}
