import * as THREE from 'three';
import { AUDIO } from '../audio/audioConfig';
import { CAMERA } from '../camera/cameraConfig';
import { DEFAULT_CAR } from '../car/cars';
import { CUSTOM_SLOTS, type CarLoadout } from '../car/customization';
import { createShowroom, type Shot } from '../car/showroom';
import { Game } from '../game/Game';
import { raceSetupFromSearch, type RaceSetup } from '../game/raceSetup';
import { menuInput } from '../input/menu';
import { MODES } from '../meta/catalog';
import { loadSettings, saveSettings } from '../meta/settings';
import { setGfxPreset } from '../render/postfx';
import { RENDER } from '../render/renderConfig';
import { getTrackDef, TRACKS } from '../tracks/registry';
import { mainMenu, pause, results, title } from './screens';
import { setup } from './setup';
import { ScreenStack, type Context } from './stack';

type Showroom = ReturnType<typeof createShowroom>;
type State = { kind: 'menu'; showroom: Showroom } | { kind: 'race'; game: Game };

export function runApp(renderer: THREE.WebGLRenderer, params: URLSearchParams, overrideGfx: boolean) {
  const debug = window as unknown as { urr: Record<string, unknown> };
  const settings = loadSettings(RENDER.gfxPreset);
  if (overrideGfx) settings.gfx = RENDER.gfxPreset;
  let state: State | undefined;
  let last: RaceSetup;
  let shown = '';
  const nav: ScreenStack = new ScreenStack(() => ctx);
  const ctx: Context = {
    nav, settings, device: 'keyboard', dev: params.has('dev'), mode: MODES[0], options: {},
    trackId: TRACKS.find(t => t.selectable)!.id,
    players: [{ index: 0, device: 'keyboard', loadout: {
      carId: DEFAULT_CAR.id, slots: { paint: CUSTOM_SLOTS.paint.default },
    } }],
    preview, start, home,
    applySettings() { apply(); saveSettings(settings); },
    retry() { start(last); },
    resume() {
      if (state?.kind !== 'race') return;
      nav.clear();
      state.game.start();
    },
  };
  function apply() {
    if (RENDER.gfxPreset !== settings.gfx) setGfxPreset(settings.gfx);
    CAMERA.distance = settings.distance;
    AUDIO.master = settings.master * settings.sfx / 10000;
  }
  function leave() {
    nav.clear();
    if (state?.kind === 'race') state.game.dispose();
    else state?.showroom.dispose();
    state = undefined;
    debug.urr = { renderer };
    renderer.setSize(innerWidth, innerHeight);
  }
  function preview(loadout: CarLoadout, shot?: Shot) {
    const key = JSON.stringify(loadout);
    if (!state) {
      const showroom = createShowroom(renderer, loadout);
      state = { kind: 'menu', showroom };
      debug.urr = { renderer, showroom };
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
  function start(config: RaceSetup): Game {
    leave();
    last = config;
    const device = ctx.players[0].device;
    const game = new Game(renderer, new THREE.Scene(), config, typeof device === 'number' ? device : undefined);
    state = { kind: 'race', game };
    debug.urr.newRace = (overrides?: Partial<RaceSetup>) => start({
      ...config, ...overrides,
      traffic: { ...config.traffic, ...overrides?.traffic },
      entrants: (overrides?.entrants ?? config.entrants).map(e => ({ ...e })),
    });
    // Finish the current step and frame before suspending.
    game.bus.on('raceFinish', ({ results: order }) => queueMicrotask(() => {
      if (state?.kind !== 'race' || state.game !== game) return;
      game.pause();
      nav.replace(results(game.world, order, getTrackDef(config.trackId).name));
    }));
    game.start();
    return game;
  }

  const stop = menuInput(() => !!nav.top, (action, device) => {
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
  const pointer = () => { ctx.device = 'keyboard'; document.body.classList.remove('using-pad'); };
  window.addEventListener('pointerdown', pointer);
  window.addEventListener('pagehide', e => {
    if (e.persisted) return;
    stop();
    window.removeEventListener('pointerdown', pointer);
    leave();
    nav.dispose();
  });
  apply();
  const flags = ['track', 'car', 'paint', 'laps', 'seed', 'autopilot', 'traffic', 'difficulty'];
  if (!params.has('menu') && flags.some(f => params.has(f))) start(raceSetupFromSearch(location.search));
  else {
    preview(ctx.players[0].loadout);
    nav.push(title());
  }
}
