// Sculpted terraced dark-basalt open-pit quarry amphitheatre, quarry rim cliff massifs,
// blast-furnace tunnel overburden mantle, glowing Slag Canal, and East Harbour water
// for Course 8 ("Kazan Steelworks & Quarry", `c8-kazan-steelworks`). Pure Three.js BufferGeometry (Node-safe).
import * as THREE from 'three';
import type { NetworkRoute } from '../../track/NetworkRoute';
import type { XZ } from '../../track/route';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import { createWaterMaterial } from '../waterShader';
import { RENDER } from '../renderConfig';
import { terrainSurfaceColorChunk, URR_NORMAL_BUMP_CHUNK, URR_SURFACE_GLSL_COMMON } from '../surfaceShader';
import {
  isClearOfAllEdges,
  KAZAN_HARBOUR_WATER_POLY,
  KAZAN_PALETTE as P,
  KAZAN_SLAG_CANAL_POLY,
  kazanHash,
} from './kazanCommon';
import {
  collectRouteExclusions,
  GroundMeshBuilder,
  pointInPolygon2D,
} from '../groundContinuityPlan';

interface Pt {
  x: number;
  y: number;
  z: number;
}

const C_SHADOW = new THREE.Color(0x282d3c);
const C_BASALT = new THREE.Color(0x3f475b);
const C_FACE = new THREE.Color(0x5f687c);
const C_CAP = new THREE.Color(0x82848c);
const C_ORE = new THREE.Color(0x945238);
const C_OCHRE = new THREE.Color(0xa86c40);
const C_SANDSTONE = new THREE.Color(0x7c6b58);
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
  // Pronounced stratified iron-ore & sandstone geological bands across quarry benches
  const band = 0.5 + 0.5 * Math.sin(avgY * 0.72 + cx * 0.015 - cz * 0.012);
  const oreVein = Math.max(0, Math.sin(avgY * 0.38 + n * 2.1));

  if (ny > 0.72) {
    // Stepped horizontal quarry bench ledges catch dusk light with warm iron-ore ochre & sandstone dust
    C_TMP.copy(C_FACE).lerp(band > 0.58 ? C_OCHRE : C_CAP, 0.32 + n * 0.36);
    if (oreVein > 0.55) C_TMP.lerp(C_ORE, 0.34);
  } else if (ny > 0.28) {
    // Sloped quarry cut faces alternate dark ironstone basalt with exposed rust-red hematite strata
    C_TMP.copy(C_BASALT).lerp(band > 0.52 ? C_ORE : C_SANDSTONE, 0.28 + band * 0.34);
  } else {
    C_TMP.copy(C_SHADOW).lerp(band > 0.62 ? C_ORE : C_BASALT, 0.28 + n * 0.40);
  }
  const strata = 0.86 + 0.22 * Math.sin(avgY * 0.52 + cx * 0.02 + cz * 0.02);
  const pitDepthTint = avgY < -1.0 ? 0.86 + 0.14 * Math.max(0, (avgY + 9.0) / 8.0) : 1.0;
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

