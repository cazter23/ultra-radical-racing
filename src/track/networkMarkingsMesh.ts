// Road markings and cat's-eye stud builders for NetworkRoute city roads.
import * as THREE from 'three';
import type { CompiledEdge, NetworkRoute } from './NetworkRoute';
import {
  resolvedCityDecorator,
  type Lane,
  type RoadSurfaceTheme,
} from './route';
import { MARKING_THEME_SPECS } from './roadSurfaceThemes';
import { sampleCompiledEdge, subtractIntervals, type EdgeSample, type GeoBuilder } from './networkMeshGeo';

const DASH_PERIOD = 9.0; // matches trackMesh.ts 9 m dash / 9 m gap
const MOUTH_DASH_SETBACK = 4.0; // m clear before junction mouths for lane dashes
const MOUTH_DOUBLE_YELLOW_SETBACK = 2.35; // stops cleanly at the back of the stop bar
const STOP_BAR_SETBACK = 2.0; // m before junction mouth
const STOP_BAR_HALF_LEN = 0.325; // 0.65 m longitudinal stop-bar thickness

/** Emits a flat road-marking ribbon along a CompiledEdge over [u0, u1], sampling exact intermediate edge vertices. */
export function appendEdgeStripe(
  builder: GeoBuilder,
  edge: CompiledEdge,
  sampleLanes: readonly (readonly Lane[])[],
  u0: number,
  u1: number,
  latRange: (s: EdgeSample) => readonly [number, number] | null,
  yLift = 0.018,
  color?: THREE.Color,
): void {
  if (u1 - u0 < 0.04) return;
  const us: number[] = [u0];
  for (let i = 0; i < edge.sampleCount; i++) {
    const u = edge.sampleU[i];
    if (u > u0 + 1e-5 && u < u1 - 1e-5) us.push(u);
  }
  us.push(u1);

  const cr = color ? color.r : 1;
  const cg = color ? color.g : 1;
  const cb = color ? color.b : 1;
  const rowA: number[] = [];
  const rowB: number[] = [];
  for (let k = 0; k < us.length; k++) {
    const s = sampleCompiledEdge(edge, us[k], sampleLanes);
    const range = latRange(s);
    if (!range) return;
    const [la, lb] = range;
    const rx = -s.tz, rz = s.tx;
    rowA.push(builder.addVert(s.x + rx * la, s.y + yLift, s.z + rz * la, 0, 1, 0, 0, us[k], cr, cg, cb));
    rowB.push(builder.addVert(s.x + rx * lb, s.y + yLift, s.z + rz * lb, 0, 1, 0, 1, us[k], cr, cg, cb));
  }
  for (let k = 0; k < us.length - 1; k++) {
    builder.pushQuadIndices(rowA[k], rowB[k], rowB[k + 1], rowA[k + 1], 0, 1, 0);
  }
}

/** Appends a bold forward-pointing painted road chevron at `u` on `edge` (for jump launches & expressway guides). */
export function appendRoadChevron(
  builder: GeoBuilder,
  edge: CompiledEdge,
  sampleLanes: readonly (readonly Lane[])[],
  u: number,
  halfSpan: number,
  apexLen: number,
  barThick: number,
  color: THREE.Color,
  yLift = 0.021,
): void {
  if (u - apexLen < 0.5 || u + barThick > edge.length - 0.5) return;
  const sTip = sampleCompiledEdge(edge, u, sampleLanes);
  const sTail = sampleCompiledEdge(edge, u - apexLen, sampleLanes);
  const sTipBack = sampleCompiledEdge(edge, u - barThick, sampleLanes);
  const sTailBack = sampleCompiledEdge(edge, Math.max(0.2, u - apexLen - barThick), sampleLanes);
  const rx0 = -sTip.tz, rz0 = sTip.tx;
  const rx1 = -sTail.tz, rz1 = sTail.tx;
  const midTip = (sTip.rw - sTip.lw) * 0.5;
  const midTail = (sTail.rw - sTail.lw) * 0.5;
  const w = Math.min(halfSpan, Math.min(sTip.lw, sTip.rw) - 1.2);
  if (w < 1.2) return;
  const pt = (s: EdgeSample, rx: number, rz: number, lat: number): [number, number, number] => [
    s.x + rx * lat, s.y + yLift, s.z + rz * lat,
  ];
  // Left & right arms of the forward-pointing V chevron
  builder.addFlatQuad(
    pt(sTail, rx1, rz1, midTail - w),
    pt(sTip, rx0, rz0, midTip),
    pt(sTipBack, rx0, rz0, midTip),
    pt(sTailBack, rx1, rz1, midTail - w),
    0, 1, 0, undefined, undefined, undefined, undefined, color,
  );
  builder.addFlatQuad(
    pt(sTip, rx0, rz0, midTip),
    pt(sTail, rx1, rz1, midTail + w),
    pt(sTailBack, rx1, rz1, midTail + w),
    pt(sTipBack, rx0, rz0, midTip),
    0, 1, 0, undefined, undefined, undefined, undefined, color,
  );
}

