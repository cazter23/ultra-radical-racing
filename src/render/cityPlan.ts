import { DISTRICTS, DISTRICT_PASSES, edgeHasPass, isShoppingStreet, originalRules, withDistrictPasses } from './districts';
import { RENDER } from './renderConfig';
import { BIOME_PALETTES } from './lookPresets';
import { CELL, CLEAR, DECK, Occupancy, ROAD, STEP, TAKEN, rectPoints } from './cityGrid';
import { createSection, type AuthoredLandmark, type AuthoredOverhead, type BarrierRun } from '../track/route';
import type { CompiledJunction, NetworkRoute } from '../track/NetworkRoute';
import type { DistrictKind } from './buildingPrefabs';
import type { LandmarkKind } from './landmarks';
import { akibaPlot, shoppingAt, shopCorners, shoppingStreet, assignBusinesses } from './districtPasses/akiba';
import { docksPlot, docks, reserveDocks } from './districtPasses/docks';
import { stationPlot, station } from './districtPasses/station';
import { skyway } from './districtPasses/skyway';
import { waterfrontPlot, waterfront } from './districtPasses/waterfront';
import { rebuiltAt, boulevard, boulevardPlot, reserveBoulevard } from './districtPasses/boulevard';
import { applyArashiDistrictPass, pruneArashiProps } from './districtPasses/arashiPlan';
import { applyKuroganeDistrictPass, pruneKuroganeProps } from './districtPasses/kuroganePlan';
import { applyMinatoDistrictPass, pruneMinatoProps } from './districtPasses/minatoPlan';
import { applyYotsubaDistrictPass, pruneYotsubaProps } from './districtPasses/yotsubaPlan';
import { applyTatsumiDistrictPass, pruneTatsumiProps } from './districtPasses/tatsumiPlan';
import { applySakuragiDistrictPass, pruneSakuragiProps } from './districtPasses/sakuragiPlan';
import { applyKazanDistrictPass, pruneKazanProps } from './districtPasses/kazanPlan';
import {
  GROUND_MAX_Y, CLEAR_DECK, LAMP_HEIGHT, GANTRY_HEIGHT, SIGNAL_HEIGHT, SHELTER_HEIGHT,
  GUARDRAIL_HEIGHT, CHEVRON_HEIGHT, TUNNEL_APEX, LAMP_COOL, LAMP_WARM, seededRandom,
  hashUnit, type PlannedProp, type OverheadSpan, type PlannedOverhead, type PlanFrame, type PavementStrip,
  type NetworkCityPlan, type NetworkCityPlanOptions, propHeight, RoadLookup, RunWalker, innerWalker,
  type Ctx, HALO, POLE, BUILD_MASK, claim, edgeThickness,
  rasterEdges, rasterJunctions, rasterRuns, rasterStubs, rasterPiers, districtAt,
  edgeFrame,
} from './cityPlanning';

// Node-safe 3D city placement planner for NetworkRoute tracks with `presentation: 'city'` (C1a-4).
//
// Decides WHERE every building, landmark, lamp, tree, signal, gantry, overhead span, tunnel and pavement
// strip goes around a multi-edge road network (junctions, off-route branches, blocked side streets,
// ramps and raised decks), without touching Three.js. `networkCity.ts` turns the plan into city-kit
// batches in the browser; tests read the plan directly (test/cityPlan.test.ts).
//
// Flat routes never come here: `city.ts` keeps its original flat placer and seeded PRNG sequence.
// See docs/tracks/city-circuit-1/C1A-DESIGN.md §2.2.
const nearAvoid = (ctx: Ctx, x: number, z: number, gap: number) => ctx.avoid.some(a => Math.hypot(x - a.x, z - a.z) < a.r + gap);

function nearAnyS(route: NetworkRoute, s: number, list: number[], gap: number) {
  return list.some(t => {
    const d = Math.abs(route.wrapS(s) - t);
    return Math.min(d, route.length - d) < gap;
  });
}

