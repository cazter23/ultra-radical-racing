import { afterEach, describe, expect, it, vi } from 'vitest';
import { AIDriver } from '../src/ai/AIDriver';
import { CarPhysics, senseCars, stepCars } from '../src/car/CarPhysics';
import { EventBus, type GameEvents } from '../src/game/events';
import { gridSlot } from '../src/game/grid';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { eventDetectionSystem } from '../src/game/systems/eventDetection';
import { raceSystem } from '../src/game/systems/race';
import { createWorld } from '../src/game/world';
import { emptyInput } from '../src/input/Keyboard';
import { GroundIndex, type GroundHit } from '../src/physics/groundIndex';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { wallLine } from '../src/physics/trackWalls';
import { ELEVATION_TRACK } from '../src/track/elevationTrackDef';
import { JUNCTION_TRACK } from '../src/track/junctionTrackDef';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { buildNetworkBarricades, buildNetworkBarrierMeshes, buildNetworkStructureColliders } from '../src/track/networkGeometry';
import { buildRouteGroundMesh } from '../src/track/routeGround';
import type { NetworkEdgeDefinition, NetworkRouteDefinition, RoadProfile } from '../src/track/route';

const DT = 1 / 120;
const worlds: PhysicsWorld[] = [];

afterEach(() => {
  vi.restoreAllMocks();
  for (const w of worlds.splice(0)) w.free();
});

function cloneDef(def: NetworkRouteDefinition): NetworkRouteDefinition {
  return JSON.parse(JSON.stringify(def)) as NetworkRouteDefinition;
}

/** Small valid oval with a configurable extra elevated overpass edge for Rule 5 tests. */
function makeJunctionWithOverpass(
  overpassY: number,
  slabThickness: number,
  overpassPlan: readonly [{ kind: 'line'; from: readonly [number, number]; to: readonly [number, number] }],
): NetworkRouteDefinition {
  const def = cloneDef(JUNCTION_TRACK);
  // Add an elevated non-route overpass spanning over the target XZ area (flagged deadEnd since standalone test edge).
  const edges = [...def.edges, {
    id: 'testOverpass',
    profile: 'street',
    plan: overpassPlan,
    vertical: { startY: overpassY, segments: [] },
    slabThickness,
    deadEnd: true,
  }];
  return { ...def, edges };
}

describe('C1a-1: seams and GroundIndex probes across mouths, patches, off-route & aprons', () => {
  const route = new NetworkRoute(JUNCTION_TRACK);

  it('compiles all physical edges and junctions with 0.000 mm seam gap and vertical step', () => {
    expect(route.compiledEdges.length).toBe(JUNCTION_TRACK.edges.length);
    expect(route.edgeById('shortcutBranch')).toBeDefined();
    expect(route.junctions.map(j => j.id)).toEqual(['J1', 'J2']);
    expect(route.junctionById('J1')).toBeDefined();
    expect(route.junctionById('J2')).toBeDefined();
    expect(route.validation.maxSeamGap).toBeLessThan(1e-9);
    expect(route.validation.maxSeamVerticalStep).toBe(0);
    expect(route.validation.warnings).toEqual([]);
    // City/junction routes omit pier and underside colliders (visual only).
    expect(buildNetworkStructureColliders(route)).toEqual([]);
  });

  it('shares exact seam vertex indices with zero T-junctions and zero GroundIndex misses (without worldFloor)', () => {
    const mesh = buildRouteGroundMesh(route);
    // Standalone GroundIndex (NO worldFloor) proves no cracks or seam drops anywhere in the mesh.
    const index = new GroundIndex();
    index.addGround(mesh.vertices, mesh.indices);
    const physics = new PhysicsWorld(route);
    worlds.push(physics);

    const hit: GroundHit = { y: -1, nx: 0, ny: 0, nz: 0 };
    const pHit: GroundHit = { y: -1, nx: 0, ny: 0, nz: 0 };

    const checkPoint = (x: number, z: number) => {
      expect(index.groundBelow(x, 1.5, z, 1.75, hit)).toBe(true);
      expect(hit.y).toBe(0);
      expect(hit.ny).toBe(1);
      expect(physics.groundBelow(x, 1.5, z, 1.75, pHit)).toBe(true);
      expect(pHit.y).toBe(0);
      expect(pHit.ny).toBe(1);
    };

    // Dense 0.25 m grid across J1 patch interior, all four mouths (z=160, z=190, x=-15, x=+15), and blocked apron (x=15..19.4).
    let probes = 0;
    for (let x = -15; x <= 15; x += 0.5) {
      for (let z = 167.8; z <= 182.2; z += 0.5) {
        checkPoint(x, z);
        probes++;
      }
    }
    for (let x = -7.2; x <= 7.2; x += 0.25) {
      for (let z = 158; z <= 192; z += 0.25) {
        checkPoint(x, z);
        probes++;
      }
    }
    // Blocked side-street apron out to barricadeSetback (2.5) + 2.0 = 4.5 m -> x = 15 .. 19.5.
    for (let x = 14.5; x <= 19.4; x += 0.25) {
      for (let z = 167.8; z <= 182.2; z += 0.5) {
        checkPoint(x, z);
        probes++;
      }
    }
    // Off-route branch ribbon (x = -15 .. -185, z = 175 ± 7.2) including both mouth seams.
    for (let x = -14.5; x >= -185.5; x -= 1.0) {
      for (const z of [167.8, 171.5, 175, 178.5, 182.2]) {
        checkPoint(x, z);
        probes++;
      }
    }
    // Dense grid across J2 patch & its three mouths (z=160, z=190, x=-185).
    for (let x = -207.2; x <= -192.8; x += 0.25) {
      for (let z = 158; z <= 192; z += 0.25) {
        checkPoint(x, z);
        probes++;
      }
    }
    for (let x = -200; x <= -185; x += 0.5) {
      for (let z = 167.8; z <= 182.2; z += 0.5) {
        checkPoint(x, z);
        probes++;
      }
    }
    expect(probes).toBeGreaterThan(10_000);
  });
});

