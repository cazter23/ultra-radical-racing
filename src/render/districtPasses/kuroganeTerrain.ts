// Continuous sculpted volcanic mountain terrain, coastal hillside landforms, outer horizon bowl,
// and build-time spatial elevation sampler for Kurogane Ridge (`c2-kurogane-ridge`).
// Pure Three.js BufferGeometry (Node-safe, zero DOM/canvas usage), flat-shaded faceted basalt rock
// & mossy forest-floor planes with look-responsive coastal night shading.
import * as THREE from 'three';
import type { NetworkRoute } from '../../track/NetworkRoute';
import { edgeFrame, type NetworkCityPlan } from '../cityPlanning';
import type { CityBatches } from '../cityKit';
import { RENDER } from '../renderConfig';
import { terrainSurfaceColorChunk, URR_NORMAL_BUMP_CHUNK, URR_SURFACE_GLSL_COMMON } from '../surfaceShader';
import { isClearOfAllEdges, kuroganeHash, kuroganeWaterClearance } from './kuroganeCommon';

/** Sampled terrain surface result at world `(x, z)`. */
export interface TerrainSample {
  /** Finished elevation Y in metres (`-0.15` when on base biome floor). */
  y: number;
  /** Upward normal component `ny in [0, 1]` (`1` = flat, `< 0.55` = steep cliff). */
  ny: number;
  /** True when `(x, z)` hit an authored 3D terrain triangle rather than falling back to the base floor. */
  onTerrain: boolean;
}

/** Build-time spatial triangle query for planting instanced forest/craft flush on 3D terrain. */
export interface KuroganeTerrainSurface {
  sample(x: number, z: number): TerrainSample;
}

/** Returns the lowest nearby road elevation if `(x, z)` lies over/under a road ribbon, else `Infinity`. */
function lowestRoadYAt(route: NetworkRoute, x: number, z: number, margin = 2.4): number {
  let minY = Infinity;
  for (const e of route.compiledEdges) {
    for (let i = 0; i < e.sampleCount - 1; i++) {
      const ax = e.px[i], az = e.pz[i];
      const bx = e.px[i + 1], bz = e.pz[i + 1];
      const dx = bx - ax, dz = bz - az;
      const len = Math.hypot(dx, dz) || 1;
      const tx = dx / len, tz = dz / len;
      const px = x - ax, pz = z - az;
      const along = px * tx + pz * tz;
      if (along < -margin || along > len + margin) continue;
      const lat = -px * tz + pz * tx;
      const lo = Math.abs(e.leftRibbonOffsets[i]);
      const ro = Math.abs(e.rightRibbonOffsets[i]);
      if (lat > -(lo + margin) && lat < ro + margin) {
        const y = Math.min(e.py[i], e.py[i + 1]);
        if (y < minY) minY = y;
      }
    }
  }
  return minY;
}

/** Clamps a terrain vertex Y safely below any overhead road deck so under-viaduct slopes never clip decks. */
function clampUnderRoad(route: NetworkRoute, x: number, y: number, z: number, margin = 2.6): number {
  const ry = lowestRoadYAt(route, x, z, margin);
  if (ry === Infinity) return y;
  // On ground-level roads (ry < 1.5), sink strictly below -0.45 m; under viaducts, leave >= 1.85 m below deck!
  return ry < 1.5 ? Math.min(y, -0.45) : Math.min(y, ry - 1.85);
}

interface ProfilePt {
  x: number;
  y: number;
  z: number;
}

// Deeper coastal volcanic basalt & damp Japanese cedar forest floor palette
const C_SHADOW = new THREE.Color(0x222d3a);
const C_BASALT = new THREE.Color(0x364454);
const C_FACE = new THREE.Color(0x4b5b6d);
const C_MOSS = new THREE.Color(0x2d4331);
const C_DUFF = new THREE.Color(0x3b362b);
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
  const ny = V_N.y;
  const avgY = (a.y + b.y + c.y) / 3;
  const cx = (a.x + b.x + c.x) / 3;
  const cz = (a.z + b.z + c.z) / 3;
  const n = kuroganeHash(Math.round(cx * 0.14), Math.round(cz * 0.14), Math.round(avgY * 0.35));
  const n2 = kuroganeHash(Math.round(cx * 0.05), Math.round(cz * 0.05), 19);

  // Geological rock & mossy soil coloring driven by facet slope (ny), elevation, and fractured strata
  if (ny > 0.74 && avgY > 2.5) {
    C_TMP.copy(C_MOSS).lerp(n2 > 0.55 ? C_DUFF : C_BASALT, 0.25 + n * 0.35);
  } else if (ny > 0.50) {
    C_TMP.copy(C_BASALT).lerp(C_MOSS, 0.22 + n2 * 0.35).lerp(C_FACE, n * 0.38);
  } else if (ny > 0.22) {
    C_TMP.copy(C_BASALT).lerp(C_FACE, 0.28 + n * 0.52);
  } else {
    C_TMP.copy(C_SHADOW).lerp(C_BASALT, 0.22 + n * 0.50);
  }
  // Fractured volcanic strata banding & coastal toe darkening
  const strata = 0.88 + 0.22 * Math.sin(avgY * 0.42 + cx * 0.032 + cz * 0.018);
  const toeDark = avgY < 3.0 ? 0.76 + 0.24 * Math.max(0, (avgY + 2.5) / 5.5) : 1.0;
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
    Math.sin(t * 0.045 + salt) * 0.50 +
    Math.sin(t * 0.115 + salt * 2.3) * 0.30 +
    Math.sin(t * 0.25 + salt * 4.1) * 0.14 +
    Math.sin(t * 0.52 + salt * 6.7) * 0.06
  );
}

