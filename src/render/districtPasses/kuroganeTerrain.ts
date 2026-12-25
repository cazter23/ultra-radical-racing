// Continuous sculpted volcanic mountain terrain & coastal hillside landforms for Kurogane Ridge.
// Pure Three.js BufferGeometry (Node-safe, zero DOM/canvas usage), flat-shaded faceted rock planes
// with slope/elevation vertex coloring and look-responsive Kurogane coastal night shading.
import * as THREE from 'three';
import type { NetworkRoute } from '../../track/NetworkRoute';
import { edgeFrame } from '../cityPlanning';
import type { CityBatches } from '../cityKit';
import { RENDER } from '../renderConfig';
import { terrainSurfaceColorChunk, URR_NORMAL_BUMP_CHUNK, URR_SURFACE_GLSL_COMMON } from '../surfaceShader';
import { isClearOfAllEdges, kuroganeHash, kuroganeWaterClearance } from './kuroganeCommon';

interface ProfilePt {
  x: number;
  y: number;
  z: number;
}

const C_SHADOW = new THREE.Color(0x283442);
const C_BASALT = new THREE.Color(0x3a4858);
const C_FACE = new THREE.Color(0x4e5f70);
const C_CAP = new THREE.Color(0x5f6f7e);
const C_MOSS = new THREE.Color(0x3f5446);
const C_TMP = new THREE.Color();
const V_AB = new THREE.Vector3();
const V_AC = new THREE.Vector3();
const V_N = new THREE.Vector3();

function pushFlatTri(
  pos: number[],
  norm: number[],
  col: number[],
  a: ProfilePt,
  b: ProfilePt,
  c: ProfilePt,
): void {
  V_AB.set(b.x - a.x, b.y - a.y, b.z - a.z);
  V_AC.set(c.x - a.x, c.y - a.y, c.z - a.z);
  V_N.crossVectors(V_AB, V_AC);
  const len = V_N.length();
  if (len < 1e-5) return;
  V_N.divideScalar(len);
  // Ensure upward/outward facing normal on steep or horizontal triangles if needed
  const ny = V_N.y;
  const avgY = (a.y + b.y + c.y) / 3;
  const cx = (a.x + b.x + c.x) / 3;
  const cz = (a.z + b.z + c.z) / 3;
  const n = kuroganeHash(Math.round(cx * 0.12), Math.round(cz * 0.12), Math.round(avgY * 0.3));

  // Geological rock coloring driven by facet slope (ny), elevation, and subtle strata variation
  if (ny > 0.78 && avgY > 5.0) {
    C_TMP.copy(C_MOSS).lerp(C_CAP, 0.32 + n * 0.38);
  } else if (ny > 0.48) {
    C_TMP.copy(C_FACE).lerp(C_CAP, 0.25 + n * 0.45);
  } else if (ny > 0.18) {
    C_TMP.copy(C_BASALT).lerp(C_FACE, 0.3 + n * 0.5);
  } else {
    C_TMP.copy(C_SHADOW).lerp(C_BASALT, 0.25 + n * 0.5);
  }
  // Subtle elevation strata banding & lower toe darkening
  const strata = 0.92 + 0.16 * Math.sin(avgY * 0.32 + cx * 0.025);
  const toeDark = avgY < 3.0 ? 0.78 + 0.22 * Math.max(0, (avgY + 2.5) / 5.5) : 1.0;
  C_TMP.multiplyScalar(strata * toeDark);

  pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  norm.push(V_N.x, V_N.y, V_N.z, V_N.x, V_N.y, V_N.z, V_N.x, V_N.y, V_N.z);
  col.push(C_TMP.r, C_TMP.g, C_TMP.b, C_TMP.r, C_TMP.g, C_TMP.b, C_TMP.r, C_TMP.g, C_TMP.b);
}

