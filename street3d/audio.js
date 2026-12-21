// UHS Street 3D — audio module.
// Everything here is synthesized at runtime with the Web Audio API: no samples,
// no network. The beat, chords and motifs are original compositions.
//
//   const audio = createAudio();
//   audio.unlock();                    // on first user gesture (safe to repeat)
//   audio.sfx.tackle(1.2);
//   audio.music.start('game'); audio.music.setIntensity(0.8);
//   audio.crowd.setLevel(0.5); audio.crowd.cheer(3);
//
// createAudio({ context }) accepts an existing (or Offline) AudioContext, which
// is used by the test harness to render and measure levels.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const rnd = (a, b) => a + Math.random() * (b - a);

// ---------- music data (original) ----------
const BPM = { menu: 88, game: 94 };
const SWING = { menu: 0.16, game: 0.11 };        // fraction of a 16th the off-16ths are delayed
const BARS = 8, STEPS = 16;

// One chord per bar. F minor colour: Fm9 | Fm9 | Dbmaj7 | Dbmaj7 | Bbm9 | Bbm7 | Gm7b5 | C7#9
const CHORDS = [
  { root: 41, notes: [56, 60, 63, 67] },   // Fm9   (Ab C Eb G)
  { root: 41, notes: [55, 60, 63, 68] },   // Fm9 inversion
  { root: 37, notes: [56, 60, 61, 65] },   // Dbmaj7 (Ab C Db F)
  { root: 37, notes: [53, 56, 60, 63] },   // Dbmaj9-ish
  { root: 34, notes: [56, 60, 61, 65] },   // Bbm9  (Ab C Db F)
  { root: 34, notes: [53, 56, 58, 61] },   // Bbm7
  { root: 31, notes: [53, 55, 58, 61] },   // Gm7b5 (F G Bb Db)
  { root: 36, notes: [52, 58, 63, 67] },   // C7#9-ish (E Bb Eb G)
];

const KICK = [
  'x......x..x.....', 'x..x......x..x..', 'x......x..x.....', 'x.....x...x.x...',
  'x......x..x.....', 'x..x......x..x..', 'x......x..x.....', 'x......x.xx.....',
];
const KICK_MENU = [
  'x.........x.....', 'x......x..x.....', 'x.........x.....', 'x.....x...x.....',
  'x.........x.....', 'x......x..x.....', 'x.........x.....', 'x......x..x.....',
];
const SNARE = [
  '....x.......x...', '....x.......x...', '....x.......x...', '....x..g....x..g',
  '....x.......x...', '....x.......x...', '....x.......x...', '....x.......x.gx',
];
// [step, semitone offset from chord root, length in steps, velocity]
const BASS_A = [[0, 0, 5, 1], [7, 0, 2.5, 0.8], [10, 0, 3, 0.9], [14, 12, 1.5, 0.6]];
const BASS_B = [[0, 0, 3, 1], [3, 0, 4, 0.85], [10, 7, 2.5, 0.8], [13, 0, 3, 0.85]];
const BASS_END = [[0, 0, 6, 1], [7, 0, 2, 0.8], [9, 3, 1, 0.7], [10, 5, 2, 0.8], [12, 7, 2, 0.8], [14, 10, 2, 0.75]];
const BASS_MENU = [[0, 0, 7, 0.9], [10, 0, 4, 0.75]];
// chord-stab rhythms (step, length in steps, velocity)
const STAB_A = [[3, 1.2, 0.9], [6, 1.2, 0.7], [11, 2.5, 1]];
const STAB_B = [[2, 1.2, 0.8], [10, 1.2, 0.9], [14, 1.5, 0.7]];
const STAB_MENU = [[0, 9, 0.8], [11, 4, 0.55]];
const PERC = ['..l..h....l..h.l', '.h...l..h...l...'];
// Lead motif, 8 bars: [step, midi, length in steps]
const LEAD = [
  [[0, 72, 2], [3, 75, 1], [4, 77, 3], [10, 75, 2], [12, 72, 2], [14, 68, 2]],
  [[2, 70, 2], [4, 72, 5]],
  [[0, 68, 2], [3, 72, 1], [4, 73, 3], [10, 72, 2], [12, 68, 2], [14, 65, 2]],
  [[2, 67, 2], [4, 68, 4], [12, 72, 1], [14, 75, 1]],
  [[0, 77, 3], [4, 73, 2], [7, 70, 2], [10, 73, 2], [12, 77, 3]],
  [[2, 80, 2], [4, 77, 4], [11, 75, 2], [14, 73, 2]],
  [[0, 70, 2], [3, 73, 2], [6, 77, 3], [10, 79, 4]],
  [[0, 76, 3], [4, 79, 2], [6, 82, 3], [12, 79, 1], [14, 76, 2]],
];

