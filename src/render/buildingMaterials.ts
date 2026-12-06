// Reusable daytime architectural building materials & 2×2 procedural facade style atlas.
// Decoupled from city.ts's temporary flat-route placer so the future 3D city circuit can import
// these styles directly. Browser-only (canvas textures, Three.js materials).
import * as THREE from 'three';
import { RENDER } from './renderConfig';

export type BuildingStyle = 0 | 1 | 2 | 3;

/** UV quadrant origin (u0, v0) inside the 2×2 facade atlas for each architectural style. */
export const BUILDING_STYLE_QUADS: readonly (readonly [number, number])[] = [
  [0.0, 0.0], // 0: Glass curtain-wall skyscraper
  [0.5, 0.0], // 1: Concrete & horizontal ribbon-window office
  [0.0, 0.5], // 2: Warm limestone mid-rise
  [0.5, 0.5], // 3: Dark-framed neo-metro tech tower
] as const;

export const WIN_CELLS = 16; // each quadrant holds WIN_CELLS × WIN_CELLS window cells
export const WIN_CELL_M = [2.4, 3.3] as const; // metres per window cell (width, floor height)

const DEG = Math.PI / 180;

/** Small seeded PRNG (mulberry32): same seed, same textures & city. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sunDirFromConfig(out = new THREE.Vector3()) {
  const az = RENDER.sunAzimuth * DEG;
  const el = RENDER.sunElevation * DEG;
  const ce = Math.cos(el);
  return out.set(Math.sin(az) * ce, Math.sin(el), Math.cos(az) * ce).normalize();
}

/**
 * Draws one 512×512 architectural style tile into `(ox, oy)` of the 1024×1024 2×2 facade atlas.
 * Neutral/warm cladding keeps `b <= r + 0.02`; reflective sky-blue glass keeps `b > r` so the
 * shader cleanly distinguishes glass panes from structural cladding without an extra mask texture.
 */
function paintGlassTower(g: CanvasRenderingContext2D, ox: number, oy: number, tile: number, rnd: () => number) {
  const px = tile / WIN_CELLS; // 32 px
  // Sleek silver-aluminium thin mullions (neutral)
  g.fillStyle = '#c8d0d8';
  g.fillRect(ox, oy, tile, tile);

  const glass = ['#2a6fb0', '#3a84c6', '#4c9ad8', '#225b96', '#5eb0e4', '#3176b8'];
  for (let row = 0; row < WIN_CELLS; row++) {
    const floorReflect = 0.25 + rnd() * 0.5;
    for (let col = 0; col < WIN_CELLS; col++) {
      const x = ox + col * px;
      const y = oy + row * px;
      // Floor-to-ceiling wide curtain-wall glass bay (~84% area)
      const c = new THREE.Color(glass[Math.floor(rnd() * glass.length)]);
      if (rnd() < floorReflect) c.lerp(new THREE.Color('#9edcf8'), 0.25 + rnd() * 0.35);
      else if (rnd() < 0.25) c.multiplyScalar(0.72);
      g.fillStyle = `#${c.getHexString()}`;
      g.fillRect(x + 2, y + 2, px - 4, px - 4);
      // Crisp sunlit sky reflection strip near upper glass
      g.fillStyle = 'rgba(212, 244, 255, 0.44)';
      g.fillRect(x + 2, y + 2, px - 4, 5);
      // Subtle structural slab shadow band behind the lower glass
      g.fillStyle = 'rgba(18, 36, 62, 0.32)';
      g.fillRect(x + 2, y + px - 6, px - 4, 4);
    }
  }
}

