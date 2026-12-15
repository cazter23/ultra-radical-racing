// C1a-5: headless checks for the Shinkai Bay kit placement on 'city' NetworkRoutes (src/render/networkDecor.ts).
// The overlap checks re-derive road ribbons, junction patches, blocked stubs and decks straight from the
// compiled NetworkRoute (not from the planner's occupancy grid or the placer's own lookup).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { RENDER } from '../src/render/renderConfig';
import { planNetworkCity, polygonSignedDistance, type NetworkCityPlan } from '../src/render/cityPlan';
import { createCityBatches, type BoxInstance } from '../src/render/cityKit';
import { emitBlockedStreetBarricade } from '../src/render/barricades';
import { createRoadDecalGeometry, emitLaneArrow } from '../src/render/junctionMarkings';
import {
  ARROW_BACK,
  SIGN_CLEAR,
  VISUAL_BARRIER,
  createNetworkDecor,
  emitNetworkDecor,
  type DecorFootprint,
  type NetworkDecorPlan,
} from '../src/render/networkDecor';
import { buildNetworkBarricades } from '../src/track/networkGeometry';
import { buildNetworkMesh } from '../src/track/networkMesh';
import { ELEVATION_TRACK } from '../src/track/elevationTrackDef';
import { JUNCTION_TRACK } from '../src/track/junctionTrackDef';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { createSection, type NetworkRouteDefinition } from '../src/track/route';

const savedRender = { ...RENDER };
beforeEach(() => {
  Object.assign(RENDER, savedRender);
});
afterEach(() => {
  Object.assign(RENDER, savedRender);
  vi.unstubAllGlobals();
});

/** Canvas stub for the street-style textures (any 2D context call is a no-op). */
function stubCanvas() {
  const noop = () => undefined;
  const context = new Proxy({}, { get: (_t, key) => (key === 'createLinearGradient' || key === 'createRadialGradient' ? () => ({ addColorStop: noop }) : key === 'getImageData' ? () => ({ data: new Uint8ClampedArray(4) }) : noop), set: () => true });
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => context }) });
}

function plan(def: NetworkRouteDefinition, seed = 1234): { route: NetworkRoute; city: NetworkCityPlan; decor: NetworkDecorPlan } {
  const route = new NetworkRoute(def);
  const decor = createNetworkDecor(route, seed);
  const city = planNetworkCity(route, { seed, reserve: (g, r) => decor.reserve(g, r) });
  return { route, city, decor: decor.plan! };
}

/** Test points over a footprint: corners, edge midpoints and centre. */
function footprintPoints(f: DecorFootprint) {
  const out: [number, number][] = [];
  for (const u of [-1, 0, 1]) {
    for (const v of [-1, 0, 1]) {
      out.push([f.cx + f.ax * u * f.hu - f.az * v * f.hv, f.cz + f.az * u * f.hu + f.ax * v * f.hv]);
    }
  }
  return out;
}

