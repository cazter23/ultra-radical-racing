// Daytime Neo-Tokyo city dressing around a route: street-front megablocks, a taller back row,
// distant skyline, street lamps, highway sign gantries, elevated transit skytubes and pavement.
// Visual only: no colliders, nothing the fixed step reads. Browser-only (Three.js scene).
//
// Building materials, sculpted geometries, prefabs and signage live in dedicated track-agnostic
// modules (buildingMaterials.ts, buildingGeometry.ts, buildingPrefabs.ts, cityProps.ts) so the
// future 3D elevated city circuits can reuse the exact same architecture kit.
import * as THREE from 'three';
import { RENDER } from './renderConfig';
import { glow } from '../track/trackMesh';
import type { Track } from '../track/Track';
import type { BarrierRun } from '../track/route';
import {
  createBuildingBoxGeometry,
  createBuildingMaterials,
  seeded,
  updateBuildingMaterials,
  type BuildingMaterials,
} from './buildingMaterials';
import {
  createChamferedBuildingGeometry,
  createCylinderBuildingGeometry,
  createFinCrownGeometry,
  createTaperedBuildingGeometry,
  createTrussBayGeometry,
  createWedgeBuildingGeometry,
} from './buildingGeometry';
import {
  emitNeoTokyoBuilding,
  emitTransitSkytube,
  NEON_PALETTE,
  type BoxInstance,
  type BuildingBoxInstance,
  type CityBatches,
  type VariantBoxInstance,
} from './buildingPrefabs';
import {
  createCityPropMaterials,
  createVariantBoxGeometry,
  updateCityPropMaterials,
  type CityPropMaterials,
  type PropVariant,
} from './cityProps';

export { seeded };

const LAMP_WARM = 0xe8eff8;
const LAMP_COOL = 0xd2e4f8;

// ---- occupancy grid: what's road, what's a building ------------------------------------------

const CELL = 1.5; // m
const STEP = 0.6; // m between test points; under half a cell so no cell is skipped
const ROAD = 1; // road and wall collider bands, out to the walls' outer faces
const CLEAR = 2; // a margin beyond the outer faces that buildings keep clear of
const TAKEN = 4; // a building, pole or pillar (marked one cell wider so neighbours never touch)

class Occupancy {
  readonly bits: Uint8Array;
  readonly w: number;
  readonly h: number;
  constructor(readonly x0: number, readonly z0: number, x1: number, z1: number) {
    this.w = Math.ceil((x1 - x0) / CELL);
    this.h = Math.ceil((z1 - z0) / CELL);
    this.bits = new Uint8Array(this.w * this.h);
  }
  private cell(x: number, z: number) {
    const i = Math.floor((x - this.x0) / CELL);
    const j = Math.floor((z - this.z0) / CELL);
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i;
  }
  has(x: number, z: number, mask: number) {
    const c = this.cell(x, z);
    return c >= 0 && (this.bits[c] & mask) !== 0;
  }
  mark(x: number, z: number, bit: number, dilate = false) {
    if (!dilate) {
      const c = this.cell(x, z);
      if (c >= 0) this.bits[c] |= bit;
      return;
    }
    for (let dz = -CELL; dz <= CELL; dz += CELL) for (let dx = -CELL; dx <= CELL; dx += CELL) this.mark(x + dx, z + dz, bit);
  }
}

/** Calls `fn` on points covering a rectangle (centre, unit along-axis a, half extents). Stops on false. */
function rectPoints(cx: number, cz: number, ax: number, az: number, hw: number, hd: number, fn: (x: number, z: number) => boolean | void) {
  const nu = Math.max(1, Math.ceil((2 * hw) / STEP));
  const nv = Math.max(1, Math.ceil((2 * hd) / STEP));
  for (let iu = 0; iu <= nu; iu++) {
    const u = -hw + (2 * hw * iu) / nu;
    for (let iv = 0; iv <= nv; iv++) {
      const v = -hd + (2 * hd * iv) / nv;
      if (fn(cx + ax * u - az * v, cz + az * u + ax * v) === false) return false;
    }
  }
  return true;
}

