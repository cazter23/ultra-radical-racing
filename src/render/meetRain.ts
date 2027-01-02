import * as T from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { cart } from './meetSupper';
import { seeded } from './city';
import type { LookPresetId } from './lookPresets';
import { canvasMap, type Kit } from './meetKit';

// Shared world-space puddle heightfield, 3-zone moisture masks, and raindrop ripples
// used identically by both the tarmac shader and the planar Reflector in puddles().
const MEET_PUDDLE_GLSL = /* glsl */ `
float meetHash21(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float meetNoise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(meetHash21(i), meetHash21(i + vec2(1.0, 0.0)), f.x),
    mix(meetHash21(i + vec2(0.0, 1.0)), meetHash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float meetHollow(vec2 p) {
  vec2 warp = vec2(meetNoise2(p * 0.16 + vec2(4.7, 1.9)), meetNoise2(p * 0.16 + vec2(9.3, 6.1))) - 0.5;
  vec2 q = p + warp * 2.4;
  float raw = meetNoise2(q * 0.19 + vec2(1.3, 3.7)) * 0.58
            + meetNoise2(q * 0.47 + vec2(7.1, 2.4)) * 0.29
            + meetNoise2(p * 1.35 + vec2(3.2, 8.6)) * 0.13;
  // Stretch contrast so matte dry islands (<0.32), damp rims (0.32..0.48), and puddles (>0.45) read crisply.
  float h = 0.46 + (raw - 0.5) * 1.45;
  vec2 hd = (p - vec2(1.2, 1.0)) * vec2(0.18, 0.24);
  float gy = (p.y + 12.6) * 0.45;
  h += exp(-dot(hd, hd)) * 0.12 + exp(-gy * gy) * 0.10 - (1.0 - smoothstep(-15.4, -14.2, p.y)) * 0.45;
  return clamp(h, 0.0, 1.0);
}
float meetDamp(float hollow, float wetness) { return smoothstep(0.32, 0.48, hollow) * wetness; }
float meetWater(float hollow, float wetness) { return smoothstep(0.45, 0.56, hollow) * wetness; }
vec2 meetRippleLayer(vec2 p, float t, float seedOff) {
  vec2 cell = floor(p), f = fract(p);
  float h1 = meetHash21(cell + seedOff), h2 = meetHash21(cell + seedOff + 19.73);
  vec2 d = f - vec2(0.22 + 0.56 * h1, 0.22 + 0.56 * h2);
  float life = fract(t * (0.72 + 0.36 * h1) + h2 * 6.2831);
  float dist = length(d), radius = life * 0.22, rd = (dist - radius) * 28.0;
  float env = exp(-rd * rd) * (1.0 - life) * smoothstep(0.0, 0.08, life);
  return (d / (dist + 1e-4)) * (sin((dist - radius) * 62.0) * env);
}
vec2 meetRainRipples(vec2 p, float t) {
  return meetRippleLayer(p * 1.15, t, 3.1) + meetRippleLayer(p * 1.65 + vec2(3.7, 7.1), t * 1.08 + 1.4, 11.7) * 0.72;
}
`;

