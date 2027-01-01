import { CAR_CLASS_IDS, DEFAULT_CAR, getCar, ROSTER, type CarClassId } from '../car/cars';
import { CUSTOM_SLOTS, defaultSlots, resolveLoadout, TUNE_SLOTS, type CarLoadout } from '../car/customization';
import type { RaceResult } from '../game/systems/race';
import {
  CONTENT_KINDS,
  isUnlocked,
  priceOf,
  RACE_UNLOCKS,
  unlockKey,
  type ContentKind,
  type UnlockContext,
  type UnlockRule,
} from './access';
import { carsFor, classesFor, type ClassRestriction } from './catalog';
import {
  STARTING_CASH,
  STARTER_CARS,
  STARTER_PARTS,
  carPrice,
  isTuneSlot,
} from './economy';
import { isTimeTrialMedal, TIME_TRIAL_MEDAL_ORDER, type TimeTrialMedal } from './timeTrialMedals';

export const GARAGE_SCHEMA_VERSION = 4 as const;

export const GARAGE_STORAGE_KEYS = ['urr.garage.v4', 'urr.garage.v3', 'urr.garage.v2', 'urr.garage.v1'] as const;
export const GARAGE_BACKUP_KEY = 'urr.garage.backup';
const KEY = GARAGE_STORAGE_KEYS[0];

export type SlotId = keyof typeof CUSTOM_SLOTS;
export type CarBuild = Record<string, string>;

export type StorageAdapter = Pick<Storage, 'getItem'> & Partial<Pick<Storage, 'setItem' | 'removeItem'>>;

type RawSave = Record<string, unknown>;

interface SaveMigration {
  readonly from: number;
  readonly to: number;
  migrate(raw: RawSave): RawSave;
}

/**
 * Ordered schema migration steps (`v1 -> v2 -> v3 -> v4`).
 * Adding `v5+` appends one entry here and bumps `GARAGE_SCHEMA_VERSION`.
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
      return {
        ...raw,
        version: 3,
      };
    },
  },
  {
    from: 3,
    to: 4,
    migrate(raw) {
      return {
        ...raw,
        version: 4,
        timeTrial: raw.timeTrial && typeof raw.timeTrial === 'object' && !Array.isArray(raw.timeTrial)
          ? raw.timeTrial
          : { classRecords: {}, carBestLaps: {} },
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

export interface PersonalBest {
  lap?: number;
  /** Compare total times across races of the same distance. */
  raceByLaps: Record<number, number>;
}

export interface TimeTrialClassRecord {
  bestLap: number;
  bestSectors?: [number, number, number];
  carId: string;
  buildLabel: string;
  slots: CarBuild;
  medals: TimeTrialMedal[];
}

export interface TimeTrialGarageData {
  classRecords: Record<string, Partial<Record<CarClassId, TimeTrialClassRecord>>>;
  carBestLaps: Record<string, Record<string, number>>;
}

export interface GarageState {
  version: 4;
  unlockedIds: string[];
  bestTimes: Record<string, Record<string, PersonalBest>>;
  timeTrial: TimeTrialGarageData;
  cash: number;
  totalEarned: number;
  racesFinished: number;
  activeCarId: string;
  ownedCars: string[];
  ownedParts: string[];
  ownedTunes: Record<string, string[]>;
  builds: Record<string, CarBuild>;
}

