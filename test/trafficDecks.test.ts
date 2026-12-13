// Headless acceptance tests for Phase 4 T5: civilian traffic on 3D NetworkRoutes (decision 0012 §7
// and the §8 T5 row). Route-wide lane chains, the 0/8 m crossing with live and swapped stale hints,
// a convoy up the ramp, across the bridge and over the jump, a fast civilian and a wreck over the
// crest, spawn exclusions and levels, junction through-traffic, seeded elevation/junction races,
// a 30 s mid-pile-up restart and the hot-path heap check.
import { afterEach, describe, expect, it } from 'vitest';
import { CarPhysics } from '../src/car/CarPhysics';
import { NITRO } from '../src/car/nitroConfig';
import { EventBus, type GameEvents } from '../src/game/events';
import { buildRaceWorld, defaultRaceSetup } from '../src/game/raceSetup';
import { RACE } from '../src/game/raceConfig';
import { restartRace } from '../src/game/restart';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { createWorld, type CarEntity, type World } from '../src/game/world';
import { emptyInput, type DriveInput } from '../src/input/Keyboard';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { ELEVATION_TRACK } from '../src/track/elevationTrackDef';
import { JUNCTION_TRACK } from '../src/track/junctionTrackDef';
import { NetworkRoute, type RouteOccurrence } from '../src/track/NetworkRoute';
import type { LaneConnector, NetworkRouteDefinition } from '../src/track/route';
import { createSection } from '../src/track/route';
import { SHINKAI_BAY_TRACK } from '../src/track/shinkaiBayDef';
import { createPursuitTarget } from '../src/traffic/laneFollow';
import { carryLane, NetworkLaneMap } from '../src/traffic/networkLanes';
import { TRAFFIC } from '../src/traffic/trafficConfig';
import { attachTraffic, type TrafficRuntime, type TrafficRuntimeOptions } from '../src/traffic/TrafficRuntime';
import { DT } from './harness';

const DEFAULT_TRAFFIC = { ...TRAFFIC };
const DEFAULT_RACE = { ...RACE };
const SEEDS = [1234, 42, 991122] as const;
const seconds = (s: number) => Math.round(s / DT);

afterEach(() => {
  Object.assign(TRAFFIC, DEFAULT_TRAFFIC);
  Object.assign(RACE, DEFAULT_RACE);
});

interface DeckRig {
  track: NetworkRoute;
  world: World;
  traffic: TrafficRuntime;
  map: NetworkLaneMap;
  bus: EventBus<GameEvents>;
  input: DriveInput;
  systems: ReturnType<typeof createStepSystems>;
  step: () => void;
  free: () => void;
}

/**
 * One parked player and an explicitly populated civilian pool. The window is made huge and the
 * density zero, so nothing retires or spawns behind the test's back.
 */
function deckRig(def: NetworkRouteDefinition = ELEVATION_TRACK, opts: TrafficRuntimeOptions = {}, parkS = 60): DeckRig {
  TRAFFIC.windowAhead = 1e5;
  TRAFFIC.windowBehind = 1e5;
  TRAFFIC.laneMetresPerCar = 1e9;
  const track = new NetworkRoute(def);
  const physics = new PhysicsWorld(track);
  const phys = new CarPhysics(track, physics);
  phys.placeAt(parkS, 0);
  const world = createWorld(track, [{ phys, role: 'player', driver: null }]);
  const traffic = attachTraffic(world, { capacity: 8, seedInitial: false, ...opts })!;
  const bus = new EventBus<GameEvents>();
  const input = emptyInput();
  const systems = createStepSystems(world, bus, () => input, { countdown: false });
  return {
    track, world, traffic, map: traffic.network!, bus, input, systems,
    step: () => stepWorld(world, systems, DT),
    free: () => physics.free(),
  };
}

function occ(track: NetworkRoute, edgeId: string) {
  const o = track.occurrences.find((x) => x.edgeId === edgeId);
  if (!o) throw new Error(`no occurrence ${edgeId}`);
  return o;
}

/** Lane-centre lateral and road height of chain `chain` at route distance `s`. */
function laneAt(map: NetworkLaneMap, chain: number, s: number) {
  const out = createPursuitTarget();
  map.sampleChainPoint(chain, s, out, createSection());
  return { lateral: out.laneCentre, y: out.y, x: out.x, z: out.z };
}

