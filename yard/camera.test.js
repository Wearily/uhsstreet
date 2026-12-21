import test from "node:test";
import assert from "node:assert/strict";
import { PerspectiveCamera, Vector3 } from "three";
import { Match } from "./match.js";
import { trackPlay } from "./camera.js";

function shot(g, close, aspect = 16 / 9) {
  const camera = new PerspectiveCamera(44, aspect, 0.05, 700);
  const { x, z } = g.carrier;
  for (let i = 0; i < 90; i++) trackPlay(camera, g, x, z, close, 1 / 60);
  return camera;
}
test("the pre-snap frame includes both wide receivers from both directions", () => {
  const g = new Match();
  for (let team of [0, 1]) {
    g.attack = team;
    g.setup();
    for (let aspect of [4 / 3, 16 / 9, 16 / 10]) {
      const camera = shot(g, true, aspect);
      for (const p of g.off) {
        const v = new Vector3(p.x, 1, p.z).project(camera);
        assert.ok(Math.abs(v.x) < 0.99 && Math.abs(v.y) < 0.96 && v.z < 1);
      }
    }
  }
});
test("close tracking waits for the pass to arrive", () => {
  const g = new Match();
  g.action(" ");
  g.action("1");
  assert.deepEqual(shot(g, true).position, shot(g, false).position);
  g.flight = null;
  g.carrier = g.off[1];
  assert.ok(shot(g, true).position.y < shot(g, false).position.y);
});

test("a sideline tackle keeps the camera inside the field with a clear view", () => {
  const g = new Match();
  g.carrier.x = 16;
  g.carrier.z = 35;
  g.tackler = g.def[4];
  g.tackler.x = 16;
  g.tackler.z = 36;
  const blocker = g.off[4];
  blocker.x = 13;
  blocker.z = 35.5;
  g.end("Tackled", 35);
  const camera = shot(g, true);
  assert.ok(Math.abs(camera.position.x) < 17);
  const projected = (p) => new Vector3(p.x, 0.72, p.z).project(camera);
  assert.ok(Math.abs(projected(blocker).x) > 0.3);
  assert.ok(
    Math.abs(projected(g.carrier).x) < 0.3 &&
      Math.abs(projected(g.tackler).x) < 0.3,
  );
});
