import { crowdSystem } from '../render/meetPeople';
// Browser-side game: builds the world from a RaceSetup, owns the event bus and the two ordered
// system lists, runs the loop, and cleanly disposes every race-lifetime resource on `dispose()`.
// Not Node-safe (Three.js scene, DOM, requestAnimationFrame); tests use `stepSystems.ts`,
// `raceSetup.ts` and `world.ts` instead.
import { getCar } from '../car/cars';
import * as THREE from 'three';
import { AIDriver } from '../ai/AIDriver';
import { Car } from '../car/Car';
import { gridGraphics } from '../car/crews';
import { resolveLoadout } from '../car/customization';
import { clearCarMaterials } from '../car/carMesh';
import { createDevTools } from '../debug/devTools';
import { routeOverlaySystem } from '../debug/routeOverlay';
import { Keyboard, type PressSource } from '../input/Keyboard';
import { PlayerInput } from '../input/PlayerInput';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { cityMotionSystem } from '../render/cityMotion';
import { cityMotionState, cityCrowdState, disposeCityBuild } from '../render/city';
import { buildEnvironment, disposeEnvironment } from '../render/environment';
import { LOOK_PRESETS } from '../render/lookPresets';
import { createPostFx } from '../render/postfx';
import { RENDER } from '../render/renderConfig';
import type { DrivingRoute } from '../track/DrivingRoute';
import { NetworkRoute } from '../track/NetworkRoute';
import { buildNetworkMesh } from '../track/networkMesh';
import { buildTrackMesh } from '../track/trackMesh';
import { getTrackDef } from '../tracks/registry';
import { attachTraffic } from '../traffic/TrafficRuntime';
import { TrafficVisuals } from '../traffic/trafficVisuals';
import { EventBus, type GameEvents } from './events';
import { FX } from './fx';
import { gridSlot } from './grid';
import { RACE } from './raceConfig';
import {
  entrantPaint,
  defaultRaceSetup,
  deriveDriverSeed,
  trafficOptionsFromSetup,
  type RaceSetup,
} from './raceSetup';
import { resetLateral } from './resetSpot';
import { restartRace } from './restart';
import { createStepSystems, stepWorld } from './stepSystems';
import type { System } from './system';
import { audioSystem } from './systems/audio';
import { bloomKickSystem } from './systems/bloomKick';
import { cameraSystem } from './systems/camera';
import { drivingFxSystem } from './systems/drivingFx';
import { hudSystem } from './systems/hud';
import { nitroFxSystem } from './systems/nitroFx';
import { windFxSystem } from './systems/windFx';
import { raceHudSystem } from './systems/raceHud';
import { renderSystem } from './systems/render';
import { rumbleSystem } from './systems/rumble';
import { screenFxSystem } from './systems/screenFx';
import { speedLinesSystem } from './systems/speedLines';
import { trafficVisualsSystem } from './systems/trafficVisuals';
import { visualsSystem } from './systems/visuals';
import { createWorld, type World } from './world';

const STEP = 1 / 120;

/**
 * Disposes all race-lifetime GPU resources left in `scene` after the city has removed itself
 * (`disposeCityBuild()`). Textures tagged `userData.appLifetime` (e.g. carMesh's glowTex/shadowTex)
 * are kept.
 */
