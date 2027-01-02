import { menuSound } from '../audio/menuSound';
import { UiSfx } from '../audio/uiSfx';
import * as THREE from 'three';
import type { CarLoadout } from '../car/customization';
import { createShowroom, type GarageFocus, type Shot } from '../car/showroom';
import { createDevConsole } from '../debug/devConsole';
import { Game, type OnlineSession } from '../game/Game';
import { stopRumble } from '../game/systems/rumble';
import { resolveRaceMode } from '../game/modeRuntime';
import { raceSetupFromSearch, type RaceSetup } from '../game/raceSetup';
import { menuInput, type MenuInputHandle } from '../input/menu';
import { findStandardGamepad, getRumbleActuator } from '../input/PlayerInput';
import { NET, resolveRelayUrl } from '../net/netConfig';
import { MODES } from '../meta/catalog';
import { createRaceTelemetry } from '../meta/economy';
import { loadGarage, loadoutFor, saveGarage } from '../meta/garage';
import { loadSettings, saveSettings, applySettingsConfig, type Settings } from '../meta/settings';
import type { GfxPreset } from '../render/gpuClass';
import type { LookPresetId } from '../render/lookPresets';
import { getLoadedCircuitArtPlugin, loadCircuitArtPlugin } from '../render/circuitArtRegistry';
import { refreshPostFx, setGfxPreset } from '../render/postfx';
import { RENDER } from '../render/renderConfig';
import { getTrackDef, TRACKS } from '../tracks/registry';
import { loading } from './circuit';
import {
  createModeFrameSystems,
  createModeHud,
  createModeSplitHud,
  getModeUiPlugin,
  handleModeRaceFinish,
} from './modeUi';
import { mainMenu, pause, title } from './screens';
import { closeActiveRelay, onlineRoomScreen, roomCodeFromSearch } from './screens/mpLobby';
import { mpMenu } from './screens/mpMenu';
import { splitSetup } from './screens/splitSetup';
import { picker, setup } from './setup';
import { createAppConsoleBridge } from './appConsoleBridge';
import { createIdlePowerController, type IdleContext, type PowerMode } from './idlePower';
import { ScreenStack, type Context } from './stack';

type Showroom = ReturnType<typeof createShowroom>;
type State = { kind: 'menu'; showroom: Showroom } | { kind: 'race'; game: Game };

/** URL flags that skip the menus and launch a race directly (unless `?menu` is also present). */
export const RACE_FLAGS = ['track', 'car', 'paint', 'laps', 'seed', 'autopilot', 'difficulty', 'look', 'players', 'mode'] as const;
export function launchesRace(params: URLSearchParams) {
  return !params.has('menu') && RACE_FLAGS.some(f => params.has(f));
}

/**
 * What to write to storage. While `?gfx=` overrides the preset for this session, the stored
 * preset (`savedGfx`) is kept so changing another setting never persists the URL's preset.
 */
export function persistedSettings(settings: Settings, savedGfx?: GfxPreset): Settings {
  return savedGfx === undefined ? { ...settings } : { ...settings, gfx: savedGfx };
}

