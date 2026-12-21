// UHS Street: an original 5-on-5 arcade street football game.
// Offense always attacks to the right. The field is measured in yards.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createFX } from './fx.js';
import { createUI } from './ui.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

// ---------- constants ----------
const cvs = document.getElementById('game');   // 2D overlay: HUD, menus, labels
const ctx = cvs.getContext('2d');
const W = 1024, H = 576, HUD_H = 60, S = 14.4;          // S = pixels per yard
const FIELD_LEN = 80, FIELD_W = 36, EZ = 8, GOAL_X = FIELD_LEN - EZ, MID_Y = FIELD_W / 2;
const FIRST_DOWN = 20, GAME_TIME = 300, TD_POINTS = 7;
const VIEW_W = W / S, VIEW_H = (H - HUD_H) / S, M = 5;
const FONT = '"Bungee", "Impact", sans-serif';
const FONT2 = '"Barlow Condensed", "Arial Narrow", sans-serif';

const POOL = window.ROSTER.teams;            // every team in roster.js
const TEAMS = [POOL[0], POOL[1]];            // the two teams playing right now
let pick = [0, 1];
const DIFFS = [
  { name: 'ROOKIE', tackle: -0.12, think: 0.5, lag: 0.12, int: 0.6 },
  { name: 'PRO',    tackle: 0,     think: 0,   lag: 0,    int: 1 },
  { name: 'LEGEND', tackle: 0.1,   think: -0.4, lag: -0.1, int: 1.3 },
];
POOL.forEach(t => t.players.forEach(p => {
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
  shake: 0, slow: 0, hitAt: null, paused: false, diff: 1, teamsVersion: 0, qbThink: 2, lastHolderTeam: 0, presnapT: 0, stats: null, t: 0,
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
    stun: 0, downed: false, dive: 0, juke: 0, jukeSide: 0, jukeCD: 0, stiff: 0, stiffCD: 0, hurdle: 0, hurdleCD: 0,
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
  R.CB1.job = t === 'zone' ? { type: 'zone', x: L + 9, y: 8 } : { type: 'man', target: R.WR1, lag: Math.max(0.05, rand(0.15, 0.4) + (def !== G.user ? DIFFS[G.diff].lag : 0)) };
  R.CB2.job = t === 'zone' ? { type: 'zone', x: L + 9, y: 28 } : { type: 'man', target: R.WR2, lag: Math.max(0.05, rand(0.15, 0.4) + (def !== G.user ? DIFFS[G.diff].lag : 0)) };
  R.LB.job = t === 'blitz' ? { type: 'rush' } : t === 'zone' ? { type: 'zone', x: L + 6, y: MID_Y } : { type: 'man', target: R.RB, lag: rand(0.2, 0.45) };
  R.S.job = t === 'blitz' ? { type: 'man', target: R.RB, lag: 0.3 } : { type: 'deep' };

  G.ball = { state: 'held', holder: R.C, x: R.C.x, y: R.C.y, z: 0.6, handed: false, qbRun: false, thrown: false };
  if (G.user === off) G.ctrl = play.type === 'run' ? R.RB : R.QB;
  else G.ctrl = R.LB;
  G.liveT = 0;
  G.lastHolderTeam = off;
  G.qbThink = rand(1.5, 2.7) + (G.offense !== G.user ? DIFFS[G.diff].think : 0);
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
  for (const p of G.players) if (p.team === team) fxEvent('fire', p.x, p.y, { power: 0.5 });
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
function fxEvent(kind, x, y, opts) { (G.fxq || (G.fxq = [])).push({ kind, x, y, opts }); }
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
  SFX.juke(); fxEvent('juke', p.x, p.y, { dx: attackDir(p.team) * 0.4, dz: -p.jukeSide, side: p.jukeSide });
  const near = G.players.some(o => o.team !== p.team && o.stun <= 0 && dist(o, p) < 2.8);
  if (near) { addHype(p.team, 5); popup(p.x, p.y, 'JUKE!', '#7cf'); }
}

function hurdle(p) {
  if (p.hurdleCD > 0 || p.stun > 0 || p.juke > 0) return;
  p.hurdle = 0.55; p.hurdleCD = 1.6;
  tone(420, 0.14, 'triangle', 0.05, 380);
  if (G.players.some(o => o.team !== p.team && o.stun <= 0 && dist(o, p) < 2.6)) { addHype(p.team, 6); popup(p.x, p.y, 'HURDLE!', '#7cf'); }
}

function stiffArm(p) {
  if (p.stiffCD > 0 || p.stun > 0) return;
  p.stiff = 0.45; p.stiffCD = 1.4;
  tone(160, 0.12, 'square', 0.06, -60);
  const dir = attackDir(p.team);
  let best = null, bd = 1.9;
  for (const o of G.players) {
    if (o.team === p.team || o.stun > 0) continue;
    const d = dist(o, p);
    if (d < bd && (o.x - p.x) * dir > -0.8) { bd = d; best = o; }
  }
  if (!best) return;
  const c = clamp(0.55 + (p.d.power - best.d.tackle) / 120 + (G.fire[p.team] > 0 ? 0.2 : 0), 0.15, 0.9);
  if (Math.random() < c) {
    best.stun = 1.3; best.downed = true; best.tackleCD = 1.6; best.dive = 0;
    best.vx = (best.x - p.x) * 4; best.vy = (best.y - p.y) * 4;
    addHype(p.team, 12); thud(0.3); G.shake = 0.2; G.slow = 0.35;
    popup(p.x, p.y, 'STIFF ARM!', '#ff8a3d'); fxEvent('tackle', best.x, best.y, { power: 0.6 });
  }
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
  b.throwAt = G.liveT;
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
    SFX.catch(); addHype(catcher.team, 8); fxEvent('catch', catcher.x, catcher.y);
    popup(catcher.x, catcher.y, 'CAUGHT!', '#fff');
  } else if (intercept) {
    Object.assign(b, { state: 'held', holder: intercept, z: 0.8 });
    intercept.dive = 0; intercept.stun = 0;
    SFX.catch(); SFX.bad(); addHype(intercept.team, 25); fxEvent('catch', intercept.x, intercept.y);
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
  if (closest && cd < 1.7 && (closest.x - p.x) * dir > 0 && p.stiffCD <= 0 && p.d.power > 70 && Math.random() < 0.05) stiffArm(p);
  else if (closest && cd < 2.2 && (closest.x - p.x) * dir > 0 && p.jukeCD <= 0 && Math.random() < 0.06) {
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
  if (hit('KeyF') && b.state === 'held' && b.holder === p) stiffArm(p);
  if (hit('KeyC') && b.state === 'held' && b.holder === p && m !== 'pocket') hurdle(p);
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
    p.stiffCD = Math.max(0, p.stiffCD - dt); p.stiff = Math.max(0, p.stiff - dt);
    p.hurdleCD = Math.max(0, p.hurdleCD - dt); p.hurdle = Math.max(0, p.hurdle - dt);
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
      if (h.hurdle > 0) c *= o.dive > 0 ? 0.05 : 0.55;
      if (G.fire[h.team] > 0) c *= 0.5;
      if (G.fire[o.team] > 0) c += 0.2;
      if (mode() === 'pocket') c += 0.2;
      c += (o.team !== G.user ? 1 : -1) * DIFFS[G.diff].tackle;
      c = clamp(c, 0.08, 0.96);
      if (Math.random() < c) {
        h.stun = 9; h.downed = true; o.dive = 0; o.stun = 9; o.downed = true;
        fxEvent('tackle', h.x, h.y, { power: clamp(Math.hypot(h.vx, h.vy) / 7, 0.6, 1.4) });
        SFX.tackle(); G.shake = 0.35; G.slow = Math.hypot(h.vx, h.vy) > 6 ? 0.7 : 0.35; G.hitAt = { x: h.x, y: h.y };
        return endPlay({ kind: 'tackle', team: h.team, x: h.x, who: h, by: o, sack: mode() === 'pocket' || (h.role === 'QB' && h.x < G.los) });
      }
      o.stun = 0.9; o.downed = o.dive > 0; o.tackleCD = 1.4; o.dive = 0;
      addHype(h.team, 12); thud(0.2);
      popup(h.x, h.y, 'BROKE IT!', '#ffd23f'); fxEvent('tackle', o.x, o.y, { power: 0.5 });
    }
  }
}

// ---------- end of play ----------
function endPlay(r) {
  G.screen = 'dead'; G.deadT = 0;
  G.celeb = r.kind === 'td' ? r.who : null;
  if (r.kind !== 'inc') SFX.whistle();
  const off = G.offense, def = 1 - off;
  const nx = { offense: off, los: G.los, down: G.down, fdX: G.fdX, scored: false };
  let msg = '', sub = '', color = '#fff';

  if (r.kind === 'td') {
    G.score[r.team] += TD_POINTS; addHype(r.team, 20);
    SFX.td(); G.slow = 0.9; fxEvent('td', r.who.x, r.who.y, { colors: [TEAMS[r.team].color, TEAMS[r.team].trim, '#ffd23f'] }); msg = 'TOUCHDOWN!'; sub = r.who.d.name + ' scores for ' + TEAMS[r.team].name; color = TEAMS[r.team].color;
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
    const n = POOL.length;
    let ch = false;
    if (hit('ArrowLeft', 'KeyA')) { do { pick[G.user] = (pick[G.user] + n - 1) % n; } while (pick[0] === pick[1]); ch = true; }
    if (hit('ArrowRight', 'KeyD')) { do { pick[G.user] = (pick[G.user] + 1) % n; } while (pick[0] === pick[1]); ch = true; }
    if (hit('ArrowUp', 'KeyW')) { do { pick[1 - G.user] = (pick[1 - G.user] + n - 1) % n; } while (pick[0] === pick[1]); ch = true; }
    if (hit('ArrowDown', 'KeyS')) { do { pick[1 - G.user] = (pick[1 - G.user] + 1) % n; } while (pick[0] === pick[1]); ch = true; }
    if (hit('KeyT')) { G.user = 1 - G.user; SFX.menu(); }
    for (let i = 0; i < DIFFS.length; i++) if (hit('Digit' + (i + 1))) { G.diff = i; SFX.menu(); }
    if (ch) { TEAMS[0] = POOL[pick[0]]; TEAMS[1] = POOL[pick[1]]; G.teamsVersion = (G.teamsVersion || 0) + 1; setupPlay(true); SFX.menu(); }
    if (hit('Enter', 'Space', 'Click')) { SFX.menu(); newGame(); }
    return;
  }
  if (G.screen === 'gameover') {
    if (hit('Enter', 'Space', 'Click')) { G.screen = 'title'; G.t = 0; SFX.menu(); }
    return;
  }
  if (hit('KeyP', 'Escape')) G.paused = !G.paused;
  if (G.paused) return;

  if (G.screen === 'playcall') {
    const list = G.offense === G.user ? OFF_PLAYS : DEF_PLAYS;
    if (hit('ArrowUp', 'KeyW', 'ArrowLeft', 'KeyA')) { G.menuSel = (G.menuSel + list.length - 1) % list.length; SFX.menu(); }
    if (hit('ArrowDown', 'KeyS', 'ArrowRight', 'KeyD')) { G.menuSel = (G.menuSel + 1) % list.length; SFX.menu(); }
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
    if (G.deadT > (G.celeb ? 4 : 2.2) || (G.deadT > 0.6 && hit('Enter', 'Space'))) applyNext();
  }
}

function cpuDefCall() {
  const r = Math.random();
  if (G.down >= 3 && r < 0.4) return DEF_PLAYS[1];
  return r < 0.5 ? DEF_PLAYS[0] : r < 0.75 ? DEF_PLAYS[2] : DEF_PLAYS[1];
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
  ctx.fillStyle = 'rgba(8,10,16,.45)'; ctx.fillRect(0, 0, W, H);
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


// =====================================================================
//  3D RENDERING (three.js). The simulation above works in yards:
//  sim x -> world x (along the field), sim y -> world z, height -> world y.
// =====================================================================
const view = document.getElementById('view');
const box = document.getElementById('box');
const renderer = new THREE.WebGLRenderer({ canvas: view, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
const MAX_ANISO = renderer.capabilities.getMaxAnisotropy();

const scene = new THREE.Scene();
const SKY = 0x0b1020;
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 75, 210);
const camera = new THREE.PerspectiveCamera(42, W / H, 0.3, 600);
camera.position.set(-20, 16, MID_Y);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.6, 0.55, 0.85);
composer.addPass(bloom);
composer.addPass(new OutputPass());

let hudScale = 1;
function resize() {
  const bw = Math.floor(Math.min(innerWidth, innerHeight * 16 / 9)), bh = Math.floor(bw * 9 / 16);
  box.style.width = bw + 'px'; box.style.height = bh + 'px';
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr); renderer.setSize(bw, bh, false);
  composer.setPixelRatio(dpr); composer.setSize(bw, bh);
  cvs.width = Math.round(bw * dpr); cvs.height = Math.round(bh * dpr);
  hudScale = cvs.width / W;
}
addEventListener('resize', resize);
resize();

// ---------- texture + material helpers ----------
function canvasTex(w, h, draw, opts = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (!opts.data) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = MAX_ANISO;
  if (opts.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(opts.repeat[0], opts.repeat[1]); }
  return t;
}
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...o });
function mesh(geo, mat, x = 0, y = 0, z = 0, cast = true, recv = true) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
  m.castShadow = cast; m.receiveShadow = recv; return m;
}
let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// ---------- the lot ----------
const PX = 24; // texture pixels per yard
const fieldTexture = canvasTex(FIELD_LEN * PX, FIELD_W * PX, (g, w, h) => {
  g.fillStyle = '#3a3d41'; g.fillRect(0, 0, w, h);
  // patched asphalt
  for (let i = 0; i < 14; i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(20,22,25,.35)' : 'rgba(90,92,96,.12)';
    g.fillRect(rnd() * w, rnd() * h, 60 + rnd() * 260, 40 + rnd() * 160);
  }
  for (let i = 0; i < 90000; i++) {
    const v = 35 + rnd() * 70 | 0;
    g.fillStyle = `rgba(${v},${v + 2},${v + 5},${0.25 + rnd() * 0.5})`;
    g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2.2, 1 + rnd() * 2.2);
  }
  for (let i = 0; i < 12; i++) {
    const x = rnd() * w, y = rnd() * h, r = 30 + rnd() * 90;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(5,5,8,.45)'); gr.addColorStop(1, 'rgba(5,5,8,0)');
    g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, r, r * 0.6, rnd() * 3, 0, 7); g.fill();
  }
  g.strokeStyle = 'rgba(8,8,10,.8)'; g.lineWidth = 2;
  for (let i = 0; i < 26; i++) {
    let x = rnd() * w, y = rnd() * h; g.beginPath(); g.moveTo(x, y);
    for (let j = 0; j < 8; j++) { x += (rnd() - 0.5) * 70; y += (rnd() - 0.5) * 70; g.lineTo(x, y); }
    g.stroke();
  }
  const spray = (x1, y1, x2, y2, wd, col = '#f4f1e8') => {
    g.strokeStyle = col;
    for (let i = 0; i < 4; i++) {
      g.globalAlpha = 0.22 + i * 0.08; g.lineWidth = wd + (3 - i) * 2.5;
      g.beginPath(); g.moveTo(x1 + (rnd() - .5) * 3, y1 + (rnd() - .5) * 3); g.lineTo(x2 + (rnd() - .5) * 3, y2 + (rnd() - .5) * 3); g.stroke();
    }
    g.globalAlpha = 1;
  };
  const X = x => x * PX, Y = y => y * PX;
  spray(0, Y(0.3), w, Y(0.3), 5); spray(0, Y(FIELD_W - 0.3), w, Y(FIELD_W - 0.3), 5);
  spray(X(EZ), 0, X(EZ), h, 8); spray(X(GOAL_X), 0, X(GOAL_X), h, 8);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `bold 64px ${FONT}`;
  for (let x = EZ + 8; x < GOAL_X; x += 8) {
    spray(X(x), 0, X(x), h, 4);
    const n = Math.min(x - EZ, GOAL_X - x);
    for (const [yy, rot] of [[4.2, Math.PI], [FIELD_W - 4.2, 0]]) {
      g.save(); g.translate(X(x), Y(yy)); g.rotate(rot - Math.PI / 2);
      g.fillStyle = 'rgba(244,241,232,.55)'; g.fillText(String(n), 0, 0); g.restore();
    }
  }
  for (let x = EZ + 1; x < GOAL_X; x++) for (const yy of [12, 24]) spray(X(x), Y(yy - 0.5), X(x), Y(yy + 0.5), 2);
  // center circle tag
  g.save(); g.translate(X(40), Y(MID_Y)); g.rotate(Math.PI / 2);
  g.strokeStyle = 'rgba(255,210,63,.55)'; g.lineWidth = 10; g.beginPath(); g.arc(0, 0, 3.2 * PX, 0, 7); g.stroke();
  g.font = `110px ${FONT}`; g.fillStyle = 'rgba(255,210,63,.5)'; g.fillText('UHS', 0, 6);
  g.restore();
});
const field = mesh(new THREE.PlaneGeometry(FIELD_LEN, FIELD_W), std(0xffffff, { map: fieldTexture, roughness: 0.72 }), FIELD_LEN / 2, 0, MID_Y, false, true);
field.rotation.x = -Math.PI / 2;
scene.add(field);