// ---- instance buffers ---------------------------------------------------------------------------

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, boxes: BoxInstance[]) {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, boxes.length));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  boxes.forEach((b, i) => {
    q.setFromAxisAngle(up, b.yaw);
    mesh.setMatrixAt(i, m.compose(p.set(b.x, b.y, b.z), q, s.set(b.sx, b.sy, b.sz)));
    if (b.color) mesh.setColorAt(i, b.color);
  });
  mesh.count = boxes.length;
  mesh.computeBoundingSphere();
  return mesh;
}

// ---- shared materials (built once, kept across rebuilds) ----------------------------------------

let materials: BuildingMaterials | null = null;
let propMaterials: CityPropMaterials | null = null;

// ---- route helpers ------------------------------------------------------------------------------

const sampleS = (track: Track, i: number) => (track.sampleS ? track.sampleS[i] : i * track.ds);

function indexAtS(track: Track, s: number) {
  const w = track.wrapS(s);
  if (!track.sampleS) return Math.round(w / track.ds) % track.n;
  let lo = 0;
  let hi = track.n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track.sampleS[mid] < w) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

const runOf = (track: Track, side: 1 | -1) => track.barriers.find(r => r.side === side)!;
const outerOf = (p: BarrierRun['points'][number]) => Math.abs(p.offset) + p.thickness;

/** Smallest gap from (x, z) to any section's wall outer face (negative = inside a road band). */
function roadClearance(track: Track, x: number, z: number) {
  const left = runOf(track, -1).points;
  const right = runOf(track, 1).points;
  let best = Infinity;
  for (let k = 0; k < track.n; k++) {
    const dx = x - track.px[k];
    const dz = z - track.pz[k];
    const lat = -dx * track.tz[k] + dz * track.tx[k];
    const d = Math.hypot(dx, dz) - outerOf(lat >= 0 ? right[k] : left[k]);
    if (d < best) best = d;
  }
  return best;
}

/** Street-front setback for the road half-width on this side: tight streets get close buildings. */
const setbackAt = (p: BarrierRun['points'][number]) =>
  RENDER.citySetback + RENDER.citySetbackPerWidth * Math.max(0, Math.abs(p.offset) - 0.4 - 7);

// ---- the build ----------------------------------------------------------------------------------

interface Ctx extends CityBatches {
  track: Track;
  rnd: () => number;
  grid: Occupancy;
  buildings: BuildingBoxInstance[];
  chamfered: BuildingBoxInstance[];
  cylinders: BuildingBoxInstance[];
  tapered: BuildingBoxInstance[];
  wedges: BuildingBoxInstance[];
  dark: BoxInstance[];
  trusses: BoxInstance[];
  fins: BoxInstance[];
  glow: BoxInstance[];
  pools: BoxInstance[];
  gantrySigns: VariantBoxInstance[];
  signs: VariantBoxInstance[];
}

const neon = (rnd: () => number, k = 1) =>
  glow(NEON_PALETTE[Math.floor(rnd() * NEON_PALETTE.length)], RENDER.neonBrightness * k * (0.85 + rnd() * 0.3));

function rasterRoad(ctx: Ctx, clear: number) {
  const { track, grid } = ctx;
  for (const run of track.barriers) {
    for (let i = 0; i < track.n; i++) {
      const j = (i + 1) % track.n;
      const a = run.points[i];
      const b = run.points[j];
      const steps = Math.max(1, Math.ceil(Math.hypot(track.px[j] - track.px[i], track.pz[j] - track.pz[i]) / STEP));
      for (let k = 0; k < steps; k++) {
        const f = k / steps;
        const cx = track.px[i] + (track.px[j] - track.px[i]) * f;
        const cz = track.pz[i] + (track.pz[j] - track.pz[i]) * f;
        let nx = a.nx + (b.nx - a.nx) * f;
        let nz = a.nz + (b.nz - a.nz) * f;
        const len = Math.hypot(nx, nz);
        nx /= len;
        nz /= len;
        const out = outerOf(a) + (outerOf(b) - outerOf(a)) * f;
        for (let l = 0; l <= out + clear + STEP; l += STEP) {
          grid.mark(cx + nx * Math.min(l, out + clear), cz + nz * Math.min(l, out + clear), l <= out ? ROAD : CLEAR);
        }
      }
    }
  }
}

