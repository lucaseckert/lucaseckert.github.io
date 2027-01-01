// The look of the water: its colour and murk, sunlight and shadows, the surface, drifting specks,
// and the finishing pass that adds sunbeams and a soft glow
import * as THREE from "./three.min.js";

const SUN = new THREE.Vector3(0.34, 1, 0.3).normalize();
const sun = `vec3(${SUN.toArray().map((v) => v.toFixed(4))})`;

// Shared by every material, updated once per frame in game.js
export const shared = {
  uTime: { value: 0 }, uFish: { value: new THREE.Vector3() },
  uLight: { value: null }, uSunMap: { value: null }, uSunMatrix: { value: new THREE.Matrix4() },
};

// Water colour in each direction, how fast things fade into it, and whether the sun reaches a point
const WATER = /* glsl */`
  uniform float uTime; uniform vec3 uFish; uniform sampler2D uLight, uSunMap; uniform mat4 uSunMatrix;
  vec3 waterColour(vec3 dir) {
    vec3 c = mix(vec3(.002, .016, .018), vec3(.014, .098, .094), smoothstep(-.9, .1, dir.y));
    c = mix(c, vec3(.10, .44, .34), smoothstep(-.05, .95, dir.y));
    float s = max(dot(dir, ${sun}), 0.);
    return c + vec3(.34, .46, .22) * pow(s, 6.);
  }
  float murk(float distance) { return 1. - exp(-pow(distance * .046, 1.35)); }
  float sunAt(vec3 p) {
    vec3 s = (uSunMatrix * vec4(p, 1.)).xyz * .5 + .5;
    return step(s.z - .0025, texture2D(uSunMap, s.xy).r);
  }
  float softSunAt(vec3 p) {
    vec3 s = (uSunMatrix * vec4(p, 1.)).xyz * .5 + .5;
    vec2 at = s.xy * 4096. - .5, f = fract(at), base = (floor(at) + .5) / 4096.; float lit = 0.;
    for (int y = -1; y < 3; y++) for (int x = -1; x < 3; x++) {
      vec2 w = vec2(x < 0 ? 1. - f.x : x > 1 ? f.x : 1., y < 0 ? 1. - f.y : y > 1 ? f.y : 1.);
      lit += w.x * w.y * step(s.z - .0025, texture2D(uSunMap, base + vec2(x, y) / 4096.).r);
    }
    return lit / 9.;
  }
`;

// Every material that uses fog gets the water colour, shadows and ripples of sunlight
THREE.ShaderChunk.fog_pars_vertex = "#ifdef USE_FOG\n varying vec3 vFromEye;\n#endif";
THREE.ShaderChunk.fog_vertex = "#ifdef USE_FOG\n vFromEye = (vec4(mvPosition.xyz, 0.) * viewMatrix).xyz;\n#endif";
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\n varying vec3 vFromEye;\n ${WATER}\n#endif`;
THREE.ShaderChunk.fog_fragment = /* glsl */`
  #ifdef USE_FOG
    float away = length(vFromEye);
    vec3 eye = vFromEye / away, spot = vFromEye + cameraPosition;
    #ifdef LEAF // Plants right in front of the camera dissolve so they don't block the view
      if (smoothstep(.6, 1.9, away) < fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584))))) discard;
    #endif
    float up = abs(normalize(cross(dFdx(vFromEye), dFdy(vFromEye))).y);
    #ifdef LEAF
      float lit = sunAt(spot);
    #else
      float lit = softSunAt(spot);
    #endif
    // The fish's own shadow
    vec3 f = spot - uFish; float below = -dot(f, ${sun});
    lit *= 1. - .7 * smoothstep(.34, .04, length(f + ${sun} * below)) * smoothstep(.25, .6, below) * smoothstep(9., 1., below);
    vec2 at = (spot.xz - ${sun}.xz * spot.y / ${sun}.y) * .085;
    float ripples = min(texture2D(uLight, at + uTime * vec2(.013, .009)).r, texture2D(uLight, at * 1.27 - uTime * vec2(.011, .014)).r);
    gl_FragColor.rgb *= mix(vec3(.12, .25, .28), vec3(1.05, 1.02, .86) * (.8 + ripples * 6. * smoothstep(.0, .7, up)), lit) * exp(spot.y * .035);
    #ifdef LEAF // Leaves glow when the sun is behind them
      gl_FragColor.rgb *= 1. + vec3(4.2, 3.6, 1.2) * lit * pow(max(dot(eye, ${sun}), 0.), 3.);
    #endif
    gl_FragColor.rgb = mix(gl_FragColor.rgb, waterColour(eye), murk(away));
  #endif`;

