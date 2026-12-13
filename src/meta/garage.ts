import { DEFAULT_CAR, getCar, ROSTER } from '../car/cars';
import { CUSTOM_SLOTS, defaultSlots, resolveLoadout, type CarLoadout } from '../car/customization';
import {
  STARTING_CASH,
  STARTER_CARS,
  STARTER_PARTS,
  carPrice,
  isTuneSlot,
  itemPrice,
} from './economy';

const KEY = 'urr.garage.v1';
type StorageAdapter = Pick<Storage, 'getItem' | 'setItem'>;

export interface GarageState {
  cash: number;
  totalEarned: number;
  racesFinished: number;
  activeCarId: string;
  ownedCars: string[];
  ownedParts: string[];
  ownedTunes: Record<string, string[]>;
  builds: Record<string, Record<string, string>>;
}

function defaultGarage(): GarageState {
  return {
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
  return freeAll || carPrice(carId) === 0 || state.ownedCars.includes(carId);
}

export function isSlotOwned(
  state: GarageState,
  carId: string,
  slotKey: string,
  id: string,
  freeAll = false,
): boolean {
  if (freeAll || itemPrice(slotKey, id) === 0) return true;
  if (isTuneSlot(slotKey)) return state.ownedTunes[carId]?.includes(id) ?? false;
  return state.ownedParts.includes(id);
}

export function loadGarage(storage?: StorageAdapter): GarageState {
  const state = defaultGarage();
  try {
    const raw = (storage ?? localStorage).getItem(KEY);
    if (!raw) return state;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return state;
    // Legacy pre-economy saves lack `cash`: reset cleanly to starter cash & starter unlocks.
    if (typeof data.cash !== 'number' || !Number.isFinite(data.cash) || data.cash < 0) return state;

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
      for (const [carId, list] of Object.entries(data.ownedTunes)) {
        if (!ROSTER.includes(carId) || !Array.isArray(list)) continue;
        const tunes = new Set<string>();
        for (const id of list) {
          if (typeof id === 'string') tunes.add(id);
        }
        if (tunes.size > 0) state.ownedTunes[carId] = [...tunes];
      }
    }

    if (typeof data.activeCarId === 'string' && state.ownedCars.includes(data.activeCarId)) {
      state.activeCarId = data.activeCarId;
    }

    if (data.builds && typeof data.builds === 'object' && !Array.isArray(data.builds)) {
      for (const [carId, saved] of Object.entries(data.builds)) {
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
  } catch { /* Corrupt or unavailable storage uses clean defaults. */ }
  return state;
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
  if (state.cash < price) return false;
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
    toBuy.push({ slotKey: item.slotKey, id: item.id, price: itemPrice(item.slotKey, item.id) });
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