// sidewalk / street around the lot
const slabTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#5d5a56'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 5000; i++) { const v = 70 + rnd() * 50 | 0; g.fillStyle = `rgba(${v},${v - 2},${v - 5},.35)`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
  g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 3; g.strokeRect(0, 0, w, h);
}, { repeat: [100, 100] });
const ground = mesh(new THREE.PlaneGeometry(300, 300), std(0xffffff, { map: slabTex, roughness: 0.9 }), 40, -0.02, MID_Y, false, true);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

// end zones (repainted for whoever is defending them)
const ezTexCache = {};
function ezTexture(team) {
  if (ezTexCache[team]) return ezTexCache[team];
  const T = TEAMS[team];
  return (ezTexCache[team] = canvasTex(EZ * PX, FIELD_W * PX, (g, w, h) => {
    g.fillStyle = T.color; g.globalAlpha = 0.62; g.fillRect(0, 0, w, h); g.globalAlpha = 1;
    for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * 0.25})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
    g.save(); g.translate(w / 2, h / 2); g.rotate(-Math.PI / 2);
    g.font = `112px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 10; g.strokeStyle = 'rgba(0,0,0,.35)'; g.strokeText(T.short, 0, 0);
    g.fillStyle = T.trim; g.globalAlpha = 0.85; g.fillText(T.short, 0, 0);
    g.restore();
  }));
}
const ezMat = (side) => new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2 });
const ezLeft = mesh(new THREE.PlaneGeometry(EZ, FIELD_W), ezMat(), EZ / 2, 0.005, MID_Y, false, true);
const ezRight = mesh(new THREE.PlaneGeometry(EZ, FIELD_W), ezMat(), GOAL_X + EZ / 2, 0.005, MID_Y, false, true);
ezLeft.rotation.x = ezRight.rotation.x = -Math.PI / 2;
ezRight.rotation.z = Math.PI;
scene.add(ezLeft, ezRight);
let ezOffense = -1;
function updateEndzones() {
  if (ezOffense === G.offense) return;
  ezOffense = G.offense;
  ezLeft.material.map = ezTexture(G.offense); ezLeft.material.needsUpdate = true;
  ezRight.material.map = ezTexture(1 - G.offense); ezRight.material.needsUpdate = true;
}

// scrimmage + first down lines
const lineMat = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.85, depthWrite: false });
const losLine = new THREE.Mesh(new THREE.PlaneGeometry(0.22, FIELD_W), lineMat(0x3d8bff));
const fdLine = new THREE.Mesh(new THREE.PlaneGeometry(0.22, FIELD_W), lineMat(0xffd23f));
for (const l of [losLine, fdLine]) { l.rotation.x = -Math.PI / 2; l.position.set(0, 0.012, MID_Y); scene.add(l); }

// brick walls with graffiti
const brickTex = canvasTex(512, 256, (g, w, h) => {
  g.fillStyle = '#4a4440'; g.fillRect(0, 0, w, h);
  const bw = 64, bh = 24;
  for (let y = 0, row = 0; y < h; y += bh, row++)
    for (let x = -(row % 2) * bw / 2; x < w; x += bw) {
      const r = 110 + rnd() * 40 | 0, gg = 45 + rnd() * 20 | 0;
      g.fillStyle = `rgb(${r},${gg},${gg - 15})`; g.fillRect(x + 2, y + 2, bw - 4, bh - 4);
      for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * 0.2})`; g.fillRect(x + 2 + rnd() * (bw - 6), y + 2 + rnd() * (bh - 6), 3, 3); }
    }
}, { repeat: [1, 1] });
function wall(len, height, x, z, rotY) {
  const t = brickTex.clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(len / 5.3, height / 2.65);
  const m = mesh(new THREE.BoxGeometry(len, height, 0.8), std(0xffffff, { map: t, roughness: 0.95 }), x, height / 2, z);
  m.rotation.y = rotY || 0; scene.add(m);
  const cap = mesh(new THREE.BoxGeometry(len + 0.2, 0.25, 1.0), std(0x77736d), x, height + 0.12, z);
  cap.rotation.y = rotY || 0; scene.add(cap);
  return m;
}
const WALL_H = 3.4;
wall(98, WALL_H, 40, -2.2); wall(98, WALL_H, 40, FIELD_W + 2.2);

