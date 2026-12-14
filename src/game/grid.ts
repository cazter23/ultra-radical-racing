import { AI } from '../ai/aiConfig';

export interface GridSlot {
  s: number; // track distance (unwrapped; wrap with Track.wrapS)
  lane: number; // lateral offset, + = right
  isPlayer: boolean;
  aiLane: number; // AI's preferred racing lane
  skill: number; // AI's share of max speed
}

/** 2-wide staggered grid behind the start line; human players start at the back. */
/** `startS` is the route's start line (`track.startS`); required so no route silently gets another's. */
export function gridSlot(k: number, total: number, startS: number, humanCount = 1): GridSlot {
  const row = Math.floor(k / 2);
  const col = k % 2;
  const lane = col ? 4.5 : -4.5;
  const humans = Math.max(1, Math.min(total, humanCount));
  const isPlayer = humans === 1 ? k === total - 1 : k >= total - humans;
  const denom = humans === 1 ? AI.count : Math.max(AI.count, total - humans);
  return {
    s: startS - 14 - row * 12 - col * 6,
    lane,
    isPlayer,
    aiLane: isPlayer ? lane : lane * 0.8,
    skill: isPlayer ? 1 : 0.88 + (k / denom) * 0.1,
  };
}
