import { TRAFFIC } from './trafficConfig';

/**
 * Fixed-capacity traffic slot pool and reusable numeric lane-occupancy buffers (decision 0012 §3).
 * Allocates all slot records and typed arrays once at construction; activate, retire, reset,
 * occupancy rebuilds and nearest-leader lookups perform zero allocations.
 */

export interface TrafficSlot {
  readonly id: number;
  active: boolean;
  /** Monotonic generation counter; starts at 0 and increments on every activation of this slot. */
  generation: number;
  edgeId: string;
  laneId: string;
  /** Index into `TrafficPool.laneIds`, or `-1` when inactive/unmapped. */
  laneIndex: number;
  direction: 1 | -1;
  /** Local edge distance in metres. */
  u: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  /**
   * Signed lateral offset from the route centreline (m, + = right), read back every fixed step, or NaN
   * before the first read-back. Spawning uses it for wrecks, which may have slid out of `laneId`.
   */
  lateral: number;
  /** Forward speed along travel direction (m/s). */
  speed: number;
  /** Drawn target cruise speed for this spawn (m/s). */
  cruiseSpeed: number;
  wrecked: boolean;
  /** True once a wreck has settled below thresholds for `wreckSleepDelay` and slept in Rapier. */
  wreckSleeping: boolean;
  /** Accumulated simulated seconds below both wreck sleep speed thresholds. */
  wreckSleepTimer: number;
  /** Elapsed simulated seconds since this slot entered the wreck state (drives hazard flashers). */
  wreckTime: number;
}

/** Caller-owned output for nearest-leader queries in a lane. */
export interface LeaderLookup {
  found: boolean;
  /** Pool slot ID (`>= 0`) or external occupant ID (`< 0`), or `-1` when `!found`. */
  slotId: number;
  /** Leader's wrapped local distance `u` (m). */
  u: number;
  /** Centre-to-centre distance ahead along the travel direction (m). */
  centreGap: number;
  /** Bumper-to-bumper gap `centreGap - selfHalfLength - leaderHalfLength` (m). */
  bumperGap: number;
  /** Leader speed projected onto the querier's travel direction (m/s). */
  speed: number;
}

/** Allocates a reusable `LeaderLookup` output object once at setup. */
export function createLeaderLookup(): LeaderLookup {
  return { found: false, slotId: -1, u: 0, centreGap: Infinity, bumperGap: Infinity, speed: 0 };
}

function clearLeaderLookup(out: LeaderLookup): LeaderLookup {
  out.found = false;
  out.slotId = -1;
  out.u = 0;
  out.centreGap = Infinity;
  out.bumperGap = Infinity;
  out.speed = 0;
  return out;
}

function wrapPeriodic(u: number, length: number): number {
  const w = u % length;
  return w < 0 ? w + length : w;
}

export class TrafficPool {
  readonly capacity: number;
  readonly slots: readonly TrafficSlot[];
  readonly laneIds: readonly string[];
  readonly laneCount: number;

  private _activeCount = 0;

  // Reusable per-lane occupancy buffers (allocated once at construction).
  private readonly stride: number;
  private readonly occCount: Int32Array;
  private readonly occSlotId: Int32Array;
  private readonly occU: Float64Array;
  private readonly occSpeed: Float64Array;
  private readonly occDirection: Int8Array;
  private readonly occHalfLength: Float64Array;