function paintConcreteRibbon(g: CanvasRenderingContext2D, ox: number, oy: number, tile: number, rnd: () => number) {
  const px = tile / WIN_CELLS;
  // Bright sunlit concrete spandrels (neutral)
  g.fillStyle = '#d2d8e0';
  g.fillRect(ox, oy, tile, tile);

  const glass = ['#2c689c', '#3c7db4', '#245684', '#4a8ec4', '#3370a6'];
  for (let row = 0; row < WIN_CELLS; row++) {
    const y = oy + row * px;
    // Pronounced concrete floor spandrel with sunlit top edge & recessed underside shadow
    g.fillStyle = '#e4e8ee';
    g.fillRect(ox, y, tile, 3);
    g.fillStyle = '#aeb6c0';
    g.fillRect(ox, y + 10, tile, 3);
    // Continuous dark horizontal window ribbon channel
    g.fillStyle = '#484e56';
    g.fillRect(ox, y + 13, tile, px - 14);
    const skyBias = 0.2 + rnd() * 0.45;
    for (let col = 0; col < WIN_CELLS; col++) {
      const x = ox + col * px;
      const c = new THREE.Color(glass[Math.floor(rnd() * glass.length)]);
      if (rnd() < skyBias) c.lerp(new THREE.Color('#9cd6f6'), 0.22 + rnd() * 0.3);
      else if (rnd() < 0.28) c.multiplyScalar(0.68);
      g.fillStyle = `#${c.getHexString()}`;
      g.fillRect(x + 2, y + 14, px - 4, px - 16);
      g.fillStyle = 'rgba(205, 238, 255, 0.36)';
      g.fillRect(x + 2, y + 14, px - 4, 3);
      if (rnd() < 0.28) {
        // Light office venetian blind
        g.fillStyle = 'rgba(218, 224, 232, 0.5)';
        g.fillRect(x + 2, y + 14, px - 4, (px - 16) * (0.3 + rnd() * 0.35));
      }
    }
  }
}

function paintWarmLimestone(g: CanvasRenderingContext2D, ox: number, oy: number, tile: number, rnd: () => number) {
  const px = tile / WIN_CELLS;
  // Warm sunlit travertine / limestone stone cladding (r > b so glass mask stays 0)
  g.fillStyle = '#dcd3c6';
  g.fillRect(ox, oy, tile, tile);

  const glass = ['#326b96', '#4482ae', '#295a80', '#5494c0'];
  for (let row = 0; row < WIN_CELLS; row++) {
    const y = oy + row * px;
    // Subtle stone course lines & sunlit cornice band
    g.fillStyle = '#c4bab0';
    g.fillRect(ox, y, tile, 2);
    g.fillStyle = '#ece5da';
    g.fillRect(ox, y + 2, tile, 2);
    for (let col = 0; col < WIN_CELLS; col++) {
      const x = ox + col * px;
      // Subtle vertical stone pilaster variation
      if (col % 2 === 0) {
        g.fillStyle = 'rgba(255, 248, 238, 0.22)';
        g.fillRect(x, y + 4, 5, px - 4);
      }
      // Taller, narrower recessed dark-bronze architectural window frame
      g.fillStyle = '#484644';
      g.fillRect(x + 7, y + 6, px - 14, px - 10);
      const c = new THREE.Color(glass[Math.floor(rnd() * glass.length)]);
      if (rnd() < 0.4) c.lerp(new THREE.Color('#9cd4f2'), 0.2 + rnd() * 0.28);
      else if (rnd() < 0.32) c.multiplyScalar(0.65);
      g.fillStyle = `#${c.getHexString()}`;
      g.fillRect(x + 8, y + 7, px - 16, px - 12);
      g.fillStyle = 'rgba(216, 240, 255, 0.38)';
      g.fillRect(x + 8, y + 7, px - 16, 4);
      // Warm stone window sill below pane
      g.fillStyle = '#efe8de';
      g.fillRect(x + 6, y + px - 4, px - 12, 2);
    }
  }
}

function paintDarkNeoMetro(g: CanvasRenderingContext2D, ox: number, oy: number, tile: number, rnd: () => number) {
  const px = tile / WIN_CELLS;
  // Deep neutral charcoal exoskeleton (r ≈ g ≈ b so glass mask stays 0 on the structural frame)
  g.fillStyle = '#4b4e54';
  g.fillRect(ox, oy, tile, tile);

  const glass = ['#3c88c8', '#56a6e2', '#2e72b2', '#6cbef0', '#4896d6'];
  for (let row = 0; row < WIN_CELLS; row++) {
    const y = oy + row * px;
    // Brushed metallic horizontal accent beam
    g.fillStyle = '#686d75';
    g.fillRect(ox, y, tile, 3);
    g.fillStyle = '#36393f';
    g.fillRect(ox, y + 3, tile, 2);
    const brightFloor = rnd() < 0.35;
    for (let col = 0; col < WIN_CELLS; col++) {
      const x = ox + col * px;
      // Vertical structural fin highlight
      g.fillStyle = '#5d6169';
      g.fillRect(x + 1, y + 5, 2, px - 5);
      // Tall, vivid sky-reflecting vertical window bay
      const c = new THREE.Color(glass[Math.floor(rnd() * glass.length)]);
      if (brightFloor || rnd() < 0.42) c.lerp(new THREE.Color('#aee4ff'), 0.28 + rnd() * 0.32);
      else if (rnd() < 0.22) c.multiplyScalar(0.66);
      g.fillStyle = `#${c.getHexString()}`;
      g.fillRect(x + 5, y + 6, px - 9, px - 8);
      g.fillStyle = 'rgba(220, 246, 255, 0.48)';
      g.fillRect(x + 5, y + 6, px - 9, 4);
    }
  }
}

