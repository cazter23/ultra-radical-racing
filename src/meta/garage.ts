import type { RaceDifficulty } from '../ai/aiConfig';
import { DEFAULT_CAR, getCar, ROSTER } from '../car/cars';
import { CUSTOM_SLOTS, defaultSlots, resolveLoadout, type CarLoadout } from '../car/customization';
import type { CarClassId } from '../game/rivals';
import type { RaceResult } from '../game/systems/race';
import { isUnlocked, priceOf, RACE_UNLOCKS, unlockKey, type ContentKind } from './access';
import {
  STARTING_CASH,
  STARTER_CARS,
  LEGACY_STARTER_ACE_PARTS,
  STARTER_PARTS,
  carPrice,
  isTuneSlot,
} from './economy';
import { defaultTurf, loadRivalRecords, loadTurf, syncTurf } from './turf';

export const GARAGE_SCHEMA_VERSION = 3 as const;

const LEGACY_KEY = 'urr.garage.v1';
const V2_KEY = 'urr.garage.v2';
const KEY = 'urr.garage.v3';
type StorageAdapter = Pick<Storage, 'getItem' | 'setItem'>;

type RawSave = Record<string, unknown>;

interface SaveMigration {
  readonly from: number;
  readonly to: number;
  migrate(raw: RawSave): RawSave;
}

/**
 * Ordered schema migration steps (`v1 -> v2 -> v3`).
 * Adding `v4+` (Time Trial / Challenges) appends one entry here and bumps `GARAGE_SCHEMA_VERSION`.
 */
const SAVE_MIGRATIONS: readonly SaveMigration[] = [
  {
    from: 1,
    to: 2,
    migrate(raw) {
      return {
        ...raw,
        version: 2,
        unlockedIds: Array.isArray(raw.unlockedIds) ? raw.unlockedIds : [],
        bestTimes: raw.bestTimes && typeof raw.bestTimes === 'object' && !Array.isArray(raw.bestTimes)
          ? raw.bestTimes
          : {},
      };
    },
  },
  {
    from: 2,
    to: 3,
    migrate(raw) {
      // Pre-v3 saves owned the crew liveries and glow:blue as starter parts; grandfather them in.
      const existingParts = Array.isArray(raw.ownedParts)
        ? raw.ownedParts.filter((id): id is string => typeof id === 'string')
        : [];
      return {
        ...raw,
        version: 3,
        ownedParts: [...new Set([...existingParts, ...LEGACY_STARTER_ACE_PARTS])],
        turf: raw.turf ?? {},
        rivalRecords: raw.rivalRecords ?? {},
      };
    },
  },
];

function migrateRawGarage(parsed: unknown): RawSave | null {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const record = parsed as RawSave;
  const rawVersion = record.version === undefined ? 1 : record.version;
  if (typeof rawVersion !== 'number' || !Number.isInteger(rawVersion) || rawVersion < 1 || rawVersion > GARAGE_SCHEMA_VERSION) {
    return null;
  }
  let current: RawSave = { ...record, version: rawVersion };
  let version = rawVersion;
  while (version < GARAGE_SCHEMA_VERSION) {
    const step = SAVE_MIGRATIONS.find(m => m.from === version);
    if (!step) return null;
    current = step.migrate(current);
    version = step.to;
  }
  return current;
}

export type TurfStatus = 'locked' | 'building' | 'callout' | 'claimed';

export interface CircuitTurfProgress {
  /** Turf Rep pips, 0..3. */
  rep: number;
  calloutUnlocked: boolean;
  claimed: boolean;
  claimedDifficulty?: RaceDifficulty;
  claimedCarClass?: CarClassId;
  duelAttempts: number;
  duelWins: number;
  bestDuelMarginSec?: number;
}

export interface RivalRecord {
  racesAgainst: number;
  /** Player finished ahead of this rival. */
  wins: number;
  /** Rival finished ahead of the player. */
  losses: number;
}

export interface PersonalBest {
  lap?: number;
  /** Compare total times across races of the same distance. */
  raceByLaps: Record<number, number>;
}

