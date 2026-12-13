import { CIVILIAN_CAR } from '../car/cars';
import type { TrafficObstacle } from '../ai/AIDriver';
import { CarPhysics, type CarContact } from '../car/CarPhysics';
import { CAR_HALF_LENGTH, CAR_HALF_WIDTH } from '../car/carBody';
import { fillCarNearMiss } from '../car/nitro';
import { NITRO } from '../car/nitroConfig';
import { carsWithin, relativeSpeed } from '../car/proximity';
import type { World } from '../game/world';
import type { DriveInput } from '../input/Keyboard';
import type { PairContact } from '../physics/PhysicsWorld';
import type { RAPIER } from '../physics/rapier';
import { NetworkRoute } from '../track/NetworkRoute';
import { createSection, type Hint, type RaceRoute, type Section } from '../track/route';
import { accelToPedals, createPedalOutput, idmAcceleration, type PedalOutput } from './idm';
import {
  computeBendSpeedLimit,
  computeLookAhead,
  computePursuitSteer,
  computePursuitTarget,
  createPursuitTarget,
  findLaneInSection,
  findPersistentLanes,
  sampleLanePoint,
  type LaneCursor,
  type PursuitTarget,
} from './laneFollow';
import { NetworkLaneMap } from './networkLanes';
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
 * Node-safe Phase 4 traffic runtime attached to a `World` when traffic is enabled.
 * Flat single-edge routes (T1–T4) track edge-local `u`. On a 3D `NetworkRoute` (T5) civilians track
 * route distance `s` through `NetworkLaneMap` lane chains, keep to their own level by height, and
 * use 0011's ground probes (support always, launch only on marked crests and jumps).
 * Owns the preallocated pool, spawner, disabled-at-setup civilian `CarPhysics` bodies, shared
 * `VehicleLookup` (0012 §4) and reusable scratch buffers so the fixed-step hot path allocates
 * nothing after setup.
 */
export class TrafficRuntime {
  readonly route: RaceRoute;
  readonly edgeId: string;
  readonly laneIds: readonly string[];
  readonly hasOncoming: boolean;
  /** Route-wide lane chains and per-metre jump/crest tables on a 3D NetworkRoute (T5), else null. */
  readonly network: NetworkLaneMap | null;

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
  private readonly pairContact: PairContact = { impulse: 0, nx: 0, ny: 0, nz: 0, tauA: 0 };
  private readonly spawnHint: Hint = { occurrence: -1, edgeId: '', segment: -1 };

