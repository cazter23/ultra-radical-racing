// Connects the Developer Console's ConsoleBridge interface to the live app shell,
// Showroom, active Game, Garage/Ghost stores, and Settings without circular imports.
import type * as THREE from 'three';
import { AI, type RaceDifficulty } from '../ai/aiConfig';
import { AUDIO } from '../audio/audioConfig';
import { refreshCarMaterials } from '../car/carMesh';
import { getCar } from '../car/cars';
import { defaultSlots, PAINTS, type CarLoadout } from '../car/customization';
import type { ConsoleBridge, ConsoleContextChip } from '../debug/consoleCommands';
import type { Game } from '../game/Game';
import { HUD, RACE } from '../game/raceConfig';
import { defaultRaceSetup, raceSetupFromSearch, type RaceEntrant, type RaceMode, type RaceSetup } from '../game/raceSetup';
import { advanceCarLap, forceFinishRace } from '../game/systems/race';
import { finishTimeTrialSession, getTimeTrialState } from '../game/systems/timeTrial';
import { MODES } from '../meta/catalog';
import { isCarOwned, loadoutFor, resetGarageState, saveGarage, type GarageState } from '../meta/garage';
import { clearAllGhosts, loadAllGhosts, loadGhost } from '../meta/ghostStore';
import type { Settings } from '../meta/settings';
import { refreshEnvironment } from '../render/environment';
import { LOOK_PRESET_IDS, type LookPresetId } from '../render/lookPresets';
import { refreshPostFx } from '../render/postfx';
import { RENDER } from '../render/renderConfig';
import { refreshTrackMaterials } from '../track/trackMesh';
import { getTrackDef } from '../tracks/registry';
import type { Context } from './stack';

export interface AppConsoleDeps {
  renderer: THREE.WebGLRenderer;
  ctx: Context;
  settings: Settings;
  garage: GarageState;
  getGame(): Game | undefined;
  getLastSetup(): RaceSetup | undefined;
  isInMenu(): boolean;
  launchDirect(setup: RaceSetup): Promise<void>;
  home(): void;
  apply(): void;
  syncFpsCounter(enabled: boolean): void;
  mixMenuAudio(): void;
}

function cloneLoadout(loadout: CarLoadout): CarLoadout {
  return { carId: loadout.carId, slots: { ...loadout.slots } };
}

function buildEntrants(mode: RaceMode, rivalCount: number, playerLoadout: CarLoadout): RaceEntrant[] {
  if (mode === 'time-trial') {
    return [{
      driver: 'player',
      playerIndex: 0,
      carId: playerLoadout.carId,
      loadout: cloneLoadout(playerLoadout),
    }];
  }
  const base = raceSetupFromSearch(`?rivals=${Math.max(0, Math.min(5, rivalCount))}`).entrants;
  return base.map((e) => (
    e.driver === 'player'
      ? { ...e, carId: playerLoadout.carId, loadout: cloneLoadout(playerLoadout) }
      : { ...e }
  ));
}

function buildTimeTrialModeConfig(trackId: string, playerLoadout: CarLoadout): Record<string, unknown> {
  const car = getCar(playerLoadout.carId);
  return {
    trackId,
    carId: car.id,
    classId: car.class,
    slots: { ...playerLoadout.slots },
    pbGhost: loadGhost(trackId, car.class),
  };
}

function rivalCountOf(setup: RaceSetup | undefined, fallback: number): number {
  if (!setup) return fallback;
  return setup.entrants.filter((e) => e.driver !== 'player').length;
}