/** Sculpted volcanic crag ridge noise (crisper faceted mountain shoulders). */
function ridgeNoise(t: number, salt: number): number {
  const v = Math.abs(Math.sin(t * 0.075 + salt)) * 0.55 + Math.abs(Math.sin(t * 0.19 + salt * 2.1)) * 0.30 + Math.sin(t * 0.41 + salt * 3.7) * 0.15;
  return v - 0.5;
}

function buildMainEscarpment(pos: number[], norm: number[], col: number[], route: NetworkRoute, low: boolean): void {
  const s1 = route.edgeById('s1ViaductClimb');
  const s2 = route.edgeById('s2CliffGallery');
  if (!s1 || !s2) return;

  // Finer along-track resolution for sculpted volcanic basalt faces & terraced forest ledges
  const step = low ? 18 : 9;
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
    const rise = Math.pow(Math.sin(Math.min(1, frac * 1.15) * (Math.PI * 0.5)), 1.12);
    stations.push({
      x: f.x,
      y: f.y,
      z: f.z,
      rx: f.rx,
      rz: f.rz,
      rOuter: f.rightOuter,
      dist: acc,
      ridgeScale: 0.56 + rise * 0.46,
      toePush: 0,
    });
    acc += step;
    if (cu >= s1.length) break;
  }

  // 2. S2 Cliff Gallery & Touge Overlook headland (u = step .. 315)
  for (let u = step; u <= 315; u += step) {
    const cu = Math.min(315, u);
    const f = edgeFrame(s2, cu, 0.7, 0.7);
    let toePush = 0;
    if (cu > 188 && cu < 276) {
      const t = (cu - 188) / (276 - 188);
      toePush = Math.sin(t * Math.PI) * 19.5;
    }
    const galleryBoost = cu <= 130 ? 1.12 : Math.max(0.62, 1.12 - (cu - 130) / 310);
    const endTaper = cu > 282 ? Math.max(0.36, 1.0 - (cu - 282) / 48) : 1.0;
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

  // Multi-bench sculpted mountain cross-sections (9 points per ring -> craggy ledges + deep back slope)
  const rings: ProfilePt[][] = [];
  for (let i = 0; i < stations.length; i++) {
    const st = stations[i];
    const isEnd = i === 0 || i === stations.length - 1;
    const sc = isEnd ? st.ridgeScale * 0.2 : st.ridgeScale;
    const d = st.dist;
    const n1 = fbm(d, 1.3);
    const n2 = fbm(d, 4.7);
    const n3 = ridgeNoise(d, 9.2);
    const n4 = ridgeNoise(d, 14.6);

    const baseOff = st.rOuter + 3.4 + st.toePush;
    const pt = (extraOff: number, y: number): ProfilePt => ({
      x: st.x + st.rx * (baseOff + extraOff),
      y,
      z: st.z + st.rz * (baseOff + extraOff),
    });

    const peakH = st.y + (43.0 + n1 * 14.0 + n3 * 9.5) * sc;
    const upperBenchH = Math.max(st.y + 8.5, peakH * (0.76 + n4 * 0.12));
    const shoulderH = Math.max(st.y + 5.2, peakH * (0.52 + n3 * 0.10));
    const midBenchH = Math.max(st.y + 2.4, peakH * (0.30 + n2 * 0.08));
    const wallTopY = isEnd ? -1.5 : Math.max(2.0, st.y + 2.8 + sc * 2.4 + n4 * 1.4);

    rings.push([
      pt(0.0, -2.5),
      pt(1.5 + n2 * 0.9, wallTopY),
      pt(5.8 + n1 * 2.0, isEnd ? 2.2 : midBenchH),
      pt(12.5 + n4 * 2.8, isEnd ? 4.0 : midBenchH + 3.2 + n3 * 2.8),
      pt(21.0 + n3 * 4.2, isEnd ? 5.6 : shoulderH),
      pt(33.0 + n1 * 5.2, isEnd ? 6.8 : upperBenchH),
      pt(49.0 + n2 * 7.0, isEnd ? 7.0 : Math.max(st.y + 10.0, peakH)),
      pt(78.0 + n1 * 8.0, isEnd ? 2.5 : peakH * 0.56),
      pt(124.0, -2.6),
    ]);
  }
  emitRibbon(pos, norm, col, rings, true, -2.5);

  // 3. Seamless rock-cut overburden mantle sweeping directly over S2 Gallery concrete roof (u = 4..112 m)
  const mantleRings: ProfilePt[][] = [];
  const mStep = low ? 16 : 9;
  let mantleCapY = 22.6;
  for (let u = 4; u <= 112; u += mStep) {
    const cu = Math.min(112, u);
    const f = edgeFrame(s2, cu, 0.7, 0.7);
    const tEnd = Math.min(1, Math.min(cu - 4, 112 - cu) / 16);
    const n1 = fbm(cu, 15.1);
    const n2 = ridgeNoise(cu, 22.4);
    const roofY = f.y + 8.55;
    mantleCapY = f.y + 8.6;
    const pt = (lat: number, y: number): ProfilePt => ({
      x: f.x + f.rx * lat,
      y,
      z: f.z + f.rz * lat,
    });
    mantleRings.push([
      pt(-f.leftOuter + 0.8, roofY),
      pt(0.0, roofY + 0.8 + tEnd * (2.1 + n1 * 0.9)),
      pt(f.rightOuter + 2.5, roofY + 1.8 + tEnd * (3.6 + n2 * 1.6)),
      pt(f.rightOuter + 10.5, roofY + 2.8 + tEnd * (4.8 + n1 * 1.8)),
      pt(f.rightOuter + 20.5, f.y + 3.5),
    ]);
    if (cu >= 112) break;
  }
  emitRibbon(pos, norm, col, mantleRings, true, mantleCapY);
}

