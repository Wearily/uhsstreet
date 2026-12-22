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
    if (d)
      score += Math.abs((d.x - g.carrier.x) * dz - (d.z - g.carrier.z) * dx);
    else score += -dz * 1.4 + Math.abs(dx) * 0.95;
    if (score > best) {
      angle = theta;
      best = score;
    }
  }
  shots.set(g, { tackler: g.tackler, timer: g.timer, angle });
  return angle;
}
// Smooth the focus independently of the camera boom. Keeping the boom on
// the user's side preserves left/right controls during turnovers and passes.
const rigs = new WeakMap();
const damp = (a, b, rate, dt) =>
  T.MathUtils.lerp(a, b, 1 - Math.exp(-rate * dt));
const smooth = T.MathUtils.smoothstep;
export function trackPlay(camera, g, x, z, close, dt) {
  const c = g.carrier,
    f = g.flight,
    side = g.off[0].team ? -1 : 1;
  let rig = rigs.get(camera);
  const reset =
    !rig || rig.game !== g || (g.phase === "ready" && rig.phase !== "ready");
  if (!reset && dt === 0) return;
  const defending = side === -1;
  const run = !f && (g.passed || g.crossed || g.loose);
  const pick = g.phase === "dead" && g.note === "Picked off";
  const impact = close && g.phase === "dead" && g.tackler;
  const score = g.phase === "dead" && g.note.includes("Touchdown");
  const reception =
    c.secure > 0 && g.phase === "live" ? smooth(c.secure, 0, 0.31) : 0;
  const chase = run && close && !g.loose;
  const reach = clamp(1.6 / camera.aspect, 1, 2.8);
  let fx = x,
    fz = z,
    fy = 0.86,
    lead = 0,
    offset = 0;
  let depth = 20 * reach,
    lift = 0.415;
  if (f) {
    const u = clamp(f.age / f.duration, 0, 1);
    // Ease toward the catch window instead of pointing straight at the apex.
    const ahead = 0.26 * Math.sin(Math.PI * u);
    fx += (f.tx - x) * ahead;
    fz += (f.tz - z) * ahead;
    fy += 0.32 + 1.9 * f.duration ** 2 * u * (1 - u);
    depth = (20 - 7 * smooth(u, 0.03, 1)) * reach;
    lead = 3;
  } else if (run) {
    const speed = Math.hypot(c.vx, c.vz);
    const turn = clamp(Math.abs(c.vx) / 8, 0, 1);
    depth = (chase ? 8.2 + turn * 2.2 - 0.13 * speed : 15) * reach;
    lift = chase ? 0.335 : 0.47;
    fx += c.vx * 0.18;
    fz += c.vz * 0.16;
    offset = clamp(-0.24 * c.vx, -1.8, 1.8);
    lead = chase ? 3.4 : 5;
    // Finish the pass camera before moving down behind the new runner.
    if (reception) {
      depth = T.MathUtils.lerp(depth, 13 * reach, reception);
      lift = T.MathUtils.lerp(lift, 0.415, reception);
      offset *= 1 - reception;
      lead = T.MathUtils.lerp(lead, 3, reception);
      fy += 0.32 * reception;
    }
  } else {
    // Keep the entire set of eligible receivers visible as the QB rolls out.
    const group = [c, ...g.targets(), ...(defending ? [g.user] : [])];
    const xs = group.map((p) => p.x);
    fx = (Math.min(...xs) + Math.max(...xs)) * 0.36 + c.x * 0.22;
    fz = defending ? Math.max(g.spot + 6, g.user.z - 2) : c.z;
    depth = Math.max(
      depth,
      ...group.map(
        (p) => Math.abs(p.x - fx) / (0.36 * camera.aspect) - side * (p.z - fz),
      ),
    );
    lead = defending ? 3.5 : 7.5;
  }
  if (defending && (run || f) && g.phase === "live") {
    // Include the selected defender, even after a switch across the field.
    const u = g.user;
    fx = T.MathUtils.lerp(fx, u.x, 0.43);
    fz = T.MathUtils.lerp(fz, u.z, 0.43);
    const span = Math.hypot(x - u.x, z - u.z);
    depth = Math.max(depth, 6 + span * Math.max(0.78, 1.53 / camera.aspect));
    lift = Math.min(0.59, lift + span * 0.018);
    lead *= 0.35;
  }
  fx = clamp(fx, -EDGE + 0.6, EDGE - 0.6);
  const eye = new T.Vector3(
    clamp(fx + offset, -EDGE + 0.9, EDGE - 0.9),
    depth * lift,
    fz - side * depth,
  );
  const aim = new T.Vector3(fx, fy, fz + side * lead);
  // A catch and immediate hit share one continuous shot. Start at the
  // live lens position, follow the pile and ease forward without orbiting.
  const contact = g.phase === "dead" && g.tackler && !reset;
  if (contact || (pick && !reset)) {
    // Keep half the framing weight on the carrier, even in a pile.
    let cx = x,
      cz = z;
    if (contact) {
      const defenders = g.tacklers.length ? g.tacklers : [g.tackler];
      for (const d of defenders) {
        cx += (d.x - x) / (2 * defenders.length);
        cz += (d.z - z) / (2 * defenders.length);
      }
    }
    if (!rig.contact) {
      rig.contact = {
        boom: camera.position.clone().sub(new T.Vector3(cx, 0, cz)),
        focus: rig.aim.clone().sub(new T.Vector3(cx, 0, cz)),
        elapsed: 0,
      };
    }
    const cut = rig.contact;
    cut.elapsed += dt;
    const push = smooth(cut.elapsed, 0.045, 1.12);
    const radius = Math.hypot(cut.boom.x, cut.boom.z) || 1;
    const target = Math.min(
      radius,
      (pick ? (close ? 4.8 : 8.5) : close ? 6.4 : 13.2) * reach,
    );
    const zoom = T.MathUtils.lerp(1, target / radius, push);
    eye.set(
      cx + cut.boom.x * zoom,
      T.MathUtils.lerp(
        cut.boom.y,
        pick ? (close ? 2.15 : 3.8) : close ? 2.8 : 5.7,
        push,
      ),
      cz + cut.boom.z * zoom,
    );
    const settle = smooth(cut.elapsed, 0, pick ? 0.16 : 0.56);
    aim.set(
      cx + cut.focus.x * (1 - settle),
      T.MathUtils.lerp(cut.focus.y, pick ? 1.08 : 0.68, settle),
      cz + cut.focus.z * (1 - settle),
    );
    camera.position.lerp(eye, 1 - Math.exp(-dt * 10));
    rig.aim.lerp(aim, 1 - Math.exp(-dt * (pick ? 22 : 12)));
    camera.lookAt(rig.aim);
    camera.updateMatrixWorld();
    rig.phase = g.phase;
    return;
  }
  if (rig) rig.contact = null;
  if (impact || score || pick) {
    const cx = impact ? (x + g.tackler.x) / 2 : x,
      cz = impact ? (z + g.tackler.z) / 2 : z;
    const theta =
      impact || pick
        ? contactAngle(g, cx, cz)
        : Math.atan2(2.6, x > 0 ? -3.6 : 3.6);
    const r = pick
      ? (close ? 4.8 : 8.5) + g.timer * 0.63
      : impact
        ? 5.15 + g.timer * 0.32
        : 4.6;
    eye.set(
      cx + Math.cos(theta) * r,
      pick ? 2.15 : impact ? 1.72 : 1.1,
      cz + Math.sin(theta) * r,
    );
    aim.set(cx, impact ? 0.74 : 1.08, cz);
    if (!reset) {
      // Arc around the contact point. A straight line from behind to in
      // front of a tackle can fly directly through both players.
      const a = camera.position.x - cx,
        b = camera.position.z - cz;
      const start = Math.atan2(b, a),
        delta = theta - start;
      const angle =
        start +
        clamp(
          damp(0, Math.atan2(Math.sin(delta), Math.cos(delta)), 6, dt),
          -4 * dt,
          4 * dt,
        );
      const radius = damp(Math.hypot(a, b), r, 7, dt);
      eye.set(
        cx + radius * Math.cos(angle),
        damp(camera.position.y, eye.y, 7, dt),
        cz + radius * Math.sin(angle),
      );
    }
  }
  if (reset) {
    rig = { game: g, aim, phase: g.phase };
    rigs.set(camera, rig);
    camera.position.copy(eye);
  } else {
    if (impact || score || pick) camera.position.copy(eye);
    else
      camera.position.lerp(eye, 1 - Math.exp(-dt * (f ? 10 : chase ? 6 : 7)));
    rig.aim.lerp(aim, 1 - Math.exp(-dt * (f ? 14 : 10)));
  }
  rig.phase = g.phase;
  camera.lookAt(rig.aim);
  camera.updateMatrixWorld();
}
