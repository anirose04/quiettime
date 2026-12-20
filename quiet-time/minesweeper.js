/* Quiet Time — minesweeper. Boards shared with friends are kept by together.js and made by minesweeper-fair.js. */
const MS_LEVELS = {
  gentle: { rows: 9, cols: 9, mines: 10, title: 'gentle · 9 × 9' },
  thoughtful: { rows: 16, cols: 16, mines: 40, title: 'thoughtful · 16 × 16' },
  challenging: { rows: 16, cols: 30, mines: 99, title: 'challenging · 16 × 30' }
};
let ms = null;
let msPressTimer = null;
let msLongPress = null;
let msFlagMode = false;   // with flag mode on, a plain click or tap places or removes a flag

function msNewBoard(level) {
  const preset = MS_LEVELS[level] || MS_LEVELS.gentle;
  level = MS_LEVELS[level] ? level : 'gentle';
  ms = {
    level, rows: preset.rows, cols: preset.cols, mines: preset.mines,
    started: false, status: 'playing',
    board: Array.from({ length: preset.rows * preset.cols }, () => ({
      mine: false, adjacent: 0, revealed: false, flagged: false
    })),
    message: ''
  };
}
function msNewGame(level = 'gentle') { msNewBoard(level); msSave(); }
function msSave() {
  const v = MST.view();
  if (v) { if (v.game) { v.game.play = msPack(); MST.save(); } } else storage.set('minesweeper', ms);
}

