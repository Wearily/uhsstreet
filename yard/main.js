import { colors, routeMark, landingMark } from "./fieldmarks.js";
import { gameKey, wantsLob, roles } from "./controls.js";
import { runs, lanes, adjustments } from "./playbook.js";
import { stars, overall } from "./ratings.js";
import { trackPlay } from "./camera.js";
import { wall } from "./surfaces.js";
import { wordmark, diagram } from "./lettering.js";
import * as T from "three";
import { athlete, pigskin } from "./art.js";
import { west } from "./west.js";
import {
  LENGTH,
  EDGE,
  players,
  lineup,
  CATCH_WINDOW,
  Match,
  ballAt,
  calls,
  clamp,
} from "./match.js";
const $ = (s) => document.querySelector(s),
  ui = $("main"),
  labels = $("#labels");
let mode = "home",
  chosen = 0,
  game,
  ids = [...lineup],
  picked = -1,
  house = true,
  menuIndex = 0,
  close = true,
  keys = new Set(),
  clock = 0,
  signature = "",
  audio;
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(44, 1, 0.05, 700);
const renderer = new T.WebGLRenderer({
  antialias: true,
  powerPreference: "high-performance",
});
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
document.body.prepend(renderer.domElement);
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(1.5, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight);
}
onresize = resize;
resize();
function beep(freq, length = 0.1) {
  if (!audio) return;
  let osc = audio.createOscillator(),
    gain = audio.createGain();
  osc.type = "triangle";
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.19, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + length);
  osc.connect(gain).connect(audio.destination);
  osc.start();
  osc.stop(audio.currentTime + length);
}
function sound() {
  audio ??= new AudioContext();
  audio.resume();
}
function button(label, id, style = "") {
  return (
    '<button class="' + style + '" data-do="' + id + '">' + label + "</button>"
  );
}
function size(p) {
  return (
    Math.floor(p.height / 12) +
    "′" +
    (p.height % 12) +
    "″ &nbsp; / &nbsp; " +
    p.weight +
    " LB"
  );
}
function profile() {
  let p = players[chosen];
  return (
    '<div id="profile" class="row">' +
    button("‹", "prev") +
    "<div><h2><b>" +
    String(chosen + 1).padStart(2, "0") +
    "</b> " +
    p.name +
    "</h2><small>" +
    size(p) +
    "</small></div>" +
    button("›", "next") +
    "</div>"
  );
}
function highlight(index) {
  const buttons = ui.querySelectorAll("nav button");
  menuIndex = (index + buttons.length) % buttons.length;
  buttons.forEach((b, i) => b.classList.toggle("hot", menuIndex === i));
}
function menu() {
  mode = "home";
  labels.innerHTML = "";
  picked = -1;
  ui.innerHTML = `<section id="home"><div id="intro">${wordmark()}</div>
  <nav>${button("Play now", "play")}${button("Lineups", "teams")}${button("How to play", "help")}${button(house ? "Our ruleset" : "Classic rules", "rules")}</nav>
  ${profile()}<footer><i>Enter</i> Select &nbsp; <i>↑ ↓</i> Menu &nbsp; <i>← →</i> Player</footer></section>`;
  highlight(menuIndex);
  ui.querySelectorAll("nav button").forEach(
    (b, i) => (b.onpointerenter = () => highlight(i)),
  );
}
const attrs = [
  "Long speed",
  "Agility",
  "Acceleration",
  "Arm",
  "Accuracy",
  "Routes",
  "Catching",
  "Break tackle",
  "Blocking",
  "Tackling",
  "Hit power",
  "Man",
  "Zone",
  "Awareness",
  "Hustle",
];
let backView = false;
function teams() {
  mode = "teams";
  let p = players[chosen];
  let list =
    '<div class="panel"><div class="row"><h2>Lineups</h2>' +
    button(backView ? "Face" : "Jersey", "turn") +
    button("Done ✓", "back", "chosen") +
    "</div><p>" +
    (picked < 0
      ? "Select a player to inspect or swap."
      : "Select another slot to swap with <b>" +
        p.name +
        "</b> or select again to cancel.") +
    '</p><div class="grid"> <b>Your crew</b><b style="color:coral">Rivals</b>Bench';
  for (let i = 0; i < 5; i++)
    for (let j of [i, i + 5, i + 10])
      list += button(
        (j < 10 ? "<b>" + roles[i] + "</b> &nbsp; " : "") +
          players[ids[j]].name,
        "slot" + j,
        picked === j ? "chosen" : "",
      );
  ui.innerHTML =
    list +
    "</div><h3>" +
    p.name +
    " &nbsp; <b>" +
    overall(p.overall) +
    " OVR</b> &nbsp; " +
    size(p) +
    "</h3><p>" +
    p.positions +
    " &nbsp; • &nbsp; OFF " +
    overall(p.offense) +
    " / DEF " +
    overall(p.defense) +
    '</p><p class="legend">Five-star scale &nbsp; <span class="bonus">★</span> Sixth star = bonus</p><div class="stats">' +
    Object.values(p)
      .slice(7)
      .map((v, i) => '<div class="row">' + attrs[i] + stars(v) + "</div>")
      .join("") +
    "</div></div>";
}
function help(paused = false) {
  mode = paused ? "pause" : "help";
  ui.innerHTML =
    '<div class="modal"><h2>' +
    (paused ? "Timeout" : "Street rules") +
    "</h2><p>First to 21 wins. Touchdowns score 7. " +
    (house
      ? "Four downs to score from your zero after a score. No safeties. R cycles Dive, Counter, Sweep and Pitch. One per drive. L picks Pitch. P cycles pass pages. The back can throw before crossing the line. Only a blitz frees the QB to run."
      : "Gain 10 yards in four downs. Safeties score 2.") +
    "</p><p><b>1 / 2 / 3</b> &nbsp; Pick a play. 4 toggles a center route before the snap. H opens hot routes. Tap 1–4 to cycle each route, then H to finish<br><b>Space</b> &nbsp; Snap or skip result<br><b>WASD / Arrows</b> &nbsp; Move &nbsp; <b>Shift</b> &nbsp; Sprint</p><p><b>Offense</b> &nbsp; Throw to WR (1 or 2), RB (3) or released center (4) before crossing the blue line. Hold Shift while pressing a receiver number to lob, or tap V then the number. Tap Space as the ring turns gold to catch or swat. Space to juke or spring off a wall, Q to truck.</p><p><b>Defense</b> &nbsp; 4 sets line depth. B sends the lineman at any time. Crossing the line also starts a blitz. E switches defenders. Aim with WASD or arrows and press Space to dive.</p><p><b>C</b> &nbsp; Auto or wide camera &nbsp; <b>Esc</b> &nbsp; Pause</p>" +
    button(paused ? "Resume" : "Back", "back", "primary") +
    (paused ? button("Quit match", "quit") : "") +
    "</div>";
}
let lobArmed = false;
function start() {
  lobArmed = false;
  game = new Match(ids, Math.random, house);
  mode = "play";
  signature = "";
  keys.clear();
  beep(240);
}
ui.onclick = (e) => {
  let id = e.target.closest("button")?.dataset.do;
  if (!id) return;
  sound();
  beep(440);
  if (id === "rules") {
    house = !house;
    menu();
  }
  if (id === "play") start();
  if (id === "help") help();
  if (id === "teams") teams();
  if (id === "camera") {
    close = !close;
    signature = "";
  }
  if (id === "pause") help(true);
  if (id === "back" || id === "quit") {
    if (mode === "pause" && id === "back") {
      mode = "play";
      signature = "";
    } else menu();
  }
  if (id === "turn") {
    backView = !backView;
    teams();
  }
  if (id.startsWith("slot")) {
    let j = +id.slice(4);
    if (picked === -1) {
      chosen = ids[j];
      picked = j;
    } else {
      [ids[picked], ids[j]] = [ids[j], ids[picked]];
      picked = -1;
    }
    teams();
  }
  if (id === "prev" || id === "next") {
    chosen = (chosen + (id === "next" ? 1 : 14)) % 15;
    menu();
  }
  if (id.startsWith("key")) game.action(id.slice(3), e.shiftKey);
  e.target.closest("button")?.blur();
};
function movement() {
  const side = game.attack ? -1 : 1;
  const axis = (a, b) => Number(keys.has(a) || keys.has(b));
  return {
    x: side * (axis("a", "arrowleft") - axis("d", "arrowright")),
    z: side * (axis("w", "arrowup") - axis("s", "arrowdown")),
  };
}
onkeydown = (e) => {
  let k = gameKey(e);
  if (e.repeat) return;
  if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k))
    e.preventDefault();
  keys.add(k);
  sound();
  if (k === "escape") {
    if (mode === "play") help(true);
    else if (mode === "pause") {
      mode = "play";
      signature = "";
    } else menu();
    return;
  }
  if (mode === "play") {
    if (k === "c") {
      close = !close;
      signature = "";
    }
    const throwing =
      game.phase === "live" &&
      !game.attack &&
      !game.flight &&
      !game.exchange &&
      !game.crossed &&
      !game.passed;
    if (throwing && k === "v") lobArmed = !lobArmed;
    if (throwing && /^[1-4]$/.test(k)) {
      e.preventDefault();
      game.action(k, wantsLob(e, keys.has("shift"), lobArmed));
      if (game.flight) {
        lobArmed = false;
        if (game.flight.lob) beep(560, 0.09);
      } else if (k === "4" && !game.release) game.message("Center blocking");
      else game.message("Pass unavailable");
    } else game.action(k, e.shiftKey, movement());
    if (k === " ") beep(180);
  } else if (mode === "home" && (k === "enter" || k === " ")) {
    e.preventDefault();
    ui.querySelectorAll("nav button")[menuIndex].click();
  } else if (mode === "home" && (k === "arrowdown" || k === "arrowup")) {
    highlight(menuIndex + (k === "arrowdown" ? 1 : -1));
    beep(360, 0.04);
  } else if (mode === "home" && k.startsWith("arrow"))
    $(k === "arrowleft" ? "[data-do=prev]" : "[data-do=next]").click();
};
onkeyup = (e) => keys.delete(gameKey(e));
onblur = () => {
  keys.clear();
  if (mode === "play") help(true);
};
function hud() {
  let g = game,
    p = g.user,
    ready = g.phase === "ready";
  if (ready || g.phase === "dead") lobArmed = false;
  const lobReady = lobArmed || keys.has("shift");
  let key = [
    lobReady,
    g.editRoutes,
    ...g.routes,
    g.phase,
    g.note,
    g.call,
    g.page,
    g.runType,
    g.drop,
    g.exchange,
    g.pitch,
    g.handoff,
    g.runUsed,
    g.release,
    g.blitz,
    g.crossed,
    p.id,
    g.passed,
    !!g.flight,
    g.flight?.attempt?.id,
    g.flight && g.flight.duration - g.flight.age <= CATCH_WINDOW,
    g.attack,
    ...g.score,
  ].join();
  if (key !== signature) {
    signature = key;
    if (g.phase === "over") {
      labels.innerHTML = "";
      ui.innerHTML =
        '<div class="modal"><h2>' +
        (g.score[0] > g.score[1] ? "You win" : "Rivals win") +
        "</h2><h2><b>" +
        g.score.join(" – ") +
        "</b></h2>" +
        button("Rematch", "play", "primary") +
        button("Main menu", "quit") +
        "</div>";
      return;
    }
    if (g.phase === "dead") beep(g.note.includes("Touchdown") ? 690 : 96, 0.34);
    let plays = g.attack
      ? ["Man", "Blitz", "Zone"]
      : calls.slice(g.page * 3, g.page * 3 + 3);
    let info = ready
      ? (!g.attack ? button("P · " + (g.page + 1) + "/3", "keyp") : "") +
        plays
          .map((v, i) =>
            button(
              diagram(g.attack ? i : i + g.page * 3, g.attack) +
                (i + 1) +
                " " +
                v,
              "key" + (i + 1),
              !g.exchange && g.call === i ? "chosen" : "",
            ),
          )
          .join("") +
        (g.attack
          ? button(
              g.drop ? "4 DL Deep" : "4 DL Line",
              "key4",
              g.drop ? "chosen" : "",
            )
          : "") +
        (!g.attack && !g.exchange
          ? button(
              g.release ? "4 C Route" : "4 C Block",
              "key4",
              g.release ? "chosen" : "",
            )
          : "") +
        (!g.attack && !g.exchange
          ? button("H Routes", "keyh", g.routes.some(Boolean) ? "chosen" : "")
          : "") +
        (!g.attack && house && !g.runUsed
          ? button(
              g.runType < 0 ? "R Runs" : "R " + runs[g.runType],
              "keyr",
              g.exchange ? "chosen" : "",
            )
          : "") +
        button("[Space] Snap", "key ")
      : g.phase === "dead"
        ? (g.result ? g.result + "   /   " : "") + "Space • Next play"
        : g.flight && !g.flight.lateral
          ? g.flight.attempt
            ? g.flight.timed
              ? "Timed"
              : "Early"
            : (g.flight.lob ? "Lob · " : "") +
              (g.attack ? "E Switch · Space Swat" : "Space Catch") +
              (g.flight.duration - g.flight.age <= CATCH_WINDOW
                ? " · NOW"
                : " · Wait for gold")
          : g.attack
            ? (!g.blitz && !g.passed && !g.crossed ? "B Blitz &nbsp; " : "") +
              "E Switch &nbsp; Space Dive &nbsp; Shift Sprint"
            : g.exchange
              ? "Exchange • Take control of the back"
              : !g.passed && !g.crossed && !g.flight
                ? g
                    .targets()
                    .map((p) => roles[p.slot] + " " + p.slot)
                    .join(" / ") +
                  (lobReady
                    ? " · LOB READY &nbsp; "
                    : " · Shift or V Lob &nbsp; ") +
                  (g.carrier !== g.off[0]
                    ? "Run or pass"
                    : house && !g.blitz
                      ? "QB behind line"
                      : "Scramble open")
                : "Space Juke &nbsp; Q Truck &nbsp; Shift Sprint";
    if (ready && g.editRoutes) {
      info =
        button("H Done", "keyh", "chosen") +
        g.off
          .slice(1)
          .map((r) =>
            button(
              r.slot +
                " " +
                roles[r.slot] +
                " · " +
                (r.slot === 4 && !g.release
                  ? "Block"
                  : adjustments[g.routes[r.slot]]),
              "key" + r.slot,
              g.routes[r.slot] ? "chosen" : "",
            ),
          )
          .join("") +
        button("[Space] Snap", "key ");
    }
    ui.innerHTML =
      `<section id="score"><div class="side crew ${g.attack ? "" : "possession"}">Crew <strong>${g.score[0]}</strong></div>
      <div class="down"><small>${g.attack ? "DEFENSE" : "OFFENSE"}  /  TO 21</small><div>${["", "1st", "2nd", "3rd", "4th"][g.down]} & ${house ? Math.ceil(LENGTH - g.spot) + " YD" : g.marker === LENGTH ? "Goal" : Math.ceil(g.marker - g.spot)}</div></div>
      <div class="side rivals ${g.attack ? "possession" : ""}"><strong>${g.score[1]}</strong> Rivals</div></section>
      <div id="pause">${button(close ? "C · Auto" : "C · Wide", "camera")}${button("II", "pause")}</div><div id="bottom">` +
      info +
      '</div><div id="meter">' +
      p.name +
      '<meter id="gas" max="1"></meter></div>' +
      (g.note ? '<div id="banner" class="callout">' + g.note + "</div>" : "");
  }
  if ($("#gas")) {
    $("#gas").value = p.energy;
  }
}
await Promise.all(
  ["Anton", "Barlow", "Varsity", "Marker"].map((font) =>
    document.fonts.load("30px " + font),
  ),
);
document.documentElement.style.setProperty(
  "--concrete",
  "url(" + wall.src + ")",
);
const site = west(scene);
const fill = new T.DirectionalLight(0xfff4ea, 1.02);
fill.position.set(2, 2, 5);
scene.add(fill);
let ball = pigskin(scene);
const cache = new Map();
function model(id, away) {
  let key = id + ":" + Number(away);
  if (!cache.has(key)) cache.set(key, athlete(scene, players[id], id, away));
  return cache.get(key);
}
function line(color) {
  let m = new T.Mesh(
    new T.PlaneGeometry(EDGE * 2, 0.115),
    new T.MeshBasicMaterial({ color }),
  );
  scene.add(m);
  m.rotation.x = -Math.PI / 2;
  return m;
}
const scrimmage = line(0x32cfff),
  marker = line(0xffca14),
  ring = new T.Mesh(
    new T.RingGeometry(0.69, 0.79, 40),
    new T.MeshBasicMaterial({ color: 0xffb421, side: T.DoubleSide }),
  );
