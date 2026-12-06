import { CarPhysics } from '../car/CarPhysics';
import { CAR_HALF_LENGTH, CAR_HALF_WIDTH } from '../car/carBody';
import type { World } from '../game/world';
import type { DriveInput } from '../input/Keyboard';
import type { PairImpulse } from '../physics/PhysicsWorld';
import type { RAPIER } from '../physics/rapier';
import { NetworkRoute } from '../track/NetworkRoute';
import { createSection, type RaceRoute, type Section } from '../track/route';
import { accelToPedals, createPedalOutput, idmAcceleration, type PedalOutput } from './idm';
import {
  computeBendSpeedLimit,
  computeLookAhead,
  computePursuitSteer,
  computePursuitTarget,
  createPursuitTarget,
  findLaneInSection,
  findPersistentForwardLanes,
  sampleLanePoint,
  type LaneCursor,
  type PursuitTarget,
} from './laneFollow';
import { createLeaderLookup, TrafficPool, type LeaderLookup } from './pool';
import {
  TrafficSpawner,
  type ExternalVehicle,
  type PlayerReference,
  type SpawnResetOptions,
} from './spawn';
import { TRAFFIC } from './trafficConfig';
import { VehicleLookup } from './vehicleLookup';

export interface TrafficRuntimeOptions {
  /** Initial u32 traffic seed (defaults to `TRAFFIC.defaultSeed`). */
  seed?: number;
  /** Explicit pool capacity (defaults to `Math.max(0, Math.floor(TRAFFIC.maxActive))`). */
  capacity?: number;
  /** Seed initial population immediately before step 0 (default true). */
  seedInitial?: boolean;
}

/**
 * Node-safe Phase 4 T1 traffic runtime attached to a flat-route `World` when traffic is enabled.
 * Owns the preallocated pool, spawner, disabled-at-setup civilian `CarPhysics` bodies, shared
 * `VehicleLookup` (0012 §4) and reusable scratch buffers so the fixed-step hot path allocates
 * nothing after setup.
 */
export class TrafficRuntime {
  readonly route: RaceRoute;
  readonly edgeId: string;
  readonly laneIds: readonly string[];

  pool!: TrafficPool;
  spawner!: TrafficSpawner;
  vehicles!: CarPhysics[];
  lookup!: VehicleLookup;

  private _capacity = 0;
  private readonly explicitCapacity: number | undefined;
  private readonly seedOnStart: boolean;

  // Reusable per-step buffers (allocated once at setup or only if cap changes on restart).
  private readonly playerRef: PlayerReference = { x: 0, y: 0, z: 0, heading: 0, u: 0, speed: 0 };
  private readonly externalVehicles: ExternalVehicle[];
  private readonly civInput: DriveInput = { throttle: 0, brake: 0, steer: 0, nitro: false, handbrake: false };
  private readonly pursuitTarget: PursuitTarget = createPursuitTarget();
  private readonly sectionScratch: Section = createSection();
  private readonly leaderLookup: LeaderLookup = createLeaderLookup();
  private readonly pedalOut: PedalOutput = createPedalOutput();
  private readonly laneCursor: LaneCursor = { edgeId: '', laneId: '', direction: 1, u: 0 };
  private readonly pairImpulse: PairImpulse = { impulse: 0, nx: 0, ny: 0, nz: 0 };

  private slotActivePrev!: Uint8Array;
  private slotGenPrev!: Int32Array;
  private slotInContact!: Uint8Array;
  private dvx!: Float64Array;
  private dvy!: Float64Array;
  private dvz!: Float64Array;
  private hitFlag!: Uint8Array;
  private pairIndices!: Int32Array;
  private pairCount = 0;
  private currentPairI = 0;

  // Preallocated Rapier pair callback (avoids per-step closure allocations).
  private readonly collectPair = (other: RAPIER.Collider) => {
    const rec = this.lookup.getByColliderHandle(other.handle);
    if (!rec || !rec.active || rec.id <= this.currentPairI) return;
    if (this.pairCount < this.pairIndices.length) {
      this.pairIndices[this.pairCount++] = rec.id;
    }
  };

