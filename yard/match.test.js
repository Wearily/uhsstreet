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
  assert.deepEqual([g.attack, g.spot, g.down], [1, 0, 1]);
  g.setup();
  g.end("", 60);
  assert.deepEqual([g.attack, g.spot, g.down, ...g.score], [0, 0, 1, 0, 7]);
});

test("a handoff is charged at snap only once per possession", () => {
  const g = new Match();
  g.action("r");
  g.action("1");
  assert.ok(!g.handoff && !g.runUsed);
  g.action("r");
  g.action(" ");
  g.action("1");
  assert.ok(!g.flight && g.runUsed);
  g.end("Tackled", 9);
  g.setup();
  g.action("r");
  assert.ok(!g.handoff);
  g.end("Picked off", 9, true);
  g.setup();
  assert.ok(!g.runUsed);
});
test("a delayed blitz opens the line without using a handoff", () => {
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
  g.deepRead = false;
  Object.assign(g.def[4], { speed: 5, accel: 5 });
  for (let i = 0; i < 65; i++) g.step(1 / 90);
  assert.ok(g.flight?.age > 0.11, "the quick throw cleared the rush");
});

for (const key of ["r", "l"]) {
  test(key + " transfers to the back and allows one forward throw", () => {
    const g = new Match(lineup, () => 0.5);
    g.action(key);
    g.action(" ");
    for (let i = 0; i < 90 && g.carrier.slot === 0; i++) {
      g.step(1 / 90, 0, 1, true);
      assert.ok(g.off[0].z <= g.spot);
    }
    assert.equal(g.carrier, g.off[3]);
    assert.equal(g.user, g.carrier);
    assert.ok(!g.passed && g.runUsed);
    g.action("1");
    assert.equal(g.flight.target, g.off[1]);
    assert.ok(g.passed);
    while (g.flight) g.step(1 / 90);
    g.action("2");
    assert.ok(!g.flight);
  });
}
test("the back cannot throw after crossing and retreating", () => {
  const g = new Match(lineup, () => 0.5);
  g.action("r");
  g.action(" ");
  for (let i = 0; i < 55; i++) g.step(1 / 90);
  g.carrier.z = 1;
  g.step(1 / 90);
  g.carrier.z = -1;
  g.action("1");
  assert.ok(g.crossed && !g.flight);
});

import { assignment, readBall, contest } from "./coverage.js";
test("a corner reacts only after recognition and within closing range", () => {
  const g = new Match();
  g.action(" ");
  g.action("1");
  const f = g.flight,
    d = g.def[1];
  d.x = f.tx;
  d.z = f.tz;
  assert.equal(readBall(d, f), false);
  f.age = f.duration - 0.01;
  assert.ok(readBall(d, f));
  d.x += 8;
  assert.equal(readBall(d, f), false);
});
test("a receiver can shield the catch point from a trailing corner", () => {
  const g = new Match(),
    r = g.off[1],
    d = g.def[1];
  const f = { x: 0, z: 0, tx: 0, tz: 12, age: 0.8, challenged: new Set() };
  r.x = d.x = 0;
  r.z = 12;
  d.z = 12.45;
  assert.equal(contest(d, r, f).pick, 0);
  d.z = 11.55;
  assert.ok(contest(d, r, f).pick > 0);
  d.stun = 1;
  assert.equal(contest(d, r, f).pressure, 0);
});
test("zone carries a receiver through a seam and help shades repeated targets", () => {
  const g = new Match();
  g.action(" ");
  g.cover = 0.05;
  const a = g.off[1],
    d = g.def[1];
  a.x = -10;
  a.z = 9;
  assert.ok(assignment(g, d)[1] > 9);
  a.x = 2;
  assert.equal(assignment(g, d)[1], 6);
  g.history[2] = 2;
  assert.ok(assignment(g, g.def[0])[0] > 0);
});
test("all nine passing patterns and four run lanes are reachable", () => {
  const g = new Match(),
    patterns = new Set();
  for (let i = 0; i < 3; i++) {
    for (const k of ["1", "2", "3"]) {
      g.action(k);
      patterns.add(JSON.stringify(g.targets().map((p) => g.path(p))));
    }
    g.action("p");
  }
  assert.equal(patterns.size, 9);
  for (let i = 0; i < 4; i++) {
    g.action("r");
    assert.equal(g.runType, i);
  }
});
test("a finished route converts to new cuts while the pocket holds", () => {
  const g = new Match(lineup, () => 0.95);
  g.action(" ");
  const r = g.off[3];
  let cuts = new Set();
  for (let i = 0; i < 600; i++) {
    g.step(1 / 90);
    if (r.cut) cuts.add(r.cut);
  }
  assert.ok(cuts.size > 1);
  assert.equal(g.phase, "live");
});
test("closing helpers contribute to one mass-weighted gang tackle", () => {
  const g = new Match(lineup, () => 0.99);
  g.action(" ");
  const c = g.carrier,
    [d, h] = g.def;
  Object.assign(d, { x: 0.85, z: c.z, vx: -4 });
  Object.assign(h, { x: -1.35, z: c.z, vx: 7 });
  g.step(1 / 90);
  assert.equal(g.note, "Gang tackle");
  assert.equal(g.tacklers.length, 2);
  assert.ok(g.tacklers.includes(h));
  assert.equal(h.slideX, c.slideX);
  assert.equal(h.slideZ, c.slideZ);
  g.setup();
  assert.equal(g.tacklers.length, 0);
});

