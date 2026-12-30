import { NetworkRoute } from '../../track/NetworkRoute';
import type { DrivingRoute } from '../../track/DrivingRoute';
import { HUD, type SpeedUnit } from '../raceConfig';

export const MAP_SIZE = 200;
/** Wide enough that the circuit's square fit stays inside the round map. */
export const MAP_PAD = 30;
export const MAP_SAMPLES = 360;
export const TACH_SEGMENTS = 24;
export const BAR_STEPS = 100;

export function convertSpeed(mps: number, unit: SpeedUnit = HUD.speedUnit): number {
  return unit === 'mph' ? mps * 2.23693629 : mps * 3.6;
}

export function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export function formatTime(seconds: number): string {
  const totalCs = Math.max(0, Math.round(seconds * 100));
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const sec = totalSec % 60;
  const min = Math.floor(totalSec / 60);
  return `${min}:${String(sec).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function formatUnfinishedGap(progress: number, totalLaps: number, trackLength: number): string {
  const distShort = Math.max(0, totalLaps * trackLength - progress);
  if (distShort >= trackLength) {
    const lapsBehind = Math.floor(distShort / trackLength);
    return lapsBehind === 1 ? '+1 lap' : `+${lapsBehind} laps`;
  }
  return `+${Math.max(1, Math.round(distShort))} m`;
}

/** How world (x, z) maps into the square minimap: x → right, z → down (as the menu's circuit outline). */
export interface MinimapFit {
  size: number;
  scale: number;
  cx: number;
  cz: number;
}

/** Fit points into a `size` square with `pad` margin, keeping the aspect ratio and centring the shape. */
export function fitMinimap(xs: ArrayLike<number>, zs: ArrayLike<number>, size: number, pad: number): MinimapFit {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < xs.length; i++) {
    if (xs[i] < minX) minX = xs[i];
    if (xs[i] > maxX) maxX = xs[i];
    if (zs[i] < minZ) minZ = zs[i];
    if (zs[i] > maxZ) maxZ = zs[i];
  }
  if (!(maxX >= minX)) return { size, scale: 1, cx: 0, cz: 0 };
  const span = Math.max(maxX - minX, maxZ - minZ, 1e-6);
  return { size, scale: (size - 2 * pad) / span, cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2 };
}

export const minimapX = (f: MinimapFit, x: number) => f.size / 2 + (x - f.cx) * f.scale;
export const minimapY = (f: MinimapFit, z: number) => f.size / 2 + (z - f.cz) * f.scale;

/**
 * SVG rotation (degrees, clockwise in y-down space) that turns a marker drawn pointing up (0, -1)
 * into the car's forward (sin h, cos h) on the map.
 */
export const minimapHeadingDeg = (heading: number) => 180 - (heading * 180) / Math.PI;

/** Quantise a 0..1 fill to one of `BAR_STEPS + 1` steps (so each step's transform string is precomputed). */
export function barStep(v: number): number {
  if (!(v > 0)) return 0;
  if (v >= 1) return BAR_STEPS;
  return Math.round(v * BAR_STEPS);
}

/** Map a normalised RPM [0..1] into discrete lit LED segments [0..totalSegments]. */
export function tachLitSegments(rpmNorm: number, totalSegments = TACH_SEGMENTS): number {
  if (!(rpmNorm > 0) || totalSegments <= 0) return 0;
  if (rpmNorm >= 1) return totalSegments;
  return Math.round(rpmNorm * totalSegments);
}

export interface RacerLapDisplay {
  /** Most recently completed lap time in seconds, or null if still on Lap 1. */
  lastLap: number | null;
  /** True when this racer holds (or ties) the overall fastest lap of the race. */
  isFastest: boolean;
}

/** Pick what lap time to show for a racer row in the live timing tower. */
export function selectRacerLapDisplay(
  lapTimes: readonly number[],
  overallFastest: number,
): RacerLapDisplay {
  if (lapTimes.length === 0) return { lastLap: null, isFastest: false };
  const lastLap = lapTimes[lapTimes.length - 1];
  let best = Infinity;
  for (let i = 0; i < lapTimes.length; i++) {
    if (lapTimes[i] < best) best = lapTimes[i];
  }
  const isFastest = Number.isFinite(overallFastest) && best <= overallFastest + 1e-6;
  return { lastLap, isFastest };
}

/** The track ribbon as an SVG path in minimap space, plus the fit and the start point. */
export function minimapOutline(track: DrivingRoute, samples = MAP_SAMPLES) {
  const xs = new Array<number>(samples);
  const zs = new Array<number>(samples);
  const out = { x: 0, z: 0, tx: 0, tz: 0 };
  for (let i = 0; i < samples; i++) {
    track.sampleAt(track.wrapS(track.startS + (track.length * i) / samples), out);
    xs[i] = out.x;
    zs[i] = out.z;
  }
  const branchPts: { x: number; z: number }[][] = [];
  const allX = [...xs];
  const allZ = [...zs];
  if (track instanceof NetworkRoute && track.legalSplits.length > 0) {
    for (const split of track.legalSplits) {
      const pts: { x: number; z: number }[] = [];
      for (let k = 0; k < 48; k++) {
        track.sampleBranchAt(split.id, (split.branchLength * k) / 47, out);
        pts.push({ x: out.x, z: out.z });
        allX.push(out.x);
        allZ.push(out.z);
      }
      branchPts.push(pts);
    }
  }
  const fit = fitMinimap(allX, allZ, MAP_SIZE, MAP_PAD);
  let d = '';
  for (let i = 0; i < samples; i++) {
    d += `${i ? 'L' : 'M'}${minimapX(fit, xs[i]).toFixed(1)} ${minimapY(fit, zs[i]).toFixed(1)}`;
  }
  const branches = branchPts.map((pts) =>
    pts.map((pt, k) => `${k ? 'L' : 'M'}${minimapX(fit, pt.x).toFixed(1)} ${minimapY(fit, pt.z).toFixed(1)}`).join(''),
  );
  return { d: d + 'Z', branches, fit, startX: minimapX(fit, xs[0]), startY: minimapY(fit, zs[0]) };
}

export function rankGain(previous: number | null, current: number, live: boolean) {
  return live && previous !== null ? Math.max(0, previous - current) : 0;
}

export function improvedLap(times: readonly number[]) {
  const last = times[times.length - 1];
  if (!(last > 0)) return 0;
  let best = Infinity;
  for (let i = 0; i < times.length - 1; i++) if (times[i] > 0) best = Math.min(best, times[i]);
  return Number.isFinite(best) ? Math.max(0, Math.round(best * 100) - Math.round(last * 100)) : 0;
}
