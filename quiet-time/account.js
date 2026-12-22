/* quiet time — accounts: signing in, friends, and the calls that store times.
   Talks to Supabase directly (no library). Names stand in for email addresses: nothing is ever
   emailed, so there is also no password reset. */
(function (root) {
  'use strict';
  const CFG = root.QT_ONLINE || {}, KEY = 'lg-account';
  const BASE = String(CFG.url || '').trim().replace(/\/+$/, ''), APIKEY = String(CFG.key || '').trim();
  const ready = !!(BASE && APIKEY);
  const address = name => `${name}@${new URL(BASE).hostname}`;
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const $id = id => document.getElementById(id);

  const MESSAGES = {
    offline: 'can’t reach the server just now. check the connection and try again.',
    signed_out: 'please sign in again.',
    invalid_credentials: 'that username and password don’t match.',
    user_already_exists: 'that username is taken. if it’s yours, sign in instead.',
    email_exists: 'that username is taken. if it’s yours, sign in instead.',
    name_taken: 'that username is taken.',
    weak_password: 'please pick a longer password.',
    over_request_rate_limit: 'too many tries. wait a few minutes.',
    signup_disabled: 'new accounts are closed at the moment.',
    needs_confirm: 'the account was made, but “confirm email” is still on in supabase. turn it off, then try again.',
    email_not_confirmed: '“confirm email” is still on in supabase, so this account can’t sign in.',
    no_such_player: 'nobody here has that name.',
    thats_you: 'that’s you.',
    too_many: 'that’s enough of those for now.',
    no_such_round: 'that link doesn’t lead to a puzzle.',
    not_friends: 'you can only invite friends.',
    PGRST202: 'invites aren’t switched on yet. copy the link instead.',
    wrong_day: 'that puzzle’s day is over. reload for today’s.'
  };
  const fault = code => Object.assign(new Error(MESSAGES[code] || 'something went wrong. please try again.'), { code });

  // ---------------------------------------------------------------- the session
  const read = () => { try { const s = JSON.parse(localStorage.getItem(KEY)); return s && s.token && s.refresh && s.name ? s : null; } catch { return null; } };
  const write = s => { try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch { /* storage blocked */ } };
  const name = () => ready ? read()?.name || null : null;

  async function send(path, body, token) {
    let res;
    try {
      res = await fetch(BASE + path, { method: 'POST', headers: { apikey: APIKEY, 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body || {}) });
    } catch { throw fault('offline'); }
    const data = await res.json().catch(() => null);
    if (res.ok) return data;
    if (res.status >= 500) throw fault('offline');
    // the database's own refusals arrive as the message, Supabase's as a code
    const code = MESSAGES[data?.message] ? data.message : data?.error_code || data?.code || 'unknown';
    throw Object.assign(fault(code), { status: res.status });
  }
  function keep(data, who) {
    const s = { token: data.access_token, refresh: data.refresh_token, until: Date.now() + (data.expires_in || 3600) * 1000, name: who };
    write(s); return s;
  }
  let renewing = null;
  function renew(old) {
    return renewing ||= (async () => {
      const now = read();
      if (now && now.token !== old.token) return now;  // another tab already did
      try { return keep(await send('/auth/v1/token?grant_type=refresh_token', { refresh_token: old.refresh }), old.name); }
      catch (e) {
        if (e.code === 'offline' || e.status === 429) throw e;
        const after = read();
        if (after && after.token !== old.token) return after;
        write(null); throw fault('signed_out');
      }
    })().finally(() => { renewing = null; });
  }
  async function call(fn, args) {
    let s = ready && read();
    if (!s) throw fault('signed_out');
    if (s.until - Date.now() < 60000) s = await renew(s);
    try { return await send('/rest/v1/rpc/' + fn, args, s.token); }
    catch (e) { if (e.status !== 401) throw e; s = await renew(s); return send('/rest/v1/rpc/' + fn, args, s.token); }
  }

  async function enter(how, who, password) {
    const body = { email: address(who), password };
    const data = await send(how === 'new' ? '/auth/v1/signup' : '/auth/v1/token?grant_type=password', body);
    if (!data?.access_token) throw fault('needs_confirm');
    keep(data, who);
    try { await call('qt_me'); } catch (e) { write(null); throw e; }
  }
  function leave() {
    const s = read(); write(null);
    if (s) send('/auth/v1/logout?scope=local', {}, s.token).catch(() => {});
  }

  // ---------------------------------------------------------------- the page
  // where to go back to after signing in (a round's link, say)
  let next = '';
  function signIn(then) { next = then || ''; location.hash = '#account'; }

  function drawAccount() {
    if (!ready) { root.layout('friends', '', '<p class="ac-text">accounts aren’t set up on this site yet.</p>'); return; }
    if (name()) drawFriends(); else drawSignIn();
  }
  function drawSignIn() {
    root.layout('sign in', '', `
      <form class="ac" id="acForm">
        <label class="ac-field">username<input id="acName" name="username" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="20" required></label>
        <label class="ac-field">password<input id="acPass" name="password" type="password" autocomplete="current-password" minlength="8" required></label>
        <p class="ac-msg" id="acMsg" role="alert"></p>
        <div class="ac-row"><button class="primary" type="submit" value="in">sign in</button><button class="pill" type="submit" value="new">make an account</button></div>
        <p class="ac-small">usernames use letters, numbers and _. passwords need at least 8 characters. there’s no reset email, so save it somewhere.</p>
      </form>`);
    $id('acForm').onsubmit = async e => {
      e.preventDefault();
      const how = e.submitter?.value || 'in', who = $id('acName').value.trim().toLowerCase(), msg = $id('acMsg');
      if (!/^[a-z0-9_]{2,20}$/.test(who)) { msg.textContent = 'a username is 2 to 20 letters, numbers or _.'; return; }
      const buttons = e.target.querySelectorAll('button');
      buttons.forEach(b => { b.disabled = true; }); msg.textContent = 'one moment…';
      try {
        await enter(how, who, $id('acPass').value);
        if (!msg.isConnected) return;
        if (next) { const to = next; next = ''; location.hash = to; } else drawAccount();
      } catch (err) { msg.textContent = err.message; buttons.forEach(b => { b.disabled = false; }); }
    };
  }
  function drawFriends() {
    root.layout('friends', '', `
      <div class="ac">
        <div class="ac-row ac-top"><span>signed in as ${esc(name())}</span><button class="pill" type="button" id="acOut">sign out</button></div>
        <div id="acLists"><p class="ac-text">one moment…</p></div>
        <form class="ac-row" id="acAdd"><input id="acWho" aria-label="a friend’s name" placeholder="a friend’s name" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="20" required><button class="primary" type="submit">add</button></form>
        <p class="ac-msg" id="acMsg" role="status"></p>
      </div>`);
    const msg = $id('acMsg'), lists = $id('acLists');
    const list = (title, people, buttons) => people.length ? `<h2 class="ac-head">${title}</h2><ul class="ac-list">${people.map(p => `<li><span>${esc(p)}</span><span class="ac-row">${buttons.map(([act, label]) => `<button class="pill" type="button" data-act="${act}" data-who="${esc(p)}" aria-label="${label} ${esc(p)}">${label}</button>`).join('')}</span></li>`).join('')}</ul>` : '';
    const show = me => {
      if (!lists.isConnected) return;
      lists.innerHTML = list('wants to be friends', me.incoming, [['add', 'accept'], ['remove', 'decline']]) + list('friends', me.friends, [['ask', 'remove']]) + list('waiting for an answer', me.outgoing, [['remove', 'cancel']])
        || '<p class="ac-text">no friends yet. type a friend’s name to add them; they’ll need to accept.</p>';
    };
    const run = async (fn, args, said) => {
      msg.textContent = '';
      try { const me = await call(fn, args); show(me); if (said) msg.textContent = said(me); return true; }
      catch (e) { if (!msg.isConnected) return false; if (e.code === 'signed_out') drawAccount(); else msg.textContent = e.message; return false; }
    };
    lists.onclick = e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const who = b.dataset.who, drop = () => run('qt_friend_remove', { who });
      if (b.dataset.act === 'add') run('qt_friend_add', { who });
      else if (b.dataset.act === 'ask') root.qtConfirm(`remove ${esc(who)}?`, 'you won’t see each other’s times.', 'remove', drop, null, 'keep');
      else drop();
    };
    $id('acAdd').onsubmit = async e => {
      e.preventDefault();
      const who = $id('acWho').value.trim().toLowerCase();
      if (await run('qt_friend_add', { who }, me => me.friends.includes(who) ? `you and ${who} are friends.` : `asked ${who}.`) && $id('acWho')) $id('acWho').value = '';
    };
    $id('acOut').onclick = () => { leave(); drawAccount(); };
    run('qt_me');
  }

  root.drawAccount = drawAccount;
  root.QtAccount = { ready, name, call, signIn, esc };
})(window);
