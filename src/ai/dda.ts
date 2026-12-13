import { DDA, type RaceDifficulty } from './aiConfig';
import type { CarStats } from '../car/carStats';

export interface DdaDiagnostics {
  eligible: boolean;
  samples: number;
  paceDifference: number;
  requested: number;
  reason: string;
}
export const newDdaDiagnostics = (): DdaDiagnostics => ({ eligible: false, samples: 0, paceDifference: 0, requested: 0, reason: 'Waiting for race' });

export interface DdaTrackReference {
  readonly length: number;
  readonly startS?: number;
  readonly firstEdgeId?: string;
  readonly edgeCount?: number;
  readonly carId?: string;
  readonly stats: CarStats;
  /** Normal-difficulty baseline sector seconds. */
  readonly seconds: readonly number[];
  /** Optional per-difficulty calibrated sector seconds. */
  readonly difficulties?: Partial<Record<RaceDifficulty, readonly number[]>>;
  /** Optional scalar multipliers per difficulty when per-sector arrays are omitted. */
  readonly difficultyFactors?: Partial<Record<RaceDifficulty, number>>;
}

export interface DdaReferenceBook {
  readonly tracks: Readonly<Record<string, DdaTrackReference>>;
}

export interface TrackIdentity {
  readonly length: number;
  readonly startS: number;
  readonly definition?: { readonly id?: string; readonly startS?: number };
  readonly traversals?: readonly { readonly edgeId: string }[];
}

const DEFAULT_DIFFICULTY_FACTORS: Readonly<Record<RaceDifficulty, number>> = {
  easy: 1.05,
  normal: 1,
  hard: 0.95,
};

/** Steady-state no-boost top speed where thrust equals drag: accel*(1-(v/M)^2) = drag*v. */
function effectiveTopSpeed(stats: CarStats): number {
  const { maxSpeed, accel, drag } = stats;
  if (!(maxSpeed > 0 && accel > 0 && drag >= 0 && Number.isFinite(maxSpeed) && Number.isFinite(accel) && Number.isFinite(drag))) {
    return NaN;
  }
  const ratio = (2 * accel) / maxSpeed;
  return (2 * accel) / (drag + Math.hypot(drag, ratio));
}

/** Deterministic capability index from physical car stats; exact ratio = 1 for identical stats. */
function carPaceIndex(stats: CarStats): number {
  const vTop = effectiveTopSpeed(stats);
  const { brake, grip, steerRateHigh, speedMult, extraAccel, drainRate } = stats;
  if (!(vTop > 0 && brake > 0 && grip > 0 && steerRateHigh > 0 && speedMult > 0 && extraAccel > 0 && drainRate > 0)) {
    return NaN;
  }
  if (!(Number.isFinite(brake) && Number.isFinite(grip) && Number.isFinite(steerRateHigh)
    && Number.isFinite(speedMult) && Number.isFinite(extraAccel) && Number.isFinite(drainRate))) {
    return NaN;
  }
  return (vTop ** 0.70)
    * (speedMult ** 0.12)
    * (extraAccel ** 0.03)
    * ((1 / drainRate) ** 0.03)
    * ((grip * steerRateHigh * brake) ** 0.02);
}

/**
 * Deterministic pace-speed ratio of `stats` relative to `referenceStats`.
 * Returns `1` identically when `stats` matches `referenceStats`, `> 1` for faster cars/upgrades,
 * `< 1` for slower cars, and `NaN` if either stat set has non-positive or non-finite values.
 */
export function computeCarPaceScale(stats: CarStats, referenceStats: CarStats): number {
  const index = carPaceIndex(stats);
  const refIndex = carPaceIndex(referenceStats);
  if (!(index > 0 && refIndex > 0 && Number.isFinite(index) && Number.isFinite(refIndex))) return NaN;
  if (index === refIndex) return 1;
  return Math.max(0.5, Math.min(2.0, index / refIndex));
}

/**
 * Resolves a calibrated track reference by `definition.id` when available, or by
 * length + startS + route edge signature when `definition.id` is absent.
 */
export function findTrackReference(track: TrackIdentity, book: DdaReferenceBook): DdaTrackReference | null {
  if (!book?.tracks) return null;
  const defId = track.definition?.id;
  if (typeof defId === 'string' && defId.length > 0) {
    const entry = Object.hasOwn(book.tracks, defId) ? book.tracks[defId] : null;
    if (!entry) return null;
    return Math.abs(track.length - entry.length) <= 0.001 ? entry : null;
  }
  const firstEdgeId = track.traversals?.[0]?.edgeId;
  const edgeCount = track.traversals?.length;
  for (const key of Object.keys(book.tracks)) {
    const entry = book.tracks[key];
    if (Math.abs(track.length - entry.length) > 0.001) continue;
    if (entry.startS !== undefined && Math.abs(track.startS - entry.startS) > 0.001) continue;
    if (entry.firstEdgeId !== undefined && firstEdgeId !== entry.firstEdgeId) continue;
    if (entry.edgeCount !== undefined && edgeCount !== entry.edgeCount) continue;
    return entry;
  }
  return null;
}

