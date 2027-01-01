// Unit tests for Phase 2 Time Trial meta layer:
// calibrated 24-board medal targets, garage v3 -> v4 migration & corrupt-data sanitization,
// one-time medal cash anti-farming, PB improvement bonuses, and immediate lap persistence.
import { describe, expect, it } from 'vitest';
import { CAR_CLASS_IDS } from '../src/car/cars';
import { STARTING_CASH } from '../src/meta/economy';
import {
  GARAGE_SCHEMA_VERSION,
  GARAGE_STORAGE_KEYS,
  exportGarage,
  importGarage,
  loadGarage,
  resetGarageState,
  type StorageAdapter,
} from '../src/meta/garage';
import {
  TIME_TRIAL_MEDALS,
  TIME_TRIAL_MEDAL_ORDER,
  evaluateTimeTrialMedals,
  getTimeTrialMedals,
  nextMedalTarget,
} from '../src/meta/timeTrialMedals';
import {
  TIME_TRIAL_MEDAL_CASH,
  TIME_TRIAL_PB_CASH,
  recordTimeTrialLap,
  summarizeBuildLabel,
} from '../src/meta/timeTrialRewards';
import { TRACKS } from '../src/tracks/registry';

function memoryStorage(initial: readonly (readonly [string, string])[] = []) {
  const map = new Map<string, string>(initial);
  const writes: string[] = [];
  const store: StorageAdapter = {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      writes.push(key);
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
  return { map, writes, store };
}

describe('Time Trial medal calibration & evaluation', () => {
  const selectable = TRACKS.filter((t) => t.selectable);

  it('covers all 8 playable circuits × 3 classes with strict tier and class ordering', () => {
    expect(selectable).toHaveLength(8);
    expect(Object.keys(TIME_TRIAL_MEDALS).sort()).toEqual(selectable.map((t) => t.id).sort());

    for (const track of selectable) {
      for (const cls of CAR_CLASS_IDS) {
        const targets = getTimeTrialMedals(track.id, cls);
        expect(targets, `${track.id}/${cls} missing targets`).not.toBeNull();
        expect(targets!.radical).toBeGreaterThan(15);
        expect(targets!.radical, `${track.id}/${cls} radical < gold`).toBeLessThan(targets!.gold);
        expect(targets!.gold, `${track.id}/${cls} gold < silver`).toBeLessThan(targets!.silver);
        expect(targets!.silver, `${track.id}/${cls} silver < bronze`).toBeLessThan(targets!.bronze);
      }

      // Faster classes must have faster targets on the same circuit.
      const street = getTimeTrialMedals(track.id, 'street')!;
      const tuner = getTimeTrialMedals(track.id, 'tuner')!;
      const superCls = getTimeTrialMedals(track.id, 'super')!;
      for (const medal of TIME_TRIAL_MEDAL_ORDER) {
        expect(superCls[medal], `${track.id} super < tuner (${medal})`).toBeLessThan(tuner[medal]);
        expect(tuner[medal], `${track.id} tuner < street (${medal})`).toBeLessThan(street[medal]);
      }
    }

    expect(getTimeTrialMedals('unknown-track', 'street')).toBeNull();
  });

  it('evaluates exact target boundaries and nextMedalTarget progression', () => {
    const t = getTimeTrialMedals('c1-shinkai-bay', 'street')!;
    expect(evaluateTimeTrialMedals('c1-shinkai-bay', 'street', t.bronze + 0.01)).toEqual([]);
    expect(evaluateTimeTrialMedals('c1-shinkai-bay', 'street', t.bronze)).toEqual(['bronze']);
    expect(evaluateTimeTrialMedals('c1-shinkai-bay', 'street', t.silver)).toEqual(['bronze', 'silver']);
    expect(evaluateTimeTrialMedals('c1-shinkai-bay', 'street', t.gold)).toEqual(['bronze', 'silver', 'gold']);
    expect(evaluateTimeTrialMedals('c1-shinkai-bay', 'street', t.radical)).toEqual([
      'bronze', 'silver', 'gold', 'radical',
    ]);
    expect(evaluateTimeTrialMedals('c1-shinkai-bay', 'street', 0)).toEqual([]);
    expect(evaluateTimeTrialMedals('c1-shinkai-bay', 'street', -5)).toEqual([]);
    expect(evaluateTimeTrialMedals('c1-shinkai-bay', 'street', Number.NaN)).toEqual([]);

    expect(nextMedalTarget('c1-shinkai-bay', 'street', [])).toEqual({ medal: 'bronze', target: t.bronze });
    expect(nextMedalTarget('c1-shinkai-bay', 'street', ['bronze'])).toEqual({ medal: 'silver', target: t.silver });
    expect(nextMedalTarget('c1-shinkai-bay', 'street', ['bronze', 'silver'])).toEqual({ medal: 'gold', target: t.gold });
    expect(nextMedalTarget('c1-shinkai-bay', 'street', ['bronze', 'silver', 'gold'])).toEqual({
      medal: 'radical',
      target: t.radical,
    });
    expect(nextMedalTarget('c1-shinkai-bay', 'street', ['bronze', 'silver', 'gold', 'radical'])).toBeNull();
    expect(nextMedalTarget('nonexistent', 'street', [])).toBeNull();
  });
});

describe('Garage schema v4 migration & Time Trial sanitization', () => {
  it('migrates v1, v2, and v3 saves cleanly to v4 with empty timeTrial containers', () => {
    expect(GARAGE_SCHEMA_VERSION).toBe(4);
    expect(GARAGE_STORAGE_KEYS[0]).toBe('urr.garage.v4');
    expect(GARAGE_STORAGE_KEYS).toEqual(['urr.garage.v4', 'urr.garage.v3', 'urr.garage.v2', 'urr.garage.v1']);

    const v3Raw = JSON.stringify({
      version: 3,
      cash: 6400,
      totalEarned: 12000,
      racesFinished: 8,
      activeCarId: 'shinkai-rs',
      ownedCars: ['shinkai-rs', 'breaker-gt'],
      ownedParts: ['wing:gt'],
      ownedTunes: { 'shinkai-rs': ['engine:pro'] },
      builds: { 'shinkai-rs': { engine: 'engine:pro' } },
      unlockedIds: ['paint/paint:ice'],
      bestTimes: { 'c1-shinkai-bay': { 'shinkai-rs': { lap: 41.2, raceByLaps: { 3: 125.4 } } } },
    });

    const { store } = memoryStorage([['urr.garage.v3', v3Raw]]);
    const loaded = loadGarage(store);
    expect(loaded.version).toBe(4);
    expect(loaded.cash).toBe(6400);
    expect(loaded.ownedCars).toContain('breaker-gt');
    expect(loaded.bestTimes['c1-shinkai-bay']['shinkai-rs'].lap).toBe(41.2);
    expect(loaded.timeTrial.classRecords).toEqual({});
    expect(loaded.timeTrial.carBestLaps).toEqual({});

    const v1Imported = importGarage(JSON.stringify({ cash: 1500, ownedCars: ['shinkai-rs'] }));
    expect(v1Imported?.version).toBe(4);
    expect(v1Imported?.timeTrial.classRecords).toEqual({});
  });

  it('sanitizes corrupt timeTrial fields during loadGarage/importGarage and clears them on resetGarageState', () => {
    const raw = JSON.stringify({
      version: 4,
      cash: 2000,
      ownedCars: ['shinkai-rs'],
      timeTrial: {
        classRecords: {
          'c1-shinkai-bay': {
            street: {
              bestLap: 41.5,
              bestSectors: [13.2, 14.1, 14.2],
              carId: 'shinkai-rs',
              buildLabel: '  Pro Engine  ',
              slots: { engine: 'engine:pro', fakeSlot: 'foo', wing: 'wing:bogus', toString: 'bad', constructor: 'bad' },
              medals: ['silver', 'bogus', 'bronze', 'silver', 99],
            },
            // Mismatched car class (street car on super board) -> must be dropped.
            super: {
              bestLap: 35.0,
              carId: 'shinkai-rs',
              buildLabel: 'Invalid class',
              slots: {},
              medals: ['gold'],
            },
            // Invalid class key -> dropped.
            hyper: {
              bestLap: 30.0,
              carId: 'vector-s',
              buildLabel: 'Bad',
              slots: {},
              medals: ['radical'],
            },
            // Non-positive lap time -> dropped.
            tuner: {
              bestLap: -12,
              carId: 'breaker-gt',
              buildLabel: 'Neg',
              slots: {},
              medals: ['bronze'],
            },
          },
          'c2-kurogane-ridge': {
            street: {
              bestLap: 45.2,
              bestSectors: [15.0, -1, 15.0], // corrupt sectors stripped, valid record kept
              carId: 'kanjo-r',
              buildLabel: '',
              slots: {},
              medals: ['bronze'],
            },
          },
        },
        carBestLaps: {
          'c1-shinkai-bay': {
            'shinkai-rs': 41.5,
            'kanjo-r': -5,
            'not-a-car': 40.0,
            'kitsune': Number.NaN,
          },
        },
      },
    });

    const parsed = importGarage(raw)!;
    expect(parsed).not.toBeNull();
    expect(parsed.timeTrial.classRecords['c1-shinkai-bay']?.street).toEqual({
      bestLap: 41.5,
      bestSectors: [13.2, 14.1, 14.2],
      carId: 'shinkai-rs',
      buildLabel: 'Pro Engine',
      slots: { engine: 'engine:pro' },
      medals: ['bronze', 'silver'],
    });
    expect(parsed.timeTrial.classRecords['c1-shinkai-bay']?.super).toBeUndefined();
    expect(parsed.timeTrial.classRecords['c1-shinkai-bay']?.tuner).toBeUndefined();
    expect(parsed.timeTrial.classRecords['c2-kurogane-ridge']?.street).toEqual({
      bestLap: 45.2,
      carId: 'kanjo-r',
      buildLabel: 'Stock',
      slots: {},
      medals: ['bronze'],
    });
    expect(parsed.timeTrial.carBestLaps['c1-shinkai-bay']).toEqual({ 'shinkai-rs': 41.5 });

    // Round-trip export -> import preserves valid timeTrial data.
    const roundTrip = importGarage(exportGarage(parsed))!;
    expect(roundTrip.timeTrial).toEqual(parsed.timeTrial);

    // Malformed timeTrial type rejected by importGarage.
    expect(importGarage(JSON.stringify({ version: 4, cash: 500, timeTrial: 'bad' }))).toBeNull();
    expect(importGarage(JSON.stringify({ version: 4, cash: 500, timeTrial: [] }))).toBeNull();

    // resetGarageState wipes all Time Trial records.
    resetGarageState(parsed);
    expect(parsed.cash).toBe(STARTING_CASH);
    expect(Object.keys(parsed.timeTrial.classRecords)).toEqual([]);
    expect(Object.keys(parsed.timeTrial.carBestLaps)).toEqual([]);
  });
});

describe('Time Trial rewards, anti-farming & immediate persistence', () => {
  it('pays medals once, pays PB bonus only when beating an existing Class PB, ignores dirty/autopilot, and saves immediately', () => {
    const { map, writes, store } = memoryStorage();
    const garage = loadGarage(store);
    const startCash = garage.cash;
    const targets = getTimeTrialMedals('c1-shinkai-bay', 'street')!;

    // 1. Dirty lap & autopilot lap -> zero payout, no mutation, no save.
    const dirtyRes = recordTimeTrialLap(garage, {
      trackId: 'c1-shinkai-bay',
      carId: 'shinkai-rs',
      lapTime: targets.radical - 1,
      dirty: true,
    }, store);
    expect(dirtyRes.totalCash).toBe(0);
    expect(dirtyRes.isClassPb).toBe(false);
    expect(writes).toHaveLength(0);

    const autoRes = recordTimeTrialLap(garage, {
      trackId: 'c1-shinkai-bay',
      carId: 'shinkai-rs',
      lapTime: targets.radical - 1,
      autopilot: true,
    }, store);
    expect(autoRes.totalCash).toBe(0);
    expect(writes).toHaveLength(0);

    // 2. First clean lap slower than Bronze -> sets PB, $0 payout (no PB bonus on first lap!).
    const slowFirst = recordTimeTrialLap(garage, {
      trackId: 'c1-shinkai-bay',
      carId: 'shinkai-rs',
      lapTime: targets.bronze + 2.0,
      sectors: [15.5, 16.0, 16.4],
      slots: {},
    }, store);
    expect(slowFirst.isClassPb).toBe(true);
    expect(slowFirst.isCarPb).toBe(true);
    expect(slowFirst.previousClassPb).toBeNull();
    expect(slowFirst.newlyUnlockedMedals).toEqual([]);
    expect(slowFirst.medalCash).toBe(0);
    expect(slowFirst.pbCash).toBe(0);
    expect(slowFirst.totalCash).toBe(0);
    expect(slowFirst.buildLabel).toBe('Stock');
    expect(garage.cash).toBe(startCash);
    expect(writes).toEqual([GARAGE_STORAGE_KEYS[0]]);

    // 3. Repeating slower lap -> $0, no overwrite, no save.
    const slowRepeat = recordTimeTrialLap(garage, {
      trackId: 'c1-shinkai-bay',
      carId: 'shinkai-rs',
      lapTime: targets.bronze + 5.0,
    }, store);
    expect(slowRepeat.isClassPb).toBe(false);
    expect(slowRepeat.isCarPb).toBe(false);
    expect(slowRepeat.totalCash).toBe(0);
    expect(writes).toHaveLength(1);

    // 4. Clean Silver lap -> unlocks Bronze + Silver one-time bonuses + existing-PB bonus!
    const silverLap = recordTimeTrialLap(garage, {
      trackId: 'c1-shinkai-bay',
      carId: 'shinkai-rs',
      lapTime: targets.silver - 0.1,
      sectors: [14.0, 14.1, 14.1],
      slots: { engine: 'engine:street', tyres: 'tyres:street' },
    }, store);
    const expectedMedalCash = TIME_TRIAL_MEDAL_CASH.street.bronze + TIME_TRIAL_MEDAL_CASH.street.silver;
    const expectedPbCash = TIME_TRIAL_PB_CASH.street;
    expect(silverLap.isClassPb).toBe(true);
    expect(silverLap.newlyUnlockedMedals).toEqual(['bronze', 'silver']);
    expect(silverLap.medalCash).toBe(expectedMedalCash);
    expect(silverLap.pbCash).toBe(expectedPbCash);
    expect(silverLap.totalCash).toBe(expectedMedalCash + expectedPbCash);
    expect(silverLap.buildLabel).toBe('Street Engine · Street Tyres');
    expect(garage.cash).toBe(startCash + expectedMedalCash + expectedPbCash);
    expect(garage.totalEarned).toBe(expectedMedalCash + expectedPbCash);

    // Verify immediate persistence round-trip from storage.
    const persisted = loadGarage(store);
    expect(persisted.cash).toBe(garage.cash);
    expect(persisted.timeTrial.classRecords['c1-shinkai-bay']?.street?.medals).toEqual(['bronze', 'silver']);
    expect(persisted.timeTrial.classRecords['c1-shinkai-bay']?.street?.buildLabel).toBe('Street Engine · Street Tyres');
    expect(map.has(GARAGE_STORAGE_KEYS[0])).toBe(true);

    // 5. Re-running another Silver lap (not faster than PB) -> $0 (no double medal farming!).
    const repeatSilver = recordTimeTrialLap(garage, {
      trackId: 'c1-shinkai-bay',
      carId: 'shinkai-rs',
      lapTime: targets.silver,
    }, store);
    expect(repeatSilver.newlyUnlockedMedals).toEqual([]);
    expect(repeatSilver.medalCash).toBe(0);
    expect(repeatSilver.pbCash).toBe(0);
    expect(repeatSilver.totalCash).toBe(0);

    // 6. Different Street car beats its own Car PB without beating Class PB -> records Car PB, keeps Class PB, $0.
    const otherCar = recordTimeTrialLap(garage, {
      trackId: 'c1-shinkai-bay',
      carId: 'kanjo-r',
      lapTime: targets.bronze,
    }, store);
    expect(otherCar.isCarPb).toBe(true);
    expect(otherCar.isClassPb).toBe(false);
    expect(otherCar.totalCash).toBe(0);
    expect(garage.timeTrial.carBestLaps['c1-shinkai-bay']['kanjo-r']).toBe(targets.bronze);
    expect(garage.timeTrial.classRecords['c1-shinkai-bay']?.street?.carId).toBe('shinkai-rs');

    // 7. Radical lap in Bayside 280 -> unlocks Gold + Radical ONLY + PB cash, updates Class PB owner.
    const radicalLap = recordTimeTrialLap(garage, {
      trackId: 'c1-shinkai-bay',
      carId: 'bayside-280',
      lapTime: targets.radical - 0.2,
      sectors: [12.0, 12.1, 12.2],
      slots: {
        engine: 'engine:radical',
        turbo: 'turbo:radical',
        tyres: 'tyres:radical',
        drift: 'drift:radical',
      },
    }, store);
    expect(radicalLap.newlyUnlockedMedals).toEqual(['gold', 'radical']);
    expect(radicalLap.medalCash).toBe(TIME_TRIAL_MEDAL_CASH.street.gold + TIME_TRIAL_MEDAL_CASH.street.radical);
    expect(radicalLap.pbCash).toBe(TIME_TRIAL_PB_CASH.street);
    expect(radicalLap.buildLabel).toBe('Full Radical');
    expect(garage.timeTrial.classRecords['c1-shinkai-bay']?.street?.carId).toBe('bayside-280');
    expect(garage.timeTrial.classRecords['c1-shinkai-bay']?.street?.medals).toEqual([
      'bronze', 'silver', 'gold', 'radical',
    ]);
  });

  it('formats build labels cleanly across stock, full-tier, mixed, and unrecognized tunes and ignores blank trackIds', () => {
    expect(summarizeBuildLabel({})).toBe('Stock');
    expect(summarizeBuildLabel({ engine: 'engine:bogus', turbo: 'turbo:toString' })).toBe('Stock');
    expect(summarizeBuildLabel({
      engine: 'engine:pro', turbo: 'turbo:pro', tyres: 'tyres:pro', drift: 'drift:pro',
    })).toBe('Full Pro');
    expect(summarizeBuildLabel({ engine: 'engine:radical' })).toBe('Radical Engine');
    expect(summarizeBuildLabel({
      engine: 'engine:radical', turbo: 'turbo:pro', tyres: 'tyres:street',
    })).toBe('Eng Radical · Trb Pro · Tyr Street');

    const { writes, store } = memoryStorage();
    const garage = loadGarage(store);
    const blankRes = recordTimeTrialLap(garage, {
      trackId: '   ',
      carId: 'shinkai-rs',
      lapTime: 35,
    }, store);
    expect(blankRes.isClassPb).toBe(false);
    expect(blankRes.isCarPb).toBe(false);
    expect(blankRes.totalCash).toBe(0);
    expect(writes).toHaveLength(0);
    expect(Object.keys(garage.timeTrial.classRecords)).toEqual([]);
    expect(Object.keys(garage.timeTrial.carBestLaps)).toEqual([]);
  });
});
