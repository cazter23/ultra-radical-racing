// Phase 3 hero scenes, ground continuity, animated Akiba corner display & midnight rain/steam FX
// for Course 1 ("Shinkai Bay", `c1-shinkai-bay`).
// Visual only, Node-safe, deterministic local hashes, zero colliders, zero per-frame allocations,
// graceful `gfx=low` scaling, and full GPU disposal (`userData.disposeMaterial = true`).
import * as THREE from 'three';
import type { NetworkRoute } from '../../track/NetworkRoute';
import type { XZ } from '../../track/route';
import { cityAccent } from '../buildingMaterials';
import type { CityBatches } from '../cityKit';
import { edgeFrame, type NetworkCityPlan } from '../cityPlanning';
import {
  collectRouteExclusions,
  groundHash,
  GroundMeshBuilder,
  pointInPolygon2D,
} from '../groundContinuityPlan';
import { Harbour } from '../harbourArt';
import { buildInstancedFoliageMesh, type FoliageInstance } from '../instancedFoliage';
import { createGardenShrubClusterGeometry, createJapaneseMapleGeometry } from '../instancedTownFoliage';
import { emitShinkaiRoadside } from './shinkaiRoadside';
import { RENDER } from '../renderConfig';

const PAL = {
  steelDark: 0x161f2c,
  steelMid: 0x2c394b,
  steelSilver: 0x9aa8b8,
  concreteDark: 0x3b424c,
  concreteMid: 0x5c6470,
  concreteLight: 0x8992a0,
  cyan: 0x00e8ff,
  magenta: 0xff2c9c,
  amber: 0xffb648,
  warmWindow: 0xffdf9a,
  hullDark: 0x1c2836,
  hullRust: 0x7e372c,
  hullWhite: 0xcbd4dc,
  timberDark: 0x4b382a,
} as const;

interface KeepoutBox {
  readonly cx: number;
  readonly cz: number;
  readonly ax: number;
  readonly az: number;
  readonly hu: number;
  readonly hv: number;
}

function buildKeepouts(plan?: NetworkCityPlan): KeepoutBox[] {
  const out: KeepoutBox[] = [];
  if (!plan) return out;
  for (const b of plan.buildings) {
    const f = b.footprint;
    out.push({ cx: f.cx, cz: f.cz, ax: f.ax, az: f.az, hu: f.hu + 1.8, hv: f.hv + 1.8 });
  }
  return out;
}

function insideKeepout(keepouts: readonly KeepoutBox[], x: number, z: number, pad = 0): boolean {
  for (let i = 0; i < keepouts.length; i++) {
    const k = keepouts[i];
    const dx = x - k.cx;
    const dz = z - k.cz;
    const u = Math.abs(dx * k.ax + dz * k.az);
    const v = Math.abs(-dx * k.az + dz * k.ax);
    if (u <= k.hu + pad && v <= k.hv + pad) return true;
  }
  return false;
}

/** 3D road clearance check across every compiled edge of Shinkai Bay (respects 18.52 m jump clearance!). */
export function isClearOfShinkaiRoads(
  route: NetworkRoute,
  x: number,
  y: number,
  z: number,
  margin = 1.8,
): boolean {
  for (const e of route.compiledEdges) {
    for (let i = 0; i < e.sampleCount - 1; i++) {
      const ax = e.px[i], az = e.pz[i], bx = e.px[i + 1], bz = e.pz[i + 1];
      const dx = bx - ax, dz = bz - az;
      const len = Math.hypot(dx, dz) || 1;
      const tx = dx / len, tz = dz / len;
      const px = x - ax, pz = z - az;
      const along = px * tx + pz * tz;
      if (along < -margin || along > len + margin) continue;
      const lat = -px * tz + pz * tx;
      const lo = Math.abs(e.leftRibbonOffsets[i]) + margin;
      const ro = Math.abs(e.rightRibbonOffsets[i]) + margin;
      if (lat > -lo && lat < ro) {
        const roadY = Math.max(e.py[i], e.py[i + 1]);
        const head = e.id === 'harbourJump' ? Math.max(19.0, roadY + 7.0) : roadY + 7.2;
        if (y >= roadY - 1.2 && y <= head) return false;
      }
    }
  }
  return true;
}

// ============================================================================
// Scene 1: Illuminated Shinkai Orientation Tower + Akiba Corner Craft
// Scene 3: Observation Wheel Midnight Halo + Dark Kuroshio Working Piers & Tugs
// ============================================================================

