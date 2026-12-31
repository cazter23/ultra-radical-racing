// Pure, Node-safe shared race presentation timeline for circuit motion rigs and landmark audio.
// Drives subtle later-lap visual variations while guaranteeing Lap 1 always presents the full
// iconic landmark and shared views (split-screen, online) read one deterministic timeline.
import type { RaceState } from '../game/systems/race';

/** Shared race presentation snapshot populated once per frame (zero allocations). */
export interface RacePresentation {
  /** Shared world clock in seconds. */
  time: number;
  /** 1-based lead-car lap driving shared-scene presentation (>= 1; always 1 during countdown/Lap 1). */
  lap: number;
  /** Total configured laps in the race (>= 1). */
  totalLaps: number;
  /** Lead car's normalized 0..1 progress through the current lap. */
  lapProgress: number;
  /** Number of laps beyond Lap 1 (0 on Lap 1, 1 on Lap 2, 2 on Lap 3, ...). */
  laterLap: number;
  /** Smooth 0..1 ramp for later-lap variation (strictly 0 on Lap 1; smoothly enters on Lap 2+). */
  lapBlend: number;
  /** True on the final lap of a multi-lap race (`totalLaps > 1 && lap >= totalLaps`). */
  finalLap: boolean;
}

export type PresentationRaceSource = Pick<RaceState, 'phase' | 'standings'>;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth01 = (v: number) => {
  const c = clamp01(v);
  return c * c * (3 - 2 * c);
};

/** Creates a reusable Lap 1 presentation snapshot (suitable for tests & preallocation). */
export function createRacePresentation(lap = 1, totalLaps = 3, lapProgress = 0.5, time = 0): RacePresentation {
  const safeLap = Math.max(1, Math.floor(lap));
  const safeTotal = Math.max(1, Math.floor(totalLaps));
  const laterLap = Math.max(0, safeLap - 1);
  const clampedProg = clamp01(lapProgress);
  const lapBlend = laterLap === 0 ? 0 : laterLap === 1 ? smooth01(clampedProg / 0.08) : 1;
  return {
    time,
    lap: safeLap,
    totalLaps: safeTotal,
    lapProgress: clampedProg,
    laterLap,
    lapBlend,
    finalLap: safeTotal > 1 && safeLap >= safeTotal,
  };
}

/**
 * Populates `out` from the shared race standings so split-screen and networked views share one
 * deterministic presentation timeline. During countdown or when `race` is absent, holds Lap 1.
 */
export function sampleRacePresentationInto(
  time: number,
  race: PresentationRaceSource | null | undefined,
  trackLength: number,
  totalLaps: number | null,
  out: RacePresentation,
): RacePresentation {
  const safeTotal = totalLaps === null ? 0 : Math.max(1, Math.round(totalLaps || 1));
  out.time = time;
  out.totalLaps = safeTotal;
  if (!race || race.phase === 'countdown' || !race.standings.length) {
    out.lap = 1;
    out.lapProgress = 0;
    out.laterLap = 0;
    out.lapBlend = 0;
    out.finalLap = false;
    return out;
  }
  const leader = race.standings[0];
  const lap = Math.max(1, Math.floor(leader.lap || 1));
  const len = Math.max(1, trackLength);
  const rawProgress = leader.progress >= 0 ? (leader.progress % len) / len : 0;
  const lapProgress = clamp01(rawProgress);
  const laterLap = Math.max(0, lap - 1);
  out.lap = lap;
  out.lapProgress = lapProgress;
  out.laterLap = laterLap;
  out.lapBlend = laterLap === 0 ? 0 : laterLap === 1 ? smooth01(lapProgress / 0.08) : 1;
  out.finalLap = safeTotal > 1 && lap >= safeTotal;
  return out;
}

/**
 * Convenience helper for motion rigs: returns `0` on Lap 1 (or when `presentation` is omitted),
 * smoothly ramps to `0.65..1` on Lap 2, and peaks at `1.0` on Lap 3+.
 */
export function laterLapFactor(presentation?: RacePresentation): number {
  if (!presentation || presentation.laterLap <= 0) return 0;
  const tier = presentation.laterLap >= 2 || presentation.finalLap ? 1 : 0.72;
  return tier * clamp01(presentation.lapBlend);
}
