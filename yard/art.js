import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
const ink = 0x101121,
  cream = 0xffedc7,
  lime = 0xd6ff32;
export function group(parent, x = 0, y = 0, z = 0) {
  let o = new T.Group();
  parent.add(o);
  o.position.set(x, y, z);
  return o;
}
const mats = new Map();
function mat(color) {
  if (color.isMaterial) return color;
  if (!mats.has(color))
    mats.set(
      color,
      new T.MeshStandardMaterial({ color, flatShading: true, roughness: 1 }),
    );
  return mats.get(color);
}
function mesh(g, par, c, x, y, z) {
  let o = new T.Mesh(g, mat(c));
  par.add(o);
  o.position.set(x, y, z);
  return o;
}
function box(p, c, x, y, z, w, h, d) {
  return mesh(new T.BoxGeometry(w, h, d), p, c, x, y, z);
}
function oval(p, c, x, y, z, w, h, d, n = 10) {
  let o = mesh(new T.SphereGeometry(1, n, 8), p, c, x, y, z);
  o.scale.set(w, h, d);
  return o;
}
function taper(p, c, x, y, z, top, base, h, depth = 1, n = 10) {
  let o = mesh(new T.CylinderGeometry(top, base, h, n), p, c, x, y, z);
  o.scale.z = depth;
  return o;
}
function paint(w, h, fn) {
  let can = document.createElement("canvas");
  can.width = w;
  can.height = h;
  fn(can.getContext("2d"), w, h);
  let map = new T.CanvasTexture(can);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
}
function decal(p, m, x, y, z, w, h) {
  return mesh(new T.PlaneGeometry(w, h), p, m, x, y, z);
}
// Batch rigid parts in local bone space.
function batch(root) {
  root.children.filter((a) => a.isGroup).forEach(batch);
  const parts = root.children.filter(
    (a) => a.isMesh && a.material.isMeshStandardMaterial,
  );
  if (!parts.length) return;
  let gs = parts.map((a) => {
    a.updateMatrix();
    let g = a.geometry.index ? a.geometry.toNonIndexed() : a.geometry.clone();
    g.applyMatrix4(a.matrix);
    let colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3)
      a.material.color.toArray(colors, i);
    g.setAttribute("color", new T.BufferAttribute(colors, 3));
    root.remove(a);
    a.geometry.dispose();
    return g;
  });
  mesh(
    mergeGeometries(gs),
    root,
    new T.MeshStandardMaterial({ vertexColors: true, flatShading: true }),
    0,
    0,
    0,
  );
}
export function pigskin(parent) {
  let b = group(parent);
  oval(b, 0x9e3c20, 0, 0, 0, 0.105, 0.105, 0.183, 14);
  for (let s of [-1, 1])
    taper(b, cream, 0, 0, 0.103 * s, 0.09, 0.09, 0.017).rotation.x =
      Math.PI / 2;
  box(b, cream, 0, 0.104, 0, 0.009, 0.008, 0.105);
  for (let i = -3; i <= 3; i++)
    box(b, cream, 0, 0.105, i * 0.014, 0.047, 0.009, 0.005);
  batch(b);
  return b;
}
export function athlete(parent, a, id, away) {
  const root = group(parent),
    body = group(root, 0, 0.94),
    chest = group(body),
    arms = [],
    legs = [];
  let cloth = away ? 0xf33423 : 0x075367,
    trim = away ? cream : lime,
    skin = [0xbb6641, 0x874535, 0xdb8254, 0x985039][id % 4],
    shade = 0x161425;
  root.scale.setScalar(a.height / 70);
  let bulk = (Math.sqrt(a.weight / 145) * 70) / a.height;
  body.scale.x = bulk ** 1.7;
  body.scale.z = bulk;
  // Basketball cut with a dropped hem, neck ribbing and contrasting side panels
  taper(chest, cloth, 0, 0.3, 0, 0.35, 0.22, 0.54, 0.62, 12);
  taper(chest, cloth, 0, 0.02, 0, 0.22, 0.258, 0.19, 0.75);
  taper(chest, shade, 0, -0.082, 0, 0.261, 0.263, 0.028, 0.76);
  taper(chest, trim, 0, -0.05, 0, 0.256, 0.262, 0.025, 0.76);
  oval(chest, cloth, 0, 0.55, 0, 0.373, 0.118, 0.214);
  taper(chest, skin, 0, 0.68, 0, 0.105, 0.128, 0.16);
  taper(chest, ink, 0, 0.641, 0, 0.144, 0.17, 0.035);
  taper(chest, trim, 0, 0.625, 0, 0.171, 0.182, 0.019);
  oval(body, shade, 0, -0.101, 0, 0.279, 0.136, 0.179);
  for (let s of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      let h = i / 8;
      oval(
        chest,
        0xffca55,
        s * 0.142 * h,
        0.462 + 0.17 * h * h,
        0.214 - 0.121 * h * h,
        0.012,
        0.014,
        0.012,
        6,
      );
    }
  }
  box(chest, 0xffc542, 0, 0.445, 0.225, 0.042, 0.052, 0.012).rotation.z = 0.785;
  let num = paint(256, 256, (ctx) => {
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffefcb";
    ctx.font = "202px Anton";
    ctx.lineWidth = 12;
    ctx.strokeStyle = "#111222";
    let text = String(id + 1).padStart(2, "0");
    ctx.strokeText(text, 128, 215);
    ctx.fillText(text, 128, 215);
  });
  for (let s of [-1, 1]) {
    let badge = decal(chest, num, 0, 0.344, 0.209 * s, 0.373, 0.37);
    badge.rotation.order = "YXZ";
    badge.rotation.y = s < 0 ? Math.PI : 0;
    badge.rotation.x = -0.155;
    let arm = group(chest, 0.362 * s, 0.527, 0),
      elbow = group(arm, 0, -0.335, 0);
    arms.push({ arm, elbow, s });
    oval(arm, skin, 0, -0.022, 0, 0.143, 0.158, 0.151);
    oval(arm, skin, 0, -0.19, 0.013, 0.12, 0.185, 0.132);
    oval(arm, skin, 0, -0.315, 0, 0.087, 0.095, 0.089);
    taper(arm, id % 2 ? ink : trim, 0, -0.158, 0, 0.138, 0.135, 0.057, 1.13);
    taper(elbow, skin, 0, -0.163, 0, 0.106, 0.063, 0.294);
    oval(elbow, skin, 0, -0.07, 0, 0.106, 0.098, 0.105);
    taper(elbow, cream, 0, -0.259, 0, 0.081, 0.073, 0.063);
    taper(elbow, ink, 0, -0.311, 0, 0.084, 0.079, 0.06);
    oval(elbow, ink, 0, -0.385, 0, 0.084, 0.099, 0.075);
    oval(elbow, trim, -s * 0.055, -0.364, 0.045, 0.036, 0.059, 0.036);
    box(elbow, trim, s * 0.08, -0.38, 0, 0.012, 0.03, 0.079);
    let leg = group(body, 0.143 * s, 0, 0),
      knee = group(leg, 0, -0.438, 0);
    legs.push({ leg, knee, s });
    taper(leg, shade, 0, -0.213, 0, 0.14, 0.169, 0.406, 0.99);
    box(leg, cloth, 0.145 * s, -0.217, 0, 0.034, 0.37, 0.105);
    taper(leg, trim, 0, -0.383, 0, 0.174, 0.175, 0.017);
    oval(leg, skin, 0, -0.423, 0, 0.104, 0.119, 0.112);
    taper(knee, skin, 0, -0.18, 0, 0.099, 0.061, 0.34);
    oval(knee, skin, 0, -0.13, -0.022, 0.098, 0.141, 0.093);
    taper(knee, cream, 0, -0.311, 0, 0.088, 0.074, 0.172);
    taper(knee, ink, 0, -0.257, 0, 0.09, 0.089, 0.023);
    oval(knee, ink, 0, -0.398, 0.05, 0.105, 0.091, 0.174);
    box(knee, cream, 0, -0.455, 0.052, 0.195, 0.048, 0.337);
    oval(knee, trim, 0, -0.407, 0.163, 0.099, 0.052, 0.066);
    for (let j = 0; j < 3; j++)
      box(
        knee,
        cream,
        0,
        -0.332 + j * 0.01,
        0.136 - j * 0.025,
        0.107,
        0.013,
        0.012,
      );
  }
  const head = group(chest, 0, 0.742, 0.015);
  taper(head, skin, 0, 0.11, 0, 0.161, 0.112, 0.254, 1.03, 9);
  oval(head, skin, 0, 0.193, 0, 0.155, 0.15, 0.164);
  for (let s of [-1, 1]) {
    oval(head, skin, 0.145 * s, 0.112, 0, 0.032, 0.052, 0.029);
    box(head, ink, 0.065 * s, 0.143, 0.14, 0.084, 0.018, 0.016).rotation.z =
      s * 0.13;
    box(head, cream, 0.066 * s, 0.121, 0.14, 0.054, 0.013, 0.008);
    box(head, ink, 0.058 * s, 0.122, 0.147, 0.018, 0.017, 0.008);
  }
  taper(head, skin, 0, 0.09, 0.144, 0.012, 0.031, 0.087, 0.91, 4);
  box(head, 0x512a27, 0, 0.032, 0.13, 0.081, 0.009, 0.009);
  oval(head, ink, 0, 0.258, 0, 0.179, 0.13, 0.18);
  taper(head, ink, 0, 0.218, 0, 0.176, 0.173, 0.061);
  taper(head, trim, 0, 0.212, 0, 0.183, 0.181, 0.034);
  if (id % 3 === 0) {
    box(head, ink, 0.012, 0.226, -0.198, 0.267, 0.028, 0.18).rotation.z = 0.09;
  } else
    for (let i = 0; i < 12; i++)
      oval(
        head,
        ink,
        0.128 * Math.sin(i),
        0.296 + (i % 3) * 0.015,
        0.121 * Math.cos(i),
        0.072,
        0.067,
        0.076,
      );
  const shadow = mesh(
    new T.CircleGeometry(1, 24),
    root,
    new T.MeshBasicMaterial({
      color: 0x170e24,
      opacity: 0.62,
      transparent: true,
    }),
    0,
    0.012,
    0,
  );
  shadow.scale.set(0.49, 0.34, 1);
  shadow.rotation.x = -Math.PI / 2;
  batch(root);
  return {
    root,
    head,
    pose(t, p, holding, hero = false, ready = false) {
      let speed = Math.min(1, Math.hypot(p.vx, p.vz) / 6),
        wave = Math.sin(t),
        fall = p.stun ? 1 : 0,
        crouch = ready && !holding ? (p.slot === 4 ? 0.92 : 0.46) : 0;
      body.position.y =
        0.94 +
        Math.abs(wave) * speed * 0.064 -
        0.62 * fall -
        0.145 * crouch +
        (hero ? 0.012 * Math.sin(t) : 0);
      body.rotation.x = fall * -1.35;
      chest.rotation.x = hero
        ? 0.07
        : 0.14 + crouch * 0.51 + speed * 0.26 + (p.move ? 0.21 : 0);
      chest.rotation.y = hero ? -0.24 : wave * speed * 0.29;
      head.rotation.y = hero ? 0.43 : 0;
      head.rotation.x = -chest.rotation.x * 0.64 + 0.08;
      for (let { leg, knee, s } of legs) {
        leg.rotation.z = s * (0.165 + 0.05 * speed);
        leg.rotation.x =
          -0.16 -
          crouch * 0.68 +
          s * wave * 0.84 * speed +
          (hero ? s * 0.16 : 0);
        knee.rotation.x =
          0.29 + crouch * 0.96 + speed * (0.47 + Math.cos(t) * s * 0.47);
      }
      for (let { arm, elbow, s } of arms) {
        arm.rotation.z = s * (0.24 + (p.blocking ? 0.22 : 0));
        arm.rotation.x = 0.22 - s * wave * speed * 0.94;
        elbow.rotation.x = -0.59 - speed * 0.63;
        if (p.blocking) {
          arm.rotation.x = -1.15;
          elbow.rotation.x = -0.54;
        }
        if (s === -1 && holding) {
          arm.rotation.x = 0.23;
          elbow.rotation.x = -1.98;
          elbow.rotation.z = 0.37;
        }
        if (p.throwing && s === -1) {
          arm.rotation.x = -2.35;
          elbow.rotation.x = 0.56;
        }
      }
    },
    chest,
  };
}
export function venue(scene) {
  scene.background = new T.Color(0xff9459);
  scene.fog = new T.FogExp2(0xff9366, 0.012);
  scene.add(new T.HemisphereLight(0xfff0df, 0xb292bd, 1.65));
  let sun = new T.DirectionalLight(0xffdfa3, 2.25);
  sun.position.set(-7, 9, 5);
  scene.add(sun);
  let rim = new T.DirectionalLight(0xff7842, 2.9);
  rim.position.set(2, 3, -6);
  scene.add(rim);
  let seed = 427;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let sky = paint(32, 512, (c, w, h) => {
    let g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#381944");
    g.addColorStop(0.37, "#ec4e43");
    g.addColorStop(0.52, "#ffbd64");
    g.addColorStop(1, "#ffb96b");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  });
  sky.side = T.BackSide;
  sky.fog = false;
  sky.transparent = false;
  mesh(new T.SphereGeometry(140, 48, 32), scene, sky, 0, 0, 20);
  const city = group(scene);
  let disc = new T.MeshBasicMaterial({ color: 0xffec9d, fog: false });
  oval(city, disc, 13, 17, -66, 11, 11, 11, 36);
  for (let i = 0; i < 118; i++) {
    let a = i * 2.4,
      r = 34 + rand() * 25,
      x = Math.sin(a) * r,
      z = 20 + Math.cos(a) * r,
      h = 5 + rand() ** 2 * 20,
      w = 3 + rand() * 5;
    box(city, 0x352440, x, h / 2 - 5, z, w, h, 5);
    box(city, ink, x, h - 5, z, w + 0.26, 0.34, 5.25);
    if (i % 3 === 0 && Math.abs(x) > 4)
      box(city, ink, x, h - 3, z, 0.155, 5, 0.155);
    for (let j = 0; j < 14; j++)
      box(
        city,
        j % 3 ? 0xffac61 : ink,
        x + (rand() - 0.5) * (w - 1),
        rand() * h - 5,
        z + (z < 20 ? 2.52 : -2.52),
        0.52,
        0.37,
        0.06,
      );
  }
  let floor = paint(1024, 2048, (c, w, h) => {
    c.fillStyle = "#393644";
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 100000; i++) {
      c.fillStyle = rand() < 0.5 ? "#ffffff16" : "#00000022";
      c.fillRect(rand() * w, rand() * h, rand() * 5, rand() * 3);
    }
    c.fillStyle = "#b93c32";
    c.fillRect(0, 0, w, h / 10);
    c.fillStyle = "#08636b";
    c.fillRect(0, h * 0.9, w, h / 10);
    c.textAlign = "center";
    c.font = "130px Anton";
    c.fillStyle = "#ffe9cd";
    c.fillText("U H S   / /   S T R E E T", 512, 154);
    c.fillText("U H S   / /   S T R E E T", 512, 2000);
    for (let i = 1; i <= 9; i++) {
      let y = (h * i) / 10;
      c.fillStyle = "#ffedce88";
      c.fillRect(0, y, w, 4);
      for (let s of [55, 969]) {
        c.font = "46px Anton";
        c.fillText(Math.min(i - 1, 9 - i) * 5, s, y - 10);
      }
    }
    for (let i = 5; i < 46; i++)
      for (let s of [284, 715]) c.fillRect(s, (h * i) / 50, 27, 4);
    c.strokeStyle = "#ffeaca";
    c.lineWidth = 10;
    c.strokeRect(26, 4, 972, h - 8);
  });
  floor.transparent = false;
  floor.depthWrite = true;
  decal(scene, floor, 0, 0, 20, 21, 50).rotation.x = -Math.PI / 2;
  let fence = paint(128, 128, (c) => {
    c.lineWidth = 2;
    c.strokeStyle = "#1d1427";
    for (let i = -128; i < 256; i += 32) {
      c.beginPath();
      c.moveTo(i, 0);
      c.lineTo(i + 64, 128);
      c.moveTo(i, 0);
      c.lineTo(i - 64, 128);
      c.stroke();
    }
  });
  fence.side = T.DoubleSide;
  fence.map.wrapS = T.RepeatWrapping;
  fence.map.repeat.x = 24;
  for (let s of [-1, 1]) {
    box(city, ink, 10.62 * s, 0.5, 20, 0.32, 1, 50);
    box(city, 0xe95429, 10.62 * s, 1, 20, 0.35, 0.1, 50);
    box(city, ink, 10.62 * s, 3.9, 20, 0.08, 0.08, 50);
    decal(city, fence, 10.62 * s, 2.4, 20, 50, 3).rotation.y = Math.PI / 2;
    for (let z = -5; z <= 45; z += 5) {
      box(city, ink, 10.62 * s, 2, z, 0.092, 4, 0.092);
      if (z === 5 || z === 35) {
        box(city, ink, 12 * s, 4, z, 0.22, 9, 0.22);
        box(city, ink, 12 * s, 8.4, z, 0.44, 1.32, 3);
        for (let i = -2; i <= 2; i++)
          for (let y of [8.1, 8.7])
            box(city, disc, 11.76 * s, y, z + i * 0.56, 0.08, 0.48, 0.47);
      }
    }
  }
  batch(city);
}
