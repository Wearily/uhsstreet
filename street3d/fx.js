// fx.js - pooled particle effects for UHS Street 3D.
//
//   const fx = createFX(scene, THREE);
//   fx.burst(x, z, 'tackle' | 'juke' | 'catch' | 'td' | 'fire', opts?)
//   fx.trail(x, y, z, on)        // call every frame for an on-fire carrier
//   fx.update(dt)                // advance all effects (pass slow-mo scaled dt)
//   fx.slowmo.trigger(sec, scale) / fx.slowmo.factor(dt) -> scaled dt
//
// Everything is preallocated; no allocation happens in update()/trail().
// Units: yards, y up. Additive particles output HDR colour so they bloom.

export function createFX(scene, THREE) {
  const TAU = Math.PI * 2;
  const rnd = Math.random;
  const rr = (a, b) => a + (b - a) * rnd();
  const tmpCol = new THREE.Color();
  const lin = (hex) => { tmpCol.set(hex); return tmpCol; }; // sRGB hex -> linear

  // ------------------------------------------------------------------
  //  Point-sprite pools (additive glow + normal-blended dust)
  // ------------------------------------------------------------------
  const VERT = /* glsl */`
    attribute vec3 pcolor; attribute float palpha; attribute float psize; attribute float pseed;
    uniform float uScale;
    varying vec3 vColor; varying float vAlpha; varying float vSeed;
    void main() {
      vColor = pcolor; vAlpha = palpha; vSeed = pseed;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = clamp(psize * uScale / max(0.1, -mv.z), 0.0, 384.0);
    }`;
  const FRAG_GLOW = /* glsl */`
    varying vec3 vColor; varying float vAlpha; varying float vSeed;
    void main() {
      vec2 d = gl_PointCoord * 2.0 - 1.0;
      float r2 = dot(d, d);
      if (r2 > 1.0) discard;
      float core = exp(-r2 * 7.0);
      float halo = exp(-r2 * 2.2) * 0.35 * (1.0 - r2);
      gl_FragColor = vec4(vColor * (core * 1.4 + halo), vAlpha);
    }`;
  const FRAG_DUST = /* glsl */`
    varying vec3 vColor; varying float vAlpha; varying float vSeed;
    void main() {
      vec2 d = gl_PointCoord * 2.0 - 1.0;
      float a = atan(d.y, d.x);
      float s = vSeed * 6.2831;
      float lump = 1.0 + 0.13 * sin(a * 3.0 + s) + 0.08 * sin(a * 5.0 - s * 1.7);
      float r = length(d) * lump;
      if (r > 1.0) discard;
      float m = 1.0 - smoothstep(0.25, 1.0, r);
      // fake top light + inner billow for puffiness
      float shade = 0.72 + 0.38 * (-d.y) + 0.12 * sin(d.x * 4.0 + s) * (1.0 - r);
      gl_FragColor = vec4(vColor * shade, m * vAlpha);
    }`;

  function makePool(max, frag, blending, order) {
    const P = {
      max, n: 0,
      p: new Float32Array(max * 3), v: new Float32Array(max * 3),
      c0: new Float32Array(max * 3), c1: new Float32Array(max * 3),
      age: new Float32Array(max), life: new Float32Array(max),
      s0: new Float32Array(max), s1: new Float32Array(max),
      a0: new Float32Array(max), drag: new Float32Array(max),
      grav: new Float32Array(max), turb: new Float32Array(max), seed: new Float32Array(max),
      gPos: new Float32Array(max * 3), gCol: new Float32Array(max * 3),
      gA: new Float32Array(max), gS: new Float32Array(max), gSeed: new Float32Array(max),
    };
    const g = new THREE.BufferGeometry();
    const mk = (arr, k) => { const a = new THREE.BufferAttribute(arr, k); a.setUsage(THREE.DynamicDrawUsage); return a; };
    P.aPos = mk(P.gPos, 3); P.aCol = mk(P.gCol, 3); P.aA = mk(P.gA, 1); P.aS = mk(P.gS, 1); P.aSeed = mk(P.gSeed, 1);
    g.setAttribute('position', P.aPos); g.setAttribute('pcolor', P.aCol);
    g.setAttribute('palpha', P.aA); g.setAttribute('psize', P.aS); g.setAttribute('pseed', P.aSeed);
    g.setDrawRange(0, 0);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 400 } }, vertexShader: VERT, fragmentShader: frag,
      transparent: true, depthWrite: false, depthTest: true, blending, fog: false,
    });
    const pts = new THREE.Points(g, mat);
    pts.frustumCulled = false; pts.renderOrder = order;
    const vsize = new THREE.Vector2();
    pts.onBeforeRender = (renderer, _s, cam) => {
      renderer.getDrawingBufferSize(vsize);
      // world-size -> pixels: size * (H/2) * proj[1][1] / depth
      mat.uniforms.uScale.value = vsize.y * 0.5 * cam.projectionMatrix.elements[5];
    };
    scene.add(pts);
    P.geo = g; P.pts = pts;
    return P;
  }

  const glow = makePool(2000, FRAG_GLOW, THREE.AdditiveBlending, 12);
  const dust = makePool(1300, FRAG_DUST, THREE.NormalBlending, 11);

  // emit one particle. colours are linear RGB (may exceed 1 for glow).
  function emit(P, x, y, z, vx, vy, vz, life, s0, s1, r0, g0, b0, r1, g1, b1, alpha, drag, grav, turb) {
    let i;
    if (P.n < P.max) i = P.n++;
    else i = (rnd() * P.max) | 0; // pool full: recycle a random slot
    const i3 = i * 3;
    P.p[i3] = x; P.p[i3 + 1] = y; P.p[i3 + 2] = z;
    P.v[i3] = vx; P.v[i3 + 1] = vy; P.v[i3 + 2] = vz;
    P.c0[i3] = r0; P.c0[i3 + 1] = g0; P.c0[i3 + 2] = b0;
    P.c1[i3] = r1; P.c1[i3 + 1] = g1; P.c1[i3 + 2] = b1;
    P.age[i] = 0; P.life[i] = life; P.s0[i] = s0; P.s1[i] = s1; P.a0[i] = alpha;
    P.drag[i] = drag; P.grav[i] = grav; P.turb[i] = turb; P.seed[i] = rnd();
  }

  function copySlot(P, d, s) {
    const d3 = d * 3, s3 = s * 3;
    for (let k = 0; k < 3; k++) {
      P.p[d3 + k] = P.p[s3 + k]; P.v[d3 + k] = P.v[s3 + k];
      P.c0[d3 + k] = P.c0[s3 + k]; P.c1[d3 + k] = P.c1[s3 + k];
    }
    P.age[d] = P.age[s]; P.life[d] = P.life[s]; P.s0[d] = P.s0[s]; P.s1[d] = P.s1[s];
    P.a0[d] = P.a0[s]; P.drag[d] = P.drag[s]; P.grav[d] = P.grav[s]; P.turb[d] = P.turb[s]; P.seed[d] = P.seed[s];
  }

  let clock = 0;
  function stepPool(P, dt, isDust) {
    let i = 0;
    while (i < P.n) {
      P.age[i] += dt;
      if (P.age[i] >= P.life[i]) { P.n--; if (i !== P.n) copySlot(P, i, P.n); continue; }
      const i3 = i * 3, t = P.age[i] / P.life[i];
      const k = Math.exp(-P.drag[i] * dt);
      let vx = P.v[i3] * k, vy = P.v[i3 + 1] * k - 9.8 * P.grav[i] * dt, vz = P.v[i3 + 2] * k;
      const tb = P.turb[i];
      if (tb !== 0) {
        const ph = P.seed[i] * 40 + clock * 7;
        vx += Math.sin(ph) * tb * dt; vz += Math.cos(ph * 1.3) * tb * dt;
      }
      let y = P.p[i3 + 1] + vy * dt;
      if (y < 0.02) { y = 0.02; vy = Math.abs(vy) * 0.3; vx *= 0.6; vz *= 0.6; }
      P.v[i3] = vx; P.v[i3 + 1] = vy; P.v[i3 + 2] = vz;
      P.p[i3] += vx * dt; P.p[i3 + 1] = y; P.p[i3 + 2] += vz * dt;
      // write gpu
      P.gPos[i3] = P.p[i3]; P.gPos[i3 + 1] = y; P.gPos[i3 + 2] = P.p[i3 + 2];
      const ct = isDust ? t : Math.min(1, t * 1.4);
      P.gCol[i3] = P.c0[i3] + (P.c1[i3] - P.c0[i3]) * ct;
      P.gCol[i3 + 1] = P.c0[i3 + 1] + (P.c1[i3 + 1] - P.c0[i3 + 1]) * ct;
      P.gCol[i3 + 2] = P.c0[i3 + 2] + (P.c1[i3 + 2] - P.c0[i3 + 2]) * ct;
      // size: ease-out growth for dust, linear for glow
      const st = isDust ? 1 - (1 - t) * (1 - t) : t;
      P.gS[i] = P.s0[i] + (P.s1[i] - P.s0[i]) * st;
      // alpha: quick fade in, smooth fade out
      const fin = Math.min(1, t * (isDust ? 10 : 25));
      const fout = isDust ? (1 - t) * (1 - t) : 1 - t * t;
      P.gA[i] = P.a0[i] * fin * fout;
      P.gSeed[i] = P.seed[i];
      i++;
    }
    P.geo.setDrawRange(0, P.n);
    if (P.n > 0) {
      for (const a of [P.aPos, P.aCol]) { a.clearUpdateRanges(); a.addUpdateRange(0, P.n * 3); a.needsUpdate = true; }
      for (const a of [P.aA, P.aS, P.aSeed]) { a.clearUpdateRanges(); a.addUpdateRange(0, P.n); a.needsUpdate = true; }
    }
  }

  // ------------------------------------------------------------------
  //  Shockwave rings (ground decals, additive)
  // ------------------------------------------------------------------
  const RING_FRAG = /* glsl */`
    uniform float uP; uniform vec3 uColor; uniform float uWidth;
    varying vec2 vUv;
    void main() {
      vec2 d = vUv * 2.0 - 1.0;
      float r = length(d);
      float edge = 0.92 - 0.08 * uP;
      float band = exp(-pow((r - edge) / uWidth, 2.0));
      float fill = smoothstep(edge, 0.0, r) * 0.18 * (1.0 - uP);
      float a = (band + fill) * (1.0 - uP) * (1.0 - uP);
      if (r > 1.0) discard;
      gl_FragColor = vec4(uColor * a, a);
    }`;
  const RING_VERT = /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const ringGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const rings = [];
  for (let i = 0; i < 10; i++) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uP: { value: 0 }, uColor: { value: new THREE.Color() }, uWidth: { value: 0.08 } },
      vertexShader: RING_VERT, fragmentShader: RING_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    });
    const m = new THREE.Mesh(ringGeo, mat);
    m.visible = false; m.renderOrder = 10; m.frustumCulled = false;
    scene.add(m);
    rings.push({ m, mat, age: 0, life: 1, r0: 0, r1: 1 });
  }
  let ringIdx = 0;
  function ring(x, y, z, r0, r1, life, hex, intensity, width) {
    const R = rings[ringIdx]; ringIdx = (ringIdx + 1) % rings.length;
    R.age = 0; R.life = life; R.r0 = r0; R.r1 = r1;
    R.m.position.set(x, y, z); R.m.visible = true;
    R.mat.uniforms.uColor.value.copy(lin(hex)).multiplyScalar(intensity);
    R.mat.uniforms.uWidth.value = width;
    R.mat.uniforms.uP.value = 0;
    R.m.scale.setScalar(r0 * 2);
  }
  function stepRings(dt) {
    for (const R of rings) {
      if (!R.m.visible) continue;
      R.age += dt;
      const t = R.age / R.life;
      if (t >= 1) { R.m.visible = false; continue; }
      const e = 1 - Math.pow(1 - t, 3); // fast out
      R.m.scale.setScalar((R.r0 + (R.r1 - R.r0) * e) * 2);
      R.mat.uniforms.uP.value = t;
    }
  }

  // ------------------------------------------------------------------
  //  Confetti / streamers: instanced flat quads that flutter
  // ------------------------------------------------------------------
  function makeFlutter(max, w, h, dragBase) {
    const geo = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false });
    const mesh = new THREE.InstancedMesh(geo, mat, max);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0; mesh.frustumCulled = false; mesh.renderOrder = 9;
    scene.add(mesh);
    return {
      mesh, max, n: 0, dragBase,
      p: new Float32Array(max * 3), v: new Float32Array(max * 3), ax: new Float32Array(max * 3),
      ang: new Float32Array(max), spin: new Float32Array(max), col: new Float32Array(max * 3),
      age: new Float32Array(max), life: new Float32Array(max), seed: new Float32Array(max),
      landed: new Uint8Array(max), sway: new Float32Array(max),
    };
  }
  const confetti = makeFlutter(620, 0.26, 0.17, 3.2);
  const streamers = makeFlutter(110, 0.09, 1.1, 2.2);

  function emitFlutter(F, x, y, z, vx, vy, vz, r, g, b, life) {
    let i;
    if (F.n < F.max) i = F.n++; else i = (rnd() * F.max) | 0;
    const i3 = i * 3;
    F.p[i3] = x; F.p[i3 + 1] = y; F.p[i3 + 2] = z;
    F.v[i3] = vx; F.v[i3 + 1] = vy; F.v[i3 + 2] = vz;
    // random unit rotation axis
    let ax = rr(-1, 1), ay = rr(-1, 1), az = rr(-1, 1);
    const l = Math.hypot(ax, ay, az) || 1;
    F.ax[i3] = ax / l; F.ax[i3 + 1] = ay / l; F.ax[i3 + 2] = az / l;
    F.ang[i] = rnd() * TAU; F.spin[i] = rr(5, 14) * (rnd() < 0.5 ? -1 : 1);
    F.col[i3] = r; F.col[i3 + 1] = g; F.col[i3 + 2] = b;
    F.age[i] = 0; F.life[i] = life; F.seed[i] = rnd() * 100; F.landed[i] = 0; F.sway[i] = rr(2, 5);
  }
  function copyFlutter(F, d, s) {
    const d3 = d * 3, s3 = s * 3;
    for (let k = 0; k < 3; k++) {
      F.p[d3 + k] = F.p[s3 + k]; F.v[d3 + k] = F.v[s3 + k]; F.ax[d3 + k] = F.ax[s3 + k]; F.col[d3 + k] = F.col[s3 + k];
    }
    F.ang[d] = F.ang[s]; F.spin[d] = F.spin[s]; F.age[d] = F.age[s]; F.life[d] = F.life[s];
    F.seed[d] = F.seed[s]; F.landed[d] = F.landed[s]; F.sway[d] = F.sway[s];
  }
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _qf = new THREE.Quaternion();
  const _ax = new THREE.Vector3(), _pos = new THREE.Vector3(), _scl = new THREE.Vector3();
  _qf.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2); // lying flat
  function stepFlutter(F, dt) {
    const im = F.mesh.instanceMatrix.array, ic = F.mesh.instanceColor.array;
    let i = 0;
    while (i < F.n) {
      F.age[i] += dt;
      if (F.age[i] >= F.life[i]) { F.n--; if (i !== F.n) copyFlutter(F, i, F.n); continue; }
      const i3 = i * 3;
      if (!F.landed[i]) {
        // drag grows as the piece slows (tumbling flat paper), gentle sway
        const k = Math.exp(-F.dragBase * dt);
        const ph = F.seed[i] + F.age[i] * F.sway[i];
        let vx = F.v[i3] * k + Math.sin(ph) * 3.0 * dt;
        let vy = F.v[i3 + 1] * k - 9.8 * dt * 0.9;
        let vz = F.v[i3 + 2] * k + Math.cos(ph * 0.8) * 3.0 * dt;
        F.v[i3] = vx; F.v[i3 + 1] = vy; F.v[i3 + 2] = vz;
        F.p[i3] += vx * dt; F.p[i3 + 1] += vy * dt; F.p[i3 + 2] += vz * dt;
        F.ang[i] += F.spin[i] * dt;
        if (F.p[i3 + 1] <= 0.03) {
          F.p[i3 + 1] = 0.02 + rnd() * 0.01; F.landed[i] = 1;
          F.life[i] = Math.min(F.life[i], F.age[i] + rr(1.2, 2.4));
        }
      }
      const t = F.age[i] / F.life[i];
      const sc = t > 0.85 ? (1 - t) / 0.15 : Math.min(1, F.age[i] * 12);
      _pos.set(F.p[i3], F.p[i3 + 1], F.p[i3 + 2]);
      let bright;
      if (F.landed[i]) { _q.copy(_qf); bright = 0.75; }
      else {
        _ax.set(F.ax[i3], F.ax[i3 + 1], F.ax[i3 + 2]);
        _q.setFromAxisAngle(_ax, F.ang[i]);
        bright = 0;
      }
      _scl.set(sc, sc, sc);
      _m4.compose(_pos, _q, _scl);
      _m4.toArray(im, i * 16);
      if (!F.landed[i]) {
        // face normal = local z axis; glint when facing up/towards the lights
        const ny = _m4.elements[9] / (sc || 1);
        const nz = _m4.elements[10] / (sc || 1);
        bright = 0.4 + 0.45 * Math.abs(ny) + 0.2 * Math.max(0, -nz) + (Math.abs(ny) > 0.96 ? 0.45 : 0);
      }
      ic[i3] = F.col[i3] * bright; ic[i3 + 1] = F.col[i3 + 1] * bright; ic[i3 + 2] = F.col[i3 + 2] * bright;
      i++;
    }
    F.mesh.count = F.n;
    if (F.n > 0) {
      F.mesh.instanceMatrix.clearUpdateRanges(); F.mesh.instanceMatrix.addUpdateRange(0, F.n * 16);
      F.mesh.instanceMatrix.needsUpdate = true;
      F.mesh.instanceColor.clearUpdateRanges(); F.mesh.instanceColor.addUpdateRange(0, F.n * 3);
      F.mesh.instanceColor.needsUpdate = true;
    }
  }

  // ------------------------------------------------------------------
  //  Effect recipes
  // ------------------------------------------------------------------
  const DUST = [0.42, 0.37, 0.31];   // warm grey (linear)
  const DUST_D = [0.24, 0.205, 0.17]; // darker clod colour

  function dustPuff(x, y, z, vx, vy, vz, life, s0, s1, alpha, shade, drag, grav) {
    const j = rr(0.85, 1.15) * shade;
    emit(dust, x, y, z, vx, vy, vz, life, s0, s1,
      DUST[0] * j * 1.1, DUST[1] * j * 1.1, DUST[2] * j * 1.1, DUST[0] * j * 0.85, DUST[1] * j * 0.85, DUST[2] * j * 0.85,
      alpha, drag, grav, 1.5);
  }

  function tackle(x, z, o) {
    const pw = o.power ?? 1;
    // big central billow
    for (let i = 0; i < 26 * pw; i++) {
      const a = rnd() * TAU, sp = rr(0.5, 3.5);
      dustPuff(x + Math.cos(a) * rr(0, 0.6), rr(0.2, 1.1), z + Math.sin(a) * rr(0, 0.6),
        Math.cos(a) * sp, rr(0.8, 3.2), Math.sin(a) * sp, rr(1.0, 1.8), rr(0.9, 1.4), rr(2.8, 4.2), rr(0.7, 0.9), 1, 2.4, -0.03);
    }
    // low radial ground wave of dust
    for (let i = 0; i < 34 * pw; i++) {
      const a = (i / 34) * TAU + rr(-0.1, 0.1), sp = rr(6, 11);
      dustPuff(x + Math.cos(a) * 0.5, 0.25, z + Math.sin(a) * 0.5,
        Math.cos(a) * sp, rr(0.2, 1.2), Math.sin(a) * sp, rr(0.7, 1.1), rr(0.6, 0.9), rr(1.8, 2.6), rr(0.6, 0.8), 0.9, 3.6, 0);
    }
    // debris clods / turf chunks: small dark, ballistic
    for (let i = 0; i < 22 * pw; i++) {
      const a = rnd() * TAU, sp = rr(2, 6);
      const j = rr(0.7, 1.1);
      emit(dust, x, rr(0.2, 0.7), z, Math.cos(a) * sp, rr(4, 8), Math.sin(a) * sp, rr(0.7, 1.1), rr(0.12, 0.2), rr(0.08, 0.14),
        DUST_D[0] * j, DUST_D[1] * j, DUST_D[2] * j, DUST_D[0] * j, DUST_D[1] * j, DUST_D[2] * j, 1.0, 0.4, 1.0, 0);
    }
    // sparks: hot, fast, short
    for (let i = 0; i < 26 * pw; i++) {
      const a = rnd() * TAU, sp = rr(6, 14), up = rr(2, 8);
      emit(glow, x, rr(0.7, 1.3), z, Math.cos(a) * sp, up, Math.sin(a) * sp, rr(0.25, 0.5), rr(0.16, 0.24), 0.04,
        4, 2.6, 0.9, 2.4, 0.6, 0.08, 1, 3.0, 0.9, 0);
    }
    // impact flash
    emit(glow, x, 1.0, z, 0, 0, 0, 0.12, 1.6 * pw, 2.8 * pw, 2.2, 1.7, 1.1, 0.8, 0.4, 0.1, 1, 0, 0, 0);
    ring(x, 0.04, z, 0.4, 5.5 * pw, 0.42, '#ffc98a', 1.3, 0.05);
  }

  function juke(x, z, o) {
    // direction of the cut (where the player is heading); dirt sprays opposite
    let dx = o.dx ?? 1, dz = o.dz ?? 0;
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const px = -dz, pz = dx; // perpendicular
    const side = o.side ?? (rnd() < 0.5 ? -1 : 1);
    for (let i = 0; i < 34; i++) {
      // spray backwards + outward to the planted-foot side, in a streak
      const back = rr(3, 10), out = rr(1, 6) * side;
      const off = rr(-0.2, 1.4); // streak along the slide path
      dustPuff(x - dx * off, rr(0.05, 0.2), z - dz * off,
        -dx * back + px * out, rr(0.3, 1.5), -dz * back + pz * out, rr(0.45, 0.8), rr(0.3, 0.45), rr(1.0, 1.7), rr(0.65, 0.85), 1.1, 3.2, 0.05);
    }
    for (let i = 0; i < 12; i++) {
      const back = rr(3, 7), out = rr(0, 3) * side;
      const j = rr(0.7, 1.1);
      emit(dust, x, 0.1, z, -dx * back + px * out, rr(1.5, 3.5), -dz * back + pz * out, rr(0.4, 0.6), 0.09, 0.06,
        DUST_D[0] * j, DUST_D[1] * j, DUST_D[2] * j, DUST_D[0] * j, DUST_D[1] * j, DUST_D[2] * j, 1, 0.5, 1, 0);
    }
    // a couple of white "speed" glints off the cleat
    for (let i = 0; i < 6; i++) {
      emit(glow, x, 0.15, z, -dx * rr(4, 8) + px * side * rr(0, 2), rr(0.5, 2), -dz * rr(4, 8) + pz * side * rr(0, 2),
        rr(0.15, 0.25), 0.12, 0.03, 3, 3, 3, 1.5, 1.4, 1.2, 1, 4, 0.3, 0);
    }
    ring(x, 0.04, z, 0.2, 1.6, 0.25, '#fff2d8', 1.2, 0.12);
  }

  function catchFx(x, z, o) {
    const y = o.y ?? 1.4;
    emit(glow, x, y, z, 0, 0, 0, 0.16, 0.8, 1.9, 2.6, 2.5, 2.2, 1.2, 1.0, 0.7, 1, 0, 0, 0);
    emit(glow, x, y, z, 0, 0, 0, 0.32, 0.5, 1.2, 3.0, 2.6, 1.6, 1.0, 0.7, 0.3, 0.8, 0, 0, 0);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU, sp = rr(3, 5);
      emit(glow, x, y, z, Math.cos(a) * sp, rr(-1.5, 2.5), Math.sin(a) * sp, rr(0.22, 0.35), 0.13, 0.03,
        4, 3.6, 2.6, 1.8, 1.4, 0.6, 1, 5, 0.2, 0);
    }
  }

  const DEF_COLORS = ['#ffd23f', '#ff3b6b', '#3bb3ff', '#ffffff', '#7cff6b'];
  const confCols = new Float32Array(16 * 3);
  function td(x, z, o) {
    const list = (o.colors && o.colors.length) ? o.colors : DEF_COLORS;
    const nc = Math.min(16, list.length);
    for (let c = 0; c < nc; c++) {
      lin(list[c]);
      // brighten a touch so the paper pops under ACES
      confCols[c * 3] = tmpCol.r * 1.1; confCols[c * 3 + 1] = tmpCol.g * 1.1; confCols[c * 3 + 2] = tmpCol.b * 1.1;
    }
    const pw = o.power ?? 1;
    const cannons = o.cannons ?? 5, rad = o.radius ?? 3.2;
    for (let k = 0; k < cannons; k++) {
      const a = (k / cannons) * TAU + rr(-0.2, 0.2);
      const cx = x + Math.cos(a) * rad, cz = z + Math.sin(a) * rad;
      // cannon aims up and slightly outward
      const ox = Math.cos(a) * 0.25, oz = Math.sin(a) * 0.25;
      const nConf = Math.round(95 * pw);
      for (let i = 0; i < nConf; i++) {
        const c = ((rnd() * nc) | 0) * 3;
        const sp = rr(11, 21);
        const sx = ox * 1.6 + rr(-0.3, 0.3), sz = oz * 1.6 + rr(-0.3, 0.3);
        emitFlutter(confetti, cx, 0.4, cz, sx * sp, sp, sz * sp, confCols[c], confCols[c + 1], confCols[c + 2], rr(5, 8));
      }
      for (let i = 0; i < Math.round(16 * pw); i++) {
        const c = ((rnd() * nc) | 0) * 3;
        const sp = rr(10, 18);
        emitFlutter(streamers, cx, 0.4, cz, (ox + rr(-0.2, 0.2)) * sp, sp, (oz + rr(-0.2, 0.2)) * sp,
          confCols[c], confCols[c + 1], confCols[c + 2], rr(5, 7.5));
      }
      // muzzle flash + sparkle at each cannon
      emit(glow, cx, 0.5, cz, 0, 1, 0, 0.18, 1.2, 2.4, 2.4, 2.0, 1.4, 1.0, 0.5, 0.15, 1, 0, 0, 0);
      for (let i = 0; i < 18; i++) {
        const c = ((rnd() * nc) | 0) * 3;
        const sp = rr(8, 16);
        emit(glow, cx, 0.5, cz, (ox + rr(-0.35, 0.35)) * sp, sp, (oz + rr(-0.35, 0.35)) * sp, rr(0.5, 1.0), 0.2, 0.05,
          confCols[c] * 2 + 0.4, confCols[c + 1] * 2 + 0.4, confCols[c + 2] * 2 + 0.4, confCols[c] * 1.4, confCols[c + 1] * 1.4, confCols[c + 2] * 1.4,
          1, 1.8, 0.5, 0);
      }
      dustPuff(cx, 0.3, cz, 0, 1.2, 0, 1.0, 0.6, 1.8, 0.5, 1.1, 2, 0);
    }
    ring(x, 0.04, z, 0.5, rad + 4, 0.7, '#fff0c8', 2.2, 0.05);
  }

  function fire(x, z, o) {
    const y = o.y ?? 1.0;
    const pw = o.power ?? 1;
    emit(glow, x, y, z, 0, 0, 0, 0.16, 1.2, 3.0, 1.8, 0.7, 0.1, 0.8, 0.15, 0.02, 1, 0, 0, 0);
    for (let i = 0; i < 130 * pw; i++) {
      const a = rnd() * TAU, el = rr(-0.2, 1.2), sp = rr(3, 11);
      const ce = Math.cos(el);
      const hot = rnd();
      const off = rr(0.2, 0.7);
      emit(glow, x + Math.cos(a) * ce * off, y + Math.sin(el) * off, z + Math.sin(a) * ce * off,
        Math.cos(a) * ce * sp, Math.sin(el) * sp + 2, Math.sin(a) * ce * sp, rr(0.6, 1.4), rr(0.12, 0.24), 0.03,
        1.9, 0.55 + hot * 0.6, 0.06 + hot * 0.15, 1.3, 0.16, 0.02, 0.8, 2.2, -0.08, 6);
    }
    // fat flame tongues
    for (let i = 0; i < 26 * pw; i++) {
      const a = rnd() * TAU, sp = rr(1, 4);
      emit(glow, x + Math.cos(a) * 0.3, y - 0.4, z + Math.sin(a) * 0.3, Math.cos(a) * sp, rr(3, 7), Math.sin(a) * sp, rr(0.35, 0.6),
        rr(0.7, 1.1), 0.15, 1.4, 0.45, 0.06, 0.7, 0.08, 0.01, 0.45, 2.5, -0.3, 2);
    }
    ring(x, 0.04, z, 0.3, 4.5, 0.5, '#ff6a10', 1.6, 0.07);
  }

  // ------------------------------------------------------------------
  //  Trail (on-fire carrier)
  // ------------------------------------------------------------------
  let lastDt = 1 / 60, accF = 0, accE = 0, accS = 0;
  let tx = 0, ty = 0, tz = 0, tHave = false;
  function trail(x, y, z, on) {
    if (!on) { tHave = false; return; }
    if (y === undefined || y === null) y = 1.0;
    if (!tHave) { tx = x; ty = y; tz = z; tHave = true; }
    const dt = Math.min(lastDt, 0.05);
    const mvx = (x - tx) / Math.max(dt, 1e-4), mvz = (z - tz) / Math.max(dt, 1e-4);
    accF += 80 * dt; accE += 40 * dt; accS += 9 * dt;
    while (accF >= 1) {
      accF--;
      const f = rnd();
      const px = tx + (x - tx) * f + rr(-0.22, 0.22), pz = tz + (z - tz) * f + rr(-0.22, 0.22);
      const py = ty + (y - ty) * f + rr(-0.45, 0.25);
      const hot = rnd();
      emit(glow, px, py, pz, -mvx * 0.3 + rr(-0.6, 0.6), rr(1.8, 3.8), -mvz * 0.3 + rr(-0.6, 0.6), rr(0.28, 0.5),
        rr(0.7, 1.1), rr(0.12, 0.22), 1.15, 0.36 + hot * 0.4, 0.04 + hot * 0.1, 0.8, 0.09, 0.01, rr(0.5, 0.75), 1.2, -0.12, 3);
    }
    while (accE >= 1) {
      accE--;
      emit(glow, x + rr(-0.3, 0.3), y + rr(-0.3, 0.5), z + rr(-0.3, 0.3), rr(-1.5, 1.5) - mvx * 0.05, rr(1.5, 4), rr(-1.5, 1.5) - mvz * 0.05,
        rr(0.6, 1.2), rr(0.09, 0.15), 0.02, 2.8, 1.3, 0.25, 1.6, 0.25, 0.02, 1, 1.2, -0.05, 9);
    }
    while (accS >= 1) {
      accS--;
      emit(dust, x + rr(-0.2, 0.2), y + 0.9, z + rr(-0.2, 0.2), rr(-0.4, 0.4), rr(1.2, 2.2), rr(-0.4, 0.4), rr(0.7, 1.1),
        0.4, 1.4, 0.09, 0.08, 0.075, 0.05, 0.045, 0.04, 0.35, 1.2, -0.05, 2);
    }
    tx = x; ty = y; tz = z;
  }

  // ------------------------------------------------------------------
  //  Slow motion / hit-stop helper
  // ------------------------------------------------------------------
  const slowmo = {
    left: 0, dur: 0, scale: 1,
    trigger(seconds = 0.6, scale = 0.3) {
      // a stronger/longer request overrides a weaker one in progress
      if (this.left <= 0 || seconds >= this.left || scale < this.currentScale()) {
        this.left = seconds; this.dur = seconds; this.scale = scale;
      }
    },
    currentScale() {
      if (this.left <= 0) return 1;
      const k = Math.min(1, (this.left / this.dur) / 0.35); // ease back over the last 35%
      return 1 + (this.scale - 1) * k;
    },
    factor(dt) {
      if (this.left <= 0) return dt;
      const s = this.currentScale();
      this.left -= dt; // counts real time
      return dt * s;
    },
    get active() { return this.left > 0; },
    reset() { this.left = 0; },
  };

  // ------------------------------------------------------------------
  function burst(x, z, kind, opts) {
    const o = opts || {};
    switch (kind) {
      case 'tackle': tackle(x, z, o); break;
      case 'juke': juke(x, z, o); break;
      case 'catch': catchFx(x, z, o); break;
      case 'td': td(x, z, o); break;
      case 'fire': fire(x, z, o); break;
      default: break;
    }
  }

  function update(dt) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.1);
    lastDt = dt; clock += dt;
    stepPool(glow, dt, false);
    stepPool(dust, dt, true);
    stepRings(dt);
    stepFlutter(confetti, dt);
    stepFlutter(streamers, dt);
  }

  function clear() {
    glow.n = dust.n = confetti.n = streamers.n = 0;
    for (const R of rings) R.m.visible = false;
    update(1e-6);
  }

  function dispose() {
    for (const o of [glow.pts, dust.pts, confetti.mesh, streamers.mesh]) {
      scene.remove(o); o.geometry.dispose(); o.material.dispose();
    }
    for (const R of rings) { scene.remove(R.m); R.mat.dispose(); }
    ringGeo.dispose();
  }

  return {
    burst, trail, update, slowmo, clear, dispose,
    get count() { return glow.n + dust.n + confetti.n + streamers.n; },
  };
}