/** Triangulates a list of cross-section rings into a solid faceted ridge ribbon with closed end caps. */
function emitRibbon(
  pos: number[],
  norm: number[],
  col: number[],
  rings: ProfilePt[][],
  flipWinding = true,
  capBaseY = -2.4,
): void {
  if (rings.length < 2) return;
  const cols = rings[0].length;
  for (let r = 0; r < rings.length - 1; r++) {
    const r0 = rings[r];
    const r1 = rings[r + 1];
    for (let c = 0; c < cols - 1; c++) {
      const p00 = r0[c];
      const p01 = r0[c + 1];
      const p10 = r1[c];
      const p11 = r1[c + 1];
      const alt = (r + c) % 2 === 0;
      if (!flipWinding) {
        if (alt) {
          pushFlatTri(pos, norm, col, p00, p10, p11);
          pushFlatTri(pos, norm, col, p00, p11, p01);
        } else {
          pushFlatTri(pos, norm, col, p00, p10, p01);
          pushFlatTri(pos, norm, col, p10, p11, p01);
        }
      } else {
        if (alt) {
          pushFlatTri(pos, norm, col, p00, p11, p10);
          pushFlatTri(pos, norm, col, p00, p01, p11);
        } else {
          pushFlatTri(pos, norm, col, p00, p01, p10);
          pushFlatTri(pos, norm, col, p10, p01, p11);
        }
      }
    }
  }
  // Close start & end caps cleanly down to capBaseY so no hollow underside is ever visible
  const closeCap = (ring: ProfilePt[], reverse: boolean) => {
    const midX = (ring[0].x + ring[ring.length - 1].x) * 0.5;
    const midZ = (ring[0].z + ring[ring.length - 1].z) * 0.5;
    const hub: ProfilePt = { x: midX, y: capBaseY, z: midZ };
    for (let c = 0; c < ring.length - 1; c++) {
      if (reverse) pushFlatTri(pos, norm, col, hub, ring[c + 1], ring[c]);
      else pushFlatTri(pos, norm, col, hub, ring[c], ring[c + 1]);
    }
  };
  closeCap(rings[0], flipWinding);
  closeCap(rings[rings.length - 1], !flipWinding);
}

function fbm(t: number, salt: number): number {
  return (
    Math.sin(t * 0.045 + salt) * 0.55 +
    Math.sin(t * 0.115 + salt * 2.3) * 0.30 +
    Math.sin(t * 0.23 + salt * 4.1) * 0.15
  );
}

