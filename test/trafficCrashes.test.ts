// Headless tests for Phase 4 T2: civilian wrecks, §5 speed-loss & signed racer yaw kick,
// neutral recovery & next-tick countersteer, damping/sleep/wake, three-car pile-up logical
// impulse order, sleeping wreck visibility/retirement, role-tagged carHit + camera/rumble
// subscribers, distant-traffic bit-for-bit trace parity, and mid-pile-up deterministic restart.
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AIDriver } from '../src/ai/AIDriver';
import { AI } from '../src/ai/aiConfig';
import type { Car } from '../src/car/Car';
import { CarPhysics } from '../src/car/CarPhysics';
import { EventBus, type GameEvents } from '../src/game/events';
import { FX } from '../src/game/fx';
import { gridSlot } from '../src/game/grid';
import { restartRace } from '../src/game/restart';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { cameraSystem } from '../src/game/systems/camera';
import { rumbleSystem } from '../src/game/systems/rumble';
import { createWorld, type CarEntity, type CarHitParticipant, type World } from '../src/game/world';
import { emptyInput, type DriveInput } from '../src/input/Keyboard';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { FlatRoute } from '../src/track/FlatRoute';
import { createSection, type RaceRoute } from '../src/track/route';
import { TEST_TRACK } from '../src/track/testTrackDef';
import { Track } from '../src/track/Track';
import { findLaneInSection } from '../src/traffic/laneFollow';
import { isPointVisible, wrapDelta } from '../src/traffic/spawn';
import { TRAFFIC } from '../src/traffic/trafficConfig';
import { attachTraffic, type TrafficRuntimeOptions } from '../src/traffic/TrafficRuntime';
import { CAR_FIELDS } from './flatScenarios';
import { DT, seededRandom } from './harness';

const DEFAULT_TRAFFIC = { ...TRAFFIC };

afterEach(() => {
  Object.assign(TRAFFIC, DEFAULT_TRAFFIC);
  FX.enabled = true;
  vi.restoreAllMocks();
});

const seconds = (s: number) => Math.round(s / DT);

interface Rig {
  track: Track | FlatRoute;
  world: World;
  bus: EventBus<GameEvents>;
  playerInput: DriveInput;
  systems: ReturnType<typeof createStepSystems>;
  free: () => void;
}

function makeRig(
  routeKind: 'legacy' | 'test',
  opts: {
    entrantCount?: number;
    allAI?: boolean;
    withTraffic?: boolean;
    traffic?: TrafficRuntimeOptions;
    walls?: boolean;
  } = {},
): Rig {
  const track = routeKind === 'legacy' ? new Track() : new FlatRoute(TEST_TRACK);
  const physics = new PhysicsWorld(track, { walls: opts.walls ?? true });
  const total = opts.entrantCount ?? 1;
  const cars: CarEntity[] = [];
  for (let k = 0; k < total; k++) {
    const slot = gridSlot(k, total, track.startS);
    const phys = new CarPhysics(track, physics);
    phys.placeAt(track.wrapS(slot.s), slot.lane);
    const aiDriven = !slot.isPlayer || (opts.allAI ?? false);
    const driver = aiDriven ? new AIDriver(track, slot.aiLane, slot.skill) : null;
    cars.push({ phys, role: slot.isPlayer ? 'player' : 'rival', driver });
  }
  const world = createWorld(track, cars);
  if (opts.withTraffic ?? true) {
    attachTraffic(world, opts.traffic);
  }
  const bus = new EventBus<GameEvents>();
  const playerInput: DriveInput = { ...emptyInput() };
  const systems = createStepSystems(world, bus, () => playerInput, { countdown: false });
  return { track, world, bus, playerInput, systems, free: () => physics.free() };
}

/** Places an entrant on the route with exact world speed along its heading. */
function placeEntrantWithVelocity(
  phys: CarPhysics,
  s: number,
  lateral: number,
  speed: number,
  headingOffset = 0,
): void {
  phys.placeAt(s, lateral);
  phys.heading += headingOffset;
  phys.prevHeading = phys.heading;
  phys.vx = Math.sin(phys.heading) * speed;
  phys.vz = Math.cos(phys.heading) * speed;
  phys.fwdSpeed = speed;
  phys.latSpeed = 0;
  phys.yawRate = 0;
  const half = phys.heading * 0.5;
  phys.body.setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }, true);
  phys.body.setLinvel({ x: phys.vx, y: 0, z: phys.vz }, true);
}

/** Activates a civilian slot at an arbitrary track s, lateral, heading offset and speed. */
function spawnCivilianAt(
  world: World,
  laneId: string,
  s: number,
  lateral: number,
  speed: number,
  headingOffset = 0,
): number {
  const traffic = world.traffic!;
  const slotId = traffic.activateAtLane(laneId, s, Math.max(0, speed), Math.max(0, speed));
  expect(slotId).toBeGreaterThanOrEqual(0);
  const sec = createSection();
  world.track.sampleAt(world.track.wrapS(s), sec);
  const x = sec.position.x + sec.right.x * lateral;
  const z = sec.position.z + sec.right.z * lateral;
  const heading = Math.atan2(sec.tangent.x, sec.tangent.z) + headingOffset;
  const phys = traffic.vehicles[slotId];
  phys.activateAt(x, 0, z, heading, speed);
  const slot = traffic.pool.slots[slotId];
  slot.x = x;
  slot.y = 0;
  slot.z = z;
  slot.heading = heading;
  slot.u = world.track.wrapS(phys.proj.s);
  slot.speed = speed * Math.cos(headingOffset);
  return slotId;
}

/** Places an entrant at exact world XZ, heading and speed (straight-line controlled tests). */
function placeEntrantWorld(phys: CarPhysics, x: number, z: number, heading: number, speed: number): void {
  phys.placeAt(120, 0);
  phys.x = phys.prevX = x;
  phys.z = phys.prevZ = z;
  phys.heading = phys.prevHeading = heading;
  phys.vx = Math.sin(heading) * speed;
  phys.vz = Math.cos(heading) * speed;
  phys.fwdSpeed = speed;
  phys.latSpeed = 0;
  phys.yawRate = 0;
  phys.steer = 0;
  const half = heading * 0.5;
  phys.body.setTranslation({ x, y: 0, z }, true);
  phys.body.setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }, true);
  phys.body.setLinvel({ x: phys.vx, y: 0, z: phys.vz }, true);
  phys.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
}

