import { Matrix4, InstancedMesh, Vector3 } from 'three';
import { stationGeometry } from '../src/render/stationArt';
import { futureSites, siteGeometry } from '../src/render/futureArchitecture';
import { harbourGeometry } from '../src/render/harbourArt';
import { meetCars } from '../src/render/meetCars';
import { meetProps } from '../src/render/meetProps';
import { crowdMesh, spectators } from '../src/render/meetPeople';
import fs from 'node:fs';
// C1a-4: headless checks for the 3D network city planner (src/render/cityPlan.ts).
// Geometry checks below are independent of the planner's occupancy grid: they re-derive roads,
// junction patches, blocked stubs and deck shadows straight from the compiled NetworkRoute.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RENDER } from '../src/render/renderConfig';
import {
  CLEAR_DECK,
  CLEAR_RAMP,
  GANTRY_HEIGHT,
  GROUND_MAX_Y,
  LAMP_HEIGHT,
  OPEN_END_MARGIN,
  PROP_HEADROOM,
  planNetworkCity,
  propHeight,
  type Footprint,
  type NetworkCityPlan,
} from '../src/render/cityPlan';
import { SHINKAI_BAY_TRACK } from '../src/track/shinkaiBayDef';
import { createNetworkDecor, planNetworkDecor } from '../src/render/networkDecor';
import { createCityBatches } from '../src/render/cityKit';
import { towerLooks, emitBoulevard, emitPromenadeBridge, emitAkibaCrossing, emitShop } from '../src/render/buildingKit';
import { rectPoints } from '../src/render/cityGrid';
import { REBUILT_EDGES, rebuiltDistrict, BLOCKLIST, BUSINESSES, FLOOR, SIGN_CAPACITY, shopName, isShoppingStreet } from '../src/render/districts';
import { ELEVATION_TRACK } from '../src/track/elevationTrackDef';
import { JUNCTION_TRACK } from '../src/track/junctionTrackDef';
import { NetworkRoute, type CompiledEdge } from '../src/track/NetworkRoute';
import type { NetworkRouteDefinition } from '../src/track/route';

const savedRender = { ...RENDER };
beforeEach(() => {
  Object.assign(RENDER, savedRender);
});
afterEach(() => {
  Object.assign(RENDER, savedRender);
});

// ---- independent road geometry -------------------------------------------------------------------------

interface Seg {
  edge: string;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  lo: number;
  ro: number;
  y: number;
  under: number; // deck underside or -Infinity when solid
  ribL: number;
  ribR: number;
}

interface Chunk {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  segs: Seg[];
}

class RoadGeometry {
  readonly chunks: Chunk[] = [];
  readonly polys: { xs: number[]; zs: number[] }[] = [];
  readonly stubs: { ox: number; oz: number; dx: number; dz: number; hw: number; len: number }[] = [];
  readonly piers: { x: number; z: number; r: number }[] = [];

  constructor(readonly route: NetworkRoute) {
    for (const e of route.compiledEdges) this.addEdge(e);
    for (const j of route.junctions) {
      this.polys.push({ xs: j.boundary.map(v => v.x), zs: j.boundary.map(v => v.z) });
      for (const a of j.blockedArms) {
        const l = Math.hypot(a.dirXZ[0], a.dirXZ[1]);
        this.stubs.push({ ox: a.origin[0], oz: a.origin[2], dx: a.dirXZ[0] / l, dz: a.dirXZ[1] / l, hw: a.width / 2, len: a.visualLength });
      }
    }
    for (const e of route.compiledEdges) for (const p of e.definition.piers ?? []) this.piers.push({ x: p.x, z: p.z, r: p.radius ?? 1 });
  }

  private addEdge(e: CompiledEdge) {
    const thick = 3; // both fixtures author 3 m barrier collider bands
    let chunk: Chunk | null = null;
    for (let i = 0; i < e.sampleCount - 1; i++) {
      if (!chunk || chunk.segs.length >= 16) {
        chunk = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, segs: [] };
        this.chunks.push(chunk);
      }
      const y = Math.max(e.py[i], e.py[i + 1]);
      const seg: Seg = {
        edge: e.id,
        ax: e.px[i],
        az: e.pz[i],
        bx: e.px[i + 1],
        bz: e.pz[i + 1],
        ribL: Math.abs(e.leftRibbonOffsets[i]),
        ribR: Math.abs(e.rightRibbonOffsets[i]),
        lo: Math.abs(e.leftRibbonOffsets[i]) + thick,
        ro: Math.abs(e.rightRibbonOffsets[i]) + thick,
        y,
        under: e.slabThickness > 0 ? Math.min(e.py[i], e.py[i + 1]) - e.slabThickness : -Infinity,
      };
      chunk.segs.push(seg);
      const pad = Math.max(seg.lo, seg.ro) + 6;
      chunk.minX = Math.min(chunk.minX, seg.ax - pad, seg.bx - pad);
      chunk.maxX = Math.max(chunk.maxX, seg.ax + pad, seg.bx + pad);
      chunk.minZ = Math.min(chunk.minZ, seg.az - pad, seg.bz - pad);
      chunk.maxZ = Math.max(chunk.maxZ, seg.az + pad, seg.bz + pad);
    }
  }

  /** Calls fn for every edge segment whose (outer + extra) band contains (x, z). */
  forSegmentsAt(x: number, z: number, extra: (s: Seg) => number, fn: (s: Seg) => void) {
    for (const c of this.chunks) {
      if (x < c.minX || x > c.maxX || z < c.minZ || z > c.maxZ) continue;
      for (const s of c.segs) {
        const dx = s.bx - s.ax;
        const dz = s.bz - s.az;
        const len = Math.hypot(dx, dz) || 1;
        const tx = dx / len;
        const tz = dz / len;
        const px = x - s.ax;
        const pz = z - s.az;
        const along = px * tx + pz * tz;
        const lat = -px * tz + pz * tx; // + = right
        const ex = extra(s);
        const inBand = lat >= -(s.lo + ex) && lat <= s.ro + ex;
        if (inBand && along >= -0.05 && along <= len + 0.05) fn(s);
        else if (Math.hypot(px, pz) <= Math.max(s.lo, s.ro) + ex) fn(s);
      }
    }
  }

  /** What road feature (if any) covers (x, z); elevated segments are dilated by their clearance margin. */
  hit(x: number, z: number, elevatedTol = 0.75): string | null {
    let found: string | null = null;
    this.forSegmentsAt(
      x,
      z,
      s => (s.y > GROUND_MAX_Y ? (s.under > 2.5 ? CLEAR_DECK : CLEAR_RAMP) - elevatedTol : 0),
      s => {
        found ??= s.under > 2.5 ? 'deck' : s.y > GROUND_MAX_Y ? 'ramp' : 'road';
      },
    );
    if (found) return found;
    for (const p of this.polys) if (pointInPolygon(p.xs, p.zs, x, z)) return 'junction';
    for (const st of this.stubs) {
      const a = (x - st.ox) * st.dx + (z - st.oz) * st.dz;
      const l = -(x - st.ox) * st.dz + (z - st.oz) * st.dx;
      if (a >= 0 && a <= st.len && Math.abs(l) <= st.hw) return 'stub';
    }
    for (const p of this.piers) if (Math.hypot(x - p.x, z - p.z) <= p.r) return 'pier';
    return null;
  }

  /** Lowest visible deck underside over (x, z) (visual slab = ribbon + 1 m), or Infinity. */
  deckUnderside(x: number, z: number) {
    let best = Infinity;
    for (const c of this.chunks) {
      if (x < c.minX || x > c.maxX || z < c.minZ || z > c.maxZ) continue;
      for (const s of c.segs) {
        if (!(s.under > -Infinity)) continue;
        const dx = s.bx - s.ax;
        const dz = s.bz - s.az;
        const len = Math.hypot(dx, dz) || 1;
        const along = ((x - s.ax) * dx + (z - s.az) * dz) / len;
        const lat = (-(x - s.ax) * dz + (z - s.az) * dx) / len;
        if (along >= -0.5 && along <= len + 0.5 && lat >= -(s.ribL + 1) && lat <= s.ribR + 1) best = Math.min(best, s.under);
      }
    }
    return best;
  }
}

