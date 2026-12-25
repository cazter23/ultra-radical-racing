// Node-safe Track Aces progression (docs/TRACK_ACES_SPEC.md §3): 3-pip Turf Rep, crowns, the VEX and
// KURO gates, rival W-L records and Ace spoil unlocks. Pure functions over `GarageState`; no storage here
// (garage.ts persists the `turf` and `rivalRecords` fields).
import type { RaceDifficulty } from '../ai/aiConfig';
import { getRival, type CarClassId } from '../game/rivals';
import { getTurf, TURF_REP_MAX, TURFS, turfOfAce, type TurfDef } from '../game/turf';
import { isUnlocked, unlockKey, type ContentKind } from './access';
import type { CircuitTurfProgress, GarageState, RivalRecord, TurfStatus } from './garage';

const DIFFICULTIES: readonly RaceDifficulty[] = ['easy', 'normal', 'hard'];
const CLASSES: readonly CarClassId[] = ['street', 'tuner', 'super'];

/** Rep pips by finishing position (P1/P2/P3). */
export const REP_BY_POSITION: readonly number[] = [3, 2, 1];
export const REP_BENCHMARK = 2;
export const REP_CLEAN = 1;

// --- Defaults & persistence sanitizers ---------------------------------------------------------

function freshProgress(): CircuitTurfProgress {
  return { rep: 0, calloutUnlocked: false, claimed: false, duelAttempts: 0, duelWins: 0 };
}

export function defaultTurf(): Record<string, CircuitTurfProgress> {
  const turf: Record<string, CircuitTurfProgress> = {};
  for (const t of TURFS) turf[t.trackId] = freshProgress();
  return turf;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function count(value: unknown, max = Number.MAX_SAFE_INTEGER): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.min(max, Math.floor(value)) : 0;
}

/** Rebuilds all 8 circuits from untrusted JSON; unknown tracks and malformed fields fall back to defaults. */
export function loadTurf(raw: unknown): Record<string, CircuitTurfProgress> {
  const turf = defaultTurf();
  if (!isObject(raw)) return turf;
  for (const t of TURFS) {
    const saved = raw[t.trackId];
    if (!isObject(saved)) continue;
    const p = turf[t.trackId];
    p.rep = count(saved.rep, TURF_REP_MAX);
    p.claimed = saved.claimed === true;
    p.calloutUnlocked = saved.calloutUnlocked === true || p.claimed;
    p.duelAttempts = count(saved.duelAttempts);
    p.duelWins = Math.min(count(saved.duelWins), p.duelAttempts);
    if (p.claimed) {
      p.duelAttempts = Math.max(p.duelAttempts, 1);
      p.duelWins = Math.max(p.duelWins, 1);
    }
    if (DIFFICULTIES.includes(saved.claimedDifficulty as RaceDifficulty)) {
      p.claimedDifficulty = saved.claimedDifficulty as RaceDifficulty;
    }
    if (CLASSES.includes(saved.claimedCarClass as CarClassId)) {
      p.claimedCarClass = saved.claimedCarClass as CarClassId;
    }
    if (typeof saved.bestDuelMarginSec === 'number' && Number.isFinite(saved.bestDuelMarginSec) && saved.bestDuelMarginSec >= 0) {
      p.bestDuelMarginSec = saved.bestDuelMarginSec;
    }
  }
  return turf;
}

export function loadRivalRecords(raw: unknown): Record<string, RivalRecord> {
  const records: Record<string, RivalRecord> = {};
  if (!isObject(raw)) return records;
  for (const [id, saved] of Object.entries(raw)) {
    if (!getRival(id) || !isObject(saved)) continue;
    const wins = count(saved.wins);
    const losses = count(saved.losses);
    records[id] = { racesAgainst: Math.max(count(saved.racesAgainst), wins + losses), wins, losses };
  }
  return records;
}

// --- Crowns, gates, status ---------------------------------------------------------------------

function progressOf(state: GarageState, trackId: string): CircuitTurfProgress | undefined {
  if (!getTurf(trackId)) return undefined;
  return state.turf[trackId] ??= freshProgress();
}