// Analytic world-space resurfacing patch, glossy bitumen tar seams, and crisp hero-bay thermoplastic stripes.
const MEET_TARMAC_GLSL = /* glsl */ `
float meetBoxMask(vec2 p, vec2 c, vec2 h) {
  vec2 d = abs(p - c) - h;
  float sd = max(d.x, d.y), aa = max(fwidth(sd), 0.004);
  return 1.0 - smoothstep(-aa, aa, sd);
}
void meetPatchAndSeam(vec2 p, out float patchMask, out float tarMask) {
  // Darker asphalt resurfacing apron cut spanning x in [-13.2, 8.6], z in [-9.4, -6.8] (aligned to z=-6.8 joint).
  vec2 d = abs(p - vec2(-2.3, -8.1)) - vec2(10.9, 1.3);
  float sdPatch = max(d.x, d.y), aa = max(fwidth(sdPatch), 0.008);
  patchMask = 1.0 - smoothstep(-aa, aa, sdPatch);
  float sawEdge = 1.0 - smoothstep(0.014, 0.036, abs(sdPatch));
  float expJoint = (1.0 - smoothstep(0.012, 0.030, min(abs(p.y + 13.4), abs(p.y - 3.6)))) * (1.0 - smoothstep(22.0, 24.0, abs(p.x)));
  vec2 cw = vec2(meetNoise2(p * 0.28 + vec2(2.1, 4.3)), meetNoise2(p * 0.28 + vec2(11.4, 7.8))) - 0.5;
  float cField = abs(meetNoise2(p * 0.23 + cw * 1.4 + vec2(0.8, 5.2)) - 0.5);
  float cEnv = smoothstep(0.56, 0.72, meetNoise2(p * 0.14 + vec2(6.3, 1.7)));
  float crack = (1.0 - smoothstep(0.004, 0.013, cField)) * cEnv * smoothstep(-14.2, -12.5, p.y);
  tarMask = clamp(max(max(sawEdge, expJoint * 0.85), crack * 0.9), 0.0, 1.0);
}
float meetStripe(vec2 p) {
  // Hero bay rotated +0.57 rad (cos=0.841901, sin=0.539632) around (0, 0) + foreground double gold lines.
  vec2 hb = vec2(p.x * 0.841901 + p.y * 0.539632, -p.x * 0.539632 + p.y * 0.841901);
  vec2 hbSym = vec2(abs(hb.x), hb.y);
  float hero = max(meetBoxMask(hbSym, vec2(1.92, 0.08), vec2(0.048, 2.60)), meetBoxMask(hbSym, vec2(1.684, 2.64), vec2(0.284, 0.042)));
  float fg = max(meetBoxMask(p, vec2(0.0, 3.192), vec2(21.0, 0.0425)), meetBoxMask(p, vec2(0.0, 3.412), vec2(21.0, 0.0215)));
  return clamp(max(hero, fg), 0.0, 1.0);
}
`;

// Seamless mipmapped fine-stone aggregate DataTexture (R,G = normal slopes, B = stone height),
// tiled every ~1.5 m for crisp 3-5 mm crushed-stone roughness & grazing normals with zero sand noise.
function aggregateTexture(low: boolean): T.DataTexture {
  const size = low ? 256 : 512, mask = size - 1, rand = seeded(7041);
  const makeGrid = (n: number) => {
    const g = new Float32Array(n * n);
    for (let i = 0; i < g.length; i++) g[i] = rand();
    return g;
  };
  const g0 = makeGrid(size), n1 = size >> 1, g1 = makeGrid(n1), n2 = size >> 2, g2 = makeGrid(n2);
  const sample = (g: Float32Array, n: number, fx: number, fy: number) => {
    const m = n - 1, x0 = Math.floor(fx) & m, y0 = Math.floor(fy) & m, x1 = (x0 + 1) & m, y1 = (y0 + 1) & m;
    const tx = fx - Math.floor(fx), ty = fy - Math.floor(fy);
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = g[y0 * n + x0] + (g[y0 * n + x1] - g[y0 * n + x0]) * sx;
    const b = g[y1 * n + x0] + (g[y1 * n + x1] - g[y1 * n + x0]) * sx;
    return a + (b - a) * sy;
  };
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const idx = y * size + x;
    const raw = g0[idx] * 0.44 + sample(g1, n1, x * 0.5, y * 0.5) * 0.40 + sample(g2, n2, x * 0.25, y * 0.25) * 0.16;
    h[idx] = T.MathUtils.clamp(0.5 + (raw - 0.5) * 1.45, 0, 1);
  }
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ym = ((y - 1) & mask) * size, y0 = y * size, yp = ((y + 1) & mask) * size;
    for (let x = 0; x < size; x++) {
      const dx = (h[y0 + ((x + 1) & mask)] - h[y0 + ((x - 1) & mask)]) * 0.5;
      const dz = (h[yp + x] - h[ym + x]) * 0.5;
      const off = (y0 + x) * 4;
      data[off] = Math.round(T.MathUtils.clamp(0.5 - dx * 1.8, 0, 1) * 255);
      data[off + 1] = Math.round(T.MathUtils.clamp(0.5 - dz * 1.8, 0, 1) * 255);
      data[off + 2] = Math.round(h[y0 + x] * 255);
      data[off + 3] = 255;
    }
  }
  const tex = new T.DataTexture(data, size, size, T.RGBAFormat);
  tex.colorSpace = T.NoColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.magFilter = T.LinearFilter;
  tex.anisotropy = low ? 4 : 16;
  tex.needsUpdate = true;
  return tex;
}

