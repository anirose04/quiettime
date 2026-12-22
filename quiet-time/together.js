/* quiet time — playing with other people, for every game. Two kinds of shared game:
     daily   the same for everyone each day, one per difficulty     #sudoku?daily
     round   a fresh one behind a link, for playing at the same time #sudoku?round=CODE
   Each player has their own board and their own clock, which runs from their own start and only
   stops when they pause it (the board is put away meanwhile). Pauses are kept on this device. This file opens shared games, keeps them on this device, starts and stops their clocks,
   counts hints and shows how everyone did. Each game says how to make and draw itself (create(),
   below). Without an account the daily still works, kept on this device only. */
(function (root) {
  'use strict';
  const A = root.QtAccount, FIRST_DAY = '2026-12-19';
  const $id = id => document.getElementById(id);
  const slug = level => level.replace(/ /g, '-');
  const clock = s => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return `${h ? h + ':' + String(m).padStart(2, '0') : m}:${String(Math.floor(s % 60)).padStart(2, '0')}`; };

  // the day turns over at midnight in new york for everyone, so two people on a call always agree
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const dayIndex = day => Math.round((Date.parse(day) - Date.parse(FIRST_DAY)) / 864e5);
  const dayBefore = day => new Date(Date.parse(day) - 864e5).toISOString().slice(0, 10);

  // random numbers from a piece of text: the same text gives the same numbers on every device
  function hash(text) { let h = 2166136261; for (const ch of String(text)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return (h ^ (h >>> 16)) >>> 0; }
  function rng(text) {
    let s = hash(text);
    return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  const hintsOf = g => g.hints ?? (g.hinted ? 1 : 0);  // games from before hints were counted only know that one was used
  const secondsOf = g => Math.max(1, Math.floor(((g.pausedAt || Date.now()) - g.startedAt - (g.pausedFor || 0)) / 1000));
  const FINAL = new Set(['signed_out', 'offline']);

  /* create(game) — what a game provides:
       id, levels {id: label}, noun ('puzzle'), score (true when a score counts, not a time)
       draw()                  draws its page, asking route() what to show
       about(puzzle)           a few words for the card; rules: what stops the clock
       doneTitle(g), lostText  words for the end
       build(level, seed)      the puzzle's data from its seed (may be a promise)
       begin(data, level)      the state of a board nobody has touched, as plain data
       dailySeed, newSeed, seedOk   when the seeds aren't just any text (solitaire, extra tricky dominoes)
     cat nap keeps its own page code and replaces daily, make, pack, unpack, ok, same, fresh, showing,
     render, paint and take instead. */
  function create(game) {
    const SLOT = `lg-${game.id}-shared`, LEVELS = Object.keys(game.levels), noun = game.noun || 'puzzle';
    const seeded = (level, seed) => Promise.resolve(game.build(level, seed)).then(data => { if (!data) throw new Error(`that ${noun} would not come together. please try again.`); return { level, seed, data }; });
    const random = () => Math.random().toString(36).slice(2, 12).padEnd(10, '0');
    const G = {
      load: () => Promise.resolve(),
      daily: (level, i, day) => seeded(level, game.dailySeed?.(level, i) || 'd' + day),
      make: level => seeded(level, game.newSeed?.(level) || 'r' + random()),
      pack: p => ({ level: p.level, seed: p.seed }),
      unpack(raw) {
        if (!raw || !LEVELS.includes(raw.level) || typeof raw.seed !== 'string' || !/^[a-z0-9.-]{1,24}$/.test(raw.seed) || (game.seedOk && !game.seedOk(raw.level, raw.seed))) return null;
        return seeded(raw.level, raw.seed);
      },
      ok: () => true,
      same: (g, p) => g.seed === p.seed && !!g.play,
      fresh: p => ({ seed: p.seed, play: game.begin(p.data, p.level, p.seed) }),
      showing: () => !!document.querySelector(`.view[data-tg="${game.id}"]`),
      render: () => redraw(),
      paint: () => { const box = $id('tgDone'); if (box && view) { box.hidden = !view.game?.solved; if (view.game?.solved) drawDone(view, box); } },
      take: () => redraw(),
      ...game
    };

    // ---------------------------------------------------------------- shared games on this device, per account
    function readAll() { try { const v = JSON.parse(localStorage.getItem(SLOT)); return v && typeof v === 'object' && v.games ? v : { games: {} }; } catch { return { games: {} }; } }
    function writeAll(v) { try { localStorage.setItem(SLOT, JSON.stringify(v)); } catch { /* full or blocked: keep playing */ } }
    const slotOf = (v, key = v.key) => (v.who || '') + '|' + key;
    function save(v = view) {
      if (!v?.game) return;
      const all = readAll();
      all.games[slotOf(v)] = { ...v.game, at: Date.now() };
      for (const k of Object.keys(all.games).sort((a, b) => (all.games[b].at || 0) - (all.games[a].at || 0)).slice(24)) delete all.games[k];
      writeAll(all);
    }
    function stored(v) {
      const g = readAll().games[slotOf(v)];
      return g && Number.isFinite(g.startedAt) && (g.elsewhere || G.same(g, v.puzzle)) ? g : null;
    }

    // ---------------------------------------------------------------- opening one
    let view = null, poll = 0, ticker = 0, inside = false;
    const showing = v => view === v && G.showing();
    const playing = v => !!v?.game && !v.game.elsewhere && !v.game.pausedAt;
    // called by the page as it draws: the shared game to show, or null for playing alone
    function route() {
      if (inside) return view;
      const params = new URLSearchParams(location.hash.split('?')[1] || '');
      if (params.has('daily') || params.has('round')) return open(params);
      close(); return null;
    }
    // draws the page again without opening anything anew
    function redraw() { inside = true; try { game.draw(); } finally { inside = false; } }

    function open(params) {
      clearTimeout(poll);
      const code = params.get('round'), level = readAll().level;
      const v = view = { kind: code ? 'round' : 'daily', level: LEVELS.includes(level) ? level : LEVELS[0], who: A.name(), puzzle: null, game: null, times: null, message: '', busy: true };
      if (code) { v.code = code; v.key = 'round:' + code; v.level = null; }
      else { const now = today(), asked = params.get('daily'); setDay(v, asked === dayBefore(now) ? asked : now); }
      load(v);
      if (v.who) sendSaved(v.who, v.key);
      return v;
    }
    function close() { view = null; clearTimeout(poll); clearInterval(ticker); }
    function setDay(v, day) { v.day = day; v.key = `${game.id}:${day}:${slug(v.level)}`; }
    function setLevel(level) {
      if (!LEVELS.includes(level)) return view;
      const all = readAll(); all.level = level; writeAll(all);
      const v = view = { ...view, level, puzzle: null, game: null, times: null, message: '', leftover: '', busy: true };
      setDay(v, v.day); load(v);
      return v;
    }
    async function load(v) {
      await null;  // the page that asked finishes drawing first
      try {
        if (v.kind === 'daily') {
          await G.load(); v.puzzle = await G.daily(v.level, dayIndex(v.day), v.day);
          const before = readAll().games[slotOf(v, `${game.id}:${dayBefore(v.day)}:${slug(v.level)}`)];
          if (before && !before.solved && v.day === today()) v.leftover = dayBefore(v.day);
        } else if (v.who) {
          const r = await A.call('qt_round_open', { code: v.code });
          if (r.game && r.game !== game.id) { if (showing(v)) location.replace(`#${r.game}?round=${v.code}`); return; }
          await G.load();
          const p = await G.unpack(r.puzzle, v.code);
          if (!p) throw new Error(`this ${noun} didn’t arrive in one piece. ask for a new link.`);
          v.puzzle = p; v.level = p.level; v.by = r.by;
        }
        if (v.puzzle) v.game = stored(v);
      } catch (e) { v.message = e.message; if (e.code === 'signed_out') v.who = null; }
      v.busy = false;
      if (!showing(v)) return;
      G.render(); watch(v);
    }

    // ---------------------------------------------------------------- the clock
    async function start(v) {
      if (v.busy || v.game) return;
      let g = null;
      if (v.who) {
        v.busy = true; v.message = ''; G.render();
        try {
          const r = await A.call('qt_start', { puzzle_key: v.key });
          g = G.fresh(v.puzzle);
          g.startedAt = Date.now() - r.age * 1000; g.hints = r.hints || 0;
          // already finished on another device: only the result is here, not the board
          if (r.seconds != null) { Object.assign(g, { solved: true, posted: true, elapsed: r.seconds }); if (G.finished) G.finished(g, v.puzzle); else { g.elsewhere = true; delete g.play; } }
        } catch (e) { g = null; v.message = e.message; if (e.code === 'signed_out') v.who = null; }
        v.busy = false;
      } else { g = G.fresh(v.puzzle); g.startedAt = Date.now(); }
      v.game = g; save(v);
      if (!showing(v)) return;
      G.render(); if (!g || g.solved) watch(v);
    }
    function tick(v) { v.game.elapsed = secondsOf(v.game); }
    // while paused the board is out of sight, as it is before the start
    function pause(v = view) {
      const g = v?.game; if (!g || g.solved || g.pausedAt) return;
      g.pausedAt = Date.now(); tick(v); save(v); G.render(); watch(v);
    }
    function resume(v = view) {
      const g = v?.game; if (!g?.pausedAt) return;
      g.pausedFor = (g.pausedFor || 0) + Date.now() - g.pausedAt; g.pausedAt = null; save(v); G.render();
    }
    // the end of a game: { lost } for a mine or giving up, { score } where that's what counts
    function finish({ lost = false, score = null } = {}, v = view) {
      const g = v?.game;
      if (!g || g.solved) return;
      tick(v); g.solved = true; g.lost = lost; g.score = score;
      $id('tgPause')?.remove();
      save(v);
      const look = () => { if (showing(v)) $id('tgDone')?.scrollIntoView({ block: 'nearest' }); };
      solved(v).then(look);
      if (showing(v)) { G.paint(); look(); }
    }
    async function solved(v) { if (v.who) { await post(v); watch(v); } }
    const result = (key, g) => ({ puzzle_key: key, secs: g.elapsed, hint_count: hintsOf(g), final_score: g.score ?? null, gave_out: !!g.lost });
    async function post(v) {
      const g = v.game;
      if (!g?.solved || g.posted || v.posting) return;
      v.posting = true;
      try {
        try { v.times = await A.call('qt_finish', result(v.key, g)); }
        catch (e) {
          if (e.status !== 400 || FINAL.has(e.code)) throw e;
          // the device's clock was changed part-way: go by the server's
          g.elapsed = Math.max(1, Math.floor((await A.call('qt_start', { puzzle_key: v.key })).age));
          v.times = await A.call('qt_finish', result(v.key, g));
        }
        g.posted = true; v.message = '';
        const mine = v.times.players.find(p => p.you);
        if (mine) Object.assign(g, { elapsed: mine.seconds, hints: mine.hints, score: mine.score, lost: mine.lost });
        save(v);
      } catch (e) { const what = game.score ? 'score' : 'time'; v.message = e.code === 'signed_out' ? `you’re signed out. sign in again to send your ${what}.` : `your ${what} is saved here and will be sent when the connection is back.`; }
      v.posting = false;
      if (showing(v)) G.paint();
    }
    // games finished without a connection go out the next time one is opened
    async function sendSaved(who, except) {
      for (const [slot, g] of Object.entries(readAll().games)) {
        const key = slot.slice(who.length + 1);
        if (!slot.startsWith(who + '|') || key === except || !g.solved || g.posted) continue;
        try { await A.call('qt_finish', result(key, g)); } catch { continue; }
        const all = readAll(); if (all.games[slot]) { all.games[slot].posted = true; writeAll(all); }
      }
    }

    // ---------------------------------------------------------------- hints
    // asking again about the same board shows the same hint, so it isn't counted twice
    function hint(v, board) {
      const g = v.game;
      if (g.hintBoard === board) return;
      g.hintBoard = board; g.hints = hintsOf(g) + 1; save(v);
      if (v.who) A.call('qt_hint', { puzzle_key: v.key, hint_count: g.hints }).catch(() => { /* goes with the next one, or with the time */ });
    }
    // the first one asks; after that they're simply counted
    function askHint(board, go, title = 'use a hint?', yes = 'show a hint') {
      const v = view, g = v?.game; if (!g || g.solved) return;
      const run = () => { if (view !== v || g.solved) return; hint(v, board); go(); };
      if (hintsOf(g)) run(); else root.qtConfirm(title, game.hintText || 'each one is counted next to your time.', yes, run, null, 'not yet');
    }

    // who else is here and how they did: asked for before you start, while paused and after you finish, never while you play
    function watch(v) {
      clearTimeout(poll);
      if (!v.who || !v.puzzle) return;
      const again = async () => {
        if (!showing(v)) return;
        if (!document.hidden && !(v.game && !v.game.solved && !v.game.pausedAt)) {
          if (v.game?.solved && !v.game.posted) await post(v);
          else try {
            const knew = v.times?.started;
            const [times, friends] = await Promise.all([A.call('qt_times', { puzzle_key: v.key }),
              !v.friends ? A.call('qt_me').then(me => me.friends, () => null) : v.friends]);
            v.times = times; v.friends = friends;
            if (showing(v)) { if (!v.game && !v.busy && v.times.started && !knew) G.render(); else drawTimes(v); }
          } catch { /* try again shortly */ }
        }
        clearTimeout(poll);
        if (showing(v)) poll = setTimeout(again, v.times?.players.some(p => !p.you && p.state !== 'done') || !v.game ? 5000 : 20000);
      };
      again();
    }

    // ---------------------------------------------------------------- drawing
    const signInBtn = '<button class="pill" type="button" data-cs="signin">sign in</button>';
    const took = p => {
      const n = p.hints, hints = n ? `, ${n} ${n === 1 ? 'hint' : 'hints'}` : '';
      return (p.score != null ? p.score.toLocaleString('en-US') : p.lost ? `${game.lostText || 'gave up'}, ${clock(p.seconds)}` : clock(p.seconds)) + hints;
    };
    const mineOf = (v, g) => ({ name: v.who, you: true, state: 'done', seconds: g.elapsed, hints: hintsOf(g), score: g.score, lost: g.lost });
    const measure = game.score ? 'scores' : 'times';
    function timesHTML(v) {
      const g = v.game, row = (who, text, you) => `<li${you ? ' class="you"' : ''}><span>${who}</span><span class="tg-leader" aria-hidden="true"></span><span>${text}</span></li>`;
      if (!v.who) return g?.solved ? `<ul class="tg-times">${row('you', took(mineOf(v, g)), true)}</ul>${A.ready ? `<p class="tg-small">sign in before the next one to compare ${measure} with friends.</p>` : ''}` : '';
      let players = v.times?.players || [];
      // finished here but not sent yet: the server's list doesn't know
      if (g?.solved && !v.times?.done) players = [...players.filter(p => !p.you), mineOf(v, g)];
      // a daily one lists every friend, whether or not they've opened it
      if (v.kind === 'daily' && v.times && v.friends) players = [...players, ...v.friends.filter(name => !players.some(p => p.name === name)).map(name => ({ name, state: 'here' }))];
      const rank = p => p.seconds != null || p.state === 'done' ? 0 : p.state === 'playing' ? 1 : 2;
      players = [...players].sort((a, b) => rank(a) - rank(b));
      const others = players.filter(p => !p.you), done = !!v.times?.done || !!g?.solved, shown = done ? players : others;
      const text = p => p.seconds != null ? took(p) : p.state === 'done' ? 'finished' : p.state === 'playing' ? 'playing…' : p.state === 'invited' ? 'invited' : 'not started';
      const list = shown.length ? `<ul class="tg-times">${shown.map(p => row(A.esc(p.name) + (p.you ? ' (you)' : ''), text(p), p.you)).join('')}</ul>` : '';
      if (!others.length) return list + (v.kind === 'round' ? '<p class="tg-small">nobody else is here yet.</p>' : v.friends ? '<p class="tg-small">no friends added yet. <a href="#account">add friends</a></p>' : '');
      return list + (done ? '' : `<p class="tg-small">${measure} show once you’ve finished.</p>`);
    }
    function drawTimes(v) { const box = $id('tgTimes'); if (box) { const html = timesHTML(v); if (box.dataset.was !== html) { box.innerHTML = html; box.dataset.was = html; } }
      const ask = $id('tgInvite'); if (ask) { const html = inviteHTML(v); if (ask.dataset.was !== html) { ask.innerHTML = html; ask.dataset.was = html; } } }
    // friends who aren't in this round yet, each a button that asks them to it
    function inviteHTML(v) {
      if (v.kind !== 'round' || !v.who || !v.times || !v.friends) return '';
      const here = v.times.players.map(p => p.name), left = v.friends.filter(name => !here.includes(name));
      return left.length ? `<p class="tg-small">invite a friend</p><div class="tg-row">${left.map(name => `<button class="pill" type="button" data-cs="invite" data-who="${A.esc(name)}" aria-label="invite ${A.esc(name)}">${A.esc(name)}</button>`).join('')}</div>` : v.friends.length ? '' : '<p class="tg-small"><a href="#account">add friends</a> to invite them here.</p>';
    }
    async function invite(v, who, button) {
      button.disabled = true;
      try {
        await A.call('qt_invite', { round_code: v.code, who });
        const said = $id('tgShared'); if (said) said.textContent = '';
        if (!v.times.players.some(p => p.name === who)) v.times.players.push({ name: who, state: 'invited' });
        if (showing(v)) drawTimes(v);
      } catch (e) { button.disabled = false; const said = $id('tgShared'); if (said) said.textContent = e.message; }
    }
    const linkOf = v => `${location.origin}${location.pathname}#${game.id}?round=${v.code}`;
    const shareRow = v => `<div id="tgInvite">${inviteHTML(v)}</div><div class="tg-share"><button class="pill" type="button" data-cs="share">copy the link</button><span class="tg-small" id="tgShared" role="status"></span></div>`;
    const againRow = v => `<div class="tg-row">${v.who ? '<button class="pill" type="button" data-cs="round">play another together</button>' : A.ready ? signInBtn : ''}</div>`;

    // before the start: the board stays out of sight
    function drawCard(v, host) {
      const signedOut = !v.who && A.ready, p = v.puzzle;
      let body;
      if (v.busy) body = '<p>one moment…</p>';
      else if (v.kind === 'round' && !v.who) body = A.ready ? `<h2>a friend wants to play ${game.name || game.id}</h2><p>sign in or make an account, and your ${measure} will show side by side.</p><div class="tg-row"><button class="primary" type="button" data-cs="signin">sign in</button></div>` : '<p>accounts aren’t set up on this site yet.</p>';
      else if (!p) body = '<div class="tg-row"><button class="pill" type="button" data-cs="retry">try again</button></div>';
      else if (v.game?.elsewhere) body = `<h2>you’ve played this one</h2><p>you finished it on another device.</p><div id="tgTimes">${timesHTML(v)}</div>${againRow(v)}`;
      else if (v.game?.pausedAt) body = `<h2>paused</h2><p>your clock is stopped at ${clock(secondsOf(v.game))}.</p><div class="tg-row"><button class="primary" type="button" data-cs="resume">carry on</button></div><div id="tgTimes">${v.who ? timesHTML(v) : ''}</div>`;
      else body = `<h2>${v.kind === 'daily' ? `${v.day === today() ? 'today' : 'yesterday'}’s ${noun}` : v.by === v.who ? `your ${noun} to share` : `${A.esc(v.by)}’s ${noun}`}</h2>
          <p>${game.about(p)} ${game.rules || 'your clock runs from start until you finish.'}</p>
          ${v.kind === 'round' ? shareRow(v) : ''}
          <div class="tg-row"><button class="primary" type="button" data-cs="start">${v.times?.started ? 'carry on' : 'start'}</button>${signedOut ? signInBtn : ''}</div>
          ${signedOut ? `<p class="tg-small">sign in first if you’d like friends to see your ${game.score ? 'score' : 'time'}.</p>` : ''}
          <div id="tgTimes">${v.who ? timesHTML(v) : ''}</div>
          ${v.leftover ? '<p class="tg-small">yesterday’s is still unfinished.</p><div class="tg-row"><button class="pill" type="button" data-cs="yesterday">go back to it</button></div>' : ''}`;
      host.innerHTML = `<div class="tg-card">${v.message ? `<p class="tg-small" role="alert">${v.message}</p>` : ''}${body}</div>`;
      act(host, v);
    }
    function drawDone(v, box) {
      const g = v.game;
      box.innerHTML = `<p class="tg-done-title">${game.doneTitle(g)} <span class="tg-done-time">${g.score != null ? g.score.toLocaleString('en-US') : clock(g.elapsed)}</span></p>
        ${v.message ? `<p class="tg-small" role="alert">${v.message}</p>` : ''}<div id="tgTimes">${timesHTML(v)}</div>
        ${v.kind === 'round' ? shareRow(v) : ''}${againRow(v)}`;
      act(box, v);
    }
    function act(box, v) {
      box.onclick = e => {
        const what = e.target.closest('[data-cs]')?.dataset.cs;
        if (what === 'start') start(v);
        else if (what === 'resume') resume(v);
        else if (what === 'signin') A.signIn(location.hash);
        else if (what === 'retry') { v.busy = true; v.message = ''; G.render(); load(v); }
        else if (what === 'round') newRound(v.level);
        else if (what === 'share') share(v);
        else if (what === 'invite') { const b = e.target.closest('[data-cs]'); invite(v, b.dataset.who, b); }
        else if (what === 'yesterday') location.hash = `#${game.id}?daily=${v.leftover}`;
      };
    }
    async function share(v) {
      const said = $id('tgShared'), url = linkOf(v);
      try { await navigator.clipboard.writeText(url); said.textContent = 'copied. send it to them.'; }
      catch { said.textContent = url; }
    }

    // makes a fresh one and opens its page, ready to send
    let making = false;
    async function newRound(level) {
      if (making) return;
      if (!A.name()) { A.signIn(location.hash); return; }
      making = true;
      const v = view = { kind: 'round', level, who: A.name(), key: '', code: '', puzzle: null, game: null, times: null, message: '', busy: true };
      G.take(v);
      try {
        await G.load();
        const p = await G.make(level);
        if (!p) throw new Error(`that ${noun} would not come together. please try again.`);
        const code = await A.call('qt_round_new', { game: game.id, puzzle: G.pack(p) });
        if (showing(v)) location.hash = `#${game.id}?round=${code}`;
      } catch (e) {
        if (showing(v)) root.qtConfirm(`no new ${noun} yet`, e.message, 'try again', () => newRound(level), () => root.render(), 'back');
      } finally { making = false; }
    }

    // ---------------------------------------------------------------- pieces of the page
    // the buttons that lead between playing alone and with others
    const ways = v => `<span class="tg-ways">${v?.kind === 'daily' ? '' : `<button class="pill" data-tg-way="daily" type="button">today’s ${noun}</button>`}${A.ready && v?.kind !== 'round' ? '<button class="pill" data-tg-way="round" type="button">play together</button>' : ''}${v ? '<button class="pill" data-tg-way="solo" type="button">on my own</button>' : ''}</span>`;
    const pickLevel = v => LEVELS.length < 2 ? '' : v.kind === 'round' ? (v.level ? `<span class="tg-level">${game.levels[v.level]}</span>` : '') : `<select class="pill" id="tgLevel" aria-label="difficulty">${LEVELS.map(l => `<option value="${l}"${l === v.level ? ' selected' : ''}>${game.levels[l]}</option>`).join('')}</select>`;
    const timer = v => game.score || !playing(v) ? '' : `<span class="tg-timer" id="tgTimer" aria-label="time spent">${clock(v.game.solved ? v.game.elapsed : secondsOf(v.game))}</span>${v.game.solved ? '' : '<button class="pill" id="tgPause" type="button">pause</button>'}`;
    const doneBox = v => v ? '<div class="tg-done" id="tgDone" role="status" hidden></div>' : '';
    // the whole page while there's no board to show
    function waiting(title) {
      const v = view;
      root.layout(title, '', `<div class="tg-bar">${pickLevel(v)}${ways(v)}</div><div class="tg-host" id="tgCard"></div>`);
      wire(() => v.level || LEVELS[0]);
      drawCard(v, $id('tgCard'));
    }
    // after the page is drawn; soloLevel says which difficulty "play together" should use
    function wire(soloLevel) {
      const v = view, page = document.querySelector('.page .view');
      if (v) page.dataset.tg = game.id;
      page.querySelectorAll('[data-tg-way]').forEach(b => { b.onclick = () => {
        const way = b.dataset.tgWay;
        if (way === 'daily') location.hash = `#${game.id}?daily`;
        else if (way === 'solo') location.hash = '#' + game.id;
        else newRound(view?.level || soloLevel?.() || LEVELS[0]);
      }; });
      const rest = $id('tgPause'); if (rest) rest.onclick = () => pause(v);
      const pick = $id('tgLevel');
      if (pick) pick.onchange = () => { setLevel(pick.value); redraw(); };
      clearInterval(ticker);
      if (playing(v)) {
        if (!v.game.solved) ticker = setInterval(() => { const t = $id('tgTimer'); if (!showing(v) || v.game.solved) { clearInterval(ticker); if (t && view === v) t.textContent = clock(v.game.elapsed); } else if (t) t.textContent = clock(secondsOf(v.game)); }, 1000);
        G.paint();
      }
    }

    return { route, redraw, waiting, wire, ways, pickLevel, timer, doneBox, playing, view: () => view, open, close, setLevel, save, tick, pause, finish, solved, hint, askHint, hintsOf, drawCard, drawDone, newRound };
  }

  // ---------------------------------------------------------------- invitations from friends
  // a line per invitation, on the contents page and on the page of the game it's for. Asked for as
  // a page opens, when the site is looked at again, and now and then on the contents page.
  const Invites = (() => {
    let list = [], of = null, page = '', names = {}, last = 0, off = false, touched = false;
    function paint() {
      const box = $id('qtInvites'); if (!box) return;
      const here = of === A.name() ? list.filter(i => (page === 'home' || i.game === page) && !location.hash.endsWith('round=' + i.code)) : [];
      box.innerHTML = here.map(i => `<div class="invite"><span>${A.esc(i.by)} wants to play ${A.esc(names[i.game] || i.game)}</span><span class="invite-do"><a class="invite-go" href="#${A.esc(i.game)}?round=${A.esc(i.code)}">join</a><button type="button" data-decline="${A.esc(i.code)}">not now</button></span></div>`).join('');
      box.onclick = e => {
        const code = e.target.closest('[data-decline]')?.dataset.decline; if (!code) return;
        list = list.filter(i => i.code !== code); paint();
        A.call('qt_invite_decline', { round_code: code }).catch(() => { /* it comes back next time */ });
      };
    }
    async function refresh() {
      const who = A.name();
      if (!who || off || document.hidden || Date.now() - last < 5000) return;
      last = Date.now();
      try {
        const got = await A.call('qt_invites_mine');
        if (who !== A.name()) return;
        list = got; of = who;
        // never push a board down while someone is playing on it
        if (page === 'home' || !touched) paint();
      } catch (e) { if (e.code === 'PGRST202') off = true; /* the database is from before invitations */ }
    }
    addEventListener('pointerdown', () => { touched = true; }, true);
    addEventListener('keydown', () => { touched = true; }, true);
    document.addEventListener('visibilitychange', refresh);
    setInterval(() => { if (page === 'home') refresh(); }, 30000);
    return { draw(where, labels) { page = where; names = labels; touched = false; paint(); refresh(); } };
  })();

  root.QtInvites = Invites;
  root.QtTogether = { create, clock, rng, hash, today, dayIndex };
})(window);
