import { CUSTOM_SLOTS, defaultSlots, PAINTS, resolveLoadout, type CarLoadout, type CarMods, type PaintSpec, type UpgradeOption } from '../car/customization';
import { LOOK_PRESET_IDS, type LookPresetId } from '../render/lookPresets';
// Node-safe race setup: the single input describing a race (track, mode, laps, entrants,
// optional seed and autopilot flag). URL flags are a dev shortcut that builds a RaceSetup.
import { AI, type RaceDifficulty } from '../ai/aiConfig';
import { AIDriver } from '../ai/AIDriver';
import { getDrivingStyle, type DriverPersonality, type DrivingStyleId } from '../ai/personality';
import { CAR_COLORS } from '../car/carConfig';
import { CarPhysics } from '../car/CarPhysics';
import { getCar, type CarDef } from '../car/cars';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import type { DrivingRoute } from '../track/DrivingRoute';
import { DEFAULT_TRACK_ID, findTrackDef, getTrackDef } from '../tracks/registry';
import { gridSlot } from './grid';
import { RACE } from './raceConfig';
import { getRival, type CarClassId } from './rivals';
import { getTurf, type AceDuelRule, type AceDuelRuleId } from './turf';
import { createWorld, type CarEntity, type CarRole, type World } from './world';

export type { AceDuelRuleId };

export type RaceMode = 'race' | 'ace-duel';

/** Ace's Choice duel rules for a race (docs/TRACK_ACES_SPEC.md §4.1). Decided by the fixed-step `aceDuel` system. */
export interface AceDuelConfig {
  aceId: string;
  rule: AceDuelRuleId;
  /** Gap Battle: metres ahead/behind required for an instant win/loss. */
  gapTargetM?: number;
  /** Clean Line: fraction of a full nitro tank drained on each wall hit. */
  wallNitroPenalty?: number;
  /** Express: multiplier on nitro refills for both cars. */
  nitroGainScale?: number;
  /** Disable bounded rubber-band catch-up (KURO). */
  disableCatchup?: boolean;
}

export type EntrantDriver = 'player' | { ai: { skill: number; style?: DrivingStyleId; personality?: DriverPersonality } };

export interface RaceEntrant {
  driver: EntrantDriver;
  /** Omitted for legacy single-player setups. */
  playerIndex?: number;
  /** Display label for grids/HUD (e.g. `P1`, `P2`, peer name, or rival callsign). */
  label?: string;
  /** Roster id from `src/game/rivals.ts` for AI rivals. */
  rivalId?: string;
  /** Optional racing number for crew livery door panels and badges. */
  crewNumber?: string;
  /** Car registry id (src/car/cars.ts); omitted or unknown ids use the default car. */
  carId?: string;
  /** Optional paint hex; defaults to CAR_COLORS grid palette when omitted. */
  paint?: number;
  loadout?: CarLoadout;
}

export interface RaceSetup {
  trackId: string;
  mode: RaceMode;
  /** Competitive circuit planning preset; flat routes retain their original AI. */
  difficulty?: RaceDifficulty;
  /** Time-of-day look preset; defaults to 'daylight'. */
  look?: LookPresetId;
  laps: number;
  entrants: RaceEntrant[];
  /** Optional u32 seed: when provided, derives AI driver seeds/phases deterministically. */
  seed?: number;
  /** Dev/test flag: hands the player's car to AI (?autopilot) while keeping it as `world.player`. */
  autopilot?: boolean;
  /** Allow AI catch-up in multiplayer against the lead human (defaults to false). */
  mpCatchup?: boolean;
  /** Which human player index is locally controlled (`0` default; Multi-PC guests set their own). */
  localPlayerIndex?: number;
  /** Splitscreen arrangement when 2 local players share a screen (defaults to 'horizontal'). */
  /** Browser pad index per local seat. -1 leaves a seat keyboard-only. */
  localPads?: readonly number[];
  splitLayout?: 'horizontal' | 'vertical';
  /** Set for a Track Ace 1v1 (see `buildAceDuelSetup`); omitted in ordinary races. */
  aceDuel?: AceDuelConfig;
}

