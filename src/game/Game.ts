import { crowdSystem } from '../render/meetPeople';
// Browser-side game: builds the world from a RaceSetup, owns the event bus and the two ordered
// system lists, runs the loop, and cleanly disposes every race-lifetime resource on `dispose()`.
// Not Node-safe (Three.js scene, DOM, requestAnimationFrame); tests use `stepSystems.ts`,
// `raceSetup.ts` and `world.ts` instead.
import * as THREE from 'three';
import { Car } from '../car/Car';
import { rememberLivery } from './racerIdentity';
import { gridGraphics } from '../car/crews';
import { resolveLoadout } from '../car/customization';
import { clearCarMaterials } from '../car/carMesh';
import { createDevTools } from '../debug/devTools';
import { routeOverlaySystem } from '../debug/routeOverlay';
import { Keyboard, type PressSource } from '../input/Keyboard';
import { MultiPlayerInput, PlayerInput } from '../input/PlayerInput';
import { PLAYER_ACCENTS } from '../input/splitBindings';
import type { ClientSession } from '../net/ClientSession';
import type { HostSession } from '../net/HostSession';
import { cityMotionSystem } from '../render/cityMotion';
import { getLoadedCircuitArtPlugin, loadCircuitArtPlugin } from '../render/circuitArtRegistry';
import { cityMotionState, cityCrowdState, disposeCityBuild } from '../render/city';
import { buildEnvironment, disposeEnvironment } from '../render/environment';
import { resolveTrackLookPreset } from '../render/lookPresets';
import { createPostFx } from '../render/postfx';
import { RENDER } from '../render/renderConfig';
import { spatialChunkRoadGroup } from '../render/spatialChunk';
import { splitViewports, type ViewportRect } from '../render/viewports';
import type { DrivingRoute } from '../track/DrivingRoute';
import { NetworkRoute } from '../track/NetworkRoute';
import { buildNetworkMesh } from '../track/networkMesh';
import { buildTrackMesh } from '../track/trackMesh';
import { setTrackMaterialRefs } from '../track/streetStyle';
import { cityDecoratorFor, getTrackDef } from '../tracks/registry';
import { EventBus, type GameEvents } from './events';
import { restoreRuntimeConfig, snapshotRuntimeConfig, type RuntimeConfigSnapshot } from './configGuard';
import { FX } from './fx';
import { RACE } from './raceConfig';
import { buildRaceWorld, defaultRaceSetup, type RaceSetup } from './raceSetup';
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
import { splitRaceHudSystem } from './systems/splitHud';
import { visualsSystem } from './systems/visuals';
import type { World } from './world';

const STEP = 1 / 120;

/**
 * Disposes all race-lifetime GPU resources left in `scene` after the city has removed itself
 * (`disposeCityBuild()`). Resources tagged `userData.appLifetime` are kept for future races.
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
  for (const m of materials) if (!m.userData.appLifetime) m.dispose();

  if (scene instanceof THREE.Scene) {
    scene.environment = null;
    scene.background = null;
    scene.fog = null;
  }
  scene.clear();
}

function buildRoad(scene: THREE.Scene, id: string) {
  const track = getTrackDef(id).build();
  const roadGroup = track instanceof NetworkRoute ? buildNetworkMesh(track) : buildTrackMesh(track);
  if (track instanceof NetworkRoute) spatialChunkRoadGroup(roadGroup);
  scene.add(roadGroup);
  return track;
}

export type OnlineSession = HostSession | ClientSession;

export interface ModeFrameContext {
  readonly setup: RaceSetup;
  readonly world: World<Car>;
  readonly bus: EventBus<GameEvents>;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
}

export type ModeFrameSystemsFactory = (ctx: ModeFrameContext) => System[];

interface FrameSystemsArgs {
  setup: RaceSetup;
  world: World<Car>;
  bus: EventBus<GameEvents>;
  scene: THREE.Scene;
  fx: ReturnType<typeof createPostFx>;
  camera: THREE.PerspectiveCamera;
  cameraSystems: System[];
  sound?: System;
  rumbleSystems: System[];
  dev: ReturnType<typeof createDevTools>;
  autopilot: boolean;
  createRaceHud: () => System;
  overlaySystem: System;
  includeScreenFx: boolean;
  netSession?: OnlineSession;
  createModeFrameSystems?: ModeFrameSystemsFactory;
}

/**
 * Shared frame-system pipeline for single-player, online, and splitscreen races.
 * Preserves exact per-frame system order: visuals → city motion → crowd → camera(s) →
 * nitro FX → wind FX → driving FX → speed lines → screen FX (SP) → bloom kick → audio →
 * rumble(s) → HUD → race HUD → overlay → mode frame systems → render.
 */
