// Predict where pursuit will meet the runner. First choice goes to the
// teammate who can get there, with a bias toward keeping an existing block.
export function assignBlocks(offense, defense, runner) {
  const pairs = [];
  for (const d of defense) {
    if (d.stun || d.recovery || d.z < runner.z - 3) continue;
    const dx = d.x - runner.x,
      dz = d.z - runner.z;
    const vx = d.vx - runner.vx,
      vz = d.vz - runner.vz;
    const t = Math.min(
      1.4,
      Math.max(0, -(dx * vx + dz * vz) / (vx * vx + vz * vz + 1)),
    );
    const danger = Math.hypot(dx + t * vx, dz + t * vz) + 3 * t;
    for (const a of offense) {
      if (a === runner || a.stun || a.recovery) continue;
      const gap = Math.hypot(a.x - d.x, a.z - d.z);
      const lead = Math.min(0.4, t, gap * 0.055);
      const x = d.x + d.vx * lead,
        z = d.z + d.vz * lead;
      const ax = runner.x + runner.vx * lead - x,
        az = runner.z + runner.vz * lead - z;
      const scale = 0.76 / Math.max(0.8, Math.hypot(ax, az));
      const tx = x + ax * scale,
        tz = z + az * scale;
      const travel = Math.hypot(tx - a.x, tz - a.z);
      const cost = travel + 0.65 * danger - (a.mark === d.slot ? 1.8 : 0);
      pairs.push({ a, d, tx, tz, cost });
    }
  }
  const jobs = new Map(),
    taken = new Set();
  for (const job of pairs.sort((a, b) => a.cost - b.cost)) {
    if (jobs.has(job.a) || taken.has(job.d)) continue;
    jobs.set(job.a, job);
    taken.add(job.d);
  }
  return jobs;
}
