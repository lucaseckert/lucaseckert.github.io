// The sticklebacks and trout: shape, colours and swimming movement, all made here in code
import * as THREE from "./three.min.js";
import { inWater } from "./water.js";

const clamp = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const noise = (x, y) => Math.sin(x * 1.7 + Math.sin(y * 2.3)) * Math.sin(y * 1.9 + Math.sin(x * 1.3));

// Body outline from snout (0) to tail base (1): top, bottom and half-width, for a fish of length 1 facing +z
const ALONG = [0, 0.025, 0.07, 0.14, 0.24, 0.35, 0.5, 0.65, 0.78, 0.88, 0.95, 1];
const TOP = [0.004, 0.021, 0.044, 0.068, 0.088, 0.098, 0.095, 0.073, 0.046, 0.027, 0.02, 0.021];
const BOTTOM = [-0.012, -0.028, -0.046, -0.067, -0.088, -0.1, -0.098, -0.072, -0.041, -0.023, -0.018, -0.019];
const WIDTH = [0.008, 0.022, 0.038, 0.053, 0.063, 0.067, 0.061, 0.045, 0.027, 0.015, 0.011, 0.008];
const curve = (list, t) => {
  let i = 0;
  while (i < ALONG.length - 2 && t > ALONG[i + 1]) i++;
  const at = (k) => list[Math.min(ALONG.length - 1, Math.max(0, k))], u = clamp((t - ALONG[i]) / (ALONG[i + 1] - ALONG[i]));
  const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
  return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
};
const STICKLEBACK = { top: TOP, bottom: BOTTOM, width: WIDTH, eye: { t: 0.108, x: 0.024, y: 0.021, r: 0.031, colours: ["#020506", "#e8d27a", "#25c8d8", "#123a40"] } };
const TROUT = {
  top: [0.006, 0.022, 0.039, 0.058, 0.077, 0.091, 0.095, 0.08, 0.058, 0.042, 0.037, 0.04],
  bottom: [-0.014, -0.028, -0.042, -0.06, -0.079, -0.092, -0.093, -0.076, -0.052, -0.038, -0.034, -0.037],
  width: [0.01, 0.023, 0.034, 0.045, 0.054, 0.059, 0.057, 0.044, 0.028, 0.017, 0.012, 0.008],
  eye: { t: 0.082, x: 0.025, y: 0.014, r: 0.0155, colours: ["#020506", "#d9c26a", "#8a7a3a", "#2a2f20"] },
};
const LENGTH = 0.95, zAt = (t) => 0.5 - t * LENGTH;

