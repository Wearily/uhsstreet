// UHS Street 3D — player gear.
// dressAthlete(THREE, ctx) sculpts stylized street-athlete gear (hair, headwear, face, jersey trim,
// sleeves, shorts, socks, sneakers, chain, towel, name + number) around the rigged mannequin.
//
// How it works: the body is measured once in its BIND pose (so the current pose / scale of the model
// does not matter), every piece is shrink-wrapped onto the body surface by ray casting against the
// body triangles, and everything is merged into ONE skinned mesh that shares the body's skeleton
// (2 material groups) plus one small skinned decal mesh for the name/number. Pieces are rigidly bound
// to a single bone (same result as bone.attach) or copy the skin weights of the nearest body vertex
// (torso pieces, so they bend with the spine). Because it is skinned in the body's own bind space it
// follows animation and any non-uniform "bulk" scale exactly like the body does.

const CACHE = new Map();          // per-model measurements
const SHARED = new WeakMap();     // per-THREE shared materials

export const GEAR_STYLES = {
  hair: ['fade', 'afro', 'braids', 'buzz', 'curls', 'mohawk', 'bun', 'bald'],
  head: ['headband', 'beanie', 'bandana', 'cap-back', 'none'],
  face: ['visor-shades', 'beard', 'goatee', 'none'],
  sleeve: ['left', 'right', 'none'],
  wrist: ['both', 'left', 'right', 'none'],
  gloves: [true, false],
  leg: ['kneepad', 'sleeve', 'none'],
  legSide: ['left', 'right'],
  socks: ['white', 'black', 'team'],
  shoes: ['white', 'black', 'team', 'trim'],
  chain: ['gold', 'silver', 'none'],
  towel: [true, false],
};

function rng32(seed) {
  let a = (seed | 0) ^ 0x9e3779b9;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h | 0; }
function pickW(r, opts) { // [[value, weight], ...]
  let t = 0; for (const o of opts) t += o[1];
  let x = r() * t; for (const o of opts) { x -= o[1]; if (x <= 0) return o[0]; }
  return opts[opts.length - 1][0];
}

export function pickStyle(seed, given) {
  const r = rng32(Math.imul((seed | 0) + 101, 2654435761));
  for (let i = 0; i < 4; i++) r();
  const s = {};
  s.hair = pickW(r, [['fade', 3], ['afro', 2], ['braids', 2], ['buzz', 2], ['curls', 2], ['mohawk', 1.2], ['bun', 1.3], ['bald', 1]]);
  s.head = pickW(r, [['headband', 3], ['beanie', 1.3], ['bandana', 1.5], ['cap-back', 1.5], ['none', 3]]);
  s.face = pickW(r, [['visor-shades', 1.6], ['beard', 1.6], ['goatee', 1.6], ['none', 4]]);
  s.sleeve = pickW(r, [['left', 1], ['right', 1], ['none', 1.4]]);
  s.wrist = pickW(r, [['both', 2], ['left', 1], ['right', 1], ['none', 1]]);
  s.gloves = r() < 0.38;
  s.leg = pickW(r, [['kneepad', 1], ['sleeve', 1], ['none', 1.6]]);
  s.legSide = r() < 0.5 ? 'left' : 'right';
  s.socks = pickW(r, [['white', 2.2], ['black', 1.2], ['team', 1]]);
  s.shoes = pickW(r, [['white', 1.4], ['black', 1.2], ['team', 1.2], ['trim', 1]]);
  s.chain = pickW(r, [['gold', 1.2], ['silver', 0.8], ['none', 2]]);
  s.towel = r() < 0.36;
  s.noFace = false;
  const hadHead = given && given.head !== undefined;
  if (given) for (const k in given) if (given[k] !== undefined && given[k] !== null) s[k] = given[k];
  // big hair does not fit under hats (only when the hat was not explicitly requested)
  if (!hadHead && /afro|mohawk|bun|curls/.test(s.hair) && /beanie|bandana|cap-back/.test(s.head)) s.head = r() < 0.6 ? 'headband' : 'none';
  return s;
}

// ---------------------------------------------------------------- measurement (cached per model)
const nrm = n => n.toLowerCase().replace(/^def-/, '').replace(/[._\s]/g, '');

function measure(THREE, root, skeleton) {
  const meshes = [];
  root.traverse(o => { if (o.isSkinnedMesh && !o.userData.uhsGear && o.skeleton && (o.skeleton === skeleton || o.skeleton.bones[0] === skeleton.bones[0])) meshes.push(o); });   // SkeletonUtils.clone gives each mesh its own Skeleton over the same bones
  if (!meshes.length) root.traverse(o => { if (o.isSkinnedMesh && !o.userData.uhsGear) meshes.push(o); });
  if (!meshes.length) return null;
  const key = skeleton.bones.length + ':' + meshes.map(m => m.geometry.attributes.position.count + '/' + (m.geometry.index ? m.geometry.index.count : 0)).join(',');
  let M = CACHE.get(key);
  if (M) return { M, meshes };
  const V = THREE.Vector3, tmp = new V(), m4 = new THREE.Matrix4();
  const names = skeleton.bones.map(b => nrm(b.name));
  const bindPos = skeleton.boneInverses.map(inv => new V().setFromMatrixPosition(m4.copy(inv).invert()));
  const bi = n => names.indexOf(n);
  const snap = v => { const a = [Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)]; const k = a.indexOf(Math.max(...a)); return new V(k === 0 ? Math.sign(v.x) : 0, k === 1 ? Math.sign(v.y) : 0, k === 2 ? Math.sign(v.z) : 0); };
  const up = snap(tmp.copy(bindPos[bi('head')]).sub(bindPos[bi('hips')]));
  const left = snap(tmp.copy(bindPos[bi('upperarml')]).sub(bindPos[bi('upperarmr')]));
  const fwd = new V().crossVectors(left, up);
  let n = 0; for (const m of meshes) n += m.geometry.attributes.position.count;
  const raw = new Float32Array(n * 3), dom = new Uint16Array(n), SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4);
  const tris = [], offsets = [];
  let off = 0, minY = Infinity, maxY = -Infinity;
  for (const m of meshes) {
    const g = m.geometry, pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    offsets.push(off);
    for (let i = 0; i < pos.count; i++) {
      tmp.fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix);
      const x = tmp.dot(left), y = tmp.dot(up), z = tmp.dot(fwd), o = (off + i);
      raw[o * 3] = x; raw[o * 3 + 1] = y; raw[o * 3 + 2] = z;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      let best = 0, bw = -1;
      for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k), b = si.getComponent(i, k); SI[o * 4 + k] = b; SW[o * 4 + k] = w; if (w > bw) { bw = w; best = b; } }
      dom[o] = best;
    }
    if (g.index) { const ix = g.index; for (let i = 0; i < ix.count; i++) tris.push(off + ix.getX(i)); }
    else for (let i = 0; i < pos.count; i++) tris.push(off + i);
    off += pos.count;
  }
  const fl = bindPos[bi('footl')], fr = bindPos[bi('footr')];
  const u = (maxY - minY) / 1.829;                       // body space is normalised to the 1.83 m mannequin
  const O = [(fl.dot(left) + fr.dot(left)) / 2, minY, 0];
  const P = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { P[i * 3] = (raw[i * 3] - O[0]) / u; P[i * 3 + 1] = (raw[i * 3 + 1] - O[1]) / u; P[i * 3 + 2] = (raw[i * 3 + 2] - O[2]) / u; }
  const bone = {};
  names.forEach((nm, i) => { const p = bindPos[i]; bone[nm] = { i, p: new V((p.dot(left) - O[0]) / u, (p.dot(up) - O[1]) / u, (p.dot(fwd) - O[2]) / u) }; });
  // body -> bind space
  const toBind = new THREE.Matrix4().makeBasis(left, up, fwd).multiply(new THREE.Matrix4().makeScale(u, u, u)).multiply(new THREE.Matrix4().makeTranslation(O[0] / u, O[1] / u, O[2] / u));
  M = { P, dom, SI, SW, tris: new Uint32Array(tris), offsets, names, bone, toBind, n, sets: {}, rays: new Map(), near: new Map(), setN: 0 };
  CACHE.set(key, M);
  return { M, meshes };
}