function routeIndexAtS(route: NetworkRoute, s: number) {
  const w = route.wrapS(s);
  let lo = 0;
  let hi = route.n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (route.sampleS[mid] < w) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function straightAt(route: NetworkRoute, s: number, half: number, step: number, maxK: number) {
  for (let ds = -half; ds <= half; ds += step) {
    if (Math.abs(route.curvature[routeIndexAtS(route, s + ds)]) > maxK) return false;
  }
  return true;
}

const sec = createSection();
const sec2 = createSection();

/** Route frame at s if it is ground level with both barriers present over ±window (keeps clear of mouths and ramps). */
function groundFrame(route: NetworkRoute, s: number, window: number) {
  for (let ds = -window; ds <= window; ds += Math.max(2, window / 4)) {
    const p = route.sampleAt(s + ds, sec2);
    if (!p.leftBarrier || !p.rightBarrier || p.position.y > GROUND_MAX_Y) return null;
  }
  const p = route.sampleAt(s, sec);
  if (!p.leftBarrier || !p.rightBarrier || p.position.y > GROUND_MAX_Y) return null;
  const i = routeIndexAtS(route, s);
  const tx = route.planTx[i];
  const tz = route.planTz[i];
  return {
    x: p.position.x,
    y: p.position.y,
    z: p.position.z,
    tx,
    tz,
    rx: -tz,
    rz: tx,
    lOuter: Math.abs(p.leftBarrier.offset) + p.leftBarrier.thickness,
    rOuter: Math.abs(p.rightBarrier.offset) + p.rightBarrier.thickness,
  };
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
  row: 0 | 1,
  district: DistrictKind,
) {
  const { grid } = ctx;
  const cx = fx + nx * (d / 2);
  const cz = fz + nz * (d / 2);
  if (!rectPoints(cx, cz, tx, tz, w / 2, d / 2, (x, z) => !grid.has(x, z, BUILD_MASK))) return false;
  claim(grid, cx, cz, tx, tz, w / 2, d / 2);
  const yaw = Math.atan2(tx, tz);
  const seed = hashUnit(cx, cz, 97);
  const yard = RENDER.buildingDetail >= 1 && row === 0 && h < 19 && w >= 12 && seed < originalRules(district).types.yard;
  ctx.plan.buildings.push({
    kind: yard ? 'yard' : 'building',
    cx,
    cz,
    y0: 0,
    yaw,
    tx,
    tz,
    nx,
    nz,
    w,
    d,
    h,
    row,
    district,
    seed,
    footprint: { cx, cz, ax: tx, az: tz, hu: w / 2, hv: d / 2 },
  });
  return true;
}

/** Street-front (row 0) and back-row (row 1) buildings along one barrier run, open ends respected. */
function streetRow(ctx: Ctx, run: BarrierRun, row: 0 | 1) {
  const { rnd } = ctx;
  const pts = run.points;
  const n = pts.length;
  if (n < 2) return;
  const ox = new Float64Array(n);
  const oz = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    ox[i] = pts[i].x + pts[i].nx * pts[i].thickness;
    oz[i] = pts[i].z + pts[i].nz * pts[i].thickness;
  }
  const walk = new RunWalker(ox, oz, run.closed);
  const end = run.closed ? walk.total - 6 : walk.end;
  let cursor = walk.start + rnd() * 8;
  while (cursor < end) {
    const w = row ? 14 + rnd() * 22 : 9 + rnd() * 19;
    const d = row ? 14 + rnd() * 18 : 10 + rnd() * 14;
    const anchor = pts[walk.at(Math.min(end, cursor + w/2))];
    const rules = originalRules(districtAt(ctx, anchor.x, anchor.z));
    const [low, high] = rules.height;
    const hMin = low * (row ? 1.6 : 1), hMax = high * (row ? 1.7 : 1);
    const h = hMin + (hMax - hMin) * Math.pow(rnd(), row ? 1.3 : 1.7);
    const [minGap, maxGap] = rules.gap;
    const gap = minGap + rnd() * (maxGap - minGap);
    if (rnd() > rules.density) {
      cursor += w * 0.7 + gap;
      continue;
    }
    const back = row ? 27 + rnd() * 6 : 0;
    let placed = 0;
    for (const [ww, dd] of [[w, d], [w * 0.55, d * 0.7]]) {
      if (!run.closed && cursor + ww > walk.end) continue;
      const i = walk.at(cursor + ww / 2);
      const p = pts[i];
      // Beside ramps and raised decks the building stays on the ground, outside the retaining wall / drip-line.
      const extra = p.y > GROUND_MAX_Y ? CLEAR_DECK : 0;
      const set = rules.setback(p.offset) + extra + back;
      const [tx, tz] = walk.tangent(i);
      const dist = districtAt(ctx, p.x, p.z);
      if (tryBuilding(ctx, ox[i] + p.nx * set, oz[i] + p.nz * set, tx, tz, p.nx, p.nz, ww, dd, h, row, dist)) {
        // Preserve the originating street. A deep plot can be nearer a parallel road.
        if (row && shoppingAt(ctx, p.x, p.z)) ctx.shoppingBackRows.add(ctx.plan.buildings[ctx.plan.buildings.length - 1]);
        placed = ww;
        break;
      }
    }
    cursor += placed ? placed + gap : 3;
  }
}

/** Overhead sign gantries over ground-level straights of the race route. */
function gantries(ctx: Ctx, archS: number[]) {
  const { route, grid, roads, plan } = ctx;
  if (route.definition.guessedGantries === false) return [];
  const placed: number[] = [];
  for (let s = route.startS + 60; s < route.startS + route.length - 60; s += 10) {
    if (nearAnyS(route, s, placed, RENDER.gantrySpacing) || nearAnyS(route, s, archS, 45)) continue;
    if (!straightAt(route, s, 20, 5, 1 / 260)) continue;
    const f = groundFrame(route, s, 20);
    if (!f) continue;
    const L = f.lOuter + 0.9;
    const R = f.rOuter + 0.9;
    const pillars: [number, number][] = [[f.x - f.rx * L, f.z - f.rz * L], [f.x + f.rx * R, f.z + f.rz * R]];
    if (pillars.some(([px, pz]) => roads.clearance(px, pz) < 0.4 || grid.has(px, pz, TAKEN))) continue;
    let fits = true;
    for (let l = -L; l <= R + 1e-9 && fits; l += 1.5) fits = roads.fits(f.x + f.rx * l, f.z + f.rz * l, 0, GANTRY_HEIGHT);
    if (!fits) {
      plan.skippedUnderDeck++;
      continue;
    }
    for (const [px, pz] of pillars) {
      grid.mark(px, pz, TAKEN, true);
      ctx.avoid.push({ x: px, z: pz, r: 0 });
    }
    plan.gantries.push({
      x: f.x,
      z: f.z,
      yaw: Math.atan2(f.tx, f.tz),
      rx: f.rx,
      rz: f.rz,
      L,
      R,
      height: 9,
      pillars,
      index: placed.length,
    });
    placed.push(route.wrapS(s));
  }
  return placed;
}

