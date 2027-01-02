import { crowdSystem } from '../render/meetPeople';
// Browser-side game: builds the world from a RaceSetup, owns the event bus and the two ordered
// system lists, runs the loop, and cleanly disposes every race-lifetime resource on `dispose()`.
// Not Node-safe (Three.js scene, DOM, requestAnimationFrame); tests use `stepSystems.ts`,
// `raceSetup.ts` and `world.ts` instead.
import * as THREE from 'three';
import { AIDriver } from '../ai/AIDriver';
import { Car } from '../car/Car';
import { rememberLivery } from './racerIdentity';
import { gridGraphics } from '../car/crews';
import { resolveLoadout } from '../car/customization';
import { clearCarMaterials } from '../car/carMesh';
import type { DevToolsHandle } from '../debug/devTools';
import type { RouteOverlayControl } from '../debug/routeOverlay';
import { Keyboard, type PressSource } from '../input/Keyboard';
import { MultiPlayerInput, PlayerInput } from '../input/PlayerInput';
import { PLAYER_ACCENTS } from '../input/splitBindings';
import type { ClientSession } from '../net/ClientSession';
import type { HostSession } from '../net/HostSession';
import { cityMotionSystem } from '../render/cityMotion';
import { getLoadedCircuitArtPlugin, loadCircuitArtPlugin } from '../render/circuitArtRegistry';
import { cityMotionState, cityCrowdState, disposeCityBuild } from '../render/city';
import { disposeScene } from '../render/disposeScene';
import { applyLookPreset, buildEnvironment, disposeEnvironment } from '../render/environment';
import { resolveTrackLookPreset, type LookPresetId } from '../render/lookPresets';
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
import { resolveModeRaceOptions } from './modeRuntime';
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
import { syncCarTrackPosition } from './systems/race';
import { renderSystem } from './systems/render';
import { rumbleSystem } from './systems/rumble';
import { screenFxSystem } from './systems/screenFx';
import { speedLinesSystem } from './systems/speedLines';
import { splitRaceHudSystem, type SplitHudViewport } from './systems/splitHud';
import { visualsSystem } from './systems/visuals';
import type { World } from './world';

const STEP = 1 / 120;

function buildRoad(scene: THREE.Scene, id: string) {
  const track = getTrackDef(id).build();
  const roadGroup = track instanceof NetworkRoute ? buildNetworkMesh(track) : buildTrackMesh(track);
  if (track instanceof NetworkRoute) spatialChunkRoadGroup(roadGroup);
  scene.add(roadGroup);
  return track;
}

export type OnlineSession = HostSession | ClientSession;

export interface ModeHudContext {
  readonly setup: RaceSetup;
  readonly world: World<Car>;
  readonly bus: EventBus<GameEvents>;
}

export interface ModeSplitHudContext extends ModeHudContext {
  readonly viewports: readonly SplitHudViewport[];
}

export interface ModeFrameContext {
  readonly setup: RaceSetup;
  readonly world: World<Car>;
  readonly bus: EventBus<GameEvents>;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
}

export type ModeFrameSystemsFactory = (ctx: ModeFrameContext) => System[];

