// UHS Street: an original 5-on-5 arcade street football game.
// Offense always attacks to the right. The field is measured in yards.
(() => {
'use strict';

// ---------- constants ----------
const cvs = document.getElementById('game');
const ctx = cvs.getContext('2d');
const W = 1024, H = 576, HUD_H = 60, S = 14.4;          // S = pixels per yard
const FIELD_LEN = 80, FIELD_W = 36, EZ = 8, GOAL_X = FIELD_LEN - EZ, MID_Y = FIELD_W / 2;
const FIRST_DOWN = 20, GAME_TIME = 300, TD_POINTS = 7;
const VIEW_W = W / S, VIEW_H = (H - HUD_H) / S, M = 5;
const FONT = '"Bungee", "Impact", sans-serif';
const FONT2 = '"Barlow Condensed", "Arial Narrow", sans-serif';

const TEAMS = window.ROSTER.teams;
TEAMS.forEach(t => t.players.forEach(p => {
  p.img = null;
  if (p.photo) { const im = new Image(); im.onload = () => { p.img = im; }; im.src = p.photo; }
}));

// ---------- helpers ----------
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const ord = n => ['1st', '2nd', '3rd', '4th'][n - 1] || n + 'th';

// ---------- input ----------
const keys = {}, pressed = {};
const GAME_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Enter', 'Tab'];
addEventListener('keydown', e => {
  if (!keys[e.code]) pressed[e.code] = true;
  keys[e.code] = true;
  if (GAME_KEYS.includes(e.code)) e.preventDefault();
  unlockAudio();
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
cvs.addEventListener('pointerdown', () => { cvs.focus(); unlockAudio(); pressed.Click = true; });
const hit = (...codes) => { for (const c of codes) if (pressed[c]) { pressed[c] = false; return true; } return false; };
const k = (...codes) => codes.some(c => keys[c]) ? 1 : 0;

// ---------- audio ----------
let AC = null;
function unlockAudio() {
  if (AC) return;
  try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; }
}
function tone(freq, dur, type = 'square', vol = 0.06, slide = 0, delay = 0) {
  if (!AC) return;
  const t0 = AC.currentTime + delay;
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(AC.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}
function thud(vol = 0.3) {
  if (!AC) return;
  const n = AC.sampleRate * 0.18, buf = AC.createBuffer(1, n, AC.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
  const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  f.type = 'lowpass'; f.frequency.value = 500; g.gain.value = vol;
  s.buffer = buf; s.connect(f).connect(g).connect(AC.destination); s.start();
}
const SFX = {
  hike: () => { tone(180, 0.09, 'square', 0.07); tone(140, 0.09, 'square', 0.07, 0, 0.1); },
  throw: () => tone(700, 0.18, 'triangle', 0.06, -350),
  catch: () => { tone(660, 0.06, 'square', 0.05); tone(990, 0.08, 'square', 0.05, 0, 0.06); },
  tackle: () => { thud(0.35); tone(90, 0.15, 'sine', 0.12, -40); },
  whistle: () => { tone(2300, 0.28, 'sine', 0.04); tone(2350, 0.28, 'sine', 0.03); },
  juke: () => tone(300, 0.1, 'sawtooth', 0.04, 500),
  incomplete: () => tone(300, 0.25, 'triangle', 0.05, -200),
  td: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, 'square', 0.06, 0, i * 0.11)),
  fire: () => [300, 450, 600, 900].forEach((f, i) => tone(f, 0.12, 'sawtooth', 0.05, 200, i * 0.06)),
  menu: () => tone(520, 0.05, 'square', 0.04),
  bad: () => [400, 300, 200].forEach((f, i) => tone(f, 0.16, 'square', 0.05, 0, i * 0.12)),
};

// ---------- playbook ----------
// Route points are [forward yards, sideways yards] from where the player lines up.
const OFF_PLAYS = [
  { name: 'SLANTS',      desc: 'Quick inside cuts. RB leaks to the flat.', type: 'pass',
    routes: { WR1: [[3, 0], [10, 8]], WR2: [[3, 0], [10, -8]], RB: [[1, -6], [5, -12]] } },
  { name: 'BOMBS AWAY',  desc: 'Go route up top, deep post underneath.', type: 'pass',
    routes: { WR1: [[34, 0]], WR2: [[9, 0], [24, -10]], RB: [[2, 5], [7, 7, 'stop']] } },
  { name: 'CURL & DRAG', desc: 'Sit down short, drag across, RB up the seam.', type: 'pass',
    routes: { WR1: [[11, 0], [9, 1.5, 'stop']], WR2: [[3, 0], [6, -24]], RB: [[7, 0], [18, -2]] } },
  { name: 'HB BLAST',    desc: 'Hand it off and hit the hole.', type: 'run',
    routes: { WR1: [[5, 0], [6, 5, 'stop']], WR2: [[5, 0], [6, -5, 'stop']], RB: [[4, 0]] } },
];
const DEF_PLAYS = [
  { name: 'MAN UP',     desc: 'Everybody takes a man. Safety plays deep.', type: 'man' },
  { name: 'BLITZ',      desc: 'Send the linebacker. Risky but loud.',      type: 'blitz' },
  { name: 'ZONE',       desc: 'Sit in areas and read the QB.',             type: 'zone' },
];
const OFF_ROLES = ['QB', 'WR1', 'WR2', 'RB', 'C'];
const DEF_ROLES = ['S', 'CB1', 'CB2', 'LB', 'DL'];
const THROW_KEYS = { WR1: '1', WR2: '2', RB: '3' };

// ---------- game state ----------
const G = {
  screen: 'title', user: 0, offense: 0, score: [0, 0], los: EZ + 12, down: 1, fdX: EZ + 32,
  clock: GAME_TIME, suddenDeath: false, players: [], R: {}, ball: null, ctrl: null,
  offPlay: OFF_PLAYS[0], defPlay: DEF_PLAYS[0], menuSel: 0, hype: [0, 0], fire: [0, 0],
  liveT: 0, deadT: 0, next: null, banner: null, popups: [], camX: 0, camY: MID_Y - VIEW_H / 2,
  shake: 0, paused: false, qbThink: 2, lastHolderTeam: 0, presnapT: 0, stats: null, t: 0,
};

function newGame() {
  Object.assign(G, {
    offense: G.user, score: [0, 0], los: EZ + 12, down: 1, fdX: EZ + 32, clock: GAME_TIME,
    suddenDeath: false, hype: [0, 0], fire: [0, 0], popups: [], banner: null, next: null,
  });
  toPlayCall();
}

function toPlayCall() {
  G.screen = 'playcall';
  G.menuSel = 0;
  setupPlay(true);
}

function attackDir(team) { return team === G.offense ? 1 : -1; }

function mkPlayer(team, i, role, x, y) {
  const d = TEAMS[team].players[i];
  const lineman = role === 'C' || role === 'DL';
  return {
    team, i, d, role, x, y, vx: 0, vy: 0, dvx: 0, dvy: 0,
    face: team === G.offense ? 0 : Math.PI,
    maxSpeed: (lineman ? 5.6 : 6.2) + d.speed * 0.032,
    route: null, routeIdx: 0, contDir: null, job: null,
    stun: 0, downed: false, dive: 0, juke: 0, jukeSide: 0, jukeCD: 0,
    blockedBy: null, blocking: null, blockT: 0, shed: 0, tackleCD: 0, blockTarget: null,
    anim: Math.random() * 6, scramble: false,
  };
}

function setupPlay(preview) {
  const off = G.offense, def = 1 - off, L = G.los;
  G.players = []; G.R = {};
  const offPos = { QB: [L - 4, MID_Y], WR1: [L - 0.8, 5], WR2: [L - 0.8, 31], RB: [L - 6.5, MID_Y + 2.5], C: [L - 0.9, MID_Y] };
  const defPos = { DL: [L + 1.1, MID_Y], LB: [L + 5.5, MID_Y - 1.5], CB1: [L + 3.5, 5.5], CB2: [L + 3.5, 30.5], S: [L + 12, MID_Y] };
  OFF_ROLES.forEach((r, i) => { const [x, y] = offPos[r]; G.players.push(mkPlayer(off, i, r, Math.max(0.6, x), y)); });
  DEF_ROLES.forEach((r, i) => { const [x, y] = defPos[r]; G.players.push(mkPlayer(def, i, r, Math.min(FIELD_LEN - 0.6, x), y)); });
  G.players.forEach(p => { G.R[p.role] = p; });
  const R = G.R;

  const play = G.offPlay;
  for (const r of ['WR1', 'WR2', 'RB']) {
    const p = R[r];
    p.route = play.routes[r].map(([dx, dy, f]) => ({ x: clamp(p.x + dx, 0.8, FIELD_LEN - 0.8), y: clamp(p.y + dy, 1, FIELD_W - 1), stop: f === 'stop' }));
    p.routeIdx = 0; p.job = { type: 'route' };
  }
  R.QB.job = { type: 'qb' }; R.C.job = { type: 'block' };

  const t = G.defPlay.type;
  R.DL.job = { type: 'rush' };
  R.CB1.job = t === 'zone' ? { type: 'zone', x: L + 9, y: 8 } : { type: 'man', target: R.WR1, lag: rand(0.15, 0.4) };
  R.CB2.job = t === 'zone' ? { type: 'zone', x: L + 9, y: 28 } : { type: 'man', target: R.WR2, lag: rand(0.15, 0.4) };
  R.LB.job = t === 'blitz' ? { type: 'rush' } : t === 'zone' ? { type: 'zone', x: L + 6, y: MID_Y } : { type: 'man', target: R.RB, lag: rand(0.2, 0.45) };
  R.S.job = t === 'blitz' ? { type: 'man', target: R.RB, lag: 0.3 } : { type: 'deep' };

  G.ball = { state: 'held', holder: R.C, x: R.C.x, y: R.C.y, z: 0.6, handed: false, qbRun: false, thrown: false };
  if (G.user === off) G.ctrl = play.type === 'run' ? R.RB : R.QB;
  else G.ctrl = R.LB;
  G.liveT = 0;
  G.lastHolderTeam = off;
  G.qbThink = rand(1.5, 2.7);
  G.stats = { startX: L };
  if (!preview) {
    G.presnapT = 0;
    const cpu = 1 - G.user;
    if (G.hype[cpu] >= 100) activateFire(cpu);
  }
}

function activateFire(team) {
  if (G.hype[team] < 100 || G.fire[team] > 0) return;
  G.hype[team] = 0; G.fire[team] = 3;
  SFX.fire();
  setBanner('ON FIRE!', TEAMS[team].name + ' for 3 plays', TEAMS[team].color);
}

function hike() {
  const R = G.R;
  G.ball.holder = R.QB;
  G.screen = 'live';
  SFX.hike();
}

// ---------- messages ----------
function setBanner(text, sub, color) { G.banner = { text, sub, color: color || '#ffd23f', t: 0 }; }
function popup(x, y, text, color) { G.popups.push({ x, y, text, color: color || '#fff', t: 0 }); }
function addHype(team, n) { G.hype[team] = clamp(G.hype[team] + n, 0, 100); }

// ---------- movement ----------
function speedOf(p, mult) {
  let s = p.maxSpeed * mult;
  if (G.fire[p.team] > 0) s *= 1.12;
  if (p.blockedBy) s *= 0.15;
  if (p.blocking) s *= 0.35;
  return s;
}
function goTo(p, tx, ty, mult = 1) {
  const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
  if (d < 0.15) { p.dvx = 0; p.dvy = 0; return; }
  const s = speedOf(p, mult) * Math.min(1, d / 0.8);
  p.dvx = dx / d * s; p.dvy = dy / d * s;
}
function steerDir(p, dx, dy, mult = 1) {
  const d = Math.hypot(dx, dy);
  if (d < 0.001) { p.dvx = p.dvy = 0; return; }
  const s = speedOf(p, mult);
  p.dvx = dx / d * s; p.dvy = dy / d * s;
}

function juke(p, side) {
  if (p.jukeCD > 0 || p.stun > 0) return;
  p.juke = 0.3; p.jukeCD = 0.95;
  p.jukeSide = side || (Math.random() < 0.5 ? -1 : 1);
  SFX.juke();
  const near = G.players.some(o => o.team !== p.team && o.stun <= 0 && dist(o, p) < 2.8);
  if (near) { addHype(p.team, 5); popup(p.x, p.y, 'JUKE!', '#7cf'); }
}

function dive(p) {
  if (p.dive > 0 || p.stun > 0) return;
  if (p.blockedBy) { p.blockT -= 0.3; return; }  // mash to shed a block
  p.dive = 0.32;
  const sp = Math.hypot(p.vx, p.vy);
  if (sp < 1) p.face = attackDir(p.team) > 0 ? 0 : Math.PI;
  tone(200, 0.1, 'triangle', 0.05, -80);
}

// ---------- ball & passing ----------
function mode() {
  const b = G.ball;
  if (b.state === 'air') return 'air';
  if (b.state !== 'held') return 'dead';
  const h = b.holder;
  if (h.role === 'QB' && h.team === G.offense) {
    if (G.offPlay.type === 'run' && !b.handed) return 'handoff';
    if (G.offPlay.type === 'pass' && !b.qbRun && !b.thrown) return 'pocket';
  }
  return 'run';
}

function leadTarget(qb, r) {
  const sp = 21 + qb.d.arm * 0.09;
  let tx = r.x, ty = r.y, T = 0;
  for (let i = 0; i < 3; i++) {
    T = Math.hypot(tx - qb.x, ty - qb.y) / sp;
    tx = r.x + r.vx * T; ty = r.y + r.vy * T;
  }
  return { x: clamp(tx, 0.5, FIELD_LEN - 0.5), y: clamp(ty, 0.6, FIELD_W - 0.6), T, sp };
}

function throwBall(qb, r) {
  const b = G.ball;
  const L = leadTarget(qb, r);
  const d = Math.hypot(L.x - qb.x, L.y - qb.y);
  const pressure = G.players.some(o => o.team !== qb.team && o.stun <= 0 && dist(o, qb) < 2.5) ? 1.8 : 1;
  const err = ((100 - qb.d.arm) / 100 * 0.8 + d * 0.025) * pressure;
  const tx = clamp(L.x + rand(-err, err), 0.5, FIELD_LEN - 0.5);
  const ty = clamp(L.y + rand(-err, err), 0.6, FIELD_W - 0.6);
  const T = Math.max(0.25, Math.hypot(tx - qb.x, ty - qb.y) / L.sp);
  Object.assign(b, { state: 'air', sx: qb.x, sy: qb.y, tx, ty, t: 0, T, target: r, thrower: qb, peak: 1.2 + d * 0.09, thrown: true });
  SFX.throw();
  if (G.user === qb.team) G.ctrl = r;
}

function resolveCatch() {
  const b = G.ball, r = b.target, L = { x: b.tx, y: b.ty };
  const opp = G.players.filter(p => p.team !== r.team && p.stun <= 0 && p.dive >= 0);
  let nd = null, ndD = 99;
  for (const o of opp) { const d = dist(o, L); if (d < ndD) { ndD = d; nd = o; } }
  const rd = r.stun > 0 ? 99 : dist(r, L);
  // a different teammate might be closer (rare)
  let catcher = null, intercept = null;
  if (rd <= 1.6) {
    let pc = 0.5 + r.d.hands / 230 - (ndD < 1.6 ? (1.6 - ndD) * 0.3 : 0);
    if (G.fire[r.team] > 0) pc += 0.1;
    if (Math.random() < pc) catcher = r;
    else if (ndD < 1.2 && Math.random() < 0.25 + nd.d.hands / 500) intercept = nd;
  } else if (ndD <= 1.5) {
    if (Math.random() < 0.4 + nd.d.hands / 400) intercept = nd;
  }
  if (catcher) {
    Object.assign(b, { state: 'held', holder: catcher, z: 0.8 });
    SFX.catch(); addHype(catcher.team, 8);
    popup(catcher.x, catcher.y, 'CAUGHT!', '#fff');
  } else if (intercept) {
    Object.assign(b, { state: 'held', holder: intercept, z: 0.8 });
    intercept.dive = 0; intercept.stun = 0;
    SFX.catch(); SFX.bad(); addHype(intercept.team, 25);
    setBanner('PICKED OFF!', intercept.d.name, TEAMS[intercept.team].color);
  } else {
    b.state = 'loose'; b.x = L.x; b.y = L.y; b.z = 0;
    SFX.incomplete();
    endPlay({ kind: 'inc' });
  }
}

// ---------- AI ----------
function nearestOpp(p, filter) {
  let best = null, bd = 1e9;
  for (const o of G.players) {
    if (o.team === p.team || o.stun > 0) continue;
    if (filter && !filter(o)) continue;
    const d = dist(o, p);
    if (d < bd) { bd = d; best = o; }
  }
  return [best, bd];
}

function runRoute(p, mult = 0.92) {
  if (!p.route) { p.dvx = p.dvy = 0; return; }
  if (p.routeIdx < p.route.length) {
    const pt = p.route[p.routeIdx];
    if (Math.hypot(pt.x - p.x, pt.y - p.y) < 0.7) {
      const prev = p.routeIdx > 0 ? p.route[p.routeIdx - 1] : { x: p.x - 1, y: p.y };
      p.contDir = { x: pt.x - prev.x, y: pt.y - prev.y };
      p.routeIdx++;
    } else { goTo(p, pt.x, pt.y, mult); return; }
  }
  const last = p.route[p.route.length - 1];
  if (last.stop) { goTo(p, last.x, last.y, 0.3); return; }
  let { x: dx, y: dy } = p.contDir || { x: 1, y: 0 };
  if (p.x > FIELD_LEN - 2 && dx > 0) dx = 0;
  if ((p.y < 2 && dy < 0) || (p.y > FIELD_W - 2 && dy > 0)) dy = 0;
  if (Math.abs(dx) + Math.abs(dy) < 0.01) { p.dvx = p.dvy = 0; return; }
  steerDir(p, dx, dy, mult);
}

function pursue(p, h, mult = 0.96) {
  if (!h) return;
  const d = dist(p, h);
  const lead = clamp(d / p.maxSpeed, 0, 1.1) * 0.75;
  goTo(p, clamp(h.x + h.vx * lead, 0, FIELD_LEN), clamp(h.y + h.vy * lead, 0, FIELD_W), mult);
}

function blockFor(p, protect) {
  // pick the most dangerous opponent near the protected player
  let best = null, bs = 1e9;
  for (const o of G.players) {
    if (o.team === p.team || o.stun > 0) continue;
    const dp = dist(o, protect);
    if (dp > 13) continue;
    let s = dp + dist(o, p) * 0.5;
    if (o.blockedBy && o.blockedBy !== p) s += 6;
    if (G.players.some(q => q !== p && q.blockTarget === o)) s += 3;
    if (s < bs) { bs = s; best = o; }
  }
  p.blockTarget = best;
  if (!best) {
    const dir = attackDir(p.team);
    goTo(p, protect.x + dir * 4, protect.y + (p.y > protect.y ? 2 : -2), 0.9);
    return;
  }
  if (p.blocking === best) { goTo(p, best.x, best.y, 0.6); return; }
  const dx = protect.x - best.x, dy = protect.y - best.y, d = Math.hypot(dx, dy) || 1;
  goTo(p, best.x + dx / d * 0.7, best.y + dy / d * 0.7, 1);
}

function runnerAI(p) {
  const dir = attackDir(p.team);
  let ax = dir * 1.2, ay = 0;
  let closest = null, cd = 99;
  for (const o of G.players) {
    if (o.team === p.team || o.stun > 0) continue;
    const dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy) || 0.01;
    if (d < cd) { cd = d; closest = o; }
    if (d < 7 && (o.x - p.x) * dir > -2.5) {
      const w = (7 - d) / 7;
      ax += dx / d * w * 1.2; ay += dy / d * w * 2.4;
    }
  }
  if (p.y < 3) ay += (3 - p.y) * 0.5;
  if (p.y > FIELD_W - 3) ay -= (p.y - FIELD_W + 3) * 0.5;
  if (ax * dir < 0.3) ax = dir * 0.3;
  steerDir(p, ax, ay, 0.98);
  if (closest && cd < 2.2 && (closest.x - p.x) * dir > 0 && p.jukeCD <= 0 && Math.random() < 0.06) {
    juke(p, p.y > closest.y ? 1 : -1);
  }
}

function qbAI(p, dt) {
  const b = G.ball, R = G.R;
  const [rusher, rd] = nearestOpp(p);
  if (p.scramble) { runnerAI(p); return; }
  if (rusher && rd < 3.5) {
    const dx = p.x - rusher.x, dy = p.y - rusher.y, d = Math.hypot(dx, dy) || 1;
    steerDir(p, dx / d - 0.3, dy / d, 0.8);
  } else goTo(p, G.los - 5, p.y, 0.4);

  const ready = G.liveT > G.qbThink || (rd < 2.3 && G.liveT > 0.7);
  if (!ready) return;
  let best = null, bs = -1e9;
  for (const r of [R.WR1, R.WR2, R.RB]) {
    if (r.stun > 0) continue;
    const L = leadTarget(p, r);
    const d = Math.hypot(L.x - p.x, L.y - p.y);
    if (d > 42) continue;
    let open = 99;
    for (const o of G.players) {
      if (o.team === p.team || o.stun > 0) continue;
      open = Math.min(open, Math.hypot(o.x + o.vx * L.T * 0.6 - L.x, o.y + o.vy * L.T * 0.6 - L.y));
    }
    const s = Math.min(open, 6) + (L.x - G.los) * 0.06 + rand(-0.5, 0.5);
    if (s > bs) { bs = s; best = r; }
  }
  if (best && (bs > 2.2 || G.liveT > 3.3 || rd < 2)) throwBall(p, best);
  else if (G.liveT > 4.2) p.scramble = true;
}

function offAI(p, m, dt) {
  const R = G.R, b = G.ball;
  switch (p.role) {
    case 'QB':
      if (m === 'pocket') qbAI(p, dt);
      else if (m === 'handoff') goTo(p, R.RB.x, R.RB.y, 1.15);
      else { p.dvx *= 0.9; p.dvy *= 0.9; }
      return;
    case 'C':
      blockFor(p, m === 'handoff' ? R.RB : R.QB);
      return;
    default:
      if (m === 'air' && b.target === p) { goTo(p, b.tx, b.ty, 1); return; }
      if (m === 'handoff' && p.role !== 'RB' && p.routeIdx >= p.route.length) { blockFor(p, R.RB); return; }
      runRoute(p, m === 'handoff' && p.role === 'RB' ? 0.6 : 0.92);
  }
}

function defAI(p, m) {
  const R = G.R, b = G.ball, j = p.job;
  if (m === 'handoff') { pursue(p, R.RB, j.type === 'rush' ? 1 : 0.9); return; }
  if (m === 'air') {
    const L = { x: b.tx, y: b.ty };
    if (dist(p, L) < 11 || (j.target === b.target)) goTo(p, L.x, L.y, 1);
    else pursue(p, b.target);
    return;
  }
  // pocket
  if (j.type === 'rush') { pursue(p, R.QB, 1); return; }
  if (j.type === 'man') {
    const r = j.target;
    goTo(p, r.x - r.vx * j.lag + 1.1, r.y - r.vy * j.lag, 0.97);
    return;
  }
  if (j.type === 'zone') {
    let tgt = null, td = 8;
    for (const r of [R.WR1, R.WR2, R.RB]) { const d = Math.hypot(r.x - j.x, r.y - j.y); if (d < td) { td = d; tgt = r; } }
    if (tgt) goTo(p, tgt.x * 0.75 + j.x * 0.25 + 1, tgt.y * 0.75 + j.y * 0.25, 0.95);
    else goTo(p, j.x, j.y, 0.8);
    return;
  }
  if (j.type === 'deep') {
    let deepest = R.WR1;
    for (const r of [R.WR1, R.WR2, R.RB]) if (r.x > deepest.x) deepest = r;
    goTo(p, Math.max(G.los + 10, deepest.x + 4), MID_Y * 0.4 + deepest.y * 0.6, 0.9);
  }
}

function ai(p, m, dt) {
  const b = G.ball;
  if (m === 'run') {
    const h = b.holder;
    if (p === h) runnerAI(p);
    else if (p.team === h.team) blockFor(p, h);
    else pursue(p, h);
    return;
  }
  if (p.team === G.offense) offAI(p, m, dt); else defAI(p, m);
}

// ---------- user input ----------
function userInput() {
  const p = G.ctrl, b = G.ball;
  if (!p) return;
  const ix = k('ArrowRight', 'KeyD') - k('ArrowLeft', 'KeyA');
  const iy = k('ArrowDown', 'KeyS') - k('ArrowUp', 'KeyW');
  const sprint = k('ShiftLeft', 'ShiftRight');
  if (ix || iy) steerDir(p, ix, iy, sprint ? 1.05 : 0.88);
  else { p.dvx = 0; p.dvy = 0; }

  const m = mode();
  const holderTeam = b.state === 'held' ? b.holder.team : G.offense;

  if (m === 'pocket' && b.holder === p) {
    const R = G.R;
    if (hit('Digit1', 'Numpad1', 'KeyJ')) throwBall(p, R.WR1);
    else if (hit('Digit2', 'Numpad2', 'KeyK')) throwBall(p, R.WR2);
    else if (hit('Digit3', 'Numpad3', 'KeyL')) throwBall(p, R.RB);
  }
  if (hit('Space')) {
    if (b.state === 'held' && b.holder === p) juke(p, iy || 0);
    else if (p.team !== holderTeam || (b.state === 'air' && p.team !== G.offense)) dive(p);
  }
  if (hit('KeyQ', 'KeyE')) switchPlayer();
  if (hit('KeyX')) activateFire(G.user);
}

function switchPlayer() {
  const b = G.ball;
  if (b.state === 'held' && b.holder.team === G.user) return;
  const focus = b.state === 'air' ? { x: b.tx, y: b.ty } : b.holder;
  let best = null, bd = 1e9;
  for (const p of G.players) {
    if (p.team !== G.user || p === G.ctrl) continue;
    const d = dist(p, focus);
    if (d < bd) { bd = d; best = p; }
  }
  if (best) { G.ctrl = best; tone(800, 0.04, 'square', 0.03); }
}

// ---------- live update ----------
function updateLive(dt) {
  const b = G.ball;
  G.liveT += dt;
  if (!G.suddenDeath) G.clock = Math.max(0, G.clock - dt);

  for (const p of G.players) {
    p.jukeCD = Math.max(0, p.jukeCD - dt);
    p.tackleCD = Math.max(0, p.tackleCD - dt);
    p.shed = Math.max(0, p.shed - dt);
    if (p.stun > 0) { p.stun -= dt; if (p.stun <= 0) p.downed = false; }
    if (p.blockedBy) {
      p.blockT -= dt;
      if (p.blockT <= 0 || dist(p, p.blockedBy) > 1.9 || p.blockedBy.stun > 0) {
        if (p.blockedBy.blocking === p) p.blockedBy.blocking = null;
        p.blockedBy = null; p.shed = 1.1;
      }
    }
  }

  const m = mode();
  userInput();
  for (const p of G.players) {
    if (p === G.ctrl) continue;
    p.blockTarget = null;
    if (p.stun > 0) continue;
    ai(p, m, dt);
  }

  // physics
  for (const p of G.players) {
    if (p.stun > 0) { p.vx *= 0.85; p.vy *= 0.85; }
    else if (p.dive > 0) {
      p.dive -= dt;
      p.vx = Math.cos(p.face) * 10; p.vy = Math.sin(p.face) * 10;
      if (p.dive <= 0) { p.stun = 0.75; p.downed = true; }
    } else if (p.juke > 0) {
      p.juke -= dt;
      const dir = attackDir(p.team);
      p.vx = dir * p.maxSpeed * 0.55; p.vy = p.jukeSide * 10;
    } else {
      const acc = 30 * dt;
      const ex = p.dvx - p.vx, ey = p.dvy - p.vy, el = Math.hypot(ex, ey);
      if (el <= acc) { p.vx = p.dvx; p.vy = p.dvy; }
      else { p.vx += ex / el * acc; p.vy += ey / el * acc; }
    }
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.x = clamp(p.x, 0.4, FIELD_LEN - 0.4); p.y = clamp(p.y, 0.4, FIELD_W - 0.4);
    const sp = Math.hypot(p.vx, p.vy);
    if (sp > 0.5 && p.dive <= 0 && p.juke <= 0) p.face = Math.atan2(p.vy, p.vx);
    p.anim += sp * dt * 2.2;
  }
  // separation
  for (let i = 0; i < G.players.length; i++) for (let j = i + 1; j < G.players.length; j++) {
    const a = G.players[i], c = G.players[j];
    if (a.downed || c.downed) continue;
    const dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy);
    if (d > 0 && d < 0.8) {
      const push = (0.8 - d) / 2, nx = dx / d, ny = dy / d;
      a.x -= nx * push; a.y -= ny * push; c.x += nx * push; c.y += ny * push;
    }
  }

  // blocking engagement
  for (const p of G.players) {
    const t = p.blockTarget;
    if (!t || p.blocking || t.blockedBy || t.shed > 0 || t.stun > 0) continue;
    if (dist(p, t) < 1.15) {
      t.blockedBy = p; p.blocking = t;
      t.blockT = clamp(rand(0.5, 1.3) * (1 + (p.d.power - t.d.power) / 120), 0.25, 2);
      if (t === G.ctrl) popup(t.x, t.y, 'MASH SPACE!', '#ffd23f');
    }
  }

  // ball
  if (b.state === 'held') {
    const h = b.holder;
    b.x = h.x + Math.cos(h.face) * 0.35; b.y = h.y + Math.sin(h.face) * 0.2; b.z = 0.9;
    if (m === 'handoff') {
      const rb = G.R.RB;
      if (dist(h, rb) < 1.5 && G.liveT > 0.3) { b.holder = rb; b.handed = true; tone(500, 0.05, 'square', 0.04); }
    }
    if (m === 'pocket' && h.x > G.los + 0.5) { b.qbRun = true; popup(h.x, h.y, 'QB KEEPS IT', '#fff'); }
  } else if (b.state === 'air') {
    b.t += dt / b.T;
    const t = Math.min(1, b.t);
    b.x = b.sx + (b.tx - b.sx) * t; b.y = b.sy + (b.ty - b.sy) * t;
    b.z = 0.9 + 4 * b.peak * t * (1 - t);
    if (b.t >= 1) resolveCatch();
  }
  if (G.screen !== 'live') return;

  // ctrl follows the ball for the user's team
  if (b.state === 'held') {
    const h = b.holder;
    if (h.team === G.user && G.ctrl !== h && !(mode() === 'handoff')) G.ctrl = h;
    if (h.team !== G.lastHolderTeam) {
      G.lastHolderTeam = h.team;
      if (h.team !== G.user) {
        let best = null, bd = 1e9;
        for (const p of G.players) if (p.team === G.user) { const d = dist(p, h); if (d < bd) { bd = d; best = p; } }
        G.ctrl = best;
      }
    }
  }

  // scoring + tackles
  if (b.state === 'held') {
    const h = b.holder, dir = attackDir(h.team);
    if (mode() === 'run' || h.team !== G.offense) {
      if (dir > 0 && h.x >= GOAL_X) return endPlay({ kind: 'td', team: h.team, who: h });
      if (dir < 0 && h.x <= EZ) return endPlay({ kind: 'td', team: h.team, who: h });
    }
    const tacklers = G.players
      .filter(o => o.team !== h.team && o.stun <= 0 && o.tackleCD <= 0 && !o.blockedBy && dist(o, h) < (o.dive > 0 ? 1.35 : 0.95))
      .sort((a, c) => dist(a, h) - dist(c, h));
    for (const o of tacklers) {
      let c = 0.55 + (o.d.tackle - h.d.power) / 170;
      if (o.dive > 0) c += 0.2;
      if (h.juke > 0) c *= 0.3;
      if (G.fire[h.team] > 0) c *= 0.5;
      if (G.fire[o.team] > 0) c += 0.2;
      if (mode() === 'pocket') c += 0.2;
      c = clamp(c, 0.08, 0.96);
      if (Math.random() < c) {
        h.stun = 9; h.downed = true; o.dive = 0; o.stun = 9; o.downed = true;
        SFX.tackle(); G.shake = 0.35;
        return endPlay({ kind: 'tackle', team: h.team, x: h.x, who: h, by: o, sack: mode() === 'pocket' || (h.role === 'QB' && h.x < G.los) });
      }
      o.stun = 0.9; o.downed = true; o.tackleCD = 1.4; o.dive = 0;
      addHype(h.team, 12); thud(0.2);
      popup(h.x, h.y, 'BROKE IT!', '#ffd23f');
    }
  }
}

// ---------- end of play ----------
function endPlay(r) {
  G.screen = 'dead'; G.deadT = 0;
  if (r.kind !== 'inc') SFX.whistle();
  const off = G.offense, def = 1 - off;
  const nx = { offense: off, los: G.los, down: G.down, fdX: G.fdX, scored: false };
  let msg = '', sub = '', color = '#fff';

  if (r.kind === 'td') {
    G.score[r.team] += TD_POINTS; addHype(r.team, 20);
    SFX.td(); msg = 'TOUCHDOWN!'; sub = r.who.d.name + ' scores for ' + TEAMS[r.team].name; color = TEAMS[r.team].color;
    Object.assign(nx, { offense: 1 - r.team, los: EZ + 12, down: 1, scored: true });
  } else if (r.kind === 'inc') {
    msg = 'INCOMPLETE'; nx.down = G.down + 1;
  } else if (r.team === off) {
    const x = r.x;
    if (x <= EZ) {
      G.score[def] += 2; addHype(def, 15);
      msg = 'SAFETY!'; sub = '+2 ' + TEAMS[def].name; color = TEAMS[def].color;
      Object.assign(nx, { offense: def, los: EZ + 12, down: 1, scored: true });
    } else {
      const gain = Math.round(x - G.los);
      nx.los = x;
      if (r.sack) { msg = 'SACKED!'; sub = r.by.d.name + ' gets home'; addHype(def, 15); color = TEAMS[def].color; }
      if (x >= G.fdX) { nx.down = 1; if (!r.sack) { msg = 'FIRST DOWN!'; sub = '+' + gain + ' yds'; color = '#ffd23f'; } addHype(off, 6); }
      else {
        nx.down = G.down + 1;
        if (!r.sack) { msg = gain > 0 ? gain + ' YARD GAIN' : gain === 0 ? 'NO GAIN' : 'LOSS OF ' + (-gain); sub = 'Tackle by ' + r.by.d.name; }
      }
      if (gain >= 12) addHype(off, Math.min(20, gain / 2));
    }
  } else {
    // interception return stopped
    Object.assign(nx, { offense: def, los: FIELD_LEN - r.x, down: 1 });
    msg = 'TURNOVER'; sub = TEAMS[def].name + ' ball'; color = TEAMS[def].color;
  }

  if (!nx.scored && nx.offense === off && nx.down > 4) {
    Object.assign(nx, { offense: def, los: FIELD_LEN - nx.los, down: 1 });
    msg = 'TURNOVER ON DOWNS'; sub = TEAMS[def].name + ' take over'; color = TEAMS[def].color;
  }
  nx.los = clamp(nx.los, EZ + 1, GOAL_X - 1);
  if (nx.down === 1 || nx.offense !== off) nx.fdX = Math.min(nx.los + FIRST_DOWN, GOAL_X);
  G.next = nx;
  for (const t of [0, 1]) if (G.fire[t] > 0) G.fire[t]--;
  setBanner(msg, sub, color);
}

function applyNext() {
  const nx = G.next;
  G.offense = nx.offense; G.los = nx.los; G.down = nx.down; G.fdX = nx.fdX;
  const over = (G.clock <= 0 && G.score[0] !== G.score[1]) || (G.suddenDeath && nx.scored);
  if (over) { G.screen = 'gameover'; G.menuSel = 0; return; }
  if (G.clock <= 0 && !G.suddenDeath) { G.suddenDeath = true; setBanner('SUDDEN DEATH', 'Next score wins', '#ff5a5f'); }
  toPlayCall();
}

// ---------- update ----------
function update(dt) {
  G.t += dt;
  if (G.banner) { G.banner.t += dt; if (G.banner.t > 2.2) G.banner = null; }
  G.popups = G.popups.filter(p => (p.t += dt) < 1.1);
  G.shake = Math.max(0, G.shake - dt);

  if (G.screen === 'title') {
    if (hit('KeyT')) { G.user = 1 - G.user; SFX.menu(); }
    if (hit('Enter', 'Space', 'Click')) { SFX.menu(); newGame(); }
    return;
  }
  if (G.screen === 'gameover') {
    if (hit('Enter', 'Space', 'Click')) { G.screen = 'title'; SFX.menu(); }
    return;
  }
  if (hit('KeyP', 'Escape')) G.paused = !G.paused;
  if (G.paused) return;

  if (G.screen === 'playcall') {
    const list = G.offense === G.user ? OFF_PLAYS : DEF_PLAYS;
    if (hit('ArrowUp', 'KeyW')) { G.menuSel = (G.menuSel + list.length - 1) % list.length; SFX.menu(); }
    if (hit('ArrowDown', 'KeyS')) { G.menuSel = (G.menuSel + 1) % list.length; SFX.menu(); }
    let pick = -1;
    for (let i = 0; i < list.length; i++) if (hit('Digit' + (i + 1), 'Numpad' + (i + 1))) pick = i;
    if (hit('Enter', 'Space')) pick = G.menuSel;
    if (pick >= 0) {
      SFX.menu();
      if (G.offense === G.user) { G.offPlay = list[pick]; G.defPlay = cpuDefCall(); }
      else { G.defPlay = list[pick]; G.offPlay = OFF_PLAYS[Math.floor(Math.random() * OFF_PLAYS.length)]; }
      G.screen = 'presnap';
      setupPlay(false);
    }
    return;
  }
  if (G.screen === 'presnap') {
    G.presnapT += dt;
    if (hit('KeyX')) activateFire(G.user);
    if (G.offense === G.user) { if (hit('Space', 'Enter')) hike(); }
    else if (G.presnapT > 1.4) hike();
    return;
  }
  if (G.screen === 'live') { updateLive(dt); return; }
  if (G.screen === 'dead') {
    G.deadT += dt;
    for (const p of G.players) { p.vx *= 0.9; p.vy *= 0.9; p.x += p.vx * dt; p.y += p.vy * dt; }
    if (G.deadT > 2.2 || (G.deadT > 0.6 && hit('Enter', 'Space'))) applyNext();
  }
}

function cpuDefCall() {
  const r = Math.random();
  if (G.down >= 3 && r < 0.4) return DEF_PLAYS[1];
  return r < 0.5 ? DEF_PLAYS[0] : r < 0.75 ? DEF_PLAYS[2] : DEF_PLAYS[1];
}

// ---------- field texture ----------
const fieldTex = (() => {
  const c = document.createElement('canvas');
  c.width = (FIELD_LEN + 2 * M) * S; c.height = (FIELD_W + 2 * M) * S;
  const g = c.getContext('2d');
  const X = x => (x + M) * S, Y = y => (y + M) * S;
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // sidewalk
  g.fillStyle = '#9a958c'; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 2;
  for (let x = 0; x < c.width; x += 2.5 * S) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, c.height); g.stroke(); }
  for (let y = 0; y < c.height; y += 2.5 * S) { g.beginPath(); g.moveTo(0, y); g.lineTo(c.width, y); g.stroke(); }

  // asphalt
  g.fillStyle = '#2e3135'; g.fillRect(X(0), Y(0), FIELD_LEN * S, FIELD_W * S);
  for (let i = 0; i < 14000; i++) {
    const v = 30 + rnd() * 50 | 0;
    g.fillStyle = `rgba(${v},${v + 2},${v + 5},${0.25 + rnd() * 0.4})`;
    g.fillRect(X(rnd() * FIELD_LEN), Y(rnd() * FIELD_W), 1 + rnd() * 2, 1 + rnd() * 2);
  }
  for (let i = 0; i < 9; i++) {
    const x = X(rnd() * FIELD_LEN), y = Y(rnd() * FIELD_W), r = 20 + rnd() * 50;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(0,0,0,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, r, r * 0.6, rnd() * 3, 0, 7); g.fill();
  }
  g.strokeStyle = 'rgba(10,10,12,.7)'; g.lineWidth = 1.5;
  for (let i = 0; i < 16; i++) {
    let x = X(rnd() * FIELD_LEN), y = Y(rnd() * FIELD_W);
    g.beginPath(); g.moveTo(x, y);
    for (let j = 0; j < 7; j++) { x += (rnd() - 0.5) * 40; y += (rnd() - 0.5) * 40; g.lineTo(x, y); }
    g.stroke();
  }
  // spray paint helper
  const spray = (x1, y1, x2, y2, w, col) => {
    for (let i = 0; i < 3; i++) {
      g.strokeStyle = col; g.globalAlpha = 0.35; g.lineWidth = w + i * 2;
      g.beginPath(); g.moveTo(x1 + (rnd() - .5) * 2, y1); g.lineTo(x2 + (rnd() - .5) * 2, y2); g.stroke();
    }
    g.globalAlpha = 1;
  };
  spray(X(0), Y(0.2), X(FIELD_LEN), Y(0.2), 3, '#fff');
  spray(X(0), Y(FIELD_W - 0.2), X(FIELD_LEN), Y(FIELD_W - 0.2), 3, '#fff');
  spray(X(EZ), Y(0), X(EZ), Y(FIELD_W), 5, '#fff');
  spray(X(GOAL_X), Y(0), X(GOAL_X), Y(FIELD_W), 5, '#fff');
  g.font = `bold 34px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let x = EZ + 8; x < GOAL_X; x += 8) {
    spray(X(x), Y(0), X(x), Y(FIELD_W), 2, '#fff');
    const n = Math.min(x - EZ, GOAL_X - x);
    g.fillStyle = 'rgba(255,255,255,.45)';
    for (const [yy, rot] of [[4, Math.PI], [FIELD_W - 4, 0]]) {
      g.save(); g.translate(X(x), Y(yy)); g.rotate(rot); g.fillText(String(n), 0, 0); g.restore();
    }
  }
  // hash marks
  for (let x = EZ + 1; x < GOAL_X; x++) for (const yy of [12, 24]) spray(X(x), Y(yy - 0.4), X(x), Y(yy + 0.4), 1, '#fff');
  // manhole
  g.fillStyle = '#1c1d1f'; g.beginPath(); g.arc(X(40), Y(MID_Y), 1.3 * S, 0, 7); g.fill();
  g.strokeStyle = '#46484c'; g.lineWidth = 3;
  for (let r = 0.4; r < 1.3; r += 0.35) { g.beginPath(); g.arc(X(40), Y(MID_Y), r * S, 0, 7); g.stroke(); }

  // brick walls
  const bricks = (y0, y1) => {
    g.fillStyle = '#7b3524'; g.fillRect(X(-M), Y(y0), (FIELD_LEN + 2 * M) * S, (y1 - y0) * S);
    g.fillStyle = 'rgba(0,0,0,.25)';
    const bw = 22, bh = 9;
    for (let y = Y(y0), row = 0; y < Y(y1); y += bh, row++)
      for (let x = (row % 2) * bw / 2; x < c.width; x += bw) {
        g.fillRect(x, y, bw, 1.5); g.fillRect(x, y, 1.5, bh);
        if (rnd() < 0.2) { g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(x + 2, y + 2, bw - 4, bh - 4); g.fillStyle = 'rgba(0,0,0,.25)'; }
      }
  };
  bricks(-2.4, -0.5); bricks(FIELD_W + 0.5, FIELD_W + 2.4);
  // graffiti tags on walls
  const tags = ['UHS', 'STREET', 'BLOCK', 'GO!', 'UHS', 'HYPE', '#1', 'RUN IT'];
  const cols = ['#ffd23f', '#3bceac', '#ee4266', '#7cf', '#fff', '#b388ff'];
  g.textAlign = 'center';
  for (let i = 0; i < 12; i++) {
    const top = i % 2 === 0, x = X(rnd() * FIELD_LEN), y = top ? Y(-1.45) : Y(FIELD_W + 1.45);
    g.save(); g.translate(x, y); g.rotate((rnd() - .5) * 0.25);
    g.font = `${18 + rnd() * 10 | 0}px ${FONT}`;
    g.lineWidth = 5; g.strokeStyle = '#111'; g.strokeText(tags[i % tags.length], 0, 0);
    g.fillStyle = cols[i % cols.length]; g.fillText(tags[i % tags.length], 0, 0);
    g.restore();
  }
  // chain link fences at the back of each end
  for (const fx of [-1.2, FIELD_LEN + 1.2]) {
    g.strokeStyle = 'rgba(200,205,210,.55)'; g.lineWidth = 1;
    for (let y = Y(-0.5); y < Y(FIELD_W + 0.5); y += 8) {
      g.beginPath(); g.moveTo(X(fx) - 10, y); g.lineTo(X(fx) + 10, y + 16); g.stroke();
      g.beginPath(); g.moveTo(X(fx) + 10, y); g.lineTo(X(fx) - 10, y + 16); g.stroke();
    }
    g.fillStyle = '#666'; for (let y = -0.5; y < FIELD_W + 1; y += 6) g.fillRect(X(fx) - 3, Y(y) - 3, 6, 6);
  }
  return c;
})();

// ---------- rendering ----------
const toScr = (x, y) => [(x - G.camX) * S, HUD_H + (y - G.camY) * S];

function drawField() {
  ctx.drawImage(fieldTex, (-M - G.camX) * S, HUD_H + (-M - G.camY) * S);
  const offT = TEAMS[G.offense], defT = TEAMS[1 - G.offense];
  const ez = (x0, team, rot) => {
    const [sx, sy] = toScr(x0, 0);
    ctx.save();
    ctx.globalAlpha = 0.5; ctx.fillStyle = team.color; ctx.fillRect(sx, sy, EZ * S, FIELD_W * S);
    ctx.globalAlpha = 0.55; ctx.fillStyle = '#fff'; ctx.font = `46px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.translate(sx + EZ * S / 2, sy + FIELD_W * S / 2); ctx.rotate(rot);
    ctx.fillText(team.short, 0, 0);
    ctx.restore();
  };
  ez(0, offT, -Math.PI / 2); ez(GOAL_X, defT, Math.PI / 2);
  if (G.screen === 'title' || G.screen === 'gameover') return;
  const line = (x, col, w) => {
    const [sx, sy] = toScr(x, 0);
    ctx.fillStyle = col; ctx.fillRect(sx - w / 2, sy, w, FIELD_W * S);
  };
  line(G.los, 'rgba(70,150,255,.8)', 3);
  if (G.fdX < GOAL_X) line(G.fdX, 'rgba(255,215,40,.85)', 3);
}