const OVERHEAD_DEFAULTS = {
  monorail: { clearanceY: 12.2, accentHex: 0x00e8ff, top: 4.5 },
  skybridge: { clearanceY: 9.8, accentHex: 0x38b8ff, top: 3.6 },
  skytube: { clearanceY: 15.6, accentHex: 0x00e8ff, top: 5.4 },
} as const;

function pushOverhead(ctx: Ctx, kind: PlannedOverhead['kind'], span: OverheadSpan, authored: boolean) {
  const { grid } = ctx;
  ctx.plan.overheads.push({ kind, span, authored });
  for (const [l] of [[-span.leftPier], [span.rightPier]]) {
    const px = span.x + span.rx * l;
    const pz = span.z + span.rz * l;
    rectPoints(px, pz, 1, 0, 1.4, 1.4, (x, z) => grid.mark(x, z, TAKEN, true));
    ctx.avoid.push({ x: px, z: pz, r: 1.5 });
  }
}

/** Authored monorail / skybridge / skytube spans (C1b), placed before any guessed placement. */
function authoredOverheads(ctx: Ctx, list: readonly AuthoredOverhead[]) {
  for (const o of list) {
    const def = OVERHEAD_DEFAULTS[o.kind];
    const tx = Math.sin(o.yaw);
    const tz = Math.cos(o.yaw);
    const span: OverheadSpan = {
      akiba: o.akiba,
      x: o.x,
      y0: o.y0 ?? 0,
      z: o.z,
      yaw: o.yaw,
      rx: -tz,
      rz: tx,
      leftPier: o.leftPier,
      rightPier: o.rightPier,
      clearanceY: o.clearanceY ?? def.clearanceY,
      accentHex: o.accentHex ?? def.accentHex,
    };
    const bad = [-o.leftPier, o.rightPier].some(l => {
      const px = o.x + span.rx * l;
      const pz = o.z + span.rz * l;
      return ctx.grid.has(px, pz, ROAD | DECK | TAKEN);
    });
    if (bad) {
      ctx.plan.warnings.push(`overhead ${o.kind} at (${o.x.toFixed(1)}, ${o.z.toFixed(1)}): a pier stands on a road, deck or taken plot; skipped`);
      continue;
    }
    pushOverhead(ctx, o.kind, span, true);
  }
}

/** Guessed overhead spans across ground-level straights (only when no spans are authored). */
function guessedOverheads(ctx: Ctx, avoidS: number[]) {
  if (RENDER.buildingDetail < 1) return [] as number[];
  const { route, roads, grid } = ctx;
  const placed: number[] = [];
  const spanClear = (f: NonNullable<ReturnType<typeof groundFrame>>, L: number, R: number, minClear: number) => {
    for (const l of [-L, R]) {
      const px = f.x + f.rx * l;
      const pz = f.z + f.rz * l;
      if (roads.clearance(px, pz) < minClear || grid.has(px, pz, ROAD | DECK | TAKEN)) return false;
    }
    for (let l = -L; l <= R + 1e-9; l += 1.5) if (roads.deckOver(f.x + f.rx * l, f.z + f.rz * l)) return false;
    return true;
  };
  const kinds: { kind: PlannedOverhead['kind']; on: boolean; from: number; tail: number; step: number; max: number; gap: number; pier: number; minClear: number; half: number; k: number }[] = [
    { kind: 'skytube', on: RENDER.skytubes, from: 140, tail: 80, step: 15, max: Infinity, gap: 460, pier: 2.75, minClear: 1.5, half: 24, k: 1 / 220 },
    { kind: 'monorail', on: RENDER.monorail, from: 230, tail: 120, step: 15, max: 2, gap: 95, pier: 2.6, minClear: 1.4, half: 20, k: 1 / 200 },
    { kind: 'skybridge', on: RENDER.streetscape, from: 340, tail: 140, step: 20, max: 2, gap: 85, pier: 2.1, minClear: 1.0, half: 15, k: 1 / 180 },
  ];
  for (const spec of kinds) {
    if (!spec.on) continue;
    let count = 0;
    for (let s = route.startS + spec.from; s < route.startS + route.length - spec.tail && count < spec.max; s += spec.step) {
      if (spec.kind === 'skytube' ? nearAnyS(route, s, placed, spec.gap) || nearAnyS(route, s, avoidS, 55) : nearAnyS(route, s, [...avoidS, ...placed], spec.gap)) continue;
      if (!straightAt(route, s, spec.half, 5, spec.k)) continue;
      const f = groundFrame(route, s, spec.half);
      if (!f) continue;
      const L = f.lOuter + spec.pier;
      const R = f.rOuter + spec.pier;
      if (!spanClear(f, L, R, spec.minClear)) continue;
      const def = OVERHEAD_DEFAULTS[spec.kind];
      const accentHex =
        spec.kind === 'skytube' ? (count % 2 === 0 ? 0x00e8ff : 0xff36c6) : spec.kind === 'monorail' ? (count === 0 ? 0x00e8ff : 0xff36c6) : def.accentHex;
      const clearanceY = spec.kind === 'skytube' ? 15.6 + (count % 2) * 2.0 : def.clearanceY;
      pushOverhead(ctx, spec.kind, { x: f.x, y0: 0, z: f.z, yaw: Math.atan2(f.tx, f.tz), rx: f.rx, rz: f.rz, leftPier: L, rightPier: R, clearanceY, accentHex }, false);
      placed.push(route.wrapS(s));
      count++;
    }
  }
  return placed;
}