export interface GarageState {
  version: 3;
  unlockedIds: string[];
  bestTimes: Record<string, Record<string, PersonalBest>>;
  cash: number;
  totalEarned: number;
  racesFinished: number;
  activeCarId: string;
  ownedCars: string[];
  ownedParts: string[];
  ownedTunes: Record<string, string[]>;
  builds: Record<string, Record<string, string>>;
  /** Track Aces turf progress keyed by trackId (c1..c8). */
  turf: Record<string, CircuitTurfProgress>;
  /** Head-to-head record keyed by rivalId. */
  rivalRecords: Record<string, RivalRecord>;
}

function defaultGarage(): GarageState {
  return {
    version: 3,
    unlockedIds: [],
    bestTimes: Object.create(null),
    cash: STARTING_CASH,
    totalEarned: 0,
    racesFinished: 0,
    activeCarId: DEFAULT_CAR.id,
    ownedCars: [...STARTER_CARS],
    ownedParts: [...STARTER_PARTS],
    ownedTunes: {},
    builds: {},
    turf: defaultTurf(),
    rivalRecords: {},
  };
}

export function isCarOwned(state: GarageState, carId: string, freeAll = false): boolean {
  return isUnlocked('car', carId, state, freeAll);
}

export function slotContentKind(slotKey: string): ContentKind {
  return slotKey === 'paint' ? 'paint' : isTuneSlot(slotKey) ? 'tune' : 'part';
}

export function isSlotOwned(
  state: GarageState,
  carId: string,
  slotKey: string,
  id: string,
  freeAll = false,
): boolean {
  return isUnlocked(slotContentKind(slotKey), id, state, freeAll)
    || (isTuneSlot(slotKey) && (state.ownedTunes[carId]?.includes(id) ?? false));
}

function hydrateGarageV3(data: RawSave): GarageState | null {
  // Legacy pre-economy saves lack `cash`: reject so caller falls back cleanly to starter state.
  if (typeof data.cash !== 'number' || !Number.isFinite(data.cash) || data.cash < 0) return null;

  const state = defaultGarage();
  state.cash = Math.floor(data.cash);
  if (typeof data.totalEarned === 'number' && Number.isFinite(data.totalEarned) && data.totalEarned >= 0) {
    state.totalEarned = Math.floor(data.totalEarned);
  }
  if (typeof data.racesFinished === 'number' && Number.isFinite(data.racesFinished) && data.racesFinished >= 0) {
    state.racesFinished = Math.floor(data.racesFinished);
  }

  const cars = new Set<string>(STARTER_CARS);
  if (Array.isArray(data.ownedCars)) {
    for (const id of data.ownedCars) {
      if (typeof id === 'string' && ROSTER.includes(id)) cars.add(id);
    }
  }
  state.ownedCars = [...cars];

  const parts = new Set<string>(STARTER_PARTS);
  if (Array.isArray(data.ownedParts)) {
    for (const id of data.ownedParts) {
      if (typeof id === 'string') parts.add(id);
    }
  }
  state.ownedParts = [...parts];

  if (data.ownedTunes && typeof data.ownedTunes === 'object' && !Array.isArray(data.ownedTunes)) {
    for (const [carId, list] of Object.entries(data.ownedTunes as Record<string, unknown>)) {
      if (!ROSTER.includes(carId) || !Array.isArray(list)) continue;
      const tunes = new Set<string>();
      for (const id of list) {
        if (typeof id === 'string') tunes.add(id);
      }
      if (tunes.size > 0) state.ownedTunes[carId] = [...tunes];
    }
  }

  if (Array.isArray(data.unlockedIds)) {
    state.unlockedIds = [...new Set<string>(data.unlockedIds.filter((id): id is string => typeof id === 'string'))];
  }
  loadBestTimes(state, data.bestTimes);
  state.turf = loadTurf(data.turf);
  state.rivalRecords = loadRivalRecords(data.rivalRecords);
  // Keep callouts consistent with crowns and re-grant spoils of claimed Aces (before builds are clamped).
  syncTurf(state);

  if (typeof data.activeCarId === 'string' && ROSTER.includes(data.activeCarId) && isCarOwned(state, data.activeCarId)) {
    state.activeCarId = data.activeCarId;
  }

  if (data.builds && typeof data.builds === 'object' && !Array.isArray(data.builds)) {
    for (const [carId, saved] of Object.entries(data.builds as Record<string, unknown>)) {
      if (!ROSTER.includes(carId) || !saved || typeof saved !== 'object' || Array.isArray(saved)) continue;
      const clean: Record<string, string> = {};
      for (const [k, v] of Object.entries(saved as Record<string, unknown>)) {
        if (typeof v === 'string') clean[k] = v;
      }
      const resolved = resolveLoadout({ carId, slots: clean }).slots;
      for (const [k, v] of Object.entries(resolved)) {
        if (!isSlotOwned(state, carId, k, v)) {
          resolved[k] = CUSTOM_SLOTS[k]?.default ?? v;
        }
      }
      state.builds[carId] = resolved;
    }
  }
  return state;
}