/** Activates a civilian slot at exact world XZ, heading and speed. */
function spawnCivilianWorld(
  world: World,
  laneId: string,
  x: number,
  z: number,
  heading: number,
  speed: number,
): number {
  const traffic = world.traffic!;
  const slotId = traffic.activateAtLane(laneId, 120, Math.max(0, speed), Math.max(0, speed));
  expect(slotId).toBeGreaterThanOrEqual(0);
  const phys = traffic.vehicles[slotId];
  phys.activateAt(x, 0, z, heading, speed);
  const slot = traffic.pool.slots[slotId];
  slot.x = x;
  slot.y = 0;
  slot.z = z;
  slot.heading = heading;
  slot.u = world.track.wrapS(phys.proj.s);
  slot.speed = speed;
  return slotId;
}
function laneCentreAt(route: RaceRoute, u: number, laneId: string): number {
  const sec = createSection();
  route.sampleAt(route.wrapS(u), sec);
  const lane = findLaneInSection(sec, laneId, 1);
  if (!lane) throw new Error(`Lane ${laneId} not found at u=${u}`);
  return lane.centre;
}

function participantLogicalId(world: World, p: CarHitParticipant): number {
  if (p.role === 'traffic') return world.cars.length + p.slotId;
  return world.cars.indexOf(p);
}

