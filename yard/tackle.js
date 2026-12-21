// Position-based dynamics in yards and seconds. The triangle between the
// pelvis and both shoulders carries orientation, including roll and twist.
// Feet are free to drag and swing within the reach of each leg.
import { Vector3 as V, MathUtils } from "three";
const { clamp } = MathUtils;
const dt = 1 / 90;
function node(pos, velocity, mass, radius) {
  return {
    pos,
    prev: pos.clone().addScaledVector(velocity, -dt),
    inv: 1 / mass,
    radius,
  };
}
function link(a, b, min, max = min, k = 1) {
  const x = b.pos.x - a.pos.x,
    y = b.pos.y - a.pos.y,
    z = b.pos.z - a.pos.z;
  const len = Math.sqrt(x * x + y * y + z * z);
  if (len < 1e-7 || (len >= min && len <= max)) return;
  const f = ((len - clamp(len, min, max)) * k) / (len * (a.inv + b.inv));
  const u = a.inv * f,
    v = b.inv * f;
  a.pos.x += x * u;
  a.pos.y += y * u;
  a.pos.z += z * u;
  b.pos.x -= x * v;
  b.pos.y -= y * v;
  b.pos.z -= z * v;
}
function makeBody(p, c, carry) {
  const runner = p === c;
  const size = p.height / 65.88;
  const speed = Math.hypot(p.vx, p.vz);
  const yaw = runner
    ? speed > 0.6
      ? Math.atan2(p.vx, p.vz)
      : 0
    : Math.atan2(c.x - p.x, c.z - p.z);
  const dir = new V(Math.sin(yaw), 0, Math.cos(yaw));
  const right = new V(dir.z, 0, -dir.x);
  const low = !runner && p.move > 0;
  const lean = low
    ? 0.99
    : runner
      ? p.move && p.truck
        ? 0.51
        : 0.05 + 0.023 * speed
      : 0.31 + 0.028 * speed;
  const up = dir.clone().multiplyScalar(Math.sin(lean));
  up.y = Math.cos(lean);
  const hip = new V(
    p.x,
    (0.9 - (low ? 0.26 : 0.045)) * size + p.elevation + (p.wall ? 0.5 : 0),
    p.z,
  );
  const shoulder = hip.clone().addScaledVector(up, 0.52 * size);
  const width = 0.209 * size * Math.sqrt(p.weight / 145);
  const v = new V(p.vx, 0, p.vz);
  const movement = v.clone().lerp(carry, 0.68);
  movement.y = p.elevation ? p.verticalSpeed : low ? -1.4 : -0.35;
  const feet = v.clone().multiplyScalar(low ? 0.77 : 0.34);
  const pelvis = node(hip, movement, p.weight * 0.36, 0.21 * size);
  const side = [-1, 1].map((s) =>
    node(
      shoulder.clone().addScaledVector(right, s * width),
      movement,
      p.weight * 0.22,
      0.178 * size,
    ),
  );
  const stride = clamp(speed * 0.025, 0, 0.2) * Math.cos(p.x * 2 + p.z * 1.7);
  const ankles = [-1, 1].map((s) => {
    const at = hip
      .clone()
      .addScaledVector(right, 0.145 * s * size)
      .addScaledVector(dir, low ? -0.62 : s * stride - 0.065);
    at.y = 0.095 + p.elevation + (low ? 0.35 : Math.max(0, s * stride));
    return node(at, feet, p.weight * 0.1, 0.095);
  });
  const axial = Math.hypot(0.52 * size, width);
  return {
    p,
    size,
    dir,
    right,
    low,
    axial,
    width,
    pelvis,
    side,
    ankles,
    core: [pelvis, ...side],
    nodes: [pelvis, ...side, ...ankles],
  };
}
function kick(n, velocity, scale) {
  n.prev.addScaledVector(velocity, -dt * scale);
}
function impact(r, d) {
  const c = r.p,
    p = d.p;
  const normal = new V(c.x - p.x, 0, c.z - p.z).normalize();
  if (!normal.lengthSq()) normal.copy(d.dir);
  const relative = new V(p.vx - c.vx, 0, p.vz - c.vz);
  const closing = Math.max(0, relative.dot(normal));
  const offset = clamp(normal.dot(r.right), -1, 1);
  const leverage = d.low
    ? -0.8
    : clamp(
        0.54 + (p.height - c.height) * 0.035 + (p.hit - c.balance) * 0.06,
        0.12,
        1,
      );
  const impulse = normal
    .clone()
    .multiplyScalar(1.65 + 0.38 * closing + 0.18 * p.hit)
    .addScaledVector(relative, 0.12);
  const share = p.weight / (p.weight + c.weight);
  // Off-centre hits rotate the shoulders. A low wrap arrests the hips
  // first, so the runner's upper body can continue over the tackler.
  const twist =
    (normal.x * relative.z - normal.z * relative.x) * 0.072 + offset * 0.24;
  const side = r.side;
  kick(r.pelvis, impulse, -leverage * share);
  for (let j = 0; j < 2; j++) {
    kick(side[j], impulse, share * (leverage * 0.82 + (j ? 1 : -1) * twist));
    kick(d.side[j], normal, (1 - share) * (1.8 + 0.17 * closing));
    kick(d.ankles[j], normal, -1.5);
  }
  if (d.low)
    for (const foot of r.ankles)
      kick(foot, normal, share * (closing * 0.42 + 1.1));
  d.anchor = d.low ? r.pelvis : r.side[offset > 0 ? 0 : 1];
  d.grip = d.side[offset + twist > 0 ? 0 : 1];
  d.start = Math.max(
    0,
    (Math.hypot(c.x - p.x, c.z - p.z) - 1.05) / Math.max(3, closing),
  );
}
function projectBody(b) {
  const [left, right] = b.side;
  link(left, right, 2 * b.width);
  for (let i = 0; i < 2; i++) {
    const foot = b.ankles[i];
    link(b.pelvis, b.side[i], b.axial);
    link(foot, b.pelvis, 0.49 * b.size, 0.81 * b.size);
    link(foot, b.side[i], 0.96 * b.size, 1.37 * b.size, 0.65);
    link(foot, b.side[1 - i], 1.02 * b.size, 1.44 * b.size, 0.42);
  }
  link(...b.ankles, 0.235 * b.size, 0.86 * b.size);
  // Keep the head, which extends beyond the shoulder triangle, off the turf.
  const y = (left.pos.y + right.pos.y) * 0.5;
  const lift = 0.155 * b.size - (y + 0.57 * (y - b.pelvis.pos.y));
  if (lift > 0) {
    left.pos.y += lift * 0.63;
    right.pos.y += lift * 0.63;
  }
}
function advance(bodies, time, edge, length) {
  for (const b of bodies)
    for (const n of b.nodes) {
      const a = n.pos,
        old = n.prev,
        drag = a.y <= n.radius + 0.003 ? 0.82 : 0.989;
      const x = (a.x - old.x) * drag,
        z = (a.z - old.z) * drag,
        y = (a.y - old.y) * 0.986;
      old.copy(a);
      a.x += x;
      a.y += y - 10.728 * dt * dt;
      a.z += z;
    }
  for (let iter = 0; iter < 5; iter++) {
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (i && time > b.start) {
        // Arms pull the wrap taut, then release it as both bodies settle.
        const strength =
          clamp((time - b.start) * 7, 0, 1) * clamp((0.85 - time) * 4, 0, 1);
        link(b.grip, b.anchor, 0.36, 0.53, 0.18 * strength);
      }
      for (let k = 0; k < i; k++)
        for (const a of b.core)
          for (const other of bodies[k].core)
            link(a, other, a.radius + other.radius, Infinity, 0.84);
      projectBody(b);
      for (const n of b.nodes) {
        const a = n.pos;
        a.y = Math.max(a.y, n.radius);
        a.x = clamp(a.x, -edge + n.radius, edge - n.radius);
        a.z = clamp(a.z, -4 + n.radius, length + 4 - n.radius);
      }
    }
  }
}
function snapshot(b, time) {
  return {
    time,
    low: b.low,
    hip: b.pelvis.pos.clone(),
    left: b.side[0].pos.clone(),
    right: b.side[1].pos.clone(),
    feet: b.ankles.map((a) => a.pos.clone()),
    grip: b.anchor?.pos.clone(),
  };
}

