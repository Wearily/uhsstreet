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
    const shoulder = world(a),
      goal = pt(x, y, z);
    const l = shoulder.distanceTo(world(b)),
      m = world(b).distanceTo(world(h));
    const line = goal.clone().sub(shoulder),
      len = T.MathUtils.clamp(
        line.length(),
        Math.abs(l - m) + 0.001,
        l + m - 0.001,
      );
    line.normalize();
    const pole = pt(s * 0.54, high ? 1.53 : 0.86, high ? -0.45 : 0.03).sub(
      shoulder,
    );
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
    if (p.hit != null) {
      const u = p.hit,
        wrap = p.wrapping;
      const fold = smooth(u, 0, 0.38),
        down = smooth(u, 0.23, 0.98);
      turn(spine, (wrap ? 0.44 : 0.27) * fold * (1 - 0.68 * down), 0.18 * fold);
      // The near knee buckles first, then the trailing leg folds on impact.
      bend("L", fold * (wrap ? 0.46 : 0.32));
      bend("R", fold * (wrap ? 0.18 : 0.6));
      // Settle the feet onto the turf as the upper body is supported
      // by the runner. Leave the outside knee bent underneath the hip.
      if (wrap) {
        hinge(bones["DEF-thighL"], -0.17 * down);
        hinge(bones["DEF-thighR"], -0.36 * down);
      }
      turn(head, (wrap ? -0.43 : -0.23) * down, (wrap ? 0.42 : 0.12) * fold);
      if (wrap)
        for (const s of [-1, 1])
          arm(
            s,
            0.22 * s - 0.19 * down,
            1.04 - 0.12 * fold,
            0.55 - 0.18 * down,
          );
      else {
        arm(-1, -0.12, 1.21, 0.26);
        arm(1, 0.065, 1.24, 0.29);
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