/** Activates a civilian on chain `laneId` at route distance `s` with a cruise speed. */
function civ(rig: DeckRig, laneId: string, s: number, speed: number, cruise = speed): number {
  const id = rig.traffic.activateAtLane(laneId, s, speed, cruise);
  expect(id).toBeGreaterThanOrEqual(0);
  return id;
}

describe('T5 route-wide lane chains', () => {
  it('elevation: both forward lanes carry around every edge; per-metre jump, crest and no-spawn tables', () => {
    const track = new NetworkRoute(ELEVATION_TRACK);
    const map = new NetworkLaneMap(track);
    expect(map.chainIds).toEqual(['a', 'b']);
    expect(map.laneIds.map((ids) => ids.length)).toEqual([track.occurrences.length, track.occurrences.length]);
    expect(map.laneIds[0].every((id) => id === 'a')).toBe(true);

    const jump = track.jumpRanges[0];
    expect(map.isNoSpawn(jump.startS + 1)).toBe(true);
    expect(map.isNoSpawn(jump.endS + 100)).toBe(true); // landing apron
    expect(map.isNoSpawn(jump.startS - TRAFFIC.jumpSpawnApronBefore - 5)).toBe(false);
    expect(map.isNoSpawn(occ(track, 'street').startS + 200)).toBe(false);
    expect(map.needsLaunchProbe(jump.startS + 15)).toBe(true);
    expect(map.needsLaunchProbe(occ(track, 'bridge').startS + 60)).toBe(false);
    expect(map.needsLaunchProbe(occ(track, 'street').startS + 200)).toBe(false);
    // The R=20 crest caps civilians below the 0011 launch speed √(a_L·R) ≈ 21.9 m/s.
    const cap = map.crestCapAt(jump.startS + 5);
    expect(cap).toBeGreaterThan(19);
    expect(cap).toBeLessThan(Math.sqrt(24 * 20));
    expect(map.crestCapAt(occ(track, 'street').startS + 100)).toBe(Infinity);
  });

  it('a via edge on occurrence 0 still finishes its crossing onto the connector lane (wraps to the last occurrence)', () => {
    const occurrences = [{ edgeId: 'via' }, { edgeId: 'out' }, { edgeId: 'in' }] as unknown as RouteOccurrence[];
    const connectors: LaneConnector[] = [{ id: 'x', fromEdgeId: 'in', fromLaneId: 'a', toEdgeId: 'out', toLaneId: 'c', viaEdgeId: 'via' }];
    const present = [new Map([['a', 1 as const]]), new Map([['c', 1 as const]]), new Map([['a', 1 as const]])];
    expect(carryLane(occurrences, connectors, present, ['a'], 0, 1)).toBe('c');
    // Mid-loop crossings are unchanged: the predecessor's lane is the chain's own.
    const shifted = [{ edgeId: 'in' }, { edgeId: 'via' }, { edgeId: 'out' }] as unknown as RouteOccurrence[];
    expect(carryLane(shifted, connectors, [present[2], present[0], present[1]], ['a', 'a'], 1, 2)).toBe('c');
  });

  it('a network route with no lane chains runs traffic occupancy without throwing', () => {
    // Shinkai Bay's old boulevard lane ids, which ended every chain at the first profile change.
    const boulevard = SHINKAI_BAY_TRACK.profiles.boulevard4;
    const def: NetworkRouteDefinition = {
      ...SHINKAI_BAY_TRACK,
      profiles: { ...SHINKAI_BAY_TRACK.profiles, boulevard4: { ...boulevard, lanes: boulevard.lanes.map((l) => ({ ...l, id: `old-${l.id}` })) } },
    };
    const rig = deckRig(def, {}, SHINKAI_BAY_TRACK.startS);
    try {
      expect(rig.map.chainIds).toEqual([]);
      expect(rig.traffic.laneIds).toEqual([]);
      expect(Number.isFinite(rig.map.roadYAt(500))).toBe(true);
      rig.input.throttle = 1;
      for (let i = 0; i < seconds(1); i++) rig.step();
      expect(rig.traffic.pool.slots.some((slot) => slot.active)).toBe(false);
      expect(rig.world.player.phys.speed).toBeGreaterThan(1);
    } finally {
      rig.free();
    }
  });

  it('honours authored noTrafficSpawn ranges in route metres', () => {
    const def: NetworkRouteDefinition = {
      ...ELEVATION_TRACK,
      edges: ELEVATION_TRACK.edges.map((e) => (e.id === 'southLoop' ? { ...e, noTrafficSpawn: [{ startU: 150, endU: 250 }] } : e)),
    };
    const track = new NetworkRoute(def);
    const map = new NetworkLaneMap(track);
    const south = occ(track, 'southLoop').startS;
    expect(map.isNoSpawn(south + 200)).toBe(true);
    expect(map.isNoSpawn(south + 140)).toBe(false);
    expect(map.isNoSpawn(south + 260)).toBe(false);
  });

  it('junction: chains run straight through J1/J2 via the through connectors and never use the off-route branch', () => {
    const track = new NetworkRoute(JUNCTION_TRACK);
    const map = new NetworkLaneMap(track);
    expect(map.chainIds).toEqual(['a', 'b']);
    for (let s = 0; s < track.length; s += 1) {
      expect(map.edgeIdAt(s)).not.toBe('shortcutBranch');
    }
    expect(map.laneIdAt(0, occ(track, 'j1Thru').startS + 15)).toBe('a');
    expect(map.laneIdAt(1, occ(track, 'j2Thru').startS + 15)).toBe('b');
  });
});