function emitShinkaiSignatureStructures(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
): void {
  // 1. Illuminated Shinkai Orientation Tower Crown & Light Spine around `(-78, -190)`
  //    Clearly visible rising above `shinkaiBlvd` / `civicTurn` and re-orienting drivers from
  //    `shinkaiOverpass`, `skywaySweeper`, and `waterfrontS`!
  const tx = -78;
  const tz = -190;
  h.at(tx, tz, 0);
  // Structural octagonal dark-steel collar & dual glowing sky-observation decks at y = 74 m & y = 116 m
  h.cylinder(0, 74, 0, 17.5, 4.4, PAL.steelDark);
  h.cylinder(0, 74, 0, 18.2, 1.35, PAL.steelSilver);
  h.cylinder(0, 116, 0, 13.0, 3.8, PAL.steelDark);
  h.cylinder(0, 116, 0, 13.6, 1.1, PAL.steelSilver);
  // 4 vertical illuminated exterior architectural lattice fins climbing from y = 18 m to y = 142 m
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) * 0.5 + Math.PI * 0.25;
    const fx = Math.cos(a) * 6.8;
    const fz = Math.sin(a) * 6.8;
    h.box(fx, 80, fz, 1.35, 124, 1.35, PAL.steelMid);
    batches.glow.push({
      x: tx + fx * 1.12,
      y: 84,
      z: tz + fz * 1.12,
      yaw: a,
      sx: 0.42,
      sy: 112,
      sz: 0.42,
      color: cityAccent(k % 2 === 0 ? PAL.cyan : PAL.magenta, RENDER.neonBrightness * 1.35, tx, tz),
    });
  }
  // Dual luminous observation-deck rings + high summit aviation beacon (y = 148 m)
  batches.glow.push(
    {
      x: tx,
      y: 74,
      z: tz,
      yaw: 0,
      sx: 18.6,
      sy: 0.72,
      sz: 18.6,
      color: cityAccent(PAL.cyan, RENDER.neonBrightness * 1.4, tx, tz),
    },
    {
      x: tx,
      y: 116,
      z: tz,
      yaw: 0,
      sx: 14.0,
      sy: 0.65,
      sz: 14.0,
      color: cityAccent(PAL.magenta, RENDER.neonBrightness * 1.35, tx, tz),
    },
    {
      x: tx,
      y: 148,
      z: tz,
      yaw: 0,
      sx: 2.2,
      sy: 3.4,
      sz: 2.2,
      color: cityAccent(PAL.amber, RENDER.neonBrightness * 1.55, tx, tz),
    },
  );

  // 2. Akiba Corner Hero Framing (`(211, -124)`, outer corner of `j2Turn`):
  //    Dark steel backing shroud (negative space so the synchronized animated display pops!),
  //    rooftop restaurant pergola with warm lanterns, external fire-escape stairs & exhaust ducts.
  const cx = 211;
  const cz = -124;
  h.at(cx, cz, 0);
  // Dark architectural screen backing frame wrapping West (`x = -6.3`) and North (`z = -6.3`) faces
  h.box(-6.35, 15.8, 0, 0.55, 17.6, 12.8, PAL.steelDark);
  h.box(0, 15.8, -6.35, 12.8, 17.6, 0.55, PAL.steelDark);
  // Crisp cyan/magenta top & bottom structural light rails framing the animated corner display
  batches.glow.push(
    {
      x: cx - 6.7,
      y: 24.7,
      z: cz,
      yaw: 0,
      sx: 0.25,
      sy: 0.28,
      sz: 12.6,
      color: cityAccent(PAL.cyan, RENDER.neonBrightness * 1.45, cx, cz),
    },
    {
      x: cx,
      y: 24.7,
      z: cz - 6.7,
      yaw: 0,
      sx: 12.6,
      sy: 0.28,
      sz: 0.25,
      color: cityAccent(PAL.magenta, RENDER.neonBrightness * 1.45, cx, cz),
    },
    {
      x: cx - 6.7,
      y: 7.0,
      z: cz,
      yaw: 0,
      sx: 0.25,
      sy: 0.24,
      sz: 12.6,
      color: cityAccent(PAL.magenta, RENDER.neonBrightness * 1.3, cx, cz),
    },
    {
      x: cx,
      y: 7.0,
      z: cz - 6.7,
      yaw: 0,
      sx: 12.6,
      sy: 0.24,
      sz: 0.25,
      color: cityAccent(PAL.cyan, RENDER.neonBrightness * 1.3, cx, cz),
    },
  );
  // Rooftop izakaya / restaurant terrace (`y = 26..31.5 m`) with warm golden windows & steel pergola
  h.box(0, 27.9, 0, 10.6, 3.8, 10.6, PAL.steelDark);
  h.box(-5.38, 27.8, 0, 0.2, 2.2, 8.8, PAL.warmWindow);
  h.box(0, 27.8, -5.38, 8.8, 2.2, 0.2, PAL.warmWindow);
  h.box(0, 30.1, 0, 11.8, 0.45, 11.8, PAL.steelMid);
  // Rooftop galvanized HVAC ducts & tall steel signage crown
  h.box(2.8, 31.2, 2.8, 3.2, 1.8, 2.6, PAL.steelSilver);
  h.box(-3.6, 31.6, 3.2, 1.4, 2.6, 1.4, PAL.steelSilver);
  // External zig-zag steel fire-escape stairs & exhaust risers on the East flank (`x = +6.5`)
  if (!low) {
    for (let fl = 0; fl < 5; fl++) {
      const fy = 5.0 + fl * 4.0;
      h.box(6.65, fy, 0, 1.25, 0.22, 6.2, PAL.steelMid);
      h.beam([6.65, fy, -2.6], [6.65, fy + 4.0, 2.6], 0.22, PAL.steelSilver);
    }
    h.cylinder(-6.6, 14.0, 5.4, 0.48, 24.0, PAL.steelSilver); // vertical kitchen exhaust stack
  }

  // 3. Observation Wheel Midnight Rim & Hub Accent Halo (`waterfrontArea.wheel = [54, 352, -0.81, 38]`)
  const wheel = route.definition.waterfrontArea?.wheel;
  if (wheel) {
    const [wx, wz, wyaw, wr] = wheel;
    const wy = wr + 7;
    const wCos = Math.cos(wyaw);
    const wSin = Math.sin(wyaw);
    // Luminous hub beacon + 12 rim accent nodes so the wheel shimmers across Shinkai Bay at midnight
    batches.glow.push({
      x: wx,
      y: wy,
      z: wz,
      yaw: wyaw,
      sx: 3.4,
      sy: 3.4,
      sz: 3.4,
      color: cityAccent(PAL.cyan, RENDER.neonBrightness * 1.45, wx, wz),
    });
    const rimCount = low ? 8 : 16;
    for (let i = 0; i < rimCount; i++) {
      const a = (i / rimCount) * Math.PI * 2;
      const lu = Math.cos(a) * (wr - 0.6);
      const lb = Math.sin(a) * (wr - 0.6);
      const gx = wx + lu * wCos;
      const gz = wz - lu * wSin;
      batches.glow.push({
        x: gx,
        y: wy + lb,
        z: gz,
        yaw: wyaw,
        sx: 1.15,
        sy: 1.15,
        sz: 1.15,
        color: cityAccent(i % 2 === 0 ? PAL.magenta : PAL.cyan, RENDER.neonBrightness * 1.32, gx, gz),
      });
    }
    // Curbed granite waterfront wheel plaza plinth & glowing pier bollards
    h.at(wx, wz, wyaw);
    h.box(0, 0.35, 0, 26, 0.9, 14, PAL.concreteMid);
    h.box(0, 0.85, 0, 26.8, 0.18, 14.8, PAL.concreteLight);
  }

  // 4. Darker Working Pier Silhouettes & Moored Harbour Workboats at Kuroshio Docks
  //    (strictly in Shinkai Bay water outside the Pier 7 seawall, distinguishing Shinkai from Minato!)
  const tugs: readonly [number, number, number, number][] = [
    [-124, 415, 0.08, 18],
    [-124, 482, -0.06, 22],
    [-205, 566, Math.PI * 0.5, 24],
    [-298, 488, Math.PI * 0.5, 20],
  ];
  for (let i = 0; i < tugs.length; i++) {
    if (low && i % 2 === 1) continue;
    const [bx, bz, byaw, len] = tugs[i];
    h.at(bx, bz, byaw, -1.8);
    h.box(0, 0.75, 0, 6.2, 1.9, len, PAL.hullDark);
    h.box(0, 1.85, 0, 6.4, 0.36, len + 0.2, PAL.hullRust);
    h.box(0, 3.1, -len * 0.14, 4.8, 2.2, len * 0.36, PAL.steelMid);
    h.box(0, 3.6, -len * 0.14, 4.95, 0.75, len * 0.38, PAL.warmWindow);
    h.cylinder(0, 4.9, -len * 0.24, 1.1, 2.4, PAL.steelDark);
    h.cylinder(0, 5.8, len * 0.16, 0.22, 5.2, PAL.steelSilver);
    batches.glow.push({
      x: bx,
      y: 6.7,
      z: bz,
      yaw: byaw,
      sx: 0.55,
      sy: 0.55,
      sz: 0.55,
      color: cityAccent(PAL.amber, RENDER.neonBrightness * 1.4, bx, bz),
    });
  }
  // Heavy marine bollards & dark timber fenders lining Kuroshio Pier quay walls
  const quayBollards: readonly [number, number][] = [
    [-141, 365], [-141, 392], [-141, 418], [-141, 444], [-141, 470], [-141, 496], [-141, 522],
    [-246, 545], [-222, 545], [-198, 545], [-174, 545], [-152, 545],
    [-265, 467], [-295, 467], [-325, 467], [-355, 467],
  ];
  for (const [qx, qz] of quayBollards) {
    if (!isClearOfShinkaiRoads(route, qx, 0.5, qz, 2.0)) continue;
    h.at(qx, qz, 0);
    h.cylinder(0, 0.48, 0, 0.65, 0.96, PAL.steelDark);
    h.cylinder(0, 0.92, 0, 0.82, 0.2, PAL.amber);
  }
}