export function loadGarage(storage?: StorageAdapter): GarageState {
  try {
    const store = storage ?? localStorage;
    const raw = store.getItem(KEY) ?? store.getItem(V2_KEY) ?? store.getItem(LEGACY_KEY);
    if (!raw) return defaultGarage();
    const migrated = migrateRawGarage(JSON.parse(raw));
    if (!migrated) return defaultGarage();
    return hydrateGarageV3(migrated) ?? defaultGarage();
  } catch { /* Corrupt or unavailable storage uses clean defaults. */ }
  return defaultGarage();
}

function entries(value: unknown): [string, unknown][] {
  return value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value) : [];
}

function validTime(time: unknown): time is number {
  return typeof time === 'number' && Number.isFinite(time) && time > 0;
}

function loadBestTimes(state: GarageState, data: unknown) {
  for (const [trackId, cars] of entries(data)) {
    for (const [carId, saved] of entries(cars)) {
      if (!ROSTER.includes(carId) || !saved || typeof saved !== 'object') continue;
      const { lap, raceByLaps } = saved as Partial<PersonalBest>;
      const best: PersonalBest = { raceByLaps: {} };
      if (validTime(lap)) best.lap = lap;
      for (const [count, time] of entries(raceByLaps)) {
        if (/^[1-9][0-9]*$/.test(count) && Number.isSafeInteger(Number(count)) && validTime(time)) {
          best.raceByLaps[Number(count)] = time;
        }
      }
      if (best.lap !== undefined || Object.keys(best.raceByLaps).length) {
        (state.bestTimes[trackId] ??= Object.create(null))[carId] = best;
      }
    }
  }
}

export function recordRaceProgress(
  state: GarageState,
  trackId: string,
  carId: string,
  result: Pick<RaceResult, 'lapTimes' | 'finishTime'>,
) {
  const unlocked: string[] = [];
  if (!validTime(result.finishTime) || !ROSTER.includes(carId)) {
    return { lapImproved: false, raceImproved: false, unlocked };
  }

  const cars = state.bestTimes[trackId] ??= Object.create(null);
  const best = cars[carId] ??= { raceByLaps: {} };
  const lap = Math.min(...result.lapTimes.filter(validTime));
  const lapImproved = lap < (best.lap ?? Infinity);
  if (lapImproved) best.lap = lap;
  const laps = result.lapTimes.length;
  const raceImproved = laps > 0 && result.finishTime < (best.raceByLaps[laps] ?? Infinity);
  if (raceImproved) best.raceByLaps[laps] = result.finishTime;

  for (const reward of RACE_UNLOCKS) {
    if (isUnlocked(reward.kind, reward.id, state)) continue;
    state.unlockedIds.push(unlockKey(reward.kind, reward.id));
    unlocked.push(reward.name);
  }
  return { lapImproved, raceImproved, unlocked };
}

