// The stickleback game: steering, camera, the other fish and the copepods
import * as THREE from "./three.min.js";
import { addWater, castShadows, inWater, makeLight, makePicture, shared } from "./water.js";
import { addScenery, distanceToLog, EDGE, ground, NEST, random } from "./scenery.js";
import { addTrap } from "./trap.js";
import { makeFish } from "./fish.js";
import { makeSound } from "./sound.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const canvas = document.querySelector("canvas"), page = document.body;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt); // Share of the way to move this frame
const turnTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const heading = (yaw, pitch, out = new THREE.Vector3()) => out.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, powerPreference: "high-performance" }); }
catch (error) { page.className = "failed"; throw error; }

// ---- The pond
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, 1, 0.08, 300);
scene.fog = new THREE.FogExp2(0, 0.01); // Switches on the water effects in water.js
shared.uLight.value = makeLight();
const sunlight = new THREE.DirectionalLight("#fff4d8", 2.6);
sunlight.position.set(0.34, 1, 0.3);
scene.add(new THREE.HemisphereLight("#bdf0e6", "#3a5444", 1.7), sunlight);
const { obstacles, glints, tones, plants } = addScenery(scene);
const trap = addTrap(scene);
castShadows(renderer, scene);
trap.shadowsDone();
const vents = [[-3, 13], [12, -6], [-14, 8], [20, 20], [-24, -4], [4, -18], [30, -8], [-10, -26]].map(([x, z]) => [x, ground(x, z), z]);
const water = addWater(scene, { vents, glints, tones }), picture = makePicture(renderer, water.uSize);

// Keeps a point out of the ground, surface, rocks and logs. The hollow log is open inside.
const keepClear = (p, gap, big = false) => {
  for (const o of obstacles) {
    if (o.a) {
      const { cx, cy, cz, d, inside } = distanceToLog(o, p.x, p.y, p.z), room = o.r * 0.74 - gap;
      if (o.hollow && !inside && !big) continue;
      let want = d;
      if (o.hollow && !big && d < o.r * 0.86) want = Math.min(d, room); else if (d < o.r + gap) want = o.r + gap;
      if (want !== d && d > 0.001) p.set(cx + (p.x - cx) / d * want, cy + (p.y - cy) / d * want, cz + (p.z - cz) / d * want);
    } else {
      const dx = p.x - o.x, dy = (p.y - o.y) / o.squash, dz = p.z - o.z, d = Math.hypot(dx, dy, dz), r = o.r + gap;
      if (d < r && d > 0.001) p.set(o.x + dx / d * r, o.y + dy / d * r * o.squash, o.z + dz / d * r);
    }
  }
  const nx = p.x - NEST.x, nz = p.z - NEST.z, n = Math.hypot(nx, p.y - ground(NEST.x, NEST.z), nz);
  if (n < 0.6 + gap) p.y += 0.6 + gap - n;
  p.y = clamp(p.y, ground(p.x, p.z) + gap, -gap * 1.2);
};

// ---- Fish
const newFish = (more) => ({ at: new THREE.Vector3(), yaw: 0, pitch: 0, roll: 0, size: 1, speed: 1, phase: Math.random() * 9, fins: Math.random() * 9, strength: 0.5, bend: 0, turning: 0, red: 0, colour: 1, ...more });
const me = newFish({ at: new THREE.Vector3(1, -6.2, 1), yaw: 0.25, red: 0, speed: 0 });
const SHOALS = [[-3, 7], [10, -12], [-20, 14], [18, 14], [0, 30], [-4, -6], [24, -4], [-16, -18], [6, 11]].map(([x, z]) => ({ at: new THREE.Vector3(x, -6, z), goal: new THREE.Vector3(x, -6, z), wait: 0 }));
// A few sticklebacks are already in the trap
const caught = { at: trap.at.clone(), caught: true };
const others = Array.from({ length: 54 }, (_, i) => {
  const shoal = SHOALS[i % SHOALS.length], from = new THREE.Vector3(random(-3, 3), random(-1.3, 1.3), random(-3, 3));
  return newFish({ shoal, from, at: shoal.at.clone().add(from), yaw: random(0, 6.28), size: random(0.62, 0.9), colour: random(0.05, 0.4), red: 0, beat: random(0, 9), fright: 0 });
});
for (let i = 0; i < 4; i++) { const from = new THREE.Vector3(0.5 * Math.sin(i * 1.6), i * 0.3 - 0.5, 0.5 * Math.cos(i * 1.6)); others.push(newFish({ shoal: caught, from, at: trap.at.clone().add(from), yaw: i * 1.6, size: 0.65 + i * 0.06, colour: 0.1 * i, beat: i, fright: 0 })); }
const fish = makeFish(scene, 1), crowd = makeFish(scene, others.length, { crowd: true }), ahead = new THREE.Vector3(), aim = new THREE.Vector3();