/** Appends diagonal hazard hatch stripes across a lateral band [latA, latB] along [u0, u1]. */
export function appendDiagonalHatches(
  builder: GeoBuilder,
  edge: CompiledEdge,
  sampleLanes: readonly (readonly Lane[])[],
  u0: number,
  u1: number,
  side: -1 | 1,
  bandW: number,
  pitch: number,
  color: THREE.Color,
  yLift = 0.019,
): void {
  const barLen = pitch * 0.36;
  const skew = bandW * 0.85;
  for (let u = u0 + 1; u + barLen + skew < u1 - 1; u += pitch) {
    const sA = sampleCompiledEdge(edge, u, sampleLanes);
    const sB = sampleCompiledEdge(edge, u + barLen, sampleLanes);
    const sC = sampleCompiledEdge(edge, u + barLen + skew, sampleLanes);
    const sD = sampleCompiledEdge(edge, u + skew, sampleLanes);
    const pt = (s: EdgeSample, inner: boolean): [number, number, number] => {
      const rx = -s.tz, rz = s.tx;
      const edgeLat = side < 0 ? -s.lw + 0.58 : s.rw - 0.58;
      const lat = inner ? edgeLat - side * bandW : edgeLat;
      return [s.x + rx * lat, s.y + yLift, s.z + rz * lat];
    };
    builder.addFlatQuad(pt(sA, false), pt(sB, false), pt(sC, true), pt(sD, true), 0, 1, 0, undefined, undefined, undefined, undefined, color);
  }
}

/** Copy of the lane samples with every lane running forward. For paint only: route and AI lane metadata stay as authored. */
export function oneWayPaintLanes(lanesByEdge: ReadonlyMap<string, readonly (readonly Lane[])[]>) {
  const painted = new Map<string, readonly (readonly Lane[])[]>();
  for (const [id, samples] of lanesByEdge) {
    painted.set(id, samples.map(lanes => lanes.map(l => ({ ...l, direction: 1 as const }))));
  }
  return painted;
}

