import test from "node:test";
import assert from "node:assert/strict";
import { Match } from "./match.js";
import { assignBlocks } from "./blocking.js";
import { zoneReads } from "./coverage.js";

test("after a catch, teammates split up to seal pursuit and ignore beaten defenders", () => {
  const g = new Match();
  const c = g.off[1];
  Object.assign(c, { x: 0, z: 20, vz: 7 });
  g.def.forEach((d, i) => Object.assign(d, { x: i * 2 - 4, z: 23 }));
  g.def[0].z = 11;
  g.def[2].stun = 1;
  const jobs = assignBlocks(g.off, g.def, c);
  assert.ok(!jobs.has(c));
  const marked = [...jobs.values()].map((job) => job.d.slot);
  assert.deepEqual(marked.sort(), [1, 3, 4]);
});
test("zone hands a crossing receiver to the next defender without abandoning the flat", () => {
  const g = new Match();
  Object.assign(g.off[1], { x: -6, z: 5, vx: 6 });
  Object.assign(g.off[3], { x: -12, z: 4, vx: -4 });
  const reads = zoneReads(g);
  assert.equal(reads.get(g.def[1]), g.off[3]);
  assert.equal(reads.get(g.def[3]), g.off[1]);
  assert.equal(reads.get(g.def[2]), g.off[2]);
});
test("the center and the rusher face each other during contact", () => {
  const g = new Match(undefined, () => 0.12);
  g.action(" ");
  for (let i = 0; i < 60 && g.off[4].contactYaw == null; i++) g.step(1 / 90);
  const a = g.off[4],
    d = g.def[4];
  assert.notEqual(a.contactYaw, null);
  assert.equal(Math.cos(a.contactYaw - d.contactYaw), -1);
});