const TAGS = ['UHS', 'NO REFS', 'BLOCK', 'HYPE', 'RUN IT', '#1', 'STREET', 'GO DEEP', 'UHS', 'LOT 9'];
const TAG_COLS = [['#ffd23f', '#e4572e'], ['#3bceac', '#0e3b43'], ['#ee4266', '#ffd23f'], ['#7cc6fe', '#1b2cc1'], ['#ffffff', '#ee4266'], ['#b388ff', '#2a0a5e']];
function tagTexture(text, cols) {
  return canvasTex(512, 200, (g, w, h) => {
    g.translate(w / 2, h / 2); g.rotate((rnd() - 0.5) * 0.2);
    g.font = `${text.length > 5 ? 74 : 96}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 26; g.strokeStyle = '#111'; g.strokeText(text, 0, 0);
    g.lineWidth = 12; g.strokeStyle = cols[1]; g.strokeText(text, 0, 0);
    g.fillStyle = cols[0]; g.fillText(text, 0, 0);
    // drips
    g.fillStyle = cols[0];
    for (let i = 0; i < 6; i++) { const x = (rnd() - 0.5) * w * 0.7; g.fillRect(x, 20, 4, 30 + rnd() * 50); }
  });
}
for (let i = 0; i < 14; i++) {
  const top = i % 2 === 0;
  const tm = new THREE.MeshStandardMaterial({ map: tagTexture(TAGS[i % TAGS.length], TAG_COLS[i % TAG_COLS.length]), transparent: true, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2 });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(6, 2.35), tm);
  const x = -3 + (i / 14) * 86 + rnd() * 4;
  p.position.set(x, 1.6 + rnd() * 0.6, top ? -1.78 : FIELD_W + 1.78);
  p.rotation.y = top ? 0 : Math.PI;
  scene.add(p);
}

// chain-link fences behind each end zone
const linkTex = canvasTex(64, 64, (g, w, h) => {
  g.strokeStyle = 'rgba(200,205,212,1)'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h); g.moveTo(w, 0); g.lineTo(0, h); g.stroke();
}, { repeat: [44, 5] });
for (const fx of [-2.4, FIELD_LEN + 2.4]) {
  const f = mesh(new THREE.PlaneGeometry(FIELD_W + 5, 5), new THREE.MeshStandardMaterial({ map: linkTex, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, metalness: 0.6, roughness: 0.4 }), fx, 2.5, MID_Y, true, false);
  f.rotation.y = Math.PI / 2; scene.add(f);
  for (let z = -2; z <= FIELD_W + 2; z += 4) scene.add(mesh(new THREE.CylinderGeometry(0.07, 0.07, 5.2, 8), std(0x8a8f96, { metalness: 0.7, roughness: 0.4 }), fx, 2.6, z));
  scene.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, FIELD_W + 5, 8), std(0x8a8f96, { metalness: 0.7, roughness: 0.4 }), fx, 5.1, MID_Y).rotateX(Math.PI / 2));
}

// city blocks
const windowTex = [0, 1, 2].map(v => canvasTex(256, 512, (g, w, h) => {
  g.fillStyle = ['#1b1f2a', '#231d1c', '#1c2322'][v]; g.fillRect(0, 0, w, h);
  const cw = 32, ch = 40;
  for (let y = 12; y < h - ch; y += ch) for (let x = 10; x < w - cw + 6; x += cw) {
    const lit = rnd();
    g.fillStyle = lit < 0.32 ? ['#ffd88a', '#ffe9b8', '#9fd2ff', '#ffb46b'][rnd() * 4 | 0] : '#0c0e14';
    g.fillRect(x, y, cw - 12, ch - 16);
  }
}));
const windowEmit = windowTex.map(t => t);
for (let i = 0; i < 46; i++) {
  const side = i % 4;
  const wdt = 12 + rnd() * 16, dep = 10 + rnd() * 10, ht = 14 + rnd() * 42;
  let x, z;
  if (side === 0) { x = -40 + rnd() * 160; z = -14 - dep / 2 - rnd() * 18; }
  else if (side === 1) { x = -40 + rnd() * 160; z = FIELD_W + 14 + dep / 2 + rnd() * 18; }
  else if (side === 2) { x = -16 - wdt / 2 - rnd() * 22; z = -20 + rnd() * 76; }
  else { x = FIELD_LEN + 16 + wdt / 2 + rnd() * 22; z = -20 + rnd() * 76; }
  const v = rnd() * 3 | 0;
  const m = mesh(new THREE.BoxGeometry(wdt, ht, dep), new THREE.MeshStandardMaterial({
    color: 0xffffff, map: windowTex[v], emissive: 0xffffff, emissiveMap: windowEmit[v], emissiveIntensity: 0.85, roughness: 0.9,
  }), x, ht / 2, z, false, false);
  scene.add(m);
  if (rnd() < 0.25) { // rooftop water tank
    const tank = new THREE.Group();
    tank.add(mesh(new THREE.CylinderGeometry(1.6, 1.6, 3, 14), std(0x3a2a20), 0, 3.5, 0, false, false));
    tank.add(mesh(new THREE.ConeGeometry(1.8, 1.2, 14), std(0x2a1d16), 0, 5.6, 0, false, false));
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) tank.add(mesh(new THREE.CylinderGeometry(0.1, 0.1, 2, 6), std(0x222222), a, 1, b, false, false));
    tank.position.set(x + (rnd() - 0.5) * wdt * 0.4, ht, z); scene.add(tank);
  }
}

// lights: cool night ambience + warm floodlights
scene.add(new THREE.HemisphereLight(0x8fa6ff, 0x2a2016, 0.55));
const key = new THREE.DirectionalLight(0xfff1d6, 1.55);
key.position.set(30, 60, -25); key.target.position.set(40, 0, MID_Y);
key.castShadow = true;
key.shadow.mapSize.set(4096, 4096);
Object.assign(key.shadow.camera, { left: -55, right: 55, top: 40, bottom: -40, near: 10, far: 160 });
key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03;
scene.add(key, key.target);
const POLES = [[-5, -5], [40, -5], [85, -5], [-5, FIELD_W + 5], [40, FIELD_W + 5], [85, FIELD_W + 5]];
for (const [px, pz] of POLES) {
  const pole = new THREE.Group();
  pole.add(mesh(new THREE.CylinderGeometry(0.18, 0.28, 15, 10), std(0x55595f, { metalness: 0.6, roughness: 0.5 }), 0, 7.5, 0));
  const head = mesh(new THREE.BoxGeometry(2.6, 0.5, 1.1), new THREE.MeshStandardMaterial({ color: 0xfff4d8, emissive: 0xfff1cf, emissiveIntensity: 4 }), 0, 15.1, 0, false, false);
  pole.add(head);
  pole.position.set(px, 0, pz); scene.add(pole);
  const s = new THREE.SpotLight(0xffe2b0, 260, 75, 0.62, 0.55, 1.3);
  s.position.set(px, 15, pz); s.target.position.set(px + (40 - px) * 0.35, 0, MID_Y);
  scene.add(s, s.target);
}

// burning barrels
const barrels = [];
for (const [bx, bz] of [[-3.6, -0.4], [FIELD_LEN + 3.6, FIELD_W + 0.4], [FIELD_LEN + 3.6, -0.4]]) {
  scene.add(mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.2, 14), std(0x6b3b1d, { roughness: 0.6, metalness: 0.5 }), bx, 0.6, bz));
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.38, 1.1, 10), new THREE.MeshBasicMaterial({ color: 0xff9a2e }));
  flame.position.set(bx, 1.6, bz); scene.add(flame);
  const light = new THREE.PointLight(0xff8a2a, 30, 14, 1.6);
  light.position.set(bx, 2.2, bz); scene.add(light);
  barrels.push({ flame, light });
}
// props
function cone(x, z) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(0.55, 0.06, 0.55), std(0xe4572e), 0, 0.03, 0));
  g.add(mesh(new THREE.ConeGeometry(0.22, 0.75, 14), std(0xff6a1a, { roughness: 0.5 }), 0, 0.42, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.13, 0.155, 0.1, 14), std(0xffffff), 0, 0.5, 0));
  g.position.set(x, 0, z); scene.add(g);
}
for (const x of [EZ, GOAL_X]) { cone(x, -0.9); cone(x, FIELD_W + 0.9); }
const dump = mesh(new THREE.BoxGeometry(3.2, 1.7, 1.7), std(0x1f5a3a, { roughness: 0.6, metalness: 0.3 }), -6, 0.85, 8);
scene.add(dump, mesh(new THREE.BoxGeometry(3.3, 0.15, 1.8), std(0x163f29), -6, 1.75, 8));
for (let i = 0; i < 3; i++) scene.add(mesh(new THREE.TorusGeometry(0.42, 0.18, 10, 18), std(0x151515), FIELD_LEN + 6, 0.18 + i * 0.36, 28).rotateX(Math.PI / 2));

// crowd sitting on the walls
const CROWD_N = 64;
const crowdBody = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.26, 0.45, 4, 10), std(0xffffff), CROWD_N);
const crowdHead = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 12, 10), std(0xffffff, { roughness: 0.6 }), CROWD_N);
const crowd = [];
const SHIRTS = ['#e4572e', '#2a9df4', '#ffd23f', '#3bceac', '#f4f1e8', '#ee4266', '#222', '#7a5cff'];
const SKINS = ['#8d5524', '#c68642', '#e0ac69', '#f1c27d', '#ffdbac', '#5c3a1e'];
for (let i = 0; i < CROWD_N; i++) {
  const top = i % 2 === 0;
  crowd.push({ x: -4 + rnd() * 88, z: top ? -2.2 : FIELD_W + 2.2, ph: rnd() * 6, amp: 0.05 + rnd() * 0.08 });
  crowdBody.setColorAt(i, new THREE.Color(SHIRTS[rnd() * SHIRTS.length | 0]));
  crowdHead.setColorAt(i, new THREE.Color(SKINS[rnd() * SKINS.length | 0]));
}
crowdBody.castShadow = crowdHead.castShadow = true;
scene.add(crowdBody, crowdHead);
let cheer = 0;
const tmpM = new THREE.Matrix4();
function updateCrowd(dt) {
  cheer = Math.max(0, cheer - dt);
  for (let i = 0; i < CROWD_N; i++) {
    const c = crowd[i];
    const jump = cheer > 0 ? Math.abs(Math.sin(G.t * 9 + c.ph)) * 0.6 : Math.abs(Math.sin(G.t * 2 + c.ph)) * c.amp;
    const y = WALL_H + 0.5 + jump;
    tmpM.makeTranslation(c.x, y, c.z); crowdBody.setMatrixAt(i, tmpM);
    tmpM.makeTranslation(c.x, y + 0.6, c.z); crowdHead.setMatrixAt(i, tmpM);
  }
  crowdBody.instanceMatrix.needsUpdate = crowdHead.instanceMatrix.needsUpdate = true;
}

// ---------- players: rigged athletes (CC0 Quaternius mannequin + mocap clips) ----------
let ATH = null, athProgress = 0;
new GLTFLoader().load('assets/athlete.glb', g => {
  ATH = { scene: g.scene, clips: Object.fromEntries(g.animations.map(a => [a.name, a])) };
}, e => { if (e.total) athProgress = e.loaded / e.total; }, err => console.error('athlete load failed', err));

function numberTexture(n, team) {
  return canvasTex(128, 128, (g, w, h) => {
    g.font = `92px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 12; g.strokeStyle = 'rgba(0,0,0,.45)'; g.strokeText(String(n), w / 2, h / 2 + 6);
    g.fillStyle = team.trim; g.fillText(String(n), w / 2, h / 2 + 6);
  });
}
// body region by dominant bone
function regionOf(bone) {
  if (/head|neck/.test(bone)) return 'skin';
  if (/hand|f_|thumb|forearm/.test(bone)) return 'skin';
  if (/upper_arm|shoulder|spine/.test(bone)) return 'jersey';
  if (/hips|thigh/.test(bone)) return 'pants';
  if (/shin/.test(bone)) return 'sock';
  if (/foot|toe/.test(bone)) return 'shoe';
  return 'jersey';
}
const MODELS = {};
const LINE_ROLES = { C: 1, DL: 1 };
function playerModel(team, i, role) {
  if (!ATH) return null;
  const key = team + '-' + i;
  if (MODELS[key]) return MODELS[key];
  const T = TEAMS[team], d = T.players[i];
  const cols = {
    jersey: new THREE.Color(T.color), pants: new THREE.Color(T.pants), skin: new THREE.Color(d.skin),
    sock: new THREE.Color(0xf2f2f2), shoe: new THREE.Color(0x141418),
  };
  const root = new THREE.Group();     // position + yaw (faces +x)
  const tilt = new THREE.Group();     // dive / lean
  const inner = SkeletonUtils.clone(ATH.scene);
  inner.rotation.y = Math.PI / 2;     // model faces +z; our players face +x
  // build: heavier players are wider. 1.83 m mannequin -> 2.0 yd
  const bulk = 1.16 + clamp((d.power - 55) / 130, 0, 0.36);
  inner.scale.set(1.094 * bulk, 1.094 * (0.98 + bulk * 0.04), 1.094 * bulk);
  tilt.add(inner); root.add(tilt);
  inner.updateMatrixWorld(true);
  let skel = null, headInfo = null, chest = null;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 });
  const jointMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.1 });
  inner.traverse(o => {
    if (!o.isSkinnedMesh) return;
    o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
    skel = o.skeleton;
    const geo = o.geometry.clone();
    const si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, pos = geo.attributes.position;
    const col = new Float32Array(si.count * 3);
    const isJoint = /Joint/i.test(o.material.name);
    const hv = [], cv = [];
    for (let v = 0; v < si.count; v++) {
      let best = 0, bw = -1;
      for (let k = 0; k < 4; k++) { const w = sw.getComponent(v, k); if (w > bw) { bw = w; best = si.getComponent(v, k); } }
      const bn = o.skeleton.bones[best].name;
      const c = cols[regionOf(bn)];
      const dk = isJoint ? 0.8 : 1;
      col[v * 3] = c.r * dk; col[v * 3 + 1] = c.g * dk; col[v * 3 + 2] = c.b * dk;
      if (!isJoint && /head/.test(bn)) hv.push(v);
      if (!isJoint && /spine\.00[23]/.test(bn)) cv.push(v);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    o.geometry = geo; o.material = isJoint ? jointMat : mat;
    // bind-pose bounds for head + chest (in world space of this rest pose)
    const tmp = new THREE.Vector3();
    const box = idx => { const b = new THREE.Box3(); for (const v of idx) { tmp.fromBufferAttribute(pos, v).applyMatrix4(o.bindMatrix); tmp.applyMatrix4(inner.matrixWorld.clone().multiply(new THREE.Matrix4().copy(o.matrixWorld).invert()).multiply(o.matrixWorld)); b.expandByPoint(tmp); } return b; };
    if (hv.length) headInfo = box(hv);
    if (cv.length) chest = box(cv);
  });
  const bone = n => skel.bones.find(b => b.name === n);
  const head = bone('DEF-head'), spine = bone('DEF-spine.003') || bone('DEF-spine.002');
  const handR = bone('DEF-hand.R'), handL = bone('DEF-hand.L');
  // accessories, placed in rest pose (world) then re-parented onto bones
  if (headInfo) {
    const c = headInfo.getCenter(new THREE.Vector3()), s = headInfo.getSize(new THREE.Vector3());
    const r = Math.max(s.x, s.z) * 0.53;
    const hair = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.45), std(d.hair, { roughness: 0.9 }));
    hair.position.set(c.x, c.y + s.y * 0.06, c.z - s.z * 0.04); hair.castShadow = true;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.02, r * 1.02, s.y * 0.13, 22, 1, true), std(T.color, { roughness: 0.5, side: THREE.DoubleSide }));
    band.position.set(c.x, c.y + s.y * 0.12, c.z);
    root.add(hair, band); root.updateMatrixWorld(true);
    head.attach(hair); head.attach(band);
    const face = new THREE.Mesh(new THREE.CircleGeometry(r * 0.82, 24), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0, roughness: 0.6 }));
    face.position.set(c.x + s.x * 0.5 + 0.004, c.y, c.z); face.rotation.y = Math.PI / 2;
    root.add(face); root.updateMatrixWorld(true); head.attach(face);
    MODELS_face[key] = face;
  }
  if (chest) {
    const c = chest.getCenter(new THREE.Vector3()), s = chest.getSize(new THREE.Vector3());
    const numMat = new THREE.MeshBasicMaterial({ map: numberTexture(d.number, T), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(s.z * 0.75, s.z * 0.75), numMat);
    back.position.set(chest.min.x - 0.01, c.y, c.z); back.rotation.y = -Math.PI / 2;
    const front = new THREE.Mesh(new THREE.PlaneGeometry(s.z * 0.45, s.z * 0.45), numMat);
    front.position.set(chest.max.x + 0.01, c.y + s.y * 0.1, c.z); front.rotation.y = Math.PI / 2;
    root.add(back, front); root.updateMatrixWorld(true);
    spine.attach(back); spine.attach(front);
  }
  const mixer = new THREE.AnimationMixer(inner);
  const m = { root, tilt, inner, mixer, actions: {}, cur: null, curName: '', yaw: 0, handR, handL, mat, photoSet: false, key, pitch: 0, roll: 0 };
  scene.add(root);
  return (MODELS[key] = m);
}
const MODELS_face = {};

