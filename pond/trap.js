// A minnow trap: two halves of silver wire mesh with a funnel at each end, on a yellow rope that leads to the shore
import * as THREE from "./three.min.js";
import { inWater } from "./water.js";
import { ground, TRAP } from "./scenery.js";

// Half outline of the trap, as [distance along it, distance from its middle line]
const HALF = 3.1, END = 1.38, MIDDLE = 1.72, HOLE = 0.5, DEEP = 1.5;
const WALLS = [[[0, MIDDLE], [HALF, END]], [[HALF, END], [HALF - DEEP, HOLE]]].flatMap((wall) => [wall, wall.map(([s, r]) => [-s, r])]);

const build = (position, normal, uv, index) => {
  const g = new THREE.BufferGeometry();
  for (const [name, list, size] of [["position", position, 3], ["normal", normal, 3], ["uv", uv, 2]]) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), size));
  g.setIndex(index);
  return g;
};
const squares = (w, h, index = [], first = 0) => {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = first + j * (w + 1) + i; index.push(k, k + 1, k + w + 1, k + 1, k + w + 2, k + w + 1); }
  return index;
};
// Mesh walls, turned around the middle line. uv counts the squares of the mesh.
const wallShape = () => {
  const position = [], normal = [], uv = [], index = [], CELL = 0.17, around = 48;
  for (const [[s0, r0], [s1, r1]] of WALLS) {
    const long = Math.hypot(s1 - s0, r1 - r0), cells = Math.round((6.283 * Math.max(r0, r1)) / CELL), first = position.length / 3;
    for (let j = 0; j <= 4; j++) for (let i = 0; i <= around; i++) {
      const a = (i / around) * Math.PI * 2, r = r0 + ((r1 - r0) * j) / 4;
      position.push(Math.cos(a) * r, Math.sin(a) * r, s0 + ((s1 - s0) * j) / 4);
      normal.push(Math.cos(a), Math.sin(a), 0);
      uv.push((i / around) * cells, (j / 4) * Math.round(long / CELL));
    }
    squares(around, 4, index, first);
  }
  return build(position, normal, uv, index);
};
// A tube along a list of points
const tube = (points, r, sides = 7) => {
  const position = [], normal = [], uv = [], along = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
  let far = 0;
  points.forEach((p, k) => {
    along.copy(points[Math.min(k + 1, points.length - 1)]).sub(points[Math.max(k - 1, 0)]).normalize();
    u.set(along.y, -along.x, 0.01).cross(along).normalize();
    v.copy(along).cross(u);
    if (k) far += p.distanceTo(points[k - 1]);
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2, n = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
      position.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r);
      normal.push(n.x, n.y, n.z);
      uv.push(i / sides, far / r);
    }
  });
  return build(position, normal, uv, squares(sides, points.length - 1));
};
const ring = (r, z, thick) => tube(Array.from({ length: 49 }, (_, i) => new THREE.Vector3(Math.cos((i / 48) * 6.2832) * r, Math.sin((i / 48) * 6.2832) * r, z)), thick);

const withUv = (fragment) => (shader) => {
  shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = uv;");
  shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vAt;").replace("#include <color_fragment>", fragment);
};

