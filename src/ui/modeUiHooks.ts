import { resolveRaceMode } from '../game/modeRuntime';
import type { RaceMode, RaceSetup } from '../game/raceSetup';
import { ordinal } from '../game/systems/raceHudFormat';
import type { World } from '../game/world';
import type { ModeLoadingMeta, ModePauseMeta, ModeUiPlugin } from './modeUi';

// Loading and pause screens read these hooks without importing the results screen.
type ModeUiHooks = Omit<ModeUiPlugin, 'onRaceFinish'>;

export const BUILTIN_MODE_UI_HOOKS: Readonly<Record<RaceMode, ModeUiHooks>> = {
  race: { id: 'race' },
  'time-trial': { id: 'time-trial' },
};

const EXTRA_MODE_UI_PLUGINS = new Map<string, ModeUiPlugin>();

/** Registers an extension/test `ModeUiPlugin` and returns an unregister disposer. Built-in modes cannot be overwritten. */
export function registerModeUiPlugin(plugin: ModeUiPlugin): () => void {
  if (Object.hasOwn(BUILTIN_MODE_UI_HOOKS, plugin.id)) {
    throw new Error(`Cannot override built-in mode UI plugin: ${plugin.id}`);
  }
  EXTRA_MODE_UI_PLUGINS.set(plugin.id, plugin);
  return () => {
    if (EXTRA_MODE_UI_PLUGINS.get(plugin.id) === plugin) {
      EXTRA_MODE_UI_PLUGINS.delete(plugin.id);
    }
  };
}

export function getRegisteredModeUiPlugin(mode: string): ModeUiPlugin | undefined {
  return EXTRA_MODE_UI_PLUGINS.get(mode);
}

export function getModeUiHooks(mode: RaceMode): ModeUiHooks {
  return Object.hasOwn(BUILTIN_MODE_UI_HOOKS, mode)
    ? BUILTIN_MODE_UI_HOOKS[mode]
    : getRegisteredModeUiPlugin(mode) ?? BUILTIN_MODE_UI_HOOKS.race;
}

function defaultPauseMeta(world: World): ModePauseMeta | undefined {
  const race = world.race;
  if (!race) return undefined;
  const parts: string[] = [];
  for (const player of world.players) {
    const status = race.cars.get(player);
    if (!status) continue;
    const driver = world.players.length > 1 ? `P${(player.playerIndex ?? 0) + 1}  /  ` : '';
    parts.push(`${driver}${ordinal(status.position)}  ·  Lap ${status.lap}`);
  }
  return parts.length > 0 ? { subtitle: parts.join('   ·   ') } : undefined;
}

export function resolveModePauseMeta(world: World, mode?: RaceMode): ModePauseMeta | undefined {
  const plugin = getModeUiHooks(resolveRaceMode({ mode }));
  return plugin.pauseMeta ? plugin.pauseMeta(world) : defaultPauseMeta(world);
}

function defaultLoadingMeta(setup: RaceSetup): ModeLoadingMeta {
  const field = setup.entrants.length === 1 ? 'Solo' : `${setup.entrants.length} cars`;
  return {
    summary: `Starting grid   /   ${setup.difficulty ?? 'normal'}   /   ${field}`,
    hideLineup: false,
  };
}

export function resolveModeLoadingMeta(setup: RaceSetup): ModeLoadingMeta {
  const plugin = getModeUiHooks(resolveRaceMode(setup));
  const defaults = defaultLoadingMeta(setup);
  if (!plugin.loadingMeta) return defaults;
  const custom = plugin.loadingMeta(setup);
  return {
    summary: custom.summary ?? defaults.summary,
    hideLineup: custom.hideLineup ?? defaults.hideLineup,
  };
}