function playClip(m, name, { fade = 0.18, once = false, speed = 1 } = {}) {
  if (m.curName === name) { if (m.cur) m.cur.timeScale = speed; return; }
  const clip = ATH.clips[name]; if (!clip) return;
  let a = m.actions[name];
  if (!a) a = m.actions[name] = m.mixer.clipAction(clip);
  a.reset(); a.enabled = true;
  a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
  a.clampWhenFinished = once; a.timeScale = speed; a.setEffectiveWeight(1);
  if (m.cur) a.crossFadeFrom(m.cur, fade, false); else a.fadeIn(fade);
  a.play();
  m.cur = a; m.curName = name;
}

function angleLerp(a, b, k) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return a + d * k; }
const _hw = new THREE.Vector3();

function poseModel(p, m, dt) {
  const b = G.ball;
  m.root.position.set(p.x, 0, p.y);
  if (!m.photoSet && p.d.img && MODELS_face[m.key]) {
    const t = new THREE.Texture(p.d.img); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
    const f = MODELS_face[m.key]; f.material.map = t; f.material.opacity = 1; f.material.needsUpdate = true; m.photoSet = true;
  }
  m.yaw = angleLerp(m.yaw, -p.face, 1 - Math.pow(0.0004, dt));
  m.root.rotation.y = m.yaw;
  const sp = Math.hypot(p.vx, p.vy);
  const pre = G.screen === 'presnap' || G.screen === 'playcall';
  let pitch = 0, roll = 0, lift = 0;
  const throwing = b && b.thrower === p && b.throwAt !== undefined && G.liveT - b.throwAt < 0.5 && G.screen === 'live';
  const celebrating = G.screen === 'dead' && G.celeb && G.celeb.team === p.team && !p.downed;
  if (pre) playClip(m, LINE_ROLES[p.role] || p.role === 'LB' ? 'Crouch_Idle_Loop' : p.role === 'QB' ? 'Idle_Loop' : 'Crouch_Idle_Loop', { speed: 1 });
  else if (p.dive > 0) { playClip(m, 'Jump_Start', { once: true, fade: 0.08, speed: 1.6 }); pitch = 1.25; lift = 0.25; }
  else if (p.downed) { playClip(m, 'Death01', { once: true, fade: 0.1, speed: 1.5 }); }
  else if (p.stun > 0 && G.screen === 'live') playClip(m, 'Hit_Chest', { once: true, fade: 0.08, speed: 1.2 });
  else if (celebrating) playClip(m, G.celeb === p ? 'Dance_Loop' : 'Jump_Loop', { speed: G.celeb === p ? 1.2 : 1 });
  else if (throwing) playClip(m, 'Punch_Cross', { once: true, fade: 0.06, speed: 1.5 });
  else if (p.hurdle > 0) { playClip(m, 'Jump_Start', { once: true, fade: 0.06, speed: 1.3 }); lift = 1; pitch = 0.2; }
  else if (p.stiff > 0) { playClip(m, 'Punch_Jab', { once: true, fade: 0.05, speed: 1.6 }); pitch = 0.1; }
  else if (p.blocking || p.blockedBy) { playClip(m, 'Push_Loop', { speed: 1.3 }); pitch = 0.15; }
  else if (sp < 0.7) playClip(m, G.screen === 'live' && p.role === 'QB' && mode() === 'pocket' ? 'Crouch_Idle_Loop' : 'Idle_Loop');
  else if (sp < 4.6) playClip(m, 'Jog_Fwd_Loop', { speed: clamp(sp / 3.4, 0.6, 1.5) });
  else { playClip(m, 'Sprint_Loop', { speed: clamp(sp / 7.2, 0.8, 1.35) }); pitch = 0.08; }
  if (p.juke > 0) roll = -p.jukeSide * 0.5;
  m.pitch += (pitch - m.pitch) * Math.min(1, dt * 14);
  m.roll += (roll - m.roll) * Math.min(1, dt * 16);
  m.tilt.rotation.set(m.roll, 0, -m.pitch);
  m.tilt.position.y = p.hurdle > 0 ? Math.sin((1 - p.hurdle / 0.55) * Math.PI) * 1.1 : lift * Math.min(1, m.pitch);
  m.mixer.update(dt);
  // on fire glow
  const fire = G.fire[p.team] > 0;
  m.mat.emissive.setHex(fire ? 0xff4a00 : 0x000000);
  m.mat.emissiveIntensity = fire ? 0.25 + Math.sin(G.t * 14 + p.i) * 0.15 : 0;
}
function handWorld(p) {
  const m = MODELS[p.team + '-' + p.i];
  if (!m || !m.handR) return null;
  m.root.updateMatrixWorld(true);
  return m.handR.getWorldPosition(_hw);
}

