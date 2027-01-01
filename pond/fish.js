// The sticklebacks: shape, colours and swimming movement, all made here in code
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
const LENGTH = 0.95, zAt = (t) => 0.5 - t * LENGTH;

// Skin, as seen from the side: t runs from snout to tail, v from back (0) to belly (1).
// The fourth channel marks where a breeding male turns red.
const makeSkin = () => {
  const w = 1024, h = 512, data = new Uint8Array(w * h * 4), c = new THREE.Color(), set = (k) => new THREE.Color(k);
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
    const edge = 0.38 + t * 0.5 + n * 0.03 + smooth(0.45, 0.66, t) * 0.4;
    const red = smooth(edge, edge + 0.13, v) * (1 - smooth(0.5, 0.64, t));
    c.convertLinearToSRGB();
    data.set([c.r * 255, c.g * 255, c.b * 255, red * 255], (j * w + i) * 4);
  }
  const skin = new THREE.DataTexture(data, w, h);
  Object.assign(skin, { colorSpace: THREE.SRGBColorSpace, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
  return skin;
};

// Collects triangles. kind: 0 skin, 1 plain colour, 2 fin. flap: how far a pectoral fin point is from its base, signed by side.
const shape = () => {
  const a = { position: [], normal: [], uv: [], color: [], kind: [], flap: [] }, index = [];
  const point = (p, n, uv, c, kind, flap = 0) => { a.position.push(...p); a.normal.push(...n); a.uv.push(...uv); a.color.push(...c); a.kind.push(kind); a.flap.push(flap); return a.kind.length - 1; };
  const grid = (w, h, at) => {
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

const bodyShape = () => {
  const s = shape();
  const surface = (t, a) => {
    const top = curve(TOP, t), bottom = curve(BOTTOM, t), mid = (top + bottom) / 2, c = Math.cos(a), q = Math.sin(a);
    return [curve(WIDTH, t) * Math.sign(q) * Math.abs(q) ** 0.85, mid + (top - bottom) / 2 * c, zAt(t)];
  };
  s.grid(28, 56, (u, w) => {
    const a = u * Math.PI * 2, t = w ** 1.25, e = 0.004, P = (x) => new THREE.Vector3(...x);
    const da = P(surface(t, a + e)).sub(P(surface(t, a - e))), dt = P(surface(Math.min(1, t + e), a)).sub(P(surface(Math.max(0, t - e), a)));
    const n = da.cross(dt).normalize();
    if (n.x * Math.sin(a) + n.y * Math.cos(a) < 0) n.negate();
    return [surface(t, a), n.toArray(), [t, u < 0.5 ? u * 2 : 2 - u * 2], [1, 1, 1], 0];
  });
  // Eyes: dark pupil, blue-green iris
  for (const side of [-1, 1]) s.grid(20, 24, (u, w) => {
    const a = u * Math.PI * 2, b = w * Math.PI * 0.6, n = [side * Math.cos(b), Math.sin(b) * Math.cos(a), Math.sin(b) * Math.sin(a)], r = 0.031;
    const colour = b < 0.55 ? "#020506" : b < 0.62 ? "#e8d27a" : b < 1.12 ? "#25c8d8" : "#123a40";
    return [[side * 0.024 + n[0] * 0.021, 0.021 + n[1] * r, zAt(0.108) + n[2] * r], n, [0, 0], rgb(colour), 1];
  });
  // Three spines along the back and one on each side of the belly
  const spine = (base, tip, r) => s.grid(6, 3, (u, w) => {
    const a = u * Math.PI * 2, k = r * (1 - w * 0.95), n = [Math.cos(a), 0, Math.sin(a)];
    return [[0, 1, 2].map((i) => base[i] + (tip[i] - base[i]) * w + n[i] * k), n, [0, 0], rgb("#9db3a0"), 1];
  });
  for (const [t, high] of [[0.3, 0.072], [0.42, 0.08], [0.62, 0.032]]) { const y = curve(TOP, t) - 0.006; spine([0, y, zAt(t)], [0, y + high, zAt(t) - high * 0.55], 0.0055); }
  for (const side of [-1, 1]) spine([side * 0.045, -0.074, zAt(0.42)], [side * 0.085, -0.122, zAt(0.51)], 0.005);
  return s.build();
};

const finShape = () => {
  const s = shape(), clear = [0.75, 0.85, 0.7];
  // A flat fin in the middle of the body, from a base line to an outer edge, both given as [t, y] lists
  const middle = (base, outer, colour) => {
    const pick = (list, u) => { const f = u * (list.length - 1), i = Math.min(list.length - 2, Math.floor(f)), k = f - i; return [0, 1].map((j) => list[i][j] + (list[i + 1][j] - list[i][j]) * k); };
    s.grid(16, 5, (u, w) => { const a = pick(base, u), b = pick(outer, u); return [[0, a[1] + (b[1] - a[1]) * w, zAt(a[0] + (b[0] - a[0]) * w)], [1, 0, 0], [u, w], colour, 2]; });
  };
  middle([[0.655, 0.068], [0.75, 0.05], [0.89, 0.024]], [[0.70, 0.165], [0.77, 0.14], [0.85, 0.095], [0.935, 0.045]], clear);
  middle([[0.69, -0.058], [0.78, -0.037], [0.89, -0.019]], [[0.74, -0.14], [0.80, -0.122], [0.87, -0.085], [0.935, -0.04]], clear);
  middle([[0.985, 0.021], [0.985, -0.019]], [[1.115, 0.098], [1.137, 0.06], [1.128, 0.02], [1.128, -0.02], [1.137, -0.06], [1.115, -0.096]], clear);
  for (const side of [-1, 1]) s.grid(10, 5, (u, w) => {
    const a = (u - 0.5) * 1.5, r = 0.125 * w * (1 - 0.12 * Math.abs(u - 0.5));
    return [[side * 0.063, -0.03 + (u - 0.5) * 0.045 + Math.sin(a) * r, zAt(0.285) - Math.cos(a) * r], [side, 0, 0], [u, w], clear, 2, side * r];
  });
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
    .replace("#include <color_fragment>", "if (vKind > .5) diffuseColor.rgb = vColor.rgb;")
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
      }
      #include <opaque_fragment>`);
};

// A group of fish that swim independently. set(i, ...) moves one of them; call update() once per frame.
export const makeFish = (scene, count) => {
  const skin = makeSkin(), group = [bodyShape(), finShape()].map((geometry, k) => {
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
