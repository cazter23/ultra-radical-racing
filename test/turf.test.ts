import { describe, expect, it } from 'vitest';
import { CUSTOM_SLOTS } from '../src/car/customization';
import { getRival, RIVALS, selectRivals } from '../src/game/rivals';
import { benchmarkLapFor, getTurf, TURFS } from '../src/game/turf';
import { isAceOnly, isUnlocked, priceOf, unlockRequirement } from '../src/meta/access';
import {
  buyParts, exportGarage, importGarage, isSlotOwned, loadGarage, resetGarageState, saveGarage,
  type GarageState,
} from '../src/meta/garage';
import {
  crownCount, recordAceDuel, recordRivalResults, recordTurfRace, turfRepAward, turfStatus, type TurfRaceInput,
} from '../src/meta/turf';

function memStore(init: Record<string, string> = {}) {
  const map = new Map(Object.entries(init));
  return { map, store: { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) } };
}

const C = TURFS.map(t => t.trackId);
const ids = Object.fromEntries(TURFS.map(t => [t.circuit, t.trackId])) as Record<number, string>;

function race(g: GarageState, trackId: string, over: Partial<TurfRaceInput> = {}) {
  return recordTurfRace(g, {
    trackId, carClass: 'street', position: 4, finishTime: 200, lapTimes: [70, 70, 70], wallHits: 3, rivals: [], ...over,
  });
}

/** Claims the Ace of each given circuit number through the real gate (rep to 3/3, then duel win). */
function claim(g: GarageState, ...circuits: number[]) {
  for (const n of circuits) {
    race(g, ids[n], { position: 1, wallHits: 0 });
    expect(recordAceDuel(g, { trackId: ids[n], won: true, carClass: 'street', difficulty: 'normal' })).not.toBeNull();
  }
}

