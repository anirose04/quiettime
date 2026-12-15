/* quiet time — cat nap: the puzzle engine.
   No page code in here: it runs the same in the page, in the worker and under node.

   A puzzle is an n × n board cut into n connected coloured regions. One cat sleeps in every row,
   every column and every region, and no two cats touch, not even at a corner.

   making a puzzle
     1. lay out the hidden answer: one cat per row and column, none touching (randomised backtracking)
     2. grow the regions outward from those cats, so each region holds exactly one of them
     3. count answers with an exhaustive search (it stops at two); while there is a second answer,
        move one cell of that second answer into a neighbouring region, which rules it out
     4. solve it again with the human-style solver below, which only ever writes down what follows
        from the board; keep the puzzle only if that solver finishes it, and grade it by the
        hardest reasoning it needed
   Uniqueness (step 3) and logical solvability (step 4) are checked separately and both must pass.
   Everything comes from the seed, so the same seed always rebuilds the same puzzle. */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------- seeded randomness
  function hashString(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  }
  function rngFrom(seed) {
    let a = hashString(String(seed));
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function newSeed() {
    const a = Math.floor(Math.random() * 36 ** 4).toString(36).padStart(4, '0');
    const b = (Date.now() % (36 ** 3)).toString(36).padStart(3, '0');
    return a + b;
  }
  function shuffle(rand, arr) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  const popcount = x => { let c = 0; while (x) { x &= x - 1; c++; } return c; };

  // ---------------------------------------------------------------- 1. the hidden answer
  // cols[r] is the column of row r's cat
  function randomSolution(n, rand) {
    const cols = new Array(n), used = new Array(n).fill(false);
    const place = r => {
      if (r === n) return true;
      for (const c of shuffle(rand, [...Array(n).keys()])) {
        if (used[c] || (r > 0 && Math.abs(cols[r - 1] - c) <= 1)) continue;
        used[c] = true; cols[r] = c;
        if (place(r + 1)) return true;
        used[c] = false;
      }
      return false;
    };
    return place(0) ? cols : null;
  }

  // ---------------------------------------------------------------- 2. growing regions
  const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  function orthoNeighbours(n, i) {
    const r = Math.floor(i / n), c = i % n, out = [];
    for (const [dr, dc] of ORTHO) { const rr = r + dr, cc = c + dc; if (rr >= 0 && cc >= 0 && rr < n && cc < n) out.push(rr * n + cc); }
    return out;
  }
  // region g is the region whose cat sits in row g of the answer. Each region gets its own appetite
  // (how often it grows) and temperament (whether it prefers to stay compact or to wander), which is
  // what keeps shapes and sizes varied. `singles` regions stay a single cell.
  function growRegions(n, sol, rand, singles, wander = 0) {
    const N2 = n * n, reg = new Int8Array(N2).fill(-1);
    const appetite = [], temper = [];
    for (let g = 0; g < n; g++) {
      reg[g * n + sol[g]] = g;
      // a log-normal-ish spread: a few hungry regions, a few modest ones
      const z = (rand() + rand() + rand() - 1.5) * 1.6;
      appetite.push(Math.exp(z));
      temper.push(rand() * 2 - 1 - wander * 1.6);   // > 0 compact, < 0 wandering; `wander` tilts every region towards snaking
    }
    const tiny = shuffle(rand, [...Array(n).keys()]).slice(0, singles);
    for (const g of tiny) appetite[g] = 0;
    let left = N2 - n;
    while (left > 0) {
      // the frontier of every region
      const front = Array.from({ length: n }, () => []);
      for (let i = 0; i < N2; i++) {
        if (reg[i] !== -1) continue;
        const seen = new Set();
        for (const j of orthoNeighbours(n, i)) if (reg[j] !== -1 && !seen.has(reg[j])) { seen.add(reg[j]); front[reg[j]].push(i); }
      }
      let total = 0;
      for (let g = 0; g < n; g++) if (front[g].length) total += appetite[g];
      let g = -1;
      if (total > 0) {
        let x = rand() * total;
        for (let k = 0; k < n; k++) if (front[k].length) { x -= appetite[k]; if (x < 0) { g = k; break; } }
        if (g < 0) for (let k = n - 1; k >= 0; k--) if (front[k].length && appetite[k] > 0) { g = k; break; }
      }
      if (g < 0) { // only the single-cell regions touch what is left: let the smallest of them grow
        for (let k = 0; k < n; k++) if (front[k].length) { g = k; break; }
        appetite[g] = 0.5;
      }
      // pick a frontier cell, weighted by how many sides it shares with the region (or doesn't)
      const cells = front[g];
      const weights = cells.map(i => {
        let s = 0; for (const j of orthoNeighbours(n, i)) if (reg[j] === g) s++;
        return Math.pow(s, temper[g] * 2.2) + 0.05;
      });
      let x = rand() * weights.reduce((a, b) => a + b, 0), pick = cells[0];
      for (let k = 0; k < cells.length; k++) { x -= weights[k]; if (x < 0) { pick = cells[k]; break; } }
      reg[pick] = g; left--;
    }
    return reg;
  }
  function regionConnectedWithout(n, reg, g, without) {
    const cells = [];
    for (let i = 0; i < n * n; i++) if (reg[i] === g && i !== without) cells.push(i);
    if (!cells.length) return false;
    const seen = new Set([cells[0]]), stack = [cells[0]];
    while (stack.length) { const i = stack.pop(); for (const j of orthoNeighbours(n, i)) if (j !== without && reg[j] === g && !seen.has(j)) { seen.add(j); stack.push(j); } }
    return seen.size === cells.length;
  }

  // ---------------------------------------------------------------- 3. counting answers (independent of everything above)
  // a plain exhaustive search, row by row, that stops once it has `limit` answers
  function countSolutions(n, reg, limit = 2) {
    const found = [], cols = new Array(n);
    const regAt = Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => reg[r * n + c]));
    // for pruning: the rows each region reaches
    const lastRow = new Array(n).fill(-1);
    for (let i = 0; i < n * n; i++) lastRow[reg[i]] = Math.max(lastRow[reg[i]], Math.floor(i / n));
    let nodes = 0;
    const rec = (r, colMask, regMask) => {
      if (found.length >= limit) return;
      nodes++;
      if (r === n) { found.push(cols.slice()); return; }
      // a region that cannot be reached any more means no answer down this path
      for (let g = 0; g < n; g++) if (!(regMask >> g & 1) && lastRow[g] < r) return;
      for (let c = 0; c < n; c++) {
        if (colMask >> c & 1) continue;
        if (r > 0 && Math.abs(cols[r - 1] - c) <= 1) continue;
        const g = regAt[r][c];
        if (regMask >> g & 1) continue;
        cols[r] = c;
        rec(r + 1, colMask | (1 << c), regMask | (1 << g));
        if (found.length >= limit) return;
      }
    };
    rec(0, 0, 0);
    return { count: found.length, solutions: found, nodes };
  }

  // ---------------------------------------------------------------- 4. the human-style solver
  // units: rows 0..n-1, columns n..2n-1, regions 2n..3n-1
  const KIND = ['row', 'col', 'region'];
  function geometry(n, reg) {
    const N2 = n * n, units = [];
    for (let r = 0; r < n; r++) units.push({ kind: 'row', idx: r, cells: Array.from({ length: n }, (_, c) => r * n + c) });
    for (let c = 0; c < n; c++) units.push({ kind: 'col', idx: c, cells: Array.from({ length: n }, (_, r) => r * n + c) });
    for (let g = 0; g < n; g++) units.push({ kind: 'region', idx: g, cells: [] });
    for (let i = 0; i < N2; i++) units[2 * n + reg[i]].cells.push(i);
    const neighbours = [], sees = [];
    for (let i = 0; i < N2; i++) {
      const r = Math.floor(i / n), c = i % n, nb = [];
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const rr = r + dr, cc = c + dc;
        if (rr >= 0 && cc >= 0 && rr < n && cc < n) nb.push(rr * n + cc);
      }
      neighbours.push(nb);
      const s = new Set(nb);
      for (const u of [units[r], units[n + c], units[2 * n + reg[i]]]) for (const j of u.cells) if (j !== i) s.add(j);
      sees.push([...s]);
    }
    const unitsOf = i => [Math.floor(i / n), n + (i % n), 2 * n + reg[i]];
    return { n, reg, units, neighbours, sees, unitsOf, N2 };
  }
  function emptyState(geo) { return { cand: new Uint8Array(geo.N2).fill(1), cat: new Uint8Array(geo.N2) }; }
  function cloneState(st) { return { cand: st.cand.slice(), cat: st.cat.slice() }; }
  const hasCat = (geo, st, u) => geo.units[u].cells.some(i => st.cat[i]);
  const candsOf = (geo, st, u) => geo.units[u].cells.filter(i => st.cand[i]);

  // techniques in the order a person usually reaches for them; `cost` grades difficulty
  const TECHNIQUES = {
    sweep:   { cost: 0, label: 'clearing round a cat' },             // 1. a cat rules out its row, column, region and neighbours
    single:  { cost: 1, label: 'only one spot left' },               // 2. a row, column or region with one open cell
    confine: { cost: 2, label: 'a region kept to one line' },        // 3 & 4. region inside one row/column, or a row/column inside one region
    touch:   { cost: 3, label: 'a cell that would block a region' }, // 6. a cat here would leave some region, row or column empty
    pair:    { cost: 5, label: 'two regions sharing two lines' },    // 5. k = 2
    group:   { cost: 8, label: 'several regions sharing lines' }     // 5. k >= 3
  };

  // the A→B pairings the subset rule looks at (A units whose cats must all land inside as many B units)
  const PAIRINGS = [[2, 0], [2, 1], [0, 2], [1, 2], [0, 1], [1, 0]];

  // the next thing that can be written down, easiest first; null when stuck, or a contradiction
  function nextStep(geo, st, maxCost = Infinity) {
    const { n, units } = geo;
    // contradictions: a unit with two cats, two cats touching, or a unit with nowhere left
    for (let u = 0; u < 3 * n; u++) {
      const cats = units[u].cells.filter(i => st.cat[i]);
      if (cats.length > 1) return { tech: 'contradiction', why: 'crowded', unit: u, cells: cats };
      if (!cats.length && !candsOf(geo, st, u).length) return { tech: 'contradiction', why: 'empty', unit: u, cells: units[u].cells };
    }
    for (let i = 0; i < geo.N2; i++) if (st.cat[i]) for (const j of geo.neighbours[i]) if (st.cat[j]) return { tech: 'contradiction', why: 'touching', cells: [i, j] };

    // 1. sweep: a cat's row, column, region and the eight cells round it
    for (let i = 0; i < geo.N2; i++) {
      if (!st.cat[i]) continue;
      const elim = geo.sees[i].filter(j => st.cand[j]);
      if (st.cand[i]) elim.push(i);
      if (elim.length) return { tech: 'sweep', cell: i, elim };
    }
    // 2. single: regions first (that is how people look), then rows and columns
    for (const u of [...Array(n).keys()].map(g => 2 * n + g).concat([...Array(2 * n).keys()])) {
      if (hasCat(geo, st, u)) continue;
      const c = candsOf(geo, st, u);
      if (c.length === 1) return { tech: 'single', unit: u, place: c[0], elim: [] };
    }
    if (maxCost < TECHNIQUES.confine.cost) return null;
    // 3 & 4. one unit confined to one line (k = 1 subsets)
    const sub1 = subsets(geo, st, 1);
    if (sub1) return sub1;
    if (maxCost < TECHNIQUES.touch.cost) return null;
    // 6. touching: a cat here would rule out every open cell of some other unit
    for (let i = 0; i < geo.N2; i++) {
      if (!st.cand[i]) continue;
      const mine = new Set(geo.unitsOf(i)), seen = new Set(geo.sees[i]), nb = new Set(geo.neighbours[i]);
      let best = null;
      for (let u = 0; u < 3 * n; u++) {
        if (mine.has(u) || hasCat(geo, st, u)) continue;
        const c = candsOf(geo, st, u);
        if (c.length && c.every(j => seen.has(j))) {
          const byTouch = c.every(j => nb.has(j));
          // prefer explaining with a region, and with touching alone where possible
          const rank = (units[u].kind === 'region' ? 0 : 2) + (byTouch ? 0 : 1);
          if (!best || rank < best.rank) best = { rank, u, c, byTouch };
        }
      }
      if (best) return { tech: 'touch', cell: i, unit: best.u, blocked: best.c, byTouch: best.byTouch, elim: [i] };
    }
    if (maxCost < TECHNIQUES.pair.cost) return null;
    for (let k = 2; k <= Math.floor(n / 2); k++) {
      if (maxCost < (k === 2 ? TECHNIQUES.pair.cost : TECHNIQUES.group.cost)) return null;
      const s = subsets(geo, st, k);
      if (s) return s;
    }
    return null;
  }

  // k units of kind A whose open cells lie within exactly k units of kind B: those k B units hold
  // the cats of the k A units, so every other open cell in the B units can go
  function subsets(geo, st, k) {
    const { n, units } = geo;
    for (const [ka, kb] of PAIRINGS) {
      if (k === 1 && ka !== 2 && kb !== 2) continue;   // a line inside one crossing line is just a single
      const open = [];
      for (let a = 0; a < n; a++) {
        const u = ka * n + a;
        if (hasCat(geo, st, u)) continue;
        let mask = 0;
        for (const i of units[u].cells) if (st.cand[i]) mask |= 1 << bIndex(geo, i, kb);
        open.push({ u, mask });
      }
      if (open.length <= k) continue;
      const pick = [];
      const rec = (start, mask) => {
        if (pick.length === k) {
          if (popcount(mask) !== k) return null;
          const inA = new Set(pick.map(p => p.u));
          const elim = [], bs = [];
          for (let b = 0; b < n; b++) if (mask >> b & 1) {
            bs.push(kb * n + b);
            for (const i of units[kb * n + b].cells) if (st.cand[i] && !geo.unitsOf(i).some(x => inA.has(x))) elim.push(i);
          }
          return elim.length ? { tech: k === 1 ? 'confine' : k === 2 ? 'pair' : 'group', k, a: [...inA], b: bs, elim } : null;
        }
        for (let x = start; x < open.length; x++) {
          const m = mask | open[x].mask;
          if (popcount(m) > k) continue;
          pick.push(open[x]);
          const r = rec(x + 1, m);
          pick.pop();
          if (r) return r;
        }
        return null;
      };
      const found = rec(0, 0);
      if (found) return found;
    }
    return null;
  }
  function bIndex(geo, i, kind) { return kind === 0 ? Math.floor(i / geo.n) : kind === 1 ? i % geo.n : geo.reg[i]; }

  function applyStep(st, step) {
    if (step.place != null) { st.cat[step.place] = 1; st.cand[step.place] = 0; }
    for (const i of step.elim || []) st.cand[i] = 0;
  }

  // solve from the empty board (or a given state), always taking the easiest step available
  function solveLogically(geo, start, maxCost = Infinity) {
    const st = start ? cloneState(start) : emptyState(geo);
    const steps = [], counts = {};
    let hardest = 0, score = 0, freeSingles = 0;
    for (let guard = 0; guard < 4000; guard++) {
      const step = nextStep(geo, st, maxCost);
      if (!step || step.tech === 'contradiction') return { solved: false, steps, counts, hardest, score, state: st, contradiction: step };
      const t = TECHNIQUES[step.tech];
      counts[step.tech] = (counts[step.tech] || 0) + 1;
      hardest = Math.max(hardest, t.cost); score += t.cost;
      steps.push(step);
      applyStep(st, step);
      if (geo.units.slice(0, geo.n).every((u, r) => u.cells.some(i => st.cat[i]))) {
        return { solved: true, steps, counts, hardest, score, state: st, freeSingles };
      }
    }
    return { solved: false, steps, counts, hardest, score, state: st };
  }

  // ---------------------------------------------------------------- difficulty
  // size is a starting point; what decides the level is the reasoning the solver needed
  const LEVELS = {
    // maxSingle: how many one-cell regions a board may end up with (a one-cell region is a free cat)
    // twist: how hard the regions are tangled after the board is made (see twistRegions); minTangle:
    //   the least share of neighbouring cells in different colours (tangle) a board may have
    // widest: the most regions (or lines) one subset step had to hold at once; subsets: how many such steps
    hard:          { sizes: [8, 9], singles: [0, 0], maxSingle: 1, twist: 3, minTangle: .38, accept: g => g.hardest === 5 },
    harder:        { sizes: [10],   singles: [0, 0], maxSingle: 0, twist: 5, minTangle: .40, accept: g => g.hardest === 8 || (g.hardest === 5 && (g.counts.pair || 0) >= 3) },
    'much harder': { sizes: [11],   singles: [0, 0], maxSingle: 0, twist: 8, minTangle: .43, accept: g => g.hardest === 8 && g.subsets >= 2 },
    hardest:       { sizes: [12],   singles: [0, 0], maxSingle: 0, twist: 8, minTangle: .45, accept: g => g.hardest === 8 && (g.widest >= 4 || g.subsets >= 3) }
  };
  const LEVEL_ORDER = ['hard', 'harder', 'much harder', 'hardest'];

  function summarise(res) {
    const wide = res.steps.filter(s => s.k >= 2).map(s => s.k);
    return { hardest: res.hardest, score: res.score, counts: res.counts, steps: res.steps.length, widest: Math.max(0, ...wide), subsets: wide.length };
  }

  // region shapes that look too regular are thrown away: every region a straight bar, or a
  // board that is the same when mirrored or turned
  function looksVaried(n, reg, maxSingle = n) {
    const sizes = new Array(n).fill(0); for (let i = 0; i < n * n; i++) sizes[reg[i]]++;
    if (Math.max(...sizes) > Math.ceil(n * n * 0.27)) return false;
    if (sizes.filter(x => x === 1).length > maxSingle) return false;
    let bars = 0;
    for (let g = 0; g < n; g++) {
      let r0 = n, r1 = -1, c0 = n, c1 = -1;
      for (let i = 0; i < n * n; i++) if (reg[i] === g) { const r = Math.floor(i / n), c = i % n; r0 = Math.min(r0, r); r1 = Math.max(r1, r); c0 = Math.min(c0, c); c1 = Math.max(c1, c); }
      if ((r1 - r0 + 1) * (c1 - c0 + 1) === sizes[g] && sizes[g] > 1) bars++;
    }
    if (bars > Math.ceil(n * 0.6)) return false;
    // symmetry: same partition after a mirror or half turn
    const same = map => { const m = new Map(); for (let i = 0; i < n * n; i++) { const j = map(i), a = reg[i], b = reg[j]; if (m.has(a) && m.get(a) !== b) return false; m.set(a, b); } return true; };
    const r = i => Math.floor(i / n), c = i => i % n;
    if (same(i => r(i) * n + (n - 1 - c(i))) || same(i => (n - 1 - r(i)) * n + c(i)) || same(i => (n - 1 - r(i)) * n + (n - 1 - c(i)))) return false;
    return true;
  }

  // how tangled the colours are: the share of neighbouring cell pairs that sit in different regions
  // (about .25–.3 for round blobs, higher when regions snake and wrap round each other)
  function tangle(n, reg) {
    let diff = 0;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const i = r * n + c;
      if (c + 1 < n && reg[i] !== reg[i + 1]) diff++;
      if (r + 1 < n && reg[i] !== reg[i + n]) diff++;
    }
    return diff / (2 * n * (n - 1));
  }

  // twist the regions: move border cells into a neighbouring region whenever that lengthens the
  // borders (or keeps them), so regions grow arms and wrap round each other. The answer's cats never
  // move, every region stays connected and keeps at least two cells.
  function twistRegions(n, reg, sol, rand, rounds, stillOk = () => true) {
    const N2 = n * n, keep = new Set(sol.map((c, r) => r * n + c));
    const size = new Array(n).fill(0); for (const g of reg) size[g]++;
    const cap = Math.ceil(N2 * 0.27);
    const diffAround = (i, g) => { let d = 0; for (const j of orthoNeighbours(n, i)) if (reg[j] !== g) d++; return d; };
    for (let t = 0; t < rounds; t++) {
      const i = Math.floor(rand() * N2);
      if (keep.has(i)) continue;
      const g = reg[i];
      if (size[g] <= 2) continue;
      const others = [...new Set(orthoNeighbours(n, i).map(j => reg[j]))].filter(h => h !== g && size[h] < cap);
      if (!others.length) continue;
      const h = others[Math.floor(rand() * others.length)];
      // border change: the edges round i that are cut before and after the move
      const before = diffAround(i, g), after = diffAround(i, h);
      if (after < before || (after === before && rand() < .5)) continue;
      if (!regionConnectedWithout(n, reg, g, i)) continue;
      reg[i] = h;
      if (!stillOk()) { reg[i] = g; continue; }
      size[g]--; size[h]++;
    }
    return reg;
  }

  // one attempt from one seed: a uniquely solvable board, or null
  function attempt(n, rand, singles, wander = 0, twist = 0) {
    const sol = randomSolution(n, rand);
    if (!sol) return null;
    const reg = growRegions(n, sol, rand, singles, wander);
    const seeds = new Set(sol.map((c, r) => r * n + c));
    let tweaks = 0;
    for (; tweaks < n * 6; tweaks++) {
      const res = countSolutions(n, reg, 6);
      if (res.count === 1) break;
      // every other answer puts a cat on some cell outside the hidden answer. Moving such a cell
      // into a neighbouring region gives that region two of those answers' cats, so every answer
      // using that cell stops being one. Move the cell the most other answers use (ties at random),
      // preferring moves that keep every region at two cells or more.
      const use = new Map();
      for (const s of res.solutions) for (let r = 0; r < n; r++) {
        const i = r * n + s[r];
        if (!seeds.has(i)) use.set(i, (use.get(i) || 0) + 1);
      }
      const size = new Array(n).fill(0); for (const g of reg) size[g]++;
      let best = null;
      for (const [i, count] of use) {
        const g = reg[i];
        if (!regionConnectedWithout(n, reg, g, i)) continue;
        for (const h of new Set(orthoNeighbours(n, i).map(j => reg[j]))) {
          if (h === g) continue;
          const score = count * (size[g] <= 2 ? 0.05 : 1) + rand() * 0.9;
          if (!best || score > best.score) best = { i, h, score };
        }
      }
      if (!best) return null;
      reg[best.i] = best.h;
    }
    if (countSolutions(n, reg, 2).count !== 1) return null;
    // twisting comes after: a move is kept only if the board still has exactly one answer
    if (twist) twistRegions(n, reg, sol, rand, Math.round(twist * n * n), () => countSolutions(n, reg, 2).count === 1);
    return { sol, reg, tweaks };
  }

  const encodeRegions = reg => Array.from(reg, g => g.toString(36)).join('');
  const decodeRegions = s => Int8Array.from(s, ch => parseInt(ch, 36));

  // full validation of a stored or freshly made puzzle; returns a list of problems (empty = sound)
  function validate(p) {
    const problems = [];
    if (!p || typeof p !== 'object') return ['not a puzzle'];
    const n = p.n;
    if (!(n >= 4 && n <= 12) || typeof p.regions !== 'string' || p.regions.length !== n * n) return ['bad size'];
    const reg = decodeRegions(p.regions);
    const sizes = new Array(n).fill(0);
    for (const g of reg) { if (!(g >= 0 && g < n)) return ['bad region id']; sizes[g]++; }
    if (sizes.some(s => !s)) problems.push('a region is missing');
    for (let g = 0; g < n; g++) if (sizes[g] && !regionConnectedWithout(n, reg, g, -1)) problems.push(`region ${g} is not connected`);
    const sol = p.solution;
    if (!Array.isArray(sol) || sol.length !== n) return problems.concat('bad solution');
    if (new Set(sol).size !== n) problems.push('solution repeats a column');
    for (let r = 1; r < n; r++) if (Math.abs(sol[r] - sol[r - 1]) <= 1) problems.push('solution cats touch');
    if (new Set(sol.map((c, r) => reg[r * n + c])).size !== n) problems.push('solution repeats a region');
    const count = countSolutions(n, reg, 2);
    if (count.count !== 1) problems.push(`${count.count} solutions`);
    else if (count.solutions[0].some((c, r) => c !== sol[r])) problems.push('stored solution is not the answer');
    const logic = solveLogically(geometry(n, reg));
    if (!logic.solved) problems.push('not solvable by logic');
    else {
      for (let r = 0; r < n; r++) if (!logic.state.cat[r * n + sol[r]]) { problems.push('logic reached a different answer'); break; }
    }
    return problems;
  }

  // make a puzzle for a level. Bounded: gives up (null) after `maxAttempts` boards or `maxMs`.
  function generate(level, seed, opts = {}) {
    const L = LEVELS[level];
    if (!L) throw new Error('unknown level ' + level);
    seed = seed || newSeed();
    const rand = rngFrom(level + ':' + seed);
    const maxAttempts = opts.maxAttempts ?? 4000, maxMs = opts.maxMs ?? 20000;
    const t0 = Date.now(), stats = { attempts: 0, notUnique: 0, notLogical: 0, wrongLevel: 0, tooPlain: 0 };
    for (let a = 0; a < maxAttempts; a++) {
      if (Date.now() - t0 > maxMs) break;
      stats.attempts++;
      const n = L.sizes[Math.floor(rand() * L.sizes.length)];
      const singles = L.singles[0] + Math.floor(rand() * (L.singles[1] - L.singles[0] + 1));
      const made = attempt(n, rand, singles, 0, L.twist || 0);
      if (!made) { stats.notUnique++; continue; }
      if (!looksVaried(n, made.reg, L.maxSingle) || tangle(n, made.reg) < (L.minTangle || 0)) { stats.tooPlain++; continue; }
      const res = solveLogically(geometry(n, made.reg));
      if (!res.solved) { stats.notLogical++; continue; }
      const grade = summarise(res);
      if (!L.accept(grade)) { stats.wrongLevel++; continue; }
      stats.ms = Date.now() - t0;
      grade.tangle = +tangle(n, made.reg).toFixed(3);
      return { puzzle: { v: 1, id: seed, level, n, regions: encodeRegions(made.reg), solution: made.sol, grade }, stats };
    }
    stats.ms = Date.now() - t0;
    return { puzzle: null, stats };
  }

  const api = {
    rngFrom, newSeed, randomSolution, growRegions, countSolutions, geometry, emptyState, cloneState,
    nextStep, applyStep, solveLogically, generate, validate, attempt, looksVaried, tangle,
    encodeRegions, decodeRegions, TECHNIQUES, LEVELS, LEVEL_ORDER, KIND
  };
  root.CatNapEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