function buildFrameSystems(args: FrameSystemsArgs): { frameSystems: System[]; draw: System } {
  const {
    setup, world, bus, scene, fx, camera, cameraSystems, sound, rumbleSystems,
    dev, autopilot, createRaceHud, overlaySystem, includeScreenFx, netSession,
    createModeFrameSystems,
  } = args;
  const drivingFx = drivingFxSystem(world, bus, scene, camera);
  const draw = renderSystem(fx, scene, world.player.vis.root);
  const frameSystems: System[] = [
    ...(netSession?.kind === 'client' ? [netSession.createFrameSystem(world, bus)] : []),
    visualsSystem(world, bus),
    cityMotionSystem(world, bus, () => cityMotionState(scene)),
    crowdSystem(world, world.player.vis.root, () => cityCrowdState(scene)),
    ...cameraSystems,
    nitroFxSystem(world, bus, scene, camera, drivingFx.pools), // before driving FX: it updates the shared pools
    windFxSystem(world, scene, camera, drivingFx.pools), // before driving FX: it spawns into the shared pools it updates
    drivingFx,
    speedLinesSystem(world, scene, camera),
    ...(includeScreenFx ? [screenFxSystem(world, bus, camera, fx.motion)] : []),
    bloomKickSystem(world, fx.bloom),
    ...(sound ? [sound] : []),
    ...rumbleSystems,
    hudSystem(world, dev, autopilot),
    createRaceHud(),
    overlaySystem,
    ...(createModeFrameSystems ? createModeFrameSystems({ setup, world, bus, scene, camera }) : []),
    draw,
  ];
  return { frameSystems, draw };
}

export class Game {
  readonly setup: RaceSetup;
  readonly world: World<Car>;
  readonly bus = new EventBus<GameEvents>();
  readonly isOnline: boolean;
  readonly netSession?: OnlineSession;
  /** Run at 120 Hz, in this order: rival assistance → drive → physics (Rapier) → nitro + near-miss → detect events → gears → race → DDA. */
  readonly stepSystems: System[];
  /** Run once per rendered frame, in this order: visuals → city motion → crowd → camera → nitro FX → wind FX → driving FX → speed lines → screen FX (blur, haze) → bloom kick → audio → rumble → HUD → race HUD → render. */
  readonly frameSystems: System[];

  private readonly sound?: ReturnType<typeof audioSystem>;
  private acc = 0;
  private readonly input: PlayerInput | MultiPlayerInput;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly viewCameras: { camera: THREE.PerspectiveCamera; rect: ViewportRect }[];
  private readonly draw: System;
  private readonly fx: ReturnType<typeof createPostFx>;
  private readonly dev: ReturnType<typeof createDevTools>;
  private readonly onResize: () => void;
  private readonly hint: HTMLElement | null;
  private readonly baseHint: string;
  private readonly detachHost?: () => void;
  private readonly configSnapshot: RuntimeConfigSnapshot;
  private last = 0;
  private rafId: number | null = null;
  private disposed = false;