// Anchor angular scree to the actual triangle surface, including sloping benches.
function addTalus(pos:number[],norm:number[],col:number[],route:NetworkRoute,low:boolean) {
  const count=pos.length;
  const clearances=route.compiledEdges.flatMap(e=>Array.from({length:Math.ceil(e.length/6)+1},(_,i)=>{
    const f=edgeFrame(e,Math.min(i*6,e.length),0,0);
    return {x:f.x,z:f.z,r:Math.max(f.leftOuter,f.rightOuter)+9};
  }));
  for (let i=0;i<count;i+=9) {
    if (pos[i+1]<-7 || norm[i+1]<0.08) continue;
    const span=Math.hypot(pos[i]-pos[i+3],pos[i+2]-pos[i+5]);
    const n=Math.min(low ? 4 : 10,Math.ceil(span/9));
    for (let j=0;j<n;j++) {
      const u=kazanHash(i,j,3), v=(1-u)*kazanHash(i,j,9);
      const at=(k:number)=>pos[i+k]*u+pos[i+k+3]*v+pos[i+k+6]*(1-u-v);
      const x=at(0),y=at(1),z=at(2);
      if (Math.abs(x)>570 || Math.abs(z)>650 || clearances.some(c=>(c.x-x)**2+(c.z-z)**2<c.r*c.r)) continue;
      const r=0.7+4.1*kazanHash(i,j,41);
      const top={x:x+r*0.25,y:y+r*1.14,z};
      const ring=Array.from({length:6},(_,k)=>{
        const a=k*Math.PI/3;
        return {x:x+r*Math.cos(a),y:y-r*0.25+r*kazanHash(i,j,k)*0.7,z:z+r*Math.sin(a)};
      });
      const root={x,y:y-r*1.6,z};
      for (let k=0;k<6;k++) {
        const a=ring[k],b=ring[(k+1)%6];
        pushFlatTri(pos,norm,col,top,b,a);
        pushFlatTri(pos,norm,col,root,a,b);
      }
    }
  }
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

/** Sculpted rock-cut furnace hillside overburden mantle capping `slagTunnel` cleanly down to both portal edges. */
function buildSlagTunnelMantle(pos: number[], norm: number[], col: number[], route: NetworkRoute, low: boolean): void {
  const tun = route.edgeById('slagTunnel');
  if (!tun) return;
  const tDef = tun.definition.tunnels?.[0];
  const u0 = (tDef?.startU ?? 107) + 1;
  const u1 = (tDef?.endU ?? 297) - 1;
  const step = low ? 20 : 12;
  const rings: Pt[][] = [];
  let capY = 22.0;

  for (let u = u0; u <= u1; u += step) {
    const cu = Math.min(u1, u);
    const f = edgeFrame(tun, cu, 0.56, 0.56);
    const tEnd = Math.min(1, Math.min(cu - u0, u1 - cu) / 22);
    const n1 = fbm(cu, 15.2);
    const n2 = fbm(cu, 22.8);
    const roofY = f.y + 10.35;
    capY = roofY;
    const pt = (lat: number, y: number): Pt => ({ x: f.x + f.rx * lat, y, z: f.z + f.rz * lat });
    // Right (+lat) = NW outer volcanic ridge; Left (-lat) = sloped rock cheek descending cleanly outside tunnel collar
    rings.push([
      pt(-f.leftOuter - 12.5, Math.max(-0.4, f.y - 6.5)),
      pt(-f.leftOuter - 3.6, roofY - 1.2),
      pt(0.0, roofY + 1.4 + tEnd * (7.2 + n1 * 2.2)),
      pt(f.rightOuter + 14.0, roofY + 5.2 + tEnd * (18.5 + n2 * 4.0)),
      pt(f.rightOuter + 42.0, roofY + 10.0 + tEnd * (28.0 + n1 * 5.2)),
      pt(f.rightOuter + 84.0, roofY + 2.5 + tEnd * 9.0),
      pt(f.rightOuter + 125.0, -2.0),
    ]);
    if (cu >= u1) break;
  }
  emitRibbon(pos, norm, col, rings, true, true, capY);
}

/**
 * Emits 3D ore & aggregate stockpiles below conveyors, cooled slag canal perimeter crust ridges,
 * split-island spoil terraces, and stepped quarry pit spoil heaps (emitted BEFORE blockingEnd so
 * random district buildings never spawn inside stockpiles!).
 */
function buildIndustrialStockpilesAndPitRelief(
  pos: number[],
  norm: number[],
  col: number[],
  route: NetworkRoute,
  low: boolean,
): void {
  const exclusions = collectRouteExclusions(route, [KAZAN_SLAG_CANAL_POLY, KAZAN_HARBOUR_WATER_POLY]);
  const b = new GroundMeshBuilder(exclusions);

  // 1. 3D Ore & Dark Aggregate Stockpiles inside retaining bays below conveyors & `s2aCrusherHairpin`
  //    (strictly clear of `transferLine`'s `|z + 0.86*x + 248| < 14` sightline corridor!)
  const stockpiles: readonly { cx: number; cz: number; rx: number; rz: number; h: number; baseY: number; col: number; yaw: number; seed: number }[] = [
    // Inside `s2aCrusherHairpin` loop (road is at y = +12 m; stockpiles rise cleanly from ground to y = 7.5 m)
    { cx: 304, cz: -516, rx: 14, rz: 12, h: 7.4, baseY: -0.24, col: 0x4b352d, yaw: 0.3, seed: 101 },
    // Stockyard ore & basalt mounds west of crusher & south of `s1QuarryClimb`
    { cx: 244, cz: -504, rx: 18, rz: 14, h: 8.6, baseY: -0.24, col: 0x3b3d44, yaw: -0.25, seed: 102 },
    { cx: 142, cz: -446, rx: 19, rz: 15, h: 8.2, baseY: -0.24, col: 0x5c3c30, yaw: 0.42, seed: 103 },
    { cx: 212, cz: -464, rx: 16, rz: 13, h: 7.2, baseY: -0.24, col: 0x32343b, yaw: 0.15, seed: 104 },
    { cx: 112, cz: -330, rx: 18, rz: 15, h: 7.6, baseY: -0.24, col: 0x52372e, yaw: -0.4, seed: 105 },
    { cx: 58, cz: -308, rx: 16, rz: 13, h: 6.4, baseY: -0.24, col: 0x3b3e46, yaw: 0.22, seed: 106 },
    // Split-island cooled-slag & ore spoil terrace between `conveyorJump` and `slagTunnel` (`y = -0.2..6.2 m`)
    { cx: -214, cz: -84, rx: 20, rz: 14, h: 5.8, baseY: -0.24, col: 0x333238, yaw: -0.62, seed: 107 },
    { cx: -268, cz: -28, rx: 18, rz: 13, h: 5.2, baseY: -0.24, col: 0x463a35, yaw: -0.55, seed: 108 },
    // Industrial spoil berms flanking `s6PitExitReturn` ascent back to foundry
    { cx: -112, cz: 392, rx: 22, rz: 15, h: 6.5, baseY: -0.24, col: 0x45474f, yaw: 0.45, seed: 109 },
    { cx: -32, cz: 355, rx: 20, rz: 16, h: 5.8, baseY: -0.24, col: 0x574036, yaw: -0.2, seed: 110 },
  ];
  for (const sp of stockpiles) {
    b.addLandformMound({
      cx: sp.cx, cz: sp.cz, rx: sp.rx, rz: sp.rz, height: sp.h, baseY: sp.baseY, yaw: sp.yaw,
      segs: low ? 7 : 10,
      baseColor: P.compactedEarth, midColor: sp.col, topColor: P.oreOchre,
      seed: sp.seed,
      isClear: (x, z) => isClearOfAllEdges(route, x, z, 3.8),
    });
  }

  // 2. Cooled slag dark-crust perimeter ridges framing `KAZAN_SLAG_CANAL_POLY` strictly OUTSIDE the molten channel!
  const canalPoly = KAZAN_SLAG_CANAL_POLY;
  let ccx = 0, ccz = 0;
  for (const [x, z] of canalPoly) { ccx += x; ccz += z; }
  ccx /= canalPoly.length;
  ccz /= canalPoly.length;
  const crustRings: Pt[][] = [];
  for (let i = 0; i <= canalPoly.length; i++) {
    const [x, z] = canalPoly[i % canalPoly.length];
    const dx = x - ccx, dz = z - ccz;
    const d = Math.hypot(dx, dz) || 1;
    const ux = dx / d, uz = dz / d;
    crustRings.push([
      { x: x + ux * 1.4, y: 0.36, z: z + uz * 1.4 },
      { x: x + ux * 4.2, y: 1.45, z: z + uz * 4.2 },
      { x: x + ux * 10.5, y: 0.72, z: z + uz * 10.5 },
      { x: x + ux * 17.5, y: -0.24, z: z + uz * 17.5 },
    ]);
  }
  b.addSculptedBankRibbon(crustRings, {
    baseColor: P.cooledCrust,
    slopeColor: P.refractoryDark,
    capColor: P.ashBasalt,
    flipWinding: false,
    capEnds: false,
    checkExclusions: true,
  });

  // 3. Sculpted pit-floor spoil heaps & rockfall talus toes inside the `-8.45 m` open-pit quarry
  //    (explicitly bypasses cutout exclusion since these sit ON the excavated pit floor, strictly clear of roads & machines!)
  const pitPoly = route.definition.groundCutouts?.[0];
  if (pitPoly) {
    const pitHeaps: readonly [number, number, number, number, number, number][] = [
      [-212, 396, 15, 12, 4.6, 201],
      [-292, 326, 13, 11, 4.2, 202],
      [-320, 305, 14, 12, 4.8, 203],
      [-245, 380, 14, 11, 4.9, 204],
      [-236, 422, 13, 11, 3.8, 205],
    ];
    for (const [hx, hz, rx, rz, h, seed] of pitHeaps) {
      if (!pointInPolygon2D(pitPoly, hx, hz)) continue;
      b.addLandformMound({
        cx: hx, cz: hz, rx, rz, height: h, baseY: -8.55, yaw: seed * 0.4,
        segs: low ? 7 : 9,
        baseColor: P.basaltShadow, midColor: P.spoilHeap, topColor: P.oreOchre,
        seed,
        isClear: (x, z) =>
          isClearOfAllEdges(route, x, z, 6.5) &&
          Math.hypot(x - -264, z - 342) > 22 &&
          Math.hypot(x - -248, z - 358) > 16 &&
          Math.hypot(x - -316, z - 396) > 22,
        checkExclusions: false,
      });
    }
  }

  for (let i = 0; i < b.pos.length; i++) pos.push(b.pos[i]);
  for (let i = 0; i < b.norm.length; i++) norm.push(b.norm[i]);
  for (let i = 0; i < b.col.length; i++) col.push(b.col[i]);
}

/**
 * Emits low-profile industrial working aprons, crushed ballast beds under viaducts, dusty quarry
 * haul tracks with dark tyre ruts, and the excavator/truck pit loading pad (emitted AFTER blockingEnd
 * so district mills, cranes, and `transferLine` sit naturally on top of these ground surfaces!).
 */
function buildIndustrialGroundContinuity(
  pos: number[],
  norm: number[],
  col: number[],
  route: NetworkRoute,
  low: boolean,
): void {
  const exclusions = collectRouteExclusions(route, [KAZAN_SLAG_CANAL_POLY, KAZAN_HARBOUR_WATER_POLY]);
  const b = new GroundMeshBuilder(exclusions);

  // Guard: allow low ground surfaces anywhere that is either outside road ribbons OR strictly beneath elevated decks (y >= 1.8 m)!
  const clearForGround = (x: number, _y: number, z: number) => {
    for (const e of route.compiledEdges) {
      for (let i = 0; i < e.sampleCount - 1; i++) {
        const ax = e.px[i], az = e.pz[i], bx = e.px[i + 1], bz = e.pz[i + 1];
        const dx = bx - ax, dz = bz - az;
        const len = Math.hypot(dx, dz) || 1;
        const tx = dx / len, tz = dz / len;
        const px = x - ax, pz = z - az;
        const along = px * tx + pz * tz;
        if (along < -1.2 || along > len + 1.2) continue;
        const lat = -px * tz + pz * tx;
        const lo = Math.abs(e.leftRibbonOffsets[i]);
        const ro = Math.abs(e.rightRibbonOffsets[i]);
        if (lat > -(lo + 1.2) && lat < ro + 1.2) {
          if (Math.min(e.py[i], e.py[i + 1]) < 1.8) return false;
        }
      }
    }
    return true;
  };

  // 1. S0 Foundry Mill & Blast-Furnace Stained Concrete Hardstanding Aprons (strictly flanking S0, transitioning to basalt aggregate!)
  const rect = (x0: number, z0: number, x1: number, z1: number): XZ[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  // West Mill Hardstanding (around Furnace Hall west bay, Blast Furnace #1 & pipe yard)
  b.addSurfacePolygon(rect(-56, -218, -10.5, -14), -0.05, P.stainedConcrete, {
    featherWidth: 4.5, skirtY: -0.24, skirtColorHex: P.ballastDark, isPointClear: clearForGround,
  });
  // East Mill Hardstanding (around Furnace Hall east bay, Blast Furnace #2 & loading yard)
  b.addSurfacePolygon(rect(10.5, -218, 60, 42), -0.05, P.stainedConcrete, {
    featherWidth: 4.5, skirtY: -0.24, skirtColorHex: P.ballastDark, isPointClear: clearForGround,
  });

  // 2. Under-Viaduct Crushed Ballast Beds & Dusty Stockyard Haul Tracks linking Crusher -> Stockpiles -> Foundry!
  const addHaulTrack = (pts: readonly (readonly [number, number])[], halfW: number, y: number, checkExcl: boolean) => {
    const stepPts: [number, number][] = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1];
      const len = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(2, Math.ceil(len / (low ? 22 : 13)));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        stepPts.push([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t]);
      }
    }
    stepPts.push([pts[pts.length - 1][0], pts[pts.length - 1][1]]);
    for (let i = 0; i + 1 < stepPts.length; i++) {
      const [x0, z0] = stepPts[i], [x1, z1] = stepPts[i + 1];
      const dx = x1 - x0, dz = z1 - z0;
      const len = Math.hypot(dx, dz) || 1;
      const rx = -dz / len, rz = dx / len;
      const p0L: Pt = { x: x0 - rx * halfW, y: y - 0.04, z: z0 - rz * halfW };
      const p0R: Pt = { x: x0 + rx * halfW, y: y - 0.04, z: z0 + rz * halfW };
      const p1L: Pt = { x: x1 - rx * halfW, y: y - 0.04, z: z1 - rz * halfW };
      const p1R: Pt = { x: x1 + rx * halfW, y: y - 0.04, z: z1 + rz * halfW };
      if (
        checkExcl &&
        (!clearForGround(p0L.x, y, p0L.z) || !clearForGround(p0R.x, y, p0R.z) ||
          !clearForGround(p1L.x, y, p1L.z) || !clearForGround(p1R.x, y, p1R.z))
      ) {
        continue;
      }
      // Outer dusty ochre haul shoulder -> inner compacted dark tyre-rut tracks!
      b.addTriangle(p0L, p1L, p1R, P.haulDust, 0.06, checkExcl, true);
      b.addTriangle(p0L, p1R, p0R, P.haulDust, 0.06, checkExcl, true);
      for (const sgn of [-0.42, 0.42]) {
        const rw = halfW * 0.24;
        const c0x = x0 + rx * halfW * sgn, c0z = z0 + rz * halfW * sgn;
        const c1x = x1 + rx * halfW * sgn, c1z = z1 + rz * halfW * sgn;
        b.addTriangle(
          { x: c0x - rx * rw, y: y + 0.02, z: c0z - rz * rw },
          { x: c1x - rx * rw, y: y + 0.02, z: c1z - rz * rw },
          { x: c1x + rx * rw, y: y + 0.02, z: c1z + rz * rw },
          P.tyreRut, 0.04, checkExcl, true,
        );
        b.addTriangle(
          { x: c0x - rx * rw, y: y + 0.02, z: c0z - rz * rw },
          { x: c1x + rx * rw, y: y + 0.02, z: c1z + rz * rw },
          { x: c0x + rx * rw, y: y + 0.02, z: c0z + rz * rw },
          P.tyreRut, 0.04, checkExcl, true,
        );
      }
    }
  };

  // Upper stockyard & crusher haul network (`y = -0.02 m`, winding under `s2bViaductClimb` and linking crusher -> stockpiles -> foundry!)
  addHaulTrack([[312, -500], [268, -462], [202, -412], [136, -372], [58, -326], [36, -242]], 6.5, -0.02, true);
  addHaulTrack([[244, -482], [186, -448], [116, -424], [52, -375]], 5.5, -0.02, true);
  // Service road running outside (SE of) `s6PitExitReturn` back toward the East Foundry Yard
  addHaulTrack([[-118, 412], [-54, 382], [22, 336], [46, 245], [42, 118], [40, 24]], 6.0, -0.02, true);

  // Crushed basalt ballast strips beneath elevated `s2bViaductClimb`, `s1QuarryClimb`, and `s6PitExitReturn`
  for (const edgeId of ['s1QuarryClimb', 's2bViaductClimb', 's6PitExitReturn'] as const) {
    const e = route.edgeById(edgeId);
    if (!e) continue;
    for (const side of [-1, 1] as const) {
      b.addVergeRibbon(e, {
        fromU: 16, toU: e.length - 16, side,
        innerPad: 0.4, width: 12.0, step: low ? 22 : 14,
        yOffset: -0.06, outerDrop: 0.16,
        minRoadY: -0.35, maxRoadY: 0.6,
        innerColor: P.ballastDark, outerColor: P.compactedEarth,
        isPointClear: clearForGround,
      });
    }
    // Under-span ballast corridor strictly under elevated piers (`y = 3..21 m`)
    if (edgeId === 's2bViaductClimb') {
      const step = low ? 26 : 16;
      for (let u = 24; u <= e.length - 24; u += step) {
        const f = edgeFrame(e, u, 0.56, 0.56);
        const fNext = edgeFrame(e, Math.min(e.length - 16, u + step), 0.56, 0.56);
        if (!clearForGround(f.x, -0.04, f.z) || !clearForGround(fNext.x, -0.04, fNext.z)) continue;
        const hw = 10.5;
        b.addTriangle(
          { x: f.x - f.rx * hw, y: -0.05, z: f.z - f.rz * hw },
          { x: fNext.x - fNext.rx * hw, y: -0.05, z: fNext.z - fNext.rz * hw },
          { x: fNext.x + fNext.rx * hw, y: -0.05, z: fNext.z + fNext.rz * hw },
          P.ballastDark, 0.06, true, true,
        );
        b.addTriangle(
          { x: f.x - f.rx * hw, y: -0.05, z: f.z - f.rz * hw },
          { x: fNext.x + fNext.rx * hw, y: -0.05, z: fNext.z + fNext.rz * hw },
          { x: f.x + f.rx * hw, y: -0.05, z: f.z + f.rz * hw },
          P.ballastDark, 0.06, true, true,
        );
      }
    }
  }

  // 3. Excavated Pit Floor (`y = -8.36 m`): compacted crushed-basalt loading pad tying the giant
  //    Face-Shovel Excavator (-264, 342) and awaiting 180T Haul Truck (-248, 358) to the pit haul loop!
  const pitPad: XZ[] = [
    [-286, 326], [-242, 322], [-224, 352], [-238, 382], [-276, 376], [-292, 350],
  ];
  b.addSurfacePolygon(pitPad, -8.36, P.haulDust, {
    featherWidth: 4.5, skirtY: -8.52, skirtColorHex: P.basaltDark, checkExclusions: false,
  });
  // Winding pit-floor haul tracks connecting Excavator loading pad -> Haul Truck convoy -> Pit Crusher
  addHaulTrack([[-256, 352], [-256, 304], [-198, 336], [-264, 424], [-324, 404], [-286, 384], [-256, 352]], 5.5, -8.34, false);
  addHaulTrack([[-256, 304], [-200, 286]], 5.0, -8.34, false);

  for (let i = 0; i < b.pos.length; i++) pos.push(b.pos[i]);
  for (let i = 0; i < b.norm.length; i++) norm.push(b.norm[i]);
  for (let i = 0; i < b.col.length; i++) col.push(b.col[i]);
}

