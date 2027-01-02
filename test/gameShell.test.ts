import { expect, it, vi } from 'vitest';
import { EventBus, type GameEvents } from '../src/game/events';
import { buildRaceWorld, type RaceSetup } from '../src/game/raceSetup';
import type { RaceResult } from '../src/game/systems/race';
import type { CarEntity } from '../src/game/world';
import { carsFor, classesFor, MODES } from '../src/meta/catalog';
import { isUnlocked, priceOf, unlockKey, unlockRequirement } from '../src/meta/access';
import {
  calculateRacePayout,
  computeRisk,
  createRaceTelemetry,
  estimateFirstPlacePurse,
  STARTING_CASH,
} from '../src/meta/economy';
import {
  GARAGE_SCHEMA_VERSION,
  GARAGE_STORAGE_KEYS,
  buyCar,
  buyParts,
  isCarOwned,
  isSlotOwned,
  loadGarage,
  loadoutFor,
  recordRaceProgress,
  saveGarage,
} from '../src/meta/garage';
import { loadSettings, saveSettings } from '../src/meta/settings';
import * as tracks from '../src/tracks/registry';
import { TRACKS } from '../src/tracks/registry';
import { outline, startingGrid } from '../src/ui/circuit';

const mode = MODES[0];
const player = { index: 0, loadout: { carId: 'vector-s', slots: { paint: 'paint:rose' } } };
const choices = { trackId: 'test', players: [player], options: {} };

it('maps Shinkai landmarks, bay, tunnel and raised deck in race order', () => {
  const map = outline(tracks.getTrackDef('c1-shinkai-bay'));
  expect(map.coast).not.toBe('');
  expect(map.streets.join('')).not.toContain('NaN');
  expect(Math.max(...map.heights)).toBeGreaterThanOrEqual(9);
  const [[start, end]] = map.tunnels;
  expect(start).toBeGreaterThan(map.edges.get('shutoRamp')!);
  expect(end).toBeLessThan(map.edges.get('skywaySweeper')!);
  expect(map.edges.get('skywaySweeper')!).toBeLessThan(map.edges.get('harbourJump')!);
});

it('previews the actual grid with roster names, crew numbers, player paint and solo events', () => {
  const def = tracks.getTrackDef('c1-shinkai-bay');
  const setup = mode.toRaceSetup({ ...choices, trackId: def.id });
  const lineup = startingGrid(def, setup);
  expect(lineup).toHaveLength(6);
  expect(lineup.at(-1)?.name).toBe('YOU');
  expect(lineup.at(-1)?.car.id).toBe(player.loadout.carId);
  const rivals = lineup.slice(0, -1);
  expect(new Set(rivals.map(r => r.name)).size).toBe(5);
  expect(rivals.every(r => r.number.length > 0 && r.styleLabel.length > 0)).toBe(true);
  const solo = startingGrid(def, { ...setup, entrants: [{ driver: 'player', paint: 0x012345 }] });
  expect(solo).toMatchObject([{ player: true, name: 'YOU', paint: 0x012345 }]);
});

it('plots every circuit and fixture from the timing line within the SVG margins', () => {
  for (const def of TRACKS) {
    const track = def.build();
    const { km, path, start } = outline(def);
    expect(km).toBe((track.length / 1000).toFixed(2));
    expect(path.startsWith('M' + start.join(','))).toBe(true);
    expect(path.endsWith('Z')).toBe(true);
    const values = path.slice(1, -1).split(/[ ,]/).map(Number);
    expect(Math.min(...values)).toBe(10);
    expect(Math.max(...values)).toBe(290);
    const shifted = outline({ ...def, build: () => {
      const route = def.build();
      Object.defineProperty(route, 'startS', { value: track.wrapS(track.startS + track.length / 2) });
      return route;
    } });
    expect(shifted.start.join(',')).toBe(path.slice(1, -1).split(' ')[240]);
  }
});