/** Claimed Aces among C1-C7 (0..7). KURO's own claim is the finale and isn't a crown toward any gate. */
export function crownCount(state: GarageState): number {
  let crowns = 0;
  for (const t of TURFS) {
    if (t.circuit <= 7 && state.turf[t.trackId]?.claimed) crowns++;
  }
  return crowns;
}

/** True when enough crowns are held for this circuit's Ace to be reachable at all. */
export function isTurfGateOpen(state: GarageState, trackId: string): boolean {
  const turf = getTurf(trackId);
  return !!turf && crownCount(state) >= turf.minCrowns;
}

export function turfStatus(state: GarageState, trackId: string): TurfStatus | undefined {
  const turf = getTurf(trackId);
  const p = progressOf(state, trackId);
  if (!turf || !p) return undefined;
  if (p.claimed) return 'claimed';
  if (!isTurfGateOpen(state, trackId)) return 'locked';
  return p.calloutUnlocked ? 'callout' : 'building';
}

/**
 * Brings derived state in line with the crowns: opens callouts whose gate and rep are met (VEX at 3 crowns,
 * KURO at 7 with no rep needed) and grants the spoils of every claimed Ace. Idempotent.
 * Returns the track ids whose callout opened during this call.
 */
export function syncTurf(state: GarageState): string[] {
  const opened: string[] = [];
  for (const t of TURFS) {
    const p = progressOf(state, t.trackId)!;
    if (p.claimed) {
      p.calloutUnlocked = true;
      unlockAceSpoils(state, t.trackId);
    } else if (!p.calloutUnlocked && isTurfGateOpen(state, t.trackId) && (!t.requiresRep || p.rep >= TURF_REP_MAX)) {
      p.calloutUnlocked = true;
      opened.push(t.trackId);
    }
  }
  return opened;
}

// --- Spoils ------------------------------------------------------------------------------------

function spoilKind(id: string): ContentKind {
  return id.startsWith('paint:') ? 'paint' : 'part';
}

/** Grants the exclusive cosmetics of `trackId`'s Ace. Returns the ids that weren't accessible before. */
export function unlockAceSpoils(state: GarageState, trackId: string): string[] {
  const granted: string[] = [];
  for (const id of getTurf(trackId)?.spoils ?? []) {
    const kind = spoilKind(id);
    if (isUnlocked(kind, id, state)) continue;
    state.unlockedIds.push(unlockKey(kind, id));
    granted.push(id);
  }
  return granted;
}

// --- Rep math ----------------------------------------------------------------------------------

export interface TurfRepAward {
  pips: number;
  position: number;
  benchmark: number;
  clean: number;
}

/** Pips for one finished race, before the 3-pip cap: P1/P2/P3 = 3/2/1, benchmark lap +2, no wall hits +1. */
export function turfRepAward(opts: { position: number; beatBenchmark: boolean; wallHits: number }): TurfRepAward {
  const position = Number.isInteger(opts.position) ? (REP_BY_POSITION[opts.position - 1] ?? 0) : 0;
  const benchmark = opts.beatBenchmark ? REP_BENCHMARK : 0;
  const clean = opts.wallHits === 0 ? REP_CLEAN : 0;
  return { pips: position + benchmark + clean, position, benchmark, clean };
}

function bestLap(lapTimes: readonly number[]): number | undefined {
  let best: number | undefined;
  for (const t of lapTimes) {
    if (Number.isFinite(t) && t > 0 && (best === undefined || t < best)) best = t;
  }
  return best;
}

// --- Rival W-L ---------------------------------------------------------------------------------

export interface RivalFinish {
  id: string;
  /** Final standing (1 = first). */
  position: number;
}

/** Records a head-to-head against each known rival once. Unknown ids and duplicates are ignored. */
export function recordRivalResults(state: GarageState, playerPosition: number, rivals: readonly RivalFinish[]): void {
  if (!Number.isInteger(playerPosition) || playerPosition < 1) return;
  const seen = new Set<string>();
  for (const rival of rivals) {
    if (seen.has(rival.id) || !getRival(rival.id) || !Number.isInteger(rival.position) || rival.position === playerPosition) continue;
    seen.add(rival.id);
    const record = state.rivalRecords[rival.id] ??= { racesAgainst: 0, wins: 0, losses: 0 };
    record.racesAgainst++;
    if (playerPosition < rival.position) record.wins++;
    else record.losses++;
  }
}