describe('T5 levels: the 0/8 m crossing', () => {
  // Street lane a runs north at x = +3.5; bridge lane a runs east at z = -3 (y = 8). They cross
  // at (3.5, -3). Street lane b (x = -3.5) and bridge lane b (z = +3) cross at (-3.5, 3).
  /** Distance the coasting racer covers on the bridge in `t` seconds from 31 m/s (dry run). */
  function racerTravel(t: number): number {
    const rig = deckRig(ELEVATION_TRACK, { capacity: 1, seedInitial: false });
    try {
      const start = laneAt(rig.map, 1, occ(rig.track, 'bridge').startS + 20);
      const racer = rig.world.player.phys;
      racer.activateAt(start.x, start.y, start.z, Math.PI / 2, 31);
      rig.input.throttle = 0;
      for (let i = 0; i < seconds(t); i++) rig.step();
      return racer.x - start.x;
    } finally {
      rig.free();
    }
  }

  function crossingRun(swapHints: boolean) {
    const T0 = 2;
    const travel = racerTravel(T0);
    const rig = deckRig(ELEVATION_TRACK, { capacity: 4, seedInitial: false });
    const { track, world, traffic, map } = rig;
    const bridge = occ(track, 'bridge').startS;
    const civStreetA = civ(rig, 'a', 247 - 18 * T0, 18);
    const civBridgeA = civ(rig, 'a', bridge + 103.5 - 18 * T0, 18);
    const civStreetB = civ(rig, 'b', 253 - 18 * T0, 18);
    const racer = world.player.phys;
    const racerStart = laneAt(map, 1, bridge + 96.5 - travel);
    racer.activateAt(racerStart.x, racerStart.y, racerStart.z, Math.PI / 2, 31);
    racer.nitro = 0.25;
    rig.input.throttle = 0;

    const pairs: [CarPhysics, CarPhysics][] = [
      [traffic.vehicles[civStreetA], traffic.vehicles[civBridgeA]],
      [traffic.vehicles[civStreetB], racer],
    ];
    const minXZ = [Infinity, Infinity];
    const levelOf = (p: CarPhysics) => (p.y > 4 ? 'bridge' : 'street');
    let contacts = 0;
    let minCivSpeed = Infinity;
    let maxSupportErr = 0;
    let wrongProjection = 0;
    for (let i = 0; i < seconds(3.5); i++) {
      const crossing = pairs.some(([a, b]) => Math.hypot(a.x - b.x, a.z - b.z) < 8);
      if (swapHints && crossing) {
        for (const [a, b] of pairs) {
          const ha = a.routeProjection.hint;
          const hb = b.routeProjection.hint;
          const t = { ...ha };
          Object.assign(ha, hb);
          Object.assign(hb, t);
        }
      }
      rig.step();
      contacts += world.contacts.length;
      pairs.forEach(([a, b], k) => {
        minXZ[k] = Math.min(minXZ[k], Math.hypot(a.x - b.x, a.z - b.z));
      });
      for (const p of [...pairs.flat()]) {
        const want = levelOf(p) === 'bridge' ? 8 : 0;
        maxSupportErr = Math.max(maxSupportErr, Math.abs(p.support.y - want), Math.abs(p.y - want));
        if (track.occurrences[p.routeProjection.hint.occurrence].edgeId !== levelOf(p)) wrongProjection++;
      }
      for (const id of [civStreetA, civBridgeA, civStreetB]) {
        minCivSpeed = Math.min(minCivSpeed, traffic.pool.slots[id].speed);
        expect(traffic.pool.slots[id].wrecked).toBe(false);
      }
      for (let r = 0; r < traffic.lookup.records.length; r++) {
        for (let q = r + 1; q < traffic.lookup.records.length; q++) {
          expect(traffic.isPairTouching(r, q)).toBe(false);
        }
      }
    }
    const result = { minXZ, contacts, minCivSpeed, maxSupportErr, wrongProjection, racerNitro: racer.nitro, nearMiss: racer.nearMissCar };
    rig.free();
    return result;
  }

  for (const swap of [false, true]) {
    it(`two levels cross the same XZ with ${swap ? 'swapped stale' : 'live'} hints: correct support, no braking, contact or nitro charge`, () => {
      const r = crossingRun(swap);
      // They really do cross the same plan point (capsules would overlap if on one level).
      expect(r.minXZ[0]).toBeLessThan(2.2);
      expect(r.minXZ[1]).toBeLessThan(NITRO.carNearMissDist);
      expect(r.contacts).toBe(0);
      expect(r.maxSupportErr).toBeLessThan(1e-6);
      expect(r.wrongProjection).toBe(0);
      expect(r.minCivSpeed).toBeGreaterThan(17.9); // no false braking for the other level
      expect(r.racerNitro).toBe(0.25); // no near-miss charge from the street below
    });
  }

  it('IDM never takes a vehicle on the other level as a leader, even at the same route-plan point', () => {
    const rig = deckRig(ELEVATION_TRACK, { capacity: 2, seedInitial: false });
    try {
      const { traffic, track } = rig;
      const id = civ(rig, 'a', 230, 18);
      // A stale projection would put the bridge car's s just ahead of the street car; the height gate rejects it.
      const other = civ(rig, 'a', occ(track, 'bridge').startS + 100, 0);
      traffic.pool.slots[other].u = 240;
      traffic.rebuildOccupancy(rig.world);
      const out = { found: false, slotId: -1, u: 0, centreGap: Infinity, bumperGap: Infinity, speed: 0 };
      traffic.pool.findNearestLeader(0, traffic.pool.slots[id].u, 1, track.length, id, out, true, 1.5);
      expect(out.found).toBe(false);
    } finally {
      rig.free();
    }
  });
});

