import * as THREE from 'three';
import type { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { RENDER } from './renderConfig';
import { resolveTrackLookPreset, resolveTrackSkyAccent, type LookPresetId } from './lookPresets';
import type { DrivingRoute } from '../track/DrivingRoute';
import type { CityDecorator } from '../track/route';
import { NetworkRoute } from '../track/NetworkRoute';
import { cityDecoratorFor } from '../tracks/registry';
import { buildCity, rebuildCity, refreshCityMaterials, seeded } from './city';
import { buildHorizonBackdrop } from './horizonBackdrop';
import { createCircuitGroundMaterial } from './groundMaterial';
import { refreshPostFx } from './postfx';
import { refreshTrackMaterials } from '../track/trackMesh';
import { refreshCarMaterials } from '../car/carMesh';

const DEG = Math.PI / 180;

/** Unit vector pointing toward the sun from RENDER.sunAzimuth / RENDER.sunElevation. */
export function sunDirection(out = new THREE.Vector3()) {
  const az = RENDER.sunAzimuth * DEG;
  const el = RENDER.sunElevation * DEG;
  const ce = Math.cos(el);
  return out.set(Math.sin(az) * ce, Math.sin(el), Math.cos(az) * ce).normalize();
}

/** Sunlit urban concrete/paved ground texture beyond the road and pavements. */
export function groundTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256; // 24 m
  const g = c.getContext('2d')!;
  const rnd = seeded(5);
  g.fillStyle = '#7e8798';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2800; i++) {
    const v = 110 + Math.floor(rnd() * 32);
    g.fillStyle = `rgb(${v - 3},${v},${v + 8})`;
    g.fillRect(rnd() * 256, rnd() * 256, 1.5, 1.5);
  }
  // Subtle paving block variations & expansion joints
  for (let i = 0; i < 6; i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(55,65,85,0.1)';
    g.fillRect(rnd() * 256, rnd() * 256, 36 + rnd() * 76, 24 + rnd() * 58);
  }
  g.strokeStyle = 'rgba(72,82,102,0.22)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, 128);
  g.lineTo(256, 128);
  g.moveTo(128, 0);
  g.lineTo(128, 256);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * Tiny procedural equirectangular reflection map (sky zenith → horizon → sunlit urban ground + sun glint).
 * Gives glossy cars, dark windscreens, brushed steel and satin asphalt crisp daytime sky reflections
 * with zero extra draw calls and zero shadow-map overhead.
 */
