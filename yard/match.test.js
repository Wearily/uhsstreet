import test from "node:test";
import assert from "node:assert/strict";
import { Match, lineup, players } from "./match.js";

test("all 15 players are selectable with their original ratings", () => {
  assert.deepEqual(
    [...lineup].sort((a, b) => a - b),
    players.map((_, i) => i),
  );
  assert.equal(players.length, 15);
  for (const p of players) {
    assert.equal(Object.keys(p).length, 22);
    assert.ok(
      Object.values(p)
        .slice(7)
        .every((n) => n >= 0 && n <= 6),
    );
  }
  assert.equal(players[14].weight, 175);
  assert.equal(players[10].hands, 0);
});
test("a first down resets the count and a fourth down stop flips the field", () => {
  const g = new Match();
  g.down = 3;
  g.end("Tackled", 16);
  assert.deepEqual([g.down, g.spot, g.marker], [1, 16, 26]);
  g.setup();
  g.down = 4;
  g.end("Incomplete");
  assert.deepEqual([g.attack, g.spot, g.marker], [1, 24, 34]);
  g.setup();
  assert.equal(g.user.team, 0);
  assert.equal(g.carrier.team, 1);
});
test("crossing the line permanently closes the pass window", () => {
  const g = new Match();
  g.action(" ");
  g.carrier.z = 6;
  g.step(1 / 90);
  g.carrier.z = 4;
  g.action("1");
  assert.equal(g.flight, null);
});
test("contact near the goal line leaves a playable snap, safeties and touchdowns award the correct team", () => {
  const g = new Match();
  g.end("Sack", 0.1);
  g.setup();
  assert.ok(g.carrier.z > 0);
  g.end("", 0);
  g.setup();
  assert.equal(g.attack, 1);
  assert.deepEqual(g.score, [0, 2]);
  g.end("", 40);
  assert.deepEqual(g.score, [0, 9]);
  assert.equal(g.attack, 0);
});
test("wall cut redirects momentum and consumes energy", () => {
  const g = new Match();
  g.action(" ");
  g.user.x = 9.5;
  g.action(" ");
  assert.ok(g.user.wall && g.user.vx < 0 && g.user.energy < 1);
});
test("seeded matches finish with legal scores, coordinates and possession", () => {
  let seed = 3189;
  for (let n = 0; n < 16; n++) {
    const g = new Match(
      lineup,
      () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    );
    for (let i = 0; i < 160 && g.phase !== "over"; i++) {
      if (g.phase === "dead") g.action(" ");
      g.action(String((i % 3) + 1));
      g.action(" ");
      for (let j = 0; j < 1600 && g.phase === "live"; j++) {
        if (j === 115 && !g.attack && i % 4 !== 0)
          g.action(String(1 + (i % 3)));
        g.step(1 / 90, 0, g.attack ? 0 : i % 4 === 0 || g.passed ? 1 : 0, true);
        if (j % 30 === 0) {
          assert.ok(
            g.all.every((p) => Math.abs(p.x) <= 10 && Number.isFinite(p.z)),
          );
          assert.equal(g.user.team, 0);
        }
      }
      assert.notEqual(g.phase, "live");
      assert.ok(g.down >= 1 && g.down <= 4);
    }
    assert.equal(g.phase, "over");
    assert.ok(Math.max(...g.score) >= 21);
  }
});
