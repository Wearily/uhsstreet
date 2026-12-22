import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
const { sin, cos, PI, max } = Math;
// A continuous scalp beneath tapered locks. The fringe follows the part
// while the nape and temples stay close to the underlying skull.
export function haircut(p) {
  const { cut, volume: v } = p;
  const curl =
    cut === "coils"
      ? 1.4
      : cut === "curls"
        ? 1
        : cut === "tousled"
          ? 0.65
          : 0.22;
  const part =
    cut === "curtains"
      ? 0
      : cut === "part"
        ? -0.43
        : cut === "sweep"
          ? 0.2
          : null;
  const sweep =
    cut === "part"
      ? 0.44
      : cut === "sweep"
        ? 0.55
        : cut === "quiff"
          ? -0.36
          : cut === "crop"
            ? 0.28
            : 0;
  const frontLength = {
    fringe: 1.38,
    part: 1.04,
    curtains: 1.24,
    crop: 1.15,
    quiff: 1.01,
    sweep: 1,
    curls: 1.2,
    coils: 1.08,
    tousled: 1.21,
  }[cut];
  function point(a, t, extra = 0) {
    const f = cos(a),
      front = max(0, f),
      side = sin(a);
    const gap =
      part === null ? 0 : Math.exp(-(((side - part) / 0.23) ** 2)) * front;
    const rim =
      1.57 +
      (frontLength - 1.57) * front ** 3 +
      0.62 * max(0, -f) -
      0.25 * gap +
      (0.035 * sin(a * 9) + 0.027 * sin(a * 31)) * front;
    const theta = t * rim;
    const wave = sin(a * 13 + theta * 7) * sin(17 * theta - 4 * a);
    const lift =
      v * (0.008 + 0.018 * (1 - t ** 4) + curl * 0.006 * wave) + extra;
    const quiff =
      cut === "quiff" || cut === "sweep"
        ? 0.026 * front * sin(theta * 2.25)
        : 0;
    return new T.Vector3(
      (0.083 + lift * 0.68) * sin(theta) * side * p.width +
        sweep * 0.019 * (1 - t),
      1.71 + ((0.12 + lift) * cos(theta) + quiff) * p.length,
      -0.002 + (0.108 + lift) * sin(theta) * f + 0.01 * front,
    );
  }
  const positions = [],
    faces = [],
    rows = 20,
    cols = 104;
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i < cols; i++) {
      const a = (i * 2 * PI) / cols;
      positions.push(...point(a, j / rows, j === rows ? -0.01 : 0).toArray());
      const q = j * cols + i,
        next = j * cols + ((i + 1) % cols);
      if (j) faces.push(q - cols, q, next, next, next - cols, q - cols);
    }
  const dome = new T.BufferGeometry();
  dome.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  dome.setIndex(faces);
  const parts = [dome];
  const count = cut === "crop" ? 145 : cut === "coils" ? 138 : 116;
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996 + p.tile,
      t = 0.64 + 0.39 * (((i * 37) % count) / count);
    const bend = part !== null ? Math.sign(sin(a) - part) * 0.43 : sweep;
    const curve = [];
    for (let k = 0; k <= 7; k++) {
      const u = k / 7;
      const turn = a + bend * (u - 1) + curl * 0.17 * sin(u * 8.3 + i);
      curve.push(
        point(
          turn,
          t * (0.19 + 0.86 * u),
          v * (0.008 * sin(PI * u) + 0.008 * curl * cos(i + u * 7)),
        ),
      );
    }
    const path = new T.CatmullRomCurve3(curve);
    const g = new T.TubeGeometry(path, 8, 0.005 * v ** 0.8, 5, false);
    const pos = g.attributes.position;
    for (let k = 0; k <= 8; k++) {
      const center = path.getPointAt(k / 8);
      for (let j = 0; j <= 5; j++) {
        const n = k * 6 + j,
          pt = new T.Vector3().fromBufferAttribute(pos, n);
        pt.lerp(center, (k / 8) ** 4 * 0.98);
        pos.setXYZ(n, ...pt.toArray());
      }
    }
    g.deleteAttribute("normal");
    g.deleteAttribute("uv");
    parts.push(g);
  }
  return mergeGeometries(parts);
}