// Solve through first ground contact now so downs and scoring stay atomic,
// then play the same positions at the match tick rate. Sliding after the
// runner is down never adds yardage.
export function tackle(players, edge, length) {
  const c = players[0],
    carry = new V(c.slideX, 0, c.slideZ);
  const bodies = players.map((p) => makeBody(p, c, carry));
  const r = bodies[0];
  for (const b of bodies.slice(1)) impact(r, b);
  const history = [];
  let spot = c.z,
    down = false;
  const step = (i) => {
    const t = i * dt;
    if (i) advance(bodies, t, edge, length);
    if (!down) {
      spot = Math.max(spot, r.pelvis.pos.z);
      down =
        r.pelvis.pos.y <= r.pelvis.radius + 0.06 ||
        r.side.some((a) => a.pos.y <= a.radius + 0.03);
    }
    history.push(bodies.map((b) => snapshot(b, t)));
  };
  for (let i = 0; i <= 72 && !down; i++) step(i);
  function sample(age) {
    const i = clamp(Math.round(age / dt), 0, 135);
    while (history.length <= i) step(history.length);
    history[i].forEach((frame, j) => {
      const p = players[j];
      p.fall = frame;
      p.x = frame.hip.x;
      p.z = frame.hip.z;
    });
  }
  sample(0);
  return { spot, sample };
}