function buildWestRidgeSpine(pos: number[], norm: number[], col: number[], route: NetworkRoute, low: boolean): void {
  // Continuous volcanic coastal mountain spine behind the elevated Ridge Express viaduct (x <= -618)
  const step = low ? 26 : 14;
  const rings: ProfilePt[][] = [];
  const zMin = -490;
  const zMax = 195;

  for (let z = zMin; z <= zMax; z += step) {
    const cz = Math.min(zMax, z);
    const frac = (cz - zMin) / (zMax - zMin);
    const env = Math.sin(frac * Math.PI);
    const n1 = fbm(cz, 31.2);
    const n2 = fbm(cz, 44.8);
    const n3 = ridgeNoise(cz, 58.1);
    const bendX = cz > 50 ? (cz - 50) * 0.22 : 0;
    const toeX = -619 + bendX + n2 * 3.5;
    if (!isClearOfAllEdges(route, toeX, cz, 12) || kuroganeWaterClearance(route, toeX, cz) < 4) continue;

    const peakY = 16.0 + env * (42.0 + n1 * 10.0 + n3 * 7.5);
    const midY = 8.0 + env * (22.0 + n3 * 5.5);
    const isCap = cz <= zMin + 1 || cz >= zMax - 1;
    const sc = isCap ? 0.16 : 1.0;

    rings.push([
      { x: toeX, y: -2.4, z: cz },
      { x: toeX - 9 - n2 * 3, y: midY * 0.72 * sc, z: cz },
      { x: toeX - 20 - n1 * 4, y: midY * sc, z: cz },
      { x: toeX - 36 - n3 * 6, y: peakY * 0.80 * sc, z: cz },
      { x: toeX - 58 - n1 * 7, y: peakY * sc, z: cz },
      { x: toeX - 92, y: peakY * 0.62 * sc, z: cz },
      { x: toeX - 135, y: -2.6, z: cz },
    ]);
    if (cz >= zMax) break;
  }
  emitRibbon(pos, norm, col, rings, true, -2.5);
}

/**
 * Outer forested mountain amphitheatre & distant coastal headlands closing the horizon bowl
 * so elevated cameras on S1/S2/S3/S4/S5/S6 never look out over a flat infinite biome sheet.
 */
function buildOuterHorizonBowl(pos: number[], norm: number[], col: number[], route: NetworkRoute, low: boolean): void {
  const step = low ? 48 : 28;

  // 1. Far Northern Coastal Mountain Massif behind S1/S2 escarpment (x = -780 .. +185, z ~ -625)
  const northRings: ProfilePt[][] = [];
  for (let x = -780; x <= 185; x += step) {
    const cx = Math.min(185, x);
    const frac = (cx + 780) / 965;
    const env = Math.sin(frac * Math.PI);
    const n1 = fbm(cx, 101.4);
    const n2 = ridgeNoise(cx, 117.8);
    const sc = cx <= -779 || cx >= 184 ? 0.14 : 1.0;
    const zToe = -548 - Math.sin(frac * Math.PI) * 58 + n1 * 18;
    const peakY = (26 + env * (44 + n1 * 12 + n2 * 10)) * sc;
    northRings.push([
      { x: cx, y: -2.5, z: zToe },
      { x: cx, y: peakY * 0.45, z: zToe - 32 },
      { x: cx, y: peakY * 0.85, z: zToe - 72 },
      { x: cx, y: peakY, z: zToe - 118 },
      { x: cx, y: peakY * 0.5, z: zToe - 175 },
      { x: cx, y: -2.6, z: zToe - 235 },
    ]);
    if (cx >= 185) break;
  }
  emitRibbon(pos, norm, col, northRings, true, -2.5);

  // 2. Far Western Mountain Wall behind West Ridge Spine (z = -620 .. +240, x ~ -740..-930)
  const westRings: ProfilePt[][] = [];
  for (let z = -620; z <= 240; z += step) {
    const cz = Math.min(240, z);
    const frac = (cz + 620) / 860;
    const env = Math.sin(frac * Math.PI);
    const n1 = fbm(cz, 131.1);
    const n2 = ridgeNoise(cz, 149.3);
    const sc = cz <= -619 || cz >= 239 ? 0.14 : 1.0;
    const xToe = -720 + n1 * 18;
    const peakY = (22 + env * (46 + n1 * 10 + n2 * 11)) * sc;
    westRings.push([
      { x: xToe, y: -2.5, z: cz },
      { x: xToe - 34, y: peakY * 0.52, z: cz },
      { x: xToe - 78, y: peakY, z: cz },
      { x: xToe - 132, y: peakY * 0.72, z: cz },
      { x: xToe - 195, y: -2.6, z: cz },
    ]);
    if (cz >= 240) break;
  }
  emitRibbon(pos, norm, col, westRings, true, -2.5);

  // 3. Northeastern Coastal Peninsula across East Kurogane Bay (frames S0/S6 sea horizon!)
  const neRings: ProfilePt[][] = [];
  for (let x = 145; x <= 620; x += step) {
    const cx = Math.min(620, x);
    const frac = (cx - 145) / 475;
    const env = Math.sin(frac * Math.PI);
    const n1 = fbm(cx, 173.7);
    const n2 = ridgeNoise(cx, 191.2);
    const sc = cx <= 146 || cx >= 619 ? 0.14 : 1.0;
    const zShore = -475 - frac * 35 + n1 * 16;
    const peakY = (14 + env * (36 + n2 * 10)) * sc;
    if (!isClearOfAllEdges(route, cx, zShore, 20)) continue;
    neRings.push([
      { x: cx, y: -2.6, z: zShore },
      { x: cx, y: peakY * 0.42, z: zShore - 28 },
      { x: cx, y: peakY * 0.92, z: zShore - 66 },
      { x: cx, y: peakY, z: zShore - 108 },
      { x: cx, y: peakY * 0.48, z: zShore - 165 },
      { x: cx, y: -2.6, z: zShore - 220 },
    ]);
    if (cx >= 620) break;
  }
  emitRibbon(pos, norm, col, neRings, true, -2.6);
}