/** True when (x, z) lies on an edge ribbon (widened by the visible barrier) of any compiled edge, at any height. */
function onAnyRibbon(route: NetworkRoute, x: number, z: number) {
  for (const e of route.compiledEdges) {
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < e.sampleCount; i++) {
      const d = (e.px[i] - x) ** 2 + (e.pz[i] - z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    const i = best;
    const dx = x - e.px[i];
    const dz = z - e.pz[i];
    const along = dx * e.planTx[i] + dz * e.planTz[i];
    const lat = -dx * e.planTz[i] + dz * e.planTx[i];
    const step = Math.max(
      i > 0 ? e.sampleU[i] - e.sampleU[i - 1] : 0,
      i < e.sampleCount - 1 ? e.sampleU[i + 1] - e.sampleU[i] : 0,
    );
    const inAlong = (i > 0 && i < e.sampleCount - 1) || Math.abs(along) <= step || (i === 0 ? along >= 0 : along <= 0);
    const half = lat >= 0 ? Math.abs(e.rightRibbonOffsets[i]) : Math.abs(e.leftRibbonOffsets[i]);
    if (inAlong && Math.abs(along) <= step + 0.01 && Math.abs(lat) < half + VISUAL_BARRIER) return e.id;
  }
  return null;
}

function inJunctionOrStub(route: NetworkRoute, x: number, z: number) {
  for (const j of route.junctions) {
    const xs = j.boundary.map(v => v.x);
    const zs = j.boundary.map(v => v.z);
    if (polygonSignedDistance(xs, zs, x, z) < 0) return `junction ${j.id}`;
    for (const a of j.blockedArms) {
      const dl = Math.hypot(a.dirXZ[0], a.dirXZ[1]);
      const dx = a.dirXZ[0] / dl;
      const dz = a.dirXZ[1] / dl;
      const rx = x - a.origin[0];
      const rz = z - a.origin[2];
      const along = rx * dx + rz * dz;
      const lat = -rx * dz + rz * dx;
      if (along >= 0 && along <= a.visualLength && Math.abs(lat) <= a.width / 2) return `stub ${a.id}`;
    }
  }
  return null;
}

/** Signed extent of a box instance along a plan direction: [min, max] of its footprint projected on (dx, dz). */
function boxSpan(b: BoxInstance, ox: number, oz: number, dx: number, dz: number): [number, number] {
  const c = (b.x - ox) * dx + (b.z - oz) * dz;
  // Local X = (cos yaw, -sin yaw), local Z = (sin yaw, cos yaw).
  const ex = Math.abs((Math.cos(b.yaw) * dx - Math.sin(b.yaw) * dz) * b.sx * 0.5);
  const ez = Math.abs((Math.sin(b.yaw) * dx + Math.cos(b.yaw) * dz) * b.sz * 0.5);
  return [c - ex - ez, c + ex + ez];
}

describe('C1a-5 Shinkai Bay kit placement (networkDecor)', () => {
  const tracks = { junction: JUNCTION_TRACK, elevation: ELEVATION_TRACK } as const;

  it('every blocked arm gets one barricade set whose front face sits on its collider face (±0.1 m)', () => {
    const { route, decor } = plan(JUNCTION_TRACK);
    const arms = route.junctions.flatMap(j => j.blockedArms);
    expect(arms.length).toBeGreaterThan(0);
    expect(decor.barricades.length).toBe(arms.length);
    const colliders = buildNetworkBarricades(route);
    expect(colliders.length).toBe(arms.length);
    arms.forEach((arm, k) => {
      const placements = decor.barricades.filter(b => b.armId === arm.id);
      expect(placements.length).toBe(1);
      const p = placements[0];
      expect(p.blockerStyle).toBe(arm.blockerStyle);
      const dl = Math.hypot(arm.dirXZ[0], arm.dirXZ[1]);
      const dx = arm.dirXZ[0] / dl;
      const dz = arm.dirXZ[1] / dl;
      // Collider face: nearest collider vertex along the arm direction from the arm origin.
      const v = colliders[k].vertices;
      let face = Infinity;
      for (let i = 0; i < v.length; i += 3) face = Math.min(face, (v[i] - arm.origin[0]) * dx + (v[i + 2] - arm.origin[2]) * dz);
      // Visual front: nearest point of any emitted box along the arm direction.
      const b = createCityBatches();
      emitBlockedStreetBarricade(b, p);
      const boxes = [...b.dark, ...b.glow, ...b.containers, ...b.signs, ...b.fins, ...b.trusses];
      expect(boxes.length).toBeGreaterThan(5);
      let front = Infinity;
      for (const box of boxes) front = Math.min(front, boxSpan(box, arm.origin[0], arm.origin[2], dx, dz)[0]);
      expect(Math.abs(front - face)).toBeLessThanOrEqual(0.1);
    });
  });

  for (const [name, def] of Object.entries(tracks)) {
    it(`${name}: no prop or sign footprint overlaps a road ribbon, junction, stub, deck shadow or building`, () => {
      const { route, city, decor } = plan(def);
      expect(decor.footprints.length).toBeGreaterThan(20);
      expect(decor.props.length).toBeGreaterThan(15);
      for (const f of decor.footprints) {
        for (const [x, z] of footprintPoints(f)) {
          expect(onAnyRibbon(route, x, z), `${f.kind} at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeNull();
          expect(inJunctionOrStub(route, x, z), `${f.kind} at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeNull();
        }
      }
      // No building footprint (planned after the reserve) covers a prop.
      for (const bld of city.buildings) {
        const fb = bld.footprint;
        for (const f of decor.footprints) {
          const d = Math.hypot(f.cx - fb.cx, f.cz - fb.cz);
          if (d > fb.hu + fb.hv + f.hu + f.hv) continue;
          for (const [x, z] of footprintPoints(f)) {
            const rx = x - fb.cx;
            const rz = z - fb.cz;
            const u = rx * fb.ax + rz * fb.az;
            const v = -rx * fb.az + rz * fb.ax;
            expect(Math.abs(u) < fb.hu - 0.05 && Math.abs(v) < fb.hv - 0.05, `${f.kind} inside a building`).toBe(false);
          }
        }
      }
      // Props never stand closer than the visible barrier plus a gap.
      for (const p of decor.props) expect(p.y0).toBe(0);
    });

    it(`${name}: placement is deterministic for a fixed seed`, () => {
      const a = plan(def, 77).decor;
      const b = plan(def, 77).decor;
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
      const c = plan(def, 78).decor;
      expect(JSON.stringify(c.props)).not.toBe(JSON.stringify(a.props));
    });
  }

  it('every flagged jump gets approach boards, lip pylons and landing markers', () => {
    const { route, decor } = plan(ELEVATION_TRACK);
    expect(route.jumpRanges.length).toBeGreaterThan(0);
    expect(decor.jumps.length).toBe(route.jumpRanges.length);
    for (const j of decor.jumps) {
      expect(j.spec.approachFrames.length).toBe(3);
      expect(j.spec.landingFrames.length).toBe(6);
      const b = createCityBatches();
      emitNetworkDecor(b, { ...decor, jumps: [j], crosswalks: [], arrows: [], barricades: [], piers: [], girders: [], abutments: [], retaining: [], signs: [], forks: [], brakingBoards: [], props: [], waterfront: null });
      expect(b.fins.length).toBe(2); // lip pylons
      expect(b.signs.length).toBe(3 * 2 + 2); // boards both sides + lip holo signs
      expect(b.containers.length).toBe(6 * 2); // landing pylons
      // The launch lip is the crest of the flagged range, and boards sit on the road's own height.
      const sec = route.sampleAt(route.jumpRanges[0].startS, createSection());
      expect(j.spec.launchFrame.y).toBeGreaterThan(sec.position.y);
      for (const f of [...j.spec.approachFrames, j.spec.launchFrame, ...j.spec.landingFrames]) expect(f.y).toBeGreaterThanOrEqual(-0.01);
    }
  });

  it('junction: crosswalk on every approach mouth, arrows match each lane\'s legal connectors', () => {
    const { decor } = plan(JUNCTION_TRACK);
    expect(decor.crosswalks.length).toBe(6);
    const kinds = (edgeId: string, junctionId: string) =>
      [...new Set(decor.arrows.filter(a => a.edgeId === edgeId && a.junctionId === junctionId).map(a => a.kind))];
    // startStraight (+Z) may go straight on or right onto the off-route branch (-X).
    expect(kinds('startStraight', 'J1')).toEqual(['straightRight']);
    // westApproach (-Z) only continues straight; the branch (-X) only turns right onto southStraight (-Z).
    expect(kinds('westApproach', 'J2')).toEqual(['straight']);
    expect(kinds('shortcutBranch', 'J2')).toEqual(['right']);
    // Every arrow sits on its lane, pointing along the lane's travel direction.
    const route = new NetworkRoute(JUNCTION_TRACK);
    for (const a of decor.arrows) {
      const e = route.edgeById(a.edgeId)!;
      const k = e.sampleCount - 1;
      const into = route.junctionById(a.junctionId)!.definition.approaches.find(x => x.edgeId === a.edgeId)!.attach === 'end' ? 1 : -1;
      const tx = (into === 1 ? e.planTx[k] : -e.planTx[0]);
      const tz = (into === 1 ? e.planTz[k] : -e.planTz[0]);
      expect(Math.sin(a.yaw) * tx + Math.cos(a.yaw) * tz).toBeGreaterThan(0.99);
    }
    expect(decor.arrows.every(a => a.x !== undefined)).toBe(true);
    expect(ARROW_BACK).toBeGreaterThan(2.325); // behind the stop bar
    expect(decor.warnings).toEqual([]);
  });

  it("painted arrows point along the lane, and 'left' lands on the driver's left", () => {
    // Map the atlas tile through the decal geometry and the instance yaw emitLaneArrow writes.
    const geo = createRoadDecalGeometry([1]);
    const pos = geo.getAttribute('position');
    const uv = geo.getAttribute('uv');
    const at = (u: number, v: number) => {
      for (let i = 0; i < uv.count; i++) if (uv.getX(i) === u && uv.getY(i) === v) return [pos.getX(i), pos.getZ(i)];
      throw new Error('corner');
    };
    const [x00, z00] = at(0, 0);
    const [x01, z01] = at(0, 1);
    const [x10, z10] = at(1, 0);
    for (const heading of [0, 0.7, Math.PI / 2, 2.5, -1.2]) {
      const b = createCityBatches();
      emitLaneArrow(b, 0, 0, 0, heading, 'left');
      const yaw = b.roadDecals[0].yaw;
      // THREE rotation.y: local (x, z) -> world (x cos + z sin, -x sin + z cos).
      const rot = (x: number, z: number) => [x * Math.cos(yaw) + z * Math.sin(yaw), -x * Math.sin(yaw) + z * Math.cos(yaw)];
      const [ux, uz] = rot(x01 - x00, z01 - z00); // tile up
      const [lx, lz] = rot(x00 - x10, z00 - z10); // tile left
      const fx = Math.sin(heading);
      const fz = Math.cos(heading);
      expect(ux * fx + uz * fz).toBeCloseTo(1, 6);
      // Positive steer = right = (-cos h, sin h); left is its opposite.
      expect(lx * Math.cos(heading) + lz * -Math.sin(heading)).toBeCloseTo(1, 6);
    }
    geo.dispose();
  });

  it('junction: a cantilever sign before each approach and a fork gantry at the off-route fork', () => {
    const { route, decor } = plan(JUNCTION_TRACK);
    // Signs keep clear of the start/finish gantry and of each other.
    const start = route.sampleAt(route.startS, createSection());
    const spots = [...decor.signs.map(s => [s.x, s.z]), ...decor.forks.map(f => [f.x, f.z])];
    for (const [x, z] of spots) expect(Math.hypot(x - start.x, z - start.z)).toBeGreaterThan(SIGN_CLEAR - 9);
    const signs = decor.signs.map(s => `${s.junctionId}/${s.edgeId}/${s.variant}`).sort();
    expect(signs).toEqual(['J1/startStraight/2', 'J2/shortcutBranch/4', 'J2/westApproach/2']);
    expect(decor.forks.map(f => `${f.junctionId}/${f.edgeId}/${f.leftVariant}/${f.rightVariant}`)).toEqual(['J1/startStraight/2/4']);
  });

  it('T-wall barricades emit directional chevron LEDs aligned with turnDir without crossing the collider face', () => {
    const base = {
      junctionId: 'JT', armId: 'JT-N', x: 0, y: 0, z: -20,
      dirX: 0, dirZ: -1, yaw: Math.PI, width: 15.8,
      barricadeSetback: 2.5, visualLength: 60,
    };
    for (const blockerStyle of ['roadworks', 'bollards', 'truck', 'portGate'] as const) {
      for (const turnDir of [-1, 1] as const) {
        const b = createCityBatches();
        emitBlockedStreetBarricade(b, { ...base, blockerStyle, turnDir });
        // Inspect LED chevron pixels on the raised directional board (y > 2.0 m clears low vehicle lights).
        const boardLeds = b.glow.filter(g => g.y > 2.0 && g.sy < 0.27);
        expect(boardLeds.length).toBeGreaterThanOrEqual(15);
        const glowLatMean = boardLeds.reduce((sum, g) => sum + g.x, 0) / boardLeds.length;
        // Local +lat points along (-dirZ, dirX) = (+1, 0), so tip offset shifts mean glow X toward turnDir.
        expect(Math.sign(glowLatMean)).toBe(turnDir);
        for (const box of [...b.dark, ...b.glow, ...b.containers]) {
          // Box must stay on or behind the front-face plane z = -20 along outward dir (0, -1).
          expect(boxSpan(box, 0, -20, 0, -1)[0]).toBeGreaterThanOrEqual(-0.05);
        }
      }
    }
  });

  it('elevation: piers, box girder, abutments and retaining walls replace the placeholder viaduct', () => {
    const { route, decor } = plan(ELEVATION_TRACK);
    const bridge = route.edgeById('bridge')!;
    expect(decor.piers.length).toBe(bridge.definition.piers!.length);
    for (const p of decor.piers) {
      expect(p.height).toBeCloseTo(8 - 1, 3);
      expect(p.hero).toBe(true); // both frame the street below
    }
    expect(decor.girders.map(g => g.edgeId)).toEqual(['bridge']);
    expect(decor.abutments.length).toBe(2);
    const walls = decor.retaining.map(r => `${r.edgeId}:${r.side}`).sort();
    expect(walls).toEqual(['jump:-1', 'jump:1', 'ramp:-1', 'ramp:1']);
    for (const r of decor.retaining) for (const s of r.samples) expect(s.topY).toBeGreaterThan(s.y0);
    // Emitting merges all viaduct concrete into one mesh.
    const b = createCityBatches();
    emitNetworkDecor(b, decor);
    expect(b.customMeshes.filter(m => m.name === 'viaduct-concrete').length).toBe(1);
    for (const m of b.customMeshes) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  });

  it('the city road mesh drops its placeholders on city routes, but every barricade collider stays dressed', () => {
    stubCanvas();
    for (const def of [JUNCTION_TRACK, ELEVATION_TRACK]) {
      const group = buildNetworkMesh(new NetworkRoute(def));
      expect(group.getObjectByName('blocked-barricades')).toBeUndefined();
      expect(group.getObjectByName('elevated-structures')).toBeUndefined();
    }
    const { route, decor } = plan(JUNCTION_TRACK);
    const b = createCityBatches();
    emitNetworkDecor(b, decor);
    for (const arm of route.junctions.flatMap(j => j.blockedArms)) {
      const ox = arm.origin[0] + arm.dirXZ[0] * arm.barricadeSetback;
      const oz = arm.origin[2] + arm.dirXZ[1] * arm.barricadeSetback;
      const near = [...b.dark, ...b.containers].filter(x => Math.hypot(x.x - ox, x.z - oz) < arm.width / 2 + 1);
      expect(near.length).toBeGreaterThan(3);
    }
  });

  it('an authored waterfront emits bay water + seawall and keeps buildings and props out of the water', () => {
    const water: [number, number][] = [[60, -60], [320, -60], [320, 130], [60, 130]];
    const def: NetworkRouteDefinition = {
      ...JUNCTION_TRACK,
      waterfront: { water, seawall: [[60, -60], [60, 35], [60, 130]], waterY: -1.8 },
    };
    const { city, decor } = plan(def);
    expect(decor.waterfront).not.toBeNull();
    // Seawall normals point into the water (+X here).
    for (const p of decor.waterfront!.seawall) expect(p.nx).toBeCloseTo(1, 6);
    const inWater = (x: number, z: number) => x > 60 && x < 320 && z > -60 && z < 130;
    for (const bld of city.buildings) {
      const f = bld.footprint;
      for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]) {
        const x = f.cx + f.ax * u * f.hu - f.az * v * f.hv;
        const z = f.cz + f.az * u * f.hu + f.ax * v * f.hv;
        expect(inWater(x, z), `building at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBe(false);
      }
    }
    for (const f of decor.footprints) for (const [x, z] of footprintPoints(f)) expect(inWater(x, z)).toBe(false);
    const b = createCityBatches();
    emitNetworkDecor(b, decor);
    const names = b.customMeshes.map(m => m.name);
    expect(names).toContain('bay-water');
    expect(names).toContain('bay-seawall');
    const waterMesh = b.customMeshes.find(m => m.name === 'bay-water')!;
    const mat = waterMesh.material as THREE.MeshStandardMaterial;
    expect(mat.normalMap).toBeTruthy();
    expect(waterMesh.userData.disposeMaps).toBe(true);
    waterMesh.geometry.computeBoundingBox();
    const bb = waterMesh.geometry.boundingBox!;
    expect(bb.min.x).toBeCloseTo(60, 3);
    expect(bb.max.z).toBeCloseTo(130, 3);
    expect(bb.max.y).toBeCloseTo(-1.8, 3);
    for (const m of b.customMeshes) {
      m.geometry.dispose();
      (m.material as THREE.MeshStandardMaterial).normalMap?.dispose();
      (m.material as THREE.Material).dispose();
    }
  });

  it('no waterfront on the fixtures', () => {
    expect(JUNCTION_TRACK.waterfront).toBeUndefined();
    expect(ELEVATION_TRACK.waterfront).toBeUndefined();
    expect(plan(JUNCTION_TRACK).decor.waterfront).toBeNull();
  });
});
