import { assignBlocks } from "./blocking.js";
import { chooseConcept, readField, situation } from "./quarterback.js";
import { tackle } from "./tackle.js";
import { pace, readLane, evade } from "./running.js";
import { zoneReads, assignment, readBall, contest } from "./coverage.js";
import { BASE_STARS } from "./ratings.js";
import players from "./players.json" with { type: "json" };
export { players };
export const CATCH_WINDOW = 0.32;
export const LENGTH = 60,
  EDGE = 17,
  WIDE = 12,
  END = 5;
export const lineup = [0, 4, 9, 5, 10, 2, 3, 12, 1, 8, 6, 7, 11, 13, 14];
export const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const nearest = (list, p) =>
  list.reduce((a, b) => (distance(a, p) < distance(b, p) ? a : b));
import {
  calls,
  pattern,
  lanes,
  improvise,
  hotRoute,
  adjustments,
} from "./playbook.js";
export { calls };
// Arcade calibration in yards. Equal skill still leaves different handling:
// taller athletes can extend farther, lighter athletes redirect sooner.
export const reach = (p) => p.height / 70;
export const handling = (p) =>
  Math.sqrt(150 / p.weight) * Math.sqrt(70 / p.height);
export function contact(c, d) {
  const dx = d.x - c.x,
    dz = d.z - c.z,
    sep = Math.hypot(dx, dz) || 1;
  const closing = (p, dir) =>
    Math.max(0, (dir * (p.vx * dx + p.vz * dz)) / sep);
  const forward = c.weight * closing(c, 1),
    counter = d.weight * closing(d, -1);
  return (
    clamp((forward - counter) / 7600, -0.19, 0.19) +
    (d.height - c.height) * 0.006
  );
}
const routeRate = (p) => 0.75 + p.route * 0.045;
function steer(p, tx, tz, rate, dt) {
  const speed =
    (pace(p) * rate) / Math.max(0.7, Math.hypot(tx - p.x, tz - p.z));
  const dx = (tx - p.x) * speed - p.vx,
    dz = (tz - p.z) * speed - p.vz;
  const blend = Math.min(
    1,
    (dt * handling(p) * (10 + p.accel * 2.5 + p.agility * 1.4)) /
      Math.max(0.001, Math.hypot(dx, dz)),
  );
  if (p.stun) {
    p.vx *= 0.94;
    p.vz *= 0.94;
  } else if (!p.move) {
    p.vx += dx * blend;
    p.vz += dz * blend;
  }
}
// Share overlap according to mass. Leave carrier contact to the tackle solver.
function separate(all, c) {
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i],
        b = all[j];
      if (a.stun || b.stun || a === c || b === c) continue;
      const gap = distance(a, b),
        overlap = 0.62 * Math.sqrt((a.weight + b.weight) / 300) - gap;
      if (overlap <= 0) continue;
      const dx = gap ? (a.x - b.x) / gap : 1,
        dz = gap ? (a.z - b.z) / gap : 0;
      for (const p of [a, b]) {
        const shift =
          (overlap * (p === a ? b.weight : -a.weight)) / (a.weight + b.weight);
        p.x = clamp(p.x + dx * shift, -EDGE, EDGE);
        p.z = clamp(p.z + dz * shift, -4, LENGTH + END - 1);
      }
    }
}
export function ballAt(f) {
  const u = clamp((f.age - 0.11) / (f.duration - 0.11), 0, 1);
  return {
    x: f.x + (f.tx - f.x) * u,
    z: f.z + (f.tz - f.z) * u,
    y:
      f.release +
      (f.arrival - f.release) * u +
      5.364 * (f.duration - 0.11) ** 2 * u * (1 - u),
  };
}
export class Match {
  constructor(ids = lineup, random = Math.random, house = true) {
    this.random = random;
    this.all = ids.slice(0, 10).map((id, i) => ({
      ...players[id],
      id,
      team: i < 5 ? 0 : 1,
      slot: i % 5,
    }));
    this.score = [0, 0];
    this.attack = 0;
    this.house = house;
    this.runUsed = false;
    this.spot = house ? 0 : 5;
    this.down = 1;
    this.marker = house ? LENGTH : 15;
    this.call = 0;
    this.page = 0;
    this.history = [0, 0, 0, 0, 0];
    this.setup();
  }
  setup() {
    this.tackler = null;
    this.collision = null;
    this.tacklers = [];
    this.runType = -1;
    this.followLane = false;
    this.exchangeTime = Infinity;
    this.off = this.all.filter((p) => p.team === this.attack);
    this.def = this.all.filter((p) => p.team !== this.attack);
    this.all.forEach((p) => {
      let [x, z] = (
        p.team === this.attack
          ? [
              [0, -3],
              [-WIDE, 0],
              [WIDE, 0],
              [-3, -2],
              [0, 0],
            ]
          : [
              [1, 10],
              [-WIDE, 3],
              [WIDE, 3],
              [-3, 4],
              [0, 1.7],
            ]
      )[p.slot];
      Object.assign(p, {
        x,
        z: Math.min(LENGTH + END - 1, z + this.spot),
        vx: 0,
        vz: 0,
        fall: null,
        slideX: 0,
        slideZ: 0,
        wall: 0,
        stun: 0,
        move: 0,
        recovery: 0,
        nextRead: 0,
        heading: 0,
        throwing: 0,
        secure: 0,
        elevation: 0,
        verticalSpeed: 0,
        swatting: false,
        energy: 1,
        cool: 0,
        playingBall: false,
        cut: null,
        readAt: 0,
        blocking: false,
        mark: null,
        contactYaw: null,
        engaged: 0,
      });
    });
    this.pitch = this.handoff = this.release = this.blitz = false;
    this.drop = false;
    this.pressureAt = null;
    this.blitzAt = Infinity;
    this.axis = 0;
    this.forward = 0;
    if (!this.house) this.off[0].z = Math.max(0.25, this.spot - 3);
    if (!this.house) this.off[3].z = Math.max(0.5, this.spot - 2);
    this.crossed = false;
    this.carrier = this.off[0];
    this.user = this.attack ? this.def[this.call === 1 ? 0 : 3] : this.carrier;
    this.time = 0;
    this.phase = "ready";
    this.editRoutes = false;
    this.routes = [0, 0, 0, 0, 0];
    this.loose = null;
    this.flight = null;
    this.passed = false;
    this.note = "";
  }
  action(k, lob = false, direction) {
    if (this.phase === "dead" && k === " ") {
      this.setup();
      return;
    }
    if (this.phase === "ready") {
      if (!this.attack && !this.exchange && k === "h") {
        this.editRoutes = !this.editRoutes;
        return;
      }
      if (this.editRoutes && /^[1-4]$/.test(k)) {
        if (k === "4") {
          this.release =
            !this.release || this.routes[4] !== adjustments.length - 1;
        }
        this.routes[+k] = (this.routes[+k] + 1) % adjustments.length;
        return;
      }
      if (k === " ") this.editRoutes = false;
      if (
        /^[123p]$/.test(k) ||
        (this.house && !this.runUsed && /^[rl]$/.test(k))
      ) {
        this.editRoutes = false;
        this.routes.fill(0);
      }
      if (this.attack && k === "4") {
        this.drop = !this.drop;
        this.def[4].z = Math.min(
          LENGTH + END - 1,
          this.spot + (this.drop ? 5 : 1.7),
        );
      }
      if (!this.attack && k === "p") {
        this.page = (this.page + 1) % 3;
        this.call = 0;
        this.runType = -1;
        this.handoff = this.pitch = false;
      }
      if (
        !this.attack &&
        this.house &&
        !this.runUsed &&
        (k === "r" || k === "l")
      ) {
        this.runType = k === "l" ? 3 : (this.runType + 1) % 4;
        this.pitch = this.runType === 3;
        this.handoff = !this.pitch;
      }
      if (!this.attack && k === "4" && !this.exchange) {
        this.release = !this.release;
        this.routes[4] = 0;
      }
      if ("123".includes(k)) {
        this.runType = -1;
        this.pitch = this.handoff = false;
        this.call = +k - 1;
        if (this.attack) this.user = this.def[this.call === 1 ? 0 : 3];
      }
      if (k === " ") {
        this.phase = "live";
        const rollCall = this.random();
        if (this.attack) {
          const { left, mustConvert, stretch } = situation(this);
          this.cpuCall = chooseConcept(this, rollCall);
          this.nextScan = 0;
          this.overRoute = (rollCall * 8) % 2 < 1 ? 1 : 2;
          const runRate = left <= 5 ? 0.38 : mustConvert || stretch ? 0 : 0.2;
          this.handoff = this.house && !this.runUsed && this.random() < runRate;
          this.release = !this.handoff && this.random() < 0.29;
          if (this.handoff)
            this.runType = Math.min(2, Math.floor(this.random() * 3));
          if (this.call === 1) this.startBlitz();
        } else {
          const roll = this.random();
          this.blitzAt =
            roll < 0.32
              ? 0
              : roll < 0.82
                ? 0.65 + this.random() * 2.7
                : Infinity;
          if (!this.blitzAt) this.startBlitz();
        }
        this.readTime = 0.96 + this.random() * 1.64;
        this.deepRead = this.random() < 0.47;
        this.cover = this.random();
        if (this.pitch) this.off[3].z = this.spot - 3.55;
        if (this.handoff || this.pitch) {
          this.runUsed = true;
          this.followLane = true;
          this.release = false;
        }
      }
      return;
    }
    if (this.phase !== "live") return;
    const f = this.flight;
    if (f && k === " " && !f.lateral) {
      // One attempt per throw. An early input leaves the normal catch in play.
      if (f.attempt || this.user.stun || this.user.recovery || this.user.move)
        return;
      const p = this.attack ? this.user : f.target;
      f.attempt = p;
      if (f.duration - f.age <= CATCH_WINDOW) {
        f.timed = p;
        p.swatting = !!this.attack;
      } else this.message("Early");
      return;
    }
    if (!this.attack && this.flight) return;
    let p = this.user;
    if (this.exchange && !this.attack) return;
    if (this.attack && k === "b") this.startBlitz();
    if (this.attack && k === "e") {
      let options = this.def.filter((d) => d !== p && !d.stun && !d.recovery);
      if (options.length)
        this.user = nearest(options, this.flight?.target || this.carrier);
      return;
    }
    if (p.stun || p.recovery || (this.flight && !this.attack)) return;
    if (!this.attack && "1234".includes(k) && !this.exchange)
      this.pass(+k, lob);
    if (!p.cool && p.energy > 0.18 && (k === " " || k === "q")) {
      if (this.attack) {
        p.move = 0.4;
        p.cool = 1.1;
        p.energy -= 0.18;
        p.truck = false;
        // Commit to the input direction. Only momentum along that line
        // adds range, so reversing or diving from rest gives a short reach.
        let { x, z } = direction ?? { x: this.axis, z: this.forward };
        if (!x && !z) {
          const moving = Math.hypot(p.vx, p.vz) > 0.5;
          x = moving ? p.vx : 0;
          z = moving ? p.vz : -1;
        }
        const len = Math.hypot(x, z);
        x /= len;
        z /= len;
        const speed = 4.2 + 0.5 * clamp(x * p.vx + z * p.vz, 0, 8);
        p.vx = x * speed;
        p.vz = z * speed;
      } else {
        evade(p, k === "q", this.axis, EDGE, handling(p));
        if (p.wall) this.message("Wall cut");
      }
    }
  }
  message(t) {
    this.note = t;
    this.until = this.time + 0.85;
  }
  startBlitz() {
    if (
      this.blitz ||
      this.passed ||
      this.crossed ||
      this.carrier !== this.off[0] ||
      this.flight
    )
      return;
    this.blitz = true;
    this.rushStart = this.time;
    this.message(this.attack ? "Blitz" : "Blitz • Scramble open");
  }
  get exchange() {
    return (
      (this.handoff || this.pitch) &&
      this.carrier === this.off[0] &&
      !this.flight
    );
  }
  targets() {
    return this.off
      .slice(1, this.release ? 5 : 4)
      .filter((p) => p !== this.carrier);
  }
  path(p) {
    const route = (
      hotRoute(p.slot, this.routes[p.slot]) ??
      pattern(this.attack ? this.cpuCall : this.page * 3 + this.call, p.slot)
    ).map(([x, z]) => [x, Math.min(LENGTH + 2, z + this.spot)]);
    if (this.attack && this.down === 4 && p.slot <= 3) {
      const end = route.at(-1);
      // Extend vertical stems through the line to gain, keeping the
      // underneath outlet available on every concept.
      if (
        this.marker - this.spot >= 12 &&
        p.slot === this.overRoute &&
        this.cpuCall !== 1
      ) {
        // Cross underneath the vertical threat instead of sending two
        // wideouts to the same depth against a single deep safety.
        end[0] = p.slot === 1 ? 5 : -5;
        end[1] = this.spot + (this.marker - this.spot) * 0.7;
      } else if (end[1] - this.spot >= 9)
        end[1] = Math.max(end[1], this.marker + 1);
    }
    return route;
  }
  route(p, time) {
    if (p.slot === 0) return [7, this.spot + 7];
    if (p.slot === 3 && this.pitch) return [-5, this.spot - 4];
    if (p.slot === 3 && this.handoff) return [0, this.spot - 3];
    if (p.cut) return p.cut;
    const path = this.path(p);
    if (path.length === 1) return path[0];
    const stem = path[0],
      steps =
        p.slot === 3 && !this.routes[3]
          ? 9
          : stem[1] - this.spot + (p.slot === 3 ? 2 : 0);
    return time < steps / pace(p) / routeRate(p) + 0.09 ? stem : path[1];
  }
  // Integrate the same route and acceleration used on the field, including
  // the break. Solve flight time again as the target moves downfield.
  // A lob lets the target accelerate through the break and run under
  // the ball. Use the identical steering rule for prediction and play.
  receivingRoute(p, time, lob) {
    const [x, z] = this.route(p, time);
    if (!lob) return [x, z, routeRate(p)];
    const end = p.cut || this.path(p).at(-1);
    if (
      x === end[0] &&
      z === end[1] &&
      (distance(p, { x, z }) < 2.5 ||
        ((x - p.x) * p.vx + (z - p.z) * p.vz < 0 && distance(p, { x, z }) < 6))
    ) {
      const speed = Math.hypot(p.vx, p.vz);
      if (speed > 1)
        return [
          clamp(p.x + (4 * p.vx) / speed, -EDGE, EDGE),
          clamp(p.z + (4 * p.vz) / speed, -4, LENGTH + END - 1),
          routeRate(p) * 1.15,
        ];
    }
    return [x, z, routeRate(p) * 1.15];
  }
  lead(t, duration, lob) {
    const r = { ...t };
    for (let age = 0; age < duration; age += 1 / 90) {
      const dt = Math.min(1 / 90, duration - age);
      const [x, z, rate] = this.receivingRoute(r, this.time + age, lob);
      steer(r, x, z, rate, dt);
      r.x += r.vx * dt;
      r.z += r.vz * dt;
    }
    return r;
  }
  trajectory(t, lob) {
    const p = this.carrier;
    const speed = 19 + p.arm * 2.75;
    // A short lob still needs enough air time to get over a defender.
    const travel = (range) =>
      0.12 + (lob ? Math.hypot(0.82, range / (speed * 0.76)) : range / speed);
    let duration = travel(distance(p, t)),
      aim;
    for (let j = 0; j < 8; j++) {
      aim = this.lead(t, duration, lob);
      const next = travel(distance(p, aim));
      if (Math.abs(next - duration) < 0.002) break;
      duration = next;
    }
    return { aim, duration };
  }
  pass(i, lob = false) {
    const p = this.carrier,
      t = this.off[i];
    if (
      (this.handoff && p === this.off[0]) ||
      !this.targets().includes(t) ||
      this.passed ||
      this.crossed ||
      p.z > this.spot ||
      this.flight
    )
      return;
    const { aim, duration } = this.trajectory(t, lob);
    // Full accuracy removes random scatter. A bonus star adds better receiver lead.
    const spread =
      Math.max(0, BASE_STARS - p.accuracy) * (0.15 + 0.24 * duration);
    const bonus = p.accuracy > BASE_STARS;
    this.flight = {
      target: t,
      challenged: new Set(),
      lob,
      release: (p.height / 36) * 0.87,
      arrival: (t.height / 36) * 0.81 + (lob ? 0.44 : 0),
      x: p.x,
      z: p.z,
      tx: clamp(
        aim.x + (bonus ? 0.045 * aim.vx : 0) + spread * (this.random() * 2 - 1),
        -EDGE,
        EDGE,
      ),
      tz: clamp(
        aim.z + (bonus ? 0.045 * aim.vz : 0) + spread * (this.random() * 2 - 1),
        -4,
        LENGTH + END - 1,
      ),
      duration,
      age: 0,
    };
    if (this.pitch && p === this.off[0]) this.flight.tz = this.spot - 4;
    const lateral = this.flight.tz <= p.z;
    if (
      lateral &&
      this.house &&
      this.runUsed &&
      !(this.pitch && p === this.off[0])
    ) {
      this.flight = null;
      return;
    }
    this.flight.lateral = lateral;
    if (lateral) this.runUsed = true;
    if (!this.attack && !lateral) {
      this.history = this.history.map((n, j) => 0.68 * n + Number(j === i));
    }
    p.throwAngle = Math.atan2(this.flight.tx - p.x, this.flight.tz - p.z);
    p.throwing = 0.42;
    this.passed = !lateral;
    this.note = "";
  }
  end(label, z = this.spot, turn = false) {
    this.phase = "dead";
    this.timer = 2.2;
    for (let p of this.all) {
      p.throwing = 0;
      p.recovery = 0;
      p.secure = 0;
      p.move = 0;
      p.wall = 0;
      p.vx = 0;
      p.vz = 0;
      p.blocking = false;
      p.contactYaw = null;
    }
    if (this.house) z = Math.max(0, z);
    const gain = Math.round(Math.min(LENGTH, z) - this.spot);
    this.result =
      label === "Picked off"
        ? "INT · " + this.carrier.name
        : this.tacklers.length
          ? (gain > 0 ? "+" : "") +
            gain +
            " yd · Stop by " +
            this.tacklers.map((d) => d.name).join(" & ")
          : "";
    if (z >= LENGTH || (!this.house && z <= 0)) {
      let td = z >= LENGTH;
      this.score[td ? this.attack : 1 - this.attack] += td ? 7 : 2;
      label = td ? "Touchdown +7" : "Safety +2";
      turn = true;
      z = this.house ? LENGTH : LENGTH - 5;
      if (Math.max(...this.score) >= 21) this.phase = "over";
    } else if (!this.house && !turn && z >= this.marker) {
      this.down = 1;
      this.marker = this.house ? LENGTH : Math.min(LENGTH, z + 10);
      label = "First down";
    } else if (!turn && ++this.down > 4) {
      turn = true;
      if (this.house) z = LENGTH;
      label = "Turnover on downs";
    }
    if (turn) {
      this.attack = 1 - this.attack;
      this.runUsed = false;
      z = clamp(LENGTH - z, this.house ? 0 : 1, LENGTH - 1);
      this.down = 1;
      this.marker = this.house ? LENGTH : Math.min(LENGTH, z + 10);
    }
    this.spot = z;
    this.note = label;
  }
  step(dt, x = 0, z = 0, sprint = false) {
    if (this.phase === "dead") {
      this.timer -= dt;
      this.collision?.sample(2.2 - this.timer);
      for (let p of this.all) {
        if (p.fall) continue;
        p.x = clamp(p.x + p.slideX * dt, -EDGE, EDGE);
        p.z = clamp(p.z + p.slideZ * dt, -4, LENGTH + END - 1);
        p.elevation = Math.max(0, p.elevation - dt * 1.65);
        p.swatting = false;
        p.slideX *= 0.91;
        p.slideZ *= 0.91;
      }
      if (this.timer <= 0) this.setup();
      return;
    }
    if (this.phase !== "live") return;
    this.time += dt;
    this.axis = x;
    this.forward = z;
    if (this.until < this.time) this.note = "";
    let c = this.carrier,
      f = this.flight;
    if (!this.attack && this.time >= this.blitzAt) this.startBlitz();
    if (
      !this.passed &&
      c.z > this.spot &&
      (!this.house || c !== this.off[0] || this.blitz)
    )
      this.crossed = true;
    if (this.pitch && this.exchange && this.time >= 0.31) {
      this.pass(3);
      f = this.flight;
    }
    // A QB looking short sees the free rusher sooner. A deep read
    // takes longer to abandon. Keep the original read available either way.
    const pressure =
      this.attack &&
      this.blitz &&
      !f &&
      this.def.some((d) => !d.stun && !d.recovery && distance(d, c) < 3.15);
    if (!pressure) this.pressureAt = null;
    else if (this.pressureAt === null) this.pressureAt = this.time;
    const hot =
      pressure &&
      this.time - this.pressureAt >=
        (this.deepRead ? 0.26 : 0.13) + 0.025 * (BASE_STARS - c.awareness);
    if (
      this.attack &&
      !this.handoff &&
      !f &&
      !c.move &&
      this.time >= this.nextScan &&
      !this.crossed &&
      !this.passed &&
      this.time >
        (hot ? 0.38 : this.readTime) +
          (BASE_STARS - c.awareness) * (hot ? 0.06 : 0.12)
    ) {
      const target = readField(this, hot);
      this.nextScan = this.time + 0.09;
      if (target) this.pass(target.slot);
      f = this.flight;
    }
    if (!this.crossed && !this.passed && !f) {
      for (const r of this.targets()) {
        if (this.exchange && r.slot === 3) continue;
        const [x, z] = r.cut || this.path(r).at(-1);
        if (
          (r.cut && this.time >= r.readAt) ||
          Math.hypot(x - r.x, z - r.z) < 1.1
        )
          improvise(this, r);
      }
    }
    const reads =
      (this.attack ? this.call === 2 : this.cover < 0.24) && !this.crossed
        ? zoneReads(this)
        : null;
    const jobs =
      !f && (this.crossed || this.passed)
        ? assignBlocks(this.off, this.def, c)
        : null;
    for (let p of this.all) {
      const diving = p.team !== this.attack && p.move > 0;
      for (let key of [
        "recovery",
        "secure",
        "wall",
        "cool",
        "move",
        "stun",
        "throwing",
      ])
        p[key] = Math.max(0, p[key] - dt);
      if (diving && !p.move && !p.stun) p.recovery = 0.32;
      let tx = p.x,
        tz = p.z,
        run = false,
        rate = 1;
      p.blocking = false;
      p.contactYaw = null;
      p.playingBall = false;
      p.swatting = f?.timed === p && p.team !== this.attack;
      if (
        f &&
        !f.lateral &&
        (p === f.target ||
          p.swatting ||
          (p.team !== this.attack && readBall(p, f)))
      ) {
        const remaining = f.duration - f.age;
        const jump = f.lob ? 0.39 : p.swatting ? 0.23 : 0.065;
        p.elevation = jump * Math.max(0, 1 - (remaining / 0.255) ** 2);
        p.verticalSpeed =
          p.elevation > 0 ? (2 * jump * remaining) / 0.255 ** 2 : 0;
      } else {
        p.elevation = Math.max(
          0,
          p.elevation + p.verticalSpeed * dt - 5.364 * dt ** 2,
        );
        p.verticalSpeed = p.elevation > 0 ? p.verticalSpeed - 10.728 * dt : 0;
      }
      if (this.exchange && p === this.off[0]) {
        // Plant for the exchange, even if the user holds sprint at the snap.
      } else if (this.handoff && this.exchange && p === this.off[3]) {
        tx = c.x;
        tz = c.z;
        run = true;
      } else if (p === this.user && (!f || this.attack)) {
        if (x || z || this.crossed) this.followLane = false;
        if (this.followLane && p === this.off[3]) {
          tx = lanes[this.runType];
          tz = this.spot + 1;
          run = true;
        } else {
          tx += x;
          tz += z;
          run = sprint;
        }
      } else if (f && p === f.target) {
        [tx, tz, rate] = this.receivingRoute(p, this.time, f.lob);
      } else if (p === c) {
        if (
          (this.handoff ||
            this.passed ||
            this.crossed ||
            (this.blitz &&
              this.time > 0.55 &&
              (!pressure || hot) &&
              distance(nearest(this.def, c), c) < 3)) &&
          !f
        ) {
          if (this.handoff && p.z < this.spot + 1) {
            tx = lanes[this.runType];
            tz += 4;
          } else {
            if (this.time >= p.nextRead && !p.move) {
              p.heading = readLane(p, this.def, EDGE, LENGTH);
              p.nextRead = this.time + 0.32 - 0.026 * p.awareness;
              const d = nearest(this.def, p);
              if (
                !p.cool &&
                !p.secure &&
                p.energy > 0.18 &&
                !d.stun &&
                d.z >= p.z &&
                distance(p, d) < 2.75 &&
                this.random() < 0.24 + 0.07 * p.awareness
              ) {
                const truck =
                  p.weight + 6 * p.balance > d.weight + 6 * d.tackle &&
                  Math.abs(p.heading) < 0.65;
                evade(
                  p,
                  truck,
                  Math.sign(p.heading) || Math.sign(p.x - d.x),
                  EDGE,
                  handling(p),
                );
              }
            }
            tx += 4 * Math.sin(p.heading);
            tz += 4 * Math.cos(p.heading);
          }
          run = true;
        } else if (!f && this.time > 2 && (this.blitz || !this.house)) {
          tz += 2;
          tx += 1;
        }
      } else if (p.team === this.attack) {
        if (jobs) {
          const job = jobs.get(p);
          p.mark = job?.d.slot ?? null;
          if (job) {
            tx = job.tx;
            tz = job.tz;
            p.blocking = distance(p, job.d) < 1.3;
            run = !p.blocking;
          } else {
            tx = c.x + Math.sign(p.x - c.x) * 2.5;
            tz = c.z + 4;
          }
        } else if (
          this.runType >= 0 &&
          !this.crossed &&
          !this.passed &&
          (p.slot === 4 || p.slot === 0)
        ) {
          // Pull the center around the edge or seal the interior. The QB
          // becomes a lead blocker after the exchange.
          const lane = lanes[this.runType];
          const threat = p.slot === 4 ? this.def[4] : this.def[3];
          tx = p.slot === 4 ? lane * 0.58 : lane;
          tz = this.spot + (p.slot === 4 ? 1.5 : 0.6);
          if (distance(p, threat) < 2.3 || p.slot === 0) {
            tx = threat.x;
            tz = threat.z - 0.7;
          }
          run = true;
          p.blocking = distance(p, nearest(this.def, p)) < 1.3;
        } else if (p.slot === 4 && !this.release) {
          // Mirror the rush without chasing a dropping lineman.
          const d = nearest(this.def, c);
          tx = clamp(d.x, c.x - 3, c.x + 3);
          tz = clamp(d.z - 0.86, c.z + 0.8, this.spot + 0.45);
          p.blocking = distance(p, d) < 1.25;
        } else {
          [tx, tz] = this.route(p, this.time);
          rate = routeRate(p);
        }
      } else {
        let a = this.off[p.slot];
        if (f && f.age >= 0.11) {
          if (readBall(p, f)) {
            tx = f.tx;
            tz = f.tz;
            run = true;
            p.playingBall = true;
          } else if (p.slot === 4) {
            tx = a.x;
            tz = a.z + 0.8;
          } else {
            [tx, tz, rate] = assignment(this, p, reads);
            if (f.age > 0.34 && p.slot === 0) tz = Math.max(tz, f.tz + 2);
          }
        } else if (
          this.passed ||
          this.crossed ||
          (c !== this.off[0] &&
            this.time - this.exchangeTime > 0.52 - 0.055 * p.awareness &&
            (p.slot === 4 || p.slot === c.slot)) ||
          (this.blitz && p.slot === 4)
        ) {
          const lead =
            clamp(distance(p, c) / 11, 0.04, 0.68) * (0.46 + 0.1 * p.awareness);
          tx = clamp(c.x + c.vx * lead, -EDGE, EDGE);
          tz = c.z + c.vz * lead;
          // Build speed off the line before chasing at full pace.
          // Leave scrambles past the line and open-field pursuit alone.
          const rush =
            this.blitz &&
            !this.crossed &&
            (!this.passed || f?.age < 0.11) &&
            c === this.off[0];
          run = !rush;
          rate = rush
            ? 0.2 + 0.85 * clamp((this.time - this.rushStart) / 0.52, 0, 1)
            : 1.06;
        } else if (p.slot === 4) {
          tx = this.release ? a.x : clamp(c.x, -4, 4);
          tz = this.release ? a.z + 1 : this.spot + (this.drop ? 5 : 2);
        } else {
          [tx, tz, rate] = assignment(this, p, reads);
        }
      }
      // A defender matching a flat route holds outside leverage until the
      // ball changes hands. Crossing into the pocket requires a real rush.
      if (
        p.team !== this.attack &&
        p !== this.user &&
        !f &&
        !this.passed &&
        !this.crossed &&
        !(this.blitz && p.slot === 4) &&
        this.time - this.exchangeTime < 0.52 - 0.055 * p.awareness
      )
        tz = Math.max(this.spot + (p.slot === 3 ? 2.65 : 1.35), tz);
      let len = Math.hypot(tx - p.x, tz - p.z);
      if (run && p.energy > 0) rate *= 1.24;
      p.energy = clamp(
        p.energy + dt * (run && len > 0.1 ? -0.26 + p.hustle * 0.014 : 0.25),
        0,
        1,
      );
      if (diving && p.move) {
        p.vx *= Math.exp(-dt * 2.7);
        p.vz *= Math.exp(-dt * 2.7);
      } else if (p.recovery) {
        p.vx *= Math.exp(-dt * 12);
        p.vz *= Math.exp(-dt * 12);
      } else steer(p, tx, tz, rate, dt);
      p.x = clamp(p.x + p.vx * dt, -EDGE, EDGE);
      p.z = clamp(p.z + p.vz * dt, -4, LENGTH + END - 1);
    }
    if (this.handoff && this.exchange && distance(c, this.off[3]) < 0.82) {
      this.exchangeTime = this.time;
      c = this.carrier = this.off[3];
      // Transfer the back's approach speed into the first cut. A counter
      // plants and reverses; a sweep continues across the formation.
      const dx = lanes[this.runType] - c.x,
        dz = this.spot + 1 - c.z;
      const burst =
        (Math.hypot(c.vx, c.vz) * (this.runType === 1 ? 0.58 : 0.91)) /
        Math.hypot(dx, dz);
      c.vx = dx * burst;
      c.vz = dz * burst;
      if (!this.attack) this.user = c;
      this.message("Handoff • Pass open");
    }
    if (!this.passed && !f) {
      if (this.attack && this.user.z < this.spot) this.startBlitz();
      if (c.z > this.spot) {
        if (this.house && !this.blitz && c === this.off[0]) {
          c.z = this.spot;
          c.vz = 0;
          if (!this.note) this.message("Pass • Wait for blitz");
        } else {
          this.crossed = true;
          if (this.note.includes("Pass open")) this.note = "";
        }
      }
    }
    for (let a of this.off.filter((a) => a.blocking && !a.stun))
      for (let d of this.def) {
        if (distance(a, d) < 0.55 * (reach(a) + reach(d)) && !d.stun) {
          let push = ((a.block + 2) * a.weight) / ((d.hit + 3) * d.weight);
          let dx = d.x - a.x,
            dz = d.z - a.z,
            len = Math.hypot(dx, dz) || 0.01;
          let nx = dx / len,
            nz = dz / len;
          if (!d.move && a.contactYaw === null && d.contactYaw === null) {
            a.contactYaw = Math.atan2(nx, nz);
            d.contactYaw = Math.atan2(-nx, -nz);
          }
          let impulse = Math.max(0, (a.vx - d.vx) * nx + (a.vz - d.vz) * nz);
          const protectedQB =
            a.slot === 4 &&
            !this.release &&
            !this.passed &&
            !this.crossed &&
            c === this.off[0];
          let share = clamp(
            push / (1 + push) + (protectedQB && d.engaged < 1.35 ? 0.17 : 0),
            0.25,
            0.83,
          );
          let force = impulse + Math.max(0, 0.99 - len) * 16;
          d.vz += nz * force * share;
          d.vx += nx * force * share;
          a.vz -= nz * force * (1 - share);
          a.vx -= nx * force * (1 - share);
          if (protectedQB) {
            // Set the feet while square. A wide rush can still get around the edge.
            if (nz > 0.64 && a.vz < 0 && d.engaged < 1.35)
              a.vz = Math.max(a.vz, -0.85);
            d.engaged = (d.engaged || 0) + dt;
            const hold = clamp(
              1.52 + 0.18 * (a.block - d.hit) + (a.weight - d.weight) / 100,
              0.65,
              2.4,
            );
            if (d.engaged > hold) d.vx += (dx >= 0 ? 1 : -1) * dt * 11;
          }
        }
      }
    separate(this.all, c);
    if (f) {
      f.age += dt;
      // A defender in the lane gets one chance, only within arm's reach
      // of the actual ball. Leave the final catch window to the contest.
      if (f.age > 0.12 && f.duration - f.age > 0.12) {
        const ball = ballAt(f);
        for (const d of this.def) {
          if (
            d.stun ||
            d.recovery ||
            f.age < 0.32 - 0.022 * d.awareness ||
            f.challenged.has(d) ||
            distance(d, ball) > (d.swatting ? 1.04 : 0.78) * reach(d) ||
            ball.y > (d.height / 36) * 1.22 + d.elevation ||
            distance(d, f.target) < 1.6
          )
            continue;
          f.challenged.add(d);
          const roll = this.random();
          if (roll < (d.swatting ? 0.88 : 0.22 + 0.08 * d.awareness)) {
            const pick = roll < 0.025 * d.hands;
            this.flight = null;
            if (pick) this.carrier = d;
            else this.loose = ball;
            this.end(
              pick ? "Picked off" : "Batted down",
              pick ? clamp(ball.z, 1, LENGTH - 1) : this.spot,
              pick,
            );
            return;
          }
        }
      }
      if (f.age >= f.duration) {
        let landing = { x: f.tx, z: f.tz },
          r = f.target,
          eligible = this.def.filter(
            (p) => !p.stun && !p.recovery && !f.challenged.has(p),
          ),
          d = eligible.length ? nearest(eligible, landing) : null;
        const timed = f.timed === r;
        const swat =
          f.timed && !timed && eligible.includes(f.timed) ? f.timed : null;
        const { pressure, pick } = contest(d, r, f);
        const bat = swat ? contest(swat, r, f).pressure : 0;
        this.flight = null;
        if (bat > 0 && this.random() < bat * (0.68 + 0.05 * swat.awareness)) {
          this.loose = ballAt(f);
          this.end("Swatted");
          return;
        }
        if (pick > 0 && this.random() < pick * (timed ? 0.56 : 1)) {
          this.carrier = d;
          this.end("Picked off", clamp(landing.z, 1, LENGTH - 1), true);
          return;
        }
        if (
          distance(r, landing) > (timed ? 2.1 : 1.8) * reach(r) ||
          this.random() >
            (f.lateral ? 0.87 + r.hands * 0.025 : 0.72 + r.hands * 0.054) -
              pressure * 0.32 +
              (timed ? 0.14 : 0)
        ) {
          this.loose = ballAt(f);
          this.end(pressure > 0.4 ? "Pass breakup" : "Incomplete");
          return;
        }
        r.secure = f.lateral ? 0 : 0.31;
        this.carrier = r;
        if (f.lateral) this.exchangeTime = this.time;
        if (r.z >= LENGTH) {
          this.end("", r.z);
          return;
        }
        if (!this.attack) {
          this.user = r;
        }
        if (r.z > this.spot) this.crossed = true;
        this.message(
          f.lateral
            ? "Lateral • Pass open"
            : (timed ? "Clean catch • " : "Caught • ") + r.name,
        );
      }
      // Until the ball actually leaves the hand a hit can still be a sack.
      if (!this.flight || f.age >= 0.11 || c !== this.off[0]) return;
    }
    if (c.z >= LENGTH || (!this.house && c.z <= 0)) {
      this.end("", c.z);
      return;
    }
    const screened = (d) =>
      this.off.some((a) => {
        if (!a.blocking || a.stun || a === c || distance(a, d) > 1.08)
          return false;
        const along =
          ((a.x - d.x) * (c.x - d.x) + (a.z - d.z) * (c.z - d.z)) /
          (distance(c, d) ** 2 || 1);
        return (
          along > 0.12 &&
          along < 1.05 &&
          Math.hypot(
            a.x - d.x - along * (c.x - d.x),
            a.z - d.z - along * (c.z - d.z),
          ) < 0.52
        );
      });
    const contacts = this.def
      .filter(
        (d) =>
          !d.stun &&
          !d.recovery &&
          !screened(d) &&
          distance(c, d) <= (d.move ? 1.28 : 1.14) * reach(d) &&
          (!d.move ||
            distance(c, d) < 0.55 ||
            (c.x - d.x) * d.vx + (c.z - d.z) * d.vz >
              0.6 * distance(c, d) * Math.hypot(d.vx, d.vz)),
      )
      .sort((a, b) => distance(a, c) - distance(b, c));
    if (contacts.length) {
      const d = contacts[0];
      // A second defender gets a short join window only if closing on the
      // runner. Resolve the contact once, rather than rerolling per defender.
      const helpers = this.def
        .filter((h) => {
          if (h === d || h.stun || h.recovery || screened(h)) return false;
          const closing =
            ((h.x - c.x) * (c.vx - h.vx) + (h.z - c.z) * (c.vz - h.vz)) /
            Math.max(0.01, distance(h, c));
          return (
            contacts.includes(h) ||
            (closing > 1 &&
              distance(h, c) < Math.min(2, reach(h) + 0.115 * closing))
          );
        })
        .sort((a, b) => distance(a, c) - distance(b, c))
        .slice(0, 2);
      let power =
        contact(c, d) +
        (c.weight - d.weight) / 300 +
        (c.balance - d.tackle) * 0.052;
      const drive =
        0.12 -
        helpers.reduce(
          (n, h) => n + 0.07 + 0.018 * h.tackle + h.weight / 2200,
          0,
        ) +
        power +
        (c.move
          ? c.truck
            ? 0.32 + c.balance * 0.044
            : 0.24 + c.agility * 0.06
          : 0) -
        (d.move ? 0.34 : 0) -
        d.hit * 0.02;
      // Square hits absorb closing speed. A glancing arm tackle loses grip
      // as the runner cuts across the defender's path.
      const gap = distance(c, d) || 1;
      const nx = (d.x - c.x) / gap,
        nz = (d.z - c.z) / gap;
      const dx = c.vx - d.vx,
        dz = c.vz - d.vz;
      const closing = dx * nx + dz * nz;
      const slip =
        Math.abs(dx * nz - dz * nx) / Math.max(5, Math.hypot(dx, dz));
      if (drive + 0.34 * slip ** 2 + clamp(-closing * 0.034, 0, 0.15) > 0.48) {
        for (const h of helpers) h.stun = 0.6;
        d.stun = 1.3;
        const impulse =
          (1.6 + 0.5 * Math.max(0, closing)) / (1 / c.weight + 1 / d.weight);
        d.vx += (nx * impulse) / d.weight;
        d.vz += (nz * impulse) / d.weight;
        c.vx -= (nx * impulse) / c.weight;
        c.vz -= (nz * impulse) / c.weight;
        this.message("Broken tackle");
      } else {
        this.flight = null;
        this.tacklers = [d, ...helpers];
        const pile = [c, ...this.tacklers];
        const mass = pile.reduce((n, p) => n + p.weight, 0);
        const momentum = (axis) =>
          pile.reduce((n, p) => n + p[axis] * p.weight, 0) / mass;
        const vx = momentum("vx"),
          vz = momentum("vz");
        for (const p of pile) {
          p.slideX = vx;
          p.slideZ = vz;
          p.stun = 0.4;
        }
        c.stun = 0.65;
        d.stun = 0.4;
        this.tackler = d;
        this.collision = tackle(pile, EDGE, LENGTH);
        this.end(
          helpers.length
            ? "Gang tackle"
            : c === this.off[0] && c.z <= this.spot
              ? "Sack"
              : "Tackled",
          this.house && c === this.off[0] && c.z <= 0 ? 0 : this.collision.spot,
        );
        return;
      }
    }
    if (this.time > 16) this.end("Time up", c.z);
  }
}