// Skin, as seen from the side: t runs from snout to tail, v from back (0) to belly (1).
// The fourth channel marks where a breeding male turns red.
const W = 1024, H = 512, set = (k) => new THREE.Color(k);
const toTexture = (data) => {
  const skin = new THREE.DataTexture(data, W, H);
  return Object.assign(skin, { colorSpace: THREE.SRGBColorSpace, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
};
const sticklebackSkin = () => {
  const w = W, h = H, data = new Uint8Array(w * h * 4), c = new THREE.Color();
  const back = set("#0f4450"), flank = set("#1f8a8c"), silver = set("#8fc4b4"), dark = set("#10201f"), gold = set("#8a8a4a");
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const t = i / w, v = j / h, n = noise(t * 24, v * 7) * 0.5 + noise(t * 61 + 3, v * 19) * 0.3;
    c.copy(back).lerp(flank, smooth(0.16, 0.46, v + n * 0.07)).lerp(silver, smooth(0.45, 0.78, v));
    c.lerp(gold, smooth(0.1, 0.7, n) * 0.3 * (1 - v));
    c.lerp(dark, smooth(0.25, 0.75, noise(t * 17 + 2, v * 4) * 0.7 + n * 0.5) * (1 - smooth(0.3, 0.5, v)) * 0.55); // Mottled back
    // A few bony plates behind the head, as in most freshwater sticklebacks
    if (t > 0.27 && t < 0.56) {
      const p = (t - 0.27 + (v - 0.45) * (v - 0.45) * 0.1) / 0.036, edge = Math.abs(p - Math.round(p)), within = smooth(0.27, 0.32, v) * (1 - smooth(0.66, 0.72, v)) * (1 - smooth(0.48, 0.56, t));
      c.lerp(silver, within * 0.28).lerp(dark, within * (1 - smooth(0.03, 0.14, edge)) * 0.55);
    }
    // Gill cover and mouth
    const gx = (t - 0.165) * 1.05, gy = (v - 0.53) * 0.25, g = Math.hypot(gx, gy);
    c.lerp(silver, (1 - smooth(0.03, 0.07, g)) * 0.25);
    c.lerp(dark, (1 - smooth(0.002, 0.008, Math.abs(g - 0.072))) * smooth(-0.01, 0.03, gx) * 0.75);
    c.lerp(dark, (1 - smooth(0.01, 0.035, Math.abs(v - 0.47 - t * 0.9))) * (1 - smooth(0.035, 0.05, t)) * 0.9);
    const edge = 0.38 + t * 0.5 + n * 0.03 + smooth(0.26, 0.42, t) * 0.4;
    const red = smooth(edge, edge + 0.13, v) * (1 - smooth(0.33, 0.43, t));
    c.convertLinearToSRGB();
    data.set([c.r * 255, c.g * 255, c.b * 255, red * 255], (j * w + i) * 4);
  }
  return toTexture(data);
};
// Rainbow trout: olive back with dark spots, silver sides with a pink stripe, pale belly
const troutSkin = () => {
  const data = new Uint8Array(W * H * 4), c = new THREE.Color();
  const back = set("#3f5a38"), side = set("#a9b8a4"), belly = set("#e4e6d6"), pink = set("#d0506a"), dark = set("#12180f"), hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const t = i / W, v = j / H, n = noise(t * 21, v * 6) * 0.5;
    c.copy(back).lerp(side, smooth(0.22, 0.44, v + n * 0.05)).lerp(belly, smooth(0.62, 0.82, v));
    c.lerp(pink, Math.exp(-(((v - 0.49) / 0.085) ** 2)) * smooth(0.06, 0.2, t) * (0.72 + n * 0.25));
    c.lerp(pink, (1 - smooth(0.03, 0.055, Math.hypot(t - 0.15, (v - 0.52) * 0.2))) * 0.45); // Rosy cheek
    // Spots, one at a random place in each small square, fewer lower down
    const sx = t * 62, sy = v * 15;
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) {
      const gx = Math.floor(sx) + a, gy = Math.floor(sy) + b;
      if (hash(gx, gy) > 0.8 - smooth(0.28, 0.6, gy / 15) * 0.75) continue;
      const d = Math.hypot(sx - gx - 0.2 - 0.6 * hash(gx + 9, gy), sy - gy - 0.2 - 0.6 * hash(gx, gy + 9)), r = 0.16 + 0.14 * hash(gx + 3, gy + 5);
      c.lerp(dark, (1 - smooth(r, r + 0.14, d)) * 0.85);
    }
    // Gill cover and mouth
    const gx = t - 0.135, gy = (v - 0.53) * 0.2, g = Math.hypot(gx, gy);
    c.lerp(dark, (1 - smooth(0.002, 0.007, Math.abs(g - 0.066))) * smooth(-0.01, 0.03, gx) * 0.6);
    c.lerp(dark, (1 - smooth(0.01, 0.03, Math.abs(v - 0.5 - t * 1.6))) * (1 - smooth(0.07, 0.085, t)) * 0.8);
    c.convertLinearToSRGB();
    data.set([c.r * 255, c.g * 255, c.b * 255, 0], (j * W + i) * 4);
  }
  return toTexture(data);
};