interface BuildingKeepout {
  cx: number;
  cz: number;
  /** Unit local X axis (cos yaw, -sin yaw). */
  ux: number;
  uz: number;
  /** Unit local Z axis (sin yaw, cos yaw). */
  vx: number;
  vz: number;
  hx: number;
  hz: number;
}

/**
 * Builds ground-level building keepout boxes (`y0 < 1.5`) for every `plan.buildings` lot and every
 * authored Kurogane ground-level building (Paddock, Substation, S5 Resort Villas / Sunset Lounge,
 * Marina Clubhouse, Boathouse, Cape Pavilions, Observatory Plaza, S6 Hotels, Downtown Hero Towers)
 * so sculpted terrain slopes grade smoothly down to flat ground and NEVER poke into a building!
 */
function buildGroundBuildingKeepouts(route: NetworkRoute, plan?: NetworkCityPlan): BuildingKeepout[] {
  const out: BuildingKeepout[] = [];
  const pushAABB = (minX: number, maxX: number, minZ: number, maxZ: number) => {
    out.push({
      cx: (minX + maxX) * 0.5,
      cz: (minZ + maxZ) * 0.5,
      ux: 1, uz: 0, vx: 0, vz: 1,
      hx: (maxX - minX) * 0.5,
      hz: (maxZ - minZ) * 0.5,
    });
  };
  const pushOBB = (cx: number, cz: number, tx: number, tz: number, halfAlong: number, halfAcross: number) => {
    const len = Math.hypot(tx, tz) || 1;
    const vx = tx / len, vz = tz / len;
    const ux = -vz, uz = vx;
    out.push({ cx, cz, ux, uz, vx, vz, hx: halfAcross, hz: halfAlong });
  };

  // 1. All procedural city buildings sitting at ground level
  for (const b of plan?.buildings ?? []) {
    if (b.y0 > 1.5) continue;
    const f = b.footprint;
    pushOBB(f.cx, f.cz, f.ax, f.az, f.hu + 1.5, f.hv + 1.5);
  }

  // 2. Authored ground-level Kurogane buildings & plazas
  pushAABB(-44, -10, -216, -46);   // S0 Paddock, Pit Garages & Grandstand
  pushAABB(-170, -132, -376, -350); // S1 Substation
  pushAABB(-133, -103, -181, -155); // Downtown Hero Tower 1
  pushAABB(-183, -153, -125, -99);  // Downtown Hero Tower 2
  pushAABB(-222, -188, 318, 354);   // Strait Marina Clubhouse
  pushAABB(-168, -106, 396, 458);   // Observatory Spire Plaza
  pushAABB(-248, -104, -36, 12);    // Inner-bay waterfront park promenade & bayside pavilions

  // S5 East Peninsula Resort Villas (Hotel Cape & Sunset Lounge — prevents grass entering buildings!)
  const s5 = route.edgeById('s5BridgeJump');
  if (s5) {
    for (const u of [348, 386]) {
      const f = edgeFrame(s5, u, 0.5, 0.5);
      pushOBB(f.x - f.rx * 28.0, f.z - f.rz * 28.0, f.tx, f.tz, 14.5, 10.5);
    }
    const fBoat = edgeFrame(s5, 360, 0.5, 0.5);
    pushOBB(fBoat.x + fBoat.rx * 25.5, fBoat.z + fBoat.rz * 25.5, fBoat.tx, fBoat.tz, 14.0, 9.0);
    const fPav = edgeFrame(s5, 406, 0.5, 0.5);
    pushOBB(fPav.x + fPav.rx * (fPav.rightOuter + 15.5), fPav.z + fPav.rz * (fPav.rightOuter + 15.5), fPav.tx, fPav.tz, 12.5, 9.5);
  }
  const s5b = route.edgeById('s5bCoastalTurn');
  if (s5b) {
    for (const [u, extraLat] of [[8, 16.5], [38, 15.0], [72, 14.5]] as const) {
      if (u >= s5b.length - 4) continue;
      const f = edgeFrame(s5b, u, 0.5, 0.5);
      pushOBB(f.x + f.rx * (f.rightOuter + extraLat), f.z + f.rz * (f.rightOuter + extraLat), f.tx, f.tz, 12.5, 9.5);
    }
  }
  // S6 Promenade Hotels & Cafés (`u = 32..s6.length-30`)
  const s6 = route.edgeById('s6Promenade');
  if (s6) {
    for (let u = 32; u <= s6.length - 30; u += 32) {
      const f = edgeFrame(s6, u, 0.5, 0.5);
      const cx = f.x - f.rx * (f.leftOuter + 13.8);
      const cz = f.z - f.rz * (f.leftOuter + 13.8);
      pushOBB(cx, cz, f.tx, f.tz, 16.5, 10.5);
    }
  }
  return out;
}