function drawRoutes() {
  if (G.screen !== 'presnap' || G.offense !== G.user) return;
  ctx.save();
  ctx.setLineDash([6, 6]); ctx.lineWidth = 2.5;
  for (const r of ['WR1', 'WR2', 'RB']) {
    const p = G.R[r];
    ctx.strokeStyle = 'rgba(255,230,120,.75)';
    ctx.beginPath(); let [sx, sy] = toScr(p.x, p.y); ctx.moveTo(sx, sy);
    for (const pt of p.route) { [sx, sy] = toScr(pt.x, pt.y); ctx.lineTo(sx, sy); }
    ctx.stroke();
    const last = p.route[p.route.length - 1];
    [sx, sy] = toScr(last.x, last.y);
    ctx.setLineDash([]); ctx.fillStyle = 'rgba(255,230,120,.9)';
    ctx.beginPath(); ctx.arc(sx, sy, 4, 0, 7); ctx.fill(); ctx.setLineDash([6, 6]);
  }
  ctx.restore();
}

function drawPlayer(p) {
  const [sx, sy] = toScr(p.x, p.y);
  if (sx < -40 || sx > W + 40 || sy < HUD_H - 60 || sy > H + 40) return;
  const team = TEAMS[p.team], d = p.d;
  ctx.save(); ctx.translate(sx, sy);
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.beginPath(); ctx.ellipse(0, 2, 11, 5, 0, 0, 7); ctx.fill();
  if (G.fire[p.team] > 0) {
    const f = 0.25 + Math.sin(G.t * 20 + p.i) * 0.1;
    ctx.fillStyle = `rgba(255,110,20,${f})`; ctx.beginPath(); ctx.ellipse(0, -10, 17, 22, 0, 0, 7); ctx.fill();
  }
  if (G.ctrl === p && G.screen !== 'title') {
    ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(0, 2, 15, 7, 0, 0, 7); ctx.stroke();
  }
  const lying = p.downed || p.dive > 0;
  if (lying) {
    const dir = Math.cos(p.face) >= 0 ? 1 : -1;
    ctx.translate(0, -3); ctx.rotate(dir * Math.PI / 2);
  }
  const flip = Math.cos(p.face) < -0.2 ? -1 : 1;
  const sp = Math.hypot(p.vx, p.vy);
  const sw = Math.sin(p.anim * 3) * Math.min(1, sp / 3) * 4;
  // legs
  ctx.fillStyle = team.pants;
  ctx.fillRect(-5, -7 + sw * 0.3, 4, 8 + sw * 0.5); ctx.fillRect(1, -7 - sw * 0.3, 4, 8 - sw * 0.5);
  ctx.fillStyle = '#111';
  ctx.fillRect(-6, 0 + sw * 0.8, 6, 3); ctx.fillRect(0, 0 - sw * 0.8, 6, 3);
  // torso
  ctx.fillStyle = team.color;
  ctx.beginPath(); ctx.roundRect(-8, -20, 16, 14, 4); ctx.fill();
  ctx.fillStyle = team.trim; ctx.fillRect(-8, -9, 16, 2);
  // arms
  ctx.fillStyle = d.skin;
  ctx.fillRect(-11, -18 - sw * 0.4, 3, 9); ctx.fillRect(8, -18 + sw * 0.4, 3, 9);
  // number
  ctx.fillStyle = team.trim; ctx.font = `bold 10px ${FONT2}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(d.number), 0, -13);
  // head
  ctx.save(); ctx.translate(0, -26);
  if (d.img) {
    ctx.beginPath(); ctx.arc(0, 0, 7.5, 0, 7); ctx.save(); ctx.clip();
    ctx.drawImage(d.img, -7.5, -7.5, 15, 15); ctx.restore();
    ctx.strokeStyle = team.color; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 7.5, 0, 7); ctx.stroke();
  } else {
    ctx.fillStyle = d.skin; ctx.beginPath(); ctx.arc(0, 0, 6.5, 0, 7); ctx.fill();
    ctx.fillStyle = d.hair; ctx.beginPath(); ctx.arc(0, -1.5, 6.6, Math.PI * 1.05, Math.PI * 1.95); ctx.fill();
    // headband in team color
    ctx.fillStyle = team.color; ctx.fillRect(-6.5, -3, 13, 2);
    ctx.fillStyle = '#111';
    ctx.fillRect(flip * 1.5 - 1, 0, 1.6, 1.8); ctx.fillRect(flip * 4 - 1, 0, 1.6, 1.8);
  }
  ctx.restore();
  ctx.restore();

  // labels
  const showName = G.ctrl === p || (G.ball && G.ball.state === 'held' && G.ball.holder === p && G.screen === 'live');
  if (showName && G.screen !== 'title') {
    ctx.font = `bold 13px ${FONT2}`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    const w = ctx.measureText(d.name).width + 10;
    ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(sx - w / 2, sy - 52, w, 16);
    ctx.fillStyle = '#fff'; ctx.fillText(d.name, sx, sy - 37);
  }
  const m = G.ball ? mode() : '';
  const userQB = G.offense === G.user && G.offPlay.type === 'pass' && (G.screen === 'presnap' || (G.screen === 'live' && m === 'pocket'));
  if (userQB && p.team === G.offense && THROW_KEYS[p.role]) {
    const L = THROW_KEYS[p.role];
    ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(sx, sy - 46, 10, 0, 7); ctx.fill();
    ctx.strokeStyle = '#111'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#111'; ctx.font = `14px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(L, sx, sy - 45);
  }
}