// Moves a fish along its heading and works out how its body bends
const swim = (f, dt) => {
  f.at.addScaledVector(heading(f.yaw, f.pitch, ahead), f.speed * dt);
  const effort = clamp(f.speed / 7, 0, 1);
  f.phase += (4 + f.speed * 2.6) * dt;
  f.fins += (11 - effort * 5) * dt;
  f.strength += (0.28 + effort * 0.95 - f.strength) * ease(5, dt);
  f.bend += (clamp(f.turning * 0.16, -0.45, 0.45) - f.bend) * ease(6, dt);
};

const moveOthers = (dt, time) => {
  for (const s of SHOALS) {
    s.wait -= dt;
    const lost = s.at.distanceTo(me.at) > 15 && s.goal.distanceTo(me.at) > 15;
    if (s.wait < 0 || s.at.distanceTo(s.goal) < 1 || (lost && s.wait < 22)) {
      // Shoals tend to wander near the player
      const near = lost || Math.random() < 0.7, a = Math.random() * 6.28, r = near ? 3 + Math.random() * 10 : Math.sqrt(Math.random()) * 30;
      let x = Math.cos(a) * r + (near ? me.at.x : 0), z = Math.sin(a) * r + (near ? me.at.z : 0);
      const out = Math.max(1, Math.hypot(x, z) / 34);
      x /= out; z /= out;
      s.goal.set(x, clamp(ground(x, z) * (0.3 + Math.random() * 0.45), -9, -1.5), z);
      s.wait = 30;
    }
    s.at.lerp(aim.copy(s.goal).sub(s.at).setLength(1.2 * dt).add(s.at), 1);
  }
  for (const f of others) {
    f.beat += dt;
    if (f.shoal.caught) f.from.set(Math.sin(f.beat * 0.45 + f.size * 40), Math.sin(f.beat * 0.3 + f.size * 70) * 0.8, Math.cos(f.beat * 0.4 + f.size * 40)).multiplyScalar(0.8);
    aim.copy(f.shoal.at).add(f.from).sub(f.at);
    const gap = aim.length(), close = f.at.distanceTo(me.at);
    // They dart off when the player charges at them
    if (close < 2.6 && me.speed > 4.5 && !f.shoal.caught) f.fright = 1.1;
    if (close < (f.fright > 0 ? 7 : 0.8)) aim.copy(f.at).sub(me.at).setLength(3);
    f.fright = Math.max(0, f.fright - dt);
    const turn = turnTo(f.yaw, Math.atan2(aim.x, aim.z)), want = clamp(turn * 2, -2.5, 2.5) * (f.fright ? 2 : 1);
    f.turning += (want - f.turning) * ease(4, dt);
    f.yaw += f.turning * dt;
    f.pitch += (clamp(Math.atan2(aim.y, Math.hypot(aim.x, aim.z)), -0.5, 0.5) * (gap > 0.6 ? 1 : 0) - f.pitch) * ease(2, dt);
    // Sticklebacks swim in little bursts
    const burst = 0.5 + 0.5 * Math.sin(f.beat * 1.7);
    f.speed += ((f.fright ? 5.5 : clamp(gap * 0.5, 0.15, 2.2) * (0.4 + burst)) - f.speed) * ease(f.fright ? 9 : 2, dt);
    swim(f, dt);
    passTrout(f.at, 0.2);
    keepClear(f.at, 0.2);
    trap.pass(f.at, 0.2);
  }
};

