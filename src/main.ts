import * as THREE from 'three';
import { Game } from './game/Game';
import { RENDER } from './render/renderConfig';

const autopilot = new URLSearchParams(location.search).has('autopilot');

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = RENDER.exposure;
document.body.appendChild(renderer.domElement);

new Game(renderer, new THREE.Scene(), autopilot).start();