export function saveGarage(state: GarageState, storage?: StorageAdapter) {
  try { (storage ?? localStorage).setItem(KEY, JSON.stringify(state)); }
  catch { /* Builds still persist for the current session. */ }
}

/** Returns the live mutable CarLoadout for `carId`, creating its default build entry if needed. */
export function loadoutFor(state: GarageState, carId: string): CarLoadout {
  const id = getCar(carId).id;
  if (!state.builds[id]) state.builds[id] = defaultSlots();
  return { carId: id, slots: state.builds[id] };
}

export function buyCar(state: GarageState, carId: string): boolean {
  if (!ROSTER.includes(carId) || isCarOwned(state, carId)) return false;
  const price = carPrice(carId);
  if (price <= 0 || state.cash < price) return false;
  state.cash -= price;
  if (!state.ownedCars.includes(carId)) state.ownedCars.push(carId);
  state.activeCarId = carId;
  loadoutFor(state, carId);
  return true;
}

export function buyParts(
  state: GarageState,
  carId: string,
  items: readonly { slotKey: string; id: string }[],
): boolean {
  if (!ROSTER.includes(carId) || !isCarOwned(state, carId)) return false;
  const seen = new Set<string>();
  const toBuy: { slotKey: string; id: string; price: number }[] = [];
  for (const item of items) {
    const slot = CUSTOM_SLOTS[item.slotKey];
    if (!slot || !slot.options.some(o => o.id === item.id)) continue;
    const key = `${item.slotKey}\0${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (isSlotOwned(state, carId, item.slotKey, item.id)) continue;
    const price = priceOf(slotContentKind(item.slotKey), item.id);
    if (price === null) return false;
    toBuy.push({ slotKey: item.slotKey, id: item.id, price });
  }
  if (toBuy.length === 0) return false;
  const total = toBuy.reduce((sum, item) => sum + item.price, 0);
  if (state.cash < total) return false;

  state.cash -= total;
  const loadout = loadoutFor(state, carId);
  for (const item of toBuy) {
    if (isTuneSlot(item.slotKey)) {
      const list = state.ownedTunes[carId] ?? (state.ownedTunes[carId] = []);
      if (!list.includes(item.id)) list.push(item.id);
    } else if (!state.ownedParts.includes(item.id)) {
      state.ownedParts.push(item.id);
    }
    loadout.slots[item.slotKey] = item.id;
  }
  return true;
}

/** Serializes the garage save to formatted JSON for clipboard export. */
export function exportGarage(state: GarageState): string {
  return JSON.stringify(state, null, 2);
}

const IMPORT_ARRAY_FIELDS = ['ownedCars', 'ownedParts', 'unlockedIds'] as const;
const IMPORT_OBJECT_FIELDS = ['ownedTunes', 'builds', 'bestTimes', 'turf', 'rivalRecords'] as const;
const IMPORT_DOMAIN_KEYS = ['version', 'ownedCars', 'ownedParts', 'builds', 'activeCarId', 'turf', 'bestTimes'] as const;

function validateImportedRaw(parsed: unknown): boolean {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
  const raw = parsed as RawSave;
  if (!IMPORT_DOMAIN_KEYS.some(key => key in raw)) return false;
  for (const key of IMPORT_ARRAY_FIELDS) {
    if (raw[key] !== undefined && !Array.isArray(raw[key])) return false;
  }
  for (const key of IMPORT_OBJECT_FIELDS) {
    const val = raw[key];
    if (val !== undefined && (!val || typeof val !== 'object' || Array.isArray(val))) return false;
  }
  return true;
}

/** Parses, migrates, and defensively validates an imported garage JSON string; returns null if malformed. */
export function importGarage(raw: string): GarageState | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!validateImportedRaw(parsed)) return null;
    const migrated = migrateRawGarage(parsed);
    if (!migrated) return null;
    return hydrateGarageV3(migrated);
  } catch {
    return null;
  }
}

/** Resets `target` in-place back to a fresh starter garage. */
export function resetGarageState(target: GarageState): void {
  Object.assign(target, defaultGarage());
}