describe('T5 grades and jumps', () => {
  it('a convoy drives up the ramp, across the bridge and over the jump in its lanes, grounded, without wall hits', () => {
    const rig = deckRig();
    try {
      const { track, traffic, map } = rig;
      const ramp = occ(track, 'ramp').startS;
      const south = occ(track, 'southLoop').startS;
      const ids = [civ(rig, 'a', ramp + 5, 18, 22), civ(rig, 'b', ramp + 15, 18, 22), civ(rig, 'a', ramp + 30, 18, 22), civ(rig, 'b', ramp + 40, 18, 22)];
      const edges = ids.map(() => [] as string[]);
      let maxLatErr = 0;
      let maxYErr = 0;
      let probedOnJump = 0;
      let probedOffZone = 0;
      let maxCrestSpeed = 0;
      const jump = track.jumpRanges[0];
      for (let i = 0; i < seconds(30) && ids.some((id) => traffic.pool.slots[id].u < south + 60); i++) {
        rig.step();
        ids.forEach((id, k) => {
          const slot = traffic.pool.slots[id];
          const p = traffic.vehicles[id];
          if (slot.u > south + 60) return;
          expect(slot.wrecked).toBe(false);
          expect(p.touchingWall).toBe(false);
          expect(p.airborne).toBe(false);
          expect(p.grounded).toBe(true);
          const lane = laneAt(rig.map, slot.laneIndex, slot.u);
          maxLatErr = Math.max(maxLatErr, Math.abs(p.proj.lateral - lane.lateral));
          maxYErr = Math.max(maxYErr, Math.abs(p.y - lane.y));
          if (edges[k][edges[k].length - 1] !== slot.edgeId) edges[k].push(slot.edgeId);
          if (slot.u > jump.startS && slot.u < jump.endS) {
            if (p.launchProbe) probedOnJump++;
            maxCrestSpeed = Math.max(maxCrestSpeed, slot.speed);
          }
          // The flag is set from the start-of-step distance, so allow one tick of travel at a zone edge.
          if (!map.needsLaunchProbe(slot.u) && !map.needsLaunchProbe(slot.u - 1) && p.launchProbe) probedOffZone++;
          expect(slot.laneId).toBe(slot.laneIndex === 0 ? 'a' : 'b');
        });
      }
      for (const e of edges) expect(e).toEqual(['ramp', 'bridge', 'jump', 'southLoop']);
      expect(ids.every((id) => traffic.pool.slots[id].u > south + 60)).toBe(true);
      expect(maxLatErr).toBeLessThan(0.5);
      expect(maxYErr).toBeLessThan(0.05);
      expect(probedOnJump).toBeGreaterThan(0);
      expect(probedOffZone).toBe(0);
      expect(maxCrestSpeed).toBeLessThan(map.crestCapAt(jump.startS) + 0.3);
    } finally {
      rig.free();
    }
  });

  it('a civilian carried over the crest too fast flies once and lands cleanly back in its lane', () => {
    const rig = deckRig();
    try {
      const { track, traffic } = rig;
      const jumpStart = occ(track, 'jump').startS;
      const id = civ(rig, 'b', jumpStart + 2, 32, 32);
      const p = traffic.vehicles[id];
      const slot = traffic.pool.slots[id];
      let takeoffs = 0;
      let landings = 0;
      let wasGrounded = true;
      let landedAt = -1;
      let maxLatErrAfter = 0;
      for (let i = 0; i < seconds(8); i++) {
        rig.step();
        if (wasGrounded && !p.grounded) takeoffs++;
        if (!wasGrounded && p.grounded) {
          landings++;
          landedAt = i;
        }
        wasGrounded = p.grounded;
        expect(p.touchingWall).toBe(false);
        expect(slot.wrecked).toBe(false);
        if (landedAt >= 0 && i > landedAt + seconds(1)) {
          maxLatErrAfter = Math.max(maxLatErrAfter, Math.abs(p.proj.lateral - laneAt(rig.map, 1, slot.u).lateral));
        }
      }
      expect(takeoffs).toBe(1);
      expect(landings).toBe(1);
      expect(maxLatErrAfter).toBeLessThan(0.5);
      expect(slot.edgeId).toBe('southLoop');
    } finally {
      rig.free();
    }
  });

  it('a wreck pushed off the crest lands once, with no ground-caused wall hit or contact', () => {
    const rig = deckRig();
    try {
      const { track, traffic } = rig;
      const jumpStart = occ(track, 'jump').startS;
      // Wrecks lose speed to ground drag, so send it from just short of the R=20 crest at 40 m/s.
      const id = civ(rig, 'a', jumpStart + 26, 40, 40);
      const slot = traffic.pool.slots[id];
      const p = traffic.vehicles[id];
      slot.wrecked = true;
      slot.wreckTime = 0;
      let takeoffs = 0;
      let landings = 0;
      let wasGrounded = true;
      let minY = Infinity;
      const hit = { y: 0, nx: 0, ny: 1, nz: 0 };
      for (let i = 0; i < seconds(4); i++) {
        rig.step();
        if (wasGrounded && !p.grounded) takeoffs++;
        if (!wasGrounded && p.grounded) landings++;
        wasGrounded = p.grounded;
        expect(rig.world.physics.groundBelow(p.x, p.y + 1.5, p.z, 40, hit)).toBe(true);
        minY = Math.min(minY, p.y - hit.y);
        expect(p.touchingWall).toBe(false);
        expect(traffic.isSlotInContact(id)).toBe(false);
        expect(rig.world.contacts.length).toBe(0);
      }
      expect(takeoffs).toBe(1);
      expect(landings).toBe(1);
      expect(p.grounded).toBe(true);
      expect(minY).toBeGreaterThan(-0.05); // never sinks into the road
      expect(slot.edgeId).toBe('jump');
    } finally {
      rig.free();
    }
  });
});

