import { NET } from './netConfig';
import type { SnapshotCarState, WorldSnapshotPacket } from './protocol';

export interface BufferedSnapshot {
  recvTimeSec: number;
  hostTimeSec: number;
  packet: WorldSnapshotPacket;
  byEntrant: Map<number, SnapshotCarState>;
}

export interface SampledCarPose {
  x: number;
  y: number;
  z: number;
  heading: number;
  vx: number;
  vy: number;
  vz: number;
  steer: number;
  nitro: number;
  gear: number;
  boosting: boolean;
  drifting: boolean;
  grounded: boolean;
  placementRev: number;
  snap: boolean;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpAngle(a: number, b: number, t: number): number {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * t;
}

/** Node-safe snapshot ring buffer with smooth pose interpolation & bounded extrapolation. */
export class SnapshotBuffer {
  private readonly ring: BufferedSnapshot[] = [];
  private readonly maxLen: number;
  private latestHostTime = 0;

  constructor(maxLen = 10) {
    this.maxLen = maxLen;
  }

  clear(): void {
    this.ring.length = 0;
    this.latestHostTime = 0;
  }

  get latest(): BufferedSnapshot | null {
    return this.ring.length > 0 ? this.ring[this.ring.length - 1] : null;
  }

  get newestHostTime(): number {
    return this.latestHostTime;
  }

  push(packet: WorldSnapshotPacket, recvTimeSec: number): void {
    const hostTimeSec = packet.hostTick / 120;
    const byEntrant = new Map<number, SnapshotCarState>();
    for (let i = 0; i < packet.cars.length; i++) {
      byEntrant.set(packet.cars[i].entrantIndex, packet.cars[i]);
    }
    this.ring.push({ recvTimeSec, hostTimeSec, packet, byEntrant });
    if (hostTimeSec > this.latestHostTime) this.latestHostTime = hostTimeSec;
    while (this.ring.length > this.maxLen) this.ring.shift();
  }

  /**
   * Samples interpolated state for `entrantIndex` at `targetHostTimeSec`.
   * Caps forward extrapolation at `NET.maxExtrapMs` and sets `snap = true` on `placementRev` jumps.
   */
  sampleCar(entrantIndex: number, targetHostTimeSec: number, out: SampledCarPose): boolean {
    const n = this.ring.length;
    if (n === 0) return false;

    const newest = this.ring[n - 1];
    if (targetHostTimeSec >= newest.hostTimeSec || n === 1) {
      const c = newest.byEntrant.get(entrantIndex);
      if (!c) return false;
      const extrap = Math.max(0, Math.min(NET.maxExtrapMs / 1000, targetHostTimeSec - newest.hostTimeSec));
      out.x = c.x + c.vx * extrap;
      out.y = c.y + c.vy * extrap;
      out.z = c.z + c.vz * extrap;
      out.heading = c.heading;
      out.vx = c.vx;
      out.vy = c.vy;
      out.vz = c.vz;
      out.steer = c.steer;
      out.nitro = c.nitro;
      out.gear = c.gear;
      out.boosting = c.boosting;
      out.drifting = c.drifting;
      out.grounded = c.grounded;
      out.placementRev = c.placementRev;
      out.snap = false;
      return true;
    }

    let aIdx = 0;
    let bIdx = 1;
    for (let i = 0; i < n - 1; i++) {
      if (this.ring[i].hostTimeSec <= targetHostTimeSec && targetHostTimeSec <= this.ring[i + 1].hostTimeSec) {
        aIdx = i;
        bIdx = i + 1;
        break;
      }
      if (targetHostTimeSec < this.ring[0].hostTimeSec) {
        aIdx = 0;
        bIdx = 0;
        break;
      }
    }

    const sa = this.ring[aIdx];
    const sb = this.ring[bIdx];
    const ca = sa.byEntrant.get(entrantIndex);
    const cb = sb.byEntrant.get(entrantIndex);
    if (!ca || !cb) {
      const fallback = cb ?? ca;
      if (!fallback) return false;
      out.x = fallback.x;
      out.y = fallback.y;
      out.z = fallback.z;
      out.heading = fallback.heading;
      out.vx = fallback.vx;
      out.vy = fallback.vy;
      out.vz = fallback.vz;
      out.steer = fallback.steer;
      out.nitro = fallback.nitro;
      out.gear = fallback.gear;
      out.boosting = fallback.boosting;
      out.drifting = fallback.drifting;
      out.grounded = fallback.grounded;
      out.placementRev = fallback.placementRev;
      out.snap = false;
      return true;
    }

    if (ca.placementRev !== cb.placementRev || aIdx === bIdx) {
      out.x = cb.x;
      out.y = cb.y;
      out.z = cb.z;
      out.heading = cb.heading;
      out.vx = cb.vx;
      out.vy = cb.vy;
      out.vz = cb.vz;
      out.steer = cb.steer;
      out.nitro = cb.nitro;
      out.gear = cb.gear;
      out.boosting = cb.boosting;
      out.drifting = cb.drifting;
      out.grounded = cb.grounded;
      out.placementRev = cb.placementRev;
      out.snap = ca.placementRev !== cb.placementRev;
      return true;
    }

    const span = sb.hostTimeSec - sa.hostTimeSec;
    const t = span > 1e-6 ? Math.max(0, Math.min(1, (targetHostTimeSec - sa.hostTimeSec) / span)) : 1;
    out.x = lerp(ca.x, cb.x, t);
    out.y = lerp(ca.y, cb.y, t);
    out.z = lerp(ca.z, cb.z, t);
    out.heading = lerpAngle(ca.heading, cb.heading, t);
    out.vx = lerp(ca.vx, cb.vx, t);
    out.vy = lerp(ca.vy, cb.vy, t);
    out.vz = lerp(ca.vz, cb.vz, t);
    out.steer = lerp(ca.steer, cb.steer, t);
    out.nitro = lerp(ca.nitro, cb.nitro, t);
    out.gear = t < 0.5 ? ca.gear : cb.gear;
    out.boosting = t < 0.5 ? ca.boosting : cb.boosting;
    out.drifting = t < 0.5 ? ca.drifting : cb.drifting;
    out.grounded = t < 0.5 ? ca.grounded : cb.grounded;
    out.placementRev = cb.placementRev;
    out.snap = false;
    return true;
  }
}
