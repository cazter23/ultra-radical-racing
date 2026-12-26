// Node-safe game mode runtime registry: attaches mode-specific fixed-step systems
// (e.g., future Time Trial / Challenges) without branching in stepSystems.ts.
import type { GameBus } from './events';
import type { RaceMode, RaceSetup } from './raceSetup';
import type { System } from './system';
import type { World } from './world';

export interface ModeSimPlugin {
  readonly id: string;
  createStepSystems(world: World, bus: GameBus, setup: Pick<RaceSetup, 'mode'>): System[];
}

export const MODE_SIM_PLUGINS: Readonly<Record<RaceMode, ModeSimPlugin>> = {
  race: {
    id: 'race',
    createStepSystems: () => [],
  },
};

/** Resolves the effective runtime mode for a race setup. */
export function resolveRaceMode(setup: { mode?: RaceMode }): RaceMode {
  return setup.mode ?? 'race';
}

export function getModeSimPlugin(id: string): ModeSimPlugin | undefined {
  return Object.hasOwn(MODE_SIM_PLUGINS, id) ? MODE_SIM_PLUGINS[id as RaceMode] : undefined;
}

export function createModeStepSystems(
  world: World,
  bus: GameBus,
  setup: { mode?: RaceMode },
): System[] {
  const modeId = resolveRaceMode(setup);
  return getModeSimPlugin(modeId)?.createStepSystems(world, bus, { mode: modeId }) ?? [];
}