/** Emits all street road markings: edge lines, white lane dashes, double-yellow opposing dividers, stop bars & stub dashes. */
export function appendAllMarkings(
  route: NetworkRoute,
  yellowBuilder: GeoBuilder,
  whiteBuilder: GeoBuilder,
  accentBuilder: GeoBuilder,
  lanesByEdge: ReadonlyMap<string, readonly (readonly Lane[])[]>,
  surfaceTheme: RoadSurfaceTheme,
): void {
  const markSpec = MARKING_THEME_SPECS[surfaceTheme];
  const isAuthoredCircuit = Boolean(resolvedCityDecorator(route.definition));
  const dashPeriod = isAuthoredCircuit ? markSpec.dashPeriod : DASH_PERIOD;
  const dashFill = isAuthoredCircuit ? markSpec.dashFill : 0.5;
  const internalVia = new Set(route.junctions.flatMap(j => j.internalViaEdgeIds));
  const startMouthSetback = new Map<string, number>();
  const endMouthSetback = new Map<string, number>();

  for (const junc of route.junctions) {
    for (const app of junc.definition.approaches) {
      const sb = app.setback ?? 0;
      if (app.attach === 'start') {
        startMouthSetback.set(app.edgeId, Math.max(startMouthSetback.get(app.edgeId) ?? 0, sb));
      } else {
        endMouthSetback.set(app.edgeId, Math.max(endMouthSetback.get(app.edgeId) ?? 0, sb));
      }
    }
  }

  for (const edge of route.compiledEdges) {
    const sampleLanes = lanesByEdge.get(edge.id)!;
    const isInternal = internalVia.has(edge.id);
    const hasStartMouth = startMouthSetback.has(edge.id);
    const hasEndMouth = endMouthSetback.has(edge.id);
    const uEdgeStart = hasStartMouth ? startMouthSetback.get(edge.id)! : 0;
    const uEdgeEnd = hasEndMouth ? edge.length - endMouthSetback.get(edge.id)! : edge.length;
    if (uEdgeEnd - uEdgeStart < 0.05) continue;

    const firstLanes = sampleLanes[0];
    const allReverse = firstLanes.length > 0 && firstLanes.every(l => l.direction === -1);

    // 1. Edge lines: yellow on left, white on right; break cleanly across barrierGaps and junction mouths.
    for (const side of [-1, 1] as const) {
      const gaps = edge.barrierGaps.filter(g => g.side === side);
      const intervals = subtractIntervals(uEdgeStart, uEdgeEnd, gaps);
      const isYellow = allReverse ? side === 1 : side === -1;
      const target = isYellow ? yellowBuilder : whiteBuilder;
      const latRange = side === -1
        ? (s: EdgeSample): readonly [number, number] => [-s.lw + 0.3, -s.lw + 0.56]
        : (s: EdgeSample): readonly [number, number] => [s.rw - 0.56, s.rw - 0.3];
      for (const [a, b] of intervals) {
        appendEdgeStripe(target, edge, sampleLanes, a, b, latRange, 0.018);
      }
    }

    if (isInternal) continue;

    // 2. Lane dividers: white dashes between same-direction lanes (stopping 4 m before mouths),
    //    double solid yellow between opposite-direction lanes.
    const dashMin = hasStartMouth ? uEdgeStart + MOUTH_DASH_SETBACK : uEdgeStart;
    const dashMax = hasEndMouth ? uEdgeEnd - MOUTH_DASH_SETBACK : uEdgeEnd;
    const dblMin = hasStartMouth ? uEdgeStart + MOUTH_DOUBLE_YELLOW_SETBACK : uEdgeStart;
    const dblMax = hasEndMouth ? uEdgeEnd - MOUTH_DOUBLE_YELLOW_SETBACK : uEdgeEnd;

    const pairs = new Map<string, readonly [string, string]>();
    for (let i = 0; i < edge.sampleCount; i++) {
      const lanes = sampleLanes[i];
      for (let k = 1; k < lanes.length; k++) {
        pairs.set(`${lanes[k - 1].id}/${lanes[k].id}`, [lanes[k - 1].id, lanes[k].id]);
      }
    }

    for (const [idA, idB] of pairs.values()) {
      const pairInfo = (lanes: readonly Lane[]) => {
        const k = lanes.findIndex(l => l.id === idA);
        if (k < 0 || lanes[k + 1]?.id !== idB) return null;
        return {
          centre: 0.5 * (lanes[k].centre + lanes[k + 1].centre),
          sameDir: lanes[k].direction === lanes[k + 1].direction,
        };
      };

      // Walk contiguous runs along sample segments where (idA, idB) remain adjacent with constant direction relation.
      let seg = 0;
      const segCount = edge.sampleCount - 1;
      while (seg < segCount) {
        const info0 = pairInfo(sampleLanes[seg]);
        const info1 = pairInfo(sampleLanes[seg + 1]);
        if (!info0 || !info1 || info0.sameDir !== info1.sameDir) {
          seg++;
          continue;
        }
        const sameDir = info0.sameDir;
        const runStart = edge.sampleU[seg];
        while (seg < segCount) {
          const a = pairInfo(sampleLanes[seg]);
          const b = pairInfo(sampleLanes[seg + 1]);
          if (!a || !b || a.sameDir !== sameDir || b.sameDir !== sameDir) break;
          seg++;
        }
        const runEnd = edge.sampleU[seg];

        if (!sameDir) {
          // Double solid amber-yellow divider for opposing lanes.
          const a = Math.max(runStart, dblMin);
          const b = Math.min(runEnd, dblMax);
          if (b - a >= 0.05) {
            for (const shift of [-0.14, 0.14]) {
              appendEdgeStripe(
                yellowBuilder,
                edge,
                sampleLanes,
                a,
                b,
                (s) => {
                  const p = pairInfo(s.lanes);
                  return p ? [p.centre + shift - 0.08, p.centre + shift + 0.08] : null;
                },
                0.018,
              );
            }
          }
        } else if (isAuthoredCircuit && markSpec.centerDoubleAmber && pairs.size === 1) {
          // Japanese mountain touge: bold double-amber center divider between the two highway lanes
          const a = Math.max(runStart, dblMin);
          const b = Math.min(runEnd, dblMax);
          if (b - a >= 0.05) {
            for (const shift of [-0.14, 0.14]) {
              appendEdgeStripe(
                yellowBuilder,
                edge,
                sampleLanes,
                a,
                b,
                (s) => {
                  const p = pairInfo(s.lanes);
                  return p ? [p.centre + shift - 0.08, p.centre + shift + 0.08] : null;
                },
                0.018,
              );
            }
          }
        } else {
          // White dashed divider for same-direction lanes, stopping 4 m before junction mouths.
          const a = Math.max(runStart, dashMin);
          const b = Math.min(runEnd, dashMax);
          if (b - a >= 0.05) {
            const stride = dashPeriod * 2;
            const firstBlock = Math.floor(a / stride);
            const lastBlock = Math.floor(b / stride);
            for (let blk = firstBlock; blk <= lastBlock; blk++) {
              const da = Math.max(a, blk * stride);
              const db = Math.min(b, blk * stride + stride * dashFill);
              if (db - da < 0.25) continue;
              appendEdgeStripe(
                whiteBuilder,
                edge,
                sampleLanes,
                da,
                db,
                (s) => {
                  const p = pairInfo(s.lanes);
                  return p ? [p.centre - 0.11, p.centre + 0.11] : null;
                },
                0.018,
              );
            }
          }
        }
      }
    }
  }

  // 3. Stop bars at incoming junction approaches (full width on one-way, incoming lanes only on two-way).
  for (const junc of route.junctions) {
    for (const app of junc.definition.approaches) {
      const edge = route.edgeById(app.edgeId);
      if (!edge || internalVia.has(edge.id)) continue;
      const sampleLanes = lanesByEdge.get(edge.id)!;
      const sb = app.setback ?? 0;
      const uMouth = app.attach === 'start' ? sb : edge.length - sb;
      const uBar = app.attach === 'start' ? uMouth + STOP_BAR_SETBACK : uMouth - STOP_BAR_SETBACK;
      if (uBar < STOP_BAR_HALF_LEN || uBar > edge.length - STOP_BAR_HALF_LEN) continue;

      const s = sampleCompiledEdge(edge, uBar, sampleLanes);
      const incomingDir = app.attach === 'end' ? 1 : -1;
      const incomingIdx: number[] = [];
      for (let k = 0; k < s.lanes.length; k++) {
        if (s.lanes[k].direction === incomingDir) incomingIdx.push(k);
      }
      if (incomingIdx.length === 0) continue;

      let latMin: number;
      let latMax: number;
      if (incomingIdx.length === s.lanes.length) {
        latMin = -s.lw + 0.65;
        latMax = s.rw - 0.65;
      } else {
        const first = incomingIdx[0];
        const last = incomingIdx[incomingIdx.length - 1];
        latMin = first === 0
          ? -s.lw + 0.65
          : 0.5 * (s.lanes[first - 1].centre + s.lanes[first].centre) + 0.35;
        latMax = last === s.lanes.length - 1
          ? s.rw - 0.65
          : 0.5 * (s.lanes[last].centre + s.lanes[last + 1].centre) - 0.35;
      }
      if (latMax - latMin < 0.5) continue;

      appendEdgeStripe(
        whiteBuilder,
        edge,
        sampleLanes,
        uBar - STOP_BAR_HALF_LEN,
        uBar + STOP_BAR_HALF_LEN,
        () => [latMin, latMax],
        0.02,
      );

      // Sakuragi Old Town: terracotta (benigara) crosswalk framing borders at street junctions
      if (isAuthoredCircuit && surfaceTheme === 'heritage') {
        const terra = new THREE.Color(0xb5503c);
        const dirSign = app.attach === 'start' ? 1 : -1;
        for (const off of [0.35, 3.65]) {
          const uc = uMouth + dirSign * off;
          if (uc >= 0.4 && uc <= edge.length - 0.4) {
            appendEdgeStripe(
              accentBuilder,
              edge,
              sampleLanes,
              uc - 0.16,
              uc + 0.16,
              () => [-s.lw + 0.6, s.rw - 0.6],
              0.019,
              terra,
            );
          }
        }
      }
    }

    // 4. Visual stub centre dashes past the barricade on blocked side streets (clean urban sightline).
    for (const arm of junc.blockedArms) {
      const dl = Math.hypot(arm.dirXZ[0], arm.dirXZ[1]) || 1;
      const dx = arm.dirXZ[0] / dl, dz = arm.dirXZ[1] / dl;
      const rx = -dz, rz = dx;
      const ox = arm.origin[0], oz = arm.origin[2];
      const y = junc.y + 0.018;
      const hw = 0.1;
      for (let d = arm.barricadeSetback + 4.5; d + 2.0 < arm.visualLength - 3.0; d += 9.0) {
        const d1 = Math.min(d + 4.5, arm.visualLength - 3.0);
        whiteBuilder.addFlatQuad(
          [ox + dx * d - rx * hw, y, oz + dz * d - rz * hw],
          [ox + dx * d + rx * hw, y, oz + dz * d + rz * hw],
          [ox + dx * d1 + rx * hw, y, oz + dz * d1 + rz * hw],
          [ox + dx * d1 - rx * hw, y, oz + dz * d1 - rz * hw],
          0, 1, 0,
        );
      }
    }
  }

  // 5. Circuit-signature coloured road paint (ETC bands, optical slowdown bars, transit/hazard stripes & jump chevrons)
  if (isAuthoredCircuit) {
    const colRed = new THREE.Color(0xd83434);
    const colEtcPurple = new THREE.Color(0x6e42d8);
    const colEtcGreen = new THREE.Color(0x1ca86e);
    const colGold = new THREE.Color(0xeab308);
    const colHazard = new THREE.Color(0xf2a620);
    const colJump = new THREE.Color(markSpec.jumpAccentHex);

    for (const edge of route.compiledEdges) {
      if (internalVia.has(edge.id)) continue;
      const sampleLanes = lanesByEdge.get(edge.id)!;
      const uStart = startMouthSetback.get(edge.id) ?? 0;
      const uEnd = edge.length - (endMouthSetback.get(edge.id) ?? 0);
      if (uEnd - uStart < 2.0) continue;

      // Painted road-surface launch chevrons ahead of every jump kicker
      for (const jump of edge.definition.jumps ?? []) {
        for (const back of [36, 26, 16, 7]) {
          const uc = jump.startU - back;
          if (uc > uStart + 4 && uc < uEnd - 2) {
            appendRoadChevron(accentBuilder, edge, sampleLanes, uc, 3.6, 4.2, 0.95, colJump, 0.021);
          }
        }
      }

      // Touge & Dam: transverse red anti-skid optical slowdown bars approaching tight hairpins
      if (
        (surfaceTheme === 'touge' && (edge.id === 's4aSwitchback1' || edge.id === 's4cSwitchback2' || edge.id === 's2CliffGallery')) ||
        (surfaceTheme === 'dam' && (edge.id === 's2aIntakeHairpin' || edge.id === 's6aGorgeHairpin'))
      ) {
        const barStart = Math.max(uStart + 6, uStart + 8);
        const barEnd = Math.min(uEnd - 8, barStart + 48);
        for (let u = barStart; u <= barEnd; u += 4.2) {
          appendEdgeStripe(accentBuilder, edge, sampleLanes, u, u + 0.52, s => [-s.lw + 0.9, s.rw - 0.9], 0.019, colRed);
        }
      }

      // Tatsumi Wangan: Japanese ETC purple (Toll) & emerald (PA) painted lane-guide bands
      if (surfaceTheme === 'wangan') {
        if (edge.id === 's4IslandSBends' && uEnd - uStart > 90) {
          const bandStart = Math.max(uStart + 10, uEnd - 110);
          appendEdgeStripe(accentBuilder, edge, sampleLanes, bandStart, uEnd - 2, s => [-s.lw + 1.1, -0.5], 0.016, colEtcPurple);
          appendEdgeStripe(accentBuilder, edge, sampleLanes, bandStart, uEnd - 2, s => [0.5, s.rw - 1.1], 0.016, colEtcGreen);
        } else if (edge.id === 'tollExpress') {
          appendEdgeStripe(accentBuilder, edge, sampleLanes, uStart + 4, uEnd - 4, s => [-s.lw + 1.2, -s.lw + 3.2], 0.016, colEtcPurple);
          appendEdgeStripe(accentBuilder, edge, sampleLanes, uStart + 4, uEnd - 4, s => [s.rw - 3.2, s.rw - 1.2], 0.016, colEtcPurple);
        } else if (edge.id === 'paBypass') {
          appendEdgeStripe(accentBuilder, edge, sampleLanes, uStart + 4, uEnd - 4, s => [-s.lw + 1.2, -s.lw + 3.0], 0.016, colEtcGreen);
          appendEdgeStripe(accentBuilder, edge, sampleLanes, uStart + 4, uEnd - 4, s => [s.rw - 3.0, s.rw - 1.2], 0.016, colEtcGreen);
        }
      }

      // Yotsuba Metro: crisp golden-amber transit lane stripes flanking downtown avenues
      if (surfaceTheme === 'metro' && (edge.id === 's0Concourse' || edge.id === 's1ArcadeEsses')) {
        appendEdgeStripe(accentBuilder, edge, sampleLanes, uStart + 3, uEnd - 3, s => [-s.lw + 0.72, -s.lw + 1.05], 0.019, colGold);
        appendEdgeStripe(accentBuilder, edge, sampleLanes, uStart + 3, uEnd - 3, s => [s.rw - 1.05, s.rw - 0.72], 0.019, colGold);
      }

      // Minato Harbour: yellow diagonal freight-zone hatch strips on customs & rail-yard shoulders
      if (surfaceTheme === 'harbour' && (edge.id === 's0CustomsStraight' || edge.id === 'portRailYard')) {
        appendDiagonalHatches(accentBuilder, edge, sampleLanes, uStart + 8, uEnd - 8, -1, 1.15, 5.5, colHazard, 0.019);
        appendDiagonalHatches(accentBuilder, edge, sampleLanes, uStart + 8, uEnd - 8, 1, 1.15, 5.5, colHazard, 0.019);
      }

      // Arashi Dam: weathered yellow spillway hazard hatching along narrow hydro-dam crest
      if (surfaceTheme === 'dam' && edge.id === 's3DamCrest') {
        appendDiagonalHatches(accentBuilder, edge, sampleLanes, uStart + 6, uEnd - 6, -1, 0.95, 4.8, colHazard, 0.019);
        appendDiagonalHatches(accentBuilder, edge, sampleLanes, uStart + 6, uEnd - 6, 1, 0.95, 4.8, colHazard, 0.019);
      }

      // Kazan Steelworks: yellow/amber industrial hazard hatch zones approaching furnace split
      if (surfaceTheme === 'industrial' && (edge.id === 's2bViaductClimb' || edge.id === 'slagTunnel')) {
        const hStart = edge.id === 's2bViaductClimb' ? Math.max(uStart + 6, uEnd - 80) : uStart + 6;
        const hEnd = edge.id === 'slagTunnel' ? Math.min(uEnd - 6, uStart + 65) : uEnd - 4;
        appendDiagonalHatches(accentBuilder, edge, sampleLanes, hStart, hEnd, -1, 1.1, 4.5, colHazard, 0.019);
        appendDiagonalHatches(accentBuilder, edge, sampleLanes, hStart, hEnd, 1, 1.1, 4.5, colHazard, 0.019);
      }
    }
  }
}