// ---- Rainbow trout: big, calm and not interested in sticklebacks
const TROUT = 2, trout = Array.from({ length: TROUT }, (_, i) => {
  const a = (i / TROUT) * 6.28 + 0.9, r = 14 + i * 3;
  return newFish({ at: new THREE.Vector3(Math.sin(a) * r, -5, Math.cos(a) * r), yaw: a + 1.5, size: 3 + (i / (TROUT - 1)), goal: new THREE.Vector3(Math.cos(a) * 12, -4.5, Math.sin(a) * 12), wait: 20, pace: 1.1 + (i % 3) * 0.3 });
});
const bigFish = makeFish(scene, TROUT, { trout: true }), nose = new THREE.Vector3();
const moveTrout = (dt) => {
  for (const f of trout) {
    f.wait -= dt;
    if (f.wait < 0 || f.at.distanceTo(f.goal) < 4) {
      const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 30, x = Math.cos(a) * r, z = Math.sin(a) * r;
      f.goal.set(x, ground(x, z) * (0.3 + Math.random() * 0.4), z);
      f.wait = 35;
    }
    // Look a little way ahead, and bend the path around anything there
    aim.copy(f.goal).sub(f.at).setLength(1);
    nose.copy(f.at).addScaledVector(heading(f.yaw, f.pitch, ahead), 3);
    const x = nose.x, y = nose.y, z = nose.z;
    keepClear(nose, 0.9, true);
    trap.pass(nose, 1);
    aim.x += (nose.x - x) * 1.5; aim.y += (nose.y - y) * 1.5; aim.z += (nose.z - z) * 1.5;
    for (const o of trout) if (o !== f && o.at.distanceTo(f.at) < 4) aim.addScaledVector(nose.copy(f.at).sub(o.at).setLength(1), 0.9);
    const turn = clamp(turnTo(f.yaw, Math.atan2(aim.x, aim.z)), -0.7, 0.7);
    f.turning += (turn - f.turning) * ease(1.5, dt);
    f.yaw += f.turning * dt;
    f.pitch += (clamp(Math.atan2(aim.y, Math.hypot(aim.x, aim.z)), -0.3, 0.3) - f.pitch) * ease(0.8, dt);
    f.roll += (f.turning * 0.15 - f.roll) * ease(2, dt);
    f.speed += (f.pace - f.speed) * ease(1, dt);
    f.at.addScaledVector(heading(f.yaw, f.pitch, ahead), f.speed * dt);
    f.phase += (1.6 + f.speed * 1.5) * dt;
    f.fins += 1.8 * dt;
    f.strength = 0.6;
    f.bend += (clamp(f.turning * 0.3, -0.3, 0.3) - f.bend) * ease(2, dt);
    keepClear(f.at, 0.6, true);
    trap.pass(f.at, 0.6);
  }
};
// Nothing swims through a trout: points too close to one are moved to its side
const passTrout = (p, gap) => {
  for (const f of trout) {
    heading(f.yaw, f.pitch, ahead);
    nose.copy(p).sub(f.at);
    nose.addScaledVector(ahead, -clamp(nose.dot(ahead), -0.3 * f.size, 0.38 * f.size));
    const d = nose.length(), want = f.size * 0.095 + gap;
    if (d < want && d > 0.001) p.addScaledVector(nose, want / d - 1);
  }
};

// ---- Copepods: the red pigment in them is what colours a male's throat
const copepod = () => {
  const body = new THREE.SphereGeometry(0.035, 10, 8).scale(0.75, 0.75, 1.5), parts = [body];
  for (const s of [-1, 1]) {
    parts.push(new THREE.CylinderGeometry(0.002, 0.004, 0.1, 4).rotateZ(Math.PI / 2 - s * 0.35).translate(s * 0.05, 0.01, 0.045));
    parts.push(new THREE.SphereGeometry(0.014, 6, 5).scale(0.8, 0.8, 1.6).translate(s * 0.022, -0.005, -0.055));
  }
  parts.push(new THREE.ConeGeometry(0.012, 0.08, 5).rotateX(-Math.PI / 2).translate(0, 0, -0.085));
  const g = new THREE.BufferGeometry(), flat = parts.map((p) => p.toNonIndexed());
  for (const k of ["position", "normal"]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(flat.flatMap((p) => [...p.attributes[k].array])), 3));
  return g;
};
const SWARM = 9, swarms = Array.from({ length: 24 }, () => ({ at: new THREE.Vector3(), left: 0, back: 0 }));
const prey = swarms.flatMap((swarm) => Array.from({ length: SWARM }, () => ({ swarm, at: new THREE.Vector3(), go: new THREE.Vector3(), hop: 0, eaten: true, turn: Math.random() * 6 })));
const preyMesh = new THREE.InstancedMesh(copepod(), inWater(new THREE.MeshLambertMaterial({ color: "#ff5a26", emissive: "#ff4a14", emissiveIntensity: 1.5 })), prey.length);
preyMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
preyMesh.frustumCulled = false;
scene.add(preyMesh);
const fill = (swarm, x, z, y) => {
  for (let tries = 0; x === undefined || tries < 1; tries++) {
    if (x !== undefined) break;
    const a = Math.random() * 6.28, r = 6 + Math.sqrt(Math.random()) * 30, px = Math.cos(a) * r, pz = Math.sin(a) * r;
    if (Math.hypot(px - me.at.x, pz - me.at.z) > 9 || tries > 20) { x = px; z = pz; }
  }
  swarm.at.set(x, y ?? ground(x, z) * (0.25 + Math.random() * 0.5), z);
  keepClear(swarm.at, 0.8);
  swarm.left = SWARM;
  for (const p of prey) if (p.swarm === swarm) { p.eaten = false; p.at.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(2.2).add(swarm.at); }
};
swarms.forEach((s, i) => fill(s, ...[[2.6, 7, -6], [-2, 13], [9, 4], [-8, 2]][i] ?? []));