/** Emits Custom Mesh #2 (`kazan-terrain`): terraced open-pit quarry, rim cliffs & furnace ridge. */
export function emitKazanTerrain(batches: CityBatches, route: NetworkRoute, low: boolean) {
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

  // 5. Northeast Harbour Headland bridging East Quarry Rim to East Harbour Bay (seals the NE vista gap)
  buildQuarryMassif(
    pos, norm, col,
    [
      [410, -490, 54],
      [478, -405, 46],
      [548, -325, 38],
      [630, -255, 30],
    ],
    1,
    -2.5,
    130,
    27.3,
  );

  // 6. Northwest Overburden Spoil Ridge framing the distant horizon behind slagTunnel & S1/S2b
  buildQuarryMassif(
    pos, norm, col,
    [
      [-520, -420, 42],
      [-430, -510, 50],
      [-310, -565, 54],
      [-185, -595, 48],
      [-65, -575, 40],
    ],
    1,
    -2.5,
    135,
    33.7,
  );

  // 7. South-Southeast Quarry Spoil Berms sealing the distant plain south of S6 & East Harbour
  buildQuarryMassif(
    pos, norm, col,
    [
      [-120, 555, 34],
      [20, 548, 38],
      [165, 525, 36],
      [310, 495, 32],
      [455, 470, 28],
    ],
    1,
    -2.5,
    125,
    41.9,
  );

  // Outer volcanic rim behind the working benches.
  const rim: [number,number,number][]=[];
  for (let i=0;i<=72;i++) {
    const a=i*Math.PI/36;
    const r=746+55*kazanHash(i%72,87);
    rim.push([-45+r*Math.cos(a),-45+r*Math.sin(a),82+96*kazanHash(i%72,10)]);
  }
  buildQuarryMassif(pos,norm,col,rim,-1,-6,155,19);
  addTalus(pos,norm,col,route,low);
  buildIndustrialStockpilesAndPitRelief(pos, norm, col, route, low);

  // Snapshot elevated/massif triangles BEFORE emitting flat ground aprons & haul tracks so
  // `kazanDistrict` blocks cliffs/stockpiles without blocking buildings/transferLine on our aprons!
  const blockingTerrain = pos.slice();
  buildIndustrialGroundContinuity(pos, norm, col, route, low);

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
  mat.customProgramCacheKey = () => `kazan-terrain-v2-${low ? 'l' : 'h'}`;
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
      shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + URR_SURFACE_GLSL_COMMON)
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\n' +
            terrainSurfaceColorChunk({ posVar: 'vKazanTPos', normVar: 'vKazanTNorm', theme: 'kazan', low }),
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
          // Ash-grey stratified basalt beds; open-pit quarry (z > 120) stays cold & dusty in contrast to the furnace hall!
          float seam = vKazanTPos.y + 0.75*sin(vKazanTPos.x*0.105) + 0.5*cos(vKazanTPos.z*0.13);
          float beds = 0.86 + 0.12*sin(seam*2.3) + 0.06*sin(seam*7.5);
          float inPit = smoothstep(80.0, 180.0, vKazanTPos.z);
          reflectedLight.indirectDiffuse += diffuseColor.rgb * beds * mix(vec3(0.14,0.14,0.16), vec3(0.17,0.18,0.20), inPit);
          if (ng > 0.001) {
            vec3 wn = normalize(vKazanTNorm);
            float up = clamp(wn.y * 0.5 + 0.5, 0.0, 1.0);
            float duskKey = pow(max(0.0, dot(wn, normalize(vec3(-0.32, 0.50, 0.80)))), 1.35);
            vec3 twilight = mix(vec3(0.09, 0.09, 0.11), mix(vec3(0.22, 0.15, 0.14), vec3(0.16, 0.18, 0.22), inPit), up);
            float slagProx = exp(-length(vKazanTPos - vec3(-168.0, 0.8, -42.0)) * 0.018);
            vec3 moltenBounce = vec3(0.55, 0.20, 0.05) * slagProx * (1.0 - inPit);
            reflectedLight.indirectDiffuse += diffuseColor.rgb * (twilight * (0.45 + 0.80 * duskKey) + moltenBounce) * (0.28 + 0.72 * ng);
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
  return blockingTerrain;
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
  // Sit East Harbour water cleanly above the y = 0 concrete floor (with polygonOffset) so the entire
  // harbour basin renders as animated coastal water rather than being hidden beneath the ground plane.
  appendFlatSurface(pos, uv, col, idx, KAZAN_HARBOUR_WATER_POLY, 0.18, new THREE.Color(0x132b42), 0.014);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const { material: mat, syncUniforms } = createWaterMaterial('slag', {
    splitY: 0.28,
    polygonOffset: { factor: -1, units: -1 },
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'kazan-slag-water';
  mesh.userData.disposeMaterial = true;
  mesh.userData.noShadowCast = true;
  mesh.receiveShadow = true;
  mesh.onBeforeRender = syncUniforms;
  batches.customMeshes.push(mesh);
}