describe('T5 spawning on 3D routes', () => {
  it('never spawns on a jump, its aprons or the wrong level; spawns carry edge, height and occurrence', () => {
    RACE.laps = 2;
    const world = buildRaceWorld(defaultRaceSetup({ trackId: 'elevation', seed: 77, laps: 2, autopilot: true, traffic: { enabled: true, densityMul: 1 } }));
    const bus = new EventBus<GameEvents>();
    const systems = createStepSystems(world, bus, () => emptyInput(), { countdown: false });
    try {
      const traffic = world.traffic!;
      const map = traffic.network!;
      const track = world.track as NetworkRoute;
      const gens = new Int32Array(traffic.capacity).fill(-1);
      let spawns = 0;
      const activations: number[] = [];
      const activate = traffic.pool.activate.bind(traffic.pool);
      traffic.pool.activate = (...args: Parameters<typeof activate>) => {
        activations.push(args[3]);
        return activate(...args);
      };
      const check = () => {
        for (let s = 0; s < traffic.capacity; s++) {
          const slot = traffic.pool.slots[s];
          if (!slot.active || slot.generation === gens[s]) continue;
          gens[s] = slot.generation;
          spawns++;
          const p = traffic.vehicles[s];
          // Checked one fixed step after activation: the car has driven one tick along its lane.
          const road = laneAt(map, slot.laneIndex, slot.u);
          expect(Math.abs(p.y - road.y)).toBeLessThan(0.02);
          expect(Math.abs(p.support.y - road.y)).toBeLessThan(0.02);
          expect(track.occurrences[p.routeProjection.hint.occurrence].edgeId).toBe(map.edgeIdAt(slot.u));
          expect(slot.edgeId).toBe(map.edgeIdAt(slot.u));
        }
      };
      check();
      for (let i = 0; i < seconds(45); i++) {
        stepWorld(world, systems, DT);
        check();
      }
      expect(spawns).toBeGreaterThan(20);
      expect(activations.length).toBeGreaterThan(5);
      for (const u of activations) expect(map.isNoSpawn(u)).toBe(false);
    } finally {
      world.physics.free();
    }
  });

  it('rejects candidates on the jump, accepts the street under an occupied bridge', () => {
    const rig = deckRig(ELEVATION_TRACK, { capacity: 4, seedInitial: false }, 40);
    try {
      const { track, traffic } = rig;
      const player = { x: 0, y: 0, z: -2000, heading: 0, u: 0, speed: 0 };
      const jump = track.jumpRanges[0];
      expect(traffic.spawner.canSpawnAt(player, [], 0, jump.startS + 5, 18, false)).toBe(false);
      expect(traffic.spawner.canSpawnAt(player, [], 0, jump.endS + 50, 18, false)).toBe(false);
      // A civilian parked on the bridge right above the street candidate does not block it.
      civ(rig, 'a', occ(track, 'bridge').startS + 103.5, 0);
      expect(traffic.spawner.canSpawnAt(player, [], 0, 247, 18, false)).toBe(true);
      // The same candidate is rejected when that civilian is on the street level instead.
      civ(rig, 'a', 249, 0);
      expect(traffic.spawner.canSpawnAt(player, [], 0, 247, 18, false)).toBe(false);
    } finally {
      rig.free();
    }
  });
});