describe('C1a-1: barrier gaps, open runs and wallLine', () => {
  const route = new NetworkRoute(JUNCTION_TRACK);

  it('returns wallLine === Infinity inside every barrier gap and finite outside', () => {
    const j1Occ = route.occurrences.find(o => o.edgeId === 'j1Thru')!;
    const j2Occ = route.occurrences.find(o => o.edgeId === 'j2Thru')!;
    const startOcc = route.occurrences.find(o => o.edgeId === 'startStraight')!;
    const northOcc = route.occurrences.find(o => o.edgeId === 'northApproach')!;

    // Inside J1: both sides are open barrier gaps.
    for (const u of [0.1, 15, 29.9]) {
      expect(wallLine(route, j1Occ.startS + u, 1)).toBe(Infinity);
      expect(wallLine(route, j1Occ.startS + u, -1)).toBe(Infinity);
    }
    // Inside J2: right side (+1) is open to shortcutBranch, left side (-1) has a continuous wall.
    for (const u of [0.1, 15, 29.9]) {
      expect(wallLine(route, j2Occ.startS + u, 1)).toBe(Infinity);
      expect(wallLine(route, j2Occ.startS + u, -1)).toBeCloseTo(7.4, 6);
    }
    // Outside gaps: both sides are finite 7.4 m.
    expect(wallLine(route, startOcc.startS + 80, 1)).toBeCloseTo(7.4, 6);
    expect(wallLine(route, startOcc.startS + 80, -1)).toBeCloseTo(7.4, 6);
    expect(wallLine(route, northOcc.startS + 50, 1)).toBeCloseTo(7.4, 6);
    expect(wallLine(route, northOcc.startS + 50, -1)).toBeCloseTo(7.4, 6);
  });

  it('ends barrier runs exactly at gap boundaries and caps open runs cleanly', () => {
    // Test an explicit mid-edge partial gap [40, 60] on startStraight (right side).
    const def = cloneDef(JUNCTION_TRACK);
    const startEdge = def.edges.find(e => e.id === 'startStraight')!;
    const patched: NetworkRouteDefinition = {
      ...def,
      edges: def.edges.map(e => e.id === 'startStraight'
        ? { ...startEdge, barrierGaps: [{ side: 1 as const, startU: 40, endU: 60, junctionId: 'J1' }] }
        : e),
    };
    const r = new NetworkRoute(patched);
    const compiledStart = r.edgeById('startStraight')!;
    // Exact sample points exist at u = 40 and u = 60.
    expect(Array.from(compiledStart.sampleU).some(u => Math.abs(u - 40) < 1e-9)).toBe(true);
    expect(Array.from(compiledStart.sampleU).some(u => Math.abs(u - 60) < 1e-9)).toBe(true);

    expect(wallLine(r, 39.5, 1)).toBeCloseTo(7.4, 6);
    expect(wallLine(r, 40.5, 1)).toBe(Infinity);
    expect(wallLine(r, 50.0, 1)).toBe(Infinity);
    expect(wallLine(r, 59.5, 1)).toBe(Infinity);
    expect(wallLine(r, 60.5, 1)).toBeCloseTo(7.4, 6);
    expect(wallLine(r, 50.0, -1)).toBeCloseTo(7.4, 6);

    // Open runs terminate at exact z = 40 and z = 60 (x = -7.4 on right of +Z).
    const openEndpoints = r.barriers
      .filter(run => !run.closed)
      .flatMap(run => [run.points[0], run.points[run.points.length - 1]]);
    expect(openEndpoints.some(p => Math.abs(p.x - (-7.4)) < 1e-6 && Math.abs(p.z - 40) < 1e-6)).toBe(true);
    expect(openEndpoints.some(p => Math.abs(p.x - (-7.4)) < 1e-6 && Math.abs(p.z - 60) < 1e-6)).toBe(true);

    // Barrier meshes & barricade boxes have valid non-empty geometry.
    expect(buildNetworkBarrierMeshes(r).every(m => m.indices.length > 0)).toBe(true);
    expect(buildNetworkBarricades(r).length).toBe(1);
  });
});