// ============================================================================
// Ground Continuity (`shinkai-grounds`) & Instanced Urban Foliage (`shinkai-urban-trees`)
// ============================================================================

function addShinkaiGroundsMesh(
  batches: CityBatches,
  route: NetworkRoute,
  plan: NetworkCityPlan | undefined,
  low: boolean,
): void {
  // Strictly exclude Shinkai Bay WATERFRONT.water polygon using full triangle-vs-polygon overlap!
  const exclusions = collectRouteExclusions(route);
  const b = new GroundMeshBuilder(exclusions);
  const keepouts = buildKeepouts(plan);

  const isGroundClear = (x: number, y: number, z: number): boolean =>
    isClearOfShinkaiRoads(route, x, Math.max(0.2, y), z, 1.35) && !insideKeepout(keepouts, x, z, 0.4);

  // 1. Road-hugging dressed urban granite kerbs & dark wet asphalt alleys along ground edges
  const vergeSpecs: readonly { id: string; side: -1 | 1; w: number; inner: number; outer: number }[] = [
    { id: 'shinkaiBlvd', side: -1, w: 12, inner: 0x626b78, outer: 0x3b434f },
    { id: 'shinkaiBlvd', side: 1, w: 12, inner: 0x626b78, outer: 0x3b434f },
    { id: 'akibaWest', side: -1, w: 10, inner: 0x5c6472, outer: 0x363e4a },
    { id: 'akibaWest', side: 1, w: 10, inner: 0x5c6472, outer: 0x363e4a },
    { id: 'akibaNorth', side: -1, w: 10, inner: 0x5c6472, outer: 0x363e4a },
    { id: 'akibaNorth', side: 1, w: 10, inner: 0x5c6472, outer: 0x363e4a },
    { id: 'metroNorth', side: -1, w: 12, inner: 0x59554f, outer: 0x3c3b38 },
    { id: 'metroNorth', side: 1, w: 12, inner: 0x59554f, outer: 0x3c3b38 },
    { id: 'stationSouth', side: -1, w: 11, inner: 0x69717c, outer: 0x454b54 },
    { id: 'stationSouth', side: 1, w: 11, inner: 0x69717c, outer: 0x454b54 },
    { id: 'pierHairpin', side: -1, w: 16, inner: 0x464e58, outer: 0x323942 },
    { id: 'pierHairpin', side: 1, w: 16, inner: 0x464e58, outer: 0x323942 },
    { id: 'dockExit', side: -1, w: 16, inner: 0x464e58, outer: 0x323942 },
    { id: 'dockExit', side: 1, w: 14, inner: 0x464e58, outer: 0x323942 },
    { id: 'waterfrontS', side: -1, w: 12, inner: 0x7a8088, outer: 0x585f68 },
    { id: 'waterfrontS', side: 1, w: 10, inner: 0x868a8e, outer: 0x686e75 },
    { id: 'bayviewReturn', side: -1, w: 12, inner: 0x767d86, outer: 0x505862 },
    { id: 'bayviewReturn', side: 1, w: 12, inner: 0x767d86, outer: 0x505862 },
  ];
  for (const vs of vergeSpecs) {
    const e = route.edgeById(vs.id);
    if (!e) continue;
    b.addVergeRibbon(e, {
      fromU: 4,
      toU: Math.max(6, e.length - 4),
      side: vs.side,
      innerPad: 0.35,
      width: vs.w,
      step: low ? 14 : 9,
      yOffset: -0.05,
      outerDrop: 0.14,
      innerColor: vs.inner,
      outerColor: vs.outer,
      maxRoadY: 0.9,
      minRoadY: -0.35,
      isPointClear: isGroundClear,
    });
  }

  // 2. Under-overpass & under-skyway dark asphalt service zones (`shinkaiOverpass` & `shutoRamp` footprint)
  //    Eliminates the bare pale-grey floor slab visible under the overpass on `shinkaiBlvd`!
  const underOverpassPads: readonly { poly: readonly XZ[]; col: number; curb: number }[] = [
    // East & West flanks under `shinkaiOverpass` (`z = -58..-22`, strictly outside `shinkaiBlvd`)
    { poly: [[10, -56], [52, -56], [52, -24], [10, -24]], col: 0x353c46, curb: 0x6c7480 },
    { poly: [[-118, -56], [-10, -56], [-10, -24], [-118, -24]], col: 0x353c46, curb: 0x6c7480 },
    // Crushed railway ballast corridor under the `metroNorth` / `stationSouth` rail viaduct
    { poly: [[245, -355], [395, -355], [395, -330], [245, -330]], col: 0x55504a, curb: 0x7b756d },
    { poly: [[245, -308], [375, -308], [375, -286], [245, -286]], col: 0x55504a, curb: 0x7b756d },
    // Dark weathered marine concrete pier hardstanding around Kuroshio Pier 7 (`pierHairpin` & `dockExit`)
    { poly: [[-252, 420], [-141, 420], [-141, 544], [-252, 544]], col: 0x414852, curb: 0x6d747e },
    { poly: [[-295, 360], [-245, 360], [-245, 466], [-295, 466]], col: 0x3d444e, curb: 0x676f79 },
    // Warm dressed granite waterfront promenade & observation wheel plaza (`waterfrontS` -> `j6Turn`)
    { poly: [[-128, 309], [85, 309], [85, 319], [-128, 319]], col: 0x80858c, curb: 0xa4a9b0 },
    { poly: [[22, 322], [86, 322], [86, 372], [22, 372]], col: 0x767d87, curb: 0x9aa0a8 },
  ];
  for (const pad of underOverpassPads) {
    b.addSurfacePolygon(pad.poly, -0.055, pad.col, {
      curbWidth: 0.65,
      curbHeight: 0.14,
      curbColorHex: pad.curb,
      isPointClear: isGroundClear,
    });
  }

  const geo = b.finish();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
    metalness: 0.04,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'shinkai-grounds';
  mesh.userData.disposeMaterial = true;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  batches.customMeshes.push(mesh);
}

