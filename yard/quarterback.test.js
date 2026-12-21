import test from "node:test";
import assert from "node:assert/strict";
import { Match } from "./match.js";
import { readField } from "./quarterback.js";
function snap(down, left, roll = 0.1, house = true) {
  const g = new Match(undefined, () => roll, house);
  g.attack = 1;
  g.down = down;
  g.spot = g.marker - left;
  g.setup();
  g.action(" ");
  return g;
}
test("fourth down protects a scoring route over an uncovered checkdown", () => {
  const g = snap(4, 25);
  g.time = 2;
  const [wide, , back] = g.targets();
  for (const d of g.def) Object.assign(d, { x: 0, z: 60 });
  g.trajectory = (p) => ({
    duration: 0.7,
    aim:
      p === wide
        ? { x: 0, z: 61 }
        : p === back
          ? { x: 12, z: 42 }
          : { x: 1, z: 39 },
  });
  assert.equal(readField(g, false), wide);
  g.down = 1;
  assert.equal(readField(g, false), back);
});
test("fourth and long waits for a viable throw unless rushed", () => {
  const g = snap(4, 32);
  g.time = 2;
  assert.equal(readField(g, false), null);
  assert.ok(readField(g, true));
});
test("both sides can be the deep option on fourth and long", () => {
  const slots = new Set();
  for (const roll of [0.04, 0.18, 0.38, 0.55, 0.8]) {
    const g = snap(4, 30, roll);
    assert.equal(g.handoff, false);
    for (let i = 0; i < 1000 && !g.flight && g.phase === "live"; i++)
      g.step(1 / 90);
    assert.ok(g.flight && g.flight.tz >= 59, "target the goal line");
    slots.add(g.flight.target.slot);
  }
  assert.ok(slots.has(1) && slots.has(2));
});
test("the short-yardage run and Classic first-down option remain available", () => {
  assert.ok(snap(4, 3, 0.1).handoff);
  const g = snap(4, 8, 0.6, false);
  for (let i = 0; i < 500 && !g.flight; i++) g.step(1 / 90);
  assert.ok(g.flight.tz >= g.marker - 1 && g.flight.tz < 30);
});