export function disposeScene(scene: THREE.Scene | THREE.Group) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const instancedMeshes: THREE.InstancedMesh[] = [];


  const collectMaterial = (mat: THREE.Material) => {
    if (materials.has(mat)) return;
    materials.add(mat);
    for (const val of Object.values(mat)) {
      if (val instanceof THREE.Texture && !val.userData?.appLifetime) {
        textures.add(val);
      }
    }
    if (mat instanceof THREE.ShaderMaterial && mat.uniforms) {
      for (const u of Object.values(mat.uniforms)) {
        if (u?.value instanceof THREE.Texture && !u.value.userData?.appLifetime) {
          textures.add(u.value);
        }
      }
    }
  };

  scene.traverse((obj) => {
    if (obj instanceof THREE.InstancedMesh) instancedMeshes.push(obj);
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
      geometries.add(obj.geometry);
    }
    if ('material' in obj) {
      const m = (obj as THREE.Mesh).material;
      if (Array.isArray(m)) {
        for (const item of m) collectMaterial(item);
      } else if (m) {
        collectMaterial(m);
      }
    }
  });

  if (scene instanceof THREE.Scene && scene.environment instanceof THREE.Texture && !scene.environment.userData?.appLifetime) {
    textures.add(scene.environment);
  }
  if (scene instanceof THREE.Scene && scene.background instanceof THREE.Texture && !scene.background.userData?.appLifetime) {
    textures.add(scene.background);
  }

  for (const im of instancedMeshes) im.dispose();
  for (const g of geometries) if (!g.userData.appLifetime) g.dispose();
  for (const t of textures) t.dispose();
  for (const m of materials) m.dispose();

  if (scene instanceof THREE.Scene) {
    scene.environment = null;
    scene.background = null;
    scene.fog = null;
  }
  scene.clear();
}

function buildRoad(scene: THREE.Scene, id: string) {
  const track = getTrackDef(id).build();
  scene.add(track instanceof NetworkRoute ? buildNetworkMesh(track) : buildTrackMesh(track));
  return track;
}

export class Game {
  readonly setup: RaceSetup;
  readonly world: World<Car>;
  readonly bus = new EventBus<GameEvents>();
  /** Run at 120 Hz, in this order: traffic → drive → physics (Rapier) → nitro + near-miss → detect events → gears → race. */
  readonly stepSystems: System[];
  /** Run once per rendered frame, in this order: visuals → traffic visuals → camera → nitro FX → wind FX → driving FX → speed lines → screen FX (blur, haze) → bloom kick → audio → rumble → HUD → race HUD → render. */
  readonly frameSystems: System[];

  private readonly sound?: ReturnType<typeof audioSystem>;
  private acc = 0;
  private readonly input: PlayerInput;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly draw: System;
  private readonly fx: ReturnType<typeof createPostFx>;
  private readonly dev: ReturnType<typeof createDevTools>;
  private readonly onResize: () => void;
  private readonly hint: HTMLElement | null;
  private readonly baseHint: string;
  private last = 0;
  private rafId: number | null = null;
  private disposed = false;

  /** Yield between road, city, grid and first draw. Dev tools still construct synchronously. */
  static async prepare(renderer: THREE.WebGLRenderer, setup: RaceSetup, pad: number | undefined, yieldFrame: () => Promise<void>) {
    const scene = new THREE.Scene();
    try {
      const look = setup.look ?? 'daylight';
      RENDER.lookPreset = look;
      Object.assign(RENDER, LOOK_PRESETS[look]);
      const track = buildRoad(scene, setup.trackId);
      await yieldFrame();
      buildEnvironment(scene, track);
      await yieldFrame();
      return new Game(renderer, scene, setup, pad, track);
    } catch (error) {
      disposeEnvironment();
      disposeCityBuild();
      disposeScene(scene);
      throw error;
    }
  }

