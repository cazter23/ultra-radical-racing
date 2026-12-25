// Node-safe game mode runtime registry: attaches mode-specific fixed-step systems
// (e.g., Track Aces duels, future Time Trial / Challenges) without branching in stepSystems.ts.
import type { GameBus } from './events';
import type { AceDuelConfig, RaceMode, RaceSetup } from './raceSetup';
import type { System } from './system';
import { aceDuelSystem } from './systems/aceDuel';
import type { World } from './world';

export interface ModeSimPlugin {
  readonly id: string;
  createStepSystems(world: World, bus: GameBus, setup: Pick<RaceSetup, 'mode' | 'aceDuel'>): System[];
}

export const MODE_SIM_PLUGINS: Readonly<Record<RaceMode, ModeSimPlugin>> = {
  race: {
    id: 'race',
    createStepSystems: () => [],
  },
  'ace-duel': {
    id: 'ace-duel',
    createStepSystems(world, bus, setup) {
      return setup.aceDuel ? [aceDuelSystem(world, bus, setup.aceDuel)] : [];
    },
  },
};

/**
 * Resolves the effective runtime mode for a race setup.
 * Keeps backward compatibility when `aceDuel` is supplied alongside `mode: 'race'`.
 */
export function resolveRaceMode(setup: { mode?: RaceMode; aceDuel?: AceDuelConfig }): RaceMode {
  if (setup.mode && setup.mode !== 'race') return setup.mode;
  return setup.aceDuel ? 'ace-duel' : 'race';
}

export function getModeSimPlugin(id: string): ModeSimPlugin | undefined {
  return Object.hasOwn(MODE_SIM_PLUGINS, id) ? MODE_SIM_PLUGINS[id as RaceMode] : undefined;
}

export function createModeStepSystems(
  world: World,
  bus: GameBus,
  setup: { mode?: RaceMode; aceDuel?: AceDuelConfig },
): System[] {
  const modeId = resolveRaceMode(setup);
  return getModeSimPlugin(modeId)?.createStepSystems(world, bus, { mode: modeId, aceDuel: setup.aceDuel }) ?? [];
}