function markTunnelWalls(ctx: Ctx, frames: PlanFrame[]) {
  for (const fr of frames) {
    for (const [side, outer] of [[-1, fr.leftOuter], [1, fr.rightOuter]] as const) {
      for (let l = outer; l <= outer + 2.6; l += STEP) ctx.grid.mark(fr.x + fr.rx * side * l, fr.z + fr.rz * side * l, TAKEN, true);
    }
    ctx.avoid.push({ x: fr.x, z: fr.z, r: Math.max(fr.leftOuter, fr.rightOuter) + 2 });
  }
}

/** Authored `edge.tunnels`: true 3D frames along the edge at deck height. */
function authoredTunnels(ctx: Ctx) {
  const { route } = ctx;
  let any = false;
  for (const e of route.compiledEdges) {
    const list = e.definition.tunnels;
    if (!list?.length) continue;
    const tl = edgeThickness(route, e, -1);
    const tr = edgeThickness(route, e, 1);
    for (const t of list) {
      any = true;
      const frames: PlanFrame[] = [];
      const u0 = Math.max(0, t.startU);
      const u1 = Math.min(e.length, t.endU);
      const count = Math.max(3, Math.ceil((u1 - u0) / 4) + 1);
      for (let k = 0; k < count; k++) {
        const u = u0 + ((u1 - u0) * k) / (count - 1);
        frames.push(edgeFrame(e, u, tl, tr));
      }
      ctx.plan.tunnels.push({ edgeId: e.id, frames, authored: true });
      markTunnelWalls(ctx, frames);
    }
  }
  return any;
}

/** Guessed showcase tunnel on a long ground-level backstretch (only when no tunnels are authored). */
function guessedTunnel(ctx: Ctx, avoidS: number[]) {
  const { route, roads } = ctx;
  if (!RENDER.tunnels || RENDER.buildingDetail < 1 || route.length < 2400) return -1;
  const tunnelLen = 64;
  for (let s0 = route.startS + route.length * 0.42; s0 < route.startS + route.length - 160; s0 += 16) {
    if (nearAnyS(route, s0 + tunnelLen * 0.5, avoidS, 56)) continue;
    const frames: PlanFrame[] = [];
    let clean = true;
    for (let ds = 0; ds <= tunnelLen && clean; ds += 4) {
      const s = s0 + ds;
      if (Math.abs(route.curvature[routeIndexAtS(route, s)]) > 1 / 115) clean = false;
      const f = groundFrame(route, s, 0);
      if (!f) {
        clean = false;
        break;
      }
      const lx = f.x - f.rx * (f.lOuter + 1.4);
      const lz = f.z - f.rz * (f.lOuter + 1.4);
      const rx = f.x + f.rx * (f.rOuter + 1.4);
      const rz = f.z + f.rz * (f.rOuter + 1.4);
      if (roads.clearance(lx, lz) < 0.6 || roads.clearance(rx, rz) < 0.6) clean = false;
      if (!roads.fits(f.x, f.z, f.y, TUNNEL_APEX)) clean = false;
      frames.push({ x: f.x, y: f.y, z: f.z, tx: f.tx, tz: f.tz, rx: f.rx, rz: f.rz, leftOuter: f.lOuter, rightOuter: f.rOuter });
    }
    if (!clean || frames.length < 4) continue;
    ctx.plan.tunnels.push({ edgeId: null, frames, authored: false });
    markTunnelWalls(ctx, frames);
    return route.wrapS(s0);
  }
  return -1;
}

/** Street lamps along every ground-level barrier run (open runs stop >= 2 m before their ends). */
function lamps(ctx: Ctx, runs: readonly BarrierRun[]) {
  const { roads, grid, plan } = ctx;
  let count = 0;
  runs.forEach((run, ri) => {
    if (run.points.length < 2) return;
    const walk = innerWalker(run);
    const limit = run.closed ? walk.total : walk.end + 1e-9;
    for (let s = walk.start + (ri % 2 ? RENDER.lampSpacing / 2 : 0); s < limit; s += RENDER.lampSpacing) {
      const i = walk.atInside(s);
      const p = run.points[i];
      if (!run.closed && (walk.L[i] < walk.start || walk.L[i] > walk.end)) continue;
      if (p.y > GROUND_MAX_Y || p.y < -GROUND_MAX_Y) continue;
      if (nearAvoid(ctx, p.x, p.z, 8)) continue;
      const reach = p.thickness + 0.6;
      const bx = p.x + p.nx * reach;
      const bz = p.z + p.nz * reach;
      if (roads.clearance(bx, bz) < 0.3 || grid.has(bx, bz, TAKEN | POLE)) continue;
      const arm = reach + 1.1;
      const hx = bx - p.nx * (arm - 0.5);
      const hz = bz - p.nz * (arm - 0.5);
      if (!roads.fits(bx, bz, p.y, LAMP_HEIGHT) || !roads.fits(hx, hz, p.y, LAMP_HEIGHT)) {
        plan.skippedUnderDeck++;
        continue;
      }
      grid.mark(bx, bz, POLE, true);
      grid.mark(bx, bz, TAKEN);
      const [tx, tz] = walk.tangent(i);
      plan.lamps.push({
        x: bx,
        y0: p.y,
        z: bz,
        nx: p.nx,
        nz: p.nz,
        yaw: Math.atan2(tx, tz),
        reach,
        hex: count++ % 5 === 4 ? LAMP_COOL : LAMP_WARM,
      });
    }
  });
}