// Collects triangles. kind: 0 skin, 1 plain colour, 2 clear fin, 3 solid fin. flap: how far a pectoral fin point is from its base, signed by side.
let simple = false; // Simpler shapes for fish that are never seen right up close
const shape = () => {
  const a = { position: [], normal: [], uv: [], color: [], kind: [], flap: [] }, index = [];
  const point = (p, n, uv, c, kind, flap = 0) => { a.position.push(...p); a.normal.push(...n); a.uv.push(...uv); a.color.push(...c); a.kind.push(kind); a.flap.push(flap); return a.kind.length - 1; };
  const grid = (w, h, at) => {
    if (simple) { w = Math.max(4, Math.round(w * 0.5)); h = Math.max(2, Math.round(h * 0.45)); }
    const first = a.kind.length;
    for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) point(...at(i / w, j / h));
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = first + j * (w + 1) + i; index.push(k, k + 1, k + w + 1, k + 1, k + w + 2, k + w + 1); }
  };
  return { grid, build() {
    const g = new THREE.BufferGeometry(), size = { uv: 2, kind: 1, flap: 1 };
    for (const k in a) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a[k]), size[k] ?? 3));
    // Every triangle should face the same way as its normals
    const V = (k, i) => new THREE.Vector3(...a[k].slice(i * 3, i * 3 + 3));
    for (let i = 0; i < index.length; i += 3) {
      const [p, q, r] = index.slice(i, i + 3), o = V("position", p);
      if (V("position", q).sub(o).cross(V("position", r).sub(o)).dot(V("normal", p).add(V("normal", q))) < 0) [index[i + 1], index[i + 2]] = [r, q];
    }
    g.setIndex(index);
    return g;
  } };
};
const rgb = (hex) => new THREE.Color(hex).toArray();

const bodyShape = (fish) => {
  const s = shape(), { eye } = fish;
  const surface = (t, a) => {
    const top = curve(fish.top, t), bottom = curve(fish.bottom, t), mid = (top + bottom) / 2, c = Math.cos(a), q = Math.sin(a);
    return [curve(fish.width, t) * Math.sign(q) * Math.abs(q) ** 0.85, mid + (top - bottom) / 2 * c, zAt(t)];
  };
  s.grid(28, 56, (u, w) => {
    const a = u * Math.PI * 2, t = w ** 1.25, e = 0.004, P = (x) => new THREE.Vector3(...x);
    const da = P(surface(t, a + e)).sub(P(surface(t, a - e))), dt = P(surface(Math.min(1, t + e), a)).sub(P(surface(Math.max(0, t - e), a)));
    const n = da.cross(dt).normalize();
    if (n.x * Math.sin(a) + n.y * Math.cos(a) < 0) n.negate();
    return [surface(t, a), n.toArray(), [t, u < 0.5 ? u * 2 : 2 - u * 2], [1, 1, 1], 0];
  });
  // Eyes: dark pupil and coloured iris
  for (const side of [-1, 1]) s.grid(20, 24, (u, w) => {
    const a = u * Math.PI * 2, b = w * Math.PI * 0.6, n = [side * Math.cos(b), Math.sin(b) * Math.cos(a), Math.sin(b) * Math.sin(a)], r = eye.r;
    const colour = eye.colours[b < 0.55 ? 0 : b < 0.62 ? 1 : b < 1.12 ? 2 : 3];
    return [[side * eye.x + n[0] * r * 0.68, eye.y + n[1] * r, zAt(eye.t) + n[2] * r], n, [0, 0], rgb(colour), 1];
  });
  if (fish === TROUT) return s.build();
  // Three spines along the back and one on each side of the belly
  const spine = (base, tip, r) => s.grid(6, 3, (u, w) => {
    const a = u * Math.PI * 2, k = r * (1 - w * 0.95), n = [Math.cos(a), 0, Math.sin(a)];
    return [[0, 1, 2].map((i) => base[i] + (tip[i] - base[i]) * w + n[i] * k), n, [0, 0], rgb("#9db3a0"), 1];
  });
  for (const [t, high] of [[0.3, 0.072], [0.42, 0.08], [0.62, 0.032]]) { const y = curve(TOP, t) - 0.006; spine([0, y, zAt(t)], [0, y + high, zAt(t) - high * 0.55], 0.0055); }
  for (const side of [-1, 1]) spine([side * 0.045, -0.074, zAt(0.42)], [side * 0.085, -0.122, zAt(0.51)], 0.005);
  return s.build();
};