it('maps schema defaults and all custom options to an independent grid', () => {
  const defaults = mode.toRaceSetup(choices);
  expect(defaults).toMatchObject({ trackId: 'test', mode: mode.id, difficulty: 'normal', laps: 3 });
  expect(defaults.entrants).toHaveLength(6);
  for (const difficulty of ['easy', 'normal', 'hard'] as const) {
    for (let rivals = 0; rivals <= 7; rivals++) {
      const setup = mode.toRaceSetup({ ...choices, options: { laps: 7, rivals, difficulty } });
      expect(setup).toMatchObject({ laps: 7, difficulty });
      expect(setup.entrants).toHaveLength(rivals + 1);
      expect(setup.entrants.at(-1)).toMatchObject({ driver: 'player', playerIndex: 0, loadout: player.loadout });
      expect(setup.entrants.at(-1)?.loadout?.slots).not.toBe(player.loadout.slots);
    }
  }
});

it('uses the selected circuit’s lap and look settings', () => {
  const track = tracks.getTrackDef('elevation');
  expect(mode.toRaceSetup({ ...choices, trackId: track.id }).laps).toBe(3);
  const custom = {
    ...track, defaultLaps: 4, defaultLook: 'dusk' as const, biome: 'harbour' as const,
  };
  const lookup = vi.spyOn(tracks, 'getTrackDef').mockReturnValue(custom);
  try {
    expect(mode.defaultsFor(custom)).toMatchObject({ laps: 4, look: 'dusk' });
    expect(mode.toRaceSetup({ ...choices, trackId: track.id }))
      .toMatchObject({ laps: 4, look: 'dusk' });
    expect(mode.toRaceSetup({ ...choices, trackId: track.id, options: { laps: 6, look: 'night' } }))
      .toMatchObject({ laps: 6, look: 'night' });
  } finally {
    lookup.mockRestore();
  }
});

it('filters classes by both mode and event, and matches AI rivals to player class', () => {
  expect(classesFor(mode).map(c => c.id)).toEqual(['street', 'tuner', 'super']);
  expect(classesFor({ allowedClasses: ['street'] }, { allowedClasses: ['sport'] })).toEqual([]);
  const streetIds = carsFor('street').map(c => c.id);
  const tunerIds = carsFor('tuner').map(c => c.id);
  const superIds = carsFor('super').map(c => c.id);
  expect(streetIds.length).toBeGreaterThanOrEqual(5);
  expect(tunerIds.length).toBeGreaterThanOrEqual(5);
  expect(superIds.length).toBeGreaterThanOrEqual(5);
  for (const id of ['shinkai-rs', 'kanjo-r', 'kitsune', 'sora-spyder', 'bayside-280']) expect(streetIds).toContain(id);
  for (const id of ['breaker-gt', 'strada-evo', 'ronin-rx', 'kurogane-tourer', 'koru-spec-v']) expect(tunerIds).toContain(id);
  for (const id of ['vector-s', 'solstice-lm', 'sirocco', 'velune-45', 'helios-9']) expect(superIds).toContain(id);
  expect(carsFor('sport')).toEqual([]);
  const selectableIds = TRACKS.filter(t => t.selectable).map(t => t.id);
  expect(selectableIds.length).toBeGreaterThanOrEqual(8);
  expect(new Set(selectableIds).size).toBe(selectableIds.length);
  for (const id of ['c1-shinkai-bay', 'c2-kurogane-ridge', 'c3-minato-interchange', 'c4-arashi-dam', 'c5-yotsuba-metro', 'c6-tatsumi-wangan', 'c7-sakuragi-canal', 'c8-kazan-steelworks']) {
    expect(selectableIds).toContain(id);
  }

  const superSetup = mode.toRaceSetup(choices);
  const superRivals = superSetup.entrants.filter(e => e.driver !== 'player');
  expect(superRivals.every(r => superIds.includes(r.carId ?? ''))).toBe(true);
  expect(new Set(superRivals.map(r => r.carId)).size).toBe(5);
  expect(superRivals.every(r => r.loadout?.slots.engine === 'engine:stock')).toBe(true);
  const tunerSetup = mode.toRaceSetup({
    ...choices,
    players: [{ index: 0, loadout: { carId: 'strada-evo', slots: {} } }],
  });
  const tunerRivals = tunerSetup.entrants.filter(e => e.driver !== 'player');
  expect(tunerRivals.every(r => tunerIds.includes(r.carId ?? ''))).toBe(true);
  expect(new Set(tunerRivals.map(r => r.carId)).size).toBe(5);
  const streetSetup = mode.toRaceSetup({
    ...choices,
    players: [{ index: 0, loadout: { carId: 'shinkai-rs', slots: {} } }],
  });
  const streetRivals = streetSetup.entrants.filter(e => e.driver !== 'player');
  expect(streetRivals.every(r => streetIds.includes(r.carId ?? ''))).toBe(true);
  expect(new Set(streetRivals.map(r => r.carId)).size).toBe(5);

  const hardVsStock = mode.toRaceSetup({ ...choices, options: { difficulty: 'hard' } })
    .entrants.filter(e => e.driver !== 'player');
  expect(hardVsStock.slice(0, 3).every(r => r.loadout?.slots.engine === 'engine:street')).toBe(true);
  expect(hardVsStock.slice(3).every(r => r.loadout?.slots.engine === 'engine:pro')).toBe(true);

  const hardVsPro = mode.toRaceSetup({
    ...choices,
    players: [{
      index: 0,
      loadout: { carId: 'shinkai-rs', slots: { engine: 'engine:pro', turbo: 'turbo:pro', tyres: 'tyres:pro', drift: 'drift:pro' } },
    }],
    options: { difficulty: 'hard' },
  }).entrants.filter(e => e.driver !== 'player');
  expect(hardVsPro.every(r => r.loadout?.slots.engine === 'engine:radical')).toBe(true);
});