export interface ModeGameUiHooks {
  createHud?(ctx: ModeHudContext): System;
  createSplitHud?(ctx: ModeSplitHudContext): System;
  createFrameSystems?: ModeFrameSystemsFactory;
}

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
  dev: DevToolsHandle;
  autopilot: () => boolean;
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
  const owned: System[] = [];
  const trackOwned = <T extends System>(s: T): T => {
    owned.push(s);
    return s;
  };
  try {
    const drivingFx = trackOwned(drivingFxSystem(world, bus, scene, camera));
    const draw = trackOwned(renderSystem(fx, scene, world.player.vis.root));
    const frameSystems: System[] = [
      ...(netSession?.kind === 'client' ? [trackOwned(netSession.createFrameSystem(world, bus))] : []),
      trackOwned(visualsSystem(world, bus)),
      trackOwned(cityMotionSystem(world, bus, () => cityMotionState(scene))),
      trackOwned(crowdSystem(world, world.player.vis.root, () => cityCrowdState(scene))),
      ...cameraSystems,
      trackOwned(nitroFxSystem(world, bus, scene, camera, drivingFx.pools)), // before driving FX: it updates the shared pools
      trackOwned(windFxSystem(world, scene, camera, drivingFx.pools)), // before driving FX: it spawns into the shared pools it updates
      drivingFx,
      trackOwned(speedLinesSystem(world, scene, camera)),
      ...(includeScreenFx ? [trackOwned(screenFxSystem(world, bus, camera, fx.motion))] : []),
      trackOwned(bloomKickSystem(world, fx.bloom)),
      ...(sound ? [sound] : []),
      ...rumbleSystems,
      trackOwned(hudSystem(world, dev, autopilot)),
      trackOwned(createRaceHud()),
      overlaySystem,
      ...(createModeFrameSystems
        ? createModeFrameSystems({ setup, world, bus, scene, camera }).map((s) => trackOwned(s))
        : []),
      draw,
    ];
    return { frameSystems, draw };
  } catch (error) {
    for (const s of owned) s.dispose?.();
    throw error;
  }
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
  private timeScale = 1;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly kb: Keyboard;
  private readonly input: PlayerInput | MultiPlayerInput;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly viewCameras: { camera: THREE.PerspectiveCamera; rect: ViewportRect }[];
  private readonly draw: System;
  private readonly fx: ReturnType<typeof createPostFx>;
  private readonly dev: DevToolsHandle = { update() {}, dispose() {} };
  private readonly routeOverlayCtl: {
    load: () => Promise<RouteOverlayControl | undefined>;
    toggle: () => Promise<boolean>;
    setEnabled: (on: boolean) => Promise<boolean>;
    isEnabled: () => boolean;
  };
  private devToolsLoaded = false;
  private devToolsLoading?: Promise<boolean>;
  private readonly onResize: () => void;
  private readonly hint: HTMLElement | null;
  private readonly baseHint: string;
  private readonly detachHost?: () => void;
  private readonly configSnapshot: RuntimeConfigSnapshot;
  private readonly snapCameras: () => void;
  private last = 0;
  private lastDriveAt = performance.now();
  private rafId: number | null = null;
  private disposed = false;

  /** Timestamp (performance clock) of the last non-zero driving input or racing action. */
  get lastDriveInputAt(): number {
    return this.lastDriveAt;
  }

  /** Yield between road, city, grid and first draw. */
  static async prepare(
    renderer: THREE.WebGLRenderer,
    setup: RaceSetup,
    pad: number | undefined,
    yieldFrame: () => Promise<void>,
    onStage?: (stage: 'road' | 'environment' | 'grid') => void,
    netSession?: OnlineSession,
    modeUi?: ModeGameUiHooks,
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
      return new Game(renderer, scene, setup, pad, track, netSession, configSnapshot, modeUi);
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
    modeUi?: ModeGameUiHooks) {
    this.setup = setup;
    this.renderer = renderer;
    this.scene = scene;
    this.netSession = netSession;
    this.isOnline = Boolean(netSession);
    this.configSnapshot = preparedConfig ?? snapshotRuntimeConfig();

    // Sync global RACE.laps with setup.laps so the lil-gui Race -> laps slider reflects the
    // race setup and live mid-race edits continue to work in raceSystem and raceHudSystem.
    let createdWorld: World<Car> | undefined;
    let createdFx: ReturnType<typeof createPostFx> | undefined;
    let createdKb: Keyboard | undefined;
    let createdInput: PlayerInput | MultiPlayerInput | undefined;
    let createdSound: ReturnType<typeof audioSystem> | undefined;
    let createdOverlay: System | undefined;
    let createdCameraSystems: System[] = [];
    let createdRumbleSystems: System[] = [];
    let createdStepSystems: System[] = [];
    let createdFrameSystems: System[] = [];
    let createdDetachHost: (() => void) | undefined;
    let createdOnResize: (() => void) | undefined;
    let hintEl: HTMLElement | null = null;
    let savedHint = '';
    try {
      if (setup.laps >= 1) RACE.laps = setup.laps;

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
      const world = createdWorld = this.world = buildRaceWorld(setup, {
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
      const fx = (createdFx = this.fx = createPostFx(renderer, scene, camera, isSplitscreen ? viewCameras : undefined));

      // --- Input / tools ------------------------------------------------------
      const kb = (createdKb = this.kb = new Keyboard());
      kb.onRawKeyDown(() => { this.lastDriveAt = performance.now(); });
      const hint = (hintEl = this.hint = document.getElementById('hint'));
      const baseHint = (savedHint = this.baseHint = hint?.innerHTML ?? '');
      const overlayCtl = this.installRouteOverlay(kb);
      this.routeOverlayCtl = overlayCtl;
      const overlaySystem = overlayCtl.system;
      createdOverlay = overlaySystem;
      kb.onPress('KeyF', () => {
        FX.enabled = !FX.enabled; // A/B every phase 1 effect
      });
      kb.onPress('F2', () => {
        void this.toggleDevGui();
      });

      if (!isSplitscreen) {
        const padHint = '<br />Pad: L-stick steer · RT/LT gas/brake · A nitro · B/RB drift · View reset · Start pause · Y FX';
        const input = (createdInput = this.input = new PlayerInput(kb, (connected) => {
          if (hint) hint.innerHTML = connected ? baseHint + padHint : baseHint;
        }, padIndex));

        if (netSession?.kind === 'client') {
          const clientRaceOpts = resolveModeRaceOptions({
            mode: setup.mode,
            modeConfig: setup.modeConfig,
            laps: setup.laps,
          });
          const clientTotalLaps = clientRaceOpts?.infiniteLaps ? null : (setup.laps >= 1 ? setup.laps : null);
          createdStepSystems = this.stepSystems = [netSession.createStepSystem(world, () => input.read(), clientTotalLaps)];
        } else if (netSession?.kind === 'host') {
          createdDetachHost = this.detachHost = netSession.attach(world, this.bus);
          createdStepSystems = this.stepSystems = [
            ...createStepSystems(
              world,
              this.bus,
              (idx) => (idx === netSession.localPlayerIndex ? input.read() : netSession.readRemoteInput(idx)),
              {
                mode: setup.mode,
                modeConfig: setup.modeConfig,
                laps: setup.laps,
                mpCatchup: setup.mpCatchup,
                takeovers: netSession.takeovers,
              },
            ),
            { step: (dt) => netSession.afterFixedStep(dt) },
          ];
        } else {
          createdStepSystems = this.stepSystems = createStepSystems(world, this.bus, () => input.read(), {
            mode: setup.mode,
            modeConfig: setup.modeConfig,
            laps: setup.laps,
          });
        }
        const cam = cameraSystem(world, this.bus, camera);
        createdCameraSystems = [cam.system];
        if (!new URLSearchParams(location.search).has('mute')) {
          createdSound = this.sound = audioSystem(world, this.bus, kb, input, { look: setup.look ?? 'night', seed: setup.seed });
        }
        createdRumbleSystems = [rumbleSystem(world, this.bus, () => input.getActuator())];
        ({ frameSystems: this.frameSystems, draw: this.draw } = buildFrameSystems({
          setup,
          world,
          bus: this.bus,
          scene,
          fx,
          camera,
          cameraSystems: createdCameraSystems,
          sound: this.sound,
          rumbleSystems: createdRumbleSystems,
          dev: this.dev,
          autopilot: () => this.isAutopilotEnabled(),
          createRaceHud: () => (modeUi?.createHud
            ? modeUi.createHud({ setup, world, bus: this.bus })
            : raceHudSystem(world, this.bus)),
          overlaySystem,
          includeScreenFx: true,
          netSession,
          createModeFrameSystems: modeUi?.createFrameSystems,
        }));
        createdFrameSystems = this.frameSystems;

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
          this.bus.emit('carReset', { car: world.player });
        });
        this.snapCameras = () => {
          cam.chase.snap(world.player);
        };
        if (!netSession) {
          const handleRestart = (source: PressSource) => {
            if (source === 'pad') return; // Start belongs to the shell.
            const focused = document.activeElement;
            if (focused && (/^(INPUT|SELECT|TEXTAREA)$/.test(focused.tagName) || focused.closest('.lil-gui'))) return;
            this.restart({ reroll: true });
          };
          kb.onPress('Enter', handleRestart);
          kb.onPress('NumpadEnter', handleRestart);
        }
        for (const car of world.cars) car.syncVisual(1, 0, 0);
        this.snapCameras();
      } else {
        const cams = world.players.map((pCar, idx) =>
          cameraSystem(world, this.bus, viewCameras[idx].camera, pCar));
        createdCameraSystems = cams.map((c) => c.system);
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
          this.bus.emit('carReset', { car: pCar });
        };
        const mpInput = (createdInput = this.input = new MultiPlayerInput(kb, world.players.length, resetPlayer, setup.localPads ?? [padIndex, 1, 2, 3]));
        if (hint) hint.innerHTML = 'P1: WASD + LShift + Space (R reset) · P2: Arrows + RShift + Enter (Bksp reset) · Esc pause';

        createdStepSystems = this.stepSystems = createStepSystems(world, this.bus, (idx) => mpInput.read(idx), {
          mode: setup.mode,
          modeConfig: setup.modeConfig,
          laps: setup.laps,
          mpCatchup: setup.mpCatchup,
        });
        const localCars = new Set(world.players);
        if (!new URLSearchParams(location.search).has('mute')) {
          createdSound = this.sound = audioSystem(world, this.bus, kb, undefined, { look: setup.look ?? 'night', seed: setup.seed }, localCars);
        }
        const hudViewports = world.players.map((pCar, idx) => ({
          car: pCar,
          rect: viewCameras[idx].rect,
          label: pCar.label ?? `P${idx + 1}`,
          accent: PLAYER_ACCENTS[idx % PLAYER_ACCENTS.length],
        }));
        createdRumbleSystems = world.players.map((pCar, idx) => rumbleSystem(world, this.bus, () => mpInput.getActuator(idx), pCar));
        ({ frameSystems: this.frameSystems, draw: this.draw } = buildFrameSystems({
          setup,
          world,
          bus: this.bus,
          scene,
          fx,
          camera,
          cameraSystems: createdCameraSystems,
          sound: this.sound,
          rumbleSystems: createdRumbleSystems,
          dev: this.dev,
          autopilot: () => this.isAutopilotEnabled(),
          createRaceHud: () => (modeUi?.createSplitHud
            ? modeUi.createSplitHud({ setup, world, bus: this.bus, viewports: hudViewports })
            : splitRaceHudSystem(world, this.bus, hudViewports)),
          overlaySystem,
          includeScreenFx: false,
          createModeFrameSystems: modeUi?.createFrameSystems,
        }));
        createdFrameSystems = this.frameSystems;
        this.snapCameras = () => {
          cams.forEach((c, idx) => c.chase.snap(world.players[idx]));
        };
        for (const car of world.cars) car.syncVisual(1, 0, 0);
        this.snapCameras();
      }

      createdOnResize = this.onResize = () => {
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
      window.addEventListener('resize', createdOnResize);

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
      if (new URLSearchParams(location.search).has('dev')) {
        void this.ensureDevTools();
      }
    } catch (error) {
      this.disposed = true;
      if (createdOnResize) window.removeEventListener('resize', createdOnResize);
      if (createdInput) createdInput.dispose();
      else createdKb?.dispose();

      const disposedSystems = new Set<System>();
      const disposeOnce = (s?: System) => {
        if (!s || disposedSystems.has(s)) return;
        disposedSystems.add(s);
        s.dispose?.();
      };
      for (const s of createdFrameSystems) disposeOnce(s);
      for (const s of createdStepSystems) disposeOnce(s);
      for (const s of createdCameraSystems) disposeOnce(s);
      for (const s of createdRumbleSystems) disposeOnce(s);
      disposeOnce(createdSound);
      disposeOnce(createdOverlay);

      this.dev.dispose();
      if (hintEl) hintEl.innerHTML = savedHint;

      if (createdWorld) createdWorld.resetHooks.length = 0;
      createdDetachHost?.();
      netSession?.detach();
      createdWorld?.physics.free();

      createdFx?.dispose();
      clearCarMaterials();
      if (!prepared) {
        disposeEnvironment();
        disposeCityBuild();
        setTrackMaterialRefs(null);
        disposeScene(scene);
      }
      if (!preparedConfig) restoreRuntimeConfig(this.configSnapshot);
      throw error;
    }
  }

  private installRouteOverlay(kb: Keyboard) {
    let overlay: RouteOverlayControl | undefined;
    let loading: Promise<RouteOverlayControl | undefined> | undefined;
    let pendingState: boolean | null = null;
    const load = () => (overlay ? Promise.resolve(overlay) : (loading ??= import('../debug/routeOverlay')
      .then(({ routeOverlaySystem }) => {
        if (this.disposed) return;
        overlay = routeOverlaySystem(this.world, this.scene);
        if (pendingState !== null) overlay.setEnabled(pendingState);
        return overlay;
      })
      .catch(error => {
        console.warn('Could not load the route overlay', error);
        return undefined;
      })
      .finally(() => {
        loading = undefined;
        pendingState = null;
      })));

    const setEnabled = async (on: boolean): Promise<boolean> => {
      if (overlay) {
        overlay.setEnabled(on);
        return overlay.enabled;
      }
      pendingState = on;
      const loaded = await load();
      if (!loaded) return false;
      loaded.setEnabled(on);
      return loaded.enabled;
    };

    const toggle = async (): Promise<boolean> => {
      const next = overlay ? !overlay.enabled : !(pendingState ?? false);
      return setEnabled(next);
    };

    kb.onPress('KeyO', () => {
      void toggle();
    });
    const system: System = {
      frame(dt, alpha, now) {
        overlay?.system.frame?.(dt, alpha, now);
      },
      dispose() {
        overlay?.system.dispose?.();
        overlay = undefined;
        pendingState = null;
      },
    };
    return {
      system,
      load,
      toggle,
      setEnabled,
      isEnabled: () => overlay?.enabled ?? pendingState ?? false,
    };
  }

  private ensureDevTools(): Promise<boolean> {
    if (this.devToolsLoaded) return Promise.resolve(true);
    if (this.devToolsLoading) return this.devToolsLoading;
    this.devToolsLoading = Promise.all([import('../debug/devTools'), this.routeOverlayCtl.load()])
      .then(([{ createDevTools }, routeOverlay]) => {
        if (this.disposed) return false;
        Object.assign(
          this.dev,
          createDevTools(
            this.kb,
            this.renderer,
            this.scene,
            this.fx.bloom,
            this.world.player.phys.stats,
            routeOverlay,
            this.world.dda,
          ),
        );
        this.devToolsLoaded = true;
        return true;
      })
      .catch((error) => {
        console.warn('Could not load developer tools', error);
        return false;
      })
      .finally(() => {
        this.devToolsLoading = undefined;
      });
    return this.devToolsLoading;
  }

  /** Simulation playback multiplier (`0.1..2.0`, default `1`); applied before fixed-step accumulation. */
  getTimeScale(): number {
    return this.timeScale;
  }

  setTimeScale(scale: number): number {
    if (!Number.isFinite(scale)) return this.timeScale;
    this.timeScale = Math.min(2, Math.max(0.1, scale));
    return this.timeScale;
  }

  /** Live-updates lighting and atmosphere for the active race without restarting. */
  setLook(preset: LookPresetId): void {
    applyLookPreset(preset, this.renderer, this.fx.bloom);
    this.setup.look = preset;
    if (this.rafId === null) this.drawStill(false);
  }

  /** Pushes live RENDER bloom edits onto the active composer pass. */
  syncRenderConfig(): void {
    this.fx.bloom.strength = RENDER.bloomStrength;
    this.fx.bloom.radius = RENDER.bloomRadius;
    this.fx.bloom.threshold = RENDER.bloomThreshold;
    if (this.rafId === null) this.drawStill(false);
  }

  /** Teleports the primary player car along the route, syncs visuals/trackers, and snaps chase cameras. */
  teleportPlayer(s: number, lateral = 0): { s: number; lateral: number } {
    const wrappedS = this.world.track.wrapS(s);
    const p = this.world.player.phys;
    p.placeAt(wrappedS, lateral);
    syncCarTrackPosition(this.world, this.world.player);
    this.bus.emit('carReset', { car: this.world.player });
    this.world.player.syncVisual(1, 0, 0);
    this.snapCameras();
    if (this.rafId === null) this.drawStill(false);
    return { s: wrappedS, lateral };
  }

  /** Sets the player car's forward velocity (km/h) aligned with its current heading. */
  setPlayerSpeed(kmh: number): number {
    const clampedKmh = Math.max(0, Math.min(600, kmh));
    const mps = clampedKmh / 3.6;
    const p = this.world.player.phys;
    p.vx = Math.sin(p.heading) * mps;
    p.vz = Math.cos(p.heading) * mps;
    p.fwdSpeed = mps;
    p.latSpeed = 0;
    p.body.setLinvel({ x: p.vx, y: p.vy, z: p.vz }, true);
    return clampedKmh;
  }

  isAutopilotEnabled(): boolean {
    return Boolean(this.world.player.driver);
  }

  /** Read-only alias used by idle power rules: autopilot races never auto-pause. */
  isAutopilot(): boolean {
    return this.isAutopilotEnabled();
  }

  setAutopilot(enabled?: boolean): boolean {
    const next = enabled ?? !this.world.player.driver;
    if (next && !this.world.player.driver) {
      const p = this.world.player.phys;
      const trackDef = getTrackDef(this.setup.trackId);
      const ai = new AIDriver(
        this.world.track,
        p.proj.lateral,
        1,
        0,
        undefined,
        trackDef.rivalPace === 'competitive',
        this.setup.difficulty,
      );
      ai.snapLane(p.proj.lateral, p.s);
      this.world.player.driver = ai;
    } else if (!next) {
      this.world.player.driver = null;
    }
    this.setup.autopilot = next;
    return next;
  }

  isRouteOverlayEnabled(): boolean {
    return this.routeOverlayCtl.isEnabled();
  }

  setRouteOverlay(enabled?: boolean): Promise<boolean> {
    return enabled === undefined ? this.routeOverlayCtl.toggle() : this.routeOverlayCtl.setEnabled(enabled);
  }

  isDevGuiVisible(): boolean {
    return this.dev.isGuiVisible?.() ?? false;
  }

  async toggleDevGui(force?: boolean): Promise<boolean> {
    const ok = await this.ensureDevTools();
    if (!ok || this.disposed) return false;
    const next = force ?? !this.isDevGuiVisible();
    return this.dev.setGuiVisible?.(next) ?? false;
  }

  /** Resets the race in-world without rebuilding the city/GPU resources, snaps camera(s), and resumes. */
  restart(opts?: { reroll?: boolean }) {
    if (this.disposed) return;
    restartRace(this.world, opts);
    this.acc = 0;
    for (const car of this.world.cars) {
      car.resetVisual();
      car.syncVisual(1, 0, 0);
    }
    this.snapCameras();
    this.last = performance.now();
    this.lastDriveAt = this.last;
    this.start();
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
    this.lastDriveAt = this.last;
    this.rafId = requestAnimationFrame(this.frame);
  }

  /** Tears down the race: stops the loop, removes listeners, destroys UI/audio/physics/GPU resources. */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.timeScale = 1;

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
    const rawDt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const dt = rawDt * this.timeScale;
    this.acc += dt;
    const actionFired = this.input.pollActions(); // pad restart/reset/FX between steps, like a key press
    if (actionFired || this.sampleDriveInput()) this.lastDriveAt = performance.now();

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

  private sampleDriveInput(): boolean {
    const active = (d: { throttle: number; brake: number; steer: number; nitro: boolean; handbrake: boolean }) =>
      d.throttle !== 0 || d.brake !== 0 || d.steer !== 0 || d.nitro || d.handbrake;
    if (this.input instanceof MultiPlayerInput) {
      for (let i = 0; i < this.world.players.length; i++) {
        if (active(this.input.read(i))) return true;
      }
      return false;
    }
    return active(this.input.read());
  }
}