describe('T2 crashes, wrecks, racer yaw kick and traffic carHit', () => {
  it('matches §5 centred rear-end (50->30.5 m/s), head-on (70 vs -20 -> 11.5 m/s) and grazing normal-only loss', () => {
    // 1. Centred rear-end: 50 m/s into 20 m/s -> ~30.5 m/s racer, ~39.5 m/s civilian (wrecked).
    {
      const rig = makeRig('legacy', {
        entrantCount: 1,
        walls: false,
        traffic: { seed: 1001, capacity: 2, seedInitial: false },
      });
      try {
        const { world, systems } = rig;
        const traffic = world.traffic!;
        TRAFFIC.laneMetresPerCar = 1e9;
        TRAFFIC.windowAhead = 1000;
        TRAFFIC.windowBehind = 1000;

        // Straight-line centred rear-end along exact shared heading (zero spline curvature bias).
        const sec = createSection();
        world.track.sampleAt(120, sec);
        const h = Math.atan2(sec.tx, sec.tz);
        const fx = Math.sin(h);
        const fz = Math.cos(h);
        placeEntrantWorld(world.player.phys, sec.x, sec.z, h, 50);
        const civId = spawnCivilianWorld(world, 'legacy-centre', sec.x + fx * 3.15, sec.z + fz * 3.15, h, 20);

        let hitTick = -1;
        let racerExit = 0;
        let civExit = 0;
        for (let i = 0; i < 20; i++) {
          stepWorld(world, systems, DT);
          if (world.contacts.length > 0 && hitTick < 0) {
            hitTick = i;
            racerExit = world.player.phys.vx * fx + world.player.phys.vz * fz;
            civExit = traffic.vehicles[civId].speed;
            break;
          }
        }

        expect(hitTick).toBeGreaterThanOrEqual(0);
        // Isolated two-unit-mass restitution 0.3: 50 - 1.3*(50-20)/2 = 30.5 m/s (with 1 tick coast drag).
        expect(racerExit).toBeGreaterThan(29.8);
        expect(racerExit).toBeLessThan(31.2);
        expect(civExit).toBeGreaterThan(38.0);
        expect(civExit).toBeLessThan(40.5);
        expect(traffic.pool.slots[civId].wrecked).toBe(true);
        // Centred hit imparts ~zero yaw kick.
        expect(Math.abs(world.player.phys.yawRate)).toBeLessThan(1e-3);
      } finally {
        rig.free();
      }
    }

    // 2. Centred head-on: 70 m/s against oncoming 20 m/s -> ~11.5 m/s racer.
    {
      const rig = makeRig('legacy', {
        entrantCount: 1,
        walls: false,
        traffic: { seed: 1002, capacity: 2, seedInitial: false },
      });
      try {
        const { world, systems } = rig;
        const traffic = world.traffic!;
        TRAFFIC.laneMetresPerCar = 1e9;
        TRAFFIC.windowAhead = 1000;
        TRAFFIC.windowBehind = 1000;

        const sec = createSection();
        world.track.sampleAt(120, sec);
        const h = Math.atan2(sec.tx, sec.tz);
        const fx = Math.sin(h);
        const fz = Math.cos(h);
        placeEntrantWorld(world.player.phys, sec.x, sec.z, h, 70);
        // Civilian facing opposite (+PI) moving at 20 m/s toward player (-20 m/s along player forward).
        const civId = spawnCivilianWorld(world, 'legacy-centre', sec.x + fx * 3.5, sec.z + fz * 3.5, h + Math.PI, 20);
        const phys = traffic.vehicles[civId];
        const slot = traffic.pool.slots[civId];
        slot.wrecked = true; // bypass forward-lane steering so it stays purely oncoming at 20 m/s
        phys.vx = Math.sin(phys.heading) * 20;
        phys.vz = Math.cos(phys.heading) * 20;
        phys.body.setLinvel({ x: phys.vx, y: 0, z: phys.vz }, true);

        let racerExit = 0;
        let sawHit = false;
        for (let i = 0; i < 15; i++) {
          stepWorld(world, systems, DT);
          if (world.contacts.length > 0 && !sawHit) {
            sawHit = true;
            racerExit = world.player.phys.vx * fx + world.player.phys.vz * fz;
            break;
          }
        }

        expect(sawHit).toBe(true);
        // 70 - 1.3*(70 - (-20))/2 = 11.5 m/s.
        expect(racerExit).toBeGreaterThan(10.5);
        expect(racerExit).toBeLessThan(12.5);
      } finally {
        rig.free();
      }
    }

    // 3. Grazing strike: lateral sideswipe sheds only its normal component; forward speed stays high.
    {
      const rig = makeRig('legacy', {
        entrantCount: 1,
        walls: false,
        traffic: { seed: 1003, capacity: 2, seedInitial: false },
      });
      try {
        const { world, systems } = rig;
        TRAFFIC.laneMetresPerCar = 1e9;
        TRAFFIC.windowAhead = 1000;
        TRAFFIC.windowBehind = 1000;

        // Player at 50 m/s to the right (+2.28 m) angled slightly LEFT (+0.08 rad) into the side of a 20 m/s civilian.
        placeEntrantWithVelocity(world.player.phys, 120, 2.28, 50, +0.08);
        spawnCivilianAt(world, 'legacy-centre', 120.4, 0, 20);

        let preFwd = 50;
        let postFwd = 50;
        let hitImp = 0;
        for (let i = 0; i < 15; i++) {
          const pp = world.player.phys;
          preFwd = pp.vx * Math.sin(pp.heading) + pp.vz * Math.cos(pp.heading);
          stepWorld(world, systems, DT);
          if (world.contacts.length > 0) {
            hitImp = world.contacts[0].impulse;
            postFwd = pp.vx * Math.sin(pp.heading) + pp.vz * Math.cos(pp.heading);
            break;
          }
        }

        expect(hitImp).toBeGreaterThan(1.0);
        expect(hitImp).toBeLessThan(6.0);
        // Forward speed loss is only a tiny fraction of a square hit (< 1.5 m/s lost at 50 m/s).
        expect(preFwd - postFwd).toBeLessThan(1.5);
      } finally {
        rig.free();
      }
    }
  });

  it('computes signed, mirrored, zero-centred, clamped, once-per-episode racer yaw kicks', () => {
    const runOffsetHit = (latOffset: number, inertia = TRAFFIC.racerYawInertia, kickMax = TRAFFIC.racerYawKickMax) => {
      const rig = makeRig('legacy', {
        entrantCount: 1,
        walls: false,
        traffic: { seed: 2001, capacity: 2, seedInitial: false },
      });
      try {
        const { world, systems } = rig;
        TRAFFIC.laneMetresPerCar = 1e9;
        TRAFFIC.windowAhead = 1000;
        TRAFFIC.windowBehind = 1000;
        TRAFFIC.racerYawInertia = inertia;
        TRAFFIC.racerYawKickMax = kickMax;

        const sec = createSection();
        world.track.sampleAt(120, sec);
        const h = Math.atan2(sec.tx, sec.tz);
        const fx = Math.sin(h);
        const fz = Math.cos(h);
        const rx = -fz;
        const rz = fx;
        placeEntrantWorld(world.player.phys, sec.x + rx * latOffset, sec.z + rz * latOffset, h, 50);
        const civId = spawnCivilianWorld(world, 'legacy-centre', sec.x + fx * 3.1, sec.z + fz * 3.1, h, 15);

        let yawAfterHit = 0;
        let civAngvelAfterHit = 0;
        let hitStep = -1;
        for (let i = 0; i < 20; i++) {
          stepWorld(world, systems, DT);
          if (world.contacts.length > 0 && hitStep < 0) {
            hitStep = i;
            yawAfterHit = world.player.phys.yawRate;
            civAngvelAfterHit = world.traffic!.vehicles[civId].yawRate;
            break;
          }
        }
        expect(hitStep).toBeGreaterThanOrEqual(0);
        return { yawAfterHit, civAngvelAfterHit };
      } finally {
        rig.free();
      }
    };

    // Use a large kickMax first to verify exact unclipped symmetry & zero centre.
    const centre = runOffsetHit(0, 1.0, 100);
    const right = runOffsetHit(0.75, 1.0, 100);
    const left = runOffsetHit(-0.75, 1.0, 100);

    expect(Math.abs(centre.yawAfterHit)).toBeLessThan(1e-4);
    expect(Math.abs(right.yawAfterHit)).toBeGreaterThan(0.5);
    expect(Math.sign(left.yawAfterHit)).toBe(-Math.sign(right.yawAfterHit));
    expect(left.yawAfterHit).toBeCloseTo(-right.yawAfterHit, 3);
    // Mirrored civilian spins also have opposite signs.
    expect(Math.sign(left.civAngvelAfterHit)).toBe(-Math.sign(right.civAngvelAfterHit));
    expect(left.civAngvelAfterHit).toBeCloseTo(-right.civAngvelAfterHit, 3);

    // Clamped at TRAFFIC.racerYawKickMax when torque / inertia exceeds max.
    const clampedRight = runOffsetHit(0.75, 0.2, 2.0);
    const clampedLeft = runOffsetHit(-0.75, 0.2, 2.0);
    expect(Math.abs(clampedRight.yawAfterHit)).toBeCloseTo(2.0, 6);
    expect(clampedLeft.yawAfterHit).toBeCloseTo(-clampedRight.yawAfterHit, 6);

    // Once-per-touching-episode: keep player & civilian in continuous contact across multiple
    // consecutive ticks that emit impulses >= threshold; verify carHit fires per positive-impulse
    // tick while the racer yaw kick fires ONLY ONCE for the entire touching episode.
    const rig = makeRig('legacy', {
      entrantCount: 1,
      walls: false,
      traffic: { seed: 2002, capacity: 2, seedInitial: false },
    });
    try {
      const { world, bus, systems } = rig;
      TRAFFIC.laneMetresPerCar = 1e9;
      TRAFFIC.windowAhead = 1000;
      TRAFFIC.windowBehind = 1000;
      TRAFFIC.wreckImpulseThreshold = 2.0;
      TRAFFIC.racerYawKickMax = 2.0;
      TRAFFIC.racerYawInertia = 0.5;

      const sec = createSection();
      world.track.sampleAt(120, sec);
      const h = Math.atan2(sec.tx, sec.tz);
      const fx = Math.sin(h);
      const fz = Math.cos(h);
      const rx = -fz;
      const rz = fx;
      placeEntrantWorld(world.player.phys, sec.x + rx * 0.7, sec.z + rz * 0.7, h, 30);
      const civId = spawnCivilianWorld(world, 'legacy-centre', sec.x + fx * 3.0, sec.z + fz * 3.0, h, 10);
      const civPhys = world.traffic!.vehicles[civId];

      const hits: GameEvents['carHit'][] = [];
      bus.on('carHit', (e) => hits.push(e));

      // Tick 1: first impact starts the touching episode and delivers the one yaw kick.
      stepWorld(world, systems, DT);
      expect(hits.length).toBe(1);
      expect(hits[0].impulse).toBeGreaterThanOrEqual(TRAFFIC.wreckImpulseThreshold);
      const kick1 = world.player.phys.yawRate;
      expect(Math.abs(kick1)).toBeCloseTo(2.0, 6);

      // Force a second positive impulse (>= threshold) on the very next tick WITHOUT separating
      // the touching pair (pull player back into contact with closing velocity while staying within TOUCH_DIST).
      const pp = world.player.phys;
      const dx = civPhys.x - pp.x;
      const dz = civPhys.z - pp.z;
      const d = Math.hypot(dx, dz);
      // Keep them within 2.99 m (touching) with 20 m/s closing speed along their line of centres.
      if (d > 2.98) {
        const pull = d - 2.98;
        pp.x += (dx / d) * pull;
        pp.z += (dz / d) * pull;
        pp.body.setTranslation({ x: pp.x, y: 0, z: pp.z }, true);
      }
      pp.vx = civPhys.vx + fx * 20;
      pp.vz = civPhys.vz + fz * 20;
      pp.body.setLinvel({ x: pp.vx, y: 0, z: pp.vz }, true);

      const expectedDecayedYaw = kick1 * 0.75;
      stepWorld(world, systems, DT);

      // Second tick emitted a second carHit impulse >= threshold, yet yawRate simply decayed (no 2nd kick!).
      expect(hits.length).toBe(2);
      expect(hits[1].impulse).toBeGreaterThanOrEqual(TRAFFIC.wreckImpulseThreshold);
      expect(world.player.phys.yawRate).toBeCloseTo(expectedDecayedYaw, 3);
    } finally {
      rig.free();
    }
  });

  it('recovers under neutral steer per §5 decay, allows next-tick countersteer, and leaves rest accel unchanged', () => {
    const rig = makeRig('legacy', {
      entrantCount: 1,
      walls: false,
      traffic: { seed: 3001, capacity: 2, seedInitial: false },
    });
    try {
      const { world, systems } = rig;
      TRAFFIC.laneMetresPerCar = 1e9;
      TRAFFIC.windowAhead = 1000;
      TRAFFIC.windowBehind = 1000;

      placeEntrantWithVelocity(world.player.phys, 120, 0.75, 50);
      spawnCivilianAt(world, 'legacy-centre', 123.1, 0, 15);

      let kick0 = 0;
      for (let i = 0; i < 20; i++) {
        stepWorld(world, systems, DT);
        if (world.contacts.length > 0) {
          kick0 = world.player.phys.yawRate;
          break;
        }
      }
      expect(Math.abs(kick0)).toBeGreaterThan(0.5);

      // Neutral steer decay: yawResponse = 30 at 120 Hz -> factor 0.75 per tick, < 5% after 11 ticks.
      const neutralRates: number[] = [];
      for (let k = 1; k <= 12; k++) {
        stepWorld(world, systems, DT);
        neutralRates.push(world.player.phys.yawRate);
      }
      expect(neutralRates[0] / kick0).toBeCloseTo(0.75, 4);
      expect(Math.abs(neutralRates[10])).toBeLessThan(0.05 * Math.abs(kick0));
    } finally {
      rig.free();
    }

    // Next-tick countersteer: run two identical hit rigs, one neutral and one countersteering immediately.
    const runRecovery = (counterSteer: boolean) => {
      const rig = makeRig('legacy', {
        entrantCount: 1,
        walls: false,
        traffic: { seed: 3002, capacity: 2, seedInitial: false },
      });
      try {
        const { world, playerInput, systems } = rig;
        TRAFFIC.laneMetresPerCar = 1e9;
        TRAFFIC.windowAhead = 1000;
        TRAFFIC.windowBehind = 1000;

        placeEntrantWithVelocity(world.player.phys, 120, 0.75, 50);
        spawnCivilianAt(world, 'legacy-centre', 123.1, 0, 15);

        let kick0 = 0;
        for (let i = 0; i < 20; i++) {
          stepWorld(world, systems, DT);
          if (world.contacts.length > 0) {
            kick0 = world.player.phys.yawRate;
            break;
          }
        }
        // Positive steer decreases heading (negative targetYaw), so countersteer has sign = sign(kick0).
        playerInput.throttle = 1;
        playerInput.steer = counterSteer ? Math.sign(kick0) : 0;
        stepWorld(world, systems, DT);
        const tick1Yaw = world.player.phys.yawRate;
        for (let k = 0; k < 15; k++) stepWorld(world, systems, DT);
        return { kick0, tick1Yaw, finalYaw: world.player.phys.yawRate };
      } finally {
        rig.free();
      }
    };

    const neutral = runRecovery(false);
    const countered = runRecovery(true);
    expect(countered.kick0).toBeCloseTo(neutral.kick0, 6);
    // On the very next tick, countersteer pulls yawRate immediately toward the opposite direction.
    expect(countered.tick1Yaw * Math.sign(countered.kick0)).toBeLessThan(
      neutral.tick1Yaw * Math.sign(neutral.kick0),
    );
    expect(Math.sign(countered.finalYaw)).toBe(-Math.sign(countered.kick0));

    // Normal acceleration from rest with traffic present (far away) is bit-identical to traffic off.
    const offRig = makeRig('legacy', { entrantCount: 1, withTraffic: false });
    const onRig = makeRig('legacy', {
      entrantCount: 1,
      withTraffic: true,
      traffic: { seed: 3003, capacity: 2, seedInitial: false },
    });
    try {
      TRAFFIC.laneMetresPerCar = 1e9;
      onRig.world.traffic!.activateAtLane('legacy-left', 900, 18, 18);
      offRig.playerInput.throttle = 1;
      onRig.playerInput.throttle = 1;
      for (let i = 0; i < seconds(3); i++) {
        stepWorld(offRig.world, offRig.systems, DT);
        stepWorld(onRig.world, onRig.systems, DT);
      }
      expect(onRig.world.player.phys.x).toBe(offRig.world.player.phys.x);
      expect(onRig.world.player.phys.z).toBe(offRig.world.player.phys.z);
      expect(onRig.world.player.phys.vx).toBe(offRig.world.player.phys.vx);
      expect(onRig.world.player.phys.vz).toBe(offRig.world.player.phys.vz);
      expect(onRig.world.player.phys.yawRate).toBe(offRig.world.player.phys.yawRate);
    } finally {
      offRig.free();
      onRig.free();
    }
  });

  it('turns a civilian into a spinning wreck above threshold (vehicle or barrier), while a small nudge keeps lane control', () => {
    // 1. Small nudge (< 2 m/s) keeps lane control.
    {
      const rig = makeRig('legacy', {
        entrantCount: 1,
        traffic: { seed: 4001, capacity: 2, seedInitial: false },
      });
      try {
        const { world, systems } = rig;
        const traffic = world.traffic!;
        TRAFFIC.laneMetresPerCar = 1e9;
        TRAFFIC.windowAhead = 1000;
        TRAFFIC.windowBehind = 1000;

        // Closing speed = 2.0 m/s -> centred impulse = 1.3 * 2.0 / 2 = 1.3 m/s (< 2 m/s threshold).
        placeEntrantWithVelocity(world.player.phys, 120, 0, 18);
        const civId = spawnCivilianAt(world, 'legacy-centre', 123.02, 0, 16);

        let maxImp = 0;
        for (let i = 0; i < seconds(2); i++) {
          stepWorld(world, systems, DT);
          for (const c of world.contacts) {
            if (c.impulse > maxImp) maxImp = c.impulse;
          }
        }

        expect(maxImp).toBeGreaterThan(0.5);
        expect(maxImp).toBeLessThan(TRAFFIC.wreckImpulseThreshold);
        expect(traffic.pool.slots[civId].wrecked).toBe(false);
        expect(traffic.pool.slots[civId].speed).toBeGreaterThan(13);
      } finally {
        rig.free();
      }
    }

    // 2. Glancing hit (>= 2 m/s) spins civilian across the street as a wreck.
    {
      const rig = makeRig('legacy', {
        entrantCount: 1,
        traffic: { seed: 4002, capacity: 2, seedInitial: false },
      });
      try {
        const { world, systems } = rig;
        const traffic = world.traffic!;
        TRAFFIC.laneMetresPerCar = 1e9;
        TRAFFIC.windowAhead = 1000;
        TRAFFIC.windowBehind = 1000;

        placeEntrantWithVelocity(world.player.phys, 120, 0.85, 55);
        const civId = spawnCivilianAt(world, 'legacy-centre', 123.1, 0, 16);
        const startHeading = traffic.vehicles[civId].heading;

        let peakSpin = 0;
        for (let i = 0; i < seconds(1); i++) {
          stepWorld(world, systems, DT);
          peakSpin = Math.max(peakSpin, Math.abs(traffic.vehicles[civId].yawRate));
        }

        expect(traffic.pool.slots[civId].wrecked).toBe(true);
        expect(peakSpin).toBeGreaterThan(1.5);
        const headingDelta = Math.abs(
          Math.atan2(
            Math.sin(traffic.vehicles[civId].heading - startHeading),
            Math.cos(traffic.vehicles[civId].heading - startHeading),
          ),
        );
        expect(headingDelta).toBeGreaterThan(0.4);
      } finally {
        rig.free();
      }
    }

    // 3. Barrier hit at >= 2 m/s inward speed turns a non-wrecked civilian into a wreck.
    {
      const rig = makeRig('legacy', {
        entrantCount: 1,
        traffic: { seed: 4003, capacity: 2, seedInitial: false },
      });
      try {
        const { world, systems } = rig;
        const traffic = world.traffic!;
        TRAFFIC.laneMetresPerCar = 1e9;
        TRAFFIC.windowAhead = 1000;
        TRAFFIC.windowBehind = 1000;
        world.player.phys.placeAt(50, 0);

        // Place civilian near right wall heading sharply into it (25° right -> ~8 m/s inward).
        const civId = spawnCivilianAt(world, 'legacy-right', 120, 11.8, 18, -0.45);
        for (let i = 0; i < 40; i++) {
          stepWorld(world, systems, DT);
          if (traffic.pool.slots[civId].wrecked) break;
        }
        expect(traffic.pool.slots[civId].wrecked).toBe(true);
      } finally {
        rig.free();
      }
    }
  });

  it('damps a wreck, zeroes and sleeps after 0.5 s below thresholds, and wakes on re-hit', () => {
    const rig = makeRig('legacy', {
      entrantCount: 1,
      walls: false,
      traffic: { seed: 5001, capacity: 2, seedInitial: false },
    });
    try {
      const { world, systems } = rig;
      const traffic = world.traffic!;
      TRAFFIC.laneMetresPerCar = 1e9;
      TRAFFIC.windowAhead = 1000;
      TRAFFIC.windowBehind = 1000;

      // Park player out of the way after causing a glancing hit.
      placeEntrantWithVelocity(world.player.phys, 120, 0.75, 45);
      const civId = spawnCivilianAt(world, 'legacy-centre', 123.1, 0, 14);
      const civPhys = traffic.vehicles[civId];
      const civSlot = traffic.pool.slots[civId];

      // Step until impact starts the wreck, then move player out of the way.
      for (let i = 0; i < 15; i++) {
        stepWorld(world, systems, DT);
        if (civSlot.wrecked) break;
      }
      expect(civSlot.wrecked).toBe(true);
      world.player.phys.placeAt(60, 0);

      // Verify exact damping rates over one free step while awake and well above thresholds.
      const spdBefore = civPhys.speed;
      const yawBefore = Math.abs(civPhys.yawRate);
      expect(spdBefore).toBeGreaterThan(5);
      expect(yawBefore).toBeGreaterThan(1);
      stepWorld(world, systems, DT);
      expect(civPhys.speed / spdBefore).toBeCloseTo(Math.exp(-TRAFFIC.wreckLinearDrag * DT), 5);
      expect(Math.abs(civPhys.yawRate) / yawBefore).toBeCloseTo(Math.exp(-TRAFFIC.wreckAngularDamping * DT), 5);

      // Step until sleep; record when both speeds first dropped below thresholds.
      let belowStartTick = -1;
      let sleptTick = -1;
      for (let tick = 0; tick < seconds(8); tick++) {
        stepWorld(world, systems, DT);
        const below =
          civPhys.speed < TRAFFIC.wreckSleepLinearSpeed &&
          Math.abs(civPhys.yawRate) < TRAFFIC.wreckSleepAngularSpeed;
        if (below && belowStartTick < 0) belowStartTick = tick;
        if (civSlot.wreckSleeping) {
          sleptTick = tick;
          break;
        }
      }

      expect(belowStartTick).toBeGreaterThan(0);
      expect(sleptTick).toBeGreaterThan(belowStartTick);
      const settleSeconds = (sleptTick - belowStartTick + 1) * DT;
      expect(settleSeconds).toBeCloseTo(TRAFFIC.wreckSleepDelay, 1);
      expect(civPhys.body.isSleeping()).toBe(true);
      expect(civPhys.speed).toBe(0);
      expect(civPhys.yawRate).toBe(0);

      // Verify it stays asleep while untouched.
      const sleptX = civPhys.x;
      const sleptZ = civPhys.z;
      for (let i = 0; i < 30; i++) stepWorld(world, systems, DT);
      expect(civPhys.body.isSleeping()).toBe(true);
      expect(civPhys.x).toBe(sleptX);
      expect(civPhys.z).toBe(sleptZ);

      // Re-hit the sleeping wreck with the player -> wakes immediately, moves, then sleeps again.
      const hitS = world.track.wrapS(civPhys.proj.s - 3.2);
      placeEntrantWithVelocity(world.player.phys, hitS, civPhys.proj.lateral + 0.5, 30);
      let woke = false;
      for (let i = 0; i < 20; i++) {
        stepWorld(world, systems, DT);
        if (!civPhys.body.isSleeping() && civPhys.speed > 5) {
          woke = true;
          break;
        }
      }
      expect(woke).toBe(true);
      expect(civSlot.wreckSleeping).toBe(false);
      expect(civSlot.wreckSleepTimer).toBe(0);
      expect(Math.hypot(civPhys.x - sleptX, civPhys.z - sleptZ)).toBeGreaterThan(0.05);

      // Move player away again and confirm the re-woken wreck returns to sleep.
      world.player.phys.placeAt(60, 0);
      for (let i = 0; i < seconds(6); i++) {
        stepWorld(world, systems, DT);
        if (civSlot.wreckSleeping) break;
      }
      expect(civSlot.wreckSleeping).toBe(true);
      expect(civPhys.body.isSleeping()).toBe(true);
    } finally {
      rig.free();
    }
  });

  it('processes a three-car pile-up in stable logical participant order and wrecks chained civilians', () => {
    const rig = makeRig('legacy', {
      entrantCount: 1,
      walls: false,
      traffic: { seed: 6001, capacity: 4, seedInitial: false },
    });
    try {
      const { world, bus, systems } = rig;
      const traffic = world.traffic!;
      TRAFFIC.laneMetresPerCar = 1e9;
      TRAFFIC.windowAhead = 1000;
      TRAFFIC.windowBehind = 1000;

      // Player at 60 m/s hits civ 0 (123.1 m, 15 m/s), which is driven directly into civ 1 (126.3 m, 15 m/s)
      // and adjacent civ 2 (126.4 m, lateral -1.5 m, 15 m/s).
      placeEntrantWithVelocity(world.player.phys, 120, 0.35, 60);
      const c0 = spawnCivilianAt(world, 'legacy-centre', 123.1, 0, 15);
      const c1 = spawnCivilianAt(world, 'legacy-centre', 126.3, 0, 15);
      const c2 = spawnCivilianAt(world, 'legacy-left', 126.4, -1.6, 15);

      const perTickLog: Array<Array<{ idA: number; idB: number; impulse: number }>> = [];
      let tickHits: Array<{ idA: number; idB: number; impulse: number }> = [];
      bus.on('carHit', (e) => {
        tickHits.push({
          idA: participantLogicalId(world, e.a),
          idB: participantLogicalId(world, e.b),
          impulse: e.impulse,
        });
      });

      for (let i = 0; i < 60; i++) {
        tickHits = [];
        stepWorld(world, systems, DT);
        if (tickHits.length > 0) {
          perTickLog.push(tickHits);
          // Assert strictly ascending logical pair order (idA < idB, lexicographic by (idA, idB)).
          for (let k = 0; k < tickHits.length; k++) {
            expect(tickHits[k].idA).toBeLessThan(tickHits[k].idB);
            if (k > 0) {
              const prev = tickHits[k - 1];
              const cur = tickHits[k];
              expect(prev.idA < cur.idA || (prev.idA === cur.idA && prev.idB < cur.idB)).toBe(true);
            }
          }
        }
      }

      const flatPairs = perTickLog.flat().map((h) => `${h.idA}-${h.idB}`);
      // Player (0) hit civ 0 (1), and civ 0 (1) hit civ 1 (2).
      expect(flatPairs).toContain(`0-${1 + c0}`);
      expect(flatPairs).toContain(`${1 + c0}-${1 + c1}`);
      expect(traffic.pool.slots[c0].wrecked).toBe(true);
      expect(traffic.pool.slots[c1].wrecked).toBe(true);
      // Confirm deterministic logical ordering across a second identical run.
      const rig2 = makeRig('legacy', {
        entrantCount: 1,
        walls: false,
        traffic: { seed: 6001, capacity: 4, seedInitial: false },
      });
      try {
        placeEntrantWithVelocity(rig2.world.player.phys, 120, 0.35, 60);
        spawnCivilianAt(rig2.world, 'legacy-centre', 123.1, 0, 15);
        spawnCivilianAt(rig2.world, 'legacy-centre', 126.3, 0, 15);
        spawnCivilianAt(rig2.world, 'legacy-left', 126.4, -1.6, 15);
        const perTickLog2: typeof perTickLog = [];
        let tickHits2: typeof tickHits = [];
        rig2.bus.on('carHit', (e) => {
          tickHits2.push({
            idA: participantLogicalId(rig2.world, e.a),
            idB: participantLogicalId(rig2.world, e.b),
            impulse: e.impulse,
          });
        });
        for (let i = 0; i < 60; i++) {
          tickHits2 = [];
          stepWorld(rig2.world, rig2.systems, DT);
          if (tickHits2.length > 0) perTickLog2.push(tickHits2);
        }
        expect(perTickLog2).toEqual(perTickLog);
        expect(rig2.world.traffic!.pool.slots[c2].u).toBe(traffic.pool.slots[c2].u);
      } finally {
        rig2.free();
      }
    } finally {
      rig.free();
    }
  });

  it('keeps a sleeping wreck active while in view, and retires it only after passing, hidden and clear', () => {
    const rig = makeRig('legacy', {
      entrantCount: 1,
      traffic: { seed: 7001, capacity: 2, seedInitial: false },
    });
    try {
      const { track, world, playerInput, systems } = rig;
      const traffic = world.traffic!;
      TRAFFIC.laneMetresPerCar = 1e9;

      const leftLat = laneCentreAt(track, 160, 'legacy-left');
      const rightLat = laneCentreAt(track, 160, 'legacy-right');

      // Player parked at s = 120 looking directly at a sleeping wreck 40 m ahead in left lane.
      world.player.phys.placeAt(120, rightLat);
      const wreckId = spawnCivilianAt(world, 'legacy-left', 160, leftLat, 0);
      const slot = traffic.pool.slots[wreckId];
      const phys = traffic.vehicles[wreckId];
      slot.wrecked = true;
      slot.wreckSleepTimer = TRAFFIC.wreckSleepDelay;
      phys.sleepWreck();
      slot.wreckSleeping = true;

      // Stay in view for 3 seconds: must NOT retire even though sleeping.
      for (let i = 0; i < seconds(3); i++) {
        stepWorld(world, systems, DT);
        expect(slot.active).toBe(true);
        expect(slot.wrecked).toBe(true);
        expect(slot.wreckSleeping).toBe(true);
      }

      // Now drive player past the sleeping wreck in the right lane.
      playerInput.throttle = 1;
      let retired = false;
      for (let tick = 0; tick < seconds(12); tick++) {
        const sec = createSection();
        track.sampleAt(track.wrapS(world.player.phys.s + 18), sec);
        const lane = findLaneInSection(sec, 'legacy-right', 1)!;
        const tx = sec.position.x + sec.right.x * lane.centre;
        const tz = sec.position.z + sec.right.z * lane.centre;
        const dx = tx - world.player.phys.x;
        const dz = tz - world.player.phys.z;
        const fx = Math.sin(world.player.phys.heading);
        const fz = Math.cos(world.player.phys.heading);
        playerInput.steer = Math.max(-1, Math.min(1, Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz) * 2.5));

        const pRef = {
          x: world.player.phys.x,
          y: world.player.phys.y,
          z: world.player.phys.z,
          heading: world.player.phys.heading,
          u: track.wrapS(world.player.phys.s),
          speed: world.player.phys.fwdSpeed,
        };
        const dsBefore = wrapDelta(pRef.u, slot.u, track.length);
        const visBefore = isPointVisible(pRef, slot.x, slot.y, slot.z);

        stepWorld(world, systems, DT);
        if (!slot.active) {
          // Must have been outside the rear window AND hidden when retired.
          expect(dsBefore < -TRAFFIC.windowBehind || dsBefore > TRAFFIC.windowAhead).toBe(true);
          expect(visBefore).toBe(false);
          expect(phys.body.isEnabled()).toBe(false);
          retired = true;
          break;
        }
      }
      expect(retired).toBe(true);
    } finally {
      rig.free();
    }
  });

  it('emits role-tagged carHit for traffic, preserves entrant carHit, and drives camera shake and rumble', () => {
    const rig = makeRig('legacy', {
      entrantCount: 2,
      walls: false,
      traffic: { seed: 8001, capacity: 2, seedInitial: false },
    });
    try {
      const { world, bus, systems } = rig;
      TRAFFIC.laneMetresPerCar = 1e9;
      TRAFFIC.windowAhead = 1000;
      TRAFFIC.windowBehind = 1000;

      // Wire cameraSystem and rumbleSystem with FX off to prove crash feedback stays active.
      FX.enabled = false;
      const { chase } = cameraSystem(world as unknown as World<Car>, bus, new THREE.PerspectiveCamera());
      const rumbleCalls: Array<{ type: string; params: unknown }> = [];
      rumbleSystem(world, bus, () => ({
        playEffect: (type, params) => {
          rumbleCalls.push({ type, params });
        },
      }));

      const hits: GameEvents['carHit'][] = [];
      bus.on('carHit', (e) => hits.push(e));

      // 1. Rival-vs-traffic hit: emits role-tagged carHit, does NOT shake/rumble the player.
      const rival = world.cars.find((c) => c.role === 'rival')!;
      (rival as { driver: AIDriver | null }).driver = null;
      world.player.phys.placeAt(50, -5);
      placeEntrantWithVelocity(rival.phys, 120, 0, 50);
      const civ0 = spawnCivilianAt(world, 'legacy-centre', 123.1, 0, 15);
      for (let i = 0; i < 15; i++) {
        stepWorld(world, systems, DT);
        if (hits.length > 0) break;
      }
      expect(hits.length).toBeGreaterThanOrEqual(1);
      expect(hits[0].a).toBe(rival);
      expect(hits[0].a.role).toBe('rival');
      expect(hits[0].b.role).toBe('traffic');
      if (hits[0].b.role === 'traffic') {
        expect(hits[0].b.slotId).toBe(civ0);
        expect(hits[0].b.generation).toBe(1);
      }
      expect((chase as unknown as { shake: number }).shake).toBe(0);
      expect(rumbleCalls).toHaveLength(0);

      // 2. Player-vs-traffic hit: emits carHit and triggers BOTH camera shake and rumble.
      hits.length = 0;
      rival.phys.placeAt(40, -5);
      placeEntrantWithVelocity(world.player.phys, 200, 0, 50);
      const civ1 = spawnCivilianAt(world, 'legacy-centre', 203.1, 0, 15);
      for (let i = 0; i < 15; i++) {
        stepWorld(world, systems, DT);
        if (hits.length > 0) break;
      }
      expect(hits.length).toBeGreaterThanOrEqual(1);
      expect(hits[0].a).toBe(world.player);
      expect(hits[0].a.role).toBe('player');
      expect(hits[0].b.role).toBe('traffic');
      if (hits[0].b.role === 'traffic') {
        expect(hits[0].b.slotId).toBe(civ1);
        expect(hits[0].b.generation).toBe(1);
      }
      expect((chase as unknown as { shake: number }).shake).toBeGreaterThan(0.5);
      expect(rumbleCalls.length).toBeGreaterThanOrEqual(1);

      // 3. Entrant-vs-entrant hit: exact CarEntity endpoints, unchanged from T1/main.
      hits.length = 0;
      placeEntrantWithVelocity(world.player.phys, 300, 0, 45);
      placeEntrantWithVelocity(rival.phys, 303.1, 0, 15);
      for (let i = 0; i < 15; i++) {
        stepWorld(world, systems, DT);
        if (hits.length > 0) break;
      }
      expect(hits.length).toBeGreaterThanOrEqual(1);
      // Logical ID order puts rival (index 0) before player (index 1).
      expect(hits[0].a).toBe(rival);
      expect(hits[0].b).toBe(world.player);
      expect(hits[0].a.role).toBe('rival');
      expect(hits[0].b.role).toBe('player');
    } finally {
      rig.free();
    }
  });

  it('matches traffic-off bit-for-bit every tick when traffic is present but distant', () => {
    const runFixedTrace = (routeKind: 'legacy' | 'test', withDistantTraffic: boolean) => {
      const rig = makeRig(routeKind, {
        entrantCount: 2,
        allAI: false,
        withTraffic: withDistantTraffic,
        traffic: withDistantTraffic ? { seed: 9001, capacity: 6, seedInitial: false } : undefined,
      });
      try {
        const { track, world, bus, playerInput, systems } = rig;
        if (withDistantTraffic) {
          TRAFFIC.laneMetresPerCar = 1e9;
          // Keep distant civilians alive well away from the entrants (600–700 m away).
          TRAFFIC.windowAhead = 1000;
          TRAFFIC.windowBehind = 1000;
          const lane0 = world.traffic!.laneIds[0];
          const lane1 = world.traffic!.laneIds[1] ?? lane0;
          world.traffic!.activateAtLane(lane0, track.wrapS(world.player.phys.s + 620), 18, 18);
          world.traffic!.activateAtLane(lane1, track.wrapS(world.player.phys.s + 660), 16, 16);
        }

        // Put rival right ahead of player so entrant-entrant contact + wall/drift events occur too.
        const rival = world.cars.find((c) => c.role === 'rival')!;
        (rival as { driver: AIDriver | null }).driver = null;
        placeEntrantWithVelocity(world.player.phys, 100, 0, 55);
        placeEntrantWithVelocity(rival.phys, 106, 0, 20);

        const events: Array<{ type: string; time: number; impulse?: number; roleA?: string; roleB?: string }> = [];
        bus.on('carHit', (e) =>
          events.push({ type: 'carHit', time: world.time, impulse: e.impulse, roleA: e.a.role, roleB: e.b.role }),
        );
        bus.on('wallHit', (e) => events.push({ type: 'wallHit', time: world.time, impulse: e.impact }));
        bus.on('nearMiss', (e) => events.push({ type: `nearMiss:${e.kind}`, time: world.time }));
        bus.on('driftStart', () => events.push({ type: 'driftStart', time: world.time }));
        bus.on('driftEnd', () => events.push({ type: 'driftEnd', time: world.time }));

        const trace: Array<Record<string, unknown>> = [];
        for (let i = 0; i < seconds(3); i++) {
          const t = i * DT;
          playerInput.throttle = 1;
          playerInput.steer = t > 0.5 && t < 1.5 ? 0.65 : t >= 1.5 && t < 2.2 ? -0.5 : 0;
          playerInput.handbrake = t > 0.7 && t < 1.1;
          stepWorld(world, systems, DT);

          const snap: Record<string, unknown> = {
            contacts: world.contacts.map((c) => ({
              a: world.physList.indexOf(c.a),
              b: world.physList.indexOf(c.b),
              impulse: c.impulse,
            })),
            entrants: world.cars.map((car) =>
              Object.fromEntries(CAR_FIELDS.map((f) => [f, car.phys[f]])),
            ),
          };
          trace.push(snap);
        }
        return { trace, events };
      } finally {
        rig.free();
      }
    };

    for (const routeKind of ['legacy', 'test'] as const) {
      const off = runFixedTrace(routeKind, false);
      const distant = runFixedTrace(routeKind, true);
      expect(distant.events).toEqual(off.events);
      expect(distant.trace).toEqual(off.trace);
    }
  });

  it('reproduces a fresh multi-car pile-up tick-for-tick after a mid-pile-up non-reroll restart', () => {
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(4242));
    const rig = makeRig('legacy', {
      entrantCount: AI.count + 1,
      allAI: false,
      traffic: { seed: 202605, capacity: 23 },
    });
    try {
      const { world, bus, playerInput, systems } = rig;
      const traffic = world.traffic!;
      playerInput.throttle = 1;

      const hitLog: Array<{ step: number; idA: number; idB: number; impulse: number }> = [];
      let curStep = 0;
      bus.on('carHit', (e) => {
        hitLog.push({
          step: curStep,
          idA: participantLogicalId(world, e.a),
          idB: participantLogicalId(world, e.b),
          impulse: e.impulse,
        });
      });

      const snapshot = () => ({
        time: world.time,
        tick: traffic.spawner.currentTick,
        seed: traffic.spawner.seed,
        activeCount: traffic.pool.activeCount,
        entrants: world.cars.map((c) => ({
          x: c.phys.x,
          z: c.phys.z,
          heading: c.phys.heading,
          vx: c.phys.vx,
          vz: c.phys.vz,
          yawRate: c.phys.yawRate,
        })),
        slots: traffic.pool.slots.map((s, idx) => ({
          active: s.active,
          gen: s.generation,
          u: s.u,
          x: s.x,
          z: s.z,
          h: s.heading,
          spd: s.speed,
          wrecked: s.wrecked,
          sleeping: s.wreckSleeping,
          sleepTimer: s.wreckSleepTimer,
          wreckTime: s.wreckTime,
          yawRate: traffic.vehicles[idx].yawRate,
        })),
      });

      // Spawn an intentional cluster directly in the manual player's launch path so a real
      // multi-car pile-up occurs while the 5 AI rivals react around it.
      const setupPileupCluster = () => {
        const pLat = world.player.phys.proj.lateral;
        spawnCivilianAt(world, 'legacy-left', 142, pLat - 2.3, 4);
        spawnCivilianAt(world, 'legacy-centre', 138, pLat + 0.3, 4);
        spawnCivilianAt(world, 'legacy-right', 145, pLat + 2.4, 4);
      };

      setupPileupCluster();
      const freshTrace: ReturnType<typeof snapshot>[] = [snapshot()];
      for (curStep = 0; curStep < seconds(6); curStep++) {
        stepWorld(world, systems, DT);
        if (curStep % 12 === 0 || curStep === seconds(6) - 1) {
          freshTrace.push(snapshot());
        }
      }
      const freshHits = hitLog.slice();
      // Confirm an actual multi-car pile-up happened (wrecks + traffic carHit events).
      expect(freshHits.length).toBeGreaterThanOrEqual(2);
      expect(traffic.pool.slots.some((s) => s.active && s.wrecked)).toBe(true);

      // Step further into the middle of active spinning/sleeping wrecks before restarting.
      for (let i = 0; i < seconds(2); i++) {
        stepWorld(world, systems, DT);
      }

      // Non-reroll restart mid-pile-up + same cluster setup reproduces the fresh run bit-for-bit.
      hitLog.length = 0;
      restartRace(world, { reroll: false });
      setupPileupCluster();
      expect(snapshot()).toEqual(freshTrace[0]);

      let idx = 1;
      for (curStep = 0; curStep < seconds(6); curStep++) {
        stepWorld(world, systems, DT);
        if (curStep % 12 === 0 || curStep === seconds(6) - 1) {
          expect(snapshot()).toEqual(freshTrace[idx++]);
        }
      }
      expect(hitLog).toEqual(freshHits);
    } finally {
      rig.free();
    }
  });
});