describe('T5 junction: through traffic only', () => {
  it('a convoy drives straight through J1 and J2 in its lanes on the through connectors', () => {
    const rig = deckRig(JUNCTION_TRACK, { capacity: 4, seedInitial: false }, 20);
    try {
      const { track, traffic } = rig;
      const start = occ(track, 'startStraight').startS;
      const ids = [civ(rig, 'a', start + 120, 16, 18), civ(rig, 'b', start + 130, 16, 18)];
      const seen = new Set<string>();
      let maxLatErr = 0;
      for (let i = 0; i < seconds(45); i++) {
        rig.step();
        for (const id of ids) {
          const slot = traffic.pool.slots[id];
          const p = traffic.vehicles[id];
          seen.add(slot.edgeId);
          expect(slot.wrecked).toBe(false);
          expect(p.touchingWall).toBe(false);
          // Never onto the shortcut branch (x < -15 at J1) or the blocked east arm (x > 15).
          if (p.z > 150 && p.z < 200 && p.x > -60) expect(Math.abs(p.x)).toBeLessThan(7.5);
          maxLatErr = Math.max(maxLatErr, Math.abs(p.proj.lateral - laneAt(rig.map, slot.laneIndex, slot.u).lateral));
        }
      }
      expect(seen.has('j1Thru')).toBe(true);
      expect(seen.has('j2Thru')).toBe(true);
      expect(seen.has('shortcutBranch')).toBe(false);
      expect(maxLatErr).toBeLessThan(0.75);
    } finally {
      rig.free();
    }
  });
});

