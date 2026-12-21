// =====================================================================
//  UHS Street 3D — venue #2: "Paul Goode Field", the Presidio, San Francisco.
//  The EAST penalty-box end of the turf field at golden hour: soccer markings,
//  full-size goal + net, black chain-link and ball-stop netting, portable
//  bleachers, team benches, eucalyptus / Monterey cypress all around, cream
//  Presidio buildings with red tile roofs through the trees, and the fog
//  rolling in from the Golden Gate. Procedural only (canvas textures, primitives).
//
//  Same contract as venue.js:
//    export function buildVenue(scene, THREE, opts)
//      -> { root, rumble, update(dt, t, {cheer, shake}), triggerTrain(), dispose(), paintField(g, w, h) }
//    opts = { FIELD_LEN, FIELD_W, EZ, renderer, font }
//  1 unit = 1 yard. The game's play area is x 0..L, z 0..W at y = 0.
//  Compass: +x = east, -x = west, -z = north, +z = south.
//
//  Where the real pitch sits in game coordinates (L = 80, W = 36):
//    east goal line   x = L + 3 = 83   (goal mouth z 14..22, net back to x = 85)
//    penalty box      x 65..83, z -4..40     (its 18-yard line crosses the play area at x = 65)
//    6-yard box       x 77..83, z  8..28
//    penalty spot     (71, 18), penalty arc r = 10 bulging west to x = 61
//    halfway line     x = 28, centre circle r = 10 at (28, 18)
//    touchlines       z = -12 and z = 48   (pitch is 110 x 60 yd; west goal line x = -27)
//    fence            x -33 / 90, z -18 / 54
// =====================================================================

