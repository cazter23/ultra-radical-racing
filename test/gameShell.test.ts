import { expect, it } from 'vitest';
import { Scene, type WebGLRenderer } from 'three';
import { Game } from '../src/game/Game';
import type { RaceSetup } from '../src/game/raceSetup';
import { carsFor, classesFor, MODES } from '../src/meta/catalog';
import { isUnlocked, priceOf } from '../src/meta/access';
import { loadSettings, saveSettings } from '../src/meta/settings';
import { TRACKS } from '../src/tracks/registry';
import { outline } from '../src/ui/circuit';

const mode = MODES[0];
const player = { index: 0, loadout: { carId: 'vector-s', slots: { paint: 'paint:rose' } } };
const choices = { trackId: 'test', players: [player], options: {} };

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
  expect(defaults).toMatchObject({ trackId: 'test', mode: mode.id, difficulty: 'normal', laps: 3, traffic: { enabled: false } });
  expect(defaults.entrants).toHaveLength(6);
  for (const difficulty of ['easy', 'normal', 'hard'] as const) {
    for (let rivals = 0; rivals <= 5; rivals++) {
      const setup = mode.toRaceSetup({ ...choices, options: { laps: 7, rivals, traffic: true, difficulty } });
      expect(setup).toMatchObject({ laps: 7, difficulty, traffic: { enabled: true, densityMul: 1 } });
      expect(setup.entrants).toHaveLength(rivals + 1);
      expect(setup.entrants.at(-1)).toMatchObject({ driver: 'player', playerIndex: 0, loadout: player.loadout });
      expect(setup.entrants.at(-1)?.loadout?.slots).not.toBe(player.loadout.slots);
    }
  }
});

it('filters classes by both mode and event, and excludes aliases and fixtures', () => {
  expect(classesFor(mode).map(c => c.id)).toEqual(['street']);
  expect(classesFor({ allowedClasses: ['street'] }, { allowedClasses: ['sport'] })).toEqual([]);
  expect(carsFor('street').map(c => c.id)).toEqual(['shinkai-rs', 'breaker-gt', 'vector-s']);
  expect(carsFor('sport')).toEqual([]);
  expect(TRACKS.filter(t => t.selectable).map(t => t.id)).toEqual(['c1-shinkai-bay']);
});

it('makes all content free by default', () => {
  for (const kind of ['mode', 'track', 'class', 'car', 'paint', 'event'] as const) {
    expect(isUnlocked(kind, 'anything')).toBe(true);
    expect(priceOf(kind, 'anything')).toBeNull();
  }
});

it('round trips settings under v1 and handles corrupt, invalid and blocked storage', () => {
  const map = new Map<string, string>();
  const store = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => map.set(k, v) };
  const defaults = loadSettings('low', store);
  const changed = { ...defaults, master: 20, music: 0, sfx: 30, distance: 6 };
  saveSettings(changed, store);
  expect(loadSettings('high', store)).toEqual(changed);
  for (const raw of ['{', 'null', '{"gfx":"bad","master":-1,"distance":0}']) {
    map.set('urr.settings.v1', raw);
    expect(loadSettings('low', store)).toEqual(defaults);
  }
  const blocked = () => { throw Error(); };
  expect(loadSettings('low', { getItem: blocked, setItem: blocked })).toEqual(defaults);
  saveSettings(changed, { getItem: blocked, setItem: blocked });
});

it('keeps multiple players in setup but rejects them before allocating a world', () => {
  const setup: RaceSetup = mode.toRaceSetup({ ...choices, players: [player, { ...player, index: 1 }] });
  expect(setup.entrants.slice(-2).map(e => e.playerIndex)).toEqual([0, 1]);
  expect(() => new Game({} as WebGLRenderer, new Scene(), setup)).toThrow('local multiplayer not supported yet');
});
