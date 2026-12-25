// Daytime Neo-Tokyo city placer powered by the track-agnostic City Environment Resource Pack.
// Visual only: no colliders, nothing the fixed step reads. Browser-only (Three.js scene).
//
// All reusable art modules live outside this placer (`buildingMaterials.ts`, `buildingGeometry.ts`,
// `buildingPrefabs.ts`, `landmarks.ts`, `streetscape.ts`, `infrastructure.ts`, `cityProps.ts`, `cityKit.ts`)
// so future 3D elevated city tracks can reuse the exact same kit directly.
import * as THREE from 'three';
import { RENDER } from './renderConfig';
import { glow } from '../track/trackMesh';
import type { Track } from '../track/Track';
import type { BarrierRun } from '../track/route';
import { cityAccent, seeded } from './buildingMaterials';
import {
  emitNeoTokyoBuilding,
  emitTransitSkytube,
  hash01,
  NEON_PALETTE,
  type DistrictKind,
} from './buildingPrefabs';
import type { GantryVariant } from './cityProps';
import {
  assembleCityGroup,
  createCityBatches,
  createCityKitResources,
  disposeCityGroup,
  updateCityKitMaterials,
  type CityBatches,
  type CityKitResources,
} from './cityKit';
import { emitLandmark, type LandmarkKind } from './landmarks';
import {
  emitCornerChevron,
  emitPalmTree,
  emitSidewalkGuardrail,
  emitStreetTree,
  emitTrafficSignal,
  emitTransitShelter,
} from './streetscape';
import {
  emitHarbourIndustrialYard,
  emitMonorailViaduct,
  emitNeonTunnel,
  emitPedestrianSkybridge,
  type RouteFrame,
} from './infrastructure';
import { BIOME_PALETTES } from './lookPresets';
import { CLEAR, Occupancy, ROAD, STEP, TAKEN, rectPoints } from './cityGrid';
import { NetworkRoute } from '../track/NetworkRoute';
import type { DrivingRoute } from '../track/DrivingRoute';
import { cityDecoratorFor } from '../tracks/registry';
import { getLoadedCircuitArtPlugin, hasCircuitArtLoader, loadCircuitArtPlugin } from './circuitArtRegistry';
import { buildNetworkCityGroup, clearNetworkPlanCache } from './networkCity';

export { seeded };

const LAMP_WARM = 0xffb454;
const LAMP_COOL = 0x8ceeff;

// ---- occupancy grid: what's road, what's a building (shared with the network planner, cityGrid.ts) -----

// ---- shared kit resources (reused across rebuilds; disposable via disposeCityResources) ---------

let resources: CityKitResources | null = null;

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

const setbackAt = (p: BarrierRun['points'][number]) =>
  RENDER.citySetback + RENDER.citySetbackPerWidth * Math.max(0, Math.abs(p.offset) - 0.4 - 7);

/** Assigns smooth urban districts around a route when `RENDER.cityDistricts` is active. */
function districtAtS(track: Track, s: number): DistrictKind {
  if (!RENDER.cityDistricts) return 'mixed';
  if (RENDER.cityBiome === 'coastal') return 'waterfront';
  if (RENDER.cityBiome === 'harbour') return 'industrial';
  const frac = track.wrapS(s - track.startS) / track.length;
  if (frac < 0.28) return 'downtown';
  if (frac < 0.54) return 'commercial';
  if (frac < 0.78) return 'waterfront';
  return 'industrial';
}

// ---- the build ----------------------------------------------------------------------------------

interface Ctx {
  track: Track;
  rnd: () => number;
  grid: Occupancy;
  batches: CityBatches;
}