it('uses the profile for access independently of price and supports the freeAll override', () => {
  const profile = loadGarage();
  profile.cash = 100000;
  for (const kind of ['mode', 'track', 'class', 'event'] as const) {
    expect(isUnlocked(kind, 'anything', profile)).toBe(true);
    expect(priceOf(kind, 'anything')).toBeNull();
  }
  expect(isUnlocked('car', 'shinkai-rs', profile)).toBe(true);
  expect(priceOf('car', 'shinkai-rs')).toBeNull();
  expect(isUnlocked('car', 'kanjo-r', profile)).toBe(false);
  expect(priceOf('car', 'kanjo-r')).toBe(9000);
  expect(priceOf('car', 'kitsune')).toBe(7500);
  expect(priceOf('car', 'breaker-gt')).toBe(18000);
  expect(priceOf('car', 'strada-evo')).toBe(28000);
  expect(priceOf('car', 'vector-s')).toBe(45000);
  expect(priceOf('car', 'solstice-lm')).toBe(75000);
  expect(priceOf('car', 'helios-9')).toBe(85000);

  expect(isUnlocked('paint', 'paint:sunset-orange', profile)).toBe(true);
  expect(isUnlocked('part', 'livery:apex', profile)).toBe(true);
  expect(isUnlocked('part', 'glow:blue', profile)).toBe(true);
  expect(priceOf('paint', 'paint:cherry')).toBe(1400);
  expect(priceOf('paint', 'paint:liquid-titanium')).toBe(3200);
  expect(priceOf('part', 'finish:chrome')).toBe(3400);
  expect(priceOf('part', 'rim:bronze')).toBe(1100);
  expect(priceOf('part', 'livery:full-carbon')).toBe(3800);
  expect(isUnlocked('paint', 'paint:cherry', profile)).toBe(false);
  expect(isUnlocked('paint', 'paint:liquid-titanium', profile)).toBe(false);

  expect(isUnlocked('part', 'wheel:stock', profile)).toBe(true);
  expect(priceOf('part', 'wing:gt')).toBe(3800);
  expect(isUnlocked('tune', 'engine:stock', profile)).toBe(true);
  expect(priceOf('tune', 'engine:street')).toBe(2500);
  expect(isUnlocked('car', 'kanjo-r', profile, true)).toBe(true);
  expect(isUnlocked('car', 'never-registered', profile)).toBe(false);

  expect(priceOf('paint', 'paint:ice')).toBeNull();
  expect(unlockRequirement('paint', 'paint:ice')).toBe('Finish a race');
  expect(isUnlocked('paint', 'paint:ice', profile)).toBe(false);
  expect(isUnlocked('paint', 'paint:ice', profile, true)).toBe(true);
  expect(buyParts(profile, 'shinkai-rs', [{ slotKey: 'paint', id: 'paint:ice' }])).toBe(false);
  expect(profile.cash).toBe(100000);
  expect(buyCar(profile, 'kanjo-r')).toBe(true);
  expect(isUnlocked('car', 'kanjo-r', profile)).toBe(true);
  expect(buyParts(profile, 'shinkai-rs', [
    { slotKey: 'paint', id: 'paint:liquid-titanium' },
    { slotKey: 'rimFinish', id: 'rim:bronze' },
  ])).toBe(true);
  expect(isUnlocked('paint', 'paint:liquid-titanium', profile)).toBe(true);
  expect(isUnlocked('part', 'rim:bronze', profile)).toBe(true);
});

