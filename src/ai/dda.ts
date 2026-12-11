import { DDA } from './aiConfig';

export interface DdaDiagnostics {
  eligible: boolean;
  samples: number;
  paceDifference: number;
  requested: number;
  reason: string;
}
export const newDdaDiagnostics = (): DdaDiagnostics => ({ eligible: false, samples: 0, paceDifference: 0, requested: 0, reason: 'Waiting for race' });

/** Crossing clock based on confirmed progress; teleports and partial first sectors earn no samples. */
export class SectorClock {
  private previous = 0;
  private previousTime = 0;
  private revision = -1;
  private boundary = 0;
  private started = false;
  private dirty = false;
  private startTime = 0;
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
    let result = null;
    if (progress >= this.boundary) {
      const fraction = (this.boundary - this.previous) / Math.max(1e-9, progress - this.previous);
      const crossing = this.previousTime + (time - this.previousTime) * Math.max(0, Math.min(1, fraction));
      if (this.started && !this.dirty && progress < this.boundary + size) {
        const index = Math.round(this.boundary / size) - 1;
        result = { sector: ((index % this.count) + this.count) % this.count, seconds: crossing - this.startTime };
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
  constructor(readonly diagnostics: DdaDiagnostics) {}
  reset() { this.ratios.length = 0; Object.assign(this.diagnostics, newDdaDiagnostics()); }
  add(seconds: number, reference: number) {
    if (!(seconds > 0 && reference > 0 && Number.isFinite(seconds) && Number.isFinite(reference))) return;
    this.ratios.push(reference / seconds);
    if (this.ratios.length > 5) this.ratios.shift();
    this.diagnostics.samples = this.ratios.length;
    if (this.ratios.length < 3) return;
    const sorted = [...this.ratios].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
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