describe('C1a-1: blocked-street barricade collision and open-mouth wall near-miss', () => {
  const route = new NetworkRoute(JUNCTION_TRACK);

  it('stops a car driven into the blocked side street at 20 m/s with wallHit and never lets it pass', () => {
    const physics = new PhysicsWorld(route);
    worlds.push(physics);
    const car = new CarPhysics(route, physics);
    const j1Occ = route.occurrences.find(o => o.edgeId === 'j1Thru')!;
    car.placeAt(j1Occ.startS + 15, 0); // (0, 0, 175) inside J1
    // Point directly East (+X, heading = +pi/2) into blocked street J1-east (mouth at x=15, barricade at x=17.5).
    car.heading = car.prevHeading = Math.PI / 2;
    car.vx = 20;
    car.vz = 0;
    const world = createWorld(route, [{ phys: car, role: 'player', driver: null }]);
    const bus = new EventBus<GameEvents>();
    const events = eventDetectionSystem(world, bus);
    const wallHit = vi.fn();
    bus.on('wallHit', wallHit);

    let maxX = -Infinity;
    let maxWallImpact = 0;
    for (let step = 0; step < 240; step++) {
      car.drive({ ...emptyInput(), throttle: 1 }, DT);
      stepCars(physics, [car], DT);
      senseCars([car], DT);
      events.step!(DT);
      world.time += DT;
      if (car.x > maxX) maxX = car.x;
      if (car.wallImpact > maxWallImpact) maxWallImpact = car.wallImpact;
      expect(car.grounded).toBe(true);
    }

    expect(wallHit).toHaveBeenCalled();
    expect(maxWallImpact).toBeGreaterThan(5);
    // Mouth is at x = 15, barricade face at x = 17.5, capsule radius = 1.1 -> car centre must stay <= 16.5 (never pass 17.5).
    expect(maxX).toBeGreaterThan(15.0);
    expect(maxX).toBeLessThan(17.5);
  });

  it('awards no wall near-miss charge to a car driving past an open junction mouth', () => {
    const physics = new PhysicsWorld(route);
    worlds.push(physics);
    const car = new CarPhysics(route, physics);
    const j1Occ = route.occurrences.find(o => o.edgeId === 'j1Thru')!;
    // Place right next to the open left/right mouth edges (±5.8 m, where a real wall at ±7.4 m would trigger near-miss).
    for (const lat of [-5.8, 5.8]) {
      car.placeAt(j1Occ.startS + 15, lat);
      car.nitro = 0.35;
      car.fwdSpeed = 45;
      car.vz = 45;
      car.nearMissWall = false;
      car.fillNitro(DT);
      expect(car.nearMissWall).toBe(false);
      expect(car.nitro).toBe(0.35);
    }
    // Sanity check: same lateral offset where a wall DOES exist (on startStraight) DOES charge wall near-miss.
    car.placeAt(80, 5.8);
    car.nitro = 0.35;
    car.fwdSpeed = 45;
    car.vz = 45;
    car.nearMissWall = false;
    car.fillNitro(DT);
    expect(car.nearMissWall).toBe(true);
    expect(car.nitro).toBeGreaterThan(0.35);
  });
});

