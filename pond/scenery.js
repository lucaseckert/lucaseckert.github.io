// The pond itself: muddy bottom, rocks, sunken logs, plants, lily pads and the nest
import * as THREE from "./three.min.js";
import { inWater, shared } from "./water.js";

// Random numbers that are the same every visit, so the pond is always the same pond
let seed = 7;
export const random = (a = 0, b = 1) => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return a + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (b - a);
};
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const noise = (x, y) => {
  const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
};

export const NEST = { x: 3, z: 9 };
export const TRAP = { x: -18, z: 2, turn: 0.5 };
export const EDGE = 50; // How far from the middle fish can go

// Height of the bottom at any point; the water surface is at 0
export const ground = (x, z) => {
  const r = Math.hypot(x, z), flat = smooth(2.5, 8, Math.hypot(x - NEST.x, z - NEST.z));
  return -11.5 + smooth(22, 62, r) * 13 + (noise(x * 0.07 + 9, z * 0.07) - 0.5) * 5 * (0.3 + 0.7 * flat) + (noise(x * 0.32, z * 0.32) - 0.5) * 0.7 * flat;
};

const paint = (geometry, pick) => {
  const p = geometry.attributes.position, colours = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { pick(c, p.getX(i), p.getY(i), p.getZ(i), i); c.toArray(colours, i * 3); }
  geometry.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  return geometry;
};
// Joins shapes that each have position, normal and color
export const join = (list) => {
  const out = new THREE.BufferGeometry(), parts = list.map((g) => g.index ? g.toNonIndexed() : g);
  for (const name of ["position", "normal", "color"]) {
    const all = new Float32Array(parts.reduce((n, g) => n + g.attributes[name].array.length, 0));
    let at = 0;
    for (const g of parts) { all.set(g.attributes[name].array, at); at += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(all, 3));
  }
  return out;
};
const tint = (geometry, colour) => paint(geometry, (c) => c.set(colour));

// Plants sway, and lean away from the fish as it brushes past. Their height runs from 0 to 1.
const plantMaterial = () => inWater(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nuniform float uTime; uniform vec3 uFish;")
    .replace("#include <project_vertex>", `
      float h = position.y, bend = h * h;
      vec4 w = modelMatrix * instanceMatrix * vec4(transformed, 1.);
      vec2 root = instanceMatrix[3].xz;
      float tall = length(instanceMatrix[1].xyz);
      w.x += bend * tall * (.10 * sin(uTime * .8 + root.x * .3 + h * 2.2) + .06);
      w.z += bend * tall * .08 * sin(uTime * .63 + root.y * .37 + h * 2.6);
      vec2 off = w.xz - uFish.xz + .0001;
      float push = (1. - smoothstep(.1, 1.9, length(vec3(off, (w.y - uFish.y) * .55)))) * smoothstep(0., .25, h);
      w.xz += normalize(off) * push * .5;
      vec4 mvPosition = viewMatrix * w;
      gl_Position = projectionMatrix * mvPosition;`);
  // Both sides of a leaf are lit the same
  shader.fragmentShader = "#define LEAF\n" + shader.fragmentShader.replace("#include <normal_fragment_begin>", "float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;");
}, "plant");

const softNormals = (g) => {
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, n.getX(i) * 0.35, 0.9, n.getZ(i) * 0.35);
  return g;
};

// Makes a plant twice: in full, and with simple flat leaves for when it is far away
let simple = false;
const twice = (make) => {
  const start = seed, near = make();
  seed = start;
  simple = true;
  const far = make();
  simple = false;
  return { near, far };
};

// One leaf from a to b, widest in the middle
const leaf = (from, to, width, colour) => {
  const g = new THREE.PlaneGeometry(1, 1, 1, simple ? 1 : 3).translate(0, 0.5, 0), p = g.attributes.position;
  const a = new THREE.Vector3(...from), along = new THREE.Vector3(...to).sub(a), side = new THREE.Vector3(-along.z, 0, along.x).normalize();
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i), s = p.getX(i) * width * (simple ? 0.62 : Math.sin(Math.PI * Math.min(0.97, t * 0.9 + 0.06)));
    p.setXYZ(i, a.x + along.x * t + side.x * s, a.y + along.y * t - t * t * 0.01, a.z + along.z * t + side.z * s);
  }
  return tint(g, colour);
};

