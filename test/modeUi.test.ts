import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RaceSetup } from '../src/game/raceSetup';
import type { System } from '../src/game/system';
import type { CarRaceState, RaceResult } from '../src/game/systems/race';
import type { CarEntity, World } from '../src/game/world';
import { MODES, type Mode, type ModeOption } from '../src/meta/catalog';
import type { RaceTelemetrySnapshot } from '../src/meta/economy';
import { GARAGE_STORAGE_KEYS, loadGarage } from '../src/meta/garage';
import { getTrackDef } from '../src/tracks/registry';
import {
  MODE_UI_PLUGINS,
  createModeHud,
  createModeSplitHud,
  getModeUiPlugin,
  handleModeRaceFinish,
  registerModeUiPlugin,
  resolveModeLoadingMeta,
  resolveModePauseMeta,
  type ModeUiPlugin,
} from '../src/ui/modeUi';
import type { Screen } from '../src/ui/stack';

const resultsSpy = vi.fn<(...args: unknown[]) => Screen>(() => ({
  mount() {},
  unmount() {},
  onInput() {},
}));

vi.mock('../src/ui/screens', () => ({
  results: (...args: unknown[]) => resultsSpy(...args),
}));

const zeroTelemetry: RaceTelemetrySnapshot = {
  carNearMisses: 0,
  wallNearMisses: 0,
  driftSeconds: 0,
  cleanLaps: 0,
  totalHits: 0,
};

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v); },
    removeItem: (k: string) => { data.delete(k); },
  };
}

function fakeWorld(opts: {
  playerCount?: number;
  elapsed?: number;
  positions?: number[];
  laps?: number[];
  withRace?: boolean;
} = {}): World {
  const track = getTrackDef('test').build();
  const count = opts.playerCount ?? 1;
  const players = Array.from({ length: count }, (_, idx) => ({
    role: 'player',
    playerIndex: idx,
    definition: { id: 'shinkai-rs' },
  })) as unknown as CarEntity[];
  const cars = new Map<CarEntity, CarRaceState>();
  if (opts.withRace !== false) {
    players.forEach((p, idx) => {
      cars.set(p, {
        position: opts.positions?.[idx] ?? idx + 1,
        lap: opts.laps?.[idx] ?? 1,
      } as CarRaceState);
    });
  }
  return {
    track,
    cars: players,
    physList: [],
    physics: {} as never,
    player: players[0],
    players,
    time: 0,
    contacts: [],
    inputs: new Map(),
    drivetrains: new Map(),
    race: opts.withRace === false ? null : ({ elapsed: opts.elapsed ?? 42.5, cars } as never),
    modeState: null,
    dda: {} as never,
    resetHooks: [],
  };
}

afterEach(() => {
  resultsSpy.mockClear();
  vi.unstubAllGlobals();
});

