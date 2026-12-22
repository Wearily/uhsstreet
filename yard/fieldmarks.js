import * as T from "three";
export const colors = ["#ffcc38", "#64eafa", "#ff9172", "#eeadff"];
// Draw in field space so the cut, width and arrow foreshorten with the turf.
function ribbon(points, width, y) {
  const verts = [];
  for (let i = 1; i < points.length; i++) {
    const [x, z] = points[i - 1],
      [bx, bz] = points[i];
    const len = Math.hypot(bx - x, bz - z);
    if (len < 0.04) continue;
    const dx = (bx - x) / len,
      dz = (bz - z) / len;
    function vertex(dist, side) {
      verts.push(x + dx * dist + dz * side, y, z + dz * dist - dx * side);
    }
    const tip = i === points.length - 1,
      end = tip ? len - Math.min(1.22, len * 0.44) : len + width;
    const start = i > 1 ? -width : 0;
    vertex(start, -width);
    vertex(start, width);
    vertex(end, -width);
    vertex(end, -width);
    vertex(start, width);
    vertex(end, width);
    if (tip) {
      vertex(end - 0.22, -0.66 - width);
      vertex(end - 0.22, 0.66 + width);
      vertex(len, 0);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
  return geo;
}
export function routeMark(scene, color) {
  const group = new T.Group();
  scene.add(group);
  const ink = new T.Mesh(
    new T.BufferGeometry(),
    new T.MeshBasicMaterial({ color: 0x251814, side: T.DoubleSide }),
  );
  const paint = new T.Mesh(
    new T.BufferGeometry(),
    new T.MeshBasicMaterial({ color, side: T.DoubleSide }),
  );
  group.add(ink, paint);
  let signature = "";
  group.trace = (points) => {
    const key = points.join();
    if (key === signature) return;
    signature = key;
    ink.geometry.dispose();
    paint.geometry.dispose();
    ink.geometry = ribbon(points, 0.2, 0.026);
    paint.geometry = ribbon(points, 0.128, 0.035);
  };
  return group;
}

export function landingMark(scene) {
  const group = new T.Group();
  scene.add(group);
  const material = new T.MeshBasicMaterial({
    color: 0xfff4d2,
    side: T.DoubleSide,
  });
  for (let i = 0; i < 4; i++) {
    const arc = new T.Mesh(
      new T.RingGeometry(0.89, 1, 14, 1, (i * Math.PI) / 2 + 0.14, 1.29),
      material,
    );
    arc.rotation.x = -Math.PI / 2;
    group.add(arc);
  }
  group.update = (f, window) => {
    group.visible = !!f && !f.lateral && f.age > 0.11;
    if (!group.visible) return;
    group.position.set(f.tx, 0.044, f.tz);
    const remaining = f.duration - f.age;
    group.scale.setScalar(0.9 + Math.min(1.1, remaining) * 0.94);
    material.color.setHex(remaining <= window ? 0xffbd22 : 0xfff4d2);
  };
  return group;
}