function buildSkyEnvTexture(decorator?: CityDecorator) {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;

  const grad = g.createLinearGradient(0, 0, 0, h);
  // Hazy skylight and darker lower asphalt/concrete give crisp horizon contrast on car flanks.
  const day = RENDER.lookPreset === 'daylight';
  const nightK = Math.min(1, RENDER.nightGlow);
  const skyLight = (hex: string) => day
    ? new THREE.Color(hex).lerp(new THREE.Color(0xfff3dd), 0.28).getStyle()
    : hex;
  grad.addColorStop(0.0, skyLight(RENDER.skyTop));
  grad.addColorStop(0.28, skyLight(RENDER.skyMid));
  grad.addColorStop(0.47, RENDER.skyHorizon);
  grad.addColorStop(0.495, day ? '#f7fbff' : RENDER.skyHorizon);
  grad.addColorStop(0.515, day ? '#636c7d' : nightK > 0.15 ? '#10202b' : '#434b5c');
  grad.addColorStop(0.68, day ? '#3d4556' : nightK > 0.15 ? '#0a151e' : '#2c3342');
  grad.addColorStop(1.0, day ? '#1d222c' : nightK > 0.15 ? '#060d14' : '#151924');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);

  // Longitudinal upper-hemisphere cloud/sky specular bands for liquid clearcoat highlights.
  const bandScale = 1 - 0.78 * nightK;
  const bands: [number, number, number][] = [
    [0.14, 0.045, (day ? 0.24 : 0.14) * bandScale],
    [0.26, 0.032, (day ? 0.34 : 0.2) * bandScale],
    [0.37, 0.022, (day ? 0.42 : 0.25) * bandScale],
    [0.482, 0.018, (day ? 0.72 : 0.45) * bandScale],
  ];
  for (const [cy, bh, alpha] of bands) {
    if (alpha <= 0.01) continue;
    const y0 = (cy - bh) * h;
    const y1 = (cy + bh) * h;
    const bg = g.createLinearGradient(0, y0, 0, y1);
    bg.addColorStop(0, 'rgba(255,253,246,0)');
    bg.addColorStop(0.5, `rgba(255,253,246,${alpha})`);
    bg.addColorStop(1, 'rgba(255,253,246,0)');
    g.fillStyle = bg;
    g.fillRect(0, y0, w, y1 - y0);
  }

  // Crisp dark urban skyline silhouette along the horizon to sharpen automotive body creases.
  const rnd = seeded(917);
  const horizonY = Math.round(h * 0.515);
  let x = 0;
  while (x < w) {
    const bw = 6 + Math.floor(rnd() * 14);
    const bh = 5 + Math.floor(rnd() * 20);
    const tone = day ? 26 + Math.floor(rnd() * 22) : 12 + Math.floor(rnd() * 14);
    g.fillStyle = `rgb(${tone},${tone + 8},${tone + 18})`;
    g.fillRect(x, horizonY - bh, bw - 1, bh + 3);
    x += bw;
  }

  // Smooth city-neon / track-local horizon bands at dusk/night so glossy car paint, glass & puddles sheen cleanly.
  if (nightK > 0.15) {
    const neonRnd = seeded(4029);
    const palette = resolveTrackSkyAccent(decorator).envNeonPalette;
    for (let i = 0; i < 18; i++) {
      const [r, gr, b] = palette[i % palette.length];
      const sx = neonRnd() * w;
      const sw = 28 + neonRnd() * 44;
      const sy = horizonY - 24 + neonRnd() * 26;
      const haloH = 22 + neonRnd() * 22;
      for (const ox of [-w, 0, w]) {
        const halo = g.createLinearGradient(0, sy - haloH * 0.5, 0, sy + haloH * 0.5);
        halo.addColorStop(0, `rgba(${r},${gr},${b},0)`);
        halo.addColorStop(0.5, `rgba(${r},${gr},${b},${0.36 * nightK})`);
        halo.addColorStop(1, `rgba(${r},${gr},${b},0)`);
        g.fillStyle = halo;
        g.fillRect(sx + ox, sy - haloH * 0.5, sw, haloH);
        // Gentle mirrored reflection gradient on lower wet hemisphere
        const refY = horizonY + 4 + neonRnd() * 24;
        const refH = 18;
        const refG = g.createLinearGradient(0, refY, 0, refY + refH);
        refG.addColorStop(0, `rgba(${r},${gr},${b},0)`);
        refG.addColorStop(0.35, `rgba(${r},${gr},${b},${0.18 * nightK})`);
        refG.addColorStop(1, `rgba(${r},${gr},${b},0)`);
        g.fillStyle = refG;
        g.fillRect(sx + ox, refY, sw * 0.95, refH);
      }
    }
  }

  // Warm sun glint disc + crisp specular core (wrapped horizontally for seamless equirectangular U).
  const sunU = (((RENDER.sunAzimuth % 360) + 360) % 360) / 360;
  const sunV = (90 - RENDER.sunElevation) / 180;
  const sx = sunU * w;
  const sy = sunV * h;
  for (const ox of [-w, 0, w]) {
    const sunGrad = g.createRadialGradient(sx + ox, sy, 2, sx + ox, sy, 52);
    sunGrad.addColorStop(0, 'rgba(255,254,248,1)');
    sunGrad.addColorStop(0.14, 'rgba(255,250,235,0.85)');
    sunGrad.addColorStop(0.45, 'rgba(255,244,218,0.28)');
    sunGrad.addColorStop(1, 'rgba(255,244,218,0)');
    g.fillStyle = sunGrad;
    g.fillRect(0, 0, w, h);
  }

  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface EnvState {
  scene: THREE.Scene;
  decorator?: CityDecorator;
  cx: number;
  cz: number;
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  sky: THREE.Mesh;
  skyUniforms: {
    uTop: { value: THREE.Color };
    uMid: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uSunGlow: { value: number };
    uCloudAmount: { value: number };
    uNightGlow: { value: number };
    uNightHorizonA: { value: THREE.Color };
    uNightHorizonB: { value: THREE.Color };
  };
  envTex: THREE.CanvasTexture;
}