const neon = (rnd: () => number, k = 1) =>
  cityAccent(NEON_PALETTE[Math.floor(rnd() * NEON_PALETTE.length)], RENDER.neonBrightness * k * (0.85 + rnd() * 0.3));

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
  district: DistrictKind,
) {
  const { grid } = ctx;
  const cx = fx + nx * (d / 2);
  const cz = fz + nz * (d / 2);
  const free = rectPoints(cx, cz, tx, tz, w / 2, d / 2, (x, z) => !grid.has(x, z, ROAD | CLEAR | TAKEN));
  if (!free) return false;
  rectPoints(cx, cz, tx, tz, w / 2, d / 2, (x, z) => grid.mark(x, z, TAKEN, true));

  // In industrial districts, convert select low street-front plots into colourful shipping-container yards + gantry cranes!
  const yaw = Math.atan2(tx, tz);
  const yardHash = hash01(cx, cz, 97);
  if (RENDER.buildingDetail >= 1 && row === 0 && district === 'industrial' && h < 19 && w >= 12 && yardHash < 0.32) {
    // Emit yard without perturbing building PRNG stream (run normal building PRNG draws would be heavy,
    // so only use spatial hash; streetRow's own plot loop already drew w/d/h/gap/density).
    emitHarbourIndustrialYard(ctx.batches, { cx, y0: 0, cz, yaw, tx, tz, nx, nz, w, d, seed: yardHash });
    return true;
  }

  emitNeoTokyoBuilding(ctx.batches, {
    cx,
    y0: 0,
    cz,
    yaw,
    tx,
    tz,
    nx,
    nz,
    w,
    d,
    h,
    row,
    rnd: ctx.rnd,
    district,
  });
  return true;
}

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
      const dist = districtAtS(track, sampleS(track, i));
      if (tryBuilding(ctx, ox[i] + p.nx * set, oz[i] + p.nz * set, track.tx[i], track.tz[i], p.nx, p.nz, ww, dd, h, row, dist)) {
        placed = ww;
        break;
      }
    }
    cursor += placed ? placed + gap : 3;
  }
}