function pointInPolygon(xs: number[], zs: number[], x: number, z: number) {
  let inside = false;
  for (let i = 0, j = xs.length - 1; i < xs.length; j = i++) {
    if (zs[i] > z !== zs[j] > z && x < ((xs[j] - xs[i]) * (z - zs[i])) / (zs[j] - zs[i]) + xs[i]) inside = !inside;
  }
  return inside;
}

function footprintPoints(f: Footprint, step = 1) {
  const out: [number, number][] = [];
  const nu = Math.max(1, Math.ceil((2 * f.hu) / step));
  const nv = Math.max(1, Math.ceil((2 * f.hv) / step));
  for (let i = 0; i <= nu; i++) {
    const u = -f.hu + (2 * f.hu * i) / nu;
    for (let j = 0; j <= nv; j++) {
      const v = -f.hv + (2 * f.hv * j) / nv;
      out.push([f.cx + f.ax * u - f.az * v, f.cz + f.az * u + f.ax * v]);
    }
  }
  return out;
}

/** Every vertical item as (x, z, baseY, height) test points. */
function verticalItems(plan: NetworkCityPlan) {
  const items: { what: string; x: number; z: number; y0: number; h: number }[] = [];
  for (const l of plan.lamps) {
    const arm = l.reach + 1.1;
    items.push({ what: 'lamp', x: l.x, z: l.z, y0: l.y0, h: LAMP_HEIGHT });
    items.push({ what: 'lamp head', x: l.x - l.nx * (arm - 0.5), z: l.z - l.nz * (arm - 0.5), y0: l.y0, h: LAMP_HEIGHT });
  }
  for (const p of plan.props) {
    items.push({ what: p.kind, x: p.x, z: p.z, y0: p.y0, h: propHeight(p) });
    if (p.kind === 'signal') items.push({ what: 'signal arm', x: p.x + p.inX * p.arm, z: p.z + p.inZ * p.arm, y0: p.y0, h: propHeight(p) });
  }
  for (const g of plan.gantries) {
    for (let l = -g.L; l <= g.R; l += 1) items.push({ what: 'gantry', x: g.x + g.rx * l, z: g.z + g.rz * l, y0: 0, h: GANTRY_HEIGHT });
  }
  for (const o of plan.overheads) {
    for (let l = -o.span.leftPier; l <= o.span.rightPier; l += 1) {
      items.push({ what: o.kind, x: o.span.x + o.span.rx * l, z: o.span.z + o.span.rz * l, y0: o.span.y0, h: o.span.clearanceY + 3 });
    }
  }
  return items;
}

const FIXTURES: readonly [string, NetworkRouteDefinition][] = [
  ['junction', JUNCTION_TRACK],
  ['elevation', ELEVATION_TRACK],
];