function drawBall() {
  const b = G.ball;
  if (!b) return;
  const [sx, sy] = toScr(b.x, b.y);
  if (b.state === 'air') {
    // target marker
    const [tx, ty] = toScr(b.tx, b.ty);
    ctx.strokeStyle = 'rgba(255,210,63,.8)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(tx, ty, 10 + Math.sin(G.t * 12) * 2, 5, 0, 0, 7); ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(sx, sy, 5, 2.5, 0, 0, 7); ctx.fill();
  }
  const zy = sy - b.z * S * 0.9 - (b.state === 'held' ? 4 : 0);
  ctx.save(); ctx.translate(sx, zy);
  ctx.rotate(b.state === 'air' ? Math.atan2(b.ty - b.sy, b.tx - b.sx) + G.t * 2 : 0);
  ctx.fillStyle = '#8b4a1c'; ctx.beginPath(); ctx.ellipse(0, 0, 6.5, 4, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = '#3d1f0a'; ctx.lineWidth = 1; ctx.stroke();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.moveTo(-2.5, 0); ctx.lineTo(2.5, 0); ctx.stroke();
  ctx.restore();
}

function drawHUD() {
  ctx.fillStyle = '#16120f'; ctx.fillRect(0, 0, W, HUD_H);
  ctx.fillStyle = '#ffd23f'; ctx.fillRect(0, HUD_H - 3, W, 3);
  for (const t of [0, 1]) {
    const team = TEAMS[t], left = t === 0;
    const x0 = left ? 0 : W - 330;
    ctx.fillStyle = team.color; ctx.fillRect(x0, 0, 330, HUD_H - 3);
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(left ? x0 + 250 : x0, 0, 80, HUD_H - 3);
    ctx.fillStyle = team.trim; ctx.textBaseline = 'middle';
    ctx.font = `20px ${FONT}`; ctx.textAlign = left ? 'left' : 'right';
    const name = team.name.toUpperCase() + (G.user === t ? '  (YOU)' : '');
    ctx.fillText(name, left ? x0 + 14 : x0 + 316, 20);
    ctx.font = `32px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText(String(G.score[t]), left ? x0 + 290 : x0 + 40, 30);
    // possession dot
    if (G.offense === t && G.screen !== 'title') {
      ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(left ? x0 + 240 : x0 + 90, 20, 5, 0, 7); ctx.fill();
    }
    // hype meter
    const bx = left ? x0 + 14 : x0 + 96, bw = 220;
    ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(bx, 38, bw, 10);
    const full = G.hype[t] >= 100;
    ctx.fillStyle = G.fire[t] > 0 ? '#ff6a00' : full ? (Math.sin(G.t * 10) > 0 ? '#ffd23f' : '#fff') : '#ffd23f';
    ctx.fillRect(bx, 38, bw * (G.fire[t] > 0 ? 1 : G.hype[t] / 100), 10);
    ctx.font = `bold 11px ${FONT2}`; ctx.fillStyle = '#111'; ctx.textAlign = 'left';
    ctx.fillText(G.fire[t] > 0 ? 'ON FIRE x' + G.fire[t] : full ? (t === G.user ? 'HYPE FULL: PRESS X' : 'HYPE FULL') : 'HYPE', bx + 4, 43.5);
  }
  // center
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const mm = Math.floor(G.clock / 60), ss = Math.floor(G.clock % 60);
  ctx.font = `22px ${FONT}`;
  ctx.fillText(G.suddenDeath ? 'OT' : `${mm}:${String(ss).padStart(2, '0')}`, W / 2, 18);
  if (G.screen !== 'title') {
    const toGo = G.fdX >= GOAL_X ? 'GOAL' : Math.max(1, Math.round(G.fdX - G.los));
    const onYd = Math.round(G.los < FIELD_LEN / 2 ? G.los - EZ : GOAL_X - G.los);
    ctx.font = `bold 17px ${FONT2}`;
    ctx.fillText(`${ord(G.down)} & ${toGo}   •   BALL ON ${G.los < FIELD_LEN / 2 ? 'OWN ' : 'OPP '}${onYd}`, W / 2, 42);
  }
}

function drawBanner() {
  const b = G.banner; if (!b || !b.text) return;
  const t = b.t, a = t < 0.15 ? t / 0.15 : t > 1.8 ? Math.max(0, (2.2 - t) / 0.4) : 1;
  const sc = t < 0.15 ? 1.6 - t / 0.15 * 0.6 : 1;
  ctx.save(); ctx.globalAlpha = a;
  ctx.translate(W / 2, HUD_H + 110); ctx.scale(sc, sc); ctx.rotate(-0.04);
  ctx.font = `56px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 10; ctx.strokeStyle = '#111'; ctx.strokeText(b.text, 0, 0);
  ctx.fillStyle = b.color; ctx.fillText(b.text, 0, 0);
  if (b.sub) {
    ctx.font = `bold 22px ${FONT2}`; ctx.lineWidth = 5; ctx.strokeText(b.sub, 0, 44);
    ctx.fillStyle = '#fff'; ctx.fillText(b.sub, 0, 44);
  }
  ctx.restore();
}

function drawPopups() {
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `16px ${FONT}`;
  for (const p of G.popups) {
    const [sx, sy] = toScr(p.x, p.y);
    ctx.globalAlpha = Math.max(0, 1 - p.t / 1.1);
    ctx.lineWidth = 4; ctx.strokeStyle = '#111'; ctx.strokeText(p.text, sx, sy - 60 - p.t * 30);
    ctx.fillStyle = p.color; ctx.fillText(p.text, sx, sy - 60 - p.t * 30);
  }
  ctx.globalAlpha = 1;
}

function panel(x, y, w, h) {
  ctx.fillStyle = 'rgba(18,14,12,.92)'; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3; ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
}

function drawPlayCall() {
  const userOff = G.offense === G.user;
  const list = userOff ? OFF_PLAYS : DEF_PLAYS;
  const w = 520, h = 90 + list.length * 62, x = (W - w) / 2, y = HUD_H + 40;
  panel(x, y, w, h);
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd23f'; ctx.font = `26px ${FONT}`;
  ctx.fillText(userOff ? 'CALL YOUR PLAY' : 'CALL YOUR DEFENSE', x + 24, y + 34);
  ctx.fillStyle = '#bbb'; ctx.font = `bold 15px ${FONT2}`;
  ctx.fillText(userOff ? 'You have the ball' : TEAMS[G.offense].name + ' have the ball', x + 24, y + 62);
  list.forEach((pl, i) => {
    const ry = y + 84 + i * 62, sel = i === G.menuSel;
    ctx.fillStyle = sel ? '#ffd23f' : 'rgba(255,255,255,.06)'; ctx.fillRect(x + 16, ry, w - 32, 54);
    ctx.fillStyle = sel ? '#111' : '#ffd23f'; ctx.font = `24px ${FONT}`;
    ctx.fillText(String(i + 1), x + 32, ry + 28);
    ctx.fillStyle = sel ? '#111' : '#fff'; ctx.font = `20px ${FONT}`;
    ctx.fillText(pl.name, x + 66, ry + 19);
    ctx.font = `bold 15px ${FONT2}`; ctx.fillStyle = sel ? '#333' : '#aaa';
    ctx.fillText(pl.desc + (pl.type === 'run' ? '' : ''), x + 66, ry + 40);
  });
}

function drawPresnapHint() {
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const txt = G.offense === G.user
    ? (G.offPlay.type === 'pass' ? 'SPACE to hike  •  then 1 / 2 / 3 to throw' : 'SPACE to hike  •  you control the running back')
    : 'Get ready…  arrows move  •  SPACE dive  •  Q switch';
  ctx.font = `bold 20px ${FONT2}`;
  const w = ctx.measureText(txt).width + 30;
  ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.fillRect(W / 2 - w / 2, H - 46, w, 32);
  ctx.fillStyle = '#fff'; ctx.fillText(txt, W / 2, H - 30);
  ctx.font = `bold 15px ${FONT2}`; ctx.fillStyle = '#ffd23f';
  ctx.fillText(G.offPlay.name + '  vs  ' + (G.offense === G.user ? '???' : G.defPlay.name), W / 2, H - 62);
}

function drawTitle() {
  ctx.fillStyle = 'rgba(15,12,10,.55)'; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.translate(W / 2, 150); ctx.rotate(-0.05);
  ctx.font = `110px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 16; ctx.strokeStyle = '#111'; ctx.strokeText('UHS STREET', 0, 0);
  ctx.fillStyle = '#ffd23f'; ctx.fillText('UHS STREET', 0, 0);
  ctx.font = `bold 26px ${FONT2}`; ctx.lineWidth = 6; ctx.strokeText('5 ON 5  •  NO REFS  •  NO MERCY', 0, 70);
  ctx.fillStyle = '#fff'; ctx.fillText('5 ON 5  •  NO REFS  •  NO MERCY', 0, 70);
  ctx.restore();

  const me = TEAMS[G.user], cpu = TEAMS[1 - G.user];
  ctx.textAlign = 'center';
  ctx.font = `26px ${FONT}`;
  ctx.fillStyle = me.color; ctx.fillText(me.name.toUpperCase(), W / 2 - 170, 290);
  ctx.fillStyle = '#fff'; ctx.fillText('VS', W / 2, 290);
  ctx.fillStyle = cpu.color; ctx.fillText(cpu.name.toUpperCase(), W / 2 + 170, 290);
  ctx.font = `bold 16px ${FONT2}`; ctx.fillStyle = '#ccc';
  ctx.fillText('YOU', W / 2 - 170, 318); ctx.fillText('CPU', W / 2 + 170, 318);

  panel(W / 2 - 330, 345, 660, 150);
  const lines = [
    ['ARROWS / WASD', 'move           SHIFT  sprint'],
    ['1  2  3', 'throw to that receiver'],
    ['SPACE', 'hike  •  juke with the ball  •  dive tackle on D'],
    ['Q', 'switch defender           X  go on fire when hype is full'],
  ];
  ctx.textBaseline = 'middle';
  lines.forEach(([a, b], i) => {
    ctx.textAlign = 'right'; ctx.font = `16px ${FONT}`; ctx.fillStyle = '#ffd23f';
    ctx.fillText(a, W / 2 - 150, 375 + i * 30);
    ctx.textAlign = 'left'; ctx.font = `bold 18px ${FONT2}`; ctx.fillStyle = '#fff';
    ctx.fillText(b, W / 2 - 130, 375 + i * 30);
  });
  if (Math.sin(G.t * 5) > -0.3) {
    ctx.textAlign = 'center'; ctx.font = `24px ${FONT}`; ctx.fillStyle = '#fff';
    ctx.fillText('PRESS ENTER TO PLAY', W / 2, 530);
  }
  ctx.font = `bold 14px ${FONT2}`; ctx.fillStyle = '#aaa'; ctx.textAlign = 'center';
  ctx.fillText('T to swap teams  •  P to pause', W / 2, 558);
}

function drawGameOver() {
  ctx.fillStyle = 'rgba(15,12,10,.7)'; ctx.fillRect(0, 0, W, H);
  const win = G.score[0] > G.score[1] ? 0 : 1;
  const youWon = win === G.user;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `72px ${FONT}`; ctx.lineWidth = 12; ctx.strokeStyle = '#111';
  const t = youWon ? 'YOU WIN!' : 'YOU LOSE';
  ctx.strokeText(t, W / 2, 200); ctx.fillStyle = youWon ? '#ffd23f' : '#ff5a5f'; ctx.fillText(t, W / 2, 200);
  ctx.font = `40px ${FONT}`;
  ctx.fillStyle = TEAMS[0].color; ctx.fillText(`${TEAMS[0].short} ${G.score[0]}`, W / 2 - 140, 300);
  ctx.fillStyle = '#fff'; ctx.fillText('–', W / 2, 300);
  ctx.fillStyle = TEAMS[1].color; ctx.fillText(`${G.score[1]} ${TEAMS[1].short}`, W / 2 + 140, 300);
  ctx.font = `22px ${FONT}`; ctx.fillStyle = '#fff';
  if (Math.sin(G.t * 5) > -0.3) ctx.fillText('PRESS ENTER', W / 2, 420);
}

function updateCamera(dt) {
  let fx = MID_Y, tx = FIELD_LEN / 2;
  if (G.screen === 'title' || G.screen === 'gameover') {
    tx = FIELD_LEN / 2 + Math.sin(G.t * 0.2) * 12; fx = MID_Y;
  } else if (G.ball) {
    const b = G.ball;
    tx = b.state === 'air' ? (b.x + b.tx) / 2 : b.x + 4;
    fx = b.y;
    if (G.screen === 'playcall' || G.screen === 'presnap') { tx = G.los + 5; fx = MID_Y; }
  }
  const cx = clamp(tx - VIEW_W / 2, -3, FIELD_LEN + 3 - VIEW_W);
  const cy = clamp(fx - VIEW_H / 2, -3, FIELD_W + 3 - VIEW_H);
  const k = 1 - Math.pow(0.002, dt);
  G.camX += (cx - G.camX) * k; G.camY += (cy - G.camY) * k;
}

function render() {
  ctx.save();
  if (G.shake > 0) ctx.translate(rand(-1, 1) * G.shake * 14, rand(-1, 1) * G.shake * 14);
  ctx.fillStyle = '#9a958c'; ctx.fillRect(0, 0, W, H);
  drawField();
  if (G.screen === 'title' || G.screen === 'gameover') {
    ctx.restore(); drawHUD();
    G.screen === 'title' ? drawTitle() : drawGameOver();
    return;
  }
  drawRoutes();
  const sorted = [...G.players].sort((a, b) => a.y - b.y);
  for (const p of sorted) drawPlayer(p);
  drawBall();
  drawPopups();
  ctx.restore();
  drawHUD();
  if (G.screen === 'playcall') drawPlayCall();
  if (G.screen === 'presnap') drawPresnapHint();
  drawBanner();
  if (G.paused) {
    ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff'; ctx.font = `48px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('PAUSED', W / 2, H / 2);
  }
}

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(1 / 30, (now - last) / 1000); last = now;
  update(dt);
  updateCamera(dt);
  render();
  for (const c in pressed) pressed[c] = false;
  requestAnimationFrame(frame);
}
// a preview lineup for the title screen
setupPlay(true);
cvs.focus();
requestAnimationFrame(frame);

// debug/testing hook
window.__G = G;
})();
