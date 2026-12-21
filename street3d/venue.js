// =====================================================================
//  UHS Street 3D — the venue: "Lot 9", a walled lot under the el.
//  Everything around the field: sky, fog, lights, ground, walls,
//  graffiti, fences, buildings, elevated rail + train, props, steam,
//  fire, neon and the crowd. Procedural only (canvas textures, primitives).
//
//  export function buildVenue(scene, THREE, opts) -> { update(dt, t, state), rumble, root, triggerTrain() }
//    opts  = { FIELD_LEN, FIELD_W, EZ, renderer, font }
//    state = { cheer: 0..3 seconds of cheering left, shake }
//  1 unit = 1 yard. Field is x 0..L, z 0..W at y = 0 (drawn by the game).
// =====================================================================

export function buildVenue(scene, THREE, opts = {}) {
  const L = opts.FIELD_LEN ?? 80, FW = opts.FIELD_W ?? 36, EZ = opts.EZ ?? 8;
  const renderer = opts.renderer || null;
  const FONT = opts.font || '"Bungee", "Impact", sans-serif';
  const MX = L / 2, MZ = FW / 2;
  const ANISO = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;

  let seed = 90210;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rr = (a, b) => a + rnd() * (b - a);
  const pick = (a) => a[(rnd() * a.length) | 0];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const TAU = Math.PI * 2;

  const root = new THREE.Group(); root.name = 'venue';
  scene.add(root);

  // ------------------------------------------------------------------
  //  canvas / texture helpers
  // ------------------------------------------------------------------
  function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function tex(c, o = {}) {
    const t = new THREE.CanvasTexture(c);
    if (!o.data) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = o.aniso ?? ANISO;
    if (o.repeat || o.wrap) { t.wrapS = t.wrapT = THREE.RepeatWrapping; if (o.repeat) t.repeat.set(o.repeat[0], o.repeat[1]); }
    return t;
  }
  const rgba = (r, g, b, a) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;
  function hexRGB(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function shade(h, k) { const [r, g, b] = hexRGB(h); return `rgb(${clamp(r * k, 0, 255) | 0},${clamp(g * k, 0, 255) | 0},${clamp(b * k, 0, 255) | 0})`; }

  // ------------------------------------------------------------------
  //  geometry batching: many primitives -> one mesh per material
  // ------------------------------------------------------------------
  const UNIT = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 14, 1),
    cyl8: new THREE.CylinderGeometry(1, 1, 1, 8, 1),
    taper: new THREE.CylinderGeometry(0.62, 1, 1, 10, 1),
    sph: new THREE.SphereGeometry(1, 12, 8),
    cone: new THREE.ConeGeometry(1, 1, 12),
    plane: new THREE.PlaneGeometry(1, 1),
    torus: new THREE.TorusGeometry(1, 0.08, 4, 10),
    tire: new THREE.TorusGeometry(1, 0.42, 6, 16),
  };
  const _o = new THREE.Object3D();
  const _n3 = new THREE.Matrix3();
  const _v = new THREE.Vector3();
  const _c = new THREE.Color();
  let FRAME = new THREE.Matrix4();
  const _tmpM = new THREE.Matrix4();
  function M(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    _o.position.set(x, y, z); _o.rotation.set(rx, ry, rz); _o.scale.set(sx, sy, sz); _o.updateMatrix();
    return _tmpM.multiplyMatrices(FRAME, _o.matrix);
  }
  // run fn with a local frame (position + yaw) for composite props
  function frame(x, y, z, ry, fn) {
    const prev = FRAME; _o.position.set(x, y, z); _o.rotation.set(0, ry, 0); _o.scale.set(1, 1, 1); _o.updateMatrix();
    FRAME = prev.clone().multiply(_o.matrix); fn(); FRAME = prev;
  }
  class Batch {
    constructor(mat, o = {}) { this.mat = mat; this.parts = []; this.cast = !!o.cast; this.recv = o.recv !== false; this.ao = !!o.ao; this.k = o.k || 1; }
    add(geo, m, color, uvRect) {
      _c.set(color); if (this.k !== 1) _c.multiplyScalar(this.k);
      this.parts.push({ geo, m: m.clone(), r: _c.r, g: _c.g, b: _c.b, uvRect });
    }
    build(name) {
      if (!this.parts.length) return null;
      let nv = 0, ni = 0;
      for (const p of this.parts) { nv += p.geo.attributes.position.count; ni += p.geo.index ? p.geo.index.count : p.geo.attributes.position.count; }
      const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3);
      const idx = new Uint32Array(ni);
      let vo = 0, io = 0;
      for (const p of this.parts) {
        const P = p.geo.attributes.position, N = p.geo.attributes.normal, U = p.geo.attributes.uv;
        _n3.getNormalMatrix(p.m);
        for (let i = 0; i < P.count; i++) {
          _v.fromBufferAttribute(P, i).applyMatrix4(p.m);
          pos[(vo + i) * 3] = _v.x; pos[(vo + i) * 3 + 1] = _v.y; pos[(vo + i) * 3 + 2] = _v.z;
          let a = 1;
          if (this.ao) a = 0.42 + 0.58 * clamp(_v.y / 1.6, 0, 1);
          col[(vo + i) * 3] = p.r * a; col[(vo + i) * 3 + 1] = p.g * a; col[(vo + i) * 3 + 2] = p.b * a;
          _v.fromBufferAttribute(N, i).applyMatrix3(_n3).normalize();
          nor[(vo + i) * 3] = _v.x; nor[(vo + i) * 3 + 1] = _v.y; nor[(vo + i) * 3 + 2] = _v.z;
          if (U) {
            let u = U.getX(i), w = U.getY(i);
            if (p.uvRect) { const r = p.uvRect; u = r[0] + u * (r[2] - r[0]); w = r[1] + w * (r[3] - r[1]); }
            uv[(vo + i) * 2] = u; uv[(vo + i) * 2 + 1] = w;
          }
        }
        if (p.geo.index) { const I = p.geo.index; for (let i = 0; i < I.count; i++) idx[io + i] = I.getX(i) + vo; io += I.count; }
        else { for (let i = 0; i < P.count; i++) idx[io + i] = vo + i; io += P.count; }
        vo += P.count;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, this.mat);
      mesh.castShadow = this.cast; mesh.receiveShadow = this.recv; mesh.name = name || '';
      this.parts.length = 0;
      return mesh;
    }
  }
  const vc = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  const B = {
    prop: new Batch(vc({ roughness: 0.78, metalness: 0.05 }), { cast: true, ao: true }),
    far: new Batch(vc({ roughness: 0.85, metalness: 0.0 }), { ao: true }),
    metal: new Batch(vc({ roughness: 0.42, metalness: 0.65 }), { cast: true, ao: true }),
    metalFar: new Batch(vc({ roughness: 0.5, metalness: 0.55 })),
    gloss: new Batch(vc({ roughness: 0.18, metalness: 0.35 }), { cast: true, ao: true }),   // car paint, dumpster lids
    glass: new Batch(vc({ roughness: 0.05, metalness: 0.4 })),
    glow: new Batch(new THREE.MeshBasicMaterial({ vertexColors: true }), { recv: false, k: 1 }),
    paint: new Batch(vc({ roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { recv: true }),
  };
  const boxB = (b, x, y, z, w, h, d, color, ry = 0, rx = 0, rz = 0) => b.add(UNIT.box, M(x, y, z, rx, ry, rz, w, h, d), color);
  const cylB = (b, x, y, z, r, h, color, rx = 0, ry = 0, rz = 0, g = UNIT.cyl) => b.add(g, M(x, y, z, rx, ry, rz, r, h, r), color);
  const sphB = (b, x, y, z, rx, ry, rz, color) => b.add(UNIT.sph, M(x, y, z, 0, 0, 0, rx, ry, rz), color);
  // glow color helper (HDR, > 1 so it blooms)
  const G = (hex, k) => { _c.set(hex).multiplyScalar(k); return _c.clone(); };

  // ------------------------------------------------------------------
  //  GRAFFITI toolkit (canvas)
  // ------------------------------------------------------------------
  const PAL = [
    { fill: ['#fff15c', '#ff8a1a', '#ff2e63'], out: '#ffffff', ext: '#3a0b47', cloud: '#19d3ff' },
    { fill: ['#8ffcff', '#19a8ff', '#5b2cff'], out: '#ffffff', ext: '#0b1030', cloud: '#ff2e88' },
    { fill: ['#ffb3ec', '#ff2e88', '#8f1dff'], out: '#fff3a0', ext: '#1a0526', cloud: '#ffd23f' },
    { fill: ['#d4ff4d', '#2ee59d', '#078a77'], out: '#ffffff', ext: '#05221d', cloud: '#ff6a1a' },
    { fill: ['#ffffff', '#d5dbe8', '#7d879e'], out: '#ff2e63', ext: '#14161f', cloud: '#19d3ff' },
    { fill: ['#ffe066', '#ffb000', '#ff5a1a'], out: '#1a1a1a', ext: '#3a1600', cloud: '#7a4dff' },
  ];
  const HOT = ['#ff6a1a', '#19d3ff', '#ff2e88', '#ffd23f', '#7a4dff', '#2ee59d', '#ffffff'];

  function letterLayout(g, text, cx, cy, h, wild) {
    const chars = [...text];
    const ws = chars.map((c) => (c === ' ' ? h * 0.35 : g.measureText(c).width * (wild ? 0.86 : 0.8)));
    const tot = ws.reduce((a, b) => a + b, 0);
    let x = cx - tot / 2;
    const Ls = chars.map((c, i) => {
      const w = ws[i];
      const l = {
        c, x: x + w / 2, y: cy + rr(-0.07, 0.07) * h * (wild ? 1 : 0.5),
        r: rr(-0.17, 0.17) * (wild ? 1 : 0.5), sx: rr(0.95, 1.12), sy: rr(0.96, 1.22) * (wild ? 1 : 0.95), k: wild ? rr(-0.28, 0.06) : rr(-0.08, 0.04),
      };
      x += w; return l;
    });
    return { Ls, tot };
  }
  function eachLetter(ctx, Ls, fn, dx = 0, dy = 0) {
    for (const l of Ls) {
      if (l.c === ' ') continue;
      ctx.save(); ctx.translate(l.x + dx, l.y + dy); ctx.rotate(l.r); ctx.transform(1, 0, l.k, 1, 0, 0); ctx.scale(l.sx, l.sy);
      fn(ctx, l); ctx.restore();
    }
  }
  function star(g, x, y, r, col) {
    g.save(); g.translate(x, y); g.fillStyle = col; g.beginPath();
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rad = i % 2 ? r * 0.22 : r; g.lineTo(Math.cos(a) * rad, Math.sin(a) * rad); }
    g.closePath(); g.fill(); g.restore();
  }
  function arrow(g, x, y, ang, len, w, pal) {
    g.save(); g.translate(x, y); g.rotate(ang);
    const path = () => {
      g.beginPath(); g.moveTo(0, -w / 2); g.quadraticCurveTo(len * 0.5, -w * 0.9, len * 0.72, -w * 0.5);
      g.lineTo(len * 0.7, -w * 1.25); g.lineTo(len, 0); g.lineTo(len * 0.7, w * 1.25); g.lineTo(len * 0.72, w * 0.5);
      g.quadraticCurveTo(len * 0.5, w * 0.3, 0, w / 2); g.closePath();
    };
    g.lineJoin = 'round';
    path(); g.lineWidth = w * 0.9; g.strokeStyle = '#0b0b0f'; g.stroke();
    path(); g.lineWidth = w * 0.45; g.strokeStyle = pal.out; g.stroke();
    path(); g.fillStyle = pal.fill[1]; g.fill();
    g.restore();
  }
  // big wildstyle piece
  function piece(g, text, cx, cy, h, pal, o = {}) {
    const font = `${h}px ${FONT}`;
    g.save(); g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineCap = 'round';
    const wild = o.wild !== false;
    const { Ls, tot } = letterLayout(g, text, cx, cy, h, wild);
    const depth = h * 0.13;
    // cloud / backdrop
    if (o.cloud !== false) {
      const blobs = [];
      const n = 10 + text.length * 3;
      for (let i = 0; i < n; i++) blobs.push([cx + rr(-tot / 2 - h * 0.25, tot / 2 + h * 0.25), cy + rr(-0.5, 0.5) * h, rr(0.32, 0.62) * h]);
      g.fillStyle = '#0b0b10';
      for (const [x, y, r] of blobs) { g.beginPath(); g.arc(x, y, r + h * 0.06, 0, TAU); g.fill(); }
      g.fillStyle = pal.cloud;
      for (const [x, y, r] of blobs) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
      g.fillStyle = 'rgba(255,255,255,.18)';
      for (const [x, y, r] of blobs) { g.beginPath(); g.arc(x - r * 0.25, y - r * 0.3, r * 0.45, 0, TAU); g.fill(); }
      // spray-fade halo dots
      for (let i = 0; i < 260; i++) { g.fillStyle = pal.cloud; g.globalAlpha = rr(0.1, 0.5); g.fillRect(cx + rr(-tot / 2 - h, tot / 2 + h), cy + rr(-0.95, 0.95) * h, 2, 2); }
      g.globalAlpha = 1;
    }
    // arrows behind letters
    const na = o.arrows ?? (wild ? 2 : 0);
    for (let i = 0; i < na; i++) {
      const l = Ls[(rnd() * Ls.length) | 0];
      const up = rnd() < 0.5;
      arrow(g, l.x, l.y + (up ? -h * 0.3 : h * 0.3), up ? rr(-1.4, -0.4) : rr(0.4, 1.3) + (rnd() < 0.5 ? Math.PI * 0.7 : 0), h * rr(0.6, 0.95), h * 0.14, pal);
    }
    // black master outline around letters + extrusion
    g.strokeStyle = '#0a0a0e'; g.fillStyle = '#0a0a0e'; g.lineWidth = h * 0.3;
    for (let s = 0; s <= 4; s++) eachLetter(g, Ls, (c, l) => { c.strokeText(l.c, 0, 0); }, depth * s / 4, depth * s / 4);
    // extrusion
    g.fillStyle = pal.ext; g.strokeStyle = pal.ext; g.lineWidth = h * 0.13;
    for (let s = 10; s >= 1; s--) eachLetter(g, Ls, (c, l) => { c.strokeText(l.c, 0, 0); c.fillText(l.c, 0, 0); }, depth * s / 10, depth * s / 10);
    // extrusion shading lines
    g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = h * 0.02;
    eachLetter(g, Ls, (c, l) => c.strokeText(l.c, 0, 0), depth * 0.55, depth * 0.55);
    // outline in pal.out
    g.strokeStyle = pal.out; g.lineWidth = h * 0.16;
    eachLetter(g, Ls, (c, l) => c.strokeText(l.c, 0, 0));
    g.strokeStyle = '#0a0a0e'; g.lineWidth = h * 0.065;
    eachLetter(g, Ls, (c, l) => c.strokeText(l.c, 0, 0));
    // fill on an offscreen canvas so patterns stay inside the letters
    const bw = Math.ceil(tot + h * 2), bh = Math.ceil(h * 2.4), ox = cx - bw / 2, oy = cy - bh / 2;
    const fc = mkCanvas(bw, bh), f = fc.getContext('2d');
    f.translate(-ox, -oy); f.font = font; f.textAlign = 'center'; f.textBaseline = 'middle';
    f.fillStyle = '#fff'; eachLetter(f, Ls, (c, l) => c.fillText(l.c, 0, 0));
    f.globalCompositeOperation = 'source-atop';
    const gr = f.createLinearGradient(0, cy - h * 0.55, 0, cy + h * 0.55);
    gr.addColorStop(0, pal.fill[0]); gr.addColorStop(0.48, pal.fill[1]); gr.addColorStop(0.52, shade(pal.fill[1], 0.85)); gr.addColorStop(1, pal.fill[2]);
    f.fillStyle = gr; f.fillRect(ox, oy, bw, bh);
    // diagonal energy bands
    f.fillStyle = 'rgba(255,255,255,.22)';
    for (let x = ox; x < ox + bw; x += h * rr(0.5, 0.9)) { f.beginPath(); f.moveTo(x, oy); f.lineTo(x + h * 0.18, oy); f.lineTo(x - h * 0.5, oy + bh); f.lineTo(x - h * 0.68, oy + bh); f.fill(); }
    // bubbles / dots
    for (let i = 0; i < text.length * 5; i++) { f.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,.55)' : rgba(...hexRGB(pal.cloud), 0.6); f.beginPath(); f.arc(cx + rr(-tot / 2, tot / 2), cy + rr(-0.45, 0.45) * h, h * rr(0.02, 0.06), 0, TAU); f.fill(); }
    // rim light (top-left) + shade (bottom-right)
    const rim = (dx, dy, col, a) => {
      const hc = mkCanvas(bw, bh), hh = hc.getContext('2d');
      hh.translate(-ox, -oy); hh.font = font; hh.textAlign = 'center'; hh.textBaseline = 'middle';
      hh.fillStyle = col; eachLetter(hh, Ls, (c, l) => c.fillText(l.c, 0, 0));
      hh.globalCompositeOperation = 'destination-out'; eachLetter(hh, Ls, (c, l) => c.fillText(l.c, 0, 0), dx, dy);
      f.globalAlpha = a; f.drawImage(hc, ox, oy); f.globalAlpha = 1;
    };
    rim(h * 0.06, h * 0.06, '#ffffff', 0.8);
    rim(-h * 0.05, -h * 0.05, '#000000', 0.35);
    g.drawImage(fc, ox, oy);
    // drips + sparkles
    g.fillStyle = pal.fill[2];
    for (let i = 0; i < text.length; i++) {
      const x = cx + rr(-tot / 2, tot / 2), y = cy + h * 0.38, len = h * rr(0.15, 0.6);
      g.fillRect(x, y, h * 0.035, len); g.beginPath(); g.arc(x + h * 0.0175, y + len, h * 0.03, 0, TAU); g.fill();
    }
    for (let i = 0; i < (o.sparkles ?? 3); i++) star(g, cx + rr(-tot / 2, tot / 2), cy + rr(-0.6, 0.6) * h, h * rr(0.12, 0.22), '#ffffff');
    g.restore();
  }
  // bubble throw-up
  function throwie(g, text, cx, cy, h, fill, line = '#0a0a0e') {
    g.save(); g.font = `${h}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const { Ls } = letterLayout(g, text, cx, cy, h, false);
    for (const l of Ls) l.x = cx + (l.x - cx) * 0.82;
    g.strokeStyle = line; g.lineWidth = h * 0.42; eachLetter(g, Ls, (c, l) => c.strokeText(l.c, 0, 0));
    g.strokeStyle = fill; g.lineWidth = h * 0.26; eachLetter(g, Ls, (c, l) => c.strokeText(l.c, 0, 0));
    g.fillStyle = fill; eachLetter(g, Ls, (c, l) => c.fillText(l.c, 0, 0));
    g.strokeStyle = line; g.lineWidth = h * 0.04; eachLetter(g, Ls, (c, l) => c.strokeText(l.c, 0, 0));
    g.fillStyle = 'rgba(255,255,255,.75)';
    for (const l of Ls) { g.beginPath(); g.ellipse(l.x - h * 0.16, l.y - h * 0.28, h * 0.09, h * 0.045, -0.5, 0, TAU); g.fill(); }
    g.restore();
  }
  // marker tag
  function tag(g, text, x, y, h, col) {
    g.save(); g.translate(x, y); g.rotate(rr(-0.25, 0.1)); g.transform(1, 0, -0.45, 1, 0, 0); g.scale(0.75, 1.15);
    g.font = `italic bold ${h}px Impact, "Arial Black", sans-serif`; g.textBaseline = 'middle';
    g.strokeStyle = col; g.lineWidth = Math.max(2, h * 0.07); g.lineJoin = 'round';
    g.strokeText(text, 0, 0);
    const w = g.measureText(text).width;
    g.beginPath(); g.moveTo(-h * 0.1, h * 0.6); g.bezierCurveTo(w * 0.3, h * 0.9, w * 0.7, h * 0.3, w + h * 0.4, h * 0.5); g.stroke();
    if (rnd() < 0.5) { // crown
      g.beginPath(); const cx = w * 0.5, cy = -h * 0.85; g.moveTo(cx - h * 0.3, cy + h * 0.2); g.lineTo(cx - h * 0.3, cy - h * 0.1); g.lineTo(cx - h * 0.15, cy + h * 0.05); g.lineTo(cx, cy - h * 0.2); g.lineTo(cx + h * 0.15, cy + h * 0.05); g.lineTo(cx + h * 0.3, cy - h * 0.1); g.lineTo(cx + h * 0.3, cy + h * 0.2); g.closePath(); g.stroke();
    }
    g.restore();
  }
  // wheat-paste poster
  function poster(g, x, y, w, h, i) {
    g.save(); g.translate(x, y); g.rotate(rr(-0.06, 0.06));
    const bg = pick(['#f2ead8', '#ffd23f', '#19d3ff', '#ff2e88', '#f4f4f4']);
    g.fillStyle = bg; g.fillRect(-w / 2, -h / 2, w, h);
    g.fillStyle = '#111'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const lines = pick([['BLOCK', 'PARTY', 'FRI'], ['UHS', 'STREET', 'LEAGUE'], ['LOT 9', 'NITE', 'GAMES'], ['NO', 'REFS', '5 ON 5'], ['RUN', 'IT', 'BACK']]);
    g.font = `${h * 0.22}px ${FONT}`; g.fillText(lines[0], 0, -h * 0.28);
    g.font = `${h * 0.3}px ${FONT}`; g.fillStyle = bg === '#ff2e88' || bg === '#19d3ff' ? '#fff' : '#e4572e'; g.fillText(lines[1], 0, h * 0.02);
    g.font = `${h * 0.16}px ${FONT}`; g.fillStyle = '#111'; g.fillText(lines[2], 0, h * 0.32);
    // tears + grime
    g.globalCompositeOperation = 'destination-out';
    for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(rr(-w / 2, w / 2), h / 2); g.lineTo(rr(-w / 2, w / 2), rr(0, h / 2)); g.lineTo(rr(-w / 2, w / 2), h / 2); g.fill(); }
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'rgba(40,30,20,.25)'; g.fillRect(-w / 2, -h / 2, w, h);
    g.restore();
  }
  function scribbles(g, x0, x1, y0, y1, n) {
    for (let i = 0; i < n; i++) {
      const col = pick(['#f4f4f4', '#111111', '#ff2e88', '#19d3ff', '#ffd23f', '#c0c0c0']);
      g.strokeStyle = col; g.lineWidth = rr(1.5, 4); g.beginPath();
      let x = rr(x0, x1), y = rr(y0, y1); g.moveTo(x, y);
      for (let k = 0; k < 6; k++) { const nx = x + rr(-25, 25), ny = y + rr(-14, 14); g.quadraticCurveTo(x + rr(-20, 20), y + rr(-20, 20), nx, ny); x = nx; y = ny; }
      g.stroke();
    }
  }
  const TAGWORDS = ['ZEK', 'KAOS', 'RIPS', 'NOVA', 'DUKE', 'OMG', 'JUKE', 'SKOE', 'VEX', 'TRAX', 'MOJO', 'BLITZ', 'KRUSH', 'FAZE', 'EMZ', 'TOOK'];
  const PIECES = ['LOT 9', 'UHS', 'NO REFS', 'GO DEEP', 'BLITZ', 'HYPE', 'RUN IT', 'JUKE', 'STREET', 'TD', 'KINGS', 'AIR IT', 'NITE', 'CREW', 'OUR LOT', 'BALL'];

  // ------------------------------------------------------------------
  //  wall surfaces: brick / block / corrugated / shutter / concrete
  // ------------------------------------------------------------------
  function paintBase(g, w, h, ppy, kind, base) {
    const [br, bgc, bb] = hexRGB(base);
    if (kind === 'brick') {
      g.fillStyle = '#2b2522'; g.fillRect(0, 0, w, h);
      const bw = 0.3 * ppy, bh = 0.105 * ppy;
      for (let y = h, row = 0; y > -bh; y -= bh, row++) {
        for (let x = -(row % 2) * bw / 2; x < w; x += bw) {
          const k = rr(0.72, 1.18);
          g.fillStyle = `rgb(${clamp(br * k, 0, 255) | 0},${clamp(bgc * k * rr(0.9, 1.1), 0, 255) | 0},${clamp(bb * k, 0, 255) | 0})`;
          g.fillRect(x + 1, y - bh + 1, bw - 2, bh - 2);
        }
      }
      for (let i = 0; i < w * h / 60; i++) { g.fillStyle = `rgba(0,0,0,${rr(0.05, 0.25)})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
    } else if (kind === 'block') {
      g.fillStyle = shade(base, 0.6); g.fillRect(0, 0, w, h);
      const bw = 0.44 * ppy, bh = 0.22 * ppy;
      for (let y = h, row = 0; y > -bh; y -= bh, row++)
        for (let x = -(row % 2) * bw / 2; x < w; x += bw) { g.fillStyle = shade(base, rr(0.9, 1.06)); g.fillRect(x + 1.5, y - bh + 1.5, bw - 3, bh - 3); }
      for (let i = 0; i < w * h / 40; i++) { g.fillStyle = `rgba(0,0,0,${rr(0.03, 0.15)})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
    } else if (kind === 'corr') {
      const p = 0.16 * ppy;
      for (let x = 0; x < w; x += p) {
        const gr = g.createLinearGradient(x, 0, x + p, 0);
        gr.addColorStop(0, shade(base, 0.55)); gr.addColorStop(0.35, shade(base, 1.15)); gr.addColorStop(0.6, shade(base, 0.9)); gr.addColorStop(1, shade(base, 0.5));
        g.fillStyle = gr; g.fillRect(x, 0, p + 1, h);
      }
      // panel seams + rivets
      for (let x = rr(0, 3) * ppy; x < w; x += 3 * ppy) { g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(x, 0, 3, h); for (let y = 6; y < h; y += 0.5 * ppy) { g.fillStyle = 'rgba(220,220,220,.5)'; g.fillRect(x - 4, y, 3, 3); } }
      // rust blooms
      for (let i = 0; i < w / ppy * 1.2; i++) {
        const x = rnd() * w, y = rnd() * h, r = rr(0.2, 0.9) * ppy;
        const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(120,55,20,.75)'); gr.addColorStop(1, 'rgba(120,55,20,0)');
        g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
      }
    } else if (kind === 'shutter') {
      const p = 0.09 * ppy;
      for (let y = 0; y < h; y += p) {
        const gr = g.createLinearGradient(0, y, 0, y + p);
        gr.addColorStop(0, shade(base, 1.2)); gr.addColorStop(0.5, shade(base, 0.95)); gr.addColorStop(1, shade(base, 0.55));
        g.fillStyle = gr; g.fillRect(0, y, w, p + 1);
      }
    } else { // concrete
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      for (let i = 0; i < w * h / 25; i++) { const v = rr(-40, 40); g.fillStyle = `rgba(${128 + v},${128 + v},${128 + v},.08)`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
      g.fillStyle = 'rgba(0,0,0,.18)'; for (let x = rr(0, 4) * ppy; x < w; x += 4 * ppy) g.fillRect(x, 0, 2, h);
    }
    // water streaks from the top, grime at the bottom
    for (let i = 0; i < w / ppy * 2; i++) { const x = rnd() * w; g.fillStyle = `rgba(0,0,0,${rr(0.05, 0.18)})`; g.fillRect(x, 0, rr(2, 6), h * rr(0.2, 0.8)); }
    const gr = g.createLinearGradient(0, h, 0, h - ppy * 1.1);
    gr.addColorStop(0, 'rgba(10,8,6,.75)'); gr.addColorStop(1, 'rgba(10,8,6,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }
  function buff(g, x, y, w, h) { g.fillStyle = pick(['#6d6a66', '#5a5f66', '#7a6f60', '#4f4a48', '#3f4a55']); g.globalAlpha = 0.92; g.fillRect(x, y, w, h); g.globalAlpha = 1; }
  // fill a strip of wall with a mix of pieces, throwies, tags, posters
  function compose(g, w, h, ppy, mix = {}) {
    let x = rr(0.5, 2) * ppy;
    const hy = h / ppy;
    while (x < w - ppy) {
      const r = rnd();
      if (r < (mix.piece ?? 0.38) && hy > 1.2) {
        const ph = Math.min(h * 0.5, ppy * 2.2) * rr(0.8, 1.05), text = pick(PIECES);
        g.font = `${ph}px ${FONT}`; const tw = g.measureText(text).width * 0.86;
        if (x + tw + ph > w) break;
        if (rnd() < 0.5) buff(g, x - ph * 0.3, h * 0.08, tw + ph * 1.2, h * 0.84);
        piece(g, text, x + tw / 2 + ph * 0.3, h * rr(0.42, 0.55), ph, pick(PAL), { cloud: rnd() < 0.7 });
        x += tw + ph * rr(0.8, 1.4);
      } else if (r < 0.62) {
        const ph = Math.min(h * 0.42, ppy * 1.4) * rr(0.7, 1), text = pick(TAGWORDS);
        g.font = `${ph}px ${FONT}`; const tw = g.measureText(text).width * 0.7;
        if (x + tw + ph > w) break;
        throwie(g, text, x + tw / 2 + ph * 0.3, h * rr(0.35, 0.65), ph, pick(['#e8ecf5', '#ffd23f', '#ff2e88', '#19d3ff', '#ff6a1a', '#c6ff4d']));
        x += tw + ph * 0.9;
      } else if (r < 0.8) {
        for (let k = 0; k < 3; k++) tag(g, pick(TAGWORDS), x + rr(0, 1.5) * ppy, h * rr(0.25, 0.8), ppy * rr(0.25, 0.45), pick(['#f4f4f4', '#111', '#ffd23f', '#ff2e88', '#19d3ff']));
        x += ppy * 2.4;
      } else if (hy > 1.6) {
        const pw = ppy * 0.7, ph = ppy * 1.0;
        const n = 2 + (rnd() * 4 | 0);
        for (let k = 0; k < n; k++) poster(g, x + pw * 0.55 + k * pw * 1.04, h * 0.45 + rr(-0.06, 0.06) * h, pw, ph, k);
        x += pw * n * 1.04 + ppy * 0.6;
      } else x += ppy;
    }
    scribbles(g, 0, w, h * 0.15, h * 0.85, Math.floor(w / ppy * 0.8));
    for (let i = 0; i < w / ppy * 0.3; i++) star(g, rnd() * w, rr(0.1, 0.9) * h, ppy * rr(0.06, 0.12), pick(HOT));
  }
  // textured wall face (a vertical plane). Returns the mesh.
  function wallFace(len, hgt, kind, base, ppy, x, y, z, ry, painter) {
    const w = Math.min(4096, Math.round(len * ppy)), h = Math.round(hgt * ppy);
    const c = mkCanvas(w, h), g = c.getContext('2d');
    const eppy = w / len;
    paintBase(g, w, h, eppy, kind, base);
    (painter || compose)(g, w, h, eppy);
    const t = tex(c);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, hgt), new THREE.MeshStandardMaterial({ map: t, roughness: 0.82, metalness: kind === 'corr' || kind === 'shutter' ? 0.25 : 0 }));
    m.position.set(x, y, z); m.rotation.y = ry; m.receiveShadow = true;
    root.add(m); return m;
  }

  // ------------------------------------------------------------------
  //  SKY, FOG, LIGHTS
  // ------------------------------------------------------------------
  const FOG_COL = 0x0c1226;
  scene.fog = new THREE.FogExp2(FOG_COL, 0.0068);
  scene.background = new THREE.Color(0x060914);
  {
    const c = mkCanvas(2048, 1024), g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 512);
    gr.addColorStop(0, '#02030a'); gr.addColorStop(0.45, '#070c22'); gr.addColorStop(0.78, '#111a3c'); gr.addColorStop(0.93, '#2a2448'); gr.addColorStop(1, '#4a2c3e');
    g.fillStyle = gr; g.fillRect(0, 0, 2048, 512);
    g.fillStyle = '#0b0f1e'; g.fillRect(0, 512, 2048, 512);
    // city glow at the horizon (sodium haze)
    const hz = g.createLinearGradient(0, 400, 0, 520);
    hz.addColorStop(0, 'rgba(255,120,50,0)'); hz.addColorStop(1, 'rgba(255,120,50,.35)');
    g.fillStyle = hz; g.fillRect(0, 400, 2048, 120);
    for (let i = 0; i < 1400; i++) { const y = Math.pow(rnd(), 1.6) * 430; g.fillStyle = `rgba(220,230,255,${rr(0.15, 0.9) * (1 - y / 460)})`; const s = rnd() < 0.05 ? 2.5 : 1.3; g.fillRect(rnd() * 2048, y, s, s); }
    // clouds lit from below
    for (let i = 0; i < 90; i++) {
      const x = rnd() * 2048, y = rr(250, 470), rw = rr(60, 260), rh = rr(8, 26);
      const cg = g.createRadialGradient(x, y, 0, x, y, rw);
      cg.addColorStop(0, `rgba(${rnd() < 0.5 ? '70,60,110' : '120,70,80'},${rr(0.12, 0.3)})`); cg.addColorStop(1, 'rgba(40,40,80,0)');
      g.save(); g.translate(x, y); g.scale(1, rh / rw); g.translate(-x, -y); g.fillStyle = cg; g.fillRect(x - rw, y - rw, rw * 2, rw * 2); g.restore();
    }
    const sky = new THREE.Mesh(new THREE.SphereGeometry(470, 48, 24), new THREE.MeshBasicMaterial({ map: tex(c), side: THREE.BackSide, fog: false, depthWrite: false }));
    sky.position.set(MX, -30, MZ); sky.renderOrder = -10; root.add(sky);
  }
  // moon (billboard disc + halo, blooms)
  const MOON_DIR = new THREE.Vector3(0.62, 0.42, -0.66).normalize();
  {
    const c = mkCanvas(256, 256), g = c.getContext('2d');
    const halo = g.createRadialGradient(128, 128, 20, 128, 128, 128);
    halo.addColorStop(0, 'rgba(190,210,255,.55)'); halo.addColorStop(0.35, 'rgba(120,150,255,.15)'); halo.addColorStop(1, 'rgba(80,100,200,0)');
    g.fillStyle = halo; g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#eef2ff'; g.beginPath(); g.arc(128, 128, 30, 0, TAU); g.fill();
    g.fillStyle = 'rgba(150,160,190,.5)';
    for (const [x, y, r] of [[118, 120, 7], [138, 136, 5], [130, 112, 4], [116, 140, 4]]) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
    const moon = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), new THREE.MeshBasicMaterial({ map: tex(c), transparent: true, depthWrite: false, fog: false, color: new THREE.Color(2.2, 2.2, 2.4), blending: THREE.AdditiveBlending }));
    moon.position.set(MX, 0, MZ).addScaledVector(MOON_DIR, 430); moon.lookAt(MX, 0, MZ); moon.renderOrder = -9;
    root.add(moon);
  }

  root.add(new THREE.HemisphereLight(0x4a5fa8, 0x1c140c, 0.55));
  const key = new THREE.DirectionalLight(0xffe6c8, 1.75);
  const KEY_DIR = new THREE.Vector3(-0.48, 1, 0.3).normalize();
  key.position.set(MX, 0, MZ).addScaledVector(KEY_DIR, 90);
  key.target.position.set(MX, 0, MZ);
  key.castShadow = true;
  key.shadow.mapSize.set(4096, 4096);
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03;
  {
    // tight ortho bounds around x -10..90, z -6..42, y 0..8 in light space
    const cam = key.shadow.camera;
    const look = new THREE.Matrix4().lookAt(key.position, key.target.position, new THREE.Vector3(0, 1, 0));
    look.setPosition(key.position); const inv = look.clone().invert();
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const x of [-10, L + 10]) for (const y of [0, 8]) for (const z of [-6, FW + 6]) {
      _v.set(x, y, z).applyMatrix4(inv);
      x0 = Math.min(x0, _v.x); x1 = Math.max(x1, _v.x); y0 = Math.min(y0, _v.y); y1 = Math.max(y1, _v.y); z0 = Math.min(z0, _v.z); z1 = Math.max(z1, _v.z);
    }
    Object.assign(cam, { left: x0, right: x1, bottom: y0, top: y1, near: Math.max(1, -z1 - 5), far: -z0 + 5 });
    cam.updateProjectionMatrix();
  }
  root.add(key, key.target);
  const moonLight = new THREE.DirectionalLight(0x7f9cff, 0.8);
  moonLight.position.set(MX, 0, MZ).addScaledVector(MOON_DIR, 90); moonLight.target.position.set(MX, 0, MZ);
  root.add(moonLight, moonLight.target);

  // ------------------------------------------------------------------
  //  GROUND: wet asphalt with a hole for the field
  // ------------------------------------------------------------------
  {
    const S = 1024;
    const c = mkCanvas(S, S), g = c.getContext('2d');
    const rc = mkCanvas(S, S), r = rc.getContext('2d');
    g.fillStyle = '#25272c'; g.fillRect(0, 0, S, S);
    r.fillStyle = 'rgb(118,118,118)'; r.fillRect(0, 0, S, S);
    for (let i = 0; i < 16; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(10,11,14,.35)' : 'rgba(80,82,88,.12)'; g.fillRect(rnd() * S, rnd() * S, rr(60, 300), rr(40, 200)); }
    for (let i = 0; i < 120000; i++) { const v = rr(25, 85) | 0; g.fillStyle = `rgba(${v},${v + 2},${v + 6},${rr(0.25, 0.7)})`; g.fillRect(rnd() * S, rnd() * S, rr(1, 2.6), rr(1, 2.6)); }
    // oil stains + wet patches (low roughness)
    for (let i = 0; i < 22; i++) {
      const x = rnd() * S, y = rnd() * S, rad = rr(30, 150);
      const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(4,4,8,.55)'); gr.addColorStop(1, 'rgba(4,4,8,0)');
      g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, rad, rad * rr(0.4, 0.9), rnd() * 3, 0, TAU); g.fill();
      const rg = r.createRadialGradient(x, y, 0, x, y, rad * 1.2); rg.addColorStop(0, 'rgba(30,30,30,.9)'); rg.addColorStop(1, 'rgba(30,30,30,0)');
      r.fillStyle = rg; r.beginPath(); r.ellipse(x, y, rad * 1.2, rad * 0.8, rnd() * 3, 0, TAU); r.fill();
    }
    g.strokeStyle = 'rgba(5,5,8,.8)'; g.lineWidth = 2;
    for (let i = 0; i < 30; i++) {
      let x = rnd() * S, y = rnd() * S; g.beginPath(); g.moveTo(x, y);
      for (let j = 0; j < 9; j++) { x += rr(-40, 40); y += rr(-40, 40); g.lineTo(x, y); }
      g.stroke();
    }
    // tar seal snakes (glossy)
    r.strokeStyle = 'rgba(20,20,20,1)'; r.lineWidth = 6; g.strokeStyle = 'rgba(8,8,10,.9)'; g.lineWidth = 5;
    for (let i = 0; i < 10; i++) {
      let x = rnd() * S, y = rnd() * S; g.beginPath(); r.beginPath(); g.moveTo(x, y); r.moveTo(x, y);
      for (let j = 0; j < 7; j++) { x += rr(-60, 60); y += rr(-60, 60); g.lineTo(x, y); r.lineTo(x, y); }
      g.stroke(); r.stroke();
    }
    for (let i = 0; i < 30000; i++) { const v = rr(90, 210) | 0; r.fillStyle = `rgba(${v},${v},${v},.5)`; r.fillRect(rnd() * S, rnd() * S, 2, 2); }
    const map = tex(c, { repeat: [1 / 18, 1 / 18] });
    const rough = tex(rc, { repeat: [1 / 18, 1 / 18], data: true });
    const shape = new THREE.Shape();
    shape.moveTo(-220, 200); shape.lineTo(300, 200); shape.lineTo(300, -240); shape.lineTo(-220, -240); shape.closePath();
    const hole = new THREE.Path();
    hole.moveTo(0, 0); hole.lineTo(0, -FW); hole.lineTo(L, -FW); hole.lineTo(L, 0); hole.closePath();
    shape.holes.push(hole);
    const gg = new THREE.ShapeGeometry(shape);
    const ground = new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ map, roughnessMap: rough, roughness: 0.85, metalness: 0.08, color: 0xb8bcc8 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.004; ground.receiveShadow = true; ground.name = 'ground';
    root.add(ground);
  }

  // puddles (glossy blobs), outside the field only
  {
    const shapes = [];
    const zones = [[-3.2, L + 5.6, -2.2, -0.25], [-3.2, L + 5.6, FW + 0.25, FW + 2.4], [L + 0.25, L + 5.7, -2, FW + 2.2], [-30, 110, FW + 3.2, FW + 8], [-30, 110, -21.5, -3.4], [-19, -4, -20, 46]];
    const weights = [3, 3, 3, 6, 7, 4];
    const g = new THREE.BufferGeometry();
    const pos = [], idx = [];
    let n = 0;
    for (let zi = 0; zi < zones.length; zi++) for (let k = 0; k < weights[zi]; k++) {
      const [x0, x1, z0, z1] = zones[zi];
      const rx = Math.min(rr(0.5, 2.6), (x1 - x0) / 2), rz = Math.min(rx * rr(0.4, 0.8), (z1 - z0) / 2);
      const cx = rr(x0 + rx, x1 - rx), cz = rr(z0 + rz, z1 - rz);
      if (cx + rx > 0 && cx - rx < L && cz + rz > 0 && cz - rz < FW) continue;
      const seg = 18, base = n;
      pos.push(cx, 0, cz); n++;
      const ph = rnd() * 6;
      for (let s = 0; s < seg; s++) {
        const a = s / seg * TAU, k2 = 1 + 0.22 * Math.sin(a * 3 + ph) + 0.12 * Math.sin(a * 5 + ph * 2);
        pos.push(cx + Math.cos(a) * rx * k2, 0, cz + Math.sin(a) * rz * k2); n++;
      }
      for (let s = 0; s < seg; s++) idx.push(base, base + 1 + ((s + 1) % seg), base + 1 + s);
      shapes.push([cx, cz, rx, rz]);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    const pm = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x07090d, roughness: 0.03, metalness: 0.2, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    pm.position.y = 0.006; pm.receiveShadow = true; pm.name = 'puddles';
    root.add(pm);
  }

  // ------------------------------------------------------------------
  //  THE LOT: walls + fences around the field
  // ------------------------------------------------------------------
  // rail-side low wall (crowd sits on it)
  const RW_Z = -2.6, RW_H = 1.45;
  boxB(B.prop, MX + 3, RW_H / 2, RW_Z - 0.3, L + 14, RW_H, 0.6, 0x4a403b);
  boxB(B.prop, MX + 3, RW_H + 0.07, RW_Z - 0.3, L + 14.2, 0.14, 0.82, 0x8a837a);
  for (const [x0, x1] of [[-4, MX + 3], [MX + 3, L + 10]]) {
    wallFace(x1 - x0, RW_H, 'brick', '#9a4a36', 64, (x0 + x1) / 2, RW_H / 2, RW_Z + 0.005, 0, (g, w, h, ppy) => {
      compose(g, w, h, ppy, { piece: 0.2 });
    });
  }
  // far end hero wall (x = L + 6), corrugated + brick with LOT 9 piece
  const FWX = L + 6, FW_H = 5.2;
  boxB(B.prop, FWX + 0.4, FW_H / 2, MZ, 0.8, FW_H, FW + 14, 0x3a3634);
  boxB(B.prop, FWX + 0.4, FW_H + 0.08, MZ, 1.0, 0.16, FW + 14.2, 0x6f6a64);
  wallFace(FW + 14, FW_H, 'corr', '#3d5566', 64, FWX - 0.005, FW_H / 2, MZ, -Math.PI / 2, (g, w, h, ppy) => {
    // big center production
    buff(g, w * 0.2, h * 0.05, w * 0.6, h * 0.9);
    // backdrop: a city skyline silhouette + sunburst
    g.save();
    const cx = w / 2, cy = h * 0.5;
    for (let i = 0; i < 26; i++) {
      g.fillStyle = i % 2 ? 'rgba(255,46,136,.55)' : 'rgba(25,211,255,.45)';
      const a0 = i / 26 * TAU, a1 = a0 + TAU / 52;
      g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, w * 0.3, a0, a1); g.closePath(); g.fill();
    }
    g.fillStyle = '#14101c';
    for (let x = w * 0.2; x < w * 0.8; x += rr(0.5, 1.2) * ppy) { const bh = rr(0.15, 0.4) * h; g.fillRect(x, h * 0.95 - bh, rr(0.4, 1.0) * ppy, bh); }
    g.restore();
    piece(g, 'LOT 9', w * 0.5, h * 0.48, h * 0.42, PAL[0], { arrows: 3, sparkles: 6 });
    piece(g, 'UHS', w * 0.13, h * 0.5, h * 0.36, PAL[1], { arrows: 2 });
    piece(g, 'NO REFS', w * 0.865, h * 0.5, h * 0.28, PAL[2], { arrows: 1 });
    for (let k = 0; k < 6; k++) tag(g, pick(TAGWORDS), rr(0.02, 0.98) * w, rr(0.12, 0.25) * h, ppy * 0.4, pick(['#fff', '#ffd23f', '#19d3ff']));
    scribbles(g, 0, w, h * 0.75, h * 0.95, 40);
  });
  // basketball-ish wall lamps on top of far wall
  for (let z = -4; z <= FW + 4; z += 8) {
    boxB(B.metal, FWX + 0.2, FW_H + 0.5, z, 0.12, 1.0, 0.12, 0x222428);
    boxB(B.metal, FWX - 0.35, FW_H + 0.95, z, 1.1, 0.1, 0.1, 0x222428);
    cylB(B.metal, FWX - 0.9, FW_H + 0.8, z, 0.32, 0.3, 0x1c1e22, 0, 0, 0, UNIT.cone);
    cylB(B.glow, FWX - 0.9, FW_H + 0.64, z, 0.25, 0.04, G(0xffb060, 5));
  }

  // chain-link texture
  const linkTex = (() => {
    const c = mkCanvas(64, 64), g = c.getContext('2d');
    g.strokeStyle = '#d8dde4'; g.lineWidth = 5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(0, 32); g.lineTo(32, 0); g.lineTo(64, 32); g.lineTo(32, 64); g.closePath(); g.stroke();
    g.beginPath(); g.moveTo(-32, 32); g.lineTo(0, 0); g.moveTo(64, 0); g.lineTo(96, 32); g.moveTo(0, 64); g.lineTo(-32, 32); g.moveTo(64, 64); g.lineTo(96, 32); g.stroke();
    return tex(c, { wrap: true });
  })();
  const fenceMat = (rx, ry) => {
    const t = linkTex.clone(); t.needsUpdate = true; t.repeat.set(rx, ry);
    return new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.45, transparent: false, side: THREE.DoubleSide, metalness: 0.7, roughness: 0.35, color: 0xb8c0cc });
  };
  function fence(x0, z0, x1, z1, h, cast, barbed) {
    const len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(-(z1 - z0), x1 - x0);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, h), fenceMat(len / 0.55, h / 0.55));
    m.position.set((x0 + x1) / 2, h / 2 + 0.05, (z0 + z1) / 2); m.rotation.y = ang;
    m.castShadow = cast; m.receiveShadow = false; root.add(m);
    const n = Math.ceil(len / 3);
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      cylB(cast ? B.metal : B.metalFar, x, (h + 0.3) / 2, z, 0.06, h + 0.3, 0x9aa1aa, 0, 0, 0, UNIT.cyl8);
    }
    for (const y of [h + 0.05, 0.12]) {
      const b = cast ? B.metal : B.metalFar;
      b.add(UNIT.cyl8, M((x0 + x1) / 2, y, (z0 + z1) / 2, 0, ang, Math.PI / 2, 0.045, len, 0.045), 0x9aa1aa);
    }
    if (barbed) {
      for (let s = 0; s < len; s += 0.16) {
        const t = s / len, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
        B.metalFar.add(UNIT.torus, M(x, h + 0.38, z, 0, ang + Math.PI / 2 + 0.35, 0, 0.3, 0.3, 0.3), 0x8c939c);
      }
    }
  }
  const SF_Z = FW + 2.6; // street-side fence
  fence(-3.5, SF_Z, FWX, SF_Z, 3.6, false, false);
  fence(-3.5, RW_Z, -3.5, SF_Z, 4.4, true, true);   // near-end fence (shadow falls onto the field)

  // ------------------------------------------------------------------
  //  CITY BLOCKS: building facades with lit windows
  // ------------------------------------------------------------------
  function facadeTextures(kind) {
    const S = 512, c = mkCanvas(S, S), g = c.getContext('2d'), e = mkCanvas(S, S), eg = e.getContext('2d');
    eg.fillStyle = '#000'; eg.fillRect(0, 0, S, S);
    const cols = kind === 0 ? 4 : 6, rows = kind === 0 ? 4 : 8;
    if (kind === 0) paintBase(g, S, S, S / 10, 'brick', '#b8aaa0');
    else { g.fillStyle = '#9a9ca2'; g.fillRect(0, 0, S, S); for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(0,0,0,${rr(0.02, 0.12)})`; g.fillRect(rnd() * S, rnd() * S, 2, 2); } }
    const cw = S / cols, ch = S / rows;
    for (let r = 0; r < rows; r++) {
      // ledge
      g.fillStyle = 'rgba(210,200,190,.55)'; g.fillRect(0, r * ch + ch - 6, S, 5);
      for (let k = 0; k < cols; k++) {
        const x = k * cw + cw * (kind === 0 ? 0.24 : 0.12), y = r * ch + ch * (kind === 0 ? 0.2 : 0.18);
        const ww = cw * (kind === 0 ? 0.52 : 0.76), wh = ch * (kind === 0 ? 0.6 : 0.62);
        g.fillStyle = '#17181c'; g.fillRect(x - 4, y - 4, ww + 8, wh + 8);           // frame
        if (kind === 0) { g.fillStyle = '#7c736a'; g.fillRect(x - 6, y - 10, ww + 12, 7); g.fillRect(x - 6, y + wh + 3, ww + 12, 6); }
        const lit = rnd();
        if (lit < 0.42) {
          const col = pick(['#ffcf8a', '#ffb35c', '#ffe3a8', '#ffcf8a', '#9fd8ff', '#ff9ad5', '#ffd9a0']);
          const gr = g.createLinearGradient(0, y, 0, y + wh); gr.addColorStop(0, shade(col, 0.75)); gr.addColorStop(1, col);
          g.fillStyle = gr; g.fillRect(x, y, ww, wh);
          const eg2 = eg.createLinearGradient(0, y, 0, y + wh); eg2.addColorStop(0, shade(col, 0.5 * rr(0.6, 1.2))); eg2.addColorStop(1, shade(col, rr(0.7, 1.15)));
          eg.fillStyle = eg2; eg.fillRect(x, y, ww, wh);
          const deco = rnd();
          for (const ctx of [g, eg]) {
            ctx.fillStyle = 'rgba(0,0,0,.6)';
            if (deco < 0.3) for (let b = y; b < y + wh * rr(0.3, 0.9); b += 4) ctx.fillRect(x, b, ww, 2);      // blinds
            else if (deco < 0.55) { ctx.fillRect(x, y, ww * 0.25, wh); ctx.fillRect(x + ww * 0.75, y, ww * 0.25, wh); } // curtains
            else if (deco < 0.7) { ctx.beginPath(); ctx.arc(x + ww * 0.5, y + wh * 0.45, ww * 0.12, 0, TAU); ctx.fill(); ctx.fillRect(x + ww * 0.32, y + wh * 0.58, ww * 0.36, wh * 0.42); } // someone home
          }
        } else {
          const gr = g.createLinearGradient(0, y, 0, y + wh); gr.addColorStop(0, '#243052'); gr.addColorStop(1, '#0b0e18');
          g.fillStyle = gr; g.fillRect(x, y, ww, wh);
          if (rnd() < 0.15) { eg.fillStyle = 'rgba(60,140,255,.35)'; eg.fillRect(x, y, ww, wh); } // tv glow
        }
        g.fillStyle = '#17181c'; g.fillRect(x + ww / 2 - 2, y, 4, wh); g.fillRect(x, y + wh * 0.5 - 2, ww, 4); // mullions
        eg.fillStyle = '#000'; eg.fillRect(x + ww / 2 - 2, y, 4, wh); eg.fillRect(x, y + wh * 0.5 - 2, ww, 4);
        if (kind === 0 && rnd() < 0.2) { g.fillStyle = '#8d9096'; g.fillRect(x + ww * 0.15, y + wh * 0.78, ww * 0.7, wh * 0.26); g.fillStyle = '#55585e'; for (let q = 0; q < 5; q++) g.fillRect(x + ww * 0.2 + q * ww * 0.13, y + wh * 0.82, 2, wh * 0.18); } // AC unit
      }
    }
    // roof patch in the bottom-left corner pixel area for top faces
    g.fillStyle = '#2a2a2e'; g.fillRect(0, S - 8, 8, 8);
    const mt = tex(c, { wrap: true }), et = tex(e, { wrap: true });
    return { mt, et, tileW: kind === 0 ? 10 : 12, tileH: kind === 0 ? 13 : 26 };
  }
  const FAC = [facadeTextures(0), facadeTextures(1)];
  const bld = [{ pos: [], uv: [], col: [], nor: [], idx: [] }, { pos: [], uv: [], col: [], nor: [], idx: [] }];
  const roofs = []; // [x0,x1,z0,z1,h] for rooftop dressing
  function building(x0, x1, z0, z1, h, kind, tint) {
    const D = bld[kind], F = FAC[kind];
    const uo = Math.floor(rnd() * 8) / 4, vo = 0;
    _c.set(tint);
    const quad = (a, b, cc, d, n, uvs, k = 1) => {
      const base = D.pos.length / 3;
      for (const p of [a, b, cc, d]) D.pos.push(...p);
      for (let i = 0; i < 4; i++) { D.nor.push(...n); D.col.push(_c.r * k, _c.g * k, _c.b * k); }
      D.uv.push(...uvs);
      D.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    const tw = F.tileW, th = F.tileH;
    // -z face
    quad([x1, 0, z0], [x0, 0, z0], [x0, h, z0], [x1, h, z0], [0, 0, -1], [uo - x1 / tw, vo, uo - x0 / tw, vo, uo - x0 / tw, vo + h / th, uo - x1 / tw, vo + h / th]);
    // +z face
    quad([x0, 0, z1], [x1, 0, z1], [x1, h, z1], [x0, h, z1], [0, 0, 1], [uo + x0 / tw, vo, uo + x1 / tw, vo, uo + x1 / tw, vo + h / th, uo + x0 / tw, vo + h / th]);
    // -x face
    quad([x0, 0, z0], [x0, 0, z1], [x0, h, z1], [x0, h, z0], [-1, 0, 0], [uo + z0 / tw, vo, uo + z1 / tw, vo, uo + z1 / tw, vo + h / th, uo + z0 / tw, vo + h / th]);
    // +x face
    quad([x1, 0, z1], [x1, 0, z0], [x1, h, z0], [x1, h, z1], [1, 0, 0], [uo - z1 / tw, vo, uo - z0 / tw, vo, uo - z0 / tw, vo + h / th, uo - z1 / tw, vo + h / th]);
    // roof
    const ru = 0.005, rv = 0.005;
    quad([x0, h, z0], [x0, h, z1], [x1, h, z1], [x1, h, z0], [0, 1, 0], [ru, rv, ru, rv, ru, rv, ru, rv], 0.7);
    // cornice / parapet
    boxB(B.far, (x0 + x1) / 2, h + 0.35, z0 + 0.15, x1 - x0 + 0.3, 0.7, 0.5, shade('#' + _c.getHexString(), 0.8));
    boxB(B.far, (x0 + x1) / 2, h + 0.35, z1 - 0.15, x1 - x0 + 0.3, 0.7, 0.5, 0x3a3634);
    roofs.push([x0, x1, z0, z1, h]);
  }
  const TINTS = ['#c26a4a', '#a4553f', '#8a4b3d', '#b5835e', '#7d8596', '#6f6457', '#9b6b5a', '#5d6b7a', '#b06c50', '#c8b39a'];
  // rings of buildings. The title-screen camera orbits at radius ~55-58, height 24, so the
  // inner ring stays low (<= 13) and taller blocks sit outside the orbit.
  const RING = [];
  const insideOrbit = (x, z, k = 1.18) => ((x - MX) / (60 * k)) ** 2 + ((z - MZ) / (52 * k)) ** 2 < 1;
  const row = (axis, a0, a1, b0, b1, hmin, hmax, tag) => {
    for (let a = a0; a < a1;) {
      const w = rr(8, 14), h = rr(hmin, hmax), j = rr(0, 0.6);
      if (axis === 'x') building(a, Math.min(a + w - 0.3, a1), b0 + (tag === 's' ? j : 0), b1 - (tag === 'r' ? j : 0), h, 0, pick(TINTS));
      else building(b0, b1, a, Math.min(a + w - 0.3, a1), h, 0, pick(TINTS));
      if (tag) RING.push([tag, a, Math.min(a + w - 0.3, a1), h]);
      a += w;
    }
  };
  // street side: storefront row (fronts at z = W + 11), then mid-rises behind
  row('x', -36, 118, FW + 11, FW + 36, 6.2, 8.6, 's');
  row('x', -44, 126, FW + 42, FW + 56, 14, 24);
  // rail side: row behind the el (fronts at z = -23), then mid-rises
  row('x', -36, 118, -32, -23, 7, 12.5, 'r');
  row('x', -40, 122, -46, -33, 13, 20);
  // far end (fronts at x = L + 17) and near end (fronts at x = -21)
  row('z', -22, FW + 10.6, L + 17, L + 27, 7, 11);
  row('z', -30, FW + 20, L + 28, L + 40, 13, 21);
  row('z', -22, FW + 10.6, -31, -21, 7, 11);
  row('z', -30, FW + 20, -44, -32, 13, 21);
  // tall towers beyond
  for (let i = 0; i < 46; i++) {
    const a = i / 46 * TAU + rr(-0.05, 0.05);
    const rad = rr(110, 170), cx = MX + Math.cos(a) * rad * 1.15, cz = MZ + Math.sin(a) * rad;
    const w = rr(14, 26), d = rr(14, 26), h = rr(28, 80);
    building(cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2, h, rnd() < 0.6 ? 1 : 0, pick(['#8a8e98', '#6c7280', '#9a8f84', '#5d6370', '#7b6f66']));
  }
  for (let k = 0; k < 2; k++) {
    const D = bld[k]; if (!D.pos.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(D.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(D.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(D.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(D.col, 3));
    g.setIndex(D.idx);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: FAC[k].mt, vertexColors: true, emissive: 0xffffff, emissiveMap: FAC[k].et, emissiveIntensity: 1.5, roughness: 0.85 }));
    m.name = 'buildings' + k; m.receiveShadow = false; root.add(m);
  }

  // storefront strips under the el and along the street, covered in graffiti
  for (const [x0, x1] of [[-34, 6], [6, 46], [46, 86], [86, 116]]) {
    wallFace(x1 - x0, 4.6, pick(['shutter', 'brick', 'corr']), pick(['#7d8796', '#8a5a48', '#4f6a7a', '#6a6f78']), 56, (x0 + x1) / 2, 2.3, -22.95, 0);
    wallFace(x1 - x0, 4.6, pick(['shutter', 'brick', 'block']), pick(['#7d8796', '#8a5a48', '#556b5f', '#6a6f78']), 56, (x0 + x1) / 2, 2.3, FW + 10.9, Math.PI);
  }
  // near/far end lower strips
  wallFace(68, 4.2, 'block', '#5a6a80', 48, -20.95, 2.1, 12, Math.PI / 2);
  // sidewalks + curbs on the street side and under the el
  boxB(B.far, MX, 0.08, FW + 9.6, 170, 0.16, 2.8, 0x5d5a56);
  boxB(B.far, MX, 0.08, -22, 170, 0.16, 2.4, 0x5d5a56);

  // fire escapes (zig-zag) on field-facing fronts, with spectators
  const escapeSpots = [];
  function fireEscape(x, zFace, dir, floors) {
    const b = B.metalFar, col = 0x17181b;
    const depth = 1.25, wdt = 3.6;
    for (let f = 1; f <= floors; f++) {
      const y = f * 3.25 + 0.15, zc = zFace + dir * depth / 2;
      boxB(b, x, y, zc, wdt, 0.07, depth, col);
      boxB(b, x, y + 1.0, zFace + dir * depth, wdt, 0.05, 0.05, col);
      boxB(b, x, y + 0.5, zFace + dir * depth, wdt, 0.03, 0.03, col);
      for (let k = 0; k <= 9; k++) boxB(b, x - wdt / 2 + k * wdt / 9, y + 0.5, zFace + dir * depth, 0.03, 1.0, 0.03, col);
      for (const sx of [-1, 1]) boxB(b, x + sx * wdt / 2, y + 0.5, zc, 0.04, 1.0, depth, col);
      // stairs to the next floor
      if (f < floors) {
        const s = f % 2 ? 1 : -1;
        b.add(UNIT.box, M(x + s * 0.4, y + 1.62, zc, 0, 0, s * Math.atan2(3.25, 2.6), 3.6, 0.07, 0.7), col);
      }
      escapeSpots.push([x, y, zc, dir]);
    }
    // drop ladder
    boxB(b, x + wdt / 2 - 0.4, 2.0, zFace + dir * depth, 0.04, 2.6, 0.04, col);
    boxB(b, x + wdt / 2 - 0.0, 2.0, zFace + dir * depth, 0.04, 2.6, 0.04, col);
  }
  for (const [side, x0, x1, h] of RING) {
    if (rnd() < 0.35) continue;
    const floors = Math.max(1, Math.floor((h - 1.5) / 3.25));
    if (side === 's') fireEscape(x0 + (x1 - x0) * rr(0.3, 0.7), FW + 11, -1, floors);
    else fireEscape(x0 + (x1 - x0) * rr(0.3, 0.7), -23, 1, floors);
  }
  // rooftop water tanks, vents, AC boxes
  for (const [x0, x1, z0, z1, h] of roofs) {
    if (h > 26) { if (rnd() < 0.5) { boxB(B.far, rr(x0 + 3, x1 - 3), h + 1.5, rr(z0 + 3, z1 - 3), rr(3, 6), 3, rr(3, 6), 0x3a3c42); } continue; }
    if (rnd() < 0.45 && !insideOrbit((x0 + x1) / 2, (z0 + z1) / 2) && x1 - x0 > 6 && z1 - z0 > 6) {
      const x = rr(x0 + 2.5, x1 - 2.5), z = rr(z0 + 2.5, z1 - 2.5), base = h + 1.6;
      for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) boxB(B.far, x + a * 1.1, h + 0.8, z + c * 1.1, 0.14, 1.6, 0.14, 0x1d1d20);
      boxB(B.far, x, base, z, 3.2, 0.15, 3.2, 0x2a2420);
      cylB(B.far, x, base + 1.7, z, 1.55, 3.3, 0x5c3c26);
      for (const yy of [0.6, 1.7, 2.8]) cylB(B.far, x, base + yy, z, 1.58, 0.1, 0x2a2420);
      B.far.add(UNIT.cone, M(x, base + 3.95, z, 0, 0, 0, 1.75, 1.2, 1.75), 0x3a2a1e);
    }
    if (h > 26) continue;
    const nItems = 1 + (rnd() * 4 | 0);
    for (let k = 0; k < nItems; k++) {
      const x = rr(x0 + 1.5, x1 - 1.5), z = rr(z0 + 1.5, z1 - 1.5), r = rnd();
      if (r < 0.45) { boxB(B.far, x, h + 0.6, z, rr(1.2, 2.4), 1.2, rr(1.2, 2), 0x6a6e74); boxB(B.far, x, h + 1.22, z, 0.9, 0.05, 0.9, 0x2a2c30); }
      else if (r < 0.7) { cylB(B.far, x, h + 0.7, z, 0.25, 1.4, 0x55585e); cylB(B.far, x, h + 1.45, z, 0.4, 0.12, 0x3a3c40); }
      else if (r < 0.88) { boxB(B.far, x, h + 0.25, z, 2.2, 0.5, 1.4, 0x3a3c40); boxB(B.glow, x, h + 0.52, z, 1.9, 0.04, 1.1, G(pick([0xffd9a0, 0x9fd8ff, 0xff9ad5]), 0.9)); }
      else { for (let q = 0; q < 2; q++) boxB(B.far, x + q * 0.7, h + 0.25, z, 0.5, 0.5, 0.5, pick([0x1f6aff, 0xe4572e, 0xffd23f])); }
    }
  }

  // ------------------------------------------------------------------
  //  ELEVATED RAIL (runs along x behind the rail-side wall)
  // ------------------------------------------------------------------
  const RZN = -11.2, RZF = -18.8, RYB = 9.0, RYT = 10.6, RX0 = -110, RX1 = 200;
  const TRACK_Z = [-13.2, -16.8];
  {
    const steel = 0x2b4f52, steelD = 0x1d3436;
    for (let x = RX0 + 5; x < RX1; x += 15) {
      for (const z of [RZN, RZF]) {
        boxB(B.metalFar, x, RYB / 2, z, 0.8, RYB, 0.8, steel);
        boxB(B.metalFar, x, RYB / 2, z, 1.05, RYB, 0.16, steelD);                      // flange
        boxB(B.far, x, 0.3, z, 1.6, 0.6, 1.6, 0x77726b);                                 // footing
        for (const s of [-1, 1]) B.metalFar.add(UNIT.box, M(x + s * 1.0, RYB - 1.0, z, 0, 0, s * 0.78, 0.22, 2.6, 0.22), steel); // knee braces
      }
      boxB(B.metalFar, x, RYB - 0.4, (RZN + RZF) / 2, 0.7, 0.8, RZN - RZF + 0.8, steel);   // bent cap
      B.metalFar.add(UNIT.box, M(x, RYB * 0.5, (RZN + RZF) / 2, Math.atan2(RYB * 0.7, RZN - RZF), 0, 0, 0.18, 0.18, Math.hypot(RYB * 0.7, RZN - RZF)), steelD); // cross brace
      // sodium lamp under the deck
      boxB(B.metalFar, x + 7.5, RYB - 0.25, RZN + 0.6, 0.5, 0.3, 0.5, 0x1c1c1e);
      boxB(B.glow, x + 7.5, RYB - 0.42, RZN + 0.6, 0.38, 0.04, 0.38, G(0xffa040, 6));
    }
    const len = RX1 - RX0, cx = (RX0 + RX1) / 2;
    for (const z of [RZN, RZF]) boxB(B.metalFar, cx, (RYB + RYT) / 2, z, len, RYT - RYB, 0.4, steel);
    boxB(B.far, cx, RYT - 0.25, (RZN + RZF) / 2, len, 0.35, RZN - RZF - 0.3, 0x3c3a38);    // deck
    for (const tz of TRACK_Z) {
      for (let x = RX0; x < RX1; x += 0.9) boxB(B.far, x, RYT + 0.0, tz, 0.24, 0.16, 2.7, 0x2a2018);
      for (const s of [-0.72, 0.72]) boxB(B.metalFar, cx, RYT + 0.14, tz + s, len, 0.12, 0.09, 0x8f8a84);
    }
    // walkway railing on the field side
    for (let x = RX0; x < RX1; x += 2.5) boxB(B.metalFar, x, RYT + 0.6, RZN + 0.15, 0.06, 1.2, 0.06, steelD);
    boxB(B.metalFar, cx, RYT + 1.2, RZN + 0.15, len, 0.08, 0.08, steelD);
    // girder face texture (rivets, rust, tags) on the field side
    const c = mkCanvas(2048, 136), g = c.getContext('2d');
    paintBase(g, 2048, 136, 85, 'corr', '#2f5a5c');
    g.fillStyle = 'rgba(30,60,62,.9)'; g.fillRect(0, 0, 2048, 136);
    for (let x = 0; x < 2048; x += 85 * 1.5) { g.fillStyle = '#244749'; g.fillRect(x, 0, 14, 136); g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(x, 0, 3, 136); }
    for (let x = 6; x < 2048; x += 16) for (const y of [10, 126]) { g.fillStyle = '#152a2c'; g.beginPath(); g.arc(x, y, 3.5, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(x - 2, y - 2, 2, 2); }
    for (let i = 0; i < 40; i++) { const x = rnd() * 2048; const gr = g.createLinearGradient(0, 0, 0, 136); gr.addColorStop(0, 'rgba(140,70,25,.7)'); gr.addColorStop(1, 'rgba(140,70,25,0)'); g.fillStyle = gr; g.fillRect(x, 0, rr(4, 18), rr(40, 136)); }
    throwie(g, 'UHS', 420, 70, 70, '#e8ecf5');
    throwie(g, 'ZEK', 1150, 72, 60, '#ffd23f');
    piece(g, 'LOT 9', 1650, 70, 62, PAL[1], { cloud: false, arrows: 1 });
    for (let k = 0; k < 6; k++) tag(g, pick(TAGWORDS), rnd() * 2048, rr(40, 100), 34, pick(['#fff', '#ff2e88', '#19d3ff']));
    const gt = tex(c, { wrap: true }); gt.repeat.set(len / 24, 1);
    const gm = new THREE.Mesh(new THREE.PlaneGeometry(len, RYT - RYB), new THREE.MeshStandardMaterial({ map: gt, roughness: 0.6, metalness: 0.35 }));
    gm.position.set(cx, (RYB + RYT) / 2, RZN + 0.205); root.add(gm);
    // column throw-ups facing the field
    for (let x = RX0 + 5; x < RX1; x += 15) {
      if (x < -20 || x > 100 || rnd() < 0.3) continue;
      boxB(B.paint, x, rr(1.2, 2.6), RZN + 0.41, 0.7, rr(0.6, 1.2), 0.02, pick(['#ffd23f', '#ff2e88', '#19d3ff', '#ffffff', '#ff6a1a']));
    }
  }

  // ------------------------------------------------------------------
  //  FLOODLIGHT POLES (sodium) + volumetric beams
  // ------------------------------------------------------------------
  const POLES = [[-7.5, -7.5], [L + 8.5, -7.5], [-7.5, FW + 7.5], [L + 8.5, FW + 7.5]];
  const POLE_H = 17.5;
  const spots = [];
  const beamGeoParts = [];
  for (const [px, pz] of POLES) {
    const tx = MX + (px < MX ? -14 : 14), tz = MZ + (pz < MZ ? -4 : 4);
    const ry = Math.atan2(tx - px, tz - pz);
    B.metalFar.add(UNIT.taper, M(px, POLE_H / 2, pz, 0, 0, 0, 0.36, POLE_H, 0.36), 0x4c5058);
    boxB(B.far, px, 0.35, pz, 1.3, 0.7, 1.3, 0x77726b);
    frame(px, POLE_H, pz, ry, () => {
      boxB(B.metalFar, 0, 0.0, 0.3, 4.6, 0.18, 0.18, 0x2a2c30);
      boxB(B.metalFar, 0, 1.3, 0.3, 4.6, 0.18, 0.18, 0x2a2c30);
      for (const r of [0, 1]) for (let k = 0; k < 3; k++) {
        const lx = -1.5 + k * 1.5, ly = 0.65 + r * 1.3 - 0.65;
        B.metalFar.add(UNIT.box, M(lx, ly + 0.3, 0.75, 0.55, 0, 0, 1.15, 0.85, 0.5), 0x1a1b1e);
        B.glow.add(UNIT.box, M(lx, ly + 0.3 - 0.13, 1.0 + 0.0, 0.55, 0, 0, 0.98, 0.7, 0.04), G(0xffd9a0, 9));
      }
      // ladder
      for (let y = -POLE_H + 1; y < -0.5; y += 0.45) boxB(B.metalFar, 0, y, -0.42, 0.5, 0.04, 0.04, 0x2a2c30);
    });
    const s = new THREE.SpotLight(0xff9a3c, 230, 95, 0.7, 0.7, 1.25);
    s.position.set(px, POLE_H + 0.4, pz); s.target.position.set(tx, 0, tz);
    root.add(s, s.target); spots.push(s);
    // beam cone from lamp toward target (additive, faint)
    const dir = new THREE.Vector3(tx - px, -POLE_H, tz - pz); const blen = dir.length() * 0.85; dir.normalize();
    const cg = new THREE.CylinderGeometry(1.2, 9, blen, 20, 1, true);
    cg.translate(0, -blen / 2, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
    cg.applyQuaternion(q); cg.translate(px, POLE_H + 0.6, pz);
    beamGeoParts.push(cg);
  }
  {
    const pos = [], uv = [], idx = []; let off = 0;
    for (const p of beamGeoParts) {
      pos.push(...p.attributes.position.array); uv.push(...p.attributes.uv.array);
      for (const i of p.index.array) idx.push(i + off); off += p.attributes.position.count;
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); bg.setIndex(idx);
    const beamMat = new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color(1.0, 0.55, 0.2) }, opacity: { value: 0.22 } },
      vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 color; uniform float opacity; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(abs(dot(normalize(vN), normalize(vV))), 2.2); float h = vUv.y * vUv.y; gl_FragColor = vec4(color * opacity * f * h, 1.0); }',
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    bg.computeVertexNormals();
    const beams = new THREE.Mesh(bg, beamMat);
    beams.name = 'beams'; beams.renderOrder = 5; root.add(beams);
  }

  // ------------------------------------------------------------------
  //  PROPS
  // ------------------------------------------------------------------
  // burning barrels
  const BARRELS = [[-5.6, -0.9, false], [L + 3.6, -1.1, true], [L + 3.6, FW + 1.2, true], [26, -6.2, true], [56, FW + 4.6, true], [-12, -14, false]];
  for (const [x, z] of BARRELS) {
    cylB(B.metal, x, 0.62, z, 0.45, 1.24, 0x6b3a1e);
    for (const y of [0.25, 0.62, 1.0]) cylB(B.metal, x, y, z, 0.47, 0.06, 0x3a2414);
    cylB(B.prop, x, 1.15, z, 0.4, 0.06, 0x120a06);
    for (let k = 0; k < 4; k++) boxB(B.prop, x + rr(-0.2, 0.2), 1.22, z + rr(-0.2, 0.2), 0.7, 0.1, 0.1, 0x241a12, rnd() * 3);
  }
  // dumpsters
  function dumpster(x, z, ry, col) {
    frame(x, 0, z, ry, () => {
      boxB(B.gloss, 0, 0.85, 0, 2.9, 1.4, 1.6, col);
      boxB(B.gloss, 0, 1.6, -0.05, 3.0, 0.1, 1.75, shade(col, 0.6), 0, -0.12);
      for (const s of [-1, 1]) { boxB(B.metal, s * 1.2, 0.85, 0.82, 0.12, 1.3, 0.06, 0x222222); cylB(B.metal, s * 1.15, 0.1, 0.55, 0.1, 0.12, 0x111111, Math.PI / 2); }
      boxB(B.paint, 0.2, 0.95, 0.805, 1.2, 0.35, 0.01, 0xf2f2f2);
    });
    for (let i = 0; i < 4; i++) sphB(B.prop, x + rr(-1.8, 1.8), 0.28, z + rr(1.0, 1.6) * (rnd() < 0.5 ? 1 : -1) * 0.8, rr(0.35, 0.5), rr(0.25, 0.35), rr(0.3, 0.45), 0x111214);
  }
  dumpster(L + 4.6, 4.5, -Math.PI / 2, '#1f6a4a');
  dumpster(-7, -6, 0.2, '#1e4f8a');
  dumpster(18, FW + 7.8, Math.PI, '#2b6b4a');
  // couch on the far apron + speaker stack
  frame(L + 4.2, 0, 24, -Math.PI / 2, () => {
    boxB(B.prop, 0, 0.3, 0, 2.6, 0.45, 0.95, 0xc4581f);
    boxB(B.prop, 0, 0.8, -0.38, 2.6, 0.75, 0.25, 0xb34e1b);
    for (const s of [-1, 1]) boxB(B.prop, s * 1.25, 0.62, 0, 0.24, 0.45, 0.95, 0xa8481a);
    for (const s of [-0.62, 0.62]) boxB(B.prop, s, 0.57, 0.05, 1.18, 0.12, 0.8, 0xd8692c);
  });
  frame(L + 4.4, 0, 31.5, -Math.PI / 2, () => {
    for (const [sx, sy, w, h] of [[-0.75, 0.6, 1.3, 1.2], [0.75, 0.6, 1.3, 1.2], [0, 1.75, 1.4, 1.1], [-0.7, 2.6, 0.7, 0.6], [0.7, 2.6, 0.7, 0.6]]) {
      boxB(B.prop, sx, sy, 0, w, h, 0.9, 0x141416);
      cylB(B.metal, sx, sy - h * 0.12, 0.46, Math.min(w, h) * 0.32, 0.04, 0x2a2a30, Math.PI / 2);
      cylB(B.glow, sx, sy - h * 0.12, 0.48, Math.min(w, h) * 0.1, 0.02, G(0x19d3ff, 3), Math.PI / 2);
    }
  });
  // cones at end zone corners
  for (const x of [0, EZ, L - EZ, L]) for (const z of [-0.8, FW + 0.8]) {
    boxB(B.prop, x, 0.03, z, 0.55, 0.06, 0.55, 0xe4572e);
    B.prop.add(UNIT.cone, M(x, 0.42, z, 0, 0, 0, 0.22, 0.75, 0.22), 0xff6a1a);
    cylB(B.prop, x, 0.5, z, 0.15, 0.1, 0xf4f4f4);
  }
  // tire stacks + pallets + crates
  for (const [x, z, n] of [[-6.5, 33, 4], [L + 4.2, 36.5, 3], [-8, 2, 2], [38, -9.5, 3]]) for (let i = 0; i < n; i++) B.prop.add(UNIT.tire, M(x, 0.18 + i * 0.34, z, Math.PI / 2, 0, 0, 0.38, 0.38, 0.38), 0x141414);
  for (const [x, z, r] of [[-6.5, -3.8, 0.3], [L + 4, 14.8, 1.4], [44, FW + 7.5, 0.2]]) for (let i = 0; i < 3; i++) {
    frame(x, i * 0.15, z, r + rr(-0.1, 0.1), () => { for (let k = 0; k < 5; k++) boxB(B.prop, -0.5 + k * 0.25, 0.07, 0, 0.18, 0.04, 1.2, 0x8a6a44); boxB(B.prop, 0, 0.02, 0, 1.2, 0.05, 1.2, 0x5a4428); });
  }
  for (let i = 0; i < 14; i++) { const x = rr(0, L), z = rr(-8.5, -4); const s = 0.42; boxB(B.prop, x, s / 2, z, s, s, s, pick([0x1f6aff, 0xe4572e, 0x2ecc71, 0xffd23f]), rnd()); }
  // street lamps along the sidewalk (cobra heads, glow only)
  for (let x = -25; x < 110; x += 24) {
    B.metalFar.add(UNIT.cyl8, M(x, 4.5, FW + 9.0, 0, 0, 0, 0.12, 9, 0.12), 0x3a3d42);
    boxB(B.metalFar, x, 9, FW + 8.2, 0.12, 0.12, 1.8, 0x3a3d42);
    boxB(B.metalFar, x, 8.95, FW + 7.2, 0.5, 0.2, 0.9, 0x2a2c30);
    boxB(B.glow, x, 8.83, FW + 7.2, 0.4, 0.04, 0.7, G(0xffa040, 7));
  }
  // hydrant
  cylB(B.gloss, 30, 0.4, FW + 8.8, 0.16, 0.8, 0xd62828); sphB(B.gloss, 30, 0.82, FW + 8.8, 0.17, 0.12, 0.17, 0xd62828);
  // bleacher behind the street fence
  for (let r = 0; r < 3; r++) { boxB(B.metal, 38, 0.25 + r * 0.38, FW + 4.2 + r * 0.75, 16, 0.08, 0.7, 0x9aa1aa); boxB(B.metal, 38, 0.12 + r * 0.19, FW + 4.2 + r * 0.75 + 0.3, 16, 0.24 + r * 0.38, 0.05, 0x5a5f66); }

  // the van (near end) and a lowrider
  function van(x, z, ry, col) {
    frame(x, 0, z, ry, () => {
      boxB(B.gloss, 0, 1.35, -0.3, 2.1, 1.9, 4.2, col);            // box
      boxB(B.gloss, 0, 1.0, 2.25, 2.0, 1.2, 1.1, col);              // hood
      boxB(B.glass, 0, 1.75, 1.82, 1.8, 0.7, 0.05, 0x0a0f18, 0, -0.35);
      for (const s of [-1, 1]) boxB(B.glass, s * 1.055, 1.85, 1.2, 0.03, 0.55, 0.9, 0x0a0f18);
      boxB(B.prop, 0, 0.55, -0.3, 2.14, 0.25, 4.3, 0x18191c);
      boxB(B.prop, 0, 0.52, 2.8, 2.1, 0.3, 0.12, 0x555a60);
      for (const s of [-0.75, 0.75]) boxB(B.glow, s, 1.0, 2.81, 0.35, 0.18, 0.02, G(0xfff2d0, 6));
      for (const s of [-0.85, 0.85]) boxB(B.glow, s, 1.4, -2.42, 0.18, 0.4, 0.02, G(0xff2020, 3));
      for (const [wx, wz] of [[-1, 1.7], [1, 1.7], [-1, -1.6], [1, -1.6]]) { cylB(B.prop, wx, 0.42, wz, 0.42, 0.3, 0x0d0d0f, 0, 0, Math.PI / 2); cylB(B.metal, wx * 1.07, 0.42, wz, 0.22, 0.05, 0xb0b5bc, 0, 0, Math.PI / 2); }
      boxB(B.metal, 0, 2.38, -0.4, 1.7, 0.08, 3.2, 0x2a2c30); // roof rack
    });
  }
  van(-10.5, 9, Math.PI * 0.03, '#d8dde2');
  // van side graffiti panel
  wallFace(3.8, 1.5, 'concrete', '#d0d6dc', 80, -9.42, 1.45, 8.7, Math.PI / 2, (g, w, h, ppy) => {
    g.fillStyle = '#d8dde2'; g.fillRect(0, 0, w, h);
    piece(g, 'UHS', w * 0.5, h * 0.5, h * 0.5, PAL[2], { arrows: 2 });
  }).position.y = 1.45;
  function car(x, z, ry, col) {
    frame(x, 0, z, ry, () => {
      boxB(B.gloss, 0, 0.62, 0, 1.95, 0.6, 4.9, col);
      boxB(B.gloss, 0, 1.12, -0.35, 1.7, 0.45, 2.3, col);
      boxB(B.glass, 0, 1.12, -0.35, 1.72, 0.36, 2.0, 0x0a0f18);
      for (const [wx, wz] of [[-0.9, 1.6], [0.9, 1.6], [-0.9, -1.6], [0.9, -1.6]]) { cylB(B.prop, wx, 0.36, wz, 0.36, 0.26, 0x0d0d0f, 0, 0, Math.PI / 2); cylB(B.glow, wx * 1.09, 0.36, wz, 0.2, 0.03, G(0xff2e88, 1.6), 0, 0, Math.PI / 2); }
      for (const s of [-0.7, 0.7]) boxB(B.glow, s, 0.7, 2.46, 0.32, 0.14, 0.02, G(0xfff2d0, 5));
      for (const s of [-0.75, 0.75]) boxB(B.glow, s, 0.72, -2.46, 0.36, 0.12, 0.02, G(0xff1a1a, 3));
    });
  }
  car(-11.5, 27, -0.18, '#6a1fb0');

  // manholes
  const MANHOLES = [[-9, 19], [L + 3, 12], [33, -7.8], [64, FW + 6.2], [-16, -8], [98 - 6, 40]];
  for (const [x, z] of MANHOLES) { cylB(B.metal, x, 0.012, z, 0.62, 0.03, 0x1b1c1f); cylB(B.metal, x, 0.02, z, 0.5, 0.03, 0x2a2b2f); }

  // ------------------------------------------------------------------
  //  NEON SIGNS (atlas, additive) + light pools on the ground
  // ------------------------------------------------------------------
  const NEON = (() => {
    const W = 2048, H = 1024, c = mkCanvas(W, H), g = c.getContext('2d');
    const rects = {};
    function sign(name, x, y, w, h, text, col, core, opts2 = {}) {
      rects[name] = [x / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H];
      g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      let fs = opts2.fs || h * 0.62;
      g.font = `${fs}px ${FONT}`;
      while (g.measureText(text).width > w * 0.86) { fs *= 0.94; g.font = `${fs}px ${FONT}`; }
      const cx = x + w / 2, cy = y + h / 2 + fs * 0.04;
      if (opts2.frame) { g.strokeStyle = col; g.lineWidth = 10; g.shadowColor = col; g.shadowBlur = 30; g.strokeRect(x + 18, y + 18, w - 36, h - 36); g.strokeStyle = core; g.lineWidth = 3; g.shadowBlur = 0; g.strokeRect(x + 18, y + 18, w - 36, h - 36); }
      for (const [lw, blur, a] of [[fs * 0.2, fs * 0.5, 0.55], [fs * 0.1, fs * 0.2, 0.9]]) { g.shadowColor = col; g.shadowBlur = blur; g.strokeStyle = col; g.globalAlpha = a; g.lineWidth = lw; g.strokeText(text, cx, cy); }
      g.globalAlpha = 1; g.shadowBlur = 0; g.strokeStyle = core; g.lineWidth = fs * 0.035; g.strokeText(text, cx, cy);
      g.restore();
    }
    sign('lot9', 0, 0, 1024, 384, 'LOT 9', '#19d3ff', '#e8fdff', { frame: true });
    sign('uhs', 1024, 0, 1024, 384, 'UHS', '#ff2e88', '#ffe6f3', { frame: true });
    sign('norefs', 0, 384, 1024, 256, 'NO REFS', '#ff7a1a', '#fff0d8');
    sign('open', 1024, 384, 1024, 256, 'OPEN LATE', '#19d3ff', '#eaffff');
    sign('block', 0, 640, 1024, 256, 'BLOCK PARTY', '#ffd23f', '#fffbe0');
    sign('street', 1024, 640, 1024, 256, 'STREET', '#a46bff', '#f3eaff');
    // plain tube strip
    rects.tubeC = [0.01, 1 - 1000 / H, 0.49, 1 - 920 / H];
    rects.tubeM = [0.51, 1 - 1000 / H, 0.99, 1 - 920 / H];
    for (const [x0, col, core] of [[0, '#19d3ff', '#e8fdff'], [1024, '#ff2e88', '#ffe6f3']]) {
      g.save(); g.shadowColor = col; g.shadowBlur = 24; g.fillStyle = col; g.globalAlpha = 0.7; g.fillRect(x0 + 20, 952, 984, 16); g.globalAlpha = 1; g.shadowBlur = 0; g.fillStyle = core; g.fillRect(x0 + 20, 957, 984, 6); g.restore();
    }
    return { t: tex(c), rects };
  })();
  const neonBatch = new Batch(new THREE.MeshBasicMaterial({ map: NEON.t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(2.4, 2.4, 2.4), side: THREE.DoubleSide }), { recv: false });
  const neonQuad = (name, x, y, z, w, h, ry, b = neonBatch) => b.add(UNIT.plane, M(x, y, z, 0, ry, 0, w, h, 1), 0xffffff, NEON.rects[name]);
  // rooftop billboard on the street-side row, facing the field
  function billboard(x, z, name, w, h, b = neonBatch) {
    const y = 10.2;
    for (const dx of [-w * 0.35, w * 0.35]) { boxB(B.metalFar, x + dx, 7.4, z + 0.3, 0.18, 6, 0.18, 0x1d1e22); B.metalFar.add(UNIT.box, M(x + dx, 8.2, z + 1.2, -0.6, 0, 0, 0.12, 0.12, 2.6), 0x1d1e22); }
    boxB(B.far, x, y, z + 0.18, w + 0.5, h + 0.6, 0.2, 0x121218);
    for (let k = 0; k < 4; k++) { boxB(B.metalFar, x - w * 0.375 + k * w * 0.25, y - h / 2 - 0.45, z - 0.25, 0.2, 0.12, 0.3, 0x1d1e22); }
    neonQuad(name, x, y, z, w, h, Math.PI, b);
  }
  // backing boards (dark) so neon reads against walls
  neonQuad('lot9', FWX - 0.08, FW_H + 2.0, MZ, 9, 3.4, -Math.PI / 2);
  boxB(B.far, FWX + 0.1, FW_H + 2.0, MZ, 0.25, 3.6, 9.4, 0x15151b);
  for (const z of [MZ - 3.5, MZ + 3.5]) boxB(B.metalFar, FWX + 0.2, FW_H + 0.5, z, 0.15, 1.0, 0.15, 0x222428);
  neonQuad('uhs', 30, 6.6, -22.85, 7, 2.6, 0);
  neonQuad('open', 62, 5.4, -22.85, 5.5, 1.4, 0);
  billboard(70, FW + 12.5, 'block', 8, 2.0);
  neonQuad('street', -20.6, 7.5, 22, 7.5, 1.9, Math.PI / 2);
  neonQuad('tubeC', MX + 3, RW_H + 0.2, RW_Z + 0.12, L + 12, 0.18, 0);
  neonQuad('tubeM', FWX - 0.1, 0.55, MZ, FW + 13.5, 0.2, -Math.PI / 2);
  neonQuad('tubeC', 30, 4.85, -22.85, 40, 0.22, 0);
  neonQuad('tubeM', 40, 4.85, FW + 10.75, 60, 0.22, Math.PI);
  // the flickering one
  const flickMat = neonBatch.mat.clone();
  const flickBatch = new Batch(flickMat, { recv: false });
  billboard(14, FW + 12.5, 'norefs', 8.5, 2.1, flickBatch);
  // bodega window glow under the el
  boxB(B.glow, 62, 2.2, -22.93, 6, 2.6, 0.02, G(0xbfe8ff, 1.5));
  for (let k = 0; k < 4; k++) boxB(B.far, 59.6 + k * 1.6, 2.2, -22.9, 0.1, 2.6, 0.05, 0x111111);

  // ground light pools (additive radial decals)
  const poolTex = (() => { const c = mkCanvas(128, 128), g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return tex(c, { data: true }); })();
  const poolBatch = new Batch(new THREE.MeshBasicMaterial({ map: poolTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4 }), { recv: false });
  const pool = (x, z, r, col, k) => { if (x + r > 0 && x - r < L && z + r > 0 && z - r < FW) return; poolBatch.add(UNIT.plane, M(x, 0.02, z, -Math.PI / 2, 0, 0, r * 2, r * 2, 1), G(col, k)); };
  for (let x = -25; x < 110; x += 24) pool(x, FW + 7.2, 5, 0xff8a30, 0.22);
  for (let x = RX0 + 12.5; x < RX1; x += 15) if (x > -40 && x < 130) pool(x, RZN + 1.5, 4.2, 0xff8a30, 0.2);
  pool(62, -20.5, 4, 0x6fd0ff, 0.25);
  pool(30, -20.8, 3.5, 0xff2e88, 0.22);
  pool(FWX - 1.6, MZ, 4.5, 0x19d3ff, 0.18);
  for (const [x, z, lit] of BARRELS) pool(x, z, 3.4, 0xff7a20, 0.3);

  // ------------------------------------------------------------------
  //  TRAIN
  // ------------------------------------------------------------------
  const CAR_L = 17, CAR_W = 3.1, CAR_H = 3.3, CARS = 5, GAP = 0.9;
  const TRAIN_LEN = CARS * CAR_L + (CARS - 1) * GAP;
  const train = new THREE.Group(); train.name = 'train'; root.add(train);
  {
    const W = 1024, H = 512, c = mkCanvas(W, H), g = c.getContext('2d'), e = mkCanvas(W, H), eg = e.getContext('2d');
    eg.fillStyle = '#000'; eg.fillRect(0, 0, W, H);
    const side = (y0, graf) => {
      const h = 200;
      // ribbed stainless
      for (let y = y0; y < y0 + h; y += 4) { g.fillStyle = (y / 4) % 2 ? '#a9b0b8' : '#8d949c'; g.fillRect(0, y, W, 4); }
      g.fillStyle = '#5c6168'; g.fillRect(0, y0 + h - 22, W, 22);
      // livery stripe
      g.fillStyle = '#19d3ff'; g.fillRect(0, y0 + 128, W, 10); g.fillStyle = '#ff2e88'; g.fillRect(0, y0 + 140, W, 6);
      // windows + doors
      for (let k = 0; k < 8; k++) {
        const x = 40 + k * 120, isDoor = k % 3 === 1;
        if (isDoor) {
          g.fillStyle = '#6d737b'; g.fillRect(x - 10, y0 + 22, 84, 160); g.fillStyle = '#1a1d22'; g.fillRect(x + 31, y0 + 22, 2, 160);
          for (const dx of [0, 40]) { g.fillStyle = '#dff4ff'; g.fillRect(x + dx, y0 + 40, 28, 56); eg.fillStyle = '#cfeeff'; eg.fillRect(x + dx, y0 + 40, 28, 56); }
        } else {
          g.fillStyle = '#20242b'; g.fillRect(x - 6, y0 + 34, 92, 74);
          g.fillStyle = '#e8f6ff'; g.fillRect(x, y0 + 40, 80, 62);
          eg.fillStyle = '#d8f0ff'; eg.fillRect(x, y0 + 40, 80, 62);
          for (let p = 0; p < 2; p++) if (rnd() < 0.7) { // riders
            const px = x + 12 + p * 38 + rr(-4, 4);
            for (const ctx of [g, eg]) { ctx.fillStyle = 'rgba(10,12,18,.85)'; ctx.beginPath(); ctx.arc(px + 8, y0 + 66, 8, 0, TAU); ctx.fill(); ctx.fillRect(px - 2, y0 + 75, 20, 27); }
          }
        }
      }
      if (graf) {
        throwie(g, 'KAOS', 260, y0 + 150, 58, '#ffd23f');
        piece(g, 'NITE', 720, y0 + 150, 52, PAL[2], { cloud: false, arrows: 1, sparkles: 1 });
        for (let k = 0; k < 6; k++) tag(g, pick(TAGWORDS), rnd() * W, y0 + rr(20, 120), 26, pick(['#111', '#ff2e88', '#fff']));
      } else {
        g.font = `30px ${FONT}`; g.fillStyle = '#0e2a40'; g.fillText('LOT 9 LINE', 640, y0 + 175);
      }
    };
    side(0, false); side(200, true);
    // ends: front (headlights + destination) and rear
    const end = (x0, front) => {
      g.fillStyle = '#9aa1a9'; g.fillRect(x0, 400, 256, 112);
      g.fillStyle = '#1b1f26'; g.fillRect(x0 + 40, 410, 176, 50);
      if (front) {
        g.fillStyle = '#ff9a2e'; g.font = `22px ${FONT}`; g.textAlign = 'center'; g.fillText('9 EXP', x0 + 128, 444);
        eg.fillStyle = '#ff9a2e'; eg.font = `22px ${FONT}`; eg.textAlign = 'center'; eg.fillText('9 EXP', x0 + 128, 444);
        for (const hx of [x0 + 40, x0 + 196]) { g.fillStyle = '#fff'; g.beginPath(); g.arc(hx + 10, 488, 12, 0, TAU); g.fill(); eg.fillStyle = '#fff'; eg.beginPath(); eg.arc(hx + 10, 488, 12, 0, TAU); eg.fill(); }
      } else {
        for (const hx of [x0 + 40, x0 + 196]) { g.fillStyle = '#ff2020'; g.fillRect(hx, 480, 22, 14); eg.fillStyle = '#ff2020'; eg.fillRect(hx, 480, 22, 14); }
      }
    };
    end(0, true); end(256, false);
    const mt = tex(c), et = tex(e);
    const sb = new Batch(new THREE.MeshStandardMaterial({ map: mt, emissive: 0xffffff, emissiveMap: et, emissiveIntensity: 2.2, roughness: 0.35, metalness: 0.55 }), { recv: false });
    const bb = new Batch(vc({ roughness: 0.4, metalness: 0.6 }), { recv: false });
    const rectA = [0, 1 - 200 / 512, 1, 1], rectB = [0, 1 - 400 / 512, 1, 1 - 200 / 512];
    const rectF = [0, 0, 0.25, 112 / 512], rectR = [0.25, 0, 0.5, 112 / 512];
    for (let i = 0; i < CARS; i++) {
      const cx = -CAR_L / 2 - i * (CAR_L + GAP), y = 1.0 + CAR_H / 2;
      const r = i % 2 ? rectB : rectA;
      sb.add(UNIT.plane, M(cx, y, CAR_W / 2 + 0.01, 0, 0, 0, CAR_L, CAR_H * 0.98, 1), 0xffffff, r);
      sb.add(UNIT.plane, M(cx, y, -CAR_W / 2 - 0.01, 0, Math.PI, 0, CAR_L, CAR_H * 0.98, 1), 0xffffff, r);
      if (i === 0) sb.add(UNIT.plane, M(0.01, y, 0, 0, Math.PI / 2, 0, CAR_W, CAR_H, 1), 0xffffff, rectF);
      if (i === CARS - 1) sb.add(UNIT.plane, M(cx - CAR_L / 2 - 0.01, y, 0, 0, -Math.PI / 2, 0, CAR_W, CAR_H, 1), 0xffffff, rectR);
      boxB(bb, cx, y, 0, CAR_L - 0.02, CAR_H, CAR_W - 0.02, 0x9aa1a9);
      boxB(bb, cx, y + CAR_H / 2 + 0.12, 0, CAR_L - 1, 0.24, CAR_W - 0.5, 0x7d848c);
      for (const s of [-1, 1]) boxB(bb, cx + s * CAR_L * 0.3, y + CAR_H / 2 + 0.35, 0, 2.2, 0.35, 1.4, 0x5a6068);
      for (const s of [-1, 1]) boxB(bb, cx + s * CAR_L * 0.33, 0.55, 0, 2.6, 0.7, CAR_W - 0.6, 0x1a1b1e);
      boxB(bb, cx, 0.75, 0, CAR_L * 0.5, 0.5, CAR_W - 0.8, 0x2a2b2e);
    }
    const sm = sb.build('trainSides'), bm = bb.build('trainBody');
    train.add(sm, bm);
    train.position.set(-400, RYT + 0.15, TRACK_Z[0]);
  }
  const trainLight = new THREE.PointLight(0xbfe4ff, 0, 42, 1.6);
  root.add(trainLight);

  // ------------------------------------------------------------------
  //  PARTICLES: steam (normal) and fire/embers (additive)
  // ------------------------------------------------------------------
  const softTex = (() => { const c = mkCanvas(64, 64), g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return tex(c, { data: true }); })();
  function particleSystem(n, additive) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3), size = new Float32Array(n), col = new Float32Array(n * 4);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aCol', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: softTex }, scale: { value: 1400 } }]),
      vertexShader: [
        'attribute float aSize; attribute vec4 aCol; varying vec4 vCol; uniform float scale;',
        '#include <fog_pars_vertex>',
        'void main(){ vCol = aCol; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);',
        ' gl_Position = projectionMatrix * mvPosition; gl_PointSize = aSize * scale / max(0.5, -mvPosition.z);',
        '#include <fog_vertex>',
        '}'].join('\n'),
      fragmentShader: [
        'uniform sampler2D map; varying vec4 vCol;',
        '#include <fog_pars_fragment>',
        'void main(){ float a = texture2D(map, gl_PointCoord).a * vCol.a; if (a < 0.003) discard; gl_FragColor = vec4(vCol.rgb, a);',
        '#include <fog_fragment>',
        '}'].join('\n'),
      transparent: true, depthWrite: false, fog: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; root.add(pts);
    return { pts, pos, size, col, geo, mat, n, p: Array.from({ length: n }, () => ({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, src: 0 })) };
  }
  const STEAM_SRC = MANHOLES.map(([x, z]) => [x, 0.05, z, 1.0]).concat([[FWX - 0.3, FW_H + 0.2, 2, 0.7], [FWX - 0.3, FW_H + 0.2, 34, 0.7]]);
  const steam = particleSystem(STEAM_SRC.length * 40, false);
  const FIRE_SRC = BARRELS.map(([x, z]) => [x, 1.2, z]);
  const fire = particleSystem(FIRE_SRC.length * 34, true);
  steam.p.forEach((p, i) => { p.src = i % STEAM_SRC.length; p.life = rnd() * 5; p.max = 0; });
  fire.p.forEach((p, i) => { p.src = i % FIRE_SRC.length; p.life = 0; p.max = 0; });

  // barrel lights
  const barrelLights = [];
  for (const [x, z, lit] of BARRELS) {
    if (!lit) continue;
    const l = new THREE.PointLight(0xff7a24, 26, 13, 1.7); l.position.set(x, 2.1, z); root.add(l);
    barrelLights.push(l);
  }

  // ------------------------------------------------------------------
  //  CROWD (instanced): torso, head, hat, arms, thighs, shins
  // ------------------------------------------------------------------
  const people = [];
  const SHIRTS = ['#ff6a1a', '#19d3ff', '#ff2e88', '#ffd23f', '#eeeeee', '#1a1a1a', '#d62828', '#7a4dff', '#2ecc71', '#6b6f78', '#1f6aff', '#f4a261', '#111111', '#ffffff'];
  const PANTS = ['#2b3d63', '#151515', '#4a4d55', '#7a6a4a', '#1f2a44', '#3a3a3a'];
  const SKINS = ['#8d5524', '#c68642', '#e0ac69', '#f1c27d', '#ffdbac', '#5c3a1e', '#a0662f'];
  const HATS = ['#111', '#d62828', '#19d3ff', '#fff', '#ff6a1a', '#2b3d63', '#ffd23f'];
  function person(x, y, z, ry, kind) { // kind 0 stand, 1 sit, 2 lean (arms forward)
    people.push({
      x, y, z, ry, kind, ph: rnd() * TAU, amp: rr(0.015, 0.05), hype: rnd(), wave: rnd() < 0.15, hat: rnd() < 0.45,
      shirt: pick(SHIRTS), pants: pick(PANTS), skin: pick(SKINS), hatc: pick(HATS), sc: rr(0.94, 1.08), look: rr(-0.4, 0.4),
    });
  }
  const faceTo = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);
  // rail-side wall sitters
  for (let x = -3; x < L + 9; x += rr(1.0, 2.4)) person(x, RW_H + 0.14 - 0.95, RW_Z - 0.08, rr(-0.25, 0.25), 1);
  // standing behind the rail wall (some on crates)
  for (let i = 0; i < 120; i++) { const x = rr(-6, L + 10), z = rr(-8.8, -3.7); person(x, rnd() < 0.15 ? 0.42 : 0, z, faceTo(x, z, clamp(x, 5, L - 5), MZ) + rr(-0.2, 0.2), rnd() < 0.12 ? 2 : 0); }
  // street side behind the fence + on the bleacher
  for (let i = 0; i < 110; i++) { const x = rr(-3, L + 5), z = rr(SF_Z + 0.55, SF_Z + 4.8); if (x > 30 && x < 46 && z > FW + 3.8) continue; person(x, 0, z, Math.PI + rr(-0.25, 0.25), z < SF_Z + 1.0 ? (rnd() < 0.5 ? 2 : 0) : 0); }
  for (let r = 0; r < 3; r++) for (let x = 30.5; x < 45.5; x += rr(0.8, 1.3)) person(x, 0.29 + r * 0.38, FW + 4.2 + r * 0.75, Math.PI + rr(-0.15, 0.15), 0);
  // far wall top sitters and far apron standers
  for (let z = -5; z < FW + 6; z += rr(1.4, 3.2)) if (Math.abs(z - MZ) > 5.2) person(FWX + 0.05, FW_H + 0.18 - 0.95, z, -Math.PI / 2 + rr(-0.2, 0.2), 1);
  for (let i = 0; i < 16; i++) { const x = rr(L + 1.8, FWX - 0.7), z = rnd() < 0.5 ? rr(-2, 3) : rr(34, 38); person(x, 0, z, faceTo(x, z, MX, MZ), 0); }
  for (const s of [-0.62, 0.62]) person(L + 4.2 + 0.25, 0.58 - 0.83, 24 + s, -Math.PI / 2, 1);   // on the couch
  // near end behind the fence, on the van roof
  for (let i = 0; i < 14; i++) { const x = rr(-8, -4.2), z = rr(-2, FW + 2); person(x, 0, z, Math.PI / 2 + rr(-0.3, 0.3), rnd() < 0.4 ? 2 : 0); }
  for (const dz of [-1.2, 0.4]) person(-10.3, 2.43 - 0.83, 9 + dz, Math.PI / 2, 1);
  // fire escapes
  for (const [x, y, zc, dir] of escapeSpots) { if (rnd() < 0.35) continue; const n = rnd() < 0.5 ? 1 : 2; for (let k = 0; k < n; k++) person(x + rr(-1.4, 1.4), y + 0.04, zc + dir * 0.1, dir > 0 ? 0 : Math.PI, rnd() < 0.5 ? 2 : 0); }
  // rooftops of the near ring, at the parapet
  for (const [side, x0, x1, h] of RING) { if (rnd() < 0.55) continue; const n = 1 + (rnd() * 3 | 0); for (let k = 0; k < n; k++) person(rr(x0 + 1, x1 - 1), h, side === 's' ? FW + 11.8 : -24, side === 's' ? Math.PI : 0, 0); }

  const N = people.length;
  function mergedGeo(parts) { const b = new Batch(null); for (const [g, m] of parts) b.add(g, m, 0xffffff); const mm = b.build(); return mm.geometry; }
  _o.position.set(0, 0, 0);
  const geoTorso = mergedGeo([[new THREE.CylinderGeometry(0.23, 0.19, 0.62, 8), new THREE.Matrix4().makeScale(1.25, 1, 0.8)], [new THREE.SphereGeometry(0.23, 8, 3, 0, TAU, 0, Math.PI / 2), new THREE.Matrix4().makeTranslation(0, 0.3, 0).multiply(new THREE.Matrix4().makeScale(1.25, 0.5, 0.8))]]);
  const geoHead = new THREE.SphereGeometry(0.155, 8, 6); geoHead.scale(1, 1.1, 1);
  const geoHat = mergedGeo([[new THREE.SphereGeometry(0.168, 8, 3, 0, TAU, 0, Math.PI / 2), new THREE.Matrix4()], [new THREE.BoxGeometry(0.26, 0.025, 0.16), new THREE.Matrix4().makeTranslation(0, 0.0, 0.18)]]);
  const armG = new THREE.CylinderGeometry(0.08, 0.065, 0.58, 5);
  const geoArms = mergedGeo([[armG, new THREE.Matrix4().makeTranslation(-0.3, -0.3, 0)], [armG, new THREE.Matrix4().makeTranslation(0.3, -0.3, 0)]]);
  const legG = new THREE.CylinderGeometry(0.105, 0.09, 0.5, 6);
  const geoThighs = mergedGeo([[legG, new THREE.Matrix4().makeTranslation(-0.12, -0.24, 0)], [legG, new THREE.Matrix4().makeTranslation(0.12, -0.24, 0)]]);
  const shinG = new THREE.CylinderGeometry(0.09, 0.075, 0.46, 6);
  const shoeG = new THREE.BoxGeometry(0.16, 0.1, 0.3);
  const geoShins = mergedGeo([[shinG, new THREE.Matrix4().makeTranslation(-0.12, -0.24, 0)], [shinG, new THREE.Matrix4().makeTranslation(0.12, -0.24, 0)], [shoeG, new THREE.Matrix4().makeTranslation(-0.12, -0.46, 0.06)], [shoeG, new THREE.Matrix4().makeTranslation(0.12, -0.46, 0.06)]]);
  const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.0 });
  const skinMat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.0 });
  const mkInst = (geo, mat) => { const m = new THREE.InstancedMesh(geo, mat, N); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.name = 'crowd'; root.add(m); return m; };
  const iTorso = mkInst(geoTorso, crowdMat), iArms = mkInst(geoArms, crowdMat), iHead = mkInst(geoHead, skinMat),
    iHat = mkInst(geoHat, crowdMat), iThigh = mkInst(geoThighs, crowdMat), iShin = mkInst(geoShins, crowdMat);
  for (let i = 0; i < N; i++) {
    const p = people[i];
    iTorso.setColorAt(i, _c.set(p.shirt)); iArms.setColorAt(i, _c.set(p.shirt));
    iHead.setColorAt(i, _c.set(p.skin)); iHat.setColorAt(i, _c.set(p.hatc));
    iThigh.setColorAt(i, _c.set(p.pants)); iShin.setColorAt(i, _c.set(p.pants));
  }
  const _B = new THREE.Matrix4(), _L = new THREE.Matrix4(), _R = new THREE.Matrix4(), _Z = new THREE.Matrix4().makeScale(0, 0, 0);
  const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  function local(x, y, z, rx = 0, ry = 0) { _e.set(rx, ry, 0); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(1, 1, 1); return _L.compose(_p, _q, _s); }
  function updateCrowd(t, cheer) {
    const ch = clamp(cheer, 0, 1);
    for (let i = 0; i < N; i++) {
      const p = people[i];
      const excited = ch > 0 ? ch * (0.55 + 0.45 * p.hype) : 0;
      const idleWave = p.wave && Math.sin(t * 0.6 + p.ph * 3) > 0.6 ? 1 : 0;
      let jump = 0, bob = Math.sin(t * 2.1 + p.ph) * p.amp, sway = Math.sin(t * 1.3 + p.ph) * 0.06;
      if (excited > 0) { jump = Math.abs(Math.sin(t * 8.5 + p.ph)) * (p.kind === 1 ? 0.1 : 0.42) * excited; sway += Math.sin(t * 6 + p.ph) * 0.15 * excited; }
      _e.set(0, p.ry + sway, 0); _q.setFromEuler(_e); _p.set(p.x, p.y + Math.max(0, bob) + jump, p.z); _s.setScalar(p.sc);
      _B.compose(_p, _q, _s);
      iTorso.setMatrixAt(i, _R.multiplyMatrices(_B, local(0, 1.22, 0, p.kind === 1 ? -0.08 : 0.04 * Math.sin(t + p.ph))));
      const headLook = p.look * Math.sin(t * 0.4 + p.ph) + (excited ? 0 : 0);
      iHead.setMatrixAt(i, _R.multiplyMatrices(_B, local(0, 1.74, 0.02, excited * -0.25, headLook)));
      iHat.setMatrixAt(i, p.hat ? _R.multiplyMatrices(_B, local(0, 1.79, 0.02, excited * -0.25, headLook)) : _Z);
      // arms
      let arm = p.kind === 2 ? -1.35 : -0.08;
      if (idleWave) arm = -2.6 + Math.sin(t * 7 + p.ph) * 0.3;
      if (excited > 0) arm = arm + (-2.85 + Math.sin(t * 11 + p.ph) * 0.35 - arm) * Math.min(1, excited * 1.6);
      iArms.setMatrixAt(i, _R.multiplyMatrices(_B, local(0, 1.5, 0, arm)));
      if (p.kind === 1) {
        iThigh.setMatrixAt(i, _R.multiplyMatrices(_B, local(0, 0.95, 0, -Math.PI / 2)));
        iShin.setMatrixAt(i, _R.multiplyMatrices(_B, local(0, 0.95, 0.46, 0.12 + Math.sin(t * 3 + p.ph) * 0.15)));
      } else {
        iThigh.setMatrixAt(i, _R.multiplyMatrices(_B, local(0, 0.95, 0)));
        iShin.setMatrixAt(i, _R.multiplyMatrices(_B, local(0, 0.48, 0)));
      }
    }
    for (const m of [iTorso, iHead, iHat, iArms, iThigh, iShin]) m.instanceMatrix.needsUpdate = true;
  }
  updateCrowd(0, 0);
  for (const m of [iTorso, iHead, iHat, iArms, iThigh, iShin]) if (m.instanceColor) m.instanceColor.needsUpdate = true;

  // ------------------------------------------------------------------
  //  build batches
  // ------------------------------------------------------------------
  for (const [k, b] of Object.entries(B)) { const m = b.build('batch_' + k); if (m) root.add(m); }
  { const m = neonBatch.build('neon'); m.renderOrder = 6; root.add(m); }
  { const m = flickBatch.build('neonFlicker'); m.renderOrder = 6; root.add(m); }
  { const m = poolBatch.build('lightPools'); m.renderOrder = 2; root.add(m); }

  // ------------------------------------------------------------------
  //  environment map for wet reflections: capture the venue itself
  // ------------------------------------------------------------------
  if (renderer) {
    try {
      const pm = new THREE.PMREMGenerator(renderer);
      const cap = new THREE.Scene(); cap.fog = scene.fog; cap.background = scene.background;
      const stand = new THREE.Mesh(new THREE.PlaneGeometry(L, FW), new THREE.MeshStandardMaterial({ color: 0x3a3d41, roughness: 0.8 }));
      stand.rotation.x = -Math.PI / 2; stand.position.set(MX, 0, MZ); root.add(stand);
      const beams = root.getObjectByName('beams'); if (beams) beams.visible = false;
      steam.pts.visible = fire.pts.visible = false;
      scene.remove(root); cap.add(root);
      root.position.set(-MX, -1.6, -MZ); root.updateMatrixWorld(true);
      const rt = pm.fromScene(cap, 0.015, 0.2, 520);
      cap.remove(root); root.position.set(0, 0, 0); scene.add(root); root.remove(stand);
      stand.geometry.dispose(); stand.material.dispose();
      if (beams) beams.visible = true;
      steam.pts.visible = fire.pts.visible = true;
      scene.environment = rt.texture;
      scene.environmentIntensity = 0.5;
      pm.dispose();
    } catch (err) { console.warn('venue env capture failed', err); }
  }

  // ------------------------------------------------------------------
  //  update
  // ------------------------------------------------------------------
  let trainClock = 40 - 7;      // first train ~7 s after load
  let lastT = 0;
  const api = { root, rumble: 0, update, triggerTrain() { trainClock = Math.floor(trainClock / 40) * 40 + 40 - 0.01; } };
  const bufSize = new THREE.Vector2();
  function update(dt, t, state = {}) {
    dt = Math.min(dt || 0, 0.1);
    t = t ?? (lastT + dt); lastT = t;
    const cheer = state.cheer || 0;
    // --- train
    trainClock += dt;
    const lap = Math.floor(trainClock / 40), ph = trainClock - lap * 40;
    const dirSign = lap % 2 ? -1 : 1;
    const SPEED = 46, START = -230;
    const head = START + ph * SPEED;
    if (head < 330) {
      if (dirSign > 0) { train.rotation.y = 0; train.position.set(head, RYT + 0.15, TRACK_Z[0]); }
      else { train.rotation.y = Math.PI; train.position.set(L - head, RYT + 0.15, TRACK_Z[1]); }
      train.visible = true;
      const cxw = dirSign > 0 ? head - TRAIN_LEN / 2 : L - head + TRAIN_LEN / 2;
      const near = clamp(1 - Math.abs(cxw - MX) / 120, 0, 1);
      api.rumble = near * near;
      trainLight.position.set(clamp(cxw, -40, L + 40), RYT + 2.0, TRACK_Z[dirSign > 0 ? 0 : 1] + 2.5);
      trainLight.intensity = near * (70 + (Math.random() < 0.06 ? 160 : 0));
    } else { train.visible = false; api.rumble = 0; trainLight.intensity = 0; }
    // --- fire flicker
    for (let i = 0; i < barrelLights.length; i++) {
      const l = barrelLights[i];
      const f = 0.78 + Math.sin(t * 17 + i * 3) * 0.1 + Math.sin(t * 29 + i) * 0.07 + Math.random() * 0.12;
      l.intensity = 26 * f;
    }
    // neon buzz
    const buzz = Math.sin(t * 0.7) > 0.86 ? (Math.random() < 0.5 ? 0.15 : 1) : 1;
    flickMat.color.setScalar(2.4 * buzz);
    // --- particles
    if (renderer) { renderer.getDrawingBufferSize(bufSize); const s = bufSize.y / 2 / Math.tan(21 * Math.PI / 180); steam.mat.uniforms.scale.value = s; fire.mat.uniforms.scale.value = s; }
    {
      const S = steam;
      for (let i = 0; i < S.n; i++) {
        const p = S.p[i];
        p.life += dt;
        if (p.life >= p.max) {
          const src = STEAM_SRC[p.src];
          p.life = 0; p.max = rr(2.8, 5.0) * src[3] + 0.6; p.x = src[0] + rr(-0.3, 0.3); p.y = src[1]; p.z = src[2] + rr(-0.3, 0.3);
          p.vx = rr(0.1, 0.45); p.vy = rr(0.9, 1.6); p.vz = rr(-0.12, 0.12);
        }
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vy *= 1 - 0.15 * dt;
        const k = p.life / p.max;
        S.pos[i * 3] = p.x; S.pos[i * 3 + 1] = p.y; S.pos[i * 3 + 2] = p.z;
        S.size[i] = 0.5 + k * 3.2;
        const a = Math.sin(Math.PI * Math.min(1, k * 1.15)) * 0.11;
        S.col[i * 4] = 0.42; S.col[i * 4 + 1] = 0.38; S.col[i * 4 + 2] = 0.40; S.col[i * 4 + 3] = a;
      }
      S.geo.attributes.position.needsUpdate = S.geo.attributes.aSize.needsUpdate = S.geo.attributes.aCol.needsUpdate = true;
    }
    {
      const F = fire;
      for (let i = 0; i < F.n; i++) {
        const p = F.p[i];
        p.life += dt;
        const ember = i % 6 === 0;
        if (p.life >= p.max) {
          const src = FIRE_SRC[p.src];
          p.life = 0; p.max = ember ? rr(1.2, 2.4) : rr(0.35, 0.8);
          p.x = src[0] + rr(-0.25, 0.25); p.y = src[1]; p.z = src[2] + rr(-0.25, 0.25);
          p.vx = rr(-0.2, 0.2) + (ember ? 0.3 : 0); p.vy = ember ? rr(1.4, 2.6) : rr(1.3, 2.4); p.vz = rr(-0.2, 0.2);
        }
        if (ember) { p.vx += Math.sin(t * 5 + i) * dt * 1.5; }
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        const k = p.life / p.max;
        F.pos[i * 3] = p.x; F.pos[i * 3 + 1] = p.y; F.pos[i * 3 + 2] = p.z;
        if (ember) {
          F.size[i] = 0.09; F.col[i * 4] = 5; F.col[i * 4 + 1] = 1.8; F.col[i * 4 + 2] = 0.4; F.col[i * 4 + 3] = (1 - k) * (0.5 + 0.5 * Math.sin(t * 30 + i));
        } else {
          F.size[i] = (1.0 - k * 0.7) * 0.95;
          F.col[i * 4] = 4.2; F.col[i * 4 + 1] = 1.1 + 1.6 * (1 - k); F.col[i * 4 + 2] = 0.25 * (1 - k); F.col[i * 4 + 3] = Math.min(1, (1 - k) * 2) * 0.32;
        }
      }
      F.geo.attributes.position.needsUpdate = F.geo.attributes.aSize.needsUpdate = F.geo.attributes.aCol.needsUpdate = true;
    }
    updateCrowd(t, cheer);
  }
  return api;
}