function buildMainEscarpment(pos: number[], norm: number[], col: number[], route: NetworkRoute, low: boolean): void {
  const s1 = route.edgeById('s1ViaductClimb');
  const s2 = route.edgeById('s2CliffGallery');
  if (!s1 || !s2) return;

  const step = low ? 22 : 13;
  interface Station {
    x: number;
    y: number;
    z: number;
    rx: number;
    rz: number;
    rOuter: number;
    dist: number;
    ridgeScale: number;
    toePush: number;
  }
  const stations: Station[] = [];
  let acc = 0;

  // 1. S1 Viaduct Climb north/east flank (u = 16 .. s1.length)
  for (let u = 16; u <= s1.length; u += step) {
    const cu = Math.min(s1.length, u);
    const f = edgeFrame(s1, cu, 0.56, 0.56);
    const frac = Math.min(1, Math.max(0, (cu - 16) / (s1.length - 16)));
    // Smooth coastal headland rise from bay floor up to full cliff height
    const rise = Math.pow(Math.sin(Math.min(1, frac * 1.15) * (Math.PI * 0.5)), 1.15);
    stations.push({
      x: f.x,
      y: f.y,
      z: f.z,
      rx: f.rx,
      rz: f.rz,
      rOuter: f.rightOuter,
      dist: acc,
      ridgeScale: 0.52 + rise * 0.48,
      toePush: 0,
    });
    acc += step;
    if (cu >= s1.length) break;
  }

  // 2. S2 Cliff Gallery & Touge Overlook headland (u = step .. 315)
  for (let u = step; u <= 315; u += step) {
    const cu = Math.min(315, u);
    const f = edgeFrame(s2, cu, 0.7, 0.7);
    // Carve an amphitheatre cove around K3 Touge Overlook PA (u = 200..265)
    let toePush = 0;
    if (cu > 188 && cu < 276) {
      const t = (cu - 188) / (276 - 188);
      toePush = Math.sin(t * Math.PI) * 19.5;
    }
    // High dramatic massif above the gallery (u <= 130), tapering gently toward S2/S3 shoulder
    const galleryBoost = cu <= 130 ? 1.08 : Math.max(0.55, 1.08 - (cu - 130) / 340);
    const endTaper = cu > 280 ? Math.max(0.32, 1.0 - (cu - 280) / 48) : 1.0;
    stations.push({
      x: f.x,
      y: f.y,
      z: f.z,
      rx: f.rx,
      rz: f.rz,
      rOuter: f.rightOuter,
      dist: acc,
      ridgeScale: galleryBoost * endTaper,
      toePush,
    });
    acc += step;
    if (cu >= 315) break;
  }

  // Convert stations into continuous sculpted multi-plane terrain cross-sections
  const rings: ProfilePt[][] = [];
  for (let i = 0; i < stations.length; i++) {
    const st = stations[i];
    const isEnd = i === 0 || i === stations.length - 1;
    const sc = isEnd ? st.ridgeScale * 0.18 : st.ridgeScale;
    const d = st.dist;
    const n1 = fbm(d, 1.3);
    const n2 = fbm(d, 4.7);
    const n3 = fbm(d, 9.2);

    const baseOff = st.rOuter + 3.4 + st.toePush;
    const pt = (extraOff: number, y: number): ProfilePt => ({
      x: st.x + st.rx * (baseOff + extraOff),
      y,
      z: st.z + st.rz * (baseOff + extraOff),
    });

    const peakH = st.y + (39.0 + n1 * 12.5 + n2 * 5.5) * sc;
    const shoulderH = Math.max(st.y + 5.5, peakH * (0.64 + n3 * 0.08));
    const midBenchH = Math.max(st.y + 2.4, peakH * (0.36 + n2 * 0.06));
    const wallTopY = isEnd ? -1.5 : Math.max(2.0, st.y + 2.6 + sc * 2.2);

    rings.push([
      pt(0.0, -2.5),
      pt(1.6 + n2 * 0.9, wallTopY),
      pt(6.5 + n1 * 2.2, isEnd ? 2.5 : midBenchH),
      pt(17.0 + n3 * 3.6, isEnd ? 5.0 : shoulderH),
      pt(41.0 + n2 * 6.5, isEnd ? 6.5 : Math.max(st.y + 8.0, peakH)),
      pt(68.0 + n1 * 7.0, isEnd ? 2.0 : peakH * 0.48),
      pt(108.0, -2.6),
    ]);
  }
  emitRibbon(pos, norm, col, rings, true, -2.5);

  // 3. Seamless rock-cut overburden mantle sweeping directly over S2 Gallery concrete roof (u = 4..112 m),
  //    tucked cleanly behind the u = 2 concrete portal collar so no dark rock corner pokes past the portal.
  const mantleRings: ProfilePt[][] = [];
  const mStep = low ? 18 : 11;
  let mantleCapY = 22.6;
  for (let u = 4; u <= 112; u += mStep) {
    const cu = Math.min(112, u);
    const f = edgeFrame(s2, cu, 0.7, 0.7);
    const tEnd = Math.min(1, Math.min(cu - 4, 112 - cu) / 16);
    const n1 = fbm(cu, 15.1);
    const n2 = fbm(cu, 22.4);
    const roofY = f.y + 8.55;
    mantleCapY = f.y + 8.6;
    const pt = (lat: number, y: number): ProfilePt => ({
      x: f.x + f.rx * lat,
      y,
      z: f.z + f.rz * lat,
    });
    mantleRings.push([
      pt(-f.leftOuter + 0.8, roofY),
      pt(0.0, roofY + 0.7 + tEnd * (1.7 + n1 * 0.8)),
      pt(f.rightOuter + 2.5, roofY + 1.5 + tEnd * (3.0 + n2 * 1.2)),
      pt(f.rightOuter + 10.5, roofY + 2.4 + tEnd * (4.2 + n1 * 1.5)),
      pt(f.rightOuter + 20.0, f.y + 3.5),
    ]);
    if (cu >= 112) break;
  }
  emitRibbon(pos, norm, col, mantleRings, true, mantleCapY);
}