// controlled-player ring + pass target
const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.8, 40), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.95, depthWrite: false }));
ring.rotation.x = -Math.PI / 2; scene.add(ring);
const target = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.65, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false }));
target.rotation.x = -Math.PI / 2; scene.add(target);

// ball
const ballG = new THREE.Group();
const ballMesh = mesh(new THREE.SphereGeometry(1, 22, 16), std(0x7a3e17, { roughness: 0.55 }));
ballMesh.scale.set(0.2, 0.125, 0.125); ballG.add(ballMesh);
ballG.add(mesh(new THREE.BoxGeometry(0.16, 0.02, 0.03), std(0xffffff), 0, 0.125, 0, false, false));
for (const s of [-1, 1]) ballG.add(mesh(new THREE.TorusGeometry(0.105, 0.012, 6, 16), std(0xeeeeee), s * 0.13, 0, 0, false, false).rotateY(Math.PI / 2));
scene.add(ballG);
let spin = 0;
const fx = createFX(scene, THREE);

let seenTeams = 0;
function syncScene(dt) {
  if (seenTeams !== G.teamsVersion) {
    seenTeams = G.teamsVersion;
    for (const k in MODELS) { scene.remove(MODELS[k].root); delete MODELS[k]; }
    for (const k in ezTexCache) delete ezTexCache[k];
    ezOffense = -1;
  }
  updateEndzones();
  const live = G.screen !== 'title' && G.screen !== 'gameover';
  losLine.visible = fdLine.visible = live;
  losLine.position.x = G.los; fdLine.position.x = G.fdX; fdLine.visible = live && G.fdX < GOAL_X;
  for (const k in MODELS) MODELS[k].root.visible = false;
  for (const p of G.players) { const m = playerModel(p.team, p.i, p.role); if (!m) continue; m.root.visible = true; poseModel(p, m, dt); }
  const c = G.ctrl;
  ring.visible = live && !!c;
  if (c) { ring.position.set(c.x, 0.02, c.y); ring.scale.setScalar(1 + Math.sin(G.t * 6) * 0.05); }
  const b = G.ball;
  target.visible = !!b && b.state === 'air';
  if (target.visible) { target.position.set(b.tx, 0.025, b.ty); target.scale.setScalar(1 + Math.sin(G.t * 12) * 0.15); }
  ballG.visible = !!b;
  if (b) {
    if (b.state === 'held') {
      const h = b.holder, f = h.face;
      const prep = G.screen === 'presnap' || G.screen === 'playcall';
      const fx = Math.cos(f), fz = Math.sin(f), rx = -Math.sin(f), rz = Math.cos(f);
      const fw = prep ? 0.55 : 0.22, sd = prep ? 0 : 0.3, up = prep ? 0.25 : (h.downed ? 0.3 : 1.3);
      ballG.position.set(h.x + fx * fw + rx * sd, up, h.y + fz * fw + rz * sd);
      const hw = !prep && !h.downed ? handWorld(h) : null;
      if (hw) ballG.position.copy(hw).addScaledVector(new THREE.Vector3(fx, 0, fz), 0.08);
      ballG.rotation.set(0, -f, prep ? 0 : 0.4);
    } else if (b.state === 'air') {
      spin += dt * 22;
      ballG.position.set(b.x, b.z, b.y);
      ballG.rotation.set(spin, -Math.atan2(b.ty - b.sy, b.tx - b.sx), 0);
    } else {
      ballG.position.set(b.x, 0.13, b.y); ballG.rotation.set(0, 0.6, 0);
    }
  }
  for (const br of barrels) {
    const f = 0.85 + Math.sin(G.t * 23 + br.light.position.x) * 0.1 + Math.random() * 0.1;
    br.flame.scale.set(1, f, 1); br.light.intensity = 26 * f;
  }
  if (G.banner && G.banner.text === 'TOUCHDOWN!' && G.banner.t < 0.05) cheer = 3;
  if (G.fxq) { for (const e of G.fxq) fx.burst(e.x, e.y, e.kind, e.opts); G.fxq.length = 0; }
  const hb = b && b.state === 'held' && G.screen === 'live' ? b.holder : null;
  fx.trail(hb ? hb.x : 0, 1.0, hb ? hb.y : 0, !!hb && G.fire[hb.team] > 0);
  fx.update(dt);
  updateCrowd(dt);
}