/** Returns signed distance outside the nearest ground-level building footprint (`<= 0` = inside). */
function minDistToBuildings(keepouts: readonly BuildingKeepout[], x: number, z: number): number {
  let minD = Infinity;
  for (let i = 0; i < keepouts.length; i++) {
    const k = keepouts[i];
    const dx = x - k.cx, dz = z - k.cz;
    const lx = Math.abs(dx * k.ux + dz * k.uz) - k.hx;
    const lz = Math.abs(dx * k.vx + dz * k.vz) - k.hz;
    const ox = Math.max(lx, 0);
    const oz = Math.max(lz, 0);
    const d = ox > 0 || oz > 0 ? Math.hypot(ox, oz) : Math.max(lx, lz);
    if (d < minD) minD = d;
  }
  return minD;
}

/** Smoothly grades any terrain height down below `-0.55 m` inside/adjacent to ground-level buildings. */
function clampOutsideBuildings(keepouts: readonly BuildingKeepout[], x: number, y: number, z: number): number {
  const d = minDistToBuildings(keepouts, x, z);
  if (d <= 3.5) return Math.min(y, -0.55);
  if (d < 10.5) {
    const t = (d - 3.5) / 7.0;
    const s = t * t * (3 - 2 * t);
    return -0.55 + (y + 0.55) * s;
  }
  return y;
}