  constructor(
    capacity: number,
    laneIds: readonly string[],
    maxExternalOccupants = 16,
  ) {
    if (!Number.isInteger(capacity) || capacity < 0) {
      throw new Error(`TrafficPool capacity must be a non-negative integer, got ${capacity}`);
    }
    this.capacity = capacity;
    this.laneIds = laneIds.slice();
    this.laneCount = this.laneIds.length;

    const slots: TrafficSlot[] = new Array(capacity);
    for (let i = 0; i < capacity; i++) {
      slots[i] = {
        id: i,
        active: false,
        generation: 0,
        edgeId: '',
        laneId: '',
        laneIndex: -1,
        direction: 1,
        u: 0,
        x: 0,
        y: 0,
        z: 0,
        heading: 0,
        lateral: NaN,
        speed: 0,
        cruiseSpeed: 0,
        wrecked: false,
        wreckSleeping: false,
        wreckSleepTimer: 0,
        wreckTime: 0,
      };
    }
    this.slots = slots;

    this.stride = Math.max(1, capacity + Math.max(0, maxExternalOccupants));
    const total = Math.max(1, this.laneCount * this.stride);
    this.occCount = new Int32Array(Math.max(1, this.laneCount));
    this.occSlotId = new Int32Array(total);
    this.occU = new Float64Array(total);
    this.occSpeed = new Float64Array(total);
    this.occDirection = new Int8Array(total);
    this.occHalfLength = new Float64Array(total);
  }

  get activeCount(): number {
    return this._activeCount;
  }

  /** Returns the slot at `id`, or `undefined` if out of bounds. */
  getSlot(id: number): TrafficSlot | undefined {
    return id >= 0 && id < this.capacity ? this.slots[id] : undefined;
  }

  /** Linear lookup of `laneId` in `laneIds` without allocating; returns `-1` if absent. */
  laneIndexOf(laneId: string): number {
    for (let i = 0; i < this.laneCount; i++) {
      if (this.laneIds[i] === laneId) return i;
    }
    return -1;
  }

  /** Returns the lowest inactive slot ID, or `-1` if the pool is full. */
  peekLowestFreeSlotId(): number {
    for (let i = 0; i < this.capacity; i++) {
      if (!this.slots[i].active) return i;
    }
    return -1;
  }

  /**
   * Activates the lowest free slot, incrementing its `generation` counter and initializing all
   * fields in place. Returns `null` when the pool is at capacity.
   */
  activate(
    edgeId: string,
    laneId: string,
    direction: 1 | -1,
    u: number,
    x: number,
    y: number,
    z: number,
    heading: number,
    speed: number,
    cruiseSpeed: number,
    laneIndex?: number,
  ): TrafficSlot | null {
    const id = this.peekLowestFreeSlotId();
    if (id < 0) return null;
    const slot = this.slots[id];
    slot.active = true;
    slot.generation += 1;
    slot.edgeId = edgeId;
    slot.laneId = laneId;
    slot.laneIndex = laneIndex !== undefined ? laneIndex : this.laneIndexOf(laneId);
    slot.direction = direction;
    slot.u = u;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.heading = heading;
    slot.lateral = NaN;
    slot.speed = speed;
    slot.cruiseSpeed = cruiseSpeed;
    slot.wrecked = false;
    slot.wreckSleeping = false;
    slot.wreckSleepTimer = 0;
    slot.wreckTime = 0;
    this._activeCount += 1;
    return slot;
  }

  /**
   * Explicitly retires an active slot. Optionally guards against stale handles via
   * `expectedGeneration`. Returns `true` if the slot transitioned from active to inactive.
   */
  retire(slotId: number, expectedGeneration?: number): boolean {
    if (slotId < 0 || slotId >= this.capacity) return false;
    const slot = this.slots[slotId];
    if (!slot.active) return false;
    if (expectedGeneration !== undefined && slot.generation !== expectedGeneration) return false;
    slot.active = false;
    slot.laneIndex = -1;
    slot.lateral = NaN;
    slot.wrecked = false;
    slot.wreckSleeping = false;
    slot.wreckSleepTimer = 0;
    slot.wreckTime = 0;
    slot.speed = 0;
    this._activeCount -= 1;
    return true;
  }

  /**
   * Rewinds every slot (including generations) and clears occupancy buffers in place
   * for exact deterministic restarts. Performs zero allocations.
   */
  reset(): void {
    for (let i = 0; i < this.capacity; i++) {
      const slot = this.slots[i];
      slot.active = false;
      slot.generation = 0;
      slot.edgeId = '';
      slot.laneId = '';
      slot.laneIndex = -1;
      slot.direction = 1;
      slot.u = 0;
      slot.x = 0;
      slot.y = 0;
      slot.z = 0;
      slot.heading = 0;
      slot.lateral = NaN;
      slot.speed = 0;
      slot.cruiseSpeed = 0;
      slot.wrecked = false;
      slot.wreckSleeping = false;
      slot.wreckSleepTimer = 0;
      slot.wreckTime = 0;
    }
    this._activeCount = 0;
    this.occCount.fill(0);
  }