// ---------- camera ----------
const camPos = new THREE.Vector3(-20, 16, MID_Y), camLook = new THREE.Vector3(10, 0, MID_Y);
const wantPos = new THREE.Vector3(), wantLook = new THREE.Vector3();
function updateCamera3(dt) {
  let k = 1 - Math.pow(0.03, dt);
  if (G.screen === 'title' || G.screen === 'gameover') {
    const a = G.t * 0.07;
    wantPos.set(40 + Math.cos(a) * 58, 24, MID_Y + Math.sin(a) * 48);
    wantLook.set(40, 0, MID_Y);
    k = 1 - Math.pow(0.2, dt);
  } else if (G.screen === 'playcall' || G.screen === 'presnap') {
    wantPos.set(G.los - 22, 13, MID_Y);
    wantLook.set(G.los - 2.5, 0.5, MID_Y);
  } else if (G.screen === 'dead' && G.celeb) {
    const c = G.celeb, a = G.deadT * 0.6 + 2.4, dir = attackDir(c.team);
    wantPos.set(c.x + Math.cos(a) * 6.5 * dir, 2.6, c.y + Math.sin(a) * 6.5);
    wantLook.set(c.x, 1.3, c.y);
    k = 1 - Math.pow(0.002, dt);
  } else {
    const b = G.ball;
    let bx = b.x, by = b.y;
    if (b.state === 'air') { bx = (b.x + b.tx) / 2; by = (b.y + b.ty) / 2; }
    const fz = MID_Y * 0.4 + by * 0.6;
    wantPos.set(bx - 15.5, 10, fz);
    wantLook.set(bx + 6, 0.5, MID_Y * 0.25 + by * 0.75);
  }
  camPos.lerp(wantPos, k); camLook.lerp(wantLook, k);
  camera.position.copy(camPos);
  if (G.shake > 0) camera.position.add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(G.shake * 1.2));
  camera.lookAt(camLook);
}