describe('ModeUiPlugin dispatch', () => {
  it('dispatches handleModeRaceFinish for race (SP payout, progress & save) and custom plugins', () => {
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);

    const world = fakeWorld();
    const rival = { role: 'rival', definition: { id: 'kanjo-r' } } as unknown as CarEntity;
    world.cars = [rival, world.player];
    const order: RaceResult[] = [
      { car: world.player, position: 1, finishTime: 90, progress: 3000, lapTimes: [30, 30, 30] },
      { car: rival, position: 2, finishTime: 94, progress: 2950, lapTimes: [31, 31, 32] },
    ];
    const config: RaceSetup = {
      trackId: 'c1-shinkai-bay',
      mode: 'race',
      difficulty: 'normal',
      look: 'night',
      laps: 3,
      entrants: [
        { driver: { ai: { skill: 0.9 } } },
        { driver: 'player', playerIndex: 0 },
      ],
    };
    const garage = loadGarage(storage);
    const startingCash = garage.cash;

    const screen = handleModeRaceFinish({
      config,
      game: { world, isOnline: false } as never,
      order,
      telemetry: { ...zeroTelemetry, cleanLaps: 1 },
      garage,
    });

    expect(screen).toBeDefined();
    expect(resultsSpy).toHaveBeenCalledTimes(1);
    const [, passedOrder, trackName, payout, bankBalance, isOnline] = resultsSpy.mock.calls[0] as [
      unknown, RaceResult[], string, { total: number; autopilot: boolean }, number, boolean,
    ];
    expect(passedOrder).toBe(order);
    expect(trackName).toBe(getTrackDef('c1-shinkai-bay').name);
    expect(payout.autopilot).toBe(false);
    expect(payout.total).toBeGreaterThan(0);
    expect(garage.cash).toBe(startingCash + payout.total);
    expect(garage.totalEarned).toBe(payout.total);
    expect(garage.racesFinished).toBe(1);
    expect(bankBalance).toBe(garage.cash);
    expect(isOnline).toBe(false);
    expect(storage.getItem(GARAGE_STORAGE_KEYS[0])).toBeTruthy();

    // Custom mode plugin bypasses standard race finish payout & mutation.
    const customScreen: Screen = { mount() {}, unmount() {}, onInput() {} };
    const customFinish = vi.fn(() => customScreen);
    const cashBeforeCustom = garage.cash;
    const unregister = registerModeUiPlugin({
      id: 'time-trial-test',
      onRaceFinish: customFinish,
    });
    try {
      resultsSpy.mockClear();
      const got = handleModeRaceFinish({
        config: { ...config, mode: 'time-trial-test' as never },
        game: { world, isOnline: false } as never,
        order,
        telemetry: zeroTelemetry,
        garage,
      });
      expect(got).toBe(customScreen);
      expect(customFinish).toHaveBeenCalledTimes(1);
      expect(resultsSpy).not.toHaveBeenCalled();
      expect(garage.cash).toBe(cashBeforeCustom);
      expect(garage.racesFinished).toBe(1);
    } finally {
      unregister();
    }
    expect(getModeUiPlugin('time-trial-test')).toBe(MODE_UI_PLUGINS.race);
  });

  it('rejects overriding built-in race UI plugin and routes custom HUD hooks cleanly', () => {
    expect(() => registerModeUiPlugin({
      id: 'race',
      onRaceFinish: () => ({ mount() {}, unmount() {}, onInput() {} }),
    })).toThrow(/Cannot override built-in mode UI plugin: race/);

    const hudSys: System = {};
    const splitHudSys: System = {};
    const plugin: ModeUiPlugin = {
      id: 'hud-override-test',
      onRaceFinish: () => ({ mount() {}, unmount() {}, onInput() {} }),
      createHud: vi.fn(() => hudSys),
      createSplitHud: vi.fn(() => splitHudSys),
      fastRestart: false,
    };
    const unregister = registerModeUiPlugin(plugin);
    try {
      const setup: RaceSetup = { trackId: 'test', mode: 'hud-override-test' as never, laps: 0, entrants: [] };
      const world = fakeWorld();
      expect(createModeHud({ setup, world: world as never, bus: {} as never })).toBe(hudSys);
      expect(createModeSplitHud({ setup, world: world as never, bus: {} as never, viewports: [] })).toBe(splitHudSys);
      expect(getModeUiPlugin('hud-override-test').fastRestart).toBe(false);
      expect(getModeUiPlugin('race').fastRestart).not.toBe(false);
    } finally {
      unregister();
    }
  });

  it('resolves pauseMeta and loadingMeta defaults and custom overrides', () => {
    const spWorld = fakeWorld({ positions: [2], laps: [3] });
    expect(resolveModePauseMeta(spWorld, 'race')).toEqual({ subtitle: '2nd  ·  Lap 3' });

    const mpWorld = fakeWorld({ playerCount: 2, positions: [1, 4], laps: [2, 2] });
    expect(resolveModePauseMeta(mpWorld, 'race')).toEqual({
      subtitle: 'P1  /  1st  ·  Lap 2   ·   P2  /  4th  ·  Lap 2',
    });

    expect(resolveModePauseMeta(fakeWorld({ withRace: false }), 'race')).toBeUndefined();

    const soloSetup: RaceSetup = {
      trackId: 'test',
      mode: 'race',
      difficulty: 'hard',
      laps: 3,
      entrants: [{ driver: 'player', playerIndex: 0 }],
    };
    expect(resolveModeLoadingMeta(soloSetup)).toEqual({
      summary: 'Starting grid   /   hard   /   Solo',
      hideLineup: false,
    });
    expect(resolveModeLoadingMeta({
      ...soloSetup,
      entrants: Array.from({ length: 6 }, () => ({ driver: 'player' })),
    })).toEqual({
      summary: 'Starting grid   /   hard   /   6 cars',
      hideLineup: false,
    });

    const endAction = vi.fn();
    const unregister = registerModeUiPlugin({
      id: 'tt-meta-test',
      onRaceFinish: () => ({ mount() {}, unmount() {}, onInput() {} }),
      pauseMeta: () => ({
        subtitle: 'Open Session  ·  Best 0:41.20',
        extraActions: [{ label: 'End Session', action: endAction }],
      }),
      loadingMeta: (setup) => ({
        summary: setup.entrants.length === 1 ? 'Time Trial   /   Solo Run' : undefined,
        hideLineup: true,
      }),
    });
    try {
      const pause = resolveModePauseMeta(spWorld, 'tt-meta-test' as never);
      expect(pause?.subtitle).toBe('Open Session  ·  Best 0:41.20');
      expect(pause?.extraActions?.map(a => a.label)).toEqual(['End Session']);
      pause?.extraActions?.[0].action({} as never);
      expect(endAction).toHaveBeenCalledTimes(1);

      expect(resolveModeLoadingMeta({ ...soloSetup, mode: 'tt-meta-test' as never })).toEqual({
        summary: 'Time Trial   /   Solo Run',
        hideLineup: true,
      });
      // Omitting summary falls back to default summary while preserving hideLineup.
      expect(resolveModeLoadingMeta({
        ...soloSetup,
        mode: 'tt-meta-test' as never,
        entrants: [{ driver: 'player' }, { driver: { ai: { skill: 0.9 } } }],
      })).toEqual({
        summary: 'Starting grid   /   hard   /   2 cars',
        hideLineup: true,
      });
    } finally {
      unregister();
    }
  });
});

