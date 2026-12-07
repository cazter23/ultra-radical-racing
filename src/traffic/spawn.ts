import { CAR_HALF_LENGTH } from '../car/carBody';
import { NITRO } from '../car/nitroConfig';
import { createSection, type RaceRoute, type Section } from '../track/route';
import { idmDesiredGap } from './idm';
import {
  createPursuitTarget,
  findLaneInSection,
  findPersistentLanes,
  sampleLanePoint,
  type PursuitTarget,
} from './laneFollow';
import type { NetworkLaneMap } from './networkLanes';
import type { TrafficPool } from './pool';
import { TRAFFIC } from './trafficConfig';

/**
 * Pure, deterministic traffic spawning and recycling rules (decision 0012 §3, amended).
 * - Own Mulberry32 streams (traffic seed + stable per-slot streams), never calls `Math.random()`.
 * - Fixed-order candidates with seeded offsets; allocation-free after construction.
 * - Conservative visibility test reads only fixed `TRAFFIC` values (never `CAMERA`) and checks
 *   both route window and straight-line distance (hairpins).
 */

/** Preallocated single-stream Mulberry32 PRNG state. */
export interface RngStream {
  state: number;
}

/** Advances a Mulberry32 stream and returns a float in `[0, 1)`. */
export function nextMulberry32(rng: RngStream): number {
  let t = (rng.state = (rng.state + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Advances a Mulberry32 stream and returns an unsigned 32-bit integer. */
function nextMulberry32U32(rng: RngStream): number {
  let t = (rng.state = (rng.state + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

/** Derives a distinct, deterministic 32-bit seed for slot `slotId` from `trafficSeed`. */
export function deriveSlotSeed(trafficSeed: number, slotId: number): number {
  let h = (trafficSeed ^ Math.imul((slotId + 1) >>> 0, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** Signed shortest wrapped delta from `fromU` to `toU` in `(-length / 2, length / 2]`. */
export function wrapDelta(fromU: number, toU: number, length: number): number {
  let d = (toU - fromU) % length;
  if (d <= -length * 0.5) d += length;
  if (d > length * 0.5) d -= length;
  return d;
}

/** Plain description of a non-traffic vehicle (e.g. player or rival racer). */
export interface ExternalVehicle {
  x: number;
  y: number;
  z: number;
  heading: number;
  /** Local distance along the edge (m). */
  u: number;
  /** Signed lateral offset from centreline (m, + = right). */
  lateral: number;
  /** Forward speed along travel direction (m/s). */
  speed: number;
  halfLength?: number;
  halfWidth?: number;
}

/** Plain player state used as the window and visibility anchor. */
export interface PlayerReference {
  x: number;
  y: number;
  z: number;
  heading: number;
  u: number;
  speed: number;
}

export interface SpawnerOptions {
  /** Initial unsigned 32-bit traffic seed (defaults to `TRAFFIC.defaultSeed`). */
  seed?: number;
  /** Canonical edge ID to populate (defaults to `route.edges[0].id`). */
  edgeId?: string;
  /** Explicit eligible lane IDs (defaults to persistent directed lanes of `route`). */
  eligibleLanes?: readonly string[];
  /**
   * 3D NetworkRoute lane chains (T5). When set, candidates are route distances sampled on the
   * chains, jump/landing and `noTrafficSpawn` ranges are excluded, and overlap tests respect levels.
   */
  network?: NetworkLaneMap;
}

export interface SpawnResetOptions {
  /** When true, draws a fresh traffic seed; when false (default), rewinds to replay identically. */
  reroll?: boolean;
  /** Optional explicit u32 seed to install on reset. */
  seed?: number;
}

export interface SeedInitialOptions {
  /** Allow visible spawns ahead during initial population (default false: stay hidden). */
  allowVisible?: boolean;
}

/**
 * Target active civilian count for the current window:
 * `floor(min(routeLength, windowAhead + windowBehind) * eligibleLaneCount / laneMetresPerCar)`,
 * clamped to `min(TRAFFIC.maxActive, poolCapacity)`.
 */
export function computeDensityTarget(
  routeLength: number,
  eligibleLaneCount: number,
  poolCapacity: number,
  maxActiveCap = TRAFFIC.maxActive,
): number {
  if (routeLength <= 0 || eligibleLaneCount <= 0 || poolCapacity <= 0) return 0;
  const windowLen = Math.min(
    routeLength,
    Math.max(0, TRAFFIC.windowAhead) + Math.max(0, TRAFFIC.windowBehind),
  );
  const laneMetres = windowLen * eligibleLaneCount;
  const perCar = TRAFFIC.laneMetresPerCar;
  const raw = perCar > 0 ? Math.floor(laneMetres / perCar) : 0;
  const cap = Math.min(Math.max(0, Math.floor(maxActiveCap)), poolCapacity);
  return raw < 0 ? 0 : raw > cap ? cap : raw;
}

/**
 * Conservative, fixed-step visibility test using ONLY `TRAFFIC`'s simulation-side constants
 * (never `CAMERA`). Checks straight-line 3D distance against `visDrawDistance` / `visFadeDistance`,
 * a conservative near-player radius, and the forward horizontal view cone from the eye offset
 * behind and above the player. Handles hairpins because it tests true straight-line geometry.
 */
export function isPointVisible(
  player: Readonly<PlayerReference>,
  x: number,
  y: number,
  z: number,
): boolean {
  const fx = Math.sin(player.heading);
  const fz = Math.cos(player.heading);
  const eyeX = player.x - fx * TRAFFIC.visEyeBack;
  const eyeY = player.y + TRAFFIC.visEyeUp;
  const eyeZ = player.z - fz * TRAFFIC.visEyeBack;

  const dx = x - eyeX;
  const dy = y - eyeY;
  const dz = z - eyeZ;
  const distSq = dx * dx + dy * dy + dz * dz;
  const maxDist = Math.max(TRAFFIC.visDrawDistance, TRAFFIC.visFadeDistance);
  if (distSq >= maxDist * maxDist) return false;

  // Anything very close to the player is conservatively treated as visible.
  const pdx = x - player.x;
  const pdz = z - player.z;
  const nearR = TRAFFIC.visNearRadius;
  if (pdx * pdx + pdz * pdz < nearR * nearR) return true;

  const horizDist = Math.hypot(dx, dz);
  if (horizDist <= 1e-6) return true;
  const fwd = dx * fx + dz * fz;
  return fwd >= horizDist * Math.cos(TRAFFIC.visHalfAngle);
}

/**
 * Required bumper-to-bumper following/braking gap (m) for a follower at `followerSpeed` behind
 * a leader at `leaderSpeed`. Civilians use IDM desired gap; external racers use a conservative
 * headway + braking distance suited to racer speeds and brakes.
 */
export function requiredBrakingGap(
  followerSpeed: number,
  leaderSpeed: number,
  isCivilian: boolean,
): number {
  if (isCivilian) return idmDesiredGap(followerSpeed, leaderSpeed);
  const v = Math.max(0, followerSpeed);
  const closing = Math.max(0, v - leaderSpeed);
  const decel = Math.max(1, TRAFFIC.externalBrakeDecel);
  return TRAFFIC.idmMinGap + v * TRAFFIC.externalTimeHeadway + (v * closing) / (2 * decel);
}

export class TrafficSpawner {
  readonly edgeId: string;
  readonly eligibleLaneIds: readonly string[];

  private readonly eligibleLaneIndices: Int32Array;
  private readonly laneBlocked: Uint8Array;
  private readonly laneDirections: Int8Array;
  private readonly hasOncoming: boolean;
  private readonly spawnRng: RngStream;
  private readonly rerollRng: RngStream;
  private readonly slotRngs: readonly RngStream[];
  private readonly candTarget: PursuitTarget = createPursuitTarget();
  private readonly candSection: Section = createSection();
  private readonly network: NetworkLaneMap | null;

  private initialSeed: number;
  private raceCap: number;
  private tick = 0;
  private laneCursor = 0;

  constructor(
    private readonly route: RaceRoute,
    private readonly pool: TrafficPool,
    options: SpawnerOptions = {},
  ) {
    this.edgeId = options.edgeId ?? route.edges[0]?.id ?? '';
    const lanes = options.eligibleLanes
      ? options.eligibleLanes.slice()
      : findPersistentLanes(route, this.edgeId);
    this.eligibleLaneIds = lanes;
    this.eligibleLaneIndices = new Int32Array(lanes.length);
    this.laneDirections = new Int8Array(lanes.length);
    this.network = options.network ?? null;
    route.sampleAt(0, this.candSection);
    for (let i = 0; i < lanes.length; i++) {
      this.eligibleLaneIndices[i] = pool.laneIndexOf(lanes[i]);
      if (this.network) {
        const chain = this.network.chainIndexOf(lanes[i]);
        this.laneDirections[i] = chain >= 0 ? this.network.directions[chain] : 1;
      } else {
        this.laneDirections[i] = findLaneInSection(this.candSection, lanes[i])?.direction ?? 1;
      }
    }
    this.hasOncoming = this.laneDirections.includes(-1);
    this.laneBlocked = new Uint8Array(Math.max(1, lanes.length));

    this.initialSeed = (options.seed ?? TRAFFIC.defaultSeed) >>> 0;
    this.raceCap = Math.min(Math.max(0, Math.floor(TRAFFIC.maxActive)), pool.capacity);
    this.spawnRng = { state: this.initialSeed };
    this.rerollRng = { state: (this.initialSeed ^ 0x517cc1b7) >>> 0 };
    const slotRngs: RngStream[] = new Array(pool.capacity);
    for (let i = 0; i < pool.capacity; i++) {
      slotRngs[i] = { state: deriveSlotSeed(this.initialSeed, i) };
    }
    this.slotRngs = slotRngs;
  }

  /** Active initial u32 seed (changes only on `reset({ reroll: true })` or explicit `seed`). */
  get seed(): number {
    return this.initialSeed;
  }

  get currentTick(): number {
    return this.tick;
  }

  /** Frozen population cap for the current race (0012 §6: never changes mid-race). */
  get cap(): number {
    return this.raceCap;
  }

  /** Direct access to a slot's deterministic Mulberry32 stream (for future turn/trait draws). */
  getSlotRng(slotId: number): RngStream | undefined {
    return slotId >= 0 && slotId < this.slotRngs.length ? this.slotRngs[slotId] : undefined;
  }

  /**
   * Resets spawner RNG streams, tick counter, lane cursor and pool state in place.
   * - Default (`reroll: false`): rewinds every stream to `seed` so spawns replay identically.
   * - `reroll: true`: deterministically draws a fresh u32 seed (never calling `Math.random()`).
   * - `seed`: installs an explicit u32 seed.
   */
  reset(options: SpawnResetOptions = {}): void {
    if (options.seed !== undefined) {
      this.initialSeed = options.seed >>> 0;
      this.rerollRng.state = (this.initialSeed ^ 0x517cc1b7) >>> 0;
    } else if (options.reroll) {
      const prev = this.initialSeed;
      let next = nextMulberry32U32(this.rerollRng);
      if (next === prev) next = nextMulberry32U32(this.rerollRng);
      this.initialSeed = next;
    }

    this.spawnRng.state = this.initialSeed;
    for (let i = 0; i < this.slotRngs.length; i++) {
      this.slotRngs[i].state = deriveSlotSeed(this.initialSeed, i);
    }
    this.raceCap = Math.min(Math.max(0, Math.floor(TRAFFIC.maxActive)), this.pool.capacity);
    this.tick = 0;
    this.laneCursor = 0;
    this.pool.reset();
  }

  /**
   * Retires active slots that have left the route window (`[-windowBehind, +windowAhead]`),
   * are hidden according to `TRAFFIC`'s visibility values, are clear of every external vehicle,
   * and have no active contact pair (`inContact?.[slot.id] === 0`).
   */
  recycleOutOfWindow(
    player: Readonly<PlayerReference>,
    others: readonly ExternalVehicle[],
    inContact?: Readonly<Uint8Array>,
  ): number {
    const length = this.route.length;
    const minBehind = -TRAFFIC.windowBehind;
    const maxAhead = TRAFFIC.windowAhead;
    const minClear = TRAFFIC.vehicleLength + TRAFFIC.spawnOverlapMargin;
    const minClearSq = minClear * minClear;
    let retired = 0;

    for (let i = 0; i < this.pool.capacity; i++) {
      const slot = this.pool.slots[i];
      if (!slot.active) continue;
      if (inContact && inContact[slot.id]) continue;
      const ds = wrapDelta(player.u, slot.u, length);
      if (ds >= minBehind && ds <= maxAhead) continue;
      if (isPointVisible(player, slot.x, slot.y, slot.z)) continue;

      let clearOfOthers = true;
      for (let j = 0; j < others.length; j++) {
        const o = others[j];
        const dx = slot.x - o.x;
        const dz = slot.z - o.z;
        if (dx * dx + dz * dz < minClearSq) {
          clearOfOthers = false;
          break;
        }
      }
      if (clearOfOthers && this.pool.retire(slot.id, slot.generation)) {
        retired += 1;
      }
    }
    return retired;
  }

  /**
   * Seeds the initial population before the first frame using bounded attempts in stable lane order.
   * Respects density target, cap, overlap, braking gap, roadblock and (by default) visibility rules.
   */
  seedInitial(
    player: Readonly<PlayerReference>,
    others: readonly ExternalVehicle[],
    options: SeedInitialOptions = {},
  ): number {
    const laneCount = this.eligibleLaneIds.length;
    if (laneCount === 0 || this.route.length <= 0) return 0;

    const target = computeDensityTarget(this.route.length, laneCount, this.pool.capacity, this.raceCap);
    if (this.pool.activeCount >= target) return 0;

    const requireHidden = !(options.allowVisible ?? false);
    const maxAttempts = target * Math.max(1, TRAFFIC.initialSpawnAttemptsPerSlot);
    let spawned = 0;

    for (let a = 0; a < maxAttempts && this.pool.activeCount < target; a++) {
      const eligibleIdx = (this.laneCursor + a) % laneCount;
      const candDs = this.drawCandidateOffset(requireHidden);
      if (candDs === null) break;
      const candU = this.route.wrapS(player.u + candDs);
      if (this.trySpawnCandidate(player, others, eligibleIdx, candU, requireHidden)) {
        spawned += 1;
      }
    }
    this.laneCursor = (this.laneCursor + maxAttempts) % laneCount;
    return spawned;
  }

  /**
   * Fixed-step spawn/recycle tick: recycles hidden out-of-window slots every step, and tries
   * `TRAFFIC.spawnCandidatesPerCheck` candidates in stable lane order every
   * `TRAFFIC.spawnCheckIntervalTicks` ticks. Returns the number of newly activated slots.
   */
  step(
    player: Readonly<PlayerReference>,
    others: readonly ExternalVehicle[],
    inContact?: Readonly<Uint8Array>,
  ): number {
    this.recycleOutOfWindow(player, others, inContact);

    const interval = Math.max(1, Math.floor(TRAFFIC.spawnCheckIntervalTicks));
    const shouldCheck = this.tick % interval === 0;
    this.tick += 1;
    if (!shouldCheck) return 0;

    const laneCount = this.eligibleLaneIds.length;
    if (laneCount === 0 || this.route.length <= 0) return 0;

    const target = computeDensityTarget(this.route.length, laneCount, this.pool.capacity, this.raceCap);
    if (this.pool.activeCount >= target) return 0;

    const candidates = Math.max(0, Math.floor(TRAFFIC.spawnCandidatesPerCheck));
    let spawned = 0;
    for (let c = 0; c < candidates && this.pool.activeCount < target; c++) {
      const eligibleIdx = (this.laneCursor + c) % laneCount;
      const candDs = this.drawCandidateOffset(true);
      if (candDs === null) continue;
      const candU = this.route.wrapS(player.u + candDs);
      if (this.trySpawnCandidate(player, others, eligibleIdx, candU, true)) {
        spawned += 1;
      }
    }
    this.laneCursor = (this.laneCursor + candidates) % laneCount;
    return spawned;
  }

  /**
   * Pure decision test: checks whether placing a civilian on eligible lane `eligibleIdx` at
   * distance `candU` and speed `candSpeed` satisfies visibility, overlap, braking-gap and
   * side-by-side roadblock rules. Allocation-free.
   */
  canSpawnAt(
    player: Readonly<PlayerReference>,
    others: readonly ExternalVehicle[],
    eligibleIdx: number,
    candU: number,
    candSpeed: number,
    requireHidden = true,
  ): boolean {
    if (eligibleIdx < 0 || eligibleIdx >= this.eligibleLaneIds.length) return false;
    const target = this.sampleCandidate(eligibleIdx, candU);
    if (!target.found) return false;

    return this.validateSampledCandidate(
      player,
      others,
      eligibleIdx,
      target,
      this.candSection,
      candSpeed,
      requireHidden,
    );
  }

  /** Samples eligible lane `eligibleIdx` at `candU` (edge u on flat routes, route s on networks). */
  private sampleCandidate(eligibleIdx: number, candU: number): PursuitTarget {
    if (this.network) {
      return this.network.sampleChainPoint(
        this.network.chainIndexOf(this.eligibleLaneIds[eligibleIdx]),
        candU,
        this.candTarget,
        this.candSection,
      );
    }
    return sampleLanePoint(
      this.route,
      this.edgeId,
      this.eligibleLaneIds[eligibleIdx],
      this.laneDirections[eligibleIdx] as 1 | -1,
      candU,
      this.candTarget,
      this.candSection,
    );
  }

  /** Physical lane id of pool lane `poolLaneIdx` (named `laneId` on flat routes) at `u`. */
  private laneIdAt(poolLaneIdx: number, laneId: string, u: number): string {
    return this.network && poolLaneIdx >= 0 ? this.network.laneIdAt(poolLaneIdx, u) : laneId;
  }

  /** Draws a seeded longitudinal offset `ds` inside the window (`[-windowBehind, +windowAhead]`). */
  private drawCandidateOffset(requireHidden: boolean): number | null {
    const zoneRoll = nextMulberry32(this.spawnRng);
    const offsetRoll = nextMulberry32(this.spawnRng);

    if (!requireHidden) {
      const span = TRAFFIC.windowAhead + TRAFFIC.windowBehind;
      if (span <= 0) return null;
      return -TRAFFIC.windowBehind + offsetRoll * span;
    }

    const fwdMin = Math.max(TRAFFIC.visDrawDistance, TRAFFIC.visFadeDistance);
    const fwdSpan = Math.max(0, TRAFFIC.windowAhead - fwdMin);
    const rearMin = Math.max(TRAFFIC.visNearRadius, TRAFFIC.visEyeBack);
    const rearSpan = Math.max(0, TRAFFIC.windowBehind - rearMin);

    if (fwdSpan <= 0 && rearSpan <= 0) return null;
    const pickForward = fwdSpan > 0 && (rearSpan <= 0 || zoneRoll < TRAFFIC.forwardSpawnWeight);
    if (pickForward) {
      return fwdMin + offsetRoll * fwdSpan;
    }
    return -(rearMin + offsetRoll * rearSpan);
  }

  private trySpawnCandidate(
    player: Readonly<PlayerReference>,
    others: readonly ExternalVehicle[],
    eligibleIdx: number,
    candU: number,
    requireHidden: boolean,
  ): boolean {
    const freeSlotId = this.pool.peekLowestFreeSlotId();
    if (freeSlotId < 0) return false;

    const laneId = this.eligibleLaneIds[eligibleIdx];
    const target = this.sampleCandidate(eligibleIdx, candU);
    if (!target.found) return false;

    // Draw per-slot cruise speed speculatively; restore stream if candidate is rejected.
    const slotRng = this.slotRngs[freeSlotId];
    const savedState = slotRng.state;
    const speedSpan = Math.max(0, TRAFFIC.cruiseSpeedMax - TRAFFIC.cruiseSpeedMin);
    const candSpeed = TRAFFIC.cruiseSpeedMin + nextMulberry32(slotRng) * speedSpan;

    if (
      !this.validateSampledCandidate(
        player,
        others,
        eligibleIdx,
        target,
        this.candSection,
        candSpeed,
        requireHidden,
      )
    ) {
      slotRng.state = savedState;
      return false;
    }

    const heading = Math.atan2(target.tx, target.tz);
    const poolLaneIdx = this.eligibleLaneIndices[eligibleIdx];
    const slot = this.pool.activate(
      this.network ? this.network.edgeIdAt(target.u) : this.edgeId,
      this.laneIdAt(poolLaneIdx, laneId, target.u),
      this.laneDirections[eligibleIdx] as 1 | -1,
      target.u,
      target.x,
      target.y,
      target.z,
      heading,
      candSpeed,
      candSpeed,
      poolLaneIdx,
    );
    if (!slot) {
      slotRng.state = savedState;
      return false;
    }
    return true;
  }

  /** Physical lane id of eligible lane `k` at `u`. */
  private eligibleLaneIdAt(k: number, u: number): string {
    return this.laneIdAt(this.eligibleLaneIndices[k], this.eligibleLaneIds[k], u);
  }

  private validateSampledCandidate(
    player: Readonly<PlayerReference>,
    others: readonly ExternalVehicle[],
    eligibleIdx: number,
    target: Readonly<PursuitTarget>,
    section: Readonly<Section>,
    candSpeed: number,
    requireHidden: boolean,
  ): boolean {
    const length = this.route.length;
    const candU = target.u;
    const direction = this.laneDirections[eligibleIdx];

    // 1. Route window check (must stay within [-windowBehind, +windowAhead]).
    const playerDs = wrapDelta(player.u, candU, length);
    if (playerDs < -TRAFFIC.windowBehind || playerDs > TRAFFIC.windowAhead) return false;

    // 1b. Network routes: never on a jump, its approach or landing apron, or a noTrafficSpawn range.
    const network = this.network;
    if (network && network.isNoSpawn(candU)) return false;
    // On a network route a vehicle on another level (beyond 0011's vertical limit) never overlaps.
    const maxDy = network ? NITRO.carNearMissMaxDy : Infinity;

    // 2. Conservative visibility check (both straight-line distance & cone, handles hairpins).
    if (requireHidden && isPointVisible(player, target.x, target.y, target.z)) return false;

    const halfLen = TRAFFIC.vehicleLength * 0.5;
    const halfWidth = TRAFFIC.vehicleHalfWidth;
    const overlapMargin = TRAFFIC.spawnOverlapMargin;
    const laneMargin = TRAFFIC.laneOverlapMargin;
    const candLat = target.laneCentre;
    const sideWindow = TRAFFIC.spawnSideBySideWindow;
    const eligibleCount = this.eligibleLaneIds.length;

    // Reset preallocated roadblock tracker; mark the candidate's own lane as occupied.
    for (let k = 0; k < eligibleCount; k++) this.laneBlocked[k] = 0;
    this.laneBlocked[eligibleIdx] = 1;

    // 3. Check against all active traffic slots (overlap, braking gaps, roadblock).
    const physMinDist = TRAFFIC.vehicleLength + overlapMargin;
    const physMinDistSq = physMinDist * physMinDist;
    const latOverlapBound = halfWidth * 2 + laneMargin;
    const wreckLatBound = halfWidth + CAR_HALF_LENGTH + laneMargin;

    for (let i = 0; i < this.pool.capacity; i++) {
      const slot = this.pool.slots[i];
      if (!slot.active) continue;

      if (Math.abs(target.y - slot.y) > maxDy) continue;
      // Physical XZ overlap check (catches hairpins & angled wrecks too).
      const dx = target.x - slot.x;
      const dz = target.z - slot.z;
      if (dx * dx + dz * dz < physMinDistSq) return false;

      const ds = wrapDelta(candU, slot.u, length) * direction;
      const absDs = Math.abs(ds);

      // A wreck may have slid out of its lane: judge it by where it actually is, with its widest
      // (fully rotated) footprint. Cruising civilians stay in their lane, resolved at this section.
      const wreckLat = slot.wrecked && Number.isFinite(slot.lateral) ? slot.lateral : NaN;
      const wreckPlaced = Number.isFinite(wreckLat);
      let latOverlaps: boolean;
      if (wreckPlaced) {
        latOverlaps = Math.abs(wreckLat - candLat) < wreckLatBound;
      } else {
        const slotLane = findLaneInSection(section, this.laneIdAt(slot.laneIndex, slot.laneId, candU));
        const slotLat = slotLane ? slotLane.centre : NaN;
        const sameLane = network
          ? slot.laneIndex === this.eligibleLaneIndices[eligibleIdx]
          : slot.laneId === this.eligibleLaneIds[eligibleIdx];
        latOverlaps = sameLane || (Number.isFinite(slotLat) && Math.abs(slotLat - candLat) < latOverlapBound);
      }

      if (latOverlaps) {
        if (absDs < TRAFFIC.vehicleLength + overlapMargin) return false;
        const bumperGap = absDs - TRAFFIC.vehicleLength;
        if (ds >= 0) {
          // Existing slot is ahead of candidate -> candidate must have its IDM gap.
          const leaderSpeed = slot.direction === direction ? slot.speed : -slot.speed;
          if (bumperGap < requiredBrakingGap(candSpeed, leaderSpeed, true)) return false;
        } else {
          // Existing slot is behind candidate -> existing slot must have its IDM gap.
          const followerSpeed = slot.direction === direction ? slot.speed : -slot.speed;
          if (slot.direction === direction && bumperGap < requiredBrakingGap(followerSpeed, candSpeed, true)) return false;
        }
      }

      if (eligibleCount >= 2 && absDs <= sideWindow) {
        for (let k = 0; k < eligibleCount; k++) {
          if (wreckPlaced) {
            const lane = findLaneInSection(section, this.eligibleLaneIdAt(k, candU));
            if (lane && Math.abs(wreckLat - lane.centre) < wreckLatBound) this.laneBlocked[k] = 1;
          } else if (network ? this.eligibleLaneIndices[k] === slot.laneIndex : this.eligibleLaneIds[k] === slot.laneId) {
            this.laneBlocked[k] = 1;
            break;
          }
        }
      }
    }

    // 4. Check against all external vehicles (racers: overlap, braking gaps, roadblock).
    for (let i = 0; i < others.length; i++) {
      const o = others[i];
      if (Math.abs(target.y - o.y) > maxDy) continue;
      const oHalfLen = o.halfLength ?? halfLen;
      const oHalfWidth = o.halfWidth ?? halfWidth;
      const minCenter = halfLen + oHalfLen + overlapMargin;

      const dx = target.x - o.x;
      const dz = target.z - o.z;
      if (dx * dx + dz * dz < minCenter * minCenter) return false;

      const ds = wrapDelta(candU, o.u, length) * direction;
      const absDs = Math.abs(ds);
      const latBound = halfWidth + oHalfWidth + laneMargin;

      if (Math.abs(o.lateral - candLat) < latBound) {
        if (absDs < minCenter) return false;
        const bumperGap = absDs - halfLen - oHalfLen;
        if (ds >= 0) {
          // External vehicle is ahead of candidate -> candidate needs civilian IDM gap.
          if (bumperGap < requiredBrakingGap(candSpeed, o.speed * direction, true)) return false;
          if (this.hasOncoming && o.speed * direction < 0 && bumperGap < requiredBrakingGap(Math.abs(o.speed), -candSpeed, false)) return false;
        } else {
          // External vehicle is behind candidate -> external vehicle needs racer braking gap.
          if (direction === 1 && bumperGap < requiredBrakingGap(o.speed, candSpeed, false)) return false;
          if (direction === -1 && o.speed < 0 && bumperGap < requiredBrakingGap(-o.speed, candSpeed, false)) return false;
        }
      }

      if (eligibleCount >= 2 && absDs <= sideWindow) {
        for (let k = 0; k < eligibleCount; k++) {
          if (this.laneBlocked[k]) continue;
          const lane = findLaneInSection(section, this.eligibleLaneIdAt(k, candU));
          if (lane && Math.abs(o.lateral - lane.centre) < latBound) {
            this.laneBlocked[k] = 1;
          }
        }
      }
    }

    // 5. Reject if spawning here would block every usable forward lane side by side.
    if (eligibleCount >= 2) {
      let blockedCount = 0;
      let forwardCount = 0;
      for (let k = 0; k < eligibleCount; k++) {
        if (this.laneDirections[k] !== 1) continue;
        forwardCount++;
        blockedCount += this.laneBlocked[k];
      }
      // A single forward lane may contain a car; racers wait for an opposing gap to pass.
      if (forwardCount >= 2 && blockedCount >= forwardCount) return false;
    }

    return true;
  }
}