function facadeAtlasTexture() {
  const tile = 512;
  const c = document.createElement('canvas');
  c.width = c.height = tile * 2; // 1024×1024 (2×2 styles)
  const g = c.getContext('2d')!;
  const rnd = seeded(7);

  // Canvas Y=0 is top, while WebGL flipY=true maps canvas bottom (y=512..1024) to UV v=0..0.5
  // and canvas top (y=0..512) to UV v=0.5..1.0.
  paintGlassTower(g, 0, tile, tile, rnd);         // quad (0.0, 0.0) — Style 0
  paintConcreteRibbon(g, tile, tile, tile, rnd);  // quad (0.5, 0.0) — Style 1
  paintWarmLimestone(g, 0, 0, tile, rnd);         // quad (0.0, 0.5) — Style 2
  paintDarkNeoMetro(g, tile, 0, tile, rnd);       // quad (0.5, 0.5) — Style 3

  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function radialTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function pavementTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128; // 4 m
  const g = c.getContext('2d')!;
  const rnd = seeded(11);
  g.fillStyle = '#adb5c2';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    const v = 152 + Math.floor(rnd() * 34);
    g.fillStyle = `rgb(${v - 2},${v},${v + 6})`;
    g.fillRect(rnd() * 128, rnd() * 128, 1.5, 1.5);
  }
  g.strokeStyle = '#768092';
  g.lineWidth = 2;
  g.strokeRect(1, 1, 126, 126);
  g.beginPath();
  g.moveTo(64, 0);
  g.lineTo(64, 128);
  g.moveTo(0, 64);
  g.lineTo(128, 64);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Creates a unit box geometry carrying a per-instance `aStyle` (vec2 atlas quadrant) attribute. */
export function createBuildingBoxGeometry(styles: BuildingStyle[]) {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const quadData = new Float32Array(Math.max(1, styles.length) * 2);
  for (let i = 0; i < styles.length; i++) {
    const q = BUILDING_STYLE_QUADS[styles[i]];
    quadData[i * 2] = q[0];
    quadData[i * 2 + 1] = q[1];
  }
  geo.setAttribute('aStyle', new THREE.InstancedBufferAttribute(quadData, 2));
  return geo;
}