/** Places one building if its footprint is clear; returns false otherwise. `nx, nz` points away from the road. */
function tryBuilding(
  ctx: Ctx,
  fx: number,
  fz: number,
  tx: number,
  tz: number,
  nx: number,
  nz: number,
  w: number,
  d: number,
  h: number,
  row: 0 | 1 | 2,
) {
  const { grid } = ctx;
  const cx = fx + nx * (d / 2);
  const cz = fz + nz * (d / 2);
  const free = rectPoints(cx, cz, tx, tz, w / 2, d / 2, (x, z) => !grid.has(x, z, ROAD | CLEAR | TAKEN));
  if (!free) return false;
  rectPoints(cx, cz, tx, tz, w / 2, d / 2, (x, z) => grid.mark(x, z, TAKEN, true));
  emitNeoTokyoBuilding(ctx, {
    cx,
    y0: 0,
    cz,
    yaw: Math.atan2(tx, tz),
    tx,
    tz,
    nx,
    nz,
    w,
    d,
    h,
    row,
    rnd: ctx.rnd,
  });
  return true;
}

/** One row of buildings along a wall's outer face. Row 0 is the street front; row 1 sits behind it. */
function streetRow(ctx: Ctx, run: BarrierRun, row: 0 | 1) {
  const { track, rnd } = ctx;
  const pts = run.points;
  const n = pts.length;
  const ox = new Float64Array(n);
  const oz = new Float64Array(n);
  const L = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    ox[i] = pts[i].x + pts[i].nx * pts[i].thickness;
    oz[i] = pts[i].z + pts[i].nz * pts[i].thickness;
    if (i > 0) L[i] = L[i - 1] + Math.hypot(ox[i] - ox[i - 1], oz[i] - oz[i - 1]);
  }
  L[n] = L[n - 1] + Math.hypot(ox[0] - ox[n - 1], oz[0] - oz[n - 1]);
  const at = (s: number) => {
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (L[mid] <= s) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };

  const hMin = RENDER.cityHeightMin * (row ? 1.6 : 1);
  const hMax = RENDER.cityHeightMax * (row ? 1.7 : 1);
  let cursor = rnd() * 8;
  while (cursor < L[n] - 6) {
    const w = row ? 14 + rnd() * 22 : 9 + rnd() * 19;
    const d = row ? 14 + rnd() * 18 : 10 + rnd() * 14;
    const h = hMin + (hMax - hMin) * Math.pow(rnd(), row ? 1.3 : 1.7);
    const gap = 0.8 + rnd() * 4;
    if (rnd() > RENDER.cityDensity) {
      cursor += w * 0.7 + gap;
      continue;
    }
    let placed = 0;
    for (const [ww, dd] of [[w, d], [w * 0.55, d * 0.7]]) {
      const i = at(cursor + ww / 2);
      const p = pts[i];
      const set = setbackAt(p) + (row ? 27 + rnd() * 6 : 0);
      if (tryBuilding(ctx, ox[i] + p.nx * set, oz[i] + p.nz * set, track.tx[i], track.tz[i], p.nx, p.nz, ww, dd, h, row)) {
        placed = ww;
        break;
      }
    }
    cursor += placed ? placed + gap : 3;
  }
}

/** Start/finish gantry position from trackMesh, so lamps, sign gantries and skytubes keep clear of it. */
function archS(track: Track) {
  return [track.wrapS(track.startS)];
}

function nearAny(track: Track, s: number, list: number[], gap: number) {
  return list.some(t => {
    const d = Math.abs(track.wrapS(s) - t);
    return Math.min(d, track.length - d) < gap;
  });
}