describe('C1a-4 network city planner', () => {
  const plans = new Map<string, { route: NetworkRoute; plan: NetworkCityPlan; geo: RoadGeometry }>();
  const get = (name: string) => {
    let entry = plans.get(name);
    if (!entry) {
      const def = FIXTURES.find(f => f[0] === name)![1];
      const route = new NetworkRoute(def);
      entry = { route, plan: planNetworkCity(route), geo: new RoadGeometry(route) };
      plans.set(name, entry);
    }
    return entry;
  };

  it('elevation and junction both use the city presentation', () => {
    expect(ELEVATION_TRACK.presentation).toBe('city');
    expect(JUNCTION_TRACK.presentation).toBe('city');
  });

  for (const [name] of FIXTURES) {
    it(`${name}: places a full city (street fronts, back rows, skyline, lamps, trees)`, () => {
      const { plan } = get(name);
      const rows = [0, 1, 2].map(r => plan.buildings.filter(b => b.row === r).length);
      expect(rows[0]).toBeGreaterThan(50);
      expect(rows[1]).toBeGreaterThan(50);
      expect(rows[2]).toBeGreaterThan(150);
      expect(plan.lamps.length).toBeGreaterThan(50);
      expect(plan.props.filter(p => p.kind === 'palm' || p.kind === 'tree').length).toBeGreaterThan(15);
      expect(plan.landmarks.length).toBeGreaterThan(0);
      expect(plan.pavement.length).toBeGreaterThan(0);
      expect(plan.warnings).toEqual([]);
    });

    it(`${name}: no building or landmark footprint touches a road, junction, branch, blocked stub, pier or deck shadow`, () => {
      const { plan, geo } = get(name);
      const bad: string[] = [];
      const footprints = [...plan.buildings.map(b => ({ what: `building row ${b.row}`, f: b.footprint, y0: b.y0 })), ...plan.landmarks.map(l => ({ what: l.kind, f: l.footprint, y0: l.y0 }))];
      for (const { what, f, y0 } of footprints) {
        expect(y0).toBe(0); // buildings stay on the ground, never at ramp road height
        for (const [x, z] of footprintPoints(f)) {
          const h = geo.hit(x, z);
          if (h) {
            bad.push(`${what} at (${f.cx.toFixed(1)}, ${f.cz.toFixed(1)}) hits ${h} at (${x.toFixed(1)}, ${z.toFixed(1)})`);
            break;
          }
        }
      }
      expect(bad).toEqual([]);
    });

    it(`${name}: no lamp, tree, signal, gantry or overhead span stands on a road or is taller than the gap under a deck`, () => {
      const { plan, geo } = get(name);
      const bad: string[] = [];
      for (const it of verticalItems(plan)) {
        const isOverheadSpan = it.what === 'gantry' || it.what === 'monorail' || it.what === 'skybridge' || it.what === 'skytube' || it.what.endsWith('head') || it.what.endsWith('arm');
        if (!isOverheadSpan) {
          const h = geo.hit(it.x, it.z, 10);
          if (h) bad.push(`${it.what} at (${it.x.toFixed(1)}, ${it.z.toFixed(1)}) stands on ${h}`);
        }
        const under = geo.deckUnderside(it.x, it.z);
        if (under < Infinity && under - it.y0 < it.h + PROP_HEADROOM) {
          bad.push(`${it.what} at (${it.x.toFixed(1)}, ${it.z.toFixed(1)}) is ${it.h.toFixed(1)} m tall under a deck at ${under.toFixed(1)} m`);
        }
      }
      expect(bad).toEqual([]);
    });

    it(`${name}: lamps on open barrier runs stop at least 2 m before the run ends`, () => {
      const { plan } = get(name);
      for (const l of plan.lamps) {
        const fx = l.x - l.nx * l.reach;
        const fz = l.z - l.nz * l.reach;
        let best = { d: Infinity, s: 0, total: 0, closed: true };
        for (const run of plan.walkRuns) {
          const cum: number[] = [0];
          for (let i = 1; i < run.points.length; i++) {
            cum.push(cum[i - 1] + Math.hypot(run.points[i].x - run.points[i - 1].x, run.points[i].z - run.points[i - 1].z));
          }
          const total = cum[cum.length - 1];
          run.points.forEach((p, i) => {
            const d = Math.hypot(p.x - fx, p.z - fz);
            if (d < best.d) best = { d, s: cum[i], total, closed: run.closed };
          });
        }
        expect(best.d).toBeLessThan(1e-6);
        if (!best.closed) {
          expect(best.s).toBeGreaterThanOrEqual(2);
          expect(best.total - best.s).toBeGreaterThanOrEqual(2);
        }
      }
      expect(OPEN_END_MARGIN).toBeGreaterThanOrEqual(2);
    });

    it(`${name}: pavement only follows ground-level barrier faces`, () => {
      const { plan } = get(name);
      const ground = new Set<string>();
      const all = new Map<string, number>();
      for (const run of plan.walkRuns) for (const p of run.points) all.set(`${p.x.toFixed(4)},${p.z.toFixed(4)}`, p.y);
      for (const [k, y] of all) if (y <= GROUND_MAX_Y) ground.add(k);
      for (const strip of plan.pavement) {
        for (let i = 0; i < strip.inner.length; i += 2) {
          expect(ground.has(`${strip.inner[i].toFixed(4)},${strip.inner[i + 1].toFixed(4)}`)).toBe(true);
        }
      }
    });

    it(`${name}: placement is deterministic for a fixed seed and changes with the seed`, () => {
      const route = get(name).route;
      const snap = (p: NetworkCityPlan) =>
        JSON.stringify({ b: p.buildings, l: p.landmarks, lamps: p.lamps, props: p.props, g: p.gantries, o: p.overheads, t: p.tunnels, pv: p.pavement });
      const a = snap(planNetworkCity(route));
      const b = snap(planNetworkCity(new NetworkRoute(FIXTURES.find(f => f[0] === name)![1])));
      expect(b).toBe(a);
      expect(snap(planNetworkCity(route, { seed: 7 }))).not.toBe(a);
    });
  }

  it('junction: buildings frame the fork branch and line the blocked side street without blocking it', () => {
    const { route, plan } = get('junction');
    const front = plan.buildings.filter(b => b.row === 0);
    // shortcutBranch runs along z = 175 from x = -15 to -185.
    const north = front.filter(b => b.cx < -20 && b.cx > -180 && b.cz > 185 && b.cz < 215);
    const south = front.filter(b => b.cx < -20 && b.cx > -180 && b.cz < 165 && b.cz > 135);
    expect(north.length).toBeGreaterThanOrEqual(3);
    expect(south.length).toBeGreaterThanOrEqual(3);

    const arm = route.junctions.flatMap(j => j.blockedArms)[0];
    const [dx, dz] = arm.dirXZ;
    const side = (b: { cx: number; cz: number }) => {
      const a = (b.cx - arm.origin[0]) * dx + (b.cz - arm.origin[2]) * dz;
      const l = -(b.cx - arm.origin[0]) * dz + (b.cz - arm.origin[2]) * dx;
      return { a, l };
    };
    const lining = front.map(side).filter(({ a, l }) => a > 0 && a < arm.visualLength && Math.abs(l) > arm.width / 2 && Math.abs(l) < arm.width / 2 + 30);
    expect(lining.filter(p => p.l > 0).length).toBeGreaterThanOrEqual(2);
    expect(lining.filter(p => p.l < 0).length).toBeGreaterThanOrEqual(2);
    // The stub corridor (asphalt + 20 m beyond) stays open: no building centre inside its width.
    const inside = plan.buildings.map(side).filter(({ a, l }) => a > -5 && a < arm.visualLength + 20 && Math.abs(l) < arm.width / 2);
    expect(inside).toEqual([]);
    expect(plan.stubs.map(s => s.armId)).toEqual([arm.id]);
  });

  it('elevation: the bridge keeps open space underneath and buildings stand on the ground beside the ramps', () => {
    const { route, plan, geo } = get('elevation');
    const bridge = route.compiledEdges.find(e => e.id === 'bridge')!;
    const ramp = route.compiledEdges.find(e => e.id === 'ramp')!;
    // Nothing built under the bridge deck (x in [-100, 60], |z| < 12): only the street underneath and low props.
    const under = plan.buildings.filter(b => footprintPoints(b.footprint, 2).some(([x, z]) => x > -100 && x < 60 && Math.abs(z) < 6 + 1));
    expect(under).toEqual([]);
    expect(bridge.slabThickness).toBe(1);
    // Lamps along the street that would hit the 7 m underside were dropped.
    expect(plan.skippedUnderDeck).toBeGreaterThan(0);
    for (const l of plan.lamps) expect(geo.deckUnderside(l.x, l.z)).toBe(Infinity);
    // Buildings line both sides of the climbing ramp at ground level, outside the ramp's clearance.
    const beside = (sign: 1 | -1) =>
      plan.buildings.filter(b => b.row === 0 && b.cx > -245 && b.cx < -105 && Math.sign(b.cz) === sign && Math.abs(b.cz) < 45);
    expect(beside(1).length).toBeGreaterThanOrEqual(2);
    expect(beside(-1).length).toBeGreaterThanOrEqual(2);
    for (const b of [...beside(1), ...beside(-1)]) expect(b.y0).toBe(0);
    expect(ramp.py[ramp.sampleCount - 1]).toBeCloseTo(8, 6);
  });

  it('authored landmarks and overheads replace the guessed ones; authored tunnels use true 3D frames', () => {
    const def: NetworkRouteDefinition = {
      ...JUNCTION_TRACK,
      landmarks: [{ kind: 'expoDome', x: 160, z: 300, yaw: 0.4 }],
      overheads: [{ kind: 'skybridge', x: 0, z: 240, yaw: 0, leftPier: 13, rightPier: 13 }],
    };
    const plan = planNetworkCity(new NetworkRoute(def));
    expect(plan.warnings).toEqual([]);
    expect(plan.landmarks.map(l => [l.kind, l.authored])).toEqual([['expoDome', true]]);
    expect(plan.overheads.map(o => [o.kind, o.authored])).toEqual([['skybridge', true]]);
    expect(plan.overheads[0].span.clearanceY).toBeCloseTo(9.8);

    const bad: NetworkRouteDefinition = { ...JUNCTION_TRACK, landmarks: [{ kind: 'helixTower', x: 0, z: 80 }] };
    const badPlan = planNetworkCity(new NetworkRoute(bad));
    expect(badPlan.landmarks).toEqual([]);
    expect(badPlan.warnings.length).toBe(1);

    const tunnelDef: NetworkRouteDefinition = {
      ...ELEVATION_TRACK,
      edges: ELEVATION_TRACK.edges.map(e => (e.id === 'bridge' ? { ...e, tunnels: [{ startU: 40, endU: 120 }] } : e)),
    };
    const tPlan = planNetworkCity(new NetworkRoute(tunnelDef));
    expect(tPlan.tunnels.length).toBe(1);
    expect(tPlan.tunnels[0].authored).toBe(true);
    expect(tPlan.tunnels[0].frames.length).toBeGreaterThanOrEqual(10);
    for (const fr of tPlan.tunnels[0].frames) {
      expect(fr.y).toBeCloseTo(8, 6);
      expect(fr.x).toBeGreaterThanOrEqual(-60 - 1e-6);
      expect(fr.x).toBeLessThanOrEqual(20 + 1e-6);
    }
  });

  it('overheadDeckAt reports the bridge underside over the street and open sky elsewhere', () => {
    const { plan } = get('elevation');
    expect(plan.roads.overheadDeckAt(0, 0, 0)).toBeCloseTo(7, 1);
    expect(plan.roads.overheadDeckAt(0, 0, 7)).toBe(Infinity);
    expect(plan.roads.overheadDeckAt(0, -100, 0)).toBe(Infinity);
    expect(plan.roads.fits(0, 0, 0, GUARDRAIL_SAFE)).toBe(true);
    expect(plan.roads.fits(0, 0, 0, LAMP_HEIGHT)).toBe(false);
  });

  it('roadClearance is a grid lookup: a full plan stays fast on every network fixture', () => {
    for (const [, def] of FIXTURES) {
      const route = new NetworkRoute(def);
      const t0 = performance.now();
      planNetworkCity(route);
      expect(performance.now() - t0).toBeLessThan(2000);
    }
  });
});

