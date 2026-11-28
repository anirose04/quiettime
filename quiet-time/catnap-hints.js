/* quiet time — cat nap: hints.
   A hint is the next thing the logical solver can write down from the player's own board, put in
   words, with the cells it is about. If the board already holds a mistake (two cats in a line, a
   cat that can't be part of the answer, an x over a cell the answer needs) the hint explains that
   instead, because any "deduction" from a wrong board could be wrong too. No page code here. */
(function (root) {
  'use strict';
  const E = root.CatNapEngine || (typeof require !== 'undefined' ? require('./catnap-engine.js') : null);
  const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const listOf = xs => xs.length <= 1 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs.at(-1);

  // board: { cats: [cell], marks: [cell] }; opts: { auto, names: [region colour name] }
  function hint(p, board, opts = {}) {
    const n = p.n, reg = E.decodeRegions(p.regions), geo = E.geometry(n, reg);
    const names = opts.names || Array.from({ length: n }, (_, g) => 'region ' + (g + 1));
    const ans = new Set(p.solution.map((c, r) => r * n + c));
    const cats = [...new Set(board.cats)], marks = new Set(board.marks);
    const unitName = u => { const k = geo.units[u]; return k.kind === 'region' ? `the ${names[k.idx]} region` : `this ${k.kind === 'row' ? 'row' : 'column'}`; };

    if (cats.length === n && cats.every(i => ans.has(i))) return { kind: 'solved', message: 'everyone is already tucked in.' };

    // 1. mistakes anyone could see: cats sharing a line or region, or touching
    for (let u = 0; u < 3 * n; u++) {
      const here = geo.units[u].cells.filter(i => cats.includes(i));
      if (here.length > 1) {
        const k = geo.units[u];
        const where = k.kind === 'region' ? `the ${names[k.idx]} region` : `the same ${k.kind === 'row' ? 'row' : 'column'}`;
        return { kind: 'problem', message: `${WORDS[here.length] || here.length} cats are sharing ${where}. only one can nap there.`, cells: here, units: [u] };
      }
    }
    for (const i of cats) for (const j of geo.neighbours[i]) if (j > i && cats.includes(j)) {
      return { kind: 'problem', message: 'these two cats are touching. cats need a little room, even at the corners.', cells: [i, j] };
    }
    // 2. a cat that fits for now but can't be part of the one answer
    const stray = cats.find(i => !ans.has(i));
    if (stray != null) {
      return { kind: 'problem', fix: { removeCat: stray }, cells: [stray],
        message: 'this cat can’t stay where it is: with a cat here, some row, column or color runs out of room later on. try lifting it and looking again.' };
    }
    // 3. an x (the player's own) over a cell the answer needs
    const covered = [...marks].find(i => ans.has(i));
    if (covered != null) {
      const g = reg[covered];
      return { kind: 'problem', fix: { removeMark: covered }, units: [2 * n + g], cells: geo.units[2 * n + g].cells,
        message: `one of the x marks in the ${names[g]} region covers the only cell its cat can use. have another look at the marks there.` };
    }

    // the board as the solver sees it
    const st = E.emptyState(geo);
    for (const i of marks) st.cand[i] = 0;
    for (const i of cats) { st.cat[i] = 1; st.cand[i] = 0; }
    if (opts.auto) for (const i of cats) for (const j of geo.sees[i]) st.cand[j] = 0;
    const step = E.nextStep(geo, st);
    if (!step) return { kind: 'problem', message: 'i can’t find a next step from here. undo a few moves and try again.' };
    if (step.tech === 'contradiction') return { kind: 'problem', message: 'something on the board can’t work, but i can’t point to it. undo a few moves and try again.', cells: step.cells || [] };
    const out = { kind: 'step', tech: step.tech, elim: step.elim || [], place: step.place ?? null, units: [], cells: [], focus: [] };

    if (step.tech === 'sweep') {
      out.focus = [step.cell];
      out.message = 'a cat rules out the rest of its row, its column and its color, and the eight cells around it.';
    } else if (step.tech === 'single') {
      out.units = [step.unit]; out.cells = geo.units[step.unit].cells; out.focus = [step.place];
      out.message = `${unitName(step.unit)} has only one open cell left, so a cat must nap there.`;
    } else if (step.tech === 'touch') {
      const u = step.unit, kind = geo.units[u].kind;
      out.units = [u]; out.cells = step.blocked; out.focus = [step.cell];
      const what = kind === 'region' ? `the ${names[geo.units[u].idx]} region` : `this ${kind === 'row' ? 'row' : 'column'}`;
      out.message = step.byTouch
        ? `a cat in the marked cell would touch every open cell of ${what}, leaving it nowhere to nap. so no cat here.`
        : `a cat in the marked cell would rule out every open cell left in ${what}, by sharing a line with some and touching the rest. so no cat here.`;
    } else { // confine, pair, group: k units of one kind inside k units of another
      const A = step.a.map(u => geo.units[u]), B = step.b.map(u => geo.units[u]), k = step.k;
      out.units = step.a.concat(step.b);
      out.cells = A.flatMap(u => u.cells);
      const lines = (kind, many) => kind === 'row' ? (many ? 'rows' : 'row') : (many ? 'columns' : 'column');
      if (A[0].kind === 'region') {
        const col = A.map(u => names[u.idx]);
        out.message = k === 1
          ? `every open cell of the ${col[0]} region is in this ${lines(B[0].kind)}, so the ${col[0]} cat sleeps in this ${lines(B[0].kind)}. no other color can use it.`
          : `the ${listOf(col)} regions all have to fit inside these ${WORDS[k]} ${lines(B[0].kind, true)}, so no other color can use those ${lines(B[0].kind, true)}.`;
      } else if (B[0].kind === 'region') {
        const col = B.map(u => names[u.idx]);
        out.message = k === 1
          ? `every open cell in this ${lines(A[0].kind)} is ${col[0]}, so the ${col[0]} cat must sleep in this ${lines(A[0].kind)}. the rest of the ${col[0]} region is ruled out.`
          : `these ${WORDS[k]} ${lines(A[0].kind, true)} can only take cats from the ${listOf(col)} regions, so the rest of those regions is ruled out.`;
      } else {
        out.message = `these ${WORDS[k]} ${lines(A[0].kind, true)} only have open cells in ${WORDS[k]} ${lines(B[0].kind, true)}, so those ${lines(B[0].kind, true)} are spoken for. their other cells are ruled out.`;
      }
    }
    return out;
  }

  const api = { hint };
  root.CatNapHints = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
