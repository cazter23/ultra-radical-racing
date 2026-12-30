import { paintDisplays, paintSigns } from './shopArt';
import type { Business } from './districts';
// High-detail procedural Daytime Neo-Tokyo building materials, 12-style (4×3) albedo +
// linear height/glass/meta atlases, and custom 3D interior-mapping parallax + normal-relief
// + Fresnel specular shader.
// Track-agnostic & decoupled from city.ts so future 3D elevated city tracks reuse this kit directly.
// Browser-only (canvas textures, Three.js materials).
import * as THREE from 'three';
import {
  WIN_CELLS, rect, downtownAtlas,
  paintTechGlass, paintConcreteLouvre, paintGraphiteMonolith, paintRibbedMegablock,
  paintDiagridGlass, paintPearlChampagne, paintTerracedPlanter, paintIndustrialVault,
  paintResidential, paintFascias,
} from './facadePainters';
export { WIN_CELLS };
import { BIOME_PALETTES, type BiomeThemeId } from './lookPresets';
import { bindStreetSky } from '../track/streetStyle';
import { RENDER } from './renderConfig';

// Map authored neon IDs at batch creation. Signals and hazard lamps use glow() directly.
const summerPaint = new Map([
  [0x00e8ff, 0x1e78b4], [0xff9a28, 0xd98a26],
  [0x38b8ff, 0x4b94c8], [0x76ff4a, 0x2e9e6c],
]);

