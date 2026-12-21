import { sod, panorama, wall } from "./surfaces.js";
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
  // Tile scans at different scales to break up repetition along a drive.
  c.fillStyle = "#51953c";
  c.fillRect(-EDGE, -END, EDGE * 2, LENGTH + 2 * END);
  c.save();
  c.globalCompositeOperation = "overlay";
  c.globalAlpha = 0.78;
  for (let y = -END; y < LENGTH + END; y += 13)
    for (let x = -EDGE; x < EDGE; x += 13) c.drawImage(sod, x, y, 13.03, 13.03);
  c.globalAlpha = 0.52;
  c.drawImage(sod, -EDGE, -END, EDGE * 2, LENGTH + 2 * END);
  c.restore();
  function wear(x, y, r, alpha) {
    c.save();
    c.translate(x, y);
    c.scale(1, 1.38);
    const gradient = c.createRadialGradient(0, 0, 0, 0, 0, r);
    gradient.addColorStop(0, "rgba(197,157,88," + alpha + ")");
    gradient.addColorStop(1, "rgba(162,137,73,0)");
    c.fillStyle = gradient;
    c.fillRect(-r, -r, r * 2, r * 2);
    c.restore();
  }
  for (let i = 0; i < 460; i++)
    wear(
      (rand() - 0.5) * 34,
      rand() * 68 - 4,
      rand() * 2.5 + 0.2,
      rand() * 0.4,
    );
  for (let i = 0; i < 130; i++)
    wear((rand() - 0.5) * 9, rand() * 62, rand() * 2.8, 0.23);
  for (let y = 0; y < LENGTH; y += 10) {
    c.fillStyle = "#f8ffbb12";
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
    c.fillStyle = s > 0 ? "#102948a8" : "#732325b5";
    c.fillRect(-EDGE, -END, EDGE * 2, END);
    c.fillStyle = "#ffeccc";
    c.textAlign = "center";
    c.font = "3.4px Varsity";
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
        c.font = "1.8px Varsity";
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
  c.font = "6px Marker";
  c.textAlign = "center";
  c.lineWidth = 0.55;
  c.strokeStyle = "#182834";
  c.fillStyle = "#f1e7bc";
  c.strokeText("UHS", 0, 1.95);
  c.fillText("UHS", 0, 1.95);
  c.restore();
  c.resetTransform();
  // Worn rubber infill, broken paint and alternating fibers.
  const pixels = c.getImageData(0, 0, w, h),
    data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    const delta = rand() * 32 - 15;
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
  const skyMap = new T.Texture(panorama);
  skyMap.colorSpace = T.SRGBColorSpace;
  skyMap.needsUpdate = true;
  const dome = new T.Mesh(
    new T.SphereGeometry(225, 60, 48),
    new T.MeshBasicMaterial({ map: skyMap, side: T.BackSide, fog: false }),
  );
  dome.position.set(0, -8, LENGTH / 2);
  dome.rotation.y = 1.12;
  dome.scale.set(-1, 1.15, 1);
  scene.add(dome);
  // Keep the pitch and sideline structures. The dome provides distant foliage.
  site.root.traverse((o) => {
    if (
      /^(trees_|sky$|sun$|fog|farForest|batch_far|batch_facade|terrain)/.test(
        o.name,
      )
    )
      o.visible = false;
  });
  scene.fog = new T.FogExp2(0xcadcee, 0.008);
  scene.add(new T.HemisphereLight(0xfff4dc, 0xa6accf, 0.74));
  site.root.position.set(55, 0, LENGTH / 2 - 18);
  // Only the athletes cast dynamic shadows. Center the shadow frustum on Field E.
  site.root.traverse((o) => {
    if (o.isMesh) o.castShadow = false;
    if (o.isDirectionalLight && o.castShadow) {
      o.intensity = 3.65;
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
  const murals = ["WEST SIDE", "415", "FIELD E", "UHS", "PRESIDIO"].map(
    (name, i) =>
      texture(1024, 112, (c, w, h) => {
        c.drawImage(wall, 0, i * 153, 1024, 112, 0, 0, w, h);
        c.fillStyle = "#27242ace";
        c.fillRect(0, 0, w, h);
        for (let x = 0; x < w; x += 10) {
          c.fillStyle = "#0003";
          c.fillRect(x, 0, 3, h);
          c.fillStyle = "#fff2";
          c.fillRect(x + 4, 0, 1, h);
        }
        c.fillStyle = "#d8d3b9";
        c.fillRect(0, 0, w, 4);
        c.translate(512, 56);
        c.rotate(-0.043);
        c.transform(1, 0, -0.2, 1, 0, 0);
        c.textAlign = "center";
        c.font = "99px Marker";
        c.lineWidth = 13;
        c.strokeStyle = "#17151a";
        c.strokeText(name, 2, 36);
        c.fillStyle = ["#bdd1ed", "#f3b71e", "#e6643c", "#ecdbb2", "#91c4ae"][
          i
        ];
        c.fillText(name, 0, 32);
        c.globalCompositeOperation = "multiply";
        c.globalAlpha = 0.46;
        c.drawImage(wall, -580, -120, 1160, 250);
      }),
  );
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
        new T.MeshBasicMaterial({
          map: murals[s > 0 ? z / 15 : 4 - z / 15],
          side: T.DoubleSide,
        }),
      );
      rail.rotation.y = (-s * Math.PI) / 2;
      rail.position.set(s * (EDGE + 0.29), 0.61, z);
      scene.add(rail);
    }
  }
  // Dark windscreen and faded hand-painted type behind each end zone.
  const back = texture(2048, 160, (c, w, h) => {
    c.drawImage(wall, 0, 0, w, h);
    c.fillStyle = "#112923ef";
    c.fillRect(0, 0, w, h);
    c.fillStyle = "#eee5b8";
    c.textAlign = "center";
    c.font = "81px Varsity";
    c.fillText("★    P A U L   G O O D E   F I E L D    ★", 1024, 114, 1780);
    for (let x = 0; x <= w; x += 128) {
      c.fillStyle = "#070a0e88";
      c.fillRect(x, 0, 6, h);
    }
    c.globalCompositeOperation = "multiply";
    c.globalAlpha = 0.55;
    c.drawImage(wall, 0, 0, w, h);
  });
  for (const side of [-1, 1]) {
    const banner = new T.Mesh(
      new T.PlaneGeometry(38, 2.65),
      new T.MeshBasicMaterial({ map: back }),
    );
    banner.position.set(0, 1.32, side < 0 ? -6 : 66);
    banner.rotation.y = side < 0 ? 0 : Math.PI;
    scene.add(banner);
  }
  return site;
}