function gantries(ctx: Ctx, arches: number[]) {
  const { track, rnd, grid } = ctx;
  const placed: number[] = [];
  const left = runOf(track, -1).points;
  const right = runOf(track, 1).points;
  for (let s = track.startS + 60; s < track.startS + track.length - 60; s += 10) {
    if (nearAny(track, s, placed, RENDER.gantrySpacing) || nearAny(track, s, arches, 45)) continue;
    let straight = true;
    for (let ds = -20; ds <= 20 && straight; ds += 5) {
      if (Math.abs(track.curvature[indexAtS(track, s + ds)]) > 1 / 260) straight = false;
    }
    if (!straight) continue;
    const i = indexAtS(track, s);
    const x = track.px[i];
    const z = track.pz[i];
    const tx = track.tx[i];
    const tz = track.tz[i];
    const rx = -tz;
    const rz = tx;
    const L = outerOf(left[i]) + 0.9;
    const R = outerOf(right[i]) + 0.9;
    const pillars = [[x - rx * L, z - rz * L], [x + rx * R, z + rz * R]];
    if (pillars.some(([px, pz]) => roadClearance(track, px, pz) < 0.4 || grid.has(px, pz, TAKEN))) continue;
    const yaw = Math.atan2(tx, tz);
    const H = 9;
    for (const [px, pz] of pillars) {
      ctx.dark.push({ x: px, y: H / 2, z: pz, yaw, sx: 0.8, sy: H, sz: 0.8 });
      grid.mark(px, pz, TAKEN, true);
    }
    const mid = (R - L) / 2;
    const span = L + R;
    ctx.dark.push({ x: x + rx * mid, y: H, z: z + rz * mid, yaw, sx: span + 0.8, sy: 0.9, sz: 0.9 });
    ctx.glow.push({ x: x + rx * mid, y: H - 0.5, z: z + rz * mid, yaw, sx: span, sy: 0.12, sz: 0.14, color: neon(rnd, 0.9) });
    const panels = span > 32 ? 3 : 2;
    for (let k = 0; k < panels; k++) {
      const lat = -L + 2.5 + ((span - 5) * (k + 0.5)) / panels;
      neon(rnd); // preserve seeded PRNG sequence while styling highway signs green
      const variant = ((placed.length * 2 + k) % 4) as PropVariant;
      ctx.gantrySigns.push({
        x: x + rx * lat,
        y: H - 1.65,
        z: z + rz * lat,
        yaw,
        sx: Math.min(5.6, span / panels - 1.1),
        sy: 1.95,
        sz: 0.18,
        variant,
      });
    }
    placed.push(track.wrapS(s));
  }
  return placed;
}

/** Places elevated enclosed Neo-Tokyo transit skytubes high above straightaways (zero RNG side-effects). */
function skytubes(ctx: Ctx, avoid: number[]) {
  if (!RENDER.skytubes || RENDER.buildingDetail < 1) return;
  const { track } = ctx;
  const placed: number[] = [];
  const left = runOf(track, -1).points;
  const right = runOf(track, 1).points;
  const spacing = 420;
  for (let s = track.startS + 140; s < track.startS + track.length - 80; s += 15) {
    if (nearAny(track, s, placed, spacing) || nearAny(track, s, avoid, 55)) continue;
    let straight = true;
    for (let ds = -24; ds <= 24 && straight; ds += 6) {
      if (Math.abs(track.curvature[indexAtS(track, s + ds)]) > 1 / 220) straight = false;
    }
    if (!straight) continue;
    const i = indexAtS(track, s);
    const x = track.px[i];
    const z = track.pz[i];
    const tx = track.tx[i];
    const tz = track.tz[i];
    const rx = -tz;
    const rz = tx;
    const L = outerOf(left[i]) + 2.75;
    const R = outerOf(right[i]) + 2.75;
    if (roadClearance(track, x - rx * L, z - rz * L) < 1.5 || roadClearance(track, x + rx * R, z + rz * R) < 1.5) continue;
    emitTransitSkytube(ctx, {
      x,
      y0: 0,
      z,
      yaw: Math.atan2(tx, tz),
      rx,
      rz,
      leftPier: L,
      rightPier: R,
      clearanceY: 15.2 + (placed.length % 2) * 2.2,
      accentHex: placed.length % 2 === 0 ? NEON_PALETTE[0] : NEON_PALETTE[1],
    });
    placed.push(track.wrapS(s));
  }
}

function lamps(ctx: Ctx, avoid: number[]) {
  const { track, grid } = ctx;
  for (const side of [-1, 1] as const) {
    const pts = runOf(track, side).points;
    let count = 0;
    for (let s = side === 1 ? RENDER.lampSpacing / 2 : 0; s < track.length; s += RENDER.lampSpacing) {
      if (nearAny(track, s, avoid, 8)) continue;
      const i = indexAtS(track, s);
      const p = pts[i];
      const reach = p.thickness + 0.6;
      const bx = p.x + p.nx * reach;
      const bz = p.z + p.nz * reach;
      if (roadClearance(track, bx, bz) < 0.3 || grid.has(bx, bz, TAKEN)) continue;
      grid.mark(bx, bz, TAKEN, true);
      const yaw = Math.atan2(track.tx[i], track.tz[i]);
      const H = 8.5;
      const arm = reach + 1.1;
      ctx.dark.push({ x: bx, y: H / 2, z: bz, yaw, sx: 0.22, sy: H, sz: 0.22 });
      ctx.dark.push({ x: bx - p.nx * (arm / 2), y: H - 0.1, z: bz - p.nz * (arm / 2), yaw, sx: arm, sy: 0.15, sz: 0.15 });
      const hx = bx - p.nx * (arm - 0.5);
      const hz = bz - p.nz * (arm - 0.5);
      const hex = count++ % 5 === 4 ? LAMP_COOL : LAMP_WARM;
      ctx.glow.push({ x: hx, y: H - 0.28, z: hz, yaw, sx: 1, sy: 0.16, sz: 0.45, color: glow(hex, RENDER.lampBrightness) });
      ctx.pools.push({ x: hx, y: 0.05, z: hz, yaw, sx: 16, sy: 1, sz: 16, color: new THREE.Color(hex).multiplyScalar(RENDER.lampPoolStrength) });
    }
  }
}

