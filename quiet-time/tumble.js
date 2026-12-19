/* Quiet Time — tumble. A little sprout runs down a tunnel among the stars.
   Walk onto a wall and the whole tunnel turns so that wall becomes the floor.
   Canvas only, local-only progress, no external dependencies. */
const TUMBLE_LEVELS = 60;
const TUMBLE_FALLS = ['oops, a little slip', 'a little tumble', 'whoops, a slip', 'tumble! it happens'];
let tumble = null;          // live game state
let tumbleKeys = { left: false, right: false };
let tumbleJumpQueued = 0;   // seconds left on a buffered jump press
let tumbleJumpHeld = false; // holding jump makes the jump float longer, up to a limit
let tumbleFloatTimer = 0;    // a touch jump floats as if held, then lets go on its own

function tumbleRand(seed) {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// Each level is generated from its number, so it is the same every time you play it.
// A guaranteed path runs through every level; everything else is scenery and shortcuts.
function tumbleLevel(n) {
  const rnd = tumbleRand(n * 7919 + 13);
  // difficulty ramps gently over all levels: faster, more sides, fewer spare tiles, wider gaps
  const t = (n - 1) / (TUMBLE_LEVELS - 1);
  const sides = n <= 8 ? 4 : n <= 16 ? 5 : n <= 24 ? 6 : n <= 32 ? 7 : n <= 40 ? 8 : n <= 50 ? 10 : 12;
  const len = 70 + Math.round(n * 7);
  // chance an off-path tile exists: about half are missing from the very first level
  const density = 0.55 - 0.3 * t;
  const maxGap = n < 4 ? 1 : n < 14 ? 2 : n < 40 ? 3 : 4;
  const rows = [];
  for (let r = 0; r < len + 14; r++) {
    rows.push(Array.from({ length: sides }, () => r < 8 || r >= len || rnd() < density));
  }
  let r = 8, safe = 0;
  while (r < len) {
    const run = 2 + Math.floor(rnd() * 3);
    for (let k = 0; k < run && r + k < len; k++) rows[r + k][safe] = true;
    r += run;
    const pick = rnd();
    if (pick < 0.5) {
      const gap = 1 + Math.floor(rnd() * maxGap);
      for (let k = 0; k < gap && r + k < len - 2; k++) rows[r + k][safe] = false;
      r += gap;
    } else if (pick < 0.8) {
      const next = (safe + (rnd() < 0.5 ? 1 : sides - 1)) % sides;
      for (let k = 0; k < 5 && r + k < len; k++) { rows[r + k][safe] = true; rows[r + k][next] = true; }
      safe = next; r += 5;
    }
  }
  return { n, sides, len, rows, speed: 4.8 + 6.4 * Math.pow(t, 1.2) };
}

function tumbleSaved() {
  const s = storage.get('tumble') || {};
  const unlocked = Math.min(TUMBLE_LEVELS, Math.max(1, s.unlocked | 0));
  return { unlocked, level: Math.min(unlocked, Math.max(1, s.level | 0)), tries: s.tries | 0 };
}
function tumbleSave() { storage.set('tumble', { unlocked: tumble.unlocked, level: tumble.level.n, tries: tumble.tries }); }

function tumbleReset(levelNum, state = 'ready') {
  const saved = tumbleSaved();
  const level = tumbleLevel(levelNum);
  const side = 0;
  tumble = {
    ...(tumble || {}), unlocked: Math.max(saved.unlocked, tumble?.unlocked || 1), tries: tumble?.tries ?? saved.tries,
    level, state, goal: null, z: 1, a: side + 0.5, h: 0, vh: 0, air: false, falling: false, coyote: 0, t: 0,
    rot: Math.PI / 2 - 2 * Math.PI * (side + 0.5) / level.sides
  };
  tumbleJumpQueued = 0;
  tumbleSave(); tumbleHud();
}

function tumbleSolid(row, side) {
  const rows = tumble.level.rows;
  if (row < 0 || row >= rows.length) return true;
  return rows[row][((side % tumble.level.sides) + tumble.level.sides) % tumble.level.sides];
}

function tumbleAct() {
  if (tumble.state === 'playing') { tumbleJumpQueued = 0.14; return; }
  if (tumble.state === 'cleared') {
    if (tumble.level.n < TUMBLE_LEVELS) tumbleReset(tumble.level.n + 1, 'playing');
    else tumbleReset(1, 'ready');
    return;
  }
  if (tumble.state === 'fell') { tumbleReset(tumble.level.n, 'playing'); return; }
  tumble.state = 'playing'; tumbleHud();
}

// touch: swipe left or right to hop one side over; swipe up for a full, floaty jump
function tumbleSwipe(dir) {
  const s = tumble;
  if (s.state !== 'playing') { tumbleAct(); return; }
  if (s.falling) return;
  s.goal = (s.goal ?? Math.floor(s.a) + 0.5) + dir;
}
function tumbleTouchJump() {
  tumbleJumpHeld = true; tumbleAct();
  clearTimeout(tumbleFloatTimer);
  tumbleFloatTimer = setTimeout(() => { tumbleJumpHeld = false; }, 420);
}

function tumbleStep(dt) {
  const s = tumble, L = s.level;
  s.t += dt;
  if (s.state !== 'playing') return;
  const width = 2 * Math.tan(Math.PI / L.sides);
  const lateral = 2.7 / width;
  const dir = (tumbleKeys.left ? 1 : 0) - (tumbleKeys.right ? 1 : 0);
  if (!s.falling) {
    // a swipe glides the sprout to the middle of the next side (like changing lanes); held keys steer freely
    if (s.goal != null && !dir) {
      const d = s.goal - s.a, stepA = Math.max(lateral * 2.5, 6) * dt;
      if (Math.abs(d) <= stepA) { s.a = s.goal; s.goal = null; } else s.a += Math.sign(d) * stepA;
    } else { s.goal = null; s.a += dir * lateral * dt; }
    const before = s.a;
    s.a = ((s.a % L.sides) + L.sides) % L.sides;
    if (s.goal != null) s.goal += s.a - before;
  } else s.goal = null;
  s.z += L.speed * dt;
  tumbleJumpQueued = Math.max(0, tumbleJumpQueued - dt);

  const side = Math.floor(s.a), row = Math.floor(s.z);
  if (!s.air && !s.falling) {
    if (tumbleSolid(row, side)) s.coyote = 0;
    else if ((s.coyote += dt) > 0.08) { s.falling = true; s.vh = 0; }
    if (tumbleJumpQueued > 0 && !s.falling) { s.air = true; s.vh = 1.9; s.holdT = 0; s.boosted = false; tumbleJumpQueued = 0; s.coyote = 0; }
  }
  if (s.air || s.falling) {
    // every jump starts as a little hop (about a quarter of the full height). still holding jump
    // after 0.11s boosts it into the full, floaty leap (gentle gravity until 0.41s); a quick tap,
    // let go before then, stays a little hop. letting go during the leap ends the float
    let grav = 14;
    if (s.air && tumbleJumpHeld && s.holdT < 0.41) {
      s.holdT += dt;
      if (s.holdT >= 0.11) { if (!s.boosted) { s.boosted = true; s.vh = 1.9; } grav = 5; }
    } else s.holdT = 1;
    s.vh -= grav * dt;
    s.h += s.vh * dt;
    if (s.air && s.h <= 0) {
      if (tumbleSolid(row, side)) { s.h = 0; s.vh = 0; s.air = false; }
      else if (s.h < -0.06) { s.air = false; s.falling = true; }
    }
  }
  if (s.falling && s.h < -1.6) {
    s.state = 'fell'; s.tries++; s.fallMsg = TUMBLE_FALLS[Math.floor(Math.random() * TUMBLE_FALLS.length)]; tumbleSave(); tumbleHud();
  }
  if (s.z >= L.len + 5) {
    s.state = 'cleared';
    if (L.n < TUMBLE_LEVELS) s.unlocked = Math.max(s.unlocked, L.n + 1);
    tumbleSave(); tumbleHud();
  }
}

// colour helpers
const TUMBLE_BG = [27, 44, 33];
function tumbleMix(c, t) {
  return `rgb(${c.map((v, i) => Math.round(v + (TUMBLE_BG[i] - v) * t)).join(',')})`;
}

function tumbleDraw(ctx, W, H) {
  const s = tumble, L = s.level, N = L.sides;
  // ease the tunnel round so the side underfoot becomes the floor
  const target = Math.PI / 2 - 2 * Math.PI * (Math.floor(s.a) + 0.5) / N;
  let diff = target - s.rot;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  s.rot += diff * Math.min(1, s.dtLast * 9);

  const g = ctx.createRadialGradient(W / 2, H * 0.45, 0, W / 2, H * 0.45, W * 0.7);
  g.addColorStop(0, '#12221a'); g.addColorStop(1, '#22382a');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // a few slow stars in the distance
  for (let i = 0; i < 40; i++) {
    const ang = i * 2.399 + s.rot, rad = (0.05 + ((i * 37) % 100) / 100 * 0.25) * W;
    ctx.fillStyle = `rgba(247,239,220,${0.15 + (i % 5) * 0.08})`;
    ctx.fillRect(W / 2 + Math.cos(ang) * rad, H * 0.45 + Math.sin(ang) * rad, 1.5, 1.5);
  }

  const cx = W / 2, cy = H * 0.45, F = Math.min(H, W * 0.9) * 0.8, dp = 2.4, camZ = s.z - dp;
  const R = 1 / Math.cos(Math.PI / N);
  const verts = Array.from({ length: N + 1 }, (_, k) => {
    const th = s.rot + 2 * Math.PI * k / N;
    return [Math.cos(th) * R, Math.sin(th) * R];
  });
  const P = (v, z) => [cx + v[0] * F / z, cy + v[1] * F / z];
  const far = Math.floor(s.z) + 38, near = Math.floor(camZ);
  const drawRow = r => {
    let zA = r - camZ, zB = r + 1 - camZ;
    if (zB <= 0.3) return;
    zA = Math.max(zA, 0.3);
    const fog = Math.min(1, Math.max(0, (zA - 2) / 34));
    for (let i = 0; i < N; i++) {
      if (!tumbleSolid(r, i)) continue;
      const finish = r >= L.len;
      const base = finish ? [216, 180, 106] : (r + i) % 2 ? [128, 157, 116] : [112, 142, 103];
      const a = P(verts[i], zA), b = P(verts[i + 1], zA), c = P(verts[i + 1], zB), d = P(verts[i], zB);
      ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.lineTo(...c); ctx.lineTo(...d); ctx.closePath();
      ctx.fillStyle = tumbleMix(base, fog); ctx.fill();
      ctx.strokeStyle = tumbleMix([62, 88, 64], fog); ctx.lineWidth = 1; ctx.stroke();
    }
  };
  // far rows, then the sprout, then the rows in front of it (so a fall disappears behind the edge)
  const split = Math.floor(s.z - 0.0001);
  for (let r = far; r >= split; r--) drawRow(r);
  tumbleDrawSprout(ctx, verts, P, dp, F);
  for (let r = split - 1; r >= near; r--) drawRow(r);

  // progress line along the top
  const prog = Math.min(1, s.z / (L.len + 5));
  ctx.fillStyle = 'rgba(247,239,220,.18)'; ctx.fillRect(16, 14, W - 32, 4);
  ctx.fillStyle = '#d8b46a'; ctx.fillRect(16, 14, (W - 32) * prog, 4);

  if (s.state !== 'playing') {
    const msg = {
      ready: [`level ${L.n}`, 'tap or press space to begin'],
      fell: [s.fallMsg || TUMBLE_FALLS[0], 'tap or press space to try again'],
      cleared: L.n < TUMBLE_LEVELS ? ['level cleared ✿', `tap for level ${L.n + 1}`] : ['every level cleared ✿', 'tap to start again from level 1']
    }[s.state];
    ctx.fillStyle = 'rgba(18,34,26,.55)'; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.fillStyle = '#f7efdc';
    ctx.font = `${Math.round(Math.min(34, W / 14))}px 'Libre Baskerville', Georgia, serif`;
    ctx.fillText(msg[0], W / 2, H * 0.42);
    ctx.font = `${Math.round(Math.min(17, W / 26))}px 'DM Sans', system-ui, sans-serif`;
    ctx.fillStyle = '#d7e2d0'; ctx.fillText(msg[1], W / 2, H * 0.42 + 34);
  }
}

function tumbleDrawSprout(ctx, verts, P, dp, F) {
  const s = tumble, side = Math.floor(s.a), f = s.a - side;
  const v0 = verts[side], v1 = verts[side + 1];
  const foot = [v0[0] + (v1[0] - v0[0]) * f, v0[1] + (v1[1] - v0[1]) * f];
  const mid = [(v0[0] + v1[0]) / 2, (v0[1] + v1[1]) / 2];
  const len = Math.hypot(...mid), nrm = [mid[0] / len, mid[1] / len];   // outward normal of this side
  const at = [foot[0] - nrm[0] * s.h, foot[1] - nrm[1] * s.h];
  const [x, y] = P(at, dp), [gx, gy] = P(foot, dp);
  const u = F / dp * 0.16, tilt = Math.atan2(nrm[1], nrm[0]) - Math.PI / 2;
  // soft shadow on the floor while in the air
  if (s.h > 0.02 && !s.falling) {
    ctx.save(); ctx.translate(gx, gy); ctx.rotate(tilt);
    ctx.fillStyle = 'rgba(20,35,26,.35)';
    ctx.beginPath(); ctx.ellipse(0, 0, u * 0.8 * (1 - s.h), u * 0.25, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  ctx.save(); ctx.translate(x, y); ctx.rotate(tilt);
  const step = s.state === 'playing' && !s.air && !s.falling ? Math.sin(s.t * 18) : 0;
  // feet
  ctx.fillStyle = '#6b4f3c';
  ctx.beginPath(); ctx.ellipse(-u * 0.38, -u * 0.12 - Math.max(0, step) * u * 0.25, u * 0.28, u * 0.16, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(u * 0.38, -u * 0.12 - Math.max(0, -step) * u * 0.25, u * 0.28, u * 0.16, 0, 0, Math.PI * 2); ctx.fill();
  // body
  const bob = Math.abs(step) * u * 0.08;
  ctx.fillStyle = '#f7efdc';
  ctx.beginPath(); ctx.ellipse(0, -u * 1.0 - bob, u * 0.82, u * 0.78, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#6b4f3c'; ctx.lineWidth = Math.max(1, u * 0.06); ctx.stroke();
  if (s.state === 'playing') {
    // running away from us: just his round back and the sprout on top
  } else {
    // between runs he turns round to say hello
    // cheeks and eyes
    ctx.fillStyle = '#e6a9b4';
    ctx.beginPath(); ctx.arc(-u * 0.42, -u * 0.86 - bob, u * 0.12, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(u * 0.42, -u * 0.86 - bob, u * 0.12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2f4a36';
    ctx.beginPath(); ctx.arc(-u * 0.24, -u * 1.06 - bob, u * 0.11, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(u * 0.24, -u * 1.06 - bob, u * 0.11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fffaf0';   // little sparkles in the eyes
    ctx.beginPath(); ctx.arc(-u * 0.20, -u * 1.10 - bob, u * 0.04, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(u * 0.28, -u * 1.10 - bob, u * 0.04, 0, Math.PI * 2); ctx.fill();
    // a simple little smile
    ctx.strokeStyle = '#2f4a36'; ctx.lineWidth = Math.max(1.2, u * 0.06); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, -u * 0.96 - bob, u * 0.13, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke();
  }
  // sprout on top
  ctx.strokeStyle = '#7f9c6c'; ctx.lineWidth = Math.max(1.5, u * 0.09); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, -u * 1.75 - bob); ctx.quadraticCurveTo(u * 0.05, -u * 2.05 - bob, 0, -u * 2.2 - bob); ctx.stroke();
  ctx.fillStyle = '#93b27c';
  ctx.beginPath(); ctx.ellipse(u * 0.25, -u * 2.2 - bob, u * 0.28, u * 0.13, -0.5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-u * 0.22, -u * 2.12 - bob, u * 0.22, u * 0.11, 0.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function tumbleHud() {
  const sel = $('#tumbleLevel');
  if (!sel || !tumble) return;
  sel.innerHTML = Array.from({ length: tumble.unlocked }, (_, i) => `<option value="${i + 1}">level ${i + 1}</option>`).join('');
  sel.value = tumble.level.n;
  $('#tumbleInfo').textContent = `${tumble.level.sides}-sided tunnel · ${tumble.tries} ${tumble.tries === 1 ? 'tumble' : 'tumbles'}`;
}

function drawTumble() {
  const saved = tumbleSaved();
  tumble = null;
  tumble = { unlocked: saved.unlocked, tries: saved.tries };
  layout('tumble', '', `
    <div class="controls tumble-bar">
      <select class="pill" id="tumbleLevel" aria-label="level"></select>
      <button class="pill" id="tumbleRestart" type="button">restart level</button>
      <span class="tag" id="tumbleInfo"></span>
    </div>
    <div class="tumble-stage" id="tumbleStage">
      <canvas id="tumbleCanvas" aria-label="tumble: a little sprout running down a tunnel. use left and right to move, space to jump; on a touch screen, swipe left or right to change sides, tap for a short hop, and swipe up or hold for a long jump."></canvas>
    </div>
    <p class="tumble-help tumble-touch">swipe ◀ ▶ to change sides · tap to hop · swipe up or hold to leap</p>`);
  tumbleReset(saved.level, 'ready');
  $('#tumbleLevel').onchange = e => tumbleReset(+e.target.value, 'ready');
  $('#tumbleRestart').onclick = () => tumbleReset(tumble.level.n, 'ready');
  const canvas = $('#tumbleCanvas');
  // a mouse click jumps (hold to float); a finger swipes like a runner game: the swipe counts as
  // soon as it has gone 24px, without waiting for the finger to lift. a quick tap is a short hop;
  // a finger held still for 0.15s jumps and floats for as long as it stays down
  let touch = null;
  canvas.onpointerdown = e => {
    e.preventDefault();
    if (e.pointerType === 'mouse') { tumbleJumpHeld = true; tumbleAct(); return; }
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    clearTimeout(touch?.wait);
    const t = touch = { id: e.pointerId, x: e.clientX, y: e.clientY, done: false, hold: false };
    t.wait = setTimeout(() => {
      if (touch !== t || t.done) return;
      t.done = t.hold = true; clearTimeout(tumbleFloatTimer); tumbleJumpHeld = true; tumbleAct();
    }, 150);
  };
  canvas.onpointermove = e => {
    if (!touch || touch.id !== e.pointerId || touch.done) return;
    const dx = e.clientX - touch.x, dy = e.clientY - touch.y;
    if (Math.hypot(dx, dy) < 24) return;
    touch.done = true; clearTimeout(touch.wait);
    if (Math.abs(dx) > Math.abs(dy)) tumbleSwipe(dx < 0 ? 1 : -1);
    else if (dy < 0) tumbleTouchJump();
  };
  canvas.onpointerup = e => {
    if (e.pointerType === 'mouse') { tumbleJumpHeld = false; return; }
    if (!touch || touch.id !== e.pointerId) return;
    clearTimeout(touch.wait);
    if (!touch.done) { clearTimeout(tumbleFloatTimer); tumbleJumpHeld = false; tumbleAct(); }
    if (touch.hold) tumbleJumpHeld = false;
    touch = null;
  };
  canvas.onpointercancel = canvas.onpointerleave = e => {
    if (e.pointerType === 'mouse') { tumbleJumpHeld = false; return; }
    if (touch) { clearTimeout(touch.wait); if (touch.hold) tumbleJumpHeld = false; }
    touch = null;
  };
  const ctx = canvas.getContext('2d');
  const coarse = matchMedia('(hover:none),(pointer:coarse)').matches;
  let last = performance.now();
  // bring the tunnel to the top of the screen on a touch screen, so it all fits like an app
  if (coarse) requestAnimationFrame(() => requestAnimationFrame(() => {
    const v = document.querySelector('.page .view');
    if (v) scrollTo({ top: v.getBoundingClientRect().top + scrollY - 4 - qtSafeTop(), behavior: 'instant' });
  }));
  const frame = now => {
    if (!canvas.isConnected) { tumbleKeys = { left: false, right: false }; return; }
    const stage = $('#tumbleStage'), dpr = Math.min(2, devicePixelRatio || 1);
    // on a touch screen the tunnel fills the rest of the screen (at most a little taller than wide)
    const W = stage.clientWidth;
    let H = Math.round(Math.min(W * 0.66, innerHeight * 0.62));
    if (coarse) {
      const top = stage.getBoundingClientRect().top + scrollY;
      H = Math.round(Math.max(H, Math.min(W * 1.7, innerHeight - Math.min(top, innerHeight * 0.35) - 46)));
    }
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.height = H + 'px';
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const dt = Math.min(1 / 30, (now - last) / 1000); last = now;
    tumble.dtLast = dt;
    tumbleStep(dt);
    tumbleDraw(ctx, W, H);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

const TUMBLE_KEYMAP = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right' };
document.addEventListener('keydown', e => {
  if (!$('#tumbleCanvas') || e.target.closest?.('select,input,textarea')) return;
  if (TUMBLE_KEYMAP[e.key]) { tumbleKeys[TUMBLE_KEYMAP[e.key]] = true; e.preventDefault(); }
  else if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { e.preventDefault(); tumbleJumpHeld = true; if (!e.repeat) tumbleAct(); }
});
document.addEventListener('keyup', e => {
  if (TUMBLE_KEYMAP[e.key]) tumbleKeys[TUMBLE_KEYMAP[e.key]] = false;
  if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') tumbleJumpHeld = false;
});
window.addEventListener('blur', () => { tumbleKeys = { left: false, right: false }; tumbleJumpHeld = false; });
