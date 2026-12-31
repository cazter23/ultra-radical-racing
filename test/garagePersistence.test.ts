import { describe, expect, it } from 'vitest';
import { getCar } from '../src/car/cars';
import { CUSTOM_SLOTS, TUNE_SLOTS } from '../src/car/customization';
import { RACE_UNLOCKS, type UnlockContext, type UnlockRule } from '../src/meta/access';
import { carsFor } from '../src/meta/catalog';
import { STARTING_CASH, STARTER_PARTS } from '../src/meta/economy';
import {
  GARAGE_BACKUP_KEY,
  GARAGE_SCHEMA_VERSION,
  GARAGE_STORAGE_KEYS,
  evaluateRaceUnlocks,
  importGarage,
  loadGarage,
  recordRaceProgress,
  replaceGarageState,
  resetGarageState,
  resolveAllowedModeCar,
  type GarageState,
} from '../src/meta/garage';

function memoryStorage(initial: readonly (readonly [string, string])[] = []) {
  const map = new Map<string, string>(initial);
  const writes: [string, string][] = [];
  return {
    map,
    writes,
    store: {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => {
        writes.push([key, value]);
        map.set(key, value);
      },
    },
  };
}

function unlockContext(
  state: GarageState,
  overrides: Partial<{
    trackId: string;
    carId: string;
    position: number;
    finishTime: number;
    lapTimes: number[];
  }> = {},
): UnlockContext {
  const carId = overrides.carId ?? 'shinkai-rs';
  return {
    trackId: overrides.trackId ?? 'c1-shinkai-bay',
    carId,
    carClass: getCar(carId).class,
    result: {
      lapTimes: overrides.lapTimes ?? [50, 50],
      finishTime: overrides.finishTime ?? 100,
      ...(overrides.position !== undefined ? { position: overrides.position } : {}),
    },
    state,
  };
}