  /** Visits every active slot in stable ascending slot-ID order without allocating. */
  forEachActive(fn: (slot: TrafficSlot) => void): void {
    for (let i = 0; i < this.capacity; i++) {
      const slot = this.slots[i];
      if (slot.active) fn(slot);
    }
  }

  // ---- Reusable lane-occupancy buffers ------------------------------------------

  /** Clears per-lane occupant counts in place ahead of recording a new step's positions. */
  beginOccupancy(): void {
    this.occCount.fill(0);
  }

  /** Appends one occupant into lane `laneIndex`'s preallocated slice. Returns false if full. */
  recordOccupant(
    laneIndex: number,
    occupantId: number,
    u: number,
    speed: number,
    direction: 1 | -1,
    edgeLength: number,
    closed = true,
    halfLength = TRAFFIC.vehicleLength * 0.5,
  ): boolean {
    if (laneIndex < 0 || laneIndex >= this.laneCount) return false;
    const count = this.occCount[laneIndex];
    if (count >= this.stride) return false;
    const idx = laneIndex * this.stride + count;
    this.occSlotId[idx] = occupantId;
    this.occU[idx] = closed && edgeLength > 0 ? wrapPeriodic(u, edgeLength) : u;
    this.occSpeed[idx] = speed;
    this.occDirection[idx] = direction;
    this.occHalfLength[idx] = halfLength;
    this.occCount[laneIndex] = count + 1;
    return true;
  }

  /** Insertion-sorts every lane's slice by ascending `u` (tie-break by occupant ID). In-place. */
  sortOccupancy(): void {
    const stride = this.stride;
    for (let l = 0; l < this.laneCount; l++) {
      const count = this.occCount[l];
      const base = l * stride;
      for (let i = 1; i < count; i++) {
        const keyU = this.occU[base + i];
        const keyId = this.occSlotId[base + i];
        const keySpd = this.occSpeed[base + i];
        const keyDir = this.occDirection[base + i];
        const keyHalf = this.occHalfLength[base + i];
        let j = i - 1;
        while (
          j >= 0 &&
          (this.occU[base + j] > keyU ||
            (this.occU[base + j] === keyU && this.occSlotId[base + j] > keyId))
        ) {
          const dst = base + j + 1;
          const src = base + j;
          this.occU[dst] = this.occU[src];
          this.occSlotId[dst] = this.occSlotId[src];
          this.occSpeed[dst] = this.occSpeed[src];
          this.occDirection[dst] = this.occDirection[src];
          this.occHalfLength[dst] = this.occHalfLength[src];
          j -= 1;
        }
        const ins = base + j + 1;
        this.occU[ins] = keyU;
        this.occSlotId[ins] = keyId;
        this.occSpeed[ins] = keySpd;
        this.occDirection[ins] = keyDir;
        this.occHalfLength[ins] = keyHalf;
      }
    }
  }

  /** Rebuilds and sorts lane occupancy from all currently active pool slots. Zero allocations. */
  rebuildOccupancy(edgeLength: number, closed = true): void {
    this.beginOccupancy();
    const halfLen = TRAFFIC.vehicleLength * 0.5;
    const stride = this.stride;
    const laneCount = this.laneCount;
    const wrap = closed && edgeLength > 0;
    for (let i = 0; i < this.capacity; i++) {
      const slot = this.slots[i];
      if (!slot.active) continue;
      const laneIdx = slot.laneIndex >= 0 ? slot.laneIndex : this.laneIndexOf(slot.laneId);
      if (laneIdx < 0 || laneIdx >= laneCount) continue;
      const count = this.occCount[laneIdx];
      if (count >= stride) continue;
      const idx = laneIdx * stride + count;
      this.occSlotId[idx] = slot.id;
      this.occU[idx] = wrap ? wrapPeriodic(slot.u, edgeLength) : slot.u;
      this.occSpeed[idx] = slot.speed;
      this.occDirection[idx] = slot.direction;
      this.occHalfLength[idx] = halfLen;
      this.occCount[laneIdx] = count + 1;
    }
    this.sortOccupancy();
  }

