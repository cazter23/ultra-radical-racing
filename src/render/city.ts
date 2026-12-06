// Neon city dressing around a route: street-front buildings, a taller back row, a distant skyline,
// street lamps, sign gantries over straights and pavement beyond the walls. Visual only: no
// colliders, nothing the fixed step reads. Browser-only (canvas textures, Three.js scene).
//
// Placement is seeded from RENDER.citySeed (never Math.random), so every load looks the same.
// Everything shares a handful of materials and draws as six instanced/merged meshes.
import * as THREE from 'three';
import { RENDER } from './renderConfig';
import { TRACK } from '../track/trackConfig';
import { glow } from '../track/trackMesh';
import type { Track } from '../track/Track';
import type { BarrierRun } from '../track/route';
import {
  createBuildingBoxGeometry,
  createBuildingMaterials,
  seeded,
  updateBuildingMaterials,
  type BuildingMaterials,
  type BuildingStyle,
} from './buildingMaterials';
import {
  createCityPropMaterials,
  createVariantBoxGeometry,
  updateCityPropMaterials,
  type CityPropMaterials,
  type PropVariant,
} from './cityProps';

export { seeded };

const NEON = [0x00e8ff, 0xff36c6, 0x76ff4a, 0xff9a28, 0x38b8ff];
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
  // across axis b = (-az, ax)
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

