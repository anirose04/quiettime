/* quiet time — cat nap: puzzles shared with other people. Two kinds:
     daily   the same board for everyone each day, one per difficulty
     round   a fresh board behind a link, for playing at the same time
   Each player has their own board and their own clock, which runs from their own start without
   pausing. This file keeps the shared games, starts and stops their clocks and shows who took how
   long; catnap.js still owns the board. Without an account the daily works, kept on this device. */
(function (root) {
  'use strict';
  const A = root.QtAccount, SLOT = 'lg-catnap-shared', KEEP = 24, FIRST_DAY = '2026-12-19';
  const $id = id => document.getElementById(id);
  const slug = level => level.replace(/ /g, '-');
  const clock = s => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return `${h ? h + ':' + String(m).padStart(2, '0') : m}:${String(Math.floor(s % 60)).padStart(2, '0')}`; };

  // the day turns over at midnight in new york for everyone, so two people on a call always agree
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const dayIndex = day => Math.round((Date.parse(day) - Date.parse(FIRST_DAY)) / 864e5);

  // ---------------------------------------------------------------- shared games on this device, per account
  function readAll() { try { const v = JSON.parse(localStorage.getItem(SLOT)); return v && typeof v === 'object' && v.games ? v : { level: 'hard', games: {} }; } catch { return { level: 'hard', games: {} }; } }
  function writeAll(v) { try { localStorage.setItem(SLOT, JSON.stringify(v)); } catch { /* full or blocked: keep playing */ } }
  const slotOf = v => (v.who || '') + '|' + v.key;
  function save(v) {
    if (!v?.game) return;
    const all = readAll();
    all.games[slotOf(v)] = { ...v.game, at: Date.now() };
    for (const k of Object.keys(all.games).sort((a, b) => (all.games[b].at || 0) - (all.games[a].at || 0)).slice(KEEP)) delete all.games[k];
    writeAll(all);
  }
  function stored(v, page) {
    const g = readAll().games[slotOf(v)];
    if (!g || !page.ok(g.puzzle) || g.puzzle.level !== v.level || !Number.isFinite(g.startedAt) || !Array.isArray(g.cats) || !Array.isArray(g.marks) || !Array.isArray(g.history)) return null;
    if (v.puzzle && (g.puzzle.regions !== v.puzzle.regions)) return null;
    return g;
  }
  const hintsOf = g => g.hints ?? (g.hinted ? 1 : 0);  // games from before hints were counted only know that one was used
  const secondsOf = g => Math.max(1, Math.floor((Date.now() - g.startedAt) / 1000));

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

  // ---------------------------------------------------------------- opening one
  let view = null, page = null, poll = 0;
  const showing = v => view === v && !!$id('cn');
  function open(params, thePage, levels) {
    page = thePage;
    const code = params.get('round'), all = readAll();
    const v = view = { kind: code ? 'round' : 'daily', level: levels.includes(all.level) ? all.level : 'hard', who: A.name(), puzzle: null, game: null, times: null, message: '', busy: true };
    if (code) { v.code = code; v.key = 'round:' + code; v.level = null; } else setDay(v);
    load(v);
    if (v.who) sendSaved(v.who, v.key);
    return v;
  }
  // times finished without a connection, on any puzzle, go out the next time one is opened
  async function sendSaved(who, except) {
    for (const [slot, g] of Object.entries(readAll().games)) {
      const key = slot.slice(who.length + 1);
      if (!slot.startsWith(who + '|') || key === except || !g.solved || g.posted) continue;
      try { await A.call('qt_finish', { puzzle_key: key, secs: g.elapsed, hint_count: hintsOf(g) }); } catch { continue; }
      const all = readAll(); if (all.games[slot]) { all.games[slot].posted = true; writeAll(all); }
    }
  }
  function close() { view = null; clearTimeout(poll); }
  function setDay(v) { v.day = today(); v.key = `catnap:${v.day}:${slug(v.level)}`; }
  function setLevel(level) {
    const all = readAll(); all.level = level; writeAll(all);
    const v = view = { ...view, level, puzzle: null, game: null, times: null, message: '', busy: true };
    setDay(v); load(v);
    return v;
  }
  async function load(v) {
    try {
      if (v.kind === 'daily') { await loadDaily(); v.puzzle = root.CatNapDaily.at(v.level, dayIndex(v.day)); }
      else if (v.who) {
        const r = await A.call('qt_round_open', { code: v.code }), p = r?.puzzle;
        if (!page.ok(p)) throw new Error('this puzzle didn’t arrive in one piece. ask for a new link.');
        v.puzzle = { v: 1, id: v.code, level: p.level, n: p.n, regions: p.regions, solution: p.solution };
        v.level = p.level; v.by = r.by;
      }
      if (v.puzzle) v.game = stored(v, page);
    } catch (e) { v.message = e.message; if (e.code === 'signed_out') v.who = null; }
    v.busy = false;
    if (!showing(v)) return;
    page.render(); watch(v);
  }

  // ---------------------------------------------------------------- the clock
  async function start(v) {
    if (v.busy || v.game) return;
    let g = page.fresh(v.puzzle);
    if (v.who) {
      v.busy = true; v.message = ''; page.render();
      try {
        const r = await A.call('qt_start', { puzzle_key: v.key });
        g.startedAt = Date.now() - r.age * 1000;
        g.hints = r.hints || 0;
        // already finished on another device: show the sleeping board and the time it took there
        if (r.seconds != null) Object.assign(g, { solved: true, posted: true, elapsed: r.seconds, cats: v.puzzle.solution.map((c, i) => i * v.puzzle.n + c) });
      } catch (e) { g = null; v.message = e.message; if (e.code === 'signed_out') v.who = null; }
      v.busy = false;
    } else g.startedAt = Date.now();
    v.game = g; save(v);
    if (!showing(v)) return;
    page.render(); if (g?.solved) watch(v);
  }
  function tick(v) { v.game.elapsed = secondsOf(v.game); }
  // asking again about the same board shows the same hint, so it isn't counted twice
  function hint(v, board) {
    const g = v.game;
    if (g.hintBoard === board) return;
    g.hintBoard = board; g.hints = hintsOf(g) + 1; save(v);
    if (v.who) A.call('qt_hint', { puzzle_key: v.key, hint_count: g.hints }).catch(() => { /* goes with the next one, or with the time */ });
  }
  async function solved(v) { if (v.who) { await post(v); watch(v); } }
  async function post(v) {
    const g = v.game;
    if (!g?.solved || g.posted || v.posting) return;
    v.posting = true;
    const tell = () => A.call('qt_finish', { puzzle_key: v.key, secs: g.elapsed, hint_count: hintsOf(g) });
    try {
      try { v.times = await tell(); }
      catch (e) {
        if (e.status !== 400 || MESSAGE_CODES.has(e.code)) throw e;
        // the device's clock was changed part-way: go by the server's
        g.elapsed = Math.max(1, Math.floor((await A.call('qt_start', { puzzle_key: v.key })).age));
        v.times = await tell();
      }
      g.posted = true; v.message = ''; save(v);
      const mine = v.times.players.find(p => p.you);
      if (mine) { g.elapsed = mine.seconds; g.hints = mine.hints; save(v); }
    } catch (e) { v.message = e.code === 'signed_out' ? 'you’re signed out. sign in again to send your time.' : 'your time is saved here and will be sent when the connection is back.'; }
    v.posting = false;
    if (showing(v)) page.paint();
  }
  const MESSAGE_CODES = new Set(['signed_out', 'offline']);

  // who else is here and how long they took: asked for before you start and after you finish,
  // never while you play
  function watch(v) {
    clearTimeout(poll);
    if (!v.who || !v.puzzle) return;
    const again = async () => {
      if (!showing(v)) return;
      const playing = v.game && !v.game.solved;
      if (!document.hidden && !playing) {
        if (v.game?.solved && !v.game.posted) await post(v);
        else try {
          const knew = v.times?.started;
          v.times = await A.call('qt_times', { puzzle_key: v.key });
          if (showing(v)) { if (!v.game && !v.busy && v.times.started && !knew) page.render(); else drawTimes(v); }
        } catch { /* try again shortly */ }
      }
      clearTimeout(poll);
      if (showing(v)) poll = setTimeout(again, v.times?.players.some(p => !p.you && p.state !== 'done') || !v.game ? 5000 : 20000);
    };
    again();
  }

  // ---------------------------------------------------------------- drawing
  const signInBtn = '<button class="pill" type="button" data-cs="signin">sign in</button>';
  function timesHTML(v) {
    const g = v.game, row = (who, text, you) => `<li${you ? ' class="you"' : ''}><span>${who}</span><span class="cn-leader" aria-hidden="true"></span><span>${text}</span></li>`;
    const took = (s, hints) => clock(s) + (hints ? `, ${hints} ${hints === 1 ? 'hint' : 'hints'}` : '');
    if (!v.who) return g?.solved ? `<ul class="cn-times">${row('you', took(g.elapsed, hintsOf(g)), true)}</ul>${A.ready ? '<p class="cn-small">sign in before tomorrow’s to compare times with friends.</p>' : ''}` : '';
    let players = v.times?.players || [];
    // finished here but not sent yet: the server's list doesn't know
    if (g?.solved && !v.times?.done) players = [...players.filter(p => !p.you), { name: v.who, you: true, state: 'done', seconds: g.elapsed, hints: hintsOf(g) }];
    const others = players.filter(p => !p.you), done = !!v.times?.done || !!g?.solved;
    const shown = done ? players : others;
    const text = p => p.seconds != null ? took(p.seconds, p.hints) : p.state === 'done' ? 'finished' : p.state === 'playing' ? 'playing…' : 'here, not started';
    const list = shown.length ? `<ul class="cn-times">${shown.map(p => row(A.esc(p.name) + (p.you ? ' (you)' : ''), text(p), p.you)).join('')}</ul>` : '';
    if (!others.length) return list + (v.kind === 'round' ? '<p class="cn-small">nobody else has opened the link yet.</p>' : '<p class="cn-small">friends show up here once they start. <a href="#account">add friends</a></p>');
    return list + (done ? '' : '<p class="cn-small">times show once you’ve finished.</p>');
  }
  function drawTimes(v) { const box = $id('cnTimes'); if (box) { const html = timesHTML(v); if (box.innerHTML !== html) box.innerHTML = html; } }
  const linkOf = v => location.origin + location.pathname + '#catnap?round=' + v.code;
  const shareRow = v => `<div class="cn-share"><button class="pill" type="button" data-cs="share">copy the link</button><span class="cn-small" id="cnShared" role="status"></span></div>`;

  // before the start: the board stays out of sight
  function drawCard(v, host) {
    const signedOut = !v.who && A.ready, p = v.puzzle;
    let body;
    if (v.busy) body = '<p>one moment…</p>';
    else if (v.kind === 'round' && !v.who) body = A.ready ? `<h2>a friend wants to play</h2><p>sign in or make an account, and your times will show side by side.</p><div class="cn-card-row"><button class="primary" type="button" data-cs="signin">sign in</button></div>` : '<p>accounts aren’t set up on this site yet.</p>';
    else if (!p) body = '<div class="cn-card-row"><button class="pill" type="button" data-cs="retry">try again</button></div>';
    else {
      const begun = v.times?.started;
      body = `<h2>${v.kind === 'daily' ? 'today’s puzzle' : v.by === v.who ? 'your puzzle to share' : `${A.esc(v.by)}’s puzzle`}</h2>
        <p>${v.level}, ${p.n} by ${p.n}. everyone gets this same board. your clock runs from start until the last cat is down.</p>
        ${v.kind === 'round' ? shareRow(v) : ''}
        <div class="cn-card-row"><button class="primary" type="button" data-cs="start">${begun ? 'carry on' : 'start'}</button>${signedOut ? signInBtn : ''}</div>
        ${signedOut ? '<p class="cn-small">sign in first if you’d like friends to see your time.</p>' : ''}
        <div id="cnTimes">${v.who ? timesHTML(v) : ''}</div>`;
    }
    host.innerHTML = `<div class="cn-card">${v.message ? `<p class="cn-small" role="alert">${v.message}</p>` : ''}${body}</div>`;
    act(host, v);
  }
  function drawDone(v, box) {
    box.innerHTML = `<p class="cn-done-title">${page.stars() ? 'all the stars are out.' : 'everyone’s tucked in.'} <span class="cn-done-time">${clock(v.game.elapsed)}</span></p>
      ${v.message ? `<p class="cn-small" role="alert">${v.message}</p>` : ''}<div id="cnTimes">${timesHTML(v)}</div>
      ${v.kind === 'round' ? shareRow(v) : ''}<div class="cn-card-row">${v.who ? '<button class="pill" type="button" data-cs="round">play another together</button>' : A.ready ? signInBtn : ''}</div>`;
    act(box, v);
  }
  function act(box, v) {
    box.onclick = e => {
      const what = e.target.closest('[data-cs]')?.dataset.cs;
      if (what === 'start') start(v);
      else if (what === 'signin') A.signIn(location.hash);
      else if (what === 'retry') { v.busy = true; v.message = ''; page.render(); load(v); }
      else if (what === 'round') newRound(v.level);
      else if (what === 'share') share(v);
    };
  }
  async function share(v) {
    const said = $id('cnShared'), url = linkOf(v);
    try { await navigator.clipboard.writeText(url); said.textContent = 'copied. send it to them.'; }
    catch { said.textContent = url; }
  }

  // makes a fresh puzzle and opens its page, ready to send
  let making = false;
  async function newRound(level) {
    if (making) return;
    if (!A.name()) { A.signIn(location.hash); return; }
    making = true;
    const v = view = { ...view, kind: 'round', level, key: '', code: '', puzzle: null, game: null, times: null, message: '', busy: true };
    page.take(v);
    try {
      const p = await page.make(level);
      if (!p) throw new Error('that puzzle would not come together. please try again.');
      const code = await A.call('qt_round_new', { game: 'catnap', puzzle: { level: p.level, n: p.n, regions: p.regions, solution: p.solution } });
      if (showing(v)) location.hash = '#catnap?round=' + code;
    } catch (e) {
      if (showing(v)) { root.qtConfirm('no new puzzle yet', e.message, 'try again', () => newRound(level), () => root.render(), 'back'); }
    } finally { making = false; }
  }

  root.CatNapShared = { open, close, setLevel, save, tick, hint, hintsOf, solved, drawCard, drawDone, newRound, clock, today, dayIndex };
})(window);