  laneOccupantCount(laneIndex: number): number {
    return laneIndex >= 0 && laneIndex < this.laneCount ? this.occCount[laneIndex] : 0;
  }

  laneOccupantSlotId(laneIndex: number, entryIndex: number): number {
    return this.occSlotId[laneIndex * this.stride + entryIndex];
  }

  laneOccupantU(laneIndex: number, entryIndex: number): number {
    return this.occU[laneIndex * this.stride + entryIndex];
  }

  laneOccupantSpeed(laneIndex: number, entryIndex: number): number {
    return this.occSpeed[laneIndex * this.stride + entryIndex];
  }

  /**
   * Finds the nearest occupant ahead of `fromU` in `laneIndex` along `direction` (`1` or `-1`),
   * wrapping cleanly across periodic seams when `closed` is true. Writes into caller-owned `out`.
   * Excludes `selfSlotId` (pass `-1` when querying for a non-occupant). Zero allocations.
   */
  findNearestLeader(
    laneIndex: number,
    fromU: number,
    direction: 1 | -1,
    edgeLength: number,
    selfSlotId: number,
    out: LeaderLookup,
    closed = true,
    selfHalfLength = -1,
  ): LeaderLookup {
    if (laneIndex < 0 || laneIndex >= this.laneCount) return clearLeaderLookup(out);
    const count = this.occCount[laneIndex];
    if (count === 0) return clearLeaderLookup(out);

    const wrap = closed && edgeLength > 0;
    const origin = wrap ? wrapPeriodic(fromU, edgeLength) : fromU;
    const base = laneIndex * this.stride;
    const occSlotId = this.occSlotId;
    const occU = this.occU;
    let bestIdx = -1;
    let bestDelta = Infinity;
    let bestId = 0x3fffffff;

    for (let i = 0; i < count; i++) {
      const idx = base + i;
      const occId = occSlotId[idx];
      if (occId === selfSlotId) continue;

      const otherU = occU[idx];
      let delta: number;
      if (direction === 1) {
        delta = otherU - origin;
        if (delta < 0) {
          if (!wrap) continue;
          delta += edgeLength;
        }
      } else {
        delta = origin - otherU;
        if (delta < 0) {
          if (!wrap) continue;
          delta += edgeLength;
        }
      }

      if (delta < bestDelta || (delta === bestDelta && occId < bestId)) {
        bestDelta = delta;
        bestId = occId;
        bestIdx = idx;
      }
    }

    if (bestIdx < 0) return clearLeaderLookup(out);
    const ownHalf = selfHalfLength >= 0 ? selfHalfLength : TRAFFIC.vehicleLength * 0.5;
    out.found = true;
    out.slotId = occSlotId[bestIdx];
    out.u = occU[bestIdx];
    out.centreGap = bestDelta;
    out.bumperGap = bestDelta - ownHalf - this.occHalfLength[bestIdx];
    out.speed =
      this.occDirection[bestIdx] === direction ? this.occSpeed[bestIdx] : -this.occSpeed[bestIdx];
    return out;
  }

  /** Convenience wrapper looking up `laneId` by string without allocating. */
  findNearestLeaderByLaneId(
    laneId: string,
    fromU: number,
    direction: 1 | -1,
    edgeLength: number,
    selfSlotId: number,
    out: LeaderLookup,
    closed = true,
    selfHalfLength = TRAFFIC.vehicleLength * 0.5,
  ): LeaderLookup {
    return this.findNearestLeader(
      this.laneIndexOf(laneId),
      fromU,
      direction,
      edgeLength,
      selfSlotId,
      out,
      closed,
      selfHalfLength,
    );
  }
}