const GUARDRAIL_SAFE = 0.96;

it('Akiba has reproducible shop terraces with clear projecting signs and connected utility poles', () => {
  const route = new NetworkRoute(SHINKAI_BAY_TRACK);
  const build = () => planNetworkCity(route, {
    reserve(grid, roads) { planNetworkDecor(route, grid, roads); },
  });
  const plan = build();
  const shops = plan.buildings.filter(b => b.shop);
  const again = build();
  expect(again.buildings.filter(b => b.shop)).toEqual(shops);
  expect(again.poles).toEqual(plan.poles);
  expect(shops.length).toBeGreaterThan(0);
  expect(new Set(shops.map(b => b.furniture).filter(Boolean))).toEqual(new Set(['vending', 'planter', 'bicycle']));
  expect(isShoppingStreet('stationSouth', 'commercial')).toBe(false);
  expect(isShoppingStreet('midtownBranch', 'commercial')).toBe(false);
  for (const b of shops) {
    expect(b.district).toBe('commercial');
    expect(b.w).toBeGreaterThanOrEqual(6);
    expect(b.w).toBeLessThanOrEqual(12);
    expect([4, 5, 6, 7, 8].map(n => n * FLOOR).some(h => Math.abs(h - b.h) < 1e-6)).toBe(true);
    for (const u of [-b.w/2, 0, b.w/2]) {
      const x = b.cx + b.tx*u - b.nx*(b.d/2 + 1.8);
      const z = b.cz + b.tz*u - b.nz*(b.d/2 + 1.8);
      expect(plan.roads.clearance(x, z)).toBeGreaterThanOrEqual(0.5);
    }
  }
  expect(plan.poles.some(p => p.from)).toBe(true);
  for (const p of plan.poles) {
    expect(plan.roads.clearance(p.x, p.z)).toBeGreaterThanOrEqual(1);
    if (p.from) expect(plan.poles.some(q => q.x === p.from!.x && q.z === p.from!.z)).toBe(true);
  }
});