function defaultGarage(): GarageState {
  return {
    version: 4,
    unlockedIds: [],
    bestTimes: Object.create(null),
    timeTrial: {
      classRecords: Object.create(null),
      carBestLaps: Object.create(null),
    },
    cash: STARTING_CASH,
    totalEarned: 0,
    racesFinished: 0,
    activeCarId: DEFAULT_CAR.id,
    ownedCars: [...STARTER_CARS],
    ownedParts: [...STARTER_PARTS],
    ownedTunes: {},
    builds: {},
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

const UNLOCK_KINDS: ReadonlySet<string> = new Set<string>(CONTENT_KINDS);

function isUnlockKey(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const slash = value.indexOf('/');
  if (slash <= 0 || slash === value.length - 1) return false;
  return UNLOCK_KINDS.has(value.slice(0, slash));
}

function hydrateGarage(data: RawSave): GarageState | null {
  // Legacy pre-economy saves lack `cash`: reject so caller falls back cleanly to starter state.
  if (typeof data.cash !== 'number' || !Number.isFinite(data.cash) || data.cash < 0) return null;

  const validParts = new Set<string>(STARTER_PARTS);
  for (const [slotKey, slot] of Object.entries(CUSTOM_SLOTS)) {
    if (isTuneSlot(slotKey)) continue;
    for (const option of slot.options) validParts.add(option.id);
  }
  const validTunes = new Set<string>();
  for (const slotKey of TUNE_SLOTS) {
    for (const option of CUSTOM_SLOTS[slotKey]?.options ?? []) validTunes.add(option.id);
  }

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
      if (typeof id === 'string' && validParts.has(id)) parts.add(id);
    }
  }
  state.ownedParts = [...parts];

  if (data.ownedTunes && typeof data.ownedTunes === 'object' && !Array.isArray(data.ownedTunes)) {
    for (const [carId, list] of Object.entries(data.ownedTunes as Record<string, unknown>)) {
      if (!ROSTER.includes(carId) || !Array.isArray(list)) continue;
      const tunes = new Set<string>();
      for (const id of list) {
        if (typeof id === 'string' && validTunes.has(id)) tunes.add(id);
      }
      if (tunes.size > 0) state.ownedTunes[carId] = [...tunes];
    }
  }

  if (Array.isArray(data.unlockedIds)) {
    const unlocked = new Set<string>();
    for (const id of data.unlockedIds) {
      if (isUnlockKey(id)) unlocked.add(id);
    }
    state.unlockedIds = [...unlocked];
  }
  loadBestTimes(state, data.bestTimes);
  loadTimeTrial(state, data.timeTrial);

  if (typeof data.activeCarId === 'string' && ROSTER.includes(data.activeCarId) && isCarOwned(state, data.activeCarId)) {
    state.activeCarId = data.activeCarId;
  }

  if (data.builds && typeof data.builds === 'object' && !Array.isArray(data.builds)) {
    for (const [carId, saved] of Object.entries(data.builds as Record<string, unknown>)) {
      if (!ROSTER.includes(carId) || !saved || typeof saved !== 'object' || Array.isArray(saved)) continue;
      const clean: CarBuild = {};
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

function backupRawGarage(store: StorageAdapter, raw: string): void {
  if (typeof store.setItem !== 'function') return;
  try {
    store.setItem(GARAGE_BACKUP_KEY, raw);
  } catch { /* Best-effort backup must never block loading defaults. */ }
}

export function loadGarage(storage?: StorageAdapter): GarageState {
  let store: StorageAdapter;
  try {
    store = storage ?? localStorage;
  } catch {
    return defaultGarage();
  }
  try {
    let raw: string | null = null;
    for (const key of GARAGE_STORAGE_KEYS) {
      const value = store.getItem(key);
      if (value !== null && value !== undefined) {
        raw = value;
        break;
      }
    }
    if (raw === null) return defaultGarage();

    let loaded: GarageState | null = null;
    try {
      const migrated = migrateRawGarage(JSON.parse(raw));
      loaded = migrated ? hydrateGarage(migrated) : null;
    } catch {
      loaded = null;
    }
    if (loaded) return loaded;
    backupRawGarage(store, raw);
    return defaultGarage();
  } catch { /* Corrupt or unavailable storage uses clean defaults. */ }
  return defaultGarage();
}

function entries(value: unknown): [string, unknown][] {
  return value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value) : [];
}

function validTime(time: unknown): time is number {
  return typeof time === 'number' && Number.isFinite(time) && time > 0;
}

const VALID_CLASS_IDS: ReadonlySet<string> = new Set<string>(CAR_CLASS_IDS);

function sanitizeRecordSlots(raw: unknown): CarBuild {
  const clean: CarBuild = {};
  for (const [k, v] of entries(raw)) {
    if (!Object.hasOwn(CUSTOM_SLOTS, k)) continue;
    const slot = CUSTOM_SLOTS[k];
    if (slot && typeof v === 'string' && slot.options.some(o => o.id === v)) {
      clean[k] = v;
    }
  }
  return clean;
}

function loadTimeTrial(state: GarageState, data: unknown) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return;
  const raw = data as Record<string, unknown>;

  for (const [trackId, classes] of entries(raw.classRecords)) {
    if (trackId.trim().length === 0) continue;
    for (const [classId, saved] of entries(classes)) {
      if (!VALID_CLASS_IDS.has(classId) || !saved || typeof saved !== 'object' || Array.isArray(saved)) continue;
      const rec = saved as Record<string, unknown>;
      if (!validTime(rec.bestLap)) continue;
      if (typeof rec.carId !== 'string' || !ROSTER.includes(rec.carId)) continue;
      if (getCar(rec.carId).class !== classId) continue;

      let bestSectors: [number, number, number] | undefined;
      if (Array.isArray(rec.bestSectors) && rec.bestSectors.length === 3 && rec.bestSectors.every(validTime)) {
        bestSectors = [rec.bestSectors[0], rec.bestSectors[1], rec.bestSectors[2]];
      }
      const medalSet = new Set<TimeTrialMedal>();
      if (Array.isArray(rec.medals)) {
        for (const m of rec.medals) {
          if (isTimeTrialMedal(m)) medalSet.add(m);
        }
      }
      const medals = TIME_TRIAL_MEDAL_ORDER.filter(m => medalSet.has(m));
      const buildLabel = typeof rec.buildLabel === 'string' && rec.buildLabel.trim().length > 0
        ? rec.buildLabel.trim().slice(0, 64)
        : 'Stock';

      const target = state.timeTrial.classRecords[trackId] ??= Object.create(null);
      target[classId as CarClassId] = {
        bestLap: rec.bestLap,
        ...(bestSectors ? { bestSectors } : {}),
        carId: rec.carId,
        buildLabel,
        slots: sanitizeRecordSlots(rec.slots),
        medals,
      };
    }
  }

  for (const [trackId, cars] of entries(raw.carBestLaps)) {
    if (trackId.trim().length === 0) continue;
    for (const [carId, time] of entries(cars)) {
      if (!ROSTER.includes(carId) || !validTime(time)) continue;
      (state.timeTrial.carBestLaps[trackId] ??= Object.create(null))[carId] = time;
    }
  }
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

function isOwnedUnlockKind(kind: ContentKind): boolean {
  return kind === 'car' || kind === 'paint' || kind === 'part' || kind === 'tune';
}

export function evaluateRaceUnlocks(
  state: GarageState,
  ctx: UnlockContext,
  rules: readonly UnlockRule[] = RACE_UNLOCKS,
): string[] {
  const unlocked: string[] = [];
  for (const reward of rules) {
    const key = unlockKey(reward.kind, reward.id);
    if (state.unlockedIds.includes(key)) continue;
    if (isOwnedUnlockKind(reward.kind) && isUnlocked(reward.kind, reward.id, state)) continue;
    if (!reward.check(ctx)) continue;
    state.unlockedIds.push(key);
    unlocked.push(reward.name);
  }
  return unlocked;
}

export function recordRaceProgress(
  state: GarageState,
  trackId: string,
  carId: string,
  result: Pick<RaceResult, 'lapTimes' | 'finishTime'> & { readonly position?: number },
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

  const ctx: UnlockContext = {
    trackId,
    carId,
    carClass: getCar(carId).class,
    result,
    state,
  };
  unlocked.push(...evaluateRaceUnlocks(state, ctx));
  return { lapImproved, raceImproved, unlocked };
}

export function saveGarage(state: GarageState, storage?: StorageAdapter) {
  try { (storage ?? localStorage).setItem?.(KEY, JSON.stringify(state)); }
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
const IMPORT_OBJECT_FIELDS = ['ownedTunes', 'builds', 'bestTimes', 'timeTrial'] as const;
const IMPORT_DOMAIN_KEYS = ['version', 'ownedCars', 'ownedParts', 'builds', 'activeCarId', 'bestTimes', 'timeTrial'] as const;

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
    return hydrateGarage(migrated);
  } catch {
    return null;
  }
}

function cloneGarageValue<T>(value: T): T {
  if (Array.isArray(value)) return value.map(item => cloneGarageValue(item)) as T;
  if (value && typeof value === 'object') {
    const copy: Record<string, unknown> = Object.create(Object.getPrototypeOf(value));
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      copy[key] = cloneGarageValue(item);
    }
    return copy as T;
  }
  return value;
}