const LANDMARK_SPECS: readonly { frac: number; side: 1 | -1; dist: number; kind: LandmarkKind; scale: number; radius: number }[] = [
  { frac: 0.11, side: 1, dist: 120, kind: 'broadcastSpire', scale: 1.05, radius: 22 },
  { frac: 0.34, side: -1, dist: 95, kind: 'helixTower', scale: 0.95, radius: 18 },
  { frac: 0.58, side: 1, dist: 110, kind: 'expoDome', scale: 0.92, radius: 32 },
  { frac: 0.78, side: -1, dist: 105, kind: 'megaGate', scale: 0.95, radius: 26 },
  { frac: 0.22, side: -1, dist: 88, kind: 'transitHub', scale: 0.9, radius: 24 },
];
/** Base footprint half-size per landmark kind at scale 1 (matches the flat placer's plot radii). */
export const LANDMARK_RADIUS: Record<LandmarkKind, number> = {
  broadcastSpire: 21,
  helixTower: 19,
  expoDome: 35,
  megaGate: 27.5,
  transitHub: 26.5,
};

/** Authored landmarks (C1b), placed before any guessed placement. */
function authoredLandmarks(ctx: Ctx, list: readonly AuthoredLandmark[]) {
  const { grid, plan } = ctx;
  for (const a of list) {
    const scale = a.scale ?? 1;
    const yaw = a.yaw ?? 0;
    const radius = LANDMARK_RADIUS[a.kind] * scale;
    const ax = Math.sin(yaw);
    const az = Math.cos(yaw);
    if (!rectPoints(a.x, a.z, ax, az, radius, radius, (x, z) => !grid.has(x, z, ROAD | DECK | TAKEN | HALO))) {
      plan.warnings.push(`landmark ${a.kind} at (${a.x.toFixed(1)}, ${a.z.toFixed(1)}): footprint overlaps a road, deck or taken plot; skipped`);
      continue;
    }
    claim(grid, a.x, a.z, ax, az, radius, radius);
    plan.landmarks.push({ kind: a.kind, x: a.x, y0: a.y0 ?? 0, z: a.z, yaw, scale, radius, authored: true, footprint: { cx: a.x, cz: a.z, ax, az, hu: radius, hv: radius } });
  }
}

/** Guessed hero landmarks at fractions of the race route (only when none are authored). */
function guessedLandmarks(ctx: Ctx) {
  const { route, grid, roads, plan } = ctx;
  for (const sp of LANDMARK_SPECS) {
    const s = route.wrapS(route.startS + sp.frac * route.length);
    const i = routeIndexAtS(route, s);
    const tx = route.planTx[i];
    const tz = route.planTz[i];
    const rx = -tz;
    const rz = tx;
    const yaw = Math.atan2(tx, tz);
    for (const dTry of [sp.dist, sp.dist + 45, sp.dist + 95, sp.dist - 25]) {
      const lx = route.px[i] + rx * (sp.side * dTry);
      const lz = route.pz[i] + rz * (sp.side * dTry);
      if (roads.clearance(lx, lz, sp.radius + 15) < sp.radius + 14) continue;
      if (!rectPoints(lx, lz, tx, tz, sp.radius, sp.radius, (px, pz) => !grid.has(px, pz, BUILD_MASK))) continue;
      claim(grid, lx, lz, tx, tz, sp.radius, sp.radius);
      plan.landmarks.push({ kind: sp.kind, x: lx, y0: 0, z: lz, yaw, scale: sp.scale, radius: sp.radius, authored: false, footprint: { cx: lx, cz: lz, ax: tx, az: tz, hu: sp.radius, hv: sp.radius } });
      break;
    }
  }
}

function skyline(ctx: Ctx) {
  const { rnd, grid, roads, plan } = ctx;
  const { minX, minZ, maxX, maxZ } = plan.bounds;
  const x0 = minX - 450;
  const z0 = minZ - 450;
  const x1 = maxX + 450;
  const z1 = maxZ + 450;
  const want = Math.round(240 * RENDER.cityDensity);
  const yaw0 = 0.3;
  let placed = 0;
  for (let tries = 0; tries < want * 6 && placed < want; tries++) {
    const x = x0 + rnd() * (x1 - x0);
    const z = z0 + rnd() * (z1 - z0);
    const w = 16 + rnd() * 26;
    const d = 16 + rnd() * 26;
    const yaw = yaw0 + (rnd() < 0.5 ? 0 : Math.PI / 2);
    const h = (30 + 120 * Math.pow(rnd(), 1.3)) * (RENDER.cityHeightMax / 55);
    const ax = Math.sin(yaw);
    const az = Math.cos(yaw);
    const need = 45 + Math.max(w, d) / 2;
    if (roads.clearance(x, z, need + 1) < need) continue;
    if (!rectPoints(x, z, ax, az, w / 2, d / 2, (px, pz) => !grid.has(px, pz, BUILD_MASK))) continue;
    claim(grid, x, z, ax, az, w / 2, d / 2);
    plan.buildings.push({ kind: 'building', cx: x, cz: z, y0: 0, yaw, tx: ax, tz: az, nx: -az, nz: ax, w, d, h, row: 2, seed: 0, footprint: { cx: x, cz: z, ax, az, hu: w / 2, hv: d / 2 } });
    placed++;
  }
}