/** Start/finish gantry position from trackMesh, so lamps, sign gantries, tunnels and skytubes keep clear of it. */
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
  const { track, rnd, grid, batches } = ctx;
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
      batches.dark.push({ x: px, y: H / 2, z: pz, yaw, sx: 0.8, sy: H, sz: 0.8 });
      grid.mark(px, pz, TAKEN, true);
    }
    const mid = (R - L) / 2;
    const span = L + R;
    batches.dark.push({ x: x + rx * mid, y: H, z: z + rz * mid, yaw, sx: span + 0.8, sy: 0.9, sz: 0.9 });
    batches.glow.push({ x: x + rx * mid, y: H - 0.5, z: z + rz * mid, yaw, sx: span, sy: 0.12, sz: 0.14, color: neon(rnd, 0.9) });
    const panels = span > 32 ? 3 : 2;
    for (let k = 0; k < panels; k++) {
      const lat = -L + 2.5 + ((span - 5) * (k + 0.5)) / panels;
      neon(rnd); // preserve seeded PRNG sequence while styling highway signs green
      const variant = ((placed.length * 2 + k) % 4) as GantryVariant;
      batches.gantrySigns.push({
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

/** Places elevated enclosed transit skytubes, monorail viaduct + train, pedestrian skybridges, and showcase neon tunnel. */
function infrastructure(ctx: Ctx, avoid: number[]) {
  if (RENDER.buildingDetail < 1) return { placed: [] as number[], tunnelS: -1 };
  const { track, batches } = ctx;
  const placed: number[] = [];
  const left = runOf(track, -1).points;
  const right = runOf(track, 1).points;

  // 1. Elevated Neo-Tokyo transit skytubes
  if (RENDER.skytubes) {
    const spacing = 460;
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
      emitTransitSkytube(batches, {
        x,
        y0: 0,
        z,
        yaw: Math.atan2(tx, tz),
        rx,
        rz,
        leftPier: L,
        rightPier: R,
        clearanceY: 15.6 + (placed.length % 2) * 2.0,
        accentHex: placed.length % 2 === 0 ? NEON_PALETTE[0] : NEON_PALETTE[1],
      });
      placed.push(track.wrapS(s));
    }
  }

  // 2. Elevated Monorail Viaduct + 3-car futuristic train crossing high over a street canyon (Reference 1!)
  if (RENDER.monorail) {
    const monoPlaced: number[] = [];
    for (let s = track.startS + 230; s < track.startS + track.length - 120 && monoPlaced.length < 2; s += 15) {
      if (nearAny(track, s, [...avoid, ...placed, ...monoPlaced], 95)) continue;
      let straight = true;
      for (let ds = -20; ds <= 20 && straight; ds += 5) {
        if (Math.abs(track.curvature[indexAtS(track, s + ds)]) > 1 / 200) straight = false;
      }
      if (!straight) continue;
      const i = indexAtS(track, s);
      const x = track.px[i];
      const z = track.pz[i];
      const tx = track.tx[i];
      const tz = track.tz[i];
      const rx = -tz;
      const rz = tx;
      const L = outerOf(left[i]) + 2.6;
      const R = outerOf(right[i]) + 2.6;
      if (roadClearance(track, x - rx * L, z - rz * L) < 1.4 || roadClearance(track, x + rx * R, z + rz * R) < 1.4) continue;
      emitMonorailViaduct(batches, {
        x,
        y0: 0,
        z,
        yaw: Math.atan2(tx, tz),
        rx,
        rz,
        leftPier: L,
        rightPier: R,
        clearanceY: 12.2,
        accentHex: monoPlaced.length === 0 ? 0x00e8ff : 0xff36c6,
      });
      monoPlaced.push(track.wrapS(s));
      placed.push(track.wrapS(s));
    }
  }

  // 3. Commercial Pedestrian Skybridges (lower clearance ~9.8 m, Reference 1!)
  if (RENDER.streetscape) {
    let bridges = 0;
    for (let s = track.startS + 340; s < track.startS + track.length - 140 && bridges < 2; s += 20) {
      if (nearAny(track, s, [...avoid, ...placed], 85)) continue;
      let straight = true;
      for (let ds = -15; ds <= 15 && straight; ds += 5) {
        if (Math.abs(track.curvature[indexAtS(track, s + ds)]) > 1 / 180) straight = false;
      }
      if (!straight) continue;
      const i = indexAtS(track, s);
      const x = track.px[i];
      const z = track.pz[i];
      const tx = track.tx[i];
      const tz = track.tz[i];
      const rx = -tz;
      const rz = tx;
      const L = outerOf(left[i]) + 2.1;
      const R = outerOf(right[i]) + 2.1;
      if (roadClearance(track, x - rx * L, z - rz * L) < 1.0 || roadClearance(track, x + rx * R, z + rz * R) < 1.0) continue;
      emitPedestrianSkybridge(batches, {
        x,
        y0: 0,
        z,
        yaw: Math.atan2(tx, tz),
        rx,
        rz,
        leftPier: L,
        rightPier: R,
        clearanceY: 9.8,
        accentHex: 0x38b8ff,
      });
      placed.push(track.wrapS(s));
      bridges++;
    }
  }

  // 4. Showcase Neon-Ringed Highway Tunnel (~64 m on a clean backstretch of the legacy loop, Reference 2!)
  let tunnelS = -1;
  if (RENDER.tunnels && track.length >= 2400) {
    const tunnelLen = 64;
    for (let s0 = track.startS + track.length * 0.42; s0 < track.startS + track.length - 160; s0 += 16) {
      if (nearAny(track, s0 + tunnelLen * 0.5, [...avoid, ...placed], 56)) continue;
      // Ensure gentle curvature & clean clearance along the full tunnel length
      let clean = true;
      const frames: RouteFrame[] = [];
      for (let ds = 0; ds <= tunnelLen && clean; ds += 4) {
        const idx = indexAtS(track, s0 + ds);
        if (Math.abs(track.curvature[idx]) > 1 / 115) clean = false;
        const tx = track.tx[idx];
        const tz = track.tz[idx];
        const rx = -tz;
        const rz = tx;
        const leftOuter = outerOf(left[idx]);
        const rightOuter = outerOf(right[idx]);
        if (
          roadClearance(track, track.px[idx] - rx * (leftOuter + 1.4), track.pz[idx] - rz * (leftOuter + 1.4)) < 0.6 ||
          roadClearance(track, track.px[idx] + rx * (rightOuter + 1.4), track.pz[idx] + rz * (rightOuter + 1.4)) < 0.6
        ) {
          clean = false;
        }
        frames.push({
          x: track.px[idx],
          y: 0,
          z: track.pz[idx],
          tx,
          tz,
          rx,
          rz,
          leftOuter,
          rightOuter,
        });
      }
      if (!clean || frames.length < 4) continue;
      emitNeonTunnel(batches, frames, 0x00e8ff, 0xff36c6);
      tunnelS = track.wrapS(s0);
      // Mark the entire 64 m tunnel span so lamps & streetscape keep clear of the vault walls
      for (let ds = 4; ds <= tunnelLen - 4; ds += 14) placed.push(track.wrapS(s0 + ds));
      break;
    }
  }

  return { placed, tunnelS };
}

/** Places iconic skyline/mid-row hero landmarks with strict occupancy clearance (zero RNG side-effects). */
function placeLandmarks(ctx: Ctx) {
  if (!RENDER.landmarks || RENDER.buildingDetail < 1) return 0;
  const { track, grid, batches } = ctx;
  const specs: readonly { frac: number; side: 1 | -1; dist: number; kind: LandmarkKind; scale: number; radius: number }[] = [
    { frac: 0.11, side: 1, dist: 120, kind: 'broadcastSpire', scale: 1.05, radius: 22 },
    { frac: 0.34, side: -1, dist: 95, kind: 'helixTower', scale: 0.95, radius: 18 },
    { frac: 0.58, side: 1, dist: 110, kind: 'expoDome', scale: 0.92, radius: 32 },
    { frac: 0.78, side: -1, dist: 105, kind: 'megaGate', scale: 0.95, radius: 26 },
    { frac: 0.22, side: -1, dist: 88, kind: 'transitHub', scale: 0.9, radius: 24 },
  ];
  let count = 0;
  for (const sp of specs) {
    const s = track.wrapS(track.startS + sp.frac * track.length);
    const i = indexAtS(track, s);
    const tx = track.tx[i];
    const tz = track.tz[i];
    const rx = -tz;
    const rz = tx;
    const yaw = Math.atan2(tx, tz);
    // Try candidate distances outward until a clean plot is found
    for (const dTry of [sp.dist, sp.dist + 45, sp.dist + 95, sp.dist - 25]) {
      const lx = track.px[i] + rx * (sp.side * dTry);
      const lz = track.pz[i] + rz * (sp.side * dTry);
      if (roadClearance(track, lx, lz) < sp.radius + 14) continue;
      const free = rectPoints(lx, lz, tx, tz, sp.radius, sp.radius, (px, pz) => !grid.has(px, pz, ROAD | CLEAR | TAKEN));
      if (!free) continue;
      rectPoints(lx, lz, tx, tz, sp.radius, sp.radius, (px, pz) => grid.mark(px, pz, TAKEN, true));
      emitLandmark(batches, { kind: sp.kind, x: lx, y0: 0, z: lz, yaw, scale: sp.scale });
      count++;
      break;
    }
  }
  return count;
}

/** Places eye-level streetscape: palms, manicured trees, traffic signals, transit shelters, guardrails & corner chevrons. */
function placeStreetscape(ctx: Ctx, avoid: number[]) {
  if (!RENDER.streetscape || RENDER.buildingDetail < 1) return;
  const { track, grid, batches } = ctx;
  const pal = BIOME_PALETTES[RENDER.cityBiome];

  // 1. Floating holographic corner-warning chevrons on sharp bends (outside wall of turns with R < 115 m!)
  const chevThreshold = 1 / 115;
  for (let s = 0; s < track.length; s += 14) {
    const i = indexAtS(track, s);
    const k = track.curvature[i];
    if (Math.abs(k) < chevThreshold) continue;
    // Positive curvature = turning right (left side is outside); negative = turning left (right side is outside).
    const turnSign: 1 | -1 = k > 0 ? 1 : -1;
    const outside: 1 | -1 = k > 0 ? -1 : 1;
    const p = runOf(track, outside).points[i];
    const reach = p.thickness + 0.9;
    const cx = p.x + p.nx * reach;
    const cz = p.z + p.nz * reach;
    if (roadClearance(track, cx, cz) < 0.4) continue;
    const yaw = Math.atan2(track.tx[i], track.tz[i]);
    emitCornerChevron(batches, cx, 0, cz, yaw, turnSign, turnSign > 0 ? 0xff36c6 : 0x00e8ff);
  }

  // 2. Boulevard palms, street trees, traffic signals, transit shelters & pedestrian guardrails
  for (const side of [-1, 1] as const) {
    const pts = runOf(track, side).points;
    let slot = 0;
    for (let s = side === 1 ? 12 : 4; s < track.length; s += 26) {
      if (nearAny(track, s, avoid, 14)) continue;
      const i = indexAtS(track, s);
      const p = pts[i];
      const set = setbackAt(p);
      if (set < 1.9) continue; // keep very tight streets clean
      const reach = p.thickness + Math.min(2.1, set * 0.55);
      const bx = p.x + p.nx * reach;
      const bz = p.z + p.nz * reach;
      if (roadClearance(track, bx, bz) < 0.9 || grid.has(bx, bz, ROAD | TAKEN)) continue;

      const yaw = Math.atan2(track.tx[i], track.tz[i]);
      const dist = districtAtS(track, s);
      const h = hash01(bx, bz, slot + 19);

      if (slot % 7 === 3 && Math.abs(track.curvature[i]) < 1 / 180) {
        // Cantilevered Reference-1 traffic signal over sidewalk edge
        emitTrafficSignal(batches, bx, 0, bz, yaw, -p.nx, -p.nz, Math.min(3.8, reach + 0.6));
        grid.mark(bx, bz, TAKEN, false);
      } else if (slot % 6 === 2 && set >= 3.2 && dist !== 'industrial') {
        // Sleek roadside transit shelter on wide pavements
        const free = rectPoints(bx, bz, track.tx[i], track.tz[i], 2.8, 0.9, (x, z) => !grid.has(x, z, ROAD | TAKEN));
        if (free) {
          emitTransitShelter(batches, bx, 0, bz, yaw, track.tx[i], track.tz[i]);
          rectPoints(bx, bz, track.tx[i], track.tz[i], 2.8, 0.9, (x, z) => grid.mark(x, z, TAKEN, false));
        }
      } else if (dist !== 'industrial' || h < 0.25) {
        // Stylized palm tree or manicured street tree in a concrete sidewalk planter
        const palmChance = dist === 'waterfront' ? Math.max(0.82, pal.palmShare) : dist === 'downtown' ? pal.palmShare * 0.6 : pal.palmShare;
        const scale = 0.88 + h * 0.28;
        if (h < palmChance) {
          emitPalmTree(batches, bx, 0, bz, yaw + h * 6.28, scale);
        } else {
          emitStreetTree(batches, bx, 0, bz, yaw + h * 6.28, scale);
        }
        grid.mark(bx, bz, TAKEN, false);
      }

      // Pedestrian sidewalk guardrail segments along commercial & downtown boulevards
      if ((dist === 'commercial' || dist === 'downtown') && slot % 4 === 0 && set >= 2.6 && Math.abs(track.curvature[i]) < 1 / 160) {
        const gx = p.x + p.nx * (p.thickness + 0.95);
        const gz = p.z + p.nz * (p.thickness + 0.95);
        if (roadClearance(track, gx, gz) >= 0.55) {
          emitSidewalkGuardrail(batches, gx, 0, gz, yaw, track.tx[i], track.tz[i], 6.0);
        }
      }

      slot++;
    }
  }
}

function lamps(ctx: Ctx, avoid: number[]) {
  const { track, grid, batches } = ctx;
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
      batches.dark.push({ x: bx, y: H / 2, z: bz, yaw, sx: 0.22, sy: H, sz: 0.22 });
      batches.dark.push({ x: bx - p.nx * (arm / 2), y: H - 0.1, z: bz - p.nz * (arm / 2), yaw, sx: arm, sy: 0.15, sz: 0.15 });
      const hx = bx - p.nx * (arm - 0.5);
      const hz = bz - p.nz * (arm - 0.5);
      const hex = count++ % 5 === 4 ? LAMP_COOL : LAMP_WARM;
      batches.glow.push({ x: hx, y: H - 0.28, z: hz, yaw, sx: 1, sy: 0.16, sz: 0.45, color: glow(hex, RENDER.lampBrightness) });
      batches.pools.push({ x: hx, y: 0.05, z: hz, yaw, sx: 16, sy: 1, sz: 16, color: new THREE.Color(hex).multiplyScalar(RENDER.lampPoolStrength) });
    }
  }
}