describe('turf data', () => {
  it('maps C1-C8 to distinct aces, valid spoils and per-class benchmarks', () => {
    expect(TURFS.map(t => t.circuit)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(new Set(C).size).toBe(8);
    for (const t of TURFS) {
      expect(getRival(t.aceId), t.aceId).toBeDefined();
      if (t.circuit <= 6) expect(getRival(t.aceId)!.crewId).toBe(t.crewId);
      else expect(getRival(t.aceId)!.crewId).toBeUndefined();
      expect(t.spoils).toHaveLength(2);
      for (const id of t.spoils) {
        const slot = Object.values(CUSTOM_SLOTS).find(s => s.options.some(o => o.id === id));
        expect(slot, `${t.trackId} spoil ${id}`).toBeDefined();
      }
      for (const cls of ['street', 'tuner', 'super'] as const) {
        expect(benchmarkLapFor(t.trackId, cls)).toBeGreaterThan(30);
      }
      expect(t.benchmarkLapSec.super).toBeLessThan(t.benchmarkLapSec.tuner);
      expect(t.benchmarkLapSec.tuner).toBeLessThan(t.benchmarkLapSec.street);
    }
    expect(new Set(TURFS.flatMap(t => t.spoils)).size).toBe(16);
    expect(getTurf('c8-kazan-steelworks')).toMatchObject({ minCrowns: 7, requiresRep: false });
    expect(getTurf('c7-sakuragi-canal')).toMatchObject({ minCrowns: 3, requiresRep: true });
    expect(getTurf('c8-kazan-steelworks')!.rule).toMatchObject({ id: 'gap', gapTargetM: 100, disableCatchup: true });
  });
});

describe('garage v3 migration', () => {
  const v2 = {
    version: 2, cash: 1234, totalEarned: 9000, racesFinished: 12, activeCarId: 'kanjo-r',
    unlockedIds: ['paint/paint:ice'], ownedCars: ['kanjo-r'], ownedParts: ['livery:apex', 'rim:anodized-cyan', 'paint:ice'],
    ownedTunes: { 'kanjo-r': ['engine:street'] },
    bestTimes: { 'c1-shinkai-bay': { 'kanjo-r': { lap: 61.2, raceByLaps: { 3: 190 } } } },
    builds: { 'kanjo-r': { livery: 'livery:apex', rimFinish: 'rim:anodized-cyan', engine: 'engine:street' } },
  };

  it('upgrades a v2 save in place without losing anything, and starts with empty turf', () => {
    const { map, store } = memStore({ 'urr.garage.v2': JSON.stringify(v2) });
    const g = loadGarage(store);
    expect(g).toMatchObject({ version: 3, cash: 1234, totalEarned: 9000, racesFinished: 12, activeCarId: 'kanjo-r', rivalRecords: {} });
    expect(g.unlockedIds).toEqual(['paint/paint:ice']);
    expect(g.bestTimes['c1-shinkai-bay']['kanjo-r'].lap).toBe(61.2);
    expect(Object.keys(g.turf).sort()).toEqual([...C].sort());
    for (const t of Object.values(g.turf)) expect(t).toMatchObject({ rep: 0, claimed: false, calloutUnlocked: false });
    // Parts already owned on the old save survive the aceOnly tagging, and stay equipped.
    expect(isUnlocked('part', 'livery:apex', g)).toBe(true);
    expect(g.builds['kanjo-r']).toMatchObject({ livery: 'livery:apex', rimFinish: 'rim:anodized-cyan', engine: 'engine:street' });
    saveGarage(g, store);
    expect(map.get('urr.garage.v2')).toBe(JSON.stringify(v2));
    expect(JSON.parse(map.get('urr.garage.v3')!).version).toBe(3);
    expect(loadGarage(store)).toEqual(g);
  });

  it('upgrades a v1 save and grandfathers the old free liveries, but not paid-only spoils', () => {
    const { store } = memStore({ 'urr.garage.v1': JSON.stringify({ version: 1, cash: 700, ownedCars: [] }) });
    const g = loadGarage(store);
    expect(g).toMatchObject({ version: 3, cash: 700 });
    for (const id of ['livery:apex', 'livery:kurogane', 'livery:wangan', 'glow:blue']) expect(isUnlocked('part', id, g)).toBe(true);
    for (const id of ['rim:anodized-cyan', 'rim:bronze', 'glow:lime', 'finish:chrome', 'livery:full-carbon']) {
      expect(isUnlocked('part', id, g), id).toBe(false);
    }
    expect(isUnlocked('paint', 'paint:liquid-titanium', g)).toBe(false);
  });

  it('gives a brand-new profile (no save, or a v3 save) none of the spoils', () => {
    const fresh = loadGarage(memStore().store);
    expect(isUnlocked('part', 'livery:apex', fresh)).toBe(false);
    expect(isUnlocked('part', 'glow:blue', fresh)).toBe(false);
    const { store } = memStore({ 'urr.garage.v3': JSON.stringify({ version: 3, cash: 10 }) });
    expect(isUnlocked('part', 'livery:pixel', loadGarage(store))).toBe(false);
  });

  it('round-trips turf progress and rival records through save, export/import and reset', () => {
    const { store } = memStore();
    const g = loadGarage(store);
    race(g, ids[1], { position: 2, wallHits: 0, rivals: [{ id: 'ren', position: 1 }, { id: 'sora', position: 3 }] });
    claim(g, 2);
    saveGarage(g, store);
    expect(loadGarage(store)).toEqual(g);
    expect(importGarage(exportGarage(g))).toEqual(g);
    expect(importGarage(JSON.stringify({ ...v2 }))).toMatchObject({ version: 3, cash: 1234 });
    expect(importGarage(JSON.stringify({ version: 4 }))).toBeNull();
    resetGarageState(g);
    expect(g.rivalRecords).toEqual({});
    expect(g.turf[ids[2]]).toMatchObject({ claimed: false, rep: 0 });
    expect(isUnlocked('part', 'livery:kurogane', g)).toBe(false);
  });

  it('sanitizes malformed turf data', () => {
    const bad = {
      ...v2, version: 3,
      turf: {
        [ids[1]]: { rep: 99, claimed: 'yes', duelAttempts: -4 },
        [ids[3]]: { rep: 2, claimed: true, claimedDifficulty: 'nightmare', claimedCarClass: 'super', bestDuelMarginSec: -1 },
        bogus: { rep: 3 },
      },
      rivalRecords: { ren: { wins: 2, losses: 1, racesAgainst: 0 }, nobody: { wins: 5 }, sora: 'x' },
    };
    const { store } = memStore({ 'urr.garage.v3': JSON.stringify(bad) });
    const g = loadGarage(store);
    expect(g.turf[ids[1]]).toMatchObject({ rep: 3, claimed: false, duelAttempts: 0 });
    expect(g.turf[ids[3]]).toMatchObject({ rep: 2, claimed: true, calloutUnlocked: true, claimedCarClass: 'super' });
    expect(g.turf[ids[3]].claimedDifficulty).toBeUndefined();
    expect(g.turf[ids[3]].bestDuelMarginSec).toBeUndefined();
    expect(g.turf.bogus).toBeUndefined();
    expect(g.rivalRecords).toEqual({ ren: { racesAgainst: 3, wins: 2, losses: 1 } });
    // A claimed Ace re-grants its spoils on load.
    expect(isUnlocked('part', 'livery:voltage', g)).toBe(true);
  });
});

describe('turf rep math', () => {
  it('awards 3/2/1 by position, +2 for the benchmark lap and +1 for a clean race', () => {
    const base = { beatBenchmark: false, wallHits: 2 };
    expect([1, 2, 3, 4, 6].map(position => turfRepAward({ ...base, position }).pips)).toEqual([3, 2, 1, 0, 0]);
    expect(turfRepAward({ position: 5, beatBenchmark: true, wallHits: 4 }).pips).toBe(2);
    expect(turfRepAward({ position: 5, beatBenchmark: false, wallHits: 0 }).pips).toBe(1);
    expect(turfRepAward({ position: 3, beatBenchmark: true, wallHits: 0 })).toEqual({ pips: 4, position: 1, benchmark: 2, clean: 1 });
  });

  it('accumulates pips per circuit, caps at 3/3 and opens the callout once', () => {
    const g = loadGarage(memStore().store);
    const t = ids[1];
    expect(turfStatus(g, t)).toBe('building');
    expect(race(g, t, { position: 3 })).toMatchObject({ repGained: 1, rep: 1, calloutOpened: false });
    expect(race(g, t, { position: 4, lapTimes: [55, 60] })).toMatchObject({ repGained: 2, rep: 3, beatBenchmark: true, calloutOpened: true });
    expect(turfStatus(g, t)).toBe('callout');
    expect(race(g, t, { position: 1, wallHits: 0 })).toMatchObject({ repGained: 0, rep: 3, calloutOpened: false });
    expect(g.turf[ids[2]].rep).toBe(0);
  });

  it('judges the benchmark by car class and ignores DNFs and non-turf tracks', () => {
    const g = loadGarage(memStore().store);
    const t = ids[1];
    const lap = benchmarkLapFor(t, 'street')! - 0.5;
    expect(race(g, t, { carClass: 'super', lapTimes: [lap] }).beatBenchmark).toBe(false);
    expect(race(g, t, { carClass: 'street', lapTimes: [lap] }).beatBenchmark).toBe(true);
    expect(race(g, t, { carClass: 'street', lapTimes: [benchmarkLapFor(t, 'street')!] }).beatBenchmark).toBe(false);
    const before = g.turf[t].rep;
    expect(race(g, t, { position: 1, wallHits: 0, finishTime: null })).toMatchObject({ repGained: 0 });
    expect(race(g, 'test', { position: 1, wallHits: 0 }).repGained).toBe(0);
    expect(g.turf[t].rep).toBe(before);
    expect(g.turf.test).toBeUndefined();
  });

  it('records rival W-L once per rival, per finish order', () => {
    const g = loadGarage(memStore().store);
    race(g, ids[1], {
      position: 2,
      rivals: [{ id: 'ren', position: 1 }, { id: 'sora', position: 3 }, { id: 'sora', position: 5 }, { id: 'ghost', position: 4 }],
    });
    race(g, 'test', { position: 1, rivals: [{ id: 'ren', position: 2 }] });
    expect(g.rivalRecords).toEqual({
      ren: { racesAgainst: 2, wins: 1, losses: 1 },
      sora: { racesAgainst: 1, wins: 1, losses: 0 },
    });
    recordRivalResults(g, 0, [{ id: 'haru', position: 1 }]);
    expect(g.rivalRecords.haru).toBeUndefined();
  });
});

describe('crown gates', () => {
  it('keeps VEX and KURO locked until 3 and 7 crowns', () => {
    const g = loadGarage(memStore().store);
    // C7 banks rep early but VEX stays locked.
    race(g, ids[7], { position: 1, wallHits: 0 });
    expect(g.turf[ids[7]].rep).toBe(3);
    expect(turfStatus(g, ids[7])).toBe('locked');
    expect(turfStatus(g, ids[8])).toBe('locked');
    expect(recordAceDuel(g, { trackId: ids[7], won: true, carClass: 'street', difficulty: 'easy' })).toBeNull();
    expect(recordAceDuel(g, { trackId: ids[1], won: true, carClass: 'street', difficulty: 'easy' })).toBeNull();
    expect(g.rivalRecords.vex).toBeUndefined();

    claim(g, 1, 2);
    expect(crownCount(g)).toBe(2);
    expect(turfStatus(g, ids[7])).toBe('locked');
    race(g, ids[3], { position: 1, wallHits: 0 });
    const third = recordAceDuel(g, { trackId: ids[3], won: true, carClass: 'tuner', difficulty: 'hard', marginSec: 1.5 });
    expect(third).toMatchObject({ newlyClaimed: true, crowns: 3, newCallouts: [ids[7]] });
    expect(turfStatus(g, ids[7])).toBe('callout');

    claim(g, 4, 5, 6);
    expect(crownCount(g)).toBe(6);
    expect(turfStatus(g, ids[8])).toBe('locked');
    const seventh = recordAceDuel(g, { trackId: ids[7], won: true, carClass: 'super', difficulty: 'normal' });
    expect(seventh).toMatchObject({ crowns: 7, newCallouts: [ids[8]] });
    // KURO needs no rep grind.
    expect(g.turf[ids[8]].rep).toBe(0);
    expect(turfStatus(g, ids[8])).toBe('callout');
    expect(race(g, ids[8], { position: 1, wallHits: 0 }).repGained).toBe(0);
    expect(recordAceDuel(g, { trackId: ids[8], won: true, carClass: 'super', difficulty: 'hard' })).toMatchObject({ newlyClaimed: true });
    expect(crownCount(g)).toBe(7);
  });

  it('records duel losses and claimed rematches without losing the crown', () => {
    const g = loadGarage(memStore().store);
    race(g, ids[1], { position: 1, wallHits: 0 });
    const loss = recordAceDuel(g, { trackId: ids[1], won: false, carClass: 'street', difficulty: 'normal' });
    expect(loss).toMatchObject({ newlyClaimed: false, spoils: [] });
    expect(turfStatus(g, ids[1])).toBe('callout');
    expect(g.rivalRecords.ren).toEqual({ racesAgainst: 1, wins: 0, losses: 1 });
    recordAceDuel(g, { trackId: ids[1], won: true, carClass: 'street', difficulty: 'normal', marginSec: 2 });
    recordAceDuel(g, { trackId: ids[1], won: true, carClass: 'super', difficulty: 'hard', marginSec: 1 });
    recordAceDuel(g, { trackId: ids[1], won: false, carClass: 'super', difficulty: 'hard' });
    expect(g.turf[ids[1]]).toMatchObject({
      claimed: true, claimedDifficulty: 'normal', claimedCarClass: 'street',
      duelAttempts: 4, duelWins: 2, bestDuelMarginSec: 2,
    });
    expect(g.rivalRecords.ren).toEqual({ racesAgainst: 4, wins: 2, losses: 2 });
    expect(turfStatus(g, ids[1])).toBe('claimed');
  });
});

describe('ace spoil gating', () => {
  it('tags every spoil aceOnly: no price, never starter, label names the ace', () => {
    for (const t of TURFS) {
      for (const id of t.spoils) {
        const kind = id.startsWith('paint:') ? 'paint' : 'part';
        expect(isAceOnly(kind, id)).toBe(true);
        expect(priceOf(kind, id)).toBeNull();
        expect(unlockRequirement(kind, id)).toBe(`Defeat ${getRival(t.aceId)!.name}`);
        expect(isUnlocked(kind, id, loadGarage(memStore().store))).toBe(false);
      }
    }
    expect(isAceOnly('part', 'wing:gt')).toBe(false);
    expect(priceOf('part', 'wing:gt')).toBe(3800);
    expect(isAceOnly('car', 'rim:bronze')).toBe(false);
  });

  it('cannot be bought with cash, even when rich', () => {
    const g = loadGarage(memStore().store);
    g.cash = 1_000_000;
    expect(buyParts(g, 'shinkai-rs', [{ slotKey: 'rimFinish', id: 'rim:anodized-cyan' }])).toBe(false);
    expect(buyParts(g, 'shinkai-rs', [{ slotKey: 'paint', id: 'paint:liquid-titanium' }])).toBe(false);
    expect(buyParts(g, 'shinkai-rs', [{ slotKey: 'wing', id: 'wing:gt' }, { slotKey: 'finish', id: 'finish:chrome' }])).toBe(false);
    expect(g.cash).toBe(1_000_000);
    expect(buyParts(g, 'shinkai-rs', [{ slotKey: 'wing', id: 'wing:gt' }])).toBe(true);
  });

  it('unlocks exactly the beaten ace\'s spoils, and ?unlockAll bypasses the gate', () => {
    const g = loadGarage(memStore().store);
    expect(isSlotOwned(g, 'shinkai-rs', 'rimFinish', 'rim:anodized-cyan', true)).toBe(true);
    expect(isUnlocked('part', 'livery:apex', g, true)).toBe(true);
    race(g, ids[1], { position: 1, wallHits: 0 });
    expect(isUnlocked('part', 'livery:apex', g)).toBe(false);
    const win = recordAceDuel(g, { trackId: ids[1], won: true, carClass: 'street', difficulty: 'normal' });
    expect(win!.spoils).toEqual(['livery:apex', 'rim:anodized-cyan']);
    expect(isSlotOwned(g, 'shinkai-rs', 'livery', 'livery:apex')).toBe(true);
    expect(isSlotOwned(g, 'shinkai-rs', 'rimFinish', 'rim:anodized-cyan')).toBe(true);
    expect(isUnlocked('part', 'livery:kurogane', g)).toBe(false);
    // A rematch win grants nothing twice.
    expect(recordAceDuel(g, { trackId: ids[1], won: true, carClass: 'street', difficulty: 'normal' })!.spoils).toEqual([]);
    expect(g.unlockedIds.filter(k => k === 'part/livery:apex')).toHaveLength(1);
    const { store } = memStore();
    saveGarage(g, store);
    expect(isUnlocked('part', 'livery:apex', loadGarage(store))).toBe(true);
  });

  it('claims paint spoils under the paint kind', () => {
    const g = loadGarage(memStore().store);
    claim(g, 1, 2, 3, 7);
    expect(isUnlocked('paint', 'paint:liquid-titanium', g)).toBe(true);
    expect(isUnlocked('part', 'finish:chrome', g)).toBe(true);
  });
});

describe('Home Crew grid bias', () => {
  const crewOf = (id: string) => getRival(id)!.crewId;

  it('reserves two non-ace home crew slots on C1-C6 and keeps the ace off the grid', () => {
    for (const t of TURFS.filter(x => x.circuit <= 6)) {
      for (const carClass of ['street', 'tuner', 'super'] as const) {
        for (let seed = 1; seed <= 25; seed++) {
          const grid = selectRivals({ count: 5, carClass, seed, trackId: t.trackId });
          expect(grid).toHaveLength(5);
          expect(new Set(grid.map(r => r.id)).size).toBe(5);
          expect(grid.some(r => r.id === t.aceId)).toBe(false);
          const home = grid.filter(r => r.crewId === t.crewId);
          expect(home).toHaveLength(2);
          expect(grid.slice(0, 2).every(r => r.crewId === t.crewId)).toBe(true);
          expect(new Set(grid.map(r => r.cars[carClass])).size).toBe(5);
        }
      }
    }
  });

  it('is deterministic under a seed and still varies across seeds', () => {
    const pick = (seed: number) => selectRivals({ count: 5, carClass: 'tuner', seed, trackId: ids[2] }).map(r => r.id);
    expect(pick(7)).toEqual(pick(7));
    expect(new Set([1, 2, 3, 4, 5, 6].map(s => pick(s).join())).size).toBeGreaterThan(1);
    expect(pick(7).slice(0, 2).sort()).toEqual(['goro', 'rei']);
  });

  it('lets a claimed ace back into the pool and ignores lone wolf and unknown circuits', () => {
    let aceSeen = false;
    for (let seed = 1; seed <= 60 && !aceSeen; seed++) {
      aceSeen = selectRivals({ count: 5, carClass: 'street', seed, trackId: ids[1], aceClaimed: true }).some(r => r.id === 'ren');
    }
    expect(aceSeen).toBe(true);
    for (const trackId of [ids[7], ids[8], 'test', undefined]) {
      for (let seed = 1; seed <= 10; seed++) {
        expect(selectRivals({ count: 5, carClass: 'street', seed, trackId }).map(r => r.id))
          .toEqual(selectRivals({ count: 5, carClass: 'street', seed }).map(r => r.id));
      }
    }
  });

  it('respects excludeIds and small counts', () => {
    const one = selectRivals({ count: 1, carClass: 'super', seed: 3, trackId: ids[4] });
    expect(one).toHaveLength(1);
    expect(crewOf(one[0].id)).toBe('redshift');
    const grid = selectRivals({ count: 5, carClass: 'super', seed: 3, trackId: ids[4], excludeIds: ['daichi'] });
    expect(grid.some(r => r.id === 'daichi')).toBe(false);
    expect(grid.filter(r => r.crewId === 'redshift').map(r => r.id)).toEqual(['kenji']);
    expect(RIVALS.length).toBeGreaterThanOrEqual(20);
  });
});