describe('C1a-1: off-route branch driving and strict checkpoint progress guard', () => {
  /** Drives one car through J1 -> shortcutBranch -> J2 -> southStraight and returns telemetry. */
  function driveOffRouteBranch(r: NetworkRoute) {
    const physics = new PhysicsWorld(r);
    worlds.push(physics);
    const car = new CarPhysics(r, physics);
    car.placeAt(120, 0); // startStraight (z = 120, heading +Z)
    const world = createWorld(r, [{ phys: car, role: 'player', driver: null }]);
    const bus = new EventBus<GameEvents>();
    const race = raceSystem(world, bus, { countdown: false });

    const waypoints: readonly [number, number][] = [
      [0, 160],
      [-5, 170],
      [-15, 175],
      [-60, 175],
      [-120, 175],
      [-185, 175],
      [-196, 170],
      [-200, 160],
      [-200, 110],
      [-200, 60],
    ];
    let wpIdx = 0;
    let enteredBranch = false;
    let rejoinedSouth = false;
    let everAirborne = false;
    let everUngrounded = false;
    const progressLog: number[] = [];

    for (let step = 0; step < 3000 && wpIdx < waypoints.length; step++) {
      const [tx, tz] = waypoints[wpIdx];
      const dx = tx - car.x;
      const dz = tz - car.z;
      if (Math.hypot(dx, dz) < 5) {
        wpIdx++;
        if (wpIdx >= waypoints.length) break;
      }
      const targetHeading = Math.atan2(dx, dz);
      let err = targetHeading - car.heading;
      while (err > Math.PI) err -= 2 * Math.PI;
      while (err < -Math.PI) err += 2 * Math.PI;
      // Positive steer = right = heading decreases.
      const steer = Math.max(-1, Math.min(1, -err * 2.5));
      const speed = car.speed;
      const targetSpeed = wpIdx <= 2 || wpIdx === 6 || wpIdx === 7 ? 16 : 26;
      const throttle = speed < targetSpeed ? 0.7 : 0;
      const brake = speed > targetSpeed + 4 ? 0.5 : 0;

      car.drive({ ...emptyInput(), steer, throttle, brake }, DT);
      stepCars(physics, [car], DT);
      race.step!(DT);
      world.time += DT;

      if (!car.grounded) everUngrounded = true;
      if (car.airborne) everAirborne = true;
      if (car.x < -30 && car.x > -170 && Math.abs(car.z - 175) < 7) enteredBranch = true;
      if (enteredBranch && Math.abs(car.x - (-200)) < 6 && car.z < 140) rejoinedSouth = true;
      progressLog.push(world.race!.cars.get(world.player)!.progress);
    }

    const finalProgress = world.race!.cars.get(world.player)!.progress;
    const finalLap = world.race!.cars.get(world.player)!.lap;
    return { enteredBranch, rejoinedSouth, everUngrounded, everAirborne, finalProgress, finalLap, progressLog };
  }

  it('supports the car across the off-route branch and keeps race progress frozen behind the next unpassed checkpoint', () => {
    const withTag = new NetworkRoute(JUNCTION_TRACK);
    const noTagDef = cloneDef(JUNCTION_TRACK);
    const untagged = new NetworkRoute({
      ...noTagDef,
      edges: noTagDef.edges.map(e => (e.id === 'shortcutBranch' ? { ...e, shortcut: undefined } : e)),
    });

    const a = driveOffRouteBranch(withTag);
    const b = driveOffRouteBranch(untagged);

    expect(a.enteredBranch).toBe(true);
    expect(a.rejoinedSouth).toBe(true);
    expect(a.everUngrounded).toBe(false);
    expect(a.everAirborne).toBe(false);
    expect(a.finalLap).toBe(1);
    // Next unpassed checkpoint after entering J1 is start of northApproach at s = 190 (progress = 90).
    // Even after rejoining southStraight (s = 734..834), progress must stay <= 90.
    expect(a.finalProgress).toBeLessThanOrEqual(90 + 1e-6);
    // Shortcut tag changes nothing in race logic.
    expect(a.progressLog).toEqual(b.progressLog);
  });
});