/** Deterministic spatial hash in [0, 1) — drives architectural detail without perturbing seeded RNG. */
export function hash01(x: number, z: number, salt: number) {
  const s = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

const summerAccents = [0xd83b54, 0x1e78b4, 0xd99224, 0x2e9e6c, 0xc8d2de];

export function cityAccent(hex: number, intensity = 1, x = 0, z = 0) {
  const day = RENDER.lookPreset === 'daylight';
  if (!day) return new THREE.Color(hex).multiplyScalar(intensity);
  const paint = hex === 0xff36c6
    ? summerAccents[Math.floor(hash01(x, z, 107) * summerAccents.length)]
    : summerPaint.get(hex) ?? hex;
  return new THREE.Color(paint).multiplyScalar(Math.min(1, intensity));
}

export type BuildingStyle = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | { face: 'blade' | 'board' | 'display'; index: number };

/** Tile origins in quarter-width and half-height units (normalised in the shader) for each Neo-Tokyo architectural style. */
export const BUILDING_STYLE_QUADS: readonly (readonly [number, number])[] = [
  [0.0, 0.0],  // 0: Deep technical curtain-glass + brushed titanium ribs
  [0.25, 0.0], // 1: Layered Neo-Tokyo concrete + angled brise-soleil louvres
  [0.5, 0.0],  // 2: Dark graphite titanium monolith + razor-thin HDR data seams
  [0.75, 0.0], // 3: High-tech ribbed corporate megablock + recessed visor bands
  [0.0, 0.5],  // 4: Diagrid / diamond-truss sky-glass curtain wall
  [0.25, 0.5], // 5: Sunlit pearl-white / warm-champagne ceramic + bronze ribbon glass
  [0.5, 0.5],  // 6: Terraced ribbon-window concrete + recessed emerald sky-planters
  [0.75, 0.5], // 7: Windowless cyber-industrial / data-centre ribbed vault + vents
  [0, 1], [0.25, 1], // 8–9: shopfront and residential
  [0.75, 1], [0.75, 2], // 10–11: arcade and corner
  [0.5, 1], [0.5, 2], [0.5, 3], // 12-14: boulevard lettering
  [1,0], [1,1], [1,2], [1,3], [1,4], // stone, sandstone, precast, mullions, hotel
  [1,5], [1,6], [1,7], // painted murals
] as const;

export const WIN_CELL_M = [2.4, 3.3] as const; // metres per window bay (width, floor height)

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


function createFacadeAtlases() {
  const tile = 512;
  const ca = document.createElement('canvas');
  ca.width = tile * 4;  // 2048×1536 albedo (12 styles @ 512×512)
  ca.height = tile * 3;
  const ga = ca.getContext('2d')!;

  const cd = document.createElement('canvas');
  cd.width = tile * 4;  // 2048×1536 linear detail (1:1 pixel-registered: R=height, G=glass, B=meta)
  cd.height = tile * 3;
  const gd = cd.getContext('2d')!;

  const rnd = seeded(7);

  // The new row occupies the top third. Translate the original painters down one tile.
  rect({ ga, gd, ox: 0, oy: 0 }, 0, 0, tile, tile, '#fff', 0.5, 0, 0);
  paintDisplays(ga);
  paintResidential({ ga, gd, ox: tile, oy: 0 }, tile);
  paintFascias({ ga, gd, ox: tile * 2, oy: 0 }, tile, ['SHINKAI BAY', 'ZANVO', 'RINLU']);
  paintFascias({ ga, gd, ox: tile * 3, oy: 0 }, tile, ['AKIBA ARCADE', 'SUN STREET']);
  ga.translate(0, tile);
  gd.translate(0, tile);
  paintTechGlass({ ga, gd, ox: 0, oy: tile }, tile, rnd);                // Style 0: (0.00, 0.0)
  paintConcreteLouvre({ ga, gd, ox: tile, oy: tile }, tile, rnd);        // Style 1: (0.25, 0.0)
  paintGraphiteMonolith({ ga, gd, ox: tile * 2, oy: tile }, tile, rnd);  // Style 2: (0.50, 0.0)
  paintRibbedMegablock({ ga, gd, ox: tile * 3, oy: tile }, tile, rnd);   // Style 3: (0.75, 0.0)

  paintDiagridGlass({ ga, gd, ox: 0, oy: 0 }, tile, rnd);                // Style 4: (0.00, 0.5)
  paintPearlChampagne({ ga, gd, ox: tile, oy: 0 }, tile, rnd);           // Style 5: (0.25, 0.5)
  paintTerracedPlanter({ ga, gd, ox: tile * 2, oy: 0 }, tile, rnd);      // Style 6: (0.50, 0.5)
  paintIndustrialVault({ ga, gd, ox: tile * 3, oy: 0 }, tile, rnd);      // Style 7: (0.75, 0.5)

  const albedo = new THREE.CanvasTexture(ca);
  albedo.wrapS = albedo.wrapT = THREE.ClampToEdgeWrapping;
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = 8;

  const detail = new THREE.CanvasTexture(cd);
  detail.wrapS = detail.wrapT = THREE.ClampToEdgeWrapping;
  detail.colorSpace = THREE.NoColorSpace;
  detail.anisotropy = 8;

  return { albedo, detail };
}

/** Procedural brushed-titanium / industrial ribbed panel textures for structural cores, trusses & crowns. */
function createStructuralMetalTextures() {
  const s = 256;
  const ca = document.createElement('canvas');
  ca.width = ca.height = s;
  const ga = ca.getContext('2d')!;

  const cb = document.createElement('canvas');
  cb.width = cb.height = s;
  const gb = cb.getContext('2d')!;

  const rnd = seeded(31);
  ga.fillStyle = '#5e6b7e';
  ga.fillRect(0, 0, s, s);
  gb.fillStyle = '#808080';
  gb.fillRect(0, 0, s, s);

  for (let i = 0; i < 480; i++) {
    const y = rnd() * s;
    const len = 18 + rnd() * 72;
    const x = rnd() * s;
    const v = 82 + Math.floor(rnd() * 34);
    ga.fillStyle = `rgba(${v},${v + 8},${v + 18},0.22)`;
    ga.fillRect(x, y, len, 1.5);
    const bv = 112 + Math.floor(rnd() * 36);
    gb.fillStyle = `rgb(${bv},${bv},${bv})`;
    gb.fillRect(x, y, len, 1.5);
  }

  ga.strokeStyle = '#333c4a';
  ga.lineWidth = 3;
  gb.strokeStyle = '#282828';
  gb.lineWidth = 3;
  for (const step of [0, 64, 128, 192]) {
    ga.beginPath();
    ga.moveTo(0, step);
    ga.lineTo(s, step);
    ga.moveTo(step, 0);
    ga.lineTo(step, s);
    ga.stroke();

    gb.beginPath();
    gb.moveTo(0, step);
    gb.lineTo(s, step);
    gb.moveTo(step, 0);
    gb.lineTo(step, s);
    gb.stroke();

    ga.fillStyle = 'rgba(195, 212, 232, 0.24)';
    ga.fillRect(0, step + 2, s, 2);
    gb.fillStyle = '#d4d4d4';
    gb.fillRect(0, step + 2, s, 2);
  }

  const map = new THREE.CanvasTexture(ca);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const bump = new THREE.CanvasTexture(cb);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.colorSpace = THREE.NoColorSpace;
  bump.anisotropy = 4;

  return { map, bump };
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
  c.width = c.height = 256; // 4 m
  const g = c.getContext('2d')!;
  const rnd = seeded(11);
  g.fillStyle = '#a4adb9';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    const v = 144 + Math.floor(rnd() * 34);
    g.fillStyle = `rgb(${v - 2},${v},${v + 6})`;
    g.fillRect(rnd() * 256, rnd() * 256, 2, 2);
  }
  g.strokeStyle = '#6c7688';
  g.lineWidth = 3;
  g.strokeRect(1.5, 1.5, 253, 253);
  g.beginPath();
  g.moveTo(128, 0);
  g.lineTo(128, 256);
  g.moveTo(0, 128);
  g.lineTo(256, 128);
  g.stroke();
  g.fillStyle = 'rgba(225, 236, 248, 0.25)';
  g.fillRect(3, 3, 250, 3);
  g.fillRect(3, 130, 250, 3);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Attaches the per-instance `aStyle` (vec2 4×3 atlas tile origin) attribute to any facade geometry. */
export function attachStyleAttribute(geo: THREE.BufferGeometry, styles: BuildingStyle[]) {
  const quadData = new Float32Array(Math.max(1, styles.length) * 2);
  for (let i = 0; i < styles.length; i++) {
    const style = styles[i];
    // Negative X selects the separate board/blade atlas. Y carries slot or display index.
    const q = typeof style === 'number' ? BUILDING_STYLE_QUADS[style]
      : [style.face === 'display' ? 0 : style.face === 'blade' ? -1 : -2, style.index + 1];
    quadData[i * 2] = q[0];
    quadData[i * 2 + 1] = q[1];
  }
  geo.setAttribute('aStyle', new THREE.InstancedBufferAttribute(quadData, 2));
  return geo;
}

/** Creates a unit box geometry carrying a per-instance `aStyle` attribute. */
export function createBuildingBoxGeometry(styles: BuildingStyle[]) {
  return attachStyleAttribute(new THREE.BoxGeometry(1, 1, 1), styles);
}

export function createBuildingMaterials(biome: BiomeThemeId = RENDER.cityBiome) {
  const { albedo, detail } = createFacadeAtlases();
  const metal = createStructuralMetalTextures();
  const poolTex = radialTexture();
  const paveTex = pavementTexture();
  const pal = BIOME_PALETTES[biome];

  const facadeUniforms = {
    uDowntown: { value: downtownAtlas() },
    uDetailMap: { value: detail },
    uSigns: { value: null as THREE.CanvasTexture | null },
    uWindow: { value: RENDER.windowBrightness },
    uFacade: { value: RENDER.facadeBrightness },
    uShade: { value: RENDER.facadeShade },
    uInteriorDepth: { value: RENDER.interiorDepth },
    uRelief: { value: RENDER.facadeRelief },
    uSpecular: { value: RENDER.facadeSpecular },
    uNeonBright: { value: RENDER.neonBrightness },
    uNightGlow: { value: RENDER.nightGlow },
    uCladdingShift: { value: new THREE.Color(pal.claddingShift) },
    uGlassShift: { value: new THREE.Color(pal.glassShift) },
    uSunDir: { value: sunDirFromConfig() },
    uSunColor: { value: new THREE.Color(RENDER.sunColor) },
    uShadowTint: { value: new THREE.Color('#647eb5') },
    uSkyTint: { value: new THREE.Color(RENDER.skyMid) },
    uSkyTop: { value: new THREE.Color(RENDER.skyTop) },
    uSkyHorizon: { value: new THREE.Color(RENDER.skyHorizon) },
    uCell: { value: new THREE.Vector2(WIN_CELL_M[0], WIN_CELL_M[1]) },
  };

  // High-detail Daytime Neo-Tokyo facade shader:
  // - Supports Box, Chamfered, Cylinder, Tapered Obelisk & Slanted Wedge geometries via universal tangent sizing
  // - Seam-free 4×3 textureGrad sampling on 2048×1536 albedo + 2048×1536 height/glass/meta detail atlas
  // - 2-tap height normal perturbation (crisp sunlit bevels, diagrid struts, louvres, mullions)
  // - Analytic 3D interior-mapping parallax rooms behind every glass window pane
  // - View-angle Fresnel sky reflections + GGX-style directional sun specular + thin HDR data seams
  const facade = new THREE.MeshBasicMaterial({ map: albedo });
  facade.defines = { SUMMER_DAY: RENDER.lookPreset === 'daylight' };
  facade.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, facadeUniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aStyle;
        uniform vec2 uCell;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec2 vTileUv;
        varying vec2 vQuad;
        varying float vRoof;
        varying float vInstHash;`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vTileUv = uv;
        vQuad = vec2(0.0);
        vRoof = step(0.5, abs(normal.y));
        vInstHash = 37.0;
        vec4 cityWp = modelMatrix * vec4(position, 1.0);
        #ifdef USE_INSTANCING
        {
          vec3 cs = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          // Universal horizontal width metric for orthogonal boxes, 45° chamfers, cylinders, tapered spires & wedges
          vec2 hDir = normalize(vec2(-normal.z, normal.x) + vec2(1e-5, 0.0));
          float faceW = length(hDir * cs.xz);
          vec2 face = vec2(faceW, cs.y);
          float h1 = fract(sin(float(gl_InstanceID) * 12.9898 + 78.233) * 43758.5453);
          float h2 = fract(h1 * 57.31 + 0.37);
          // Pass an exact integer instance key so fragment-side floor(vInstHash + 0.5) is immune to
          // perspective-interpolation ULP drift across triangles.
          vInstHash = mod(float(gl_InstanceID), 1024.0);
          vec2 offs = floor(vec2(h1, h2) * ${WIN_CELLS}.0) / ${WIN_CELLS}.0;
          vTileUv = vRoof < 0.5 ? uv * face / (uCell * ${WIN_CELLS}.0) + offs : uv * cs.xz * 0.12;
          // Tile coordinates use half-row units for the original two rows.
          vQuad = vec2(aStyle.x, min(aStyle.y, 1.0) * (2.0/3.0));
          if (aStyle.x > 0.99) {
            vQuad = aStyle;
            vTileUv = aStyle.y > 4.5 ? uv : uv * max(vec2(1.),floor(face/vec2(3.,3.3)+0.5)) * 0.25;
          } else if (aStyle.y > 0.9 && vRoof < 0.5) {
            vTileUv = uv * max(vec2(1.0), floor(face / uCell + 0.5)) / ${WIN_CELLS}.0 + offs;
            float word = aStyle.y - 1.0;
            if (aStyle.x < 0.0) {
              vec2 origin = vec2(mod(word, 8.0)*256.0, (15.0-floor(word/8.0))*128.0);
              vec2 pixel = aStyle.x < -1.5 ? vec2(3.0, 82.0) + uv * vec2(210.0, 44.0)
                : vec2(218.0, 2.0) + uv * vec2(36.0, 124.0);
              vTileUv = (origin + pixel) / 2048.0;
            } else if (aStyle.x > 0.49) {
              float rows = aStyle.x > 0.74 ? 2.0 : 3.0;
              vTileUv = vec2(0.02 + uv.x*0.96, 1.0 - (word + 0.05 + (1.0-uv.y)*0.90)/rows);
            } else if (aStyle.x == 0.0) {
              vTileUv = (vec2(mod(word, 3.0), 3.0-floor(word/3.0)) + 0.04 + uv*0.92) / vec2(3.0, 4.0);
            }
          }
          cityWp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          mat3 instRot = mat3(instanceMatrix[0].xyz / cs.x, instanceMatrix[1].xyz / cs.y, instanceMatrix[2].xyz / cs.z);
          vWorldNormal = normalize(mat3(modelMatrix) * instRot * normal);
        }
        #endif
        vWorldPos = cityWp.xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uDetailMap;
        uniform sampler2D uDowntown;
        uniform sampler2D uSigns;
        uniform float uWindow;
        uniform float uFacade;
        uniform float uShade;
        uniform float uInteriorDepth;
        uniform float uRelief;
        uniform float uSpecular;
        uniform float uNeonBright;
        uniform float uNightGlow;
        uniform vec3 uCladdingShift;
        uniform vec3 uGlassShift;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uShadowTint;
        uniform vec3 uSkyTint;
        uniform vec3 uSkyTop;
        uniform vec3 uSkyHorizon;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec2 vTileUv;
        varying vec2 vQuad;
        varying float vRoof;
        varying float vInstHash;

        const vec2 ATLAS_INSET = vec2(0.002, 0.004/1.5);
        const vec2 ATLAS_SPAN  = vec2(0.246, 0.492/1.5);

        // Precision-invariant integer-safe hash (sine-free): avoids sin() * 43758 ULP blow-up across GPUs.
        float ntHash(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        // Fast branchless analytic 3D interior room raycast inside one window cell.
        // detailFade (0 = far/grazing, 1 = close) smoothly collapses high-frequency blinds & ceiling
        // panels into a stable pre-integrated average so distant windows never strobe or shimmer.
        vec3 sampleInteriorRoom(vec2 cellUv, vec2 cellId, vec3 rayW, vec3 T, vec3 wn, float roomLit, float depthScale, float detailFade) {
          float rU = dot(rayW, T);
          float rV = rayW.y;
          float rD = max(0.08, -dot(rayW, wn));
          float roomDepth = mix(0.32, 0.95, clamp(depthScale, 0.0, 1.2));

          float tX = (rU > 0.0 ? (1.0 - cellUv.x) : -cellUv.x) / (abs(rU) > 1e-4 ? rU : 1e-4);
          float tY = (rV > 0.0 ? (1.0 - cellUv.y) : -cellUv.y) / (abs(rV) > 1e-4 ? rV : 1e-4);
          float tZ = roomDepth / rD;
          float tHit = min(min(tX, tY), tZ);

          vec2 hitUV = cellUv + vec2(rU, rV) * tHit;
          float hitZ = clamp((rD * tHit) / roomDepth, 0.0, 1.0);

          float instKey = floor(vInstHash + 0.5);
          float seed = ntHash(cellId + vec2(instKey * 17.0, instKey * 31.0));
          float stableLit = smoothstep(0.28, 0.86, roomLit * 0.65 + 0.22);
          float litRoom = mix(stableLit, smoothstep(0.32, 0.82, roomLit * 0.65 + seed * 0.45), detailFade);
          vec3 lightTint = mix(vec3(0.76, 0.92, 1.0), vec3(1.0, 0.93, 0.82), mix(0.38, smoothstep(0.55, 0.68, fract(seed * 7.1)), detailFade));

          vec3 roomCol;
          if (tHit == tZ) {
            vec3 wallBase = mix(vec3(0.06, 0.11, 0.19), vec3(0.22, 0.31, 0.44), litRoom);
            float deskBand = smoothstep(0.22, 0.27, hitUV.y) * (1.0 - smoothstep(0.55, 0.62, hitUV.y));
            wallBase += lightTint * (deskBand * litRoom * 0.36 * detailFade);
            roomCol = wallBase * 0.74;
          } else if (tHit == tY) {
            if (rV > 0.0) {
              float panelX = smoothstep(0.12, 0.22, hitUV.x) * (1.0 - smoothstep(0.78, 0.88, hitUV.x));
              float panelZ = smoothstep(0.10, 0.20, hitZ) * (1.0 - smoothstep(0.72, 0.84, hitZ));
              vec3 ceilBase = mix(vec3(0.09, 0.15, 0.24), vec3(0.32, 0.42, 0.56), litRoom);
              float lampAmt = mix(0.34, panelX * panelZ * 1.12, detailFade);
              roomCol = ceilBase + lightTint * (lampAmt * litRoom);
            } else {
              roomCol = mix(vec3(0.04, 0.07, 0.12), vec3(0.11, 0.16, 0.23), litRoom) * (1.0 - 0.38 * hitZ);
            }
          } else {
            vec3 sideBase = mix(vec3(0.06, 0.11, 0.19), vec3(0.19, 0.27, 0.39), litRoom);
            roomCol = sideBase * mix(0.86, 0.42, hitZ);
          }

          float hasBlind = smoothstep(0.62, 0.68, fract(seed * 13.7));
          float blind = hasBlind * smoothstep(0.68, 0.76, cellUv.y) * detailFade;
          roomCol = mix(roomCol, vec3(0.32, 0.42, 0.54), blind * 0.48);

          vec3 avgRoom = mix(vec3(0.08, 0.13, 0.21), vec3(0.28, 0.37, 0.49), stableLit);
          return mix(avgRoom, roomCol * mix(1.0, 0.58, hitZ), 0.25 + 0.75 * detailFade);
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `vec4 detailSample = vec4(0.65, 0.0, 0.15, 1.0);
        vec2 ntDdx = vec2(0.0);
        vec2 ntDdy = vec2(0.0);
        vec2 ntTileUv = fract(vTileUv);
        #ifdef USE_MAP
          if (vRoof > 0.5) {
            // Distance-filtered architectural roof slab: seams & grain fade out cleanly before sub-pixel aliasing
            vec2 roofDeriv = fwidth(vTileUv);
            float roofFoot = max(roofDeriv.x, roofDeriv.y);
            float roofFade = 1.0 - smoothstep(0.05, 0.28, roofFoot);
            vec2 rf = fract(vTileUv);
            float fw = max(roofFoot * 1.5, 0.015);
            float seam = (1.0 - smoothstep(0.02, 0.02 + fw, rf.x) * smoothstep(0.02, 0.02 + fw, rf.y)) * roofFade;
            float grain = mix(0.04, ntHash(floor(vTileUv * 8.0)) * 0.08, roofFade);
            vec3 roofBase = vec3(0.50, 0.54, 0.60) + grain - seam * 0.12;
            diffuseColor.rgb *= roofBase;
          } else if (vQuad.x < 0.99) {
            vec2 atlasUv = vQuad + ATLAS_INSET + ntTileUv * ATLAS_SPAN;
            // Allow broader mip selection at distance/grazing angles while still preventing atlas tile bleed.
            ntDdx = clamp(dFdx(vTileUv) * ATLAS_SPAN, vec2(-0.08, -0.14/1.5), vec2(0.08, 0.14/1.5));
            ntDdy = clamp(dFdy(vTileUv) * ATLAS_SPAN, vec2(-0.08, -0.14/1.5), vec2(0.08, 0.14/1.5));
            diffuseColor *= textureGrad(map, atlasUv, ntDdx, ntDdy);
            detailSample = textureGrad(uDetailMap, atlasUv, ntDdx, ntDdy);
          }
        #endif`,
      )
      .replace(
        '#include <color_fragment>',
        `float brandMask = diffuseColor.r;
        #include <color_fragment>
        vec3 cityTint = vec3(1.0);
        #ifdef USE_COLOR
          cityTint = vColor.rgb;
        #endif
        vec3 wn = normalize(vWorldNormal);
        float roof = max(vRoof, step(0.5, wn.y));
        vec3 sunD = normalize(uSunDir);
        vec3 viewVec = normalize(cameraPosition - vWorldPos);
        float camDist = length(cameraPosition - vWorldPos);
        float gridCells = vQuad.x > 0.99 ? 4.0 : ${WIN_CELLS}.0;
        vec2 cellDeriv = fwidth(vTileUv * gridCells);
        float cellFoot = max(cellDeriv.x, cellDeriv.y);
        // Smooth anti-aliasing weights: 1.0 up close, 0.0 once a window cell shrinks below ~2 screen pixels
        float detailFade = (1.0 - smoothstep(0.22, 0.78, cellFoot)) * (1.0 - smoothstep(170.0, 440.0, camDist));
        float reliefFade = (1.0 - smoothstep(0.14, 0.56, cellFoot)) * (1.0 - smoothstep(120.0, 320.0, camDist));

        // Unpack linear detail channels: R=height, G=glassMask, B=metal/emissive(solid) or roomLit(glass)
        float glass = smoothstep(0.35, 0.65, detailSample.g) * (1.0 - roof);
        float emissiveSeam = (1.0 - glass) * (1.0 - roof) * smoothstep(0.80, 0.94, detailSample.b);
        float metalness = (1.0 - glass) * (1.0 - roof) * clamp(detailSample.b * 1.4, 0.0, 0.85);

        // 2-tap height finite-difference normal perturbation (attenuated smoothly at distance to eliminate shimmer)
        vec3 T = roof < 0.5 ? normalize(cross(vec3(0.0, 1.0, 0.0), wn)) : vec3(1.0, 0.0, 0.0);
        vec3 pN = wn;
        if (roof < 0.5 && vQuad.x < 0.99 && uRelief > 0.01 && reliefFade > 0.01) {
          const float du = 1.0 / 512.0;
          vec2 uvR = vQuad + ATLAS_INSET + fract(vTileUv + vec2(du, 0.0)) * ATLAS_SPAN;
          vec2 uvU = vQuad + ATLAS_INSET + fract(vTileUv + vec2(0.0, du)) * ATLAS_SPAN;
          float hC = detailSample.r;
          float hR = textureGrad(uDetailMap, uvR, ntDdx, ntDdy).r;
          float hU = textureGrad(uDetailMap, uvU, ntDdx, ntDdy).r;
          pN = normalize(wn + (T * (hC - hR) + vec3(0.0, 1.0, 0.0) * (hC - hU)) * (uRelief * 2.5 * reliefFade));
        }

        // Directional sunlit vs cool-shadow lighting using perturbed micro-normal
        float ndl = dot(pN, sunD);
        float sunLit = smoothstep(-0.12, 0.36, ndl);
        vec3 shadeCol = mix(vec3(uShade), uShadowTint * (uShade * 1.52), 0.52);
        vec3 litCol = mix(vec3(1.0), uSunColor, 0.34) * 1.02;
        vec3 light = mix(shadeCol, litCol, sunLit);
        light = mix(light, litCol * 1.04, roof * 0.72);
        float ao = mix(0.74, 1.0, smoothstep(0.0, 9.0, vWorldPos.y));

        // Solid architectural cladding, ceramic, concrete, greenery & brushed titanium response
        vec3 halfV = normalize(sunD + viewVec);
        float ndh = max(0.0, dot(pN, halfV));
        float metalExp = mix(14.0, mix(18.0, 44.0, metalness), reliefFade);
        float metalSpec = pow(ndh, metalExp) * (0.14 + 0.46 * metalness) * sunLit * uSpecular * mix(0.45, 1.0, reliefFade);
        float claddingFres = pow(1.0 - max(0.0, dot(pN, viewVec)), 3.0) * metalness * 0.24 * uSpecular;
        #ifdef SUMMER_DAY
          // Subtle neutral lift so shared dark steel/concrete towers stay readable in daylight without pastel wash.
          vec3 panel = mix(diffuseColor.rgb, vec3(0.86, 0.88, 0.90), 0.08);
        #else
          vec3 panel = diffuseColor.rgb;
        #endif
        vec3 claddingCol = panel * uCladdingShift * cityTint * uFacade * light * ao
          + uSunColor * metalSpec + uSkyTint * claddingFres;

        // Glass panes: rich cobalt/aqua daytime glass revealing 3D parallax interiors under Fresnel sky reflection
        vec3 glassCol = claddingCol;
        if (glass > 0.02) {
          vec2 cellScaled = vTileUv * ${WIN_CELLS}.0;
          vec2 cellUv = fract(cellScaled);
          vec2 cellId = floor(cellScaled);
          vec3 reflDir = reflect(-viewVec, pN);
          float reflUp = clamp(reflDir.y * 0.5 + 0.5, 0.0, 1.0);
          #ifdef SUMMER_DAY
            // Vertical panes see mostly the pale horizon, with deeper blue high on the towers.
            vec3 skyRefl = mix(uSkyHorizon, uSkyTint, smoothstep(0.38, 0.98, reflUp));
          #else
            vec3 skyRefl = mix(uSkyHorizon, mix(uSkyTint, uSkyTop, smoothstep(0.42, 0.90, reflUp)), smoothstep(0.08, 0.52, reflUp));
          #endif
          float skyGrad = smoothstep(0.0, 75.0, vWorldPos.y);
          vec3 deepGlass = mix(diffuseColor.rgb * uGlassShift * 0.78, skyRefl * 0.88, 0.24 + 0.26 * skyGrad) * uWindow;

          float ndv = max(0.0, dot(wn, viewVec));
          float fresnel = clamp(0.14 + 0.80 * pow(1.0 - ndv, 3.0), 0.14, 0.94);

          vec3 room = sampleInteriorRoom(cellUv, cellId, -viewVec, T, wn, detailSample.b, uInteriorDepth, detailFade);
          float roomVis = clamp(uInteriorDepth, 0.0, 1.0) * (1.0 - fresnel * 0.72);
          // At goldenHour / dusk / night, lit interior rooms radiate warm/cyan office glow through glass
          float nightMask = smoothstep(0.42, 0.82, detailSample.b) * clamp(uNightGlow, 0.0, 1.5);
          vec3 nightRoom = room * (1.0 + nightMask * 2.25) + vec3(0.18, 0.15, 0.11) * nightMask * 0.42;
          vec3 combinedGlass = mix(deepGlass * light * ao, nightRoom * (0.92 + 0.32 * uWindow), max(roomVis, nightMask * 0.72));
          #ifdef SUMMER_DAY
            combinedGlass = mix(combinedGlass, skyRefl * (0.82 * uWindow), (0.27 + fresnel * 0.52) * uSpecular);
          #else
            combinedGlass = mix(combinedGlass, skyRefl * (0.95 * uWindow), fresnel * 0.44 * uSpecular);
          #endif

          // Soften specular lobe & peak with distance so distant glass never triggers 1-px bloom fireflies
          float glassExp = mix(22.0, 96.0, reliefFade);
          float glassSpec = pow(max(0.0, dot(pN, halfV)), glassExp) * sunLit * mix(0.28, 1.05, reliefFade) * uSpecular;
          glassCol = combinedGlass + uSunColor * (glassSpec + sunLit * 0.06 * uSpecular);
        }

        vec3 finalRgb = mix(claddingCol, glassCol, glass);

        // Razor-thin HDR Neo-Tokyo architectural data seams (distance-damped so sub-pixel lines don't strobe bloom)
        if (emissiveSeam > 0.01) {
          #ifdef SUMMER_DAY
            vec3 seamGlow = cityTint * light * 0.72;
          #else
            vec3 seamGlow = diffuseColor.rgb * (uNeonBright * mix(0.55, 1.12, detailFade));
          #endif
          finalRgb = mix(finalRgb, seamGlow, emissiveSeam * mix(0.45, 1.0, detailFade));
        }

        if (vQuad.x < 0.0 && roof < 0.5) {
          vec3 sCol = texture2D(uSigns, vTileUv).rgb;
          float sPeak = max(sCol.r, max(sCol.g, sCol.b));
          float sNeon = smoothstep(0.32, 0.72, sPeak) * clamp(uNightGlow, 0.0, 1.0);
          finalRgb = sCol * (0.42 + light * 0.72 + sNeon * 0.92);
        } else if (vQuad.y > 0.6 && vQuad.x < 0.1 && roof < 0.5) {
          float dPeak = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
          float dWarm = smoothstep(0.36, 0.78, dPeak) * clamp(uNightGlow, 0.0, 1.0);
          finalRgb = mix(finalRgb, diffuseColor.rgb * (0.32 + light * 0.62 + dWarm * 0.68), 0.78);
        }
        if (vQuad.x > 0.99 && roof < 0.5) {
          // Perspective interpolation can land just below a row boundary.
          float tile = floor(vQuad.y+0.5);
          vec2 cell = vec2(mod(tile,4.),1.-floor(tile/4.));
          vec2 scale = vec2(0.25,0.5);
          vec2 coord = (cell + 0.004 + fract(vTileUv)*0.992)*scale;
          vec2 dtDdx = clamp(dFdx(vTileUv)*scale, vec2(-0.08, -0.14), vec2(0.08, 0.14));
          vec2 dtDdy = clamp(dFdy(vTileUv)*scale, vec2(-0.08, -0.14), vec2(0.08, 0.14));
          vec3 paint = textureGrad(uDowntown,coord,dtDdx,dtDdy).rgb;
          float dtAmb = mix(0.40, 0.18, clamp(uNightGlow, 0.0, 1.0));
          finalRgb = paint * (dtAmb + 0.78*light);
          if (tile < 4.5) {
            // Isolate true dark blue glass panes from cool grey/blue-tinted masonry walls & bright mullions.
            float blueRatio = paint.b / (paint.r + 0.01);
            float pane = smoothstep(2.05, 2.45, blueRatio) * (1.0 - smoothstep(0.16, 0.24, paint.r));
            float glazing = tile == 3.0 ? 0.42 : tile == 4.0 ? 0.18 : 0.065;
            vec3 reflected = reflect(-viewVec,wn);
            vec3 sky = mix(uSkyHorizon,uSkyTint,smoothstep(0.0,0.65,reflected.y));
            finalRgb *= mix(cityTint,vec3(1.),pane);
            finalRgb = mix(finalRgb,sky,pane*glazing*uSpecular);
            float instKey = floor(vInstHash + 0.5);
            float winHash = ntHash(floor(vTileUv * 4.0) + vec2(instKey * 19.0 + tile * 3.0, instKey * 7.0 + tile * 11.0));
            float litFactor = mix(0.35, smoothstep(0.54, 0.66, winHash), detailFade);
            float officeLit = pane * litFactor * clamp(uNightGlow, 0.0, 1.0);
            vec3 officeCol = mix(vec3(0.45, 0.85, 1.0), vec3(1.0, 0.84, 0.55), mix(0.5, smoothstep(0.30, 0.40, fract(winHash * 11.7)), detailFade));
            finalRgb += officeCol * officeLit * 0.58;
          }
        } else if (vQuad.y > 0.6 && vQuad.x > 0.49 && roof < 0.5) {
          finalRgb = mix(cityTint, vec3(1.0), brandMask) * light;
        }
        diffuseColor.rgb = finalRgb;`,
      );
  };

  // Light pools: additive, so fog has to darken them rather than blend them towards the fog colour.
  const pool = new THREE.MeshBasicMaterial({
    map: poolTex,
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

  const dark = new THREE.MeshStandardMaterial({
    color: pal.metalColor,
    map: metal.map,
    bumpMap: metal.bump,
    bumpScale: 0.045,
    metalness: 0.52,
    roughness: 0.36,
  });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pavementScale = () => 0.74 + 0.44 * (1 - Math.min(1, RENDER.nightGlow));
  const pavementRoughness = () => 0.86 - 0.36 * Math.min(1, RENDER.roadWetness);
  const pavement = new THREE.MeshStandardMaterial({
    color: new THREE.Color(pal.pavementBase).multiplyScalar(pavementScale()),
    map: paveTex,
    roughness: pavementRoughness(),
    metalness: 0.04,
  });

  pavement.onBeforeRender = bindStreetSky;

  return {
    facadeUniforms,
    setShopSigns(shops: Business[]) {
      facadeUniforms.uSigns.value?.dispose();
      const signs = shops.length ? new THREE.CanvasTexture(paintSigns(shops)) : null;
      if (signs) {
        signs.colorSpace = THREE.SRGBColorSpace;
        signs.anisotropy = 8;
      }
      facadeUniforms.uSigns.value = signs;
    },
    facade,
    dark,
    glow: glowMat,
    pool,
    pavement,
    dispose() {
      facadeUniforms.uSigns.value?.dispose();
      facadeUniforms.uDowntown.value.dispose();
      albedo.dispose();
      detail.dispose();
      metal.map.dispose();
      metal.bump.dispose();
      poolTex.dispose();
      paveTex.dispose();
      facade.dispose();
      dark.dispose();
      glowMat.dispose();
      pool.dispose();
      pavement.dispose();
    },
  };
}

export type BuildingMaterials = ReturnType<typeof createBuildingMaterials>;

/** Pushes live sun, sky, glass, nightGlow, biome palette, relief, specular and lamp-pool values from RENDER. */
export function updateBuildingMaterials(mats: BuildingMaterials) {
  const day = RENDER.lookPreset === 'daylight';
  if (mats.facade.defines?.SUMMER_DAY !== day) {
    mats.facade.defines = { SUMMER_DAY: day };
    mats.facade.needsUpdate = true;
  }
  const u = mats.facadeUniforms;
  const pal = BIOME_PALETTES[RENDER.cityBiome];
  u.uWindow.value = RENDER.windowBrightness;
  u.uFacade.value = RENDER.facadeBrightness;
  u.uShade.value = RENDER.facadeShade;
  u.uInteriorDepth.value = RENDER.interiorDepth;
  u.uRelief.value = RENDER.facadeRelief;
  u.uSpecular.value = RENDER.facadeSpecular;
  u.uNeonBright.value = RENDER.neonBrightness;
  u.uNightGlow.value = RENDER.nightGlow;
  u.uCladdingShift.value.set(pal.claddingShift);
  u.uGlassShift.value.set(pal.glassShift);
  sunDirFromConfig(u.uSunDir.value);
  u.uSunColor.value.set(RENDER.sunColor);
  u.uSkyTint.value.set(RENDER.skyMid);
  u.uSkyTop.value.set(RENDER.skyTop);
  u.uSkyHorizon.value.set(RENDER.skyHorizon);
  mats.dark.color.setHex(pal.metalColor);
  mats.pavement.color.set(pal.pavementBase).multiplyScalar(0.74 + 0.44 * (1 - Math.min(1, RENDER.nightGlow)));
  mats.pavement.roughness = 0.86 - 0.36 * Math.min(1, RENDER.roadWetness);
  mats.pool.visible = RENDER.lampPoolStrength > 0.001;
}