function triSet(M, re) {
  const k = re.source;
  if (M.sets[k]) return M.sets[k];
  const list = [], t = M.tris, ok = M.names.map(n => re.test(n));
  for (let i = 0; i < t.length; i += 3) if (ok[M.dom[t[i]]] || ok[M.dom[t[i + 1]]] || ok[M.dom[t[i + 2]]]) list.push(i);
  const verts = []; for (let i = 0; i < M.n; i++) if (ok[M.dom[i]]) verts.push(i);
  return (M.sets[k] = { id: M.setN++, list: new Uint32Array(list), verts: new Uint32Array(verts) });
}

// nearest hit distance of a ray against a triangle set (double sided); Infinity if none. Memoised.
function cast(M, set, ox, oy, oz, dx, dy, dz) {
  const key = set.id + '|' + Math.round(ox * 2e3) + ',' + Math.round(oy * 2e3) + ',' + Math.round(oz * 2e3) + '|' + Math.round(dx * 1e3) + ',' + Math.round(dy * 1e3) + ',' + Math.round(dz * 1e3);
  const c = M.rays.get(key);
  if (c !== undefined) return c;
  const P = M.P, T = M.tris, L = set.list;
  let best = Infinity;
  for (let q = 0; q < L.length; q++) {
    const t = L[q], a = T[t] * 3, b = T[t + 1] * 3, cc = T[t + 2] * 3;
    const ax = P[a], ay = P[a + 1], az = P[a + 2];
    const e1x = P[b] - ax, e1y = P[b + 1] - ay, e1z = P[b + 2] - az;
    const e2x = P[cc] - ax, e2y = P[cc + 1] - ay, e2z = P[cc + 2] - az;
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (det > -1e-10 && det < 1e-10) continue;
    const inv = 1 / det, tx = ox - ax, ty = oy - ay, tz = oz - az;
    const uu = (tx * px + ty * py + tz * pz) * inv;
    if (uu < -1e-4 || uu > 1.0001) continue;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const vv = (dx * qx + dy * qy + dz * qz) * inv;
    if (vv < -1e-4 || uu + vv > 1.0001) continue;
    const d = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (d > 1e-5 && d < best) best = d;
  }
  M.rays.set(key, best);
  return best;
}

function nearestVert(M, set, x, y, z) {
  const key = set.id + '|' + Math.round(x * 1e3) + ',' + Math.round(y * 1e3) + ',' + Math.round(z * 1e3);
  const c = M.near.get(key);
  if (c !== undefined) return c;
  const P = M.P, L = set.verts;
  let best = 0, bd = Infinity;
  for (let q = 0; q < L.length; q++) { const i = L[q] * 3, ax = P[i] - x, ay = P[i + 1] - y, az = P[i + 2] - z, d = ax * ax + ay * ay + az * az; if (d < bd) { bd = d; best = L[q]; } }
  M.near.set(key, best);
  return best;
}

// ---------------------------------------------------------------- shared materials
function shared(THREE) {
  let s = SHARED.get(THREE);
  if (!s) {
    s = {
      matte: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68, metalness: 0.02, side: THREE.DoubleSide }),
      gloss: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.26, metalness: 0.45, side: THREE.DoubleSide }),
    };
    s.matte.name = 'gear-matte'; s.gloss.name = 'gear-gloss';
    SHARED.set(THREE, s);
  }
  return s;
}