let env: EnvState | null = null;

/**
 * The 6 km ground plane. On a 'city' NetworkRoute with an authored waterfront (C1a-5, M8) the water polygon is
 * cut out so the bay, which sits below the ground at waterY, shows through. Every other route keeps the
 * plain PlaneGeometry (flat routes are unchanged).
 */
export function floorGeometry(track: DrivingRoute, cx: number, cz: number) {
  const isCityNet = track instanceof NetworkRoute && track.definition.presentation === 'city';
  const holes: (readonly (readonly [number, number])[])[] = [];
  if (isCityNet) {
    const water = track.definition.waterfront?.water;
    if (water && water.length >= 3) holes.push(water);
    for (const poly of track.definition.groundCutouts ?? []) {
      if (poly.length >= 3) holes.push(poly);
    }
  }
  if (holes.length === 0) return new THREE.PlaneGeometry(6000, 6000);
  // Local XY of the floor mesh (rotation.x = -PI/2 at (cx, cz)): local (x, y) = world (x - cx, -(z - cz)).
  const shape = new THREE.Shape([
    new THREE.Vector2(-3000, -3000),
    new THREE.Vector2(3000, -3000),
    new THREE.Vector2(3000, 3000),
    new THREE.Vector2(-3000, 3000),
  ]);
  for (const hole of holes) {
    shape.holes.push(new THREE.Path(hole.map(([x, z]) => new THREE.Vector2(x - cx, -(z - cz)))));
  }
  const geo = new THREE.ShapeGeometry(shape);
  // Same 0..1 UVs as the 6000 m PlaneGeometry, so the ground texture repeat is unchanged.
  const p = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + 3000) / 6000, (p.getY(i) + 3000) / 6000);
  uv.needsUpdate = true;
  return geo;
}