it('assigns deterministic distinct businesses along each Akiba terrace and across nearby blocks', () => {
  const route = new NetworkRoute(SHINKAI_BAY_TRACK);
  const build = () => planNetworkCity(route, {
    reserve(grid, roads) { planNetworkDecor(route, grid, roads); },
  }).buildings.filter(b => b.shop);
  const shops = build();
  const identities = shops.map(b => b.business!);
  expect(build().map(b => b.business)).toEqual(identities);
  expect(new Set(identities.map(a => a.type)).size).toBe(BUSINESSES.length);
  expect(new Set(identities.map(a => a.slot)).size).toBe(shops.length);
  expect(shops.length).toBeLessThanOrEqual(SIGN_CAPACITY);
  for (const [i, a] of shops.entries()) {
    const { name, type } = identities[i];
    expect(name).toMatch(/^[A-Z]+$/);
    expect(BLOCKLIST.some(word => name.includes(word))).toBe(false);
    if (i) expect(type).not.toBe(identities[i-1].type);
    for (const b of shops.slice(0, i)) {
      const distance = Math.hypot(a.cx-b.cx, a.cz-b.cz);
      if (distance < 150) expect(name).not.toBe(b.business!.name);
      if (distance < 20) expect(type).not.toBe(b.business!.type);
    }
  }
  // Force collisions throughout an entire atlas, including blocked syllable pairs.
  const used = new Set<string>();
  for (let i = 0; i < SIGN_CAPACITY; i++) {
    const name = shopName(0, used);
    expect(BLOCKLIST.some(word => name.includes(word))).toBe(false);
    used.add(name);
  }
  expect(used.size).toBe(SIGN_CAPACITY);
});

it('keeps Akiba back rows and nearby skyline plots at six to twelve storeys', () => {
  const route = new NetworkRoute(SHINKAI_BAY_TRACK);
  const plan = planNetworkCity(route);
  const rows = new Set<number>();
  for (const b of plan.buildings) {
    if (!b.row) continue;
    // Project back rows from the facade across their setback to the owning street.
    // The centre alone can be closer to Civic Turn, a ramp or the off-route branch.
    const setback = b.row === 1 ? b.d/2 + 36 : 0;
    const near = plan.roads.nearest(b.cx - b.nx*setback, b.cz - b.nz*setback, 85);
    if (b.row === 1 && b.district !== 'commercial') expect(b.midrise).toBeUndefined();
    if (!b.midrise) {
      if (!near || (b.row === 1 && b.district !== 'commercial')) continue;
      const edge = route.compiledEdges[near.edge];
      if (!isShoppingStreet(edge.id, edge.definition.district)) continue;
      if (Math.hypot(near.x - b.cx, near.z - b.cz) > 70 + Math.max(near.lo, near.ro)) continue;
    }
    expect(b.midrise).toBeDefined();
    expect(b.h / FLOOR).toBeCloseTo(Math.round(b.h / FLOOR));
    expect(b.h).toBeGreaterThanOrEqual(6 * FLOOR);
    expect(b.h).toBeLessThanOrEqual(12 * FLOOR);
    rows.add(b.row);
  }
  expect(rows).toContain(1);
  expect(rows).toContain(2);
});

it('places both Akiba corners without a plan warning when built as the game builds it', () => {
  const route = new NetworkRoute(SHINKAI_BAY_TRACK);
  const decor = createNetworkDecor(route);
  const plan = planNetworkCity(route, { reserve: (g, r) => decor.reserve(g, r) });
  expect(plan.warnings).toEqual([]);
  expect(decor.plan!.warnings).toEqual([]);
  expect(plan.buildings.filter(b => b.corner).map(b => b.corner)).toEqual(['billboard', 'plaza']);
});

it('keeps the Akiba set pieces off roads and blocked arms below six metres', () => {
  const route = new NetworkRoute(SHINKAI_BAY_TRACK);
  const plan = planNetworkCity(route, {
    reserve(grid, roads) { planNetworkDecor(route, grid, roads); },
  });
  const corners = plan.buildings.filter(b => b.corner);
  const spans = plan.overheads.filter(o => o.span.akiba);
  expect(corners.map(b => b.corner)).toEqual(['billboard', 'plaza']);
  expect(spans.map(o => o.kind)).toEqual(['monorail', 'skybridge']);
  const out = createCityBatches();
  for (const b of corners) emitShop(out, b);
  for (const o of spans) emitAkibaCrossing(out, o);
  // Check emitted dimensions, including caps, awnings, signs and the plaza canopy.
  for (const b of [...out.containers, ...out.buildings, ...out.dark, ...out.palmTrunks, ...out.treeCrowns]) {
    if (b.y - b.sy/2 >= 6) continue;
    expect(rectPoints(b.x, b.z, Math.sin(b.yaw), Math.cos(b.yaw), b.sz/2, b.sx/2,
      (x, z) => plan.roads.clearance(x, z) >= 0.5)).toBe(true);
  }
});