it('round trips settings under v1 and handles corrupt, invalid and blocked storage', () => {
  const map = new Map<string, string>();
  const store = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => map.set(k, v) };
  const defaults = loadSettings('low', store);
  expect(defaults.idlePowerSaver).toBe('3m');
  const changed = { ...defaults, master: 20, music: 0, sfx: 30, distance: 6, idlePowerSaver: '5m' as const };
  saveSettings(changed, store);
  expect(loadSettings('high', store)).toEqual(changed);
  // Migrates legacy boolean idlePowerSaver values cleanly.
  store.setItem('urr.settings.v1', JSON.stringify({ idlePowerSaver: false }));
  expect(loadSettings('high', store).idlePowerSaver).toBe('off');
  store.setItem('urr.settings.v1', JSON.stringify({ idlePowerSaver: true }));
  expect(loadSettings('high', store).idlePowerSaver).toBe('3m');
  for (const raw of ['{', 'null', '{"gfx":"bad","master":-1,"distance":0}']) {
    map.set('urr.settings.v1', raw);
    expect(loadSettings('low', store)).toEqual(defaults);
  }
  const blocked = () => { throw Error(); };
  expect(loadSettings('low', { getItem: blocked, setItem: blocked })).toEqual(defaults);
  saveSettings(changed, { getItem: blocked, setItem: blocked });
});