export function buildEnvironment(
  scene: THREE.Scene,
  track: DrivingRoute | null,
  options?: { skipCity?: boolean; skipGround?: boolean },
) {
  const fogColor = new THREE.Color(RENDER.fogColor);
  scene.background = fogColor.clone();
  scene.fog = new THREE.FogExp2(fogColor, RENDER.fogDensity);

  // Centre of the track, so the sky, sun target and ground sit around it.
  let cx = 0;
  let cz = 0;
  if (track) {
    for (let i = 0; i < track.n; i++) {
      cx += track.px[i];
      cz += track.pz[i];
    }
    cx /= track.n;
    cz /= track.n;
  }

  const hemi = new THREE.HemisphereLight(RENDER.hemiSkyColor, RENDER.hemiGroundColor, RENDER.hemiIntensity);
  scene.add(hemi);

  const sunDir = sunDirection();
  const sun = new THREE.DirectionalLight(RENDER.sunColor, RENDER.sunIntensity);
  sun.position.set(cx + sunDir.x * 400, sunDir.y * 400, cz + sunDir.z * 400);
  sun.target.position.set(cx, 0, cz);
  scene.add(sun);
  scene.add(sun.target);

  const decorator = track instanceof NetworkRoute ? cityDecoratorFor(track.definition) : undefined;
  const skyAccent = resolveTrackSkyAccent(decorator);

  const envTex = buildSkyEnvTexture(decorator);
  scene.environment = envTex;
  scene.environmentIntensity = RENDER.envIntensity;

  // Daytime sky dome: 3-stop azure gradient, warm sun halo, and soft procedural sunlit cumulus clouds.
  const skyUniforms = {
    uTop: { value: new THREE.Color(RENDER.skyTop) },
    uMid: { value: new THREE.Color(RENDER.skyMid) },
    uHorizon: { value: new THREE.Color(RENDER.skyHorizon) },
    uSunDir: { value: sunDir.clone() },
    uSunColor: { value: new THREE.Color(RENDER.sunColor) },
    uSunGlow: { value: RENDER.sunGlow },
    uCloudAmount: { value: RENDER.cloudAmount },
    uNightGlow: { value: RENDER.nightGlow },
    uNightHorizonA: { value: new THREE.Color(...skyAccent.nightHorizonA) },
    uNightHorizonB: { value: new THREE.Color(...skyAccent.nightHorizonB) },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(3000, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthTest: true,
      depthWrite: false,
      depthFunc: THREE.LessEqualDepth,
      fog: false,
      uniforms: skyUniforms,
      vertexShader: `
        varying vec3 vP;
        void main() {
          vP = normalize(position);
          vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = clip.xyww;
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uSunGlow;
        uniform float uCloudAmount;
        uniform float uNightGlow;
        uniform vec3 uNightHorizonA;
        uniform vec3 uNightHorizonB;
        varying vec3 vP;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        float fbm(vec2 p) {
          float s = 0.0;
          float a = 0.5;
          mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 4; i++) {
            s += a * noise(p);
            p = m * p * 2.05 + vec2(17.1, 31.7);
            a *= 0.5;
          }
          return s;
        }

        void main() {
          vec3 dir = normalize(vP);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 lower = mix(uHorizon, uMid, smoothstep(0.0, 0.28, h));
          vec3 c = mix(lower, uTop, pow(smoothstep(0.12, 0.92, h), 0.85));
          // Below horizon softly matches fog/haze
          c = mix(uHorizon * 0.92, c, smoothstep(-0.08, 0.02, dir.y));

          // Subtle track-local horizon skyglow at dusk/night
          if (uNightGlow > 0.01) {
            float cityGlow = exp(-max(dir.y, 0.0) * 11.0) * smoothstep(-0.08, 0.02, dir.y) * uNightGlow;
            float azWave = 0.5 + 0.5 * sin(atan(dir.x, dir.z) * 3.0);
            c += mix(uNightHorizonA, uNightHorizonB, azWave) * cityGlow * 0.55;
          }

          // Sun/moon disc + atmospheric Mie glow
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float halo = pow(sunDot, 5.0) * 0.16 + pow(sunDot, 48.0) * 0.42;
          float disc = smoothstep(0.9982, 0.9995, sunDot) * 1.1;
          c += uSunColor * (halo + disc) * uSunGlow * smoothstep(-0.02, 0.08, dir.y);

          // Procedural clouds: warm sunlit coastal wisps by day, dark moody silhouettes at night
          if (uCloudAmount > 0.001 && dir.y > 0.02) {
            vec2 uv = dir.xz / (dir.y + 0.16) * 0.72 + vec2(2.4, -1.1);
            float n = fbm(uv) * 0.72 + fbm(uv * 2.15 + vec2(4.2, -2.8)) * 0.28;
            float nSun = fbm(uv + normalize(uSunDir).xz * 0.12);
            float threshold = mix(0.68, 0.34, clamp(uCloudAmount, 0.0, 1.0));
            float cov = smoothstep(threshold, threshold + 0.18, n);
            cov *= smoothstep(0.025, 0.12, dir.y) * smoothstep(0.92, 0.32, dir.y);
            float lit = clamp(0.45 + (n - nSun) * 3.2 + pow(sunDot, 5.0) * 0.4, 0.0, 1.0);
            float nightK = clamp(uNightGlow, 0.0, 1.0);
            vec3 dayShade = mix(uMid, uHorizon, 0.42);
            vec3 dayLit = mix(vec3(0.98, 0.96, 0.92), uSunColor, 0.28);
            vec3 nightShade = uTop * 0.95 + vec3(0.01, 0.03, 0.04);
            vec3 nightLit = mix(uMid * 1.15, uHorizon * 1.12, 0.55);
            vec3 cloudShade = mix(dayShade, nightShade, nightK);
            vec3 cloudLit = mix(dayLit, nightLit, nightK);
            c = mix(c, mix(cloudShade, cloudLit, lit), cov * mix(0.88, 0.52, nightK));
          }

          gl_FragColor = vec4(c, 1.0);
        }
      `,
    }),
  );
  sky.position.set(cx, 0, cz);
  // Render after opaque world geometry (renderOrder = 0) and before transparent passes so
  // hardware Early-Z skips shading sky pixels occluded by road, buildings, terrain and cars.
  sky.renderOrder = 100;
  sky.frustumCulled = false;
  scene.add(sky);

  // Ground plane beyond the road and pavements: opted-in circuits use a biome-local procedural
  // surface with two-scale world-space variation; all other routes keep the legacy urban floor.
  if (!options?.skipGround && track) {
    const circuitGround = createCircuitGroundMaterial(decorator, RENDER.gfxPreset === 'low');
    let floorMat: THREE.MeshStandardMaterial;
    if (circuitGround) {
      floorMat = circuitGround.material;
    } else {
      const ground = groundTexture();
      ground.repeat.set(6000 / 24, 6000 / 24);
      floorMat = new THREE.MeshStandardMaterial({
        map: ground,
        roughness: 0.92,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      });
    }
    const floor = new THREE.Mesh(floorGeometry(track, cx, cz), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(cx, -0.15, cz);
    floor.receiveShadow = true;
    floor.userData.noShadowCast = true;
    if (circuitGround) {
      floor.userData.disposeMaterial = true;
      floor.onBeforeRender = circuitGround.syncUniforms;
    }
    scene.add(floor);
  }

  // Distant horizon silhouette ring framing daylight, golden-hour, dusk, and night vistas cleanly into fog.
  if (!options?.skipCity && track && (!(track instanceof NetworkRoute) || track.definition.presentation === 'city')) {
    scene.add(buildHorizonBackdrop(track, cx, cz, RENDER.gfxPreset === 'low'));
  }

  env = { scene, decorator, cx, cz, hemi, sun, sky, skyUniforms, envTex };
  // Flat routes always get the city; a NetworkRoute only with `presentation: 'city'` (C1a-4). 'fixture' stays bare.
  if (!options?.skipCity && track && (!(track instanceof NetworkRoute) || track.definition.presentation === 'city')) {
    buildCity(scene, track);
  }
  return skyUniforms;
}

