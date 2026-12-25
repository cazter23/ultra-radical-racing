// Node-safe Track Aces data (docs/TRACK_ACES_SPEC.md §2-3): which crew owns each circuit, its Ace,
// the Ace's Choice duel rule, per-class benchmark lap times and the exclusive cosmetic spoils.
// Pure data and lookups only: persistence and rep math live in meta/turf.ts.
import type { CrewDefinition } from '../car/crews';
import type { LookPresetId } from '../render/lookPresets';
import type { CarClassId } from './rivals';

export type AceDuelRuleId = 'sprint' | 'gap' | 'clean-line' | 'express';

export interface AceDuelRule {
  readonly id: AceDuelRuleId;
  /** HUD / VS card one-liner. */
  readonly label: string;
  /** Race length; for `gap` this is the lap cap. */
  readonly laps: number;
  /** Gap Battle: metres ahead/behind for an instant win/loss. */
  readonly gapTargetM?: number;
  /** Clean Line: fraction of the nitro tank drained per wall hit. */
  readonly wallNitroPenalty?: number;
  /** Express: multiplier on nitro recharge for both cars. */
  readonly nitroGainScale?: number;
  /** Disable bounded rubber-band catch-up (KURO). */
  readonly disableCatchup?: boolean;
  /** Pure Sprint on a split circuit: the grid favours split choice. */
  readonly splitBias?: boolean;
}

export interface TurfDef {
  readonly trackId: string;
  /** 1..8, matches the C-number. */
  readonly circuit: number;
  /** Home crew for C1-C6; undefined for the Lone Wolf circuits. */
  readonly crewId?: CrewDefinition['id'];
  readonly turfName: string;
  readonly aceId: string;
  readonly rule: AceDuelRule;
  readonly look: LookPresetId;
  /** Crowns (claimed C1-C7 Aces) needed before this circuit's Ace can be called out. */
  readonly minCrowns: number;
  /** True when the Ace is drawn out by 3/3 Turf Rep; false when crowns alone open the callout (KURO). */
  readonly requiresRep: boolean;
  /** Minimum hidden tune stage the Ace runs (Ace tune parity, milestone 2). */
  readonly minTuneStage: 1 | 2 | 3;
  /** Best-lap targets (s) per car class; beating one earns +2 Turf Rep. Provisional until milestone 5. */
  readonly benchmarkLapSec: Readonly<Record<CarClassId, number>>;
  /** Exclusive cosmetic ids (`CUSTOM_SLOTS` option ids) unlocked by beating the Ace. */
  readonly spoils: readonly string[];
}

export const TURF_REP_MAX = 3;
export const VEX_CROWNS = 3;
export const KURO_CROWNS = 7;

const sprint: AceDuelRule = { id: 'sprint', label: 'PURE SPRINT · 3 LAPS', laps: 3 };
const gap75: AceDuelRule = { id: 'gap', label: 'GAP BATTLE · 75M', laps: 4, gapTargetM: 75 };
const cleanLine: AceDuelRule = {
  id: 'clean-line', label: 'CLEAN LINE · WALLS DRAIN NITRO', laps: 3, wallNitroPenalty: 0.35,
};

