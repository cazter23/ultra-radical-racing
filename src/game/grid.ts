import { AI } from '../ai/aiConfig';
import { LEGACY_START_S } from '../track/LegacyLoop';

export interface GridSlot {
  s: number; // track distance (unwrapped; wrap with Track.wrapS)
  lane: number; // lateral offset, + = right
  isPlayer: boolean;
  aiLane: number; // AI's preferred racing lane
  skill: number; // AI's share of max speed
}

/** 2-wide staggered grid behind the start line; the player starts at the back. */
// Default preserves the frozen flatScenarios harness; runtime callers always pass their route start.
export function gridSlot(k: number, total = AI.count + 1, startS = LEGACY_START_S): GridSlot {
  const row = Math.floor(k / 2);
  const col = k % 2;
  const lane = col ? 4.5 : -4.5;
  const isPlayer = k === total - 1;
  return {
    s: startS - 14 - row * 12 - col * 6,
    lane,
    isPlayer,
    aiLane: isPlayer ? lane : lane * 0.8,
    skill: isPlayer ? 1 : 0.88 + (k / AI.count) * 0.1,
  };
}
