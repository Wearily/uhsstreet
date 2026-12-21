import * as T from "three";
import { buildVenue } from "../street3d/venue_goode.js";
import { EDGE, LENGTH, END } from "./match.js";

function texture(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}
function turf(c, w, h) {
  let state = 415;
  const rand = () => (state = (state * 16807) % 2147483647) / 2147483647;
  c.scale(w / (EDGE * 2), h / (LENGTH + END * 2));
  c.translate(EDGE, END);
  for (let y = -END; y < LENGTH + END; y += 5) {
    c.fillStyle = y % 10 ? "#326442" : "#396e45";
    c.fillRect(-EDGE, y, EDGE * 2, 5);
  }
  // Paint a faded small-sided soccer field under the temporary football marks.
  c.lineWidth = 0.105;
  c.strokeStyle = "#f9f5ba88";
  c.strokeRect(-16, 0, 32, LENGTH);
  c.beginPath();
  c.arc(0, LENGTH / 2, 6, 0, Math.PI * 2);
  c.stroke();
  for (let s of [1, -1]) {
    c.save();
    c.scale(s, s);
    if (s < 0) c.translate(0, -LENGTH);
    c.strokeRect(-9, 0, 18, 8);
    c.strokeRect(-4, 0, 8, 3);
    c.fillStyle = s > 0 ? "#123c47" : "#86322a";
    c.fillRect(-EDGE, -END, EDGE * 2, END);
    c.fillStyle = "#ffeccc";
    c.textAlign = "center";
    c.font = "3.3px Anton";
    c.translate(0, -2.5);
    c.rotate(Math.PI);
    c.translate(0, 2.5);
    c.transform(1, 0, -0.18, 1, 0, 0);
    c.fillText(s > 0 ? "P A U L   G O O D E" : "U H S   S T R E E T", 0, -1.05);
    c.restore();
  }
  c.fillStyle = "#eaeacbc9";
  for (let y = 0; y <= LENGTH; y++) {
    if (!(y % 5)) c.fillRect(-EDGE, y - 0.045, EDGE * 2, 0.09);
    for (let s of [-1, 1]) {
      c.fillRect(s * 5 - 0.22, y, 0.44, 0.075);
      c.fillRect(s * EDGE - s * 0.8, y, 0.78 * s, 0.085);
      if (y % 10 === 0 && y > 0 && y < LENGTH) {
        c.save();
        c.translate(s * 12.8, y);
        c.rotate((s * Math.PI) / 2);
        c.font = "1.7px Anton";
        c.textAlign = "center";
        c.fillText(Math.min(y, LENGTH - y), 0, -0.17);
        c.restore();
      }
    }
  }
  c.fillStyle = "#fff3d9";
  for (let y of [0, LENGTH]) c.fillRect(-EDGE, y - 0.1, EDGE * 2, 0.2);
  c.lineWidth = 0.23;
  c.strokeStyle = "#fff2d8";
  c.strokeRect(-EDGE, -END, EDGE * 2, LENGTH + END * 2);
  c.save();
  c.translate(0, LENGTH / 2);
  c.rotate(Math.PI - 0.19);
  c.transform(1, 0, -0.22, 1, 0, 0);
  c.font = "5px Anton";
  c.textAlign = "center";
  c.lineWidth = 0.55;
  c.strokeStyle = "#182834";
  c.fillStyle = "#e2f349";
  c.strokeText("UHS", 0, 1.95);
  c.fillText("UHS", 0, 1.95);
  c.restore();
  c.resetTransform();
  // Worn rubber infill, broken paint and alternating fibers.
  const pixels = c.getImageData(0, 0, w, h),
    data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    const delta = rand() * 46 - 24;
    for (let j = 0; j < 3; j++) data[i + j] += delta;
  }
  c.putImageData(pixels, 0, 0);
  for (let i = 0; i < 140000; i++) {
    c.fillStyle = rand() < 0.55 ? "#0a211c55" : "#fff39236";
    c.fillRect(rand() * w, rand() * h, 1 + rand() * 2, rand() * 7);
  }
}
export function west(scene) {
  // The main pitch runs east-west. Place the game across its western extension.
  const site = buildVenue(scene, T, {
    FIELD_LEN: 80,
    FIELD_W: 36,
    westExtension: 44,
    font: "Anton",
  });
  // Retain nearby groves and use the venue silhouette layers for distant trees.
  site.root.traverse((o) => {
    if (!o.name.startsWith("trees_")) return;
    let kept = 0;
    const mat = new T.Matrix4(),
      color = new T.Color();
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, mat);
      const x = mat.elements[12] + 55,
        z = mat.elements[14] - 18;
      if (Math.hypot(x, z) > 74 || (Math.abs(x) < 24 && Math.abs(z) < 57))
        continue;
      if (kept >= 9) break;
      o.getColorAt(i, color);
      o.setMatrixAt(kept, mat);
      o.setColorAt(kept++, color);
    }
    o.count = kept;
  });
  scene.add(new T.HemisphereLight(0xfff4dc, 0xa6accf, 0.74));
  site.root.position.set(55, 0, LENGTH / 2 - 18);
  // Only the athletes cast dynamic shadows. Center the shadow frustum on Field E.
  site.root.traverse((o) => {
    if (o.isMesh) o.castShadow = false;
    if (o.isDirectionalLight && o.castShadow) {
      o.intensity = 3.3;
      o.target.position.set(-55, 0, 18);
      o.position.set(-109, 56, 46);
      o.shadow.mapSize.set(1536, 1536);
      Object.assign(o.shadow.camera, {
        left: -43,
        right: 43,
        top: 43,
        bottom: -43,
        near: 1,
        far: 150,
      });
      o.shadow.camera.updateProjectionMatrix();
    }
  });
  const field = new T.Mesh(
    new T.PlaneGeometry(EDGE * 2, LENGTH + 2 * END),
    new T.MeshStandardMaterial({
      map: texture(1536, 3072, turf),
      roughness: 1,
    }),
  );
  field.receiveShadow = true;
  field.rotation.x = -Math.PI / 2;
  field.position.z = LENGTH / 2;
  scene.add(field);
  const mural = texture(1024, 96, (c, w, h) => {
    c.fillStyle = "#131928";
    c.fillRect(0, 0, w, h);
    c.fillStyle = "#e1ff41";
    c.transform(1, 0, -0.25, 1, 0, 0);
    for (let x = 0; x < 200; x += 29) c.fillRect(x, 0, 14, 96);
    c.font = "65px Anton";
    c.fillText("FIELD E", 239, 76);
    c.fillStyle = "#fff0c7";
    c.fillText("PAUL GOODE   //   SF", 488, 76);
  });
  for (let s of [-1, 1]) {
    for (let z of [0, LENGTH]) {
      const marker = new T.Mesh(
        new T.BoxGeometry(0.23, 0.53, 0.23),
        new T.MeshStandardMaterial({ color: 0xff5f00 }),
      );
      marker.position.set(s * (EDGE - 0.14), 0.27, z);
      scene.add(marker);
    }
    for (let z = 0; z <= LENGTH; z += 15) {
      const rail = new T.Mesh(
        new T.PlaneGeometry(15, 1.24),
        new T.MeshBasicMaterial({ map: mural, side: T.DoubleSide }),
      );
      rail.rotation.y = (-s * Math.PI) / 2;
      rail.position.set(s * (EDGE + 0.29), 0.61, z);
      scene.add(rail);
    }
  }
  return site;
}
