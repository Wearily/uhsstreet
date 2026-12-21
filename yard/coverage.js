const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const limit = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const pace = (p) => 4.25 + 0.57 * p.speed;

// Zone defenders pass receivers across seams. The safety carries the deepest
// threat, shading a frequent target only when that won't leave a deeper route.
export function assignment(g, d) {
  const zone = g.attack ? g.call === 2 : g.cover < 0.24;
  const targets = g.targets();
  if (d.slot === 0) {
    const threat = (p) =>
      p.z + Math.max(0, p.vz) * 0.36 + (!g.attack ? g.history[p.slot] * 2 : 0);
    const r = targets.reduce((a, b) => (threat(a) > threat(b) ? a : b));
    return [
      r.x * (r.z > g.spot + 9 ? 0.83 : 0.48),
      Math.max(g.spot + 9, r.z + 3),
      0.72 + d.zone * 0.052,
    ];
  }
  if (!zone) {
    const a = g.off[d.slot],
      read = 0.024 * d.man;
    const leverage = a.vz > 2 ? 0.92 : 0.38;
    return [
      a.x + read * a.vx - 0.45 * Math.sign(a.x),
      a.z + leverage + read * a.vz,
      0.68 + d.man * 0.063,
    ];
  }
  const mid = [0, -10, 10, 0][d.slot];
  const inZone = targets.filter((a) => Math.abs(a.x - mid) < 6.8);
  if (!inZone.length) return [mid, g.spot + 6, 0.8];
  const r = inZone.reduce((a, b) => (gap(a, d) < gap(b, d) ? a : b));
  return [
    mid * 0.21 + r.x * 0.79 + 0.1 * r.vx,
    limit(r.z + 0.95, g.spot + 2, g.spot + 13),
    0.66 + 0.067 * d.zone,
  ];
}

export function readBall(d, f) {
  const landing = { x: f.tx, z: f.tz };
  const remaining = f.duration - f.age;
  const range = gap(d, landing);
  const travel = (f.tx - f.x) * (d.x - f.x) + (f.tz - f.z) * (d.z - f.z);
  const tracking = d.slot === f.target.slot || d.slot === 0;
  const delay = 0.49 - 0.044 * d.awareness + (tracking ? 0 : 0.11);
  if (f.age < delay || travel < 0 || d.stun || d.recovery) return false;
  // The defender has to plant if moving away from the catch point.
  const away =
    ((d.x - f.tx) * d.vx + (d.z - f.tz) * d.vz) / Math.max(range, 0.1);
  return (
    range <
    (1.05 * d.height) / 70 +
      pace(d) * 1.24 * Math.max(0, remaining - Math.max(0, away) / 32)
  );
}

export function contest(d, r, f) {
  if (!d || d.stun || f.challenged.has(d)) return { pressure: 0, pick: 0 };
  const point = { x: f.tx, z: f.tz },
    dist = gap(d, point);
  const span = (d.height / 70) * (d.swatting ? 1.37 : d.move ? 1.32 : 0.98);
  const read = f.age >= 0.46 - 0.038 * d.awareness || d.move || d.swatting;
  if (!read || dist > span + 0.32) return { pressure: 0, pick: 0 };
  // A trailing corner cannot intercept through a receiver who has boxed him out.
  const len = Math.max(0.01, gap(point, f));
  const leverage =
    ((d.x - r.x) * (f.x - point.x) + (d.z - r.z) * (f.z - point.z)) / len;
  const blocked = leverage < -0.18 && gap(r, point) < 0.85;
  const pressure =
    limit((span + 0.32 - dist) / span, 0, 1) * (blocked ? 0.45 : 1);
  const pick =
    blocked || dist > span
      ? 0
      : pressure *
        (0.035 +
          0.038 * d.hands +
          0.014 * d.awareness +
          (leverage > 0.28 ? 0.12 : 0));
  return { pressure, pick };
}