function addShinkaiUrbanFoliage(
  batches: CityBatches,
  route: NetworkRoute,
  plan: NetworkCityPlan | undefined,
  low: boolean,
): void {
  const exclusions = collectRouteExclusions(route);
  const keepouts = buildKeepouts(plan);
  const inWater = (x: number, z: number) => exclusions.some(poly => pointInPolygon2D(poly, x, z));

  const trees: FoliageInstance[] = [];
  const shrubs: FoliageInstance[] = [];

  // Bounded downtown & waterfront urban pocket trees (strictly clear of roads, overpass, water & buildings)
  const treeCandidates: readonly [number, number, number][] = [
    // Shinkai Blvd pocket plazas
    [-20, 165, 0.82], [20, 165, 0.82], [-20, 12, 0.80], [20, 12, 0.80],
    [-20, -68, 0.78], [20, -68, 0.78], [-22, -124, 0.85],
    // Station plaza & Akiba pocket courtyards
    [396, -124, 0.82], [404, -108, 0.78], [392, -162, 0.80],
    // Waterfront promenade & bayview return pocket planters
    [-108, 294, 0.82], [-84, 294, 0.82], [-60, 294, 0.84], [-36, 294, 0.80],
    [-16, 250, 0.82], [16, 248, 0.82], [16, 218, 0.80], [32, 314, 0.84], [74, 314, 0.84],
  ];
  for (let i = 0; i < treeCandidates.length; i++) {
    const [x, z, sc] = treeCandidates[i];
    if (inWater(x, z)) continue;
    if (
      !isClearOfShinkaiRoads(route, x, 1.0, z, 4.2)
      || !isClearOfShinkaiRoads(route, x, 8.5, z, 4.8)
    ) continue;
    if (insideKeepout(keepouts, x, z, 2.0)) continue;
    const h0 = groundHash(x, z, 113 + i);
    // Deep metropolitan green-emerald urban zelkova tint (never glowing/boxy!)
    const tones = [0x6e9a72, 0x5c8c64, 0x7ba478] as const;
    trees.push({
      x,
      y: -0.05,
      z,
      yaw: h0 * Math.PI * 2,
      sx: sc * (0.9 + h0 * 0.2),
      sy: sc * (0.92 + h0 * 0.24),
      sz: sc * (0.9 + h0 * 0.2),
      color: tones[i % tones.length],
      priority: i % 2 === 0,
    });
  }

  // Clipped urban planter shrubs lining waterfront promenade & downtown street pockets
  for (const edgeId of ['bayviewReturn', 'shinkaiBlvd'] as const) {
    const e = route.edgeById(edgeId);
    if (!e) continue;
    const step = low ? 26 : 16;
    for (let u = 14; u < e.length - 14; u += step) {
      const f = edgeFrame(e, u, 0.56, 0.56);
      if (f.y > 0.6) continue;
      for (const side of [-1, 1] as const) {
        const outer = side < 0 ? f.leftOuter : f.rightOuter;
        const lat = side * (outer + 5.3);
        const wx = f.x + f.rx * lat;
        const wz = f.z + f.rz * lat;
        if (inWater(wx, wz)) continue;
        if (!isClearOfShinkaiRoads(route, wx, 0.5, wz, 2.6)) continue;
        if (insideKeepout(keepouts, wx, wz, 1.2)) continue;
        const h0 = groundHash(wx, wz, 211 + u);
        shrubs.push({
          x: wx,
          y: -0.04,
          z: wz,
          yaw: h0 * Math.PI * 2,
          sx: 0.85 + h0 * 0.35,
          sy: 0.72 + h0 * 0.28,
          sz: 0.85 + h0 * 0.35,
          color: h0 < 0.5 ? 0x628c68 : 0x547c5e,
          priority: h0 > 0.7,
        });
      }
    }
  }

  const treeMesh = buildInstancedFoliageMesh({
    name: 'shinkai-urban-trees',
    geometry: createJapaneseMapleGeometry(),
    instances: trees,
    low,
    lowKeepRatio: 0.55,
    materialOptions: {
      roughness: 0.86,
      metalness: 0.02,
      dapple: 0.14,
      nightFillRgb: [0.08, 0.16, 0.24],
      cacheTag: 'shinkai-tree',
    },
  });
  if (treeMesh) batches.customMeshes.push(treeMesh);

  const shrubMesh = buildInstancedFoliageMesh({
    name: 'shinkai-urban-shrubs',
    geometry: createGardenShrubClusterGeometry(),
    instances: shrubs,
    low,
    lowKeepRatio: 0.45,
    materialOptions: {
      roughness: 0.88,
      metalness: 0.02,
      dapple: 0.12,
      nightFillRgb: [0.08, 0.15, 0.22],
      cacheTag: 'shinkai-shrub',
    },
  });
  if (shrubMesh) batches.customMeshes.push(shrubMesh);
}