const mouth = new THREE.Vector3(), dummy = new THREE.Object3D();
let eaten = 0;
const movePrey = (dt) => {
  mouth.copy(me.at).addScaledVector(heading(me.yaw, me.pitch, ahead), 0.45);
  prey.forEach((p, i) => {
    if (!p.eaten) {
      p.hop -= dt;
      if (p.hop < 0) { p.hop = 0.5 + Math.random() * 1.6; p.go.copy(p.swarm.at).sub(p.at).multiplyScalar(0.5).add(dummy.position.set(Math.random() - 0.5, Math.random() - 0.35, Math.random() - 0.5)).setLength(1.5); p.turn = Math.atan2(p.go.x, p.go.z); }
      p.at.addScaledVector(p.go, dt);
      p.go.multiplyScalar(Math.exp(-5 * dt));
      const d = p.at.distanceTo(mouth);
      if (d < 1.3) p.at.lerp(mouth, ease(9 * (1 - d / 1.3) + 1, dt)); // Sucked in
      if (d < 0.26) {
        p.eaten = true;
        eaten++;
        me.red = Math.min(1, me.red + 0.04); // Full after 25
        sound.eat();
        puff(mouth);
        if (--p.swarm.left === 0) p.swarm.back = 12;
      }
    }
    dummy.position.copy(p.at);
    dummy.rotation.set(0, p.turn, 0);
    dummy.scale.setScalar(p.eaten ? 0 : clamp(p.at.distanceTo(mouth) * 2, 0.35, 1));
    dummy.updateMatrix();
    preyMesh.setMatrixAt(i, dummy.matrix);
  });
  preyMesh.instanceMatrix.needsUpdate = true;
  for (const s of swarms) if (s.left === 0 && (s.back -= dt) < 0) fill(s);
};

// Little sparks when something is eaten
const SPARKS = 60, sparkAt = new Float32Array(SPARKS * 3), sparkLife = new Float32Array(SPARKS), sparkGo = Array.from({ length: SPARKS }, () => new THREE.Vector3());
const sparkShape = new THREE.BufferGeometry();
sparkShape.setAttribute("position", new THREE.BufferAttribute(sparkAt, 3));
sparkShape.setAttribute("life", new THREE.BufferAttribute(sparkLife, 1));
const sparks = new THREE.Points(sparkShape, new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uSize: water.uSize },
  vertexShader: "uniform float uSize; attribute float life; varying float vL; void main() { vL = life; vec4 v = viewMatrix * vec4(position, 1.); gl_PointSize = uSize * .05 * life / max(-v.z, .1); gl_Position = projectionMatrix * v; }",
  fragmentShader: "varying float vL; void main() { float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(2.4, 1.1, .3) * exp(-d * d * 4.) * vL * smoothstep(1., .8, d), 1.); }",
}));
sparks.frustumCulled = false;
sparks.renderOrder = 5;
scene.add(sparks);
let spark = 0;
const puff = (at) => { for (let k = 0; k < 6; k++) { spark = (spark + 1) % SPARKS; at.toArray(sparkAt, spark * 3); sparkLife[spark] = 1; sparkGo[spark].set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).multiplyScalar(2).addScaledVector(ahead, me.speed * 0.7); } };
const moveSparks = (dt) => {
  for (let i = 0; i < SPARKS; i++) {
    sparkLife[i] = Math.max(0, sparkLife[i] - dt * 1.3);
    sparkGo[i].multiplyScalar(Math.exp(-3 * dt));
    sparkAt[i * 3] += sparkGo[i].x * dt; sparkAt[i * 3 + 1] += sparkGo[i].y * dt; sparkAt[i * 3 + 2] += sparkGo[i].z * dt;
  }
  sparkShape.attributes.position.needsUpdate = sparkShape.attributes.life.needsUpdate = true;
};

