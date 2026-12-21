// UHS Street 3D: 2D overlay (score bug, banners, play call, title, game over).
// Everything is drawn on the 1024x576 logical overlay canvas; the 3D venue shows
// through wherever we leave pixels clear.
//
//   import { createUI } from './ui.js';
//   const UI = createUI({ ctx, G, TEAMS, OFF_PLAYS, DEF_PLAYS, W, H, FONT, FONT2,
//                         GOAL_X, EZ, FIELD_LEN, MID_Y, ord });
//   UI.drawHUD(); UI.drawBanner(); UI.drawPlayCall(); UI.drawPresnapHint();
//   UI.drawTitle(); UI.drawGameOver(); UI.drawLoading(0..1); UI.drawPaused();

export function createUI(env) {
  const { ctx, G, TEAMS, OFF_PLAYS, DEF_PLAYS, W, H, FONT, FONT2, GOAL_X, EZ, FIELD_LEN, MID_Y, ord } = env;

  // ---------- palette ----------
  const INK = '#0b0c12', GOLD = '#ffd23f', HOT = '#ff3b2f', OFFWHITE = '#f4f1ea';
  const ITAL = 'italic 800 ';            // Barlow Condensed italic 800 (falls back to bold)

  // ---------- small helpers ----------
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, p) => a + (b - a) * p;
  const easeOut = p => 1 - Math.pow(1 - clamp(p, 0, 1), 3);
  const easeIn = p => Math.pow(clamp(p, 0, 1), 3);
  const easeBack = p => { p = clamp(p, 0, 1); const c = 2.2; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); };

  function rgb(hex) {
    let h = String(hex).replace('#', '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    const n = parseInt(h, 16) || 0;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const rgba = (hex, a) => { const [r, g, b] = rgb(hex); return `rgba(${r},${g},${b},${a})`; };
  function shade(hex, amt) {        // amt -1..1 (negative darkens)
    const c = rgb(hex).map(v => Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt));
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  }
  const lum = hex => { const [r, g, b] = rgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
  const onColor = hex => lum(hex) > 0.6 ? INK : '#ffffff';

  // Parallelogram that stays inside x..x+w; positive sk leans right (/).
  function para(x, y, w, h, sk = 12) {
    ctx.beginPath();
    ctx.moveTo(x + sk, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w - sk, y + h); ctx.lineTo(x, y + h);
    ctx.closePath();
  }
  function fillPara(x, y, w, h, sk, fill) { para(x, y, w, h, sk); ctx.fillStyle = fill; ctx.fill(); }
  function spacing(px, c = ctx) { if ('letterSpacing' in c) c.letterSpacing = px + 'px'; }

  // Heavy outlined text with optional extruded depth.
  function bigText(str, x, y, o = {}) {
    ctx.save();
    ctx.font = o.font; ctx.textAlign = o.align || 'center'; ctx.textBaseline = 'middle';
    spacing(o.spacing || 0);
    ctx.lineJoin = 'round';
    const depth = o.depth || 0, dx = o.dx ?? 1, dy = o.dy ?? 1;
    for (let i = depth; i >= 1; i--) {
      ctx.fillStyle = o.depthColor || INK; ctx.strokeStyle = o.depthColor || INK;
      if (o.lw) { ctx.lineWidth = o.lw; ctx.strokeText(str, x + i * dx, y + i * dy); }
      ctx.fillText(str, x + i * dx, y + i * dy);
    }
    if (o.lw) { ctx.strokeStyle = o.stroke || INK; ctx.lineWidth = o.lw; ctx.strokeText(str, x, y); }
    ctx.fillStyle = o.fill || '#fff'; ctx.fillText(str, x, y);
    ctx.restore();
  }

  function text(str, x, y, font, fill, align = 'left', sp = 0) {
    ctx.font = font; ctx.fillStyle = fill; ctx.textAlign = align; ctx.textBaseline = 'middle';
    spacing(sp); ctx.fillText(str, x, y); spacing(0);
  }
  function measure(str, font, sp = 0) { ctx.font = font; spacing(sp); const w = ctx.measureText(str).width; spacing(0); return w; }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  const ARROWS = ['\u2190', '\u2191', '\u2193', '\u2192'];
  const capW = (label, h) => ARROWS.includes(label) ? h : Math.max(h, measure(label, `${Math.round(h * 0.55)}px ${FONT}`) + 14);
  // Keycap: returns width used.
  function keycap(label, x, y, h = 22, hot = false) {
    const f = `${Math.round(h * 0.55)}px ${FONT}`, w = capW(label, h);
    ctx.fillStyle = 'rgba(0,0,0,.55)'; roundRect(x + 1, y + 3, w, h, 5); ctx.fill();
    ctx.fillStyle = hot ? GOLD : OFFWHITE; roundRect(x, y, w, h, 5); ctx.fill();
    ctx.fillStyle = hot ? shade(GOLD, -0.25) : '#c9c4b8'; ctx.fillRect(x + 3, y + h - 4, w - 6, 2);
    const ai = ARROWS.indexOf(label);
    if (ai >= 0) {                     // draw arrow glyphs (not in the display fonts)
      ctx.save(); ctx.translate(x + w / 2, y + h / 2 - 1); ctx.rotate([Math.PI, -Math.PI / 2, Math.PI / 2, 0][ai]);
      const s = h * 0.22; ctx.fillStyle = INK;
      ctx.beginPath(); ctx.moveTo(s * 1.3, 0); ctx.lineTo(-s * 0.2, -s * 1.1); ctx.lineTo(-s * 0.2, -s * 0.4); ctx.lineTo(-s * 1.2, -s * 0.4);
      ctx.lineTo(-s * 1.2, s * 0.4); ctx.lineTo(-s * 0.2, s * 0.4); ctx.lineTo(-s * 0.2, s * 1.1); ctx.closePath(); ctx.fill();
      ctx.restore();
    } else text(label, x + w / 2, y + h / 2, f, INK, 'center');
    return w;
  }
  // Row of key groups centred at cx. groups = [[['1','2'], 'THROW', hot?], ...]
  function hintRow(groups, cx, y, h = 22, labelColor = '#fff') {
    const lf = `${ITAL}${Math.round(h * 0.8)}px ${FONT2}`;
    const parts = groups.map(([ks, label, hot]) => {
      let w = 0; for (const k of ks) w += capW(k, h) + 4;
      return { ks, label, hot, w: w + 4 + measure(label, lf, 0.5) };
    });
    const gap = 24, total = parts.reduce((s, p) => s + p.w, 0) + gap * (parts.length - 1);
    let x = cx - total / 2;
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.8)';
    for (const p of parts) {
      for (const k of p.ks) x += keycap(k, x, y, h, p.hot) + 4;
      ctx.shadowBlur = 4; text(p.label, x + 4, y + h / 2 + 1, lf, labelColor, 'left', 0.5); ctx.shadowBlur = 0;
      x += 4 + measure(p.label, lf, 0.5) + gap;
    }
    ctx.restore();
    return total;
  }

  function football(x, y, s = 1, rot = -0.5) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
    ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.beginPath(); ctx.ellipse(1, 1.5, 9, 5.5, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#8a4a20'; ctx.beginPath(); ctx.ellipse(0, 0, 9, 5.5, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.moveTo(-3.5, 0); ctx.lineTo(3.5, 0); ctx.stroke();
    for (let i = -2; i <= 2; i += 2) { ctx.beginPath(); ctx.moveTo(i, -1.6); ctx.lineTo(i, 1.6); ctx.stroke(); }
    ctx.restore();
  }

  // Procedural flame tongues rising from the line (x..x+w, y).
  function flames(x, y, w, h, t, alpha = 1) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha;
    const n = Math.max(4, Math.round(w / 11));
    for (let layer = 0; layer < 2; layer++) {
      for (let i = 0; i < n; i++) {
        const fx = x + (i + 0.5) * (w / n) + Math.sin(t * 7 + i * 2.3) * 2;
        const fh = h * (layer ? 0.55 : 1) * (0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * (11 + i % 3) + i * 1.9)));
        const fw = (w / n) * (layer ? 0.7 : 1.15);
        const lean = Math.sin(t * 5 + i) * fw * 0.5;
        const g = ctx.createLinearGradient(0, y, 0, y - fh);
        if (layer) { g.addColorStop(0, 'rgba(255,255,210,.95)'); g.addColorStop(0.6, 'rgba(255,220,80,.6)'); g.addColorStop(1, 'rgba(255,200,0,0)'); }
        else { g.addColorStop(0, 'rgba(255,150,20,.95)'); g.addColorStop(0.5, 'rgba(255,60,10,.7)'); g.addColorStop(1, 'rgba(200,0,0,0)'); }
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(fx - fw / 2, y);
        ctx.quadraticCurveTo(fx - fw * 0.45 + lean * 0.3, y - fh * 0.55, fx + lean, y - fh);
        ctx.quadraticCurveTo(fx + fw * 0.45 + lean * 0.3, y - fh * 0.55, fx + fw / 2, y);
        ctx.closePath(); ctx.fill();
      }
    }
    ctx.restore();
  }

  function stripes(x, y, w, h, color, gap = 8, off = 0) {
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.strokeStyle = color; ctx.lineWidth = gap * 0.4;
    const o = ((off % gap) + gap) % gap;
    for (let i = -h - gap + o; i < w + h; i += gap) { ctx.beginPath(); ctx.moveTo(x + i, y + h); ctx.lineTo(x + i + h, y); ctx.stroke(); }
    ctx.restore();
  }

  const clockStr = () => {
    if (G.suddenDeath) return 'OT';
    const c = Math.max(0, G.clock), mm = Math.floor(c / 60), ss = Math.floor(c % 60);
    return `${mm}:${String(ss).padStart(2, '0')}`;
  };
  const downStr = () => {
    const toGo = G.fdX >= GOAL_X ? 'GOAL' : Math.max(1, Math.round(G.fdX - G.los));
    return `${ord(G.down).toUpperCase()} & ${toGo}`;
  };
  const spotStr = () => {
    const onYd = Math.round(G.los < FIELD_LEN / 2 ? G.los - EZ : GOAL_X - G.los);
    return (G.los < FIELD_LEN / 2 ? 'OWN ' : 'OPP ') + onYd;
  };

  // offscreen canvas for the banner text (so the shine can be clipped to glyphs)
  let off = null, offCtx = null;
  const OFF_S = 2, OFF_H = 260;
  function getOff() {
    if (!off) {
      off = document.createElement('canvas'); off.width = W * OFF_S; off.height = OFF_H * OFF_S;
      offCtx = off.getContext('2d');
    }
    return offCtx;
  }

  // =====================================================================
  //  SCORE BUG (top centre)
  // =====================================================================
  const BUG = { y: 8, h: 44, slab: 206, mid: 116, sk: 14 };

  function hypeBar(t, x, y, w, left) {
    const h = 9, sk = 6, hype = clamp(G.hype[t] || 0, 0, 100), fire = G.fire[t] > 0, full = hype >= 100;
    if (fire) flames(x, y + 2, w, 26, G.t + t * 3, 0.9);
    fillPara(x - 1, y - 1, w + 2, h + 2, sk, 'rgba(0,0,0,.75)');
    ctx.save(); para(x, y, w, h, sk); ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(x, y, w, h);
    const p = fire ? 1 : hype / 100, fw = w * p;
    const fx = left ? x : x + w - fw;
    const g = ctx.createLinearGradient(left ? x : x + w, 0, left ? x + w : x, 0);
    if (fire) { g.addColorStop(0, '#ff2a00'); g.addColorStop(0.5, '#ff8a00'); g.addColorStop(1, '#ffe14a'); }
    else { g.addColorStop(0, '#ff9d00'); g.addColorStop(1, GOLD); }
    ctx.fillStyle = g; ctx.fillRect(fx, y, fw, h);
    if (full && !fire) {
      const pulse = 0.5 + 0.5 * Math.sin(G.t * 10);
      ctx.fillStyle = `rgba(255,255,255,${0.15 + 0.5 * pulse})`; ctx.fillRect(x, y, w, h);
    }
    if (fire) stripes(x, y, w, h, 'rgba(255,255,255,.25)', 9, (left ? 1 : -1) * G.t * 40);
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(fx, y, fw, 2);
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    for (let i = 1; i < 10; i++) ctx.fillRect(x + (w * i) / 10, y, 1.5, h);
    ctx.restore();
    if (full && !fire) {
      ctx.save(); ctx.shadowColor = GOLD; ctx.shadowBlur = 10 + 6 * Math.sin(G.t * 10);
      para(x, y, w, h, sk); ctx.strokeStyle = GOLD; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
    }
    let label = 'HYPE', col = 'rgba(255,255,255,.8)';
    if (fire) { label = `ON FIRE  x${G.fire[t]}`; col = '#ffb347'; }
    else if (full) { label = t === G.user ? 'HYPE MAXED · PRESS X' : 'HYPE MAXED'; col = Math.sin(G.t * 10) > 0 ? GOLD : '#fff'; }
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.95)'; ctx.shadowBlur = 4;
    text(label, left ? x + 2 : x + w - 2, y + h + 8, `${ITAL}12px ${FONT2}`, col, left ? 'left' : 'right', 1);
    ctx.restore();
  }

  function teamSlab(t, x, left) {
    const team = TEAMS[t], { y, h, slab, sk } = BUG;
    const c = team.color, fire = G.fire[t] > 0;
    ctx.save();
    fillPara(x + 3, y + 4, slab, h, sk, 'rgba(0,0,0,.45)');
    para(x, y, slab, h, sk);
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, shade(c, 0.12)); g.addColorStop(1, shade(c, -0.18));
    ctx.fillStyle = g; ctx.fill();
    ctx.save(); ctx.clip();
    stripes(x, y, slab, h, 'rgba(255,255,255,.06)', 7);
    ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(x, y, slab, 2);
    if (fire) {
      const fg = ctx.createLinearGradient(0, y + h, 0, y);
      fg.addColorStop(0, `rgba(255,90,0,${0.45 + 0.15 * Math.sin(G.t * 9)})`); fg.addColorStop(1, 'rgba(255,90,0,0)');
      ctx.fillStyle = fg; ctx.fillRect(x, y, slab, h);
    }
    const sbw = 62, sbx = left ? x + slab - sbw : x;
    ctx.fillStyle = 'rgba(8,9,14,.88)'; ctx.fillRect(sbx, y, sbw, h);
    ctx.fillStyle = c; ctx.fillRect(left ? sbx : sbx + sbw - 3, y, 3, h);
    ctx.restore();
    bigText(String(G.score[t]), sbx + sbw / 2 + (left ? -2 : 2), y + h / 2 + 2, { font: `30px ${FONT}`, fill: '#fff', depth: 2, depthColor: 'rgba(0,0,0,.6)' });
    const tc = onColor(c);
    const ax = left ? x + sk + 12 : x + slab - sk - 12;
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowOffsetY = 2;
    let fs = 22; while (fs > 14 && measure(team.short.toUpperCase(), `${fs}px ${FONT}`) > slab - sbw - sk - 46) fs--;
    text(team.short.toUpperCase(), ax, y + 17, `${fs}px ${FONT}`, tc, left ? 'left' : 'right');
    ctx.restore();
    const tag = G.user === t ? 'YOU' : 'CPU';
    const tagF = `${ITAL}12px ${FONT2}`, tw = measure(tag, tagF, 1.5) + 12;
    const tx = left ? ax - 4 : ax - tw + 4;
    fillPara(tx, y + 30, tw, 12, 4, G.user === t ? '#fff' : 'rgba(0,0,0,.45)');
    text(tag, tx + tw / 2, y + 36.5, tagF, G.user === t ? INK : '#fff', 'center', 1.5);
    if (G.offense === t) {
      const bx = left ? sbx - 16 : sbx + sbw + 16;
      football(bx, y + h / 2 + Math.sin(G.t * 4) * 1.5, 1.05, left ? -0.5 : 0.5);
    }
    ctx.restore();
  }

  function drawHUD() {
    if (G.screen === 'title' || G.screen === 'gameover') return;
    const { y, h, slab, mid, sk } = BUG;
    const cx = W / 2, lx = cx - mid / 2 - slab + sk / 2, rx = cx + mid / 2 - sk / 2;
    ctx.save();
    teamSlab(0, lx, true);
    teamSlab(1, rx, false);
    const mx = cx - mid / 2;
    fillPara(mx + 3, y + 4, mid, h, sk, 'rgba(0,0,0,.45)');
    para(mx, y, mid, h, sk);
    const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#22252f'); g.addColorStop(1, INK);
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 1; ctx.stroke();
    const ot = G.suddenDeath, low = !ot && G.clock < 30;
    const cc = ot ? (Math.sin(G.t * 6) > 0 ? HOT : '#fff') : low ? (Math.sin(G.t * 8) > 0 ? '#ff6b5e' : '#fff') : '#fff';
    text(clockStr(), cx, y + 19, `24px ${FONT}`, cc, 'center');
    text(ot ? 'SUDDEN DEATH' : 'GAME CLOCK', cx, y + 36, `${ITAL}11px ${FONT2}`, ot ? HOT : 'rgba(255,255,255,.5)', 'center', 2);

    // down & distance tag
    const dF = `15px ${FONT}`, sF = `${ITAL}15px ${FONT2}`;
    const ds = downStr(), ss = spotStr();
    const dw = measure(ds, dF), sw = measure(ss, sF, 1);
    const tw = dw + sw + 44, tx = cx - tw / 2, ty = y + h + 4, th = 22;
    fillPara(tx + 2, ty + 3, tw, th, 8, 'rgba(0,0,0,.45)');
    fillPara(tx, ty, tw, th, 8, GOLD);
    fillPara(tx + dw + 24, ty, sw + 20, th, 8, INK);
    text(ds, tx + 14, ty + th / 2 + 1, dF, INK, 'left');
    text(ss, tx + dw + 34, ty + th / 2 + 1, sF, '#fff', 'left', 1);

    const hb = 10;
    hypeBar(0, lx + 6, y + h + 6, (tx - hb) - (lx + 6), true);
    hypeBar(1, tx + tw + hb, y + h + 6, (rx + slab - 6) - (tx + tw + hb), false);
    ctx.restore();
  }

  // =====================================================================
  //  BANNER (slam-in)
  // =====================================================================
  function drawBanner() {
    const b = G.banner; if (!b || !b.text) return;
    const t = b.t, cy = 170;
    const col = b.color || GOLD;
    const slabCol = lum(col) > 0.9 ? '#e9e6df' : col;
    const txtCol = lum(slabCol) > 0.6 ? INK : '#fff';
    const accent = slabCol === GOLD || slabCol === '#e9e6df' ? INK : GOLD;
    const OUT = 1.8, END = 2.2;
    const outP = easeIn((t - OUT) / (END - OUT));

    const fsize = b.text.length > 12 ? 52 : 66;
    const tf = `${fsize}px ${FONT}`;
    const tw = measure(b.text, tf, 1);
    const bandW = Math.min(W + 40, tw + 200), bandH = fsize + 34;

    ctx.save();
    ctx.globalAlpha = 1 - outP;

    // speed streaks
    if (t < 0.6) {
      const sp = clamp(t / 0.6, 0, 1);
      ctx.save(); ctx.globalAlpha *= (1 - sp) * 0.85;
      for (let i = 0; i < 10; i++) {
        const yy = cy - 64 + i * 14 + Math.sin(i * 7.1) * 5;
        const len = 120 + (i * 53) % 180;
        const xx = lerp(-300, W + 200, easeOut(sp + (i % 3) * 0.05)) - len;
        ctx.fillStyle = i % 2 ? rgba(slabCol, 0.85) : 'rgba(255,255,255,.75)';
        ctx.fillRect(xx, yy, len, 2 + (i % 3));
      }
      ctx.restore();
    }

    // team-colour band: sweeps in from the left with overshoot, exits right
    const bx0 = (W - bandW) / 2;
    const bx = lerp(-bandW - 80, bx0, easeBack(t / 0.26)) + outP * (W + 100);
    ctx.save();
    ctx.translate(0, cy); ctx.rotate(-0.035); ctx.translate(0, -cy);
    fillPara(bx + 8, cy - bandH / 2 + 10, bandW, bandH, 34, 'rgba(0,0,0,.55)');
    fillPara(bx - 18, cy - bandH / 2 - 7, bandW + 36, 6, 4, INK);
    fillPara(bx + 18, cy + bandH / 2 + 1, bandW - 10, 7, 4, accent);
    para(bx, cy - bandH / 2, bandW, bandH, 34);
    const bg = ctx.createLinearGradient(0, cy - bandH / 2, 0, cy + bandH / 2);
    bg.addColorStop(0, shade(slabCol, 0.15)); bg.addColorStop(1, shade(slabCol, -0.22));
    ctx.fillStyle = bg; ctx.fill();
    ctx.save(); ctx.clip();
    stripes(bx, cy - bandH / 2, bandW, bandH, 'rgba(255,255,255,.08)', 10, t * 60);
    ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(bx, cy - bandH / 2, bandW, 3);
    if (t < 0.32) { ctx.fillStyle = `rgba(255,255,255,${0.75 * (1 - t / 0.32)})`; ctx.fillRect(bx, cy - bandH / 2, bandW, bandH); }
    ctx.restore();
    ctx.restore();

    // text: rendered offscreen with extrusion + shine, then slammed in
    const o = getOff();
    o.setTransform(1, 0, 0, 1, 0, 0); o.clearRect(0, 0, off.width, off.height);
    o.setTransform(OFF_S, 0, 0, OFF_S, 0, 0);
    const ox = W / 2, oy = OFF_H / 2;
    o.font = tf; o.textAlign = 'center'; o.textBaseline = 'middle'; o.lineJoin = 'round';
    spacing(1, o);
    for (let i = 6; i >= 1; i--) { o.fillStyle = INK; o.strokeStyle = INK; o.lineWidth = 9; o.strokeText(b.text, ox + i * 0.9, oy + i * 1.1); }
    o.strokeStyle = txtCol === INK ? '#fff' : INK; o.lineWidth = txtCol === INK ? 7 : 9; o.strokeText(b.text, ox, oy);
    o.fillStyle = txtCol; o.fillText(b.text, ox, oy);
    const shP = (t - 0.34) / 0.45;
    if (shP > 0 && shP < 1) {
      o.save(); o.globalCompositeOperation = 'source-atop';
      const sx = lerp(ox - tw / 2 - 120, ox + tw / 2 + 120, shP);
      o.translate(sx, oy); o.transform(1, 0, -0.5, 1, 0, 0);
      const sg = o.createLinearGradient(-40, 0, 40, 0);
      sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, txtCol === INK ? 'rgba(255,255,255,.75)' : 'rgba(255,255,255,.95)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
      o.fillStyle = sg; o.fillRect(-40, -90, 80, 180);
      o.restore();
    }
    spacing(0, o);

    let sc = 1;
    if (t < 0.14) sc = lerp(2.6, 0.9, easeIn(t / 0.14));
    else if (t < 0.3) sc = lerp(0.9, 1, easeOut((t - 0.14) / 0.16));
    const skew = t < 0.14 ? -0.35 * (1 - t / 0.14) : outP * 0.5;
    ctx.save();
    ctx.globalAlpha = (1 - outP) * clamp(t / 0.06, 0, 1);
    ctx.translate(W / 2 + outP * 260, cy);
    ctx.rotate(-0.035); ctx.scale(sc, sc); ctx.transform(1, 0, skew, 1, 0, 0);
    ctx.drawImage(off, 0, 0, off.width, off.height, -W / 2, -oy, W, OFF_H);
    ctx.restore();

    // sub line: black tag sliding in from the right
    if (b.sub) {
      const sp = easeBack((t - 0.16) / 0.3);
      if (t > 0.16) {
        const sf = `${ITAL}22px ${FONT2}`, sub = b.sub.toUpperCase();
        const sw = measure(sub, sf, 1.5) + 54;
        const sx = lerp(W + 40, W / 2 - sw / 2 + 40, sp) - outP * 300;
        const sy = cy + bandH / 2 + 14;
        ctx.save(); ctx.translate(0, sy); ctx.rotate(-0.035); ctx.translate(0, -sy);
        fillPara(sx + 4, sy + 4, sw, 30, 12, 'rgba(0,0,0,.4)');
        fillPara(sx, sy, sw, 30, 12, INK);
        fillPara(sx, sy, 12, 30, 6, slabCol === '#e9e6df' ? GOLD : slabCol);
        text(sub, sx + sw / 2 + 4, sy + 16, sf, '#fff', 'center', 1.5);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  // =====================================================================
  //  PLAY DIAGRAMS (forward = up, WR1 on the left like the in-game camera)
  // =====================================================================
  const OFF_POS = { QB: [-4, MID_Y], WR1: [-0.8, 5], WR2: [-0.8, 31], RB: [-6.5, MID_Y + 2.5], C: [-0.9, MID_Y] };
  const DEF_POS = { DL: [1.1, MID_Y], LB: [5.5, MID_Y - 1.5], CB1: [3.5, 5.5], CB2: [3.5, 30.5], S: [12, MID_Y] };
  const ROUTE_COL = { WR1: GOLD, WR2: '#4fe3ff', RB: '#ff6bd6' };
  const ROUTE_KEY = { WR1: '1', WR2: '2', RB: '3' };

  function diagramFrame(ax, ay, aw, ah, fMin, fMax) {
    const sx = aw / 38;
    const sy = Math.min(sx * 1.15, ah / (fMax - fMin));
    const used = (fMax - fMin) * sy;
    const top = ay + (ah - used) / 2;
    const P = (f, s) => [ax + (s + 1) * sx, top + (fMax - f) * sy];
    ctx.save();
    roundRect(ax, ay, aw, ah, 6); ctx.clip();
    const g = ctx.createLinearGradient(0, ay, 0, ay + ah);
    g.addColorStop(0, '#2b2f38'); g.addColorStop(1, '#1b1e25');
    ctx.fillStyle = g; ctx.fillRect(ax, ay, aw, ah);
    ctx.strokeStyle = 'rgba(255,255,255,.08)'; ctx.lineWidth = 1;
    for (let f = Math.ceil(fMin / 5) * 5; f <= fMax; f += 5) {
      const [, yy] = P(f, 0); ctx.beginPath(); ctx.moveTo(ax, yy); ctx.lineTo(ax + aw, yy); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,.13)';
    for (let f = Math.ceil(fMin); f <= fMax; f += 1) {
      const [x1, yy] = P(f, 12), [x2] = P(f, 24);
      ctx.fillRect(x1 - 2, yy, 4, 1); ctx.fillRect(x2 - 2, yy, 4, 1);
    }
    ctx.fillStyle = 'rgba(255,255,255,.25)';
    ctx.fillRect(P(0, 0)[0] - 1, ay, 2, ah); ctx.fillRect(P(0, 36)[0] - 1, ay, 2, ah);
    const [, ly] = P(0, 0);
    ctx.fillStyle = 'rgba(80,160,255,.8)'; ctx.fillRect(ax, ly - 1, aw, 2);
    ctx.restore();
    return P;
  }

  function arrowPath(pts, color, w = 2.4, stop = false, dash = null) {
    ctx.save();
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = w; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (dash) ctx.setLineDash(dash);
    ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 3;
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke(); ctx.setLineDash([]);
    const a = pts[pts.length - 1], p = pts[pts.length - 2] || pts[0];
    const ang = Math.atan2(a[1] - p[1], a[0] - p[0]);
    if (stop) {           // "sit down" T-bar
      const px = Math.cos(ang + Math.PI / 2) * 6, py = Math.sin(ang + Math.PI / 2) * 6;
      ctx.beginPath(); ctx.moveTo(a[0] + px, a[1] + py); ctx.lineTo(a[0] - px, a[1] - py);
      ctx.lineWidth = w + 0.6; ctx.stroke();
    } else {
      const s = 5 + w;
      ctx.beginPath(); ctx.moveTo(a[0] + Math.cos(ang) * 2, a[1] + Math.sin(ang) * 2);
      ctx.lineTo(a[0] - Math.cos(ang - 0.5) * s, a[1] - Math.sin(ang - 0.5) * s);
      ctx.lineTo(a[0] - Math.cos(ang + 0.5) * s, a[1] - Math.sin(ang + 0.5) * s);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  function oMark(x, y, r, fill, stroke = INK) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 1.6; ctx.strokeStyle = stroke; ctx.stroke();
  }
  function xMark(x, y, r, color) {
    ctx.save(); ctx.lineCap = 'round';
    for (const [c, lw] of [['rgba(0,0,0,.75)', 5], [color, 2.6]]) {
      ctx.strokeStyle = c; ctx.lineWidth = lw;
      ctx.beginPath(); ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r); ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r); ctx.stroke();
    }
    ctx.restore();
  }
  function keyDot(x, y, k, col) { oMark(x, y, 7, col); text(k, x, y + 0.5, `9px ${FONT}`, INK, 'center'); }

  function drawOffDiagram(play, ax, ay, aw, ah) {
    let fMax = 12;
    for (const role of ['WR1', 'WR2', 'RB']) for (const p of play.routes[role]) fMax = Math.max(fMax, p[0] + OFF_POS[role][0] + 3);
    const P = diagramFrame(ax, ay, aw, ah, -9, fMax);
    const run = play.type === 'run';
    const qb = P(...OFF_POS.QB), rb0 = P(...OFF_POS.RB);
    if (run) arrowPath([qb, [lerp(qb[0], rb0[0], 0.6), lerp(qb[1], rb0[1], 0.6)]], 'rgba(255,255,255,.6)', 1.6, true, [3, 3]);
    else arrowPath([qb, P(OFF_POS.QB[0] - 3, OFF_POS.QB[1])], 'rgba(255,255,255,.55)', 1.6, true, [3, 3]);
    for (const role of ['WR1', 'WR2', 'RB']) {
      const [f0, s0] = OFF_POS[role], pts = [P(f0, s0)];
      const route = play.routes[role];
      for (const [df, ds] of route) pts.push(P(f0 + df, clamp(s0 + ds, 0.5, 35.5)));
      const last = route[route.length - 1];
      if (run && role === 'RB') {          // ball carrier: thick hot arrow through the hole
        const end = pts[pts.length - 1];
        pts.push([end[0], P(fMax - 1.5, 0)[1]]);
        arrowPath(pts, '#ff8a1f', 4.2, false);
      } else {
        arrowPath(pts, run ? 'rgba(255,255,255,.55)' : ROUTE_COL[role], run ? 1.8 : 2.4, last[2] === 'stop');
      }
    }
    const c = P(...OFF_POS.C);
    ctx.fillStyle = OFFWHITE; ctx.strokeStyle = INK; ctx.lineWidth = 1.6;
    ctx.fillRect(c[0] - 5.5, c[1] - 5.5, 11, 11); ctx.strokeRect(c[0] - 5.5, c[1] - 5.5, 11, 11);
    oMark(qb[0], qb[1], 6, OFFWHITE);
    for (const role of ['WR1', 'WR2', 'RB']) {
      const p = P(...OFF_POS[role]);
      if (run) {
        if (role === 'RB') { oMark(p[0], p[1], 7.5, '#ff8a1f'); football(p[0], p[1], 0.45, -0.4); }
        else oMark(p[0], p[1], 6, OFFWHITE);
      } else keyDot(p[0], p[1], ROUTE_KEY[role], ROUTE_COL[role]);
    }
  }

  function drawDefDiagram(play, ax, ay, aw, ah, defColor) {
    const fMax = 19;
    const P = diagramFrame(ax, ay, aw, ah, -8, fMax);
    const type = play.type;
    const O = {}; for (const r in OFF_POS) O[r] = P(...OFF_POS[r]);
    const D = {}; for (const r in DEF_POS) D[r] = P(...DEF_POS[r]);
    const red = '#ff4a3d', man = 'rgba(255,255,255,.8)';
    if (type === 'zone') {
      const zones = [['CB1', 9, 8, 7, 5.5], ['CB2', 9, 28, 7, 5.5], ['LB', 6, MID_Y, 6, 4.5], ['S', 15.5, MID_Y, 15, 3.5]];
      for (const [r, f, s, rs, rf] of zones) {
        const [zx, zy] = P(f, s), rx = rs * (aw / 38), ry = rf * (aw / 38) * 0.9;
        ctx.save();
        ctx.fillStyle = rgba(defColor, 0.3); ctx.strokeStyle = rgba(defColor, 0.95); ctx.lineWidth = 1.4; ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.ellipse(zx, zy, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.restore();
        if (r !== 'S') arrowPath([D[r], [lerp(D[r][0], zx, 0.85), lerp(D[r][1], zy, 0.85)]], '#fff', 1.6);
      }
      arrowPath([D.S, P(16, MID_Y)], '#fff', 1.6);
      arrowPath([D.DL, [O.QB[0], O.QB[1] - 6]], red, 2);
    } else {
      const pairs = type === 'blitz' ? [['CB1', 'WR1'], ['CB2', 'WR2'], ['S', 'RB']] : [['CB1', 'WR1'], ['CB2', 'WR2'], ['LB', 'RB']];
      for (const [d, o] of pairs) arrowPath([D[d], O[o]], man, 1.6, false, [4, 3]);
      if (type === 'blitz') {
        arrowPath([D.LB, [O.QB[0] - 3, O.QB[1] - 5]], red, 3.6);
        arrowPath([D.DL, [O.QB[0] + 3, O.QB[1] - 5]], red, 3.6);
      } else {
        arrowPath([D.S, P(18, MID_Y)], '#fff', 1.8);
        arrowPath([D.DL, [O.QB[0], O.QB[1] - 6]], red, 2);
      }
    }
    ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 1.5;
    for (const r of ['QB', 'WR1', 'WR2', 'RB']) { ctx.beginPath(); ctx.arc(O[r][0], O[r][1], 5, 0, 7); ctx.stroke(); }
    ctx.strokeRect(O.C[0] - 4.5, O.C[1] - 4.5, 9, 9);
    for (const r in D) xMark(D[r][0], D[r][1], 5, type === 'blitz' && (r === 'LB' || r === 'DL') ? red : defColor);
  }

  // =====================================================================
  //  PLAY CALL
  // =====================================================================
  function wrap(str, font, maxW) {
    ctx.font = font; const words = str.split(' '), lines = []; let cur = '';
    for (const w of words) {
      const test = cur ? cur + ' ' + w : w;
      if (ctx.measureText(test).width > maxW && cur) { lines.push(cur); cur = w; } else cur = test;
    }
    if (cur) lines.push(cur);
    return lines;
  }

  function drawPlayCall() {
    const userOff = G.offense === G.user;
    const list = userOff ? OFF_PLAYS : DEF_PLAYS;
    const me = TEAMS[G.user], them = TEAMS[1 - G.user];
    const n = list.length;

    // floor shade so the cards read; the venue stays visible above
    const fade = ctx.createLinearGradient(0, 170, 0, H);
    fade.addColorStop(0, 'rgba(6,7,11,0)'); fade.addColorStop(0.35, 'rgba(6,7,11,.72)'); fade.addColorStop(1, 'rgba(6,7,11,.94)');
    ctx.fillStyle = fade; ctx.fillRect(0, 170, W, H - 170);

    const cardW = n >= 4 ? 228 : 270, gap = n >= 4 ? 14 : 22, cardH = 246;
    const total = n * cardW + (n - 1) * gap, x0 = (W - total) / 2, cy = 288;

    // header
    const hx = x0 - 6, hy = 236;
    const head = userOff ? 'CALL YOUR PLAY' : 'CALL YOUR DEFENSE';
    const hf = `28px ${FONT}`, hw = measure(head, hf) + 46;
    fillPara(hx + 4, hy + 5, hw, 40, 16, 'rgba(0,0,0,.5)');
    fillPara(hx, hy, hw, 40, 16, GOLD);
    fillPara(hx, hy, 12, 40, 8, me.color);
    text(head, hx + 26, hy + 21, hf, INK, 'left');
    const ballTeam = TEAMS[G.offense];
    const sub = userOff ? 'YOUR BALL' : `${ballTeam.name.toUpperCase()} BALL`;
    const subF = `${ITAL}18px ${FONT2}`, sub2 = `${downStr()}  ·  ${spotStr()}`;
    const s1w = measure(sub, subF, 1.5) + 34, s2w = measure(sub2, subF, 1.5) + 34;
    fillPara(hx + hw - 6, hy + 10, s1w, 26, 10, INK);
    text(sub, hx + hw + 12, hy + 24, subF, '#fff', 'left', 1.5);
    fillPara(hx + hw + s1w - 12, hy + 10, s2w, 26, 10, ballTeam.color);
    text(sub2, hx + hw + s1w + 6, hy + 24, subF, onColor(ballTeam.color), 'left', 1.5);
    void them;

    list.forEach((pl, i) => {
      const sel = i === G.menuSel;
      const lift = sel ? 10 + Math.sin(G.t * 4) * 1.5 : 0;
      const x = x0 + i * (cardW + gap), y = cy - lift;
      ctx.save();
      if (sel) { ctx.shadowColor = rgba(GOLD, 0.55); ctx.shadowBlur = 22; }
      fillPara(x + 5, y + 7, cardW, cardH, 14, 'rgba(0,0,0,.55)');
      ctx.shadowBlur = 0;
      para(x, y, cardW, cardH, 14);
      const g = ctx.createLinearGradient(0, y, 0, y + cardH);
      g.addColorStop(0, sel ? '#2a2c36' : '#1d1f27'); g.addColorStop(1, sel ? '#14151c' : '#101117');
      ctx.fillStyle = g; ctx.fill();
      ctx.save(); ctx.clip();
      ctx.fillStyle = sel ? me.color : 'rgba(255,255,255,.08)'; ctx.fillRect(x, y, cardW, 44);
      if (sel) stripes(x, y, cardW, 44, 'rgba(255,255,255,.12)', 8, G.t * 20);
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(x, y + 44, cardW, 2);
      ctx.restore();
      para(x, y, cardW, cardH, 14);
      ctx.strokeStyle = sel ? GOLD : 'rgba(255,255,255,.14)'; ctx.lineWidth = sel ? 3 : 1.5; ctx.stroke();

      const nb = 34;
      fillPara(x + 10, y + 5, nb, nb, 6, sel ? GOLD : INK);
      text(String(i + 1), x + 10 + nb / 2, y + 5 + nb / 2 + 1, `20px ${FONT}`, sel ? INK : GOLD, 'center');
      const chip = pl.type.toUpperCase();
      const chipCol = { pass: '#4fe3ff', run: '#ff8a1f', man: '#ffffff', blitz: '#ff4a3d', zone: '#7dff8a' }[pl.type] || '#fff';
      const cf = `${ITAL}12px ${FONT2}`, cw = measure(chip, cf, 1.5) + 16;
      let fs = 18; while (fs > 12 && measure(pl.name, `${fs}px ${FONT}`) > cardW - 76 - cw) fs--;
      text(pl.name, x + 54, y + 23, `${fs}px ${FONT}`, sel ? onColor(me.color) : '#fff', 'left');
      fillPara(x + cardW - cw - 10, y + 14, cw, 17, 5, INK);
      text(chip, x + cardW - cw / 2 - 10, y + 23, cf, chipCol, 'center', 1.5);

      const ax = x + 12, ay = y + 54, aw = cardW - 26, ah = 128;
      if (userOff) drawOffDiagram(pl, ax, ay, aw, ah);
      else drawDefDiagram(pl, ax, ay, aw, ah, me.color);

      const df = `500 16px ${FONT2}`;
      wrap(pl.desc, df, cardW - 32).slice(0, 2).forEach((ln, j) => text(ln, x + 12, y + 200 + j * 18, df, sel ? '#fff' : 'rgba(255,255,255,.62)', 'left'));
      if (sel) {
        const tg = 'CALL IT', tf = `13px ${FONT}`, tw = measure(tg, tf) + 26;
        fillPara(x + cardW - tw - 6, y + cardH - 10, tw, 20, 7, GOLD);
        text(tg, x + cardW - tw / 2 - 6, y + cardH, tf, INK, 'center');
      } else { para(x, y, cardW, cardH, 14); ctx.fillStyle = 'rgba(6,7,11,.28)'; ctx.fill(); }
      ctx.restore();
    });

    hintRow([[['1', '–', String(n)], 'QUICK PICK'], [['\u2191', '\u2193'], 'BROWSE'], [['ENTER'], 'CALL IT', true]], W / 2, H - 29, 20);
  }

  // =====================================================================
  //  PRESNAP HINT (bottom strip)
  // =====================================================================
  function drawPresnapHint() {
    const userOff = G.offense === G.user;
    const offName = G.offPlay ? G.offPlay.name : '';
    const defName = userOff ? '???' : (G.defPlay ? G.defPlay.name : '');
    const mf = `15px ${FONT}`, vf = `${ITAL}14px ${FONT2}`;
    const w1 = measure(offName, mf) + 34, w2 = measure(defName, mf) + 34, vw = 34;
    const tw = w1 + vw + w2, x = W / 2 - tw / 2, y = H - 78;
    const offCol = TEAMS[G.offense].color, defCol = TEAMS[1 - G.offense].color;

    const sy = H - 42;
    const grad = ctx.createLinearGradient(0, y - 20, 0, H);
    grad.addColorStop(0, 'rgba(6,7,11,0)'); grad.addColorStop(0.5, 'rgba(6,7,11,.6)'); grad.addColorStop(1, 'rgba(6,7,11,.85)');
    ctx.fillStyle = grad; ctx.fillRect(0, y - 20, W, H - y + 20);

    fillPara(x + 3, y + 4, tw, 24, 10, 'rgba(0,0,0,.5)');
    fillPara(x, y, w1 + 6, 24, 10, offCol);
    fillPara(x + w1 + vw - 6, y, w2 + 6, 24, 10, defCol);
    fillPara(x + w1 - 2, y, vw + 4, 24, 10, INK);
    text(offName, x + w1 / 2 + 2, y + 13, mf, onColor(offCol), 'center');
    text('VS', x + w1 + vw / 2, y + 13, vf, GOLD, 'center', 1);
    text(defName, x + w1 + vw + w2 / 2 - 2, y + 13, mf, onColor(defCol), 'center');

    const arrows = ['\u2190', '\u2191', '\u2193', '\u2192'];
    const groups = userOff
      ? (G.offPlay && G.offPlay.type === 'pass'
        ? [[['SPACE'], 'HIKE', true], [['1', '2', '3'], 'THROW'], [['SHIFT'], 'SPRINT'], [['F'], 'STIFF-ARM']]
        : [[['SPACE'], 'HIKE', true], [arrows, 'RUN'], [['G'], 'PITCH'], [['F'], 'STIFF-ARM']])
      : [[arrows, 'MOVE'], [['SPACE'], 'DIVE'], [['Q'], 'SWITCH']];
    if (G.hype[G.user] >= 100 && !(G.fire[G.user] > 0)) groups.push([['X'], 'GO ON FIRE', true]);
    hintRow(groups, W / 2, sy + 4, 22);
  }

  // =====================================================================
  //  TITLE
  // =====================================================================
  function teamCard(t, left, y, label) {
    const team = TEAMS[t];
    const w = 330, h = 92, x = left ? -20 : W - w + 20;
    const enter = easeBack(clamp((G.t - 0.1) / 0.5, 0, 1));
    ctx.save(); ctx.translate((1 - enter) * (left ? -360 : 360), 0);
    fillPara(x + 6, y + 8, w, h, 26, 'rgba(0,0,0,.5)');
    para(x, y, w, h, 26);
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(left ? 0 : 1, shade(team.color, -0.25)); g.addColorStop(left ? 1 : 0, shade(team.color, 0.1));
    ctx.fillStyle = g; ctx.fill();
    ctx.save(); ctx.clip();
    stripes(x, y, w, h, 'rgba(255,255,255,.07)', 9, G.t * 15 * (left ? 1 : -1));
    ctx.fillStyle = 'rgba(255,255,255,.2)'; ctx.fillRect(x, y, w, 3);
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(x, y + h - 26, w, 26);
    ctx.globalAlpha = 0.13;
    text(team.short.toUpperCase(), left ? x + w - 24 : x + 24, y + 38, `62px ${FONT}`, '#fff', left ? 'right' : 'left');
    ctx.restore();
    const nx = left ? x + 48 : x + w - 48, al = left ? 'left' : 'right';
    bigText(team.name.toUpperCase(), nx, y + 34, { font: `26px ${FONT}`, fill: '#fff', align: al, lw: 6, stroke: INK, depth: 3, depthColor: INK });
    text(team.players.map(p => '#' + p.number).join('   '), nx, y + h - 13, `${ITAL}15px ${FONT2}`, 'rgba(255,255,255,.85)', al, 1.5);
    const tf = `14px ${FONT}`, tw = measure(label, tf) + 26;
    const tx = left ? x + 40 : x + w - 40 - tw;
    fillPara(tx, y - 16, tw, 22, 8, label === 'YOU' ? GOLD : INK);
    text(label, tx + tw / 2, y - 4, tf, label === 'YOU' ? INK : '#fff', 'center');
    ctx.restore();
  }

  function lockup(cx, cy, s = 1) {
    ctx.save();
    ctx.translate(cx, cy); ctx.scale(s, s); ctx.rotate(-0.06);
    // "UHS" block
    const uf = `44px ${FONT}`, uw = measure('UHS', uf, 4) + 52;
    fillPara(-uw / 2 + 6, -100 + 7, uw, 50, 16, 'rgba(0,0,0,.55)');
    fillPara(-uw / 2, -100, uw, 50, 16, GOLD);
    fillPara(uw / 2 - 30, -100, 18, 50, 10, HOT);
    bigText('UHS', -10, -73, { font: uf, fill: INK, spacing: 4 });
    // STREET with deep extrusion + split-fill face
    const sf = `112px ${FONT}`;
    bigText('STREET', 0, 0, { font: sf, fill: OFFWHITE, lw: 14, stroke: INK, depth: 12, depthColor: '#14151c', dx: 0.8, dy: 1.1, spacing: 2 });
    ctx.save(); ctx.font = sf; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; spacing(2);
    const g = ctx.createLinearGradient(0, -46, 0, 46);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.52, OFFWHITE); g.addColorStop(0.53, GOLD); g.addColorStop(1, '#ff9d00');
    ctx.fillStyle = g; ctx.fillText('STREET', 0, 0);
    spacing(0); ctx.restore();
    // "3D" sticker
    ctx.save(); ctx.translate(262, -66); ctx.rotate(0.22 + Math.sin(G.t * 2) * 0.03);
    ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.beginPath(); ctx.arc(4, 5, 32, 0, 7); ctx.fill();
    ctx.fillStyle = HOT; ctx.beginPath(); ctx.arc(0, 0, 32, 0, 7); ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = OFFWHITE; ctx.stroke();
    bigText('3D', 0, 2, { font: `28px ${FONT}`, fill: '#fff', lw: 5, stroke: INK });
    ctx.restore();
    // tagline
    const tl = '5 ON 5  ·  NO REFS  ·  NO MERCY', tf = `${ITAL}22px ${FONT2}`;
    const tw = measure(tl, tf, 3) + 64;
    fillPara(-tw / 2 + 4, 70, tw, 34, 14, 'rgba(0,0,0,.5)');
    fillPara(-tw / 2, 66, tw, 34, 14, INK);
    fillPara(-tw / 2, 66, 16, 34, 7, GOLD); fillPara(tw / 2 - 16, 66, 16, 34, 7, GOLD);
    text(tl, 0, 84, tf, '#fff', 'center', 3);
    ctx.restore();
  }

  function vignette(strength = 0.75) {
    const g = ctx.createRadialGradient(W / 2, H * 0.48, H * 0.25, W / 2, H * 0.5, W * 0.7);
    g.addColorStop(0, 'rgba(6,7,11,0)'); g.addColorStop(1, `rgba(6,7,11,${strength})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }

  function pressEnter(y, size) {
    const pe = 'PRESS ENTER', pf = `${size}px ${FONT}`, pw = measure(pe, pf, 2) + 70;
    const blink = 0.55 + 0.45 * Math.sin(G.t * 5);
    ctx.save(); ctx.shadowColor = rgba(GOLD, 0.8); ctx.shadowBlur = 20 * blink;
    fillPara(W / 2 - pw / 2, y, pw, size + 14, 14, rgba(GOLD, 0.55 + 0.45 * blink));
    ctx.restore();
    text(pe, W / 2, y + (size + 14) / 2 + 1, pf, INK, 'center', 2);
  }

  function drawTitle() {
    vignette(0.8);
    const top = ctx.createLinearGradient(0, 0, 0, 230);
    top.addColorStop(0, 'rgba(6,7,11,.55)'); top.addColorStop(1, 'rgba(6,7,11,0)');
    ctx.fillStyle = top; ctx.fillRect(0, 0, W, 230);
    const bot = ctx.createLinearGradient(0, 340, 0, H);
    bot.addColorStop(0, 'rgba(6,7,11,0)'); bot.addColorStop(1, 'rgba(6,7,11,.88)');
    ctx.fillStyle = bot; ctx.fillRect(0, 340, W, H - 340);

    const drop = easeBack(clamp(G.t / 0.6, 0, 1));
    lockup(W / 2 - 14, 122 - (1 - drop) * 220, 1);

    // matchup
    teamCard(G.user, true, 236, 'YOU');
    teamCard(1 - G.user, false, 236, 'CPU');
    ctx.save(); ctx.translate(W / 2, 282);
    const pulse = 1 + Math.sin(G.t * 3) * 0.04; ctx.scale(pulse, pulse); ctx.rotate(-0.08);
    fillPara(-40 + 4, -26 + 5, 80, 52, 16, 'rgba(0,0,0,.5)');
    fillPara(-40, -26, 80, 52, 16, INK);
    para(-40, -26, 80, 52, 16); ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.stroke();
    bigText('VS', 0, 2, { font: `32px ${FONT}`, fill: GOLD });
    ctx.restore();

    // controls card (2 columns x 4 rows)
    const cw = 640, ch = 158, cx = W / 2 - cw / 2, cy = 360;
    fillPara(cx + 5, cy + 6, cw, ch, 18, 'rgba(0,0,0,.45)');
    fillPara(cx, cy, cw, ch, 18, 'rgba(12,13,19,.86)');
    para(cx, cy, cw, ch, 18); ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.lineWidth = 1.5; ctx.stroke();
    fillPara(cx + 28, cy - 11, 124, 22, 8, GOLD);
    text('CONTROLS', cx + 90, cy + 0.5, `13px ${FONT}`, INK, 'center', 1);
    const rows = [
      [[['W', 'A', 'S', 'D'], 'MOVE  (OR ARROWS)'], [['SHIFT'], 'SPRINT']],
      [[['SPACE'], 'HIKE · JUKE · DIVE'], [['F'], 'STIFF-ARM WITH THE BALL']],
      [[['1', '2', '3', '4'], 'THROW  (4 = BACK TO QB)'], [['G'], 'PITCH BACK  ·  CATCH IT, THROW AGAIN']],
      [[['Q'], 'SWITCH DEFENDER'], [['C'], 'HURDLE']],
      [[['X'], 'GO ON FIRE WHEN HYPE IS MAXED', true], null],
    ];
    const lf = `${ITAL}17px ${FONT2}`;
    rows.forEach((r, i) => {
      const ry = cy + 16 + i * 27;
      r.forEach((cell, col) => {
        if (!cell) return;
        let kx = cx + (col ? 322 : 36) - i * 4;
        for (const k of cell[0]) kx += keycap(k, kx, ry, 20, !!cell[2]) + 4;
        text(cell[1], kx + 6, ry + 11, lf, cell[2] ? GOLD : '#fff', 'left', 1);
      });
    });

    pressEnter(508, 22);
    const ff = `${ITAL}15px ${FONT2}`;
    ctx.save(); ctx.globalAlpha = 0.9;
    let fx = 22; fx += keycap('T', fx, H - 34, 20) + 6; text('SWAP TEAMS', fx, H - 23, ff, '#fff', 'left', 1);
    fx = W - 22 - measure('PAUSE', ff, 1) - 26;
    keycap('P', fx, H - 34, 20); text('PAUSE', fx + 26, H - 23, ff, '#fff', 'left', 1);
    ctx.restore();
  }

  // =====================================================================
  //  GAME OVER
  // =====================================================================
  function drawGameOver() {
    ctx.fillStyle = 'rgba(6,7,11,.55)'; ctx.fillRect(0, 0, W, H);
    vignette(0.7);
    const tie = G.score[0] === G.score[1];
    const win = G.score[0] > G.score[1] ? 0 : 1;
    const youWon = !tie && win === G.user;
    const head = tie ? 'ALL SQUARE' : youWon ? 'YOU WIN!' : 'YOU LOSE';
    const hc = tie ? '#fff' : youWon ? GOLD : '#ff5a5f';

    ctx.save(); ctx.translate(W / 2, 170); ctx.rotate(-0.05);
    if (youWon) {          // victory rays
      ctx.save(); ctx.rotate(G.t * 0.2); ctx.globalAlpha = 0.16;
      for (let i = 0; i < 14; i++) { ctx.rotate(Math.PI / 7); ctx.fillStyle = GOLD; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-30, -420); ctx.lineTo(30, -420); ctx.fill(); }
      ctx.restore();
    }
    bigText(head, 0, 0, { font: `84px ${FONT}`, fill: hc, lw: 12, stroke: INK, depth: 9, depthColor: '#14151c', dx: 0.8, dy: 1.1 });
    ctx.restore();

    fillPara(W / 2 - 74, 60, 148, 30, 10, INK);
    fillPara(W / 2 - 74, 60, 14, 30, 6, GOLD);
    text('FINAL', W / 2 + 4, 76, `18px ${FONT}`, '#fff', 'center', 4);

    const sw = 360, sh = 120, y = 268;
    for (const t of [0, 1]) {
      const team = TEAMS[t], left = t === 0, x = left ? W / 2 - sw - 18 : W / 2 + 18;
      const winner = !tie && t === win;
      const sbx = left ? x + sw - 130 : x;
      ctx.save();
      if (winner) { ctx.shadowColor = rgba(GOLD, 0.6); ctx.shadowBlur = 26; }
      fillPara(x + 6, y + 8, sw, sh, 24, 'rgba(0,0,0,.5)');
      ctx.shadowBlur = 0;
      para(x, y, sw, sh, 24);
      const g = ctx.createLinearGradient(0, y, 0, y + sh);
      g.addColorStop(0, shade(team.color, 0.1)); g.addColorStop(1, shade(team.color, -0.3));
      ctx.fillStyle = g; ctx.fill();
      ctx.save(); ctx.clip(); stripes(x, y, sw, sh, 'rgba(255,255,255,.06)', 9);
      ctx.fillStyle = 'rgba(8,9,14,.85)'; ctx.fillRect(sbx, y, 130, sh);
      ctx.restore();
      if (winner) { para(x, y, sw, sh, 24); ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.stroke(); }
      bigText(String(G.score[t]), sbx + 65, y + sh / 2 + 4, { font: `60px ${FONT}`, fill: winner ? GOLD : '#fff', depth: 4, depthColor: '#000' });
      const nx = left ? x + 40 : x + sw - 40, al = left ? 'left' : 'right';
      bigText(team.short.toUpperCase(), nx, y + 46, { font: `34px ${FONT}`, fill: '#fff', align: al, lw: 6, stroke: INK, depth: 3 });
      text(team.name.toUpperCase(), nx + (left ? -6 : 6), y + 86, `${ITAL}18px ${FONT2}`, 'rgba(255,255,255,.85)', al, 2);
      const tag = G.user === t ? 'YOU' : 'CPU';
      const tw = measure(tag, `13px ${FONT}`) + 24, tx = left ? x + 34 : x + sw - 34 - tw;
      fillPara(tx, y - 13, tw, 20, 7, G.user === t ? GOLD : INK);
      text(tag, tx + tw / 2, y - 2.5, `13px ${FONT}`, G.user === t ? INK : '#fff', 'center');
      if (winner) {
        const wx = sbx + 65 - 24;
        fillPara(wx, y + sh - 8, 48, 22, 8, GOLD);
        text('WIN', wx + 24, y + sh + 3.5, `13px ${FONT}`, INK, 'center', 1);
      }
      ctx.restore();
    }
    pressEnter(450, 22);
    text('BACK TO THE BLOCK', W / 2, 506, `${ITAL}16px ${FONT2}`, 'rgba(255,255,255,.7)', 'center', 3);
  }

  // =====================================================================
  //  LOADING + PAUSE
  // =====================================================================
  function drawLoading(progress) {
    const p = clamp(progress || 0, 0, 1);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#12131b'); g.addColorStop(1, '#06070b');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    stripes(0, 0, W, H, 'rgba(255,255,255,.025)', 26, G.t * 20);
    lockup(W / 2 - 12, 220, 0.85);
    const bw = 460, bh = 22, bx = W / 2 - bw / 2, by = 376;
    fillPara(bx + 4, by + 5, bw, bh, 10, 'rgba(0,0,0,.6)');
    fillPara(bx, by, bw, bh, 10, '#1c1e27');
    ctx.save(); para(bx, by, bw, bh, 10); ctx.clip();
    const fg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    fg.addColorStop(0, '#ff9d00'); fg.addColorStop(1, GOLD);
    ctx.fillStyle = fg; ctx.fillRect(bx, by, bw * p, bh);
    stripes(bx, by, bw * p, bh, 'rgba(0,0,0,.18)', 14, G.t * 40);
    ctx.restore();
    para(bx, by, bw, bh, 10); ctx.strokeStyle = 'rgba(255,255,255,.2)'; ctx.lineWidth = 1.5; ctx.stroke();
    text('LOADING THE BLOCK', bx + 4, by + 40, `${ITAL}17px ${FONT2}`, 'rgba(255,255,255,.75)', 'left', 3);
    text(Math.round(p * 100) + '%', bx + bw - 4, by + 40, `17px ${FONT}`, GOLD, 'right');
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(6,7,11,.62)'; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.translate(W / 2, H / 2 - 10); ctx.rotate(-0.04);
    fillPara(-190 + 6, -46 + 8, 380, 92, 26, 'rgba(0,0,0,.5)');
    fillPara(-190, -46, 380, 92, 26, '#0b0c12');
    fillPara(-190, -46, 18, 92, 10, GOLD);
    bigText('PAUSED', 6, 2, { font: `58px ${FONT}`, fill: '#fff', depth: 4, depthColor: '#000' });
    ctx.restore();
    hintRow([[['P'], 'RESUME', true]], W / 2, H / 2 + 60, 22);
  }

  return { drawHUD, drawBanner, drawPlayCall, drawPresnapHint, drawTitle, drawGameOver, drawLoading, drawPaused };
}