function buildWestRidgeSpine(pos: number[], norm: number[], col: number[], route: NetworkRoute, low: boolean): void {
  // Continuous volcanic coastal mountain spine behind the elevated Ridge Express viaduct (x <= -618)
  // sweeping from S2 NW bend (z = -465) past the Interchange Station down behind S4a (z = +165).
  const step = low ? 34 : 22;
  const rings: ProfilePt[][] = [];
  const zMin = -465;
  const zMax = 165;

  for (let z = zMin; z <= zMax; z += step) {
    const cz = Math.min(zMax, z);
    const frac = (cz - zMin) / (zMax - zMin);
    const env = Math.sin(frac * Math.PI);
    const n1 = fbm(cz, 31.2);
    const n2 = fbm(cz, 44.8);
    const n3 = fbm(cz, 58.1);
    // Curve gently eastward behind S4a hairpin south of z = 60, staying clear of water & roads
    const bendX = cz > 50 ? (cz - 50) * 0.22 : 0;
    const toeX = -620 + bendX + n2 * 3.5;
    if (!isClearOfAllEdges(route, toeX, cz, 12) || kuroganeWaterClearance(route, toeX, cz) < 4) continue;

    const peakY = 12.0 + env * (34.0 + n1 * 8.0);
    const midY = 6.0 + env * (18.0 + n3 * 4.5);
    const isCap = cz <= zMin + 1 || cz >= zMax - 1;
    const sc = isCap ? 0.15 : 1.0;

    rings.push([
      { x: toeX, y: -2.4, z: cz },
      { x: toeX - 10 - n2 * 3, y: midY * sc, z: cz },
      { x: toeX - 24 - n1 * 5, y: peakY * 0.78 * sc, z: cz },
      { x: toeX - 44 - n3 * 6, y: peakY * sc, z: cz },
      { x: toeX - 72, y: peakY * 0.45 * sc, z: cz },
      { x: toeX - 105, y: -2.6, z: cz },
    ]);
    if (cz >= zMax) break;
  }
  emitRibbon(pos, norm, col, rings, true, -2.5);
}

function buildS4HillsideMounds(pos: number[], norm: number[], col: number[], route: NetworkRoute, low: boolean): void {
  // Sculpted supporting hillside embankment beneath the S4 terraced village (strictly clear of roads & bay)
  // so S4a/S4b/S4c terraces visually grow out of sloped coastal ground rather than flat grey floor.
  const mounds: readonly { cx: number; cz: number; rx: number; rz: number; h: number; yaw: number }[] = [
    // Inner ridge slope between S3 split & S4b chute
    { cx: -492, cz: 32, rx: 22, rz: 42, h: 11.5, yaw: -0.18 },
    // Southern terrace slope below S4a outer switchback
    { cx: -512, cz: 174, rx: 38, rz: 18, h: 12.5, yaw: 0.25 },
    // North hillside shoulder behind S4c outer hairpin
    { cx: -406, cz: -128, rx: 34, rz: 20, h: 10.5, yaw: -0.35 },
    // Gentle foothills beneath S3a / S2 inner basin
    { cx: -435, cz: -335, rx: 46, rz: 32, h: 8.2, yaw: 0.4 },
    { cx: -355, cz: -355, rx: 44, rz: 28, h: 7.5, yaw: -0.25 },
  ];

  const segs = low ? 7 : 10;
  for (let m = 0; m < mounds.length; m++) {
    const md = mounds[m];
    if (!isClearOfAllEdges(route, md.cx, md.cz, 6.0)) continue;
    if (kuroganeWaterClearance(route, md.cx, md.cz) < 8.0) continue;

    const ca = Math.cos(md.yaw);
    const sa = Math.sin(md.yaw);
    const toWorld = (lx: number, ly: number, lz: number): ProfilePt => ({
      x: md.cx + lx * ca + lz * sa,
      y: ly,
      z: md.cz - lx * sa + lz * ca,
    });

    const baseRing: ProfilePt[] = [];
    const midRing: ProfilePt[] = [];
    const topRing: ProfilePt[] = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const jitter = 0.82 + kuroganeHash(m * 13 + i, md.cx, 7) * 0.34;
      const ux = Math.cos(a) * jitter;
      const uz = Math.sin(a) * jitter;
      // Clamp each outer vertex so no mound skirt encroaches into a road ribbon or bay water
      let scale = 1.0;
      for (let k = 0; k < 4; k++) {
        const w = toWorld(ux * md.rx * scale, 0, uz * md.rz * scale);
        if (isClearOfAllEdges(route, w.x, w.z, 3.2) && kuroganeWaterClearance(route, w.x, w.z) > 2.0) break;
        scale *= 0.72;
      }
      baseRing.push(toWorld(ux * md.rx * scale, -1.8, uz * md.rz * scale));
      midRing.push(toWorld(ux * md.rx * scale * 0.62, md.h * (0.56 + (jitter - 0.8) * 0.3), uz * md.rz * scale * 0.62));
      topRing.push(toWorld(ux * md.rx * scale * 0.24, md.h * (0.92 + (jitter - 0.8) * 0.22), uz * md.rz * scale * 0.24));
    }
    const peak = toWorld(0, md.h * 1.06, 0);
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      pushFlatTri(pos, norm, col, baseRing[i], midRing[j], baseRing[j]);
      pushFlatTri(pos, norm, col, baseRing[i], midRing[i], midRing[j]);
      pushFlatTri(pos, norm, col, midRing[i], topRing[j], midRing[j]);
      pushFlatTri(pos, norm, col, midRing[i], topRing[i], topRing[j]);
      pushFlatTri(pos, norm, col, topRing[i], peak, topRing[j]);
    }
  }
}