  /** Yield between road, city, grid and first draw. Dev tools still construct synchronously. */
  static async prepare(
    renderer: THREE.WebGLRenderer,
    setup: RaceSetup,
    pad: number | undefined,
    yieldFrame: () => Promise<void>,
    onStage?: (stage: 'road' | 'environment' | 'grid') => void,
    netSession?: OnlineSession,
    createModeFrameSystems?: ModeFrameSystemsFactory,
  ) {
    const scene = new THREE.Scene();
    const configSnapshot = snapshotRuntimeConfig();
    try {
      const look = setup.look ?? 'night';
      const trackDef = getTrackDef(setup.trackId);
      RENDER.lookPreset = look;
      Object.assign(RENDER, resolveTrackLookPreset(look, trackDef.cityDecorator));
      onStage?.('road');
      const track = buildRoad(scene, setup.trackId);
      await yieldFrame();
      onStage?.('environment');
      if (track instanceof NetworkRoute) {
        const decorator = cityDecoratorFor(track.definition);
        if (decorator && !getLoadedCircuitArtPlugin(decorator)) {
          await loadCircuitArtPlugin(decorator);
          await yieldFrame();
        }
      }
      buildEnvironment(scene, track);
      await yieldFrame();
      onStage?.('grid');
      return new Game(renderer, scene, setup, pad, track, netSession, configSnapshot, createModeFrameSystems);
    } catch (error) {
      restoreRuntimeConfig(configSnapshot);
      setTrackMaterialRefs(null);
      disposeEnvironment();
      disposeCityBuild();
      disposeScene(scene);
      throw error;
    }
  }