it('rebuilds the boulevard through the final 40 m of Bayview without moving Akiba', async () => {
  expect(Object.keys(REBUILT_EDGES.boulevard.edges)).toEqual(['shinkaiBlvd', 'civicTurn', 'bayviewReturn']);
  expect(rebuiltDistrict('bayviewReturn', 40.01)).toBe('waterfront');
  expect(rebuiltDistrict('bayviewReturn', 40)).toBe('downtown');
  const route = new NetworkRoute(SHINKAI_BAY_TRACK);
  const plan = planNetworkCity(route, {
    reserve(grid, roads) { planNetworkDecor(route, grid, roads); },
  });
  // D4b downtown reference (D2c skyline with skyway corridor height bands).
  const downtown = JSON.stringify([plan.buildings.filter(b => b.tower || b.district === 'downtown'),
    plan.lamps.filter(l => l.banner !== undefined), plan.overheads.filter(o => o.kind === 'skytube')]);
  const before = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(downtown));
  expect(Array.from(new Uint8Array(before), n => n.toString(16).padStart(2, '0')).join(''))
    .toBe('e62e6d64fdf8c9ba1741293d849d7abb467174a1acbc33bd634e1fafae967e0a');
  // D4b opens up the skyway corridor with low/mid-rise height bands and rooftop kit.
  const layout = JSON.stringify(plan, (_, v) => v instanceof Map ? [...v] :
    ArrayBuffer.isView(v) ? Array.from(v as Uint8Array) : v);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(layout));
  expect(Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join(''))
    .toBe('cf35df53c657c5a81c374b604d5b45f3aae7626744d16afa20175ca0d113b9e8');
  for (const file of ['cityPlan', 'districtPasses/akiba', 'districtPasses/boulevard', 'districtPasses/docks', 'districtPasses/waterfront', 'districtPasses/station', 'districtPasses/skyway']) {
    expect(fs.readFileSync('src/render/'+file+'.ts', 'utf8'))
      .not.toMatch(/stationSouth|j4Thru|rampApproach|shutoRamp|bayTunnel|shinkaiOverpass|\b(?:325|402|428|451|307|253|273|191|403|108)\b|-(?:206|246|181|117|82|53|27\.3)\b|skywaySweeper|harbourJump|pierHairpin|dockExit|j[56]Turn|waterfrontS|-(?:232|192|152|148|267|255|138)\b|\b(?:451|530|548|352|308|410)\b|shinkaiBlvd|bayviewReturn|civicTurn|lot\(\s*-?\d|-16\.6|-330|-282|\b222\b|\b186\b|-146|9\.725/);
  }
  expect(plan.boulevard).toBe(true);
  expect(plan.lamps.filter(l => l.banner !== undefined)).toHaveLength(10);
  expect(plan.buildings.some(b => b.tower && b.cz < -220 && Math.abs(b.cx) < 20 && b.h >= 40*FLOOR)).toBe(true);
  // D1b reference dump from main, including shop assignments, footprints and wire spans.
  const dump = JSON.stringify([plan.buildings.filter(b => b.midrise || b.shop), plan.poles]);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(dump));
  expect(Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join(''))
    .toBe('e9ab126c8cade0d48e58b2991b68072e53e83604c6c86cc4101946a9a75fa698');
});

it('replaces scattered yards and clears the road, jump envelope and decks with the emitted harbour', () => {
  const route = new NetworkRoute(SHINKAI_BAY_TRACK);
  const plan = planNetworkCity(route, {
    reserve(grid, roads) { planNetworkDecor(route, grid, roads); },
  });
  expect(plan.originalPlots?.some(b => b.kind === 'yard')).toBe(true);
  expect(plan.buildings.filter(b => b.kind === 'yard')).toEqual([]);
  expect(plan.docks?.cranes).toHaveLength(5);
  expect(plan.promenade?.wheel).toBeDefined();
  const [lx,lz] = plan.docks!.lighthouse;
  const dome = plan.landmarks.find(l => l.kind === 'expoDome')!;
  expect(Math.hypot(lx-dome.x,lz-dome.z)).toBeGreaterThan(35);
  expect(lx-5 >= -255 && lx+5 <= -138 && lz+5 <= 548).toBe(true);
  const geo = new RoadGeometry(route);
  const { geometry, tiles } = harbourGeometry(createCityBatches(),plan.docks,plan.promenade);
  expect(tiles.length).toBeLessThanOrEqual(32);
  const pos = geometry.attributes.position;
  const bad = new Set<string>();
  let overhead = false;
  // Sample triangle edges as well as corners. Long crane beams cross the whole ribbon.
  const a = new Vector3(), b = new Vector3(), p = new Vector3();
  const index = geometry.index!;
  for (let i=0;i<index.count;i++) {
    a.fromBufferAttribute(pos,index.getX(i));
    b.fromBufferAttribute(pos,index.getX(i%3===2 ? i-2 : i+1));
    const count = Math.max(1,Math.ceil(Math.hypot(a.x-b.x,a.z-b.z)));
    for (let j=0;j<count;j++) {
      const { x,y,z } = p.lerpVectors(a,b,j/count);
      geo.forSegmentsAt(x,z,()=>0,s=>{
        const jump = s.edge === 'harbourJump';
        if (jump) overhead = true;
        if (y < Math.max(s.y+6,jump ? 18.52 : 0)) bad.add([x,y,z].map(Math.round).join(','));
      });
    }
  }
  geometry.dispose();
  expect([...bad].slice(0,10)).toEqual([]);
  expect(overhead).toBe(true);
});

