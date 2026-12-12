import { createShowroom } from './car/showroom';
import * as THREE from 'three';
import { AUDIO } from './audio/audioConfig';
import { Game } from './game/Game';
import { raceSetupFromSearch, type RaceSetup } from './game/raceSetup';
import { initPhysics } from './physics/rapier';
import { gfxPixelRatio, resolveGfxPreset } from './render/gpuClass';
import { RENDER } from './render/renderConfig';

const params = new URLSearchParams(location.search);
if (params.has('mute')) AUDIO.muted = true; // start silent (agents test with this); M still toggles

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });

// Graphics preset: ?gfx=low|high, else Low on integrated/software GPUs (gpuClass.ts), else High.
const gl = renderer.getContext();
const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
const gpuName = String(gl.getParameter(debugInfo ? debugInfo.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
const gfx = resolveGfxPreset(location.search, gpuName || null);
RENDER.gfxPreset = gfx.preset;
console.info(`[gfx] renderer "${gpuName}" (${gfx.gpuClass ?? 'unknown'}) -> preset ${gfx.preset} (${gfx.source})`);

renderer.setPixelRatio(gfxPixelRatio(RENDER.gfxPreset, window.devicePixelRatio, window.innerWidth, window.innerHeight));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = RENDER.exposure;
document.body.appendChild(renderer.domElement);

if (!params.has('showroom')) await initPhysics(); // Preview needs no Rapier world.

let currentSetup: RaceSetup = raceSetupFromSearch(location.search);
let currentGame: Game | null = null;

function startRace(setup: RaceSetup): Game {
  currentGame?.dispose();
  currentSetup = setup;
  const game = new Game(renderer, new THREE.Scene(), setup);
  currentGame = game;

  // Dev hook: dispose the current race and start a new one without reloading the page.
  const urr = (window as unknown as { urr: Record<string, unknown> }).urr;
  urr.newRace = (overrides?: Partial<RaceSetup>) => {
    const next: RaceSetup = overrides
      ? {
          ...currentSetup,
          ...overrides,
          traffic: overrides.traffic ? { ...currentSetup.traffic, ...overrides.traffic } : { ...currentSetup.traffic },
          entrants: overrides.entrants
            ? overrides.entrants.map((e) => ({ ...e }))
            : currentSetup.entrants.map((e) => ({ ...e })),
        }
      : {
          ...currentSetup,
          traffic: { ...currentSetup.traffic },
          entrants: currentSetup.entrants.map((e) => ({ ...e })),
        };
    return startRace(next);
  };

  game.start();
  return game;
}

if (params.has('showroom')) {
  const showroom = createShowroom(renderer, location.search);
  (window as unknown as { urr: unknown }).urr = { renderer, showroom };
  window.addEventListener('pagehide', () => showroom.dispose(), { once: true });
} else {
  startRace(currentSetup);
}
