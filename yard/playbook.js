// Field coordinates are relative to the offense. Each pass has three stems
// and three destinations. The center is independently eligible on a release.
export const calls = [
  "Slants",
  "Go deep",
  "Crossfire",
  "Flood",
  "Levels",
  "Post corner",
  "Mesh",
  "Comeback",
  "Wheel",
];
export const runs = ["Dive", "Counter", "Sweep", "Pitch"];
export const lanes = [1.2, -5, 10, -11];
export const routes = [
  [
    [-1, 24],
    [1, 24],
    [12, 5],
  ],
  [
    [-12, 32],
    [12, 32],
    [12, 5],
  ],
  [
    [12, 9],
    [-12, 9],
    [12, 5],
  ],
  [
    [10, 19],
    [15, 11],
    [11, 3],
  ],
  [
    [8, 14],
    [-10, 7],
    [6, 3],
  ],
  [
    [4, 28],
    [15, 21],
    [-12, 5],
  ],
  [
    [11, 5],
    [-11, 6],
    [0, 19],
  ],
  [
    [-15, 6],
    [15, 6],
    [-6, 14],
  ],
  [
    [5, 19],
    [-4, 11],
    [-14, 28],
  ],
];
export function pattern(call, slot) {
  if (slot === 4) return [[-6, 11]];
  const end = routes[call][slot - 1];
  if (slot === 3) return call === 8 ? [[-12, 2], end] : [end];
  const side = slot === 1 ? -1 : 1;
  const depth = [4, 4, 4, 6, 3, 9, 2, 12, 6][call];
  return [[12 * side, depth], end];
}
// A receiver commits to a cut before reading the field again. Reward
// separation from teammates and a clear throwing lane as well as depth.
export function improvise(g, p) {
  const qb = g.carrier,
    side = p.x > qb.x ? 1 : -1;
  const inside = -side * 8,
    roll = Math.sign(qb.vx || qb.x || side);
  const choices = [
    [inside, 4],
    [side * 6, 7],
    [roll * 9, -3],
    [inside, -6],
    [roll * 3, 11],
    [side * 5, -4],
  ];
  let best = -Infinity;
  for (const [dx, dz] of choices) {
    const x = Math.max(-15, Math.min(15, p.x + dx)),
      z = Math.max(g.spot + 1, Math.min(63, p.z + dz));
    const dist = (a) => Math.hypot(x - a.x, z - a.z);
    const space = Math.min(...g.def.map(dist), 9);
    const spacing = Math.min(...g.off.filter((a) => a !== p).map(dist), 8);
    const length = Math.hypot(x - qb.x, z - qb.z) || 1;
    const lane = Math.min(
      4,
      ...g.def.map((d) => {
        const u =
          ((d.x - qb.x) * (x - qb.x) + (d.z - qb.z) * (z - qb.z)) /
          (length * length);
        return u < 0.2 || u > 1
          ? 4
          : Math.hypot(
              d.x - qb.x - u * (x - qb.x),
              d.z - qb.z - u * (z - qb.z),
            );
      }),
    );
    const score =
      space * (0.55 + 0.1 * p.awareness) +
      spacing * 0.68 +
      lane * 0.65 +
      g.random() * 3 +
      (dx * roll > 0 ? 1 : 0) +
      Math.min(5, dist(p)) -
      Math.max(0, length - 24) * 0.72;
    if (score > best) {
      best = score;
      p.cut = [x, z];
    }
  }
  p.readAt = g.time + 1.65 - 0.1 * p.route + g.random() * 0.46;
}

// The slot defines the original alignment, even after the player starts moving.
export const adjustments = [
  "Base",
  "Go",
  "Slant",
  "Out",
  "Post",
  "Drag",
  "Comeback",
];
export function hotRoute(slot, id) {
  const x = [0, -12, 12, -3, 0][slot],
    s = x > 0 ? 1 : -1;
  switch (id) {
    case 1:
      return [[x, 37]];
    case 2:
      return [
        [x, 2],
        [x - 11 * s, 11],
      ];
    case 3:
      return [
        [x, 6],
        [16 * s, 6],
      ];
    case 4:
      return [
        [x, 10],
        [-s * 3, 28],
      ];
    case 5:
      return [
        [x, 3],
        [-14 * s, 4],
      ];
    case 6:
      return [
        [x, 13],
        [x - 3 * s, 8],
      ];
  }
}