function skyline(ctx: Ctx, minX: number, minZ: number, maxX: number, maxZ: number) {
  const { track, rnd, grid, batches } = ctx;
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
    emitNeoTokyoBuilding(batches, {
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

let current: { scene: THREE.Scene; track: DrivingRoute; group: THREE.Group } | null = null;

// The active build owns its motion and crowd uniforms. Rebuilds replace current and disposal clears it.
export function cityMotionState(scene: THREE.Scene): import('./cityMotion').CityAnimationState | undefined {
  return current?.scene === scene ? current.group.userData.motion : undefined;
}

export function cityCrowdState(scene: THREE.Scene): THREE.Vector4 | undefined {
  return current?.scene === scene ? current.group.userData.crowdState : undefined;
}

/** Flat paving and the non-casting display cars opt out of the sun pass (see prepareSunMeshes). */
function tagSunOptOuts(group: THREE.Group, res: CityKitResources) {
  group.traverse(o => {
    if (!(o instanceof THREE.Mesh) || o.material !== res.materials.pavement) return;
    o.userData.noShadowCast = true;
    o.castShadow = false;
  });
  for (const car of (group.userData.motion?.parked ?? []) as THREE.Mesh[]) {
    if (!car.castShadow) car.userData.noShadowCast = true;
  }
}

/**
 * Builds the city around `track` and adds it to `scene`. Replaces and disposes any previous build.
 * Flat routes run the original flat placer below (unchanged seeded sequence); a NetworkRoute goes
 * through the Node-safe planner in cityPlan.ts and the emitter in networkCity.ts (C1a-4).
 */
export function buildCity(scene: THREE.Scene, track: DrivingRoute) {
  resources ??= createCityKitResources(RENDER.cityBiome);
  // The kit outlives a race (showroom, then a night race), so bring it up to the current look.
  updateCityKitMaterials(resources);
  if (current) {
    current.scene.remove(current.group);
    disposeCityGroup(current.group, resources);
  }

  if (track instanceof NetworkRoute) {
    const decorator = cityDecoratorFor(track.definition);
    const needsLazyLoad = Boolean(decorator && !getLoadedCircuitArtPlugin(decorator) && hasCircuitArtLoader(decorator));
    const netGroup = buildNetworkCityGroup(track, resources);
    tagSunOptOuts(netGroup, resources);
    scene.add(netGroup);
    current = { scene, track, group: netGroup };
    if (needsLazyLoad) {
      void loadCircuitArtPlugin(decorator)
        .then(plugin => {
          if (plugin && current?.track === track && current?.scene === scene) rebuildCity();
        })
        .catch(err => console.warn(`Failed to lazy-load circuit art plugin "${decorator}"`, err));
    }
    return netGroup;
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
    batches: createCityBatches(),
  };

  rasterRoad(ctx, 1.2);
  const arches = archS(track);
  const overhead = gantries(ctx, arches);
  const { placed: infraPlaced, tunnelS } = infrastructure(ctx, [...arches, ...overhead]);
  lamps(ctx, [...arches, ...overhead, ...infraPlaced]);

  const layers = Math.round(RENDER.cityLayers);
  for (const run of track.barriers) streetRow(ctx, run, 0);
  if (layers >= 2) for (const run of track.barriers) streetRow(ctx, run, 1);
  // Place iconic hero landmarks before distant skyline filler so landmarks claim prime vista plots!
  const landmarkCount = layers >= 2 ? placeLandmarks(ctx) : 0;
  if (layers >= 3) skyline(ctx, minX - 450, minZ - 450, maxX + 450, maxZ + 450);

  placeStreetscape(ctx, [...arches, ...overhead, ...infraPlaced]);

  const paveMesh = new THREE.Mesh(pavement(track), resources.materials.pavement);
  const group = assembleCityGroup(ctx.batches, resources, [paveMesh], {
    gantries: overhead.length,
    landmarks: landmarkCount,
    tunnelS,
  });
  tagSunOptOuts(group, resources);
  scene.add(group);
  current = { scene, track, group };
  return group;
}

/** Rebuilds the last city with the current RENDER values (tuning panel). */
export function rebuildCity() {
  if (current) buildCity(current.scene, current.track);
}

/** Pushes live material values (glass, nightGlow, biome palette, interior parallax, relief, specular, signs) without a rebuild. */
export function refreshCityMaterials() {
  if (resources) updateCityKitMaterials(resources);
}

/**
 * Removes and disposes the current city build (per-race geometry and materials) but keeps the shared
 * kit resources (atlases, shared geometries) alive for the next race. Called by Game.dispose() (G3).
 */
export function disposeCityBuild() {
  if (current && resources) {
    current.scene.remove(current.group);
    disposeCityGroup(current.group, resources);
  }
  current = null;
}

/** Disposes all GPU resources held by the city kit, including the shared kit itself. */
export function disposeCityResources() {
  clearNetworkPlanCache();
  if (current && resources) {
    current.scene.remove(current.group);
    disposeCityGroup(current.group, resources);
    current = null;
  }
  if (resources) {
    resources.dispose();
    resources = null;
  }
}
