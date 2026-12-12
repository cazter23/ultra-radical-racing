import { createShowroom } from './car/showroom';
import * as THREE from 'three';
import { AUDIO } from './audio/audioConfig';
import { runApp } from './ui/app';
import { initPhysics } from './physics/rapier';
import { gfxPixelRatio, resolveGfxPreset } from './render/gpuClass';
import { RENDER } from './render/renderConfig';

const params = new URLSearchParams(location.search);
if (params.has('mute')) AUDIO.muted = true;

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

if (params.has('showroom') && !params.has('menu')) {
  const showroom = createShowroom(renderer, location.search);
  (window as unknown as { urr: unknown }).urr = { renderer, showroom };
  window.addEventListener('pagehide', () => showroom.dispose(), { once: true });
} else {
  await initPhysics();
  runApp(renderer, params, gfx.source === 'url');
}
document.getElementById('loading')?.remove();