// ---------- overlay helpers (3D -> 2D) ----------
const pv = new THREE.Vector3();
function project(x, h, y) {
  pv.set(x, h, y).project(camera);
  return [(pv.x + 1) / 2 * W, (1 - pv.y) / 2 * H, pv.z < 1];
}

function drawLabels() {
  if (G.screen === 'title' || G.screen === 'gameover') return;
  const m = G.ball ? mode() : '';
  const userQB = G.offense === G.user && G.offPlay.type === 'pass' && (G.screen === 'presnap' || (G.screen === 'live' && m === 'pocket'));
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const p of G.players) {
    const [sx, sy, ok] = project(p.x, 2.55, p.y);
    if (!ok) continue;
    const showName = G.ctrl === p || (G.ball && G.ball.state === 'held' && G.ball.holder === p && G.screen === 'live');
    if (showName) {
      ctx.font = `bold 14px ${FONT2}`;
      const w = ctx.measureText(p.d.name).width + 12;
      ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(sx - w / 2, sy - 22, w, 18);
      ctx.fillStyle = '#fff'; ctx.fillText(p.d.name, sx, sy - 13);
    }
    if (userQB && p.team === G.offense && THROW_KEYS[p.role]) {
      const yy = showName ? sy - 38 : sy - 14;
      ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(sx, yy, 12, 0, 7); ctx.fill();
      ctx.strokeStyle = '#111'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.fillStyle = '#111'; ctx.font = `16px ${FONT}`; ctx.fillText(THROW_KEYS[p.role], sx, yy + 1);
    }
  }
}