export function createAudio(opts = {}) {
  let ctx = opts.context || null;
  let built = false;
  let offline = false;
  let timeOffset = 0;                    // test hook: shifts "now" for one-shots (offline rendering)
  let noiseBuf = null;
  const N = {};                          // graph nodes
  const state = {
    musicVol: 0.8, sfxVol: 0.9, muted: false,
    intensity: 0.35, crowdLevel: 0,
    wantMusic: null,                     // music requested before unlock
  };

  const now = () => ctx.currentTime + timeOffset + 0.005;
  const ready = () => built && ctx && (offline || ctx.state !== 'closed');

  // ---------- graph ----------
  function build() {
    offline = typeof ctx.startRendering === 'function';
    // shared white noise
    const len = Math.floor(ctx.sampleRate * 2.5);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    const g = (v) => { const n = ctx.createGain(); n.gain.value = v; return n; };

    N.sfxBus = g(0.8 * state.sfxVol);
    N.musicBus = g(0.17 * state.musicVol);
    N.crowdBus = g(0.5 * state.sfxVol);
    N.pre = g(0.9);
    N.comp = ctx.createDynamicsCompressor();
    N.comp.threshold.value = -12; N.comp.knee.value = 8; N.comp.ratio.value = 3;
    N.comp.attack.value = 0.006; N.comp.release.value = 0.18;
    N.limit = ctx.createDynamicsCompressor();
    N.limit.threshold.value = -3; N.limit.knee.value = 2; N.limit.ratio.value = 20;
    N.limit.attack.value = 0.001; N.limit.release.value = 0.09;
    N.trim = g(0.9);                    // compensates the compressors' automatic make-up gain
    N.clip = ctx.createWaveShaper();     // safety soft-clipper: output can never exceed 0.98
    {
      const n = 2049, c = new Float32Array(n), knee = 0.75, top = 0.98;
      for (let i = 0; i < n; i++) {
        const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x);
        const y = a < knee ? a : knee + (top - knee) * Math.tanh((a - knee) / (top - knee));
        c[i] = Math.sign(x) * y;
      }
      N.clip.curve = c; N.clip.oversample = '2x';
    }
    N.out = g(state.muted ? 0 : 1);
    N.sfxBus.connect(N.pre); N.musicBus.connect(N.pre); N.crowdBus.connect(N.pre);
    N.pre.connect(N.comp).connect(N.limit).connect(N.trim).connect(N.clip).connect(N.out).connect(ctx.destination);

    // --- music sub-mix ---
    N.mVoice = g(1);                                   // start/stop fades
    N.mFilter = ctx.createBiquadFilter(); N.mFilter.type = 'lowpass'; N.mFilter.frequency.value = 14000; N.mFilter.Q.value = 0.3;
    N.mVoice.connect(N.mFilter).connect(N.musicBus);
    N.drums = g(1); N.hatLayer = g(0); N.percLayer = g(0); N.leadLayer = g(0); N.stabs = g(0.9);
    N.bass = g(1);
    N.bassShape = ctx.createWaveShaper();
    { const n = 1025, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(2.2 * x) / Math.tanh(2.2); } N.bassShape.curve = c; }
    N.bassLP = ctx.createBiquadFilter(); N.bassLP.type = 'lowpass'; N.bassLP.frequency.value = 520;
    N.bass.connect(N.bassShape).connect(N.bassLP).connect(N.mVoice);
    N.leadDelay = ctx.createDelay(1.5); N.leadDelay.delayTime.value = 0.48;
    N.leadFb = g(0.32); N.leadWet = g(0.3);
    N.leadLayer.connect(N.mVoice);
    N.leadLayer.connect(N.leadDelay); N.leadDelay.connect(N.leadFb).connect(N.leadDelay); N.leadDelay.connect(N.leadWet).connect(N.mVoice);
    for (const k of ['drums', 'hatLayer', 'percLayer', 'stabs']) N[k].connect(N.mVoice);

    // --- crowd bed ---
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true; src.playbackRate.value = 0.83;
    const src2 = ctx.createBufferSource(); src2.buffer = noiseBuf; src2.loop = true; src2.playbackRate.value = 1.07;
    const bp1 = ctx.createBiquadFilter(); bp1.type = 'bandpass'; bp1.frequency.value = 620; bp1.Q.value = 0.55;
    const bp2 = ctx.createBiquadFilter(); bp2.type = 'bandpass'; bp2.frequency.value = 1500; bp2.Q.value = 0.9;
    const bp2g = g(0.45);
    N.crowdLevel = g(0);                               // setLevel
    N.crowdSwell = g(1);                               // slow wobble so the bed breathes
    const l1 = ctx.createOscillator(), l1g = g(0.16); l1.frequency.value = 0.13;
    const l2 = ctx.createOscillator(), l2g = g(0.11); l2.frequency.value = 0.37;
    l1.connect(l1g).connect(N.crowdSwell.gain); l2.connect(l2g).connect(N.crowdSwell.gain);
    src.connect(bp1).connect(N.crowdLevel); src2.connect(bp2).connect(bp2g).connect(N.crowdLevel);
    N.crowdLevel.connect(N.crowdSwell).connect(N.crowdBus);
    // cheer path: brighter roar with its own envelope
    N.cheerBP = ctx.createBiquadFilter(); N.cheerBP.type = 'bandpass'; N.cheerBP.frequency.value = 900; N.cheerBP.Q.value = 0.45;
    N.cheerHP = ctx.createBiquadFilter(); N.cheerHP.type = 'highpass'; N.cheerHP.frequency.value = 350;
    N.cheerEnv = g(0);
    src.connect(N.cheerBP); src2.connect(N.cheerBP);
    N.cheerBP.connect(N.cheerHP).connect(N.cheerEnv).connect(N.crowdBus);
    src.start(); src2.start(); l1.start(); l2.start();

    built = true;
    applyIntensity(0);
    N.crowdLevel.gain.value = 0.3 * state.crowdLevel;
  }

  function unlock() {
    try {
      if (!ctx) {
        const AC = (typeof window !== 'undefined') && (window.AudioContext || window.webkitAudioContext);
        if (!AC) return false;
        ctx = new AC({ latencyHint: 'interactive' });
      }
      if (!built) build();
      if (ctx.state === 'suspended' && ctx.resume) { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); }
      if (state.wantMusic) { const k = state.wantMusic; state.wantMusic = null; music.start(k); }
      return true;
    } catch (e) { return false; }
  }

  // ---------- synth primitives ----------
  // Gain envelope: fast attack to `peak`, exponential decay to silence at t+dur.
  function envGain(t, dur, peak, attack = 0.003) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, attack + 0.01));
    return g;
  }
  // p: { type, f0, f1, t, dur, peak, attack, glide (s, default dur), detune }
  function tone(dest, p) {
    const o = ctx.createOscillator();
    o.type = p.type || 'sine';
    o.frequency.setValueAtTime(p.f0, p.t);
    if (p.f1 && p.f1 !== p.f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, p.f1), p.t + (p.glide || p.dur));
    if (p.detune) o.detune.value = p.detune;
    const g = envGain(p.t, p.dur, p.peak, p.attack);
    o.connect(g).connect(dest);
    o.start(p.t); o.stop(p.t + p.dur + 0.03);
    return o;
  }
  // p: { t, dur, peak, attack, type (filter), f0, f1, Q, rate }
  function noise(dest, p) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf; s.loop = true;
    if (p.rate) s.playbackRate.value = p.rate;
    const f = ctx.createBiquadFilter();
    f.type = p.type || 'bandpass'; f.Q.value = p.Q == null ? 0.8 : p.Q;
    f.frequency.setValueAtTime(p.f0, p.t);
    if (p.f1 && p.f1 !== p.f0) f.frequency.exponentialRampToValueAtTime(p.f1, p.t + (p.glide || p.dur));
    const g = envGain(p.t, p.dur, p.peak, p.attack);
    s.connect(f).connect(g).connect(dest);
    s.start(p.t, Math.random() * 2); s.stop(p.t + p.dur + 0.03);
    return f;
  }

  // ---------- SFX ----------
  const guard = (fn) => (...a) => { if (!ready()) return; try { fn(...a); } catch (e) { /* never throw into the game loop */ } };

  function sfxTackle(power = 0.7) {
    const p = clamp(+power || 0, 0.1, 1.5), t = now(), B = N.sfxBus;
    // body thud: pitched drop + low noise
    tone(B, { f0: 135 + 25 * p, f1: 38, t, dur: 0.22 + 0.12 * p, glide: 0.12, peak: 0.55 + 0.3 * p });
    noise(B, { type: 'lowpass', f0: 700 + 300 * p, f1: 160, Q: 0.4, t, dur: 0.16 + 0.06 * p, peak: 0.5 + 0.25 * p });
    // pad crunch: a few rapid mid/high bursts
    const n = 2 + Math.round(p * 3);
    for (let i = 0; i < n; i++) {
      noise(B, { type: 'bandpass', f0: rnd(1800, 4200), Q: 1.6, t: t + 0.004 + i * rnd(0.011, 0.02), dur: rnd(0.025, 0.05), peak: (0.22 + 0.2 * p) * (1 - i / (n + 1)), attack: 0.001 });
    }
    // slap of contact
    noise(B, { type: 'highpass', f0: 2500, Q: 0.3, t, dur: 0.03, peak: 0.18 + 0.15 * p, attack: 0.001 });
    if (p > 0.95) tone(B, { type: 'triangle', f0: 70, f1: 32, t: t + 0.01, dur: 0.4, peak: 0.3 * (p - 0.6) });
  }

  const sfx = {
    // QB cadence "hut-hut": two barked formant grunts + ball snap
    hike: guard(() => {
      const t = now(), B = N.sfxBus;
      [0, 0.13].forEach((d, i) => {
        const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = i ? 820 : 700; f.Q.value = 2.2;
        const g = envGain(t + d, 0.09, 0.95, 0.004);
        f.connect(g).connect(B);
        const o = ctx.createOscillator(); o.type = 'sawtooth';
        o.frequency.setValueAtTime(i ? 150 : 165, t + d); o.frequency.exponentialRampToValueAtTime(i ? 118 : 130, t + d + 0.09);
        o.connect(f); o.start(t + d); o.stop(t + d + 0.12);
        noise(B, { type: 'bandpass', f0: 1500, Q: 1, t: t + d, dur: 0.05, peak: 0.2 });
      });
      noise(B, { type: 'lowpass', f0: 1400, f1: 400, Q: 0.5, t: t + 0.25, dur: 0.07, peak: 0.4, attack: 0.001 });
      tone(B, { f0: 190, f1: 90, t: t + 0.25, dur: 0.08, peak: 0.3 });
    }),
    // spiral whoosh
    throw: guard(() => {
      const t = now(), B = N.sfxBus;
      noise(B, { type: 'bandpass', f0: 500, f1: 2600, Q: 1.4, t, dur: 0.3, peak: 0.7, attack: 0.05 });
      noise(B, { type: 'highpass', f0: 3000, f1: 6000, Q: 0.4, t: t + 0.04, dur: 0.22, peak: 0.16, attack: 0.06 });
      tone(B, { type: 'triangle', f0: 520, f1: 250, t, dur: 0.2, peak: 0.1, attack: 0.02 });
      tone(B, { f0: 120, f1: 60, t, dur: 0.07, peak: 0.35 });          // arm snap
    }),
    // leather pop
    catch: guard(() => {
      const t = now(), B = N.sfxBus;
      noise(B, { type: 'lowpass', f0: 2600, f1: 500, Q: 0.6, t, dur: 0.07, peak: 0.6, attack: 0.001 });
      noise(B, { type: 'bandpass', f0: 3400, Q: 2.5, t, dur: 0.018, peak: 0.3, attack: 0.001 });
      tone(B, { f0: 260, f1: 105, t, dur: 0.09, glide: 0.05, peak: 0.5, attack: 0.001 });
      tone(B, { type: 'triangle', f0: 880, f1: 1320, t: t + 0.05, dur: 0.1, peak: 0.07, attack: 0.01 });   // tiny "got it" glint
    }),
    tackle: guard(sfxTackle),
    bigHit: guard(() => {
      const t = now(), B = N.sfxBus;
      sfxTackle(1.5);
      tone(B, { f0: 95, f1: 27, t, dur: 0.75, glide: 0.4, peak: 0.6, attack: 0.004 });               // sub boom
      noise(B, { type: 'lowpass', f0: 3200, f1: 120, Q: 0.5, t, dur: 0.6, peak: 0.4, attack: 0.002 }); // air blast
      [523, 811, 1217].forEach((f, i) => tone(B, { type: 'triangle', f0: f, f1: f * 0.97, t: t + 0.005, dur: 0.35 - i * 0.06, peak: 0.07 })); // helmet ring
    }),
    stiff: guard(() => {
      const t = now(), B = N.sfxBus;
      noise(B, { type: 'bandpass', f0: 1900, f1: 900, Q: 0.9, t, dur: 0.06, peak: 0.5, attack: 0.001 });  // palm slap
      tone(B, { f0: 210, f1: 70, t, dur: 0.16, glide: 0.08, peak: 0.6 });
      noise(B, { type: 'bandpass', f0: 420, f1: 1500, Q: 1.3, t: t + 0.03, dur: 0.16, peak: 0.2, attack: 0.03 }); // shove swish
    }),
    // referee whistle: two detuned sines, pea trill, breath noise
    whistle: guard(() => {
      const t = now(), B = N.sfxBus, dur = 0.55;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.3, t + 0.015);
      g.gain.setValueAtTime(0.3, t + dur - 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      const trem = ctx.createGain(); trem.gain.value = 0.62;
      const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.setValueAtTime(34, t); lfo.frequency.linearRampToValueAtTime(26, t + dur);
      const lg = ctx.createGain(); lg.gain.value = 0.38;
      lfo.connect(lg).connect(trem.gain);
      [[2380, 0.6], [2452, 0.5], [4790, 0.08]].forEach(([f, v]) => {
        const o = ctx.createOscillator(), og = ctx.createGain(); og.gain.value = v;
        o.frequency.setValueAtTime(f * 0.93, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.04);
        o.frequency.setValueAtTime(f, t + dur - 0.07); o.frequency.exponentialRampToValueAtTime(f * 0.95, t + dur);
        lg.connect(o.detune);                                       // pea wobble also bends pitch slightly
        o.connect(og).connect(trem); o.start(t); o.stop(t + dur + 0.03);
      });
      trem.connect(g).connect(B);
      lfo.start(t); lfo.stop(t + dur + 0.03);
      noise(B, { type: 'bandpass', f0: 2500, Q: 3, t, dur, peak: 0.07, attack: 0.01 });
    }),
    // sneaker cut: swish + squeak
    juke: guard(() => {
      const t = now(), B = N.sfxBus;
      noise(B, { type: 'bandpass', f0: 700, f1: 3200, Q: 1.8, t, dur: 0.13, peak: 0.6, attack: 0.02 });
      tone(B, { f0: 1500, f1: 2500, t: t + 0.015, dur: 0.07, peak: 0.11, attack: 0.008 });
      tone(B, { type: 'triangle', f0: 1700, f1: 2900, t: t + 0.02, dur: 0.06, peak: 0.04, attack: 0.008 });
      tone(B, { f0: 150, f1: 80, t, dur: 0.06, peak: 0.34 });
    }),
    // ball skips off the concrete twice, deflated tone
    incomplete: guard(() => {
      const t = now(), B = N.sfxBus;
      [[0, 1, 150], [0.17, 0.6, 125], [0.29, 0.3, 105]].forEach(([d, v, f]) => {
        tone(B, { f0: f * 1.6, f1: f * 0.6, t: t + d, dur: 0.1, glide: 0.05, peak: 0.45 * v });
        noise(B, { type: 'lowpass', f0: 1500, f1: 300, Q: 0.5, t: t + d, dur: 0.06, peak: 0.3 * v, attack: 0.001 });
      });
      tone(B, { type: 'triangle', f0: 330, f1: 175, t: t + 0.02, dur: 0.34, peak: 0.1, attack: 0.02 });
    }),
    // touchdown: riser into a three-hit brass-style stab (original voicing) + boom + sparkle
    td: guard(() => {
      const t = now(), B = N.sfxBus;
      noise(B, { type: 'bandpass', f0: 400, f1: 6000, Q: 1.1, t, dur: 0.34, peak: 0.0002, attack: 0.3 });
      const rg = ctx.createGain(); rg.gain.setValueAtTime(0.0001, t); rg.gain.exponentialRampToValueAtTime(0.22, t + 0.3); rg.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
      const rs = ctx.createBufferSource(); rs.buffer = noiseBuf; rs.loop = true;
      const rf = ctx.createBiquadFilter(); rf.type = 'bandpass'; rf.Q.value = 1.2; rf.frequency.setValueAtTime(350, t); rf.frequency.exponentialRampToValueAtTime(7000, t + 0.32);
      rs.connect(rf).connect(rg).connect(B); rs.start(t); rs.stop(t + 0.4);
      tone(B, { type: 'sawtooth', f0: 110, f1: 440, t, dur: 0.33, peak: 0.0002, attack: 0.3 });
      // stabs: Fm(add9) -> Ab/Eb -> Bb sus -> big F major lift
      const hits = [
        [0.32, [53, 60, 63, 67], 0.14, 0.8],
        [0.50, [56, 63, 68, 72], 0.14, 0.85],
        [0.68, [58, 65, 70, 75], 0.16, 0.9],
        [0.90, [53, 60, 65, 69, 72, 77], 0.9, 1],
      ];
      hits.forEach(([d, notes, dur, v]) => {
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 1.2;
        f.frequency.setValueAtTime(900, t + d); f.frequency.exponentialRampToValueAtTime(4200, t + d + 0.03); f.frequency.exponentialRampToValueAtTime(1100, t + d + dur);
        const g = envGain(t + d, dur + 0.05, 0.16 * v, 0.008);
        f.connect(g).connect(B);
        notes.forEach((m, i) => [-7, 8].forEach((det) => {
          const o = ctx.createOscillator(); o.type = i % 2 ? 'square' : 'sawtooth';
          o.frequency.setValueAtTime(mtof(m) * 0.97, t + d); o.frequency.exponentialRampToValueAtTime(mtof(m), t + d + 0.025);
          o.detune.value = det; o.connect(f); o.start(t + d); o.stop(t + d + dur + 0.1);
        }));
        tone(B, { f0: 120, f1: 45, t: t + d, dur: 0.16, peak: 0.4 * v });
        noise(B, { type: 'highpass', f0: 1800, Q: 0.4, t: t + d, dur: 0.07, peak: 0.18 * v, attack: 0.001 });
      });
      tone(B, { f0: 90, f1: 30, t: t + 0.9, dur: 0.8, glide: 0.5, peak: 0.5 });
      [84, 89, 93, 96, 101].forEach((m, i) => tone(B, { type: 'triangle', f0: mtof(m), t: t + 0.95 + i * 0.055, dur: 0.3, peak: 0.05, attack: 0.004 }));
    }),
    // "on fire" ignition: gas whoosh up, foom, crackle
    fire: guard(() => {
      const t = now(), B = N.sfxBus;
      const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 2.5;
      f.frequency.setValueAtTime(180, t); f.frequency.exponentialRampToValueAtTime(5200, t + 0.32); f.frequency.exponentialRampToValueAtTime(700, t + 0.95);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.55, t + 0.3); g.gain.exponentialRampToValueAtTime(0.14, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
      s.connect(f).connect(g).connect(B); s.start(t, Math.random()); s.stop(t + 1.05);
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(55, t); o.frequency.exponentialRampToValueAtTime(210, t + 0.3);
      const of = ctx.createBiquadFilter(); of.type = 'lowpass'; of.frequency.value = 600;
      const og = ctx.createGain(); og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.22, t + 0.28); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
      o.connect(of).connect(og).connect(B); o.start(t); o.stop(t + 0.4);
      tone(B, { f0: 140, f1: 42, t: t + 0.3, dur: 0.4, glide: 0.2, peak: 0.55 });                    // foom
      for (let i = 0; i < 10; i++) noise(B, { type: 'bandpass', f0: rnd(2500, 6500), Q: 3, t: t + 0.34 + Math.pow(i / 10, 1.4) * 0.6 + rnd(0, 0.03), dur: rnd(0.012, 0.03), peak: rnd(0.08, 0.2) * (1 - i / 13), attack: 0.001 });
    }),
    // UI tick
    menu: guard(() => {
      const t = now(), B = N.sfxBus;
      tone(B, { type: 'triangle', f0: 990, f1: 1320, t, dur: 0.055, glide: 0.02, peak: 0.22, attack: 0.001 });
      tone(B, { f0: 330, f1: 220, t, dur: 0.04, peak: 0.14, attack: 0.001 });
      noise(B, { type: 'highpass', f0: 5000, Q: 0.4, t, dur: 0.015, peak: 0.08, attack: 0.001 });
    }),
    // turnover / failure buzzer-thud
    bad: guard(() => {
      const t = now(), B = N.sfxBus;
      [[0, 196, 0.17], [0.17, 147, 0.32]].forEach(([d, fq, dur]) => {
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1100; f.Q.value = 0.8;
        const g = envGain(t + d, dur, 0.22, 0.006);
        f.connect(g).connect(B);
        [-14, 0, 13].forEach((det) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(fq, t + d); o.frequency.exponentialRampToValueAtTime(fq * 0.94, t + d + dur); o.detune.value = det; o.connect(f); o.start(t + d); o.stop(t + d + dur + 0.03); });
        tone(B, { f0: 110, f1: 50, t: t + d, dur: 0.12, peak: 0.3 });
      });
    }),
    // chain-gang chime: bright rising two-note bell + clap
    firstDown: guard(() => {
      const t = now(), B = N.sfxBus;
      [[0, 77], [0.1, 84]].forEach(([d, m]) => {
        const f = mtof(m);
        tone(B, { f0: f, t: t + d, dur: 0.38, peak: 0.26, attack: 0.002 });
        tone(B, { f0: f * 2.76, t: t + d, dur: 0.14, peak: 0.05, attack: 0.001 });
        tone(B, { type: 'triangle', f0: f * 2, t: t + d, dur: 0.22, peak: 0.05, attack: 0.002 });
      });
      clap(B, t + 0.1, 0.4);
    }),
    // interception: tape-stop scratch + minor sting + thud
    pick: guard(() => {
      const t = now(), B = N.sfxBus;
      const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 4;
      f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(3800, t + 0.07); f.frequency.exponentialRampToValueAtTime(600, t + 0.16); f.frequency.exponentialRampToValueAtTime(2600, t + 0.22);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.5, t + 0.01); g.gain.setValueAtTime(0.5, t + 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      s.connect(f).connect(g).connect(B); s.start(t, Math.random()); s.stop(t + 0.28);
      const sf = ctx.createBiquadFilter(); sf.type = 'lowpass'; sf.Q.value = 1;
      sf.frequency.setValueAtTime(3600, t + 0.24); sf.frequency.exponentialRampToValueAtTime(700, t + 0.8);
      const sg = envGain(t + 0.24, 0.6, 0.2, 0.006);
      sf.connect(sg).connect(B);
      [51, 58, 61, 66].forEach((m) => [-9, 9].forEach((det) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det; o.connect(sf); o.start(t + 0.24); o.stop(t + 0.9); }));
      tone(B, { f0: 130, f1: 40, t: t + 0.24, dur: 0.35, glide: 0.2, peak: 0.55 });
    }),
  };

  function clap(dest, t, vel) {
    for (let i = 0; i < 3; i++) noise(dest, { type: 'bandpass', f0: rnd(1100, 1500), Q: 1.4, t: t + i * 0.009, dur: i === 2 ? 0.11 : 0.02, peak: vel * (i === 2 ? 1 : 0.7), attack: 0.001 });
  }

  // ---------- drum kit / instruments (music) ----------
  function kick(t, v) {
    tone(N.drums, { f0: 155, f1: 46, t, dur: 0.3, glide: 0.09, peak: 0.95 * v, attack: 0.002 });
    tone(N.drums, { type: 'triangle', f0: 320, f1: 90, t, dur: 0.035, peak: 0.3 * v, attack: 0.001 });
    noise(N.drums, { type: 'lowpass', f0: 2500, f1: 300, Q: 0.4, t, dur: 0.03, peak: 0.22 * v, attack: 0.001 });
  }
  function snare(t, v) {
    noise(N.drums, { type: 'bandpass', f0: 2100, Q: 0.6, t, dur: 0.17, peak: 0.6 * v, attack: 0.001 });
    noise(N.drums, { type: 'highpass', f0: 5200, Q: 0.4, t, dur: 0.09, peak: 0.22 * v, attack: 0.001 });
    tone(N.drums, { type: 'triangle', f0: 235, f1: 165, t, dur: 0.1, peak: 0.5 * v, attack: 0.001 });
    tone(N.drums, { f0: 340, f1: 250, t, dur: 0.045, peak: 0.2 * v, attack: 0.001 });
  }
  function rim(t, v) {
    tone(N.drums, { type: 'triangle', f0: 1750, t, dur: 0.03, peak: 0.3 * v, attack: 0.001 });
    tone(N.drums, { type: 'square', f0: 430, t, dur: 0.022, peak: 0.12 * v, attack: 0.001 });
    noise(N.drums, { type: 'bandpass', f0: 2800, Q: 2, t, dur: 0.02, peak: 0.25 * v, attack: 0.001 });
  }
  function hat(dest, t, v, open) {
    noise(dest, { type: 'highpass', f0: open ? 6500 : 7800, Q: 0.7, t, dur: open ? 0.24 : 0.045, peak: 0.34 * v, attack: 0.001 });
    noise(dest, { type: 'bandpass', f0: 10500, Q: 3, t, dur: open ? 0.16 : 0.03, peak: 0.14 * v, attack: 0.001 });
  }
  function shaker(t, v) { noise(N.percLayer, { type: 'bandpass', f0: 5400, Q: 1.3, t, dur: 0.07, peak: 0.2 * v, attack: 0.018 }); }
  function conga(t, v, hi) {
    const f = hi ? 392 : 262;
    tone(N.percLayer, { f0: f * 1.25, f1: f, t, dur: 0.14, glide: 0.03, peak: 0.36 * v, attack: 0.001 });
    noise(N.percLayer, { type: 'bandpass', f0: 1600, Q: 1.5, t, dur: 0.02, peak: 0.1 * v, attack: 0.001 });
  }
  function crash(t, v) { noise(N.drums, { type: 'highpass', f0: 4200, Q: 0.3, t, dur: 1.3, peak: 0.2 * v, attack: 0.002 }); }
  function bass808(t, midi, dur, v) {
    const f = mtof(midi), o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(f * 1.9, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.035);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.72 * v, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.45 * v, t + dur * 0.75);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(N.bass); o.start(t); o.stop(t + dur + 0.03);
  }
  // Dusty chord stab: detuned saw + triangle through an enveloped low-pass.
  function stab(t, notes, dur, v, soft) {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = soft ? 0.7 : 2;
    const top = soft ? 1500 : 2900;
    f.frequency.setValueAtTime(top, t); f.frequency.exponentialRampToValueAtTime(soft ? 600 : 500, t + dur);
    const g = envGain(t, dur, (soft ? 0.12 : 0.15) * v, soft ? 0.03 : 0.005);
    f.connect(g).connect(N.stabs);
    notes.forEach((m, i) => {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = (i % 2 ? 9 : -8);
      const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = mtof(m); o2.detune.value = (i % 2 ? -5 : 6);
      o.connect(f); o2.connect(f);
      o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
    });
  }
  function lead(t, midi, dur, v) {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 3;
    f.frequency.setValueAtTime(3400, t); f.frequency.exponentialRampToValueAtTime(1100, t + dur);
    const g = envGain(t, dur, 0.17 * v, 0.008);
    f.connect(g).connect(N.leadLayer);
    const fr = mtof(midi);
    const o = ctx.createOscillator(); o.type = 'square';
    o.frequency.setValueAtTime(fr * 0.96, t); o.frequency.exponentialRampToValueAtTime(fr, t + 0.03);   // little scoop
    const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = fr * 2; o2.detune.value = 7;
    const o2g = ctx.createGain(); o2g.gain.value = 0.25;
    o.connect(f); o2.connect(o2g).connect(f);
    o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }

  // ---------- sequencer ----------
  const seq = { playing: false, kind: 'game', pending: null, step: 0, nextTime: 0, timer: null };

  function applyIntensity(tc = 0.25) {
    if (!built) return;
    const i = state.intensity, t = ctx.currentTime;
    const set = (p, v) => { if (tc > 0) p.setTargetAtTime(v, t, tc); else p.value = v; };
    set(N.hatLayer.gain, smooth(0.12, 0.42, i));
    set(N.percLayer.gain, smooth(0.38, 0.68, i));
    set(N.leadLayer.gain, smooth(0.58, 0.88, i));
    set(N.drums.gain, 0.88 + 0.12 * i);
  }
  function applyKind(t) {
    const menu = seq.kind === 'menu';
    N.mFilter.frequency.setTargetAtTime(menu ? 3400 : 14000, t, 0.2);
    N.leadDelay.delayTime.setTargetAtTime(3 * 15 / BPM[seq.kind], t, 0.05);
  }

  function scheduleStep(step, t, sd) {
    const s = step % STEPS, bar = Math.floor(step / STEPS) % BARS, pass = Math.floor(step / (STEPS * BARS)) % 2;
    const menu = seq.kind === 'menu', ch = CHORDS[bar], last = bar === BARS - 1;
    const hi = state.intensity;

    // kick
    const kp = (menu ? KICK_MENU : KICK)[pass && !menu ? (bar + 1) % BARS === 0 ? bar : bar ^ 1 : bar];
    if (kp[s] === 'x') kick(t, (s === 0 ? 1 : 0.85) * (menu ? 0.8 : 1));
    // snare / rim (+ ghost notes, + roll at the end of the second pass)
    const sn = SNARE[bar][s];
    if (sn === 'x') { if (menu) { rim(t, 0.9); snare(t, 0.28); } else { snare(t, 1); if (hi > 0.5) clap(N.drums, t, 0.14); } }
    else if (sn === 'g' && !menu) snare(t, 0.28);
    if (!menu && last && pass === 1 && s >= 12 && sn !== 'x') snare(t, 0.3 + 0.1 * (s - 12));
    if (s === 0 && bar === 0 && !menu) crash(t, pass === 0 ? 0.55 : 0.8);

    // hats: 8ths always, 16ths + open hats on the intensity layer
    if (s % 2 === 0) hat(N.drums, t, (s % 4 === 2 ? 0.75 : 0.5) * (menu ? 0.6 : 0.85), false);
    else hat(N.hatLayer, t, s % 4 === 3 ? 0.55 : 0.4, false);
    if ((bar % 2 === 1 && s === 14) || (bar === 5 && s === 6)) hat(N.hatLayer, t, 0.6, true);
    if (bar === 3 && s === 15) { hat(N.hatLayer, t + sd * 0.33, 0.35, false); hat(N.hatLayer, t + sd * 0.66, 0.45, false); } // triplet flick

    // percussion layer
    shaker(t, s % 4 === 2 ? 1 : 0.55);
    const pc = PERC[bar % 2][s];
    if (pc === 'l' || pc === 'h') conga(t, 0.9, pc === 'h');

    // 808 bass
    const bp = menu ? BASS_MENU : last ? BASS_END : ((bar + pass) % 2 ? BASS_B : BASS_A);
    for (const [bs, off, len, v] of bp) if (bs === s) bass808(t, ch.root + off, len * sd, v * (menu ? 0.85 : 1));

    // chord stabs
    const sp = menu ? STAB_MENU : ((bar + pass) % 2 ? STAB_B : STAB_A);
    for (const [ss, len, v] of sp) if (ss === s) stab(t, ch.notes, len * sd + (menu ? 0.25 : 0.06), v, menu);

    // lead motif: full phrase on pass 0; on pass 1 it lays out for two bars then answers an octave down/up
    if (!(pass === 1 && bar < 2)) {
      for (const [ls, m, len] of LEAD[bar]) if (ls === s) lead(t, m + (pass === 1 && bar < 4 ? -12 : 0), len * sd * 0.95, menu ? 0.75 : 1);
    }
  }

  function advance(until) {
    while (seq.nextTime < until) {
      if (seq.step % STEPS === 0 && seq.pending) { seq.kind = seq.pending; seq.pending = null; applyKind(seq.nextTime); }
      const sd = 15 / BPM[seq.kind];                       // one 16th
      const swing = seq.step % 2 ? SWING[seq.kind] * sd : 0;
      if (seq.nextTime + swing >= ctx.currentTime - 0.02) scheduleStep(seq.step, seq.nextTime + swing, sd);   // skip steps we're hopelessly late for (throttled tab)
      seq.nextTime += sd; seq.step++;
    }
  }
  function tick() {
    if (!seq.playing || !ctx) return;
    try { if (ctx.state === 'running') advance(ctx.currentTime + 0.16); } catch (e) { /* keep the timer alive */ }
  }

  const music = {
    start(kind = 'game') {
      kind = kind === 'menu' ? 'menu' : 'game';
      if (!ready()) { state.wantMusic = kind; return; }
      try {
        const t = ctx.currentTime;
        if (seq.playing) { if (kind !== seq.kind) seq.pending = kind; else seq.pending = null; return; }   // switch on the next bar line
        seq.kind = kind; seq.pending = null; seq.step = 0; seq.nextTime = t + timeOffset + 0.08; seq.playing = true;
        applyKind(t);
        N.mFilter.frequency.cancelScheduledValues(t); N.mFilter.frequency.setValueAtTime(kind === 'menu' ? 3400 : 14000, t);
        N.mVoice.gain.cancelScheduledValues(t); N.mVoice.gain.setValueAtTime(0.0001, t); N.mVoice.gain.exponentialRampToValueAtTime(1, t + 0.25);
        if (offline) advance(ctx.length / ctx.sampleRate);
        else { clearInterval(seq.timer); seq.timer = setInterval(tick, 25); tick(); }
      } catch (e) { /* ignore */ }
    },
    stop() {
      state.wantMusic = null;
      if (!ready() || !seq.playing) return;
      try {
        seq.playing = false; clearInterval(seq.timer); seq.timer = null;
        const t = ctx.currentTime;
        N.mVoice.gain.cancelScheduledValues(t); N.mVoice.gain.setTargetAtTime(0, t, 0.08);
      } catch (e) { /* ignore */ }
    },
    setIntensity(v) {
      state.intensity = clamp(+v || 0, 0, 1);
      if (ready()) try { applyIntensity(0.25); } catch (e) { /* ignore */ }
    },
    get playing() { return seq.playing; },
    get kind() { return seq.pending || seq.kind; },
  };

  // ---------- crowd ----------
  const crowd = {
    setLevel(v) {
      state.crowdLevel = clamp(+v || 0, 0, 1);
      if (!ready()) return;
      try { N.crowdLevel.gain.setTargetAtTime(0.3 * state.crowdLevel, ctx.currentTime + timeOffset, 0.4); } catch (e) { /* ignore */ }
    },
    // rising roar + scattered claps, lasting ~seconds
    cheer: guard((seconds = 2.5) => {
      const dur = clamp(+seconds || 2.5, 0.5, 12), t = now(), g = N.cheerEnv.gain, f = N.cheerBP.frequency;
      g.cancelScheduledValues(t); g.setTargetAtTime(0.55, t, 0.14); g.setTargetAtTime(0.4, t + 0.6, 0.5); g.setTargetAtTime(0, t + dur, 0.5);
      f.cancelScheduledValues(t); f.setTargetAtTime(1750, t, 0.2); f.setTargetAtTime(1250, t + 0.7, 0.6); f.setTargetAtTime(900, t + dur, 0.6);
      // a few "wooo" voices: band-passed noise gliding up
      for (let i = 0; i < 4; i++) { const d = rnd(0.05, Math.min(1.2, dur * 0.5)); noise(N.crowdBus, { type: 'bandpass', f0: rnd(700, 950), f1: rnd(1300, 1900), Q: 9, t: t + d, dur: rnd(0.5, 0.9), peak: 0.35, attack: 0.15 }); }
      const n = Math.round(dur * 16);
      for (let i = 0; i < n; i++) { const d = 0.15 + Math.pow(Math.random(), 0.8) * (dur + 0.3); clap(N.crowdBus, t + d, rnd(0.05, 0.14) * (1 - 0.5 * d / (dur + 0.5))); }
    }),
    // falling "ohhh": vowel-formant voices sliding down + a dip of dull noise
    groan: guard(() => {
      const t = now(), dur = 1.25;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t); env.gain.linearRampToValueAtTime(0.5, t + 0.12); env.gain.setTargetAtTime(0, t + 0.45, 0.28);
      env.connect(N.crowdBus);
      const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.Q.value = 3.5; f1.frequency.setValueAtTime(560, t); f1.frequency.exponentialRampToValueAtTime(400, t + dur);
      const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.Q.value = 4; f2.frequency.setValueAtTime(900, t); f2.frequency.exponentialRampToValueAtTime(700, t + dur);
      const f2g = ctx.createGain(); f2g.gain.value = 0.6;
      f1.connect(env); f2.connect(f2g).connect(env);
      for (let i = 0; i < 7; i++) {
        const o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'sawtooth';
        const base = rnd(105, 215), d = rnd(0, 0.07);
        o.frequency.setValueAtTime(base * 1.08, t + d); o.frequency.exponentialRampToValueAtTime(base * rnd(0.66, 0.76), t + dur);
        og.gain.value = 0.35;
        o.connect(og); og.connect(f1); og.connect(f2);
        o.start(t + d); o.stop(t + dur + 0.6);
      }
      const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
      const sg = ctx.createGain(); sg.gain.value = 1.6;
      s.connect(sg); sg.connect(f1); sg.connect(f2);
      s.start(t, Math.random()); s.stop(t + dur + 0.6);
    }),
  };

  // ---------- public ----------
  const api = {
    unlock, sfx, music, crowd,
    setMusicVolume(v) {
      state.musicVol = clamp(+v || 0, 0, 1);
      if (ready()) try { N.musicBus.gain.setTargetAtTime(0.17 * state.musicVol, ctx.currentTime, 0.03); } catch (e) { /* ignore */ }
    },
    setSfxVolume(v) {
      state.sfxVol = clamp(+v || 0, 0, 1);
      if (ready()) try {
        N.sfxBus.gain.setTargetAtTime(0.8 * state.sfxVol, ctx.currentTime, 0.03);
        N.crowdBus.gain.setTargetAtTime(0.5 * state.sfxVol, ctx.currentTime, 0.03);
      } catch (e) { /* ignore */ }
    },
    get muted() { return state.muted; },
    set muted(v) {
      state.muted = !!v;
      if (ready()) try { N.out.gain.setTargetAtTime(state.muted ? 0 : 1, ctx.currentTime, 0.02); } catch (e) { /* ignore */ }
    },
    get unlocked() { return built; },
    get context() { return ctx; },
    // test hooks (used by the offline render harness)
    _debug: { setTimeOffset(s) { timeOffset = +s || 0; }, bpm: BPM },
  };
  return api;
}
