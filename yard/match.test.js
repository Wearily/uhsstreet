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
  const g = new Match(lineup, Math.random, false);
  g.down = 3;
  g.end("Tackled", 16);
  assert.deepEqual([g.down, g.spot, g.marker], [1, 16, 26]);
  g.setup();
  g.down = 4;
  g.end("Incomplete");
  assert.deepEqual([g.attack, g.spot, g.marker], [1, 44, 54]);
  g.setup();
  assert.equal(g.user.team, 0);
  assert.equal(g.carrier.team, 1);
});
test("crossing the line permanently closes the pass window", () => {
  const g = new Match(lineup, Math.random, false);
  g.action(" ");
  g.carrier.z = 6;
  g.step(1 / 90);
  g.carrier.z = 4;
  g.action("1");
  assert.equal(g.flight, null);
});
test("contact near the goal line leaves a playable snap, safeties and touchdowns award the correct team", () => {
  const g = new Match(lineup, Math.random, false);
  g.end("Sack", 0.1);
  g.setup();
  assert.ok(g.carrier.z > 0);
  g.end("", 0);
  g.setup();
  assert.equal(g.attack, 1);
  assert.deepEqual(g.score, [0, 2]);
  g.end("", 60);
  assert.deepEqual(g.score, [0, 9]);
  assert.equal(g.attack, 0);
});
test("wall cut redirects momentum and consumes energy", () => {
  const g = new Match();
  g.action(" ");
  g.user.x = 16.5;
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
            g.all.every((p) => Math.abs(p.x) <= 17 && Number.isFinite(p.z)),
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

test("equal skill, lighter runner plants and accelerates sooner", () => {
  const sample = (weight) => {
    const g = new Match();
    g.user.weight = weight;
    g.action(" ");
    for (let i = 0; i < 10; i++) g.step(1 / 90, 0, 1);
    const start = g.user.vz;
    g.user.vz = 6;
    for (let i = 0; i < 10; i++) g.step(1 / 90, 1, 0);
    return [start, g.user.vx];
  };
  const light = sample(130),
    heavy = sample(175);
  assert.ok(light[0] > heavy[0] && light[1] > heavy[1]);
});
test("longer reach can complete the same off-target throw", () => {
  const sample = (height) => {
    const g = new Match(lineup, () => 0.5);
    g.action(" ");
    g.action("1");
    const r = g.flight.target;
    r.height = height;
    g.flight.tx = r.x + 1.8;
    g.flight.tz = r.z;
    g.flight.age = g.flight.duration;
    g.step(1 / 90);
    return g.carrier === r;
  };
  assert.equal(sample(65), false);
  assert.equal(sample(73), true);
});
test("a moving heavier ball carrier carries more momentum through a tackle", () => {
  const slide = (weight) => {
    const g = new Match(lineup, () => 0.99);
    g.action(" ");
    g.user.weight = weight;
    g.user.vz = 6;
    const d = g.def[4];
    d.z = g.user.z + 0.9;
    d.vz = -3;
    g.step(1 / 90, 0, 1);
    assert.equal(g.phase, "dead");
    return g.carrier.slideZ;
  };
  assert.ok(slide(175) > slide(130));
});

import { stars, overall } from "./ratings.js";
test("five standard stars, plus a separate sixth star and unrounded bonuses", () => {
  for (let n = 0; n <= 6; n++) {
    const row = stars(n);
    assert.equal(row.split("★").length - 1, n);
    assert.equal(row.split("☆").length - 1, Math.max(0, 5 - n));
    assert.equal(row.includes("<em>★</em>"), n === 6);
  }
  assert.match(overall(5.1), /5.1<span class="bonus">/);
});
test("five-star accuracy removes scatter and six adds lead for a moving target", () => {
  function pass(accuracy, random) {
    const g = new Match(lineup, () => random);
    g.carrier.accuracy = accuracy;
    g.off[1].vz = 5;
    g.action(" ");
    g.action("1");
    return g.flight.tz;
  }
  assert.equal(pass(5, 0), pass(5, 1));
  assert.ok(pass(6, 0) > pass(5, 0));
  assert.ok(pass(4, 0) < pass(4, 1));
});

test("house drives start at zero, sacks cannot score and yardage never resets downs", () => {
  const g = new Match();
  assert.equal(g.spot, 0);
  g.end("Sack", -3);
  assert.deepEqual([g.spot, g.down, ...g.score], [0, 2, 0, 0]);
  g.setup();
  g.end("Tackled", 25);
  assert.deepEqual([g.spot, g.down, g.marker], [25, 3, 60]);
  g.setup();
  g.end("Tackled", 42);
  g.setup();
  g.end("Tackled", 58);
  assert.deepEqual([g.attack, g.spot, g.down], [1, 2, 1]);
  g.setup();
  g.end("", 60);
  assert.deepEqual([g.attack, g.spot, g.down, ...g.score], [0, 0, 1, 0, 7]);
});

test("a keeper is charged at snap only once per possession", () => {
  const g = new Match();
  g.action("r");
  g.action("1");
  assert.ok(!g.keeper && !g.runUsed);
  g.action("r");
  g.action(" ");
  g.action("1");
  assert.ok(!g.flight && g.runUsed);
  g.end("Tackled", 9);
  g.setup();
  g.action("r");
  assert.ok(!g.keeper);
  g.end("Picked off", 9, true);
  g.setup();
  assert.ok(!g.runUsed);
});
test("a delayed blitz opens the line without using a keeper", () => {
  const g = new Match(lineup, () => 0.95);
  g.action(" ");
  for (let i = 0; i < 80; i++) g.step(1 / 90, 0, 1);
  assert.equal(g.carrier.z, 0);
  assert.ok(!g.crossed);
  g.startBlitz();
  g.step(1 / 90, 0, 1);
  assert.ok(g.crossed && !g.runUsed);
  g.action("2");
  assert.ok(!g.flight);
});
test("defense can call a rush mid-play or cross the line itself", () => {
  for (const manual of [true, false]) {
    const g = new Match(lineup, () => 0.9);
    g.attack = 1;
    g.setup();
    g.action(" ");
    g.step(1 / 90);
    assert.ok(!g.blitz);
    if (manual) g.user.z = -0.1;
    else g.action("b");
    g.step(1 / 90);
    assert.ok(g.blitz);
  }
});
test("protection buys time against the same rush; releasing makes the center eligible", () => {
  function sack(release) {
    const g = new Match(lineup, () => 0.1);
    if (release) g.action("4");
    g.action(" ");
    if (!release) {
      g.action("4");
      assert.ok(!g.flight);
    }
    for (let i = 0; i < 500 && g.phase === "live"; i++) g.step(1 / 90);
    assert.equal(g.note, "Sack");
    return g.time;
  }
  assert.ok(sack(false) > sack(true) + 1);
});
test("both throws lead receivers through the cut and preserve momentum", () => {
  for (const slot of [1, 2, 3, 4]) {
    function throwPass(lob) {
      const g = new Match(lineup, () => 0.5);
      for (const d of g.def) d.z = 42; // Isolate receiver timing from coverage.
      g.action("4");
      g.action(" ");
      for (let i = 0; i < 45; i++) g.step(1 / 90);
      g.action(String(slot), lob);
      const f = g.flight;
      while (g.flight) g.step(1 / 90);
      assert.equal(g.carrier.slot, slot);
      assert.ok(Math.hypot(g.carrier.vx, g.carrier.vz) > 3);
      return f.duration;
    }
    assert.ok(throwPass(true) > throwPass(false));
  }
});

test("a deep defensive front can still blitz late", () => {
  const g = new Match(lineup, () => 0.95);
  g.attack = 1;
  g.setup();
  g.action("4");
  g.action(" ");
  for (let i = 0; i < 40; i++) g.step(1 / 90);
  assert.equal(g.def[4].z, 5);
  g.action("b");
  g.step(1 / 90);
  assert.ok(g.def[4].vz < 0);
});
test("an unprotected CPU quarterback reads pressure and throws hot", () => {
  const g = new Match(lineup, () => 0.25);
  g.attack = 1;
  g.setup();
  g.action("2");
  g.action(" ");
  assert.ok(g.release && g.blitz);
  for (let i = 0; i < 65 && !g.flight; i++) g.step(1 / 90);
  assert.ok(g.flight);
});