/**
 * Emits Kurogane Ridge's continuous sculpted volcanic mountain ranges and supporting S4 hillside
 * landforms as one batched, flat-shaded, look-responsive mesh (`kurogane-terrain`).
 */
export function emitKuroganeTerrain(batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const pos: number[] = [];
  const norm: number[] = [];
  const col: number[] = [];

  buildMainEscarpment(pos, norm, col, route, low);
  buildWestRidgeSpine(pos, norm, col, route, low);
  buildS4HillsideMounds(pos, norm, col, route, low);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));

  const uniforms = { uNightGlow: { value: RENDER.nightGlow } };
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.93,
    metalness: 0.02,
  });
  mat.customProgramCacheKey = () => `kurogane-terrain-v2-${low ? 'l' : 'h'}`;
  mat.onBeforeCompile = shader => {
    shader.uniforms.uNightGlow = uniforms.uNightGlow;
    shader.vertexShader =
      'varying vec3 vTerrainWorldPos;\nvarying vec3 vTerrainWorldNorm;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vTerrainWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader =
      'uniform float uNightGlow;\nvarying vec3 vTerrainWorldPos;\nvarying vec3 vTerrainWorldNorm;\n' +
      shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + URR_SURFACE_GLSL_COMMON)
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\n' +
            terrainSurfaceColorChunk({ posVar: 'vTerrainWorldPos', normVar: 'vTerrainWorldNorm', theme: 'kurogane', low }),
        )
        .replace('#include <normal_fragment_maps>', URR_NORMAL_BUMP_CHUNK)
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + urrRoughDelta, 0.72, 0.98);',
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          {
            float ng = clamp(uNightGlow, 0.0, 1.0);
            if (ng > 0.001) {
              vec3 wn = normalize(vTerrainWorldNorm);
              float skyUp = clamp(wn.y * 0.5 + 0.5, 0.0, 1.0);
              // Strong directional coastal moonlight separation across rock facets at Night
              float facetKey = clamp(dot(wn, normalize(vec3(0.35, 0.62, 0.70))) * 0.5 + 0.5, 0.0, 1.0);
              vec3 nightSky = mix(vec3(0.045, 0.075, 0.115), vec3(0.20, 0.30, 0.40), skyUp);
              float lowWarm = exp(-max(0.0, vTerrainWorldPos.y - 14.0) * 0.07);
              vec3 roadBounce = vec3(0.075, 0.06, 0.048) * lowWarm * (1.0 - abs(wn.y) * 0.6);
              vec3 rockFill = (nightSky * (0.45 + 0.85 * facetKey) + roadBounce) * ng;
              reflectedLight.indirectDiffuse += diffuseColor.rgb * rockFill;
            }
          }`,
        );
  };

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'kurogane-terrain';
  mesh.userData.disposeMaterial = true;
  mesh.castShadow = !low;
  mesh.receiveShadow = true;
  mesh.onBeforeRender = () => {
    uniforms.uNightGlow.value = RENDER.nightGlow;
  };
  batches.customMeshes.push(mesh);
}
