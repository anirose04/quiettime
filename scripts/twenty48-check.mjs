// quiet time — 2048: checks the rules in quiet-time/twenty48-engine.js.
// run: node scripts/twenty48-check.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const here = fileURLToPath(new URL('.', import.meta.url));
const ctx = { Math, Array, Number, Object, JSON };
ctx.globalThis = ctx;
vm.runInNewContext(readFileSync(here + '../quiet-time/twenty48-engine.js', 'utf8'), ctx);
vm.runInNewContext(readFileSync(here + '../quiet-time/twenty48-themes.js', 'utf8'), ctx);
const T = ctx.Twenty48, TH = ctx.Twenty48Themes;

let fails = 0, passes = 0;
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function check(name, ok, detail = '') { if (ok) passes++; else { fails++; console.log('FAIL', name, detail); } }
const row = (r, n = 0) => [...r, ...new Array(12).fill(n)];   // a board whose first row is r

// merging: each tile merges at most once per move
const cases = [
  [[2, 2, 2, 2], 'left', [4, 4, 0, 0], 8],
  [[2, 2, 2, 2], 'right', [0, 0, 4, 4], 8],
  [[4, 4, 8, 0], 'left', [8, 8, 0, 0], 8],          // the new 8 must not merge with the old 8
  [[2, 2, 4, 4], 'left', [4, 8, 0, 0], 12],
  [[2, 0, 0, 2], 'left', [4, 0, 0, 0], 4],
  [[2, 4, 2, 4], 'left', [2, 4, 2, 4], 0],
  [[0, 2, 2, 2], 'left', [4, 2, 0, 0], 4],
  [[0, 2, 2, 2], 'right', [0, 0, 2, 4], 4],         // the pair nearest the wall merges first
  [[8, 8, 16, 0], 'left', [16, 16, 0, 0], 16],
  [[2048, 2048, 0, 0], 'left', [4096, 0, 0, 0], 4096],
  [[4096, 4096, 2, 2], 'left', [8192, 4, 0, 0], 8196],
  [[8192, 8192, 0, 0], 'right', [0, 0, 0, 16384], 16384],
  [[32768, 32768, 0, 0], 'left', [65536, 0, 0, 0], 65536],
  [[65536, 65536, 0, 0], 'left', [131072, 0, 0, 0], 131072],
];
for (const [r, dir, want, pts] of cases) {
  const s = T.slide(row(r), dir);
  check(`slide ${r} ${dir}`, eq(s.cells.slice(0, 4), want) && s.gained === pts, JSON.stringify([s.cells.slice(0, 4), s.gained]));
}
// columns
{
  const b = [2, 0, 0, 0, 2, 0, 0, 0, 4, 0, 0, 0, 4, 0, 0, 0];
  const up = T.slide(b, 'up'), down = T.slide(b, 'down');
  check('column up', eq([0, 4, 8, 12].map(i => up.cells[i]), [4, 8, 0, 0]));
  check('column down', eq([0, 4, 8, 12].map(i => down.cells[i]), [0, 0, 4, 8]));
}
// nothing moves → no turn
{
  const b = row([2, 4, 8, 16]);
  check('blocked left is not a move', T.slide(b, 'left').moved === false);
  check('play returns null when nothing moves', T.play({ v: 1, cells: b, score: 0, moves: 0, over: false }, 'left') === null);
}
// trace: every tile is accounted for once, merges point to merged cells
{
  const b = [2, 2, 4, 0, 0, 8, 8, 8, 16, 0, 16, 2, 2, 2, 2, 2];
  for (const dir of T.DIRS) {
    const s = T.slide(b, dir);
    const froms = s.trace.map(t => t.from).sort((a, c) => a - c);
    const tiles = b.map((v, i) => v ? i : -1).filter(i => i >= 0);
    check(`trace covers every tile ${dir}`, eq(froms, tiles));
    check(`merge count ${dir}`, s.trace.filter(t => t.merge).length === s.merged.length);
    const total = a => a.reduce((x, y) => x + y, 0);
    check(`sum kept ${dir}`, total(s.cells) === total(b));
  }
}
// spawning
{
  let twos = 0, fours = 0, other = 0;
  for (let k = 0; k < 20000; k++) {
    const b = row([2, 4, 8, 16], 0); const sp = T.spawn(b);
    if (sp.value === 2) twos++; else if (sp.value === 4) fours++; else other++;
    if (b[sp.at] !== sp.value || sp.at < 4) other++;
  }
  check('spawn only 2s and 4s, on empty cells', other === 0);
  check('spawn about nine 2s in ten', twos / (twos + fours) > 0.88 && twos / (twos + fours) < 0.92, String(twos / (twos + fours)));
  const full = [2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2];
  check('spawn on a full board does nothing', T.spawn(full.slice()) === null);
}
// play: one new tile after every valid move, score adds up
{
  let g = T.create(), score = 0, turns = 0;
  check('new game has two tiles', g.cells.filter(Boolean).length === 2);
  while (!g.over && turns < 5000) {
    const dir = T.DIRS[Math.floor(Math.random() * 4)];
    const before = g.cells.filter(Boolean).length;
    const r = T.play(g, dir);
    if (!r) continue;
    turns++;
    const merges = r.merged.length;
    check('one new tile each move', r.game.cells.filter(Boolean).length === before - merges + 1);
    score += r.gained; g = r.game;
    if (fails > 20) break;
  }
  check('score matches merges', g.score === score);
  check('random game ends with no moves', g.over && T.DIRS.every(d => !T.slide(g.cells, d).moved));
}
// no moves left
{
  const stuck = [2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2];
  check('stuck board detected', !T.canMove(stuck));
  const pair = stuck.slice(); pair[15] = 4;   // two 4s side by side in the last row
  check('full board with a pair still moves', T.canMove(pair));
  const big = [2048, 4096, 8192, 16384, 4096, 2048, 16384, 8192, 2048, 4096, 8192, 16384, 4096, 2048, 16384, 8192];
  check('stuck board of big tiles detected', !T.canMove(big));
  // past 2048 the game simply goes on
  const g = { v: 1, cells: [2048, 2048, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], score: 0, moves: 0, over: false };
  const r = T.play(g, 'left');
  check('2048 + 2048 plays on', r && r.game.cells[0] === 4096 && !r.game.over);
}
// saving
{
  const g = T.create();
  check('restore round trip', eq(T.restore(JSON.parse(JSON.stringify(g))).cells, g.cells));
  check('restore rejects junk', T.restore({ v: 1, cells: [3, 0] }) === null && T.restore(null) === null);
  check('restore accepts big values', !!T.restore({ v: 1, cells: [131072, ...new Array(15).fill(0)], score: 5, moves: 1 }));
}
// themes: both draw every value, cupcakes are distinct to 4096, and keep going past it
{
  const values = []; for (let v = 2; v <= 1 << 20; v *= 2) values.push(v);
  for (const id of Object.keys(TH.THEMES)) {
    const th = TH.THEMES[id];
    for (const v of values) check(`${id} draws ${v}`, typeof th.face(v) === 'string' && th.face(v).length > 0 && th.label(v).length > 0);
  }
  const cup = TH.THEMES.cupcakes;
  const pics = values.filter(v => v <= 4096).map(v => cup.face(v));
  check('a different cupcake for every tier to 4096', new Set(pics).size === pics.length);
  check('past 4096 cupcakes are still labelled with their value', cup.face(8192).includes('8192') && cup.face(65536).includes('65536'));
}

