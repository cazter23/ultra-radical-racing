import { getCar, ROSTER, type CarClassId } from '../car/cars';
import { TUNE_SLOTS, type CarLoadout } from '../car/customization';
import type { RaceDifficulty } from '../ai/aiConfig';
import { gridSlot } from '../game/grid';
import { defaultRaceSetup, type RaceEntrant, type RaceMode, type RaceSetup } from '../game/raceSetup';
import { selectRivals } from '../game/rivals';
import { LOOK_PRESET_IDS, type LookPresetId } from '../render/lookPresets';
import { getTrackDef, type TrackDef } from '../tracks/registry';

export interface ClassRestriction { allowedClasses?: readonly string[] }
export interface EventDef extends ClassRestriction {
  id: string;
  name: string;
  fixed: Partial<RaceSetup>;
  reward?: unknown;
}
export const EVENTS: EventDef[] = [];

export const CAR_CLASSES: { id: CarClassId; name: string; order: number }[] = [
  { id: 'street', name: 'Street', order: 0 },
  { id: 'tuner', name: 'Tuner', order: 1 },
  { id: 'super', name: 'Super', order: 2 },
];

export function classesFor(...rules: ClassRestriction[]) {
  return CAR_CLASSES.filter(c => rules.every(r => !r.allowedClasses || r.allowedClasses.includes(c.id)))
    .sort((a, b) => a.order - b.order);
}
export function carsFor(id: string) {
  return ROSTER.map(getCar).filter(car => car.class === id);
}

export interface ModeOption<T = unknown> {
  readonly key: string;
  readonly name: string;
  readonly values: readonly T[];
  readonly default: T;
  readonly help?: string;
  format?(value: T): string;
  available?(track: TrackDef): boolean;
}

/** Standard option keys used by the built-in `'race'` mode. */
export interface Options {
  laps: number;
  difficulty: RaceDifficulty;
  rivals: number;
  look: LookPresetId;
}

export type ModeOptionValues = Record<string, unknown>;

export interface Choices {
  trackId: string;
  players: { index: number; loadout: CarLoadout }[];
  options: Partial<ModeOptionValues>;
}
export interface Mode extends ClassRestriction {
  id: RaceMode;
  name: string;
  description: string;
  steps: readonly ('track' | 'car' | 'options')[];
  options: readonly ModeOption[];
  /** Whether the solo options screen shows the Payout & Risk card and option deltas (defaults to true). */
  readonly showRiskCard?: boolean;
  defaultsFor(track: TrackDef): ModeOptionValues;
  toRaceSetup(choices: Choices): RaceSetup;
}

const TUNE_TIER_SUFFIXES = ['stock', 'street', 'pro', 'radical'] as const;
const TIER_MAP: Record<string, number> = { stock: 0, street: 1, pro: 2, radical: 3 };
function playerTuneTier(slots: Record<string, string>): number {
  let sum = 0;
  for (const key of TUNE_SLOTS) {
    const suffix = slots[key]?.split(':')[1] ?? 'stock';
    sum += TIER_MAP[suffix] ?? 0;
  }
  return Math.round(sum / TUNE_SLOTS.length);
}

export const MODES: Mode[] = [{
  id: 'race', name: 'Race', description: 'Choose a circuit and take on the field.',
  steps: ['track', 'car', 'options'],
  options: [
    { key: 'laps', name: 'Laps', values: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], default: 3 },
    { key: 'difficulty', name: 'Difficulty', values: ['easy', 'normal', 'hard'], default: 'normal' },
    { key: 'rivals', name: 'Rivals', values: [0, 1, 2, 3, 4, 5, 6, 7], default: 5 },
    { key: 'look', name: 'Time of day', values: LOOK_PRESET_IDS, default: 'night' },
  ],
  defaultsFor(track) {
    const defaults = Object.fromEntries(this.options.map(o => [o.key, o.default]));
    return { ...defaults, laps: track.defaultLaps, look: track.defaultLook ?? defaults.look };
  },
  toRaceSetup({ trackId, players, options }) {
    const track = getTrackDef(trackId);
    const merged = { ...this.defaultsFor(track), ...options };
    const laps = typeof merged.laps === 'number' ? merged.laps : track.defaultLaps;
    const difficulty: RaceDifficulty = merged.difficulty === 'easy' || merged.difficulty === 'hard' ? merged.difficulty : 'normal';
    const rivals = typeof merged.rivals === 'number' ? merged.rivals : 5;
    const look = (typeof merged.look === 'string' && LOOK_PRESET_IDS.includes(merged.look as LookPresetId)
      ? merged.look
      : (track.defaultLook ?? 'night')) as LookPresetId;
    const setup = defaultRaceSetup({
      trackId, mode: this.id, laps, difficulty, look,
    });
    const rawClass = players[0] ? getCar(players[0].loadout.carId).class : 'street';
    const playerClass: CarClassId = CAR_CLASSES.find(c => c.id === rawClass)?.id ?? 'street';
    const playerTier = players[0] ? playerTuneTier(players[0].loadout.slots) : 0;
    const pickedRivals = selectRivals({ count: rivals, carClass: playerClass });
    const rivalCount = pickedRivals.length;
    const total = rivalCount + players.length;
    const rivalEntrants: RaceEntrant[] = pickedRivals.map((rival, i) => {
      const slot = gridSlot(i, total, 0, players.length);
      const rivalCarId = rival.cars[playerClass];
      const isFrontRival = i >= Math.max(0, rivalCount - 2);
      const tier = difficulty === 'easy'
        ? Math.max(0, playerTier - 1)
        : difficulty === 'hard'
          ? Math.min(3, Math.max(isFrontRival ? 2 : 1, playerTier + 1))
          : playerTier;
      const suffix = TUNE_TIER_SUFFIXES[tier];
      return {
        driver: { ai: { skill: slot.skill, style: rival.style } },
        rivalId: rival.id,
        label: rival.name,
        crewNumber: rival.number,
        carId: rivalCarId,
        loadout: {
          carId: rivalCarId,
          slots: {
            ...rival.visualSlots,
            ...Object.fromEntries(TUNE_SLOTS.map(slot => [slot, `${slot}:${suffix}`])),
          },
        },
      };
    });
    setup.entrants = rivalEntrants;
    for (const { index, loadout } of players) {
      setup.entrants.push({ driver: 'player', playerIndex: index, carId: loadout.carId,
        loadout: { carId: loadout.carId, slots: { ...loadout.slots } } });
    }
    return setup;
  },
}];