/** Replaces every field on `target` with a deep copy of `next`, deleting stale keys. */
export function replaceGarageState(target: GarageState, next: GarageState): void {
  const targetRecord = target as unknown as Record<string, unknown>;
  const nextRecord = next as unknown as Record<string, unknown>;
  for (const key of Object.keys(targetRecord)) {
    if (!Object.hasOwn(nextRecord, key)) delete targetRecord[key];
  }
  for (const [key, value] of Object.entries(nextRecord)) {
    targetRecord[key] = cloneGarageValue(value);
  }
}

/**
 * Picks an owned, class-eligible car for a restricted mode: prefers `previewCarId`, then
 * `state.activeCarId`, then the first owned car in the mode's allowed & unlocked classes, or `null`.
 */
export function resolveAllowedModeCar(
  state: GarageState,
  rule: ClassRestriction,
  previewCarId: string,
  freeAll = false,
): string | null {
  const allowedClasses = classesFor(rule);
  const usable = (id: string) => {
    const car = getCar(id);
    return car.id === id
      && allowedClasses.some(c => c.id === car.class)
      && isUnlocked('class', car.class, state, freeAll)
      && isCarOwned(state, id, freeAll);
  };
  if (usable(previewCarId)) return previewCarId;
  if (usable(state.activeCarId)) return state.activeCarId;
  for (const cls of allowedClasses) {
    if (!isUnlocked('class', cls.id, state, freeAll)) continue;
    const match = carsFor(cls.id).find(car => isCarOwned(state, car.id, freeAll));
    if (match) return match.id;
  }
  return null;
}

/** Resets `target` in-place back to a fresh starter garage. */
export function resetGarageState(target: GarageState): void {
  replaceGarageState(target, defaultGarage());
}