export function buildVenue(scene, THREE, opts = {}) {
  const L = opts.FIELD_LEN ?? 80, FW = opts.FIELD_W ?? 36, EZ = opts.EZ ?? 8;
  const renderer = opts.renderer || null;
  const FONT = opts.font || '"Bungee", "Impact", sans-serif';
  const MX = L / 2, MZ = FW / 2;
  const ANISO = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;

  let seed = 41513;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rr = (a, b) => a + rnd() * (b - a);
  const pick = (a) => a[(rnd() * a.length) | 0];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (t) => t * t * (3 - 2 * t);
  const TAU = Math.PI * 2;
  // deterministic hash (for things that must look the same on two canvases)
  const hash = (i, j, k = 0) => { const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };

  // ---- pitch layout (see header) ----
  const GLX = L + 3, WGX = GLX - 110, HX = (GLX + WGX) / 2;       // east / west goal lines, halfway
  const PZ0 = MZ - 30, PZ1 = MZ + 30;                              // touchlines
  // Optional extra turf west of the full-size pitch for the side field.
  const TX0 = WGX - 6 - (opts.westExtension || 0), TX1 = GLX + 7, TZ0 = PZ0 - 6, TZ1 = PZ1 + 6; // turf edge = fence line
  const CX0 = TX0 - 8, CX1 = TX1 + 9, CZ0 = TZ0 - 8, CZ1 = TZ1 + 8; // painted ground canvas (turf + path + verge)

  const prev = { fog: scene.fog, background: scene.background, environment: scene.environment, envI: scene.environmentIntensity };
  const root = new THREE.Group(); root.name = 'venue';
  scene.add(root);

  // ------------------------------------------------------------------
  //  canvas / texture helpers
  // ------------------------------------------------------------------
  const TEXS = [];
  function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function tex(c, o = {}) {
    const t = new THREE.CanvasTexture(c);
    if (!o.data) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = o.aniso ?? ANISO;
    if (o.repeat || o.wrap) { t.wrapS = t.wrapT = THREE.RepeatWrapping; if (o.repeat) t.repeat.set(o.repeat[0], o.repeat[1]); }
    TEXS.push(t);
    return t;
  }
  function hexRGB(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function shade(h, k) { const [r, g, b] = hexRGB(h); return `rgb(${clamp(r * k, 0, 255) | 0},${clamp(g * k, 0, 255) | 0},${clamp(b * k, 0, 255) | 0})`; }
  function softBlob(g, x, y, rx, ry, col, a) {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(0.55, `rgba(${col},${a * 0.5})`); gr.addColorStop(1, `rgba(${col},0)`);
    g.save(); g.translate(x, y); g.scale(rx, ry); g.fillStyle = gr; g.fillRect(-1, -1, 2, 2); g.restore();
  }

  // ------------------------------------------------------------------
  //  geometry batching: many primitives -> one mesh per material
  // ------------------------------------------------------------------
  const UNIT = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 14, 1),
    cyl8: new THREE.CylinderGeometry(1, 1, 1, 8, 1),
    taper: new THREE.CylinderGeometry(0.62, 1, 1, 7, 1),
    sph: new THREE.SphereGeometry(1, 12, 8),
    cone: new THREE.ConeGeometry(1, 1, 12),
    pyr: new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1, false, Math.PI / 4),   // 1 x 1 square base
    plane: new THREE.PlaneGeometry(1, 1),
  };
  // gable roof prism: ridge along x, footprint 1 x 1, height 1 (y 0..1)
  UNIT.gable = (() => {
    const P = [], N = [], U = [];
    const tri = (a, b, c, n) => { for (const p of [a, b, c]) { P.push(...p); N.push(...n); U.push(p[0] + 0.5, p[2] + 0.5); } };
    const quad = (a, b, c, d, n) => { tri(a, b, c, n); tri(a, c, d, n); };
    const k = 1 / Math.hypot(1, 0.5);
    quad([-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 1, 0], [-0.5, 1, 0], [0, 0.5 * k, k]);
    quad([0.5, 0, -0.5], [-0.5, 0, -0.5], [-0.5, 1, 0], [0.5, 1, 0], [0, 0.5 * k, -k]);
    tri([0.5, 0, 0.5], [0.5, 0, -0.5], [0.5, 1, 0], [1, 0, 0]);
    tri([-0.5, 0, -0.5], [-0.5, 0, 0.5], [-0.5, 1, 0], [-1, 0, 0]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    return g;
  })();
  // lumpy foliage blobs (displaced spheres, sphere normals kept so they shade soft)
  const BLOBS = [0, 1, 2, 3, 4].map((k) => {
    const g = new THREE.SphereGeometry(1, 8, 6), P = g.attributes.position;
    const s1 = k * 1.7 + 0.3, s2 = k * 2.9 + 1.1, s3 = k * 0.77 + 2.2;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      const d = 1 + 0.24 * Math.sin(x * 2.9 + s1) * Math.cos(z * 3.3 + s2) + 0.17 * Math.sin(y * 4.1 + s3 + x * 1.3) + 0.1 * Math.cos(z * 5.3 + s1 * 2);
      P.setXYZ(i, x * d, (y < 0 ? y * 0.72 : y) * d, z * d);
    }
    g.computeBoundingBox();
    return g;
  });
  const _o = new THREE.Object3D();
  const _n3 = new THREE.Matrix3();
  const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _s3 = new THREE.Vector3();
  const _c = new THREE.Color();
  const _up = new THREE.Vector3(0, 1, 0), _q2 = new THREE.Quaternion(), _m2 = new THREE.Matrix4();
  let FRAME = new THREE.Matrix4(), FRAME_YAW = 0;
  const _tmpM = new THREE.Matrix4();
  function M(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    _o.position.set(x, y, z); _o.rotation.set(rx, ry, rz); _o.scale.set(sx, sy, sz); _o.updateMatrix();
    return _tmpM.multiplyMatrices(FRAME, _o.matrix);
  }
  // matrix for a unit cylinder stretched from a to b
  function segM(ax, ay, az, bx, by, bz, r, r2 = r) {
    _v.set(bx - ax, by - ay, bz - az); const len = _v.length(); _v.normalize(); _q2.setFromUnitVectors(_up, _v);
    _m2.compose(_v2.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), _q2, _s3.set(r, len, r2));
    return _tmpM.multiplyMatrices(FRAME, _m2);
  }
  // run fn with a local frame (position + yaw) for composite props
  function frame(x, y, z, ry, fn) {
    const prevF = FRAME, prevY = FRAME_YAW; _o.position.set(x, y, z); _o.rotation.set(0, ry, 0); _o.scale.set(1, 1, 1); _o.updateMatrix();
    FRAME = prevF.clone().multiply(_o.matrix); FRAME_YAW = prevY + ry; fn(); FRAME = prevF; FRAME_YAW = prevY;
  }
  const wpos = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(FRAME);
  class Batch {
    constructor(mat, o = {}) { this.mat = mat; this.parts = []; this.cast = !!o.cast; this.recv = o.recv !== false; this.ao = !!o.ao; this.k = o.k || 1; }
    // grad = [kBottom, kTop]: darken/lighten along the part's own local y (cheap baked AO)
    add(geo, m, color, uvRect, grad) {
      _c.set(color); if (this.k !== 1) _c.multiplyScalar(this.k);
      this.parts.push({ geo, m: m.clone(), r: _c.r, g: _c.g, b: _c.b, uvRect, grad });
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
        let y0 = 0, yh = 1;
        if (p.grad) { if (!p.geo.boundingBox) p.geo.computeBoundingBox(); y0 = p.geo.boundingBox.min.y; yh = Math.max(1e-6, p.geo.boundingBox.max.y - y0); }
        for (let i = 0; i < P.count; i++) {
          let a = 1;
          if (p.grad) a = p.grad[0] + (p.grad[1] - p.grad[0]) * (P.getY(i) - y0) / yh;
          _v.fromBufferAttribute(P, i).applyMatrix4(p.m);
          pos[(vo + i) * 3] = _v.x; pos[(vo + i) * 3 + 1] = _v.y; pos[(vo + i) * 3 + 2] = _v.z;
          if (this.ao) a *= 0.5 + 0.5 * clamp(_v.y / 1.4, 0, 1);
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
  // a free quad a-b-c-d (counter-clockwise seen from the front) with uv repeats
  function quadGeo(a, b, c, d, ur = 1, vr = 1) {
    const g = new THREE.BufferGeometry();
    const n = _v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(_v2.set(d[0] - a[0], d[1] - a[1], d[2] - a[2])).normalize().toArray();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([...n, ...n, ...n, ...n], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, ur, 0, ur, vr, 0, vr], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    return g;
  }

  // ------------------------------------------------------------------
  //  SKY, FOG, SUN
  // ------------------------------------------------------------------
  const FOG_HEX = '#d3cdc3';
  const FOG_COL = new THREE.Color(FOG_HEX);
  scene.fog = new THREE.FogExp2(FOG_COL.getHex(), 0.0043);
  scene.background = FOG_COL.clone();
  // low sun in the west-south-west (a late-afternoon sun over the Pacific side)
  const SUN_ELEV = 27 * Math.PI / 180;
  const SUN_DIR = new THREE.Vector3(-0.866 * Math.cos(SUN_ELEV), Math.sin(SUN_ELEV), 0.5 * Math.cos(SUN_ELEV)).normalize();
  const SHADOW_XZ = [0.866, -0.5], SHADOW_LEN = 1 / Math.tan(SUN_ELEV);   // shadow direction on the ground, length per yard of height
  {
    const W = 4096, H = 2048, HZ = H / 2, c = mkCanvas(W, H), g = c.getContext('2d');
    const PXD = W / 360;                                       // pixels per degree (both axes)
    const azX = (dx, dz) => ((Math.atan2(dz, -dx) / TAU + 1) % 1) * W;   // world direction -> canvas x (three's sphere uv)
    const elY = (deg) => HZ - deg * PXD;
    const gr = g.createLinearGradient(0, 0, 0, HZ);
    gr.addColorStop(0, '#3f6fa8'); gr.addColorStop(0.45, '#6f9cc8'); gr.addColorStop(0.74, '#a9c3d6'); gr.addColorStop(0.9, '#dfd3bf'); gr.addColorStop(1, FOG_HEX);
    g.fillStyle = gr; g.fillRect(0, 0, W, HZ);
    g.fillStyle = FOG_HEX; g.fillRect(0, HZ, W, HZ);
    const wrap = (fn) => { for (const o of [-W, 0, W]) { g.save(); g.translate(o, 0); fn(); g.restore(); } };
    // warm glow around the sun
    const sx = azX(SUN_DIR.x, SUN_DIR.z), sy = elY(SUN_ELEV * 180 / Math.PI);
    wrap(() => {
      softBlob(g, sx, sy + 40, 1500, 620, '255,196,120', 0.55);
      softBlob(g, sx, sy, 620, 420, '255,214,150', 0.6);
      softBlob(g, sx, sy, 190, 190, '255,240,205', 0.8);
    });
    // high cirrus streaks, peach where the sun catches them
    for (let i = 0; i < 70; i++) {
      const x = rnd() * W, y = rr(HZ * 0.18, HZ * 0.78), rw = rr(120, 520), rh = rr(6, 22);
      const warm = Math.max(0, 1 - Math.min(Math.abs(x - sx), W - Math.abs(x - sx)) / 1300);
      const col = `${255},${(236 - warm * 30) | 0},${(226 - warm * 80) | 0}`;
      wrap(() => { g.save(); g.translate(x, y); g.rotate(-0.06); softBlob(g, 0, 0, rw, rh, col, rr(0.1, 0.3)); g.restore(); });
    }
    // Golden Gate Bridge tower tips to the north-west, mostly swallowed by the fog (artistic licence)
    {
      const bx = azX(-0.74, -0.67);
      const tower = (x, top, base, wdt, a) => {
        g.save(); g.globalAlpha = a; g.fillStyle = '#b4483a';
        const yT = elY(top), yB = elY(base), h = yB - yT;
        for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x + s * wdt * 0.5, yB); g.lineTo(x + s * wdt * 0.36, yT); g.lineTo(x + s * wdt * 0.18, yT); g.lineTo(x + s * wdt * 0.26, yB); g.fill(); }
        for (const k of [0.02, 0.2, 0.42, 0.68]) g.fillRect(x - wdt * 0.42, yT + h * k, wdt * 0.84, h * 0.05);
        g.fillStyle = 'rgba(255,190,150,.35)'; g.fillRect(x - wdt * 0.5, yT, wdt * 0.1, h);   // sun-side edge
        g.restore();
      };
      // main cables
      g.save(); g.strokeStyle = 'rgba(176,84,66,.55)'; g.lineWidth = 3;
      const x0 = bx - 80, x1 = bx + 150, yT0 = elY(8.2), yT1 = elY(6.3), yD = elY(2.2);
      g.beginPath(); g.moveTo(x0, yT0); g.quadraticCurveTo((x0 + x1) / 2, yD + 60, x1, yT1); g.stroke();
      g.beginPath(); g.moveTo(x0, yT0); g.quadraticCurveTo(x0 - 80, yD - 10, x0 - 170, yD + 10); g.stroke();
      g.beginPath(); g.moveTo(x1, yT1); g.quadraticCurveTo(x1 + 50, yD - 5, x1 + 110, yD + 6); g.stroke();
      g.restore();
      tower(x0, 8.4, 0.5, 30, 0.85); tower(x1, 6.4, 0.5, 22, 0.7);
    }
    // the fog bank: a thick wall in the west / north-west, thinner tongues elsewhere
    for (let i = 0; i < 520; i++) {
      const x = rnd() * W;
      const dW = Math.min(Math.abs(x - azX(-1, -0.45)), W - Math.abs(x - azX(-1, -0.45))) / (W / 2);   // 0 at the fog's heart
      const top = 3.5 + 9.5 * Math.pow(1 - dW, 1.6) + 2.2 * Math.sin(x * 0.006) + 1.2 * Math.sin(x * 0.021);
      const e = rr(-1.5, top), rw = rr(70, 260), rh = rr(14, 46) * (0.6 + (1 - dW) * 0.6);
      const lit = e > top * 0.55 ? '246,238,226' : '214,208,200';
      wrap(() => softBlob(g, x, elY(e), rw, rh, lit, rr(0.18, 0.42)));
    }
    // seal the horizon line to exactly the fog colour
    const hz = g.createLinearGradient(0, elY(4.5), 0, elY(0.2));
    const [fr, fg, fb] = hexRGB(FOG_HEX);
    hz.addColorStop(0, `rgba(${fr},${fg},${fb},0)`); hz.addColorStop(1, `rgba(${fr},${fg},${fb},1)`);
    g.fillStyle = hz; g.fillRect(0, elY(4.5), W, 4.3 * PXD + 2);
    g.fillStyle = FOG_HEX; g.fillRect(0, elY(0.2), W, H);
    const sky = new THREE.Mesh(new THREE.SphereGeometry(470, 48, 24), new THREE.MeshBasicMaterial({ map: tex(c), side: THREE.BackSide, fog: false, depthWrite: false }));
    sky.position.set(MX, -6, MZ); sky.renderOrder = -10; sky.name = 'sky'; root.add(sky);
  }
  // sun disc (billboard, HDR so it blooms)
  {
    const c = mkCanvas(256, 256), g = c.getContext('2d');
    const halo = g.createRadialGradient(128, 128, 6, 128, 128, 128);
    halo.addColorStop(0, 'rgba(255,244,214,1)'); halo.addColorStop(0.1, 'rgba(255,226,170,.9)'); halo.addColorStop(0.22, 'rgba(255,190,110,.28)'); halo.addColorStop(1, 'rgba(255,160,80,0)');
    g.fillStyle = halo; g.fillRect(0, 0, 256, 256);
    const sun = new THREE.Mesh(new THREE.PlaneGeometry(150, 150), new THREE.MeshBasicMaterial({ map: tex(c), transparent: true, depthWrite: false, fog: false, color: new THREE.Color(2.6, 2.2, 1.7), blending: THREE.AdditiveBlending }));
    sun.position.set(MX, -6, MZ).addScaledVector(SUN_DIR, 440); sun.lookAt(MX, 0, MZ); sun.renderOrder = -9; sun.name = 'sun';
    root.add(sun);
  }

  root.add(new THREE.HemisphereLight(0xb9cdea, 0x5d6a3f, 1.15));
  const key = new THREE.DirectionalLight(0xffcf96, 5.2);
  key.position.set(MX, 0, MZ).addScaledVector(SUN_DIR, 230);
  key.target.position.set(MX, 0, MZ);
  key.castShadow = true;
  key.shadow.mapSize.set(4096, 4096);
  key.shadow.bias = -0.0005; key.shadow.normalBias = 0.05;
  {
    // tight ortho bounds around the turf near the play area (light space)
    const cam = key.shadow.camera;
    const look = new THREE.Matrix4().lookAt(key.position, key.target.position, new THREE.Vector3(0, 1, 0));
    look.setPosition(key.position); const inv = look.clone().invert();
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9;
    for (const x of [-14, L + 13]) for (const y of [0, 11]) for (const z of [-16, FW + 16]) {
      _v.set(x, y, z).applyMatrix4(inv);
      x0 = Math.min(x0, _v.x); x1 = Math.max(x1, _v.x); y0 = Math.min(y0, _v.y); y1 = Math.max(y1, _v.y); z0 = Math.min(z0, _v.z);
    }
    Object.assign(cam, { left: x0, right: x1, bottom: y0, top: y1, near: 20, far: -z0 + 8 });
    cam.updateProjectionMatrix();
  }
  root.add(key, key.target);
  // cool sky bounce from the east so the shaded sides never go dead
  const fill = new THREE.DirectionalLight(0x9fb8dc, 0.7);
  fill.position.set(MX + 80, 60, MZ - 50); fill.target.position.set(MX, 0, MZ);
  root.add(fill, fill.target);

  // ------------------------------------------------------------------
  //  TURF painter (shared by the game's field canvas and our own ground)
  // ------------------------------------------------------------------
  const crumbTile = (() => {     // 256 px = 8 yd of fibre + rubber-crumb speckle
    const S = 256, c = mkCanvas(S, S), g = c.getContext('2d');
    let s = 777; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 5200; i++) { g.fillStyle = `rgba(8,20,8,${0.1 + r() * 0.26})`; g.fillRect(r() * S, r() * S, 1 + r() * 1.3, 1 + r() * 1.3); }
    for (let i = 0; i < 4200; i++) { g.fillStyle = `rgba(190,235,140,${0.05 + r() * 0.16})`; g.fillRect(r() * S, r() * S, 1, 1 + r() * 2); }
    for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(0,0,0,${0.25 + r() * 0.3})`; g.fillRect(r() * S, r() * S, 1.2, 1.2); }
    return c;
  })();
  const LINE_W = 0.15;
  // paints the world rect [x0,x1] x [z0,z1] of turf onto g (w x h px)
  function paintTurf(g, w, h, x0, z0, x1, z1) {
    const sx = w / (x1 - x0), sz = h / (z1 - z0);
    const X = (x) => (x - x0) * sx, Z = (z) => (z - z0) * sz;
    g.save();
    g.fillStyle = '#2f8a3c'; g.fillRect(0, 0, w, h);
    // 5-yard panel bands (how the turf was laid / groomed), soft-edged
    for (let b = Math.floor((x0 - WGX) / 5) - 1; WGX + b * 5 < x1; b++) {
      g.fillStyle = b & 1 ? 'rgba(255,255,170,.055)' : 'rgba(0,20,10,.075)';
      g.fillRect(X(WGX + b * 5), 0, 5 * sx, h);
      g.fillStyle = 'rgba(0,25,5,.16)'; g.fillRect(X(WGX + b * 5) - 0.5, 0, Math.max(1, 0.035 * sx), h);   // panel seam
    }
    // cross grooming passes (very faint, along z)
    for (let b = Math.floor((z0 - PZ0) / 7.5) - 1; PZ0 + b * 7.5 < z1; b++) if (b & 1) { g.fillStyle = 'rgba(255,255,200,.028)'; g.fillRect(0, Z(PZ0 + b * 7.5), w, 7.5 * sz); }
    // low-frequency mottling: same world-space blobs on every canvas
    const C = 7;
    for (let i = Math.floor(x0 / C) - 1; i * C < x1 + C; i++) for (let j = Math.floor(z0 / C) - 1; j * C < z1 + C; j++) {
      const bx = (i + hash(i, j, 1)) * C, bz = (j + hash(i, j, 2)) * C, r = 3 + hash(i, j, 3) * 5;
      softBlob(g, X(bx), Z(bz), r * sx, r * sz * (0.5 + hash(i, j, 4) * 0.5), hash(i, j, 5) < 0.55 ? '6,30,10' : '200,240,120', 0.05 + hash(i, j, 6) * 0.07);
    }
    // scuffed, crumb-heavy patches where the keepers and kick-offs live
    for (const [px, pz, r] of [[GLX - 3, MZ, 5.5], [WGX + 3, MZ, 5.5], [GLX - 12, MZ, 2.2], [WGX + 12, MZ, 2.2], [HX, MZ, 3]]) softBlob(g, X(px), Z(pz), r * sx, r * sz * 0.8, '10,22,10', 0.3);
    // fibre + crumb speckle
    const k = sx / 32;
    g.save(); g.scale(k, k); g.fillStyle = g.createPattern(crumbTile, 'repeat'); g.fillRect(0, 0, w / k + 1, h / k + 1); g.restore();
    // ---- second-sport lines (yellow), under the soccer lines
    g.lineCap = 'butt'; g.lineJoin = 'miter';
    const line = (ax, az, bx, bz) => { g.beginPath(); g.moveTo(X(ax), Z(az)); g.lineTo(X(bx), Z(bz)); g.stroke(); };
    const arc = (cx, cz, r, a0, a1) => { g.beginPath(); g.ellipse(X(cx), Z(cz), r * sx, r * sz, 0, a0, a1); g.stroke(); };
    g.strokeStyle = 'rgba(244,205,62,.86)'; g.lineWidth = Math.max(1.6, 0.11 * sx);
    for (const x of [GLX - 33, WGX + 33]) line(x, PZ0, x, PZ1);
    for (const z of [PZ0 + 10, PZ1 - 10]) line(HX - 10, z, HX + 10, z);
    // ---- soccer lines (white)
    g.strokeStyle = 'rgba(244,246,240,.95)'; g.fillStyle = 'rgba(244,246,240,.95)'; g.lineWidth = Math.max(2, LINE_W * sx);
    g.strokeRect(X(WGX), Z(PZ0), 110 * sx, 60 * sz);
    line(HX, PZ0, HX, PZ1); arc(HX, MZ, 10, 0, TAU);
    g.beginPath(); g.ellipse(X(HX), Z(MZ), 0.22 * sx, 0.22 * sz, 0, 0, TAU); g.fill();
    for (const [gx, d] of [[GLX, -1], [WGX, 1]]) {
      g.strokeRect(X(Math.min(gx, gx + d * 18)), Z(MZ - 22), 18 * sx, 44 * sz);          // penalty box
      g.strokeRect(X(Math.min(gx, gx + d * 6)), Z(MZ - 10), 6 * sx, 20 * sz);            // 6-yard box
      g.beginPath(); g.ellipse(X(gx + d * 12), Z(MZ), 0.22 * sx, 0.22 * sz, 0, 0, TAU); g.fill();   // penalty spot
      const a = Math.acos(0.6);
      if (d < 0) arc(gx + d * 12, MZ, 10, Math.PI - a, Math.PI + a); else arc(gx + d * 12, MZ, 10, -a, a);   // the "D"
      for (const z of [PZ0, PZ1]) {                                                          // corner arcs
        const q = (d < 0 ? Math.PI / 2 : 0) + (z === PZ0 ? 0 : (d < 0 ? Math.PI / 2 : -Math.PI / 2));
        arc(gx, z, 1, q, q + Math.PI / 2);
      }
    }
    // paint wear: a little turf showing through the lines
    g.save(); g.globalAlpha = 0.35; g.scale(k * 1.7, k * 1.7); g.fillStyle = g.createPattern(crumbTile, 'repeat'); g.fillRect(0, 0, w / k + 1, h / k + 1); g.restore();
    g.restore();
  }
  function paintField(g, w, h) { paintTurf(g, w, h, 0, 0, L, FW); }

  // ------------------------------------------------------------------
  //  GROUND: turf + gravel path + verge on one canvas, forest floor beyond
  // ------------------------------------------------------------------
  {
    const W = 4096, H = Math.round(W * (CZ1 - CZ0) / (CX1 - CX0)), c = mkCanvas(W, H), g = c.getContext('2d');
    const s = W / (CX1 - CX0), X = (x) => (x - CX0) * s, Z = (z) => (z - CZ0) * s;
    // verge: dry grass and eucalyptus litter
    g.fillStyle = '#6f6b45'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 260; i++) softBlob(g, rnd() * W, rnd() * H, rr(40, 160), rr(30, 110), pick(['92,104,58', '70,60,40', '120,112,74', '84,92,52']), rr(0.2, 0.5));
    for (let i = 0; i < 50000; i++) { g.fillStyle = pick(['rgba(40,34,22,.35)', 'rgba(150,140,96,.3)', 'rgba(96,112,60,.35)', 'rgba(190,170,130,.22)']); g.fillRect(rnd() * W, rnd() * H, rr(1, 3), rr(1, 5)); }
    // decomposed-granite path ringing the fence
    const pm = 2.6;
    g.strokeStyle = '#b7a585'; g.lineWidth = 3.6 * s; g.lineJoin = 'round';
    g.strokeRect(X(TX0 - pm), Z(TZ0 - pm), (TX1 - TX0 + pm * 2) * s, (TZ1 - TZ0 + pm * 2) * s);
    g.save(); g.beginPath(); g.rect(X(TX0 - pm - 2), Z(TZ0 - pm - 2), (TX1 - TX0 + pm * 2 + 4) * s, (TZ1 - TZ0 + pm * 2 + 4) * s); g.clip();
    for (let i = 0; i < 90000; i++) {
      const t = rnd() * 4, u = rnd(), o = rr(-1.75, 1.75);
      let x, z;
      if (t < 1) { x = TX0 - pm + u * (TX1 - TX0 + pm * 2); z = TZ0 - pm + o; } else if (t < 2) { x = TX0 - pm + u * (TX1 - TX0 + pm * 2); z = TZ1 + pm + o; }
      else if (t < 3) { x = TX0 - pm + o; z = TZ0 - pm + u * (TZ1 - TZ0 + pm * 2); } else { x = TX1 + pm + o; z = TZ0 - pm + u * (TZ1 - TZ0 + pm * 2); }
      g.fillStyle = pick(['rgba(90,74,54,.3)', 'rgba(226,212,184,.35)', 'rgba(140,122,96,.3)', 'rgba(70,60,46,.22)']); g.fillRect(X(x), Z(z), rr(1, 3), rr(1, 3));
    }
    for (let i = 0; i < 60; i++) softBlob(g, X(rr(TX0 - 4, TX1 + 4)), Z(rnd() < 0.5 ? TZ0 - pm + rr(-1.6, 1.6) : TZ1 + pm + rr(-1.6, 1.6)), rr(20, 70), rr(8, 22), '70,62,40', rr(0.15, 0.4));   // leaf drift on the path
    g.restore();
    // concrete mow curb, then the turf itself
    g.fillStyle = '#a7a398'; g.fillRect(X(TX0 - 0.28), Z(TZ0 - 0.28), (TX1 - TX0 + 0.56) * s, (TZ1 - TZ0 + 0.56) * s);
    const tw = Math.round((TX1 - TX0) * s), th = Math.round((TZ1 - TZ0) * s);
    const tc = mkCanvas(tw, th); paintTurf(tc.getContext('2d'), tw, th, TX0, TZ0, TX1, TZ1);
    g.drawImage(tc, X(TX0), Z(TZ0));
    // crumb + leaves collecting along the fence line
    for (let i = 0; i < 2600; i++) {
      const t = rnd() * 4, u = rnd(), o = Math.pow(rnd(), 2) * 1.6;
      const x = t < 2 ? TX0 + u * (TX1 - TX0) : (t < 3 ? TX0 + o : TX1 - o), z = t < 1 ? TZ0 + o : (t < 2 ? TZ1 - o : TZ0 + u * (TZ1 - TZ0));
      g.fillStyle = pick(['rgba(120,96,52,.6)', 'rgba(160,138,84,.5)', 'rgba(60,48,30,.5)']); g.fillRect(X(x), Z(z), rr(1.5, 4), rr(1, 2.5));
    }
    // feather the outer edge into the forest floor
    g.globalCompositeOperation = 'destination-out';
    const fe = 4.5 * s;
    for (const [x, y, ww, hh, ax, ay, bx, by] of [[0, 0, W, fe, 0, 0, 0, fe], [0, H - fe, W, fe, 0, H, 0, H - fe], [0, 0, fe, H, 0, 0, fe, 0], [W - fe, 0, fe, H, W, 0, W - fe, 0]]) {
      const gr = g.createLinearGradient(ax, ay, bx, by); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x, y, ww, hh);
    }
    g.globalCompositeOperation = 'source-over';
    const shape = new THREE.Shape();
    shape.moveTo(CX0, -CZ0); shape.lineTo(CX1, -CZ0); shape.lineTo(CX1, -CZ1); shape.lineTo(CX0, -CZ1); shape.closePath();
    const hole = new THREE.Path(), e = 0.04;
    hole.moveTo(e, -e); hole.lineTo(e, -FW + e); hole.lineTo(L - e, -FW + e); hole.lineTo(L - e, -e); hole.closePath();
    if (!opts.westExtension) shape.holes.push(hole);
    const gg = new THREE.ShapeGeometry(shape);
    const P = gg.attributes.position, U = gg.attributes.uv;
    for (let i = 0; i < P.count; i++) U.setXY(i, (P.getX(i) - CX0) / (CX1 - CX0), 1 - (-P.getY(i) - CZ0) / (CZ1 - CZ0));
    // same surface response as the game's field plane (white, roughness 0.72) so the seam disappears
    const ground = new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.72, metalness: 0, transparent: true }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true; ground.name = 'ground'; ground.renderOrder = -5;
    root.add(ground);
  }
  // rolling forest floor around the field
  function terrH(x, z) {
    const dx = Math.max(CX0 + 3 - x, 0, x - CX1 + 3), dz = Math.max(CZ0 + 3 - z, 0, z - CZ1 + 3), d = Math.hypot(dx, dz);
    if (d <= 0) return -0.4;
    const s = smooth(clamp(d / 50, 0, 1));
    return -0.07 + s * (2.6 * Math.sin(x * 0.023 + 1.1) * Math.cos(z * 0.019 + 0.4) + 1.5 * Math.sin(x * 0.051 + z * 0.043) + d * 0.02);
  }
  {
    const S = 256, c = mkCanvas(S, S), g = c.getContext('2d');
    g.fillStyle = '#b9b6a2'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 9000; i++) { g.fillStyle = pick(['rgba(60,50,30,.3)', 'rgba(255,250,220,.25)', 'rgba(80,100,50,.3)', 'rgba(30,26,18,.25)']); g.fillRect(rnd() * S, rnd() * S, rr(1, 3), rr(1, 6)); }
    const map = tex(c, { repeat: [44, 44] });
    const N = 110, X0 = -330, X1 = 410, Z0 = -340, Z1 = 380;
    const pg = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, N, N);
    pg.rotateX(-Math.PI / 2); pg.translate((X0 + X1) / 2, 0, (Z0 + Z1) / 2);
    const P = pg.attributes.position, col = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), z = P.getZ(i);
      P.setY(i, terrH(x, z));
      const n = 0.5 + 0.5 * Math.sin(x * 0.045 + 2) * Math.cos(z * 0.052) + rr(-0.12, 0.12);
      _c.set(n > 0.55 ? '#6f7244' : '#655c3c').lerp(_v2.set(0, 0, 0) && _c.clone().set('#4d5232'), clamp(n - 0.2, 0, 0.6));
      col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b;
    }
    pg.setAttribute('color', new THREE.BufferAttribute(col, 3)); pg.computeVertexNormals();
    const terr = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 1 }));
    terr.receiveShadow = true; terr.name = 'terrain'; root.add(terr);
  }

  // ------------------------------------------------------------------
  //  batches
  // ------------------------------------------------------------------
  const linkTex = (() => {
    const c = mkCanvas(64, 64), g = c.getContext('2d');
    g.strokeStyle = '#0d0e10'; g.lineWidth = 4.5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(0, 32); g.lineTo(32, 0); g.lineTo(64, 32); g.lineTo(32, 64); g.closePath(); g.stroke();
    g.strokeStyle = 'rgba(190,200,210,.5)'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(1, 31); g.lineTo(32, 1); g.lineTo(63, 31); g.stroke();
    return tex(c, { wrap: true });
  })();
  const netTex = (() => {
    const c = mkCanvas(64, 64), g = c.getContext('2d');
    g.strokeStyle = '#ffffff'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(0, 2.5); g.lineTo(64, 2.5); g.moveTo(2.5, 0); g.lineTo(2.5, 64); g.stroke();
    return tex(c, { wrap: true });
  })();
  const winTex = (() => {      // one bay of a stucco wall with a tall sash window
    const W = 128, H = 160, c = mkCanvas(W, H), g = c.getContext('2d');
    g.fillStyle = '#f4f0e6'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${rr(0.02, 0.07)})`; g.fillRect(rnd() * W, rnd() * H, 2, 2); }
    g.fillStyle = 'rgba(90,70,50,.18)'; g.fillRect(0, H - 6, W, 6);
    g.fillStyle = '#ffffff'; g.fillRect(36, 30, 56, 96);
    g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(34, 126, 60, 5);
    const gl = g.createLinearGradient(0, 36, 0, 120); gl.addColorStop(0, '#6f8698'); gl.addColorStop(0.5, '#2c3946'); gl.addColorStop(1, '#1d262f');
    g.fillStyle = gl; g.fillRect(42, 36, 44, 84);
    g.fillStyle = '#ffffff'; g.fillRect(62, 36, 4, 84); g.fillRect(42, 76, 44, 4); g.fillRect(42, 56, 44, 2); g.fillRect(42, 98, 44, 2);
    return tex(c, { wrap: true });
  })();
  const SIGNS = (() => {
    const W = 1024, H = 512, c = mkCanvas(W, H), g = c.getContext('2d');
    const rect = (x, y, w, h) => [x / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H];
    g.textAlign = 'center'; g.textBaseline = 'middle';
    // long fence banner
    g.fillStyle = '#b3122b'; g.fillRect(0, 0, 1024, 200);
    g.strokeStyle = '#ffffff'; g.lineWidth = 8; g.strokeRect(14, 14, 996, 172);
    g.fillStyle = '#ffffff'; g.font = `150px ${FONT}`; g.fillText('UHS', 512, 108);
    g.fillStyle = 'rgba(255,255,255,.85)';
    for (const x of [130, 894]) { g.beginPath(); g.arc(x, 100, 46, 0, TAU); g.fill(); g.fillStyle = '#b3122b'; g.beginPath(); for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * TAU / 5, b = a + TAU / 10; g.lineTo(x + Math.cos(a) * 34, 100 + Math.sin(a) * 34); g.lineTo(x + Math.cos(b) * 14, 100 + Math.sin(b) * 14); } g.fill(); g.fillStyle = 'rgba(255,255,255,.85)'; }
    for (let i = 0; i < 12; i++) { g.fillStyle = 'rgba(0,0,0,.07)'; g.fillRect(i * 90 + rr(0, 30), 0, rr(4, 14), 200); }       // soft folds
    // tent valance
    g.fillStyle = '#c8102e'; g.fillRect(0, 210, 512, 96); g.fillStyle = '#fff'; g.font = `68px ${FONT}`; g.fillText('UHS', 256, 262);
    // butcher-paper spirit sign
    g.fillStyle = '#f3ecd8'; g.fillRect(520, 210, 504, 150);
    g.fillStyle = '#c8102e'; g.font = `96px ${FONT}`; g.save(); g.translate(772, 290); g.rotate(-0.03); g.fillText('GO UHS!', 0, 0); g.restore();
    return { t: tex(c), banner: rect(0, 0, 1024, 200), valance: rect(0, 210, 512, 96), paper: rect(520, 210, 504, 150) };
  })();
  const B = {
    prop: new Batch(vc({ roughness: 0.78, metalness: 0.05 }), { cast: true, ao: true }),
    far: new Batch(vc({ roughness: 0.88, metalness: 0.0 })),
    metal: new Batch(vc({ roughness: 0.38, metalness: 0.7 }), { cast: true }),
    glow: new Batch(new THREE.MeshBasicMaterial({ vertexColors: true }), { recv: false }),
    paint: new Batch(vc({ roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide })),
    fence: new Batch(vc({ map: linkTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.2 }), { recv: false }),
    net: new Batch(vc({ map: netTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.8 }), { recv: false }),
    facade: new Batch(vc({ map: winTex, roughness: 0.85 }), { recv: false }),
    signs: new Batch(new THREE.MeshStandardMaterial({ map: SIGNS.t, roughness: 0.7, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), { recv: true }),
  };
  const boxB = (b, x, y, z, w, h, d, color, ry = 0, rx = 0, rz = 0) => b.add(UNIT.box, M(x, y, z, rx, ry, rz, w, h, d), color);
  const cylB = (b, x, y, z, r, h, color, rx = 0, ry = 0, rz = 0, g = UNIT.cyl) => b.add(g, M(x, y, z, rx, ry, rz, r, h, r), color);
  const sphB = (b, x, y, z, rx, ry, rz, color) => b.add(UNIT.sph, M(x, y, z, 0, 0, 0, rx, ry, rz), color);
  const tube = (b, a, c, r, color, g = UNIT.cyl8) => b.add(g, segM(a[0], a[1], a[2], c[0], c[1], c[2], r), color);
  const G = (hex, k) => { _c.set(hex).multiplyScalar(k); return _c.clone(); };
  const ALU = 0xc9ced4, ALU_D = 0x8f969e, BLACK = 0x17181b, WHITE = 0xf2f2ee, RED = 0xc8102e;

  // ------------------------------------------------------------------
  //  GOALS + NETS + BALL-STOP
  // ------------------------------------------------------------------
  function goal(gx, d) {       // d = +1: net extends toward +x
    const z0 = MZ - 4, z1 = MZ + 4, Hh = 2.67, r = 0.075, top = 0.95, bot = 2.1;
    for (const z of [z0, z1]) {
      cylB(B.prop, gx, Hh / 2, z, r, Hh, WHITE);
      tube(B.prop, [gx, Hh, z], [gx + d * top, Hh, z], 0.04, WHITE);
      tube(B.prop, [gx + d * top, Hh, z], [gx + d * bot, 0.04, z], 0.04, WHITE);
      tube(B.prop, [gx, 0.04, z], [gx + d * bot, 0.04, z], 0.04, WHITE);
      sphB(B.prop, gx, Hh, z, r, r, r, WHITE);
    }
    tube(B.prop, [gx, Hh, z0], [gx, Hh, z1], r, WHITE, UNIT.cyl);
    tube(B.prop, [gx + d * bot, 0.04, z0], [gx + d * bot, 0.04, z1], 0.04, WHITE);
    tube(B.prop, [gx + d * top, Hh, z0], [gx + d * top, Hh, z1], 0.03, WHITE);
    for (const z of [MZ - 3, MZ + 3]) for (const s of [0.3, 1.4]) boxB(B.prop, gx + d * (bot - 0.1), 0.09, z + s * 0.3, 0.32, 0.16, 0.42, 0x2a2d33);   // sandbag anchors
    const T = 0.2, nc = 0xf4f4f0;
    B.net.add(quadGeo([gx, Hh, z0], [gx, Hh, z1], [gx + d * top, Hh, z1], [gx + d * top, Hh, z0], 8 / T, top / T), FRAME, nc);
    B.net.add(quadGeo([gx + d * top, Hh, z0], [gx + d * top, Hh, z1], [gx + d * bot, 0.04, z1], [gx + d * bot, 0.04, z0], 8 / T, 2.9 / T), FRAME, nc);
    for (const z of [z0, z1]) B.net.add(quadGeo([gx, 0.04, z], [gx + d * bot, 0.04, z], [gx + d * top, Hh, z], [gx, Hh, z], bot / T, Hh / T), FRAME, nc);
  }
  goal(GLX, 1); goal(WGX, -1);

  // ------------------------------------------------------------------
  //  FENCE: black vinyl chain-link around the turf, with gates
  // ------------------------------------------------------------------
  const F_H = 2.7;
  function fence(x0, z0, x1, z1, h = F_H) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    B.fence.add(quadGeo([x0, 0, z0], [x1, 0, z1], [x1, h, z1], [x0, h, z0], len / 0.34, h / 0.34), FRAME, 0xffffff);
    const n = Math.max(1, Math.round(len / 3.3));
    for (let i = 0; i <= n; i++) { const t = i / n; cylB(B.metal, x0 + (x1 - x0) * t, (h + 0.12) / 2, z0 + (z1 - z0) * t, 0.05, h + 0.12, BLACK, 0, 0, 0, UNIT.cyl8); }
    tube(B.metal, [x0, h, z0], [x1, h, z1], 0.035, BLACK); tube(B.metal, [x0, 0.08, z0], [x1, 0.08, z1], 0.025, BLACK);
  }
  // north + south runs with gate gaps, west + east ends
  const endFenceStart = TX0 + (opts.westExtension || 0);
  fence(endFenceStart, TZ0, 30, TZ0); fence(34, TZ0, TX1, TZ0);
  fence(endFenceStart, TZ1, 44, TZ1); fence(48, TZ1, TX1, TZ1);
  fence(TX0, TZ0, TX0, TZ1); fence(TX1, TZ0, TX1, TZ1);
  // open gate leaves
  for (const [gx, gz, a] of [[30, TZ0, 2.2], [34, TZ0, 0.9], [44, TZ1, -2.3], [48, TZ1, -0.8]]) frame(gx, 0, gz, a, () => { fence(0, 0, 1.9, 0, F_H - 0.1); });
  // ball-stop netting on tall poles behind each goal
  for (const [fx, dn] of [[TX1, -1], [TX0, 1]]) {
    const za = MZ - 22, zb = MZ + 22, top = 10.2;
    for (let z = za; z <= zb + 0.01; z += 44 / 6) { B.metal.add(UNIT.taper, M(fx + dn * 0.02, top / 2, z, 0, 0, 0, 0.13, top, 0.13), 0x23262a); }
    tube(B.metal, [fx, top - 0.1, za], [fx, top - 0.1, zb], 0.025, BLACK); tube(B.metal, [fx, F_H + 3.6, za], [fx, F_H + 3.6, zb], 0.02, BLACK);
    B.net.add(quadGeo([fx, F_H, zb], [fx, F_H, za], [fx, top - 0.1, za], [fx, top - 0.1, zb], 44 / 0.3, (top - F_H) / 0.3), FRAME, 0x0c0d0f);
  }
  // dark green windscreen + UHS banner on the east fence, a backdrop for the goal
  B.paint.add(UNIT.plane, M(TX1 - 0.06, 1.25, MZ, 0, -Math.PI / 2, 0, 46, 2.2, 1), 0x1d4031);
  B.signs.add(UNIT.plane, M(TX1 - 0.1, 1.3, MZ, 0, -Math.PI / 2, 0, 9.2, 1.8, 1), 0xffffff, SIGNS.banner);
  for (const z of [MZ - 15, MZ + 15]) B.signs.add(UNIT.plane, M(TX1 - 0.1, 1.3, z, 0, -Math.PI / 2, 0, 6.2, 1.2, 1), 0xffffff, SIGNS.banner);
  B.paint.add(UNIT.plane, M(MX + 22, 1.2, TZ0 + 0.06, 0, 0, 0, 30, 2.0, 1), 0x1d4031);   // north windscreen stretch
  B.signs.add(UNIT.plane, M(MX + 22, 1.25, TZ0 + 0.1, 0, 0, 0, 8.6, 1.6, 1), 0xffffff, SIGNS.banner);

  // ------------------------------------------------------------------
  //  CROWD bookkeeping (meshes are built further down)
  // ------------------------------------------------------------------
  const people = [];
  const SHIRTS = ['#c8102e', '#c8102e', '#b3122b', '#f2f2f2', '#2b3d63', '#3a3f48', '#e9c46a', '#5f7a8a', '#1a1a1a', '#d9d9d9', '#7a3b2e', '#2f6f5a', '#f4a261', '#8d99ae', '#ffffff', '#274060'];
  const PANTS = ['#2b3d63', '#151515', '#4a4d55', '#7a6a4a', '#1f2a44', '#3a3a3a', '#8a8f98'];
  const SKINS = ['#8d5524', '#c68642', '#e0ac69', '#f1c27d', '#ffdbac', '#5c3a1e', '#a0662f'];
  const HATS = ['#111111', '#c8102e', '#ffffff', '#2b3d63', '#c8102e', '#e9c46a', '#5f7a8a'];
  function person(x, y, z, ry, kind, o = {}) { // kind 0 stand, 1 sit, 2 lean (arms forward)
    people.push({
      x, y, z, ry, kind, ph: rnd() * TAU, amp: rr(0.012, 0.04), hype: rnd(), wave: rnd() < 0.12, hat: rnd() < 0.42,
      shirt: o.shirt || pick(SHIRTS), pants: o.pants || pick(PANTS), skin: pick(SKINS), hatc: pick(HATS), sc: o.sc || rr(0.92, 1.08), look: rr(-0.4, 0.4),
    });
  }
  const faceTo = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);
  const seatedIn = (lx, seatY, lz, o) => { const p = wpos(lx, seatY - 0.83, lz); person(p.x, p.y, p.z, FRAME_YAW + rr(-0.15, 0.15), 1, o); };

  // ------------------------------------------------------------------
  //  SIDELINE FURNITURE
  // ------------------------------------------------------------------
  // portable aluminium bleacher; local +z faces the field
  function bleacher(x, z, ry, len, rows, fill) {
    frame(x, 0, z, ry, () => {
      const rise = 0.27, run = 0.72;
      for (let r = 0; r < rows; r++) {
        const sy = 0.47 + r * rise, zz = -r * run;
        boxB(B.metal, 0, sy, zz, len, 0.05, 0.3, ALU);
        boxB(B.metal, 0, sy - 0.03, zz - 0.14, len, 0.1, 0.02, ALU_D);
        boxB(B.metal, 0, sy - 0.22, zz + 0.38, len, 0.04, 0.34, ALU_D);          // foot board
        for (let px = -len / 2 + rr(0.35, 0.8); px < len / 2 - 0.3; px += rr(0.62, 1.25)) if (rnd() < fill) seatedIn(px, sy + 0.03, zz + 0.02);
      }
      const back = -(rows - 1) * run - 0.2, topY = 0.47 + (rows - 1) * rise;
      for (let sx = -len / 2 + 0.12; sx <= len / 2 - 0.1; sx += (len - 0.24) / 3) {
        tube(B.metal, [sx, 0.06, 0.55], [sx, topY - 0.06, back], 0.04, ALU_D);    // stringer
        tube(B.metal, [sx, 0.04, 0.6], [sx, 0.04, back], 0.035, ALU_D);
        tube(B.metal, [sx, 0, back], [sx, topY + 1.05, back], 0.035, ALU_D);
        tube(B.metal, [sx, 0, back * 0.5], [sx, topY * 0.55, back * 0.5], 0.03, ALU_D);
      }
      for (const yy of [topY + 1.05, topY + 0.6]) tube(B.metal, [-len / 2 + 0.12, yy, back], [len / 2 - 0.12, yy, back], 0.028, ALU);
      for (const sx of [-len / 2 + 0.05, len / 2 - 0.05]) tube(B.metal, [sx, topY + 1.05, back], [sx, 0.9, 0.2], 0.028, ALU);   // side rails
      B.far.add(UNIT.plane, M(0, 0.012, -run * (rows - 1) / 2, -Math.PI / 2, 0, 0, len + 0.3, run * rows + 0.6, 1), 0x1c3a22);   // contact shadow pad
    });
  }
  // team bench
  function bench(x, z, ry, len, shirt, fillK) {
    frame(x, 0, z, ry, () => {
      boxB(B.metal, 0, 0.46, 0, len, 0.05, 0.36, ALU);
      boxB(B.metal, 0, 0.86, -0.2, len, 0.22, 0.04, ALU);
      for (let sx = -len / 2 + 0.3; sx <= len / 2 - 0.2; sx += (len - 0.6) / 3) {
        tube(B.metal, [sx, 0, 0.14], [sx, 0.46, 0.1], 0.03, ALU_D); tube(B.metal, [sx, 0, -0.24], [sx, 1.0, -0.2], 0.03, ALU_D); tube(B.metal, [sx, 0.03, 0.2], [sx, 0.03, -0.3], 0.03, ALU_D);
      }
      for (let px = -len / 2 + 0.4; px < len / 2 - 0.3; px += rr(0.62, 0.9)) if (rnd() < fillK) seatedIn(px, 0.49, 0.02, { shirt, pants: '#16161c', sc: rr(0.96, 1.06) });
    });
  }
  // 10x10 pop-up canopy with a table, cooler and cups underneath
  function tent(x, z, ry, col, valance) {
    frame(x, 0, z, ry, () => {
      const h = 1.7, s = 3.3, hf = s / 2;
      for (const a of [-1, 1]) for (const c of [-1, 1]) {
        cylB(B.metal, a * (hf - 0.06), h * 0.5 + 0.2, c * (hf - 0.06), 0.03, h + 0.4, ALU, 0, 0, 0, UNIT.cyl8);
        tube(B.metal, [a * (hf - 0.06), h + 0.3, c * (hf - 0.06)], [0, h + 0.95, 0], 0.018, ALU_D);
      }
      B.prop.add(UNIT.pyr, M(0, h + 0.95, 0, 0, 0, 0, s + 0.1, 0.95, s + 0.1), col, null, [0.8, 1.12]);
      for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; B.prop.add(UNIT.box, M(Math.sin(a) * hf, h + 0.31, Math.cos(a) * hf, 0, a, 0, s + 0.1, 0.34, 0.03), col); }
      if (valance) B.signs.add(UNIT.plane, M(0, h + 0.31, hf + 0.03, 0, 0, 0, 1.9, 0.3, 1), 0xffffff, SIGNS.valance);
      // folding table
      boxB(B.prop, 0, 0.8, -0.6, 2.0, 0.05, 0.8, 0xe8e4da);
      for (const a of [-0.9, 0.9]) for (const c of [-0.9, -0.3]) cylB(B.metal, a, 0.4, c, 0.02, 0.8, ALU_D, 0, 0, 0, UNIT.cyl8);
      cylB(B.prop, -0.55, 1.08, -0.6, 0.2, 0.5, 0xf07a18); cylB(B.prop, -0.55, 1.36, -0.6, 0.21, 0.06, 0xf4f4f0); boxB(B.prop, -0.55, 0.9, -0.36, 0.06, 0.05, 0.08, 0xf4f4f0);
      for (let k = 0; k < 7; k++) cylB(B.prop, rr(-0.1, 0.85), 0.87, rr(-0.9, -0.3), 0.04, 0.1, pick([0xf4f4f0, RED, 0x2d7dd2]), 0, 0, 0, UNIT.cyl8);
      boxB(B.prop, 0.6, 0.25, 0.9, 0.85, 0.5, 0.5, 0x2d6cc0); boxB(B.prop, 0.6, 0.53, 0.9, 0.88, 0.07, 0.53, 0xf4f4f0);       // ice chest
    });
  }
  function ballBag(x, z, n = 5) {
    sphB(B.prop, x, 0.22, z, 0.42, 0.26, 0.36, 0x1b1d22);
    for (let k = 0; k < n; k++) { const a = rnd() * TAU, d = rr(0.4, 1.3); sphB(B.prop, x + Math.cos(a) * d, 0.125, z + Math.sin(a) * d, 0.125, 0.125, 0.125, k % 3 ? 0xf2f2ee : 0xf6d23c); }
  }
  function cones(x, z, n, r = 0.7) { for (let k = 0; k < n; k++) B.prop.add(UNIT.cone, M(x + rr(-r, r), 0.035, z + rr(-r, r), 0, 0, 0, 0.11, 0.07, 0.11), pick([0xff6a1a, 0xf6d23c, 0xff6a1a])); }
  function coneStack(x, z) { for (let k = 0; k < 6; k++) B.prop.add(UNIT.cone, M(x, 0.16 + k * 0.045, z, 0, 0, 0, 0.13, 0.32, 0.13), k % 2 ? 0xff6a1a : 0xff8a3a); boxB(B.prop, x, 0.012, z, 0.34, 0.024, 0.34, 0xe85a10); }
  function bin(x, z, col) { B.prop.add(UNIT.taper, M(x, 0.55, z, Math.PI, 0, 0, 0.36, 1.1, 0.36), col); cylB(B.prop, x, 1.12, z, 0.37, 0.06, 0x23262a); }

  if (opts.westExtension) {
    const center = TX0 + opts.westExtension / 2;
    for (const side of [-1, 1]) {
      for (const distance of [-16, 0, 16]) {
        bleacher(center + 18.6 * side, MZ + distance, -side * Math.PI / 2, 10, 3, 0.78);
      }
      tent(center + 19 * side, MZ + 8 * side, -side * Math.PI / 2, side === 1 ? RED : 0x164b63, true);
    }
  }
  // ---- north sideline: three portable bleachers + standing fans
  const NB_Z = -6.4;
  bleacher(12, NB_Z, 0, 9, 4, 0.9); bleacher(34, NB_Z, 0, 9, 4, 0.95); bleacher(57, NB_Z, 0, 9, 4, 0.9);
  B.signs.add(UNIT.plane, M(34, 1.15, NB_Z - 2.4, 0, Math.PI, 0, 3.4, 1.0, 1), 0xffffff, SIGNS.paper);
  for (let i = 0; i < 34; i++) {
    const x = rr(-2, L + 2), z = rr(-5.2, -3.6);
    if ([12, 34, 57].some((bx) => Math.abs(x - bx) < 5.2)) continue;
    person(x, 0, z, faceTo(x, z, clamp(x + rr(-6, 6), 8, L - 8), MZ), rnd() < 0.15 ? 2 : 0);
  }
  for (const [bx] of [[12], [34], [57]]) for (let k = 0; k < 4; k++) person(bx + rr(-4.5, 4.5), 0, NB_Z - 3.4 - rnd(), rr(-0.4, 0.4), 0);   // latecomers behind the stands
  // ---- south sideline: team benches, tents, kit
  const SB_Z = FW + 5.4;
  bench(18, SB_Z, Math.PI, 7, '#c8102e', 0.8); bench(60, SB_Z, Math.PI, 7, '#e9e9e4', 0.75);
  tent(29, SB_Z + 2.1, Math.PI, 0xc8102e, true); tent(49, SB_Z + 2.1, Math.PI, 0xf2f0ea, false);
  ballBag(12.3, SB_Z - 0.6, 6); ballBag(66.4, SB_Z - 0.4, 4); ballBag(GLX + 3.4, MZ + 9, 5);
  coneStack(23.6, SB_Z - 0.3); coneStack(55.2, SB_Z - 0.2); cones(40, SB_Z + 1, 9, 2.2);
  for (const [x, z] of [[24.6, SB_Z - 0.5], [54.2, SB_Z - 0.6], [35.5, SB_Z + 0.4]]) { boxB(B.prop, x, 0.2, z, 0.7, 0.4, 0.4, pick([0x23262a, RED, 0x274060])); }      // kit bags
  for (const [x, s] of [[14, '#c8102e'], [22.5, '#c8102e'], [26, '#3a3f48'], [56, '#e9e9e4'], [64.5, '#274060']]) person(x, 0, SB_Z - 1.5 + rr(-0.3, 0.3), Math.PI + rr(-0.3, 0.3), rnd() < 0.3 ? 2 : 0, { shirt: s });   // coaches + subs
  for (let i = 0; i < 26; i++) {
    const x = rr(-2, L + 2), z = rr(FW + 3.6, FW + 4.6);
    if (Math.abs(x - 18) < 5 || Math.abs(x - 60) < 5 || Math.abs(x - 29) < 2.6 || Math.abs(x - 49) < 2.6) continue;
    person(x, 0, z + (x > 23 && x < 55 ? 3.2 : 0), faceTo(x, z, clamp(x + rr(-6, 6), 8, L - 8), MZ), rnd() < 0.12 ? 2 : 0);
  }
  for (const tx of [29, 49]) for (let k = 0; k < 2; k++) person(tx + rr(-1, 1), 0, SB_Z + 2.4 + rr(-0.5, 0.6), Math.PI + rr(-0.5, 0.5), 0);
  // ---- east end: behind the goal line, either side of the goal
  for (let i = 0; i < 12; i++) { const z = rnd() < 0.5 ? rr(-3, 10) : rr(26, 39), x = rr(GLX + 1.6, GLX + 4.4); person(x, 0, z, faceTo(x, z, MX + 20, MZ), rnd() < 0.2 ? 2 : 0); }
  // ---- west end: a few watching from behind the near end
  for (let i = 0; i < 9; i++) { const z = rr(2, FW - 2), x = rr(-7, -4); person(x, 0, z, Math.PI / 2 + rr(-0.3, 0.3), 0); }
  // ---- on the path outside the fence
  for (const [x, z, ry] of [[40, TZ0 - 2.4, 0.2], [41, TZ0 - 2.7, -0.2], [70, TZ0 - 2.2, 0], [TX1 + 2.6, 4, -Math.PI / 2], [TX1 + 2.4, 30, -Math.PI / 2], [TX1 + 2.9, 31, -1.3], [20, TZ1 + 2.5, Math.PI], [62, TZ1 + 2.2, Math.PI], [63, TZ1 + 2.6, Math.PI - 0.3]]) person(x, 0, z, ry, rnd() < 0.5 ? 2 : 0);

  // low markers that are allowed on the playing surface (all <= 0.45 yd)
  for (const x of [0, EZ, L - EZ, L]) for (const z of [-0.45, FW + 0.45]) { boxB(B.prop, x, 0.22, z, 0.13, 0.44, 0.13, 0xff6a1a); boxB(B.prop, x, 0.02, z, 0.3, 0.04, 0.3, 0xd9540f); }
  for (let x = 4; x < L; x += 8) for (const z of [-1.3, FW + 1.3]) B.prop.add(UNIT.cone, M(x, 0.035, z, 0, 0, 0, 0.11, 0.07, 0.11), (x / 4) & 2 ? 0xf6d23c : 0xff6a1a);
  // loose balls + water bottles by the east goal
  for (const [x, z] of [[GLX + 0.9, MZ + 1.2], [GLX + 1.5, MZ - 2.4], [GLX + 2.6, MZ + 5.6], [GLX + 1.2, MZ - 6.5]]) sphB(B.prop, x, 0.125, z, 0.125, 0.125, 0.125, 0xf2f2ee);
  for (const z of [MZ - 4.5, MZ + 4.6]) for (let k = 0; k < 3; k++) cylB(B.prop, GLX + 0.5 + k * 0.14, 0.13, z + rr(-0.1, 0.1), 0.045, 0.26, pick([0x2d7dd2, 0xf4f4f0, RED]), 0, 0, 0, UNIT.cyl8);
  // corner flags of the real pitch
  for (const [x, z] of [[GLX, PZ0], [GLX, PZ1], [WGX, PZ0], [WGX, PZ1]]) {
    cylB(B.prop, x, 0.85, z, 0.02, 1.7, 0xf4f4f0, 0, 0, 0, UNIT.cyl8);
    B.prop.add(UNIT.box, M(x + 0.2, 1.52, z - 0.03, 0, 0.3, 0, 0.4, 0.3, 0.015), 0xf6d23c);
    B.prop.add(UNIT.cone, M(x, 0.05, z, 0, 0, 0, 0.09, 0.1, 0.09), 0xf6d23c);
  }
  // small-sided training goals + lacrosse goal parked against the east fence
  function miniGoal(x, z, ry, w, h, col) {
    frame(x, 0, z, ry, () => {
      for (const s of [-w / 2, w / 2]) { tube(B.prop, [s, 0, 0], [s, h, 0], 0.035, col); tube(B.prop, [s, h, 0], [s, 0.03, -h * 0.8], 0.03, col); tube(B.prop, [s, 0.03, 0], [s, 0.03, -h * 0.8], 0.03, col); }
      tube(B.prop, [-w / 2, h, 0], [w / 2, h, 0], 0.035, col); tube(B.prop, [-w / 2, 0.03, -h * 0.8], [w / 2, 0.03, -h * 0.8], 0.03, col);
      B.net.add(quadGeo([-w / 2, h, 0], [w / 2, h, 0], [w / 2, 0.03, -h * 0.8], [-w / 2, 0.03, -h * 0.8], w / 0.18, h / 0.14), FRAME, 0xf4f4f0);
    });
  }
  miniGoal(TX1 - 1.4, MZ + 26, -Math.PI / 2 + 0.1, 4, 1.7, WHITE); miniGoal(TX1 - 1.5, MZ - 27, -Math.PI / 2 - 0.15, 2, 2, 0xf07a18);
  miniGoal(TX1 - 1.3, MZ + 31.5, -Math.PI / 2, 4, 1.7, WHITE);
  // equipment shed in the north-east corner, bins by the gates, a bike rack
  frame(TX1 - 3.2, 0, TZ0 + 2.6, 0, () => {
    boxB(B.prop, 0, 1.25, 0, 4.2, 2.5, 3.0, 0x3d5644); B.prop.add(UNIT.gable, M(0, 2.5, 0, 0, 0, 0, 4.7, 1.0, 3.5), 0x4a4d52);
    boxB(B.prop, -0.6, 1.05, 1.52, 1.5, 2.1, 0.05, 0x2c3f32); boxB(B.prop, -0.6, 1.05, 1.55, 0.05, 2.1, 0.02, 0x1d2a21);
    for (const s of [-2.12, 2.12]) boxB(B.prop, s, 1.25, 0, 0.06, 2.5, 3.06, 0xe9e4d6);
  });
  bin(31, TZ0 + 0.9, 0x2f6f4a); bin(31.9, TZ0 + 0.9, 0x2d6cc0); bin(49.6, TZ1 - 0.9, 0x2f6f4a); bin(50.5, TZ1 - 0.9, 0x2d6cc0);
  for (let k = 0; k < 5; k++) { tube(B.metal, [36.6 + k * 0.55, 0, TZ0 - 4.6], [36.6 + k * 0.55, 0.85, TZ0 - 4.6], 0.03, ALU_D); tube(B.metal, [36.6 + k * 0.55, 0.85, TZ0 - 4.6], [36.6 + k * 0.55, 0, TZ0 - 5.3], 0.03, ALU_D); }
  // split-rail timber along the path (Presidio trail style)
  for (let x = TX0 - 4; x < TX1 + 5; x += 3.2) {
    for (const z of [TZ0 - 5.2, TZ1 + 5.2]) {
      if (Math.abs(x - 38) < 5 && z < 0) continue;
      boxB(B.far, x, 0.5, z, 0.16, 1.0, 0.16, 0x6b5a44); boxB(B.far, x + 1.6, 0.78, z, 3.2, 0.1, 0.08, 0x7a684f); boxB(B.far, x + 1.6, 0.42, z, 3.2, 0.1, 0.08, 0x73624a);
    }
  }

  // ------------------------------------------------------------------
  //  SCOREBOARD (generic) beyond the north-east corner
  // ------------------------------------------------------------------
  {
    const W = 768, H = 384, c = mkCanvas(W, H), g = c.getContext('2d'), e = mkCanvas(W, H), eg = e.getContext('2d');
    g.fillStyle = '#14161a'; g.fillRect(0, 0, W, H); eg.fillStyle = '#000'; eg.fillRect(0, 0, W, H);
    g.fillStyle = '#b3122b'; g.fillRect(0, 0, W, 84);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.font = `60px ${FONT}`; g.fillText('UHS', W / 2, 46);
    g.strokeStyle = '#3a3f48'; g.lineWidth = 6; g.strokeRect(3, 3, W - 6, H - 6);
    g.font = `34px ${FONT}`; g.fillStyle = '#e8e8e2';
    g.fillText('HOME', 150, 128); g.fillText('GUEST', W - 150, 128); g.font = `24px ${FONT}`; g.fillText('PERIOD', W / 2, 262);
    const led = (txt, x, y, size, col) => {
      for (const ctx of [g, eg]) { ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `${size}px "Courier New", monospace`; ctx.fillStyle = ctx === g ? '#2a1c08' : '#000'; ctx.fillRect(x - size * 0.34 * txt.length - 10, y - size * 0.5, size * 0.68 * txt.length + 20, size); ctx.fillStyle = col; ctx.font = `bold ${size}px "Courier New", monospace`; ctx.fillText(txt, x, y + 4); }
    };
    led('14', 150, 220, 120, '#ffb428'); led('7', W - 150, 220, 120, '#ffb428'); led('4:21', W / 2, 158, 84, '#ff5a3c'); led('2', W / 2, 316, 64, '#ffb428');
    for (let y = 90; y < H; y += 4) { for (const ctx of [g, eg]) { ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fillRect(0, y, W, 1.5); } }
    const sbMat = new THREE.MeshStandardMaterial({ map: tex(c), emissive: 0xffffff, emissiveMap: tex(e), emissiveIntensity: 2.4, roughness: 0.5 });
    const sx = TX1 + 6.5, sz = TZ0 + 9, ry = Math.atan2(MX + 26 - sx, MZ - sz);
    const sb = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 3.6), sbMat);
    sb.position.set(sx, 6.0, sz); sb.rotation.y = ry; sb.translateZ(0.16); sb.name = 'scoreboard'; root.add(sb);
    frame(sx, 0, sz, ry, () => {
      boxB(B.prop, 0, 6.0, 0, 7.5, 3.9, 0.3, 0x1b1d21);
      for (const s of [-2.6, 2.6]) boxB(B.prop, s, 2.1, -0.05, 0.3, 4.2, 0.3, 0x2a2d33);
      boxB(B.prop, 0, 4.0, -0.05, 5.5, 0.16, 0.16, 0x2a2d33);
    });
  }

  // ------------------------------------------------------------------
  //  BUILDINGS glimpsed through the trees
  // ------------------------------------------------------------------
  const CLEAR = [];          // [x, z, r] discs kept free of tall trees
  // Presidio barracks style: cream stucco, white trim, red tile gable roof, a porch
  function presidio(cx, cz, ry, len, dep, floors, o = {}) {
    const y0 = terrH(cx, cz) - 0.3, fh = 3.6, h = floors * fh + 0.8, wall = o.wall || 0xeadfc4, roof = o.roof || 0xa9482f;
    frame(cx, y0, cz, ry, () => {
      boxB(B.far, 0, h / 2, 0, len, h, dep, wall);
      boxB(B.far, 0, 0.45, 0, len + 0.2, 0.9, dep + 0.2, 0xb9ad96);
      boxB(B.far, 0, h + 0.12, 0, len + 0.5, 0.26, dep + 0.5, 0xf6f2ea);
      B.far.add(UNIT.gable, M(0, h + 0.24, 0, 0, 0, 0, len + 1.3, dep * 0.34, dep + 1.5), roof, null, [0.82, 1.1]);
      for (let k = 0; k < 3; k++) boxB(B.far, -len * 0.3 + k * len * 0.3, h + dep * 0.34, 0, 0.9, 1.6, 0.9, 0x9a5a44);          // chimneys
      const bays = Math.max(2, Math.round(len / 3.2));
      for (const s of [1, -1]) B.facade.add(UNIT.plane, M(0, 0.9 + floors * fh / 2, s * (dep / 2 + 0.02), 0, s > 0 ? 0 : Math.PI, 0, len - 0.6, floors * fh, 1), wall, [0, 0, bays, floors]);
      for (const s of [1, -1]) B.facade.add(UNIT.plane, M(s * (len / 2 + 0.02), 0.9 + floors * fh / 2, 0, 0, s * Math.PI / 2, 0, dep - 0.6, floors * fh, 1), wall, [0, 0, Math.max(1, Math.round(dep / 3.4)), floors]);
      if (o.porch !== false) {
        boxB(B.far, 0, fh + 0.5, dep / 2 + 1.5, len * 0.86, 0.22, 3.0, 0xf6f2ea);
        B.far.add(UNIT.box, M(0, fh + 0.95, dep / 2 + 1.5, 0.16, 0, 0, len * 0.9, 0.16, 3.4), roof);
        for (let x = -len * 0.41; x <= len * 0.411; x += len * 0.82 / Math.max(3, Math.round(len / 3.4))) cylB(B.far, x, fh / 2 + 0.3, dep / 2 + 2.8, 0.16, fh + 0.4, 0xf6f2ea, 0, 0, 0, UNIT.cyl8);
        boxB(B.far, 0, 0.3, dep / 2 + 1.5, len * 0.86, 0.6, 3.0, 0xb9ad96);
      }
    });
    CLEAR.push([cx, cz, Math.max(len, dep) * 0.62]);
  }
  // east: one long building square-on to the field, seen over the goal through a gap in the trees
  presidio(L + 62, MZ - 6, -Math.PI / 2, 34, 12, 2);
  CLEAR.push([L + 44, MZ - 6, 9], [L + 33, MZ - 5, 6]);
  presidio(L + 70, MZ + 46, -Math.PI / 2 - 0.25, 22, 11, 2);
  // north: a row stepping away toward the Main Post
  presidio(8, -86, 0.06, 30, 11, 2); presidio(52, -92, -0.05, 26, 11, 3); presidio(96, -84, -0.3, 22, 10, 2);
  CLEAR.push([8, -68, 8], [52, -72, 8], [30, -112, 20]);
  presidio(30, -132, 0, 40, 12, 3, { porch: false });
  // south: big houses beyond the Presidio wall
  for (const [x, w, fl, wall, roof] of [[-34, 16, 3, 0xe6e1d6, 0x4a4d55], [-10, 14, 3, 0xd9c7a8, 0x6b4a3a], [12, 17, 3, 0xf0ece2, 0x3f434a], [36, 13, 4, 0xc9b7a2, 0x5a3f36], [57, 18, 3, 0xe9e3d2, 0x4a4d55], [82, 15, 3, 0xd6d9dc, 0x3f434a], [104, 16, 4, 0xe8d9bd, 0x6b4a3a]]) {
    presidio(x, MZ + 116 + rr(-3, 3), Math.PI, w, 13, fl, { wall, roof, porch: false });
  }
  CLEAR.push([24, MZ + 96, 7], [70, MZ + 98, 7]);
  // the Presidio wall (low stone) along the south boundary
  for (let x = -120; x < 200; x += 8) boxB(B.far, x + 4, terrH(x + 4, MZ + 100) + 0.5, MZ + 100, 8.05, 1.5, 0.7, pick([0x8a8474, 0x7f7a6c, 0x938c7a]));

  // ------------------------------------------------------------------
  //  TREES: eucalyptus, Monterey cypress, Monterey pine, coastal scrub
  // ------------------------------------------------------------------
  const leafTex = (() => {
    const S = 128, c = mkCanvas(S, S), g = c.getContext('2d');
    g.fillStyle = '#d6d6d6'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 900; i++) { const v = rnd() < 0.5 ? 255 : 70; g.fillStyle = `rgba(${v},${v},${v},${rr(0.08, 0.3)})`; g.beginPath(); g.ellipse(rnd() * S, rnd() * S, rr(1.5, 5), rr(1, 3), rnd() * 3, 0, TAU); g.fill(); }
    return tex(c, { wrap: true });
  })();
  const treeMat = vc({ map: leafTex, roughness: 0.92, metalness: 0 });
  const sway = { value: 0 };
  treeMat.onBeforeCompile = (sh) => {
    sh.uniforms.uSway = sway;
    sh.vertexShader = 'uniform float uSway;\n' + sh.vertexShader.replace('#include <begin_vertex>', [
      '#include <begin_vertex>',
      '#ifdef USE_INSTANCING',
      '  float swPh = instanceMatrix[3][0] * 0.13 + instanceMatrix[3][2] * 0.17;',
      '#else',
      '  float swPh = 0.0;',
      '#endif',
      '  float swK = max(0.0, position.y - 5.0) * 0.012;',
      '  transformed.x += sin(uSway * 0.9 + swPh + position.y * 0.17) * swK;',
      '  transformed.z += cos(uSway * 0.7 + swPh * 1.3 + position.x * 0.23) * swK * 0.7;',
    ].join('\n'));
  };
  function leaf(tb, x, y, z, rx, ry, rz, col, grad = [0.5, 1.12]) {
    _o.position.set(x, y, z); _o.rotation.set(rr(-0.25, 0.25), rnd() * TAU, rr(-0.25, 0.25)); _o.scale.set(rx, ry, rz); _o.updateMatrix();
    _c.set(col).multiplyScalar(rr(0.86, 1.1));
    tb.add(pick(BLOBS), _o.matrix, _c.getHex(), [0, 0, 3, 2], grad);
  }
  const limb = (tb, a, b, r, col) => tb.add(UNIT.taper, segM(a[0], a[1], a[2], b[0], b[1], b[2], r), col, [0, 0, 1, 3]);
  function eucalyptus(k) {
    const tb = new Batch(null), H = 30 + k * 2;
    const bark = ['#cdbd9f', '#bcab8c', '#d9ccb2', '#a8987c'], leafC = ['#5f7551', '#6d845b', '#7b9067', '#55694a', '#647a5c'];
    const la = rnd() * TAU, lx = Math.cos(la) * rr(0.6, 1.6), lz = Math.sin(la) * rr(0.6, 1.6);
    const pts = [[0, -1, 0], [lx * 0.3, H * 0.24, lz * 0.3], [lx * 1.1, H * 0.48, lz * 1.1], [lx * 1.5, H * 0.72, lz * 1.5], [lx * 1.2, H * 0.93, lz * 1.2]];
    const rad = [0.66, 0.5, 0.36, 0.22];
    for (let i = 0; i < 4; i++) limb(tb, pts[i], pts[i + 1], rad[i], bark[i]);
    tb.add(UNIT.taper, M(0, 0.6, 0, 0, 0, 0, 1.0, 2.4, 1.0), '#a8987c');                 // root flare
    for (let i = 0; i < 5; i++) tb.add(UNIT.box, M(Math.cos(i * 1.3) * 0.5, rr(3, 9), Math.sin(i * 1.3) * 0.5, 0, i * 1.3, 0.05, 0.1, rr(2, 4), 0.3), '#8a6f52');   // peeling bark ribbons
    const ends = [[pts[4][0], pts[4][1], pts[4][2]]];
    const nl = 5 + k;
    for (let i = 0; i < nl; i++) {
      const t = rr(0.42, 0.9), a = i / nl * TAU + rr(-0.5, 0.5), len = rr(4.5, 8.5) * (1.15 - t * 0.5);
      const bx = lx * 1.2 * t, by = H * t, bz = lz * 1.2 * t;
      const e = [bx + Math.cos(a) * len, by + len * rr(0.45, 0.95), bz + Math.sin(a) * len];
      limb(tb, [bx, by, bz], e, 0.2, bark[1]); ends.push(e);
      if (rnd() < 0.6) { const e2 = [e[0] + Math.cos(a + 0.8) * 3, e[1] + rr(1, 3), e[2] + Math.sin(a + 0.8) * 3]; limb(tb, e, e2, 0.11, bark[1]); ends.push(e2); }
    }
    for (const e of ends) {
      leaf(tb, e[0], e[1] + 0.6, e[2], rr(2.6, 4.0), rr(2.0, 3.0), rr(2.6, 4.0), pick(leafC));
      const nd = 1 + (rnd() * 3 | 0);
      for (let j = 0; j < nd; j++) leaf(tb, e[0] + rr(-2.6, 2.6), e[1] - rr(1.2, 3.4), e[2] + rr(-2.6, 2.6), rr(1.3, 2.2), rr(2.2, 3.6), rr(1.3, 2.2), pick(leafC), [0.42, 1.0]);   // drooping sprays
    }
    return tb.build().geometry;
  }
  function cypress(k) {
    const tb = new Batch(null), H = 17 + k * 2.5;
    const bark = '#4f443b', leafC = ['#2d4b2f', '#36573a', '#27422b', '#3d5d3c'];
    const pts = [[0, -1, 0], [0.9, H * 0.24, 0.2], [2.4, H * 0.46, 0.5], [3.4, H * 0.66, 0.2]];     // wind-swept lean to the east
    for (let i = 0; i < 3; i++) limb(tb, pts[i], pts[i + 1], [0.8, 0.58, 0.42][i], bark);
    tb.add(UNIT.taper, M(0, 0.4, 0, 0, 0, 0, 1.3, 2.2, 1.3), '#453b33');
    const nb = 6 + k;
    for (let i = 0; i < nb; i++) {
      const t = rr(0.45, 1), a = i / nb * TAU + rr(-0.3, 0.3), len = rr(5, 8.5);
      const b = [pts[2][0] + (pts[3][0] - pts[2][0]) * (t - 0.45) / 0.55, H * (0.4 + t * 0.26), 0.3];
      const e = [b[0] + Math.cos(a) * len + 1.5, H * rr(0.74, 0.9), b[2] + Math.sin(a) * len];
      limb(tb, b, e, 0.26, bark);
      leaf(tb, e[0], e[1] + 0.5, e[2], rr(3.6, 5.4), rr(1.2, 1.8), rr(3.2, 4.8), pick(leafC), [0.4, 1.2]);
    }
    for (let i = 0; i < 4 + k; i++) leaf(tb, 3.4 + rr(-4.5, 5.5), H * rr(0.9, 1.0), rr(-4.5, 4.5), rr(3.4, 5.2), rr(1.1, 1.6), rr(3.2, 4.6), pick(leafC), [0.45, 1.25]);   // the flat top
    leaf(tb, 2.6, H * 0.8, 0.2, 4.2, 1.6, 4.0, leafC[2], [0.35, 0.9]);
    return tb.build().geometry;
  }
  function pine() {
    const tb = new Batch(null), H = 21;
    const bark = '#5a4636', leafC = ['#3c5c38', '#476b40', '#33522f'];
    limb(tb, [0, -1, 0], [0.4, H * 0.5, 0.2], 0.6, bark); limb(tb, [0.4, H * 0.5, 0.2], [0.2, H * 0.9, -0.2], 0.38, bark);
    for (let i = 0; i < 9; i++) {
      const t = i / 8, y = H * (0.42 + t * 0.56), r = 5.0 - t * 2.9, a = i * 2.4;
      leaf(tb, Math.cos(a) * r * 0.45, y, Math.sin(a) * r * 0.45, r * rr(0.8, 1.05), rr(1.7, 2.4), r * rr(0.8, 1.05), pick(leafC), [0.42, 1.18]);
    }
    for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.6; limb(tb, [0.3, H * 0.34, 0.1], [Math.cos(a) * 3.5, H * 0.3, Math.sin(a) * 3.5], 0.12, bark); }   // dead lower snags
    return tb.build().geometry;
  }
  function scrub() {
    const tb = new Batch(null), leafC = ['#4f6a3c', '#6a7a44', '#3f5a34', '#77824c', '#566f48'];
    for (let i = 0; i < 5; i++) { const a = i * 1.3, d = i ? rr(0.6, 1.6) : 0; leaf(tb, Math.cos(a) * d, rr(0.5, 1.1), Math.sin(a) * d, rr(1.0, 1.7), rr(0.8, 1.4), rr(1.0, 1.7), pick(leafC), [0.45, 1.15]); }
    return tb.build().geometry;
  }
  const TREE_GEO = { e0: eucalyptus(0), e1: eucalyptus(1), e2: eucalyptus(2), c0: cypress(0), c1: cypress(1), p0: pine(), s0: scrub() };
  const TREE_H = { e0: 32, e1: 34, e2: 36, c0: 19, c1: 21.5, p0: 22, s0: 2 };
  const TREES = { e0: [], e1: [], e2: [], c0: [], c1: [], p0: [], s0: [] };
  const allTrees = [];
  const KO_X = 66, KO_Z = 56;                 // keep-out ellipse: the title camera orbits inside this
  const koR = (x, z) => Math.hypot((x - MX) / KO_X, (z - MZ) / KO_Z);
  const inRect = (x, z, m) => x > CX0 - m && x < CX1 + m && z > CZ0 - m && z < CZ1 + m;
  const cleared = (x, z) => CLEAR.some(([cx, cz, r]) => (x - cx) ** 2 + (z - cz) ** 2 < r * r);
  function plant(kind, x, z, sc, minD) {
    if (opts.westExtension && inRect(x, z, 0)) return false;
    for (const t of allTrees) if ((t.x - x) ** 2 + (t.z - z) ** 2 < (minD + t.minD) ** 2 * 0.25) return false;
    // keep the play area in the sun: shrink (or drop) anything whose shadow would reach onto it
    let h = TREE_H[kind] * sc;
    for (let pass = 0; pass < 6 && h > 4; pass++) {
      let hit = false;
      for (const f of [1, 0.8, 0.6, 0.4]) { const px = x + SHADOW_XZ[0] * SHADOW_LEN * h * f, pz = z + SHADOW_XZ[1] * SHADOW_LEN * h * f; if (px > -5 && px < L + 2 && pz > 2 && pz < FW + 3) { hit = true; break; } }
      if (!hit) break;
      sc *= 0.86; h = TREE_H[kind] * sc;
    }
    if (kind !== 's0' && sc < 0.42) return false;
    const t = { x, z, y: terrH(x, z) - 0.25, sc, sy: rr(0.9, 1.14), ry: kind[0] === 'c' ? rr(-0.5, 0.5) : rnd() * TAU, tint: rr(0.82, 1.08), warm: rr(-0.04, 0.05), minD };
    TREES[kind].push(t); allTrees.push(t); return true;
  }
  // tall forest outside the orbit
  for (let i = 0; i < 5200 && allTrees.length < 470; i++) {
    const a = rnd() * TAU, d = Math.pow(rnd(), 1.45) * 125 + 1.5;
    const x = MX + Math.cos(a) * (KO_X + d), z = MZ + Math.sin(a) * (KO_Z + d);
    if (cleared(x, z)) continue;
    const grove = Math.sin(x * 0.031 + 1.3) * Math.cos(z * 0.036 + 0.4) + rr(-0.45, 0.45);
    let kind;
    if (d < 9 && rnd() < 0.5) kind = rnd() < 0.5 ? 'c0' : 'c1';
    else if (grove > 0.05) kind = pick(['e0', 'e1', 'e2']);
    else if (grove < -0.4) kind = rnd() < 0.55 ? pick(['c0', 'c1']) : 'p0';
    else kind = pick(['e0', 'e1', 'e2', 'p0', 'c1', 'e2']);
    plant(kind, x, z, rr(0.8, 1.18), kind[0] === 'e' ? 6.5 : 10);
  }
  // low growth between the path and the tall trees (under the camera orbit): young cypress, pines, scrub
  for (let i = 0; i < 900; i++) {
    const x = rr(CX0 - 22, CX1 + 24), z = rr(CZ0 - 22, CZ1 + 22);
    if (inRect(x, z, -1.5) || koR(x, z) > 1.06 || cleared(x, z)) continue;
    const edge = Math.min(Math.abs(x - TX0), Math.abs(x - TX1), Math.abs(z - TZ0), Math.abs(z - TZ1));
    if (rnd() < 0.3 && edge > 9) plant(pick(['c0', 'c1', 'p0', 'c0']), x, z, rr(0.4, 0.58), 9);
    else plant('s0', x, z, rr(0.7, 1.9), 2.4);
  }
  for (let i = 0; i < 260; i++) {      // scrub under the forest edge
    const a = rnd() * TAU, d = rr(0, 26), x = MX + Math.cos(a) * (KO_X + d), z = MZ + Math.sin(a) * (KO_Z + d);
    if (!cleared(x, z)) plant('s0', x, z, rr(0.8, 2.4), 2.2);
  }
  const treeMeshes = [];
  for (const [kind, list] of Object.entries(TREES)) {
    if (!list.length) continue;
    const m = new THREE.InstancedMesh(TREE_GEO[kind], treeMat, list.length);
    list.forEach((t, i) => {
      _o.position.set(t.x, t.y, t.z); _o.rotation.set(0, t.ry, 0); _o.scale.set(t.sc, t.sc * t.sy, t.sc); _o.updateMatrix();
      m.setMatrixAt(i, _o.matrix); m.setColorAt(i, _c.setRGB(t.tint + t.warm, t.tint, t.tint - t.warm));
    });
    m.castShadow = kind !== 's0'; m.receiveShadow = true; m.name = 'trees_' + kind;
    m.computeBoundingSphere(); root.add(m); treeMeshes.push(m);
  }
  // far forest: two rings of painted silhouettes that fade into the fog
  {
    const W = 2048, H = 256, c = mkCanvas(W, H), g = c.getContext('2d');
    const tree = (x, h, kind, col, hi) => {
      g.fillStyle = col;
      if (kind === 0) {             // eucalyptus: tall ragged plume on a thin trunk
        g.fillRect(x - 1.5, H - h * 0.7, 3, h * 0.7);
        for (let i = 0; i < 9; i++) { g.beginPath(); g.ellipse(x + rr(-0.16, 0.16) * h, H - h * rr(0.45, 1), h * rr(0.07, 0.15), h * rr(0.07, 0.14), 0, 0, TAU); g.fill(); }
        g.fillStyle = hi; for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(x + rr(-0.16, 0.1) * h, H - h * rr(0.7, 1), h * 0.07, h * 0.05, 0, 0, TAU); g.fill(); }
      } else {                      // cypress: flat umbrella
        g.fillRect(x - 2, H - h * 0.8, 4, h * 0.8);
        for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(x + rr(-0.35, 0.4) * h, H - h * rr(0.72, 0.98), h * rr(0.2, 0.34), h * rr(0.06, 0.1), 0, 0, TAU); g.fill(); }
        g.fillStyle = hi; for (let i = 0; i < 2; i++) { g.beginPath(); g.ellipse(x + rr(-0.3, 0.3) * h, H - h * 0.97, h * 0.22, h * 0.03, 0, 0, TAU); g.fill(); }
      }
    };
    for (let pass = 0; pass < 2; pass++) for (let x = 0; x < W; x += rr(14, 34)) {
      const kind = rnd() < 0.7 ? 0 : 1, h = kind ? rr(90, 140) : rr(150, 245);
      const col = pass ? pick(['#4d6247', '#566b4e', '#465a41']) : pick(['#5b6f56', '#64775d']);
      for (const o of [-W, 0, W]) { const s = seed; tree(x + o, h, kind, col, pass ? '#8a8f62' : '#84896a'); if (o !== W) seed = s; }
    }
    g.fillStyle = '#4a5a40'; g.fillRect(0, H - 26, W, 26);
    const t = tex(c, { wrap: true }); t.repeat.set(6, 1);
    const parts = [];
    for (const [r, h, y, off] of [[205, 46, -2, 0], [262, 58, -3, 0.37]]) {
      const cg = new THREE.CylinderGeometry(r * 1.12, r * 1.12, h, 64, 1, true); cg.scale(1, 1, 0.92); cg.translate(MX, y + h / 2, MZ);
      const U = cg.attributes.uv; for (let i = 0; i < U.count; i++) U.setX(i, U.getX(i) + off);
      parts.push(cg);
    }
    const fb = new Batch(new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.5, side: THREE.BackSide, vertexColors: true }), { recv: false });
    for (const p of parts) { fb.add(p, new THREE.Matrix4(), 0xffffff); }
    const fm = fb.build('farForest'); root.add(fm);
    parts.forEach((p) => p.dispose());
  }

  // ------------------------------------------------------------------
  //  FOG: two slow rolling curtains among the trees + drifting wisps
  // ------------------------------------------------------------------
  const fogBands = [];
  {
    const W = 1024, H = 256, c = mkCanvas(W, H), g = c.getContext('2d');
    for (let i = 0; i < 150; i++) {
      const x = rnd() * W, y = H * (0.3 + Math.pow(rnd(), 0.8) * 0.62), rw = rr(60, 190), rh = rr(18, 52);
      for (const o of [-W, 0, W]) softBlob(g, x + o, y, rw, rh, '255,255,255', rr(0.12, 0.34));
    }
    g.globalCompositeOperation = 'destination-out';
    const top = g.createLinearGradient(0, 0, 0, H * 0.45); top.addColorStop(0, 'rgba(0,0,0,1)'); top.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = top; g.fillRect(0, 0, W, H * 0.45);
    const bot = g.createLinearGradient(0, H, 0, H * 0.86); bot.addColorStop(0, 'rgba(0,0,0,1)'); bot.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = bot; g.fillRect(0, H * 0.86, W, H * 0.14);
    for (const [r, h, y, rep, op, speed, order] of [[176, 74, -4, 3, 0.62, 0.0042, 1], [112, 52, -3, 2, 0.34, -0.0027, 2]]) {
      const t = tex(c, { wrap: true, data: true }); t.repeat.set(rep, 1); t.offset.x = rnd();
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.1, r * 1.1, h, 64, 1, true), new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color('#ece6dc'), transparent: true, opacity: op, depthWrite: false, fog: false, side: THREE.BackSide }));
      m.scale.z = 0.9; m.position.set(MX, y + h / 2, MZ); m.renderOrder = order; m.name = 'fogBand'; root.add(m);
      fogBands.push({ t, speed });
    }
  }
  const softTex = (() => { const c = mkCanvas(128, 64), g = c.getContext('2d'); softBlob(g, 64, 32, 64, 32, '255,255,255', 1); for (let i = 0; i < 8; i++) softBlob(g, rr(30, 98), rr(22, 42), rr(14, 30), rr(8, 16), '255,255,255', 0.35); return tex(c, { data: true }); })();
  const WISPS = 34;
  const wisps = [];
  const wispMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: softTex }, color: { value: new THREE.Color('#efe9df') } },
    vertexShader: [
      'attribute vec3 aInfo; varying vec2 vUv; varying float vA;',
      'void main(){ vUv = uv; vec4 mv = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
      '  vA = aInfo.z * smoothstep(10.0, 45.0, -mv.z);',
      '  mv.xy += position.xy * aInfo.xy; gl_Position = projectionMatrix * mv; }'].join('\n'),
    fragmentShader: [
      'uniform sampler2D map; uniform vec3 color; varying vec2 vUv; varying float vA;',
      'void main(){ float a = texture2D(map, vUv).a * vA; if (a < 0.004) discard; gl_FragColor = vec4(color, a);',
      '#include <tonemapping_fragment>', '#include <colorspace_fragment>', '}'].join('\n'),
    transparent: true, depthWrite: false,
  });
  const wispMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), wispMat, WISPS);
  {
    const info = new Float32Array(WISPS * 3);
    for (let i = 0; i < WISPS; i++) {
      const a = rnd() * TAU, d = rr(1.12, 2.3);
      const w = { x: MX + Math.cos(a) * KO_X * d, y: rr(7, 30), z: MZ + Math.sin(a) * KO_Z * d, v: rr(0.7, 1.8) };
      wisps.push(w);
      info[i * 3] = rr(40, 90); info[i * 3 + 1] = rr(10, 22); info[i * 3 + 2] = rr(0.16, 0.36);
    }
    wispMesh.geometry.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 3));
    wispMesh.frustumCulled = false; wispMesh.renderOrder = 3; wispMesh.name = 'fogWisps'; root.add(wispMesh);
  }
  function updateWisps(dt) {
    for (let i = 0; i < WISPS; i++) {
      const w = wisps[i];
      w.x += w.v * dt; if (w.x > MX + 190) w.x -= 380;
      _o.position.set(w.x, w.y, w.z); _o.rotation.set(0, 0, 0); _o.scale.set(1, 1, 1); _o.updateMatrix(); wispMesh.setMatrixAt(i, _o.matrix);
    }
    wispMesh.instanceMatrix.needsUpdate = true;
  }
  updateWisps(0);

  // ------------------------------------------------------------------
  //  CROWD (instanced): torso, head, hat, arms, thighs, shins
  // ------------------------------------------------------------------
  const N = people.length;
  function mergedGeo(parts) { const b = new Batch(null); for (const [g, m] of parts) { b.add(g, m, 0xffffff); } const mm = b.build(); parts.forEach(([g]) => g.dispose()); return mm.geometry; }
  const geoTorso = mergedGeo([[new THREE.CylinderGeometry(0.23, 0.19, 0.62, 8), new THREE.Matrix4().makeScale(1.25, 1, 0.8)], [new THREE.SphereGeometry(0.23, 8, 3, 0, TAU, 0, Math.PI / 2), new THREE.Matrix4().makeTranslation(0, 0.3, 0).multiply(new THREE.Matrix4().makeScale(1.25, 0.5, 0.8))]]);
  const geoHead = new THREE.SphereGeometry(0.155, 8, 6); geoHead.scale(1, 1.1, 1);
  const geoHat = mergedGeo([[new THREE.SphereGeometry(0.168, 8, 3, 0, TAU, 0, Math.PI / 2), new THREE.Matrix4()], [new THREE.BoxGeometry(0.26, 0.025, 0.16), new THREE.Matrix4().makeTranslation(0, 0.0, 0.18)]]);
  const geoArms = mergedGeo([[new THREE.CylinderGeometry(0.08, 0.065, 0.58, 5), new THREE.Matrix4().makeTranslation(-0.3, -0.3, 0)], [new THREE.CylinderGeometry(0.08, 0.065, 0.58, 5), new THREE.Matrix4().makeTranslation(0.3, -0.3, 0)]]);
  const geoThighs = mergedGeo([[new THREE.CylinderGeometry(0.105, 0.09, 0.5, 6), new THREE.Matrix4().makeTranslation(-0.12, -0.24, 0)], [new THREE.CylinderGeometry(0.105, 0.09, 0.5, 6), new THREE.Matrix4().makeTranslation(0.12, -0.24, 0)]]);
  const geoShins = mergedGeo([[new THREE.CylinderGeometry(0.09, 0.075, 0.46, 6), new THREE.Matrix4().makeTranslation(-0.12, -0.24, 0)], [new THREE.CylinderGeometry(0.09, 0.075, 0.46, 6), new THREE.Matrix4().makeTranslation(0.12, -0.24, 0)], [new THREE.BoxGeometry(0.16, 0.1, 0.3), new THREE.Matrix4().makeTranslation(-0.12, -0.46, 0.06)], [new THREE.BoxGeometry(0.16, 0.1, 0.3), new THREE.Matrix4().makeTranslation(0.12, -0.46, 0.06)]]);
  const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.0 });
  const skinMat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.0 });
  const mkInst = (geo, mat, cast = true) => { const m = new THREE.InstancedMesh(geo, mat, N); m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; m.name = 'crowd'; root.add(m); return m; };
  const iTorso = mkInst(geoTorso, crowdMat), iArms = mkInst(geoArms, crowdMat), iHead = mkInst(geoHead, skinMat),
    iHat = mkInst(geoHat, crowdMat, false), iThigh = mkInst(geoThighs, crowdMat), iShin = mkInst(geoShins, crowdMat);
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
      let jump = 0; const bob = Math.sin(t * 2.1 + p.ph) * p.amp; let sw = Math.sin(t * 1.3 + p.ph) * 0.06;
      if (excited > 0) { jump = Math.abs(Math.sin(t * 8.5 + p.ph)) * (p.kind === 1 ? 0.1 : 0.42) * excited; sw += Math.sin(t * 6 + p.ph) * 0.15 * excited; }
      _e.set(0, p.ry + sw, 0); _q.setFromEuler(_e); _p.set(p.x, p.y + Math.max(0, bob) + jump, p.z); _s.setScalar(p.sc);
      _B.compose(_p, _q, _s);
      iTorso.setMatrixAt(i, _R.multiplyMatrices(_B, local(0, 1.22, 0, p.kind === 1 ? -0.08 : 0.04 * Math.sin(t + p.ph))));
      const headLook = p.look * Math.sin(t * 0.4 + p.ph);
      iHead.setMatrixAt(i, _R.multiplyMatrices(_B, local(0, 1.74, 0.02, excited * -0.25, headLook)));
      iHat.setMatrixAt(i, p.hat ? _R.multiplyMatrices(_B, local(0, 1.79, 0.02, excited * -0.25, headLook)) : _Z);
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
  for (const [k, b] of Object.entries(B)) { const m = b.build('batch_' + k); if (!m) continue; if (k === 'fence') m.renderOrder = 4; if (k === 'net') m.renderOrder = 5; root.add(m); }

  // ------------------------------------------------------------------
  //  environment map: capture the venue itself (sky + trees) for reflections
  // ------------------------------------------------------------------
  let envRT = null;
  if (renderer) {
    try {
      const pm = new THREE.PMREMGenerator(renderer);
      const cap = new THREE.Scene(); cap.fog = scene.fog; cap.background = scene.background;
      const stand = new THREE.Mesh(new THREE.PlaneGeometry(L, FW), new THREE.MeshStandardMaterial({ color: 0x2f8a3c, roughness: 0.8 }));
      stand.rotation.x = -Math.PI / 2; stand.position.set(MX, 0, MZ); root.add(stand);
      wispMesh.visible = false;
      scene.remove(root); cap.add(root);
      root.position.set(-MX, -1.6, -MZ); root.updateMatrixWorld(true);
      envRT = pm.fromScene(cap, 0.015, 0.2, 560);
      cap.remove(root); root.position.set(0, 0, 0); root.updateMatrixWorld(true); scene.add(root); root.remove(stand);
      stand.geometry.dispose(); stand.material.dispose();
      wispMesh.visible = true;
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.55;
      pm.dispose();
    } catch (err) { console.warn('venue env capture failed', err); }
  }

  // ------------------------------------------------------------------
  //  update / dispose
  // ------------------------------------------------------------------
  let lastT = 0, disposed = false;
  function update(dt, t, state = {}) {
    if (disposed) return;
    dt = Math.min(dt || 0, 0.1);
    t = t ?? (lastT + dt); lastT = t;
    sway.value = t;
    for (const f of fogBands) f.t.offset.x = (f.t.offset.x + f.speed * dt) % 1;
    updateWisps(dt);
    updateCrowd(t, state.cheer || 0);
  }
  function dispose() {
    if (disposed) return; disposed = true;
    scene.remove(root);
    const mats = new Set(), geos = new Set();
    root.traverse((o) => { if (o.geometry) geos.add(o.geometry); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.add(m)); if (o.isLight && o.shadow && o.shadow.map) o.shadow.map.dispose(); if (o.isInstancedMesh) o.dispose(); });
    geos.forEach((g) => g.dispose()); mats.forEach((m) => m.dispose());
    for (const b of Object.values(B)) b.mat.dispose();
    treeMat.dispose();
    for (const g of [...Object.values(UNIT), ...BLOBS, ...Object.values(TREE_GEO)]) g.dispose();
    TEXS.forEach((t) => t.dispose()); TEXS.length = 0;
    if (envRT) envRT.dispose();
    scene.fog = prev.fog; scene.background = prev.background; scene.environment = prev.environment;
    if (prev.envI !== undefined) scene.environmentIntensity = prev.envI;
  }
  return { root, rumble: 0, update, triggerTrain() {}, dispose, paintField };
}