// ---- Controls
const sound = makeSound(), held = new Set(), pointer = { on: false, x: 0, y: 0 };
const KEYS = { ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", Space: "swim" };
let idle = 0, started = false, lastSpace = -1000;
const begin = () => { if (!started) setTimeout(() => page.classList.add("swimming"), 7000); started = true; idle = 0; sound.wake(); };
const soundButton = document.querySelector("#sound");
const toggleSound = () => { const on = sound.toggle(); soundButton.textContent = on ? "Sound on" : "Sound off"; soundButton.setAttribute("aria-pressed", on); };
addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === "KeyM" && !e.repeat) toggleSound();
  const k = KEYS[e.code];
  if (!k || (e.code === "Space" && e.target.closest?.("a, button"))) return;
  e.preventDefault();
  // Pressing Space twice quickly, and holding it, sprints
  if (k === "swim" && !e.repeat) { if (e.timeStamp - lastSpace < 350) held.add("sprint"); lastSpace = e.timeStamp; }
  held.add(k);
  begin();
});
addEventListener("keyup", (e) => { held.delete(KEYS[e.code]); if (e.code === "Space") held.delete("sprint"); });
addEventListener("blur", () => { held.clear(); pointer.on = false; });
soundButton.addEventListener("click", () => { toggleSound(); soundButton.blur(); });
// Holding the mouse button swims towards the cursor
const point = (e) => { pointer.x = clamp((e.clientX / innerWidth - 0.5) * 3, -1, 1); pointer.y = clamp((0.5 - e.clientY / innerHeight) * 3, -1, 1); };
canvas.addEventListener("pointerdown", (e) => { canvas.setPointerCapture(e.pointerId); pointer.on = true; point(e); begin(); });
canvas.addEventListener("pointermove", point);
for (const k of ["pointerup", "pointercancel"]) canvas.addEventListener(k, () => { pointer.on = false; });

// Stamina is also how red the throat is: eating adds to it, swimming slowly uses it up and sprinting uses it fast
const SWIM_COST = 0.008, SPRINT_COST = 0.1, bar = document.querySelector("#stamina"), level = bar.querySelector("i");
let shown = -1;
const showStamina = () => {
  const now = Math.round(me.red * 200) / 200;
  if (now === shown) return;
  shown = now;
  bar.style.setProperty("--level", now);
  bar.setAttribute("aria-valuenow", Math.round(now * 100));
};
const tooTired = () => { if (!calm) level.parentNode.animate([{ translate: "0" }, { translate: "-5px" }, { translate: "5px" }, { translate: "0" }], 260); };
const steer = (dt) => {
  if (held.has("sprint") && me.red <= 0) { held.delete("sprint"); tooTired(); }
  const side = pointer.on ? pointer.x : held.has("right") - held.has("left"), rise = pointer.on ? pointer.y : held.has("up") - held.has("down"), sprint = held.has("sprint"), going = sprint || pointer.on || held.has("swim");
  me.red = Math.max(0, me.red - (sprint ? SPRINT_COST : going ? SWIM_COST : 0) * dt);
  showStamina();
  idle = side || rise || going ? 0 : idle + dt;
  let turn = -side * 2.1, climb = rise * 0.95;
  // Near the shore the fish turns itself back towards the middle
  const r = Math.hypot(me.at.x, me.at.z), inward = turnTo(me.yaw, Math.atan2(-me.at.x, -me.at.z));
  if (r > EDGE - 12 && Math.abs(inward) > 0.9) turn += Math.sign(inward) * clamp((r - EDGE + 12) / 8, 0, 1) * Math.min(me.speed, 3);
  me.turning += (turn - me.turning) * ease(5, dt);
  me.yaw += me.turning * dt;
  me.pitch += (climb - me.pitch) * ease(rise ? 2.6 : 1.5, dt);
  me.roll += (me.turning * 0.16 - me.roll) * ease(4, dt);
  me.speed += ((sprint ? 7.5 : going ? 2.7 : 0.04) - me.speed) * ease(sprint ? 6 : going ? 3 : 1.6, dt);
  const before = me.at.clone();
  swim(me, dt);
  passTrout(me.at, 0.2);
  keepClear(me.at, 0.24);
  trap.pass(me.at, 0.24);
  const moved = me.at.distanceTo(before) / dt;
  if (moved < me.speed * 0.6) me.speed = Math.min(me.speed, Math.max(0.5, moved)); // Bumped into something
};