export function createAppConsoleBridge(deps: AppConsoleDeps): ConsoleBridge {
  const { renderer, ctx, settings, garage } = deps;

  function activeSetupSnapshot(): RaceSetup {
    const game = deps.getGame();
    if (game) {
      return {
        ...game.setup,
        entrants: game.setup.entrants.map((e) => ({
          ...e,
          ...(e.loadout ? { loadout: cloneLoadout(e.loadout) } : {}),
        })),
      };
    }
    const last = deps.getLastSetup();
    if (last) {
      return {
        ...last,
        entrants: last.entrants.map((e) => ({
          ...e,
          ...(e.loadout ? { loadout: cloneLoadout(e.loadout) } : {}),
        })),
      };
    }
    const trackDef = getTrackDef(ctx.trackId);
    const mode: RaceMode = ctx.mode.id === 'time-trial' ? 'time-trial' : 'race';
    const loadout = ctx.players[0].loadout;
    const rivals = typeof ctx.options.rivals === 'number' ? ctx.options.rivals : AI.count;
    const rawDiff = ctx.options.difficulty;
    const difficulty: RaceDifficulty = rawDiff === 'easy' || rawDiff === 'normal' || rawDiff === 'hard'
      ? rawDiff
      : settings.defaultDifficulty;
    const rawLook = ctx.options.look;
    const look: LookPresetId = typeof rawLook === 'string' && LOOK_PRESET_IDS.includes(rawLook as LookPresetId)
      ? (rawLook as LookPresetId)
      : (trackDef.defaultLook ?? 'night');
    const optLaps = typeof ctx.options.laps === 'number' ? ctx.options.laps : trackDef.defaultLaps;
    return defaultRaceSetup({
      trackId: trackDef.id,
      mode,
      difficulty,
      look,
      laps: mode === 'time-trial' ? 0 : optLaps,
      entrants: buildEntrants(mode, rivals, loadout),
      ...(mode === 'time-trial' ? { modeConfig: buildTimeTrialModeConfig(trackDef.id, loadout) } : {}),
    });
  }

  function withPlayerLoadout(setup: RaceSetup, loadout: CarLoadout): RaceSetup {
    const next: RaceSetup = {
      ...setup,
      entrants: setup.entrants.map((e) => (
        e.driver === 'player' && (e.playerIndex ?? 0) === 0
          ? { ...e, carId: loadout.carId, loadout: cloneLoadout(loadout) }
          : { ...e }
      )),
    };
    if (next.mode === 'time-trial') {
      next.modeConfig = buildTimeTrialModeConfig(next.trackId, loadout);
    }
    return next;
  }

  return {
    getContextChips(): ConsoleContextChip[] {
      const game = deps.getGame();
      if (game) {
        const trackDef = getTrackDef(game.setup.trackId);
        const code = /^c\d+(?=-)/i.exec(trackDef.id)?.[0]?.toUpperCase();
        const trackLabel = code ? `${code} ${trackDef.name.toUpperCase()}` : trackDef.name.toUpperCase();
        const chips: ConsoleContextChip[] = [
          { label: trackLabel, tone: 'accent' },
          { label: game.world.player.definition.name.toUpperCase(), tone: 'neutral' },
          { label: game.setup.mode === 'time-trial' ? 'TIME TRIAL' : 'RACE', tone: 'neutral' },
        ];
        const ts = game.getTimeScale();
        if (Math.abs(ts - 1) > 1e-3) {
          chips.push({ label: `${Number(ts.toFixed(2))}x`, tone: 'warn' });
        }
        if (game.isAutopilotEnabled()) chips.push({ label: 'AUTOPILOT', tone: 'warn' });
        if (game.isOnline) chips.push({ label: 'ONLINE MP', tone: 'hot' });
        if (ctx.nav.top) chips.push({ label: 'PAUSED', tone: 'hot' });
        return chips;
      }
      const car = getCar(ctx.players[0].loadout.carId);
      const trackDef = getTrackDef(ctx.trackId);
      const chips: ConsoleContextChip[] = [
        { label: 'CAR MEET', tone: 'accent' },
        { label: car.name.toUpperCase(), tone: 'neutral' },
        { label: trackDef.name.toUpperCase(), tone: 'neutral' },
      ];
      if (ctx.freeAll) chips.push({ label: 'UNLOCK ALL', tone: 'warn' });
      return chips;
    },

    isInRace: () => Boolean(deps.getGame()),
    isOnline: () => Boolean(deps.getGame()?.isOnline),
    getPlayerTrackPos() {
      const game = deps.getGame();
      if (!game) return null;
      return { s: game.world.player.phys.s, trackLength: game.world.track.length };
    },
    getPlayerStats() {
      const game = deps.getGame();
      return game ? (game.world.player.phys.stats as unknown as Record<string, unknown>) : null;
    },

    async switchTrack(trackId) {
      const trackDef = getTrackDef(trackId);
      ctx.trackId = trackDef.id;
      const base = activeSetupSnapshot();
      const loadout = ctx.players[0].loadout;
      const mode = base.mode;
      const next: RaceSetup = {
        ...base,
        trackId: trackDef.id,
        look: trackDef.defaultLook ?? base.look ?? 'night',
        laps: mode === 'time-trial' ? 0 : trackDef.defaultLaps,
        ...(mode === 'time-trial' ? { modeConfig: buildTimeTrialModeConfig(trackDef.id, loadout) } : {}),
      };
      await deps.launchDirect(withPlayerLoadout(next, loadout));
      return `Loaded ${trackDef.name} (${trackDef.id}).`;
    },

    async switchCar(carId) {
      const car = getCar(carId);
      const slots = garage.builds[car.id] ? { ...defaultSlots(), ...garage.builds[car.id] } : defaultSlots();
      const loadout: CarLoadout = { carId: car.id, slots };
      ctx.players[0].loadout = loadout;
      if (isCarOwned(garage, car.id, ctx.freeAll)) {
        garage.activeCarId = car.id;
        saveGarage(garage);
      }
      if (deps.getGame()) {
        await deps.launchDirect(withPlayerLoadout(activeSetupSnapshot(), loadout));
        return `Switched to ${car.name} (${car.id}) and relaunched.`;
      }
      ctx.preview(loadout);
      return `Previewing ${car.name} (${car.id}) in showroom.`;
    },

    async switchPaint(paintId) {
      const paint = PAINTS.find((p) => p.id === paintId);
      const current = ctx.players[0].loadout;
      const nextLoadout: CarLoadout = {
        carId: current.carId,
        slots: { ...current.slots, paint: paintId },
      };
      ctx.players[0].loadout = nextLoadout;
      if (garage.builds[current.carId]) {
        garage.builds[current.carId].paint = paintId;
        saveGarage(garage);
      }
      if (deps.getGame()) {
        await deps.launchDirect(withPlayerLoadout(activeSetupSnapshot(), nextLoadout));
        return `Applied paint ${paint?.name ?? paintId} and relaunched.`;
      }
      ctx.preview(nextLoadout);
      return `Applied paint ${paint?.name ?? paintId} in showroom.`;
    },

    setLook(look) {
      ctx.options.look = look;
      const game = deps.getGame();
      if (game) {
        game.setLook(look);
        return `Live lighting switched to ${look}.`;
      }
      ctx.setLook?.(look);
      return `Showroom & next-race lighting set to ${look}.`;
    },

    async setMode(mode) {
      const modeDef = MODES.find((m) => m.id === mode);
      if (modeDef) ctx.mode = modeDef;
      const base = activeSetupSnapshot();
      const trackDef = getTrackDef(base.trackId);
      const loadout = ctx.players[0].loadout;
      const rivals = typeof ctx.options.rivals === 'number'
        ? ctx.options.rivals
        : Math.max(AI.count, rivalCountOf(base, AI.count));
      const optLaps = typeof ctx.options.laps === 'number' ? ctx.options.laps : trackDef.defaultLaps;
      const next: RaceSetup = {
        ...base,
        mode,
        laps: mode === 'time-trial' ? 0 : optLaps,
        entrants: buildEntrants(mode, rivals, loadout),
        modeConfig: mode === 'time-trial' ? buildTimeTrialModeConfig(trackDef.id, loadout) : undefined,
      };
      await deps.launchDirect(next);
      return `Launched ${trackDef.name} in ${mode === 'time-trial' ? 'Time Trial' : 'Race'} mode.`;
    },

    async setDifficulty(difficulty) {
      ctx.options.difficulty = difficulty;
      settings.defaultDifficulty = difficulty;
      if (deps.getGame()) {
        const next = { ...activeSetupSnapshot(), difficulty };
        await deps.launchDirect(next);
        return `Difficulty set to ${difficulty} and relaunched.`;
      }
      return `Next race difficulty set to ${difficulty}.`;
    },

    async setRivals(count) {
      ctx.options.rivals = count;
      const game = deps.getGame();
      if (game) {
        if (game.setup.mode === 'time-trial') {
          return 'Time Trial always runs solo (0 rivals). Switch to "mode race" first.';
        }
        const base = activeSetupSnapshot();
        const next: RaceSetup = {
          ...base,
          entrants: buildEntrants('race', count, ctx.players[0].loadout),
        };
        await deps.launchDirect(next);
        return `Rivals set to ${count} and relaunched.`;
      }
      return `Next race rivals set to ${count}.`;
    },

    async setLaps(laps) {
      RACE.laps = laps;
      ctx.options.laps = laps;
      const game = deps.getGame();
      if (game) {
        if (game.setup.mode === 'time-trial') {
          return `Time Trial uses infinite laps (saved ${laps} laps for standard races).`;
        }
        const next = { ...activeSetupSnapshot(), laps };
        await deps.launchDirect(next);
        return `Laps set to ${laps} and relaunched.`;
      }
      return `Next race laps set to ${laps}.`;
    },

    restartRace() {
      const game = deps.getGame()!;
      ctx.nav.clear();
      game.restart({ reroll: deps.getLastSetup()?.seed === undefined });
      return 'Restarted race in-world.';
    },

    goMenu() {
      deps.home();
      return 'Returned to Main Menu.';
    },

    teleport: (s, lateral) => deps.getGame()!.teleportPlayer(s, lateral),
    setSpeed: (kmh) => deps.getGame()!.setPlayerSpeed(kmh),
    setNitro(fraction) {
      const clamped = Math.max(0, Math.min(1, fraction));
      deps.getGame()!.world.player.phys.nitro = clamped;
      return clamped;
    },
    setAutopilot: (enabled) => deps.getGame()!.setAutopilot(enabled),
    advanceLap() {
      const game = deps.getGame()!;
      if (getTimeTrialState(game.world)) {
        game.bus.emit('carReset', { car: game.world.player });
      }
      return advanceCarLap(game.world, game.world.player);
    },
    finishRace() {
      const game = deps.getGame()!;
      if (getTimeTrialState(game.world)) finishTimeTrialSession(game.world);
      return forceFinishRace(game.world);
    },
    getTimeScale: () => deps.getGame()?.getTimeScale() ?? 1,
    setTimeScale: (scale) => deps.getGame()!.setTimeScale(scale),

    getCash: () => garage.cash,
    setCash(nextCash) {
      garage.cash = Math.max(0, Math.round(nextCash));
      saveGarage(garage);
      return garage.cash;
    },
    unlockAll() {
      ctx.freeAll = true;
      return true;
    },
    getGhostCount: () => Object.keys(loadAllGhosts()).length,
    clearGhosts() {
      const count = Object.keys(loadAllGhosts()).length;
      clearAllGhosts();
      return count;
    },
    resetSave() {
      resetGarageState(garage);
      saveGarage(garage);
      clearAllGhosts();
      ctx.players[0].loadout = loadoutFor(garage, garage.activeCarId);
      if (deps.isInMenu()) ctx.preview(ctx.players[0].loadout);
    },

    setGfx(preset) {
      settings.gfx = preset;
      deps.apply();
      return `Graphics preset set to ${preset.toUpperCase()}.`;
    },
    getFpsEnabled: () => settings.fpsCounter,
    setFpsEnabled(enabled) {
      settings.fpsCounter = enabled;
      HUD.fpsCounter = enabled;
      deps.syncFpsCounter(enabled);
      return enabled;
    },
    setOverlay: (enabled) => deps.getGame()!.setRouteOverlay(enabled),
    setGui: (enabled) => deps.getGame()!.toggleDevGui(enabled),
    setMute(muted) {
      AUDIO.muted = muted;
      settings.muted = muted;
      deps.mixMenuAudio();
      return AUDIO.muted;
    },

    onConfigMutated(namespace, key) {
      if (namespace === 'RENDER') {
        if (key === 'gfxPreset') {
          settings.gfx = RENDER.gfxPreset;
          deps.apply();
          return;
        }
        if (key === 'lookPreset') {
          const game = deps.getGame();
          if (game) game.setLook(RENDER.lookPreset);
          else ctx.setLook?.(RENDER.lookPreset);
          return;
        }
        renderer.toneMappingExposure = RENDER.exposure;
        refreshPostFx();
        refreshEnvironment();
        refreshTrackMaterials();
        refreshCarMaterials();
        deps.getGame()?.syncRenderConfig();
      } else if (namespace === 'AUDIO') {
        deps.mixMenuAudio();
      }
    },
  };
}
