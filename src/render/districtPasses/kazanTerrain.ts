// Sculpted terraced dark-basalt open-pit quarry amphitheatre, quarry rim cliff massifs,
// blast-furnace tunnel overburden mantle, glowing Slag Canal, and East Harbour water
// for Course 8 ("Kazan Steelworks & Quarry", `c8-kazan-steelworks`). Pure Three.js BufferGeometry (Node-safe).
import * as THREE from 'three';
import type { NetworkRoute } from '../../track/NetworkRoute';
import type { XZ } from '../../track/route';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import { createWaterNormalTexture } from '../infrastructure';
import { RENDER } from '../renderConfig';
import {
  KAZAN_HARBOUR_WATER_POLY,
  KAZAN_SLAG_CANAL_POLY,
  kazanHash,
} from './kazanCommon';

interface Pt {
  x: number;
  y: number;
  z: number;
}

const C_SHADOW = new THREE.Color(0x262d3e);
const C_BASALT = new THREE.Color(0x384156);
const C_FACE = new THREE.Color(0x525c72);
const C_CAP = new THREE.Color(0x6e7890);
const C_ORE = new THREE.Color(0x6e4e40);
const C_TMP = new THREE.Color();
const V_AB = new THREE.Vector3();
const V_AC = new THREE.Vector3();
const V_N = new THREE.Vector3();

function pushFlatTri(pos: number[], norm: number[], col: number[], a: Pt, b: Pt, c: Pt): void {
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
  const n = kazanHash(Math.round(cx * 0.12), Math.round(cz * 0.12), Math.round(avgY * 0.32));

  if (ny > 0.72) {
    // Stepped horizontal quarry bench ledges catch dusk sky + subtle iron-ore ochre streaks
    C_TMP.copy(C_FACE).lerp(n > 0.68 ? C_ORE : C_CAP, 0.25 + n * 0.42);
  } else if (ny > 0.28) {
    C_TMP.copy(C_BASALT).lerp(C_FACE, 0.28 + n * 0.45);
  } else {
    C_TMP.copy(C_SHADOW).lerp(C_BASALT, 0.28 + n * 0.48);
  }
  const strata = 0.90 + 0.16 * Math.sin(avgY * 0.42 + cx * 0.02 + cz * 0.02);
  const pitDepthTint = avgY < -1.0 ? 0.80 + 0.20 * Math.max(0, (avgY + 9.0) / 8.0) : 1.0;
  C_TMP.multiplyScalar(strata * pitDepthTint);

  pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  norm.push(V_N.x, V_N.y, V_N.z, V_N.x, V_N.y, V_N.z, V_N.x, V_N.y, V_N.z);
  col.push(C_TMP.r, C_TMP.g, C_TMP.b, C_TMP.r, C_TMP.g, C_TMP.b, C_TMP.r, C_TMP.g, C_TMP.b);
}

