import { getCar, ROSTER } from '../car/cars';
import type { CarLoadout } from '../car/customization';
import type { RaceDifficulty } from '../ai/aiConfig';
import { defaultRaceSetup, type RaceMode, type RaceSetup } from '../game/raceSetup';
import type { TrackDef } from '../tracks/registry';

interface ClassRestriction { allowedClasses?: readonly string[] }
export interface EventDef extends ClassRestriction {
  id: string;
  name: string;
  fixed: Partial<RaceSetup>;
  reward?: unknown;
}
export const EVENTS: EventDef[] = [];

export const CAR_CLASSES: { id: string; name: string; order: number }[] = [
  { id: 'street', name: 'Street', order: 0 },
];

export function classesFor(...rules: ClassRestriction[]) {
  return CAR_CLASSES.filter(c => rules.every(r => !r.allowedClasses || r.allowedClasses.includes(c.id)))
    .sort((a, b) => a.order - b.order);
}
export function carsFor(id: string) {
  return ROSTER.map(getCar).filter(car => car.class === id);
}

export interface Options {
  laps: number;
  traffic: boolean;
  difficulty: RaceDifficulty;
  rivals: number;
}
type Option = { [K in keyof Options]: {
  key: K;
  name: string;
  values: readonly Options[K][];
  default: Options[K];
  available?: (track: TrackDef) => boolean;
} }[keyof Options];

export interface Choices {
  trackId: string;
  players: { index: number; loadout: CarLoadout }[];
  options: Partial<Options>;
}
export interface Mode extends ClassRestriction {
  id: RaceMode;
  name: string;
  description: string;
  steps: readonly ('track' | 'car' | 'options')[];
  options: readonly Option[];
  toRaceSetup(choices: Choices): RaceSetup;
}

export const MODES: Mode[] = [{
  id: 'race', name: 'Race', description: 'Choose a circuit and take on the field.',
  steps: ['track', 'car', 'options'],
  options: [
    { key: 'laps', name: 'Laps', values: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], default: 3 },
    { key: 'traffic', name: 'Traffic', values: [false, true], default: false, available: t => t.traffic.allowed },
    { key: 'difficulty', name: 'Difficulty', values: ['easy', 'normal', 'hard'], default: 'normal' },
    { key: 'rivals', name: 'Rivals', values: [0, 1, 2, 3, 4, 5], default: 5 },
  ],
  toRaceSetup({ trackId, players, options }) {
    const defaults = Object.fromEntries(this.options.map(o => [o.key, o.default])) as unknown as Options;
    const { laps, difficulty, traffic, rivals } = { ...defaults, ...options };
    const setup = defaultRaceSetup({ trackId, mode: this.id, laps, difficulty, traffic: { enabled: traffic, densityMul: 1 } });
    setup.entrants = setup.entrants.filter(e => e.driver !== 'player').slice(0, rivals);
    for (const { index, loadout } of players) {
      setup.entrants.push({ driver: 'player', playerIndex: index, carId: loadout.carId,
        loadout: { carId: loadout.carId, slots: { ...loadout.slots } } });
    }
    return setup;
  },
}];