test("unsteered handoffs follow three distinct designed lanes", () => {
  const xs = [];
  for (let n = 1; n <= 3; n++) {
    const g = new Match(lineup, () => 0.55);
    for (let i = 0; i < n; i++) g.action("r");
    g.action(" ");
    for (let i = 0; i < 180 && !g.crossed && g.phase === "live"; i++)
      g.step(1 / 90);
    assert.ok(g.crossed);
    assert.ok(!g.note.includes("Pass open"));
    xs.push(g.carrier.x);
  }
  assert.ok(Math.abs(xs[0]) < 2 && xs[1] < -3 && xs[2] > 5);
});
test("a called pitch is caught behind the release point", () => {
  const g = new Match(lineup, () => 0.5);
  g.action("l");
  g.action(" ");
  const release = g.carrier.z;
  for (let i = 0; i < 120 && g.carrier.slot === 0; i++) g.step(1 / 90);
  assert.ok(g.carrier.z < release);
  assert.equal(g.carrier.slot, 3);
});

test("a timed catch extends reach while early tapping keeps automatic catching", () => {
  function sample(early, timed, offset) {
    const g = new Match(lineup, () => 0.5);
    g.action(" ");
    g.action("2", true);
    const f = g.flight,
      r = f.target;
    r.height = 70;
    for (const d of g.def) d.z = 50;
    if (early) g.action(" ");
    f.tx = r.x + offset;
    f.tz = r.z;
    f.age = f.duration - 0.005;
    if (timed) g.action(" ");
    g.step(1 / 90);
    return g.carrier === r;
  }
  assert.ok(sample(true, true, 0.45));
  assert.ok(!sample(true, true, 1.97));
  assert.ok(!sample(false, false, 1.97));
  assert.ok(sample(false, true, 1.97));
  assert.ok(!sample(false, true, 2.3));
});
test("swats are local and cannot turn into a dive during flight", () => {
  function attempt(offset) {
    const g = new Match(lineup, () => 0.48);
    g.attack = 1;
    g.setup();
    g.action(" ");
    g.pass(1);
    const f = g.flight,
      d = g.user;
    for (const a of g.def) a.z = 50;
    f.age = f.duration - 0.004;
    f.tx = f.target.x;
    f.tz = f.target.z;
    d.x = f.tx + offset;
    d.z = f.tz;
    g.action(" ");
    assert.equal(d.move, 0);
    g.step(1 / 90);
    return g.note;
  }
  assert.equal(attempt(0.38), "Swatted");
  assert.notEqual(attempt(3), "Swatted");
});
test("lob receivers jump, secure the catch and land without stopping", () => {
  const g = new Match(lineup, () => 0.5);
  g.action(" ");
  g.action("1", true);
  const r = g.flight.target;
  for (const d of g.def) d.z = 50;
  while (g.flight) g.step(1 / 90);
  assert.equal(g.carrier, r);
  assert.ok(r.elevation > 0.3 && r.secure > 0);
  assert.ok(Math.hypot(r.vx, r.vz) > 2);
  for (let i = 0; i < 45; i++) g.step(1 / 90, 0, 1);
  assert.equal(r.elevation, 0);
  assert.equal(r.secure, 0);
});

import { readLane, evade } from "./running.js";
test("runner reads the approaching defender and respects the wall", () => {
  const g = new Match(),
    r = g.carrier,
    d = g.def[1];
  r.z = 8;
  d.z = 11;
  d.x = -1;
  assert.ok(readLane(r, [d], 17, 60) > 0);
  d.x = 1;
  assert.ok(readLane(r, [d], 17, 60) < 0);
  d.stun = 1;
  assert.equal(readLane(r, [d], 17, 60), 0);
  d.stun = 0;
  r.x = 16;
  d.x = 15;
  assert.ok(readLane(r, [d], 17, 60) <= 0);
});
test("ball carriers on both teams spend stamina on the same move", () => {
  const g = new Match();
  g.action(" ");
  g.action("q");
  const cpu = g.def[1];
  evade(cpu, true, 1, 17, 1);
  assert.equal(g.user.cool, cpu.cool);
  assert.equal(g.user.energy, cpu.energy);
  assert.equal(g.user.move, cpu.move);
});
test("a missed dive needs recovery before another tackle", () => {
  const g = new Match(lineup, () => 0.97);
  g.attack = 1;
  g.setup();
  g.action(" ");
  const d = g.user;
  d.x = 11;
  d.z = 9;
  g.action(" ");
  for (let j = 0; j < 38; j++) g.step(1 / 90);
  assert.ok(d.recovery > 0 && d.move === 0);
  d.x = g.carrier.x;
  d.z = g.carrier.z + 0.65;
  d.vx = d.vz = 0;
  g.step(1 / 90);
  assert.equal(g.phase, "live");
});

