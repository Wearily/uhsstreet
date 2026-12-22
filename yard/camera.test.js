import test from "node:test";
import assert from "node:assert/strict";
import { PerspectiveCamera, Vector3 } from "three";
import { Match, ballAt } from "./match.js";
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

test("a lob stays on screen all the way through a dropped pass", () => {
  const g = new Match(undefined, () => 0.99);
  const cam = shot(g, true, 4 / 3);
  g.action(" ");
  g.off[1].hands = 0;
  for (const d of g.def) d.z = 58; // Isolate the drop from late coverage.
  for (let i = 0; i < 160; i++) g.step(1 / 90);
  g.action("1", true);
  for (let i = 0; i < 240; i++) {
    g.step(1 / 90);
    const p = g.flight ? ballAt(g.flight) : g.loose;
    assert.ok(p);
    trackPlay(cam, g, p.x, p.z, true, 1 / 90);
    const point = new Vector3(p.x, p.y, p.z).project(cam);
    assert.ok(Math.abs(point.x) < 0.9 && Math.abs(point.y) < 0.9);
  }
  assert.equal(g.note, "Incomplete");
});
test("a switched defender and the runner both stay visible in pursuit", () => {
  const g = new Match();
  g.attack = 1;
  g.setup();
  g.phase = "live";
  g.passed = true;
  const cam = new PerspectiveCamera(44, 4 / 3, 0.05, 700);
  g.carrier.x = 12;
  g.carrier.z = 25;
  g.user.x = -11;
  g.user.z = 32;
  for (let i = 0; i < 90; i++) {
    trackPlay(cam, g, 12, 25, true, 1 / 90);
    for (const p of [g.user, g.carrier]) {
      const v = new Vector3(p.x, 1, p.z).project(cam);
      assert.ok(Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.95);
    }
  }
});
test("contact transitions without teleporting and pausing holds the view", () => {
  const g = new Match();
  g.phase = "live";
  g.crossed = true;
  g.carrier.z = 15;
  const cam = shot(g, true);
  const eye = cam.position.clone();
  g.tackler = g.def[3];
  g.tackler.x = 0.5;
  g.tackler.z = 15;
  g.end("Tackled", 15);
  trackPlay(cam, g, 0, 15, true, 1 / 60);
  assert.ok(eye.distanceTo(cam.position) < 1.6);
  const matrix = cam.matrixWorld.clone();
  trackPlay(cam, g, 0, 15, true, 0);
  assert.ok(matrix.equals(cam.matrixWorld));
});

test("the camera follows the interceptor through the turnover", () => {
  const g = new Match();
  g.phase = "live";
  g.passed = true;
  const defender = g.def[1];
  defender.x = -15;
  defender.z = 30;
  const cam = shot(g, true);
  cam.position.set(-12, 6, 16);
  cam.lookAt(-15, 1, 30);
  g.carrier = defender;
  g.end("Picked off", 30, true);
  for (let i = 0; i < 120; i++) {
    g.step(1 / 60);
    trackPlay(cam, g, defender.x, defender.z, true, 1 / 60);
    const v = new Vector3(-15, 1, 30).project(cam);
    if (i > 12) assert.ok(Math.abs(v.x) < 0.55 && Math.abs(v.y) < 0.55);
  }
  assert.ok(cam.position.distanceTo(new Vector3(-15, 1, 30)) < 6);
  assert.ok(Math.abs(cam.position.x) < 17);
});

test("catch into contact keeps the same sightline without an instant zoom", () => {
  for (const side of [0, 1])
    for (const close of [false, true]) {
      const g = new Match();
      g.attack = side;
      g.setup();
      g.action(" ");
      g.handoff = false;
      const cam = shot(g, close);
      g.action("1");
      if (side) g.pass(1);
      const f = g.flight;
      for (let i = 1; i <= 40; i++) {
        f.age = (f.duration * i) / 40;
        const p = ballAt(f);
        trackPlay(cam, g, p.x, p.z, close, f.duration / 40);
      }
      g.flight = null;
      const r = (g.carrier = f.target);
      r.x = f.tx;
      r.z = f.tz;
      r.secure = 0.31;
      g.user = side ? g.def[1] : r;
      trackPlay(cam, g, r.x, r.z, close, 1 / 60);
      const d = (g.tackler = g.def[1]);
      d.x = r.x + 0.55;
      d.z = r.z + 0.2;
      const pos = cam.position.clone(),
        ahead = cam.getWorldDirection(new Vector3());
      g.end("Tackled", r.z);
      for (let i = 0; i < 75; i++) {
        g.step(1 / 60);
        trackPlay(cam, g, r.x, r.z, close, 1 / 60);
        if (!i) assert.ok(cam.position.distanceTo(pos) < 0.05);
        const next = cam.getWorldDirection(new Vector3());
        assert.ok(next.angleTo(ahead) < 0.035);
        ahead.copy(next);
        assert.ok((cam.position.z - r.z) * (side ? 1 : -1) > 0);
      }
    }
});

test("a pick carries the live pass sightline into the close-up in either direction", () => {
  for (const team of [0, 1]) {
    const g = new Match();
    g.attack = team;
    g.setup();
    g.action(" ");
    g.handoff = g.pitch = false;
    g.pass(1);
    const cam = shot(g, true);
    const f = g.flight;
    for (let i = 1; i <= 60; i++) {
      f.age = (f.duration * i) / 60;
      const b = ballAt(f);
      trackPlay(cam, g, b.x, b.z, true, f.duration / 60);
    }
    const d = g.def[1],
      b = ballAt(f);
    d.x = b.x;
    d.z = b.z;
    g.flight = null;
    g.carrier = d;
    g.end("Picked off", d.z, true);
    const start = cam.position.clone();
    const direction = () =>
      new Vector3(cam.position.x - d.x, 0, cam.position.z - d.z).normalize();
    const axis = direction();
    for (let i = 0; i < 90; i++) {
      g.step(1 / 60);
      trackPlay(cam, g, d.x, d.z, true, 1 / 60);
      if (i === 0) assert.ok(cam.position.distanceTo(start) < 0.01);
      assert.ok(axis.dot(direction()) > 0.99);
    }
  }
});
