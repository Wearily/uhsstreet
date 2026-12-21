import * as T from "three";
import { cloth } from "./surfaces.js";

// Shared neutral atlases get the player's garment color from the mesh.
// Both legs run front to back through the outer seam at one quarter.
function fabric(long) {
  const cv = document.createElement("canvas");
  cv.width = 512;
  cv.height = 768;
  const c = cv.getContext("2d");
  c.fillStyle = "#aaaeb3";
  c.fillRect(0, 0, 512, 768);
  c.globalCompositeOperation = "overlay";
  c.globalAlpha = long ? 0.56 : 0.18;
  c.drawImage(cloth, 0, 0, 512, 768);
  c.globalCompositeOperation = "source-over";
  c.globalAlpha = 1;
  function fade(x, y, w, h, tint) {
    c.save();
    c.translate(x, y);
    c.scale(w, h);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, tint);
    g.addColorStop(1, "transparent");
    c.fillStyle = g;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  }
  function stitch(path) {
    const p = new Path2D(path);
    c.lineJoin = "round";
    for (const [width, color] of [
      [8, "#0d16275e"],
      [4, "#ffffff40"],
      [1.6, "#fff1c8cb"],
    ]) {
      c.lineWidth = width;
      c.strokeStyle = color;
      c.setLineDash(width < 2 ? [4, 3] : []);
      c.stroke(p);
    }
    c.setLineDash([]);
  }
  for (const x of [0, 512]) {
    fade(x, 260, 95, 182, "#f4f5ffac");
    fade(x, 375, 105, 45, "#ffffffe0");
    for (let i = 0; i < 7; i++) {
      const y = 100 + i * 13;
      c.fillStyle = "#1115263b";
      c.beginPath();
      c.moveTo(x + 105, y);
      c.quadraticCurveTo(x + 60, y - 13, x + 8, y + 6);
      c.quadraticCurveTo(x + 70, y - 4, x + 105, y + 9);
      c.fill();
    }
  }
  fade(253, 392, 120, 80, "#0f132991");
  for (const x of [124, 132, 383]) stitch("M" + x + " 0V768");
  for (const y of [748, 757]) stitch("M0 " + y + "H512");
  if (long) {
    stitch("M34 24Q44 98 120 103");
    stitch("M187 83L317 75L312 199L261 224L193 206Z");
    stitch("M189 96L315 88M193 133Q261 191 314 126");
    for (let i = 0; i < 9; i++) {
      const y = 614 + 15 * i;
      fade(65 + 32 * Math.sin(i), y, 88, 6, "#22223182");
    }
  } else {
    c.fillStyle = "#12172675";
    c.fillRect(91, 0, 69, 768);
    c.fillStyle = "#faf2da";
    c.fillRect(96, 0, 5, 768);
    c.fillRect(148, 0, 5, 768);
    c.fillRect(0, 724, 512, 9);
  }
  const map = new T.CanvasTexture(cv);
  map.anisotropy = 4;
  map.wrapS = T.RepeatWrapping;
  return new T.MeshStandardMaterial({
    map,
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.92,
  });
}
export const denim = fabric(true),
  meshShorts = fabric(false);

// Diagonal folds run from the underarms to the ribs, leaving the number legible.
export function panels(c, player, team) {
  const accent = "#" + new T.Color(team.trim).getHexString();
  const light = team.color !== 0x211f26;
  const pipe = light ? "#241e29" : "#f5e9d0";
  for (const center of [256, 768]) {
    for (const s of [-1, 1]) {
      c.save();
      c.translate(center, 0);
      c.scale(s, 1);
      for (let j = 0; j < 6; j++) {
        const y = 149 + j * 55 + 9 * Math.sin(player.number + j);
        const gradient = c.createLinearGradient(0, y, 5, y + 23);
        gradient.addColorStop(0, "#09051800");
        gradient.addColorStop(0.46, "#05041588");
        gradient.addColorStop(0.6, "#e3e5f024");
        gradient.addColorStop(1, "#c6c2c300");
        c.fillStyle = gradient;
        c.beginPath();
        c.moveTo(236, y - 31);
        c.quadraticCurveTo(157, y + 6, 58, y + 15);
        c.quadraticCurveTo(177, y + 21, 236, y + 43);
        c.fill();
      }
      c.strokeStyle = accent;
      c.lineWidth = 5;
      c.beginPath();
      c.moveTo(208, 487);
      c.lineTo(206, 194);
      c.lineTo(153, 98);
      c.stroke();
      c.strokeStyle = pipe;
      c.lineWidth = 2;
      c.setLineDash([4, 2]);
      c.stroke();
      c.restore();
    }
    // A contrasting rib knit neck with a small inset below the front vee.
    c.lineJoin = "round";
    for (const [width, color] of [
      [24, "#10101b"],
      [15, accent],
      [4, pipe],
    ]) {
      c.lineWidth = width;
      c.strokeStyle = color;
      c.beginPath();
      c.moveTo(center - 119, 0);
      c.lineTo(center, center === 256 ? 74 : 32);
      c.lineTo(center + 119, 0);
      if (width === 24) {
        c.fillStyle = color;
        c.fill();
      }
      c.stroke();
    }
  }
  c.fillStyle = "#ede4cf";
  c.fillRect(344, 429, 76, 36);
  c.fillStyle = "#1d1c25";
  c.fillRect(347, 432, 70, 30);
  c.fillStyle = "#efe4cf";
  c.textAlign = "center";
  c.font = "20px Barlow";
  c.fillText("SF • " + String(player.number).padStart(2, "0"), 382, 454);
}