describe('C1a-1: all 9 extended validator rules (passing & failing cases)', () => {
  it('Rule 1: validates junction approach edge existence, elevation plane (<=1 mm) and zero grade', () => {
    // Passing: JUNCTION_TRACK compiles cleanly.
    expect(() => new NetworkRoute(JUNCTION_TRACK)).not.toThrow();

    // Failing (unknown edge):
    const badEdge = cloneDef(JUNCTION_TRACK);
    (badEdge.junctions![0].approaches as { edgeId: string; attach: 'start' | 'end' }[])[0].edgeId = 'missingEdge';
    expect(() => new NetworkRoute(badEdge)).toThrow(/unknown edge/i);

    // Failing (elevation mismatch > 1 mm):
    const badY = cloneDef(JUNCTION_TRACK);
    (badY.junctions![0] as { y: number }).y = 0.01;
    expect(() => new NetworkRoute(badY)).toThrow(/height step|does not match junction y/i);

    // Failing (non-zero grade at approach mouth):
    const badGrade = cloneDef(JUNCTION_TRACK);
    const branch = badGrade.edges.find(e => e.id === 'shortcutBranch')! as NetworkEdgeDefinition;
    // Ramp up then back down so endpoints stay at y = 0 but mouth starts with +0.02 grade.
    branch.vertical = {
      startY: 0,
      segments: [
        { kind: 'grade', length: 40, grade: 0.02 },
        { kind: 'curve', radius: 500, fromGrade: 0.02, toGrade: -0.02 },
        { kind: 'grade', length: 40, grade: -0.02 },
        { kind: 'curve', radius: 500, fromGrade: -0.02, toGrade: 0 },
        { kind: 'grade', length: 60, grade: 0 },
      ],
    };
    expect(() => new NetworkRoute(badGrade)).toThrow(/non-zero vertical grade/i);
  });

  it('Rule 2: rejects non-star-shaped / self-intersecting junction patch polygons', () => {
    // Build a broken junction where two approaches overlap at the same mouth point (degenerate/non-star-shaped).
    const def = cloneDef(JUNCTION_TRACK);
    const bad: NetworkRouteDefinition = {
      ...def,
      edges: def.edges.map(e => e.id === 'shortcutBranch'
        ? { ...e, plan: [{ kind: 'line' as const, from: [0, 160] as const, to: [-185, 175] as const }] }
        : e),
      junctions: def.junctions!.map(j => j.id === 'J1'
        ? { ...j, blockedArms: [], connectors: [] }
        : j.id === 'J2' ? { ...j, connectors: [] } : j),
    };
    expect(() => new NetworkRoute(bad)).toThrow(/not star-shaped|self-intersecting|degenerate|near-zero/i);
  });

  it('Rule 3: validates lane connectors (attached edges, lanes, direction, endpoints, tangents, non-folding radius)', () => {
    // Failing (a): edge not attached to junction
    const unattached = cloneDef(JUNCTION_TRACK);
    (unattached.junctions![0].connectors[0] as { fromEdgeId: string }).fromEdgeId = 'southStraight';
    expect(() => new NetworkRoute(unattached)).toThrow(/not attached/i);

    // Failing (b): unknown lane id
    const badLane = cloneDef(JUNCTION_TRACK);
    (badLane.junctions![0].connectors[0] as { fromLaneId: string }).fromLaneId = 'ghostLane';
    expect(() => new NetworkRoute(badLane)).toThrow(/unknown lane/i);

    // Failing (c): inconsistent travel direction (attempting to enter junction from an outgoing 'start' forward lane)
    const badDir = cloneDef(JUNCTION_TRACK);
    (badDir.junctions![0].connectors[0] as { fromEdgeId: string; toEdgeId: string }).fromEdgeId = 'northApproach';
    (badDir.junctions![0].connectors[0] as { fromEdgeId: string; toEdgeId: string }).toEdgeId = 'startStraight';
    expect(() => new NetworkRoute(badDir)).toThrow(/inconsistent travel direction/i);

    // Failing (d): plan endpoint gap > 1 mm
    const badGap = cloneDef(JUNCTION_TRACK);
    (badGap.junctions![0].connectors[2] as { plan?: unknown }).plan = [
      { kind: 'arc', center: [-15, 160.2], radius: 18.5, startAngle: 0, sweep: Math.PI / 2 },
    ];
    expect(() => new NetworkRoute(badGap)).toThrow(/gap/i);

    // Failing (e): tangent dot < 0.999 (straight line connecting perpendicular lane mouths)
    const badTan = cloneDef(JUNCTION_TRACK);
    (badTan.junctions![0].connectors[2] as { plan?: unknown }).plan = [
      { kind: 'line', from: [3.5, 160], to: [-15, 178.5] },
    ];
    expect(() => new NetworkRoute(badTan)).toThrow(/tangent/i);

    // Failing (f): folding inner radius (R <= maxHalfWidth = 7.0 m) using a tight cubic curve matching endpoints/tangents
    const badRad = cloneDef(JUNCTION_TRACK);
    // Cubic Bézier from (3.5, 160) tangent (0, 1) to (-15, 178.5) tangent (-1, 0) with short handles -> sharp corner R < 7 m.
    (badRad.junctions![0].connectors[2] as { plan?: unknown }).plan = [
      { kind: 'cubic', controls: [[3.5, 160], [3.5, 178.0], [-14.5, 178.5], [-15, 178.5]] },
    ];
    expect(() => new NetworkRoute(badRad)).toThrow(/folds|inner radius/i);
  });

  it('Rule 4: validates barrier gap junctionId/range and blocked-street barricade overlap (>= 0.25 m)', () => {
    // Failing (a): unknown junctionId
    const badJunc = cloneDef(JUNCTION_TRACK);
    (badJunc.edges.find(e => e.id === 'j1Thru')!.barrierGaps![0] as { junctionId: string }).junctionId = 'J99';
    expect(() => new NetworkRoute(badJunc)).toThrow(/unknown junctionId/i);

    // Failing (b): gap out of [0, edge.length]
    const badRange = cloneDef(JUNCTION_TRACK);
    (badRange.edges.find(e => e.id === 'j1Thru')!.barrierGaps![0] as { endU: number }).endU = 45;
    expect(() => new NetworkRoute(badRange)).toThrow(/lies outside/i);

    // Failing (c): blocked-street barricadeSetback too deep (overlap 0.1 m < 0.25 m against 3 m corner flanks)
    const badSetback = cloneDef(JUNCTION_TRACK);
    (badSetback.junctions![0].blockedArms![0] as { barricadeSetback: number }).barricadeSetback = 2.9;
    expect(() => new NetworkRoute(badSetback)).toThrow(/overlaps flanking corner barriers/i);
  });

  it('Rule 5: checks all-network deck clearance over off-route edges, junction patches, and blocked aprons', () => {
    // Passing: overpass at y = 8 m, slab = 1 m over shortcutBranch, J1 patch, and J1-east apron.
    const okBranch = new NetworkRoute(makeJunctionWithOverpass(8, 1, [{ kind: 'line', from: [-100, 140], to: [-100, 210] }]));
    expect(okBranch.validation.minSurfaceClearance).toBeCloseTo(8, 6);
    expect(okBranch.validation.minHeadroom).toBeCloseTo(7, 6);

    // Failing (a): low overpass at y = 4 m over off-route shortcutBranch
    expect(() => new NetworkRoute(
      makeJunctionWithOverpass(4, 1, [{ kind: 'line', from: [-100, 140], to: [-100, 210] }]),
    )).toThrow(/deck clearance/i);

    // Failing (b): low overpass at y = 4 m over J1 junction patch
    expect(() => new NetworkRoute(
      makeJunctionWithOverpass(4, 1, [{ kind: 'line', from: [-5, 165], to: [5, 185] }]),
    )).toThrow(/deck clearance/i);

    // Failing (c): low-headroom overpass (y = 5.5 m, slab = 3 m -> 2.5 m headroom) over J1-east blocked apron (x=15..19.5)
    expect(() => new NetworkRoute(
      makeJunctionWithOverpass(5.5, 3, [{ kind: 'line', from: [17, 155], to: [17, 195] }]),
    )).toThrow(/deck headroom/i);
  });

  it('Rule 6: rejects reachable off-route dead-ends unless explicitly flagged deadEnd: true', () => {
    // Remove J2 connectors out of shortcutBranch so it becomes a reachable T6 dead-end.
    const deadDef = cloneDef(JUNCTION_TRACK);
    deadDef.edges = deadDef.edges.map(e => (e.id === 'shortcutBranch' ? { ...e, shortcut: undefined } : e));
    deadDef.junctions = deadDef.junctions!.map(j =>
      j.id === 'J2' ? { ...j, connectors: j.connectors.filter(c => c.fromEdgeId !== 'shortcutBranch') } : j,
    );
    expect(() => new NetworkRoute(deadDef)).toThrow(/no legal outgoing connector|dead-end/i);

    // Flagging deadEnd: true explicitly allows it.
    deadDef.edges = deadDef.edges.map(e => (e.id === 'shortcutBranch' ? { ...e, deadEnd: true } : e));
    expect(() => new NetworkRoute(deadDef)).not.toThrow();
  });

  it('Rule 7: emits a WARNING (not error) when a flagged jump overshoots the next checkpoint, including on ELEVATION_TRACK', () => {
    // Elevation fixture must still compile and emit a Rule 7 warning on edge "jump".
    const elev = new NetworkRoute(ELEVATION_TRACK);
    expect(elev.validation.warnings.some(w => /Rule 7/i.test(w) && /"jump"/.test(w))).toBe(true);

    // Passing case: extend the landing runout past the jump crest so full-nitro landing stays inside the edge.
    const longJump = cloneDef(ELEVATION_TRACK);
    // Replace street/bridge/jump/southLoop with a clean self-contained long-runout jump oval.
    const prof: RoadProfile = {
      leftWidth: 6, rightWidth: 6, bank: 0,
      lanes: [{ id: 'a', centre: -3, direction: 1 }, { id: 'b', centre: 3, direction: 1 }],
      leftBarrier: { offset: -6.4, height: 4, thickness: 3 },
      rightBarrier: { offset: 6.4, height: 4, thickness: 3 },
    };
    // 320 m straight with a mild crest R=30 (grade +0.05 -> -0.05 -> 0) and > 260 m flat runout after crest.
    const safeJumpDef: NetworkRouteDefinition = {
      startS: 10,
      profiles: { base: prof },
      edges: [
        {
          id: 'east',
          profile: 'base',
          plan: [{ kind: 'line', from: [0, 0], to: [0, 320] }],
          vertical: {
            startY: 0,
            segments: [
              { kind: 'grade', length: 20, grade: 0 },
              { kind: 'curve', radius: 300, fromGrade: 0, toGrade: 0.05 }, // len 15, dy 0.375
              { kind: 'curve', radius: 30, fromGrade: 0.05, toGrade: -0.05 }, // len 3, dy 0
              { kind: 'curve', radius: 300, fromGrade: -0.05, toGrade: 0 }, // len 15, dy -0.375 -> y=0 at d=53
              { kind: 'grade', length: 267, grade: 0 },
            ],
          },
          jumps: [{ startU: 30, endU: 45 }],
        },
        { id: 'north', profile: 'base', plan: [{ kind: 'arc', center: [-80, 320], radius: 80, startAngle: 0, sweep: Math.PI }] },
        { id: 'west', profile: 'base', plan: [{ kind: 'line', from: [-160, 320], to: [-160, 0] }] },
        { id: 'south', profile: 'base', plan: [{ kind: 'arc', center: [-80, 0], radius: 80, startAngle: Math.PI, sweep: Math.PI }] },
      ],
      route: [
        { edgeId: 'east', direction: 1 },
        { edgeId: 'north', direction: 1 },
        { edgeId: 'west', direction: 1 },
        { edgeId: 'south', direction: 1 },
      ],
    };
    const safe = new NetworkRoute(safeJumpDef);
    expect(safe.validation.warnings.filter(w => /Rule 7/i.test(w))).toEqual([]);
    void longJump;
  });

  it('Rule 8: emits a blind-crest braking warning when a sharp bend follows closely after a launching crest', () => {
    // Passing: ELEVATION_TRACK has > 250 m straight after its jump crest -> no Rule 8 warning.
    const elev = new NetworkRoute(ELEVATION_TRACK);
    expect(elev.validation.warnings.filter(w => /Rule 8/i.test(w))).toEqual([]);

    // Warning case: R = 120 m crest (launchSpeed ≈ 53.7 m/s < 94.5) shortly before an R = 25 m corner (v_corner ≈ 32.4 m/s).
    const prof: RoadProfile = {
      leftWidth: 6, rightWidth: 6, bank: 0,
      lanes: [{ id: 'a', centre: -3, direction: 1 }, { id: 'b', centre: 3, direction: 1 }],
      leftBarrier: { offset: -6.4, height: 4, thickness: 3 },
      rightBarrier: { offset: 6.4, height: 4, thickness: 3 },
    };
    const blindDef: NetworkRouteDefinition = {
      startS: 20,
      profiles: { base: prof },
      edges: [
        {
          id: 'east',
          profile: 'base',
          plan: [{ kind: 'line', from: [0, 0], to: [0, 100] }],
          vertical: {
            startY: 0,
            segments: [
              { kind: 'grade', length: 42, grade: 0 },
              { kind: 'curve', radius: 200, fromGrade: 0, toGrade: 0.08 }, // 16m -> 58
              { kind: 'curve', radius: 120, fromGrade: 0.08, toGrade: -0.08 }, // 19.2m -> 77.2
              { kind: 'curve', radius: 200, fromGrade: -0.08, toGrade: 0 }, // 16m -> 93.2
              { kind: 'grade', length: 6.8, grade: 0 },
            ],
          },
        },
        { id: 'north', profile: 'base', plan: [{ kind: 'arc', center: [-25, 100], radius: 25, startAngle: 0, sweep: Math.PI }] },
        { id: 'west', profile: 'base', plan: [{ kind: 'line', from: [-50, 100], to: [-50, 0] }] },
        { id: 'south', profile: 'base', plan: [{ kind: 'arc', center: [-25, 0], radius: 25, startAngle: Math.PI, sweep: Math.PI }] },
      ],
      route: [
        { edgeId: 'east', direction: 1 },
        { edgeId: 'north', direction: 1 },
        { edgeId: 'west', direction: 1 },
        { edgeId: 'south', direction: 1 },
      ],
    };
    const blind = new NetworkRoute(blindDef);
    expect(blind.validation.warnings.some(w => /Rule 8/i.test(w) && /"east"/.test(w))).toBe(true);
  });

  it('Rule 9: validates shortcut tag (must be off-route, rejoinsAt in route[], and legal connector into rejoinsAt)', () => {
    // Passing: JUNCTION_TRACK compiles cleanly and stores shortcut + edge metadata.
    const ok = new NetworkRoute(JUNCTION_TRACK);
    expect(ok.edgeById('shortcutBranch')!.definition.shortcut).toEqual({ rejoinsAt: 'southStraight' });

    // Failing (a): shortcut tag on a main route edge
    const onRoute = cloneDef(JUNCTION_TRACK);
    (onRoute.edges.find(e => e.id === 'northApproach')! as NetworkEdgeDefinition).shortcut = { rejoinsAt: 'southStraight' };
    expect(() => new NetworkRoute(onRoute)).toThrow(/part of the main race route/i);

    // Failing (b): rejoinsAt is not in route[]
    const badTarget = cloneDef(JUNCTION_TRACK);
    (badTarget.edges.find(e => e.id === 'shortcutBranch')! as NetworkEdgeDefinition).shortcut = { rejoinsAt: 'shortcutBranch' };
    expect(() => new NetworkRoute(badTarget)).toThrow(/not an edge in route/i);

    // Failing (c): no legal connector entering rejoinsAt
    const wrongTarget = cloneDef(JUNCTION_TRACK);
    (wrongTarget.edges.find(e => e.id === 'shortcutBranch')! as NetworkEdgeDefinition).shortcut = { rejoinsAt: 'northArc' };
    expect(() => new NetworkRoute(wrongTarget)).toThrow(/legal LaneConnector entering/i);
  });

  it('stores optional edge metadata (noTrafficSpawn, tunnels, district, visualBarrierStyle) without error', () => {
    const def = cloneDef(JUNCTION_TRACK);
    const e = def.edges.find(x => x.id === 'startStraight')! as NetworkEdgeDefinition;
    e.noTrafficSpawn = [{ startU: 0, endU: 30 }];
    e.tunnels = [{ startU: 40, endU: 90 }];
    e.district = 'downtown';
    e.visualBarrierStyle = 'soundwall';
    const route = new NetworkRoute(def);
    const compiled = route.edgeById('startStraight')!;
    expect(compiled.definition.noTrafficSpawn).toEqual([{ startU: 0, endU: 30 }]);
    expect(compiled.definition.tunnels).toEqual([{ startU: 40, endU: 90 }]);
    expect(compiled.definition.district).toBe('downtown');
    expect(compiled.definition.visualBarrierStyle).toBe('soundwall');
  });
});

