import { BASE_STARS } from "./ratings.js";
import players from "./players.json" with { type: "json" };
export { players };
export const LENGTH = 60,
  EDGE = 17,
  WIDE = 12,
  END = 5;
export const lineup = [0, 4, 9, 5, 10, 2, 3, 12, 1, 8, 6, 7, 11, 13, 14];
export const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const nearest = (list, p) =>
  list.reduce((a, b) => (distance(a, p) < distance(b, p) ? a : b));
export const calls = ["Slants", "Go deep", "Crossfire"];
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
export class Match {
  constructor(ids = lineup, random = Math.random) {
    this.random = random;
    this.all = ids.slice(0, 10).map((id, i) => ({
      ...players[id],
      id,
      team: i < 5 ? 0 : 1,
      slot: i % 5,
    }));
    this.score = [0, 0];
    this.heat = 0;
    this.attack = 0;
    this.spot = 5;
    this.down = 1;
    this.marker = 15;
    this.call = 0;
    this.setup();
  }
  setup() {
    this.tackler = null;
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
        slideX: 0,
        slideZ: 0,
        wall: 0,
        stun: 0,
        move: 0,
        throwing: 0,
        boost: 0,
        energy: 1,
        cool: 0,
        blocking: false,
      });
    });
    this.off[0].z = Math.max(0.25, this.spot - 3);
    this.off[3].z = Math.max(0.5, this.spot - 2);
    this.crossed = false;
    this.carrier = this.off[0];
    this.user = this.attack ? this.def[this.call === 1 ? 0 : 3] : this.carrier;
    this.time = 0;
    this.phase = "ready";
    this.flight = null;
    this.passed = false;
    this.note = "";
  }
  action(k) {
    if (this.phase === "dead" && k === " ") {
      this.setup();
      return;
    }
    if (this.phase === "ready") {
      if ("123".includes(k)) {
        this.call = +k - 1;
        if (this.attack) this.user = this.def[this.call === 1 ? 0 : 3];
      }
      if (k === " ") {
        this.phase = "live";
        this.cpuCall = Math.floor(this.random() * 3);
      }
      return;
    }
    if (this.phase !== "live") return;
    if (!this.attack && this.flight) return;
    let p = this.user;
    if (this.attack && k === "e") {
      let options = this.def.filter((d) => d !== p && !d.stun);
      if (options.length)
        this.user = nearest(options, this.flight?.target || this.carrier);
      return;
    }
    if (p.stun || (this.flight && !this.attack)) return;
    if (!this.attack && "123".includes(k)) this.pass(+k);
    if (k === "f" && this.heat >= 100) {
      p.boost = 2;
      this.heat = 0;
      this.message("Overdrive");
    }
    if (!p.cool && p.energy > 0.18 && (k === " " || k === "q")) {
      p.move = 0.4;
      p.cool = 1.1;
      p.energy -= 0.18;
      p.truck = k === "q";
      if (this.attack) {
        let c = this.flight?.target || this.carrier,
          s = 12 / Math.max(0.1, distance(c, p));
        p.vx = (c.x - p.x) * s;
        p.vz = (c.z - p.z) * s;
      } else if (!p.truck && Math.abs(p.x) > EDGE - 1.4) {
        p.wall = 0.4;
        p.vx = -Math.sign(p.x) * 8;
        p.vz = 8;
        this.message("Wall cut");
      } else if (!p.truck) {
        p.vx =
          (this.axis || (p.x > 0 ? -1 : 1)) * (6 + p.agility) * handling(p);
      } else p.vz += 4 * handling(p);
    }
  }
  message(t) {
    this.note = t;
    this.until = this.time + 0.85;
  }
  pass(i) {
    let p = this.carrier,
      t = this.off[i];
    if (this.passed || this.crossed || p.z > this.spot || this.flight) return;
    let duration = 0.16 + distance(p, t) / (18 + p.arm * 2.5);
    // Full accuracy removes random scatter. A bonus star adds better receiver lead.
    const spread = Math.max(0, BASE_STARS - p.accuracy) * 0.38;
    const bonus = p.accuracy > BASE_STARS;
    this.flight = {
      target: t,
      release: (p.height / 36) * 0.87,
      arrival: (t.height / 36) * 0.81,
      x: p.x,
      z: p.z,
      tx: clamp(
        t.x +
          t.vx * duration * (bonus ? 0.94 : 0.72) +
          spread * (this.random() * 2 - 1),
        -EDGE,
        EDGE,
      ),
      tz: clamp(
        t.z +
          t.vz * duration * (bonus ? 0.98 : 0.85) +
          spread * (this.random() * 2 - 1),
        -4,
        LENGTH + END - 1,
      ),
      duration,
      age: 0,
    };
    p.throwing = 0.34;
    this.passed = true;
  }
  end(label, z = this.spot, turn = false) {
    this.phase = "dead";
    this.timer = 2.2;
    for (let p of this.all) {
      p.vx = 0;
      p.vz = 0;
      p.blocking = false;
    }
    if (z >= LENGTH || z <= 0) {
      let td = z >= LENGTH;
      this.score[td ? this.attack : 1 - this.attack] += td ? 7 : 2;
      label = td ? "Touchdown +7" : "Safety +2";
      turn = true;
      z = LENGTH - 5;
      if (Math.max(...this.score) >= 21) this.phase = "over";
    } else if (!turn && z >= this.marker) {
      this.down = 1;
      this.marker = Math.min(LENGTH, z + 10);
      label = "First down";
    } else if (!turn && ++this.down > 4) {
      turn = true;
      label = "Turnover on downs";
    }
    if (turn) {
      this.attack = 1 - this.attack;
      z = clamp(LENGTH - z, 1, LENGTH - 1);
      this.down = 1;
      this.marker = Math.min(LENGTH, z + 10);
    }
    this.spot = z;
    this.note = label;
  }
  step(dt, x = 0, z = 0, sprint = false) {
    if (this.phase === "dead") {
      this.timer -= dt;
      for (let p of this.all) {
        p.x = clamp(p.x + p.slideX * dt, -EDGE, EDGE);
        p.z = clamp(p.z + p.slideZ * dt, -4, LENGTH + END - 1);
        p.slideX *= 0.91;
        p.slideZ *= 0.91;
      }
      if (this.timer <= 0) this.setup();
      return;
    }
    if (this.phase !== "live") return;
    this.time += dt;
    this.axis = x;
    if (this.until < this.time) this.note = "";
    let c = this.carrier,
      f = this.flight,
      call = this.attack ? this.cpuCall : this.call;
    if (!this.passed && c.z > this.spot) this.crossed = true;
    if (
      this.attack &&
      !this.crossed &&
      !this.passed &&
      this.time > 1.55 + (BASE_STARS - c.awareness) * 0.12
    ) {
      let open = this.off
        .slice(1, 4)
        .sort(
          (a, b) =>
            distance(nearest(this.def, b), b) -
            distance(nearest(this.def, a), a),
        );
      if (
        distance(nearest(this.def, open[0]), open[0]) > 1.3 ||
        this.time > 2.6
      )
        this.pass(open[0].slot);
      f = this.flight;
    }
    for (let p of this.all) {
      for (let key of ["wall", "cool", "move", "stun", "throwing", "boost"])
        p[key] = Math.max(0, p[key] - dt);
      let tx = p.x,
        tz = p.z,
        run = false,
        rate = 1;
      p.blocking = false;
      if (p === this.user && (!f || this.attack)) {
        tx += x;
        tz += z;
        run = sprint;
      } else if (f && p === f.target) {
        tx = f.tx;
        tz = f.tz;
        run = true;
      } else if (p === c) {
        if ((this.passed || this.crossed) && !f) {
          let d = nearest(
            this.def.filter((a) => a.z >= p.z - 1).length
              ? this.def.filter((a) => a.z >= p.z - 1)
              : this.def,
            p,
          );
          tx = clamp(
            p.x + (distance(p, d) < 5 ? (d.x > p.x ? -3 : 3) : 0),
            1 - EDGE,
            EDGE - 1,
          );
          tz += 4;
          run = true;
        } else if (!f && this.time > 2) {
          tz += 2;
          tx += 1;
        }
      } else if (p.team === this.attack) {
        if (p.slot === 4 || (this.passed && !f) || c.z > this.spot + 0.5) {
          let d = nearest(this.def, p);
          tx = d.x;
          tz = d.z - 0.85;
          p.blocking = true;
        } else {
          const side = p.slot === 1 ? -1 : 1;
          tx =
            p.slot === 3
              ? WIDE
              : side *
                (call === 1
                  ? WIDE
                  : this.time < 0.65
                    ? WIDE
                    : call === 0
                      ? 1
                      : -WIDE);
          tz = Math.min(
            LENGTH + 2,
            this.spot + (p.slot === 3 ? 5 : call === 2 ? 9 : 24),
          );
          rate = 0.75 + p.route * 0.045;
        }
      } else {
        let a = this.off[p.slot];
        if (f) {
          let read = f.age > 0.45 - p.awareness * 0.05;
          tx = read ? f.tx : a.x;
          tz = read ? f.tz : a.z + 1;
          run = read;
        } else if (
          this.passed ||
          c.z > this.spot ||
          p.slot === 4 ||
          (this.attack === 0 && this.time > 3.5) ||
          (p.slot === 3 && (this.attack ? this.call === 1 : this.time > 1.95))
        ) {
          tx = c.x + c.vx * 0.055 * p.awareness;
          tz = c.z + c.vz * 0.04 * p.awareness;
          run = true;
          rate = 1.06;
        } else if (p.slot === 0 || (this.attack && this.call === 2)) {
          tx =
            p.slot === 0
              ? this.off.slice(1, 4).reduce((a, b) => (a.z > b.z ? a : b)).x *
                0.46
              : [0, -9, 9, 0][p.slot];
          tz = this.spot + (p.slot === 0 ? 12 : 6);
          rate = 0.55 + p.zone * 0.08;
        } else {
          tx = a.x;
          tz = a.z + 1.3;
          rate = 0.58 + p.man * 0.067;
        }
      }
      let len = Math.hypot(tx - p.x, tz - p.z);
      let speed =
        ((4.25 + p.speed * 0.57) *
          (run && p.energy > 0 ? 1.24 : 1) *
          rate *
          (p.boost ? 1.34 : 1)) /
        Math.max(len, 0.7);
      p.energy = clamp(
        p.energy + dt * (run && len > 0.1 ? -0.26 + p.hustle * 0.014 : 0.25),
        0,
        1,
      );
      let dvx = (tx - p.x) * speed - p.vx,
        dvz = (tz - p.z) * speed - p.vz;
      let blend = Math.min(
        1,
        (dt * handling(p) * (10 + p.accel * 2.5 + p.agility * 1.4)) /
          Math.max(0.001, Math.hypot(dvx, dvz)),
      );
      if (p.stun) {
        p.vx *= 0.94;
        p.vz *= 0.94;
      } else if (!p.move) {
        p.vx += blend * dvx;
        p.vz += blend * dvz;
      }
      p.x = clamp(p.x + p.vx * dt, -EDGE, EDGE);
      p.z = clamp(p.z + p.vz * dt, -4, LENGTH + END - 1);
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
          let impulse = Math.max(0, (a.vx - d.vx) * nx + (a.vz - d.vz) * nz);
          let share = clamp(push / (1 + push), 0.25, 0.75);
          let force = impulse + Math.max(0, 0.99 - len) * 16;
          d.vz += nz * force * share;
          d.vx += nx * force * share;
          a.vz -= nz * force * (1 - share);
          a.vx -= nx * force * (1 - share);
          if (!this.passed && this.time > 1.1)
            d.vx += (dx >= 0 ? 1 : -1) * dt * 13;
        }
      }
    if (f) {
      f.age += dt;
      if (f.age >= f.duration) {
        let landing = { x: f.tx, z: f.tz },
          r = f.target,
          d = nearest(this.def, landing);
        let contested = distance(d, landing) < 1.45 * reach(d) && !d.stun;
        this.flight = null;
        if (
          contested &&
          this.random() <
            0.06 +
              d.hands * 0.025 +
              d.awareness * 0.012 +
              (d.height - r.height) * 0.006
        ) {
          this.end("Picked off", clamp(landing.z, 1, LENGTH - 1), true);
          return;
        }
        if (
          distance(r, landing) > 1.8 * reach(r) ||
          this.random() > 0.69 + r.hands * 0.05 - (contested ? 0.18 : 0)
        ) {
          this.end("Incomplete");
          return;
        }
        this.carrier = r;
        if (!this.attack) {
          this.user = r;
          this.heat = Math.min(100, this.heat + 20);
        }
        this.message("Caught • " + r.name);
      }
      return;
    }
    if (c.z >= LENGTH || c.z <= 0) {
      this.end("", c.z);
      return;
    }
    for (let d of this.def) {
      if (d.stun || distance(c, d) > (d.move ? 1.65 : 1.14) * reach(d))
        continue;
      let power =
        contact(c, d) +
        (c.weight - d.weight) / 300 +
        (c.balance - d.tackle) * 0.052 +
        (c.boost ? 0.6 : 0) -
        (d.boost ? 0.6 : 0);
      let chance =
        0.12 +
        power +
        (c.move
          ? c.truck
            ? 0.32 + c.balance * 0.044
            : 0.24 + c.agility * 0.06
          : 0) -
        (d.move ? 0.34 : 0) -
        d.hit * 0.02;
      if (this.random() < clamp(chance, 0.01, 0.96)) {
        d.stun = 1.3;
        const transfer = clamp((0.36 * c.weight) / d.weight, 0.2, 0.6);
        d.vx = (d.x > c.x ? 1 : -1) * 3 + c.vx * transfer;
        d.vz = c.vz * transfer;
        c.vx *= 1 - (0.16 * d.weight) / c.weight;
        c.vz *= 1 - (0.16 * d.weight) / c.weight;
        this.message("Broken tackle");
        if (!this.attack) this.heat = Math.min(100, this.heat + 35);
      } else {
        const mass = c.weight + d.weight;
        const vx = (c.vx * c.weight + d.vx * d.weight) / mass;
        const vz = (c.vz * c.weight + d.vz * d.weight) / mass;
        c.slideX = d.slideX = vx;
        c.slideZ = d.slideZ = vz;
        c.stun = 0.65;
        d.stun = 0.4;
        this.tackler = d;
        this.heat = Math.min(100, this.heat + (d === this.user ? 35 : 8));
        this.end(c.z < this.spot ? "Sack" : "Tackled", c.z);
        return;
      }
    }
    if (this.time > 16) this.end("Time up", c.z);
  }
}
