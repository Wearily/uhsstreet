// Yards per second before sprint and route modifiers. Preserve the sixth-star bonus.
export const pace = (p) => 7.1 + (p.speed - 5) * (p.speed > 5 ? 0.57 : 0.28);
// Compare the clearance along each path, including where defenders will be
// when the runner gets there. Commit briefly so a tie won't cause zigzags.
export function readLane(runner, defenders, edge, goal) {
  const speed = pace(runner) * (runner.energy > 0 ? 1.24 : 1);
  const horizon = 0.47 + 0.057 * runner.awareness;
  let best = -Infinity,
    heading = 0;
  for (const angle of [0, -0.36, 0.36, -0.72, 0.72, -1.07, 1.07]) {
    const vx = speed * Math.sin(angle),
      vz = speed * Math.cos(angle);
    const endX = runner.x + vx * horizon;
    if (Math.abs(endX) > edge - 0.45 && Math.abs(endX) >= Math.abs(runner.x))
      continue;
    const duration = Math.min(horizon, Math.max(0, (goal - runner.z) / vz));
    let value = vz * 0.55 - Math.abs(vx - runner.vx) * 0.09;
    for (const d of defenders) {
      if (d.stun > duration || d.recovery > duration) continue;
      const x = d.x - runner.x,
        z = d.z - runner.z;
      const dx = d.vx - vx,
        dz = d.vz - vz;
      const t = Math.min(
        duration,
        Math.max(0, -(x * dx + z * dz) / (dx * dx + dz * dz || 1)),
      );
      const gap = Math.hypot(x + t * dx, z + t * dz);
      const danger = Math.max(0, (d.move ? 3.6 : 3.05) - gap);
      value -= danger * danger * (1.2 + 0.12 * d.tackle);
    }
    if (value > best) {
      best = value;
      heading = angle;
    }
  }
  return heading;
}

// Both teams pay the same stamina cost and must plant between moves.
export function evade(p, truck, side, edge, handling) {
  p.move = 0.4;
  p.cool = 1.1;
  p.energy -= 0.18;
  p.truck = truck;
  if (truck) {
    p.vz += 4 * handling;
    return;
  }
  if (Math.abs(p.x) > edge - 1.4) {
    p.wall = 0.4;
    p.vx = -Math.sign(p.x) * 8;
    p.vz = 8;
  } else {
    p.vx = (side || (p.x > 0 ? -1 : 1)) * (6 + p.agility) * handling;
  }
}
