/* quiet time — minesweeper: boards for playing with other people. Everyone gets the same mines and
   the same opening, and since there's only one try, the board can always be worked out from there:
   a solver plays every candidate from its opening, and a board where it would have to guess is
   thrown away. Everything comes from the random numbers passed in, so a seed always gives the same
   board. No page code here: it runs in the page and in node. */
(function (root) {
  'use strict';
  function grid(rows, cols) {
    const near = [];
    for (let i = 0; i < rows * cols; i++) {
      const r = Math.floor(i / cols), c = i % cols, list = [];
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const rr = r + dr, cc = c + dc;
        if ((dr || dc) && rr >= 0 && rr < rows && cc >= 0 && cc < cols) list.push(rr * cols + cc);
      }
      near.push(list);
    }
    return near;
  }
  // can everything safe be found from this opening without a guess?
  function solvable(near, mine, total, open) {
    const N = near.length, num = new Int8Array(N), known = new Int8Array(N);  // known: 0 covered, 1 open, 2 mine
    for (let i = 0; i < N; i++) if (!mine[i]) for (const j of near[i]) num[i] += mine[j];
    let covered = N, found = 0;
    const reveal = i => { const q = [i]; while (q.length) { const k = q.pop(); if (known[k]) continue; known[k] = 1; covered--; if (!num[k]) for (const j of near[k]) if (!known[j]) q.push(j); } };
    const flag = i => { if (!known[i]) { known[i] = 2; covered--; found++; } };
    reveal(open);
    for (;;) {
      if (covered + found === total) return true;
      let moved = false;
      // each open number says how many of its covered neighbours are mines
      const rules = [];
      for (let i = 0; i < N; i++) {
        if (known[i] !== 1 || !num[i]) continue;
        let left = num[i]; const cells = [];
        for (const j of near[i]) { if (known[j] === 2) left--; else if (!known[j]) cells.push(j); }
        if (!cells.length) continue;
        if (!left) { cells.forEach(reveal); moved = true; } else if (left === cells.length) { cells.forEach(flag); moved = true; } else rules.push({ i, left, cells });
      }
      if (moved) continue;
      // two numbers together: what one has that the other hasn't
      const by = new Map(); rules.forEach((r, k) => r.cells.forEach(c => { const l = by.get(c); if (l) l.push(k); else by.set(c, [k]); }));
      pairs: for (let a = 0; a < rules.length; a++) {
        const others = new Set(rules[a].cells.flatMap(c => by.get(c)));
        for (const b of others) {
          if (a === b) continue;
          const A = rules[a], B = rules[b], only = A.cells.filter(c => !B.cells.includes(c));
          if (!only.length) continue;
          if (A.left - B.left === only.length) {  // everything only A sees is a mine, and nothing only B sees is
            const rest = B.cells.filter(c => !A.cells.includes(c));
            only.forEach(flag); rest.forEach(reveal); moved = true; break pairs;
          }
          if (only.length === A.cells.length - B.cells.length && A.left === B.left) { only.forEach(reveal); moved = true; break pairs; }
        }
      }
      if (moved) continue;
      // the count of mines left, when it settles everything
      if (found === total) { for (let i = 0; i < N; i++) if (!known[i]) reveal(i); continue; }
      return false;
    }
  }
  // { mines: [cells], open: the square opened for you }, or null if none turns up
  function make({ rows, cols, mines }, rand, tries = 20000) {
    const near = grid(rows, cols), N = rows * cols;
    for (let t = 1; t <= tries; t++) {
      const open = Math.floor(rand() * N), keep = new Set([open, ...near[open]]), free = [];
      for (let i = 0; i < N; i++) if (!keep.has(i)) free.push(i);
      const mine = new Uint8Array(N), list = [];
      for (let k = 0; k < mines; k++) { const j = k + Math.floor(rand() * (free.length - k)); [free[k], free[j]] = [free[j], free[k]]; mine[free[k]] = 1; list.push(free[k]); }
      if (solvable(near, mine, mines, open)) return { mines: list.sort((a, b) => a - b), open, tries: t };
    }
    return null;
  }
  root.MSFair = { make, grid, solvable };
})(typeof self !== 'undefined' ? self : globalThis);