  constructor(world: World, opts: TrafficRuntimeOptions = {}) {
    if (world.track instanceof NetworkRoute) {
      throw new Error('TrafficRuntime T1 supports flat routes only (decks are T5)');
    }
    this.route = world.track;
    this.edgeId = this.route.edges[0]?.id ?? '';
    this.laneIds = findPersistentForwardLanes(this.route, this.edgeId);
    this.explicitCapacity = opts.capacity;
    this.seedOnStart = opts.seedInitial ?? true;

    this.externalVehicles = new Array(world.cars.length);
    for (let k = 0; k < world.cars.length; k++) {
      this.externalVehicles[k] = {
        x: 0,
        y: 0,
        z: 0,
        heading: 0,
        u: 0,
        lateral: 0,
        speed: 0,
        halfLength: CAR_HALF_LENGTH,
        halfWidth: CAR_HALF_WIDTH,
      };
    }

    const cap = this.resolveCapacity();
    this.allocatePoolAndBodies(world, cap, opts.seed);
    if (this.seedOnStart) {
      this.seedInitial(world);
    } else {
      this.syncEntrants(world);
      this.rebuildOccupancy(world);
    }
  }

  get capacity(): number {
    return this._capacity;
  }

  /** True if traffic slot `slotId` had any vehicle or wall contact on the most recent physics step. */
  isSlotInContact(slotId: number): boolean {
    return slotId >= 0 && slotId < this._capacity && this.slotInContact[slotId] !== 0;
  }

  private resolveCapacity(): number {
    const raw = this.explicitCapacity !== undefined ? this.explicitCapacity : TRAFFIC.maxActive;
    return Math.max(0, Math.floor(raw));
  }

  private allocatePoolAndBodies(world: World, capacity: number, seed?: number): void {
    this._capacity = capacity;
    const maxExternal = Math.max(16, world.cars.length * Math.max(1, this.laneIds.length));
    this.pool = new TrafficPool(capacity, this.laneIds, maxExternal);
    this.spawner = new TrafficSpawner(this.route, this.pool, {
      seed,
      edgeId: this.edgeId,
      eligibleLanes: this.laneIds,
    });

    // Allocate disabled dynamic civilian bodies in ascending slot order AFTER the six grid bodies (0012 §3).
    this.vehicles = new Array(capacity);
    for (let s = 0; s < capacity; s++) {
      this.vehicles[s] = new CarPhysics(world.track, world.physics, { enabled: false, lockYaw: false });
    }
    this.lookup = new VehicleLookup(world.cars, this.vehicles);

    const total = world.cars.length + capacity;
    this.slotActivePrev = new Uint8Array(capacity);
    this.slotGenPrev = new Int32Array(capacity);
    this.slotInContact = new Uint8Array(capacity);
    this.dvx = new Float64Array(total);
    this.dvy = new Float64Array(total);
    this.dvz = new Float64Array(total);
    this.hitFlag = new Uint8Array(total);
    this.pairIndices = new Int32Array(Math.max(1, total));
  }

  /** Copies current start-of-step entrant states into preallocated `playerRef` and `externalVehicles`. */
  private syncEntrants(world: World): void {
    const route = this.route;
    const cars = world.cars;
    for (let k = 0; k < cars.length; k++) {
      const p = cars[k].phys;
      const ext = this.externalVehicles[k];
      ext.x = p.x;
      ext.y = p.y;
      ext.z = p.z;
      ext.heading = p.heading;
      ext.u = route.wrapS(p.proj.s);
      ext.lateral = p.proj.lateral;
      ext.speed = p.vx * p.proj.tx + p.vz * p.proj.tz;
    }
    const pp = world.player.phys;
    this.playerRef.x = pp.x;
    this.playerRef.y = pp.y;
    this.playerRef.z = pp.z;
    this.playerRef.heading = pp.heading;
    this.playerRef.u = route.wrapS(pp.proj.s);
    this.playerRef.speed = pp.vx * pp.proj.tx + pp.vz * pp.proj.tz;
  }

  /** Synchronises Rapier bodies and `VehicleLookup` for any slot activated or retired by `spawner`. */
  private syncSlotLifecycles(): void {
    const cap = this._capacity;
    const slots = this.pool.slots;
    for (let s = 0; s < cap; s++) {
      const slot = slots[s];
      const wasActive = this.slotActivePrev[s] !== 0;
      const prevGen = this.slotGenPrev[s];

      if (slot.active && (!wasActive || slot.generation !== prevGen)) {
        const phys = this.vehicles[s];
        phys.activateAt(slot.x, slot.y, slot.z, slot.heading, slot.speed);
        slot.u = this.route.wrapS(phys.proj.s);
        this.slotInContact[s] = 0;
        const rec = this.lookup.getTrafficSlot(s);
        if (rec) {
          rec.active = true;
          rec.generation = slot.generation;
        }
      } else if (!slot.active && wasActive) {
        this.vehicles[s].deactivate();
        this.slotInContact[s] = 0;
        const rec = this.lookup.getTrafficSlot(s);
        if (rec) {
          rec.active = false;
        }
      }

      this.slotActivePrev[s] = slot.active ? 1 : 0;
      this.slotGenPrev[s] = slot.generation;
    }
  }