scene.add(ring);
ring.rotation.x = -Math.PI / 2;
const point = new T.Vector3();
const routes = colors.map((color) => routeMark(scene, color));
const landing = landingMark(scene);
function preview(g) {
  for (let [i, line] of routes.entries()) {
    line.visible =
      mode === "play" &&
      g.phase === "ready" &&
      !g.attack &&
      !g.exchange &&
      (i < 3 || g.release);
    if (
      g?.exchange &&
      i === 2 &&
      mode === "play" &&
      g.phase === "ready" &&
      !g.attack
    )
      line.visible = true;
    if (!line.visible) continue;
    const p = g.off[i + 1];
    let points = [[p.x, p.z]];
    if (g.exchange) {
      const lane = lanes[g.runType];
      points.push(
        g.pitch ? [-6, g.spot - 4] : [0, g.spot - 3],
        [lane, g.spot + 1],
        [lane, g.spot + 9],
      );
    } else points.push(...g.path(p));
    line.trace(points.map(([x, z]) => [x, Math.min(z, LENGTH + 2)]));
  }
}
function follow(m) {
  m.chest.add(ball);
  ball.position.set(0, 0, 0);
  ball.rotation.set(0.55, -0.25, -0.4);
}
function showLabel(p, content, index) {
  let tag =
    labels.children[index] ||
    labels.appendChild(document.createElement("span"));
  tag.textContent = content;
  if (content.includes(" • ")) {
    const icon = document.createElement("i");
    icon.textContent = p.slot;
    icon.style.background = colors[p.slot - 1];
    tag.replaceChildren(icon, roles[p.slot] + " • " + p.name);
  }
  point
    .set(p.x, p.height / 36 + p.elevation + (p.receiving ? 0.53 : 0.25), p.z)
    .project(camera);
  tag.style.left = (point.x + 1) * 50 + "%";
  tag.style.top = (1 - point.y) * 50 + "%";
}
function draw(dt) {
  cache.forEach((m) => (m.root.visible = false));
  preview(game);
  landing.update(mode === "play" && game?.flight, CATCH_WINDOW);
  let playing = mode === "play" || mode === "pause";
  scrimmage.visible = marker.visible = ring.visible = playing;
  fill.visible = mode === "teams";
  if (!playing) {
    let m = model(chosen, ids.indexOf(chosen) >= 5 && ids.indexOf(chosen) < 10);
    let offset = mode === "teams" ? 0.55 : 0.44;
    m.root.visible = true;
    m.root.rotation.z = 0;
    m.root.position.set(0, 0, 32);
    m.root.rotation.y =
      mode === "teams"
        ? backView
          ? Math.PI
          : 0.06 + 0.24 * Math.sin(clock * 0.7)
        : -0.63;
    m.pose(clock, { vx: 0, vz: mode === "teams" ? 0 : 7 }, true, true);
    follow(m);
    camera.position.set(
      -0.24,
      0.46,
      32 + Math.max(mode === "teams" ? 3.06 : 2.62, 2.04 / camera.aspect),
    );
    camera.lookAt(0, mode === "teams" ? 1.02 : 0.96, 32);
    if (mode === "teams") {
      const focus = m.head.getWorldPosition(new T.Vector3());
      focus.y += backView ? -0.33 : 0.025;
      camera.position
        .copy(focus)
        .add(
          new T.Vector3(
            0,
            0.025,
            Math.max(backView ? 1.44 : 1.04, 1.3 / camera.aspect),
          ),
        );
      camera.lookAt(focus);
    }
    camera.setViewOffset(
      innerWidth,
      innerHeight,
      (-innerWidth * offset) / 2,
      0,
      innerWidth,
      innerHeight,
    );
  } else {
    let g = game,
      c = g.carrier,
      f = g.flight,
      u = g.user;
    camera.clearViewOffset();

    const { x, y, z } = f ? ballAt(f) : (g.loose ?? c);
    trackPlay(camera, g, x, z, close, dt);
    marker.visible =
      scrimmage.visible =
      ring.visible =
        g.phase === "ready" || g.phase === "live";
    const focus = f && !g.attack ? f.target : u;
    ring.position.set(focus.x, 0.029, focus.z);
    ring.material.color.setHex(
      f && !f.lateral && f.duration - f.age > CATCH_WINDOW
        ? 0xfff6de
        : 0xffb421,
    );
    scrimmage.position.set(0, 0.018, g.spot);
    if (house) marker.visible = false;
    marker.position.set(0, 0.018, g.marker);
    let count = 0;
    for (let p of g.all) {
      let m = model(p.id, p.team === 1);
      m.root.visible = true;
      m.root.position.set(
        p.x,
        p.wall ? Math.sin((p.wall * Math.PI) / 0.4) * 0.83 : p.elevation,
        p.z,
      );
      m.root.rotation.order = "YXZ";
      const speed = Math.hypot(p.vx, p.vz);
      const lateral =
        p.vx * Math.cos(m.root.rotation.y) - p.vz * Math.sin(m.root.rotation.y);
      const lean = p.wall
        ? Math.sign(p.x) * 0.45
        : speed > 2 && !p.stun
          ? T.MathUtils.clamp(-lateral * 0.045, -0.19, 0.19)
          : 0;
      m.root.rotation.z =
        g.phase === "ready"
          ? 0
          : T.MathUtils.lerp(m.root.rotation.z, lean, 1 - Math.exp(-dt * 14));
      let angle =
        Math.hypot(p.vx, p.vz) > 0.65
          ? Math.atan2(p.vx, p.vz)
          : g.off.includes(p)
            ? 0
            : Math.PI;
      if (p.contactYaw != null) angle = p.contactYaw;
      if (g.phase === "ready") m.root.rotation.y = angle;
      else if (
        !(p.stun && g.phase === "dead") &&
        !p.throwing &&
        !p.intercept &&
        !p.receiving &&
        !p.pocket
      )
        m.root.rotation.y +=
          Math.atan2(
            Math.sin(angle - m.root.rotation.y),
            Math.cos(angle - m.root.rotation.y),
          ) *
          (1 - Math.exp(-dt * 18));
      if (p.fall) {
        m.root.position.y = 0;
        m.root.rotation.z = 0;
      }
      p.intercept =
        g.phase === "dead" && g.note === "Picked off" && p === c
          ? 2.2 - g.timer + 0.001
          : 0;
      p.receiving =
        f &&
        (p === f.target || p.playingBall || p.swatting) &&
        f.duration - f.age < 0.28;
      p.giving =
        g.handoff && g.exchange && g.phase === "live" && p === c
          ? T.MathUtils.smoothstep(g.time, 0, 0.36)
          : 0;
      p.pocket =
        p === c &&
        !f &&
        !g.crossed &&
        !g.passed &&
        p.slot === 0 &&
        (g.phase === "ready" || g.phase === "live");
      if (p.throwing) angle = p.throwAngle;
      if (p.pocket) angle = 0.13 * Math.sin(clock * 2.1);
      p.reachTime = p.receiving ? f.duration - f.age : 0;
      if (!p.secure) p.reachTurn = 0;
      if (p.receiving) {
        const toBall = Math.atan2(f.x - p.x, f.z - p.z);
        const delta = Math.atan2(
          Math.sin(toBall - angle),
          Math.cos(toBall - angle),
        );
        p.reachTurn = T.MathUtils.clamp(delta, -1.35, 1.35);
        angle = speed < 1 ? toBall : angle + 0.23 * p.reachTurn;
      }
      if (p.intercept) angle = Math.PI;
      if (p.throwing || p.pocket || p.receiving || p.intercept)
        m.root.rotation.y +=
          Math.atan2(
            Math.sin(angle - m.root.rotation.y),
            Math.cos(angle - m.root.rotation.y),
          ) *
          (1 - Math.exp(-dt * 24));
      p.celebrate =
        g.phase === "dead" && g.note.includes("Touchdown") && p === c;
      const inHand = p === c && (!f || f.age < 0.11) && !g.loose;
      m.pose(clock, p, inHand, false, g.phase === "ready");
      if (inHand) follow(m);
      if (g.phase === "live" || g.phase === "ready") {
        if (
          !g.attack &&
          !g.passed &&
          !g.exchange &&
          !g.flight &&
          p !== c &&
          !g.crossed &&
          g.off.includes(p) &&
          p.slot > 0 &&
          p.slot < (g.release ? 5 : 4)
        )
          showLabel(
            p,
            "[" + p.slot + "] " + roles[p.slot] + " • " + p.name,
            count++,
          );
        else if (p === focus || (p === c && !f)) showLabel(p, p.name, count++);
      }
    }
    while (labels.children.length > count) labels.lastChild.remove();
    if (f && f.age >= 0.11) {
      scene.add(ball);
      ball.position.set(x, y, z);
      ball.rotation.set(
        0,
        Math.atan2(f.tx - f.x, f.tz - f.z),
        clock * 26,
        "YXZ",
      );
      ball.scale.setScalar(1.42);
    } else if (g.loose) {
      scene.add(ball);
      const age = 2.2 - g.timer;
      ball.position.set(x, Math.max(0.11, y - 5.364 * age * age), z);
      ball.scale.setScalar(1);
    } else ball.scale.setScalar(1);
    if (mode === "play") hud();
  }
  site.update(dt, clock, { cheer: playing && game.phase === "dead" ? 0.8 : 0 });
  renderer.render(scene, camera);
}
menu();
let last = performance.now(),
  elapsed = 0;
function frame(now) {
  let dt = Math.min(0.12, (now - last) / 1000);
  last = now;
  if (mode !== "pause") clock += dt;
  if (mode === "play") {
    elapsed += dt;
    const { x, z } = movement();
    while (elapsed >= 1 / 90) {
      game.step(1 / 90, x, z, keys.has("shift"));
      elapsed -= 1 / 90;
    }
  }
  draw(mode === "pause" ? 0 : dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
