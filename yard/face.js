// One neutral, replaceable CC0 head. Coordinates quantized to 0.1 mm.
import data from "./head.json";
import * as T from "three";
const head = new T.BufferGeometry();
head.setAttribute(
  "position",
  new T.Float32BufferAttribute(
    data.xyz.map((n) => n / 10000),
    3,
  ),
);
head.setIndex(data.faces);
head.computeVertexNormals();

export function sculpt({ geoPiece, place, col, mix, C, HEAD }) {
  const ink = C(0x211417),
    skin = col.skin;
  const shade = (x, y, z) => {
    const dx = Math.abs(x);
    const patch = (u, v, w, h) =>
      Math.exp(-(((dx - u) / w) ** 2 + ((y - v) / h) ** 2));
    const jaw = T.MathUtils.smoothstep(y, 1.596, 1.67);
    let tone = mix(skin, ink, 0.35 * (1 - jaw));
    if (z < 0.05) return tone;
    const socket = patch(0.032, 1.708, 0.024, 0.011);
    const brow = patch(
      0.032,
      1.722 + 0.004 * Math.sin((dx - 0.023) * 90),
      0.025,
      0.0048,
    );
    tone = mix(
      tone,
      ink,
      Math.min(
        0.98,
        0.61 * socket + 1.46 * brow + 0.8 * patch(0.009, 1.659, 0.005, 0.003),
      ),
    );
    return mix(
      tone,
      C(0x521d20),
      0.63 * patch(0.005, 1.633, 0.022, 0.006) +
        0.35 * patch(0.005, 1.635, 0.026, 0.002),
    );
  };
  geoPiece(head.clone(), shade, HEAD);
  geoPiece(
    place(
      new T.SphereGeometry(0.066, 20, 12),
      0,
      1.558,
      0.001,
      0,
      0,
      0,
      1,
      1.46,
      1.04,
    ),
    mix(skin, ink, 0.21),
    HEAD,
  );
  for (const s of [-1, 1]) {
    const x = s * 0.03195;
    const oval = (r, z, color, squash = 1) =>
      geoPiece(
        place(
          new T.SphereGeometry(r, 16, 12),
          x,
          1.708,
          z,
          0,
          0,
          0,
          1,
          1,
          squash,
        ),
        C(color),
        HEAD,
      );
    oval(0.016, 0.0847, 0xc4ac96);
    oval(0.0064, 0.099, 0x231513, 0.36);
    oval(0.0038, 0.1001, 0x09090e, 0.35);
  }
}