const ribbon = () => {
  const g = new THREE.PlaneGeometry(1, 1, 1, simple ? 5 : 16).translate(0, 0.5, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1 - y ** 3 * 0.85)); p.setZ(i, Math.sin(y * 2.4) * 0.4); }
  return softNormals(paint(g, (c, x, y) => c.set("#173a1c").lerp(new THREE.Color("#6f9a34"), y * 0.95)));
};
// Pondweed: a few stems twisting up around each other, crowded with long leaves
const pondweed = (leaves, size, low, high) => {
  const parts = [], low_ = new THREE.Color(low), high_ = new THREE.Color(high);
  const stem = (k, y) => [Math.cos(k * 2.1 + y * 2.5) * 0.035 * (1 - y * 0.6), y, Math.sin(k * 2.1 + y * 2.5) * 0.035 * (1 - y * 0.6)];
  for (let k = 0; k < 3; k++) {
    for (let j = 0; j < 8; j++) parts.push(leaf(stem(k, j / 8), stem(k, (j + 1) / 8), 0.007, new THREE.Color(low).lerp(new THREE.Color("#8a7a3c"), 0.5)));
    for (let j = 0; j < leaves; j++) {
      const y = 0.03 + 0.95 * ((j + random()) / leaves), a = random(0, 6.28), r = size * random(0.6, 1.15) * (1 - y * y * 0.55), at = stem(k, y);
      parts.push(leaf(at, [at[0] + Math.cos(a) * r, y + r * random(0.15, 0.9), at[2] + Math.sin(a) * r], r * 0.3, low_.clone().lerp(high_, y * random(0.3, 1.1))));
    }
  }
  return softNormals(join(parts));
};
// Fine, feathery rings of leaves
const milfoil = () => {
  const parts = [tint(new THREE.CylinderGeometry(0.006, 0.014, 1, 5, 6).translate(0, 0.5, 0), "#7c5a3c")];
  for (let k = 0; k < 22; k++) {
    const y = 0.06 + k * 0.043, r = 0.13 * (1 - y * 0.55);
    for (let j = 0; j < 8; j++) {
      const a = (j / 8) * Math.PI * 2 + k * 0.5;
      parts.push(leaf([0, y, 0], [Math.cos(a) * r, y + 0.045, Math.sin(a) * r], 0.022, new THREE.Color("#2f5a26").lerp(new THREE.Color("#b88a4a"), y * y)));
    }
  }
  return softNormals(join(parts));
};
// A small tuft of grass-like leaves for the bottom
const tuft = () => {
  const parts = [];
  for (let j = 0; j < 7; j++) { const a = j * 2.4, r = random(0.15, 0.6); parts.push(leaf([Math.cos(a) * 0.08, 0, Math.sin(a) * 0.08], [Math.cos(a) * r, random(0.55, 1), Math.sin(a) * r], 0.12, new THREE.Color("#1b4420").lerp(new THREE.Color("#5f9038"), random()))); }
  return softNormals(join(parts));
};

