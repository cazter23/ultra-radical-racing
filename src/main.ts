import { getCar } from './car/cars';
import * as THREE from 'three';
import { AUDIO } from './audio/audioConfig';
import { Game } from './game/Game';
import { RACE } from './game/raceConfig';
import { initPhysics } from './physics/rapier';
import { RENDER } from './render/renderConfig';
import { TRAFFIC } from './traffic/trafficConfig';

const params = new URLSearchParams(location.search);
const autopilot = params.has('autopilot');
const trackParam = params.get('track');
const track = trackParam === 'elevation' ? 'elevation' : trackParam === 'test' ? 'test' : 'legacy';
if (params.has('mute')) AUDIO.muted = true; // start silent (agents test with this); M still toggles
const lapsParam = Number(params.get('laps'));
if (Number.isInteger(lapsParam) && lapsParam >= 1) RACE.laps = lapsParam;
if (params.has('traffic')) TRAFFIC.enabled = true; // off by default until T3 rival avoidance ships

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = RENDER.exposure;
document.body.appendChild(renderer.domElement);

await initPhysics(); // Rapier WASM: compile before the Game builds its physics world
new Game(renderer, new THREE.Scene(), autopilot, track, getCar(params.get('car'))).start();