// every cupcake picture exists and is in the offline cache
{
  const { existsSync } = await import('node:fs');
  const sw = readFileSync(here + '../quiet-time/sw.js', 'utf8');
  for (const c of TH.CUPCAKES) {
    check(`picture exists: ${c.src}`, existsSync(here + '../quiet-time/' + c.src));
    check(`picture cached offline: ${c.src}`, sw.includes(`'./${c.src}'`));
  }
  const css = readFileSync(here + '../quiet-time/style.css', 'utf8');
  const rule = sel => (css.match(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\{([^}]*)\\}')) || [])[1] || '';
  for (const sel of ['.t48-cake img', '.t48-menu-list img']) check(`${sel} shows the whole picture (contain, not cover)`, /object-fit:contain/.test(rule(sel)) && !/cover/.test(rule(sel)), rule(sel));
  check('cupcake tiles do not clip (face overflow visible)', /overflow:visible/.test(rule('.t48[data-theme="cupcakes"] .t48-face')));
  const order = TH.CUPCAKES.map(c => c.name).join(', ');
  check('approved cupcake order', order === 'vanilla bean, pumpkin spice, german chocolate, lemon meringue, blueberry, red velvet, strawberry cheesecake, cookies and cream, funfetti, dubai chocolate, durian, carrot cake', order);
}

console.log(`${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