// ---------------------------------------------------------------- main
export function dressAthlete(THREE, ctx) {
  const { root, skeleton } = ctx;
  const team = ctx.team || {}, player = ctx.player || {};
  const mm = root && skeleton ? measure(THREE, root, skeleton) : null;
  if (!mm) return { dispose() {}, style: null, meshes: [], materials: [], stats: { drawCalls: 0, triangles: 0 } };
  const { M, meshes } = mm;
  const seed = (ctx.seed === undefined || ctx.seed === null) ? hashStr(String(player.name || '') + '#' + (player.number ?? '')) : ctx.seed | 0;
  const style = pickStyle(seed, player.style);
  if (ctx.noFace) style.noFace = true;
  const rnd = rng32(seed * 7919 + 13);
  const C = v => new THREE.Color(v);
  const lum = c => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const mix = (a, b, k) => a.clone().lerp(b, k);
  const col = {
    team: C(team.color ?? 0x2255cc), trim: C(team.trim ?? 0xffffff), pants: C(team.pants ?? 0x222222),
    skin: C(player.skin ?? 0x9a6a48), hair: C(player.hair ?? 0x1a1410),
    white: C(0xf1f1ee), black: C(0x16161b), gold: C(0xffc53a), silver: C(0xd9dde6), grey: C(0x55585f),
  };
  col.skinDark = mix(col.skin, C(0x000000), 0.35);
  col.browC = lum(col.hair) > 0.25 ? mix(col.hair, C(0x000000), 0.45) : col.hair.clone();
  // accent that reads against a dark street: trim unless it is nearly the jersey colour
  const dist = (a, b) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
  col.accent = dist(col.trim, col.team) > 0.25 ? col.trim : col.white;
  col.accent2 = dist(col.team, col.pants) > 0.25 ? col.team : col.accent;

  const B = n => M.bone[n];
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const pieces = [];       // { pos:[], idx:[], colr:[], mat, skin }
  const SIDE = { l: 1, r: -1 };

  // ---- piece helpers ---------------------------------------------------------------------------
  // grid of nr x nc points -> indexed piece. pts[i][j] = [x,y,z, r,g,b]
  function gridPiece(pts, closed, opt) {
    const nr = pts.length, nc = pts[0].length, pos = [], colr = [], idx = [];
    for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) { const p = pts[i][j]; pos.push(p[0], p[1], p[2]); colr.push(p[3], p[4], p[5]); }
    const cols = closed ? nc : nc - 1;
    for (let i = 0; i < nr - 1; i++) for (let j = 0; j < cols; j++) {
      const a = i * nc + j, b = i * nc + (j + 1) % nc, c = (i + 1) * nc + j, d = (i + 1) * nc + (j + 1) % nc;
      idx.push(a, c, b, b, c, d);
    }
    pieces.push({ pos, idx, colr, mat: opt.mat || 0, skin: opt.skin, nor: null });
  }
  // any THREE geometry (already in body space)
  function geoPiece(geo, color, opt) {
    const g = geo.index ? geo : geo, p = g.attributes.position, pos = Array.from(p.array), colr = [], idx = [];
    const nor = g.attributes.normal ? Array.from(g.attributes.normal.array) : null;
    for (let i = 0; i < p.count; i++) { const c = typeof color === 'function' ? color(p.getX(i), p.getY(i), p.getZ(i)) : color; colr.push(c.r, c.g, c.b); }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i)); else for (let i = 0; i < p.count; i++) idx.push(i);
    pieces.push({ pos, idx, colr, mat: opt.mat || 0, skin: opt.skin, nor });
    geo.dispose();
  }
  function place(geo, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const m = new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), V3(sx, sy, sz));
    geo.applyMatrix4(m); return geo;
  }

  // shrink-wrapped band around the axis A->B. t0..t1 are fractions of |AB|.
  function band(o) {
    const A = o.A, Bp = o.B, W = Bp.clone().sub(A), L = W.length(); W.normalize();
    const ref = Math.abs(W.z) > 0.8 ? V3(0, 1, 0) : V3(0, 0, 1);
    const U = ref.clone().sub(W.clone().multiplyScalar(ref.dot(W))).normalize(), Vv = new THREE.Vector3().crossVectors(W, U);
    const set = triSet(M, o.set), sec = o.sectors || 14, n = o.rings || 1, R = o.rmax || 0.3;
    const closed = o.phi0 === undefined, p0 = closed ? 0 : o.phi0, p1 = closed ? Math.PI * 2 : o.phi1;
    const nc = closed ? sec : sec + 1;
    const rad = [];
    const ray = (s, ph) => {
      const c = Math.cos(ph), sn = Math.sin(ph), dx = U.x * c + Vv.x * sn, dy = U.y * c + Vv.y * sn, dz = U.z * c + Vv.z * sn;
      const t = cast(M, set, A.x + W.x * s + dx * R, A.y + W.y * s + dy * R, A.z + W.z * s + dz * R, -dx, -dy, -dz);
      return t === Infinity || t > R ? NaN : R - t;
    };
    const mx = (a, b) => (isNaN(a) ? b : isNaN(b) ? a : Math.max(a, b));
    for (let k = 0; k <= n; k++) {
      // sample at the sector and half a sector either side (and half a ring along) so body ridges between samples never poke through
      const s = (o.t0 + (o.t1 - o.t0) * k / n) * L, hs = (o.t1 - o.t0) / n * L * 0.5, row = [], step = (p1 - p0) / sec;
      for (let j = 0; j < nc; j++) {
        const ph = p0 + step * j;
        let r = mx(ray(s, ph), mx(ray(s, ph - step / 2), ray(s, ph + step / 2)));
        if (o.wide !== false) r = mx(r, mx(k > 0 ? ray(s - hs, ph) : NaN, k < n ? ray(s + hs, ph) : NaN));
        row.push(r);
      }
      rad.push(row);
    }
    // fill misses + light circular smoothing
    let any = 0, cnt = 0; for (const r of rad) for (const v of r) if (!isNaN(v)) { any += v; cnt++; }
    const def = cnt ? any / cnt : (o.def || 0.05);
    for (const r of rad) for (let j = 0; j < nc; j++) if (isNaN(r[j])) {
      let a = NaN; for (let d = 1; d < nc && isNaN(a); d++) { const x = r[(j + d) % nc], y = r[(j - d + nc * 8) % nc]; a = !isNaN(x) ? x : y; }
      r[j] = isNaN(a) ? def : a;
    }
    for (const r of rad) { const c = r.slice(); for (let j = 0; j < nc; j++) { const a = c[(j + nc - 1) % nc], b = c[(j + 1) % nc]; r[j] = Math.max(c[j], (a + b + c[j] * 2) / 4); } }
    if (o.round) for (const r of rad) { let mx = 0; for (const v of r) mx = Math.max(mx, v); for (let j = 0; j < nc; j++) r[j] = r[j] + (mx - r[j]) * o.round; }
    const pts = [];
    const ringAt = (k, sunk) => {
      const kk = k / n, s = (o.t0 + (o.t1 - o.t0) * kk) * L, row = [];
      const cc = typeof o.color === 'function' ? o.color(kk) : o.color;
      for (let j = 0; j < nc; j++) {
        const ph = p0 + (p1 - p0) * j / sec, c = Math.cos(ph), sn = Math.sin(ph);
        const pad = sunk ? -0.006 : (typeof o.pad === 'function' ? o.pad(kk, ph) : o.pad);
        const r = Math.max(0.004, rad[k][j] + pad);
        row.push([A.x + W.x * s + (U.x * c + Vv.x * sn) * r, A.y + W.y * s + (U.y * c + Vv.y * sn) * r, A.z + W.z * s + (U.z * c + Vv.z * sn) * r, cc.r, cc.g, cc.b]);
      }
      return row;
    };
    if (o.lip0 !== false) pts.push(ringAt(0, true));
    for (let k = 0; k <= n; k++) pts.push(ringAt(k, false));
    if (o.lip1 !== false) pts.push(ringAt(n, true));
    gridPiece(pts, closed, o);
    return rad;
  }

  // ---- head surface ---------------------------------------------------------------------------
  const headSet = triSet(M, /^head$/);
  let hb = null;
  { const P = M.P; let x0 = 9, x1 = -9, y0 = 9, y1 = -9, z0 = 9, z1 = -9; for (const i of headSet.verts) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    hb = { x0, x1, y0, y1, z0, z1 }; }
  const hW = (hb.x1 - hb.x0) / 2, hD = (hb.z1 - hb.z0) / 2;
  const HC = V3(0, hb.y1 - (hW + hD) * 0.56, (hb.z0 + hb.z1) / 2);   // cranium centre
  const DEG = Math.PI / 180;
  // pole param: a = azimuth (0 = forward, + = toward left), b = polar angle from up
  const dirPole = (a, b) => { const s = Math.sin(b); return [s * Math.sin(a), Math.cos(b), s * Math.cos(a)]; };
  // side param: a = across angle (+ left), b = front(-)..back(+) angle from up around the left-right axis
  const dirSide = (a, b) => { const c = Math.cos(a); return [Math.sin(a), c * Math.cos(b), -c * Math.sin(b)]; };
  const headR = d => { const t = cast(M, headSet, HC.x + d[0] * 0.45, HC.y + d[1] * 0.45, HC.z + d[2] * 0.45, -d[0], -d[1], -d[2]); return t === Infinity ? Math.min(hW, hD) : 0.45 - t; };
  const headPt = (d, pad) => { const r = headR(d) + pad; return V3(HC.x + d[0] * r, HC.y + d[1] * r, HC.z + d[2] * r); };
  const HEAD = { skin: 'head' };
  // conforming patch on the head. a in [a0,a1] (nA steps), b in [lo(a),hi(a)] (nB steps)
  function headPatch(o) {
    const dir = o.dir || dirPole, nA = o.nA, nB = o.nB, closed = !!o.closed;
    const as = [], bs = [];
    const na = closed ? nA : nA + 1;
    if (!closed && o.lipA !== false) as.push([0, true]);
    for (let j = 0; j < na; j++) as.push([j / nA, false]);
    if (!closed && o.lipA !== false) as.push([1, true]);
    if (o.lip0) bs.push([0, true]);
    for (let i = 0; i <= nB; i++) bs.push([i / nB, false]);
    if (o.lip1 !== false) bs.push([1, true]);
    const pts = [];
    for (const [kb, sb] of bs) {
      const row = [];
      for (const [ka, sa] of as) {
        const a = o.a0 + (o.a1 - o.a0) * ka, lo = typeof o.lo === 'function' ? o.lo(a) : (o.lo || 0), hi = typeof o.hi === 'function' ? o.hi(a) : o.hi;
        const b = lo + (hi - lo) * kb, d = dir(a, b);
        const pad = (sa || sb) ? -0.005 : (typeof o.pad === 'function' ? o.pad(kb, a, ka) : o.pad);
        const r = headR(d) + pad, c = typeof o.color === 'function' ? o.color(kb, a, ka) : o.color;
        row.push([HC.x + d[0] * r, HC.y + d[1] * r, HC.z + d[2] * r, c.r, c.g, c.b]);
      }
      pts.push(row);
    }
    gridPiece(pts, closed, { mat: o.mat, skin: 'head' });
  }
  const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

  // hairline (polar angle where the hair ends) as a function of azimuth
  const hairline = a => { const c = Math.cos(a); return (86 - 30 * c + 8 * Math.max(0, -c) * Math.max(0, -c) - 7 * Math.pow(Math.abs(Math.sin(a)), 6)) * DEG + (c > 0.6 ? 0 : 0); };
  const hat = /beanie|bandana|cap-back/.test(style.head);

  // ---- HAIR ----------------------------------------------------------------------------------
  const hairStyle = style.hair;
  const hairFadeCol = k => mix(col.skin, col.hair, 0.42 + 0.58 * smooth(1.0, 0.5, k));
  function hairDome(pad, color, nA = 20, nB = 6) { headPatch({ a0: -Math.PI, a1: Math.PI, nA, nB, closed: true, lo: 0, hi: hairline, pad, color }); }
  if (hairStyle !== 'bald') {
    const under = hat;       // hat on: only a thin layer shows below the rim
    if (under || hairStyle === 'buzz') {
      hairDome(0.0035, k => mix(col.skin, col.hair, hairStyle === 'buzz' && !under ? 0.5 + 0.3 * smooth(1, 0.6, k) : 0.5 + 0.4 * smooth(1, 0.6, k)));
    } else if (hairStyle === 'fade') {
      hairDome(k => 0.003 + 0.02 * smooth(0.8, 0.3, k) + 0.006 * smooth(0.62, 0.42, k) * smooth(0.15, 0.4, k), hairFadeCol, 20, 7);
    } else if (hairStyle === 'afro') {
      const hl = a => hairline(a) - 4 * DEG;
      headPatch({ a0: -Math.PI, a1: Math.PI, nA: 22, nB: 8, closed: true, lo: 0, hi: hl,
        pad: (k, a) => 0.012 + 0.062 * Math.pow(smooth(1.02, 0.55, k), 0.8) + 0.009 * Math.sin(a * 7 + k * 9) * Math.sin(k * 13 + a * 3),
        color: (k, a) => mix(col.hair, C(0x000000), 0.12 + 0.12 * Math.sin(a * 11 + k * 17)) });
    } else if (hairStyle === 'curls') {
      hairDome(0.004, hairFadeCol);
      const N = 26, ga = Math.PI * (3 - Math.sqrt(5));
      for (let i = 0; i < N; i++) {
        const y = 1 - (i + 0.5) / N * 0.86, th = Math.acos(y), ph = i * ga + rnd() * 0.4;
        if (th > hairline(ph) - 16 * DEG) continue;
        const d = dirPole(ph, th), r = 0.021 + rnd() * 0.008, p = headPt(d, r * 0.45);
        geoPiece(place(new THREE.SphereGeometry(r, 6, 4), p.x, p.y, p.z, rnd() * 3, rnd() * 3, 0), mix(col.hair, C(0x000000), rnd() * 0.25), HEAD);
      }
    } else if (hairStyle === 'braids') {
      // cornrows front to back + short hanging braids with beads
      const rows = 7, nA = rows * 2;
      headPatch({ dir: dirSide, a0: -64 * DEG, a1: 64 * DEG, nA, nB: 9, lo: a => (-52 - 6 * Math.cos(a * 2.2)) * DEG, hi: a => (112 - 8 * Math.abs(Math.sin(a))) * DEG,
        pad: (kb, a, ka) => (Math.round(ka * nA) % 2 ? 0.014 : 0.002),
        color: (kb, a, ka) => (Math.round(ka * nA) % 2 ? col.hair : mix(col.skin, col.hair, 0.55)) });
      headPatch({ a0: -Math.PI, a1: Math.PI, nA: 16, nB: 3, closed: true, lo: a => 60 * DEG, hi: hairline, lip0: true, pad: 0.0025, color: mix(col.skin, col.hair, 0.6) });
      for (let i = 0; i < 6; i++) {
        const a = (180 + (i - 2.5) * 21) * DEG, d = dirPole(a, hairline(a) - 6 * DEG), p = headPt(d, 0.008), len = 0.062 + rnd() * 0.022;
        geoPiece(place(new THREE.CylinderGeometry(0.0085, 0.0065, len, 5, 1), p.x, p.y - len / 2, p.z, 0.12, 0, 0), col.hair, HEAD);
        geoPiece(place(new THREE.SphereGeometry(0.0105, 5, 4), p.x, p.y - len - 0.004, p.z - 0.007), i % 2 ? col.accent : col.gold, { skin: 'head', mat: 1 });
      }
    } else if (hairStyle === 'mohawk') {
      hairDome(0.0028, k => mix(col.skin, col.hair, 0.32 + 0.2 * smooth(1, 0.5, k)), 18, 5);
      const nB = 13;
      headPatch({ dir: dirSide, a0: -17 * DEG, a1: 17 * DEG, nA: 4, nB, lo: -50 * DEG, hi: 108 * DEG, lip0: true,
        pad: (kb, a, ka) => { const e = Math.abs(ka - 0.5) * 2; const spike = (Math.round(kb * nB) % 2 ? 0.058 : 0.04) * Math.sin(Math.PI * Math.min(1, Math.max(0.0, kb * 0.92 + 0.08))) ** 0.6; return e > 0.9 ? 0.002 : e > 0.4 ? 0.006 + spike * 0.45 : 0.01 + spike; },
        color: (kb, a, ka) => (Math.abs(ka - 0.5) < 0.1 ? mix(col.hair, col.accent, 0.0) : mix(col.hair, C(0x000000), 0.2)) });
    } else if (hairStyle === 'bun') {
      hairDome(k => 0.003 + 0.009 * smooth(0.9, 0.3, k), hairFadeCol, 20, 6);
      const d = dirPole(Math.PI, 30 * DEG), p = headPt(d, 0.03);
      geoPiece(place(new THREE.SphereGeometry(0.043, 9, 7), p.x, p.y, p.z, 0, 0, 0, 1, 0.9, 1), mix(col.hair, C(0x000000), 0.1), HEAD);
      const q = headPt(d, 0.004);
      geoPiece(place(new THREE.TorusGeometry(0.03, 0.007, 5, 12), q.x, q.y, q.z, -Math.PI / 2 + 30 * DEG, 0, 0), col.accent, HEAD);
    }
  }

  // ---- HEADWEAR ------------------------------------------------------------------------------
  const bandC = a => (70 - 15 * Math.cos(a)) * DEG;   // tilted ring: high on the forehead, low at the back
  if (style.head === 'headband') {
    const bump = hairStyle === 'afro' ? 0.004 : 0;
    headPatch({ a0: -Math.PI, a1: Math.PI, nA: 22, nB: 2, closed: true, lip0: true, lo: a => bandC(a) - 7.5 * DEG, hi: a => bandC(a) + 7.5 * DEG, pad: k => 0.008 + bump + (k === 0.5 ? 0.003 : 0), color: k => (k === 0.5 ? col.team : mix(col.team, C(0x000000), 0.12)) });
    // small logo-free tab + trim piping
    const d = dirPole(28 * DEG, bandC(28 * DEG)), p = headPt(d, 0.012 + bump);
    geoPiece(place(new THREE.BoxGeometry(0.026, 0.02, 0.006), p.x, p.y, p.z, 0.25, 28 * DEG, 0), col.accent, HEAD);
  } else if (style.head === 'beanie') {
    const rim = a => (78 - 9 * Math.cos(a)) * DEG;
    headPatch({ a0: -Math.PI, a1: Math.PI, nA: 20, nB: 6, closed: true, lo: 0, hi: a => rim(a) - 15 * DEG, lip1: false,
      pad: (k, a) => 0.014 + 0.034 * smooth(0.55, 0, k) * (0.6 - 0.4 * Math.cos(a)) + (Math.round((a / Math.PI + 1) * 10) % 2 ? 0.0025 : 0), color: (k, a) => (Math.round((a / Math.PI + 1) * 10) % 2 ? col.team : mix(col.team, C(0x000000), 0.14)) });
    headPatch({ a0: -Math.PI, a1: Math.PI, nA: 20, nB: 2, closed: true, lip0: true, lo: a => rim(a) - 17 * DEG, hi: rim, pad: k => 0.017 + (k === 0.5 ? 0.003 : 0), color: col.accent });
    const top = headPt(dirPole(Math.PI, 14 * DEG), 0.05);
    geoPiece(place(new THREE.SphereGeometry(0.024, 7, 5), top.x, top.y, top.z), col.accent, HEAD);
  } else if (style.head === 'bandana') {
    const rim = a => (72 - 13 * Math.cos(a)) * DEG;
    headPatch({ a0: -Math.PI, a1: Math.PI, nA: 20, nB: 5, closed: true, lo: 0, hi: rim, pad: k => 0.007 + (k > 0.75 ? 0.004 : 0), color: k => (k > 0.75 ? col.team : mix(col.team, C(0x000000), 0.1)) });
    // pattern dots
    for (let i = 0; i < 9; i++) { const a = (i * 40 + 12) * DEG, th = (i % 2 ? 30 : 50) * DEG, d = dirPole(a, th), p = headPt(d, 0.0085); geoPiece(place(new THREE.OctahedronGeometry(0.011, 0), p.x, p.y, p.z, th, a, 0, 1, 0.25, 1), col.accent, HEAD); }
    // knot + tails at the back
    const kd = dirPole(Math.PI, rim(Math.PI) - 5 * DEG), kp = headPt(kd, 0.014);
    geoPiece(place(new THREE.SphereGeometry(0.017, 6, 5), kp.x, kp.y, kp.z), col.team, HEAD);
    for (const s of [-1, 1]) geoPiece(place(new THREE.ConeGeometry(0.02, 0.085, 4, 1), kp.x + s * 0.022, kp.y - 0.04, kp.z - 0.012, -0.35, 0, s * 0.45 + Math.PI, 1, 1, 0.35), mix(col.team, C(0x000000), 0.1), HEAD);
  } else if (style.head === 'cap-back') {
    const rim = a => (73 - 11 * Math.cos(a)) * DEG;
    headPatch({ a0: -Math.PI, a1: Math.PI, nA: 20, nB: 5, closed: true, lo: 0, hi: rim,
      pad: (k, a) => 0.011 + 0.008 * smooth(0.9, 0.45, k), color: (k, a) => (k > 0.85 ? col.accent : (Math.abs(a) < 34 * DEG ? mix(col.team, col.white, 0.0) : col.team)) });
    const top = headPt(dirPole(0, 0), 0.02);
    geoPiece(place(new THREE.SphereGeometry(0.011, 6, 4), top.x, top.y, top.z, 0, 0, 0, 1, 0.5, 1), col.accent, HEAD);
    // brim pointing backwards
    const bp = headPt(dirPole(Math.PI, rim(Math.PI) - 3 * DEG), 0.006);
    const brim = new THREE.CylinderGeometry(0.088, 0.088, 0.009, 14, 1, false, Math.PI / 2, Math.PI);
    geoPiece(place(brim, bp.x, bp.y - 0.004, bp.z + 0.022, 0.2, 0, 0, 1, 1, 1.25), (x, y, z) => (y > bp.y - 0.004 ? col.team : col.accent), HEAD);
    // adjuster arch at the front
    const fa = headPt(dirPole(0, rim(0) - 7 * DEG), 0.0135);
    geoPiece(place(new THREE.BoxGeometry(0.05, 0.014, 0.006), fa.x, fa.y, fa.z, 0.5, 0, 0), col.accent, HEAD);
  }

  // ---- FACE ----------------------------------------------------------------------------------
  const EYE = 97 * DEG;   // polar angle of the eye line
  if (ctx.sculpt) ctx.sculpt({headPatch,headPt,dirPole,geoPiece,place,col,mix,C,HEAD,DEG,THREE});
  else if (!style.noFace) {
    const shades = style.face === 'visor-shades';
    if (!shades) for (const s of [-1, 1]) {
      const a = s * 21 * DEG;
      headPatch({ a0: a - 8.5 * DEG, a1: a + 8.5 * DEG, nA: 3, nB: 2, lip0: true, lo: EYE - 4.6 * DEG, hi: EYE + 4.6 * DEG, pad: 0.0022, color: C(0xf4f1ea) });
      const pa = a - s * 1.2 * DEG;
      headPatch({ a0: pa - 3.9 * DEG, a1: pa + 3.9 * DEG, nA: 2, nB: 2, lip0: true, lo: EYE - 4.0 * DEG, hi: EYE + 4.3 * DEG, pad: 0.0042, color: C(0x1a120c) });
    }
    for (const s of [-1, 1]) {
      const a = s * 21 * DEG;
      headPatch({ a0: a - 10.5 * DEG, a1: a + 10.5 * DEG, nA: 3, nB: 1, lip0: true, lo: x => EYE - (shades ? 16 : 11.5) * DEG - s * (x - a) * 0.22, hi: x => EYE - (shades ? 12.2 : 7.6) * DEG - s * (x - a) * 0.22, pad: 0.0048, color: col.browC });
    }
    // mouth
    headPatch({ a0: -11 * DEG, a1: 11 * DEG, nA: 4, nB: 1, lip0: true, lo: a => EYE + (29.5 - 14 * a * a) * DEG, hi: a => EYE + (32.3 - 14 * a * a) * DEG, pad: 0.002, color: mix(col.skin, C(0x3a0f0c), 0.62) });
    if (shades) {
      const half = a => (Math.abs(a) < 52 * DEG ? 8.2 : 2.3) * DEG;
      headPatch({ a0: -92 * DEG, a1: 92 * DEG, nA: 16, nB: 2, lip0: true, mat: 1, lo: a => EYE - half(a) - (Math.abs(a) < 52 * DEG ? 1 : -1.5) * DEG, hi: a => EYE + half(a) * 0.86,
        pad: (k, a) => (Math.abs(a) < 52 * DEG ? 0.013 : 0.006), color: (k, a) => (Math.abs(a) >= 52 * DEG ? col.black : k === 0 ? col.accent : mix(C(0x10131c), col.team, 0.4)) });
    }
    const beardC = mix(col.hair, C(0x000000), 0.1);
    if (style.face === 'beard') {
      headPatch({ a0: -84 * DEG, a1: 84 * DEG, nA: 14, nB: 3, lip0: true, lo: a => EYE + (34 - 30 * smooth(18 * DEG, 60 * DEG, Math.abs(a))) * DEG, hi: a => EYE + (66 - 22 * smooth(25 * DEG, 84 * DEG, Math.abs(a))) * DEG,
        pad: (k, a) => 0.006 + 0.008 * k * smooth(70 * DEG, 20 * DEG, Math.abs(a)), color: (k, a) => mix(col.skin, beardC, 0.72 + 0.28 * k) });
      headPatch({ a0: -15 * DEG, a1: 15 * DEG, nA: 4, nB: 1, lip0: true, lo: EYE + 22 * DEG, hi: EYE + 26.5 * DEG, pad: 0.004, color: beardC });
    } else if (style.face === 'goatee') {
      headPatch({ a0: -17 * DEG, a1: 17 * DEG, nA: 5, nB: 2, lip0: true, lo: EYE + 34.5 * DEG, hi: EYE + 62 * DEG, pad: k => 0.005 + 0.009 * k, color: beardC });
      headPatch({ a0: -15 * DEG, a1: 15 * DEG, nA: 4, nB: 1, lip0: true, lo: EYE + 22 * DEG, hi: EYE + 26.5 * DEG, pad: 0.004, color: beardC });
    }
  }

  // ---- UPPER BODY -----------------------------------------------------------------------------
  const TORSO = /spine|shoulder|neck|hips/, torsoSkin = { near: /spine|shoulder|neck|hips/ };
  const neckP = B('neck').p, headP = B('head').p;
  // collar ring
  if (!ctx.portrait) band({ A: V3(0, neckP.y - 0.012, neckP.z - 0.004), B: V3(0, neckP.y + 0.1, neckP.z - 0.004 + 0.02), t0: 0.03, t1: 0.3, rings: 1, sectors: 16, pad: 0.012, round: 0.25, set: /^neck$/, rmax: 0.13, color: col.accent, skin: { near: /spine003|shoulder|neck/ } });
  for (const sd of ['l', 'r']) {
    const s = SIDE[sd], ua = B('upperarm' + sd).p, fa = B('forearm' + sd).p, ha = B('hand' + sd).p;
    const armSet = /upperarm|forearm|shoulder/;
    if (ctx.portrait) {
      // Close the sleeve at its shoulder pivot under the fitted jersey.
      geoPiece(place(new THREE.SphereGeometry(.083,20,12),ua.x,ua.y-.022,ua.z,0,0,0,1.04,1,1.06),col.team,{skin:'upperarm'+sd});
    }
    if (ctx.streetKit) {
      band({A:ua,B:fa,t0:0.02,t1:0.84,rings:12,sectors:24,round:0.25,pad:k=>.005+.009*k+.007*Math.sin(k*Math.PI),set:armSet,rmax:.126,color:k=>k===.75?col.accent:col.team,skin:'upperarm'+sd});
    }
    // shoulder stripes + sleeve cuff
    band({ A: ua, B: fa, t0: 0.2, t1: 0.29, pad: 0.0065, set: armSet, color: col.accent, skin: 'upperarm' + sd });
    band({ A: ua, B: fa, t0: 0.33, t1: 0.37, pad: 0.0065, set: armSet, color: col.accent2 === col.team ? col.white : col.accent2, skin: 'upperarm' + sd });
    band({ A: ua, B: fa, t0: 0.76, t1: 0.93, rings: 2, pad: k => 0.007 + 0.006 * k, set: armSet, color: k => (k > 0.4 ? col.accent : mix(col.team, C(0x000000), 0.1)), skin: 'upperarm' + sd });
    const fSet = /forearm|hand/;
    const sleeveOn = style.sleeve === (sd === 'l' ? 'left' : 'right');
    if (sleeveOn) {
      const sc = lum(col.team) < 0.12 ? col.white : (rnd() < 0.5 ? col.black : mix(col.team, C(0x000000), 0.25));
      band({ A: fa, B: ha, t0: 0.03, t1: 0.9, rings: 4, pad: 0.0045, set: fSet, color: k => (k === 0 || k === 1 ? col.accent : sc), skin: 'forearm' + sd });
    }
    const wr = style.wrist === 'both' || style.wrist === (sd === 'l' ? 'left' : 'right');
    if (wr && !sleeveOn) band({ A: fa, B: ha, t0: 0.72, t1: 0.9, rings: 2, pad: 0.009, set: fSet, color: k => (k === 0.5 ? col.accent : (sd === 'l' ? col.team : col.white)), skin: 'forearm' + sd });
    if (style.gloves) band({ A: fa, B: ha, t0: 0.92, t1: 1.05, rings: 1, pad: 0.008, set: fSet, color: col.accent, skin: { fn: p => (s * p[0] > s * ha.x ? 'hand' + sd : 'forearm' + sd) } });
  }
  // waistband between jersey and shorts
  const hipsP = B('hips').p, sp1 = B('spine001').p;
  band({ A: V3(0, sp1.y - 0.03, 0.0), B: V3(0, sp1.y + 0.07, 0.0), t0: 0, t1: 0.5, rings: 1, sectors: 18, pad: 0.008, set: /hips|spine001|spine002/, color: col.accent, skin: { near: /hips|spine001/ } });
  band({ A: V3(0, sp1.y - 0.03, 0.0), B: V3(0, sp1.y + 0.07, 0.0), t0: 0.56, t1: 0.74, rings: 1, sectors: 18, pad: 0.006, set: /hips|spine001|spine002/, color: mix(col.team, C(0x000000), 0.18), skin: { near: /hips|spine001|spine002/ } });

  // chain necklace (draped on the chest, follows the torso skin)
  if (style.chain !== 'none') {
    const cc = style.chain === 'gold' ? col.gold : col.silver;
    const set = triSet(M, /spine|shoulder/), N = 26, ring = 6, rad = 0.0062;
    const sp3 = B('spine003').p;
    const yB = neckP.y + 0.018, yF = neckP.y - 0.068, zB = neckP.z - 0.062, zF = neckP.z + 0.13;
    const nrmv = V3(0, zF - zB, -(yF - yB)).normalize();   // plane normal (up / forward)
    const path = [];
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2, k = (1 + Math.cos(a)) / 2;
      const p = V3(Math.sin(a) * 0.078, yB + (yF - yB) * k, zB + (zF - zB) * k);
      const t = cast(M, set, p.x + nrmv.x * 0.25, p.y + nrmv.y * 0.25, p.z + nrmv.z * 0.25, -nrmv.x, -nrmv.y, -nrmv.z);
      if (t !== Infinity && Math.abs(0.25 - t) < 0.09) p.addScaledVector(nrmv, 0.25 - t + rad + 0.002);
      path.push(p);
    }
    const pts = [];
    for (let i = 0; i < N; i++) {
      const p = path[i], tan = path[(i + 1) % N].clone().sub(path[(i + N - 1) % N]).normalize();
      const s1 = new THREE.Vector3().crossVectors(tan, nrmv).normalize(), s2 = new THREE.Vector3().crossVectors(tan, s1);
      const row = []; const c = i % 2 ? cc : mix(cc, C(0x000000), 0.22);
      for (let j = 0; j < ring; j++) { const a = j / ring * Math.PI * 2, cx = Math.cos(a) * rad, sx = Math.sin(a) * rad; row.push([p.x + s1.x * cx + s2.x * sx, p.y + s1.y * cx + s2.y * sx, p.z + s1.z * cx + s2.z * sx, c.r, c.g, c.b]); }
      pts.push(row);
    }
    pts.push(pts[0]);
    gridPiece(pts, true, { mat: 1, skin: torsoSkin });
    const low = path[0];
    geoPiece(place(new THREE.OctahedronGeometry(0.014, 0), low.x, low.y - 0.015, low.z + 0.005, 0, 0, 0, 1, 1.25, 0.45), cc, { mat: 1, skin: torsoSkin });
    void sp3;
  }

  // ---- LOWER BODY -----------------------------------------------------------------------------
  const sockC = style.socks === 'white' ? col.white : style.socks === 'black' ? col.black : mix(col.team, C(0xffffff), 0.0);
  const stripeA = dist(sockC, col.accent) > 0.3 ? col.accent : (dist(sockC, col.team) > 0.3 ? col.team : col.black);
  const stripeB = dist(sockC, col.team) > 0.3 && stripeA !== col.team ? col.team : stripeA;
  const shoeC = style.shoes === 'white' ? col.white : style.shoes === 'black' ? col.black : style.shoes === 'team' ? col.team : col.accent;
  const shoeAcc = dist(shoeC, col.accent) > 0.3 ? col.accent : (dist(shoeC, col.team) > 0.3 ? col.team : col.black);
  const soleC = lum(shoeC) > 0.6 ? mix(col.white, col.grey, 0.12) : col.white;
  const footSet = triSet(M, /foot|toe/);
  for (const sd of ['l', 'r']) {
    const s = SIDE[sd], th = B('thigh' + sd).p, sh = B('shin' + sd).p, ft = B('foot' + sd).p, toe = B('toe' + sd).p;
    const legSet = new RegExp('thigh' + sd + '|shin' + sd);
    if (!ctx.pants) {
    // baggy shorts leg + hem trim
    band({ A: th, B: sh, t0: 0.42, t1: 0.86, rings: 4, sectors: 14, round: 0.3, pad: k => 0.004 + 0.017 * k, lip0: false, set: legSet,
      color: k => (k >= 0.99 ? col.accent : col.pants), skin: 'thigh' + sd });
    band({ A: th, B: sh, t0: 0.795, t1: 0.862, rings: 1, sectors: 14, round: 0.3, pad: k => 0.004 + 0.017 * (0.85 + 0.15 * k) + 0.004, set: legSet, color: col.accent, skin: 'thigh' + sd });
    // side stripe on the shorts
    band({ A: th, B: sh, t0: 0.02, t1: 0.66, rings: 3, sectors: 3, phi0: s * (Math.PI / 2 - 0.3), phi1: s * (Math.PI / 2 + 0.3), pad: k => 0.007 + 0.022 * Math.max(0, k - 0.3), set: legSet, color: col.accent2 === col.pants ? col.accent : col.accent2, skin: 'thigh' + sd, lip0: false, lip1: false });
    }
    const shSet = new RegExp('shin' + sd + '|foot' + sd), knSet = new RegExp('shin' + sd + '|thigh' + sd), ftSet = triSet(M, new RegExp('foot' + sd + '|toe' + sd));
    if (!ctx.longPants) {
    if (ctx.streetKit) {
      // Knit knee sleeve bends with the leg underneath the loose shorts.
      band({ A: sh, B: ft, t0: -0.17, t1: 0.18, rings: 9, sectors: 20,
        round: 0.28, pad: k => 0.006 + 0.005 * Math.sin(k * Math.PI), set: knSet,
        color: k => k > 0.92 ? col.accent : mix(col.black, col.grey, k * 0.21),
        skin: { near: knSet } });
    }
    const legOn = !ctx.streetKit && style.legSide === (sd === 'l' ? 'left' : 'right') ? style.leg : 'none';
    if (legOn === 'kneepad') {
      band({ A: sh, B: ft, t0: -0.11, t1: 0.15, rings: 3, sectors: 12, pad: k => 0.011 + 0.008 * Math.sin(k * Math.PI), round: 0.5, set: knSet, color: k => (k > 0.3 && k < 0.7 ? col.grey : col.black), skin: 'shin' + sd });
    } else if (legOn === 'sleeve') {
      const lc = dist(sockC, col.black) > 0.3 ? col.black : col.team;
      band({ A: sh, B: ft, t0: -0.1, t1: 0.47, rings: 4, sectors: 12, pad: 0.006, round: 0.2, set: knSet, color: k => (k === 1 ? col.accent : lc), skin: 'shin' + sd });
    }
    // sock stripes
    if (legOn !== 'sleeve') {
      band({ A: sh, B: ft, t0: 0.2, t1: 0.265, pad: 0.0055, set: shSet, color: stripeA, skin: 'shin' + sd });
      band({ A: sh, B: ft, t0: 0.3, t1: 0.365, pad: 0.0055, set: shSet, color: stripeB, skin: 'shin' + sd });
    } else band({ A: sh, B: ft, t0: 0.56, t1: 0.63, pad: 0.0055, set: shSet, color: stripeA, skin: 'shin' + sd });
    }
    // high-top ankle collar (padded)
    if (!ctx.longPants) band({ A: sh, B: ft, t0: 0.8, t1: 1.0, rings: 3, sectors: 12, round: 0.4, pad: k => 0.008 + 0.009 * Math.sin(Math.min(1, k * 1.5) * Math.PI * 0.5), set: shSet, color: k => (k < 0.2 ? shoeAcc : shoeC), skin: 'shin' + sd, lip1: false });
    // --- sneaker: chunky sole wrapped around the foot outline, bends at the toe joint
    const P = M.P; let z0 = 9, z1 = -9, x0 = 9, x1 = -9;
    for (const i of footSet.verts) { const x = P[i * 3]; if (s * x < 0) continue; const z = P[i * 3 + 2]; z0 = Math.min(z0, z); z1 = Math.max(z1, z); x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hz = (z1 - z0) / 2, sec = 18, R = 0.4;
    const out = [];
    for (let j = 0; j < sec; j++) {
      const a = j / sec * Math.PI * 2, ex = Math.sin(a) * hx, ez = Math.cos(a) * hz, len = Math.hypot(ex, ez), dx = ex / len, dz = ez / len;
      let best = 0;
      for (const y of [0.012, 0.03, 0.05]) { const t = cast(M, ftSet, cx + dx * R, y, cz + dz * R, -dx, 0, -dz); if (t !== Infinity) best = Math.max(best, R - t); }
      out.push([dx, dz, best || len]);
    }
    const sole = (y, pad, c) => out.map(o => [cx + o[0] * Math.max(0.005, o[2] + pad), y, cz + o[1] * Math.max(0.005, o[2] + pad), c.r, c.g, c.b]);
    const footSkin = { fn: p => (p[2] > toe.z + 0.004 ? 'toe' + sd : 'foot' + sd) };
    gridPiece([sole(0.0, -0.03, soleC), sole(0.0, 0.011, soleC), sole(0.03, 0.016, soleC), sole(0.032, 0.016, shoeAcc), sole(0.044, 0.013, shoeAcc), sole(0.05, -0.004, shoeAcc)], true, { skin: footSkin });
    geoPiece(place(new THREE.CircleGeometry(1, 10), cx, 0.0005, cz, Math.PI / 2, 0, 0, Math.max(0.01, hx - 0.03), Math.max(0.01, hz - 0.03), 1), soleC, { skin: footSkin });
    // toe cap
    const tcap = cast(M, ftSet, cx, 0.3, z1 - 0.03, 0, -1, 0), tcy = tcap === Infinity ? 0.05 : 0.3 - tcap;
    geoPiece(place(new THREE.SphereGeometry(1, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), cx, 0.03, z1 - 0.043, 0, 0, 0, hx + 0.008, Math.max(0.02, tcy - 0.03 + 0.012), 0.058), lum(shoeC) > 0.6 ? shoeAcc : col.white, { skin: 'toe' + sd });
    // tongue + laces
    const tz = cast(M, triSet(M, shSet), cx, ft.y + 0.035, 0.4, 0, 0, -1), tzz = tz === Infinity ? ft.z + 0.06 : 0.4 - tz;
    if (!ctx.longPants) geoPiece(place(new THREE.BoxGeometry(0.058, 0.105, 0.018, 1, 2, 1), cx, ft.y + 0.045, tzz + 0.012, 0.3, 0, 0), (x, y) => (y > ft.y + 0.07 ? shoeAcc : shoeC), { skin: 'foot' + sd });
    for (let i = 0; i < 3; i++) {
      const lz = ft.z + 0.075 + i * 0.03, t = cast(M, ftSet, cx, 0.3, lz, 0, -1, 0); if (t === Infinity) continue;
      geoPiece(place(new THREE.BoxGeometry(0.066, 0.007, 0.011), cx, 0.3 - t + 0.004, lz, 0.55, 0, 0), dist(shoeC, col.white) > 0.3 ? col.white : col.black, { skin: 'foot' + sd });
    }
    // heel tab
    geoPiece(place(new THREE.BoxGeometry(0.03, 0.05, 0.012), cx, ft.y + 0.035, z0 - 0.006, -0.12, 0, 0), shoeAcc, { skin: 'foot' + sd });
  }

  // towel tucked at the hip
  if (style.towel) {
    const s = rnd() < 0.5 ? 1 : -1, set = triSet(M, /hips|spine001|thigh/);
    const y = sp1.y - 0.012, z = 0.035, t = cast(M, set, s * 0.4, y, z, -s, 0, 0), x = s * ((t === Infinity ? 0.27 : 0.4 - t) + 0.012);
    const tw = dist(col.white, col.pants) > 0.3 ? col.white : col.accent;
    const g = new THREE.BoxGeometry(0.02, 0.25, 0.105, 1, 5, 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = (0.125 - p.getY(i)) / 0.25; p.setX(i, p.getX(i) + s * (0.022 * Math.sin(k * 2.6) + 0.012 * k)); p.setZ(i, p.getZ(i) * (1 + 0.16 * k) + 0.012 * Math.sin(k * 7 + p.getZ(i) * 30)); }
    g.computeVertexNormals();
    geoPiece(place(g, x, y - 0.115, z), (px, py) => { const k = (y + 0.01 - py) / 0.25; return (k > 0.7 && k < 0.8) || (k > 0.86 && k < 0.93) ? col.accent2 : tw; }, { skin: 'hips' });
    geoPiece(place(new THREE.BoxGeometry(0.03, 0.035, 0.09), x - s * 0.004, y + 0.012, z), tw, { skin: 'hips' });
  }

  // ---- body tints (gloves, socks, sneakers) on the body's own vertex colours -------------------
  const restore = [];
  const tints = [[/foot|toe/, shoeC], [/shin/, ctx.longPants ? col.pants : sockC]];
  if (style.gloves) tints.push([/hand|findex|fmiddle|fring|fpinky|thumb/, lum(col.team) < 0.1 ? col.grey : col.black]);
  meshes.forEach((m, mi) => {
    const ca = m.geometry.attributes.color; if (!ca) return;
    restore.push([ca, ca.array.slice()]);
    const off = M.offsets[mi];
    for (let i = 0; i < ca.count; i++) {
      const nm = M.names[M.dom[off + i]];
      for (const [re, c] of tints) if (re.test(nm)) {
        let k = 1;
        if (re === tints[0][0] && style.gloves === undefined) k = 1;
        ca.setXYZ(i, c.r * k, c.g * k, c.b * k);
      }
    }
    ca.needsUpdate = true;
  });
  if (style.gloves) {
    // glove knuckle pad in accent
    for (const sd of ['l', 'r']) { const s = SIDE[sd], h = B('hand' + sd).p, t = cast(M, triSet(M, /hand/), h.x + s * 0.06, 0.3 + h.y, h.z, 0, -1, 0); if (t === Infinity) continue;
      geoPiece(place(new THREE.BoxGeometry(0.05, 0.006, 0.05), h.x + s * 0.06, h.y + 0.3 - t + 0.002, h.z), col.accent, { skin: 'hand' + sd }); }
  }

  // ---- merge into one skinned mesh ---------------------------------------------------------------
  const body = meshes[0];
  const xf = new THREE.Matrix4().copy(body.bindMatrix).invert().multiply(M.toBind);   // body space -> geometry space
  pieces.sort((a, b) => a.mat - b.mat);
  let nv = 0, ni = 0; for (const p of pieces) { nv += p.pos.length / 3; ni += p.idx.length; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), colr = new Float32Array(nv * 3), si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const geo = new THREE.BufferGeometry();
  let vo = 0, io = 0, gStart = 0, gMat = pieces.length ? pieces[0].mat : 0;
  const bIdx = n => { const b = M.bone[n]; return b ? b.i : 0; };
  for (const p of pieces) {
    if (p.mat !== gMat) { geo.addGroup(gStart, io - gStart, gMat); gStart = io; gMat = p.mat; }
    const n = p.pos.length / 3;
    let pn = p.nor;
    if (!pn) { const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3)); tg.setIndex(p.idx); tg.computeVertexNormals(); pn = tg.attributes.normal.array; tg.dispose(); }
    pos.set(p.pos, vo * 3); nor.set(pn, vo * 3); colr.set(p.colr, vo * 3);
    const sk = p.skin, nearSet = sk && sk.near ? triSet(M, sk.near) : null;
    for (let i = 0; i < n; i++) {
      const o = (vo + i) * 4;
      if (nearSet) { const v = nearestVert(M, nearSet, p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]); for (let k = 0; k < 4; k++) { si[o + k] = M.SI[v * 4 + k]; sw[o + k] = M.SW[v * 4 + k]; } }
      else { si[o] = bIdx(sk && sk.fn ? sk.fn([p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]]) : sk); sw[o] = 1; }
    }
    for (let i = 0; i < p.idx.length; i++) idx[io + i] = p.idx[i] + vo;
    vo += n; io += p.idx.length;
  }
  geo.addGroup(gStart, io - gStart, gMat);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colr, 3));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.applyMatrix4(xf);
  const sh = shared(THREE);
  const attachSkinned = (g, material) => {
    const m = new THREE.SkinnedMesh(g, material);
    m.userData.uhsGear = true; m.name = 'gear';
    m.position.copy(body.position); m.quaternion.copy(body.quaternion); m.scale.copy(body.scale);
    body.parent.add(m);
    m.bind(skeleton, body.bindMatrix);
    m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true;
    return m;
  };
  const gearMesh = attachSkinned(geo, [sh.matte, sh.gloss]);
  const out = [gearMesh];
  if (ctx.pants) out.push(ctx.pants({attachSkinned,xf,bones:M.bone}));
  if (ctx.portrait) out.push(ctx.portrait({attachSkinned,xf,bones:M.bone}));
  if (ctx.streetKit) out.push(ctx.streetKit({attachSkinned,xf,bones:M.bone}));

  // ---- name + number decals (one canvas, one skinned mesh that bends with the torso) -------------
  let tex = null, decalMat = null, dead = false;
  const hasDoc = typeof document !== 'undefined';
  if (hasDoc && ctx.numbers !== false) {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256;
    const font = ctx.font || '"Bungee", "Impact", sans-serif';
    const jersey = col.team, fillDark = lum(jersey) > 0.55;
    const css = c => '#' + c.getHexString();
    let fill = fillDark ? '#15151a' : '#ffffff', stroke = css(col.trim);
    if (dist(col.trim, C(fill)) < 0.3) { fill = css(col.trim); stroke = fillDark ? '#ffffff' : '#0c0c10'; }
    if (dist(col.trim, jersey) < 0.2) stroke = fillDark ? '#ffffff' : '#0c0c10';
    const num = String(player.number ?? ''), name = String(player.name || '').toUpperCase().split(/\s+/).slice(-1)[0].slice(0, 12);
    const draw = () => {
      const g = cv.getContext('2d'); g.clearRect(0, 0, 512, 256);
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      const fit = (txt, px, maxW) => { g.font = `${px}px ${font}`; const w = g.measureText(txt).width; if (w > maxW) g.font = `${Math.floor(px * maxW / w)}px ${font}`; };
      // back: name
      if (name) { fit(name, 46, 236); g.lineWidth = 7; g.strokeStyle = 'rgba(0,0,0,.55)'; g.strokeText(name, 128, 37); g.fillStyle = fill; g.fillText(name, 128, 37); }
      // back: number
      if (num) {
        fit(num, 176, 226); g.lineWidth = 20; g.strokeStyle = 'rgba(0,0,0,.5)'; g.strokeText(num, 128, 166);
        g.lineWidth = 13; g.strokeStyle = stroke; g.strokeText(num, 128, 162); g.fillStyle = fill; g.fillText(num, 128, 162);
        // chest number
        fit(num, 190, 226); g.lineWidth = 22; g.strokeStyle = stroke; g.strokeText(num, 384, 134); g.fillStyle = fill; g.fillText(num, 384, 134);
      }
    };
    draw();
    tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    if (document.fonts && document.fonts.load) document.fonts.load(`40px ${font}`).then(() => { if (!dead) { draw(); tex.needsUpdate = true; } }).catch(() => {});
    decalMat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.08, depthWrite: false, roughness: 0.6, metalness: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    decalMat.name = 'gear-decal';
    const set = triSet(M, /spine|shoulder/), dp = [], duv = [], di = [], dsi = [], dsw = [];
    const nearSet = triSet(M, /spine|shoulder|neck/);
    const sp3y = B('spine003').p.y;
    const quad = (xc, yc, w, h, back, u0, u1, nx, ny) => {
      const base = dp.length / 3, zs = [];
      for (let i = 0; i <= ny; i++) for (let j = 0; j <= nx; j++) {
        const x = xc + (j / nx - 0.5) * w * (back ? -1 : 1), y = yc + (0.5 - i / ny) * h;
        const t = cast(M, set, x, y, back ? -0.5 : 0.5, 0, 0, back ? 1 : -1);
        zs.push(t === Infinity ? NaN : (back ? -0.5 + t - 0.0045 : 0.5 - t + 0.0045));
        dp.push(x, y, 0); duv.push(u0 + (u1 - u0) * j / nx, 1 - i / ny);
      }
      let mean = 0, c = 0; for (const z of zs) if (!isNaN(z)) { mean += z; c++; } mean = c ? mean / c : (back ? -0.13 : 0.12);
      for (let k = 0; k < zs.length; k++) {
        const z = isNaN(zs[k]) ? mean : zs[k]; dp[(base + k) * 3 + 2] = z;
        const v = nearestVert(M, nearSet, dp[(base + k) * 3], dp[(base + k) * 3 + 1], z);
        for (let q = 0; q < 4; q++) { dsi.push(M.SI[v * 4 + q]); dsw.push(M.SW[v * 4 + q]); }
      }
      for (let i = 0; i < ny; i++) for (let j = 0; j < nx; j++) { const a = base + i * (nx + 1) + j, b = a + 1, c2 = a + nx + 1, d = c2 + 1; di.push(a, c2, b, b, c2, d); }
    };
    quad(0, sp3y + 0.045, 0.27, 0.27, true, 0, 0.5, 6, 6);
    quad(0, sp3y + 0.012, 0.12, 0.12, false, 0.5, 1, 4, 4);
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3));
    dg.setAttribute('uv', new THREE.Float32BufferAttribute(duv, 2));
    dg.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(dsi, 4));
    dg.setAttribute('skinWeight', new THREE.Float32BufferAttribute(dsw, 4));
    dg.setIndex(di); dg.computeVertexNormals(); dg.applyMatrix4(xf);
    const dm = attachSkinned(dg, decalMat); dm.castShadow = false; dm.receiveShadow = false; dm.renderOrder = 2; dm.name = 'gear-decal';
    out.push(dm);
  }

  const triangles = out.reduce((n, m) => n + m.geometry.index.count / 3, 0);
  return {
    style, meshes: out, materials: [sh.matte, sh.gloss].concat(decalMat ? [decalMat] : []),
    stats: { drawCalls: geo.groups.length + (decalMat ? 1 : 0), triangles },
    dispose() {
      if (dead) return; dead = true;
      for (const m of out) { if (m.parent) m.parent.remove(m); m.geometry.dispose(); }
      if (tex) tex.dispose(); if (decalMat) decalMat.dispose();
      for (const [attr, arr] of restore) { attr.array.set(arr); attr.needsUpdate = true; }
    },
  };
}