  /**
   * Rebuilds and sorts start-of-step lane occupancy for all active civilians and every racer whose
   * lateral footprint overlaps a persistent forward lane. Zero allocations.
   */
  rebuildOccupancy(world: World): void {
    const pool = this.pool;
    const route = this.route;
    const length = route.length;
    const laneCount = pool.laneCount;
    const laneIds = pool.laneIds;
    const civHalfLen = TRAFFIC.vehicleLength * 0.5;
    const latOverlap = TRAFFIC.vehicleHalfWidth + CAR_HALF_WIDTH + TRAFFIC.laneOverlapMargin;

    pool.beginOccupancy();

    // 1. Active civilians: always recorded in their own lane, plus any adjacent lane they physically overlap.
    for (let s = 0; s < this._capacity; s++) {
      const slot = pool.slots[s];
      if (!slot.active) continue;
      const ownLane = slot.laneIndex;
      if (ownLane >= 0 && ownLane < laneCount) {
        pool.recordOccupant(ownLane, slot.id, slot.u, slot.speed, slot.direction, length, true, civHalfLen);
      }
      const lat = this.vehicles[s].proj.lateral;
      route.sampleAt(slot.u, this.sectionScratch);
      for (let l = 0; l < laneCount; l++) {
        if (l === ownLane) continue;
        const lane = findLaneInSection(this.sectionScratch, laneIds[l]);
        if (lane && Math.abs(lat - lane.centre) < latOverlap) {
          pool.recordOccupant(l, slot.id, slot.u, slot.speed, slot.direction, length, true, civHalfLen);
        }
      }
    }

    // 2. External entrants (player + rivals): use negative IDs `-(k + 2)` so `-1` stays reserved.
    const extCount = world.cars.length;
    for (let k = 0; k < extCount; k++) {
      const ext = this.externalVehicles[k];
      route.sampleAt(ext.u, this.sectionScratch);
      for (let l = 0; l < laneCount; l++) {
        const lane = findLaneInSection(this.sectionScratch, laneIds[l]);
        if (lane && Math.abs(ext.lateral - lane.centre) < latOverlap) {
          pool.recordOccupant(l, -(k + 2), ext.u, ext.speed, 1, length, true, CAR_HALF_LENGTH);
        }
      }
    }

    pool.sortOccupancy();
  }

  /** Seeds the initial traffic population before frame 0 and activates the spawned bodies. */
  seedInitial(world: World): number {
    this.syncEntrants(world);
    const spawned = this.spawner.seedInitial(this.playerRef, this.externalVehicles);
    this.syncSlotLifecycles();
    this.rebuildOccupancy(world);
    return spawned;
  }

  /**
   * Explicitly activates a civilian on `laneId` at distance `u` and speed `speed` (mainly for
   * targeted deterministic tests). Returns the slot ID, or `-1` if the lane/pool cannot activate.
   */
  activateAtLane(laneId: string, u: number, speed: number, cruiseSpeed = speed): number {
    const laneIdx = this.pool.laneIndexOf(laneId);
    if (laneIdx < 0) return -1;
    const target = sampleLanePoint(
      this.route,
      this.edgeId,
      laneId,
      1,
      u,
      this.pursuitTarget,
      this.sectionScratch,
    );
    if (!target.found) return -1;
    const heading = Math.atan2(target.tx, target.tz);
    const slot = this.pool.activate(
      this.edgeId,
      laneId,
      1,
      target.u,
      target.x,
      target.y,
      target.z,
      heading,
      speed,
      cruiseSpeed,
      laneIdx,
    );
    if (!slot) return -1;
    this.syncSlotLifecycles();
    return slot.id;
  }

  /**
   * Fixed step 0 (before driving): updates start-of-step entrant snapshots, runs spawn/recycle
   * window checks, synchronizes Rapier body activation/deactivation, and rebuilds lane occupancy.
   */
  stepTraffic(world: World): void {
    this.syncEntrants(world);
    this.spawner.step(this.playerRef, this.externalVehicles, this.slotInContact);
    this.syncSlotLifecycles();
    this.rebuildOccupancy(world);
  }