function asphalt(low: boolean) {
  const rand = seeded(7014), res = low ? 1024 : 2048, s = res / 1024;
  return canvasMap(res, res, c => {
    // Smooth, solid charcoal-slate tarmac base (±1.7 px noise, zero daytime sand).
    const image = c.createImageData(res, res);
    for (let i = 0; i < image.data.length; i += 4) {
      const a = Math.max(38, Math.min(54, 45 + (rand() - .5) * 3.4));
      image.data[i] = a; image.data[i + 1] = a + 2; image.data[i + 2] = a + 4; image.data[i + 3] = 255;
    }
    c.putImageData(image, 0, 0);
    c.translate(512 * s, 736 * s); c.scale(20 * s, 20 * s);

    // Subtle broad organic weathering drift (low contrast, no blotches).
    for (let i = 0; i < 44; i++) {
      const x = rand() * 44 - 22, z = rand() * 34 - 26, r = 2.2 + rand() * 5.4, dark = i % 3 !== 0;
      const g = c.createRadialGradient(x, z, 0, x, z, r);
      g.addColorStop(0, dark ? 'rgba(14,17,24,.14)' : 'rgba(86,92,102,.07)');
      g.addColorStop(.6, dark ? 'rgba(14,17,24,.05)' : 'rgba(86,92,102,.025)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.beginPath(); c.arc(x, z, r, 0, Math.PI * 2); c.fill();
    }

    // Subtle darker resurfacing apron cut (reinforced by analytic saw-cut bitumen seam in shader).
    c.fillStyle = 'rgba(16,19,26,.22)'; c.fillRect(-13.2, -9.4, 21.8, 2.6);
    c.strokeStyle = 'rgba(8,10,14,.44)'; c.lineWidth = .042; c.strokeRect(-13.2, -9.4, 21.8, 2.6);

    // Worn driving-lane darkening & workshop apron oil patina.
    const lane = c.createLinearGradient(0, -7.5, 0, 4.5);
    lane.addColorStop(0, 'rgba(12,15,22,0)'); lane.addColorStop(.35, 'rgba(12,15,22,.15)');
    lane.addColorStop(.7, 'rgba(12,15,22,.13)'); lane.addColorStop(1, 'rgba(12,15,22,0)');
    c.fillStyle = lane; c.fillRect(-24, -7.5, 48, 12);
    for (let j = 0; j < 13; j++) for (let k = 0; k < 2; k++) {
      const ox = -19 + j * 3.07 + (rand() - .5) * .7, oz = -11.6 + rand() * 2.4, r = .35 + rand() * .65;
      const g = c.createRadialGradient(ox, oz, 0, ox, oz, r);
      g.addColorStop(0, 'rgba(8,10,16,.26)'); g.addColorStop(1, 'rgba(8,10,16,0)');
      c.fillStyle = g; c.beginPath(); c.arc(ox, oz, r, 0, Math.PI * 2); c.fill();
    }
    for (const wx of [-9, -2.6, 3.8]) {
      const g = c.createRadialGradient(wx, -13.8, .2, wx, -13.8, 2.6);
      g.addColorStop(0, 'rgba(10,12,18,.32)'); g.addColorStop(1, 'rgba(10,12,18,0)');
      c.fillStyle = g; c.beginPath(); c.arc(wx, -13.8, 2.6, 0, Math.PI * 2); c.fill();
    }

    // Apron paving joints & meandering hairline tar-sealed cracks.
    c.strokeStyle = 'rgba(10,13,18,.38)'; c.lineWidth = .042;
    for (const z of [-13.4, -6.8, 3.6]) { c.beginPath(); c.moveTo(-24, z); c.lineTo(24, z); c.stroke(); }
    for (let i = 0; i < 24; i++) {
      let x = rand() * 36 - 18, z = rand() * 20 - 16;
      const len = 1.2 + rand() * 3.2, steps = 6, dir = rand() * Math.PI * 2;
      c.beginPath(); c.moveTo(x, z);
      for (let j = 1; j <= steps; j++) {
        const a = dir + (rand() - .5) * .75, step = len / steps;
        const cx = x + Math.cos(a) * step * .5, cz = z + Math.sin(a) * step * .5;
        x += Math.cos(a) * step; z += Math.sin(a) * step;
        c.quadraticCurveTo(cx, cz, x, z);
      }
      c.strokeStyle = 'rgba(10,13,18,.24)'; c.lineWidth = .06; c.stroke();
      c.strokeStyle = 'rgba(16,20,27,.40)'; c.lineWidth = .018; c.stroke();
    }

    // Dual-wheel rubber scrub arcs in the turn-in apron.
    for (let i = 0; i < 7; i++) {
      const x = rand() * 22 - 11, z = rand() * 10 - 8, r = 3.8 + rand() * 3.6, a0 = rand() * 1.4, a1 = a0 + .45 + rand() * .65;
      c.strokeStyle = 'rgba(10,13,18,.16)'; c.lineWidth = .24;
      for (const dr of [0, 1.58]) { c.beginPath(); c.arc(x, z, r + dr, a0, a1); c.stroke(); }
    }

    // Rear bay markings, zebra crossing & kanji stencil (hero bay & foreground double gold lines
    // are rendered analytically at infinite sharpness via meetStripe in the tarmac shader).
    c.fillStyle = 'rgba(194,196,200,.9)';
    for (let j = 0; j < 13; j++) {
      const x = -19 + j * 3.07;
      c.fillRect(x - 1.54, -13.28, .105, 5.54);
      c.font = 'bold .58px sans-serif'; c.textAlign = 'center'; c.fillText('B ' + (12 + j), x, -8.11);
    }
    c.fillRect(-21, -13.33, 42, .11);
    c.fillStyle = 'rgba(216,154,68,.92)';
    for (let i = 0; i < 8; i++) c.fillRect(-8.15 + i * .36, -3.05, .21, 6.1);
    c.font = '900 .9px sans-serif'; c.fillStyle = 'rgba(220,216,200,.9)'; c.fillText('徐 行', -4, 1.45);
    for (let i = 0; i < 110; i++) {
      c.fillStyle = 'rgba(36,40,48,.14)';
      c.fillRect(rand() * 34 - 17, rand() * 18 - 13.5, .12 + rand() * .32, .035 + rand() * .06);
    }
  });
}

const MEET_ENV_PALETTES: Record<LookPresetId, {
  sky: readonly [number, string][];
  building: string;
  winA: string;
  winB: string;
  winAlpha: number;
  stripA: string;
  stripB: string;
  stripAlpha: number;
  sun?: { x: number; y: number; r: number; inner: string; outer: string };
}> = {
  daylight: {
    sky: [[0, '#2b74ab'], [.28, '#6eb4d6'], [.47, '#e8e3d2'], [.51, '#8c94a3'], [.68, '#5b6373'], [1, '#444b59']],
    building: '#526074', winA: '#d4e9f7', winB: '#eef6fc', winAlpha: .45,
    stripA: '#fffdf5', stripB: '#e3f4ff', stripAlpha: .72,
    sun: { x: 240, y: 150, r: 150, inner: 'rgba(255,250,234,.95)', outer: 'rgba(255,236,195,0)' },
  },
  goldenHour: {
    sky: [[0, '#224f84'], [.28, '#6e90b8'], [.46, '#f6b87c'], [.51, '#685060'], [.68, '#3b3246'], [1, '#2a2638']],
    building: '#342c44', winA: '#ffd694', winB: '#ffac6b', winAlpha: .68,
    stripA: '#ffd89a', stripB: '#fff0d2', stripAlpha: .82,
    sun: { x: 740, y: 205, r: 190, inner: 'rgba(255,224,158,.95)', outer: 'rgba(255,160,92,0)' },
  },
  dusk: {
    sky: [[0, '#1d3264'], [.28, '#5c5994'], [.46, '#ec7c92'], [.52, '#41385e'], [.70, '#2c2946'], [1, '#26263d']],
    building: '#262948', winA: '#ffc68c', winB: '#8ee8ff', winAlpha: .76,
    stripA: '#ffa4b0', stripB: '#d6eaff', stripAlpha: .72,
    sun: { x: 640, y: 225, r: 210, inner: 'rgba(255,156,144,.72)', outer: 'rgba(220,96,136,0)' },
  },
  night: {
    sky: [[0, '#07111e'], [.30, '#122638'], [.48, '#173446'], [.53, '#0b1420'], [.72, '#09101a'], [1, '#121b28']],
    building: '#0c1522', winA: '#ffca7a', winB: '#6ce4ff', winAlpha: 1,
    stripA: '#ff9f48', stripB: '#8be8ff', stripAlpha: .92,
  },
};

// Studio strips and lit bays in the clearcoat. Cached per time-of-day preset so idle movement stays inexpensive.
export function meetEnvironment(look: LookPresetId = 'night') {
  const pal = MEET_ENV_PALETTES[look] ?? MEET_ENV_PALETTES.night;
  const tex=canvasMap(1024,512,c=>{
    const sky=c.createLinearGradient(0,0,0,512);
    for(const [p,color] of pal.sky) sky.addColorStop(p,color);
    c.fillStyle=sky;c.fillRect(0,0,1024,512);
    if (pal.sun) {
      const g = c.createRadialGradient(pal.sun.x, pal.sun.y, 8, pal.sun.x, pal.sun.y, pal.sun.r);
      g.addColorStop(0, pal.sun.inner);
      g.addColorStop(1, pal.sun.outer);
      c.fillStyle = g;
      c.fillRect(0, 0, 1024, 512);
    }
    const rand=seeded(701);
    for(let i=0;i<75;i++) {
      const h=rand()*78;
      c.fillStyle=pal.building;c.fillRect(i*14,264-h,14,h);
      c.globalAlpha=pal.winAlpha;
      c.fillStyle=i%3?pal.winA:pal.winB;
      c.fillRect(i*14,253-h*.44,8,5);
      c.globalAlpha=1;
    }
    c.globalAlpha=pal.stripAlpha;
    for(let i=0;i<4;i++){
      c.fillStyle=i===1?pal.stripA:pal.stripB;
      c.fillRect(i*256+18,121+i*18,181,19);
      c.fillRect(i*256+18,146+i*18,181,4);
      c.fillRect(i*256+87,184,9,79);
    }
    c.globalAlpha=1;
  });
  tex.mapping=T.EquirectangularReflectionMapping;
  return tex;
}

function puddles(camera: T.Camera, timeUniform: { value: number }) {
  const mirror = new Reflector(new T.PlaneGeometry(40, 31), { textureWidth: 640, textureHeight: 360, multisample: 0 });
  mirror.getReflectionCamera(camera).layers.set(0);
  mirror.rotation.x = -Math.PI / 2; mirror.position.set(0, .005, -5);
  mirror.renderOrder = -3;
  const mat = mirror.material as T.ShaderMaterial;
  mat.transparent = true; mat.depthWrite = false;
  mat.uniforms.uWetness = { value: 1 };
  mat.uniforms.uTime = timeUniform;
  mat.vertexShader = mat.vertexShader
    .replace('void main()', 'varying vec3 vWorldPos;\nvoid main()')
    .replace('vUv =', 'vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvUv =');
  mat.fragmentShader = `
    uniform sampler2D tDiffuse;
    uniform float uWetness;
    uniform float uTime;
    varying vec4 vUv;
    varying vec3 vWorldPos;
    #include <logdepthbuf_pars_fragment>
    ${MEET_PUDDLE_GLSL}
    void main() {
      #include <logdepthbuf_fragment>
      float water = meetWater(meetHollow(vWorldPos.xz), uWetness);
      if (water <= 0.002) discard;
      float edgeFade = (1.0 - smoothstep(3.5, 8.5, vWorldPos.z))
        * (1.0 - smoothstep(16.5, 19.8, abs(vWorldPos.x))) * smoothstep(-20.2, -16.5, vWorldPos.z);
      if (edgeFade <= 0.002) discard;
      float rippleMask = smoothstep(0.65, 0.78, water) * smoothstep(0.55, 0.78, uWetness);
      vec2 rippleUv = rippleMask > 0.001 ? meetRainRipples(vWorldPos.xz, uTime) * (0.0028 * rippleMask) : vec2(0.0);
      vec2 uv = clamp(vUv.xy / max(vUv.w, 1e-4) + rippleUv, vec2(0.001), vec2(0.999));
      vec2 d = vec2(0.0007, 0.0014);
      vec3 col = texture2D(tDiffuse, uv).rgb * 0.5
        + 0.25 * (texture2D(tDiffuse, uv + d).rgb + texture2D(tDiffuse, uv - d).rgb);
      float om = clamp(1.0 - clamp(normalize(cameraPosition - vWorldPos).y, 0.0, 1.0), 0.0, 1.0);
      float om2 = om * om;
      float fresnel = 0.04 + 0.96 * (om2 * om2 * om);
      gl_FragColor = vec4(col, water * clamp(0.14 + 0.82 * fresnel, 0.0, 0.92) * edgeFade);
    }`;
  let dirty = true, frameTick = 0;
  const baseRender = mirror.onBeforeRender.bind(mirror);
  mirror.onBeforeRender = (renderer, scene, cam, geo, material, group) => {
    if (!dirty && (frameTick++ % 3) !== 0) return;
    dirty = false;
    baseRender(renderer, scene, cam, geo, material, group);
  };
  return Object.assign(mirror, {
    markDirty() { dirty = true; frameTick = 0; },
    setWetness(wetness: number) {
      const w = T.MathUtils.clamp(wetness, 0, 1);
      mat.uniforms.uWetness.value = w;
      mirror.visible = w > 0.02;
      if (mirror.visible) { dirty = true; frameTick = 0; }
    },
  });
}

function tarmacMaterial(low: boolean, wetUniform: { value: number }, timeUniform: { value: number }) {
  const tex = asphalt(low);
  tex.anisotropy = low ? 4 : 16;
  const aggregateTex = aggregateTexture(low);
  const mat = new T.MeshStandardMaterial({ map: tex, roughness: .88, metalness: .02 });
  let aggregateDisposed = false;
  const disposeAggregate = () => {
    if (aggregateDisposed) return;
    aggregateDisposed = true;
    aggregateTex.dispose();
  };
  mat.userData.aggregateMap = aggregateTex;
  mat.addEventListener('dispose', disposeAggregate);
  mat.customProgramCacheKey = () => `urr-meet-asphalt-v3-${low ? 'l' : 'h'}`;
  mat.onBeforeCompile = shader => {
    shader.uniforms.uMeetWetness = wetUniform;
    shader.uniforms.uTime = timeUniform;
    shader.uniforms.uMeetAggregate = { value: aggregateTex };
    shader.vertexShader =
      'varying vec3 vMeetWorldPos;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvMeetWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      );
    shader.fragmentShader =
      'uniform float uMeetWetness;\nuniform float uTime;\nuniform sampler2D uMeetAggregate;\nvarying vec3 vMeetWorldPos;\n' +
      shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + MEET_PUDDLE_GLSL + '\n' + MEET_TARMAC_GLSL)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float meetTargetRough = 0.88;
          vec2 meetNormalSlope = vec2(0.0);
          {
            vec2 wp = vMeetWorldPos.xz;
            // Fine mipmapped 3-5 mm aggregate tiled every 1.5 m (R,G = normal slopes, B = stone height).
            vec3 agg = texture2D(uMeetAggregate, wp / 1.5).rgb;
            float stoneH = agg.b;
            vec2 stoneSlope = agg.rg * 2.0 - 1.0;

            float hollow = meetHollow(wp);
            float damp = meetDamp(hollow, uMeetWetness);
            float water = meetWater(hollow, uMeetWetness);
            float patchMask = 0.0, tarMask = 0.0;
            meetPatchAndSeam(wp, patchMask, tarMask);

            // Subtle tonal drift + light aggregate albedo variation (±3.5% max, zero sand grain).
            float macro = meetNoise2(wp * 0.13 + vec2(2.4, 5.1));
            float canvasPaint = smoothstep(0.08, 0.20, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)));
            float stoneAlb = 1.0 + (stoneH - 0.5) * 0.07 * (1.0 - 0.65 * canvasPaint);
            diffuseColor.rgb *= (0.95 + 0.10 * macro) * stoneAlb * mix(1.0, 0.89, patchMask);

            // Sharp thermoplastic hero bay & foreground warm gold lines (#d89a44 in linear space).
            float scuff = smoothstep(0.58, 0.86, meetNoise2(wp * vec2(1.8, 0.65) + vec2(4.1, 1.3))) * 0.22
                        + smoothstep(0.70, 0.92, meetNoise2(wp * 6.8 + vec2(9.2, 3.4))) * 0.12;
            float stripeCov = meetStripe(wp) * (1.0 - scuff);
            vec3 goldLinear = vec3(0.687, 0.323, 0.058) * diffuse * (0.97 + 0.06 * stoneH);
            diffuseColor.rgb = mix(diffuseColor.rgb, goldLinear, stripeCov);

            float paintMask = clamp(max(canvasPaint, stripeCov), 0.0, 1.0);
            tarMask *= (1.0 - paintMask);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.011, 0.012, 0.015) * diffuse, tarMask * 0.78);
            diffuseColor.rgb *= (1.0 - 0.15 * damp - 0.13 * water);

            // 3-zone roughness: dry matte (~0.88 ± 0.12), thermoplastic (-0.18), bitumen tar (~0.22), damp (~0.46), puddle (~0.08).
            float dryRough = mix(0.88 + (stoneH - 0.5) * 0.24 - 0.06 * patchMask - 0.18 * paintMask, 0.22, tarMask);
            float dampRough = mix(0.46 + (stoneH - 0.5) * 0.10 - 0.08 * paintMask, 0.16, tarMask);
            meetTargetRough = mix(mix(dryRough, dampRough, damp), 0.08, water);

            // Gentle grazing micro-aggregate normal perturbation (0.058 dry), flattened smoothly to (0,1,0) in puddles.
            float distFade = mix(1.0, 0.35, smoothstep(14.0, 34.0, length(cameraPosition - vMeetWorldPos)));
            float bumpAmp = 0.058 * distFade * (1.0 - 0.35 * paintMask) * (1.0 - 0.75 * tarMask) * (1.0 - water);
            meetNormalSlope = stoneSlope * bumpAmp;

            float rippleMask = smoothstep(0.65, 0.78, water) * smoothstep(0.55, 0.78, uMeetWetness);
            if (rippleMask > 0.001) meetNormalSlope += meetRainRipples(wp, uTime) * (0.032 * rippleMask);
          }`,
        )
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(meetTargetRough, 0.06, 0.96);')
        .replace(
          '#include <normal_fragment_maps>',
          '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(normalize(vec3(meetNormalSlope.x, 1.0, meetNormalSlope.y)), 0.0)).xyz);',
        );
  };
  return { mat, disposeAggregate };
}

export function rain(kit: Kit, _scene: T.Group, camera: T.Camera) {
  const wetUniform = { value: 1 }, timeUniform = { value: 0 };
  const { mat: groundMat, disposeAggregate } = tarmacMaterial(kit.low, wetUniform, timeUniform);
  const ground = new T.Mesh(new T.PlaneGeometry(51.2, 51.2), groundMat);
  ground.position.z = -11.2; ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true; ground.userData.noShadowCast = true; ground.layers.set(1);
  kit.root.add(ground);
  const mirror = kit.low ? null : puddles(camera, timeUniform);
  if (mirror) kit.root.add(mirror);
  kit.ticks.push(t => { if (wetUniform.value > 0.55) timeUniform.value = t; });

  const vapor = canvasMap(64, 64, c => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'white'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  });
  let mistScale = 1;
  const mist = new T.PlaneGeometry(1, 1);
  for (let i = 0; i < (kit.low ? 4 : 16); i++) {
    const m = new T.Mesh(mist, new T.MeshBasicMaterial({ color: 0xd7ebff, map: vapor, transparent: true, depthWrite: false }));
    m.layers.set(1); kit.root.add(m);
    if (i >= (kit.low ? 3 : 12)) {
      m.material.color.setHex(0xffdfbb);
      kit.ticks.push(t => {
        const a = (i * .25 + t * .58) % 1;
        m.position.set(cart.x + cart.potX + .18 * a * Math.sin(t * 1.7 + i), cart.rim + a * .87, cart.z + cart.potZ);
        m.scale.setScalar(.24 + a * .62); m.material.opacity = .32 * Math.sin(a * Math.PI);
      });
      continue;
    }
    kit.ticks.push(t => {
      m.visible = mistScale > 0.01;
      if (!m.visible) return;
      const a = (i * .37 + t * .32) % 1;
      m.material.opacity = .094 * mistScale * Math.sin(a * Math.PI);
      m.scale.setScalar(.25 + a * 1.32);
      if (i < 8) m.position.set((i % 2 ? -6.7 : 5.9) + a * .34, .08 + a * 1.29, -3 + Math.sin(i) * .14);
      else { m.position.set((i % 2 ? -7.42 : 6.86) + a * .14, .21 + a * .49, -5.73 - .66 * a); m.scale.setScalar(.16 + a * .67); }
    });
  }
  let drops: T.InstancedMesh | null = null;
  if (!kit.low) {
    drops = new T.InstancedMesh(new T.BoxGeometry(.014, .116, .014), new T.MeshBasicMaterial({ color: 0xabcfea }), 20);
    const m = new T.Matrix4(); drops.frustumCulled = false; drops.layers.set(1); kit.root.add(drops);
    kit.ticks.push(t => {
      if (!drops || !drops.visible) return;
      for (let j = 0; j < drops.count; j++) {
        const a = (j * .419 + t * .48) % 1;
        drops.setMatrixAt(j, m.makeTranslation(j % 2 ? 6.97 : -12.3, 4.62 - 18 * a * a, -14.41 + j * .002));
      }
      drops.instanceMatrix.needsUpdate = true;
    });
  }
  return {
    markDirty() { mirror?.markDirty(); },
    setWeather(wetness: number, nightK: number) {
      const w = T.MathUtils.clamp(wetness, 0, 1), n = T.MathUtils.clamp(nightK, 0, 1);
      wetUniform.value = w;
      if (w <= 0.55) timeUniform.value = 0;
      groundMat.color.setRGB(T.MathUtils.lerp(1.0, 0.72, n), T.MathUtils.lerp(1.0, 0.74, n), T.MathUtils.lerp(1.01, 0.78, n));
      groundMat.roughness = 0.88; groundMat.metalness = 0.02;
      mistScale = n > 0.2 ? 0.2 + 0.8 * n : 0;
      if (drops) drops.visible = w > 0.55;
      mirror?.setWetness(w);
    },
    dispose() {
      disposeAggregate();
      if (mirror) { mirror.removeFromParent(); mirror.dispose(); mirror.geometry.dispose(); }
    },
  };
}