function buildS4HillsideMounds(
  pos: number[],
  norm: number[],
  col: number[],
  route: NetworkRoute,
  keepouts: readonly BuildingKeepout[],
  low: boolean,
): void {
  // Sculpted supporting hillside embankments beneath S0/S1/S2/S3/S4/S5/S6 so every bend interior,
  // under-viaduct valley, village slope, and coastal backing ridge rises from continuous 3D mountain terrain!
  const mounds: readonly { cx: number; cz: number; rx: number; rz: number; h: number; yaw: number; allowUnderViaduct?: boolean }[] = [
    // 1. Forested coastal hills behind S0 Paddock & bridging into downtown foothills
    { cx: -66, cz: -268, rx: 34, rz: 44, h: 9.2, yaw: 0.15 },
    { cx: -78, cz: -135, rx: 28, rz: 60, h: 7.0, yaw: -0.08 },
    { cx: -68, cz: -30, rx: 30, rz: 40, h: 6.4, yaw: 0.22 },
    { cx: -102, cz: -305, rx: 36, rz: 34, h: 8.8, yaw: -0.2 },
    // 1b. Inner-bay coastal park bluffs & rocky headland shoulders framing the downtown bayfront!
    { cx: -268, cz: -26, rx: 32, rz: 24, h: 4.8, yaw: 0.25 },
    { cx: -292, cz: 10, rx: 24, rz: 18, h: 3.6, yaw: -0.18 },
    { cx: -106, cz: -22, rx: 24, rz: 20, h: 4.4, yaw: 0.12 },
    // 2. Under-viaduct forested coastal banks beneath `s1ViaductClimb` & inner curve valley
    { cx: -64, cz: -348, rx: 50, rz: 40, h: 6.8, yaw: 0.35, allowUnderViaduct: true },
    { cx: -124, cz: -395, rx: 54, rz: 38, h: 9.4, yaw: -0.18, allowUnderViaduct: true },
    { cx: -215, cz: -392, rx: 58, rz: 42, h: 11.2, yaw: 0.12, allowUnderViaduct: true },
    { cx: -270, cz: -355, rx: 46, rz: 42, h: 10.4, yaw: -0.14 },
    // 3. Terraced coastal valley slopes below `s2CliffGallery` bay windows & `s3aRidgeClimb`
    { cx: -325, cz: -372, rx: 58, rz: 44, h: 10.6, yaw: -0.22 },
    { cx: -378, cz: -305, rx: 52, rz: 48, h: 11.4, yaw: 0.18 },
    { cx: -435, cz: -342, rx: 56, rz: 46, h: 12.2, yaw: 0.32 },
    { cx: -468, cz: -245, rx: 42, rz: 56, h: 12.4, yaw: -0.12, allowUnderViaduct: true },
    { cx: -458, cz: -145, rx: 44, rz: 60, h: 12.2, yaw: 0.14, allowUnderViaduct: true },
    { cx: -392, cz: -218, rx: 48, rz: 54, h: 10.8, yaw: -0.16 },
    { cx: -305, cz: -215, rx: 46, rz: 52, h: 9.4, yaw: 0.24 },
    { cx: -292, cz: -120, rx: 42, rz: 44, h: 8.6, yaw: -0.14 },
    // West slope between `ridgeLower` (-556) and Ridge Express viaduct (-605)
    { cx: -582, cz: -265, rx: 32, rz: 68, h: 13.8, yaw: 0.05, allowUnderViaduct: true },
    { cx: -584, cz: -125, rx: 32, rz: 72, h: 14.4, yaw: -0.04, allowUnderViaduct: true },
    { cx: -580, cz: 15, rx: 34, rz: 58, h: 14.2, yaw: 0.1, allowUnderViaduct: true },
    // 4. Actual 3D relief INSIDE S4 switchback bends & supporting village terraces!
    { cx: -492, cz: 32, rx: 32, rz: 52, h: 14.2, yaw: -0.18, allowUnderViaduct: true },
    { cx: -502, cz: 114, rx: 24, rz: 26, h: 13.4, yaw: 0.15, allowUnderViaduct: true },
    { cx: -512, cz: 174, rx: 52, rz: 30, h: 16.5, yaw: 0.25 },
    { cx: -575, cz: 145, rx: 42, rz: 44, h: 18.2, yaw: -0.18 },
    { cx: -412, cz: 42, rx: 28, rz: 46, h: 10.6, yaw: -0.25, allowUnderViaduct: true },
    { cx: -394, cz: -56, rx: 24, rz: 22, h: 8.2, yaw: 0.2, allowUnderViaduct: true },
    { cx: -406, cz: -128, rx: 44, rz: 28, h: 13.6, yaw: -0.35 },
    { cx: -332, cz: -118, rx: 42, rz: 34, h: 11.4, yaw: 0.18 },
    // 5. Bridge approach headland (`s5BridgeJump` north abutment) & S6 coastal backing ridge
    //    (kept clear of Sunset Lounge & Hotel Cape villas at (-179, 271) and (-163, 306)!)
    { cx: -332, cz: -18, rx: 30, rz: 26, h: 7.8, yaw: 0.45, allowUnderViaduct: true },
    // Dramatic coastal forested ridge stepping right up behind `s6Promenade` hotels (`x = -62..-125, z = 28..285`)
    { cx: -72, cz: 264, rx: 30, rz: 38, h: 11.8, yaw: 0.12 },
    { cx: -70, cz: 198, rx: 34, rz: 52, h: 14.5, yaw: -0.08 },
    { cx: -68, cz: 115, rx: 34, rz: 52, h: 13.8, yaw: 0.14 },
    { cx: -74, cz: 36, rx: 32, rz: 42, h: 11.2, yaw: -0.15 },
    // Deeper coastal backing tier behind S6 hotels (`x ~ -118`, tucked strictly north of Sunset Lounge)
    { cx: -115, cz: 235, rx: 32, rz: 42, h: 14.2, yaw: 0.08 },
    { cx: -112, cz: 148, rx: 34, rz: 52, h: 16.5, yaw: -0.12 },
  ];

  const segs = low ? 8 : 14;
  for (let m = 0; m < mounds.length; m++) {
    const md = mounds[m];
    if (!md.allowUnderViaduct && !isClearOfAllEdges(route, md.cx, md.cz, 5.0)) continue;
    if (kuroganeWaterClearance(route, md.cx, md.cz) < 4.5) continue;
    if (minDistToBuildings(keepouts, md.cx, md.cz) < 6.0) continue;

    const ca = Math.cos(md.yaw);
    const sa = Math.sin(md.yaw);
    const toWorld = (lx: number, ly: number, lz: number): ProfilePt => {
      const wx = md.cx + lx * ca + lz * sa;
      const wz = md.cz - lx * sa + lz * ca;
      let wy = md.allowUnderViaduct ? clampUnderRoad(route, wx, ly, wz, 2.4) : ly;
      wy = clampOutsideBuildings(keepouts, wx, wy, wz);
      return { x: wx, y: wy, z: wz };
    };

    const baseRing: ProfilePt[] = [];
    const lowRing: ProfilePt[] = [];
    const midRing: ProfilePt[] = [];
    const topRing: ProfilePt[] = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const jitter = 0.78 + kuroganeHash(m * 13 + i, md.cx, 7) * 0.42;
      const ridgeVar = (kuroganeHash(m * 19 + i, md.cz, 23) - 0.5) * 0.24;
      const ux = Math.cos(a) * jitter;
      const uz = Math.sin(a) * jitter;
      let scale = 1.0;
      for (let k = 0; k < 7; k++) {
        const wx = md.cx + (ux * md.rx * scale) * ca + (uz * md.rz * scale) * sa;
        const wz = md.cz - (ux * md.rx * scale) * sa + (uz * md.rz * scale) * ca;
        const mx = (md.cx + wx) * 0.5;
        const mz = (md.cz + wz) * 0.5;
        const roadOk = md.allowUnderViaduct
          ? lowestRoadYAt(route, wx, wz, 2.2) >= 2.2
          : isClearOfAllEdges(route, wx, wz, 3.0);
        const bldgOk = minDistToBuildings(keepouts, wx, wz) > 3.5 && minDistToBuildings(keepouts, mx, mz) > 3.5;
        if (roadOk && bldgOk && kuroganeWaterClearance(route, wx, wz) > 1.5) break;
        scale *= 0.72;
      }
      baseRing.push(toWorld(ux * md.rx * scale, -1.8, uz * md.rz * scale));
      lowRing.push(toWorld(ux * md.rx * scale * 0.76, md.h * (0.34 + ridgeVar), uz * md.rz * scale * 0.76));
      midRing.push(toWorld(ux * md.rx * scale * 0.48, md.h * (0.68 + ridgeVar * 0.8), uz * md.rz * scale * 0.48));
      topRing.push(toWorld(ux * md.rx * scale * 0.20, md.h * (0.94 + ridgeVar * 0.4), uz * md.rz * scale * 0.20));
    }
    const peak = toWorld(0, md.h * 1.06, 0);
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      pushFlatTri(pos, norm, col, baseRing[i], lowRing[j], baseRing[j]);
      pushFlatTri(pos, norm, col, baseRing[i], lowRing[i], lowRing[j]);
      pushFlatTri(pos, norm, col, lowRing[i], midRing[j], lowRing[j]);
      pushFlatTri(pos, norm, col, lowRing[i], midRing[i], midRing[j]);
      pushFlatTri(pos, norm, col, midRing[i], topRing[j], midRing[j]);
      pushFlatTri(pos, norm, col, midRing[i], topRing[i], topRing[j]);
      pushFlatTri(pos, norm, col, topRing[i], peak, topRing[j]);
    }
  }
}