describe('T5 acceptance: 2-lap 6-AI seeded races with traffic on 3D routes', () => {
  for (const trackId of ['elevation', 'junction'] as const) {
    for (const seed of SEEDS) {
      it(`${trackId} seed ${seed}: all six finish within 240 s, zero stuck resets, entrant-only race events`, () => {
        RACE.laps = 2;
        RACE.finishGraceSeconds = 120;
        const world = buildRaceWorld(defaultRaceSetup({ trackId, seed, laps: 2, autopilot: true, traffic: { enabled: true, densityMul: 1 } }));
        const bus = new EventBus<GameEvents>();
        const systems = createStepSystems(world, bus, () => emptyInput(), { countdown: true });
        let resets = 0;
        for (const c of world.cars) {
          const original = c.phys.placeAt.bind(c.phys);
          c.phys.placeAt = (s, lateral) => {
            resets++;
            original(s, lateral);
          };
        }
        try {
          const entrants = new Set<CarEntity>(world.cars);
          let nonEntrant = 0;
          bus.on('lapComplete', (e) => { if (!entrants.has(e.car)) nonEntrant++; });
          bus.on('carFinished', (e) => { if (!entrants.has(e.car)) nonEntrant++; });
          bus.on('raceFinish', (e) => { for (const r of e.results) if (!entrants.has(r.car)) nonEntrant++; });
          let wrongLevel = 0;
          let offRoute = 0;
          const traffic = world.traffic!;
          const map = traffic.network!;
          const sec = createSection();
          for (let i = 0; i < seconds(240) && world.race!.phase !== 'finished'; i++) {
            stepWorld(world, systems, DT);
            if (i % 30 !== 0) continue;
            for (let s = 0; s < traffic.capacity; s++) {
              const slot = traffic.pool.slots[s];
              if (!slot.active || slot.wrecked) continue;
              const p = traffic.vehicles[s];
              world.track.sampleAt(slot.u, sec);
              if (p.grounded && Math.abs(p.y - sec.position.y) > 0.5) wrongLevel++;
              if (slot.edgeId === 'shortcutBranch' || map.edgeIdAt(slot.u) !== slot.edgeId) offRoute++;
            }
          }
          expect(world.race!.phase).toBe('finished');
          expect(world.cars.every((c) => world.race!.cars.get(c)!.finishTime !== null)).toBe(true);
          expect(resets).toBe(0);
          expect(nonEntrant).toBe(0);
          expect(wrongLevel).toBe(0);
          expect(offRoute).toBe(0);
        } finally {
          world.physics.free();
        }
      }, 90_000);
    }
  }
});

