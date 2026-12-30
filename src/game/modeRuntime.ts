// Node-safe game mode runtime registry: attaches mode-specific fixed-step systems
// (e.g., future Time Trial / Challenges) without branching in stepSystems.ts.
import type { GameBus } from './events';
import type { RaceMode } from './raceSetup';
import type { StepRaceOptions } from './stepSystems';
import type { System } from './system';
import type { RaceOptions } from './systems/race';
import type { World } from './world';

export type ModeStepOptions = StepRaceOptions;

export interface ModeSimPlugin {
  readonly id: string;
  /** Optional override for `raceSystem` options (e.g. countdown or custom lap rules). */
  raceOptions?(opts: StepRaceOptions | undefined): RaceOptions | undefined;
  createStepSystems(world: World, bus: GameBus, opts: StepRaceOptions | undefined): System[];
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

export function resolveModeRaceOptions(opts?: StepRaceOptions): RaceOptions | undefined {
  const modeId = resolveRaceMode(opts ?? {});
  const plugin = getModeSimPlugin(modeId);
  return plugin?.raceOptions ? plugin.raceOptions(opts) : opts;
}

export function createModeStepSystems(
  world: World,
  bus: GameBus,
  opts?: StepRaceOptions,
): System[] {
  const modeId = resolveRaceMode(opts ?? {});
  return getModeSimPlugin(modeId)?.createStepSystems(world, bus, opts) ?? [];
}