// today's board and rounds with friends: the same mines and the same opening for everyone, and
// always solvable without a guess, since there is only one try
const MST = QtTogether.create({
  id: 'minesweeper', noun: 'board', levels: Object.fromEntries(Object.entries(MS_LEVELS).map(([id, p]) => [id, p.title])),
  draw: () => drawMinesweeper(),
  build: (level, seed) => MSFair.make(MS_LEVELS[level], QtTogether.rng('minesweeper ' + level + ' ' + seed)),
  begin(data, level) {
    const was = ms;
    msNewBoard(level); msLayMines(data.mines); msOpen(data.open);
    const play = msPack(); ms = was;
    return play;
  },
  about: p => `${MS_LEVELS[p.level].title}, ${MS_LEVELS[p.level].mines} mines. everyone gets the same board, opened in the same place, and it never needs a guess.`,
  rules: 'your clock runs from start, and one mine ends it.',
  doneTitle: g => g.lost ? 'a mine!' : 'every safe square found.', lostText: 'hit a mine'
});
// a shared board in short: its mines, and one character per square (covered, open, flagged)
function msPack() {
  return { level: ms.level, status: ms.status, mines: ms.board.flatMap((c, i) => c.mine ? [i] : []), squares: ms.board.map(c => c.revealed ? 1 : c.flagged ? 2 : 0).join('') };
}
function msUnpack(play) {
  msNewBoard(play.level); msLayMines(play.mines);
  ms.board.forEach((c, i) => { c.revealed = play.squares[i] === '1'; c.flagged = play.squares[i] === '2'; });
  ms.status = play.status;
}
function msLoad() {
  const saved = storage.get('minesweeper');
  if (saved && MS_LEVELS[saved.level] &&
      saved.rows === MS_LEVELS[saved.level].rows &&
      saved.cols === MS_LEVELS[saved.level].cols &&
      saved.mines === MS_LEVELS[saved.level].mines &&
      Array.isArray(saved.board) && saved.board.length === saved.rows * saved.cols &&
      ['playing', 'won', 'lost'].includes(saved.status)) {
    ms = saved;
  } else msNewGame();
}
function msNeighbors(i) {
  const row = Math.floor(i / ms.cols), col = i % ms.cols;
  const result = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const r = row + dr, c = col + dc;
      if (r >= 0 && r < ms.rows && c >= 0 && c < ms.cols) result.push(r * ms.cols + c);
    }
  }
  return result;
}
function msPlaceMines(firstIndex) {
  // Keep the first square *and its neighbors* mine-free so the game starts gently.
  const excluded = new Set([firstIndex, ...msNeighbors(firstIndex)]);
  const candidates = Array.from({ length: ms.board.length }, (_, i) => i)
    .filter(i => !excluded.has(i));
  for (let i = 0; i < ms.mines; i++) {
    const j = i + Math.floor(Math.random() * (candidates.length - i));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  msLayMines(candidates.slice(0, ms.mines));
}
function msLayMines(mines) {
  for (const i of mines) ms.board[i].mine = true;
  ms.board.forEach((cell, i) => {
    cell.adjacent = msNeighbors(i).filter(j => ms.board[j].mine).length;
  });
  ms.started = true;
}
function msCheckWin() {
  if (ms.board.every(c => c.mine || c.revealed)) {
    ms.status = 'won';
    ms.board.forEach(c => { if (c.mine) c.flagged = true; });
    ms.message = 'every safe square found. beautifully done!';
  }
}
// open one covered square (and flood-fill from it if it has no mines around); returns false on a mine
function msOpen(i) {
  const cell = ms.board[i];
  if (!cell || cell.flagged || cell.revealed) return true;
  if (!ms.started) msPlaceMines(i);
  if (cell.mine) {
    ms.status = 'lost';
    ms.board.forEach(c => { if (c.mine) c.revealed = true; });
    ms.message = 'a mine! you can start a fresh little puzzle whenever you like.';
    return false;
  }
  // flood fill empty areas iteratively so large openings do not overflow the stack
  const queue = [i];
  for (let head = 0; head < queue.length; head++) {
    const index = queue[head], current = ms.board[index];
    if (current.revealed || current.flagged || current.mine) continue;
    current.revealed = true;
    if (current.adjacent === 0) {
      for (const j of msNeighbors(index)) {
        const neighbor = ms.board[j];
        if (!neighbor.revealed && !neighbor.flagged && !neighbor.mine && !queue.includes(j)) queue.push(j);
      }
    }
  }
  return true;
}
// click: open a covered square. Click an opened number whose mines are all flagged and it opens the
// rest of its neighbours at once ("chording", as in the original minesweeper)
function msReveal(i) {
  if (!ms || ms.status !== 'playing') return;
  const cell = ms.board[i];
  if (!cell || cell.flagged) return;
  if (cell.revealed) {
    if (!cell.adjacent) return;
    const around = msNeighbors(i);
    if (around.filter(j => ms.board[j].flagged).length !== cell.adjacent) return;
    for (const j of around) if (!msOpen(j)) break;
  } else msOpen(i);
  if (ms.status === 'playing') { ms.message = ''; msCheckWin(); }
  msSave(); msUpdate();
}
function msToggleFlag(i) {
  if (!ms || ms.status !== 'playing') return;
  const cell = ms.board[i];
  if (!cell || cell.revealed) return;
  // Limit flags to the total number of mines, to avoid accidental overflagging.
  const flags = ms.board.filter(c => c.flagged).length;
  if (!cell.flagged && flags >= ms.mines) {
    ms.message = 'all flags are placed. remove one to move it.';
  } else {
    cell.flagged = !cell.flagged;
    ms.message = '';
  }
  msSave(); msUpdate();
}
function drawMinesweeper() {
  const v = MST.route();
  if (v && !MST.playing(v)) return MST.waiting('minesweeper');
  if (v) msUnpack(v.game.play); else msLoad();
  layout('minesweeper', 'Little clues, one square at a time.', `
    <div class="ms-toolbar">
      ${v ? MST.pickLevel(v) + MST.timer(v) : `<select class="pill" id="msLevel" aria-label="difficulty">
        ${Object.entries(MS_LEVELS).map(([id, p]) => `<option value="${id}">${p.title}</option>`).join('')}
      </select>`}
      <button class="pill${msFlagMode ? ' active' : ''}" id="msFlagMode" type="button" aria-pressed="${msFlagMode}">⚑ flag ${msFlagMode ? 'on' : 'off'}</button>
      <span class="ms-flags" id="msMinesLeft" aria-live="polite"></span>
      ${v ? '' : '<button class="pill" id="msNew" type="button">new puzzle</button>'}
      ${MST.ways(v)}
    </div>
    <div class="ms-board-scroll" aria-label="minesweeper game board, scroll horizontally for large puzzles">
      <div id="msBoard" class="ms-board" role="grid" aria-label="minesweeper grid"></div>
    </div>
    <p id="msMessage" class="feedback ms-message" role="status" aria-live="polite"></p>
    ${MST.doneBox(v)}
  `);
  MST.wire(() => ms.level);
  // only ask before throwing away a game that has actually begun
  const inProgress = () => ms.started && ms.status === 'playing';
  if (!v) $('#msLevel').onchange = e => {
    const value = e.target.value, go = () => { msNewGame(value); msUpdate(); };
    if (inProgress()) qtConfirm('start a new puzzle?', 'this board will be cleared.', 'new puzzle', go, () => { e.target.value = ms.level; });
    else go();
  };
  if (!v) $('#msNew').onclick = () => {
    const go = () => { msNewGame(ms.level); msUpdate(); };
    if (inProgress()) qtConfirm('start a new puzzle?', 'this board will be cleared.', 'new puzzle', go);
    else go();
  };
  $('#msFlagMode').onclick = e => {
    msFlagMode = !msFlagMode;
    const b = e.currentTarget;
    b.classList.toggle('active', msFlagMode);
    b.setAttribute('aria-pressed', msFlagMode);
    b.textContent = `⚑ flag ${msFlagMode ? 'on' : 'off'}`;
  };
  const board = $('#msBoard');
  board.addEventListener('click', e => {
    const tile = e.target.closest('[data-ms]');
    if (!tile) return;
    const index = Number(tile.dataset.ms);
    if (msLongPress && msLongPress.index === index && Date.now() - msLongPress.time < 1000) {
      msLongPress = null;
      return;
    }
    // flag mode: covered squares get flagged; opened numbers still chord
    if (msFlagMode && !ms.board[index]?.revealed) msToggleFlag(index);
    else msReveal(index);
  });
  board.addEventListener('contextmenu', e => {
    const tile = e.target.closest('[data-ms]');
    if (!tile) return;
    e.preventDefault();
    const index = Number(tile.dataset.ms);
    if (msLongPress && msLongPress.index === index && Date.now() - msLongPress.time < 1000) return;
    msToggleFlag(index);
  });
  board.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    const tile = e.target.closest('[data-ms]');
    if (!tile) return;
    clearTimeout(msPressTimer);
    const index = Number(tile.dataset.ms);
    msPressTimer = setTimeout(() => {
      msLongPress = { index, time: Date.now() };
      msToggleFlag(index);
    }, 550);
  });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) {
    board.addEventListener(ev, () => clearTimeout(msPressTimer));
  }
  msUpdate();
}
function msUpdate() {
  const board = $('#msBoard');
  if (!board || !ms) return;
  const shared = MST.view();
  if (shared && ms.status !== 'playing' && !shared.game.solved) MST.finish({ lost: ms.status === 'lost' });
  const flags = ms.board.filter(c => c.flagged).length;
  if (!shared) $('#msLevel').value = ms.level;
  $('#msMinesLeft').innerHTML = ms.status === 'won' ? 'solved' : ms.status === 'lost' ? (shared ? '' : 'a fresh start awaits') :
    `<span>${ms.mines - flags}</span> ${ms.mines - flags === 1 ? 'flag' : 'flags'} left`;
  $('#msMessage').textContent = shared && ms.status !== 'playing' ? '' : ms.message;  // the end has its own words below
  // on a phone the squares grow to fill the width (up to 42px) so they're easy to tap; a board too
  // wide even at 31px keeps 31px squares and scrolls, as before
  let preferred = 35;
  board.style.gridTemplateColumns = `repeat(${ms.cols}, var(--ms-cell))`;
  if (matchMedia('(max-width: 650px)').matches) {
    board.style.setProperty('--ms-cell', '31px');
    const room = board.parentElement.clientWidth - (board.offsetWidth - ms.cols * 31);
    preferred = Math.max(31, Math.min(42, Math.floor(room / ms.cols)));
  }
  board.style.setProperty('--ms-cell', `${preferred}px`);
  board.setAttribute('aria-rowcount', String(ms.rows));
  board.setAttribute('aria-colcount', String(ms.cols));
  board.innerHTML = ms.board.map((cell, i) => {
    const wrong = ms.status === 'lost' && cell.flagged && !cell.mine;
    const showMine = cell.mine && ms.status !== 'playing';
    const visible = cell.revealed || showMine;
    const label = wrong ? 'incorrect flag' : showMine ? 'mine' :
      cell.flagged ? 'flagged' : cell.revealed ? (cell.adjacent ? `${cell.adjacent} nearby mines` : 'clear') : 'covered';
    const classes = ['ms-cell', visible ? 'ms-open' : 'ms-covered', cell.flagged ? 'ms-flagged' : '',
      wrong ? 'ms-wrong' : '', showMine ? 'ms-mine' : '', cell.revealed && cell.adjacent ? `ms-n${cell.adjacent}` : ''].filter(Boolean).join(' ');
    const content = wrong ? '×' : cell.flagged ? '⚑' : showMine ? '✹' :
      cell.revealed && cell.adjacent ? String(cell.adjacent) : '';
    return `<button class="${classes}" type="button" role="gridcell" data-ms="${i}" aria-label="row ${Math.floor(i / ms.cols) + 1}, column ${i % ms.cols + 1}, ${label}" ${ms.status !== 'playing' ? 'disabled' : ''}>${content}</button>`;
  }).join('');
}