it('keeps the stand and arch behind the full barriers and six metres free under both crossings', () => {
  const route = new NetworkRoute(SHINKAI_BAY_TRACK);
  const plan = planNetworkCity(route);
  const out = createCityBatches();
  emitBoulevard(out, SHINKAI_BAY_TRACK.startArea!);
  emitPromenadeBridge(out, plan.overheads.find(o => o.kind === 'skytube')!);
  const profile = SHINKAI_BAY_TRACK.profiles.boulevard4;
  const edge = profile.rightBarrier!.offset + profile.rightBarrier!.thickness;
  const parts = [...out.containers, ...out.buildings];
  expect(parts.some(b => b.x < 0 && b.sz >= 60)).toBe(true);
  expect(out.buildings.some(b => b.style === 13 && b.x > 0)).toBe(true);
  for (const b of parts) {
    if (b.y - b.sy/2 < 6 && b.z >= -110) {
      const half = (Math.abs(Math.cos(b.yaw))*b.sx + Math.abs(Math.sin(b.yaw))*b.sz)/2;
      expect(Math.abs(b.x)-half).toBeGreaterThan(edge);
    }
  }
});

it('keeps spectators, the flagger and parked models clear of the boulevard barriers', () => {
  const area = SHINKAI_BAY_TRACK.startArea!;
  const plan = planNetworkCity(new NetworkRoute(SHINKAI_BAY_TRACK));
  const bridge = plan.overheads.find(o=>o.kind==='skytube');
  const high = spectators(area,bridge,false), low = spectators(area,bridge,true);
  expect(high.length).toBeGreaterThanOrEqual(150);
  expect(high.length).toBeLessThanOrEqual(300);
  expect(low.length).toBe(Math.ceil(high.length/3));
  expect(low.some(p=>p.flagger)).toBe(true);
  const barrier = SHINKAI_BAY_TRACK.profiles.boulevard4.rightBarrier!;
  const outer = barrier.offset+barrier.thickness;
  const crowd = crowdMesh(high,false), cars = meetCars(area), props = meetProps(area);
  expect(cars.reduce((n,m)=>n+m.count,0)).toBe(area.meet.cars.length);
  const transform = new Matrix4(), point = new Vector3();
  let nearest = Infinity;
  for (const mesh of [crowd,...cars,props]) {
    const positions = mesh.geometry.attributes.position;
    const count = mesh instanceof InstancedMesh ? mesh.count : 1;
    for (let i=0;i<count;i++) {
      if (mesh instanceof InstancedMesh) mesh.getMatrixAt(i,transform);
      else transform.identity();
      for (let j=0;j<positions.count;j++) {
        point.fromBufferAttribute(positions,j).applyMatrix4(transform);
        // Include maximum sway. The pedestrian bridge is the only elevated crowd.
        if (point.y<6) nearest = Math.min(nearest,Math.abs(point.x)-(mesh===crowd ? 0.053 : 0));
      }
    }
    mesh.geometry.dispose();
    mesh.material.dispose();
    if (mesh instanceof InstancedMesh) mesh.dispose();
  }
  expect(nearest).toBeGreaterThan(outer);
});

it('varies the downtown skyline across rows while keeping the spire tallest', () => {
  const area = SHINKAI_BAY_TRACK.startArea!;
  const route = new NetworkRoute(SHINKAI_BAY_TRACK);
  const plan = planNetworkCity(route, {
    reserve(grid, roads) { planNetworkDecor(route, grid, roads); },
  });
  const { west, east, north, south } = area.skyline;
  const skyline = plan.buildings.filter(b => {
    if (b.cx<west || b.cx>east || b.cz<north || b.cz>south || b.shop || b.midrise) return false;
    const near = plan.roads.nearest(b.cx,b.cz,1000)!;
    return (b.district ?? route.compiledEdges[near.edge].definition.district) === 'downtown';
  });
  expect(skyline.filter(b => b.row<2 && !b.tower)).toHaveLength(0);
  const far = skyline.filter(b => b.row===2);
  const legacyShare = far.filter(b => !b.tower).length/far.length;
  expect(legacyShare).toBeGreaterThan(0.1);
  expect(legacyShare).toBeLessThan(0.3);
  const looks = towerLooks(plan.buildings,area);
  const hero = plan.buildings.find(b => b.cx===area.meet.hero[0] && b.cz===area.meet.hero[1])!;
  expect(looks.get(hero)?.top).toBe('spire');
  expect([...looks.keys()].every(b => b===hero || b.h<hero.h)).toBe(true);
  const masses = [...looks.values()].map(look => look.mass);
  expect(new Set(masses).size).toBe(5);
  expect(masses.filter(m => m==='round')).toHaveLength(2);
  expect(looks.size).toBe(plan.buildings.filter(b => b.tower).length);
  for (const [a,look] of looks) for (const [b,other] of looks) {
    if (a===b || Math.hypot(a.cx-b.cx,a.cz-b.cz)>=48 || look.style!==other.style) continue;
    expect(look.mass).not.toBe(other.mass);
    if (look.top !== 'plain') expect(look.top).not.toBe(other.top);
  }
});