export interface CatEyeSample {
  x: number;
  y: number;
  z: number;
  yaw: number;
  hex: number;
}

/** Collects recessed luminous cat's-eye road stud placements along curves and lane dividers. */
export function collectCatEyes(
  route: NetworkRoute,
  lanesByEdge: ReadonlyMap<string, readonly (readonly Lane[])[]>,
  surfaceTheme: RoadSurfaceTheme,
): CatEyeSample[] {
  if (!resolvedCityDecorator(route.definition)) return [];
  const colors = MARKING_THEME_SPECS[surfaceTheme].catEyeColors;
  if (!colors) return [];

  const [primaryHex, secondaryHex] = colors;
  const internalVia = new Set(route.junctions.flatMap(j => j.internalViaEdgeIds));
  const startMouthSetback = new Map<string, number>();
  const endMouthSetback = new Map<string, number>();
  for (const junc of route.junctions) {
    for (const app of junc.definition.approaches) {
      const sb = app.setback ?? 0;
      if (app.attach === 'start') {
        startMouthSetback.set(app.edgeId, Math.max(startMouthSetback.get(app.edgeId) ?? 0, sb));
      } else {
        endMouthSetback.set(app.edgeId, Math.max(endMouthSetback.get(app.edgeId) ?? 0, sb));
      }
    }
  }

  const out: CatEyeSample[] = [];
  const spacing = surfaceTheme === 'wangan' ? 12 : 14;

  for (const edge of route.compiledEdges) {
    if (internalVia.has(edge.id)) continue;
    const sampleLanes = lanesByEdge.get(edge.id)!;
    const uStart = (startMouthSetback.get(edge.id) ?? 0) + 6;
    const uEnd = edge.length - (endMouthSetback.get(edge.id) ?? 0) - 6;
    if (uEnd - uStart < spacing) continue;

    for (let u = uStart; u <= uEnd; u += spacing) {
      const s = sampleCompiledEdge(edge, u, sampleLanes);
      const yaw = Math.atan2(s.tx, s.tz);
      const rx = -s.tz, rz = s.tx;

      // Edge-line cat's-eyes flanking the roadway
      const leftHex = surfaceTheme === 'wangan' && edge.id === 'tollExpress' ? 0x9b6eff
        : surfaceTheme === 'wangan' && edge.id === 'paBypass' ? 0x2ce69b
        : primaryHex;
      const rightHex = secondaryHex;
      for (const [lat, hex] of [[-s.lw + 0.43, leftHex], [s.rw - 0.43, rightHex]] as const) {
        out.push({ x: s.x + rx * lat, y: s.y + 0.02, z: s.z + rz * lat, yaw, hex });
      }

      // Centre lane-divider stud on multi-lane curves / expressways
      if (s.lanes.length >= 2) {
        const mid = 0.5 * (s.lanes[0].centre + s.lanes[s.lanes.length - 1].centre);
        out.push({ x: s.x + rx * mid, y: s.y + 0.02, z: s.z + rz * mid, yaw, hex: primaryHex });
      }
    }
  }
  return out;
}