export function setEnvironmentSkyVisible(visible: boolean) {
  if (env) env.sky.visible = visible;
}

/** Pushes live sky, sun, fog, light and reflection edits from RENDER without rebuilding geometry. */
export function refreshEnvironment() {
  if (!env) return;
  const { scene, cx, cz, hemi, sun, skyUniforms } = env;
  const fogColor = new THREE.Color(RENDER.fogColor);
  scene.background = fogColor;
  if (scene.fog instanceof THREE.FogExp2) {
    scene.fog.color.copy(fogColor);
    scene.fog.density = RENDER.fogDensity;
  }
  const dir = sunDirection();
  sun.position.set(cx + dir.x * 400, dir.y * 400, cz + dir.z * 400);
  sun.color.set(RENDER.sunColor);
  sun.intensity = RENDER.sunIntensity;

  hemi.color.set(RENDER.hemiSkyColor);
  hemi.groundColor.set(RENDER.hemiGroundColor);
  hemi.intensity = RENDER.hemiIntensity;

  skyUniforms.uTop.value.set(RENDER.skyTop);
  skyUniforms.uMid.value.set(RENDER.skyMid);
  skyUniforms.uHorizon.value.set(RENDER.skyHorizon);
  skyUniforms.uSunDir.value.copy(dir);
  skyUniforms.uSunColor.value.set(RENDER.sunColor);
  skyUniforms.uSunGlow.value = RENDER.sunGlow;
  skyUniforms.uCloudAmount.value = RENDER.cloudAmount;
  skyUniforms.uNightGlow.value = RENDER.nightGlow;

  scene.environmentIntensity = RENDER.envIntensity;
  const skyAccent = resolveTrackSkyAccent(env.decorator);
  skyUniforms.uNightHorizonA.value.setRGB(...skyAccent.nightHorizonA);
  skyUniforms.uNightHorizonB.value.setRGB(...skyAccent.nightHorizonB);
  // Rebuild tiny 256×128 sky reflection map so live sky/preset changes update car & road reflections cleanly.
  const nextEnv = buildSkyEnvTexture(env.decorator);
  env.envTex.dispose();
  env.envTex = nextEnv;
  scene.environment = nextEnv;
  refreshCityMaterials();
}