/** Precomputes scaled per-sector reference times for a given track, car stats, and difficulty. */
export function resolveSectorSeconds(
  trackRef: DdaTrackReference,
  playerStats: CarStats,
  difficulty: RaceDifficulty = 'normal',
): Float64Array | null {
  const paceScale = computeCarPaceScale(playerStats, trackRef.stats);
  if (!(paceScale > 0 && Number.isFinite(paceScale))) return null;
  const difficultySeconds = trackRef.difficulties?.[difficulty];
  const baseSeconds = difficultySeconds && difficultySeconds.length === trackRef.seconds.length
    ? difficultySeconds
    : trackRef.seconds;
  const factor = difficultySeconds && difficultySeconds.length === trackRef.seconds.length
    ? 1
    : (trackRef.difficultyFactors?.[difficulty] ?? DEFAULT_DIFFICULTY_FACTORS[difficulty]);
  if (!(factor > 0 && Number.isFinite(factor))) return null;
  const out = new Float64Array(baseSeconds.length);
  for (let i = 0; i < baseSeconds.length; i++) {
    out[i] = (baseSeconds[i] * factor) / paceScale;
  }
  return out;
}

/** Crossing clock based on confirmed progress; teleports and partial first sectors earn no samples. */
export class SectorClock {
  private previous = 0;
  private previousTime = 0;
  private revision = -1;
  private boundary = 0;
  private started = false;
  private dirty = false;
  private startTime = 0;
  private readonly sample = { sector: 0, seconds: 0 };
  constructor(readonly length: number, readonly count = 8) {}
  reset() { this.revision = -1; this.started = false; this.dirty = false; }
  invalidate() { this.dirty = true; }
  step(progress: number, time: number, revision: number): { sector: number; seconds: number } | null {
    const size = this.length / this.count;
    if (revision !== this.revision || progress < this.previous - 0.01 || time < this.previousTime) {
      this.previous = progress; this.previousTime = time; this.revision = revision;
      this.boundary = (Math.floor(progress / size) + 1) * size;
      this.started = false; this.dirty = false;
      return null;
    }
    let result: { sector: number; seconds: number } | null = null;
    if (progress >= this.boundary) {
      const fraction = (this.boundary - this.previous) / Math.max(1e-9, progress - this.previous);
      const crossing = this.previousTime + (time - this.previousTime) * Math.max(0, Math.min(1, fraction));
      if (this.started && !this.dirty && progress < this.boundary + size) {
        const index = Math.round(this.boundary / size) - 1;
        this.sample.sector = ((index % this.count) + this.count) % this.count;
        this.sample.seconds = crossing - this.startTime;
        result = this.sample;
      }
      // Start-line crossing still precedes the standing-start sector; discard that sector too.
      this.started = this.boundary > 0;
      this.startTime = crossing; this.dirty = false;
      this.boundary += size;
      if (progress >= this.boundary) { this.started = false; this.boundary = (Math.floor(progress / size) + 1) * size; }
    }
    this.previous = progress; this.previousTime = time;
    return result;
  }
}

export class PaceEstimator {
  private ratios: number[] = [];
  private sorted: number[] = [];
  constructor(readonly diagnostics: DdaDiagnostics) {}
  reset() {
    this.ratios.length = 0;
    this.diagnostics.eligible = false;
    this.diagnostics.samples = 0;
    this.diagnostics.paceDifference = 0;
    this.diagnostics.requested = 0;
    this.diagnostics.reason = 'Waiting for race';
  }
  add(seconds: number, reference: number) {
    if (!(seconds > 0 && reference > 0 && Number.isFinite(seconds) && Number.isFinite(reference))) return;
    this.ratios.push(reference / seconds);
    if (this.ratios.length > 5) this.ratios.shift();
    this.diagnostics.samples = this.ratios.length;
    if (this.ratios.length < 3) return;
    this.sorted.length = this.ratios.length;
    for (let i = 0; i < this.ratios.length; i++) this.sorted[i] = this.ratios[i];
    this.sorted.sort((a, b) => a - b);
    const middle = Math.floor(this.sorted.length / 2);
    const median = this.sorted.length % 2 ? this.sorted[middle] : (this.sorted[middle - 1] + this.sorted[middle]) / 2;
    const difference = median - 1;
    this.diagnostics.paceDifference = difference;
    this.diagnostics.requested = Math.sign(difference) * Math.min(1,
      Math.max(0, Math.abs(difference) - DDA.deadband) / Math.max(0.001, DDA.fullDifference - DDA.deadband)) || 0;
  }
}

export function advanceDifficulty(current: number, target: number, dt: number, freezeIncrease: boolean): number {
  if (freezeIncrease && target > current) return current;
  const step = dt * (target > current ? DDA.riseRate : DDA.fallRate);
  return current + Math.max(-step, Math.min(step, target - current));
}