/**
 * Shapes the `ridgeUpper` / `ridgeLower` split interior (`x = -527.5, z = -194..-34`) into a real
 * two-sided coastal mountain ridge landform: exposed weathered basalt rising above on the east
 * (`ridgeUpper`) side, and a damp mossy ravine stepping down to a drainage bed on the west (`ridgeLower`) side!
 */
function buildSplitInteriorRidge(pos: number[], norm: number[], col: number[], route: NetworkRoute, low: boolean): void {
  const step = low ? 18 : 10;
  const rings: ProfilePt[][] = [];
  const z0 = -192;
  const z1 = -36;
  for (let z = z0; z <= z1; z += step) {
    const cz = Math.min(z1, z);
    const frac = (cz - z0) / (z1 - z0);
    const env = Math.sin(frac * Math.PI);
    const n1 = fbm(cz, 71.3);
    const n2 = ridgeNoise(cz, 83.7);
    const hw = 4.5 + env * 13.5;
    const crestY = 12.5 + env * (9.2 + n1 * 2.4 + n2 * 1.8);
    const eastY = 10.5 + env * (7.2 + n2 * 1.8);
    const westY = 6.2 + env * (4.4 + n1 * 1.5);

    const pt = (dx: number, y: number): ProfilePt => {
      const wx = -527.5 + dx;
      const safeY = clampUnderRoad(route, wx, y, cz, 2.0);
      return { x: wx, y: safeY, z: cz };
    };
    rings.push([
      pt(-hw, -1.8),
      pt(-hw * 0.72, westY),
      pt(-hw * 0.22, crestY * 0.90),
      pt(hw * 0.16, crestY),
      pt(hw * 0.68, eastY),
      pt(hw, -1.8),
    ]);
    if (cz >= z1) break;
  }
  emitRibbon(pos, norm, col, rings, false, -1.8);
}

/**
 * Weathered coastal rock shelves & broken shoreline benches joining the sea to sloping land along
 * S0 Causeway north headland, S1 Viaduct Climb shore, S5 Bridge abutments & S5b/Marina bay edge!
 */
function buildCoastalRockShelves(
  pos: number[],
  norm: number[],
  col: number[],
  route: NetworkRoute,
  keepouts: readonly BuildingKeepout[],
  low: boolean,
): void {
  const shelves: readonly { cx: number; cz: number; rx: number; rz: number; h: number; yaw: number }[] = [
    // S0 -> S1 coastal headland shore shelves transitioning sea to mountain
    { cx: 36, cz: -348, rx: 24, rz: 20, h: 3.8, yaw: 0.45 },
    { cx: 68, cz: -386, rx: 30, rz: 22, h: 5.4, yaw: 0.62 },
    { cx: 112, cz: -424, rx: 36, rz: 24, h: 7.2, yaw: 0.55 },
    { cx: 158, cz: -452, rx: 32, rz: 22, h: 6.4, yaw: 0.48 },
    // S5 Bridge North & South rocky headland abutments anchoring the bridge into coastal cliffs
    { cx: -358, cz: 32, rx: 22, rz: 20, h: 5.8, yaw: -0.35 },
    { cx: -268, cz: 205, rx: 24, rz: 20, h: 4.4, yaw: 0.25 },
    { cx: -214, cz: 238, rx: 20, rz: 24, h: 3.2, yaw: -0.15 },
    // Marina & Observatory Cape broken rock shelf pockets transitioning into the water
    { cx: -222, cz: 364, rx: 22, rz: 18, h: 3.0, yaw: 0.32 },
    { cx: -186, cz: 418, rx: 20, rz: 20, h: 3.8, yaw: -0.4 },
    { cx: -104, cz: 416, rx: 20, rz: 18, h: 3.4, yaw: 0.22 },
  ];
  const segs = low ? 7 : 12;
  for (let s = 0; s < shelves.length; s++) {
    const sh = shelves[s];
    if (!isClearOfAllEdges(route, sh.cx, sh.cz, 5.5)) continue;
    const ca = Math.cos(sh.yaw), sa = Math.sin(sh.yaw);
    const toW = (lx: number, ly: number, lz: number): ProfilePt => {
      const wx = sh.cx + lx * ca + lz * sa;
      const wz = sh.cz - lx * sa + lz * ca;
      return { x: wx, y: clampOutsideBuildings(keepouts, wx, ly, wz), z: wz };
    };
    const r0: ProfilePt[] = [], r1: ProfilePt[] = [], r2: ProfilePt[] = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const jit = 0.74 + kuroganeHash(s * 19 + i, sh.cx, 17) * 0.48;
      let sc = 1.0;
      for (let k = 0; k < 4; k++) {
        const w = toW(Math.cos(a) * sh.rx * jit * sc, 0, Math.sin(a) * sh.rz * jit * sc);
        if (isClearOfAllEdges(route, w.x, w.z, 3.0)) break;
        sc *= 0.72;
      }
      const ux = Math.cos(a) * sh.rx * jit * sc;
      const uz = Math.sin(a) * sh.rz * jit * sc;
      r0.push(toW(ux, -2.4, uz));
      r1.push(toW(ux * 0.72, sh.h * (0.48 + (jit - 0.74) * 0.35), uz * 0.72));
      r2.push(toW(ux * 0.34, sh.h * (0.96 + (jit - 0.74) * 0.25), uz * 0.34));
    }
    const top = toW(0, sh.h * 1.12, 0);
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      pushFlatTri(pos, norm, col, r0[i], r1[j], r0[j]);
      pushFlatTri(pos, norm, col, r0[i], r1[i], r1[j]);
      pushFlatTri(pos, norm, col, r1[i], r2[j], r1[j]);
      pushFlatTri(pos, norm, col, r1[i], r2[i], r2[j]);
      pushFlatTri(pos, norm, col, r2[i], top, r2[j]);
    }
  }
}

