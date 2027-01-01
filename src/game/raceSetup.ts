import { PAINTS, resolveLoadout, type CarLoadout, type CarMods, type PaintSpec } from '../car/customization';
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
import { getModeSimPlugin } from './modeRuntime';
import { RACE } from './raceConfig';
import { createWorld, type CarEntity, type CarRole, type World } from './world';

export type RaceMode = 'race' | 'time-trial';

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
  /** Mode-specific configuration forwarded to the active `ModeSimPlugin` / `ModeUiPlugin`. */
  modeConfig?: Readonly<Record<string, unknown>>;
  /** Optional career/challenge event id when launched from an event definition. */
  eventId?: string;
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

function buildSoloEntrants(aiCount: number): RaceEntrant[] {
  const total = aiCount + 1;
  return Array.from({ length: total }, (_, k) => {
    const slot = gridSlot(k, total, 0);
    return {
      driver: slot.isPlayer ? 'player' : { ai: { skill: slot.skill } },
      ...(slot.isPlayer ? { playerIndex: 0 } : {}),
      paint: defaultEntrantPaint(k, slot.isPlayer),
      ...(!slot.isPlayer ? { loadout: { carId: 'default', slots: { paint: PAINTS[(k + 1) % PAINTS.length].id } } } : {}),
    };
  });
}

/** Builds today's default field: AI.count rivals + 1 player, skills from gridSlot, RACE.laps. */
export function defaultRaceSetup(overrides: Partial<RaceSetup> = {}): RaceSetup {
  const trackId = overrides.trackId ?? DEFAULT_TRACK_ID;
  const mode = overrides.mode ?? 'race';
  const defaultAiCount = mode === 'time-trial' ? 0 : AI.count;
  const defaultLaps = mode === 'time-trial' ? 0 : RACE.laps;
  const entrants: RaceEntrant[] = overrides.entrants
    ? overrides.entrants.map((e) => ({ ...e }))
    : buildSoloEntrants(defaultAiCount);

  return {
    trackId,
    mode,
    difficulty: overrides.difficulty ?? 'normal',
    ...(overrides.look ? { look: overrides.look } : {}),
    laps: overrides.laps ?? defaultLaps,
    entrants,
    ...(overrides.seed !== undefined ? { seed: overrides.seed } : {}),
    ...(overrides.autopilot !== undefined ? { autopilot: overrides.autopilot } : {}),
    ...(overrides.modeConfig !== undefined ? { modeConfig: overrides.modeConfig } : {}),
    ...(overrides.eventId !== undefined ? { eventId: overrides.eventId } : {}),
  };
}

/** Parses URL query parameters (?track, ?difficulty, ?laps, ?autopilot, ?seed) into a RaceSetup. */
export function raceSetupFromSearch(search: string): RaceSetup {
  const params = new URLSearchParams(search);
  const trackParam = params.get('track');
  const trackDef = (trackParam && findTrackDef(trackParam)) || getTrackDef(DEFAULT_TRACK_ID);
  const modeParam = params.get('mode');
  const matchedPlugin = modeParam ? getModeSimPlugin(modeParam) : undefined;
  const mode: RaceMode = matchedPlugin ? (modeParam as RaceMode) : 'race';
  const resolvedPlugin = matchedPlugin ?? getModeSimPlugin(mode);
  const allowsInfiniteLaps = Boolean(
    resolvedPlugin?.infiniteLaps
    || resolvedPlugin?.raceOptions?.({ mode, laps: 0 })?.infiniteLaps,
  );
  const lapsRaw = params.get('laps');
  const lapsParam = lapsRaw !== null && lapsRaw.trim() !== '' ? Number(lapsRaw) : NaN;
  const defaultLaps = mode === 'time-trial' ? 0 : RACE.laps;
  const laps = Number.isInteger(lapsParam) && lapsParam >= (allowsInfiniteLaps ? 0 : 1) ? lapsParam : defaultLaps;
  const seedRaw = params.get('seed');
  const seedNum = seedRaw !== null && seedRaw.trim() !== '' ? Number(seedRaw) : NaN;
  const seed = Number.isInteger(seedNum) ? (seedNum >>> 0) : undefined;
  const difficultyParam = params.get('difficulty');
  const difficulty = difficultyParam === 'easy' || difficultyParam === 'hard' ? difficultyParam : 'normal';
  const lookParam = params.get('look');
  const look = LOOK_PRESET_IDS.includes(lookParam as LookPresetId) ? (lookParam as LookPresetId) : undefined;
  const playersParam = Number(params.get('players'));
  const rivalsRaw = params.get('rivals');
  const rivalsParam = rivalsRaw !== null && rivalsRaw.trim() !== '' ? Number(rivalsRaw) : NaN;
  const hasExplicitRivals = Number.isInteger(rivalsParam) && rivalsParam >= 0;
  const splitParam = params.get('split') === 'vertical' ? 'vertical' : 'horizontal';

  let setup: RaceSetup;
  if (mode !== 'time-trial' && Number.isInteger(playersParam) && playersParam > 1) {
    const count = Math.min(4, Math.max(2, playersParam));
    const aiCount = hasExplicitRivals ? rivalsParam : Math.max(0, 4 - count);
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
    setup.mode = mode;
    if (params.has('autopilot')) setup.autopilot = true;
  } else {
    const soloEntrants = mode === 'time-trial'
      ? buildSoloEntrants(0)
      : hasExplicitRivals
        ? buildSoloEntrants(Math.min(7, rivalsParam))
        : undefined;
    setup = defaultRaceSetup({
      trackId: trackDef.id,
      mode,
      difficulty,
      ...(look ? { look } : {}),
      laps,
      ...(soloEntrants ? { entrants: soloEntrants } : {}),
      autopilot: params.has('autopilot'),
      seed,
    });
  }
  // ?car=<id> picks the player's car (G2). Unknown ids fall back to the default car in getCar().
  const carParam = params.get('car');
  if (carParam) {
    for (const e of setup.entrants) if (e.driver === 'player') e.carId = carParam;
  }
  const paintParam = params.get('paint');
  if (paintParam !== null) {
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

  try {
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
        ? new AIDriver(track, slot.aiLane, skill, derived?.phase, derived?.seed, trackDef.rivalPace === 'competitive', setup.difficulty, personality)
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
  } catch (error) {
    physics.free();
    throw error;
  }

  return createWorld(track, cars, setup.localPlayerIndex ?? 0);
}