/** Corner chevrons on sharp ground-level bends of the race route. */
function chevrons(ctx: Ctx) {
  const { route, roads, plan } = ctx;
  for (let s = 0; s < route.length; s += 14) {
    const i = routeIndexAtS(route, s);
    const k = route.curvature[i];
    if (Math.abs(k) < 1 / 115) continue;
    const p = route.sampleAt(s, sec);
    const outside: 1 | -1 = k > 0 ? -1 : 1;
    const b = outside === 1 ? p.rightBarrier : p.leftBarrier;
    if (!b || p.position.y > GROUND_MAX_Y) continue;
    const tx = route.planTx[i];
    const tz = route.planTz[i];
    const nx = -tz * outside;
    const nz = tx * outside;
    const fx = p.position.x - tz * b.offset;
    const fz = p.position.z + tx * b.offset;
    const reach = b.thickness + 0.9;
    const cx = fx + nx * reach;
    const cz = fz + nz * reach;
    if (roads.clearance(cx, cz) < 0.4) continue;
    if (!roads.fits(cx, cz, p.position.y, CHEVRON_HEIGHT)) {
      plan.skippedUnderDeck++;
      continue;
    }
    const turnSign: 1 | -1 = k > 0 ? 1 : -1;
    plan.props.push({ kind: 'chevron', x: cx, y0: p.position.y, z: cz, yaw: Math.atan2(tx, tz), turnSign, hex: turnSign > 0 ? 0xff36c6 : 0x00e8ff });
  }
}

/** Palms, street trees, signals, shelters and guardrails along every ground-level barrier run. */
function streetscape(ctx: Ctx, runs: readonly BarrierRun[]) {
  const { roads, grid, plan } = ctx;
  const pal = BIOME_PALETTES[RENDER.cityBiome];
  runs.forEach((run, ri) => {
    if (run.points.length < 2) return;
    const walk = innerWalker(run);
    const limit = run.closed ? walk.total : walk.end + 1e-9;
    let slot = 0;
    for (let s = walk.start + (ri % 2 ? 12 : 4); s < limit; s += DISTRICTS.mixed.spacing) {
      const i = walk.atInside(s);
      const p = run.points[i];
      if (!run.closed && (walk.L[i] < walk.start || walk.L[i] > walk.end)) continue;
      if (p.y > GROUND_MAX_Y || p.y < -GROUND_MAX_Y) continue;
      if (nearAvoid(ctx, p.x, p.z, 14)) continue;
      const dist = districtAt(ctx, p.x, p.z);
      const rules = originalRules(dist);
      const set = rules.setback(p.offset);
      if (set < 1.9) continue;
      const reach = p.thickness + Math.min(2.1, set * 0.55);
      const bx = p.x + p.nx * reach;
      const bz = p.z + p.nz * reach;
      if (roads.clearance(bx, bz) < 0.9 || grid.has(bx, bz, ROAD | TAKEN | POLE)) continue;
      const [tx, tz] = walk.tangent(i);
      const yaw = Math.atan2(tx, tz);
      const near = roads.nearest(p.x, p.z, 40);
      const curv = near ? near.curv : 0;
      if (dist === 'commercial' && shoppingAt(ctx, p.x, p.z)) {
        slot++;
        continue;
      }
      const h = hashUnit(bx, bz, slot + 19);
      const y0 = p.y;

      if (slot % 7 === 3 && Math.abs(curv) < 1 / 180) {
        const arm = Math.min(3.8, reach + 0.6);
        if (roads.fits(bx, bz, y0, SIGNAL_HEIGHT) && roads.fits(bx - p.nx * arm, bz - p.nz * arm, y0, SIGNAL_HEIGHT)) {
          plan.props.push({ kind: 'signal', x: bx, y0, z: bz, yaw, inX: -p.nx, inZ: -p.nz, arm });
          grid.mark(bx, bz, TAKEN, false);
        } else {
          plan.skippedUnderDeck++;
        }
      } else if (slot % 6 === 2 && set >= 3.2 && rules.furniture.includes('shelter')) {
        const free = rectPoints(bx, bz, tx, tz, 2.8, 0.9, (x, z) => !grid.has(x, z, ROAD | TAKEN) && roads.fits(x, z, y0, SHELTER_HEIGHT));
        if (free) {
          plan.props.push({ kind: 'shelter', x: bx, y0, z: bz, yaw, tx, tz });
          rectPoints(bx, bz, tx, tz, 2.8, 0.9, (x, z) => grid.mark(x, z, TAKEN, false));
        }
      } else if (dist !== 'industrial' || h < 0.25) {
        const palmChance = dist === 'waterfront' ? Math.max(0.82, pal.palmShare) : dist === 'downtown' ? pal.palmShare * 0.6 : pal.palmShare;
        const scale = 0.88 + h * 0.28;
        const prop: PlannedProp = { kind: h < palmChance ? 'palm' : 'tree', x: bx, y0, z: bz, yaw: yaw + h * 6.28, scale };
        if (roads.fits(bx, bz, y0, propHeight(prop))) {
          plan.props.push(prop);
          grid.mark(bx, bz, TAKEN, false);
        } else {
          plan.skippedUnderDeck++;
        }
      }

      if (rules.furniture.includes('guardrail') && slot % 4 === 0 && set >= 2.6 && Math.abs(curv) < 1 / 160) {
        const gx = p.x + p.nx * (p.thickness + 0.95);
        const gz = p.z + p.nz * (p.thickness + 0.95);
        if (roads.clearance(gx, gz) >= 0.55 && roads.fits(gx, gz, y0, GUARDRAIL_HEIGHT)) {
          plan.props.push({ kind: 'guardrail', x: gx, y0, z: gz, yaw, tx, tz, len: 6.0 });
        }
      }
      slot++;
    }
  });
}

