import * as T from "three";

// Joined leg panels, with a weighted knee instead of two overlapping cuffs.
export function pants(material, long, color) {
  return ({ xf, bones, attachSkinned }) => {
    const g = new T.BufferGeometry(),
      pos = [],
      uv = [],
      si = [],
      sw = [],
      colors = [],
      idx = [];
    const sectors = 32;
    for (const side of ["r", "l"]) {
      const hip = bones["thigh" + side],
        knee = bones["shin" + side],
        ankle = bones["foot" + side];
      const rows = long ? 32 : 18,
        start = pos.length / 3;
      const dir = side === "l" ? 1 : -1;
      for (let j = 0; j <= rows; j++) {
        // Shorts end on the thigh, with a turned-in hem. Only jeans
        // deform through the knee joint.
        const cuff = !long && j === rows;
        const u = long ? j / 16 : (Math.min(j, rows - 1) * 0.895) / (rows - 1);
        const center =
          u < 1
            ? hip.p.clone().lerp(knee.p, u)
            : knee.p.clone().lerp(ankle.p, u - 1);
        const mix = !long ? 0 : T.MathUtils.smoothstep(u, 0.78, 1.22);
        for (let i = 0; i <= sectors; i++) {
          const phase = (i * 2 * Math.PI) / sectors;
          const x = Math.sin(phase),
            z = Math.cos(phase);
          const hem = j === rows || j === rows - 1;
          const seam = Math.pow(Math.max(0, x * dir), 80);
          const crease = Math.sin(u * 21 + z * 1.8 + x * 1.6);
          const r =
            (cuff ? 0.073 : 0.115) -
            0.009 * (1 - T.MathUtils.smoothstep(u, 0, 0.28)) -
            (long ? 0.033 : 0.012) * T.MathUtils.smoothstep(u, 0.22, 1.03) +
            0.009 * Math.exp(-(((u - 1.32) / 0.21) ** 2)) -
            0.009 * T.MathUtils.smoothstep(u, 1.4, 1.84) +
            (0.0015 +
              0.003 * Math.abs(z) * Math.exp(-(((u - 1.04) / 0.24) ** 2))) *
              crease +
            (0.002 + 0.004 * T.MathUtils.smoothstep(u, 1.54, 1.9)) *
              Math.sin(phase * 7 + u * 4) +
            (hem ? 0.005 : 0) +
            0.006 * seam;
          pos.push(
            center.x + r * x,
            center.y + 0.008 * Math.sin(u * 19 + phase * 2),
            center.z +
              r * z * (u < 1 ? 1.17 : 1.08) -
              Math.max(0, 1 - Math.abs(1.28 - u) * 4) * 0.012,
          );
          const shade =
            (hem ? 0.7 : 1.02) +
            crease * (0.045 + 0.105 * Math.exp(-(((u - 0.98) / 0.23) ** 2))) +
            seam * 0.12;
          colors.push(color.r * shade, color.g * shade, color.b * shade);
          si.push(hip.i, knee.i, 0, 0);
          sw.push(1 - mix, mix, 0, 0);
          uv.push(
            (dir * i) / sectors,
            Math.max(0, 1 - j / (long ? rows : rows - 1)),
          );
          const a = start + j * (sectors + 1) + i,
            b = a - sectors - 1;
          if (i && j) idx.push(b - 1, a - 1, a, b - 1, a, b);
        }
      }
    }
    for (const [name, values, n] of [
      ["position", pos, 3],
      ["uv", uv, 2],
      ["color", colors, 3],
      ["skinWeight", sw, 4],
    ])
      g.setAttribute(name, new T.Float32BufferAttribute(values, n));
    g.setAttribute("skinIndex", new T.Uint16BufferAttribute(si, 4));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.applyMatrix4(xf);
    return attachSkinned(g, material);
  };
}
