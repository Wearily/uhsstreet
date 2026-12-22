import { panels } from "./tailoring.js";
import { cloth } from "./surfaces.js";
import * as T from "three";

// One wrapped fabric atlas. The seam falls under the left sleeve.
export function jersey(player, team) {
  return ({ attachSkinned, xf, bones }) => {
    const cv = document.createElement("canvas");
    cv.width = 1024;
    cv.height = 512;
    const c = cv.getContext("2d");
    c.fillStyle = "#" + new T.Color(team.color).getHexString();
    c.fillRect(0, 0, 1024, 512);
    for (let x = 0; x < 1024; x += 6)
      for (let y = 0; y < 512; y += 8) {
        let i = x + (y % 16 ? 3 : 0);
        c.fillStyle = "#fff9da38";
        c.fillRect(i, y, 2, 5);
        c.fillStyle = "#020919b3";
        c.fillRect(i, y, 2, 4);
      }
    c.save();
    c.globalCompositeOperation = "soft-light";
    c.globalAlpha = 0.65;
    c.drawImage(cloth, 80, 0, 600, 1024, 0, 0, 1024, 512);
    c.restore();
    for (let x = 0; x < 1024; x += 9) {
      const fold = Math.sin(x * 0.08) * 6;
      c.fillStyle = "#03040b55";
      c.beginPath();
      c.moveTo(x, 472);
      c.lineTo(x + fold, 390 + fold * 9);
      c.lineTo(x + 6, 470);
      c.fill();
    }
    for (let i of [0, 512, 1024]) {
      c.fillStyle = "#05091a77";
      c.fillRect(i - 51, 0, 102, 512);
      c.fillStyle = "#" + new T.Color(team.trim).getHexString();
      c.fillRect(i - 7, 0, 14, 512);
    }
    for (let i of [256, 768]) {
      c.textAlign = "center";
      c.lineJoin = "round";
      c.strokeStyle = "#0b0918";
      c.fillStyle = "#" + new T.Color(team.trim).getHexString();
      const print = (s, y, size) => {
        c.font = size + (size > 100 ? "px Varsity" : "px Barlow");
        c.lineWidth = size * 0.086;
        c.strokeStyle = team.color === 0x211f26 ? "#fcf1de" : "#171425";
        c.strokeText(s, i, y, 218);
        c.lineWidth = size * 0.04;
        c.strokeStyle = c.fillStyle;
        c.strokeText(s, i, y, 218);
        c.fillText(s, i, y, 218);
      };
      if (i === 256) print("U H S", 141, 38);
      print(String(player.number), 360, 245);
    }
    c.fillStyle = "#11141e";
    c.fillRect(0, 0, 1024, 15);
    c.fillRect(0, 487, 1024, 25);
    c.fillStyle = "#" + new T.Color(team.trim).getHexString();
    c.fillRect(0, 13, 1024, 4);
    c.fillRect(0, 480, 1024, 7);
    panels(c, player, team);
    // Upper back, centered between the collar and the numeral.
    c.save();
    const dark = team.color === 0x211f26;
    c.font = "57px Anton";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.lineJoin = "round";
    const name = player.name.toUpperCase();
    c.strokeStyle = dark ? "#100f16" : "#fff5df";
    c.lineWidth = 6;
    c.strokeText(name, 768, 99, 236);
    c.fillStyle = dark ? "#fff5df" : "#291f25";
    c.fillText(name, 768, 99, 236);
    c.restore();
    const map = new T.CanvasTexture(cv);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 8;
    const pos = [],
      uv = [],
      indices = [],
      si = [],
      sw = [];
    const segments = 60;
    // Taper from a loose hem over the hips to the shoulders and ribbed neck.
    const rings = [
      [0.888, 0.21, 0.164],
      [0.971, 0.206, 0.155],
      [1.01, 0.201, 0.154],
      [1.07, 0.194, 0.149],
      [1.125, 0.183, 0.146],
      [1.18, 0.181, 0.14],
      [1.25, 0.2, 0.148],
      [1.34, 0.222, 0.159],
      [1.385, 0.235, 0.161],
      [1.415, 0.245, 0.162],
      [1.46, 0.235, 0.151],
      [1.49, 0.18, 0.134],
      [1.528, 0.116, 0.112],
      [1.545, 0.075, 0.082],
      [1.544, 0.039, 0.036],
    ];
    const chain = ["hips", "spine", "spine001", "spine002", "spine003"]
      .map((n) => bones[n])
      .filter(Boolean)
      .sort((a, b) => a.p.y - b.p.y);
    for (let [j, [y, w, d]] of rings.entries()) {
      let k = 0;
      while (k < chain.length - 2 && chain[k + 1].p.y < y) k++;
      let a = chain[k],
        b = chain[k + 1],
        f = T.MathUtils.clamp(
          (y - a.p.y) / Math.max(0.001, b.p.y - a.p.y),
          0,
          1,
        );
      for (let i = 0; i <= segments; i++) {
        let u = i / segments,
          t = u * Math.PI * 2 - Math.PI / 2;
        let fold =
          (0.002 + 0.005 * Math.max(0, 1.3 - y) * 3) * Math.sin(12 * t + y * 7);
        let v = (y - 0.888) / 0.657;
        let neck = y >= 1.49 ? Math.max(0, Math.cos(t)) ** 16 * 0.023 : 0;
        const chest = Math.exp(-(((y - 1.355) / 0.082) ** 2));
        const belly = Math.exp(-(((y - 1.09) / 0.18) ** 2));
        const fit = player.fit;
        const bunch =
          Math.max(0, 1 - Math.abs(y - 1.05) / 0.23) *
          Math.sin(55 * y + Math.cos(t) * 4);
        pos.push(
          (w + fold + 0.016 * fit * belly + 0.008 * chest + 0.004 * bunch) *
            Math.sin(t),
          y - neck + 0.005 * Math.sin(t * 5 + y * 12),
          (d + fold + 0.016 * fit * belly + 0.006 * bunch) * Math.cos(t) +
            0.007 +
            chest *
              Math.max(0, Math.cos(t)) *
              (0.014 + 0.011 * Math.sin(t * 3) ** 2),
        );
        uv.push(u, v);
        if (j === rings.length - 1) {
          si.push(bones.head.i, 0, 0, 0);
          sw.push(1, 0, 0, 0);
        } else {
          si.push(a.i, b.i, 0, 0);
          sw.push(1 - f, f, 0, 0);
        }
        let q = j * (segments + 1) + i;
        if (j && i)
          indices.push(
            q - segments - 2,
            q - segments - 1,
            q,
            q - segments - 2,
            q,
            q - 1,
          );
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    g.setAttribute("skinIndex", new T.Uint16BufferAttribute(si, 4));
    g.setAttribute("skinWeight", new T.Float32BufferAttribute(sw, 4));
    g.setIndex(indices);
    g.computeVertexNormals();
    g.applyMatrix4(xf);
    return attachSkinned(
      g,
      new T.MeshStandardMaterial({ map, roughness: 0.9, side: T.DoubleSide }),
    );
  };
}
