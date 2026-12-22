import * as T from "three";
const V = T.Vector3,
  smooth = T.MathUtils.smoothstep;
// Layer two-bone arm solves over the running clips. Work in world space so
// the forearms still meet the football on different height/weight rigs.
export function motion(skeleton, root, height) {
  const bones = Object.fromEntries(skeleton.bones.map((b) => [b.name, b]));
  const saved = new Map();
  const save = (b) => {
    if (!saved.has(b)) saved.set(b, b.quaternion.clone());
  };
  function reset() {
    for (const [bone, q] of saved) bone.quaternion.copy(q);
    saved.clear();
  }
  const pt = (x, y, z) =>
    root.localToWorld(new V(x, y, z).multiplyScalar(height));
  const world = (b) => b.getWorldPosition(new V());
  function align(a, b, target) {
    const origin = world(a),
      from = world(b).sub(origin).normalize(),
      to = target.clone().sub(origin).normalize();
    const parent = a.parent.getWorldQuaternion(new T.Quaternion());
    const q = new T.Quaternion().setFromUnitVectors(from, to);
    save(a);
    a.quaternion.premultiply(
      parent.clone().invert().multiply(q).multiply(parent),
    );
  }
  function arm(s, x, y, z, high = false) {
    const suffix = s < 0 ? "R" : "L",
      a = bones["DEF-upper_arm" + suffix],
      b = bones["DEF-forearm" + suffix],
      h = bones["DEF-hand" + suffix];
    solve(
      a,
      b,
      h,
      pt(x, y, z),
      pt(s * 0.54, high ? 1.53 : 0.86, high ? -0.45 : 0.03),
    );
  }
  function solve(a, b, h, goal, poleTarget) {
    const shoulder = world(a);
    const l = shoulder.distanceTo(world(b)),
      m = world(b).distanceTo(world(h));
    const line = goal.clone().sub(shoulder),
      len = T.MathUtils.clamp(
        line.length(),
        Math.abs(l - m) + 0.001,
        l + m - 0.001,
      );
    line.normalize();
    const pole = poleTarget.clone().sub(shoulder);
    pole.addScaledVector(line, -pole.dot(line)).normalize();
    const along = (l * l + len * len - m * m) / (2 * len);
    const elbow = shoulder
      .addScaledVector(line, along)
      .addScaledVector(pole, Math.sqrt(Math.max(0, l * l - along * along)));
    align(a, b, elbow);
    align(b, h, goal);
  }
  function pose(p, t, holding, ready) {
    const head = bones["DEF-head"],
      spine = bones["DEF-spine002"];
    const turn = (b, x, y) => {
      save(b);
      b.rotateX(x);
      b.rotateY(y);
    };
    // Bend around the athlete's lateral axis, independent of bone roll.
    function hinge(b, radians) {
      save(b);
      const axis = new V(1, 0, 0)
        .applyQuaternion(root.getWorldQuaternion(new T.Quaternion()))
        .applyQuaternion(
          b.parent.getWorldQuaternion(new T.Quaternion()).invert(),
        );
      b.quaternion.premultiply(
        new T.Quaternion().setFromAxisAngle(axis, radians),
      );
    }
    function bend(side, amount) {
      hinge(bones["DEF-thigh" + side], -amount);
      hinge(bones["DEF-shin" + side], amount * 2);
      hinge(bones["DEF-foot" + side], -amount);
    }
    if (p.fall) {
      const { feet, grip, hip, time, left, right } = p.fall;
      const fold = smooth(time, 0, 0.16);
      const center = left.clone().lerp(right, 0.5);
      turn(head, -0.18 * fold, grip ? 0.26 * fold : 0);
      for (let i = 0; i < 2; i++) {
        const s = i ? 1 : -1,
          suffix = i ? "L" : "R";
        const thigh = bones["DEF-thigh" + suffix],
          shin = bones["DEF-shin" + suffix],
          ankle = bones["DEF-foot" + suffix];
        const pole = pt(0.27 * s, 0.5, 0.64);
        pole.y = Math.max(pole.y, 0.32);
        solve(thigh, shin, ankle, world(ankle).lerp(feet[i], fold), pole);
        // The defender follows the moving grip point, releasing the outside
        // arm to brace when the shoulder reaches the ground.
        if (grip) {
          const target = grip
            .clone()
            .addScaledVector(right.clone().sub(left), s * 0.47);
          if (i === 1 && center.y < 0.58) {
            const brace = pt(0.42, 1.29, 0.4);
            brace.y = 0.09;
            target.lerp(brace, 1 - smooth(center.y, 0.22, 0.58));
          }
          target.y = Math.max(0.095, target.y);
          solve(
            bones["DEF-upper_arm" + suffix],
            bones["DEF-forearm" + suffix],
            bones["DEF-hand" + suffix],
            target,
            pt(s * 0.62, 0.92, 0.12),
          );
        } else if (!i) arm(-1, -0.15, 1.21, 0.25);
        else {
          const brace = pt(0.49, 1.18, 0.25);
          brace.y = Math.max(0.095, Math.min(brace.y, hip.y - 0.18));
          solve(
            bones["DEF-upper_armL"],
            bones["DEF-forearmL"],
            bones["DEF-handL"],
            brace,
            pt(0.52, 0.93, 0.01),
          );
        }
      }
      return true;
    }
    if (p.throwing) {
      const u = 1 - p.throwing / 0.42,
        extend = smooth(u, 0.05, 0.48),
        finish = smooth(u, 0.42, 1);
      turn(spine, 0.18 * finish, 0.45 - 0.83 * extend);
      arm(
        -1,
        -0.31 + 0.36 * extend,
        1.71 - 0.5 * finish,
        -0.17 + 0.8 * extend,
        true,
      );
      arm(1, 0.21, 1.33, 0.45 - 0.36 * extend);
      return true;
    }
    if (p.receiving || p.intercept || p.secure) {
      const extension = p.receiving
        ? smooth(0.28 - p.reachTime, 0, 0.19)
        : p.secure
          ? smooth(p.secure, 0, 0.31)
          : 1 - smooth(p.intercept, 0, 0.42);
      const twist = (p.reachTurn || 0) * extension;
      turn(spine, -0.09 * extension, twist * 0.49);
      turn(head, -0.14 * extension, twist * 0.41);
      if (p.elevation > 0.08) {
        bend("R", 0.24);
        bend("L", 0.1);
      }
      for (const s of [-1, 1]) {
        const raise = p.swatting && s === -1 ? 0.4 : 0;
        arm(
          s,
          s * 0.12 +
            (p.swatting ? 0 : Math.sin(twist) * 0.28) -
            0.18 * (1 - extension),
          1.21 + 0.36 * extension + raise,
          0.24 + 0.24 * extension,
          true,
        );
      }
      return true;
    }
    if (p.giving) {
      const u = p.giving;
      turn(spine, 0.2 * u, -0.5 * u);
      arm(-1, -0.18 - 0.39 * u, 1.33 - 0.2 * u, 0.31 - 0.14 * u);
      arm(1, 0.02 - 0.38 * u, 1.32 - 0.19 * u, 0.35 - 0.16 * u);
      return true;
    }
    if (p.contactYaw != null && !p.stun && !p.move) {
      const shove = 0.5 + 0.5 * Math.sin(t * 10 + p.id);
      turn(spine, 0.21 + 0.11 * shove, 0.12 * (shove - 0.5));
      turn(head, -0.16, 0);
      bend("L", 0.22);
      bend("R", 0.32);
      for (const s of [-1, 1])
        arm(s, 0.16 * s, 1.28 + s * 0.045, 0.43 + 0.1 * shove);
      return true;
    }
    if (p.pocket) {
      const scan = Math.sin(t * 2.7) * 0.42,
        rock = Math.sin(5 * t) * 0.028;
      turn(head, 0.04, scan);
      turn(spine, 0.14 + rock, 0.12 + scan * 0.45);
      arm(-1, -0.18, 1.33 + rock, 0.31);
      arm(1, 0.02, 1.32 + rock, 0.35);
      return true;
    }
    if (p.stun || p.celebrate) return false;
    const drive = Math.sin((Math.PI * (p.move || 0)) / 0.4);
    if (p.recovery) {
      const brace = smooth(p.recovery, 0, 0.32);
      turn(spine, 0.58 * brace, 0);
      bend("L", 0.5 * brace);
      bend("R", 0.24 * brace);
      for (const s of [-1, 1]) arm(s, 0.29 * s, 0.91, 0.35);
      return true;
    }
    if (p.move && !holding) {
      turn(spine, 0.46 * drive, 0);
      for (const s of [-1, 1]) arm(s, s * 0.23, 1.05, 0.57);
      return true;
    }
    if (holding) {
      const pump = Math.sin(13 * t) * 0.025;
      turn(
        spine,
        drive * (p.truck ? 0.46 : 0.18),
        drive * (p.truck ? -0.32 : -Math.sign(p.vx) * 0.35),
      );
      turn(head, -0.12 * drive, 0.1 * Math.sin(t * 2));
      arm(-1, -0.286, 1.17 + pump - 0.14 * drive, 0.32);
      if (p.truck && p.move) arm(1, 0.19, 1.16, 0.3 + 0.28 * drive);
      return true;
    }
    if (ready && p.slot !== 3 && p.slot !== 4) {
      const flex = 0.34 + 0.04 * Math.sin(t * 3 + p.id);
      bend("L", flex);
      bend("R", flex * 0.8);
      turn(spine, 0.31, 0.09);
      turn(head, -0.19, 0.13 * Math.sin(t * 2 + p.id));
      arm(1, 0.29, 1.02, 0.39);
      arm(-1, -0.27, 0.92, 0.02);
    }
    return false;
  }
  return { reset, pose };
}