  /** The constructor has snapped the visuals and camera. Leave the clock and inputs untouched. */
  drawStill(finish = false) {
    if (finish) {
      // Frame the finish from the car's rear quarter, leaving the right side for standings.
      const car = this.world.player.vis.root;
      const camera = this.camera;
      camera.fov = 43;
      const side = this.world.player.phys.proj.lateral > 0 ? 1 : -1;
      camera.position.copy(car.localToWorld(new THREE.Vector3(side * 4.1, 2.15, -6.55)));
      camera.lookAt(car.localToWorld(new THREE.Vector3(0, 1.6, 0)));
      camera.setViewOffset(innerWidth, innerHeight, innerWidth * .25, 0, innerWidth, innerHeight);
      this.fx.motion.enabled = false;
    }
    this.draw.frame!(0, 1, performance.now() / 1000);
  }

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, setup: RaceSetup = defaultRaceSetup(),
    padIndex?: number, prepared?: DrivingRoute) {
    if (setup.entrants.filter(e => e.driver === 'player').length > 1) {
      throw new Error('local multiplayer not supported yet');
    }
    this.setup = setup;
    this.scene = scene;
    const autopilot = setup.autopilot ?? false;

    // Sync global RACE.laps with setup.laps so the lil-gui Race -> laps slider reflects the
    // race setup and live mid-race edits continue to work in raceSystem and raceHudSystem.
    RACE.laps = setup.laps;

    const camera = this.camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 7000);

    const trackDef = getTrackDef(setup.trackId);
    if (!prepared) {
      const look = setup.look ?? 'daylight';
      RENDER.lookPreset = look;
      Object.assign(RENDER, LOOK_PRESETS[look]);
    }
    const track = prepared ?? buildRoad(scene, setup.trackId);
    if (!prepared) buildEnvironment(scene, track);
    const fx = (this.fx = createPostFx(renderer, scene, camera));

    // --- Physics + cars ------------------------------------------------------
    // Rapier's WASM is already compiled: main.ts awaits initPhysics() first.
    const physics = new PhysicsWorld(track);
    const total = setup.entrants.length;
    const cars: Car[] = [];
    let rivalIndex = 0;
    for (let k = 0; k < total; k++) {
      const entrant = setup.entrants[k];
      const slot = gridSlot(k, total, track.startS);
      const isPlayer = entrant.driver === 'player';
      const paint = entrantPaint(entrant, k);
      const resolved = entrant.loadout ? resolveLoadout(entrant.loadout) : null;
      const def = resolved ? { ...resolved.car, stats: resolved.stats } : getCar(entrant.carId);
      const color = paint.base;
      const aiDriven = !isPlayer || autopilot;
      const skill = entrant.driver === 'player' ? 1 : entrant.driver.ai.skill;
      const derived = aiDriven && setup.seed !== undefined ? deriveDriverSeed(setup.seed, k) : null;
      const driver = aiDriven ? new AIDriver(track, slot.aiLane, skill, derived?.phase, derived?.seed, trackDef.rivalPace === 'competitive', setup.difficulty) : null;
      let mods = resolved?.mods;
      if (!isPlayer && trackDef.crewLiveries) {
        const graphics = gridGraphics(rivalIndex++);
        if (!entrant.loadout?.slots.livery) {
          const base = mods ?? resolveLoadout({ carId: def.id, slots: {} }).mods;
          mods = { ...base, ...graphics };
        }
      }
      const car = new Car(track, physics, color, isPlayer ? 'player' : 'rival', driver, def, paint, mods);
      car.phys.placeAt(track.wrapS(slot.s), slot.lane);
      scene.add(car.vis.root);
      cars.push(car);
    }
    const world = createWorld(track, cars);
    this.world = world;
    const trafficOpts = trafficOptionsFromSetup(setup, trackDef);
    const traffic = trafficOpts ? attachTraffic(world, trafficOpts) : null;
    const trafficVis = traffic ? new TrafficVisuals(traffic, scene) : null;

    // --- Input / tools ------------------------------------------------------
    const kb = new Keyboard();
    const hint = (this.hint = document.getElementById('hint'));
    const baseHint = (this.baseHint = hint?.innerHTML ?? '');
    const padHint = '<br />Pad: L-stick steer · RT/LT gas/brake · A nitro · B/RB drift · View reset · Start pause · Y FX';
    const input = (this.input = new PlayerInput(kb, (connected) => {
      if (hint) hint.innerHTML = connected ? baseHint + padHint : baseHint;
    }, padIndex));
    const overlay = routeOverlaySystem(world, scene);
    const dev = (this.dev = createDevTools(kb, renderer, scene, fx.bloom, world.player.phys.stats, overlay, world.dda));

    // --- Systems ------------------------------------------------------------
    this.stepSystems = createStepSystems(world, this.bus, () => input.read());
    const cam = cameraSystem(world, this.bus, camera);
    const drivingFx = drivingFxSystem(world, this.bus, scene, camera);
    if (!new URLSearchParams(location.search).has('mute')) this.sound = audioSystem(world, this.bus, kb, input);
    this.frameSystems = [
      visualsSystem(world, this.bus),
      cityMotionSystem(world, this.bus, () => cityMotionState(scene)),
      crowdSystem(world, world.player.vis.root, () => cityCrowdState(scene)),
      ...(trafficVis ? [trafficVisualsSystem(trafficVis)] : []),
      cam.system,
      nitroFxSystem(world, this.bus, scene, camera, drivingFx.pools), // before driving FX: it updates the shared pools
      windFxSystem(world, scene, camera, drivingFx.pools), // before driving FX: it spawns into the shared pools it updates
      drivingFx,
      speedLinesSystem(world, scene, camera),
      screenFxSystem(world, this.bus, camera, fx.motion),
      bloomKickSystem(world, fx.bloom),
      ...(this.sound ? [this.sound] : []),
      rumbleSystem(world, this.bus, () => input.getActuator()),
      hudSystem(world, dev, autopilot),
      raceHudSystem(world, this.bus),
      overlay.system,
      this.draw = renderSystem(fx, scene, world.player.vis.root),
    ];

    kb.onPress('KeyO', () => {
      overlay.toggle();
    });

    kb.onPress('KeyF', () => {
      FX.enabled = !FX.enabled; // A/B every phase 1 effect
    });
    kb.onPress('KeyR', () => {
      if (world.race?.phase === 'countdown') return; // keep the grid slot until the start
      const p = world.player.phys;
      p.placeAt(p.s, resetLateral(world, p, p.s)); // clear of rivals, civilians and wrecks
      world.player.syncVisual(1, 0, 0);
      cam.chase.snap(world.player);
    });
    const handleRestart = (source: PressSource) => {
      if (source === 'pad') return; // Start belongs to the shell.
      // A keyboard Enter on a focused form field or tuning-panel control belongs to that control (it
      // toggles a folder or presses a button).
      const focused = document.activeElement;
      if (focused && (/^(INPUT|SELECT|TEXTAREA)$/.test(focused.tagName) || focused.closest('.lil-gui'))) return;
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

    this.onResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      renderer.setSize(w, h);
      fx.resize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (this.rafId === null) this.drawStill(!!camera.view?.enabled);
    };
    window.addEventListener('resize', this.onResize);

    // Expose a handle for debugging in the console.
    (window as unknown as { urr: Record<string, unknown> }).urr = {
      setup,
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

  pause() {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.sound?.pause();
  }

  start() {
    if (this.disposed || this.rafId !== null) return;
    this.sound?.resume();
    this.last = performance.now();
    this.rafId = requestAnimationFrame(this.frame);
  }

  /** Tears down the race: stops the loop, removes listeners, destroys UI/audio/physics/GPU resources. */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    window.removeEventListener('resize', this.onResize);
    this.input.dispose();

    for (const s of this.frameSystems) s.dispose?.();
    for (const s of this.stepSystems) s.dispose?.();

    this.dev.dispose();
    if (this.hint) this.hint.innerHTML = this.baseHint;

    this.world.traffic = null;
    this.world.resetHooks.length = 0;
    this.world.physics.free();

    this.fx.dispose();
    disposeCityBuild(); // the city owns its cleanup; its shared kit stays alive for the next race
    disposeScene(this.scene);
    clearCarMaterials();
  }

  private frame = (now: number) => {
    if (this.disposed) return;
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
    if (!this.disposed) {
      this.rafId = requestAnimationFrame(this.frame);
    }
  };
}
