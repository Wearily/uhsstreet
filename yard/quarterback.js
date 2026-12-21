// In house games the marker is always the goal line. In Classic it is
// the next first down or the goal, whichever comes first.
export function situation(g) {
  const left = Math.max(0, g.marker - g.spot);
  const quota = left / (5 - g.down);
  const mustConvert = g.down === 4;
  const stretch = quota >= 12 && g.down >= 3;
  return { left, quota, mustConvert, stretch };
}

export function chooseConcept(g, roll) {
  const { left, quota, mustConvert, stretch } = situation(g);
  const choices = stretch
    ? [0, 1, 5, 8]
    : left <= 7
      ? [2, 3, 4, 6, 7]
      : mustConvert || quota > 16
        ? [0, 1, 3, 4, 5, 8]
        : [0, 1, 2, 3, 4, 5, 6, 7, 8];
  return choices[
    Math.min(choices.length - 1, Math.floor(roll * choices.length))
  ];
}

export function readField(g, hot) {
  const { left, quota, mustConvert } = situation(g);
  const depthWeight = mustConvert
    ? 0.48
    : g.down === 3
      ? 0.34
      : g.deepRead
        ? 0.28
        : 0.13;
  let best;
  for (const player of g.targets()) {
    // Evaluate the catch point, not the patch of grass the receiver is
    // leaving. A safety in front limits yards after catch.
    const { aim, duration } = g.trajectory(player, false);
    let separation = 9,
      runway = 10,
      covered = 0;
    for (const d of g.def) {
      if (d.stun || d.recovery) continue;
      const look = Math.min(0.42, duration);
      const dx = d.x + d.vx * look - aim.x,
        dz = d.z + d.vz * look - aim.z;
      const gap = Math.hypot(dx, dz);
      separation = Math.min(separation, gap);
      if (gap < 1.5) covered++;
      if (dz > -0.65) runway = Math.min(runway, gap);
    }
    const gain = aim.z - g.spot;
    const extra = Math.min(
      runway * 0.75,
      Math.max(0, separation - 1),
      1.5 + 0.7 * player.speed,
    );
    const projected = gain + extra;
    const converts = gain >= left;
    const short = Math.max(0, quota - projected);
    const score =
      Math.min(4, separation) -
      (mustConvert ? 1 : 3) * Math.min(2, covered) +
      player.hands * 0.2 +
      depthWeight * Math.min(left, projected) -
      short * (mustConvert ? 0.52 : 0.16) +
      (converts ? (mustConvert ? 9 : 3) : 0);
    if (!best || score > best.score)
      best = { player, score, separation, projected, converts };
  }
  const deadline = mustConvert
    ? Math.min(11.8, 1.8 + left * 0.17)
    : g.down === 3
      ? 3.45
      : 2.75;
  if (!hot && g.time < deadline) {
    if (mustConvert && !best.converts && (best.projected < left || left > 7))
      return null;
    if (g.down === 3 && best.projected < quota * 0.8) return null;
    if (g.down <= 2 && quota > 9 && best.projected < quota * 0.8) return null;
    if (best.separation < 1.25 && !best.converts) return null;
  }
  return best.player;
}