/**
 * Applies a curated time-of-day look preset (`daylight`, `goldenHour`, `dusk`, `night`) into RENDER
 * and refreshes sky, fog, env reflection map, bloom, post-fx grade, buildings, road and cars live.
 */
export function applyLookPreset(
  presetId: LookPresetId,
  renderer?: THREE.WebGLRenderer,
  bloom?: UnrealBloomPass,
) {
  const preset = resolveTrackLookPreset(presetId, env?.decorator);
  RENDER.lookPreset = presetId;
  Object.assign(RENDER, preset);
  if (renderer) renderer.toneMappingExposure = RENDER.exposure;
  if (bloom) {
    bloom.strength = RENDER.bloomStrength;
    bloom.radius = RENDER.bloomRadius;
    bloom.threshold = RENDER.bloomThreshold;
  }
  refreshEnvironment();
  refreshPostFx();
  refreshTrackMaterials();
  refreshCarMaterials();
  // Rebuild city when lamp brightness / pool intensity changes significantly so night pools appear cleanly.
  rebuildCity();
}

// Scratch vectors are allocated once, never in the render loop.
const shadowDir = new THREE.Vector3();
const shadowRight = new THREE.Vector3();
const shadowUp = new THREE.Vector3();
const shadowCenter = new THREE.Vector3();
const worldUp = new THREE.Vector3(0, 1, 0);

/**
 * Mark solid geometry only: additive decals, glass and the sky must not cast rectangles.
 * `userData.noShadowCast` (flat surfaces, crowds) receives but never casts. Unlit meshes keep the
 * castShadow their builder gave them, so LEDs and paint stay out of the shadow map.
 */
export function prepareSunMeshes(root: THREE.Object3D) {
  root.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    const materials = Array.isArray(o.material) ? o.material : [o.material];
    if (materials.every(m => !m.transparent && !(m instanceof THREE.ShaderMaterial))) {
      o.receiveShadow = true;
      if (o.userData.noShadowCast) o.castShadow = false;
      else if (!materials.every(m => m instanceof THREE.MeshBasicMaterial)) o.castShadow = true;
    }
  });
}

/** Follow the interpolated car in a fixed sun basis, quantized to whole shadow texels. */
export function updateSunShadow(renderer: THREE.WebGLRenderer, player: THREE.Object3D) {
  if (!env) return;
  const { sun } = env;
  const enabled = RENDER.shadowEnabled && RENDER.gfxPreset === 'high';
  renderer.shadowMap.enabled = enabled;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  sun.castShadow = enabled;
  if (!enabled) return;
  const size = RENDER.shadowMapSize;
  if (sun.shadow.mapSize.x !== size) {
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
    sun.shadow.mapSize.set(size, size);
  }
  const extent = RENDER.shadowExtent;
  const camera = sun.shadow.camera;
  if (camera.right !== extent || camera.near !== 1 || camera.far !== 800) {
    camera.left = camera.bottom = -extent;
    camera.right = camera.top = extent;
    camera.near = 1;
    camera.far = 800;
    camera.updateProjectionMatrix();
  }
  sun.shadow.bias = RENDER.shadowBias;
  sun.shadow.normalBias = RENDER.shadowNormalBias;
  sun.shadow.radius = RENDER.shadowRadius;
  sunDirection(shadowDir);
  shadowRight.crossVectors(worldUp, shadowDir).normalize();
  shadowUp.crossVectors(shadowDir, shadowRight).normalize();
  player.getWorldPosition(shadowCenter);
  const texel = extent * 2 / size;
  const x = shadowCenter.dot(shadowRight);
  const y = shadowCenter.dot(shadowUp);
  shadowCenter.addScaledVector(shadowRight, Math.round(x / texel) * texel - x);
  shadowCenter.addScaledVector(shadowUp, Math.round(y / texel) * texel - y);
  sun.target.position.copy(shadowCenter);
  sun.position.copy(shadowCenter).addScaledVector(shadowDir, 400);
}

/** The render system owns the sun map's race lifetime. */
export function disposeEnvironment() {
  env?.sun.shadow.dispose();
  env = null;
}