  /** The constructor has snapped the visuals and camera. Leave the clock and inputs untouched. */
  drawStill(finish = false) {
    if (finish && this.viewCameras.length === 1) {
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
    padIndex?: number, prepared?: DrivingRoute, netSession?: OnlineSession, preparedConfig?: RuntimeConfigSnapshot,
    createModeFrameSystems?: ModeFrameSystemsFactory) {
    this.setup = setup;
    this.scene = scene;
    this.netSession = netSession;
    this.isOnline = Boolean(netSession);
    this.configSnapshot = preparedConfig ?? snapshotRuntimeConfig();
    const autopilot = setup.autopilot ?? false;

    // Sync global RACE.laps with setup.laps so the lil-gui Race -> laps slider reflects the
    // race setup and live mid-race edits continue to work in raceSystem and raceHudSystem.
    try {
      RACE.laps = setup.laps;

      const trackDef = getTrackDef(setup.trackId);
      if (!prepared) {
        const look = setup.look ?? 'night';
        RENDER.lookPreset = look;
        Object.assign(RENDER, resolveTrackLookPreset(look, trackDef.cityDecorator));
      }
      const track = prepared ?? buildRoad(scene, setup.trackId);
      if (!prepared) buildEnvironment(scene, track);

      // --- Physics + cars ------------------------------------------------------
      // Rapier's WASM is already compiled: main.ts awaits initPhysics() first.
      let rivalIndex = 0;
      const world = this.world = buildRaceWorld(setup, {
        track,
        createCar({ entrant, track, physics, role, driver, definition, paint, mods }) {
          if (role === 'rival' && trackDef.crewLiveries) {
            if (!entrant.loadout?.slots.livery) {
              const graphics = gridGraphics(rivalIndex++);
              const base = mods ?? resolveLoadout({ carId: definition.id, slots: {} }).mods;
              mods = { ...base, ...graphics };
            } else {
              rivalIndex++;
              if (entrant.crewNumber) {
                const base = mods ?? resolveLoadout({ carId: definition.id, slots: {} }).mods;
                mods = { ...base, crewNumber: entrant.crewNumber };
              }
            }
          }
          const car = new Car(track, physics, paint.base, role, driver, definition, paint, mods);
          rememberLivery(car, mods);
          scene.add(car.vis.root);
          return car;
        },
      });
      const { cars, physics } = world;
      const isSplitscreen = world.players.length > 1 && !netSession;
      const rects = isSplitscreen ? splitViewports(world.players.length, setup.splitLayout ?? 'horizontal') : [{ x: 0, y: 0, w: 1, h: 1 }];
      const activeCamCars = isSplitscreen ? world.players : [world.player];
      const viewCameras = (this.viewCameras = activeCamCars.map((_, idx) => {
        const r = rects[idx];
        const vw = Math.max(1, window.innerWidth * r.w);
        const vh = Math.max(1, window.innerHeight * r.h);
        return { camera: new THREE.PerspectiveCamera(68, vw / vh, 0.5, 4500), rect: r };
      }));
      const camera = (this.camera = viewCameras[0].camera);
      const fx = (this.fx = createPostFx(renderer, scene, camera, isSplitscreen ? viewCameras : undefined));

      // --- Input / tools ------------------------------------------------------
      const kb = new Keyboard();
      const hint = (this.hint = document.getElementById('hint'));
      const baseHint = (this.baseHint = hint?.innerHTML ?? '');
      const overlay = routeOverlaySystem(world, scene);
      const dev = (this.dev = createDevTools(kb, renderer, scene, fx.bloom, world.player.phys.stats, overlay, world.dda));

      kb.onPress('KeyO', () => {
        overlay.toggle();
      });
      kb.onPress('KeyF', () => {
        FX.enabled = !FX.enabled; // A/B every phase 1 effect
      });

      if (!isSplitscreen) {
        const padHint = '<br />Pad: L-stick steer · RT/LT gas/brake · A nitro · B/RB drift · View reset · Start pause · Y FX';
        const input = (this.input = new PlayerInput(kb, (connected) => {
          if (hint) hint.innerHTML = connected ? baseHint + padHint : baseHint;
        }, padIndex));

        if (netSession?.kind === 'client') {
          this.stepSystems = [netSession.createStepSystem(world, () => input.read())];
        } else if (netSession?.kind === 'host') {
          this.detachHost = netSession.attach(world, this.bus);
          this.stepSystems = [
            ...createStepSystems(
              world,
              this.bus,
              (idx) => (idx === netSession.localPlayerIndex ? input.read() : netSession.readRemoteInput(idx)),
              { mode: setup.mode, laps: setup.laps, mpCatchup: setup.mpCatchup, takeovers: netSession.takeovers },
            ),
            { step: (dt) => netSession.afterFixedStep(dt) },
          ];
        } else {
          this.stepSystems = createStepSystems(world, this.bus, () => input.read(), {
            mode: setup.mode,
            laps: setup.laps,
          });
        }
        const cam = cameraSystem(world, this.bus, camera);
        if (!new URLSearchParams(location.search).has('mute')) this.sound = audioSystem(world, this.bus, kb, input, { look: setup.look ?? 'night', seed: setup.seed });
        ({ frameSystems: this.frameSystems, draw: this.draw } = buildFrameSystems({
          setup,
          world,
          bus: this.bus,
          scene,
          fx,
          camera,
          cameraSystems: [cam.system],
          sound: this.sound,
          rumbleSystems: [rumbleSystem(world, this.bus, () => input.getActuator())],
          dev,
          autopilot,
          createRaceHud: () => raceHudSystem(world, this.bus),
          overlaySystem: overlay.system,
          includeScreenFx: true,
          netSession,
          createModeFrameSystems,
        }));

        kb.onPress('KeyR', () => {
          if (world.race?.phase === 'countdown') return; // keep the grid slot until the start
          if (netSession?.kind === 'client') {
            netSession.queueReset();
            this.sound?.resetCar();
            return;
          }
          const p = world.player.phys;
          const splitId = world.track instanceof NetworkRoute
            ? world.track.legalSplitIdForHint(p.routeProjection.hint)
            : undefined;
          p.placeAt(p.s, resetLateral(world, p, p.s), splitId); // clear of rivals
          world.player.syncVisual(1, 0, 0);
          cam.chase.snap(world.player);
          this.sound?.resetCar();
        });
        if (!netSession) {
          const handleRestart = (source: PressSource) => {
            if (source === 'pad') return; // Start belongs to the shell.
            const focused = document.activeElement;
            if (focused && (/^(INPUT|SELECT|TEXTAREA)$/.test(focused.tagName) || focused.closest('.lil-gui'))) return;
            restartRace(world, { reroll: true });
            this.acc = 0;
            for (const car of world.cars) {
              car.resetVisual();
              car.syncVisual(1, 0, 0);
            }
            cam.chase.snap(world.player);
          };
          kb.onPress('Enter', handleRestart);
          kb.onPress('NumpadEnter', handleRestart);
        }
        for (const car of world.cars) car.syncVisual(1, 0, 0);
        cam.chase.snap(world.player);
      } else {
        const cams = world.players.map((pCar, idx) =>
          cameraSystem(world, this.bus, viewCameras[idx].camera, pCar));
        const resetPlayer = (playerIndex: number) => {
          if (world.race?.phase === 'countdown') return;
          const pCar = world.players[playerIndex];
          if (!pCar) return;
          const p = pCar.phys;
          const splitId = world.track instanceof NetworkRoute
            ? world.track.legalSplitIdForHint(p.routeProjection.hint)
            : undefined;
          p.placeAt(p.s, resetLateral(world, p, p.s), splitId);
          pCar.syncVisual(1, 0, 0);
          cams[playerIndex]?.chase.snap(pCar);
          if (playerIndex === 0) this.sound?.resetCar();
        };
        const mpInput = (this.input = new MultiPlayerInput(kb, world.players.length, resetPlayer, setup.localPads ?? [padIndex, 1, 2, 3]));
        if (hint) hint.innerHTML = 'P1: WASD + LShift + Space (R reset) · P2: Arrows + RShift + Enter (Bksp reset) · Esc pause';

        this.stepSystems = createStepSystems(world, this.bus, (idx) => mpInput.read(idx), {
          mode: setup.mode,
          laps: setup.laps,
          mpCatchup: setup.mpCatchup,
        });
        const localCars = new Set(world.players);
        if (!new URLSearchParams(location.search).has('mute')) {
          this.sound = audioSystem(world, this.bus, kb, undefined, { look: setup.look ?? 'night', seed: setup.seed }, localCars);
        }
        const hudViewports = world.players.map((pCar, idx) => ({
          car: pCar,
          rect: viewCameras[idx].rect,
          label: pCar.label ?? `P${idx + 1}`,
          accent: PLAYER_ACCENTS[idx % PLAYER_ACCENTS.length],
        }));
        ({ frameSystems: this.frameSystems, draw: this.draw } = buildFrameSystems({
          setup,
          world,
          bus: this.bus,
          scene,
          fx,
          camera,
          cameraSystems: cams.map((c) => c.system),
          sound: this.sound,
          rumbleSystems: world.players.map((pCar, idx) => rumbleSystem(world, this.bus, () => mpInput.getActuator(idx), pCar)),
          dev,
          autopilot,
          createRaceHud: () => splitRaceHudSystem(world, this.bus, hudViewports),
          overlaySystem: overlay.system,
          includeScreenFx: false,
          createModeFrameSystems,
        }));
        for (const car of world.cars) car.syncVisual(1, 0, 0);
        cams.forEach((c, idx) => c.chase.snap(world.players[idx]));
      }

      this.onResize = () => {
        const w = window.innerWidth;
        const h = window.innerHeight;
        renderer.setSize(w, h);
        fx.resize(w, h);
        for (const vc of this.viewCameras) {
          vc.camera.aspect = (w * vc.rect.w) / Math.max(1, h * vc.rect.h);
          vc.camera.updateProjectionMatrix();
        }
        if (this.rafId === null) this.drawStill(!!camera.view?.enabled);
      };
      window.addEventListener('resize', this.onResize);

      // Expose a handle for debugging in the console.
      (window as unknown as { urr: Record<string, unknown> }).urr = {
        setup,
        cars,
        track,
        player: world.player,
        scene,
        camera,
        physics,
        renderer,
        game: this,
      };
    } catch (error) {
      if (!preparedConfig) restoreRuntimeConfig(this.configSnapshot);
      throw error;
    }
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

    this.world.resetHooks.length = 0;
    this.detachHost?.();
    this.netSession?.detach();
    this.world.physics.free();

    this.fx.dispose();
    disposeCityBuild(); // the city owns its cleanup; its shared kit stays alive for the next race
    setTrackMaterialRefs(null);
    disposeScene(this.scene);
    clearCarMaterials();
    restoreRuntimeConfig(this.configSnapshot);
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