export const TURFS: readonly TurfDef[] = [
  {
    trackId: 'c1-shinkai-bay', circuit: 1, crewId: 'apex', turfName: 'APEX//01', aceId: 'ren',
    rule: sprint, look: 'night', minCrowns: 0, requiresRep: true, minTuneStage: 1,
    benchmarkLapSec: { street: 60.2, tuner: 55.2, super: 50.0 },
    spoils: ['livery:apex', 'rim:anodized-cyan'],
  },
  {
    trackId: 'c2-kurogane-ridge', circuit: 2, crewId: 'kurogane', turfName: 'KUROGANE', aceId: 'takumi',
    rule: gap75, look: 'night', minCrowns: 0, requiresRep: true, minTuneStage: 1,
    benchmarkLapSec: { street: 64.8, tuner: 59.4, super: 53.8 },
    spoils: ['livery:kurogane', 'rim:bronze'],
  },
  {
    trackId: 'c3-minato-interchange', circuit: 3, crewId: 'voltage', turfName: 'VOLT//09', aceId: 'tora',
    rule: { ...sprint, label: 'PURE SPRINT · SPLIT BIAS', splitBias: true },
    look: 'daylight', minCrowns: 0, requiresRep: true, minTuneStage: 1,
    benchmarkLapSec: { street: 66.8, tuner: 61.3, super: 55.5 },
    spoils: ['livery:voltage', 'glow:lime'],
  },
  {
    trackId: 'c4-arashi-dam', circuit: 4, crewId: 'redshift', turfName: 'REDSHIFT', aceId: 'mika',
    rule: gap75, look: 'dusk', minCrowns: 0, requiresRep: true, minTuneStage: 1,
    benchmarkLapSec: { street: 61.8, tuner: 56.7, super: 51.3 },
    spoils: ['livery:redshift', 'rim:bronze-lip'],
  },
  {
    trackId: 'c5-yotsuba-metro', circuit: 5, crewId: 'pixel', turfName: 'PIXEL RIOT', aceId: 'yuzu',
    rule: cleanLine, look: 'goldenHour', minCrowns: 0, requiresRep: true, minTuneStage: 1,
    benchmarkLapSec: { street: 50.5, tuner: 46.3, super: 41.9 },
    spoils: ['livery:pixel', 'glow:magenta'],
  },
  {
    trackId: 'c6-tatsumi-wangan', circuit: 6, crewId: 'wangan', turfName: 'WANGAN//X', aceId: 'akira',
    rule: {
      id: 'express', label: 'EXPRESS DUEL · FAST NITRO', laps: 3, nitroGainScale: 1.35,
    },
    look: 'night', minCrowns: 0, requiresRep: true, minTuneStage: 1,
    benchmarkLapSec: { street: 71.6, tuner: 65.6, super: 59.4 },
    spoils: ['livery:wangan', 'glow:blue'],
  },
  {
    trackId: 'c7-sakuragi-canal', circuit: 7, turfName: 'LONE WOLF', aceId: 'vex',
    rule: cleanLine, look: 'daylight', minCrowns: VEX_CROWNS, requiresRep: true, minTuneStage: 2,
    benchmarkLapSec: { street: 58.6, tuner: 53.8, super: 48.7 },
    spoils: ['paint:liquid-titanium', 'finish:chrome'],
  },
  {
    trackId: 'c8-kazan-steelworks', circuit: 8, turfName: 'LONE WOLF', aceId: 'kuro',
    rule: {
      id: 'gap', label: 'FINAL GAP BATTLE · 100M', laps: 4, gapTargetM: 100, disableCatchup: true,
    },
    look: 'dusk', minCrowns: KURO_CROWNS, requiresRep: false, minTuneStage: 3,
    benchmarkLapSec: { street: 64.5, tuner: 59.2, super: 53.6 },
    spoils: ['livery:full-carbon', 'finish:matte'],
  },
];

const BY_TRACK = new Map<string, TurfDef>(TURFS.map(t => [t.trackId, t]));
const BY_ACE = new Map<string, TurfDef>(TURFS.map(t => [t.aceId, t]));
const BY_SPOIL = new Map<string, TurfDef>(TURFS.flatMap(t => t.spoils.map(id => [id, t] as const)));

export function getTurf(trackId: string | undefined): TurfDef | undefined {
  return trackId ? BY_TRACK.get(trackId) : undefined;
}

/** Turf whose Ace is `aceId`. */
export function turfOfAce(aceId: string | undefined): TurfDef | undefined {
  return aceId ? BY_ACE.get(aceId) : undefined;
}

/** Turf that owns the Ace spoil `id`, or undefined when `id` is an ordinary cosmetic. */
export function turfOfSpoil(id: string): TurfDef | undefined {
  return BY_SPOIL.get(id);
}

export function benchmarkLapFor(trackId: string, carClass: CarClassId): number | undefined {
  return getTurf(trackId)?.benchmarkLapSec[carClass];
}

/** The six crew circuits whose Home Crew biases the regular grid. */
export function homeCrewOf(trackId: string | undefined): CrewDefinition['id'] | undefined {
  return getTurf(trackId)?.crewId;
}
