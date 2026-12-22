/* quiet time — cat nap: the page.
   Holds a game for each difficulty, turns taps, drags and keys into marks and cats (every change
   can be undone), draws the board, asks the worker for new puzzles and saves everything locally.
   No scores, lives or countdowns; a finished puzzle simply goes to sleep. Puzzles shared with
   friends use this same board, with their games and clocks kept by together.js. */
(function (root) {
  'use strict';
  const E = root.CatNapEngine, H = root.CatNapHints, C = root.CatNapCats;
  const KEY = 'lg-catnap';
  const HISTORY_KEEP = 300;
  const LEVELS = E.LEVEL_ORDER;
  const DEFAULTS = { auto: true, conflicts: true, patterns: false, timer: false, mode: 'x', pieces: 'cats' };

  // a muted botanical palette; names are used in hints
  const PALETTE = [
    ['sage', '#afc3a2'], ['moss', '#8fa57a'], ['rose', '#d7a6a1'], ['peach', '#e6b89c'], ['gold', '#d9c27a'],
    ['lavender', '#b9b2c9'], ['blue', '#a8c0c8'], ['terracotta', '#c98f6b'], ['olive', '#c4ca8f'], ['mauve', '#b38b9e'],
    ['teal', '#7f9e98'], ['bark', '#a6896f']
  ];

  let cn = null;      // { level, settings, byLevel, ready, bankUsed }
  let ui = { focus: 0, hint: null, loading: false, tap: null, drag: null, look: null, lookFor: null };
  let shared = null;  // today's puzzle or a round with friends (together.js) while one is open
  const game = () => shared ? shared.game : cn.byLevel[cn.level];
  const $id = id => document.getElementById(id);

  // ---------------------------------------------------------------- saving
  function puzzleOk(p) {
    if (!p || typeof p !== 'object' || !LEVELS.includes(p.level)) return false;
    try { return E.validate(p).length === 0; } catch { return false; }
  }
  const cellList = (xs, n) => Array.isArray(xs) ? [...new Set(xs.filter(i => Number.isInteger(i) && i >= 0 && i < n * n))] : [];
  function load() {
    let raw = {};
    try { raw = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { raw = {}; }
    const out = { level: LEVELS.includes(raw.level) ? raw.level : 'hard', settings: { ...DEFAULTS }, byLevel: {}, ready: {}, bankUsed: Array.isArray(raw.bankUsed) ? raw.bankUsed.slice(-40) : [] };
    if (raw.settings && typeof raw.settings === 'object') for (const k of Object.keys(DEFAULTS)) if (typeof raw.settings[k] === typeof DEFAULTS[k]) out.settings[k] = raw.settings[k];
    for (const l of LEVELS) {
      const g = raw.byLevel?.[l];
      if (g && puzzleOk(g.puzzle) && g.puzzle.level === l) {
        const n = g.puzzle.n;
        out.byLevel[l] = {
          puzzle: g.puzzle, cats: cellList(g.cats, n), marks: cellList(g.marks, n),
          history: Array.isArray(g.history) ? g.history.filter(h => typeof h === 'string').slice(-HISTORY_KEEP) : [],
          elapsed: Number.isFinite(g.elapsed) ? g.elapsed : 0, solved: !!g.solved
        };
      }
      if (raw.ready?.[l] && puzzleOk(raw.ready[l]) && raw.ready[l].level === l) out.ready[l] = raw.ready[l];
    }
    return out;
  }
  function save() {
    if (!cn) return;
    if (shared) S.save(shared);
    const out = { v: 1, level: cn.level, settings: cn.settings, byLevel: {}, ready: cn.ready, bankUsed: cn.bankUsed.slice(-40) };
    for (const l of LEVELS) { const g = cn.byLevel[l]; if (g) out.byLevel[l] = { ...g, history: g.history.slice(-HISTORY_KEEP) }; }
    try { localStorage.setItem(KEY, JSON.stringify(out)); } catch { /* storage full or blocked: keep playing */ }
  }

  // ---------------------------------------------------------------- puzzles (worker, with a fallback)
  let worker = null, jobs = new Map(), jobSeq = 0;
  function fromBank(level) {
    const bank = (root.CatNapBank && root.CatNapBank[level]) || [];
    if (!bank.length) return null;
    const fresh = bank.filter(p => !cn.bankUsed.includes(p.id));
    const p = (fresh.length ? fresh : bank)[Math.floor(Math.random() * (fresh.length || bank.length))];
    cn.bankUsed.push(p.id);
    return p;
  }
  function makePuzzle(level) {
    const seed = E.newSeed();
    if (worker === null) {
      try {
        worker = new Worker('catnap-worker.js');
        worker.onmessage = e => { const done = jobs.get(e.data.job); jobs.delete(e.data.job); done?.(e.data.puzzle); };
        worker.onerror = () => { worker = false; for (const [, done] of jobs) done(null); jobs.clear(); };
      } catch { worker = false; }
    }
    return new Promise(resolve => {
      let settled = false;
      const finish = p => { if (settled) return; settled = true; resolve(p && puzzleOk(p) ? p : fromBank(level)); };
      if (!worker) {
        // no worker (opened from a file, say): a short, bounded try here, then the bank
        setTimeout(() => { let p = null; try { p = E.generate(level, seed, { maxMs: 1500 }).puzzle; } catch { p = null; } finish(p); }, 30);
        return;
      }
      const job = ++jobSeq;
      jobs.set(job, finish);
      worker.postMessage({ job, level, seed });
      // if it takes too long, use a puzzle that was made and checked earlier; never a weaker one
      setTimeout(() => { if (!settled) { jobs.delete(job); finish(null); } }, 9000);
    });
  }
  const prefetching = {};
  function prefetch(level) {
    if (cn.ready[level] || prefetching[level]) return;
    prefetching[level] = true;
    makePuzzle(level).then(p => { prefetching[level] = false; if (p && cn && p.id !== cn.byLevel[level]?.puzzle.id) { cn.ready[level] = p; save(); } });
  }
  const freshGame = puzzle => ({ puzzle, cats: [], marks: [], history: [], elapsed: 0, solved: false });
  async function newPuzzle(level) {
    ui.hint = null; ui.tap = null; ui.focus = 0;
    if (cn.ready[level]) { cn.byLevel[level] = freshGame(cn.ready[level]); cn.ready[level] = null; }
    else {
      ui.loading = true; if (cn.level === level && !shared) render();
      const p = await makePuzzle(level);
      ui.loading = false;
      if (!p) { if (cn.level === level && !shared) { render(); note('that puzzle would not come together. try new puzzle again.'); } return; }
      cn.byLevel[level] = freshGame(p);
    }
    save();
    if (cn.level === level && !shared) render();
    prefetch(level);
  }

  // ---------------------------------------------------------------- looks: colours and cats per region (cosmetic, from the puzzle id)
  function lab(hex) {
    const v = [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16) / 255).map(c => c > .04045 ? ((c + .055) / 1.055) ** 2.4 : c / 12.92);
    const [x, y, z] = [(v[0] * .4124 + v[1] * .3576 + v[2] * .1805) / .95047, v[0] * .2126 + v[1] * .7152 + v[2] * .0722, (v[0] * .0193 + v[1] * .1192 + v[2] * .9505) / 1.08883];
    const f = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
    return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
  }
  const LABS = PALETTE.map(([, h]) => lab(h));
  const dE = (a, b) => Math.hypot(LABS[a][0] - LABS[b][0], LABS[a][1] - LABS[b][1], LABS[a][2] - LABS[b][2]);
  function shade(hex, k) {
    return '#' + [1, 3, 5].map(i => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k))).toString(16).padStart(2, '0')).join('');
  }
  function seededShuffle(rand, a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  // colours chosen so regions that touch look as different as the palette allows
  function looksFor(p) {
    if (ui.lookFor === p.id + p.regions) return ui.look;
    const n = p.n, reg = E.decodeRegions(p.regions), rand = E.rngFrom('looks:' + p.id);
    const touch = new Map();
    for (let i = 0; i < n * n; i++) {
      const r = Math.floor(i / n), c = i % n;
      for (const [dr, dc, w] of [[0, 1, 1], [1, 0, 1], [1, 1, .35], [1, -1, .35]]) {
        const rr = r + dr, cc = c + dc;
        if (rr >= n || cc < 0 || cc >= n) continue;
        const a = reg[i], b = reg[rr * n + cc];
        if (a === b) continue;
        const k = Math.min(a, b) * 16 + Math.max(a, b);
        touch.set(k, (touch.get(k) || 0) + w);
      }
    }
    const cost = perm => { let s = 0; for (const [k, w] of touch) s += w / Math.max(1, dE(perm[k >> 4], perm[k & 15])) ** 2; return s; };
    let best = null, bestCost = Infinity;
    for (let t = 0; t < 6; t++) {
      let perm = seededShuffle(rand, [...Array(PALETTE.length).keys()]);
      let c0 = cost(perm);
      for (let it = 0; it < 500; it++) {
        const a = Math.floor(rand() * n), b = Math.floor(rand() * PALETTE.length);
        if (a === b) continue;
        const q = perm.slice(); [q[a], q[b]] = [q[b], q[a]];
        const c1 = cost(q);
        if (c1 <= c0) { perm = q; c0 = c1; }
      }
      if (c0 < bestCost) { best = perm; bestCost = c0; }
    }
    const cats = seededShuffle(rand, [...Array(C.CATS.length).keys()]);
    ui.look = { colour: g => PALETTE[best[g]][1], name: g => PALETTE[best[g]][0], pattern: g => best[g], cat: g => cats[g] };
    ui.lookFor = p.id + p.regions;
    return ui.look;
  }

  // ---------------------------------------------------------------- reading the board
  function derived() {
    const g = game(), p = g.puzzle, n = p.n, reg = E.decodeRegions(p.regions), geo = geoFor(p);
    const cats = new Set(g.cats), marks = new Set(g.marks), auto = new Set();
    if (cn.settings.auto) for (const i of cats) for (const j of geo.sees[i]) if (!cats.has(j)) auto.add(j);
    const clash = new Set();
    for (const u of geo.units) { const here = u.cells.filter(i => cats.has(i)); if (here.length > 1) here.forEach(i => clash.add(i)); }
    for (const i of cats) for (const j of geo.neighbours[i]) if (cats.has(j)) { clash.add(i); clash.add(j); }
    return { p, n, reg, geo, cats, marks, auto, clash };
  }
  let geoCache = null;
  function geoFor(p) { if (geoCache?.key !== p.id + p.regions) geoCache = { key: p.id + p.regions, geo: E.geometry(p.n, E.decodeRegions(p.regions)) }; return geoCache.geo; }
  const isSolved = g => { const ans = g.puzzle.solution.map((c, r) => r * g.puzzle.n + c); return g.cats.length === g.puzzle.n && ans.every(i => g.cats.includes(i)); };

  // ---------------------------------------------------------------- changing the board
  const snap = () => JSON.stringify({ c: game().cats, m: game().marks });
  function remember() { const g = game(); g.history.push(snap()); if (g.history.length > HISTORY_KEEP) g.history.shift(); }
  function restore(json) { const s = JSON.parse(json), g = game(); g.cats = s.c; g.marks = s.m; }
  function changed() {
    const g = game();
    ui.hint = null;
    const was = g.solved;
    g.solved = isSolved(g);
    if (g.solved && !was && shared) S.tick(shared);
    save(); paint();
    if (g.solved && !was) finish();
  }
  function setCat(i, on) {
    const g = game();
    g.cats = g.cats.filter(x => x !== i);
    if (on) { g.cats.push(i); g.marks = g.marks.filter(x => x !== i); }
  }
  function setMark(i, on) { const g = game(); g.marks = g.marks.filter(x => x !== i); if (on && !g.cats.includes(i)) g.marks.push(i); }
  function undo() { const g = game(); if (!g || g.solved || !g.history.length) return; restore(g.history.pop()); ui.tap = null; changed(); }
  function reset() {
    const g = game(); if (!g || g.solved || (!g.cats.length && !g.marks.length)) return;
    root.qtConfirm('clear the board?', 'every cat and mark will be taken off. undo can bring them back.', 'clear', () => { remember(); g.cats = []; g.marks = []; changed(); });
  }

  // a tap: in x mode, a cat is lifted, anything else toggles an x; a second tap on the same cell
  // straight after (a double tap) puts the first one back and places a cat instead
  function tapDown(i, e) {
    const g = game(), now = performance.now(), cats = new Set(g.cats);
    const prev = ui.tap;
    if (cn.settings.mode === 'x' && prev && prev.cell === i && now - prev.t < 380 && !prev.wasCat && !prev.dragged && g.history.length === prev.undoLen + 1) {
      restore(g.history.pop());
      remember(); setCat(i, true);
      ui.tap = null; ui.drag = null;
      changed(); return;
    }
    const undoLen = g.history.length;
    let paintMode = null;
    remember();
    if (cats.has(i)) setCat(i, false);
    else if (cn.settings.mode === 'cat') setCat(i, true);
    else { const on = !g.marks.includes(i); setMark(i, on); paintMode = on ? 'mark' : 'erase'; }
    ui.tap = { cell: i, t: now, wasCat: cats.has(i), dragged: false, undoLen };
    ui.drag = paintMode ? { mode: paintMode, last: i, pointer: e?.pointerId } : null;
    changed();
  }
  // pointer moves arrive sparsely when a finger moves fast, so every cell on the straight line
  // from the last one is painted too
  function dragOver(i) {
    const d = ui.drag; if (!d || i === d.last) return;
    const g = game(), n = g.puzzle.n;
    const r0 = Math.floor(d.last / n), c0 = d.last % n, r1 = Math.floor(i / n), c1 = i % n;
    const steps = Math.max(Math.abs(r1 - r0), Math.abs(c1 - c0));
    for (let k = 1; k <= steps; k++) {
      const j = Math.round(r0 + (r1 - r0) * k / steps) * n + Math.round(c0 + (c1 - c0) * k / steps);
      if (!g.cats.includes(j)) setMark(j, d.mode === 'mark');
    }
    d.last = i; if (ui.tap) ui.tap.dragged = true;
    changed();
  }
  function keyAction(i, what) {
    const g = game(); if (!g || g.solved) return;
    const has = g.cats.includes(i);
    remember();
    if (what === 'cat') setCat(i, !has);
    else if (what === 'x') { if (has) setCat(i, false); else setMark(i, !g.marks.includes(i)); }
    else { setCat(i, false); setMark(i, false); }
    ui.tap = null; changed();
  }

  // ---------------------------------------------------------------- hints
  function askHint(sure) {
    const g = game(); if (!g || g.solved) return;
    if (shared && !S.hintsOf(g) && !sure) { root.qtConfirm('use a hint?', 'each one is counted next to your time.', 'show a hint', () => { if (game() === g) askHint(true); }, null, 'not yet'); return; }
    if (shared) S.hint(shared, snap());
    const look = looksFor(g.puzzle);
    const h = H.hint(g.puzzle, { cats: g.cats, marks: g.marks }, { auto: cn.settings.auto, names: Array.from({ length: g.puzzle.n }, (_, k) => look.name(k)) });
    ui.hint = h; paint();
  }
  function applyHint() {
    const h = ui.hint, g = game(); if (!h || !g) return;
    const d = derived();
    remember();
    if (h.kind === 'step') {
      if (h.place != null) setCat(h.place, true);
      for (const i of h.elim) if (!d.cats.has(i) && !d.auto.has(i)) setMark(i, true);
    } else if (h.fix) {
      if (h.fix.removeCat != null) setCat(h.fix.removeCat, false);
      if (h.fix.removeMark != null) setMark(h.fix.removeMark, false);
    }
    ui.tap = null; changed();
  }

  // ---------------------------------------------------------------- drawing
  const word = (one, many, k) => k === 1 ? one : many;
  const pieceWord = k => cn.settings.pieces === 'stars' ? word('star', 'stars', k) : word('cat', 'cats', k);
  function boardSVG(p) {
    const n = p.n, reg = E.decodeRegions(p.regions), look = looksFor(p), S = 100, G = 7, R = 13, W = n * S;
    const at = (r, c) => (r < 0 || c < 0 || r >= n || c >= n) ? -1 : reg[r * n + c];
    let under = '', tiles = '', pats = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const g = at(r, c), x = c * S, y = r * S, col = look.colour(g), seam = shade(col, .86);
      // within a region, the gaps are bridged in a slightly deeper shade; between regions the
      // dark board shows through, so where a region ends never depends on colour alone
      if (at(r, c + 1) === g) under += `<rect x="${x + S - G / 2 - R}" y="${y + G / 2}" width="${G + 2 * R}" height="${S - G}" fill="${seam}"/>`;
      if (at(r + 1, c) === g) under += `<rect x="${x + G / 2}" y="${y + S - G / 2 - R}" width="${S - G}" height="${G + 2 * R}" fill="${seam}"/>`;
      if (at(r, c + 1) === g && at(r + 1, c) === g && at(r + 1, c + 1) === g) under += `<rect x="${x + S - G / 2 - R}" y="${y + S - G / 2 - R}" width="${G + 2 * R}" height="${G + 2 * R}" fill="${seam}"/>`;
      tiles += `<rect x="${x + G / 2}" y="${y + G / 2}" width="${S - G}" height="${S - G}" rx="${R}" fill="${col}"/>`;
      if (cn.settings.patterns) pats += `<rect x="${x + G / 2}" y="${y + G / 2}" width="${S - G}" height="${S - G}" rx="${R}" fill="url(#cn-p${look.pattern(g)})"/>`;
    }
    const defs = cn.settings.patterns ? `<defs>${patternDefs()}</defs>` : '';
    return `<svg class="cn-board-svg" viewBox="${-G / 2} ${-G / 2} ${W + G} ${W + G}" aria-hidden="true" focusable="false">${defs}<rect x="${-G / 2}" y="${-G / 2}" width="${W + G}" height="${W + G}" rx="${R + 2}" class="cn-plate"/>${under}${tiles}${pats}</svg>`;
  }
  // twelve quiet textures, one per palette colour, for the patterns setting
  function patternDefs() {
    const ink = 'stroke="#2a3a2b" stroke-opacity=".38" stroke-width="3" fill="none"', dot = 'fill="#2a3a2b" fill-opacity=".34"';
    const P = [
      `<circle cx="10" cy="10" r="3.2" ${dot}/>`,
      `<path d="M0 20L20 0M-5 5L5-5M15 25L25 15" ${ink}/>`,
      `<path d="M0 10h20" ${ink}/>`,
      `<path d="M10 0v20" ${ink}/>`,
      `<path d="M0 0L20 20M20 0L0 20" ${ink} stroke-width="2.2"/>`,
      `<circle cx="10" cy="10" r="5" ${ink} stroke-width="2.4"/>`,
      `<path d="M0 14q5-8 10 0t10 0" ${ink}/>`,
      `<path d="M10 4l6 11H4z" ${dot}/>`,
      `<path d="M0 0L20 20" ${ink}/>`,
      '',
      `<path d="M0 5h20M0 15h20" ${ink} stroke-width="1.6"/>`,
      `<rect x="6" y="6" width="8" height="8" ${dot}/>`
    ];
    return P.map((d, k) => `<pattern id="cn-p${k}" width="20" height="20" patternUnits="userSpaceOnUse">${d}</pattern>`).join('');
  }
  const X_SVG = cls => `<svg class="cn-x ${cls}" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><path class="cn-x-edge" d="M32 32L68 68M68 32L32 68"/><path class="cn-x-ink" d="M32 32L68 68M68 32L32 68"/></svg>`;

  let lastCells = [];
  function render() {
    const host = $id('cnHost'); if (!host) return;
    const g = game();
    if ($id('cnLevel')) $id('cnLevel').value = shared ? shared.level : cn.level;
    syncSettings();
    const away = !!shared && (!g || !!g.pausedAt);  // not started, or paused
    $id('cn').classList.toggle('cn-waiting', away);
    if (away) { S.drawCard(shared, host); drawHint(); drawDone(); updateTools(); tickTimer(); return; }
    if (!g || ui.loading) {
      host.innerHTML = `<div class="cn-loading">setting out a ${cn.level} puzzle…</div>`;
      updateTools(); return;
    }
    const p = g.puzzle, n = p.n;
    C.ensureDefs();
    host.innerHTML = `<div class="cn-board" id="cnBoard" style="--n:${n}" role="grid" aria-label="cat nap board, ${n} by ${n}">${boardSVG(p)}<div class="cn-cells" id="cnCells" style="inset:${(350 / (n * 100 + 7)).toFixed(4)}%">${Array.from({ length: n }, (_, r) => `<div class="cn-row" role="row">${Array.from({ length: n }, (_, c) => `<button type="button" class="cn-cell" role="gridcell" data-i="${r * n + c}" tabindex="-1"></button>`).join('')}</div>`).join('')}</div></div>`;
    lastCells = [];
    attachBoard();
    paint();
  }

  // update cells in place, so focus and pointer capture survive every change
  function paint() {
    const g = game(), cells = $id('cnCells');
    if (!g || !cells) { updateTools(); return; }
    const d = derived(), look = looksFor(g.puzzle), h = ui.hint;
    const hintArea = new Set(h?.cells || []), hintFocus = new Set(h?.focus || []), hintElim = new Set(h?.kind === 'step' ? h.elim : []);
    if (h?.kind === 'step' && h.place != null) hintFocus.add(h.place);
    const stars = cn.settings.pieces === 'stars';
    const buttons = cells.querySelectorAll('[data-i]');
    if (ui.focus >= d.n * d.n) ui.focus = 0;
    buttons.forEach(b => {
      const i = +b.dataset.i, r = Math.floor(i / d.n), c = i % d.n;
      const isCat = d.cats.has(i), isMark = d.marks.has(i), isAuto = !isCat && !isMark && d.auto.has(i);
      const content = isCat ? (stars ? C.starSVG() : C.catSVG(look.cat(d.reg[i]))) : isMark ? X_SVG('cn-x-manual') : isAuto ? X_SVG('cn-x-auto') : hintElim.has(i) ? X_SVG('cn-x-preview') : '';
      const cls = ['cn-cell', isCat ? 'has-cat' : '', cn.settings.conflicts && d.clash.has(i) ? 'clash' : '', hintArea.has(i) ? 'hint-area' : '', hintFocus.has(i) ? 'hint-focus' : '', hintElim.has(i) ? 'hint-elim' : ''].filter(Boolean).join(' ');
      const key = cls + '|' + content.length + content.slice(0, 60) + (isCat ? look.cat(d.reg[i]) : '');
      if (lastCells[i] !== key) {
        b.className = cls; b.innerHTML = content; lastCells[i] = key;
        const what = isCat ? (stars ? 'star' : 'cat') : isMark ? 'marked x' : isAuto ? 'ruled out by a ' + (stars ? 'star' : 'cat') : 'empty';
        b.setAttribute('aria-label', `row ${r + 1}, column ${c + 1}, ${look.name(d.reg[i])}, ${what}${cn.settings.conflicts && d.clash.has(i) ? ', clashes' : ''}`);
      }
      b.tabIndex = i === ui.focus ? 0 : -1;
    });
    $id('cnBoard').classList.toggle('asleep', g.solved);
    $id('cnBoard').classList.toggle('stars', stars);
    const count = $id('cnCount');
    if (count) count.textContent = `${g.cats.length} / ${d.n} ${pieceWord(d.n)}`;
    drawHint(); drawDone(); updateTools(); tickTimer();
  }

  function drawHint() {
    const box = $id('cnHint'); if (!box) return;
    const h = ui.hint;
    if (!h) { box.innerHTML = ''; box.hidden = true; return; }
    box.hidden = false;
    const stars = cn.settings.pieces === 'stars';
    let msg = h.message;
    if (stars) msg = msg.replace(/\bcats\b/g, 'stars').replace(/\bcat\b/g, 'star').replace(/nap there/, 'shine there').replace(/nowhere to nap/, 'nowhere to go').replace(/sleeps in/g, 'shines in').replace(/must sleep in/g, 'must shine in');
    const canApply = h.kind === 'step' || h.fix;
    const label = h.kind === 'step' ? (h.place != null ? (stars ? 'place the star' : 'place the cat') : 'mark them') : (h.fix?.removeCat != null ? (stars ? 'lift the star' : 'lift the cat') : 'clear that mark');
    box.innerHTML = `<p class="cn-hint-text">${msg}</p><div class="cn-hint-actions">${canApply && h.kind !== 'solved' ? `<button class="pill" type="button" id="cnApply">${label}</button>` : ''}<button class="pill" type="button" id="cnDismiss">${h.kind === 'solved' ? 'ok' : 'dismiss'}</button></div>`;
    const a = $id('cnApply'); if (a) a.onclick = applyHint;
    $id('cnDismiss').onclick = () => { ui.hint = null; paint(); };
  }
  function drawDone() {
    const box = $id('cnDone'), g = game(); if (!box) return;
    if (!g?.solved) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    if (shared) { S.drawDone(shared, box); return; }
    const t = cn.settings.timer ? ` <span class="cn-done-time">${clock(g.elapsed)}</span>` : '';
    box.innerHTML = `<p class="cn-done-title">${cn.settings.pieces === 'stars' ? 'all the stars are out.' : 'everyone’s tucked in.'}${t}</p><button class="pill" type="button" id="cnAgain">new puzzle</button>`;
    $id('cnAgain').onclick = () => newPuzzle(cn.level);
  }
  function finish() { ui.hint = null; ui.tap = null; ui.drag = null; paint(); if (shared) S.solved(shared); }
  function note(text) { ui.hint = { kind: 'problem', message: text }; drawHint(); }

  function updateTools() {
    const g = game(), busy = ui.loading || !g || (!!shared && !!g.pausedAt);
    const set = (id, on) => { const b = $id(id); if (b) b.disabled = !on; };
    set('cnUndo', !busy && !g.solved && g.history.length > 0);
    set('cnReset', !busy && !g.solved && (g.cats.length > 0 || g.marks.length > 0));
    set('cnHintBtn', !busy && !g.solved);
    for (const m of ['x', 'cat']) { const b = $id('cnMode-' + m); if (b) b.setAttribute('aria-pressed', String(cn.settings.mode === m)); }
    const cm = $id('cnMode-cat'); if (cm) cm.textContent = cn.settings.pieces === 'stars' ? 'star' : 'cat';
    const rules = $id('cnRules');
    if (rules) rules.innerHTML = cn.settings.pieces === 'stars'
      ? '<span>one star per color</span><span>one per row and column</span><span>stars can’t touch</span>'
      : '<span>one cat per color</span><span>one per row and column</span><span>cats can’t touch</span>';
  }

  // ---------------------------------------------------------------- with friends
  // the daily boards come from a file made ahead of time, loaded only when one is opened
  let dailyFile = null;
  function loadDaily() {
    if (root.CatNapDaily) return Promise.resolve();
    return dailyFile ||= new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'catnap-daily.js'; s.onload = resolve;
      s.onerror = () => { dailyFile = null; s.remove(); reject(new Error('today’s puzzle couldn’t load. check the connection and try again.')); };
      document.head.append(s);
    });
  }
  const answer = p => p.solution.map((c, r) => r * p.n + c);
  const S = root.QtTogether.create({
    id: 'catnap', name: 'cat nap', levels: Object.fromEntries(LEVELS.map(l => [l, l])),
    about: p => `${p.level}, ${p.n} by ${p.n}. everyone gets this same board.`,
    rules: 'your clock runs from start until the last cat is down.',
    doneTitle: () => cn.settings.pieces === 'stars' ? 'all the stars are out.' : 'everyone’s tucked in.',
    daily: async (level, i) => { await loadDaily(); return root.CatNapDaily.at(level, i); },
    make: level => makePuzzle(level),
    pack: p => ({ level: p.level, n: p.n, regions: p.regions, solution: p.solution }),
    unpack: (p, code) => puzzleOk(p) ? { v: 1, id: code, level: p.level, n: p.n, regions: p.regions, solution: p.solution } : null,
    same: (g, p) => g.puzzle?.regions === p.regions && Array.isArray(g.cats) && Array.isArray(g.marks) && Array.isArray(g.history),
    fresh: p => freshGame(p),
    finished: (g, p) => { g.cats = answer(p); },
    showing: () => !!$id('cn') && !!shared,
    render: () => render(), paint: () => paint(),
    take: v => { shared = v; ui.hint = null; render(); }
  });

  // ---------------------------------------------------------------- timer (counts up, never down; only shown if asked for)
  const clock = root.QtTogether.clock;
  let ticker = 0;
  function tickTimer() {
    const t = $id('cnTimer'), g = game();
    if (t) { t.hidden = !g || !(shared || cn.settings.timer); if (g) t.textContent = clock(g.elapsed); }
    const p = $id('cnPause'); if (p) p.hidden = !shared || !g || g.solved || !!g.pausedAt;
  }
  function startTicker() {
    clearInterval(ticker);
    let n = 0;
    ticker = setInterval(() => {
      if (!$id('cn')) { clearInterval(ticker); save(); return; }
      const g = game();
      if (shared) { if (g && !g.solved) { S.tick(shared); tickTimer(); } return; }  // a shared clock keeps going when you leave, and stops only for the pause button
      if (!g || g.solved || ui.loading || document.hidden) return;
      g.elapsed += 1; tickTimer();
      if (++n % 10 === 0) save();
    }, 1000);
  }

  // ---------------------------------------------------------------- input
  function cellAt(x, y) { const el = document.elementFromPoint(x, y)?.closest?.('#cnCells [data-i]'); return el ? +el.dataset.i : -1; }
  function attachBoard() {
    const board = $id('cnBoard');
    board.addEventListener('pointerdown', e => {
      const b = e.target.closest('[data-i]'); if (!b || game().solved) return;
      if (e.button !== 0 || (e.ctrlKey && e.pointerType === 'mouse')) return;  // control-click is a right click on a mac
      e.preventDefault();
      ui.focus = +b.dataset.i;  // roving focus follows the pointer without showing a keyboard ring
      try { board.setPointerCapture(e.pointerId); } catch { }
      tapDown(+b.dataset.i, e);
    });
    const end = () => { ui.drag = null; };
    board.addEventListener('pointermove', e => {
      if (!ui.drag || ui.drag.pointer !== e.pointerId) return;
      if (!(e.buttons & 1)) return end();  // the release was missed (it can land outside the page): hovering must never mark
      const i = cellAt(e.clientX, e.clientY); if (i >= 0) dragOver(i);
    });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) board.addEventListener(ev, end);
    // right click places or lifts a cat, for mice
    board.addEventListener('contextmenu', e => { const b = e.target.closest('[data-i]'); e.preventDefault(); if (b && !game().solved) { ui.focus = +b.dataset.i; keyAction(+b.dataset.i, 'cat'); } });
    board.addEventListener('click', e => e.preventDefault());
    board.addEventListener('keydown', e => {
      const b = e.target.closest('[data-i]'); if (!b) return;
      const n = game().puzzle.n, i = +b.dataset.i, r = Math.floor(i / n), c = i % n;
      const move = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
      if (move) {
        e.preventDefault();
        const rr = Math.max(0, Math.min(n - 1, r + move[0])), cc = Math.max(0, Math.min(n - 1, c + move[1]));
        ui.focus = rr * n + cc; paint(); $id('cnCells').querySelector(`[data-i="${ui.focus}"]`).focus();
        return;
      }
      const k = e.key.toLowerCase();
      if (k === ' ' || k === 'x') { e.preventDefault(); keyAction(i, cn.settings.mode === 'cat' && k === ' ' ? 'cat' : 'x'); }
      else if (k === 'enter' || k === 'c' || k === 's') { e.preventDefault(); keyAction(i, 'cat'); }
      else if (k === 'backspace' || k === 'delete') { e.preventDefault(); keyAction(i, 'clear'); }
    });
  }
  function pageKeys(e) {
    if (!$id('cnBoard') || e.target.closest?.('select,input,textarea') || document.querySelector('.qt-modal')) return;
    const k = e.key.toLowerCase();
    if ((k === 'z' && (e.metaKey || e.ctrlKey)) || (k === 'u' && !e.metaKey && !e.ctrlKey)) { e.preventDefault(); undo(); }
    else if (k === 'h' && !e.metaKey && !e.ctrlKey) { e.preventDefault(); askHint(); }
  }

  // ---------------------------------------------------------------- settings
  const SETTING_LABELS = [
    ['auto', 'mark around each cat automatically'],
    ['conflicts', 'outline cats that clash'],
    ['patterns', 'add a texture to each color'],
    ['timer', 'show a timer'],
    ['stars', 'place stars instead of cats']
  ];
  function syncSettings() {
    for (const [k] of SETTING_LABELS) {
      const box = $id('cnSet-' + k); if (!box) continue;
      box.checked = k === 'stars' ? cn.settings.pieces === 'stars' : !!cn.settings[k];
    }
  }
  function changeSetting(k, on) {
    if (k === 'stars') cn.settings.pieces = on ? 'stars' : 'cats';
    else cn.settings[k] = on;
    save();
    if (k === 'patterns') render(); else { lastCells = []; ui.hint = null; paint(); }
  }

  // ---------------------------------------------------------------- the page
  const unfinished = () => { const g = game(); return g && !g.solved && (g.cats.length || g.marks.length); };
  function drawCatNap() {
    if (!cn) cn = load();
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    S.close(); shared = null;
    const together = params.has('daily') || params.has('round'), isRound = params.has('round');
    ui = { focus: 0, hint: null, loading: false, tap: null, drag: null, look: null, lookFor: null };
    root.layout('cat nap', '', `
      <div class="cn" id="cn">
        <div class="cn-bar">
          ${isRound ? '' : `<select class="pill" id="cnLevel" aria-label="difficulty">${LEVELS.map(l => `<option value="${l}">${l}</option>`).join('')}</select>`}
          <span class="cn-timer" id="cnTimer" hidden aria-label="time spent"></span>
          <button class="pill" id="cnPause" type="button" hidden>pause</button>
          ${together ? '' : '<button class="pill" id="cnNew" type="button">new puzzle</button>'}
          <span class="tg-ways">${together && !isRound ? '' : '<button class="pill" id="cnDaily" type="button">today’s puzzle</button>'}${root.QtAccount.ready && !isRound ? '<button class="pill" id="cnRound" type="button">play together</button>' : ''}${together ? '<button class="pill" id="cnSolo" type="button">on my own</button>' : ''}</span>
        </div>
        <p class="cn-rules" id="cnRules"></p>
        <p class="cn-count" id="cnCount" aria-live="polite"></p>
        <div class="cn-host" id="cnHost"></div>
        <div class="cn-done" id="cnDone" role="status" hidden></div>
        <div class="cn-tools">
          <span class="cn-mode" role="group" aria-label="a single tap places">
            <span class="cn-mode-label" aria-hidden="true">tap:</span>
            <button class="pill" type="button" id="cnMode-x" aria-pressed="true">x</button>
            <button class="pill" type="button" id="cnMode-cat" aria-pressed="false">cat</button>
          </span>
          <button class="pill" id="cnUndo" type="button">undo</button>
          <button class="pill" id="cnReset" type="button">reset</button>
          <button class="pill" id="cnHintBtn" type="button">hint</button>
        </div>
        <div class="cn-hint" id="cnHint" aria-live="polite" hidden></div>
        <details class="cn-more">
          <summary>settings</summary>
          <div class="cn-settings">${SETTING_LABELS.map(([k, label]) => `<label><input type="checkbox" id="cnSet-${k}"> ${label}</label>`).join('')}</div>
        </details>
        <details class="cn-more">
          <summary>how to play</summary>
          <ul class="cn-help">
            <li>each color, row and column holds exactly one cat, and no two cats touch, not even at a corner.</li>
            <li>tap a cell to mark it with an x (a cell you know is empty). double tap to place a cat; tap a cat to lift it. drag across cells to mark or clear several.</li>
            <li>prefer not to double tap? set <em>tap</em> to <em>cat</em>. with a mouse, right click also places a cat.</li>
            <li>keys: arrows move, space or x marks, enter or c places a cat, delete clears, u undoes, h asks for a hint.</li>
            <li>a hint shows the next thing that can be worked out, and why. nothing is counted against you.</li>
            <li>today’s puzzle is the same board for everyone and changes at midnight, new york time. its clock keeps running from start until you finish, even if you leave, unless you pause it.</li>
          </ul>
        </details>
      </div>`);
    const on = (id, fn) => { const b = $id(id); if (b) b.onclick = fn; };
    on('cnDaily', () => { location.hash = '#catnap?daily'; });
    on('cnPause', () => { ui.hint = null; ui.tap = null; ui.drag = null; S.pause(shared); });
    on('cnSolo', () => { location.hash = '#catnap'; });
    on('cnRound', () => { if (!root.QtAccount.name()) return root.QtAccount.signIn(location.hash); if (!shared) shared = S.open(new URLSearchParams('daily')); S.newRound($id('cnLevel')?.value || shared.level || 'hard'); });
    if ($id('cnLevel')) $id('cnLevel').onchange = e => setLevel(e.target.value);
    if ($id('cnNew')) $id('cnNew').onclick = () => { if (unfinished()) root.qtConfirm('start a new puzzle?', 'this one will be set aside and its marks cleared.', 'new puzzle', () => newPuzzle(cn.level)); else newPuzzle(cn.level); };
    $id('cnUndo').onclick = undo;
    $id('cnReset').onclick = reset;
    $id('cnHintBtn').onclick = () => askHint();
    for (const m of ['x', 'cat']) $id('cnMode-' + m).onclick = () => { cn.settings.mode = m; ui.tap = null; save(); updateTools(); };
    for (const [k] of SETTING_LABELS) $id('cnSet-' + k).onchange = e => changeSetting(k, e.target.checked);
    document.removeEventListener('keydown', pageKeys); document.addEventListener('keydown', pageKeys);
    startTicker();
    if (together) { shared = S.open(params); render(); }
    else if (game()) { render(); prefetch(cn.level); } else newPuzzle(cn.level);
    // bring the game into view under the masthead, as sudoku does
    requestAnimationFrame(() => requestAnimationFrame(() => { const v = document.querySelector('.page .view'); if (v && innerHeight < 1000) scrollTo({ top: v.getBoundingClientRect().top + scrollY - 8 - qtSafeTop(), behavior: 'instant' }); }));
  }
  function setLevel(level) {
    if (shared) { if (LEVELS.includes(level) && level !== shared.level) { ui.hint = null; ui.tap = null; ui.focus = 0; shared = S.setLevel(level); render(); } return; }
    if (!LEVELS.includes(level) || level === cn.level) return;
    cn.level = level; ui.hint = null; ui.tap = null; ui.focus = 0;
    save();
    if (game()) { render(); prefetch(level); } else newPuzzle(level);
  }

  root.drawCatNap = drawCatNap;
  root.CatNapPage = { state: () => cn, ui: () => ui, game, newPuzzle, undo, askHint, applyHint, tapDown, dragOver, keyAction, setLevel, changeSetting, derived };
})(window);