it('persists garage cash, ownership and per-car builds under v3 and recovers cleanly', () => {
  const map = new Map<string, string>();
  const store = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => map.set(k, v) };
  const g = loadGarage(store);
  expect(g.cash).toBe(STARTING_CASH);
  expect(g.activeCarId).toBe('shinkai-rs');
  expect(isCarOwned(g, 'shinkai-rs')).toBe(true);
  expect(isCarOwned(g, 'breaker-gt')).toBe(false);

  // Reject unaffordable purchases without mutating cash or ownership.
  expect(buyCar(g, 'breaker-gt')).toBe(false);
  expect(g.cash).toBe(STARTING_CASH);
  expect(buyParts(g, 'shinkai-rs', [{ slotKey: 'wing', id: 'wing:gt' }])).toBe(false);
  expect(g.cash).toBe(STARTING_CASH);

  // Affordable part purchase + per-car tune isolation.
  g.cash += 23000;
  expect(buyParts(g, 'shinkai-rs', [
    { slotKey: 'stance', id: 'stance:lowered' },
    { slotKey: 'engine', id: 'engine:street' },
  ])).toBe(true);
  expect(g.cash).toBe(STARTING_CASH + 23000 - 1200 - 2500);
  expect(buyCar(g, 'breaker-gt')).toBe(true);
  expect(g.cash).toBe(STARTING_CASH + 23000 - 1200 - 2500 - 18000);
  expect(g.activeCarId).toBe('breaker-gt');
  expect(isSlotOwned(g, 'breaker-gt', 'stance', 'stance:lowered')).toBe(true);
  expect(isSlotOwned(g, 'breaker-gt', 'engine', 'engine:street')).toBe(false);

  const gt = loadoutFor(g, 'breaker-gt');
  gt.slots.paint = 'paint:pearl-white';
  saveGarage(g, store);

  const reloaded = loadGarage(store);
  expect(JSON.parse(map.get(GARAGE_STORAGE_KEYS[0])!).version).toBe(GARAGE_SCHEMA_VERSION);
  expect(reloaded.cash).toBe(g.cash);
  expect(reloaded.activeCarId).toBe('breaker-gt');
  expect(isCarOwned(reloaded, 'breaker-gt')).toBe(true);
  expect(loadoutFor(reloaded, 'shinkai-rs').slots.stance).toBe('stance:lowered');
  expect(loadoutFor(reloaded, 'shinkai-rs').slots.engine).toBe('engine:street');
  expect(loadoutFor(reloaded, 'breaker-gt').slots.paint).toBe('paint:pearl-white');

  map.delete(GARAGE_STORAGE_KEYS[0]);
  // Legacy saves without `cash` migrate cleanly to starter cash and starter items.
  map.set('urr.garage.v1', '{"activeCarId":"breaker-gt","builds":{"shinkai-rs":{"wing":"wing:gt"}}}');
  const migrated = loadGarage(store);
  expect(migrated.cash).toBe(STARTING_CASH);
  expect(migrated.activeCarId).toBe('shinkai-rs');
  expect(loadoutFor(migrated, 'shinkai-rs').slots.wing).toBe('wing:stock');

  // Unowned build entries in saved JSON are clamped back to stock.
  map.set('urr.garage.v1', '{"cash":500,"activeCarId":"shinkai-rs","ownedCars":["shinkai-rs"],"ownedParts":[],"builds":{"shinkai-rs":{"wing":"wing:gt","engine":"engine:radical"}}}');
  const clamped = loadGarage(store);
  expect(clamped.cash).toBe(500);
  expect(loadoutFor(clamped, 'shinkai-rs').slots.wing).toBe('wing:stock');
  expect(loadoutFor(clamped, 'shinkai-rs').slots.engine).toBe('engine:stock');

  for (const raw of ['{', 'null', '{"cash":-10,"activeCarId":"nope"}']) {
    map.set('urr.garage.v1', raw);
    const recovered = loadGarage(store);
    expect(recovered.cash).toBe(STARTING_CASH);
    expect(recovered.activeCarId).toBe('shinkai-rs');
    expect(loadoutFor(recovered, 'shinkai-rs').slots.paint).toBe('paint:bay-blue');
  }
  const blocked = () => { throw Error(); };
  expect(loadGarage({ getItem: blocked, setItem: blocked }).cash).toBe(STARTING_CASH);
  saveGarage(g, { getItem: blocked, setItem: blocked });
});