function skyline(ctx: Ctx, minX: number, minZ: number, maxX: number, maxZ: number) {
  const { track, rnd, grid } = ctx;
  const want = Math.round(240 * RENDER.cityDensity);
  const yaw0 = 0.3;
  let placed = 0;
  for (let tries = 0; tries < want * 6 && placed < want; tries++) {
    const x = minX + rnd() * (maxX - minX);
    const z = minZ + rnd() * (maxZ - minZ);
    const w = 16 + rnd() * 26;
    const d = 16 + rnd() * 26;
    const yaw = yaw0 + (rnd() < 0.5 ? 0 : Math.PI / 2);
    const h = (30 + 120 * Math.pow(rnd(), 1.3)) * (RENDER.cityHeightMax / 55);
    const ax = Math.sin(yaw);
    const az = Math.cos(yaw);
    if (roadClearance(track, x, z) < 45 + Math.max(w, d) / 2) continue;
    if (!rectPoints(x, z, ax, az, w / 2, d / 2, (px, pz) => !grid.has(px, pz, ROAD | CLEAR | TAKEN))) continue;
    rectPoints(x, z, ax, az, w / 2, d / 2, (px, pz) => grid.mark(px, pz, TAKEN, true));
    emitNeoTokyoBuilding(ctx, {
      cx: x,
      y0: 0,
      cz: z,
      yaw,
      tx: ax,
      tz: az,
      nx: -az,
      nz: ax,
      w,
      d,
      h,
      row: 2,
      rnd,
    });
    placed++;
  }
}