export function runApp(renderer: THREE.WebGLRenderer, params: URLSearchParams, overrideGfx: boolean) {
  const debug = window as unknown as { urr: Record<string, unknown> };
  const settings = loadSettings(RENDER.gfxPreset);
  const garage = loadGarage();
  const savedGfx = overrideGfx ? settings.gfx : undefined;
  if (overrideGfx) settings.gfx = RENDER.gfxPreset;
  let state: State | undefined;
  let ambience: ReturnType<typeof menuSound> | undefined;
  const uiSfx = params.has('mute') ? undefined : new UiSfx();
  let inWorkshop = false;
  let last: RaceSetup;
  let shown = '';
  let pending: AbortController | undefined;
  let pageClosed = false;
  let idlePower: ReturnType<typeof createIdlePowerController> | undefined;
  let stopMenu: MenuInputHandle | undefined;
  const modeUiHooks = {
    createHud: createModeHud,
    createSplitHud: createModeSplitHud,
    createFrameSystems: createModeFrameSystems,
  };
  const nav: ScreenStack = new ScreenStack(() => ctx, (_style, screen) => {
    if (state?.kind === 'menu') state.showroom.setPaused(Boolean(screen?.opaque));
    syncPowerContext();
  });
  const freeAll = params.has('dev') || params.has('unlockAll');
  const ctx: Context = {
    nav, settings, garage, device: 'keyboard', dev: params.has('dev'), freeAll, mode: MODES[0], options: {},
    trackId: TRACKS.find(t => t.selectable)!.id,
    players: [{ index: 0, device: 'keyboard', loadout: loadoutFor(garage, garage.activeCarId) }],
    preview,
    showMeet(players, project) {
      // Results still own the race renderer. Keep the room socket and screen stack alive.
      if (state?.kind === 'race') release();
      preview(ctx.players[0].loadout, 'online');
      if (state?.kind === 'menu') {
        state.showroom.setLook('night');
        state.showroom.online.sync(players, project);
      }
    },
    hideMeet() {
      if (state?.kind === 'menu') state.showroom.setShot('home');
      syncPowerContext();
    },
    setFocus(focus: GarageFocus) { if (state?.kind === 'menu') state.showroom.setFocus(focus); },
    setLook(look: LookPresetId) { if (state?.kind === 'menu') state.showroom.setLook(look); },
    playGarageSfx(cue, carId) { ambience?.garage(cue, carId); },
    playUiSfx(cue, ratio) { uiSfx?.play(cue, ratio); },
    start, home,
    leaveOnlineRoom() { closeActiveRelay(); },
    saveGarage() { saveGarage(garage); },
    reloadGarage() {
      saveGarage(garage);
      ctx.players[0].loadout = loadoutFor(garage, garage.activeCarId);
      if (state?.kind === 'menu') preview(ctx.players[0].loadout);
    },
    applySettings() { apply(); saveSettings(persistedSettings(settings, savedGfx)); },
    retry() {
      if (
        !pending
        && state?.kind === 'race'
        && !state.game.isOnline
        && state.game.setup === last
        && getModeUiPlugin(resolveRaceMode(last)).fastRestart !== false
      ) {
        nav.clear();
        // `createRaceTelemetry` resets via `world.resetHooks` inside `restartRace`.
        state.game.restart({ reroll: last.seed === undefined });
        return;
      }
      start(last);
    },
    resume() {
      if (state?.kind !== 'race') return;
      uiSfx?.play('resume');
      nav.clear();
      state.game.start();
      syncPowerContext();
    },
  };
  const addCash = (amount: number) => {
    garage.cash = Math.max(0, garage.cash + Math.round(amount));
    saveGarage(garage);
    return garage.cash;
  };
  let fpsEl: HTMLDivElement | null = null;
  let fpsRaf = 0;
  let fpsFrames = 0;
  let fpsStamp = 0;
  let fpsRate = 0;
  let fpsEnabled = false;
  let fpsPowerMode: PowerMode = 'active';
  let ecoPill: HTMLDivElement | null = null;
  function isMenuThrottledFps() {
    return fpsPowerMode === 'throttled' && state?.kind !== 'race';
  }
  function renderFpsLabel() {
    if (!fpsEl) return;
    if (!fpsEnabled) { fpsEl.hidden = true; return; }
    fpsEl.hidden = false;
    if (fpsPowerMode === 'sleep') {
      fpsEl.textContent = 'IDLE';
      return;
    }
    if (isMenuThrottledFps()) {
      fpsEl.textContent = '12 FPS · ECO';
      return;
    }
    const label = `${fpsRate > 0 ? fpsRate : '--'} FPS`;
    fpsEl.textContent = fpsPowerMode === 'throttled' ? `${label} · ECO` : label;
  }
  function syncFpsCounter(enabled: boolean, mode?: PowerMode) {
    fpsEnabled = enabled;
    if (mode) fpsPowerMode = mode;
    if (!enabled) {
      if (fpsRaf) { cancelAnimationFrame(fpsRaf); fpsRaf = 0; }
      if (fpsEl) fpsEl.hidden = true;
      return;
    }
    if (!fpsEl) {
      fpsEl = document.createElement('div');
      fpsEl.id = 'urr-fps';
      fpsEl.textContent = '-- FPS';
      document.body.appendChild(fpsEl);
    }
    fpsEl.hidden = false;
    if (fpsPowerMode === 'sleep' || isMenuThrottledFps()) {
      if (fpsRaf) { cancelAnimationFrame(fpsRaf); fpsRaf = 0; }
      fpsFrames = 0;
      fpsRate = 0;
      renderFpsLabel();
      return;
    }
    renderFpsLabel();
    if (!fpsRaf) {
      fpsFrames = 0;
      fpsStamp = performance.now();
      const tick = (now: number) => {
        if (!fpsEnabled || fpsPowerMode === 'sleep' || isMenuThrottledFps()) { fpsRaf = 0; return; }
        fpsFrames++;
        const elapsed = now - fpsStamp;
        if (elapsed >= 400) {
          fpsRate = Math.round((fpsFrames * 1000) / elapsed);
          fpsFrames = 0;
          fpsStamp = now;
          renderFpsLabel();
        }
        fpsRaf = requestAnimationFrame(tick);
      };
      fpsRaf = requestAnimationFrame(tick);
    }
  }
  function syncEcoPill(mode: PowerMode = fpsPowerMode) {
    const show = mode === 'sleep' && !document.hidden;
    if (!show) {
      if (ecoPill) ecoPill.hidden = true;
      return;
    }
    if (!ecoPill) {
      ecoPill = document.createElement('div');
      ecoPill.id = 'urr-eco-pill';
      ecoPill.textContent = 'STANDBY · LOW POWER — MOVE OR PRESS ANY KEY';
      ecoPill.setAttribute('role', 'status');
      document.body.appendChild(ecoPill);
    }
    ecoPill.hidden = false;
  }
  function powerContext(): IdleContext {
    if (pending) return 'loading';
    if (state?.kind === 'race') {
      if (state.game.isOnline) return 'race-online';
      if (nav.top) return 'paused';
      if (state.game.isAutopilot()) return 'race-autopilot';
      return 'race-offline';
    }
    if (state?.kind === 'menu' && state.showroom.shot === 'online') return 'online-lobby';
    return 'menu';
  }
  function syncPowerContext() {
    idlePower?.setContext(powerContext());
    if (fpsEnabled) syncFpsCounter(fpsEnabled, idlePower?.mode ?? fpsPowerMode);
  }
  function syncPowerMode(mode: PowerMode) {
    if (state?.kind === 'menu') state.showroom.setPowerMode(mode);
    stopMenu?.setPowerMode(mode);
    ambience?.setSuspended(mode === 'sleep');
    syncFpsCounter(settings.fpsCounter, mode);
    syncEcoPill(mode);
  }
  idlePower = createIdlePowerController({
    preset: settings.idlePowerSaver,
    context: powerContext(),
    hidden: document.hidden,
    now: () => performance.now(),
    getLastDriveInputAt: () => (state?.kind === 'race' ? state.game.lastDriveInputAt : performance.now()),
    isAutopilot: () => state?.kind === 'race' && state.game.isAutopilot(),
    onModeChange: syncPowerMode,
    onRaceAfk: () => pauseRace(),
  });
  const onPowerKeyDown = () => {
    idlePower?.activity();
    if (state?.kind === 'menu') state.showroom.wake();
  };
  const onPowerWheel = () => {
    idlePower?.activity();
    if (state?.kind === 'menu') state.showroom.wake();
  };
  const onPowerBlur = () => { idlePower?.blur(); };
  const onPowerFocus = () => { idlePower?.focus(); };
  window.addEventListener('keydown', onPowerKeyDown, true);
  window.addEventListener('wheel', onPowerWheel, { passive: true });
  window.addEventListener('blur', onPowerBlur);
  window.addEventListener('focus', onPowerFocus);
  idlePower?.evaluate();

  function apply() {
    const gfxChanged = RENDER.gfxPreset !== settings.gfx;
    const visualChanged = gfxChanged
      || RENDER.bloomEnabled !== settings.bloom
      || RENDER.vignetteEnabled !== settings.vignette
      || RENDER.shadowEnabled !== settings.shadows;
    if (gfxChanged) setGfxPreset(settings.gfx);
    applySettingsConfig(settings, params.has('mute'));
    refreshPostFx();
    document.documentElement.classList.toggle('reduced-motion', settings.reducedMotion);
    idlePower?.setPreset(settings.idlePowerSaver);
    syncPowerContext();
    syncFpsCounter(settings.fpsCounter);
    NET.relayUrl = resolveRelayUrl(location.search, settings.relayUrl, location.hostname);
    // Redraw the paused race behind the menu when a visual setting changes.
    if (visualChanged && state?.kind === 'race' && nav.top) state.game.drawStill(false);
    ambience?.mix();
    uiSfx?.mix();
  }
  function leave() {
    pending?.abort();
    pending = undefined;
    nav.clear();
    release();
    syncPowerContext();
  }
  /** Stops the race loop and any pad vibration still playing. */
  function suspend(game: Game) {
    game.pause();
    stopRumble(getRumbleActuator(findStandardGamepad(pad())));
  }
  function pauseRace() {
    if (state?.kind !== 'race' || nav.top || pending) return;
    if (!state.game.isOnline) suspend(state.game);
    uiSfx?.play('pause');
    nav.push(pause(state.game.isOnline, state.game.world, state.game.setup.mode));
  }
  function release() {
    ambience?.dispose();
    ambience = undefined;
    inWorkshop = false;
    if (state?.kind === 'race') {
      state.game.dispose();
      // Re-apply persisted user settings after configGuard restores live F race toggles,
      // so Pause -> Settings edits to speedFx survive race teardown.
      applySettingsConfig(settings, params.has('mute'));
    } else {
      state?.showroom.dispose();
    }
    state = undefined;
    debug.urr = { renderer, addCash };
    renderer.setSize(innerWidth, innerHeight);
    syncPowerContext();
  }
  function preview(loadout: CarLoadout, shot?: Shot) {
    const key = JSON.stringify(loadout);
    if (!state) {
      const showroom = createShowroom(renderer, loadout, idle => {
        document.getElementById('shell')?.classList.toggle('idle', idle);
      });
      state = { kind: 'menu', showroom };
      showroom.setPowerMode(idlePower?.mode ?? 'active');
      if (!params.has('mute')) {
        ambience = menuSound();
        ambience.setSuspended((idlePower?.mode ?? 'active') === 'sleep');
      }
      debug.urr = { renderer, showroom, addCash };
    } else if (state.kind === 'menu' && shown !== key) state.showroom.setCar(loadout);
    if (shot && state.kind === 'menu') state.showroom.setShot(shot);
    if (shot) {
      const entering = shot === 'garage' || shot === 'picker';
      ambience?.workshop(entering);
      if (entering !== inWorkshop) {
        inWorkshop = entering;
        uiSfx?.play(entering ? 'bayEnter' : 'bayExit');
      }
    }
    shown = key;
    syncPowerContext();
  }
  function home(target: boolean | 'sp' | 'split' | 'garage' | 'online' = false) {
    closeActiveRelay();
    leave();
    preview(ctx.players[0].loadout);
    nav.push(mainMenu());
    if (target === true || target === 'sp') setup(ctx);
    else if (target === 'split' || target === 'online') {
      nav.push(mpMenu());
      nav.push(target === 'online' ? onlineRoomScreen() : splitSetup());
    } else if (target === 'garage') {
      nav.push(picker(ctx.players[0], () => nav.pop()));
    }
  }
  function pad() {
    const device = ctx.players[0].device;
    return typeof device === 'number' ? device : undefined;
  }
  function direct(config: RaceSetup): Game {
    leave();
    const game = new Game(renderer, new THREE.Scene(), config, pad(), undefined, undefined, undefined, modeUiHooks);
    attach(config, game);
    game.start();
    return game;
  }
  let launchSeq = 0;
  async function launchDirect(config: RaceSetup): Promise<void> {
    const seq = ++launchSeq;
    const decorator = getTrackDef(config.trackId).cityDecorator;
    if (decorator && !getLoadedCircuitArtPlugin(decorator)) {
      await loadCircuitArtPlugin(decorator).catch((err) => {
        console.warn(`Failed to preload circuit art plugin "${decorator}"`, err);
      });
    }
    if (!pageClosed && seq === launchSeq) direct(config);
  }
  function attach(config: RaceSetup, game: Game) {
    last = config;
    state = { kind: 'race', game };
    syncPowerContext();
    const telemetry = createRaceTelemetry(game.bus, game.world);
    debug.urr.addCash = addCash;
    debug.urr.newRace = (overrides?: Partial<RaceSetup>) => direct({
      ...config, ...overrides,
      entrants: (overrides?.entrants ?? config.entrants).map(e => ({ ...e })),
    });
    // Finish the current step and frame before suspending.
    game.bus.on('raceFinish', ({ results: order }) => queueMicrotask(() => {
      if (state?.kind !== 'race' || state.game !== game) return;
      if (game.netSession?.kind === 'host') {
        game.netSession.broadcastSnapshot(game.world);
      }
      const finishScreen = handleModeRaceFinish({
        config,
        game,
        order,
        telemetry: telemetry.snapshot(),
        garage,
      });
      suspend(game);
      game.drawStill(true);
      nav.replace(finishScreen);
    }));
  }

  async function start(config: RaceSetup, netSession?: OnlineSession) {
    if (pending) return;
    const controller = new AbortController();
    pending = controller;
    syncPowerContext();
    const { signal } = controller;
    const frame = async () => {
      await new Promise(resolve => requestAnimationFrame(resolve));
      signal.throwIfAborted();
    };
    try {
      if (netSession && state?.kind === 'menu' && !settings.reducedMotion && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const lobby = document.querySelector<HTMLElement>('#shell.mp-lobby article');
        if (lobby) lobby.inert = true;
        state.showroom.online.launch();
        await new Promise(resolve => window.setTimeout(resolve, 260));
        signal.throwIfAborted();
      }
      const loader = loading(getTrackDef(config.trackId), config);
      nav.replace(loader);
      uiSfx?.play('loadStart');
      // Allow layout and a paint before tearing down the outgoing scene.
      await frame();
      await frame();
      release();
      loader.setStage('Syncing route', 0.28);
      await frame();
      const stageLabels = {
        road: ['Syncing route', 0.36],
        environment: ['Establishing conditions', 0.64],
        grid: ['Confirming entrants', 0.86],
      } as const;
      const game = await Game.prepare(renderer, config, pad(), frame, stage => {
        const [label, progress] = stageLabels[stage];
        loader.setStage(label, progress);
        uiSfx?.play('loadStage', progress);
      }, netSession, modeUiHooks);
      attach(config, game);
      await frame();
      game.drawStill();
      if (netSession?.kind === 'host') {
        loader.setStage('Waiting for players...', 0.94);
        await netSession.waitForGuestsReady(signal);
      } else if (netSession?.kind === 'client') {
        loader.setStage('Waiting for host...', 0.94);
        await netSession.signalLoadedAndWait(signal);
      }
      signal.throwIfAborted();
      loader.setStage('Grid ready', 1);
      uiSfx?.play('loadReady');
      await frame();
      const poster = document.querySelector<HTMLElement>('#shell.poster article');
      if (poster) {
        const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (!reduced) poster.parentElement?.classList.add('reveal');
        await poster.animate(
          reduced ? [{ opacity: 1 }, { opacity: 0 }] : [
            { opacity: 1, offset: 0 }, { opacity: 1, offset: .5 }, { opacity: 0, offset: .53 }, { opacity: 0 },
          ],
          { duration: reduced ? 120 : 480, easing: 'linear', fill: 'forwards' },
        ).finished;
      }
      signal.throwIfAborted();
      nav.clear();
      game.start();
    } catch (error) {
      if (!signal.aborted) {
        console.error('Unable to load circuit', error);
        home();
      }
    } finally {
      if (pending === controller) pending = undefined;
      syncPowerContext();
    }
  }

  const devConsole = ctx.dev
    ? createDevConsole(createAppConsoleBridge({
      renderer,
      ctx,
      settings,
      garage,
      getGame: () => (state?.kind === 'race' ? state.game : undefined),
      getLastSetup: () => last,
      isInMenu: () => state?.kind === 'menu',
      launchDirect,
      home: () => home(),
      apply,
      syncFpsCounter,
      mixMenuAudio: () => { ambience?.mix(); uiSfx?.mix(); },
    }))
    : undefined;

  const kbdNav = createKbdNavTracker();
  const wake = () => {
    uiSfx?.wake();
    if (state?.kind === 'menu') { state.showroom.wake(); ambience?.wake(); }
  };
  const stop = menuInput(() => !!nav.top, (action, device) => {
    idlePower?.activity();
    wake();
    ctx.device = device;
    document.body.classList.toggle('using-pad', device !== 'keyboard');
    document.body.classList.toggle('kbd-nav', kbdNav.onNavInput());
    if (nav.top) {
      if (pending) return;
      if (action === 'start' && nav.top.onStart?.(ctx)) return;
      nav.top.onInput(action);
    } else pauseRace();
  }, (code, repeat) => {
    const handled = nav.top?.onSeatKey?.(code, repeat) ?? false;
    if (handled) {
      idlePower?.activity();
      wake();
      document.body.classList.toggle('kbd-nav', kbdNav.onNavInput());
    }
    return handled;
  }, () => { idlePower?.activity(); wake(); });
  stopMenu = stop;
  stop.setPowerMode(idlePower?.mode ?? 'active');
  // A hidden tab suspends rAF but not Web Audio or vibration: pause properly in offline mode.
  const hidden = () => {
    idlePower?.setHidden(document.hidden);
    syncEcoPill();
    if (document.hidden && !(state?.kind === 'race' && state.game.isOnline)) pauseRace();
    syncPowerContext();
    syncEcoPill();
  };
  const contextLost = () => pauseRace();
  document.addEventListener('visibilitychange', hidden);
  renderer.domElement.addEventListener('webglcontextlost', contextLost);
  const pointerMove = (e: PointerEvent) => {
    const moved = idlePower ? idlePower.pointerPosition(e.clientX, e.clientY, e.movementX ?? 0, e.movementY ?? 0) : true;
    if (moved) wake();
    document.body.classList.toggle('kbd-nav', kbdNav.onPointerMove(e.clientX, e.clientY, e.movementX, e.movementY));
  };
  const pointer = (e: PointerEvent) => {
    idlePower?.activity();
    wake();
    ctx.device = 'keyboard';
    document.body.classList.remove('using-pad');
    document.body.classList.toggle('kbd-nav', kbdNav.onPointerDown(e.clientX, e.clientY));
  };
  window.addEventListener('pointermove', pointerMove, true);
  window.addEventListener('pointerdown', pointer, true);
  window.addEventListener('pagehide', e => {
    if (e.persisted) return;
    pageClosed = true;
    devConsole?.dispose();
    pending?.abort();
    closeActiveRelay();
    stop();
    stopMenu = undefined;
    window.removeEventListener('keydown', onPowerKeyDown, true);
    window.removeEventListener('wheel', onPowerWheel);
    window.removeEventListener('blur', onPowerBlur);
    window.removeEventListener('focus', onPowerFocus);
    window.removeEventListener('pointermove', pointerMove, true);
    document.body.classList.remove('kbd-nav');
    window.removeEventListener('pointerdown', pointer, true);
    document.removeEventListener('visibilitychange', hidden);
    renderer.domElement.removeEventListener('webglcontextlost', contextLost);
    idlePower?.dispose();
    leave();
    syncFpsCounter(false);
    fpsEl?.remove();
    ecoPill?.remove();
    ecoPill = null;
    uiSfx?.dispose();
    nav.dispose();
  });
  apply();
  if (launchesRace(params)) {
    const setup = raceSetupFromSearch(location.search);
    const decorator = getTrackDef(setup.trackId).cityDecorator;
    if (decorator && !getLoadedCircuitArtPlugin(decorator)) {
      void loadCircuitArtPlugin(decorator)
        .catch(err => console.warn(`Failed to preload circuit art plugin "${decorator}"`, err))
        .then(() => {
          if (!pageClosed) direct(setup);
        });
    } else {
      direct(setup);
    }
  }
  else {
    preview(ctx.players[0].loadout);
    const inviteCode = roomCodeFromSearch(location.search);
    if (inviteCode) {
      nav.push(mainMenu());
      nav.push(mpMenu());
      nav.push(onlineRoomScreen('', inviteCode));
    } else {
      nav.push(title());
    }
  }
}

export function createKbdNavTracker(thresholdPx = 4) {
  let isKbdNav = false;
  let last: [number, number] | null = null;
  return {
    get isKbdNav() { return isKbdNav; },
    onNavInput() { isKbdNav = true; return isKbdNav; },
    onPointerDown(x: number, y: number) { last = [x, y]; isKbdNav = false; return isKbdNav; },
    onPointerMove(x: number, y: number, movementX = 0, movementY = 0) {
      if (!isKbdNav) last = [x, y];
      else if (last === null) {
        last = [x, y];
        if (Math.hypot(movementX, movementY) >= thresholdPx) isKbdNav = false;
      } else if (Math.hypot(x - last[0], y - last[1]) >= thresholdPx) {
        last = [x, y];
        isKbdNav = false;
      }
      return isKbdNav;
    },
  };
}
