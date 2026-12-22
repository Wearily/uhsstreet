import test from "node:test";
import assert from "node:assert/strict";
import { Match } from "./match.js";
import { adjustments } from "./playbook.js";

test("hot routes change only the selected receiver and survive the snap", () => {
  const g = new Match();
  g.action("3");
  const other = g.path(g.off[2]);
  g.action("h");
  g.action("1");
  g.action("4");
  assert.equal(g.call, 2);
  assert.deepEqual(g.path(g.off[2]), other);
  assert.deepEqual(g.path(g.off[1]), [[-12, 37]]);
  g.action(" ");
  assert.ok(!g.editRoutes);
  assert.ok(g.targets().includes(g.off[4]));
  assert.deepEqual(g.path(g.off[4]), [[0, 37]]);
  g.action("4", true);
  assert.ok(g.flight?.lob);
  g.setup();
  assert.ok(!g.release && !g.routes.some(Boolean));
});
test("cycle back to protection and keep ordinary run controls", () => {
  const g = new Match();
  g.action("h");
  for (let i = 0; i < adjustments.length; i++) g.action("4");
  assert.ok(!g.release);
  g.action("3");
  g.action("r");
  assert.ok(g.exchange && !g.editRoutes && !g.routes.some(Boolean));
  g.action("h");
  assert.ok(!g.editRoutes);
});
test("fourth down shows actual progress and both tacklers before possession flips", () => {
  const g = new Match();
  g.down = 4;
  g.spot = 20;
  g.tacklers = g.def.slice(0, 2);
  g.end("Gang tackle", 24);
  assert.equal(g.spot, 0);
  assert.equal(
    g.result,
    "+4 yd · Stop by " + g.def[0].name + " & " + g.def[1].name,
  );
});
