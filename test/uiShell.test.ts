import { expect, it } from 'vitest';
import { EventBus, type GameEvents } from '../src/game/events';
import { rumbleSystem, stopRumble } from '../src/game/systems/rumble';
import type { World } from '../src/game/world';
import type { RumbleActuator } from '../src/input/PlayerInput';
import { loadSettings, saveSettings } from '../src/meta/settings';
import { launchesRace, persistedSettings } from '../src/ui/app';
import { wrap } from '../src/ui/widgets';

function memoryStorage() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
}

it('keeps the saved graphics preset when ?gfx= overrides it for the session', () => {
  const storage = memoryStorage();
  saveSettings({ ...loadSettings('high', storage), gfx: 'high', master: 50 }, storage);

  // Session launched with ?gfx=low: the live settings show low, storage keeps high.
  const settings = loadSettings('high', storage);
  const savedGfx = settings.gfx;
  settings.gfx = 'low';
  settings.master = 30;
  saveSettings(persistedSettings(settings, savedGfx), storage);
  expect(settings.gfx).toBe('low');
  expect(loadSettings('high', storage)).toMatchObject({ gfx: 'high', master: 30 });

  // Without an override the chosen preset is stored, and the live object is never aliased.
  const plain = persistedSettings(settings);
  expect(plain).toEqual(settings);
  expect(plain).not.toBe(settings);
});

it('launches a race from race flags, including ?look=, unless ?menu is set', () => {
  const p = (q: string) => new URLSearchParams(q);
  expect(launchesRace(p('?look=night&mute'))).toBe(true);
  expect(launchesRace(p('?track=test'))).toBe(true);
  expect(launchesRace(p('?look=night&menu'))).toBe(false);
  expect(launchesRace(p('?mute&gfx=low'))).toBe(false);
});

it('wraps focus indices in both directions', () => {
  expect(wrap(-1, 4)).toBe(3);
  expect(wrap(4, 4)).toBe(0);
  expect(wrap(-5, 4)).toBe(3);
  expect(wrap(2, 4)).toBe(2);
});

it('stops pad rumble on dispose and race reset, and tolerates actuators without reset', () => {
  let resets = 0;
  const actuator: RumbleActuator = { playEffect: () => undefined, reset: () => { resets++; return Promise.reject(new Error('x')); } };
  const world = { player: {}, resetHooks: [] as (() => void)[] } as unknown as World;
  const system = rumbleSystem(world, new EventBus<GameEvents>(), () => actuator);
  for (const hook of world.resetHooks) hook();
  expect(resets).toBe(1);
  system.dispose!();
  expect(resets).toBe(2);

  expect(() => stopRumble(null)).not.toThrow();
  expect(() => stopRumble({ playEffect: () => undefined })).not.toThrow();
  expect(() => stopRumble({ playEffect: () => undefined, reset: () => { throw new Error('unsupported'); } })).not.toThrow();
});