/** Default grid paint hex for entrant index `k` (reproduces today's CAR_COLORS assignment). */
export function defaultEntrantPaint(k: number, isPlayer: boolean): number {
  return isPlayer ? CAR_COLORS[0] : CAR_COLORS[(k % (CAR_COLORS.length - 1)) + 1];
}

/** Loadouts take precedence; legacy numeric paints remain gloss with the original grid fallback. */
export function entrantPaint(entrant: RaceEntrant, index: number): PaintSpec {
  return entrant.loadout ? resolveLoadout(entrant.loadout).paint
    : { base: entrant.paint ?? defaultEntrantPaint(index, entrant.driver === 'player'), finish: 'gloss' };
}

/** Builds today's default field: AI.count rivals + 1 player, skills from gridSlot, RACE.laps. */
export function defaultRaceSetup(overrides: Partial<RaceSetup> = {}): RaceSetup {
  const trackId = overrides.trackId ?? DEFAULT_TRACK_ID;
  const total = AI.count + 1;
  const entrants: RaceEntrant[] = overrides.entrants
    ? overrides.entrants.map((e) => ({ ...e }))
    : Array.from({ length: total }, (_, k) => {
        const slot = gridSlot(k, total, 0);
        return {
          driver: slot.isPlayer ? 'player' : { ai: { skill: slot.skill } },
          ...(slot.isPlayer ? { playerIndex: 0 } : {}),
          paint: defaultEntrantPaint(k, slot.isPlayer),
          ...(!slot.isPlayer ? { loadout: { carId: 'default', slots: { paint: PAINTS[(k + 1) % PAINTS.length].id } } } : {}),
        };
      });

  return {
    trackId,
    mode: overrides.mode ?? 'race',
    difficulty: overrides.difficulty ?? 'normal',
    ...(overrides.look ? { look: overrides.look } : {}),
    laps: overrides.laps ?? RACE.laps,
    entrants,
    ...(overrides.seed !== undefined ? { seed: overrides.seed } : {}),
    ...(overrides.autopilot !== undefined ? { autopilot: overrides.autopilot } : {}),
  };
}

/** Parses URL query parameters (?track, ?difficulty, ?laps, ?autopilot, ?seed) into a RaceSetup. */
export function raceSetupFromSearch(search: string): RaceSetup {
  const params = new URLSearchParams(search);
  const trackParam = params.get('track');
  const trackDef = (trackParam && findTrackDef(trackParam)) || getTrackDef(DEFAULT_TRACK_ID);
  const lapsParam = Number(params.get('laps'));
  const laps = Number.isInteger(lapsParam) && lapsParam >= 1 ? lapsParam : RACE.laps;
  const seedRaw = params.get('seed');
  const seedNum = seedRaw !== null && seedRaw.trim() !== '' ? Number(seedRaw) : NaN;
  const seed = Number.isInteger(seedNum) ? (seedNum >>> 0) : undefined;
  const difficultyParam = params.get('difficulty');
  const difficulty = difficultyParam === 'easy' || difficultyParam === 'hard' ? difficultyParam : 'normal';
  const lookParam = params.get('look');
  const look = LOOK_PRESET_IDS.includes(lookParam as LookPresetId) ? (lookParam as LookPresetId) : undefined;
  const playersParam = Number(params.get('players'));
  const rivalsParam = Number(params.get('rivals'));
  const splitParam = params.get('split') === 'vertical' ? 'vertical' : 'horizontal';

  let setup: RaceSetup;
  if (Number.isInteger(playersParam) && playersParam > 1) {
    const count = Math.min(4, Math.max(2, playersParam));
    const aiCount = Number.isInteger(rivalsParam) && rivalsParam >= 0 ? rivalsParam : Math.max(0, 4 - count);
    setup = buildMultiplayerSetup({
      trackId: trackDef.id,
      players: Array.from({ length: count }, (_, i) => ({ label: `P${i + 1}` })),
      aiCount,
      laps,
      difficulty,
      ...(look ? { look } : {}),
      seed,
      splitLayout: splitParam,
    });
    if (params.has('autopilot')) setup.autopilot = true;
  } else if (params.has('ace') && getTurf(trackDef.id)) {
    // ?ace: 1v1 against this circuit's Ace (dev launch). ?car, ?paint, ?difficulty, ?laps, ?seed and ?autopilot still apply;
    // ?tune=0..3 sets the player's engine/turbo/tyres/drift stage so tune parity is easy to see.
    const tuneParam = Number(params.get('tune'));
    const stage = Number.isInteger(tuneParam) ? Math.min(3, Math.max(0, tuneParam)) : 0;
    const suffix = ['stock', 'street', 'pro', 'radical'][stage];
    const slots: Record<string, string> = {
      engine: `engine:${suffix}`, turbo: `turbo:${suffix}`, tyres: `tyres:${suffix}`, drift: `drift:${suffix}`,
    };
    const paintSlot = params.get('paint');
    if (paintSlot !== null) slots.paint = paintSlot;
    setup = buildAceDuelSetup({
      trackId: trackDef.id,
      player: { carId: params.get('car') ?? undefined, slots },
      difficulty,
      ...(look ? { look } : {}),
      ...(params.has('laps') ? { laps } : {}),
      ...(seed !== undefined ? { seed } : {}),
      autopilot: params.has('autopilot'),
    });
  } else {
    setup = defaultRaceSetup({
      trackId: trackDef.id,
      difficulty,
      ...(look ? { look } : {}),
      laps,
      autopilot: params.has('autopilot'),
      seed,
    });
  }
  // ?car=<id> picks the player's car (G2). Unknown ids fall back to the default car in getCar().
  const carParam = params.get('car');
  if (carParam && !setup.aceDuel) {
    for (const e of setup.entrants) if (e.driver === 'player') e.carId = carParam;
  }
  const paintParam = params.get('paint');
  if (paintParam !== null && !setup.aceDuel) {
    for (const e of setup.entrants) if (e.driver === 'player') {
      e.loadout = { carId: e.carId ?? 'default', slots: { paint: paintParam } };
    }
  }
  return setup;
}