const finShape = (fish) => {
  const s = shape(), clear = [0.75, 0.85, 0.7], solid = fish === TROUT ? 3 : 2;
  // A flat fin in the middle of the body, from a base line to an outer edge, both given as [t, y] lists
  const middle = (base, outer, colour) => {
    const pick = (list, u) => { const f = u * (list.length - 1), i = Math.min(list.length - 2, Math.floor(f)), k = f - i; return [0, 1].map((j) => list[i][j] + (list[i + 1][j] - list[i][j]) * k); };
    s.grid(16, 5, (u, w) => { const a = pick(base, u), b = pick(outer, u); return [[0, a[1] + (b[1] - a[1]) * w, zAt(a[0] + (b[0] - a[0]) * w)], [1, 0, 0], [u, w], colour, solid]; });
  };
  // A pair of fins, one on each side. size: length from base to edge
  const pair = (t, x, y, size, spread, colour) => {
    for (const side of [-1, 1]) s.grid(10, 5, (u, w) => {
      const a = (u - 0.5) * 1.5 + spread, r = size * w * (1 - 0.12 * Math.abs(u - 0.5));
      return [[side * x, y + (u - 0.5) * size * 0.36 + Math.sin(a) * r, zAt(t) - Math.cos(a) * r], [side, 0, 0], [u, w], colour, solid, side * r];
    });
  };
  if (fish === TROUT) {
    const olive = [0.2, 0.25, 0.13], rosy = [0.5, 0.3, 0.2];
    middle([[0.43, 0.09], [0.5, 0.09], [0.58, 0.086]], [[0.49, 0.168], [0.55, 0.15], [0.625, 0.108]], olive);
    middle([[0.8, 0.05], [0.83, 0.046]], [[0.845, 0.076], [0.868, 0.066]], olive); // The small fatty fin of salmon and trout
    middle([[0.7, -0.064], [0.78, -0.048]], [[0.755, -0.125], [0.825, -0.07]], rosy);
    middle([[0.975, 0.039], [0.975, -0.036]], [[1.13, 0.115], [1.115, 0.05], [1.1, 0], [1.115, -0.05], [1.13, -0.112]], olive);
    pair(0.225, 0.045, -0.058, 0.095, -0.35, rosy);
    pair(0.52, 0.032, -0.088, 0.07, -0.35, rosy);
    return s.build();
  }
  middle([[0.655, 0.068], [0.75, 0.05], [0.89, 0.024]], [[0.70, 0.165], [0.77, 0.14], [0.85, 0.095], [0.935, 0.045]], clear);
  middle([[0.69, -0.058], [0.78, -0.037], [0.89, -0.019]], [[0.74, -0.14], [0.80, -0.122], [0.87, -0.085], [0.935, -0.04]], clear);
  middle([[0.985, 0.021], [0.985, -0.019]], [[1.115, 0.098], [1.137, 0.06], [1.128, 0.02], [1.128, -0.02], [1.137, -0.06], [1.115, -0.096]], clear);
  pair(0.285, 0.063, -0.03, 0.125, 0, clear);
  return s.build();
};