// ---- Camera: follows behind, and drifts round to the side while the fish rests
const view = { yaw: me.yaw, pitch: 0, swing: 0, far: 1.75, at: new THREE.Vector3() };
const follow = (dt, time) => {
  const resting = idle > 20;
  if (resting) { if (!calm) view.swing += dt * 0.11; } else view.swing = turnTo(0, view.swing) * (1 - ease(3, dt));
  view.yaw += turnTo(view.yaw, me.yaw) * ease(3.2, dt);
  view.pitch += (me.pitch * 0.75 - view.pitch) * ease(3, dt);
  view.far += ((resting ? 1.75 : 2.05 + clamp(me.speed - 2.5, 0, 5) * 0.16) - view.far) * ease(2, dt);
  const close = Math.cos(view.swing) * 0.5 + 0.5; // 1 behind the fish, 0 in front of it
  heading(view.yaw + view.swing, view.pitch * close, aim);
  camera.position.copy(me.at).addScaledVector(aim, -view.far);
  camera.position.y += 0.08 + 0.52 * close;
  passTrout(camera.position, 0.25);
  keepClear(camera.position, 0.16);
  view.at.copy(me.at).addScaledVector(heading(view.yaw, view.pitch * close, aim), 1.1 * close);
  view.at.y += 0.05 + 0.2 * close;
  camera.lookAt(view.at);
  const fov = 58 + clamp(me.speed - 2.5, 0, 5) * (calm ? 0 : 1.6);
  camera.fov += (fov - camera.fov) * ease(3, dt);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
};

// ---- Drawing
// The sharpness that ran smoothly last time is remembered
let saved = 0;
try { saved = +localStorage.pondDetail; } catch {}
let detail = Math.min(devicePixelRatio, saved || 1.5), slow = { time: 0, frames: 0 };
const resize = () => {
  const most = Math.sqrt(3.7e6 / (innerWidth * innerHeight)); // Sharpness limit for very large screens
  renderer.setPixelRatio(Math.min(detail, most));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  picture.resize();
  stale = false;
};
let stale = true; // Resizing blanks the picture, so it waits until just before the next one is drawn
addEventListener("resize", () => { stale = true; });

const step = (dt) => {
  const time = (shared.uTime.value += dt);
  moveTrout(dt);
  steer(dt);
  moveOthers(dt, time);
  movePrey(dt);
  moveSparks(dt);
  follow(dt, time);
  shared.uFish.value.copy(me.at);
  fish.set(0, me);
  fish.update();
  others.forEach((f, i) => crowd.set(i, f));
  crowd.update();
  trout.forEach((f, i) => bigFish.set(i, f));
  bigFish.update();
  water.update(camera);
  sound.update(me.speed);
};
let last = 0, show = 0;
const frame = (now) => {
  const gap = now - last;
  last = now;
  // Long frames are split up, so that fast fish can't jump through things
  const time = clamp(gap / 1000, 0.001, 0.05), parts = Math.ceil(time / 0.02);
  for (let i = 0; i < parts; i++) step(time / parts);
  show = Math.min(1, show + 0.02);
  if (stale) resize();
  // Plants hidden by the murk don't need drawing, and far ones can be simpler
  for (const p of plants) {
    const away = p.boundingSphere.center.distanceTo(camera.position) - p.boundingSphere.radius;
    p.visible = away < (p.small ? 16 : 36);
    p.geometry = away < 5 ? p.near : p.far;
  }
  picture.render(scene, camera, show);
  // On slower computers the picture is drawn a little less sharply
  if (gap < 200 && show === 1) { slow.time += gap; slow.frames++; }
  if (slow.frames === 90) {
    if (slow.time / 90 > 21 && detail > 0.6) { 
      detail = Math.max(0.6, renderer.getPixelRatio() * clamp(Math.sqrt(1620 / slow.time), 0.7, 0.92));
      stale = true;
      try { localStorage.pondDetail = detail; } catch {}
    }
    slow = { time: 0, frames: 0 };
  }
};
resize();
step(0.016);
picture.render(scene, camera, 0);
page.className = "ready";
renderer.setAnimationLoop(frame);

// For trying things out in the browser's console
export const game = { me, others, trout, trap, held, view, prey, swarms, camera, renderer, step, get eaten() { return eaten; }, get detail() { return renderer.getPixelRatio(); }, begin };
window.pond = Object.assign(game, { plants, picture, scene, setDetail(d) { detail = d; stale = true; } });