function drawRoutes3() {
  if (G.screen !== 'presnap' || G.offense !== G.user) return;
  ctx.save(); ctx.setLineDash([7, 7]); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,225,110,.85)';
  for (const r of ['WR1', 'WR2', 'RB']) {
    const p = G.R[r];
    ctx.beginPath();
    let [sx, sy] = project(p.x, 0.05, p.y); ctx.moveTo(sx, sy);
    for (const pt of p.route) { [sx, sy] = project(pt.x, 0.05, pt.y); ctx.lineTo(sx, sy); }
    ctx.stroke();
    ctx.setLineDash([]); ctx.fillStyle = 'rgba(255,225,110,.95)';
    ctx.beginPath(); ctx.arc(sx, sy, 5, 0, 7); ctx.fill(); ctx.setLineDash([7, 7]);
  }
  ctx.restore();
}

function drawPopups3() {
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `18px ${FONT}`;
  for (const p of G.popups) {
    const [sx, sy, ok] = project(p.x, 2.8 + p.t * 1.2, p.y);
    if (!ok) continue;
    ctx.globalAlpha = Math.max(0, 1 - p.t / 1.1);
    ctx.lineWidth = 5; ctx.strokeStyle = '#111'; ctx.strokeText(p.text, sx, sy);
    ctx.fillStyle = p.color; ctx.fillText(p.text, sx, sy);
  }
  ctx.globalAlpha = 1;
}

let UI = null;
function drawOverlay() {
  if (!UI) UI = createUI({ ctx, G, TEAMS, OFF_PLAYS, DEF_PLAYS, W, H, FONT, FONT2, GOAL_X, EZ, FIELD_LEN, MID_Y, ord });
  ctx.setTransform(hudScale, 0, 0, hudScale, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (G.screen === 'title' || G.screen === 'gameover') {
    if (G.screen === 'title') { if (!ATH) { UI.drawLoading(athProgress); return; } UI.drawTitle();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `italic 800 15px ${FONT2}`;
      const tip = '◀ ▶  YOUR TEAM     ▲ ▼  OPPONENT     1 2 3  DIFFICULTY: ' + DIFFS[G.diff].name;
      const tw = ctx.measureText(tip).width + 28;
      ctx.fillStyle = 'rgba(10,10,14,.8)'; ctx.fillRect(W / 2 - tw / 2, 546, tw, 24);
      ctx.fillStyle = '#ffd23f'; ctx.fillText(tip, W / 2, 558.5); }
    else UI.drawGameOver();
    return;
  }
  drawRoutes3();
  drawLabels();
  drawPopups3();
  UI.drawHUD();
  if (G.screen === 'playcall') UI.drawPlayCall();
  if (G.screen === 'presnap') UI.drawPresnapHint();
  UI.drawBanner();
  if (G.paused) UI.drawPaused();
}

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  let dt = Math.min(1 / 30, (now - last) / 1000); last = now;
  if (G.slow > 0) { G.slow -= dt; dt *= 0.28; }
  update(dt);
  syncScene(dt);
  updateCamera3(dt);
  composer.render();
  drawOverlay();
  for (const c in pressed) pressed[c] = false;
  requestAnimationFrame(frame);
}
setupPlay(true);
cvs.focus();
requestAnimationFrame(frame);
window.__G = G;