/** Builds a fast 2D spatial grid triangle sampler (`O(1)` per query) over emitted terrain triangles. */
function buildTerrainSurfaceSampler(pos: readonly number[], norm: readonly number[]): KuroganeTerrainSurface {
  const cellSize = 24;
  const invCell = 1 / cellSize;
  const buckets = new Map<number, number[]>();
  const key = (cx: number, cz: number) => (cx + 16384) * 32768 + (cz + 16384);
  const triCount = Math.floor(pos.length / 9);

  for (let t = 0; t < triCount; t++) {
    const o = t * 9;
    // Skip downward/vertical-backfacing triangles for top-surface height queries
    if (norm[o + 1] <= 0.05) continue;
    const ax = pos[o], az = pos[o + 2];
    const bx = pos[o + 3], bz = pos[o + 5];
    const cx = pos[o + 6], cz = pos[o + 8];
    const minCx = Math.floor(Math.min(ax, bx, cx) * invCell);
    const maxCx = Math.floor(Math.max(ax, bx, cx) * invCell);
    const minCz = Math.floor(Math.min(az, bz, cz) * invCell);
    const maxCz = Math.floor(Math.max(az, bz, cz) * invCell);
    for (let ix = minCx; ix <= maxCx; ix++) {
      for (let iz = minCz; iz <= maxCz; iz++) {
        const k = key(ix, iz);
        let list = buckets.get(k);
        if (!list) buckets.set(k, (list = []));
        list.push(t);
      }
    }
  }

  return {
    sample(x: number, z: number): TerrainSample {
      const list = buckets.get(key(Math.floor(x * invCell), Math.floor(z * invCell)));
      if (!list) return { y: -0.15, ny: 1.0, onTerrain: false };
      let bestY = -Infinity;
      let bestNy = 1.0;
      for (let i = 0; i < list.length; i++) {
        const o = list[i] * 9;
        const ax = pos[o], ay = pos[o + 1], az = pos[o + 2];
        const bx = pos[o + 3], by = pos[o + 4], bz = pos[o + 5];
        const cx = pos[o + 6], cy = pos[o + 7], cz = pos[o + 8];
        const v0x = cx - ax, v0z = cz - az;
        const v1x = bx - ax, v1z = bz - az;
        const v2x = x - ax, v2z = z - az;
        const det = v0x * v1z - v0z * v1x;
        if (Math.abs(det) < 1e-6) continue;
        const invDet = 1 / det;
        const u = (v2x * v1z - v2z * v1x) * invDet;
        const v = (v0x * v2z - v0z * v2x) * invDet;
        if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001) {
          const y = ay + u * (cy - ay) + v * (by - ay);
          if (y > bestY) {
            bestY = y;
            bestNy = norm[o + 1];
          }
        }
      }
      if (bestY === -Infinity) return { y: -0.15, ny: 1.0, onTerrain: false };
      return { y: bestY, ny: bestNy, onTerrain: true };
    },
  };
}

/**
 * Emits Kurogane Ridge's continuous sculpted volcanic mountain ranges, supporting S4/S6 hillside
 * landforms, and outer horizon bowl as one batched, flat-shaded mesh (`kurogane-terrain`),
 * returning a build-time spatial elevation sampler for grounding instanced forest & craft.
 */
export function emitKuroganeTerrain(
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
  plan?: NetworkCityPlan,
): KuroganeTerrainSurface {
  const pos: number[] = [];
  const norm: number[] = [];
  const col: number[] = [];
  const keepouts = buildGroundBuildingKeepouts(route, plan);

  buildMainEscarpment(pos, norm, col, route, low);
  buildWestRidgeSpine(pos, norm, col, route, low);
  buildOuterHorizonBowl(pos, norm, col, route, low);
  buildS4HillsideMounds(pos, norm, col, route, keepouts, low);
  buildSplitInteriorRidge(pos, norm, col, route, low);
  buildCoastalRockShelves(pos, norm, col, route, keepouts, low);

  const surface = buildTerrainSurfaceSampler(pos, norm);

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
  return surface;
}