/** Raised sidewalk strips beside ground-level barrier faces only (a raised deck has no sidewalk). */
function pavement(ctx: Ctx, runs: readonly BarrierRun[]) {
  for (const run of runs) {
    const pts = run.points;
    const n = pts.length;
    const ground = pts.map(p => Math.abs(p.y) <= GROUND_MAX_Y);
    const allGround = ground.every(Boolean);
    const emit = (idx: number[]) => {
      if (idx.length < 2) return;
      const strip: PavementStrip = { inner: [], outer: [], v: [], w: [] };
      let along = 0;
      for (let k = 0; k < idx.length; k++) {
        const p = pts[idx[k]];
        if (k > 0) {
          const q = pts[idx[k - 1]];
          along += Math.hypot(p.x - q.x, p.z - q.z);
        }
        const pass = rebuiltAt(ctx, p.x, p.z, 40);
        const setback = pass === 'boulevard' ? 8.5 : pass === 'akiba' ? DISTRICTS.commercial.setback()
          : originalRules(districtAt(ctx, p.x, p.z)).setback(p.offset);
        const out = p.thickness + setback;
        strip.inner.push(p.x, p.z);
        strip.outer.push(p.x + p.nx * out, p.z + p.nz * out);
        strip.v.push(along / 4);
        strip.w.push(out);
      }
      ctx.plan.pavement.push(strip);
    };
    if (run.closed && allGround) {
      emit([...Array.from({ length: n }, (_, i) => i), 0]);
      continue;
    }
    let cur: number[] = [];
    for (let i = 0; i < n; i++) {
      if (ground[i]) cur.push(i);
      else {
        emit(cur);
        cur = [];
      }
    }
    emit(cur);
  }
}

/**
 * Plans the whole city around a NetworkRoute. Deterministic for a fixed seed; reads only route outputs.
 * Order: rasterise roads → reserve hook → authored landmarks/overheads/tunnels → gantries → guessed
 * overheads/tunnel → lamps → street rows → guessed landmarks → skyline → streetscape → pavement.
 */
export function planNetworkCity(route: NetworkRoute, options: NetworkCityPlanOptions = {}): NetworkCityPlan {
  return withDistrictPasses(route.definition, () => planCity(route, options));
}