export function createBuildingMaterials() {
  const facadeUniforms = {
    uWindow: { value: RENDER.windowBrightness },
    uFacade: { value: RENDER.facadeBrightness },
    uShade: { value: RENDER.facadeShade },
    uSunDir: { value: sunDirFromConfig() },
    uSunColor: { value: new THREE.Color(RENDER.sunColor) },
    uShadowTint: { value: new THREE.Color('#6b83b8') },
    uSkyTint: { value: new THREE.Color(RENDER.skyMid) },
    uCell: { value: new THREE.Vector2(WIN_CELL_M[0], WIN_CELL_M[1]) },
  };

  // Daytime architectural facades: 4 distinct styles packed in one 2×2 atlas, seam-free textureGrad
  // tiling per building face, directional sun-vs-shade lighting, sky-glass gradient, and street AO.
  const facade = new THREE.MeshBasicMaterial({ map: facadeAtlasTexture() });
  facade.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, facadeUniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aStyle;
        uniform vec2 uCell;
        varying float vCityY;
        varying vec3 vWorldNormal;
        varying vec2 vTileUv;
        varying vec2 vQuad;
        varying float vRoof;`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vTileUv = uv;
        vQuad = vec2(0.0);
        vRoof = step(0.5, abs(normal.y));
        #ifdef USE_INSTANCING
        {
          vec3 cs = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          float sideFace = step(0.5, abs(normal.x));
          float endFace = step(0.5, abs(normal.z));
          vec2 face = sideFace * cs.zy + endFace * cs.xy;
          float h1 = fract(sin(float(gl_InstanceID) * 12.9898 + 78.233) * 43758.5453);
          float h2 = fract(h1 * 57.31 + 0.37);
          vec2 offs = floor(vec2(h1, h2) * ${WIN_CELLS}.0) / ${WIN_CELLS}.0;
          vTileUv = (sideFace + endFace) > 0.5 ? uv * face / (uCell * ${WIN_CELLS}.0) + offs : vec2(0.0);
          vQuad = aStyle;
          vCityY = (modelMatrix * instanceMatrix * vec4(position, 1.0)).y;
          mat3 instRot = mat3(instanceMatrix[0].xyz / cs.x, instanceMatrix[1].xyz / cs.y, instanceMatrix[2].xyz / cs.z);
          vWorldNormal = normalize(mat3(modelMatrix) * instRot * normal);
        }
        #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWindow;
        uniform float uFacade;
        uniform float uShade;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uShadowTint;
        uniform vec3 uSkyTint;
        varying float vCityY;
        varying vec3 vWorldNormal;
        varying vec2 vTileUv;
        varying vec2 vQuad;
        varying float vRoof;`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          if (vRoof > 0.5) {
            // Clean architectural concrete roof surface (no window texture)
            diffuseColor.rgb *= vec3(0.54, 0.58, 0.63);
          } else {
            vec2 tileUv = fract(vTileUv);
            vec2 atlasUv = vQuad + (0.004 + tileUv * 0.492);
            // Continuous unwrapped derivatives + clamp prevent mip bleeding across 2×2 atlas borders
            vec2 ddx = clamp(dFdx(vTileUv) * 0.492, vec2(-0.08), vec2(0.08));
            vec2 ddy = clamp(dFdy(vTileUv) * 0.492, vec2(-0.08), vec2(0.08));
            vec4 sampledDiffuseColor = textureGrad(map, atlasUv, ddx, ddy);
            diffuseColor *= sampledDiffuseColor;
          }
        #endif`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 cityTint = vec3(1.0);
        #ifdef USE_COLOR
          cityTint = vColor.rgb;
        #endif
        vec3 wn = normalize(vWorldNormal);
        float roof = max(vRoof, step(0.5, wn.y));
        float ndl = dot(wn, normalize(uSunDir));
        float sunLit = smoothstep(-0.12, 0.38, ndl);
        // Glass panes are blue-chroma (b > r); neutral/warm cladding & roofs have b <= r + eps.
        float glass = clamp((diffuseColor.b - diffuseColor.r - 0.02) * 3.8, 0.0, 1.0) * (1.0 - roof);
        vec3 claddingCol = diffuseColor.rgb * cityTint * uFacade;
        float skyGrad = smoothstep(0.0, 65.0, vCityY);
        vec3 glassCol = mix(diffuseColor.rgb, uSkyTint * 1.15, 0.22 + 0.28 * skyGrad) * uWindow;
        vec3 baseCol = mix(claddingCol, glassCol, glass);

        vec3 shadeCol = mix(vec3(uShade), uShadowTint * (uShade * 1.48), 0.48);
        vec3 litCol = mix(vec3(1.0), uSunColor, 0.34) * 0.98;
        vec3 light = mix(shadeCol, litCol, sunLit);
        light = mix(light, litCol * 1.04, roof * 0.72);
        float ao = mix(0.76, 1.0, smoothstep(0.0, 8.0, vCityY));
        vec3 sunGlint = uSunColor * (glass * sunLit * 0.22);
        diffuseColor.rgb = baseCol * light * ao + sunGlint;`,
      );
  };

  // Light pools: additive, so fog has to darken them rather than blend them towards the fog colour.
  const pool = new THREE.MeshBasicMaterial({
    map: radialTexture(),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    visible: RENDER.lampPoolStrength > 0.001,
  });
  pool.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <fog_fragment>',
      `#ifdef USE_FOG
        #ifdef FOG_EXP2
          float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
        #else
          float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
        #endif
        gl_FragColor.rgb *= 1.0 - fogFactor;
      #endif`,
    );
  };

  return {
    facadeUniforms,
    facade,
    dark: new THREE.MeshStandardMaterial({ color: 0x627086, metalness: 0.58, roughness: 0.36 }),
    glow: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    pool,
    pavement: new THREE.MeshStandardMaterial({ map: pavementTexture(), roughness: 0.86, metalness: 0.04 }),
  };
}

export type BuildingMaterials = ReturnType<typeof createBuildingMaterials>;

/** Pushes live sun, sky, glass, cladding and lamp-pool values from RENDER. */
export function updateBuildingMaterials(mats: BuildingMaterials) {
  const u = mats.facadeUniforms;
  u.uWindow.value = RENDER.windowBrightness;
  u.uFacade.value = RENDER.facadeBrightness;
  u.uShade.value = RENDER.facadeShade;
  sunDirFromConfig(u.uSunDir.value);
  u.uSunColor.value.set(RENDER.sunColor);
  u.uSkyTint.value.set(RENDER.skyMid);
  mats.pool.visible = RENDER.lampPoolStrength > 0.001;
}