/** Pure 32-bit avalanche mix for deriving independent sub-seeds from `RaceSetup.seed`. */
function mixU32(a: number, b: number): number {
  let h = ((a >>> 0) ^ Math.imul((b + 1) >>> 0, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

export interface DerivedDriverSeed {
  phase: number;
  seed: number;
}

/** Derives deterministic AI wobble phase and RNG seed for entrant `k` from a master `setupSeed`. */
export function deriveDriverSeed(setupSeed: number, entrantIndex: number): DerivedDriverSeed {
  const phaseBits = mixU32(setupSeed, entrantIndex * 2);
  const driverSeed = mixU32(setupSeed, entrantIndex * 2 + 1);
  return {
    phase: (phaseBits / 4294967296) * Math.PI * 2,
    seed: driverSeed,
  };
}

/** Builds a multiplayer race setup (1..4 humans + 0..6 AI, capped at 8 total grid cars). Node-safe. */
export interface MultiplayerSetupPlayer {
  carId?: string;
  loadout?: CarLoadout;
  paint?: number;
  label?: string;
}

export function buildMultiplayerSetup(opts: {
  trackId: string;
  players: MultiplayerSetupPlayer[];
  aiCount: number;
  laps: number;
  difficulty: RaceDifficulty;
  look?: LookPresetId;
  seed?: number;
  mpCatchup?: boolean;
  localPlayerIndex?: number;
  splitLayout?: 'horizontal' | 'vertical';
}): RaceSetup {
  const humanCount = Math.max(1, Math.min(4, opts.players.length));
  const aiCount = Math.max(0, Math.min(6, 8 - humanCount, Math.round(opts.aiCount)));
  const total = aiCount + humanCount;
  const entrants: RaceEntrant[] = [];

  for (let k = 0; k < aiCount; k++) {
    const slot = gridSlot(k, total, 0, humanCount);
    entrants.push({
      driver: { ai: { skill: slot.skill } },
      paint: defaultEntrantPaint(k, false),
      loadout: { carId: 'default', slots: { paint: PAINTS[(k + 1) % PAINTS.length].id } },
    });
  }

  for (let p = 0; p < humanCount; p++) {
    const pl = opts.players[p] ?? {};
    const carId = pl.loadout?.carId ?? pl.carId ?? 'default';
    entrants.push({
      driver: 'player',
      playerIndex: p,
      label: pl.label ?? `P${p + 1}`,
      carId,
      ...(pl.paint !== undefined ? { paint: pl.paint } : { paint: defaultEntrantPaint(p, p === 0) }),
      ...(pl.loadout ? { loadout: pl.loadout } : {}),
    });
  }

  return {
    trackId: opts.trackId,
    mode: 'race',
    difficulty: opts.difficulty,
    ...(opts.look ? { look: opts.look } : {}),
    laps: opts.laps,
    entrants,
    ...(opts.seed !== undefined ? { seed: opts.seed } : {}),
    mpCatchup: opts.mpCatchup ?? false,
    ...(opts.localPlayerIndex !== undefined ? { localPlayerIndex: opts.localPlayerIndex } : {}),
    ...(opts.splitLayout ? { splitLayout: opts.splitLayout } : {}),
  };
}

const TUNE_SLOT_KEYS = ['engine', 'turbo', 'tyres', 'drift'] as const;

function tuneOptions(slotKey: string): readonly UpgradeOption[] {
  return CUSTOM_SLOTS[slotKey].options as readonly UpgradeOption[];
}

/** Tune stage (0 stock .. 3 radical) of one performance slot id. */
export function tuneStage(slotKey: string, id: string | undefined): number {
  return tuneOptions(slotKey).find(o => o.id === id)?.tier ?? 0;
}

/**
 * The Ace's hidden tune slots: each of engine/turbo/tyres/drift matches or exceeds the player's stage in
 * that slot, and is never below `minStage` (1 Crew Aces, 2 VEX, 3 KURO). You can't out-upgrade an Ace.
 */
export function aceTuneSlots(playerSlots: Readonly<Record<string, string>>, minStage: number): Record<string, string> {
  const slots: Record<string, string> = {};
  for (const key of TUNE_SLOT_KEYS) {
    const stage = Math.min(3, Math.max(minStage, tuneStage(key, playerSlots[key])));
    slots[key] = tuneOptions(key).find(o => o.tier === stage)!.id;
  }
  return slots;
}

export function aceDuelConfigFor(aceId: string, rule: AceDuelRule): AceDuelConfig {
  return {
    aceId,
    rule: rule.id,
    ...(rule.gapTargetM !== undefined ? { gapTargetM: rule.gapTargetM } : {}),
    ...(rule.wallNitroPenalty !== undefined ? { wallNitroPenalty: rule.wallNitroPenalty } : {}),
    ...(rule.nitroGainScale !== undefined ? { nitroGainScale: rule.nitroGainScale } : {}),
    ...(rule.disableCatchup ? { disableCatchup: true } : {}),
  };
}

/** Car class an Ace matches: the class of the player's car (unknown classes race as street). */
export function aceClassOf(carId: string): CarClassId {
  const cls = getCar(carId).class;
  return cls === 'tuner' || cls === 'super' ? cls : 'street';
}

/**
 * Builds the 1v1 for `trackId`'s Ace (docs/TRACK_ACES_SPEC.md §4-5). The Ace drives the car authored for the
 * player's class with their own look and a hidden tune that matches or exceeds the player's (`aceTuneSlots`).
 * Node-safe. Throws for circuits without a turf.
 */
export function buildAceDuelSetup(opts: {
  trackId: string;
  /** The player's build; defaults to a stock default car. */
  player?: { carId?: string; slots?: Record<string, string> };
  difficulty?: RaceDifficulty;
  look?: LookPresetId;
  /** Overrides the rule's lap count. */
  laps?: number;
  seed?: number;
  autopilot?: boolean;
}): RaceSetup {
  const turf = getTurf(opts.trackId);
  const ace = getRival(turf?.aceId);
  if (!turf || !ace) throw new Error(`No Track Ace on circuit '${opts.trackId}'`);
  const playerCar = getCar(opts.player?.carId);
  const playerSlots = { ...defaultSlots(), ...opts.player?.slots };
  const aceCarId = ace.cars[aceClassOf(playerCar.id)];
  const entrants: RaceEntrant[] = [
    {
      driver: { ai: { skill: AI.ace.skill, style: ace.style } },
      rivalId: ace.id,
      label: ace.name,
      crewNumber: ace.number,
      carId: aceCarId,
      loadout: { carId: aceCarId, slots: { ...ace.visualSlots, ...aceTuneSlots(playerSlots, turf.minTuneStage) } },
    },
    {
      driver: 'player',
      playerIndex: 0,
      carId: playerCar.id,
      loadout: { carId: playerCar.id, slots: playerSlots },
    },
  ];
  return {
    trackId: turf.trackId,
    mode: 'ace-duel',
    difficulty: opts.difficulty ?? 'normal',
    look: opts.look ?? turf.look,
    laps: opts.laps ?? turf.rule.laps,
    entrants,
    ...(opts.seed !== undefined ? { seed: opts.seed } : {}),
    ...(opts.autopilot ? { autopilot: true } : {}),
    aceDuel: aceDuelConfigFor(ace.id, turf.rule),
  };
}

interface EntrantBuild {
  entrant: RaceEntrant;
  track: DrivingRoute;
  physics: PhysicsWorld;
  role: CarRole;
  driver: AIDriver | null;
  definition: CarDef;
  paint: PaintSpec;
  mods?: CarMods;
}

interface RaceWorldOptions<C extends CarEntity> {
  track: DrivingRoute;
  createCar: (build: EntrantBuild) => C;
}

/** Builds a world from a race setup. The browser can supply a prepared track and visual car factory. */
export function buildRaceWorld(setup: RaceSetup): World;
export function buildRaceWorld<C extends CarEntity>(setup: RaceSetup, options: RaceWorldOptions<C>): World<C>;
export function buildRaceWorld(setup: RaceSetup, options?: RaceWorldOptions<CarEntity>): World {
  const trackDef = getTrackDef(setup.trackId);
  const track = options?.track ?? trackDef.build();
  const physics = new PhysicsWorld(track);
  const total = setup.entrants.length;
  const humanCount = setup.entrants.filter((e) => e.driver === 'player').length;
  const autopilot = setup.autopilot ?? false;
  const cars: CarEntity[] = [];
  let nextPlayerIdx = 0;

  for (let k = 0; k < total; k++) {
    const entrant = setup.entrants[k];
    const slot = gridSlot(k, total, track.startS, humanCount);
    const isPlayer = entrant.driver === 'player';
    const playerIndex = isPlayer ? (entrant.playerIndex ?? nextPlayerIdx++) : undefined;
    const aiDriven = !isPlayer || autopilot;
    const skill = entrant.driver === 'player' ? 1 : entrant.driver.ai.skill;
    const personality = entrant.driver === 'player'
      ? undefined
      : (entrant.driver.ai.personality ?? getDrivingStyle(entrant.driver.ai.style));
    const derived = aiDriven && setup.seed !== undefined ? deriveDriverSeed(setup.seed, k) : undefined;
    const driver = aiDriven
      ? new AIDriver(track, slot.aiLane, skill, derived?.phase, derived?.seed, trackDef.rivalPace === 'competitive', setup.difficulty, personality,
        !isPlayer && setup.aceDuel && entrant.rivalId === setup.aceDuel.aceId
          ? { disableCatchup: setup.aceDuel.disableCatchup }
          : undefined)
      : null;
    const role = isPlayer ? 'player' : 'rival';
    const resolved = entrant.loadout ? resolveLoadout(entrant.loadout) : null;
    const definition = resolved ? { ...resolved.car, stats: resolved.stats } : getCar(entrant.carId);
    const car: CarEntity = options
      ? options.createCar({
          entrant, track, physics, role, driver, definition,
          paint: resolved?.paint ?? entrantPaint(entrant, k),
          mods: resolved?.mods,
        })
      : { phys: new CarPhysics(track, physics, definition.stats), role, driver };
    if (isPlayer) {
      if (car.playerIndex === undefined) car.playerIndex = playerIndex;
    }
    if (car.label === undefined && entrant.label !== undefined) car.label = entrant.label;
    if (car.rivalId === undefined && entrant.rivalId !== undefined) car.rivalId = entrant.rivalId;
    car.phys.placeAt(track.wrapS(slot.s), slot.lane);
    cars.push(car);
  }

  return createWorld(track, cars, setup.localPlayerIndex ?? 0);
}