function planCity(route: NetworkRoute, options: NetworkCityPlanOptions): NetworkCityPlan {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  const grow = (x: number, z: number) => {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  };
  for (const e of route.compiledEdges) for (let i = 0; i < e.sampleCount; i++) grow(e.px[i], e.pz[i]);
  for (const j of route.junctions) {
    for (const v of j.boundary) grow(v.x, v.z);
    for (const a of j.blockedArms) {
      const dl = Math.hypot(a.dirXZ[0], a.dirXZ[1]) || 1;
      grow(a.origin[0] + (a.dirXZ[0] / dl) * a.visualLength, a.origin[2] + (a.dirXZ[1] / dl) * a.visualLength);
    }
  }
  const margin = 520;
  const grid = new Occupancy(minX - margin, minZ - margin, maxX + margin, maxZ + margin);
  const roads = new RoadLookup(grid);
  const plan: NetworkCityPlan = {
    bounds: { minX, minZ, maxX, maxZ },
    grid,
    roads,
    buildings: [],
    poles: [],
    landmarks: [],
    lamps: [],
    props: [],
    gantries: [],
    overheads: [],
    tunnels: [],
    pavement: [],
    stubs: [],
    piers: [],
    walkRuns: [],
    skippedUnderDeck: 0,
    warnings: [],
  };
  const edgeRouteS = new Map<string, { startS: number; length: number; direction: 1 | -1 }>();
  for (const o of route.occurrences) if (!edgeRouteS.has(o.edgeId)) edgeRouteS.set(o.edgeId, { startS: o.startS, length: o.length, direction: o.direction });
  const ctx: Ctx = { shoppingBackRows: new Set(), route, rnd: seededRandom(options.seed ?? RENDER.citySeed), grid, roads, plan, avoid: [], edgeRouteS };

  // 1. Occupancy: every edge ribbon, junction patch, barrier band, blocked stub and pier.
  rasterEdges(ctx);
  rasterJunctions(ctx);
  rasterRuns(ctx, route.barriers);
  const stubRuns = rasterStubs(ctx);
  rasterPiers(ctx);
  const runs = [...route.barriers, ...stubRuns];
  plan.walkRuns = runs;
  options.reserve?.(grid, roads);

  // 2. Authored data first.
  const detail = RENDER.buildingDetail >= 1;
  const authoredLm = route.definition.landmarks ?? [];
  const authoredOh = route.definition.overheads ?? [];
  if (detail && RENDER.landmarks && authoredLm.length) authoredLandmarks(ctx, authoredLm);
  if (detail && RENDER.landmarks) {
    for (const [x,z,r] of route.definition.reservedPlots ?? []) claim(grid,x,z,0,1,r,r);
  }
  if (detail && authoredOh.length) authoredOverheads(ctx, authoredOh);
  const hasAuthoredTunnels = detail && RENDER.tunnels ? authoredTunnels(ctx) : route.compiledEdges.some(e => e.definition.tunnels?.length);

  // 3. Start gantry, sign gantries, guessed infrastructure.
  const startFrame = route.sampleAt(route.startS, sec);
  ctx.avoid.push({ x: startFrame.position.x, z: startFrame.position.z, r: Math.max(startFrame.leftWidth, startFrame.rightWidth) + 4 });
  const kurogane = route.definition.cityDecorator === 'kurogane-ridge';
  const arashi = route.definition.cityDecorator === 'arashi-dam';
  const minato = route.definition.cityDecorator === 'minato-interchange';
  const yotsuba = route.definition.cityDecorator === 'yotsuba-metro';
  const sakuragi = route.definition.cityDecorator === 'sakuragi-canal';
  const kazan = route.definition.cityDecorator === 'kazan-steelworks';
  const archS = [route.wrapS(route.startS)];
  const gantryS = gantries(ctx, archS);
  const infraS = authoredOh.length || kurogane || arashi || minato || yotsuba || sakuragi || kazan ? [] : guessedOverheads(ctx, [...archS, ...gantryS]);
  if (!hasAuthoredTunnels && !kurogane && !arashi && !minato && !yotsuba && !sakuragi && !kazan) {
    const ts = guessedTunnel(ctx, [...archS, ...gantryS, ...infraS]);
    if (ts >= 0) infraS.push(ts);
  }
  lamps(ctx, runs);

  // 4. Buildings, landmarks, skyline.
  // Preserve both the occupancy decisions and the random stream of every other district.
  const passes = {
    akiba: {
      replace: akibaPlot,
      fill() {
        shopCorners(ctx);
        for (const edge of route.compiledEdges) {
          if (isShoppingStreet(edge.id, edge.definition.district)) shoppingStreet(ctx, edge, options.seed ?? RENDER.citySeed);
        }
        assignBusinesses(plan.buildings);
      },
    },
    boulevard: { replace: boulevardPlot, fill: () => boulevard(ctx) },
    docks: { replace: docksPlot, fill: () => docks(ctx) },
    waterfront: { replace: waterfrontPlot, fill: () => waterfront(ctx) },
    station: { replace: stationPlot, fill: () => station(ctx) },
    skyway: { fill: () => skyway(ctx) },
  };
  const active = DISTRICT_PASSES.filter(pass =>
    RENDER.cityDistricts && route.compiledEdges.some(edge => edgeHasPass(edge.id, pass)));
  const reserved = active.length ? grid.bits.slice() : null;
  const layers = Math.round(RENDER.cityLayers);
  for (const run of runs) streetRow(ctx, run, 0);
  if (layers >= 2) for (const run of runs) streetRow(ctx, run, 1);
  if (layers >= 2 && detail && RENDER.landmarks && !authoredLm.length) guessedLandmarks(ctx);
  if (layers >= 3) skyline(ctx);
  if (route.definition.kuroganeArea) applyKuroganeDistrictPass(ctx);
  if (route.definition.minatoArea) applyMinatoDistrictPass(ctx);
  if (route.definition.arashiArea) applyArashiDistrictPass(ctx);
  if (route.definition.yotsubaArea) applyYotsubaDistrictPass(ctx);
  if (route.definition.tatsumiArea) applyTatsumiDistrictPass(ctx);
  if (route.definition.sakuragiArea) applySakuragiDistrictPass(ctx);
  if (route.definition.kazanArea) applyKazanDistrictPass(ctx);

  function dressStreets() {
    if (RENDER.streetscape && detail) {
      chevrons(ctx);
      streetscape(ctx, runs);
    }
  }
  if (reserved) {
    plan.originalPlots = plan.buildings;
    // Each pass sees all earlier districts at their original placement time.
    // Restore infrastructure, then re-claim surviving plots before filling vacancies.
    for (const pass of active) {
      // The legacy street slot counter spans districts. Finish it on the D1 grid.
      if (pass === 'boulevard') dressStreets();
      const entry = passes[pass];
      // Additive passes keep the preceding pass's occupancy, including non-building lots.
      if (!('replace' in entry)) {
        entry.fill();
        continue;
      }
      grid.bits.set(reserved);
      const { replace, fill } = entry;
      plan.buildings = plan.buildings.flatMap(b => replace(ctx, b));
      for (const { footprint: f } of [...plan.buildings, ...plan.landmarks]) {
        claim(grid, f.cx, f.cz, f.ax, f.az, f.hu, f.hv);
      }
      reserveBoulevard(ctx);
      reserveDocks(ctx);
      if (plan.promenade) {
        for (const [x,z,w,d,yaw] of plan.promenade.lots) claim(grid,x,z,Math.cos(yaw),-Math.sin(yaw),w/2,d/2);
      }
      fill();
    }
  }

  if (!active.includes('boulevard')) dressStreets();
  if (route.definition.kuroganeArea) pruneKuroganeProps(ctx);
  if (route.definition.minatoArea) pruneMinatoProps(ctx);
  if (route.definition.arashiArea) pruneArashiProps(ctx);
  if (route.definition.yotsubaArea) pruneYotsubaProps(ctx);
  if (route.definition.tatsumiArea) pruneTatsumiProps(ctx);
  if (route.definition.sakuragiArea) pruneSakuragiProps(ctx);
  if (route.definition.kazanArea) pruneKazanProps(ctx);
  pavement(ctx, runs);
  return plan;
}

// Re-exported for tests and C1a-5 hooks.
export * from './cityPlanning';
export { CELL, CLEAR, DECK, ROAD, TAKEN };
export type { CompiledJunction };
