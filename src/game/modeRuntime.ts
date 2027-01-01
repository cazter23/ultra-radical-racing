// Node-safe game mode runtime registry: attaches mode-specific fixed-step systems
// (e.g., future Time Trial / Challenges) without branching in stepSystems.ts.
import type { GameBus } from './events';
import type { RaceMode } from './raceSetup';
import type { StepRaceOptions } from './stepSystems';
import type { System } from './system';
import type { CarRaceState, RaceOptions, RaceState } from './systems/race';
import { getTimeTrialState, timeTrialSystem } from './systems/timeTrial';
import type { World } from './world';

export type ModeStepOptions = StepRaceOptions;

export interface ModeSimPlugin {
  readonly id: string;
  /** When true, runs without a lap limit (`world.race.totalLaps === null`) and allows `?laps=0`. */
  readonly infiniteLaps?: boolean;
  /** When true, skips the start countdown (aliases `countdown: false`). */
  readonly skipCountdown?: boolean;
  /** When true, omits `rivalAssistanceSystem` and `ddaSystem` from the fixed-step list. */
  readonly disableRivalAssistance?: boolean;
  /** Optional custom standings comparator for live ranks and final results (may run during init/restart while `world.modeState === null`). */
  readonly compareStandings?: (a: CarRaceState, b: CarRaceState, world: World) => number;
  /** Optional custom finish predicate for timed/elimination modes. */
  readonly shouldFinishRace?: (world: World, state: RaceState) => boolean;
  /** Optional dynamic override for `raceSystem` options (takes precedence over declarative hooks). */
  raceOptions?(opts: StepRaceOptions | undefined): RaceOptions | undefined;
  createStepSystems(world: World, bus: GameBus, opts: StepRaceOptions | undefined): System[];
}

export const MODE_SIM_PLUGINS: Readonly<Record<RaceMode, ModeSimPlugin>> = {
  race: {
    id: 'race',
    createStepSystems: () => [],
  },
  'time-trial': {
    id: 'time-trial',
    infiniteLaps: true,
    skipCountdown: true,
    disableRivalAssistance: true,
    shouldFinishRace: (world) => Boolean(getTimeTrialState(world)?.sessionFinished),
    createStepSystems: (world, bus, opts) => [timeTrialSystem(world, bus, opts)],
  },
};

const EXTRA_MODE_SIM_PLUGINS = new Map<string, ModeSimPlugin>();

/** Registers an extension/test `ModeSimPlugin` and returns an unregister disposer. Built-in modes cannot be overwritten. */
export function registerModeSimPlugin(plugin: ModeSimPlugin): () => void {
  if (Object.hasOwn(MODE_SIM_PLUGINS, plugin.id)) {
    throw new Error(`Cannot override built-in mode plugin: ${plugin.id}`);
  }
  EXTRA_MODE_SIM_PLUGINS.set(plugin.id, plugin);
  return () => {
    if (EXTRA_MODE_SIM_PLUGINS.get(plugin.id) === plugin) {
      EXTRA_MODE_SIM_PLUGINS.delete(plugin.id);
    }
  };
}

/** Resolves the effective runtime mode for a race setup. */
export function resolveRaceMode(setup: { mode?: RaceMode }): RaceMode {
  return setup.mode ?? 'race';
}

export function getModeSimPlugin(id: string): ModeSimPlugin | undefined {
  if (Object.hasOwn(MODE_SIM_PLUGINS, id)) return MODE_SIM_PLUGINS[id as RaceMode];
  return EXTRA_MODE_SIM_PLUGINS.get(id);
}

export function resolveModeSimPlugin(opts?: StepRaceOptions): ModeSimPlugin | undefined {
  if (opts?.modePlugin) return opts.modePlugin;
  return getModeSimPlugin(resolveRaceMode(opts ?? {}));
}

function hasDeclarativeRaceHooks(plugin: ModeSimPlugin): boolean {
  return plugin.infiniteLaps !== undefined
    || plugin.skipCountdown !== undefined
    || plugin.disableRivalAssistance !== undefined
    || plugin.compareStandings !== undefined
    || plugin.shouldFinishRace !== undefined;
}

export function resolveModeRaceOptions(opts?: StepRaceOptions): RaceOptions | undefined {
  const plugin = resolveModeSimPlugin(opts);
  if (!plugin) return opts;
  if (!hasDeclarativeRaceHooks(plugin)) {
    return plugin.raceOptions ? plugin.raceOptions(opts) : opts;
  }
  const base: RaceOptions = {
    ...(opts ?? {}),
    ...(plugin.infiniteLaps !== undefined ? { infiniteLaps: plugin.infiniteLaps } : {}),
    ...(plugin.skipCountdown !== undefined ? { skipCountdown: plugin.skipCountdown } : {}),
    ...(plugin.disableRivalAssistance !== undefined ? { disableRivalAssistance: plugin.disableRivalAssistance } : {}),
    ...(plugin.compareStandings !== undefined ? { compareStandings: plugin.compareStandings } : {}),
    ...(plugin.shouldFinishRace !== undefined ? { shouldFinishRace: plugin.shouldFinishRace } : {}),
  };
  return plugin.raceOptions ? { ...base, ...plugin.raceOptions(opts) } : base;
}

export function createModeStepSystems(
  world: World,
  bus: GameBus,
  opts?: StepRaceOptions,
): System[] {
  return resolveModeSimPlugin(opts)?.createStepSystems(world, bus, opts) ?? [];
}