export const addScenery = (scene) => {
  const solid = inWater(new THREE.MeshLambertMaterial({ vertexColors: true }));
  const faceted = inWater(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  const place = new THREE.Object3D(), colour = new THREE.Color();
  const obstacles = []; // Spheres { x, y, z, r } and logs { a, b, r, hollow }

  // Plants are grouped into squares, so that the ones out of view can be skipped
  const plants = [];
  const plant = (geometry, spots, small) => {
    const material = plantMaterial(), squares = new Map(), size = 11;
    for (const s of spots) { const key = `${Math.floor(s.x / size)},${Math.floor(s.z / size)}`; squares.set(key, [...(squares.get(key) ?? []), s]); }
    for (const list of squares.values()) {
      const mesh = scatter(geometry.near, material, list);
      mesh.computeBoundingSphere();
      mesh.boundingSphere.radius += 1.5; // Room to sway
      mesh.frustumCulled = true;
      Object.assign(mesh, geometry, { small });
      plants.push(mesh);
    }
  };
  const scatter = (geometry, material, spots) => {
    const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
    spots.forEach((s, i) => {
      place.position.set(s.x, s.y, s.z);
      place.rotation.set(s.tilt ?? 0, s.turn ?? 0, 0);
      place.scale.set(s.w, s.h, s.d ?? s.w);
      place.updateMatrix();
      mesh.setMatrixAt(i, place.matrix);
      mesh.setColorAt(i, colour.setHSL(0.14 + (s.hue ?? 0), 0.25, s.light ?? 0.9));
    });
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };

  // Bottom
  const bottom = new THREE.PlaneGeometry(150, 150, 200, 200).rotateX(-Math.PI / 2), p = bottom.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i)));
  bottom.computeVertexNormals();
  paint(bottom, (c, x, y, z) => {
    c.set("#4d4532").lerp(new THREE.Color("#756a4a"), noise(x * 0.2, z * 0.2 + 40));
    c.lerp(new THREE.Color("#3c5a30"), smooth(0.45, 0.8, noise(x * 0.11 + 70, z * 0.11)) * 0.85);
    c.lerp(new THREE.Color("#c2ad77"), 1 - smooth(1.5, 5.5, Math.hypot(x - NEST.x, z - NEST.z)));
    c.multiplyScalar(0.96 + hash(x, z) * 0.08);
  });
  scene.add(new THREE.Mesh(bottom, solid));

  // Rocks
  const rock = new THREE.IcosahedronGeometry(1, 2), rp = rock.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i), k = 0.78 + 0.34 * noise(x * 1.6 + 5 + y, z * 1.6 + 5 - y);
    rp.setXYZ(i, x * k, y * k, z * k);
  }
  rock.computeVertexNormals();
  paint(rock, (c, x, y) => c.set("#55564f").lerp(new THREE.Color("#4f6636"), smooth(0.15, 0.75, y) * 0.75));
  const rocks = [];
  for (let i = 0; i < 30; i++) {
    const a = random(0, 6.28), r = random(8, 46), x = Math.cos(a) * r, z = Math.sin(a) * r, s = random(0.8, 2.6);
    if (Math.hypot(x - NEST.x, z - NEST.z) < s + 4) continue;
    const y = ground(x, z) + s * 0.15, h = s * random(0.6, 0.9);
    rocks.push({ x, y, z, w: s, h, turn: a * 5, light: random(0.75, 1) });
    obstacles.push({ x, y, z, r: s * 0.95, squash: h / s });
  }
  for (let i = 0; i < 260; i++) {
    const a = random(0, 6.28), r = Math.sqrt(random()) * 50, x = Math.cos(a) * r, z = Math.sin(a) * r, s = random(0.06, 0.3);
    rocks.push({ x, y: ground(x, z), z, w: s, h: s * 0.7, turn: a * 9, light: random(0.7, 1) });
  }
  // Nothing sits on the minnow trap
  const offTrap = (list, gap) => list.filter((o) => o.a || Math.hypot(o.x - TRAP.x, o.z - TRAP.z) > gap + (o.r ?? o.w));
  scatter(rock, faceted, offTrap(rocks, 3.4));
  obstacles.splice(0, obstacles.length, ...offTrap(obstacles, 3.4));

  // Logs; the biggest is hollow, and wide enough to swim through
  const logAt = (x, z, turn, length, r, hollow) => {
    const parts = [new THREE.CylinderGeometry(r * 0.92, r, length, 18, 14, true)];
    if (hollow) parts.push(new THREE.CylinderGeometry(r * 0.76, r * 0.82, length, 18, 14, true).scale(-1, 1, 1));
    else parts.push(new THREE.SphereGeometry(r, 18, 6, 0, 6.3, 0, 1.57).scale(0.92, 0.12, 0.92).translate(0, length / 2, 0), new THREE.SphereGeometry(r, 18, 6, 0, 6.3, 0, 1.57).scale(1, 0.12, 1).rotateX(Math.PI).translate(0, -length / 2, 0));
    parts.forEach((g, k) => {
      const q = g.attributes.position;
      for (let i = 0; i < q.count; i++) {
        const a = Math.atan2(q.getZ(i), q.getX(i)), b = 1 + 0.07 * Math.sin(a * 5 + q.getY(i) * 0.5) + 0.04 * Math.sin(a * 11);
        q.setXYZ(i, q.getX(i) * b, q.getY(i) + (Math.abs(q.getY(i)) > length / 2 - 0.05 ? Math.sin(a * 3) * r * 0.16 : 0), q.getZ(i) * b);
      }
      g.computeVertexNormals();
      paint(g, (c, px, py, pz) => c.set(k ? "#94744c" : "#6a5234").lerp(new THREE.Color("#6f7d38"), k ? 0 : smooth(0, r, -pz) * 0.8).multiplyScalar(0.85 + 0.25 * noise(Math.atan2(pz, px) * 6, py * 0.7)));
    });
    const mesh = new THREE.Mesh(join(parts), solid);
    const y = Math.max(ground(x, z), (ground(x + Math.sin(turn) * length / 2, z + Math.cos(turn) * length / 2) + ground(x - Math.sin(turn) * length / 2, z - Math.cos(turn) * length / 2)) / 2) + r * (hollow ? 0.75 : 0.5);
    mesh.position.set(x, y, z);
    mesh.rotation.set(Math.PI / 2, turn, 0, "YXZ"); // Lies it down, then turns it
    mesh.updateMatrixWorld();
    scene.add(mesh);
    const a = new THREE.Vector3(0, -length / 2, 0).applyMatrix4(mesh.matrixWorld), b = new THREE.Vector3(0, length / 2, 0).applyMatrix4(mesh.matrixWorld);
    obstacles.push({ a, b, r, hollow });
  };
  logAt(-9, 24, 0.7, 11, 1.9, true);
  logAt(16, 2, 2.1, 13, 0.85);
  logAt(-20, -12, 1.2, 15, 1.05);
  logAt(8, -28, 0.3, 12, 0.8);

  // Plants grow in beds, leaving open water between them
  const spots = (tries, density, size, width) => {
    const out = [];
    for (let i = 0; i < tries; i++) {
      const a = random(0, 6.28), r = Math.sqrt(random()) * 54, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (!density(x, z) || Math.hypot(x - NEST.x, z - NEST.z) < 5) continue;
      if (obstacles.some((o) => o.a ? distanceToLog(o, x, o.a.y, z).d < o.r + 0.2 : Math.hypot(x - o.x, z - o.z) < o.r * 0.9)) continue;
      const y = ground(x, z), h = Math.min(size(), -y - 0.5);
      if (h < 0.5) continue;
      out.push({ x, y: y - 0.3, z, w: width(h), h: h + 0.25, turn: random(0, 6.28), hue: random(-0.03, 0.08), light: random(0.75, 1) });
    }
    return offTrap(out, 4);
  };
  const beds = (x, z, shift, cut) => noise(x * 0.09 + shift, z * 0.09 - shift) > cut;
  const stems1 = spots(5200, (x, z) => beds(x, z, 31, 0.6), () => random(4, 11), (h) => h * random(0.75, 1.1));
  const stems2 = spots(1900, (x, z) => beds(x, z, 83, 0.62), () => random(3, 10), (h) => h);
  plant(twice(() => pondweed(46, 0.13, "#12331a", "#6b9a2a")), stems1);
  plant(twice(() => pondweed(40, 0.11, "#33401c", "#a8742c")), stems2);
  plant(twice(() => milfoil()), spots(1500, (x, z) => beds(x, z, 57, 0.62), () => random(2, 6.5), (h) => h * 0.9));
  plant(twice(() => ribbon()), spots(15000, (x, z) => beds(x, z, 11, 0.57), () => random(1.8, 7), () => random(0.12, 0.24)));
  plant(twice(() => tuft()), spots(16000, (x, z) => beds(x, z, 50, 0.4), () => random(0.25, 0.9), (h) => h * 0.9), true);

  // Golden and green glints that twinkle among the leaves
  const glints = [], tones = [];
  for (const s of [...stems1, ...stems2]) for (let i = 0; i < s.h * 2.2; i++) {
    const a = random(0, 6.28), r = random(0.1, 0.13 * s.w), g = random();
    glints.push(s.x + Math.cos(a) * r, s.y + random(0.05, 1) * s.h, s.z + Math.sin(a) * r);
    tones.push(...(g < 0.55 ? [1, 0.66, 0.16] : [0.3, 1, 0.35]));
  }

  // Lily pads on the surface, with long stems
  const pad = new THREE.CylinderGeometry(1, 1, 0.02, 28, 1, false, 0.25, 5.8);
  paint(pad, (c, x, y, z) => c.set("#3f6a2a").lerp(new THREE.Color("#8a5a3a"), smooth(0.5, 1, Math.hypot(x, z)) * 0.5));
  const pads = [], stems = [];
  for (let patch = 0; patch < 9; patch++) {
    const a = patch * 0.9 + 0.3, r = random(9, 40), cx = Math.cos(a) * r, cz = Math.sin(a) * r;
    for (let i = 0; i < 20; i++) {
      const x = cx + random(-5, 5), z = cz + random(-5, 5), s = random(0.7, 1.7), y = ground(x, z);
      if (y > -1.5 || pads.some((o) => Math.hypot(o.x - x, o.z - z) < o.w + s)) continue;
      pads.push({ x, y: -0.03, z, w: s, h: 1, turn: random(0, 6.28), light: random(0.8, 1) });
      stems.push({ x, y, z, w: 1, h: -y - 0.03 });
    }
  }
  scatter(pad, inWater(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: "#2c4a17", emissiveIntensity: 0.7 }), null, "pad"), pads);
  scatter(tint(new THREE.CylinderGeometry(0.035, 0.045, 1, 6).translate(0, 0.5, 0), "#7a5a3a"), solid, stems);

  // The male's nest: a small mound of plant bits with a tunnel through it
  const nestY = ground(NEST.x, NEST.z), bits = [];
  for (let i = 0; i < 420; i++) {
    const a = random(0, 6.28), e = random(0, 1.45), r = 0.62 * random(0.85, 1.08);
    const x = Math.cos(a) * Math.cos(e) * r, y = Math.sin(e) * r * 0.75, z = Math.sin(a) * Math.cos(e) * r * 1.25;
    if (Math.abs(x) < 0.2 && y < 0.3) continue;
    bits.push({ x: NEST.x + x, y: nestY + y, z: NEST.z + z, w: 0.03, h: random(0.2, 0.42), turn: random(0, 6.28), tilt: random(0.9, 2.2), hue: random(-0.02, 0.08), light: random(0.6, 1) });
  }
  scatter(tint(new THREE.CylinderGeometry(0.3, 0.5, 1, 4).translate(0, -0.3, 0), "#8d8a45"), solid, bits);

  return { obstacles, glints, tones, plants };
};

// Closest point on a log's centre line
export const distanceToLog = ({ a, b }, x, y, z) => {
  const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
  const raw = ((x - a.x) * ux + (y - a.y) * uy + (z - a.z) * uz) / (ux * ux + uy * uy + uz * uz), t = Math.min(1, Math.max(0, raw));
  const cx = a.x + ux * t, cy = a.y + uy * t, cz = a.z + uz * t;
  return { cx, cy, cz, d: Math.hypot(x - cx, y - cy, z - cz), inside: raw > 0 && raw < 1 };
};
