import { motion } from "./motion.js";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
const ink = 0x101121,
  cream = 0xffedc7,
  lime = 0xd6ff32;
export function group(parent, x = 0, y = 0, z = 0) {
  let o = new T.Group();
  parent.add(o);
  o.position.set(x, y, z);
  return o;
}
const mats = new Map();
function mat(color) {
  if (color.isMaterial) return color;
  if (!mats.has(color))
    mats.set(
      color,
      new T.MeshStandardMaterial({ color, flatShading: true, roughness: 1 }),
    );
  return mats.get(color);
}
function mesh(g, par, c, x, y, z) {
  let o = new T.Mesh(g, mat(c));
  par.add(o);
  o.position.set(x, y, z);
  return o;
}
function box(p, c, x, y, z, w, h, d) {
  return mesh(new T.BoxGeometry(w, h, d), p, c, x, y, z);
}
function oval(p, c, x, y, z, w, h, d, n = 10) {
  let o = mesh(new T.SphereGeometry(1, n, 8), p, c, x, y, z);
  o.scale.set(w, h, d);
  return o;
}
function taper(p, c, x, y, z, top, base, h, depth = 1, n = 10) {
  let o = mesh(new T.CylinderGeometry(top, base, h, n), p, c, x, y, z);
  o.scale.z = depth;
  return o;
}
// Batch rigid parts in local bone space.
function batch(root) {
  root.children.filter((a) => a.isGroup).forEach(batch);
  const parts = root.children.filter(
    (a) => a.isMesh && a.material.isMeshStandardMaterial,
  );
  if (!parts.length) return;
  let gs = parts.map((a) => {
    a.updateMatrix();
    let g = a.geometry.index ? a.geometry.toNonIndexed() : a.geometry.clone();
    g.applyMatrix4(a.matrix);
    let colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3)
      a.material.color.toArray(colors, i);
    g.setAttribute("color", new T.BufferAttribute(colors, 3));
    root.remove(a);
    a.geometry.dispose();
    return g;
  });
  mesh(
    mergeGeometries(gs),
    root,
    new T.MeshStandardMaterial({ vertexColors: true, flatShading: true }),
    0,
    0,
    0,
  );
}
export function pigskin(parent) {
  let b = group(parent);
  oval(b, 0x9e3c20, 0, 0, 0, 0.105, 0.105, 0.183, 28);
  for (let s of [-1, 1])
    taper(b, cream, 0, 0, 0.103 * s, 0.09, 0.09, 0.017).rotation.x =
      Math.PI / 2;
  box(b, cream, 0, 0.104, 0, 0.009, 0.008, 0.105);
  for (let i = -3; i <= 3; i++)
    box(b, cream, 0, 0.105, i * 0.014, 0.047, 0.009, 0.005);
  batch(b);
  return b;
}
import { jersey } from "./jersey.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { dressAthlete } from "../street3d/gear.js";
import rig from "../street3d/assets/athlete.glb";
import { denim, meshShorts } from "./tailoring.js";
import { pants } from "./pants.js";
import { portraits } from "./portraits.js";
import { sculpt, portrait } from "./face.js";
const asset = await new GLTFLoader().parseAsync(rig.buffer, "");
const clips = new Map(asset.animations.map((c) => [c.name, c]));