it('migrates v1 without losing cash, ownership, stats, or loadouts', () => {
  const v1 = JSON.stringify({
    version: 1, cash: 832, totalEarned: 4032, racesFinished: 9, activeCarId: 'kanjo-r',
    ownedCars: ['kanjo-r'], ownedParts: ['paint:ice'], ownedTunes: { 'kanjo-r': ['engine:street'] },
    builds: { 'kanjo-r': { paint: 'paint:ice', engine: 'engine:street' } },
  });
  const map = new Map([['urr.garage.v1', v1]]);
  const store = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => map.set(k, v) };
  const profile = loadGarage(store);
  expect(profile).toMatchObject({
    version: GARAGE_SCHEMA_VERSION, cash: 832, totalEarned: 4032, racesFinished: 9, activeCarId: 'kanjo-r',
    unlockedIds: [], bestTimes: {},
  });
  expect(isUnlocked('paint', 'paint:ice', profile)).toBe(true);
  expect(loadoutFor(profile, 'kanjo-r').slots).toMatchObject({ paint: 'paint:ice', engine: 'engine:street' });
  saveGarage(profile, store);
  expect(map.get('urr.garage.v1')).toBe(v1);
  expect(loadGarage(store)).toEqual(profile);

  // Legacy v3 saves with removed turf/rivalRecords fields hydrate cleanly without losing garage data.
  map.delete(GARAGE_STORAGE_KEYS[0]);
  map.set('urr.garage.v3', JSON.stringify({
    version: 3, cash: 4200, totalEarned: 9000, racesFinished: 5, activeCarId: 'kanjo-r',
    ownedCars: ['shinkai-rs', 'kanjo-r'], ownedParts: ['wing:gt'],
    turf: { 'c1-shinkai-bay': { rep: 3, calloutUnlocked: true, claimed: true, duelAttempts: 1, duelWins: 1 } },
    rivalRecords: { ren: { racesAgainst: 2, wins: 1, losses: 1 } },
  }));
  const cleaned = loadGarage(store);
  expect(cleaned.cash).toBe(4200);
  expect(cleaned.activeCarId).toBe('kanjo-r');
  expect(cleaned.ownedParts).toContain('wing:gt');
  expect('turf' in cleaned).toBe(false);
  expect('rivalRecords' in cleaned).toBe(false);
});

it('awards race content once and keeps independent improvements by track, car and lap count', () => {
  const map = new Map<string, string>();
  const store = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => map.set(k, v) };
  const profile = loadGarage(store);
  const track = tracks.getTrackDef('c1-shinkai-bay');
  expect(tracks.trackDefForRoute(track.build())?.id).toBe(track.id);
  const car = 'shinkai-rs';
  const record = (finishTime: number | null, ...lapTimes: number[]) =>
    recordRaceProgress(profile, track.id, car, { finishTime, lapTimes });

  expect(record(null, 40)).toEqual({ lapImproved: false, raceImproved: false, unlocked: [] });
  expect(record(105, 55, 50)).toEqual({ lapImproved: true, raceImproved: true, unlocked: ['Ice paint'] });
  expect(isSlotOwned(profile, car, 'paint', 'paint:ice')).toBe(true);
  expect(profile.unlockedIds).toEqual([unlockKey('paint', 'paint:ice')]);
  expect(profile.cash).toBe(STARTING_CASH);
  expect(record(105, 55, 50)).toEqual({ lapImproved: false, raceImproved: false, unlocked: [] });
  expect(record(111, 62, 49)).toMatchObject({ lapImproved: true, raceImproved: false });
  expect(record(102, 51, 51)).toMatchObject({ lapImproved: false, raceImproved: true });
  expect(record(63, 63)).toMatchObject({ lapImproved: false, raceImproved: true });
  recordRaceProgress(profile, track.id, 'kanjo-r', { finishTime: 120, lapTimes: [62, 58] });
  recordRaceProgress(profile, 'elevation', car, { finishTime: 86, lapTimes: [43, 43] });

  loadoutFor(profile, car).slots.paint = 'paint:ice';
  saveGarage(profile, store);
  const reloaded = loadGarage(store);
  expect(loadoutFor(reloaded, car).slots.paint).toBe('paint:ice');
  expect(reloaded.bestTimes).toEqual({
    [track.id]: { [car]: { lap: 49, raceByLaps: { 1: 63, 2: 102 } }, 'kanjo-r': { lap: 58, raceByLaps: { 2: 120 } } },
    elevation: { [car]: { lap: 43, raceByLaps: { 2: 86 } } },
  });
});

