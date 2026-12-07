// Browser-side game: builds the world, owns the event bus and the two ordered system lists, and
// runs the loop. Not Node-safe (Three.js scene, DOM, requestAnimationFrame); tests use
// `stepSystems.ts` and `world.ts` instead.
import { DEFAULT_CAR, type CarDef } from '../car/cars';
import * as THREE from 'three';
import { AIDriver } from '../ai/AIDriver';
import { Car } from '../car/Car';
import { CAR_COLORS } from '../car/carConfig';
import { AI } from '../ai/aiConfig';
import { createDevTools } from '../debug/devTools';
import { Keyboard } from '../input/Keyboard';
import { PlayerInput } from '../input/PlayerInput';
import { buildEnvironment } from '../render/environment';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { createPostFx } from '../render/postfx';
import { Track } from '../track/Track';
import { FlatRoute } from '../track/FlatRoute';
import { TEST_TRACK } from '../track/testTrackDef';
import type { DrivingRoute } from '../track/DrivingRoute';
import { NetworkRoute } from '../track/NetworkRoute';
import { ELEVATION_TRACK } from '../track/elevationTrackDef';
import { buildNetworkMesh } from '../track/networkMesh';
import { buildTrackMesh } from '../track/trackMesh';
import { EventBus, type GameEvents } from './events';
import { FX } from './fx';
import { gridSlot } from './grid';
import { restartRace } from './restart';
import { createStepSystems, stepWorld } from './stepSystems';
import type { System } from './system';
import { audioSystem } from './systems/audio';
import { bloomKickSystem } from './systems/bloomKick';
import { cameraSystem } from './systems/camera';
import { hudSystem } from './systems/hud';
import { raceHudSystem } from './systems/raceHud';
import { renderSystem } from './systems/render';
import { rumbleSystem } from './systems/rumble';
import { speedLinesSystem } from './systems/speedLines';
import { trafficVisualsSystem } from './systems/trafficVisuals';
import { visualsSystem } from './systems/visuals';
import { createWorld, type World } from './world';
import { TRAFFIC } from '../traffic/trafficConfig';
import { attachTraffic } from '../traffic/TrafficRuntime';
import { TrafficVisuals } from '../traffic/trafficVisuals';

const STEP = 1 / 120;

export class Game {
  readonly world: World<Car>;
  readonly bus = new EventBus<GameEvents>();
  /** Run at 120 Hz, in this order: drive → physics (Rapier) → nitro + near-miss → detect events → gears → race. */
  readonly stepSystems: System[];
  /** Run once per rendered frame, in this order: visuals → camera → speed lines → bloom kick → audio → rumble → HUD → race HUD → render. */
  readonly frameSystems: System[];

  private acc = 0;
  private readonly input: PlayerInput;
  private last = 0;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, autopilot: boolean, trackName: 'legacy' | 'test' | 'elevation' = 'legacy', playerCar: CarDef = DEFAULT_CAR) {
    const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 7000);

    const track: DrivingRoute = trackName === 'elevation' ? new NetworkRoute(ELEVATION_TRACK)
      : trackName === 'test' ? new FlatRoute(TEST_TRACK) : new Track();
    scene.add(track instanceof NetworkRoute ? buildNetworkMesh(track) : buildTrackMesh(track));
    buildEnvironment(scene, track);
    const fx = createPostFx(renderer, scene, camera);

    // --- Physics + cars ------------------------------------------------------
    // Rapier's WASM is already compiled: main.ts awaits initPhysics() first.
    const physics = new PhysicsWorld(track);
    const total = AI.count + 1;
    const cars: Car[] = [];
    for (let k = 0; k < total; k++) {
      const slot = gridSlot(k, total, track.startS);
      const color = slot.isPlayer ? CAR_COLORS[0] : CAR_COLORS[(k % (CAR_COLORS.length - 1)) + 1];
      const aiDriven = !slot.isPlayer || autopilot;
      const driver = aiDriven ? new AIDriver(track, slot.aiLane, slot.skill) : null;
      const car = new Car(track, physics, color, slot.isPlayer ? 'player' : 'rival', driver, slot.isPlayer ? playerCar : DEFAULT_CAR);
      car.phys.placeAt(track.wrapS(slot.s), slot.lane);
      scene.add(car.vis.root);
      cars.push(car);
    }
    const world = createWorld(track, cars);
    this.world = world;
    const traffic = TRAFFIC.enabled ? attachTraffic(world) : null;
    const trafficVis = traffic ? new TrafficVisuals(traffic, scene) : null;

    // --- Input / tools ------------------------------------------------------
    const kb = new Keyboard();
    const hint = document.getElementById('hint');
    const baseHint = hint?.innerHTML ?? '';
    const padHint = '<br />Pad: L-stick steer · RT/LT gas/brake · A nitro · B/RB drift · View reset · Start restart · Y FX';
    const input = (this.input = new PlayerInput(kb, (connected) => {
      if (hint) hint.innerHTML = connected ? baseHint + padHint : baseHint;
    }));
    const dev = createDevTools(kb, renderer, scene, fx.bloom, world.player.phys.stats);

    // --- Systems ------------------------------------------------------------
    this.stepSystems = createStepSystems(world, this.bus, () => input.read());
    const cam = cameraSystem(world, this.bus, camera);
    this.frameSystems = [
      visualsSystem(world),
      ...(trafficVis ? [trafficVisualsSystem(trafficVis)] : []),
      cam.system,
      speedLinesSystem(world, scene, camera),
      bloomKickSystem(world, fx.bloom),
      audioSystem(world, this.bus, kb),
      rumbleSystem(world, this.bus, () => input.getActuator()),
      hudSystem(world, dev, autopilot),
      raceHudSystem(world, this.bus),
      renderSystem(fx),
    ];

    kb.onPress('KeyF', () => {
      FX.enabled = !FX.enabled; // A/B every phase 1 effect
    });
    kb.onPress('KeyR', () => {
      world.player.phys.placeAt(world.player.phys.s, 0);
      world.player.syncVisual(1, 0, 0);
      cam.chase.snap(world.player);
    });
    const handleRestart = () => {
      if (document.activeElement?.tagName === 'INPUT') return;
      restartRace(world, { reroll: true });
      this.acc = 0;
      for (const car of world.cars) {
        car.resetVisual();
        car.syncVisual(1, 0, 0);
      }
      trafficVis?.sync(1);
      cam.chase.snap(world.player);
    };
    kb.onPress('Enter', handleRestart);
    kb.onPress('NumpadEnter', handleRestart);
    for (const car of world.cars) car.syncVisual(1, 0, 0);
    trafficVis?.sync(1);
    cam.chase.snap(world.player);

    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      renderer.setSize(w, h);
      fx.resize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    });

    // Expose a handle for debugging in the console.
    (window as unknown as { urr: unknown }).urr = {
      cars,
      track,
      player: world.player,
      traffic: world.traffic,
      scene,
      camera,
      physics,
      renderer,
      game: this,
    };
  }

  start() {
    this.last = performance.now();
    requestAnimationFrame(this.frame);
  }

  private frame = (now: number) => {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.acc += dt;
    this.input.pollActions(); // pad restart/reset/FX between steps, like a key press

    while (this.acc >= STEP) {
      stepWorld(this.world, this.stepSystems, STEP);
      this.acc -= STEP;
    }

    const alpha = this.acc / STEP;
    for (const s of this.frameSystems) s.frame?.(dt, alpha, now / 1000);
    requestAnimationFrame(this.frame);
  };
}