describe('Generic Mode.options catalog contract', () => {
  it('keeps race mode exact 4 options and supports a synthetic custom mode with modeConfig', () => {
    expect(MODES[0].id).toBe('race');
    expect(MODES[0].options.map(o => o.key)).toEqual(['laps', 'difficulty', 'rivals', 'look']);

    const timeLimitOpt: ModeOption<number> = {
      key: 'timeLimit',
      name: 'Time limit',
      values: [60, 120, 180],
      default: 120,
      help: 'Session clock in seconds.',
      format: (v) => `${v}s`,
    };
    const ghostOpt: ModeOption<boolean> = {
      key: 'ghost',
      name: 'Ghost car',
      values: [false, true],
      default: true,
      help: 'Show personal-best ghost replay.',
      format: (v) => (v ? 'On' : 'Off'),
    };
    const syntheticMode: Mode = {
      id: 'time-trial' as never,
      name: 'Time Trial',
      description: 'Beat the clock solo.',
      steps: ['track', 'car', 'options'],
      showRiskCard: false,
      options: [timeLimitOpt, ghostOpt],
      defaultsFor() {
        return Object.fromEntries(this.options.map(o => [o.key, o.default]));
      },
      toRaceSetup({ trackId, players, options }) {
        const merged = { ...this.defaultsFor(getTrackDef(trackId)), ...options };
        return {
          trackId,
          mode: this.id,
          laps: 0,
          entrants: players.map(p => ({
            driver: 'player',
            playerIndex: p.index,
            carId: p.loadout.carId,
            loadout: { carId: p.loadout.carId, slots: { ...p.loadout.slots } },
          })),
          modeConfig: {
            timeLimit: merged.timeLimit,
            ghost: merged.ghost,
          },
        };
      },
    };

    expect(syntheticMode.showRiskCard).toBe(false);
    expect(timeLimitOpt.format?.(120)).toBe('120s');
    expect(ghostOpt.format?.(true)).toBe('On');
    expect(syntheticMode.defaultsFor(getTrackDef('test'))).toEqual({ timeLimit: 120, ghost: true });

    const setup = syntheticMode.toRaceSetup({
      trackId: 'c1-shinkai-bay',
      players: [{ index: 0, loadout: { carId: 'shinkai-rs', slots: { paint: 'paint:bay-blue' } } }],
      options: { timeLimit: 180, ghost: false },
    });
    expect(setup).toMatchObject({
      trackId: 'c1-shinkai-bay',
      mode: 'time-trial',
      laps: 0,
      modeConfig: { timeLimit: 180, ghost: false },
    });
    expect(setup.entrants).toHaveLength(1);
    expect(setup.entrants[0].driver).toBe('player');
  });
});