function emitRibbon(
  pos: number[],
  norm: number[],
  col: number[],
  rings: Pt[][],
  flipWinding = true,
  capEnds = true,
  capBaseY = -3.0,
): void {
  if (rings.length < 2) return;
  const cols = rings[0].length;
  for (let r = 0; r < rings.length - 1; r++) {
    const r0 = rings[r];
    const r1 = rings[r + 1];
    for (let c = 0; c < cols - 1; c++) {
      const p00 = r0[c], p01 = r0[c + 1], p10 = r1[c], p11 = r1[c + 1];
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
  if (!capEnds) return;
  const closeCap = (ring: Pt[], reverse: boolean) => {
    const hub: Pt = {
      x: (ring[0].x + ring[ring.length - 1].x) * 0.5,
      y: capBaseY,
      z: (ring[0].z + ring[ring.length - 1].z) * 0.5,
    };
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
    Math.sin(t * 0.044 + salt) * 0.55 +
    Math.sin(t * 0.11 + salt * 2.1) * 0.30 +
    Math.sin(t * 0.22 + salt * 3.7) * 0.15
  );
}

/** Builds a sculpted stepped volcanic basalt cliff massif sweeping outward along normal `(nx, nz)`. */
function buildQuarryMassif(
  pos: number[],
  norm: number[],
  col: number[],
  spine: readonly (readonly [number, number, number])[],
  outSign: 1 | -1,
  baseY: number,
  depth: number,
  salt: number,
): void {
  const rings: Pt[][] = [];
  for (let i = 0; i < spine.length; i++) {
    const [x, z, peak] = spine[i];
    const prev = spine[Math.max(0, i - 1)];
    const next = spine[Math.min(spine.length - 1, i + 1)];
    let tx = next[0] - prev[0];
    let tz = next[1] - prev[1];
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    const nx = -tz * outSign;
    const nz = tx * outSign;

    const isEnd = i === 0 || i === spine.length - 1;
    const sc = isEnd ? 0.18 : 1.0;
    const n1 = fbm(i * 34, salt);
    const n2 = fbm(i * 34, salt + 4.1);
    const h = peak * sc * (0.92 + n1 * 0.14);
    const pt = (d: number, y: number): Pt => ({ x: x + nx * d, y, z: z + nz * d });

    // Stepped open-pit quarry bench silhouette (horizontal terraces + sharp blasted basalt rises)
    rings.push([
      pt(0, baseY),
      pt(depth * 0.06, baseY + h * 0.34),
      pt(depth * 0.18 + n2 * 2.0, baseY + h * 0.36),
      pt(depth * 0.24, baseY + h * 0.70),
      pt(depth * 0.38 + n1 * 3.0, baseY + h * 0.72),
      pt(depth * 0.50 + n2 * 4.0, baseY + h),
      pt(depth * 0.78 + n1 * 4.0, baseY + h * 0.48),
      pt(depth, baseY),
    ]);
  }
  emitRibbon(pos, norm, col, rings, outSign > 0, true, baseY);
}

/**
 * Builds the excavated open-pit basalt quarry amphitheatre wrapping `groundCutouts[0]`:
 * - Flat dark basalt quarry floor at `y = -8.45 m` (safely below `-8.0 m` road deck, zero z-fighting)
 * - Stepped outer basalt bench skirt sealing the `y = -0.15 m` ground cutout rim smoothly down to `-8.45 m`
 *   with zero road-envelope encroachment!
 */
function buildOpenPitQuarryBowl(pos: number[], norm: number[], col: number[], route: NetworkRoute): void {
  const poly = route.definition.groundCutouts?.[0];
  if (!poly || poly.length < 3) return;

  // Compute centroid for outward-expanded pit floor & north-chord normal check
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < poly.length; i++) {
    cx += poly[i][0];
    cz += poly[i][1];
  }
  cx /= poly.length;
  cz /= poly.length;

  // 1. Flat quarry pit floor at y = -8.45 m (generously expanded outward by 48 m to seal beneath all benches)
  const floorY = -8.45;
  const expanded: XZ[] = [];
  for (let i = 0; i < poly.length; i++) {
    const [x, z] = poly[i];
    const dx = x - cx;
    const dz = z - cz;
    const d = Math.hypot(dx, dz) || 1;
    expanded.push([x + (dx / d) * 48, z + (dz / d) * 48]);
  }
  const shape = new THREE.Shape(expanded.map(([x, z]) => new THREE.Vector2(x, -z)));
  const floorGeo = new THREE.ShapeGeometry(shape);
  const fp = floorGeo.attributes.position;
  const fi = floorGeo.index;
  if (fi) {
    for (let k = 0; k < fi.count; k += 3) {
      const a = fi.getX(k), b = fi.getX(k + 1), c = fi.getX(k + 2);
      const pa: Pt = { x: fp.getX(a), y: floorY, z: -fp.getY(a) };
      const pb: Pt = { x: fp.getX(b), y: floorY, z: -fp.getY(b) };
      const pc: Pt = { x: fp.getX(c), y: floorY, z: -fp.getY(c) };
      // Ensure upward normal (+Y)
      V_AB.set(pb.x - pa.x, 0, pb.z - pa.z);
      V_AC.set(pc.x - pa.x, 0, pc.z - pa.z);
      V_N.crossVectors(V_AB, V_AC);
      if (V_N.y >= 0) pushFlatTri(pos, norm, col, pa, pb, pc);
      else pushFlatTri(pos, norm, col, pa, pc, pb);
    }
  }
  floorGeo.dispose();

  // 2. Stepped basalt quarry pit wall ringing the exact cutout rim (outward from poly -> never enters road!)
  // Remember: S4 enters at poly[0]..poly[1] and S6 exits at poly[n-2]..poly[n-1], so we keep the
  // vertical drop tightly tucked at the rim edge (y = -8.45 -> -0.18 m) and build higher outer benches
  // strictly outside the outer U-turn rim (skipping the S4/S6 road mouth chord!).
  const rings: Pt[][] = [];
  for (let i = 1; i <= poly.length - 2; i++) {
    const [x, z] = poly[i];
    const prev = poly[Math.max(1, i - 1)];
    const next = poly[Math.min(poly.length - 2, i + 1)];
    let tx = next[0] - prev[0];
    let tz = next[1] - prev[1];
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    // Outward normal along the right-hand perimeter of S4 -> S5 -> S6 always points AWAY from the road & pit interior.
    const nx = -tz;
    const nz = tx;
    const edgeDist = Math.min(i - 1, poly.length - 2 - i);
    const rimRise = Math.min(1.0, edgeDist / 4);
    const n1 = fbm(i * 18, 7.3);
    const benchH = rimRise * (9.5 + n1 * 2.5);
    const pt = (d: number, y: number): Pt => ({ x: x + nx * d, y, z: z + nz * d });

    rings.push([
      pt(0.0, floorY),
      pt(0.8, -5.6),
      pt(2.6, -5.4),
      pt(3.2, -2.7),
      pt(5.4, -2.5),
      pt(6.2, -0.14),
      pt(12.0, -0.14 + benchH * 0.55),
      pt(22.0, -0.14 + benchH),
      pt(36.0, -0.4),
    ]);
  }
  // Outward normal is (-tz, tx), so flipWinding = true orients faces INWARD toward the pit & UPWARD on horizontal benches.
  emitRibbon(pos, norm, col, rings, true, false, floorY);

  // 3. Seal the north quarry cutout chord (poly[n-1] -> poly[0]) from y = -8.45 m up to y = -0.14 m
  //    so zero horizon sky ever peeks through the vertical cutout rim!
  const [xA, zA] = poly[poly.length - 1];
  const [xB, zB] = poly[0];
  const chordLen = Math.hypot(xB - xA, zB - zA) || 1;
  const cSteps = Math.max(4, Math.ceil(chordLen / 22));
  const cTx = (xB - xA) / chordLen;
  const cTz = (zB - zA) / chordLen;
  // Outward normal away from pit centroid (cx, cz)
  let cNx = -cTz;
  let cNz = cTx;
  let northFlipped = false;
  if (((xA + xB) * 0.5 - cx) * cNx + ((zA + zB) * 0.5 - cz) * cNz < 0) {
    cNx = -cNx;
    cNz = -cNz;
    northFlipped = true;
  }
  const northRings: Pt[][] = [];
  for (let k = 0; k <= cSteps; k++) {
    const f = k / cSteps;
    const bx = xA + (xB - xA) * f;
    const bz = zA + (zB - zA) * f;
    const pt = (d: number, y: number): Pt => ({ x: bx + cNx * d, y, z: bz + cNz * d });
    northRings.push([
      pt(0.0, floorY),
      pt(1.2, -5.6),
      pt(2.8, -2.6),
      pt(4.5, -0.14),
      pt(12.0, -0.22),
    ]);
  }
  emitRibbon(pos, norm, col, northRings, !northFlipped, false, floorY);
}

/** Sculpted rock-cut furnace hillside overburden mantle capping `slagTunnel` (`y >= f.y + 10.4 m`). */
function buildSlagTunnelMantle(pos: number[], norm: number[], col: number[], route: NetworkRoute, low: boolean): void {
  const tun = route.edgeById('slagTunnel');
  if (!tun) return;
  const tDef = tun.definition.tunnels?.[0];
  const u0 = (tDef?.startU ?? 107) + 6;
  const u1 = (tDef?.endU ?? 297) - 6;
  const step = low ? 22 : 14;
  const rings: Pt[][] = [];
  let capY = 22.0;

  for (let u = u0; u <= u1; u += step) {
    const cu = Math.min(u1, u);
    const f = edgeFrame(tun, cu, 0.56, 0.56);
    const tEnd = Math.min(1, Math.min(cu - u0, u1 - cu) / 24);
    const n1 = fbm(cu, 15.2);
    const n2 = fbm(cu, 22.8);
    const roofY = f.y + 10.5;
    capY = roofY;
    const pt = (lat: number, y: number): Pt => ({ x: f.x + f.rx * lat, y, z: f.z + f.rz * lat });
    // Right (+lat) = NW outer volcanic ridge; Left (-lat) = clean flank toward Slag Canal
    rings.push([
      pt(-f.leftOuter - 2.6, roofY),
      pt(0.0, roofY + 2.0 + tEnd * (7.2 + n1 * 2.2)),
      pt(f.rightOuter + 14.0, roofY + 5.8 + tEnd * (18.5 + n2 * 4.0)),
      pt(f.rightOuter + 42.0, roofY + 10.5 + tEnd * (28.0 + n1 * 5.2)),
      pt(f.rightOuter + 84.0, roofY + 2.5 + tEnd * 9.0),
      pt(f.rightOuter + 125.0, -2.0),
    ]);
    if (cu >= u1) break;
  }
  emitRibbon(pos, norm, col, rings, true, true, capY);
}

/** Emits Custom Mesh #2 (`kazan-terrain`): terraced open-pit quarry, rim cliffs & furnace ridge. */
export function emitKazanTerrain(batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const pos: number[] = [];
  const norm: number[] = [];
  const col: number[] = [];

  // 1. Excavated Open-Pit Basalt Quarry Amphitheatre around S4/S5/S6 (`y = -8.45 .. +10 m`)
  buildOpenPitQuarryBowl(pos, norm, col, route);

  // 2. Sculpted NW Blast-Furnace Tunnel overburden mantle above `slagTunnel`
  buildSlagTunnelMantle(pos, norm, col, route, low);

  // 3. East Quarry Rim Massif rising dramatically behind S1 Quarry Rim Climb & S2a Crusher Switchback
  //    outSign = 1 sweeps outward away from the road & Ore Crusher House (368, 12, -530), facing the stepped cliff inward.
  buildQuarryMassif(
    pos, norm, col,
    [
      [115, -280, 36],
      [225, -365, 48],
      [355, -455, 58],
      [442, -520, 68],
      [425, -610, 64],
      [295, -632, 58],
      [175, -588, 52],
      [70, -508, 40],
    ],
    1,
    -2.0,
    130,
    3.1,
  );

  // 4. West Volcanic Quarry Escarpment framing J2_FURNACE_REJOIN & S4 Open-Pit Quarry Plunge
  buildQuarryMassif(
    pos, norm, col,
    [
      [-435, -140, 44],
      [-482, 10, 52],
      [-495, 175, 58],
      [-482, 355, 54],
      [-455, 535, 48],
      [-310, 585, 42],
      [-155, 560, 34],
    ],
    1,
    -3.0,
    125,
    11.4,
  );

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));

  const terrainUniforms = { uNightGlow: { value: RENDER.nightGlow } };
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.91,
    metalness: 0.04,
  });
  mat.customProgramCacheKey = () => 'kazan-terrain-v1';
  mat.onBeforeCompile = shader => {
    shader.uniforms.uNightGlow = terrainUniforms.uNightGlow;
    shader.vertexShader =
      'varying vec3 vKazanTNorm;\nvarying vec3 vKazanTPos;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vKazanTNorm = normalize(mat3(modelMatrix) * objectNormal);
        vKazanTPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader =
      'uniform float uNightGlow;\nvarying vec3 vKazanTNorm;\nvarying vec3 vKazanTPos;\n' +
      shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        {
          float ng = clamp(uNightGlow, 0.0, 1.0);
          if (ng > 0.001) {
            vec3 wn = normalize(vKazanTNorm);
            float up = clamp(wn.y * 0.5 + 0.5, 0.0, 1.0);
            float duskKey = pow(max(0.0, dot(wn, normalize(vec3(-0.32, 0.54, 0.78)))), 1.35);
            vec3 twilight = mix(vec3(0.11, 0.12, 0.21), vec3(0.28, 0.26, 0.42), up);
            float furnaceGlow = exp(-max(0.0, vKazanTPos.y + 8.0) * 0.04);
            vec3 moltenBounce = vec3(0.28, 0.13, 0.055) * furnaceGlow * (1.0 - abs(wn.y) * 0.35);
            reflectedLight.indirectDiffuse += diffuseColor.rgb * (twilight * (0.48 + 0.85 * duskKey) + moltenBounce) * (0.28 + 0.72 * ng);
          }
        }`,
      );
  };

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'kazan-terrain';
  mesh.userData.disposeMaterial = true;
  mesh.userData.noShadowCast = true;
  mesh.receiveShadow = true;
  mesh.onBeforeRender = () => {
    terrainUniforms.uNightGlow.value = RENDER.nightGlow;
  };
  batches.customMeshes.push(mesh);
}

/** Triangulates one flat horizontal polygon at elevation `y` into `pos` / `uv` / `col` / `idx`. */
function appendFlatSurface(
  pos: number[],
  uv: number[],
  col: number[],
  idx: number[],
  poly: readonly XZ[],
  y: number,
  color: THREE.Color,
  uvScale: number,
): void {
  const shape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
  const sg = new THREE.ShapeGeometry(shape);
  const p = sg.attributes.position;
  const gi = sg.index;
  const base = pos.length / 3;
  for (let i = 0; i < p.count; i++) {
    const wx = p.getX(i);
    const wz = -p.getY(i);
    pos.push(wx, y, wz);
    uv.push(wx * uvScale, wz * uvScale);
    col.push(color.r, color.g, color.b);
  }
  if (gi) {
    for (let k = 0; k < gi.count; k += 3) {
      const a = gi.getX(k), b = gi.getX(k + 1), c = gi.getX(k + 2);
      const ax = p.getX(a), az = -p.getY(a);
      const bx = p.getX(b), bz = -p.getY(b);
      const cx = p.getX(c), cz = -p.getY(c);
      const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      if (ny >= 0) idx.push(base + a, base + b, base + c);
      else idx.push(base + a, base + c, base + b);
    }
  }
  sg.dispose();
}

/**
 * Emits Custom Mesh #3 (`kazan-slag-water`):
 * - Glowing molten-amber Slag Canal passing directly beneath `conveyorJump` (`y = +0.4 m`)
 * - Reflective coastal Harbour Basin water (`y = -1.6 m`) framing the distant Ore Pier & Cranes.
 */
export function emitKazanSlagAndWater(batches: CityBatches): void {
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];

  appendFlatSurface(pos, uv, col, idx, KAZAN_SLAG_CANAL_POLY, 0.4, new THREE.Color(0xff6b1c), 0.035);
  appendFlatSurface(pos, uv, col, idx, KAZAN_HARBOUR_WATER_POLY, -1.6, new THREE.Color(0x132b42), 0.014);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const normalMap = createWaterNormalTexture();
  const waterUniforms = { uNightGlow: { value: RENDER.nightGlow } };
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.14,
    metalness: 0.58,
    normalMap,
    normalScale: new THREE.Vector2(0.32, 0.32),
  });
  mat.addEventListener('dispose', () => normalMap.dispose());
  mat.customProgramCacheKey = () => 'kazan-slag-water-v1';
  mat.onBeforeCompile = shader => {
    shader.uniforms.uNightGlow = waterUniforms.uNightGlow;
    shader.vertexShader =
      'varying vec3 vSlagPos;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvSlagPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      );
    shader.fragmentShader =
      'uniform float uNightGlow;\nvarying vec3 vSlagPos;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          // Molten Slag Canal sits at y > -0.2 m; Harbour Basin sits at y = -1.6 m.
          float isSlag = smoothstep(-0.5, 0.1, vSlagPos.y);
          float vein = 0.5 + 0.5 * sin(vSlagPos.x * 0.22 + vSlagPos.z * 0.18) * cos(vSlagPos.x * 0.13 - vSlagPos.z * 0.27);
          vec3 slagGlow = mix(vec3(0.85, 0.22, 0.04), vec3(1.9, 0.78, 0.18), vein);
          totalEmissiveRadiance += slagGlow * isSlag * (0.65 + 0.65 * clamp(uNightGlow, 0.0, 1.0));
        }`,
      );
  };

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'kazan-slag-water';
  mesh.userData.disposeMaterial = true;
  mesh.userData.noShadowCast = true;
  mesh.receiveShadow = true;
  mesh.onBeforeRender = () => {
    waterUniforms.uNightGlow.value = RENDER.nightGlow;
  };
  batches.customMeshes.push(mesh);
}
