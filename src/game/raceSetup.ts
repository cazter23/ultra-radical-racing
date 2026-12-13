import { PAINTS, resolveLoadout, type CarLoadout, type CarMods, type PaintSpec } from '../car/customization';
import { LOOK_PRESET_IDS, type LookPresetId } from '../render/lookPresets';
// Node-safe race setup: the single input describing a race (track, mode, laps, entrants, traffic,
// optional seed and autopilot flag). URL flags are a dev shortcut that builds a RaceSetup.
import { AI, type RaceDifficulty } from '../ai/aiConfig';
import { AIDriver } from '../ai/AIDriver';
import { CAR_COLORS } from '../car/carConfig';
import { CarPhysics } from '../car/CarPhysics';
import { getCar, type CarDef } from '../car/cars';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import type { DrivingRoute } from '../track/DrivingRoute';
import { DEFAULT_TRACK_ID, findTrackDef, getTrackDef, type TrackDef } from '../tracks/registry';
import { attachTraffic, type TrafficRuntimeOptions } from '../traffic/TrafficRuntime';
import { TRAFFIC } from '../traffic/trafficConfig';
import { gridSlot } from './grid';
import { RACE } from './raceConfig';
import { createWorld, type CarEntity, type CarRole, type World } from './world';

export type RaceMode = 'race';

export type EntrantDriver = 'player' | { ai: { skill: number } };

export interface RaceEntrant {
  driver: EntrantDriver;
  /** Omitted for legacy single-player setups. */
  playerIndex?: number;
  /** Car registry id (src/car/cars.ts); omitted or unknown ids use the default car. */
  carId?: string;
  /** Optional paint hex; defaults to CAR_COLORS grid palette when omitted. */
  paint?: number;
  loadout?: CarLoadout;
}

export interface RaceTrafficSetup {
  enabled: boolean;
  densityMul: number;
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
  traffic: RaceTrafficSetup;
  /** Optional u32 seed: when provided, derives AI driver seeds/phases and traffic seed deterministically. */
  seed?: number;
  /** Dev/test flag: hands the player's car to AI (?autopilot) while keeping it as `world.player`. */
  autopilot?: boolean;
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

/** Builds today's default field: AI.count rivals + 1 player, skills from gridSlot, RACE.laps, traffic off. */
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
    traffic: {
      enabled: overrides.traffic?.enabled ?? false,
      densityMul: overrides.traffic?.densityMul ?? 1,
    },
    ...(overrides.seed !== undefined ? { seed: overrides.seed } : {}),
    ...(overrides.autopilot !== undefined ? { autopilot: overrides.autopilot } : {}),
  };
}

/** Parses URL query parameters (?track, ?difficulty, ?laps, ?traffic, ?autopilot, ?seed) into a RaceSetup. */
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

  const setup = defaultRaceSetup({
    trackId: trackDef.id,
    difficulty,
    ...(look ? { look } : {}),
    laps,
    traffic: {
      enabled: params.has('traffic'),
      densityMul: 1,
    },
    autopilot: params.has('autopilot'),
    seed,
  });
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

/** Derives a deterministic u32 traffic seed from a master `setupSeed`. */
export function deriveTrafficSeed(setupSeed: number): number {
  return mixU32(setupSeed, 0x54524146);
}

/** Builds `TrafficRuntimeOptions` from a `RaceSetup` (or returns null when traffic should stay off). */
export function trafficOptionsFromSetup(setup: RaceSetup, trackDef: TrackDef): TrafficRuntimeOptions | null {
  if (!setup.traffic.enabled || !trackDef.traffic.allowed) return null;
  const opts: TrafficRuntimeOptions = {};
  if (setup.seed !== undefined) opts.seed = deriveTrafficSeed(setup.seed);
  const densityMul = setup.traffic.densityMul;
  if (densityMul !== 1) {
    opts.capacity = Math.max(0, Math.floor(TRAFFIC.maxActive * densityMul));
  }
  return opts;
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
  const autopilot = setup.autopilot ?? false;
  const cars: CarEntity[] = [];

  for (let k = 0; k < total; k++) {
    const entrant = setup.entrants[k];
    const slot = gridSlot(k, total, track.startS);
    const isPlayer = entrant.driver === 'player';
    const aiDriven = !isPlayer || autopilot;
    const skill = entrant.driver === 'player' ? 1 : entrant.driver.ai.skill;
    const derived = aiDriven && setup.seed !== undefined ? deriveDriverSeed(setup.seed, k) : undefined;
    const driver = aiDriven
      ? new AIDriver(track, slot.aiLane, skill, derived?.phase, derived?.seed, trackDef.rivalPace === 'competitive', setup.difficulty)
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
    car.phys.placeAt(track.wrapS(slot.s), slot.lane);
    cars.push(car);
  }

  const world = createWorld(track, cars);
  const trafficOpts = trafficOptionsFromSetup(setup, trackDef);
  if (trafficOpts) attachTraffic(world, trafficOpts);
  return world;
}
