/* quiet time — 2048: the page.
   Turns arrow keys and swipes into moves through the rules (twenty48-engine.js), draws the board
   with the chosen tile theme (twenty48-themes.js), and saves everything on this device after every
   move. The two looks share one game: switching only redraws the faces.
   Tiles slide with a short transform transition; a merged tile pops gently; a new tile fades in.
   A new key or swipe always finishes the last animation at once, so fast play is never held up. */
(function (root) {
  'use strict';
  const E = root.Twenty48, TH = root.Twenty48Themes;
  const KEY = 'lg-2048', SLIDE_MS = 105, SWIPE_MIN = 24;
  const $id = id => document.getElementById(id);
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------------------------------------------------------------- saving
  // { v, mode, game: {v, cells, score, moves, over}, best, milestone }. There is no undo: every move stands.
  let st = null, solo = null;   // st is what's on the page: the game on this device, or one shared with friends
  function load() {
    let raw = {};
    try { raw = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { raw = {}; }
    const game = E.restore(raw.game) || E.create();
    return {
      v: 1,
      mode: TH.THEMES[raw.mode] ? raw.mode : 'numbers',
      game,
      best: Math.max(Number.isFinite(raw.best) ? raw.best : 0, game.score),
      milestone: !!raw.milestone || E.highest(game.cells) >= 2048,
    };
  }
  function save() {
    const v = T.view();
    if (v) { if (v.game) { v.game.play = { game: st.game, milestone: st.milestone }; T.save(); } if (solo.mode === st.mode) return; solo.mode = st.mode; }
    try { localStorage.setItem(KEY, JSON.stringify(solo)); } catch { /* full or blocked: keep playing */ }
  }

  // ---------------------------------------------------------------- with friends (together.js)
  // everyone gets the same run of luck: the numbers behind each new tile come from the seed and how
  // many moves have been made, so the same moves always meet the same tiles
  const luck = (seed, move) => root.QtTogether.rng('2048 ' + seed + ' ' + move);
  const T = root.QtTogether.create({
    id: '2048', noun: 'game', score: true, levels: { classic: '2048' }, draw: () => drawTwenty48(),
    build: (level, seed) => ({ seed }), begin: ({ seed }) => ({ game: E.create(luck(seed, 0)), milestone: false }),
    about: () => 'everyone starts from the same tiles, and the same moves bring the same new ones.',
    rules: 'one try, and the highest score wins.',
    doneTitle: () => st.game.over ? 'no moves left.' : 'stopped there.'
  });
  const finished = () => !!T.view()?.game?.solved;

  const theme = () => TH.THEMES[st.mode];
  const milestoneNote = mode => mode === 'cupcakes' ? `a ${TH.CUPCAKES.find(c => c.value === 2048).name} cupcake — that’s 2048! keep baking: the game goes on.` : '2048 — lovely. keep going: there’s no top tile.';

  // ---------------------------------------------------------------- drawing
  let tiles = new Map();   // cell index → tile element, as the board stands after the last move
  let pending = null;      // the end of the last move's animation, run early if a new move comes
  let note = '';           // the line under the board
  let noteMoves = 0;       // moves left before a milestone note quietly goes

  function place(el, i) { el.style.setProperty('--r', Math.floor(i / E.SIZE)); el.style.setProperty('--c', i % E.SIZE); }
  function paint(el, v) {
    el.dataset.v = v;
    el.firstChild.innerHTML = theme().face(v);
  }
  function makeTile(i, v, cls) {
    const el = document.createElement('div');
    el.className = 't48-tile' + (cls ? ' ' + cls : '');
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<div class="t48-face"></div>';
    place(el, i); paint(el, v);
    return el;
  }
  // the whole board from scratch: first draw, a new game, a change of look
  function drawAll() {
    settle();
    const layer = $id('t48Tiles'); if (!layer) return;
    layer.textContent = ''; tiles = new Map();
    st.game.cells.forEach((v, i) => { if (v) { const el = makeTile(i, v); layer.append(el); tiles.set(i, el); } });
    drawStatus();
  }
  function settle() { if (pending) { const p = pending; pending = null; clearTimeout(p.timer); p.finish(); } }

  // animate one move: slide every tile to where it went, then (after the slide) merge and spawn
  function animate(result) {
    settle();
    const layer = $id('t48Tiles'); if (!layer) return;
    const next = new Map(), gone = [];
    for (const t of result.trace) {
      const el = tiles.get(t.from); if (!el) continue;
      el.classList.remove('t48-new', 't48-pop');
      place(el, t.to);
      if (t.merge) { el.classList.add('t48-gone'); gone.push(el); } else next.set(t.to, el);
    }
    tiles = next;
    const cells = result.game.cells;
    const finish = () => {
      gone.forEach(el => el.remove());
      for (const i of result.merged) {
        const el = tiles.get(i); if (!el) continue;
        paint(el, cells[i]);
        el.classList.remove('t48-pop'); void el.offsetWidth; el.classList.add('t48-pop');
      }
      if (result.spawned) {
        const el = makeTile(result.spawned.at, result.spawned.value, 't48-new');
        layer.append(el); tiles.set(result.spawned.at, el);
      }
    };
    if (reduced()) finish();
    else pending = { timer: setTimeout(() => { pending = null; finish(); }, SLIDE_MS), finish };
  }

  function drawStatus() {
    const g = st.game;
    $id('t48Score').textContent = g.score.toLocaleString('en-US');
    $id('t48Best').textContent = st.best.toLocaleString('en-US');
    $id('t48Msg').textContent = note;
    const board = $id('t48Board');
    board.setAttribute('aria-label', `2048 board, ${st.mode}. ${describe(g.cells)}. use the arrow keys or swipe to slide the tiles.`);
    const over = $id('t48Over');
    if (g.over && !T.view()) {
      over.hidden = false;
      over.innerHTML = `<div class="t48-card"><p class="t48-card-title">no moves left</p><p>score ${g.score.toLocaleString('en-US')} · highest tile ${E.highest(g.cells).toLocaleString('en-US')}</p><div class="t48-card-actions"><button class="primary" type="button" data-t48="new">new game</button></div></div>`;
    } else { over.hidden = true; over.textContent = ''; }
    for (const b of document.querySelectorAll('[data-t48-mode]')) {
      const on = b.dataset.t48Mode === st.mode;
      b.classList.toggle('active', on); b.setAttribute('aria-pressed', on);
    }
    $id('t48').dataset.theme = st.mode;
    $id('t48Menu').hidden = st.mode !== 'cupcakes';
    if (finished() && $id('t48Stop')) $id('t48Stop').hidden = true;
  }
  function describe(cells) {
    const rows = [];
    for (let r = 0; r < E.SIZE; r++) rows.push(cells.slice(r * E.SIZE, r * E.SIZE + E.SIZE).map(v => v ? theme().label(v).split(',')[0] : 'empty').join(', '));
    return rows.map((r, k) => `row ${k + 1}: ${r}`).join('; ');
  }

  // ---------------------------------------------------------------- playing
  function move(dir) {
    if (!st || $id('t48Board') === null || document.querySelector('.qt-modal')) return;
    if (finished()) return;
    const before = st.game, v = T.view();
    const result = v ? E.play(before, dir, luck(v.game.seed, before.moves + 1)) : E.play(before, dir);
    if (!result) { nudge(dir); return; }
    st.game = result.game;
    st.best = Math.max(st.best, st.game.score);
    if (noteMoves > 0 && --noteMoves === 0) note = '';
    if (!st.milestone && E.highest(st.game.cells) >= 2048) {
      st.milestone = true; noteMoves = 8;
      note = milestoneNote(st.mode);
    }
    save();
    animate(result);
    drawStatus();
    if (v && st.game.over) T.finish({ score: st.game.score });
  }
  // a move that changes nothing: a tiny shake of the board, nothing else
  function nudge(dir) {
    if (reduced()) return;
    const b = $id('t48Board'); if (!b) return;
    b.dataset.nudge = dir; b.classList.remove('t48-nudge'); void b.offsetWidth; b.classList.add('t48-nudge');
  }
  function newGame() {
    if (T.view()) return;
    st.game = E.create(); st.milestone = false; note = ''; noteMoves = 0;
    save(); drawAll();
  }
  function askNewGame() {
    if (st.game.over || st.game.moves === 0) { newGame(); return; }
    root.qtConfirm('start a new game?', 'this board will be cleared. your best score stays.', 'new game', newGame);
  }
  function askStop() {
    if (finished()) return;
    root.qtConfirm('stop here?', `your score of ${st.game.score.toLocaleString('en-US')} will be final.`, 'stop here', () => { if (!finished()) { T.finish({ score: st.game.score }); drawStatus(); } });
  }
  function setMode(mode) {
    if (!TH.THEMES[mode] || mode === st.mode) return;
    st.mode = mode; save();
    // a milestone note that is still showing follows the look
    if (note && noteMoves > 0) note = milestoneNote(mode);
    drawAll();
  }

  const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  function pageKeys(e) {
    if (!$id('t48Board')) { document.removeEventListener('keydown', pageKeys); return; }
    if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('.qt-modal')) return;
    if (e.target.closest && e.target.closest('input, select, textarea')) return;
    const dir = KEYS[e.key];
    if (dir) { e.preventDefault(); move(dir); return; }
  }

  // swipes: one finger (or a mouse drag) across the board; the board never scrolls the page
  function swipes(board) {
    let start = null;
    board.addEventListener('pointerdown', e => {
      if (e.button > 0 || e.target.closest('button')) return;
      start = { x: e.clientX, y: e.clientY, id: e.pointerId };
    });
    const end = e => {
      if (!start || e.pointerId !== start.id) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y; start = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_MIN) return;
      move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
    };
    board.addEventListener('pointerup', end);
    board.addEventListener('pointercancel', () => { start = null; });
    // iPad Safari: keep a swipe on the board from scrolling or zooming the page
    board.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
  }

  // ---------------------------------------------------------------- the page
  function drawTwenty48() {
    solo ||= load();
    const v = T.route();
    if (v && !T.playing(v)) { T.waiting('2048'); return; }
    if (v) { const g = E.restore(v.game.play.game) || E.create(luck(v.game.seed, 0)); st = { v: 1, mode: solo.mode, game: g, best: g.score, milestone: !!v.game.play.milestone }; } else st = solo;
    note = ''; noteMoves = 0; pending = null;
    const cup = TH.THEMES.cupcakes;
    root.layout('2048', '', `
      <div class="t48" id="t48" data-theme="${st.mode}">
        <div class="t48-bar">
          <div class="t48-toggle" role="group" aria-label="tile style">${TH.ORDER.map((id, k) => `${k ? '<span class="t48-sep" aria-hidden="true">|</span>' : ''}<button class="t48-mode" type="button" data-t48-mode="${id}" aria-pressed="false">${TH.THEMES[id].name}</button>`).join('')}</div>
          <p class="t48-tally">score <span id="t48Score">0</span><span${v ? ' hidden' : ''}> · best <span id="t48Best">0</span></span></p>
          ${v ? `<button class="pill" id="t48Stop" type="button"${v.game.solved ? ' hidden' : ''}>stop here</button>` : '<button class="pill" id="t48New" type="button">new game</button>'}
          ${T.ways(v)}
        </div>
        <div class="t48-host">
          <div class="t48-board" id="t48Board" role="application" tabindex="0">
            <div class="t48-grid" aria-hidden="true">${'<i></i>'.repeat(E.N)}</div>
            <div class="t48-tiles" id="t48Tiles"></div>
            <div class="t48-over" id="t48Over" hidden></div>
          </div>
        </div>
        ${T.doneBox(v)}
        <p class="t48-msg" id="t48Msg" aria-live="polite"></p>
        <section class="t48-menu" id="t48Menu" aria-label="the cupcakes, smallest to largest" hidden>
          <p class="t48-menu-title">the menu, smallest to largest</p>
          <ol class="t48-menu-list">${cup.menu.map(c => `<li><img src="${c.src}" alt="" loading="lazy" decoding="async"><span>${c.name}</span></li>`).join('')}</ol>
        </section>
        <details class="t48-more">
          <summary>how to play</summary>
          <ul class="t48-help">
            <li>slide every tile at once with the arrow keys, or swipe on the board.</li>
            <li>two tiles that are the same join into one of the next size up. a tile made in a move won’t join again in that same move.</li>
            <li>after every move that changes the board, a new small tile appears.</li>
            <li>reaching 2048 doesn’t end anything: keep going for 4096, 8192 and beyond. the game ends only when no move is left.</li>
            <li>numbers and cupcakes are the same game; switch whenever you like. everything saves on this device.</li>
          </ul>
        </details>
      </div>`);
    for (const b of document.querySelectorAll('[data-t48-mode]')) b.onclick = () => setMode(b.dataset.t48Mode);
    if (v) $id('t48Stop').onclick = askStop; else $id('t48New').onclick = askNewGame;
    T.wire();
    $id('t48Over').onclick = e => { if (e.target.closest('[data-t48="new"]')) newGame(); };
    const board = $id('t48Board');
    swipes(board);
    board.addEventListener('animationend', () => board.classList.remove('t48-nudge'));
    document.removeEventListener('keydown', pageKeys); document.addEventListener('keydown', pageKeys);
    // fetch every cupcake now, so a merge never waits on a picture
    for (const src of cup.pictures) { const im = new Image(); im.decoding = 'async'; im.src = src; }
    drawAll();
    requestAnimationFrame(() => requestAnimationFrame(() => { const v = document.querySelector('.page .view'); if (v && innerHeight < 1000) scrollTo({ top: v.getBoundingClientRect().top + scrollY - 8 - qtSafeTop(), behavior: 'instant' }); }));
  }

  root.drawTwenty48 = drawTwenty48;
  // for checks in the browser console
  root.Twenty48Page = { state: () => st, move, newGame, setMode, settle };
})(window);