it('keeps station lots, rooftop kit and both tunnel mouths clear of roads and decks', () => {
  const route = new NetworkRoute(SHINKAI_BAY_TRACK);
  const plan = planNetworkCity(route, { reserve(g,r) { planNetworkDecor(route,g,r); } });
  expect(plan.landmarks.map(l => l.kind)).toEqual(['broadcastSpire','helixTower','expoDome']);
  expect(plan.station).toBeDefined();
  expect(plan.offices).toHaveLength(8);
  expect(plan.roofs!.filter(r => r.brand)).toHaveLength(5);
  expect(plan.roofs!.some(r => !r.wing)).toBe(true);
  expect(plan.portals).toHaveLength(2);
  const frames = plan.tunnels[0].frames;
  for (const {frame,end,lanes} of plan.portals!) {
    expect(frame).toBe(end < 0 ? frames[0] : frames.at(-1));
    expect(lanes).toEqual([-4.2,0,4.2]);
  }
  const geo = new RoadGeometry(route);
  const hits = new Set<string>();
  function check(x:number,y:number,z:number) {
    geo.forSegmentsAt(x,z,()=>1,s=>{
      if (y < s.y+6) hits.add([s.edge,Math.round(x),Math.round(z)].join(' '));
    });
    if (y < 6 && geo.hit(x,z,5)) hits.add('junction or stub '+Math.round(x)+' '+Math.round(z));
  }
  for (const b of plan.offices!) {
    expect(b.h/FLOOR).toBeGreaterThanOrEqual(6);
    expect(b.h/FLOOR).toBeLessThanOrEqual(12);
    rectPoints(b.cx,b.cz,b.tx,b.tz,b.w/2,b.d/2,(x,z)=>check(x,0,z));
  }
  const {geometry,tiles} = stationGeometry(plan);
  expect(tiles.length).toBeLessThanOrEqual(32);
  const pos=geometry.attributes.position, index=geometry.index!;
  const a=new Vector3(), b=new Vector3(), v=new Vector3();
  for(let i=0;i<index.count;i++) {
    a.fromBufferAttribute(pos,index.getX(i));
    b.fromBufferAttribute(pos,index.getX(i%3===2 ? i-2 : i+1));
    const n=Math.max(1,Math.ceil(a.distanceTo(b)));
    for(let j=0;j<n;j++) {
      const {x,y,z}=v.lerpVectors(a,b,j/n);
      check(x,y,z);
      if (Math.abs(z-frames[0].z)<11 && x<=frames[0].x && x>=frames.at(-1)!.x) hits.add('vault overlap '+[x,y,z].map(Math.round));
    }
  }
  geometry.dispose();
  expect([...hits].slice(0,20)).toEqual([]);
});

it('fits six district screens and the new towers into the Shinkai plan without crossing the road',()=>{
  const route=new NetworkRoute(SHINKAI_BAY_TRACK);
  const plan=planNetworkCity(route,{reserve(g,r){planNetworkDecor(route,g,r);}});
  const {sites,replaced}=futureSites(plan);
  expect(replaced.size).toBe(5); // The sixth landmark is the existing marina hotel lot.
  expect(sites.flatMap(s=>s.campaign?[s.campaign]:[]).sort()).toEqual(
    ['civic','corner','express','lens','luxury','wheel']);
  const geo=new RoadGeometry(route);
  const bad=new Set<string>();
  const a=new Vector3(), b=new Vector3(), p=new Vector3();
  for(const site of sites) {
    const {structure,screen}=siteGeometry(site);
    for(const g of [structure,screen]) {
      if(!g) continue;
      g.computeBoundingBox();
      expect(g.boundingBox!.max.y).toBeLessThanOrEqual(site.height+.01);
      const pos=g.attributes.position, idx=g.index!;
      for(let i=0;i<idx.count;i++) {
        a.fromBufferAttribute(pos,idx.getX(i));
        b.fromBufferAttribute(pos,idx.getX(i%3===2?i-2:i+1));
        const n=Math.max(1,Math.ceil(Math.hypot(a.x-b.x,a.z-b.z)));
        for(let j=0;j<n;j++){
          p.lerpVectors(a,b,j/n);
          geo.forSegmentsAt(p.x,p.z,()=>0,s=>{
            if(p.y<s.y+6) bad.add(site.x+' / '+s.edge);
          });
        }
      }
      g.dispose();
    }
  }
  expect([...bad]).toEqual([]);
});

it('lowers skyway corridor height bands while keeping boulevard lots exempt and the spire tallest', () => {
  const area = SHINKAI_BAY_TRACK.startArea!;
  const corridor = SHINKAI_BAY_TRACK.skywayArea!.corridor!;
  const route = new NetworkRoute(SHINKAI_BAY_TRACK);
  const plan = planNetworkCity(route, { reserve(g, r) { planNetworkDecor(route, g, r); } });
  const corridorEdges = corridor.edges.map(id => route.edgeById(id)!);
  const [frontBand, midBand] = corridor.bands;
  const frontMax = frontBand.maxAboveDeck!;
  const midCapH = midBand.floors[1] * FLOOR;
  let frontCount = 0;
  let midCount = 0;
  for (const b of plan.buildings) {
    if (b.shop || b.midrise || b.kind !== 'building') continue;
    const exempt = area.lots.some(([u, v]) => b.cx === u && b.cz === v);
    let dist = Infinity;
    let deckY = -Infinity;
    for (const e of corridorEdges) {
      for (let i = 0; i < e.sampleCount; i++) {
        if (e.py[i] < corridor.minDeckY) continue;
        const halfW = Math.max(Math.abs(e.leftRibbonOffsets[i]), Math.abs(e.rightRibbonOffsets[i]));
        const d = Math.max(0, Math.hypot(e.px[i] - b.cx, e.pz[i] - b.cz) - halfW);
        if (d < dist) {
          dist = d;
          deckY = e.py[i];
        }
      }
    }
    if (exempt) continue;
    if (dist <= frontBand.maxDist) {
      frontCount++;
      expect(b.h).toBeLessThanOrEqual(deckY + frontMax + 1e-6);
      expect(b.h).toBeLessThanOrEqual(frontBand.floors[1] * FLOOR + 1e-6);
    } else if (dist <= midBand.maxDist) {
      midCount++;
      expect(b.h).toBeLessThanOrEqual(midCapH + 1e-6);
    }
  }
  expect(frontCount).toBeGreaterThan(20);
  expect(midCount).toBeGreaterThanOrEqual(20);
  const looks = towerLooks(plan.buildings, area);
  const hero = plan.buildings.find(b => b.cx === area.meet.hero[0] && b.cz === area.meet.hero[1])!;
  expect(looks.get(hero)?.top).toBe('spire');
  expect([...looks.keys()].every(b => b === hero || b.h < hero.h)).toBe(true);
});