  private slotActivePrev!: Uint8Array;
  private slotGenPrev!: Int32Array;
  private slotInContact!: Uint8Array;
  private obstaclePool!: TrafficObstacle[];
  private _avoidanceObstacles!: TrafficObstacle[];
  private dvx!: Float64Array;
  private dvy!: Float64Array;
  private dvz!: Float64Array;
  private hitFlag!: Uint8Array;
  private racerYawKick!: Float64Array;
  private wreckStartByVehicle!: Uint8Array;
  private pairTouchingNow!: Uint8Array;
  private pairEpisodeTriggered!: Uint8Array;
  private touchingKeys!: Int32Array;
  private touchingKeyCount = 0;
  private triggeredPairs!: Int32Array;
  private triggeredCount = 0;
  private contactPool!: CarContact[];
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
    this.route = world.track;
    if (world.track instanceof NetworkRoute) {
      // T5: follow the race traversal across every edge; only forward lane chains are populated.
      this.network = new NetworkLaneMap(world.track);
      this.edgeId = world.track.occurrences[0]?.edgeId ?? '';
      this.laneIds = this.network.chainIds;
      this.hasOncoming = false;
    } else {
      this.network = null;
      this.edgeId = this.route.edges[0]?.id ?? '';
      this.laneIds = findPersistentLanes(this.route, this.edgeId);
      this.route.sampleAt(0, this.sectionScratch);
      this.hasOncoming = this.sectionScratch.lanes.some(l => l.direction === -1);
    }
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
      this.rebuildAvoidanceObstacles();
    }
  }

  get capacity(): number {
    return this._capacity;
  }

  /**
   * Reusable start-of-step list of active civilian/wreck obstacles for AI avoidance (0012 §4).
   * Populated once per fixed step in ascending slot order; zero per-step allocations.
   */
  get avoidanceObstacles(): readonly TrafficObstacle[] {
    return this._avoidanceObstacles;
  }

  /** True if traffic slot `slotId` had any vehicle or wall contact on the most recent physics step. */
  isSlotInContact(slotId: number): boolean {
    return slotId >= 0 && slotId < this._capacity && this.slotInContact[slotId] !== 0;
  }

  /**
   * True if logical participants `idA` and `idB` touched on the most recent physics step
   * (positive impulse or within `TOUCH_DIST` 5 mm, even with zero impulse).
   */
  isPairTouching(idA: number, idB: number): boolean {
    const total = this.lookup.records.length;
    if (idA < 0 || idB < 0 || idA >= total || idB >= total || idA === idB) return false;
    const i = idA < idB ? idA : idB;
    const j = idA < idB ? idB : idA;
    return this.pairTouchingNow[i * total + j] !== 0;
  }

  /** True if entrant `entrantIndex` and traffic slot `slotId` touched on the most recent step. */
  isRacerTouchingSlot(entrantIndex: number, slotId: number): boolean {
    if (entrantIndex < 0 || entrantIndex >= this.lookup.entrantCount || slotId < 0 || slotId >= this._capacity) {
      return false;
    }
    return this.pairTouchingNow[entrantIndex * this.lookup.records.length + (this.lookup.entrantCount + slotId)] !== 0;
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
      network: this.network ?? undefined,
    });

    // Allocate disabled dynamic civilian bodies in ascending slot order AFTER the six grid bodies (0012 §3).
    this.vehicles = new Array(capacity);
    for (let s = 0; s < capacity; s++) {
      this.vehicles[s] = new CarPhysics(world.track, world.physics, CIVILIAN_CAR.stats, { enabled: false, lockYaw: false });
    }
    this.configureCcd(world);
    this.lookup = new VehicleLookup(world.cars, this.vehicles);

    const total = world.cars.length + capacity;
    this.slotActivePrev = new Uint8Array(capacity);
    this.slotGenPrev = new Int32Array(capacity);
    this.slotInContact = new Uint8Array(capacity);
    this.obstaclePool = new Array<TrafficObstacle>(capacity);
    for (let s = 0; s < capacity; s++) {
      this.obstaclePool[s] = {
        phys: this.vehicles[s],
        s: 0,
        y: 0,
        lateral: 0,
        halfWidth: CAR_HALF_WIDTH,
        halfLength: CAR_HALF_LENGTH,
        speedAlong: 0,
        latVel: 0,
        wrecked: false,
      };
    }
    this._avoidanceObstacles = new Array<TrafficObstacle>(capacity);
    this._avoidanceObstacles.length = 0;
    this.dvx = new Float64Array(total);
    this.dvy = new Float64Array(total);
    this.dvz = new Float64Array(total);
    this.hitFlag = new Uint8Array(total);
    this.racerYawKick = new Float64Array(world.cars.length);
    this.wreckStartByVehicle = new Uint8Array(capacity);
    const pairTableSize = Math.max(1, total * total);
    this.pairTouchingNow = new Uint8Array(pairTableSize);
    this.pairEpisodeTriggered = new Uint8Array(pairTableSize);
    this.touchingKeys = new Int32Array(pairTableSize);
    this.touchingKeyCount = 0;
    this.triggeredPairs = new Int32Array(pairTableSize);
    this.triggeredCount = 0;
    const contactPoolCap = Math.max(64, total * 4);
    const fallbackPhys = world.player.phys;
    this.contactPool = new Array<CarContact>(contactPoolCap);
    for (let k = 0; k < contactPoolCap; k++) {
      this.contactPool[k] = { a: fallbackPhys, b: fallbackPhys, impulse: 0 };
    }
    this.pairIndices = new Int32Array(Math.max(1, total));
  }

  private configureCcd(world: World): void {
    if (!this.hasOncoming) return;
    // Cover two fastest supported participants, using their own copied stats (G2).
    // Default: 2 × 94.5 / 120 + 0.4 = 1.975 m, rounded up to the T4 2 m floor.
    let speed = 0;
    for (const car of world.cars) speed = Math.max(speed, car.phys.stats.maxSpeed * car.phys.stats.speedMult);
    for (const phys of this.vehicles) speed = Math.max(speed, phys.stats.maxSpeed * phys.stats.speedMult);
    const prediction = Math.max(2, 2 * speed / 120 + 0.4);
    for (const car of world.cars) car.phys.body.setSoftCcdPrediction(prediction);
    for (const phys of this.vehicles) phys.body.setSoftCcdPrediction(prediction);
  }

  /** Clears all episode-triggered pair flags involving logical participant `idx`. */
  private clearPairEpisodesFor(idx: number): void {
    const total = this.lookup.records.length;
    if (this.triggeredCount === 0) return;
    let write = 0;
    for (let k = 0; k < this.triggeredCount; k++) {
      const pairKey = this.triggeredPairs[k];
      const i = Math.floor(pairKey / total);
      const j = pairKey - i * total;
      if (i === idx || j === idx) {
        this.pairEpisodeTriggered[pairKey] = 0;
      } else {
        this.triggeredPairs[write++] = pairKey;
      }
    }
    this.triggeredCount = write;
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
        if (this.network) {
          // Seed the intended occurrence, edge and height so a crossing spawn starts on its own level.
          phys.activateAt(slot.x, slot.y, slot.z, slot.heading, slot.speed, this.network.writeHint(slot.u, this.spawnHint));
          phys.launchProbe = this.network.needsLaunchProbe(slot.u);
        } else {
          phys.activateAt(slot.x, slot.y, slot.z, slot.heading, slot.speed);
        }
        slot.u = this.route.wrapS(phys.proj.s);
        this.slotInContact[s] = 0;
        this.clearPairEpisodesFor(this.lookup.entrantCount + s);
        const rec = this.lookup.getTrafficSlot(s);
        if (rec) {
          rec.active = true;
          rec.generation = slot.generation;
        }
      } else if (!slot.active && wasActive) {
        this.vehicles[s].deactivate();
        this.slotInContact[s] = 0;
        this.clearPairEpisodesFor(this.lookup.entrantCount + s);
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
   * lateral footprint overlaps a persistent directed lane. Zero allocations.
   */
  rebuildOccupancy(world: World): void {
    if (this.network) {
      this.rebuildOccupancyNetwork(world, this.network);
      return;
    }
    const pool = this.pool;
    const route = this.route;
    const length = route.length;
    const laneCount = pool.laneCount;
    const laneIds = pool.laneIds;
    const civHalfLen = TRAFFIC.vehicleLength * 0.5;
    const latOverlap = TRAFFIC.vehicleHalfWidth + CAR_HALF_WIDTH + TRAFFIC.laneOverlapMargin;

    pool.beginOccupancy();

    // 1. Active civilians: cruising cars always occupy their own lane plus any adjacent overlap;
    // wrecks occupy only the lanes their actual (possibly rotated) footprint overlaps.
    for (let s = 0; s < this._capacity; s++) {
      const slot = pool.slots[s];
      if (!slot.active) continue;
      const phys = this.vehicles[s];
      const lat = phys.proj.lateral;
      route.sampleAt(slot.u, this.sectionScratch);
      if (slot.wrecked) {
        const sinRel = Math.abs(
          Math.sin(phys.heading) * -phys.proj.tz + Math.cos(phys.heading) * phys.proj.tx,
        );
        const effHalfW = CAR_HALF_WIDTH + (CAR_HALF_LENGTH - CAR_HALF_WIDTH) * sinRel;
        const wreckLatOverlap = TRAFFIC.vehicleHalfWidth + effHalfW + TRAFFIC.laneOverlapMargin;
        for (let l = 0; l < laneCount; l++) {
          const lane = findLaneInSection(this.sectionScratch, laneIds[l]);
          if (lane && Math.abs(lat - lane.centre) < wreckLatOverlap) {
            pool.recordOccupant(l, slot.id, slot.u, slot.speed, slot.direction, length, true, civHalfLen);
          }
        }
      } else {
        const ownLane = slot.laneIndex;
        if (ownLane >= 0 && ownLane < laneCount) {
          pool.recordOccupant(ownLane, slot.id, slot.u, slot.speed, slot.direction, length, true, civHalfLen);
        }
        for (let l = 0; l < laneCount; l++) {
          if (l === ownLane) continue;
          const lane = findLaneInSection(this.sectionScratch, laneIds[l]);
          if (lane && Math.abs(lat - lane.centre) < latOverlap) {
            pool.recordOccupant(l, slot.id, slot.u, slot.speed, slot.direction, length, true, civHalfLen);
          }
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

  /**
   * Network-route occupancy (T5): lane ids resolve per occurrence through the lane chains, and a
   * vehicle occupies a lane only when its height is within 0011's vertical limit of that lane's road
   * at its route distance, so the bridge and the street below never see each other as leaders.
   */
  private rebuildOccupancyNetwork(world: World, map: NetworkLaneMap): void {
    const pool = this.pool;
    const route = this.route;
    const length = route.length;
    const laneCount = pool.laneCount;
    const civHalfLen = TRAFFIC.vehicleLength * 0.5;
    const latOverlap = TRAFFIC.vehicleHalfWidth + CAR_HALF_WIDTH + TRAFFIC.laneOverlapMargin;
    const maxDy = NITRO.carNearMissMaxDy;

    pool.beginOccupancy();
    // A route with no lane chains has no lanes to occupy (and no civilians to place in them).
    if (laneCount === 0) {
      pool.sortOccupancy();
      return;
    }

    for (let s = 0; s < this._capacity; s++) {
      const slot = pool.slots[s];
      if (!slot.active) continue;
      const phys = this.vehicles[s];
      if (Math.abs(phys.y - map.roadYAt(slot.u)) > maxDy) continue;
      const lat = phys.proj.lateral;
      let overlap = latOverlap;
      if (slot.wrecked) {
        const sinRel = Math.abs(
          Math.sin(phys.heading) * -phys.proj.tz + Math.cos(phys.heading) * phys.proj.tx,
        );
        const effHalfW = CAR_HALF_WIDTH + (CAR_HALF_LENGTH - CAR_HALF_WIDTH) * sinRel;
        overlap = TRAFFIC.vehicleHalfWidth + effHalfW + TRAFFIC.laneOverlapMargin;
      } else if (slot.laneIndex >= 0 && slot.laneIndex < laneCount) {
        pool.recordOccupant(slot.laneIndex, slot.id, slot.u, slot.speed, slot.direction, length, true, civHalfLen);
      }
      for (let l = 0; l < laneCount; l++) {
        if (!slot.wrecked && l === slot.laneIndex) continue;
        if (Math.abs(lat - map.laneCentreAt(l, slot.u)) < overlap) {
          pool.recordOccupant(l, slot.id, slot.u, slot.speed, slot.direction, length, true, civHalfLen);
        }
      }
    }

    const extCount = world.cars.length;
    for (let k = 0; k < extCount; k++) {
      const ext = this.externalVehicles[k];
      if (Math.abs(ext.y - map.roadYAt(ext.u)) > maxDy) continue;
      for (let l = 0; l < laneCount; l++) {
        if (Math.abs(ext.lateral - map.laneCentreAt(l, ext.u)) < latOverlap) {
          pool.recordOccupant(l, -(k + 2), ext.u, ext.speed, 1, length, true, CAR_HALF_LENGTH);
        }
      }
    }

    pool.sortOccupancy();
  }

  /**
   * Rebuilds the reusable start-of-step `avoidanceObstacles` list from active pool slots in
   * ascending slot order, computing exact rotated capsule lateral/longitudinal footprints and
   * route-frame velocities. Zero allocations.
   */
  rebuildAvoidanceObstacles(): void {
    const out = this._avoidanceObstacles;
    out.length = 0;
    const cap = this._capacity;
    const slots = this.pool.slots;
    const vehicles = this.vehicles;
    const obsPool = this.obstaclePool;
    const segHalf = CAR_HALF_LENGTH - CAR_HALF_WIDTH;

    for (let s = 0; s < cap; s++) {
      const slot = slots[s];
      if (!slot.active) continue;
      const phys = vehicles[s];
      const obs = obsPool[s];
      const sh = Math.sin(phys.heading);
      const ch = Math.cos(phys.heading);
      const tx = phys.proj.tx;
      const tz = phys.proj.tz;
      const sinRel = Math.abs(sh * -tz + ch * tx);
      const cosRel = Math.abs(sh * tx + ch * tz);
      obs.s = slot.u;
      obs.y = phys.y;
      obs.lateral = phys.proj.lateral;
      obs.halfWidth = CAR_HALF_WIDTH + segHalf * sinRel;
      obs.halfLength = CAR_HALF_WIDTH + segHalf * cosRel;
      obs.speedAlong = phys.vx * tx + phys.vz * tz;
      obs.latVel = phys.vx * -tz + phys.vz * tx;
      obs.wrecked = slot.wrecked;
      out.push(obs);
    }
  }

  /** Seeds the initial traffic population before frame 0 and activates the spawned bodies. */
  seedInitial(world: World): number {
    this.syncEntrants(world);
    const spawned = this.spawner.seedInitial(this.playerRef, this.externalVehicles);
    this.syncSlotLifecycles();
    this.rebuildOccupancy(world);
    this.rebuildAvoidanceObstacles();
    return spawned;
  }

  /**
   * Explicitly activates a civilian on `laneId` at distance `u` and speed `speed` (mainly for
   * targeted deterministic tests). Returns the slot ID, or `-1` if the lane/pool cannot activate.
   */
  activateAtLane(laneId: string, u: number, speed: number, cruiseSpeed = speed): number {
    const laneIdx = this.pool.laneIndexOf(laneId);
    if (laneIdx < 0) return -1;
    if (this.network) return this.activateAtChain(this.network, laneIdx, u, speed, cruiseSpeed);
    this.route.sampleAt(u, this.sectionScratch);
    const lane = findLaneInSection(this.sectionScratch, laneId);
    if (!lane) return -1;
    const direction = lane.direction;
    const target = sampleLanePoint(
      this.route,
      this.edgeId,
      laneId,
      direction,
      u,
      this.pursuitTarget,
      this.sectionScratch,
    );
    if (!target.found) return -1;
    const heading = Math.atan2(target.tx, target.tz);
    const slot = this.pool.activate(
      this.edgeId,
      laneId,
      direction,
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
    this.rebuildAvoidanceObstacles();
    return slot.id;
  }

  /** Network-route explicit activation on lane chain `chain` at route distance `s`. */
  private activateAtChain(map: NetworkLaneMap, chain: number, s: number, speed: number, cruiseSpeed: number): number {
    const target = map.sampleChainPoint(chain, s, this.pursuitTarget, this.sectionScratch);
    if (!target.found) return -1;
    const heading = Math.atan2(target.tx, target.tz);
    const slot = this.pool.activate(
      map.edgeIdAt(target.u),
      map.laneIdAt(chain, target.u),
      map.directions[chain],
      target.u,
      target.x,
      target.y,
      target.z,
      heading,
      speed,
      cruiseSpeed,
      chain,
    );
    if (!slot) return -1;
    this.syncSlotLifecycles();
    this.rebuildAvoidanceObstacles();
    return slot.id;
  }

  /**
   * Fixed step 0 (before driving): updates start-of-step entrant snapshots, runs spawn/recycle
   * window checks, synchronizes Rapier body activation/deactivation, rebuilds lane occupancy,
   * and populates the reusable AI avoidance obstacle list.
   */
  stepTraffic(world: World): void {
    this.syncEntrants(world);
    this.spawner.step(this.playerRef, this.externalVehicles, this.slotInContact);
    this.syncSlotLifecycles();
    this.rebuildOccupancy(world);
    this.rebuildAvoidanceObstacles();
  }

  /**
   * Fixed step 1 (called from `drivingSystem` after entrants): drives every active civilian in
   * ascending slot order using `laneFollow` + `idm` → shared `DriveInput` → `CarPhysics.drive`.
   * Reads start-of-step positions and occupancy. Zero allocations.
   */
  driveCivilians(dt: number): void {
    if (this.network) {
      this.driveCiviliansNetwork(this.network, dt);
      return;
    }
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
      if (slot.wrecked) {
        // Wrecks drop throttle and lane targeting; Rapier owns their XZ and yaw (0012 §1).
        phys.prepareWreckStep(dt);
        continue;
      }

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
      accelToPedals(reqAccel, phys.fwdSpeed, pedals, false, phys.stats);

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
   * Network-route driving (T5): pure pursuit along the lane chain at route distance `s`, the bend
   * limit from plan curvature, and the precomputed crest cap so a cruising civilian never launches.
   * Sets the per-car launch-probe flag (marked crests and jump lips only; wrecks always probe).
   */
  private driveCiviliansNetwork(map: NetworkLaneMap, dt: number): void {
    const length = this.route.length;
    const pool = this.pool;
    const cap = this._capacity;
    const halfLen = TRAFFIC.vehicleLength * 0.5;
    const target = this.pursuitTarget;
    const leader = this.leaderLookup;
    const pedals = this.pedalOut;
    const inp = this.civInput;
    inp.nitro = false;
    inp.handbrake = false;

    for (let s = 0; s < cap; s++) {
      const slot = pool.slots[s];
      if (!slot.active) continue;
      const phys = this.vehicles[s];
      if (slot.wrecked) {
        // Crest classification is per route metre across the whole (unbanked) road, so a wreck that
        // has slid out of its lane is still classified; only one off the road takes the full path.
        phys.launchProbe = map.needsLaunchProbe(slot.u) || !(Math.abs(slot.lateral) < TRAFFIC.wreckClassifiedLateral);
        phys.prepareWreckStep(dt);
        continue;
      }
      phys.launchProbe = map.needsLaunchProbe(slot.u);

      pool.findNearestLeader(slot.laneIndex, slot.u, slot.direction, length, slot.id, leader, true, halfLen);

      const bendLimit = map.bendSpeedLimit(slot.u, slot.speed);
      const crestCap = map.crestCapAt(slot.u);
      let vTarget = slot.cruiseSpeed < bendLimit ? slot.cruiseSpeed : bendLimit;
      if (crestCap < vTarget) vTarget = crestCap;
      const reqAccel = idmAcceleration(
        slot.speed,
        vTarget,
        leader.found ? leader.bumperGap : undefined,
        leader.found ? leader.speed : undefined,
      );
      accelToPedals(reqAccel, phys.fwdSpeed, pedals, false, phys.stats);

      // While airborne (a pushed civilian over a lip), aim along the lane below the flight.
      map.chainPoint(slot.laneIndex, slot.u + computeLookAhead(slot.speed), target);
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
   * logical participant order, records all positive-impulse contacts in `world.contacts` for
   * role-tagged `carHit` emission, applies once-per-episode racer yaw kicks and civilian wreck
   * transitions (0012 §1, §4, §5), runs wreck damping/sleep/wake, tracks `slotInContact`, and
   * syncs post-step poses back into `TrafficPool.slots`. Zero traffic-side allocations.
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
    const racerYawKick = this.racerYawKick;
    const wreckStartByVehicle = this.wreckStartByVehicle;
    const slotInContact = this.slotInContact;
    const pairTouchingNow = this.pairTouchingNow;
    const pairEpisodeTriggered = this.pairEpisodeTriggered;
    const touchingKeys = this.touchingKeys;
    const pairIndices = this.pairIndices;
    const pairContact = this.pairContact;
    const contactPool = this.contactPool;
    const wreckThreshold = TRAFFIC.wreckImpulseThreshold;
    const yawInertia = Math.max(1e-6, TRAFFIC.racerYawInertia);

    dvx.fill(0);
    dvy.fill(0);
    dvz.fill(0);
    hitFlag.fill(0);
    racerYawKick.fill(0);
    wreckStartByVehicle.fill(0);
    slotInContact.fill(0);

    for (let k = 0; k < this.touchingKeyCount; k++) {
      pairTouchingNow[touchingKeys[k]] = 0;
    }
    this.touchingKeyCount = 0;

    for (let i = 0; i < entrantCount; i++) {
      records[i].phys.touching.clear();
    }
    world.contacts.length = 0;
    let contactCount = 0;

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
        const isRacerTraffic = i < entrantCount && j >= entrantCount;
        physics.contactBetweenInto(physA.collider, physB.collider, physA.heading, isRacerTraffic, pairContact);
        const imp = pairContact.impulse;
        const pairKey = i * total + j;

        if (imp > 0) {
          if (contactCount < contactPool.length) {
            const slotContact = contactPool[contactCount++];
            slotContact.a = physA;
            slotContact.b = physB;
            slotContact.impulse = imp;
            world.contacts.push(slotContact);
          } else {
            world.contacts.push({ a: physA, b: physB, impulse: imp });
          }

          const flatPair = physA.isYLocked && physB.isYLocked;
          const len = flatPair
            ? Math.hypot(pairContact.nx, pairContact.nz)
            : Math.hypot(pairContact.nx, pairContact.ny, pairContact.nz);
          if (len > 0) {
            const ix = (pairContact.nx / len) * imp;
            const iy = flatPair ? 0 : (pairContact.ny / len) * imp;
            const iz = (pairContact.nz / len) * imp;
            dvx[i] -= ix;
            dvy[i] -= iy;
            dvz[i] -= iz;
            dvx[j] += ix;
            dvy[j] += iy;
            dvz[j] += iz;
          }
          hitFlag[i] = 1;
          hitFlag[j] = 1;

          // Crash response starts once per touching episode (0012 §1, §4, §5).
          if (imp >= wreckThreshold && pairEpisodeTriggered[pairKey] === 0) {
            pairEpisodeTriggered[pairKey] = 1;
            this.triggeredPairs[this.triggeredCount++] = pairKey;
            if (isRacerTraffic) {
              racerYawKick[i] += pairContact.tauA / yawInertia;
            }
            if (recA.slotId >= 0 && !this.pool.slots[recA.slotId].wrecked) {
              wreckStartByVehicle[recA.slotId] = 1;
            }
            if (recB.slotId >= 0 && !this.pool.slots[recB.slotId].wrecked) {
              wreckStartByVehicle[recB.slotId] = 1;
            }
          }
        }

        if (imp > 0 || physics.touching(physA.collider, physB.collider)) {
          if (pairTouchingNow[pairKey] === 0) {
            pairTouchingNow[pairKey] = 1;
            touchingKeys[this.touchingKeyCount++] = pairKey;
          }
          if (i < entrantCount && j < entrantCount) {
            physA.touching.add(physB);
            physB.touching.add(physA);
          }
          if (recA.slotId >= 0) slotInContact[recA.slotId] = 1;
          if (recB.slotId >= 0) slotInContact[recB.slotId] = 1;
        }
      }
    }

    // Clear episode flags for any pair that stopped touching on this step.
    if (this.triggeredCount > 0) {
      let write = 0;
      for (let k = 0; k < this.triggeredCount; k++) {
        const pairKey = this.triggeredPairs[k];
        if (pairTouchingNow[pairKey] !== 0) {
          this.triggeredPairs[write++] = pairKey;
        } else {
          pairEpisodeTriggered[pairKey] = 0;
        }
      }
      this.triggeredCount = write;
    }

    // Entrants read back first; racers with new traffic impacts receive their clamped yaw kick once.
    const yawKickMax = Math.max(0, TRAFFIC.racerYawKickMax);
    for (let i = 0; i < entrantCount; i++) {
      const phys = records[i].phys;
      phys.afterStep(dvx[i], dvz[i], dvy[i], dt);
      const kick = racerYawKick[i];
      if (kick !== 0) {
        const clamped = kick > yawKickMax ? yawKickMax : kick < -yawKickMax ? -yawKickMax : kick;
        phys.yawRate += clamped;
      }
    }

    // Active civilians read back, transition to wrecks on hard vehicle/wall hits, damp/sleep, and sync slots.
    const route = this.route;
    const cap = this._capacity;
    const linearDrag = TRAFFIC.wreckLinearDrag;
    const angularDamping = TRAFFIC.wreckAngularDamping;
    const sleepLin = TRAFFIC.wreckSleepLinearSpeed;
    const sleepAng = TRAFFIC.wreckSleepAngularSpeed;
    const sleepDelay = TRAFFIC.wreckSleepDelay;

    for (let s = 0; s < cap; s++) {
      const slot = this.pool.slots[s];
      if (!slot.active) continue;
      const i = entrantCount + s;
      const phys = this.vehicles[s];

      if (slot.wrecked || wreckStartByVehicle[s] !== 0) {
        if (!slot.wrecked) {
          slot.wrecked = true;
          slot.wreckSleeping = false;
          slot.wreckSleepTimer = 0;
          slot.wreckTime = 0;
        }
        // Rapier owns XZ and yaw; read solved state directly without re-adding reported impulses.
        phys.afterStepWreck(dt, linearDrag, angularDamping);
        slot.wreckTime += dt;
        if (phys.body.isSleeping()) {
          slot.wreckSleeping = true;
          slot.wreckSleepTimer = sleepDelay;
        } else {
          slot.wreckSleeping = false;
          if (hitFlag[i] !== 0 || phys.speed >= sleepLin || Math.abs(phys.yawRate) >= sleepAng) {
            slot.wreckSleepTimer = 0;
          } else {
            slot.wreckSleepTimer += dt;
            if (slot.wreckSleepTimer >= sleepDelay - 1e-9) {
              phys.sleepWreck();
              slot.wreckSleeping = true;
            }
          }
        }
      } else {
        if (hitFlag[i] !== 0) {
          phys.readSolvedYaw();
        }
        phys.afterStep(dvx[i], dvz[i], dvy[i], dt);
        if (phys.wallImpact >= wreckThreshold) {
          slot.wrecked = true;
          slot.wreckSleeping = false;
          slot.wreckSleepTimer = 0;
          slot.wreckTime = 0;
          phys.syncWreckAngvel();
        }
      }

      if (phys.touchingWall) slotInContact[s] = 1;
      slot.x = phys.x;
      slot.y = phys.y;
      slot.z = phys.z;
      slot.heading = phys.heading;
      slot.u = route.wrapS(phys.proj.s);
      slot.lateral = phys.proj.lateral;
      slot.speed = (phys.vx * phys.proj.tx + phys.vz * phys.proj.tz) * slot.direction;
      if (this.network) {
        // Lane identity carries across edge seams through the chain (no string allocation).
        slot.edgeId = this.network.edgeIdAt(slot.u);
        slot.laneId = this.network.laneIdAt(slot.laneIndex, slot.u);
      }
    }
  }

  /**
   * Fixed step 3b (called from `nitroSystem` after entrant `senseCars`, decision 0012 §4 item 3):
   * runs the existing distance (`NITRO.carNearMissDist` + 2.5 m `dy`) and relative-speed checks on
   * racer–civilian pairs, skipping any touching pair (even with zero impulse). Applies
   * `fillCarNearMiss` to the racer only (civilians have no nitro meter), preserving pairwise
   * contributions, tank cap at 1, and `nearMissCar` edge transitions for `eventDetection`.
   * Zero allocations.
   */
  senseNearMiss(world: World, dt: number): void {
    const cars = world.cars;
    const entrantCount = this.lookup.entrantCount;
    const total = this.lookup.records.length;
    const cap = this._capacity;
    const slots = this.pool.slots;
    const vehicles = this.vehicles;
    const pairTouchingNow = this.pairTouchingNow;
    const dist = NITRO.carNearMissDist;

    for (let i = 0; i < entrantCount; i++) {
      const racer = cars[i].phys;
      const rowBase = i * total + entrantCount;
      for (let s = 0; s < cap; s++) {
        if (!slots[s].active) continue;
        if (pairTouchingNow[rowBase + s] !== 0) continue;
        const civ = vehicles[s];
        if (!carsWithin(racer, civ, dist)) continue;
        const rel = relativeSpeed(racer, civ);
        fillCarNearMiss(racer, rel, dt);
      }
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
      this.pairTouchingNow.fill(0);
      this.pairEpisodeTriggered.fill(0);
      this.touchingKeyCount = 0;
      this.triggeredCount = 0;
    }

    this.configureCcd(world);
    if (this.seedOnStart) {
      this.seedInitial(world);
    } else {
      this.syncEntrants(world);
      this.rebuildOccupancy(world);
      this.rebuildAvoidanceObstacles();
    }
  }
}

/** Attaches a `TrafficRuntime` to `world` (flat routes and, since T5, 3D NetworkRoutes). */
export function attachTraffic(world: World, opts?: TrafficRuntimeOptions): TrafficRuntime | null {
  const runtime = new TrafficRuntime(world, opts);
  world.traffic = runtime;
  return runtime;
}