describe('garage persistence hardening', () => {
  it('backs up corrupt, future-version and invalid saves without overwriting the original key', () => {
    const raws = [
      '{not-json',
      JSON.stringify({ version: 99, cash: 9999, ownedCars: ['shinkai-rs'] }),
      JSON.stringify({ version: GARAGE_SCHEMA_VERSION }),
    ];
    for (const raw of raws) {
      const { map, writes, store } = memoryStorage([[GARAGE_STORAGE_KEYS[0], raw]]);
      const loaded = loadGarage(store);
      expect(loaded.cash).toBe(STARTING_CASH);
      expect(loaded.version).toBe(GARAGE_SCHEMA_VERSION);
      expect(map.get(GARAGE_BACKUP_KEY)).toBe(raw);
      expect(map.get(GARAGE_STORAGE_KEYS[0])).toBe(raw);
      expect(writes).toEqual([[GARAGE_BACKUP_KEY, raw]]);
    }

    expect(loadGarage({ getItem: () => '{bad' }).cash).toBe(STARTING_CASH);
    const blocked = () => { throw new Error('blocked'); };
    expect(loadGarage({ getItem: () => '{bad', setItem: blocked }).cash).toBe(STARTING_CASH);
  });

  it('reads legacy storage keys in newest-first order', () => {
    const v2 = JSON.stringify({
      version: 2,
      cash: 1234,
      ownedCars: ['shinkai-rs'],
      unlockedIds: [],
      bestTimes: {},
    });
    const onlyV2 = memoryStorage([[GARAGE_STORAGE_KEYS[1], v2]]);
    expect(loadGarage(onlyV2.store).cash).toBe(1234);

    const both = memoryStorage([
      [GARAGE_STORAGE_KEYS[0], JSON.stringify({ version: 3, cash: 5678 })],
      [GARAGE_STORAGE_KEYS[1], v2],
    ]);
    expect(loadGarage(both.store).cash).toBe(5678);
  });

  it('replaceGarageState and resetGarageState replace every field and nested object cleanly', () => {
    const target = loadGarage(memoryStorage().store) as GarageState & Record<string, unknown>;
    target.cash = 99999;
    target.ownedCars = ['shinkai-rs', 'kanjo-r'];
    target.ownedParts = ['wing:gt'];
    target.ownedTunes = { 'kanjo-r': ['engine:street'] };
    target.builds = { 'kanjo-r': { paint: 'paint:ice' } };
    target.bestTimes = { 'c1-shinkai-bay': { 'kanjo-r': { lap: 50, raceByLaps: { 2: 120 } } } };
    target.staleField = 'should vanish';

    const next = loadGarage(memoryStorage().store);
    next.cash = 4321;
    next.ownedCars = ['shinkai-rs', 'vector-s'];
    next.ownedTunes = { 'vector-s': ['turbo:pro'] };
    next.builds = { 'vector-s': { paint: 'paint:rose' } };
    next.bestTimes = { elevation: { 'vector-s': { raceByLaps: { 3: 90 } } } };

    replaceGarageState(target, next);
    expect(target.cash).toBe(4321);
    expect('staleField' in target).toBe(false);
    expect(target.ownedCars).toEqual(['shinkai-rs', 'vector-s']);
    expect(target.ownedParts).toEqual([...STARTER_PARTS]);
    expect(target.ownedTunes).toEqual({ 'vector-s': ['turbo:pro'] });
    expect(target.builds).toEqual({ 'vector-s': { paint: 'paint:rose' } });
    expect(target.bestTimes).toEqual({ elevation: { 'vector-s': { raceByLaps: { 3: 90 } } } });
    expect(target.ownedCars).not.toBe(next.ownedCars);
    expect(target.ownedTunes['vector-s']).not.toBe(next.ownedTunes['vector-s']);
    expect(target.builds['vector-s']).not.toBe(next.builds['vector-s']);

    next.builds['vector-s'].paint = 'paint:graphite';
    next.ownedCars.push('kanjo-r');
    expect(target.builds['vector-s'].paint).toBe('paint:rose');
    expect(target.ownedCars).toEqual(['shinkai-rs', 'vector-s']);

    resetGarageState(target);
    expect(target.cash).toBe(STARTING_CASH);
    expect(target.activeCarId).toBe('shinkai-rs');
    expect(target.ownedCars).toEqual(['shinkai-rs']);
    expect(target.ownedParts).toEqual([...STARTER_PARTS]);
    expect(target.ownedTunes).toEqual({});
    expect(target.builds).toEqual({});
    expect(Object.keys(target.bestTimes)).toEqual([]);
    expect(target.unlockedIds).toEqual([]);

    target.staleField = 'again';
    resetGarageState(target);
    expect('staleField' in target).toBe(false);
  });

  it('hydrates only known ownedParts, ownedTunes and well-formed unlockedIds', () => {
    const validTune = CUSTOM_SLOTS[TUNE_SLOTS[0]].options[1].id;
    const raw = JSON.stringify({
      version: GARAGE_SCHEMA_VERSION,
      cash: 1000,
      ownedParts: ['wing:gt', 'paint:cherry', 'not-a-part', 'paint:ice', 42, null, 'engine:radical'],
      ownedTunes: {
        'shinkai-rs': [validTune, 'engine:radical', 'bogus:tune', validTune, 7],
        'kanjo-r': ['not-a-tune'],
        'not-a-car': [validTune],
      },
      unlockedIds: [
        'paint/paint:ice', 'paint/paint:ice', 'bogus/paint:ice',
        'paint/', '/paint:ice', 'paint:paint:ice', 12,
      ],
    });

    const parsed = importGarage(raw);
    expect(parsed).not.toBeNull();
    expect(parsed!.ownedParts).toEqual(expect.arrayContaining([...STARTER_PARTS]));
    expect(parsed!.ownedParts).toContain('wing:gt');
    expect(parsed!.ownedParts).toContain('paint:cherry');
    expect(parsed!.ownedParts).toContain('paint:ice');
    expect(parsed!.ownedParts).not.toContain('not-a-part');
    expect(parsed!.ownedParts).not.toContain('engine:radical');
    expect(parsed!.ownedParts.every(id => typeof id === 'string')).toBe(true);
    expect(parsed!.ownedTunes['shinkai-rs']).toEqual([validTune, 'engine:radical']);
    expect('kanjo-r' in parsed!.ownedTunes).toBe(false);
    expect('not-a-car' in parsed!.ownedTunes).toBe(false);
    expect(parsed!.unlockedIds).toEqual(['paint/paint:ice']);

    const { store } = memoryStorage([[GARAGE_STORAGE_KEYS[0], raw]]);
    const loaded = loadGarage(store);
    expect(loaded.ownedParts).not.toContain('not-a-part');
    expect(loaded.ownedTunes['shinkai-rs']).toEqual([validTune, 'engine:radical']);
    expect('kanjo-r' in loaded.ownedTunes).toBe(false);
    expect(loaded.unlockedIds).toEqual(['paint/paint:ice']);
  });

  it('evaluates predicate unlock rules without double-unlocking or mutating global rules', () => {
    const state = loadGarage(memoryStorage().store);
    const podium: UnlockRule = {
      kind: 'paint',
      id: 'paint:ice',
      name: 'Podium ice',
      condition: 'Finish on the podium',
      check: ctx => (ctx.result.position ?? Infinity) <= 3,
    };
    expect(evaluateRaceUnlocks(state, unlockContext(state, { position: 4 }), [podium])).toEqual([]);
    expect(evaluateRaceUnlocks(state, unlockContext(state), [podium])).toEqual([]);
    expect(state.unlockedIds).toEqual([]);

    expect(evaluateRaceUnlocks(state, unlockContext(state, { position: 2 }), [podium])).toEqual(['Podium ice']);
    expect(state.unlockedIds).toEqual(['paint/paint:ice']);
    expect(evaluateRaceUnlocks(state, unlockContext(state, { position: 1 }), [podium])).toEqual([]);
    expect(state.unlockedIds).toEqual(['paint/paint:ice']);

    const scopedRules: UnlockRule[] = [
      {
        kind: 'part', id: 'wing:gt', name: 'Elevation wing', condition: 'Finish at Arashi Dam',
        check: ctx => ctx.trackId === 'elevation',
      },
      {
        kind: 'part', id: 'kit:cyber', name: 'Tuner kit', condition: 'Finish in a Tuner',
        check: ctx => ctx.carClass === 'tuner',
      },
    ];
    expect(evaluateRaceUnlocks(
      state,
      unlockContext(state, { trackId: 'c1-shinkai-bay', carId: 'shinkai-rs' }),
      scopedRules,
    )).toEqual([]);
    expect(evaluateRaceUnlocks(
      state,
      unlockContext(state, { trackId: 'elevation', carId: 'shinkai-rs' }),
      scopedRules,
    )).toEqual(['Elevation wing']);
    expect(evaluateRaceUnlocks(
      state,
      unlockContext(state, { trackId: 'c1-shinkai-bay', carId: 'breaker-gt' }),
      scopedRules,
    )).toEqual(['Tuner kit']);
    expect(state.unlockedIds).toEqual(['paint/paint:ice', 'part/wing:gt', 'part/kit:cyber']);

    const trackState = loadGarage(memoryStorage().store);
    const trackRule: UnlockRule = {
      kind: 'track', id: 'elevation', name: 'Elevation access', condition: 'Finish at Arashi Dam',
      check: ctx => ctx.trackId === 'elevation',
    };
    expect(evaluateRaceUnlocks(
      trackState,
      unlockContext(trackState, { trackId: 'c1-shinkai-bay' }),
      [trackRule],
    )).toEqual([]);
    expect(evaluateRaceUnlocks(
      trackState,
      unlockContext(trackState, { trackId: 'elevation' }),
      [trackRule],
    )).toEqual(['Elevation access']);
    expect(trackState.unlockedIds).toEqual(['track/elevation']);
  });

  it('recordRaceProgress honors the default predicate rule and never unlocks twice', () => {
    const state = loadGarage(memoryStorage().store);
    expect(RACE_UNLOCKS).toHaveLength(1);
    expect(recordRaceProgress(state, 'c1-shinkai-bay', 'shinkai-rs', {
      finishTime: null,
      lapTimes: [40],
    })).toEqual({ lapImproved: false, raceImproved: false, unlocked: [] });
    expect(state.unlockedIds).toEqual([]);

    const first = recordRaceProgress(state, 'c1-shinkai-bay', 'shinkai-rs', {
      finishTime: 100,
      lapTimes: [50, 50],
      position: 5,
    });
    expect(first.unlocked).toEqual(['Ice paint']);
    expect(state.unlockedIds).toEqual(['paint/paint:ice']);

    const second = recordRaceProgress(state, 'c1-shinkai-bay', 'shinkai-rs', {
      finishTime: 95,
      lapTimes: [48, 47],
      position: 1,
    });
    expect(second.unlocked).toEqual([]);
    expect(state.unlockedIds).toEqual(['paint/paint:ice']);
  });

  it('resolveAllowedModeCar enforces mode.allowedClasses and ownership with deterministic fallback', () => {
    const state = loadGarage(memoryStorage().store);
    const [tuner0, tuner1, tuner2] = carsFor('tuner').map(c => c.id);
    // Starter garage owns only 'shinkai-rs' (street).
    expect(resolveAllowedModeCar(state, { allowedClasses: ['tuner'] }, 'shinkai-rs')).toBeNull();
    expect(resolveAllowedModeCar(state, { allowedClasses: ['tuner'] }, tuner0)).toBeNull();
    expect(resolveAllowedModeCar(state, { allowedClasses: [] }, 'shinkai-rs')).toBeNull();
    // Free Play unlocks all cars in allowed classes.
    expect(resolveAllowedModeCar(state, { allowedClasses: ['tuner'] }, tuner1, true)).toBe(tuner1);
    expect(resolveAllowedModeCar(state, { allowedClasses: ['tuner'] }, 'shinkai-rs', true)).toBe(tuner0);

    // Owning tuner cars lets a tuner-only mode fall back to the first owned one when activeCarId is street.
    state.ownedCars.push(tuner0, tuner1);
    expect(resolveAllowedModeCar(state, { allowedClasses: ['tuner'] }, 'shinkai-rs')).toBe(tuner0);
    // Prefers an owned, eligible previewCarId over the first fallback.
    expect(resolveAllowedModeCar(state, { allowedClasses: ['tuner'] }, tuner1)).toBe(tuner1);
    // Falls back to activeCarId when previewCarId is unowned or disallowed.
    state.activeCarId = tuner1;
    expect(resolveAllowedModeCar(state, { allowedClasses: ['tuner'] }, 'shinkai-rs')).toBe(tuner1);
    expect(resolveAllowedModeCar(state, { allowedClasses: ['tuner'] }, tuner2)).toBe(tuner1);
  });
});
