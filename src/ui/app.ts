import * as THREE from 'three';
import { AUDIO } from '../audio/audioConfig';
import { CAMERA } from '../camera/cameraConfig';
import type { CarLoadout } from '../car/customization';
import { createShowroom, type Shot } from '../car/showroom';
import { Game } from '../game/Game';
import { raceSetupFromSearch, type RaceSetup } from '../game/raceSetup';
import { menuInput } from '../input/menu';
import { MODES } from '../meta/catalog';
import { calculateRacePayout, createRaceTelemetry } from '../meta/economy';
import { loadGarage, loadoutFor, saveGarage } from '../meta/garage';
import { loadSettings, saveSettings } from '../meta/settings';
import { setGfxPreset } from '../render/postfx';
import { RENDER } from '../render/renderConfig';
import { getTrackDef, TRACKS } from '../tracks/registry';
import { loading } from './circuit';
import { mainMenu, pause, results, title } from './screens';
import { setup } from './setup';
import { ScreenStack, type Context } from './stack';

type Showroom = ReturnType<typeof createShowroom>;
type State = { kind: 'menu'; showroom: Showroom } | { kind: 'race'; game: Game };

export function runApp(renderer: THREE.WebGLRenderer, params: URLSearchParams, overrideGfx: boolean) {
  const debug = window as unknown as { urr: Record<string, unknown> };
  const settings = loadSettings(RENDER.gfxPreset);
  const garage = loadGarage();
  if (overrideGfx) settings.gfx = RENDER.gfxPreset;
  let state: State | undefined;
  let last: RaceSetup;
  let shown = '';
  let pending: AbortController | undefined;
  const nav: ScreenStack = new ScreenStack(() => ctx);
  const freeAll = params.has('dev') || params.has('unlockAll');
  const ctx: Context = {
    nav, settings, garage, device: 'keyboard', dev: params.has('dev'), freeAll, mode: MODES[0], options: {},
    trackId: TRACKS.find(t => t.selectable)!.id,
    players: [{ index: 0, device: 'keyboard', loadout: loadoutFor(garage, garage.activeCarId) }],
    preview, start, home,
    saveGarage() { saveGarage(garage); },
    applySettings() { apply(); saveSettings(settings); },
    retry() { start(last); },
    resume() {
      if (state?.kind !== 'race') return;
      nav.clear();
      state.game.start();
    },
  };
  const addCash = (amount: number) => {
    garage.cash = Math.max(0, garage.cash + Math.round(amount));
    saveGarage(garage);
    return garage.cash;
  };
  function apply() {
    if (RENDER.gfxPreset !== settings.gfx) setGfxPreset(settings.gfx);
    CAMERA.distance = settings.distance;
    AUDIO.master = settings.master * settings.sfx / 10000;
  }
  function leave() {
    nav.clear();
    release();
  }
  function release() {
    if (state?.kind === 'race') state.game.dispose();
    else state?.showroom.dispose();
    state = undefined;
    debug.urr = { renderer, addCash };
    renderer.setSize(innerWidth, innerHeight);
  }
  function preview(loadout: CarLoadout, shot?: Shot) {
    const key = JSON.stringify(loadout);
    if (!state) {
      const showroom = createShowroom(renderer, loadout, idle => {
        document.getElementById('shell')?.classList.toggle('idle', idle);
      });
      state = { kind: 'menu', showroom };
      debug.urr = { renderer, showroom, addCash };
    } else if (state.kind === 'menu' && shown !== key) state.showroom.setCar(loadout);
    if (shot && state.kind === 'menu') state.showroom.setShot(shot);
    shown = key;
  }
  function home(toSetup = false) {
    leave();
    preview(ctx.players[0].loadout);
    nav.push(mainMenu());
    if (toSetup) setup(ctx);
  }
  function pad() {
    const device = ctx.players[0].device;
    return typeof device === 'number' ? device : undefined;
  }
  function direct(config: RaceSetup): Game {
    leave();
    const game = new Game(renderer, new THREE.Scene(), config, pad());
    attach(config, game);
    game.start();
    return game;
  }
  function attach(config: RaceSetup, game: Game) {
    last = config;
    state = { kind: 'race', game };
    const telemetry = createRaceTelemetry(game.bus, game.world);
    debug.urr.addCash = addCash;
    debug.urr.newRace = (overrides?: Partial<RaceSetup>) => direct({
      ...config, ...overrides,
      traffic: { ...config.traffic, ...overrides?.traffic },
      entrants: (overrides?.entrants ?? config.entrants).map(e => ({ ...e })),
    });
    // Finish the current step and frame before suspending.
    game.bus.on('raceFinish', ({ results: order }) => queueMicrotask(() => {
      if (state?.kind !== 'race' || state.game !== game) return;
      const payout = calculateRacePayout(config, order, game.world.player, telemetry.snapshot());
      garage.cash += payout.total;
      garage.totalEarned += payout.total;
      garage.racesFinished += 1;
      saveGarage(garage);
      game.pause();
      game.drawStill(true);
      nav.replace(results(game.world, order, getTrackDef(config.trackId).name, payout, garage.cash));
    }));
  }

  async function start(config: RaceSetup) {
    if (pending) return;
    pending = new AbortController();
    const { signal } = pending;
    const frame = async () => {
      await new Promise(resolve => requestAnimationFrame(resolve));
      signal.throwIfAborted();
    };
    try {
      nav.replace(loading(getTrackDef(config.trackId), config));
      // Allow layout and a paint before tearing down the outgoing scene.
      await frame();
      await frame();
      release();
      await frame();
      const game = await Game.prepare(renderer, config, pad(), frame);
      attach(config, game);
      await frame();
      game.drawStill();
      await frame();
      const poster = document.querySelector<HTMLElement>('#shell.poster article')!;
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        await poster.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(110%)' }],
          { duration: 170, easing: 'ease-out', fill: 'forwards' }).finished;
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
      pending = undefined;
    }
  }

  const wake = () => { if (state?.kind === 'menu') state.showroom.wake(); };
  const stop = menuInput(() => !!nav.top, (action, device) => {
    wake();
    ctx.device = device;
    document.body.classList.toggle('using-pad', device !== 'keyboard');
    if (nav.top) {
      if (action === 'start' && document.getElementById('shell')?.classList.contains('pause')) ctx.resume();
      else nav.top.onInput(action);
    } else if (state?.kind === 'race') {
      state.game.pause();
      nav.push(pause());
    }
  });
  const pointer = () => { wake(); ctx.device = 'keyboard'; document.body.classList.remove('using-pad'); };
  window.addEventListener('pointermove', wake);
  window.addEventListener('pointerdown', pointer);
  window.addEventListener('pagehide', e => {
    if (e.persisted) return;
    pending?.abort();
    stop();
    window.removeEventListener('pointermove', wake);
    window.removeEventListener('pointerdown', pointer);
    leave();
    nav.dispose();
  });
  apply();
  const flags = ['track', 'car', 'paint', 'laps', 'seed', 'autopilot', 'traffic', 'difficulty'];
  if (!params.has('menu') && flags.some(f => params.has(f))) direct(raceSetupFromSearch(location.search));
  else {
    preview(ctx.players[0].loadout);
    nav.push(title());
  }
}
