import test from "node:test";
import assert from "node:assert/strict";
import { players } from "./match.js";
import { portraits } from "./portraits.js";
test("each roster name selects a unique face with ordered features inside its tile", () => {
  const tiles = new Set();
  for (const { name } of players) {
    const { tile, landmarks } = portraits[name];
    assert.ok(tile >= 0 && tile < 15 && !tiles.has(tile));
    tiles.add(tile);
    const [x, y, span, nose, mouth, chin] = landmarks;
    assert.ok(
      x - span > 0 &&
        x + span < 512 &&
        y < nose &&
        nose < mouth &&
        mouth < chin &&
        chin < 512,
    );
  }
});