describe('T5 acceptance: exact restart mid-pile-up on elevation', () => {
  it('reproduces 30 s tick by tick after a mid-pile-up non-reroll restart', () => {
    RACE.laps = 2;
    const world = buildRaceWorld(defaultRaceSetup({ trackId: 'elevation', seed: 4242, laps: 2, traffic: { enabled: true, densityMul: 1 } }));
    const bus = new EventBus<GameEvents>();
    const input = emptyInput();
    input.throttle = 1;
    const systems = createStepSystems(world, bus, () => input, { countdown: true });
    try {
      const traffic = world.traffic!;
      const events: string[] = [];
      let tick = 0;
      bus.on('carHit', (e) => events.push(`${tick}:hit:${e.a.role}:${e.b.role}:${e.impulse}`));
      bus.on('nearMiss', (e) => events.push(`${tick}:nm:${world.cars.indexOf(e.car)}:${e.kind}`));
      bus.on('wallHit', (e) => events.push(`${tick}:wall:${world.cars.indexOf(e.car)}:${e.impact}`));
      bus.on('takeoff', (e) => events.push(`${tick}:to:${world.cars.indexOf(e.car)}`));
      bus.on('landing', (e) => events.push(`${tick}:land:${world.cars.indexOf(e.car)}:${e.impact}`));
      bus.on('lapComplete', (e) => events.push(`${tick}:lap:${world.cars.indexOf(e.car)}:${e.lap}`));

      // A cluster of stopped civilians on the street just short of the bridge, in the manual player's path.
      const stage = () => {
        const lat = world.player.phys.proj.lateral;
        for (const [k, ds, dl] of [[0, 150, 0.2], [1, 154, -2.2], [0, 158, 2.4]] as const) {
          const id = traffic.activateAtLane(k === 0 ? 'a' : 'b', ds, 4, 4);
          if (id < 0) continue;
          const sec = createSection();
          world.track.sampleAt(ds, sec);
          const p = traffic.vehicles[id];
          const h = Math.atan2(sec.tx, sec.tz);
          p.activateAt(sec.x - sec.tz * (lat + dl), 0, sec.z + sec.tx * (lat + dl), h, 4);
          const slot = traffic.pool.slots[id];
          slot.x = p.x; slot.y = p.y; slot.z = p.z; slot.heading = h; slot.speed = 4;
          slot.u = world.track.wrapS(p.proj.s);
        }
        traffic.rebuildOccupancy(world);
        traffic.rebuildAvoidanceObstacles();
      };
      const total = traffic.lookup.records.length;
      const digest = () => {
        let out = `${world.time}|${traffic.spawner.currentTick}|${traffic.pool.activeCount}`;
        for (const c of world.cars) {
          const p = c.phys;
          const st = world.race!.cars.get(c)!;
          out += `;${p.x},${p.y},${p.z},${p.heading},${p.vx},${p.vy},${p.vz},${p.yawRate},${p.nitro},${p.grounded},${p.routeProjection.hint.occurrence},${st.progress},${st.lap},${st.position}`;
        }
        for (let s = 0; s < traffic.capacity; s++) {
          const sl = traffic.pool.slots[s];
          const p = traffic.vehicles[s];
          out += `;${sl.active},${sl.generation},${sl.edgeId},${sl.laneId},${sl.u},${p.x},${p.y},${p.z},${p.heading},${p.vy},${p.grounded},${p.launchProbe},${sl.wrecked},${sl.wreckSleeping},${traffic.spawner.getSlotRng(s)!.state}`;
        }
        out += '|';
        for (let i = 0; i < total; i++) for (let j = i + 1; j < total; j++) if (traffic.isPairTouching(i, j)) out += `${i}-${j},`;
        return out;
      };

      stage();
      const fresh: string[] = [digest()];
      let sawWreck = false;
      for (tick = 0; tick < seconds(30); tick++) {
        stepWorld(world, systems, DT);
        fresh.push(digest());
        sawWreck ||= traffic.pool.slots.some((s) => s.active && s.wrecked);
      }
      const freshEvents = events.slice();
      expect(sawWreck).toBe(true);
      expect(freshEvents.some((e) => e.includes(':hit:'))).toBe(true);

      for (let i = 0; i < seconds(4); i++) stepWorld(world, systems, DT); // mid pile-up
      events.length = 0;
      restartRace(world, { reroll: false });
      stage();
      expect(digest()).toBe(fresh[0]);
      for (tick = 0; tick < seconds(30); tick++) {
        stepWorld(world, systems, DT);
        const d = digest();
        if (d !== fresh[tick + 1]) expect(d, `mismatch at tick ${tick + 1}`).toBe(fresh[tick + 1]);
      }
      expect(events).toEqual(freshEvents);
    } finally {
      world.physics.free();
    }
  }, 90_000);
});

describe('T5: no retained heap growth on the network hot path', () => {
  it('stepTraffic + driving + senseNearMiss on elevation retain no heap across 4,000 ticks', () => {
    const world = buildRaceWorld(defaultRaceSetup({ trackId: 'elevation', seed: 9090, laps: 5, autopilot: true, traffic: { enabled: true, densityMul: 1 } }));
    const systems = createStepSystems(world, new EventBus<GameEvents>(), () => emptyInput(), { countdown: false });
    try {
      const traffic = world.traffic!;
      for (let i = 0; i < seconds(15); i++) stepWorld(world, systems, DT);
      expect(traffic.pool.activeCount).toBeGreaterThanOrEqual(10);
      type NodeProcess = { memoryUsage(): { heapUsed: number }; getBuiltinModule(id: string): unknown };
      const proc = (globalThis as { process?: NodeProcess }).process!;
      (proc.getBuiltinModule('node:v8') as { setFlagsFromString(f: string): void }).setFlagsFromString('--expose-gc');
      const gc = (proc.getBuiltinModule('node:vm') as { runInNewContext(code: string): unknown }).runInNewContext('gc') as () => void;
      const run = () => stepWorld(world, systems, DT);
      for (let i = 0; i < 1000; i++) run();
      gc();
      const before = proc.memoryUsage().heapUsed;
      for (let i = 0; i < 4000; i++) run();
      gc();
      const after = proc.memoryUsage().heapUsed;
      expect(after - before).toBeLessThan(256 * 1024);
    } finally {
      world.physics.free();
    }
  }, 60_000);
});