interface Box { x: number; y: number; z: number; yaw: number; sx: number; sy: number; sz: number; color?: THREE.Color }
interface BuildingBox extends Box { style: BuildingStyle }
interface VariantBox extends Box { variant: PropVariant }

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, boxes: Box[]) {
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

// ---- shared materials (built once, kept across rebuilds; see buildingMaterials.ts & cityProps.ts)

let materials: BuildingMaterials | null = null;
let propMaterials: CityPropMaterials | null = null;

// ---- route helpers ------------------------------------------------------------------------------

/** Distance along the route of sample i. */
const sampleS = (track: Track, i: number) => (track.sampleS ? track.sampleS[i] : i * track.ds);

/** Nearest sample at or after distance s. */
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

// ---- the build ------------------------------------------------------------------------------------

interface Ctx {
  track: Track;
  rnd: () => number;
  grid: Occupancy;
  buildings: BuildingBox[];
  dark: Box[];
  glow: Box[];
  pools: Box[];
  gantrySigns: VariantBox[];
  signs: VariantBox[];
}

/** Deterministic spatial hash in [0, 1) — adds visual variety without shifting seeded occupancy placement. */
function hash01(x: number, z: number, salt: number) {
  const s = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

/** Deterministic spatial hash → architectural archetype biased by row and tower height (preserves seeded placement). */
function pickBuildingStyle(cx: number, cz: number, h: number, row: number): BuildingStyle {
  const u = hash01(cx, cz, row);
  if (row === 2 || h > 44) {
    if (u < 0.46) return 0; // glass curtain-wall skyscraper
    if (u < 0.76) return 3; // dark-framed neo-metro tower
    return 1;               // concrete ribbon office
  }
  if (row === 1) {
    if (u < 0.35) return 0;
    if (u < 0.65) return 1;
    if (u < 0.85) return 3;
    return 2;               // warm limestone
  }
  // Street front: rich alternating mix so adjacent buildings read distinct
  if (u < 0.28) return 1;
  if (u < 0.56) return 2;
  if (u < 0.78) return 0;
  return 3;
}

const neon = (rnd: () => number, k = 1) => glow(NEON[Math.floor(rnd() * NEON.length)], RENDER.neonBrightness * k * (0.85 + rnd() * 0.3));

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
function tryBuilding(ctx: Ctx, fx: number, fz: number, tx: number, tz: number, nx: number, nz: number, w: number, d: number, h: number, row: number) {
  const { grid } = ctx;
  const cx = fx + nx * (d / 2);
  const cz = fz + nz * (d / 2);
  // along-axis is the tangent; rectPoints' across axis (-tz, tx) is ±n, which is all a box needs.
  const free = rectPoints(cx, cz, tx, tz, w / 2, d / 2, (x, z) => !grid.has(x, z, ROAD | CLEAR | TAKEN));
  if (!free) return false;
  rectPoints(cx, cz, tx, tz, w / 2, d / 2, (x, z) => grid.mark(x, z, TAKEN, true));
  addBuilding(ctx, cx, cz, Math.atan2(tx, tz), tx, tz, nx, nz, w, d, h, row);
  return true;
}

function addBuilding(ctx: Ctx, cx: number, cz: number, yaw: number, tx: number, tz: number, nx: number, nz: number, w: number, d: number, h: number, row: number) {
  const { rnd } = ctx;
  const tints = [
    new THREE.Color(0xf6f9fd),
    new THREE.Color(0xe6eff8),
    new THREE.Color(0xf4efe7),
    new THREE.Color(0xdce8f5),
  ];
  const tint = tints[Math.floor(rnd() * tints.length)];
  const style = pickBuildingStyle(cx, cz, h, row);
  const detail = RENDER.buildingDetail >= 1;
  const hA = hash01(cx, cz, 11);
  const hB = hash01(cx, cz, 29);

  // Track topmost roof footprint for parapets, mechanical penthouses & spires.
  let topX = cx;
  let topZ = cz;
  let topW = w;
  let topD = d;
  let topY = h;
  let hasRoofGlowCap = false;

  // Street-front podium + setback upper tower on wider, taller blocks.
  if (detail && row === 0 && w > 14 && h > 18 && hA < 0.58) {
    const ph = 6.6 + hB * 2.4;
    const wUp = w * 0.86;
    const dUp = d * 0.82;
    const hUp = h - ph;
    const backShift = (d - dUp) * 0.42;
    ctx.buildings.push({ x: cx, y: ph / 2, z: cz, yaw, sx: d, sy: ph, sz: w, color: tint, style });
    ctx.dark.push({ x: cx, y: ph + 0.16, z: cz, yaw, sx: d + 0.24, sy: 0.34, sz: w + 0.24 });
    topX = cx + nx * backShift;
    topZ = cz + nz * backShift;
    topW = wUp;
    topD = dUp;
    ctx.buildings.push({ x: topX, y: ph + hUp / 2, z: topZ, yaw, sx: dUp, sy: hUp, sz: wUp, color: tint, style });
  } else {
    ctx.buildings.push({ x: cx, y: h / 2, z: cz, yaw, sx: d, sy: h, sz: w, color: tint, style });
  }

  // Stepped top on some of the taller blocks, pushed away from the street.
  if (h > 18 && rnd() < 0.35) {
    const w2 = topW * (0.45 + rnd() * 0.35);
    const d2 = topD * (0.45 + rnd() * 0.35);
    const h2 = h * (0.15 + rnd() * 0.35);
    const back = ((topD - d2) / 2) * rnd();
    const x2 = topX + nx * back;
    const z2 = topZ + nz * back;
    ctx.buildings.push({ x: x2, y: h + h2 / 2, z: z2, yaw, sx: d2, sy: h2, sz: w2, color: tint, style });
    if (detail) {
      ctx.dark.push({ x: topX, y: h + 0.18, z: topZ, yaw, sx: topD * 1.015, sy: 0.36, sz: topW * 1.015 });
    }
    topX = x2;
    topZ = z2;
    topW = w2;
    topD = d2;
    topY = h + h2;
  } else if (rnd() < (row === 2 ? 0.25 : 0.3)) {
    // Neon strip along the roof's street edge (the whole cap on skyline towers).
    if (row === 2) {
      ctx.glow.push({ x: topX, y: topY + 0.4, z: topZ, yaw, sx: topD * 1.02, sy: 0.8, sz: topW * 1.02, color: neon(rnd) });
      hasRoofGlowCap = true;
    } else {
      ctx.glow.push({ x: topX - nx * (topD / 2 - 0.2), y: topY + 0.2, z: topZ - nz * (topD / 2 - 0.2), yaw, sx: 0.35, sy: 0.35, sz: topW, color: neon(rnd) });
    }
  }

  // Rooftop architectural details: parapet coping cap, mechanical penthouses, and slender skyline spires.
  if (detail) {
    if (!hasRoofGlowCap) {
      ctx.dark.push({ x: topX, y: topY + 0.2, z: topZ, yaw, sx: topD * 1.02, sy: 0.42, sz: topW * 1.02 });
    }
    if (topY > 24 && hA > 0.42 && topW > 6 && topD > 6) {
      const mw = Math.min(topW * 0.36, 6.5);
      const md = Math.min(topD * 0.36, 6.5);
      const mh = 2.4 + hB * 2.2;
      const ox = (hA - 0.7) * (topD - md) * 0.5;
      const oz = (hB - 0.5) * (topW - mw) * 0.5;
      ctx.dark.push({
        x: topX + nx * ox + tx * oz,
        y: topY + 0.4 + mh / 2,
        z: topZ + nz * ox + tz * oz,
        yaw,
        sx: md,
        sy: mh,
        sz: mw,
      });
    }
    if ((row >= 1 || topY > 36) && topY > 34 && hB > 0.56) {
      const spireH = 7 + hA * 11;
      ctx.dark.push({ x: topX, y: topY + spireH / 2, z: topZ, yaw, sx: 0.34, sy: spireH, sz: 0.34 });
      if (row === 2 && hA > 0.65) {
        const accentHex = hB > 0.78 ? NEON[1] : NEON[0];
        ctx.glow.push({
          x: topX,
          y: topY + spireH * 0.82,
          z: topZ,
          yaw,
          sx: 0.6,
          sy: 0.55,
          sz: 0.6,
          color: glow(accentHex, RENDER.neonBrightness * 1.05),
        });
      }
    }
  }
  if (row !== 0) return;

  // Street-front dressing: shop windows, sidewalk canopy, and Reference-1 translucent holographic signage.
  const fx = cx - nx * (d / 2);
  const fz = cz - nz * (d / 2);
  if (rnd() < 0.55) {
    const warm = rnd() < 0.6;
    if (!warm) rnd(); // preserve seeded PRNG call count of the original neon(rnd) branch
    const c = warm ? new THREE.Color(0x527a9c).multiplyScalar(0.62 + rnd() * 0.16) : new THREE.Color(0x3a648a).multiplyScalar(0.58 + rnd() * 0.16);
    ctx.glow.push({ x: fx - nx * 0.06, y: 1.5, z: fz - nz * 0.06, yaw, sx: 0.1, sy: 2.4, sz: w * 0.85, color: c });
    if (detail) {
      // Sleek cantilevered sidewalk canopy kept strictly clear of barrier walls
      const proj = Math.min(0.85, Math.max(0.25, RENDER.citySetback * 0.38));
      ctx.dark.push({ x: fx - nx * (proj / 2), y: 3.12, z: fz - nz * (proj / 2), yaw, sx: proj, sy: 0.22, sz: w * 0.88 });
    }
  }
  if (rnd() < 0.45) {
    const sw = w * (0.55 + rnd() * 0.3);
    const hex = NEON[Math.floor(rnd() * NEON.length)];
    rnd(); // preserve seeded PRNG draw count from neon(rnd)
    const variant: PropVariant = hA < 0.5 ? 0 : 1; // landscape speed chevrons / holographic car telemetry
    ctx.signs.push({ x: fx - nx * 0.16, y: 4.15, z: fz - nz * 0.16, yaw, sx: 0.16, sy: 1.15, sz: sw, color: new THREE.Color(hex), variant });
  }
  if (h > 10 && rnd() < 0.32) {
    const a = (rnd() - 0.5) * Math.max(0, w - 3);
    const bh = Math.min(4 + rnd() * 5, h - 5);
    const hex = NEON[Math.floor(rnd() * NEON.length)];
    rnd(); // preserve seeded PRNG draw count from neon(rnd)
    const variant: PropVariant = hB < 0.55 ? 2 : 3; // vertical cyber-glyphs / emblem blade
    ctx.signs.push({ x: fx - nx * 0.82 + tx * a, y: 4.8 + bh / 2, z: fz - nz * 0.82 + tz * a, yaw, sx: 1.45, sy: bh, sz: 0.22, color: new THREE.Color(hex), variant });
  }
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

/** Arch positions from trackMesh, so lamps and gantries keep away from them. */
function archS(track: Track) {
  const count = Math.floor(track.length / TRACK.archSpacing);
  return Array.from({ length: count }, (_, a) => track.wrapS(track.startS + (a * track.length) / count));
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
    const rx = -tz; // right-hand normal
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
      const arm = reach + 1.1; // the head hangs 0.8 m out over the road edge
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
    // across axis for addBuilding's "away from road" offsets: any perpendicular will do here
    addBuilding(ctx, x, z, yaw, ax, az, -az, ax, w, d, h, 2);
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
      // winding so the face points up on either side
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

// ---- public API -----------------------------------------------------------------------------------

let current: { scene: THREE.Scene; track: Track; group: THREE.Group } | null = null;
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const poolGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

/** Builds the city around `track` and adds it to `scene`. Replaces a previous build. */
export function buildCity(scene: THREE.Scene, track: Track) {
  materials ??= createBuildingMaterials();
  propMaterials ??= createCityPropMaterials();
  if (current) {
    current.scene.remove(current.group);
    current.group.traverse(o => {
      if (o instanceof THREE.InstancedMesh) {
        if (o.geometry !== boxGeo && o.geometry !== poolGeo) o.geometry.dispose();
        o.dispose();
      } else if (o instanceof THREE.Mesh && o.geometry !== boxGeo && o.geometry !== poolGeo) {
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
    dark: [],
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

  const group = new THREE.Group();
  group.name = 'city';
  group.add(new THREE.Mesh(pavement(track), materials.pavement));
  if (ctx.buildings.length) {
    const buildingGeo = createBuildingBoxGeometry(ctx.buildings.map(b => b.style));
    group.add(instanced(buildingGeo, materials.facade, ctx.buildings));
  }
  for (const [boxes, geo, mat] of [
    [ctx.dark, boxGeo, materials.dark],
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
    dark: ctx.dark.length,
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

/** Pushes live material values (glass, facade sun/shade, lamp pools, holographic & gantry signs) without a rebuild. */
export function refreshCityMaterials() {
  if (materials) updateBuildingMaterials(materials);
  if (propMaterials) updateCityPropMaterials(propMaterials);
}
