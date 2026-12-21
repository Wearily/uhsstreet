import test from "node:test";
import assert from "node:assert/strict";
import { Match, EDGE, LENGTH } from "./match.js";
import { tackle } from "./tackle.js";

function collide(x, z, vx, vz, low = false) {
  const g = new Match(),
    c = g.carrier,
    d = g.def[1];
  Object.assign(c, { z: 20, vz: 6 });
  Object.assign(d, { x, z: z + 20, vx, vz, move: low ? 0.23 : 0 });
  for (const p of [c, d]) {
    p.slideX = vx / 2;
    p.slideZ = (6 + vz) / 2;
  }
  const sim = tackle([c, d], EDGE, LENGTH);
  sim.sample(0.65);
  const f = c.fall,
    axis = f.left.clone().lerp(f.right, 0.5).sub(f.hip).normalize();
  return { sim, c, d, axis };
}
test("shoulder hits and low dives rotate the torso differently at the same speed", () => {
  const high = collide(1, 0, -8, 0),
    low = collide(1, 0, -8, 0, true);
  assert.ok(high.axis.x < -0.6);
  assert.ok(low.axis.z > 0.6);
  assert.ok(low.axis.dot(high.axis) < 0.5);
  assert.ok(low.d.fall.grip.equals(low.c.fall.hip));
});
test("a trailing wrap carries farther than a head-on stop and sliding adds no yards", () => {
  const front = collide(0, 1, 0, -8),
    rear = collide(0, -1, 0, 9);
  assert.ok(rear.sim.spot > front.sim.spot + 0.5);
  const spot = rear.sim.spot;
  rear.sim.sample(1.5);
  assert.ok(rear.c.z > spot);
  assert.equal(rear.sim.spot, spot);
});
test("an airborne catch and gang hit settle above ground and reset on skip", () => {
  const g = new Match(undefined, () => 0.99);
  g.action(" ");
  const c = g.carrier,
    [d, h] = g.def;
  Object.assign(c, { elevation: 0.35, verticalSpeed: -0.5 });
  Object.assign(d, { x: 0.85, z: c.z, vx: -4 });
  Object.assign(h, { x: -1.35, z: c.z, vx: 7 });
  g.step(1 / 90);
  assert.equal(g.spot, 0);
  assert.equal(g.tacklers.length, 2);
  for (let i = 0; i < 135; i++) {
    g.step(1 / 90);
    for (const p of [c, d, h]) {
      const f = p.fall;
      for (const v of [f.hip, f.left, f.right, ...f.feet]) {
        assert.ok(v.y > 0 && Math.abs(v.x) <= EDGE && Number.isFinite(v.z));
      }
    }
  }
  g.action(" ");
  assert.ok(g.all.every((p) => !p.fall));
});
