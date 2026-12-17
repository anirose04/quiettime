/* quiet time — 2048: the rules, and nothing else.
   No page code here: it runs in the page and in node (scripts/twenty48-check.mjs). A board is a
   flat array of 16 numbers, row by row, 0 for an empty cell. A move slides every tile as far as it
   goes, and two equal tiles that meet become one of double the value; a tile made by a merge does
   not merge again in the same move. There is no top value: 2048 is a milestone, not an ending. The
   game is over only when no move would change the board. */
(function (root) {
  'use strict';
  const SIZE = 4, N = SIZE * SIZE, VERSION = 1;
  const DIRS = ['up', 'down', 'left', 'right'];

  // the cells of each line in the order tiles travel towards: lines[dir][k] = [i0, i1, i2, i3],
  // where i0 is the cell at the far end of the slide
  const lines = {};
  for (const dir of DIRS) {
    lines[dir] = [];
    for (let k = 0; k < SIZE; k++) {
      const line = [];
      for (let s = 0; s < SIZE; s++) {
        const r = dir === 'up' ? s : dir === 'down' ? SIZE - 1 - s : k;
        const c = dir === 'left' ? s : dir === 'right' ? SIZE - 1 - s : k;
        line.push(r * SIZE + c);
      }
      lines[dir].push(line);
    }
  }

  const empty = () => new Array(N).fill(0);
  const valid = cells => Array.isArray(cells) && cells.length === N &&
    cells.every(v => v === 0 || (Number.isInteger(v) && v >= 2 && (v & (v - 1)) === 0));

  // slide the board. Returns the new cells, the points gained (the value of every tile made by a
  // merge), where each tile went (trace), which cells hold a freshly merged tile, and whether
  // anything changed at all.
  function slide(cells, dir) {
    const out = empty(), trace = [], merged = [];
    let gained = 0, moved = false;
    for (const line of lines[dir]) {
      let at = -1, open = false; // at: index in line of the last placed tile; open: it may still take a merge
      for (let s = 0; s < SIZE; s++) {
        const from = line[s], v = cells[from];
        if (!v) continue;
        if (at >= 0 && open && out[line[at]] === v) {
          const to = line[at];
          out[to] = v * 2; gained += v * 2; open = false;
          merged.push(to); trace.push({ from, to, merge: true });
          moved = true;
        } else {
          at++;
          const to = line[at];
          out[to] = v; open = true;
          trace.push({ from, to, merge: false });
          if (to !== from) moved = true;
        }
      }
    }
    return { cells: out, gained, trace, merged, moved };
  }

  // a new tile on a random empty cell: a 2 nine times in ten, otherwise a 4
  function spawn(cells, rnd = Math.random) {
    const free = [];
    for (let i = 0; i < N; i++) if (!cells[i]) free.push(i);
    if (!free.length) return null;
    const at = free[Math.floor(rnd() * free.length)];
    const value = rnd() < 0.9 ? 2 : 4;
    cells[at] = value;
    return { at, value };
  }

  function canMove(cells) {
    for (let i = 0; i < N; i++) {
      if (!cells[i]) return true;
      const r = Math.floor(i / SIZE), c = i % SIZE;
      if (c < SIZE - 1 && cells[i] === cells[i + 1]) return true;
      if (r < SIZE - 1 && cells[i] === cells[i + SIZE]) return true;
    }
    return false;
  }

  const highest = cells => cells.reduce((m, v) => Math.max(m, v), 0);

  // a fresh game: two starting tiles
  function create(rnd = Math.random) {
    const cells = empty();
    spawn(cells, rnd); spawn(cells, rnd);
    return { v: VERSION, cells, score: 0, moves: 0, over: false };
  }

  // one full turn: slide, then (only if the board changed) a new tile, then check for the end.
  // Returns null when the move changes nothing, so the caller knows not to spend a turn.
  function play(game, dir, rnd = Math.random) {
    if (game.over || !DIRS.includes(dir)) return null;
    const s = slide(game.cells, dir);
    if (!s.moved) return null;
    const cells = s.cells;
    const spawned = spawn(cells, rnd);
    const next = { v: VERSION, cells, score: game.score + s.gained, moves: game.moves + 1, over: false };
    next.over = !canMove(cells);
    return { game: next, trace: s.trace, merged: s.merged, gained: s.gained, spawned };
  }

  function restore(raw) {
    if (!raw || typeof raw !== 'object' || raw.v !== VERSION || !valid(raw.cells)) return null;
    const score = Number.isFinite(raw.score) && raw.score >= 0 ? raw.score : 0;
    const moves = Number.isInteger(raw.moves) && raw.moves >= 0 ? raw.moves : 0;
    const cells = raw.cells.slice();
    return { v: VERSION, cells, score, moves, over: !canMove(cells) };
  }

  root.Twenty48 = { SIZE, N, VERSION, DIRS, slide, spawn, canMove, highest, create, play, restore, valid };
})(typeof window !== 'undefined' ? window : globalThis);