export const addTrap = (scene) => {
  const trap = new THREE.Object3D(), side = { x: Math.sin(TRAP.turn), z: Math.cos(TRAP.turn) };
  const front = ground(TRAP.x + side.x * 2.5, TRAP.z + side.z * 2.5), back = ground(TRAP.x - side.x * 2.5, TRAP.z - side.z * 2.5);
  trap.position.set(TRAP.x, Math.max((front + back) / 2, ground(TRAP.x, TRAP.z)) + MIDDLE - 0.15, TRAP.z);
  trap.rotation.set(Math.atan2(back - front, 5), TRAP.turn, 0, "YXZ");

  const silver = { color: "#9fb0b4", roughness: 0.28, metalness: 0.3, side: THREE.DoubleSide };
  const metal = inWater(new THREE.MeshStandardMaterial(silver));
  const wire = inWater(new THREE.MeshStandardMaterial({ ...silver, transparent: true, depthWrite: false }), withUv(`
    vec2 cell = abs(fract(vAt) - .5), soft = fwidth(vAt);
    vec2 line = smoothstep(.5 - .05 - soft, .5 - .05 + soft * .5, cell);
    // Far away the wires are too thin to see one by one, so they blend into a silvery film
    diffuseColor.a = mix(max(line.x, line.y), .24, smoothstep(.25, .8, max(soft.x, soft.y)));`), "wire");
  const walls = new THREE.Mesh(wallShape(), wire);
  walls.renderOrder = 2;
  trap.add(walls);
  for (const [r, z, thick] of [[MIDDLE, 0.05, 0.045], [MIDDLE, -0.05, 0.045], [END, HALF, 0.045], [END, -HALF, 0.045], [HOLE, HALF - DEEP, 0.025], [HOLE, DEEP - HALF, 0.025]]) trap.add(new THREE.Mesh(ring(r, z, thick), metal));
  scene.add(trap);
  trap.updateMatrixWorld(true);
  const toLocal = trap.matrixWorld.clone().invert();

  // The rope rises from the top of the trap, floats along the surface and lies up the shore
  const top = new THREE.Vector3(0, MIDDLE + 0.05, 0).applyMatrix4(trap.matrixWorld), r0 = Math.hypot(top.x, top.z), points = [];
  const out = { x: top.x / r0, z: top.z / r0 };
  for (let d = 0; r0 + d < 74; d += 0.35) {
    const rise = Math.min(1, d / 13), slack = Math.sin(rise * Math.PI), wander = Math.sin(d * 0.31) * 0.5 * Math.min(1, d / 8) + slack * 0.7;
    const x = top.x + out.x * d - out.z * wander, z = top.z + out.z * d + out.x * wander;
    const float = top.y + (-0.1 - top.y) * (rise * rise * (3 - 2 * rise)) - slack * 0.3;
    points.push(new THREE.Vector3(x, Math.max(float + Math.sin(d * 0.9) * 0.05 * rise, ground(x, z) + 0.06), z));
  }
  const yellow = inWater(new THREE.MeshLambertMaterial({ color: "#ffd21a", emissive: "#6b4a00", emissiveIntensity: 0.6 }), withUv("diffuseColor.rgb *= .62 + .38 * smoothstep(-.5, .5, sin((vAt.x * 2. + vAt.y * .16) * 6.2832));"), "rope");
  const rope = new THREE.Mesh(tube(points, 0.055), yellow), knot = new THREE.Mesh(ring(0.16, 0, 0.055), yellow);
  knot.position.set(0, MIDDLE + 0.02, 0);
  trap.add(knot);
  scene.add(rope);

  // Only the sun sees these thicker wires, so that the mesh casts a shadow
  const bars = Array.from({ length: 11 }, (_, i) => { const z = (i / 5 - 1) * HALF; return new THREE.Mesh(ring(MIDDLE + ((END - MIDDLE) * Math.abs(z)) / HALF, z, 0.035), metal); });
  for (let i = 0; i < 20; i++) { const a = (i / 20) * 6.2832, at = (r, z) => new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, z); bars.push(new THREE.Mesh(tube([at(END, -HALF), at(MIDDLE, 0), at(END, HALF)], 0.03, 4), metal)); }
  for (const b of bars) trap.add(b);
  walls.visible = false;

  const p = new THREE.Vector3();
  return {
    at: trap.position,
    // Call once the shadows have been drawn
    shadowsDone() { for (const b of bars) trap.remove(b); walls.visible = true; },
    // Stops fish swimming through the mesh; the funnels are the only way in or out
    pass(point, gap) {
      if (point.distanceTo(trap.position) > HALF + 2 + gap) return;
      p.copy(point).applyMatrix4(toLocal);
      const r = Math.max(0.0001, Math.hypot(p.x, p.y)), ux = p.x / r, uy = p.y / r;
      let s = p.z, q = r, hit = false;
      for (let again = 0; again < 2; again++) for (const [[s0, q0], [s1, q1]] of WALLS) {
        const ds = s1 - s0, dq = q1 - q0, t = Math.min(1, Math.max(0, ((s - s0) * ds + (q - q0) * dq) / (ds * ds + dq * dq)));
        const ns = s - s0 - ds * t, nq = q - q0 - dq * t, d = Math.hypot(ns, nq);
        if (d < gap && d > 0.0001) { s += ns * (gap / d - 1); q += nq * (gap / d - 1); hit = true; }
      }
      if (hit) { q = Math.max(0, q); point.set(ux * q, uy * q, s).applyMatrix4(trap.matrixWorld); }
    },
  };
};