// Connects a material to the shared values. extra(shader) can make further changes.
export const inWater = (material, extra, key = "") => {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared);
    extra?.(shader);
  };
  material.customProgramCacheKey = () => `water-${key}`;
  return material;
};

// Repeating pattern of rippling light, drawn once: bright where many small waves focus the light
export const makeLight = () => {
  const n = 512, canvas = document.createElement("canvas"), T = Math.PI * 2;
  canvas.width = canvas.height = n;
  const c = canvas.getContext("2d"), image = c.createImageData(n, n), light = new Float32Array(n * n);
  const waves = [[1, 2], [-2, 1], [3, 1], [1, -3], [4, 3], [-3, 4], [5, -2], [2, 5], [-5, -4], [6, 3]].map(([x, y], i) => [x, y, i * 2.4, 0.0125 / Math.hypot(x, y) ** 0.9]);
  // Follow a grid of light rays down through the waves and count where they land
  for (let y = 0; y < n * 2; y++) for (let x = 0; x < n * 2; x++) {
    let u = x / n / 2, v = y / n / 2;
    const u0 = u, v0 = v;
    for (const [a, b, phase, size] of waves) { const s = Math.cos((a * u0 + b * v0) * T + phase) * size; u += a * s * 1.3; v += b * s * 1.3; }
    const i = ((Math.floor(v * n) % n) + n) % n * n + ((Math.floor(u * n) % n) + n) % n;
    light[i] += 0.25;
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let sum = 0;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) sum += light[((y + j + n) % n) * n + ((x + i + n) % n)];
    const at = (y * n + x) * 4;
    image.data[at] = image.data[at + 1] = image.data[at + 2] = Math.min(255, (sum / 9) * 62);
    image.data[at + 3] = 255;
  }
  c.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
};

// Works out once which parts of the pond the sun reaches, by drawing the scene as the sun sees it
export const castShadows = (renderer, scene) => {
  const size = 4096, target = new THREE.WebGLRenderTarget(size, size, { depthTexture: new THREE.DepthTexture(size, size, THREE.FloatType) });
  const camera = new THREE.OrthographicCamera(-62, 62, 62, -62, 1, 140);
  camera.position.copy(SUN).multiplyScalar(70);
  camera.lookAt(0, -5, 0);
  camera.updateMatrixWorld();
  scene.overrideMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false });
  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  scene.overrideMaterial = null;
  shared.uSunMap.value = target.depthTexture;
  shared.uSunMatrix.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
};

const worldVertex = "varying vec3 vWorld; void main() { vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }";

