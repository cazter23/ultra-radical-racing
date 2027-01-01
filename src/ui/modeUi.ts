// Browser-side game mode UI registry: delegates HUD, pause/loading metadata, restart policy,
// frame systems, post-race payout, progression persistence, and results screen by RaceMode
// so app.ts, Game.ts, screens.ts, and circuit.ts stay mode-agnostic.
import type { Game, ModeFrameContext, ModeHudContext, ModeSplitHudContext } from '../game/Game';
import { resolveRaceMode } from '../game/modeRuntime';
import type { RaceMode, RaceSetup } from '../game/raceSetup';
import type { System } from '../game/system';
import type { RaceResult } from '../game/systems/race';
import { raceHudSystem } from '../game/systems/raceHud';
import { splitRaceHudSystem } from '../game/systems/splitHud';
import type { World } from '../game/world';
import { calculateRacePayout, type RaceTelemetrySnapshot } from '../meta/economy';
import { recordRaceProgress, saveGarage, type GarageState } from '../meta/garage';
import { getTrackDef, trackDefForRoute } from '../tracks/registry';
import { BUILTIN_MODE_UI_HOOKS, getRegisteredModeUiPlugin } from './modeUiHooks';
import { results } from './screens';
import type { Context, Screen } from './stack';

export { registerModeUiPlugin, resolveModeLoadingMeta, resolveModePauseMeta } from './modeUiHooks';
export type { ModeFrameContext, ModeHudContext, ModeSplitHudContext };

export interface ModeFinishContext {
  readonly config: RaceSetup;
  readonly game: Game;
  readonly order: RaceResult[];
  readonly telemetry: RaceTelemetrySnapshot;
  readonly garage: GarageState;
}

export interface ModePauseAction {
  readonly label: string;
  action(ctx: Context): void;
}

export interface ModePauseMeta {
  readonly subtitle: string;
  readonly extraActions?: readonly ModePauseAction[];
}

export interface ModeLoadingMeta {
  readonly summary?: string;
  readonly hideLineup?: boolean;
}

export interface ModeUiPlugin {
  readonly id: string;
  onRaceFinish(ctx: ModeFinishContext): Screen;
  createFrameSystems?(ctx: ModeFrameContext): System[];
  createHud?(ctx: ModeHudContext): System;
  createSplitHud?(ctx: ModeSplitHudContext): System;
  pauseMeta?(world: World): ModePauseMeta;
  loadingMeta?(setup: RaceSetup): ModeLoadingMeta;
  /** Defaults to true for solo modes so Pause → Restart and Results → Retry run in-world `game.restart()`. */
  readonly fastRestart?: boolean;
}

function standardRaceFinish({ config, game, order, telemetry, garage }: ModeFinishContext): Screen {
  const isMp = game.world.players.length > 1;
  const payout = isMp ? undefined : calculateRacePayout(config, order, game.world.player, telemetry);
  const playerResult = order.find(r => r.car === game.world.player);
  const trackId = trackDefForRoute(game.world.track)?.id;
  const progress = !isMp && trackId && payout && !payout.autopilot && playerResult
    ? recordRaceProgress(garage, trackId, game.world.player.definition.id, playerResult)
    : undefined;
  if (payout) {
    garage.cash += payout.total;
    garage.totalEarned += payout.total;
    garage.racesFinished += 1;
    saveGarage(garage);
  }
  return results(game.world, order, getTrackDef(config.trackId).name, payout, garage.cash, game.isOnline, progress);
}

function timeTrialStubFinish({ config, game, order, garage }: ModeFinishContext): Screen {
  return results(game.world, order, getTrackDef(config.trackId).name, undefined, garage.cash, game.isOnline);
}

export const MODE_UI_PLUGINS: Readonly<Record<RaceMode, ModeUiPlugin>> = {
  race: {
    ...BUILTIN_MODE_UI_HOOKS.race,
    onRaceFinish: standardRaceFinish,
  },
  'time-trial': {
    ...BUILTIN_MODE_UI_HOOKS['time-trial'],
    onRaceFinish: timeTrialStubFinish,
  },
};

export function getModeUiPlugin(mode: string): ModeUiPlugin {
  if (Object.hasOwn(MODE_UI_PLUGINS, mode)) return MODE_UI_PLUGINS[mode as RaceMode];
  return getRegisteredModeUiPlugin(mode) ?? MODE_UI_PLUGINS.race;
}

export function createModeFrameSystems(ctx: ModeFrameContext): System[] {
  return getModeUiPlugin(resolveRaceMode(ctx.setup)).createFrameSystems?.(ctx) ?? [];
}

export function createModeHud(ctx: ModeHudContext): System {
  const plugin = getModeUiPlugin(resolveRaceMode(ctx.setup));
  return plugin.createHud ? plugin.createHud(ctx) : raceHudSystem(ctx.world, ctx.bus);
}

export function createModeSplitHud(ctx: ModeSplitHudContext): System {
  const plugin = getModeUiPlugin(resolveRaceMode(ctx.setup));
  return plugin.createSplitHud ? plugin.createSplitHud(ctx) : splitRaceHudSystem(ctx.world, ctx.bus, ctx.viewports);
}

export function handleModeRaceFinish(ctx: ModeFinishContext): Screen {
  const mode = resolveRaceMode(ctx.config);
  return getModeUiPlugin(mode).onRaceFinish(ctx);
}