/** Pavement from each wall's inner face out to the street-front building line. One merged mesh. */
function pavement(track: Track) {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (const run of track.barriers) {
    const base = pos.length / 3;
    for (let i = 0; i <= track.n; i++) {
      const p = run.points[i % track.n];
      const out = p.thickness + setbackAt(p);
      const v = (i < track.n ? sampleS(track, i) : track.length) / 4;
      pos.push(p.x, -0.04, p.z, p.x + p.nx * out, -0.04, p.z + p.nz * out);
      uv.push(0, v, out / 4, v);
    }
    for (let i = 0; i < track.n; i++) {
      const a = base + i * 2;
      if (run.side === 1) idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      else idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// ---- public API ---------------------------------------------------------------------------------

let current: { scene: THREE.Scene; track: Track; group: THREE.Group } | null = null;
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const poolGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const trussGeo = createTrussBayGeometry();
const finGeo = createFinCrownGeometry();
const sharedGeos = new Set<THREE.BufferGeometry>([boxGeo, poolGeo, trussGeo, finGeo]);

/** Builds the city around `track` and adds it to `scene`. Replaces a previous build. */
export function buildCity(scene: THREE.Scene, track: Track) {
  materials ??= createBuildingMaterials();
  propMaterials ??= createCityPropMaterials();
  if (current) {
    current.scene.remove(current.group);
    current.group.traverse(o => {
      if (o instanceof THREE.InstancedMesh) {
        if (!sharedGeos.has(o.geometry)) o.geometry.dispose();
        o.dispose();
      } else if (o instanceof THREE.Mesh && !sharedGeos.has(o.geometry)) {
        o.geometry.dispose();
      }
    });
  }

  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < track.n; i++) {
    minX = Math.min(minX, track.px[i]);
    maxX = Math.max(maxX, track.px[i]);
    minZ = Math.min(minZ, track.pz[i]);
    maxZ = Math.max(maxZ, track.pz[i]);
  }
  const margin = 520;
  const ctx: Ctx = {
    track,
    rnd: seeded(RENDER.citySeed),
    grid: new Occupancy(minX - margin, minZ - margin, maxX + margin, maxZ + margin),
    buildings: [],
    chamfered: [],
    cylinders: [],
    tapered: [],
    wedges: [],
    dark: [],
    trusses: [],
    fins: [],
    glow: [],
    pools: [],
    gantrySigns: [],
    signs: [],
  };
  rasterRoad(ctx, 1.2);
  const arches = archS(track);
  const overhead = gantries(ctx, arches);
  lamps(ctx, [...arches, ...overhead]);
  const layers = Math.round(RENDER.cityLayers);
  for (const run of track.barriers) streetRow(ctx, run, 0);
  if (layers >= 2) for (const run of track.barriers) streetRow(ctx, run, 1);
  if (layers >= 3) skyline(ctx, minX - 450, minZ - 450, maxX + 450, maxZ + 450);
  skytubes(ctx, [...arches, ...overhead]);

  const group = new THREE.Group();
  group.name = 'city';
  group.add(new THREE.Mesh(pavement(track), materials.pavement));
  if (ctx.buildings.length) {
    const buildingGeo = createBuildingBoxGeometry(ctx.buildings.map(b => b.style));
    group.add(instanced(buildingGeo, materials.facade, ctx.buildings));
  }
  if (ctx.chamfered.length) {
    const chamferGeo = createChamferedBuildingGeometry(ctx.chamfered.map(b => b.style));
    group.add(instanced(chamferGeo, materials.facade, ctx.chamfered));
  }
  if (ctx.cylinders.length) {
    const cylGeo = createCylinderBuildingGeometry(ctx.cylinders.map(b => b.style));
    group.add(instanced(cylGeo, materials.facade, ctx.cylinders));
  }
  if (ctx.tapered.length) {
    const tapGeo = createTaperedBuildingGeometry(ctx.tapered.map(b => b.style));
    group.add(instanced(tapGeo, materials.facade, ctx.tapered));
  }
  if (ctx.wedges.length) {
    const wedgeGeo = createWedgeBuildingGeometry(ctx.wedges.map(b => b.style));
    group.add(instanced(wedgeGeo, materials.facade, ctx.wedges));
  }
  for (const [boxes, geo, mat] of [
    [ctx.dark, boxGeo, materials.dark],
    [ctx.trusses, trussGeo, materials.dark],
    [ctx.fins, finGeo, materials.dark],
    [ctx.glow, boxGeo, materials.glow],
    [ctx.pools, poolGeo, materials.pool],
  ] as const) {
    if (boxes.length) group.add(instanced(geo, mat, boxes));
  }
  if (ctx.gantrySigns.length) {
    const gGeo = createVariantBoxGeometry(ctx.gantrySigns.map(b => b.variant));
    group.add(instanced(gGeo, propMaterials.gantrySign, ctx.gantrySigns));
  }
  if (ctx.signs.length) {
    const sGeo = createVariantBoxGeometry(ctx.signs.map(b => b.variant));
    const sMesh = instanced(sGeo, propMaterials.streetSign, ctx.signs);
    sMesh.renderOrder = 3;
    group.add(sMesh);
  }
  group.userData.counts = {
    buildings: ctx.buildings.length,
    chamfered: ctx.chamfered.length,
    cylinders: ctx.cylinders.length,
    tapered: ctx.tapered.length,
    wedges: ctx.wedges.length,
    dark: ctx.dark.length,
    trusses: ctx.trusses.length,
    fins: ctx.fins.length,
    glow: ctx.glow.length,
    lamps: ctx.pools.length,
    gantries: overhead.length,
    gantrySigns: ctx.gantrySigns.length,
    signs: ctx.signs.length,
  };
  scene.add(group);
  current = { scene, track, group };
  return group;
}

/** Rebuilds the last city with the current RENDER values (tuning panel). */
export function rebuildCity() {
  if (current) buildCity(current.scene, current.track);
}

/** Pushes live material values (glass, interior parallax, relief, specular, signs) without a rebuild. */
export function refreshCityMaterials() {
  if (materials) updateBuildingMaterials(materials);
  if (propMaterials) updateCityPropMaterials(propMaterials);
}