export const addWater = (scene, { vents, glints, tones }) => {
  // Distant water all around
  const around = new THREE.Mesh(new THREE.SphereGeometry(130, 32, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: shared, vertexShader: worldVertex,
    fragmentShader: `varying vec3 vWorld; ${WATER} void main() { gl_FragColor = vec4(waterColour(normalize(vWorld - cameraPosition)), 1.); }`,
  }));
  around.renderOrder = -2;

  // The surface from below: a bright round window to the sky overhead, and a mirror of the pond beyond it
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(260, 260).rotateX(Math.PI / 2), new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: shared, vertexShader: worldVertex,
    fragmentShader: /* glsl */`
      varying vec3 vWorld; ${WATER}
      void main() {
        vec3 eye = vWorld - cameraPosition; float away = length(eye); eye /= away;
        vec2 p = vWorld.xz, tilt = vec2(0.);
        vec2 k = vec2(.9, .4); float size = .03;
        for (int i = 0; i < 6; i++) {
          tilt += normalize(k) * cos(dot(k, p) + uTime * (1. + .25 * float(i))) * size;
          k = mat2(.68, 1.13, -1.13, .68) * k; size *= .86;
        }
        float c = dot(eye, normalize(vec3(tilt.x, 1., tilt.y)));
        float turn = atan(eye.z, eye.x), trees = .735 + .022 * sin(turn * 5. + 1.) + .012 * sin(turn * 13.) + .007 * sin(turn * 31. + 2.) + .004 * sin(turn * 73.) + (tilt.x - tilt.y) * .12;
        vec3 sky = mix(vec3(.50, .86, .70), vec3(.26, .68, .78), smoothstep(.75, 1., c)) * (.85 + (tilt.x + tilt.y) * 3.5);
        sky += vec3(6., 5.6, 4.) * smoothstep(.965, 1., dot(normalize(eye + vec3(tilt.x, 0., tilt.y) * 1.6), normalize(${sun} + vec3(-.06, .25, -.05))));
        sky = mix(mix(vec3(.05, .20, .13), vec3(.10, .30, .16), smoothstep(.66, .76, c)), sky, smoothstep(trees, trees + .035, c));
        vec3 mirror = waterColour(vec3(eye.x, -eye.y * .25 + (tilt.x - tilt.y) * 1.8, eye.z)) * 1.25;
        vec3 colour = mix(mirror, sky, smoothstep(.65, .70, c));
        gl_FragColor = vec4(mix(colour, waterColour(eye), murk(away * .8)), 1.);
      }`,
  }));

  // Specks in the water. They wrap around the camera, so there are always some nearby.
  const uSize = { value: 1 };
  const points = (count, size, spread, vertexShader, fragmentShader, blending) => {
    const g = new THREE.BufferGeometry(), at = new Float32Array(count * size);
    for (let i = 0; i < at.length; i++) at[i] = Math.random() * spread;
    g.setAttribute("position", new THREE.BufferAttribute(at, size));
    const mesh = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending, uniforms: { ...shared, uSize }, vertexShader: WATER + vertexShader, fragmentShader: WATER + fragmentShader }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    return mesh;
  };
  const specks = points(1500, 3, 24, `
    uniform float uSize; varying float vA;
    void main() {
      vec3 p = position + vec3(sin(uTime * .21 + position.y), -uTime * .06 + sin(uTime * .3 + position.x) * .25, cos(uTime * .17 + position.x));
      p = mod(p - cameraPosition, 24.) - 12. + cameraPosition;
      vec4 v = viewMatrix * vec4(p, 1.);
      float size = .008 + .022 * pow(fract(position.x * 7.3), 3.);
      vA = smoothstep(.5, 1.8, -v.z) * (1. - smoothstep(6., 12., length(v.xyz))) * step(p.y, -.05) * (.12 + sunAt(p));
      gl_PointSize = max(uSize * size / max(-v.z, .1), 1.5);
      gl_Position = projectionMatrix * v;
    }`, "varying float vA; void main() { float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(.55, .8, .5) * vA * .5 * smoothstep(.5, .05, d), 1.); }", THREE.AdditiveBlending);

  // Bubbles rising in strings from the mud
  const bubbles = points(vents.length * 9, 3, 1, `
    uniform float uSize; varying float vFar;
    void main() {
      float life = fract(position.y * .6 + uTime * .055);
      vec3 p = vec3(position.x, 0., position.z);
      float rise = life * -vent.y; p = vent + vec3(sin(rise * 1.7 + position.x * 9.) * .16, rise, cos(rise * 1.3 + position.z * 9.) * .16);
      vec4 v = viewMatrix * vec4(p, 1.);
      vFar = murk(length(v.xyz));
      gl_PointSize = uSize * (.035 + .07 * position.x) * (.6 + life * .6) / max(-v.z, .2);
      gl_Position = projectionMatrix * v;
    }`.replace("uniform float uSize;", "uniform float uSize; attribute vec3 vent;"), `
    varying float vFar;
    void main() {
      vec2 q = gl_PointCoord - .5; float d = length(q) * 2.;
      float a = smoothstep(.55, .95, d) * .5 + .05 + smoothstep(.3, 0., length(q - vec2(-.17, -.17)) * 2.) * 1.5;
      gl_FragColor = vec4(vec3(.35, .8, .65) * a * smoothstep(1., .9, d) * (1. - vFar), 1.);
    }`, THREE.AdditiveBlending);
  const from = new Float32Array(vents.length * 27);
  for (let i = 0; i < vents.length * 9; i++) from.set(vents[i % vents.length], i * 3);
  bubbles.geometry.setAttribute("vent", new THREE.BufferAttribute(from, 3));

  // Glints on the plants
  const sparkle = points(1, 3, 1, `
    uniform float uSize; attribute vec3 tone; varying vec3 vC;
    void main() {
      float seed = fract(position.x * 7.1 + position.z * 3.3), d;
      vec3 p = position + vec3(sin(uTime * .8 + position.x * .3), 0., cos(uTime * .6 + position.z * .3)) * .25;
      vec4 v = viewMatrix * vec4(p, 1.); d = length(v.xyz);
      vC = tone * (.1 + 2.6 * pow(.5 + .5 * sin(uTime * (.4 + seed) + seed * 90.), 5.)) * (.25 + sunAt(p)) * (1. - murk(d)) * smoothstep(.8, 2.5, d);
      gl_PointSize = max(uSize * (.03 + .03 * seed) / max(-v.z, .1), 2.2);
      gl_Position = projectionMatrix * v;
    }`, "varying vec3 vC; void main() { float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * exp(-d * d * 5.) * smoothstep(1., .8, d), 1.); }", THREE.AdditiveBlending);
  sparkle.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(glints), 3));
  sparkle.geometry.setAttribute("tone", new THREE.BufferAttribute(new Float32Array(tones), 3));

  scene.add(around, surface, specks, bubbles, sparkle);
  return { uSize, update: (camera) => around.position.copy(camera.position) };
};