test("a free rusher can interrupt the CPU throw before the ball leaves the hand", () => {
  const g = new Match(lineup, () => 0.25);
  g.attack = 1;
  g.setup();
  g.action("2");
  g.action(" ");
  g.deepRead = true;
  Object.assign(g.def[4], { speed: 5, accel: 5 });
  while (!g.flight && g.phase === "live") g.step(1 / 90);
  assert.ok(g.flight, "the QB began his throw");
  for (let i = 0; i < 100 && g.phase === "live"; i++) g.step(1 / 90);
  assert.equal(g.note, "Sack");
  assert.equal(g.flight, null);
  assert.equal(g.spot, 0);
});
test("a turnover on downs starts at zero while a pick retains its spot", () => {
  const g = new Match();
  g.down = 4;
  g.spot = 22;
  g.end("Incomplete");
  assert.equal(g.spot, 0);
  g.setup();
  g.end("Picked off", 36, true);
  assert.equal(g.spot, 24);
});
test("a lob leads a vertical runner farther and meets him downfield", () => {
  for (const lob of [true, false]) {
    const g = new Match(lineup, () => 0.5);
    g.action("2");
    g.action(" ");
    for (const d of g.def) d.z = 52;
    for (let i = 0; i < 90; i++) g.step(1 / 90);
    const r = g.off[1],
      bullet = g.trajectory(r, false);
    g.action("1", lob);
    const f = g.flight;
    if (lob) assert.ok(f.tz > bullet.aim.z + 4);
    while (g.flight) g.step(1 / 90);
    assert.equal(g.carrier, r);
    assert.ok(Math.abs(r.z - f.tz) < 0.6);
  }
});
import { pace } from "./running.js";
test("low speed ratings stay within 16 percent of five stars and six retains its bonus", () => {
  const speed = (speed) => pace({ speed });
  assert.ok(speed(1) >= speed(5) * 0.84 && speed(1) < speed(5));
  assert.equal(speed(5), 7.1);
  assert.ok(speed(6) > 7.6);
});

test("lob prediction stays in reach through breaks and backyard cuts", () => {
  for (let play = 0; play < 9; play++) {
    const g = new Match(lineup, () => 0.5);
    g.page = Math.floor(play / 3);
    g.action(String((play % 3) + 1));
    g.action("4");
    g.action(" ");
    g.blitzAt = Infinity;
    const step = () => {
      for (const d of g.def) d.z = 56;
      g.step(1 / 90);
    };
    for (let tick = 0; tick < 270; tick++) {
      step();
      if (![17, 89, 179, 269].includes(tick)) continue;
      for (let slot = 1; slot <= 4; slot++) {
        const copy = Object.assign(
          Object.create(Match.prototype),
          structuredClone({ ...g, random: null }),
          { random: () => 0.5 },
        );
        copy.action(String(slot), true);
        const f = copy.flight;
        assert.ok(f?.lob);
        while (copy.flight) {
          for (const d of copy.def) d.z = 56;
          copy.step(1 / 90);
        }
        assert.ok(
          Math.hypot(f.tx - f.target.x, f.tz - f.target.z) < 1.5,
          `play ${play}, slot ${slot}, tick ${tick}`,
        );
      }
    }
  }
});

test("an immediate free rush leaves time to release a quick pass", () => {
  const g = new Match(lineup, () => 0.1);
  g.action("4");
  g.action(" ");
  assert.ok(g.blitz && g.release);
  for (let i = 0; i < 55; i++) g.step(1 / 90);
  g.action("1");
  for (let i = 0; i < 12; i++) g.step(1 / 90);
  assert.ok(g.flight?.age > 0.11);
});

test("W and Space commit straight ahead without locking onto an offset quarterback", () => {
  const g = new Match(lineup, () => 0.97);
  g.attack = 1;
  g.setup();
  g.action(" ");
  const d = g.user;
  g.release = true; // Keep the center from redirecting the dive with a block.
  Object.assign(d, { x: 2, z: g.carrier.z + 3 });
  g.action(" ", false, { x: 0, z: -1 });
  assert.equal(d.vx, 0);
  const z = d.z;
  for (let i = 0; i < 38; i++) g.step(1 / 90, -1, 0);
  assert.equal(g.phase, "live");
  assert.ok(d.recovery > 0);
  assert.ok(Math.abs(d.x - 2) < 0.05);
  assert.ok(z - d.z > 0 && z - d.z < 1.25);
});
test("a running dive carries forward momentum and rewards lining up a hit", () => {
  const g = new Match(lineup, () => 0.97);
  g.attack = 1;
  g.setup();
  g.action(" ");
  const d = g.user;
  Object.assign(d, { x: 0, z: g.carrier.z + 2.6, vz: -7 });
  g.action(" ", false, { x: 0, z: -1 });
  for (let i = 0; i < 36 && g.phase === "live"; i++) g.step(1 / 90);
  assert.equal(g.note, "Sack");
  assert.equal(g.tackler, d);
});