  /**
   * Fixed step 1 (called from `drivingSystem` after entrants): drives every active civilian in
   * ascending slot order using `laneFollow` + `idm` → shared `DriveInput` → `CarPhysics.drive`.
   * Reads start-of-step positions and occupancy. Zero allocations.
   */
  driveCivilians(dt: number): void {
    const route = this.route;
    const length = route.length;
    const pool = this.pool;
    const cap = this._capacity;
    const halfLen = TRAFFIC.vehicleLength * 0.5;
    const cursor = this.laneCursor;
    const target = this.pursuitTarget;
    const section = this.sectionScratch;
    const leader = this.leaderLookup;
    const pedals = this.pedalOut;
    const inp = this.civInput;
    inp.nitro = false;
    inp.handbrake = false;

    for (let s = 0; s < cap; s++) {
      const slot = pool.slots[s];
      if (!slot.active) continue;
      const phys = this.vehicles[s];

      pool.findNearestLeader(
        slot.laneIndex,
        slot.u,
        slot.direction,
        length,
        slot.id,
        leader,
        true,
        halfLen,
      );

      const bendLimit = computeBendSpeedLimit(route, slot.edgeId, slot.u, slot.direction, slot.speed);
      const vTarget = slot.cruiseSpeed < bendLimit ? slot.cruiseSpeed : bendLimit;
      const reqAccel = idmAcceleration(
        slot.speed,
        vTarget,
        leader.found ? leader.bumperGap : undefined,
        leader.found ? leader.speed : undefined,
      );
      // Invert handling.ts's longitudinal model against the car's nose speed so braking never engages reverse.
      accelToPedals(reqAccel, phys.fwdSpeed, pedals, false);

      cursor.edgeId = slot.edgeId;
      cursor.laneId = slot.laneId;
      cursor.direction = slot.direction;
      cursor.u = slot.u;
      const lookAhead = computeLookAhead(slot.speed);
      computePursuitTarget(route, cursor, lookAhead, target, section);
      const steer = target.found
        ? computePursuitSteer(phys.x, phys.z, phys.heading, target.x, target.z)
        : 0;

      inp.throttle = pedals.throttle;
      inp.brake = pedals.brake;
      inp.steer = steer;
      phys.drive(inp, dt);
    }
  }