// Draws the scene, then adds sunbeams, glow and the final colours
export const makePicture = (renderer, uSize) => {
  const size = new THREE.Vector2(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), page = new THREE.Scene();
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  sheet.frustumCulled = false;
  page.add(sheet);
  const pass = (uniforms, fragmentShader) => new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, uniforms, fragmentShader: `varying vec2 vUv; ${fragmentShader}`,
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",
  });
  const target = (options) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...options });
  const picture = target({ depthBuffer: true, samples: 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.FloatType) });
  const beams = target(), glow = [1, 2, 3, 4, 5].map(() => target());

  const beamPass = pass({ ...shared, uDepth: { value: picture.depthTexture }, uBack: { value: new THREE.Matrix4() } }, /* glsl */`
    uniform sampler2D uDepth; uniform mat4 uBack; ${WATER}
    void main() {
      vec4 end = uBack * vec4(vec3(vUv, texture2D(uDepth, vUv).r) * 2. - 1., 1.);
      vec3 ray = end.xyz / end.w - cameraPosition; float far = length(ray); ray /= far;
      float reach = min(far, 34.); if (ray.y > .001) reach = min(reach, -cameraPosition.y / ray.y);
      float t = reach / 30. * fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))), sum = 0.;
      for (int i = 0; i < 30; i++) {
        vec3 p = cameraPosition + ray * t;
        vec2 at = (p.xz - ${sun}.xz * p.y / ${sun}.y) * .03;
        float gaps = textureLod(uLight, at + uTime * vec2(.0022, .0016), 4.).r * textureLod(uLight, at * 2.3 - uTime * .002, 3.).r;
        sum += sunAt(p) * (.04 + smoothstep(.03, .14, gaps)) * exp(p.y * .07 - t * .05);
        t += reach / 30.;
      }
      float s = max(dot(ray, ${sun}), 0.);
      gl_FragColor = vec4(vec3(.50, .86, .52) * sum * reach / 30. * (.05 + .20 * s * s * s), far);
    }`);
  const shrink = pass({ uFrom: { value: null }, uStep: { value: new THREE.Vector2() } }, `uniform sampler2D uFrom; uniform vec2 uStep;
    void main() { vec3 c = vec3(0.); for (int i = 0; i < 4; i++) c += min(texture2D(uFrom, vUv + uStep * (vec2(i & 1, i >> 1) * 2. - 1.)).rgb, 8.); gl_FragColor = vec4(c * .25, 1.); }`);
  const spread = pass({ uFrom: { value: null }, uStep: { value: new THREE.Vector2() } }, `uniform sampler2D uFrom; uniform vec2 uStep;
    void main() { vec3 c = vec3(0.); for (int i = 0; i < 4; i++) c += texture2D(uFrom, vUv + uStep * (vec2(i & 1, i >> 1) * 2. - 1.)).rgb; gl_FragColor = vec4(c * .25, 1.); }`);
  spread.blending = THREE.AdditiveBlending;
  spread.transparent = true;
  const finish = pass({ uPicture: { value: picture.texture }, uBeams: { value: beams.texture }, uGlow: { value: glow[0].texture }, uDot: { value: new THREE.Vector2() }, uShow: { value: 0 } }, /* glsl */`
    uniform sampler2D uPicture, uBeams, uGlow; uniform vec2 uDot; uniform float uShow;
    void main() {
      vec3 c = texture2D(uPicture, vUv).rgb, b = vec3(0.);
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) b += texture2D(uBeams, vUv + vec2(x, y) * uDot * 2.).rgb;
      c += b / 9.;
      c = mix(c, texture2D(uGlow, vUv).rgb * .2, .28);
      vec2 q = vUv - .5;
      c *= (1. - dot(q, q) * .8) * 1.25 * uShow;
      c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14); // Film-like contrast
      float grey = dot(c, vec3(.21, .72, .07));
      c = mix(vec3(grey), c, 1.08);
      c = pow(clamp(c, 0., 1.), vec3(1. / 2.2));
      c += (fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))) - .5) / 255.;
      gl_FragColor = vec4(c, 1.);
    }`);

  const draw = (material, to) => { sheet.material = material; renderer.setRenderTarget(to); renderer.render(page, flat); };
  renderer.autoClear = false;
  return {
    resize() {
      renderer.getDrawingBufferSize(size);
      picture.setSize(size.x, size.y);
      beams.setSize(size.x >> 1, size.y >> 1);
      glow.forEach((g, i) => g.setSize(Math.max(2, size.x >> (i + 1)), Math.max(2, size.y >> (i + 1))));
      finish.uniforms.uDot.value.set(1 / size.x, 1 / size.y);
      uSize.value = size.y;
    },
    render(scene, camera, show) {
      renderer.setRenderTarget(picture);
      renderer.clear();
      renderer.render(scene, camera);
      beamPass.uniforms.uBack.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
      // cameraPosition belongs to the camera being drawn with, so the flat camera borrows the real one's position
      flat.position.copy(camera.position);
      draw(beamPass, beams);
      let from = picture;
      for (const g of glow) { shrink.uniforms.uFrom.value = from.texture; shrink.uniforms.uStep.value.set(0.5 / from.width, 0.5 / from.height); draw(shrink, g); from = g; }
      for (let i = glow.length - 1; i > 0; i--) { spread.uniforms.uFrom.value = glow[i].texture; spread.uniforms.uStep.value.set(0.6 / glow[i].width, 0.6 / glow[i].height); draw(spread, glow[i - 1]); }
      finish.uniforms.uShow.value = show;
      draw(finish, null);
    },
  };
};
