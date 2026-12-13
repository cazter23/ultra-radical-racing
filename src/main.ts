import { createShowroom } from './car/showroom';
import * as THREE from 'three';
import { AUDIO } from './audio/audioConfig';
import { runApp } from './ui/app';
import { initPhysics } from './physics/rapier';
import { gfxPixelRatio, resolveGfxPreset } from './render/gpuClass';
import { RENDER } from './render/renderConfig';

const params = new URLSearchParams(location.search);
if (params.has('mute')) AUDIO.muted = true;

/** Replaces the loading logo (or a fresh overlay) with a readable message and a reload button. */
function notice(title: string, detail: string) {
  let box = document.getElementById('loading');
  if (!box) {
    box = document.createElement('div');
    box.id = 'loading';
    document.body.append(box);
  }
  box.className = 'error';
  box.setAttribute('role', 'alert');
  const panel = document.createElement('section');
  const logo = document.createElement('span');
  logo.className = 'emblem';
  logo.textContent = 'URR';
  const heading = document.createElement('h1');
  heading.textContent = title;
  const text = document.createElement('p');
  text.textContent = detail;
  const reload = document.createElement('button');
  reload.textContent = 'Reload';
  reload.onclick = () => location.reload();
  panel.append(logo, heading, text, reload);
  box.replaceChildren(panel);
  reload.focus();
}

let stage: 'graphics' | 'physics' | 'game' = 'graphics';
try {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.domElement.addEventListener('webglcontextlost', event => {
    event.preventDefault(); // lets the browser restore the context; the app pauses any race
    notice('Graphics paused', 'The graphics device was reset. Reload to keep racing.');
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    const box = document.getElementById('loading');
    if (box?.classList.contains('error')) box.remove();
  });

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

  if (params.has('showroom') && !params.has('menu')) {
    const showroom = createShowroom(renderer, location.search);
    (window as unknown as { urr: unknown }).urr = { renderer, showroom };
    window.addEventListener('pagehide', () => showroom.dispose(), { once: true });
  } else {
    stage = 'physics';
    await initPhysics();
    stage = 'game';
    runApp(renderer, params, gfx.source === 'url');
  }
  document.getElementById('loading')?.remove();
} catch (error) {
  console.error(`Unable to start (${stage})`, error);
  if (stage === 'graphics') {
    notice('Graphics unavailable', 'This browser could not start WebGL. Turn on hardware acceleration or try another browser, then reload.');
  } else if (stage === 'physics') {
    notice('Physics failed to load', 'The physics engine (WebAssembly) could not start. Check your connection or browser settings, then reload.');
  } else {
    notice('Something went wrong', 'The game could not start. Reload to try again.');
  }
}
