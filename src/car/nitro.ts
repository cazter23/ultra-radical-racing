import type { CarStats } from './carStats';
import { NITRO } from './nitroConfig';
import type { DriveInput } from '../input/Keyboard';

/**
 * Nitro: the meter, drain and `boosting`, plus the three fills (drift, wall
 * near-miss, car near-miss). Fills are per-step and continuous, read from the car
 * state and `proximity` sensing, not driven by bus events (events are edges, so
 * the fill amounts would change).
 */

/** What the drain reads and writes. */
export interface NitroDrainState {
  readonly stats: CarStats;
  nitro: number;
  boosting: boolean;
  maxSpeedMul: number;
}

/** Decides `boosting`, drains the meter, and returns this step's top speed for handling. */
export function drainNitro(c: NitroDrainState, inp: DriveInput, dt: number): number {
  const cost = c.stats.drainRate * dt;
  // A partially funded step must not deliver full thrust or the full boosted speed limit.
  c.boosting = inp.nitro && c.nitro > 0 && c.nitro >= cost;
  if (c.boosting) c.nitro = Math.max(0, c.nitro - cost);
  return c.stats.maxSpeed * c.maxSpeedMul * (c.boosting ? c.stats.speedMult : 1);
}

/** What the per-car fills read and write. */
export interface NitroFillState {
  readonly stats: CarStats;
  nitro: number;
  boosting: boolean;
  fwdSpeed: number;
  vx: number;
  vz: number;
  drifting: boolean;
  slip: number;
  nearMissWall: boolean;
  airborne?: boolean;
  /** Refill multiplier (default 1). */
  nitroGain?: number;
}

/**
 * Drift fill and wall near-miss fill, then the cap at a full tank.
 * `wallGap` comes from `proximity.wallGap`; `sinceWallTouch` is seconds since the
 * car last touched a wall (0 if it touched this step).
 */
export function fillNitro(c: NitroFillState, wallGap: number, sinceWallTouch: number, dt: number) {
  const fwd = c.fwdSpeed;
  const gain = c.nitroGain ?? 1;
  const canFill = !c.boosting || NITRO.refillWhileBoosting;
  // Drift gates on road speed, not speed along the nose: at a 35° slip the nose component is only
  // 82% of it, which starved tight hairpin drifts. The fill amount still scales with the nose component.
  if (canFill && c.drifting && !c.airborne && Math.hypot(c.vx, c.vz) > NITRO.driftFillMinSpeed) {
    c.nitro += NITRO.driftFill * Math.min(1, c.slip / 0.5) * Math.min(1, fwd / c.stats.maxSpeed) * dt * gain;
  }
  if (fwd > NITRO.minSpeedForFill) {
    if (wallGap < NITRO.wallNearMissDist && sinceWallTouch > 0.4) {
      if (canFill) c.nitro += NITRO.wallNearMissFill * (1 - wallGap / NITRO.wallNearMissDist) * dt * gain;
      c.nearMissWall = true;
    }
  }
  c.nitro = Math.min(1, c.nitro);
}

/** Car near-miss fill for one car passing another at `relSpeed` (from `proximity.relativeSpeed`). */
export function fillCarNearMiss(c: Pick<NitroFillState, 'nitro' | 'boosting' | 'fwdSpeed' | 'nitroGain'> & { nearMissCar: boolean }, relSpeed: number, dt: number) {
  if (c.fwdSpeed > NITRO.minSpeedForFill && relSpeed > 4) {
    if (!c.boosting || NITRO.refillWhileBoosting) c.nitro = Math.min(1, c.nitro + NITRO.carNearMissFill * dt * (c.nitroGain ?? 1));
    c.nearMissCar = true;
  }
}