/**
 * Emits all static Phase 3 C1 Shinkai Bay structures, ground continuity & GPU-instanced urban trees
 * into shared `CityBatches` (`shinkai-structures`, `shinkai-grounds`, `shinkai-urban-trees`, `shinkai-urban-shrubs`).
 */
export function emitShinkaiGroundsAndScenes(
  batches: CityBatches,
  route: NetworkRoute,
  plan: NetworkCityPlan | undefined,
  low: boolean,
): void {
  const h = new Harbour();
  emitShinkaiSignatureStructures(h, batches, route, low);
  emitShinkaiRoadside(h, batches, route, low);
  const structData = h.finish();
  const structMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.56,
    metalness: 0.36,
  });
  const structMesh = new THREE.Mesh(structData.geometry, structMat);
  structMesh.name = 'shinkai-structures';
  structMesh.userData.disposeMaterial = true;
  structMesh.castShadow = !low;
  structMesh.receiveShadow = true;
  batches.customMeshes.push(structMesh);

  addShinkaiGroundsMesh(batches, route, plan, low);
  addShinkaiUrbanFoliage(batches, route, plan, low);
}

// ============================================================================
// Dynamic C1 Visuals: Synchronized Akiba Corner LED Display + Midnight Rain / Steam
// ============================================================================

function createAkibaDisplayTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  if (!g) return null;

  // Deep midnight cyber backdrop with crisp fictional Neo-Tokyo graphics
  const bg = g.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0, '#071428');
  bg.addColorStop(0.5, '#0e1836');
  bg.addColorStop(1, '#1a0a28');
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 512);

  // Subtle horizontal LED grid lines
  g.fillStyle = 'rgba(0,232,255,0.08)';
  for (let y = 0; y < 512; y += 8) g.fillRect(0, y, 512, 2);

  // Top marquee header
  g.fillStyle = '#00e8ff';
  g.fillRect(16, 18, 480, 12);
  g.fillStyle = '#ff2c9c';
  g.fillRect(16, 482, 480, 12);
  g.fillStyle = '#e8fcff';
  g.font = '900 44px Arial';
  g.fillText('SHINKAI // AKIBA', 26, 86, 460);
  g.fillStyle = '#ff52b2';
  g.font = 'bold 34px Arial';
  g.fillText('新海電脳街  MIDNIGHT GP', 26, 134, 460);

  // Stylized telemetry equalizer bars & geometric racing emblem
  for (let i = 0; i < 14; i++) {
    const bh = 42 + ((i * 37) % 110);
    g.fillStyle = i % 3 === 0 ? '#00e8ff' : i % 3 === 1 ? '#ff2c9c' : '#ffcf54';
    g.fillRect(26 + i * 33, 320 - bh, 22, bh);
  }

  // Lower fictional sponsor & racing broadcast ticker
  g.fillStyle = '#0c233a';
  g.fillRect(22, 344, 468, 120);
  g.strokeStyle = '#00e8ff';
  g.lineWidth = 4;
  g.strokeRect(22, 344, 468, 120);
  g.fillStyle = '#ffdf78';
  g.font = 'italic 900 54px Arial';
  g.fillText('APEX // 01  VOLTIDE', 38, 404, 436);
  g.fillStyle = '#7cf8ff';
  g.font = 'bold 28px monospace';
  g.fillText('LIVE SECTOR 01  //  BAY CUP 2045', 38, 446, 436);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Builds the dynamic C1 Shinkai Bay entertainment-district layer:
 * 1. Synchronized 2-face wrap-around animated LED display on the Akiba J2 corner `(211, -124)`
 *    (retained on Low graphics as a crisp static illuminated corner screen).
 * 2. Fine midnight rain streaks in downtown/Akiba/waterfront light pools (strictly cut out of
 *    `bayTunnel`, scaled by `RENDER.nightGlow` so daylight stays clear and traffic stays readable)
 *    plus rising Akiba street vent steam plumes (`!low`).
 */