// Color the animated mesh by its strongest bone, keeping the same bind space
// for the fitted accessories and the underlying body.
export function athlete(scene, a, id, away) {
  const outer = group(scene),
    root = group(outer),
    model = clone(asset.scene);
  root.add(model);
  const height = a.height / 36 / 1.83,
    bulk = (Math.sqrt(a.weight / 145) * 70) / a.height;
  model.scale.set(height * 1.14 * bulk ** 1.35, height, height * 1.09 * bulk);
  const long = ![1, 4, 6, 8, 10, 13].includes(id);
  const wash = id % 4;
  const team = {
    color: away ? 0xe4dccc : 0x211f26,
    trim: away ? 0x922237 : 0xf3b12f,
    pants: long
      ? (away
          ? [0xab8860, 0x997255, 0x88725b, 0xc4ae85]
          : [0x586887, 0x43495a, 0x464d60, 0x3c4b61])[wash]
      : away
        ? 0x932139
        : 0x302f3a,
  };
  const profile = portraits[a.name],
    { skin, hair } = profile;
  const meshCuts = [];
  let skeleton;
  model.traverse((m) => {
    if (!m.isSkinnedMesh) return;
    skeleton = m.skeleton;
    const geo = (m.geometry = m.geometry.clone());
    const { skinWeight: w, skinIndex: idx } = geo.attributes;
    const replaced = new Set();
    const colors = new Float32Array(w.count * 3);
    const color = new T.Color();
    for (let i = 0; i < w.count; i++) {
      let j = 0;
      for (let k = 1; k < 4; k++)
        if (w.getComponent(i, k) > w.getComponent(i, j)) j = k;
      const bone = skeleton.bones[idx.getComponent(i, j)].name;
      if (/^DEF-(head|neck|spine.*|shoulder.*)$/.test(bone)) replaced.add(i);
      let tint = /head|neck|hand|thumb|f_|forearm/.test(bone)
        ? skin
        : /hips|thigh/.test(bone)
          ? team.pants
          : /shin/.test(bone)
            ? cream
            : /foot|toe/.test(bone)
              ? ink
              : team.color;
      color
        .setHex(tint)
        .multiplyScalar(/Joint/i.test(m.material.name) ? 0.69 : 1)
        .toArray(colors, i * 3);
    }
    if (replaced.size)
      meshCuts.push(() => {
        const triangles = [],
          old = geo.index.array;
        for (let i = 0; i < old.length; i += 3) {
          if (
            !replaced.has(old[i]) &&
            !replaced.has(old[i + 1]) &&
            !replaced.has(old[i + 2])
          )
            triangles.push(old[i], old[i + 1], old[i + 2]);
        }
        geo.setIndex(triangles);
      });
    geo.setAttribute("color", new T.BufferAttribute(colors, 3));
    m.material = new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.84,
    });
    m.castShadow = true;
    m.frustumCulled = false;
  });
  root.updateMatrixWorld(true);
  const player = {
    ...a,
    number: id + 1,
    fit: T.MathUtils.clamp((a.weight - 140) / 40, -0.25, 0.9),
    skin,
    hair,
    style: {
      head: "none",
      hair: "bald",
      face: "none",
      ...(id === 0
        ? { chain: "gold", gloves: true, sleeve: "left", shoes: "white" }
        : {}),
    },
  };
  dressAthlete(T, {
    numbers: false,
    sculpt: sculpt(profile),
    portrait: portrait(profile),
    pants: pants(long ? denim : meshShorts, long, new T.Color(team.pants)),
    longPants: long,
    streetKit: jersey(player, team),
    root,
    skeleton,
    team,
    player,
    seed: 41 + id * 31,
    font: "Anton",
  });
  // Fit the clothing before dropping the original torso and head.
  for (const cut of meshCuts) cut();

  const hand = skeleton.bones.find((b) => b.name === "DEF-handR");
  const mixer = new T.AnimationMixer(model);
  let action, last;
  const shadow = mesh(
    new T.CircleGeometry(1, 32),
    outer,
    new T.MeshBasicMaterial({
      color: 0x071627,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }),
    0.14,
    0.011,
    0.06,
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(0.57, 0.3, 1);
  const layer = motion(skeleton, root, height);
  const grip = group(root);
  const v = new T.Vector3();
  return {
    root: outer,
    chest: grip,
    head: skeleton.bones.find((b) => b.name === "DEF-head"),
    pose(t, p, holding, hero = false, ready = false) {
      const speed = Math.hypot(p.vx, p.vz);
      layer.reset();

      const dive = p.recovery
        ? T.MathUtils.smoothstep(p.recovery, 0, 0.32)
        : p.move && !holding && !p.stun
          ? T.MathUtils.smoothstep(0.4 - p.move, 0, 0.35)
          : 0;
      if (p.fall) {
        const { left, right, hip, time } = p.fall;
        const x = right.clone().sub(left).normalize();
        const y = left.clone().lerp(right, 0.5).sub(hip).normalize();
        const z = x.clone().cross(y).normalize();
        x.crossVectors(y, z).normalize();
        const basis = new T.Matrix4().makeBasis(x, y, z);
        const q = outer.quaternion
          .clone()
          .invert()
          .multiply(new T.Quaternion().setFromRotationMatrix(basis));
        const blend = T.MathUtils.smoothstep(time, 0, 0.105);
        root.quaternion.identity().slerp(q, blend);
        root.position
          .set(0, -0.895 * height, 0.024 * height)
          .applyQuaternion(root.quaternion);
        root.position.y += hip.y;
      } else {
        const tilt = dive * 1.03;
        root.rotation.set(tilt, 0, 0);
        root.position.set(
          0,
          (1 - Math.cos(tilt)) * 0.225 * height -
            (ready && !holding && p.slot !== 3 && p.slot !== 4 ? 0.045 : 0),
          -Math.sin(tilt) * height * 0.38,
        );
      }
      const name =
        p.fall || dive > 0
          ? "Idle_Loop"
          : p.celebrate
            ? "Dance_Loop"
            : p.stun
              ? "Death01"
              : p.elevation > 0.13
                ? "Jump_Loop"
                : p.throwing
                  ? "Idle_Loop"
                  : p.blocking
                    ? "Push_Loop"
                    : p.wall
                      ? "Jump_Loop"
                      : ready && !holding && (p.slot === 4 || p.slot === 3)
                        ? "Crouch_Idle_Loop"
                        : speed > 4.6
                          ? "Sprint_Loop"
                          : speed > 0.6
                            ? speed < 2.9
                              ? "Walk_Loop"
                              : "Jog_Fwd_Loop"
                            : "Idle_Loop";
      let next = mixer.clipAction(clips.get(name));
      if (action !== next) {
        const moving = /Sprint|Jog|Walk/;
        const phase =
          action && moving.test(action.getClip().name)
            ? action.time / action.getClip().duration
            : (id * 0.382) % 1;
        next.reset().play();
        if (moving.test(name)) next.time = phase * next.getClip().duration;
        if (ready) next.time = next.getClip().duration * ((id * 0.382) % 1);
        if (name === "Death01") {
          next.setLoop(T.LoopOnce, 1);
          next.clampWhenFinished = true;
        }
        if (action) next.crossFadeFrom(action, 0.12, false);
        action = next;
      }
      const cadence = { Sprint_Loop: 6.8, Jog_Fwd_Loop: 3.8, Walk_Loop: 1.65 }[
        name
      ];
      action.timeScale = p.stun
        ? 1.7
        : cadence
          ? T.MathUtils.clamp(speed / (cadence * height), 0.42, 1.65)
          : 1;
      mixer.update(
        last == null ? 0.03 : Math.min(0.125, Math.max(0, t - last)),
      );
      if (hero && speed > 4) {
        action.time =
          action.getClip().duration * (0.26 + 0.014 * Math.sin(t * 1.2));
        mixer.update(0);
      }
      last = t;
      const posed = layer.pose(p, t, holding, ready);
      if (holding) {
        root.updateMatrixWorld(true);
        root.worldToLocal(hand.getWorldPosition(v));
        grip.position.copy(v);
        if (
          posed &&
          !p.pocket &&
          !p.intercept &&
          !p.throwing &&
          !p.fall &&
          !p.giving
        ) {
          const tuck = p.secure ? 1 - p.secure / 0.31 : 1;
          grip.position.add(
            new T.Vector3(0.035, 0.012 + 0.058 * tuck, 0.045 - 0.108 * tuck),
          );
          return;
        }
        if (posed) {
          grip.position.x += 0.073;
          grip.position.y += 0.012;
          grip.position.z += 0.045;
          return;
        }
        grip.position.x += 0.034;
        grip.position.y += 0.058;
        grip.position.z -= 0.032;
      }
    },
  };
}
