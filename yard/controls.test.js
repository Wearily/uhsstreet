import test from "node:test";
import assert from "node:assert/strict";
import { gameKey } from "./controls.js";
import { Match, ballAt } from "./match.js";
test("Shift plus a target number throws a higher, slower pass to the selected player", () => {
  for (const [i, key] of [..."!@#$"].entries()) {
    const flight = (shift) => {
      const g = new Match(undefined, () => 0.5);
      if (i === 3) g.action("4");
      g.action(" ");
      g.action(
        gameKey({ code: "Digit" + (i + 1), key: shift ? key : String(i + 1) }),
        shift,
      );
      assert.equal(g.flight.target, g.off[i + 1]);
      assert.equal(g.flight.lob, shift);
      return g.flight;
    };
    const normal = flight(false),
      lob = flight(true);
    const mid = (f) => ballAt({ ...f, age: (f.duration + 0.11) / 2 }).y;
    assert.ok(lob.duration > normal.duration);
    assert.ok(mid(lob) > mid(normal) + 0.65);
  }
});
import { wantsLob } from "./controls.js";
test("Shift can arrive as a symbol, a held key, a modifier or the V fallback", () => {
  for (const [key, slot] of Object.entries({
    "!": "1",
    "@": "2",
    '"': "2",
    "£": "3",
    "#": "3",
    $: "4",
  })) {
    assert.equal(gameKey({ key }), slot);
    assert.ok(wantsLob({ key }, false, false));
  }
  assert.ok(wantsLob({ key: "2" }, true, false));
  assert.ok(wantsLob({ key: "2", shiftKey: true }, false, false));
  assert.ok(wantsLob({ key: "2" }, false, true));
  assert.ok(!wantsLob({ key: "2" }, false, false));
});
