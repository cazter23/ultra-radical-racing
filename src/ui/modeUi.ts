// Browser-side game mode UI registry: delegates post-race payout, progression persistence,
// and results screen selection by RaceMode so app.ts stays mode-agnostic.
import type { Game } from '../game/Game';
import { resolveRaceMode } from '../game/modeRuntime';
import type { RaceMode, RaceSetup } from '../game/raceSetup';
import type { RaceResult } from '../game/systems/race';
import { calculateRacePayout, type RaceTelemetrySnapshot } from '../meta/economy';
import { saveGarage, type GarageState } from '../meta/garage';
import { getTrackDef } from '../tracks/registry';
import { results } from './screens';
import type { Screen } from './stack';

export interface ModeFinishContext {
  readonly config: RaceSetup;
  readonly game: Game;
  readonly order: RaceResult[];
  readonly telemetry: RaceTelemetrySnapshot;
  readonly garage: GarageState;
}

export interface ModeUiPlugin {
  readonly id: RaceMode;
  onRaceFinish(ctx: ModeFinishContext): Screen;
}

function standardRaceFinish({ config, game, order, telemetry, garage }: ModeFinishContext): Screen {
  const isMp = game.world.players.length > 1;
  const payout = isMp ? undefined : calculateRacePayout(config, order, game.world.player, telemetry);
  if (payout) {
    garage.cash += payout.total;
    garage.totalEarned += payout.total;
    garage.racesFinished += 1;
    saveGarage(garage);
  }
  return results(game.world, order, getTrackDef(config.trackId).name, payout, garage.cash, game.isOnline);
}

export const MODE_UI_PLUGINS: Readonly<Record<RaceMode, ModeUiPlugin>> = {
  race: {
    id: 'race',
    onRaceFinish: standardRaceFinish,
  },
  'ace-duel': {
    id: 'ace-duel',
    onRaceFinish: standardRaceFinish,
  },
};

export function getModeUiPlugin(mode: RaceMode): ModeUiPlugin {
  return MODE_UI_PLUGINS[mode] ?? MODE_UI_PLUGINS.race;
}

export function handleModeRaceFinish(ctx: ModeFinishContext): Screen {
  const mode = resolveRaceMode(ctx.config);
  return getModeUiPlugin(mode).onRaceFinish(ctx);
}