const swim = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>
      attribute float kind, flap; attribute vec4 swim; attribute vec2 look; // swim: phase, strength, bend, fin phase; look: redness, hue
      varying float vKind; varying vec2 vLook, vAt;
      float sideways(float t) { return swim.y * (.012 + .06 * t * t) * sin(t * 6.2 - swim.x) + swim.z * (t - .3) * (t - .3); }`)
    .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>
      float t = .5 - position.z, slope = (sideways(t + .02) - sideways(t - .02)) / .04;
      objectNormal.z += slope * objectNormal.x;`)
    .replace("#include <begin_vertex>", `#include <begin_vertex>
      transformed.x += sideways(t);
      transformed.x += flap * (.62 + .42 * sin(swim.w + position.y * 14.)); transformed.z += abs(flap) * .25;
      vKind = kind; vLook = look; vAt = uv;`);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nvarying float vKind; varying vec2 vLook, vAt;")
    .replace("#include <map_fragment>", `
      if (vKind < .5) {
        vec4 skin = texture2D(map, vAt);
        vec3 plain = mix(vec3(dot(skin.rgb, vec3(.35, .5, .15))) * vec3(1., .98, .72), skin.rgb, vLook.y); // Duller fish are silvery olive
        float red = skin.a * vLook.x;
        diffuseColor.rgb = mix(plain, vec3(.86, .035, .012), min(red, 1.));
      }`)
    .replace("#include <color_fragment>", `
      if (vKind > .5) diffuseColor.rgb = vColor.rgb;
      if (vKind > 2.5) { // Rays and dark spots on trout fins
        diffuseColor.rgb *= .7 + .5 * abs(sin(vAt.x * 37.7));
        vec2 cell = vAt * vec2(7., 4.5); cell.x += .5 * mod(floor(cell.y), 2.);
        if (vColor.r < .3) diffuseColor.rgb *= 1. - .8 * smoothstep(.3, .2, length(fract(cell) - .5));
      }`)
    .replace("#include <emissivemap_fragment>", `
      if (vKind < .5) {
        float rim = pow(1. - abs(dot(normal, normalize(vViewPosition))), 4.);
        totalEmissiveRadiance += vec3(.0, .05, .07) * rim * vLook.y + diffuseColor.rgb * .12;
        totalEmissiveRadiance += vec3(.10, .004, .0) * texture2D(map, vAt).a * vLook.x;
      }`)
    .replace("#include <opaque_fragment>", `
      if (vKind > 1.5) { // Fin rays, clearer between them and towards the edge
        float rays = smoothstep(.25, 1., abs(sin(vAt.x * 37.7)));
        diffuseColor.a = (.22 + .4 * rays) * (1. - .45 * vAt.y);
        if (vKind > 2.5) diffuseColor.a = .97 - .3 * vAt.y * (1. - rays);
      }
      #include <opaque_fragment>`);
};

// A group of fish that swim independently. set(i, ...) moves one of them; call update() once per frame.
export const makeFish = (scene, count, { trout = false, crowd = false } = {}) => {
  simple = crowd;
  const kind = trout ? TROUT : STICKLEBACK, skin = trout ? troutSkin() : sticklebackSkin(), group = [bodyShape(kind), finShape(kind)].map((geometry, k) => {
    const material = inWater(new THREE.MeshStandardMaterial({ map: skin, vertexColors: true, roughness: 0.5, metalness: 0, transparent: k === 1, depthWrite: k === 0, side: k ? THREE.DoubleSide : 0 }), swim, "fish");
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.frustumCulled = false;
    mesh.renderOrder = k;
    scene.add(mesh);
    return mesh;
  });
  const swimming = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4), look = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2);
  for (const m of group) { m.geometry.setAttribute("swim", swimming); m.geometry.setAttribute("look", look); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
  const place = new THREE.Object3D();
  place.rotation.order = "YXZ";
  return {
    set(i, f) {
      place.position.copy(f.at);
      place.rotation.set(-f.pitch, f.yaw, f.roll ?? 0);
      place.scale.setScalar(f.size);
      place.updateMatrix();
      for (const m of group) m.setMatrixAt(i, place.matrix);
      swimming.setXYZW(i, f.phase, f.strength, f.bend, f.fins);
      look.setXY(i, f.red, f.colour);
    },
    update() { swimming.needsUpdate = look.needsUpdate = true; for (const m of group) m.instanceMatrix.needsUpdate = true; },
  };
};