// --- Race & duel results -----------------------------------------------------------------------

export interface TurfRaceInput {
  trackId: string;
  carClass: CarClassId;
  /** Player's final position (1 = first). */
  position: number;
  /** Null when the player didn't finish: no Turf Rep, but rival records still update. */
  finishTime: number | null;
  lapTimes: readonly number[];
  wallHits: number;
  rivals: readonly RivalFinish[];
}

export interface TurfRaceOutcome {
  repGained: number;
  rep: number;
  beatBenchmark: boolean;
  calloutOpened: boolean;
  status?: TurfStatus;
}

/**
 * Applies one finished regular race: rival W-L on every circuit, Turf Rep on circuits drawn out by rep
 * (C1-C7). C7 banks rep from the start so VEX's callout opens the moment the third crown lands; C8 earns none.
 */
export function recordTurfRace(state: GarageState, input: TurfRaceInput): TurfRaceOutcome {
  recordRivalResults(state, input.position, input.rivals);
  const turf = getTurf(input.trackId);
  const p = progressOf(state, input.trackId);
  const finished = typeof input.finishTime === 'number' && Number.isFinite(input.finishTime) && input.finishTime > 0;
  if (!turf || !p || !turf.requiresRep || !finished) {
    return { repGained: 0, rep: p?.rep ?? 0, beatBenchmark: false, calloutOpened: false, status: turfStatus(state, input.trackId) };
  }

  const best = bestLap(input.lapTimes);
  const beatBenchmark = best !== undefined && best < turf.benchmarkLapSec[input.carClass];
  const award = turfRepAward({ position: input.position, beatBenchmark, wallHits: input.wallHits });
  const before = p.rep;
  p.rep = Math.min(TURF_REP_MAX, before + award.pips);
  const calloutOpened = syncTurf(state).includes(turf.trackId);
  return {
    repGained: p.rep - before,
    rep: p.rep,
    beatBenchmark,
    calloutOpened,
    status: turfStatus(state, turf.trackId),
  };
}

export interface AceDuelInput {
  trackId: string;
  won: boolean;
  carClass: CarClassId;
  difficulty: RaceDifficulty;
  /** Winning margin in seconds, when known. */
  marginSec?: number;
}

export interface AceDuelOutcome {
  /** This win took the crown for the first time. */
  newlyClaimed: boolean;
  /** Spoil ids that became available now. */
  spoils: string[];
  /** Circuits whose callout opened because of this result (e.g. C7 at 3 crowns, C8 at 7). */
  newCallouts: string[];
  crowns: number;
}

/** Applies an Ace duel result. Returns null unless the circuit's callout is open (or already claimed, for rematches). */
export function recordAceDuel(state: GarageState, input: AceDuelInput): AceDuelOutcome | null {
  const turf = getTurf(input.trackId);
  const p = progressOf(state, input.trackId);
  const status = turfStatus(state, input.trackId);
  if (!turf || !p || (status !== 'callout' && status !== 'claimed')) return null;

  p.duelAttempts++;
  recordRivalResults(state, input.won ? 1 : 2, [{ id: turf.aceId, position: input.won ? 2 : 1 }]);
  let newlyClaimed = false;
  let spoils: string[] = [];
  if (input.won) {
    p.duelWins++;
    const margin = input.marginSec;
    if (typeof margin === 'number' && Number.isFinite(margin) && margin >= 0 && margin > (p.bestDuelMarginSec ?? -1)) {
      p.bestDuelMarginSec = margin;
    }
    if (!p.claimed) {
      p.claimed = true;
      p.claimedDifficulty = input.difficulty;
      p.claimedCarClass = input.carClass;
      newlyClaimed = true;
    }
    spoils = unlockAceSpoils(state, turf.trackId);
  }
  const newCallouts = syncTurf(state);
  return { newlyClaimed, spoils, newCallouts, crowns: crownCount(state) };
}

/** The Ace profile's turf, for UI/HUD lookups. */
export function turfForRival(rivalId: string): TurfDef | undefined {
  return turfOfAce(rivalId);
}