describe('C1a-1: six seeded AI cars complete 2 laps on the junction fixture cleanly', () => {
  const route = new NetworkRoute(JUNCTION_TRACK);

  it('completes 2 laps with zero stuck resets, zero wall contact at open mouths, and rivals staying on route[]', () => {
    const physics = new PhysicsWorld(route);
    worlds.push(physics);
    const cars = Array.from({ length: 6 }, (_, k) => {
      const slot = gridSlot(k, 6, route.startS);
      const phys = new CarPhysics(route, physics);
      phys.placeAt(slot.s, slot.lane);
      return {
        phys,
        role: k === 0 ? 'player' as const : 'rival' as const,
        driver: new AIDriver(route, slot.aiLane, slot.skill, k * 0.7, 1234 + k),
      };
    });
    const world = createWorld(route, cars);
    const bus = new EventBus<GameEvents>();
    const systems = createStepSystems(world, bus, emptyInput, { countdown: false });
    const resets = cars.map(c => vi.spyOn(c.phys, 'placeAt'));

    const j1Occ = route.occurrences.find(o => o.edgeId === 'j1Thru')!;
    const j2Occ = route.occurrences.find(o => o.edgeId === 'j2Thru')!;
    let openMouthWallContacts = 0;
    let totalWallHits = 0;
    bus.on('wallHit', () => { totalWallHits++; });

    let steps = 0;
    const maxSteps = 90 / DT;
    for (; steps < maxSteps; steps++) {
      stepWorld(world, systems, DT);
      for (const { phys } of cars) {
        // Check no car wanders onto shortcutBranch (x in [-175, -25] around z = 175).
        const onBranch = phys.x < -25 && phys.x > -175 && Math.abs(phys.z - 175) < 12;
        expect(onBranch).toBe(false);

        const inMouth = (phys.s >= j1Occ.startS - 2 && phys.s <= j1Occ.endS + 2)
          || (phys.s >= j2Occ.startS - 2 && phys.s <= j2Occ.endS + 2);
        if (inMouth && (phys.touchingWall || phys.wallImpact > 0)) openMouthWallContacts++;
      }
      if ([...world.race!.cars.values()].every(st => st.lapTimes.length >= 2)) break;
    }

    expect(steps).toBeLessThan(maxSteps);
    expect(openMouthWallContacts).toBe(0);
    expect(totalWallHits).toBe(0);
    for (const reset of resets) expect(reset).not.toHaveBeenCalled();
  }, 60000);
});