export function buildShinkaiDynamicGroup(
  clock: THREE.IUniform<number>,
  low: boolean,
  lapMode: THREE.IUniform<number> = { value: 0 },
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Shinkai dynamic scenes';

  // 1. Wrap-around synchronized animated LED advertising display at Akiba J2 corner (211, -124)
  //    West face at x = 204.32 (facing -X down `akibaWest`: screen-left = North `cz - 6.4`, screen-right = South `cz + 6.0`)
  //    North face at z = -130.68 (facing -Z toward `j2Turn`/`akibaNorth`: screen-left = East `cx + 6.0`, screen-right = West `cx - 6.4`)
  const cx = 211;
  const cz = -124;
  const y0 = 7.4;
  const y1 = 24.2;
  const pos = new Float32Array([
    // West face (-X normal, u=0 at North cz-6.4 -> u=1 at South cz+6.0)
    cx - 6.68, y0, cz - 6.4,  cx - 6.68, y0, cz + 6.0,  cx - 6.68, y1, cz + 6.0,
    cx - 6.68, y0, cz - 6.4,  cx - 6.68, y1, cz + 6.0,  cx - 6.68, y1, cz - 6.4,
    // North face (-Z normal, u=0 at East cx+6.0 -> u=1 at West cx-6.4)
    cx + 6.0, y0, cz - 6.68,  cx - 6.4, y0, cz - 6.68,  cx - 6.4, y1, cz - 6.68,
    cx + 6.0, y0, cz - 6.68,  cx - 6.4, y1, cz - 6.68,  cx + 6.0, y1, cz - 6.68,
  ]);
  const uv = new Float32Array([
    0, 0,  1, 0,  1, 1,
    0, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  1, 1,
    0, 0,  1, 1,  0, 1,
  ]);
  const screenGeo = new THREE.BufferGeometry();
  screenGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  screenGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  screenGeo.computeVertexNormals();

  const tex = createAkibaDisplayTexture();
  const screenMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    ...(tex ? { map: tex } : {}),
    side: THREE.DoubleSide,
  });
  if (tex) screenMat.addEventListener('dispose', () => tex.dispose());

  if (!low) {
    screenMat.customProgramCacheKey = () => 'shinkai-akiba-corner-screen-v2';
    screenMat.onBeforeCompile = shader => {
      shader.uniforms.uClock = clock;
      shader.uniforms.uLapMode = lapMode;
      shader.fragmentShader =
        'uniform float uClock;\nuniform float uLapMode;\n' +
        shader.fragmentShader.replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          {
            float mode = mod(floor(uLapMode + 0.5), 3.0);
            float sweepRate = mode < 0.5 ? 0.42 : (mode < 1.5 ? 0.72 : 1.05);
            float sweep = fract(vMapUv.y * (1.4 + mode * 0.35) - uClock * sweepRate);
            float scan = 0.86 + 0.14 * sin(vMapUv.y * 120.0 - uClock * (8.0 + mode * 3.0));
            float pulse = smoothstep(0.0, 0.14, sweep) * (1.0 - smoothstep(0.14, 0.34, sweep));
            vec3 colA = mode < 0.5 ? vec3(0.0, 0.92, 1.0) : (mode < 1.5 ? vec3(1.0, 0.78, 0.18) : vec3(1.0, 0.24, 0.68));
            vec3 colB = mode < 0.5 ? vec3(1.0, 0.20, 0.62) : (mode < 1.5 ? vec3(0.0, 0.95, 0.88) : vec3(1.0, 0.86, 0.25));
            vec3 accent = mix(colA, colB, 0.5 + 0.5 * sin(uClock * (1.15 + mode * 0.65) + vMapUv.x * (3.14 + mode * 1.4)));
            float bannerBand = step(0.84, vMapUv.y) * smoothstep(0.4, 0.95, sin(uClock * 4.2 + vMapUv.x * 6.28) * 0.5 + 0.5);
            float cutBoost = mode < 0.5 ? 0.0 : (mode < 1.5 ? 0.22 : 0.34);
            diffuseColor.rgb = diffuseColor.rgb * scan + accent * (pulse * (0.42 + cutBoost) + bannerBand * cutBoost);
          }`,
        );
    };
  } else {
    // Low graphics: subtle lap-sequence tint variation without custom shader overhead
    const baseCol = new THREE.Color(0xffffff);
    const lap2Col = new THREE.Color(0xfff0d4);
    const lap3Col = new THREE.Color(0xffd8f0);
    screenMat.onBeforeCompile = () => {};
    screenMat.userData.lapMode = lapMode;
    const origUpdate = () => {
      const m = Math.round(lapMode.value) % 3;
      screenMat.color.copy(m === 0 ? baseCol : m === 1 ? lap2Col : lap3Col);
    };
    screenMat.userData.syncLapMode = origUpdate;
  }
  const screenMesh = new THREE.Mesh(screenGeo, screenMat);
  screenMesh.name = 'Shinkai Akiba Corner Display';
  screenMesh.userData.disposeMaterial = true;
  screenMesh.userData.lapMode = lapMode;
  screenMesh.castShadow = false;
  if (low) {
    screenMesh.onBeforeRender = () => {
      (screenMat.userData.syncLapMode as (() => void) | undefined)?.();
    };
  }
  group.add(screenMesh);

  // 2. Fine midnight rain streaks in light pools (cut under cover inside `bayTunnel`!) + rising alley vent steam
  if (!low) {
    const rainPos: number[] = [];
    const rainSeed: number[] = [];
    // Light-pool zones along Shinkai Blvd, Akiba West/North, Waterfront & Docks — NEVER inside `bayTunnel` (`x in [34, 182], z in [-58, -22]`)!
    const rainZones: readonly [number, number, number, number, number][] = [
      [0, 60, 22, 130, 120],       // shinkaiBlvd start & light pools
      [115, -146, 72, 18, 110],    // akibaWest neon corridor
      [222, -230, 18, 56, 90],     // akibaNorth crossing
      [-76, 308, 48, 18, 80],      // waterfrontS promenade
      [-192, 410, 44, 42, 70],     // pierHairpin dock lights
    ];
    for (let zi = 0; zi < rainZones.length; zi++) {
      const [zx, zz, rx, rz, count] = rainZones[zi];
      for (let i = 0; i < count; i++) {
        const h1 = groundHash(zi * 97 + i, 1, 7);
        const h2 = groundHash(zi * 97 + i, 2, 13);
        const h3 = groundHash(zi * 97 + i, 3, 29);
        const wx = zx + (h1 - 0.5) * 2 * rx;
        const wz = zz + (h2 - 0.5) * 2 * rz;
        // Strict roof/tunnel exclusion: never rain inside `bayTunnel` (`x in [34, 182], z in [-58, -22]`)
        if (wx >= 34 && wx <= 182 && wz >= -58 && wz <= -22) continue;
        const wy = 1.5 + h3 * 16.0;
        const streakH = 1.15;
        const w = 0.045;
        // Thin vertical slanted ribbon (2 triangles)
        rainPos.push(
          wx - w, wy, wz,  wx + w, wy, wz,  wx + w + 0.08, wy + streakH, wz,
          wx - w, wy, wz,  wx + w + 0.08, wy + streakH, wz,  wx - w + 0.08, wy + streakH, wz,
        );
        for (let k = 0; k < 6; k++) rainSeed.push(h3);
      }
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.Float32BufferAttribute(rainPos, 3));
    rainGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(rainSeed, 1));
    const rainUniforms = { uClock: clock, uNightGlow: { value: RENDER.nightGlow } };
    const rainMat = new THREE.MeshBasicMaterial({
      color: 0xaeeeff,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    rainMat.customProgramCacheKey = () => 'shinkai-midnight-rain-v1';
    rainMat.onBeforeCompile = shader => {
      shader.uniforms.uClock = rainUniforms.uClock;
      shader.uniforms.uNightGlow = rainUniforms.uNightGlow;
      shader.vertexShader =
        'attribute float aSeed;\nuniform float uClock;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float drop = fract(aSeed - uClock * 1.45) * 16.5;
          transformed.y = 0.8 + mod(transformed.y + drop, 16.5);`,
        );
      shader.fragmentShader =
        'uniform float uNightGlow;\n' +
        shader.fragmentShader.replace(
          '#include <dithering_fragment>',
          `gl_FragColor.a *= mix(0.0, 1.0, smoothstep(0.18, 0.72, uNightGlow));
          #include <dithering_fragment>`,
        );
    };
    const rainMesh = new THREE.Mesh(rainGeo, rainMat);
    rainMesh.name = 'Shinkai Midnight Rain';
    rainMesh.userData.disposeMaterial = true;
    rainMesh.castShadow = false;
    rainMesh.frustumCulled = false;
    rainMesh.onBeforeRender = () => {
      rainUniforms.uNightGlow.value = RENDER.nightGlow;
    };
    group.add(rainMesh);

    // 3. Rising warm-lit exhaust vent steam plumes near Akiba shop alleys & corner building
    const steamSites: readonly [number, number, number][] = [
      [204.2, 1.2, -118.4], // Akiba J2 corner kitchen exhaust
      [152.0, 1.0, -135.5], // Akiba West south shop alley
      [88.0, 1.0, -156.5],  // Akiba West north alley
      [211.0, 1.0, -218.0], // Akiba North ramen vent
      [233.0, 1.0, -252.0], // Akiba North east vent
    ];
    const steamPos: number[] = [];
    const steamPhase: number[] = [];
    for (let si = 0; si < steamSites.length; si++) {
      const [sx, sy, sz] = steamSites[si];
      for (let p = 0; p < 3; p++) {
        const ph = (si * 0.23 + p * 0.33) % 1;
        const r = 1.25;
        steamPos.push(
          sx - r, sy, sz,  sx + r, sy, sz,  sx + r, sy + 2.4, sz,
          sx - r, sy, sz,  sx + r, sy + 2.4, sz,  sx - r, sy + 2.4, sz,
        );
        for (let k = 0; k < 6; k++) steamPhase.push(ph);
      }
    }
    const steamGeo = new THREE.BufferGeometry();
    steamGeo.setAttribute('position', new THREE.Float32BufferAttribute(steamPos, 3));
    steamGeo.setAttribute('aPhase', new THREE.Float32BufferAttribute(steamPhase, 1));
    const steamMat = new THREE.MeshBasicMaterial({
      color: 0xd8eef8,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    steamMat.customProgramCacheKey = () => 'shinkai-vent-steam-v1';
    steamMat.onBeforeCompile = shader => {
      shader.uniforms.uClock = clock;
      shader.vertexShader =
        'attribute float aPhase;\nvarying float vSteamT;\nuniform float uClock;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float t = fract(aPhase + uClock * 0.22);
          vSteamT = t;
          transformed.y += t * 5.8;
          transformed.x += sin(uClock * 1.4 + aPhase * 6.28) * t * 0.65;`,
        );
      shader.fragmentShader =
        'varying float vSteamT;\n' +
        shader.fragmentShader.replace(
          '#include <dithering_fragment>',
          `gl_FragColor.a *= sin(vSteamT * 3.14159);
          #include <dithering_fragment>`,
        );
    };
    const steamMesh = new THREE.Mesh(steamGeo, steamMat);
    steamMesh.name = 'Shinkai Akiba Vent Steam';
    steamMesh.userData.disposeMaterial = true;
    steamMesh.castShadow = false;
    steamMesh.frustumCulled = false;
    group.add(steamMesh);
  }

  return group;
}
