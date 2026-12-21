import * as T from "three";
import { clamp, EDGE, LENGTH } from "./match.js";

// Choose a clear sightline once, then keep it for the duration of the fall.
const shots = new WeakMap();
function contactAngle(g, x, z) {
  const previous = shots.get(g);
  if (previous?.tackler === g.tackler && previous.timer >= g.timer) {
    previous.timer = g.timer;
    return previous.angle;
  }
  let angle = 0,
    best = -Infinity;
  for (let k = 0; k < 24; k++) {
    const theta = (k * Math.PI) / 12,
      dx = Math.cos(theta),
      dz = Math.sin(theta);
    if (
      Math.abs(x + dx * 6) > EDGE - 0.25 ||
      z + dz * 6 < -5 ||
      z + dz * 6 > LENGTH + 5
    )
      continue;
    let score = 0;
    for (const p of g.all) {
      if (p === g.carrier || p === g.tackler) continue;
      const along = (p.x - x) * dx + (p.z - z) * dz;
      if (along < 0 || along > 6.6) continue;
      const across = Math.abs((p.x - x) * dz - (p.z - z) * dx);
      score -= Math.max(0, 1.9 - across) ** 2;
    }
    const d = g.tackler;
    score += Math.abs((d.x - g.carrier.x) * dz - (d.z - g.carrier.z) * dx);
    if (score > best) {
      angle = theta;
      best = score;
    }
  }
  shots.set(g, { tackler: g.tackler, timer: g.timer, angle });
  return angle;
}
// Keep a wide view through the entire pass so all three targets stay readable.
// In close mode the camera moves to the runner's shoulder on possession.
export function trackPlay(camera, g, x, z, close, dt) {
  const c = g.carrier;
  const side = g.off[0].team ? -1 : 1;
  const wide = clamp(1.6 / camera.aspect, 1, 2);
  const running = (g.passed && !g.flight) || g.crossed;
  const chase = close && running && g.phase === "live";
  const depth = (chase ? 6.6 : running ? 14 : 20) * wide;
  const lead = side < 0 && !running ? 8 : 0;
  const target = new T.Vector3(
    chase ? clamp(x - 0.13 * c.vx, -EDGE + 1, EDGE - 1) : x * 0.66,
    depth * (chase ? 0.36 : 0.41),
    z + lead - side * depth,
  );
  const snap = g.phase === "ready" || camera.position.distanceTo(target) > 32;
  const alpha = 1 - Math.exp(-dt * (chase ? 6 : 8));
  if (snap) camera.position.copy(target);
  else camera.position.lerp(target, alpha);
  const look = new T.Vector3(
    chase ? x + c.vx * 0.05 : x * 0.69,
    chase ? 0.95 : 0.3,
    z + lead + side * (chase ? 2.5 : 8),
  );
  const impact = g.phase === "dead" && g.tackler && close;
  if (impact) {
    const cx = (x + g.tackler.x) / 2,
      cz = (z + g.tackler.z) / 2;
    const angle = contactAngle(g, cx, cz),
      distance = 5.15 + g.timer * 0.32;
    camera.position.set(
      cx + Math.cos(angle) * distance,
      1.65,
      cz + Math.sin(angle) * distance,
    );
    look.set(cx, 0.72, cz);
  } else if (g.phase === "dead" && g.note.includes("Touchdown")) {
    camera.position.set(
      x + (x > 0 ? -3.6 : 3.6),
      0.72,
      z + 2.6 + (2.2 - g.timer) * 0.48,
    );
    look.set(x, 1.05, z);
  }
  camera.lookAt(look);
  if (impact) camera.rotateZ(0.08 * Math.exp(-(2.2 - g.timer) * 2));
  camera.updateMatrixWorld();
}