it('computes risk multipliers, race payouts and reset-safe player telemetry', () => {
  const std = computeRisk({ difficulty: 'normal', look: 'daylight', rivals: 3 });
  expect(std.multiplier).toBe(1);
  expect(std.tags).toEqual([]);

  const maxRisk = computeRisk({ difficulty: 'hard', look: 'night', rivals: 5 });
  expect(maxRisk.multiplier).toBe(1.75);
  expect(maxRisk.tags.map(t => t.detail)).toEqual(['Hard', 'Night', 'Full Grid']);
  expect(estimateFirstPlacePurse({ laps: 3, difficulty: 'hard', look: 'night', rivals: 5 })).toBe(1930);

  const minRisk = computeRisk({ difficulty: 'easy', look: 'daylight', rivals: 0 });
  expect(minRisk.multiplier).toBe(0.5);

  const bus = new EventBus<GameEvents>();
  const playerCar = { role: 'player' } as unknown as CarEntity;
  const rivalCar = { role: 'rival' } as unknown as CarEntity;
  const world = {
    player: playerCar,
    time: 0,
    race: { phase: 'racing' },
    resetHooks: [] as (() => void)[],
  };
  const telemetry = createRaceTelemetry(bus, world as unknown as Parameters<typeof createRaceTelemetry>[1]);

  bus.emit('nearMiss', { car: playerCar, kind: 'car' });
  bus.emit('nearMiss', { car: playerCar, kind: 'wall' });
  bus.emit('nearMiss', { car: rivalCar, kind: 'car' }); // ignored
  world.time = 10;
  bus.emit('driftStart', { car: playerCar });
  world.time = 13.5;
  bus.emit('driftEnd', { car: playerCar });
  bus.emit('wallHit', { car: playerCar, impact: 1.2 }); // below threshold
  bus.emit('wallHit', { car: playerCar, impact: 3.1 }); // dirties lap 1
  bus.emit('lapComplete', { car: playerCar, lap: 1, lapTime: 50 });
  bus.emit('lapComplete', { car: playerCar, lap: 2, lapTime: 48 }); // clean lap 2
  bus.emit('carHit', { a: playerCar, b: rivalCar, impulse: 2.5 });
  bus.emit('carFinished', { car: playerCar, position: 1, time: 98 });
  bus.emit('nearMiss', { car: playerCar, kind: 'car' }); // ignored after finish

  const snap = telemetry.snapshot();
  expect(snap).toEqual({
    carNearMisses: 1,
    wallNearMisses: 1,
    driftSeconds: 3.5,
    cleanLaps: 1,
    totalHits: 2,
  });

  const setup = mode.toRaceSetup({ ...choices, options: { laps: 3, difficulty: 'hard', look: 'night', rivals: 5 } });
  const order: RaceResult[] = [
    { car: playerCar, position: 1, finishTime: 98, progress: 3000, lapTimes: [50, 48] },
    { car: rivalCar, position: 2, finishTime: 101, progress: 2950, lapTimes: [51, 50] },
  ];
  const payout = calculateRacePayout(setup, order, playerCar, snap);
  // Base 1100 + fastest 150 + near-miss 85 + drift 45 + clean 120 = 1500; * 1.75 = 2625 -> 2630
  expect(payout.basePurse).toBe(1100);
  expect(payout.subtotal).toBe(1500);
  expect(payout.total).toBe(2630);

  const autoPayout = calculateRacePayout({ ...setup, autopilot: true }, order, playerCar, snap);
  expect(autoPayout.autopilot).toBe(true);
  expect(autoPayout.total).toBe(0);

  for (const hook of world.resetHooks) hook();
  expect(telemetry.snapshot()).toEqual({
    carNearMisses: 0,
    wallNearMisses: 0,
    driftSeconds: 0,
    cleanLaps: 0,
    totalHits: 0,
  });
});

it('keeps multiple players in setup and builds a multi-player world cleanly', () => {
  const setup: RaceSetup = mode.toRaceSetup({ ...choices, players: [player, { ...player, index: 1 }] });
  expect(setup.entrants.slice(-2).map(e => e.playerIndex)).toEqual([0, 1]);
  const world = buildRaceWorld(setup);
  try {
    expect(world.players).toHaveLength(2);
    expect(world.players.map(p => p.playerIndex)).toEqual([0, 1]);
  } finally {
    world.physics.free();
  }
});