  /**
   * Fixed step 2 (called from `physicsSystem` when traffic is active): runs the single Rapier
   * `world.step(dt)` for all entrants and active civilians, collects contacts in deterministic
   * logical participant order, keeps `world.contacts` and `touching` scoped to entrant pairs in T1,
   * tracks `slotInContact` for retirement clearance, runs `afterStep`, and writes post-step poses
   * back into `TrafficPool.slots`. Zero traffic-side allocations.
   */
  stepPhysics(world: World, dt: number): void {
    const physics = world.physics;
    physics.step(dt);

    const records = this.lookup.records;
    const total = records.length;
    const entrantCount = this.lookup.entrantCount;
    const dvx = this.dvx;
    const dvy = this.dvy;
    const dvz = this.dvz;
    const hitFlag = this.hitFlag;
    const slotInContact = this.slotInContact;
    const pairIndices = this.pairIndices;
    const pairImpulse = this.pairImpulse;

    dvx.fill(0);
    dvy.fill(0);
    dvz.fill(0);
    hitFlag.fill(0);
    slotInContact.fill(0);

    for (let i = 0; i < entrantCount; i++) {
      records[i].phys.touching.clear();
    }
    world.contacts.length = 0;

    for (let i = 0; i < total; i++) {
      const recA = records[i];
      if (!recA.active) continue;
      const physA = recA.phys;

      this.pairCount = 0;
      this.currentPairI = i;
      physics.forEachPair(physA.collider, this.collectPair);

      // Insertion-sort pair partner IDs in ascending logical order (independent of Rapier callback order).
      const count = this.pairCount;
      for (let a = 1; a < count; a++) {
        const key = pairIndices[a];
        let b = a - 1;
        while (b >= 0 && pairIndices[b] > key) {
          pairIndices[b + 1] = pairIndices[b];
          b -= 1;
        }
        pairIndices[b + 1] = key;
      }

      for (let p = 0; p < count; p++) {
        const j = pairIndices[p];
        const recB = records[j];
        const physB = recB.phys;
        physics.impulseBetweenInto(physA.collider, physB.collider, pairImpulse);
        const imp = pairImpulse.impulse;
        if (imp > 0) {
          if (i < entrantCount && j < entrantCount) {
            world.contacts.push({ a: physA, b: physB, impulse: imp });
          }
          const flatPair = physA.isYLocked && physB.isYLocked;
          const len = flatPair
            ? Math.hypot(pairImpulse.nx, pairImpulse.nz)
            : Math.hypot(pairImpulse.nx, pairImpulse.ny, pairImpulse.nz);
          if (len > 0) {
            const ix = (pairImpulse.nx / len) * imp;
            const iy = flatPair ? 0 : (pairImpulse.ny / len) * imp;
            const iz = (pairImpulse.nz / len) * imp;
            dvx[i] -= ix;
            dvy[i] -= iy;
            dvz[i] -= iz;
            dvx[j] += ix;
            dvy[j] += iy;
            dvz[j] += iz;
          }
          hitFlag[i] = 1;
          hitFlag[j] = 1;
        }
        if (imp > 0 || physics.touching(physA.collider, physB.collider)) {
          if (i < entrantCount && j < entrantCount) {
            physA.touching.add(physB);
            physB.touching.add(physA);
          }
          if (recA.slotId >= 0) slotInContact[recA.slotId] = 1;
          if (recB.slotId >= 0) slotInContact[recB.slotId] = 1;
        }
      }
    }

    // Entrants read back first.
    for (let i = 0; i < entrantCount; i++) {
      records[i].phys.afterStep(dvx[i], dvz[i], dvy[i], dt);
    }

    // Active civilians read back solved yaw on impact, run wall response/projection, and sync slots.
    const route = this.route;
    const cap = this._capacity;
    for (let s = 0; s < cap; s++) {
      const slot = this.pool.slots[s];
      if (!slot.active) continue;
      const i = entrantCount + s;
      const phys = this.vehicles[s];
      if (hitFlag[i]) {
        phys.readSolvedYaw();
      }
      phys.afterStep(dvx[i], dvz[i], dvy[i], dt);
      if (phys.touchingWall) slotInContact[s] = 1;
      slot.x = phys.x;
      slot.y = phys.y;
      slot.z = phys.z;
      slot.heading = phys.heading;
      slot.u = route.wrapS(phys.proj.s);
      slot.speed = (phys.vx * phys.proj.tx + phys.vz * phys.proj.tz) * slot.direction;
    }
  }

  /**
   * Exact deterministic restart (0012 §3): called by `restartRace` AFTER `world.physics.reset()`
   * and AFTER the six entrant grid bodies have been recreated and placed.
   * Rebuilds disabled pool bodies in ascending slot order, rewinds or rerolls traffic RNGs,
   * clears contact/lifecycle state, and re-seeds the initial population before step 0.
   */
  reset(world: World, opts: SpawnResetOptions = {}): void {
    const targetCap = this.resolveCapacity();
    if (targetCap !== this._capacity) {
      // Cap changed via tuning panel before restart: allocate pool/bodies at the new cap.
      const prevSeed = this.spawner.seed;
      this.allocatePoolAndBodies(world, targetCap, opts.seed ?? prevSeed);
      if (opts.reroll) {
        this.spawner.reset({ reroll: true });
      }
    } else {
      // Same cap: rebuild disabled bodies in ascending slot order with zero extra pool allocations.
      for (let s = 0; s < this._capacity; s++) {
        this.vehicles[s].reset();
        const rec = this.lookup.getTrafficSlot(s);
        if (rec) {
          rec.active = false;
          rec.generation = 0;
        }
      }
      this.lookup.rebuildHandles();
      this.spawner.reset(opts);
      this.slotActivePrev.fill(0);
      this.slotGenPrev.fill(0);
      this.slotInContact.fill(0);
    }

    if (this.seedOnStart) {
      this.seedInitial(world);
    } else {
      this.syncEntrants(world);
      this.rebuildOccupancy(world);
    }
  }
}

/** Attaches a `TrafficRuntime` to `world` on flat routes; returns `null` on `NetworkRoute`. */
export function attachTraffic(world: World, opts?: TrafficRuntimeOptions): TrafficRuntime | null {
  if (world.track instanceof NetworkRoute) {
    world.traffic = null;
    return null;
  }
  const runtime = new TrafficRuntime(world, opts);
  world.traffic = runtime;
  return runtime;
}
