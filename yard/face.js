// Generic faces, bound to the same head as the interchangeable hair and caps.
// Parameters are angles on the measured cranium, with depths in meters.
export function sculpt({
  headPatch,
  headPt,
  dirPole,
  geoPiece,
  place,
  col,
  mix,
  C,
  HEAD,
  DEG,
  THREE,
}) {
  const skin = col.skin,
    deep = mix(skin, C(0x291114), 0.68),
    lip = mix(skin, C(0x562228), 0.48);
  const patch = (center, width, lo, hi, pad, color, nB = 4) => {
    const edge = (f) => (a) =>
      (typeof f === "function" ? f((a / DEG - center) / width) : f) * DEG;
    headPatch({
      a0: (center - width) * DEG,
      a1: (center + width) * DEG,
      nA: 12,
      nB,
      lip0: true,
      lo: edge(lo),
      hi: edge(hi),
      pad,
      color,
    });
  };
  for (const side of [-1, 1]) {
    let a = side * 21;
    // Eye sockets, angled lids, irises and upper brows
    patch(
      a,
      19,
      (u) => 86 - u * side * 3,
      (u) => 106 - 3 * u * u,
      0.0015,
      (k) => mix(skin, deep, Math.sin(k * Math.PI) * 0.85),
    );
    patch(
      a,
      10,
      (u) => 94 + 2 * u * u - u * side * 1.2,
      (u) => 99 - 2 * u * u - u * side * 1.2,
      0.0038,
      C(0xd8c9ae),
    );
    patch(a - side, 3.6, 94, 99, 0.005, C(0x160f0b));
    patch(
      a,
      12,
      (u) => 92 + 2 * u * u - u * side * 1.3,
      (u) => 94 + 2 * u * u - u * side * 1.3,
      0.005,
      deep,
    );
    patch(
      a,
      15,
      (u) => 84 + 3 * u * u - u * side * 4,
      (u) => 89 + 1.2 * u * u - u * side * 4,
      0.006,
      col.hair,
    );
    patch(
      side * 32,
      14,
      (u) => 104 - u * side * 4,
      (u) => 111 - u * side * 4,
      0.003,
      mix(skin, C(0x180e16), 0.8),
    );
    const p = headPt(dirPole(side * 89 * DEG, 102 * DEG), 0.002);
    geoPiece(
      place(
        new THREE.SphereGeometry(0.015, 8, 6),
        p.x,
        p.y,
        p.z,
        0,
        0,
        0.12 * side,
        1,
        1.82,
        0.78,
      ),
      skin,
      HEAD,
    );
  }
  patch(
    0,
    11,
    87,
    117,
    (k, a) =>
      0.002 +
      0.023 *
        Math.pow(1 - Math.abs(a) / (11 * DEG), 1.45) *
        Math.sin(k * k * 2.95),
    (k) => (k > 0.94 ? deep : skin),
    9,
  );
  for (const s of [-1, 1]) patch(6 * s, 3, 113, 116, 0.007, deep);
  patch(0, 16, (u) => 123 + 3 * u * u, 128, 0.005, lip);
  patch(
    0,
    16,
    (u) => 126 + u * u,
    (u) => 128 + u * u,
    0.006,
    C(0x2a1013),
  );
  patch(0, 13, 128, (u) => 132 - u * u, 0.005, mix(lip, skin, 0.45));
  patch(
    0,
    23,
    (u) => 136 - 3 * u * u,
    (u) => 146 - 5 * u * u,
    0.003,
    (k) => mix(skin, deep, (1 - k) * 0.54),
  );
}
