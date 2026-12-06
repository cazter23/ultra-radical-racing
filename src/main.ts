import * as THREE from 'three';
import { AIDriver } from './ai/AIDriver';
import { ChaseCamera } from './camera/ChaseCamera';
import { Car } from './car/Car';
import { collideCars } from './car/CarPhysics';
import { AI, CAR_COLORS, RENDER, TRACK } from './config';
import { createDevTools } from './debug/devTools';
import { Keyboard } from './input/Keyboard';
import { buildEnvironment } from './render/environment';
import { createPostFx } from './render/postfx';
import { Track } from './track/Track';
import { buildTrackMesh } from './track/trackMesh';

const params = new URLSearchParams(location.search);
const autopilot = params.has('autopilot');

// --- Renderer / scene ------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = RENDER.exposure;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 7000);

const track = new Track();
scene.add(buildTrackMesh(track));
buildEnvironment(scene, track);

const fx = createPostFx(renderer, scene, camera);

// --- Cars ------------------------------------------------------------------
// 2-wide staggered grid behind the start line; the player starts at the back.
const total = AI.count + 1;
const cars: Car[] = [];
const drivers: (AIDriver | null)[] = [];
for (let k = 0; k < total; k++) {
  const isPlayer = k === total - 1;
  const row = Math.floor(k / 2);
  const col = k % 2;
  const s = TRACK.startS - 14 - row * 12 - col * 6;
  const lane = col ? 4.5 : -4.5;
  const car = new Car(track, isPlayer ? CAR_COLORS[0] : CAR_COLORS[(k % (CAR_COLORS.length - 1)) + 1], isPlayer);
  car.phys.placeAt(track.wrapS(s), lane);
  scene.add(car.vis.root);
  cars.push(car);
  if (isPlayer) {
    drivers.push(autopilot ? new AIDriver(track, lane, 1) : null);
  } else {
    const skill = 0.88 + (k / AI.count) * 0.1;
    car.phys.maxSpeedMul = 1;
    drivers.push(new AIDriver(track, lane * 0.8, skill));
  }
}
const player = cars[cars.length - 1];
const physList = cars.map((c) => c.phys);

// --- Camera / input / tools --------------------------------------------------
const chase = new ChaseCamera(camera);
const kb = new Keyboard();
const dev = createDevTools(kb, renderer, scene, fx.bloom);
kb.onPress('KeyR', () => {
  player.phys.placeAt(player.phys.s, 0);
  chase.snap(player);
});
player.syncVisual(1, 0, 0);
chase.snap(player);

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  fx.resize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
});

// Expose a handle for debugging in the console.
(window as unknown as { urr: unknown }).urr = { cars, track, player, scene };

// --- Loop --------------------------------------------------------------------
const STEP = 1 / 120;
let acc = 0;
let simTime = 0;
let last = performance.now();

function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc += dt;

  const playerInput = kb.read();
  while (acc >= STEP) {
    for (let i = 0; i < cars.length; i++) {
      const d = drivers[i];
      const input = d ? d.drive(cars[i].phys, physList, simTime, STEP) : playerInput;
      if (d && cars[i] === player) {
        input.nitro = playerInput.nitro; // autopilot still lets you test nitro
      }
      cars[i].phys.step(input, STEP);
    }
    collideCars(physList, STEP);
    if (player.phys.wallImpact > 3) chase.addShake(Math.min(1, player.phys.wallImpact / 25));
    simTime += STEP;
    acc -= STEP;
  }

  const alpha = acc / STEP;
  for (const c of cars) c.syncVisual(alpha, dt, now / 1000);
  chase.update(player, dt);
  fx.bloom.strength = RENDER.bloomStrength + RENDER.bloomNitroAdd * player.boostVis;
  dev.update(player, dt, autopilot);
  fx.composer.render(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
