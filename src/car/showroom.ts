import { createOnlineMeet } from '../render/onlineMeet';
import * as THREE from 'three';
import { getCar, ROSTER } from './cars';
import { CREWS } from './crews';
import { carTransition } from '../render/carTransition';
import { getCarModel } from './models';
import { updateCarVisual } from './models/kit';
import { isTunerPattern } from './models/tunerLiveries';
import { resolveLoadout, type CarLoadout, type CarMods } from './customization';
import { clearCarMaterials } from './carMesh';
import { disposeScene } from '../render/disposeScene';
import { applyLookPreset, disposeEnvironment, buildEnvironment, prepareSunMeshes, setEnvironmentSkyVisible, updateSunShadow } from '../render/environment';
import { LOOK_PRESET_IDS, LOOK_PRESETS, type LookPresetId } from '../render/lookPresets';
import { RENDER } from '../render/renderConfig';
import { carMeetOrigin, carMeetYaw, buildCarMeetStage } from '../render/carMeetStage';
import { buildGarageBay } from '../render/garageBay';
import { disposeCityBuild } from '../render/city';
import { createPostFx } from '../render/postfx';
import { restoreRuntimeConfig, snapshotRuntimeConfig } from '../game/configGuard';
import { createShowroomPauseLatch, type PowerMode } from '../ui/idlePower';

// Horizontal orbit angle, distance, height above deck, horizontal framing, look-at height,
// and extra look-at lift per unit of narrowness (meet shots pull back on narrow windows and would show mostly floor).
const shots = {
  title: [0.76, 6.94, 1.25, .153, 1.42, 1.3],
  home: [0.91, 7.08, 1.33, .152, 1.38, 1.3],
  picker: [0.76, 6.25, 1.26, .145, .82, 0],
  garage: [0.76, 6.25, 1.26, .145, .82, 0],
};
export type Shot = keyof typeof shots | 'online';
const isMeetShot = (shot: Shot) => shot === 'title' || shot === 'home' || shot === 'online';
export type GarageFocus = 'overview' | 'paint' | 'wheels' | 'body' | 'headlights' | 'underglow' | 'tune';

const garageShots: Record<GarageFocus, number[]> = {
  overview: [0.76, 6.25, 1.26, 0.145, 0.82, 0],
  paint: [0.76, 6.25, 1.26, 0.145, 0.82, 0],
  wheels: [1.46, 6.05, 0.80, 0.18, 0.58, 0],
  body: [2.44, 6.45, 1.28, 0.145, 0.86, 0],
  headlights: [0.34, 5.45, 0.94, 0.145, 0.68, 0],
  underglow: [0.96, 6.15, 0.78, 0.145, 0.58, 0],
  tune: [0.58, 5.55, 1.18, 0.145, 0.78, 0],
};

/** One preview on the app renderer. A URL opens the standalone, centred version. */
export function createShowroom(renderer: THREE.WebGLRenderer, initial: string | CarLoadout, onIdle?: (idle: boolean) => void) {
  const configSnapshot = snapshotRuntimeConfig();
  const prevShadowAutoUpdate = renderer.shadowMap.autoUpdate;
  const pauseLatch = createShowroomPauseLatch();
  let createdScene: THREE.Scene | undefined;
  let createdStageKit: ReturnType<typeof buildCarMeetStage> | null = null;
  let createdFx: ReturnType<typeof createPostFx> | undefined;
  let createdCaption: HTMLDivElement | undefined;
  let envBuilt = false;
  try {
  const params = typeof initial === 'string' ? new URLSearchParams(initial) : null;
  const loadout = typeof initial === 'string'
    ? { carId: params!.get('car') ?? 'default', slots: { paint: params!.get('paint') ?? '' } } : initial;
  const resolved = resolveLoadout(loadout);
  const lookParam = params?.get('look');
  const look: LookPresetId = lookParam && LOOK_PRESET_IDS.includes(lookParam as LookPresetId)
    ? (lookParam as LookPresetId)
    : 'night';
  RENDER.lookPreset = look;
  Object.assign(RENDER, LOOK_PRESETS[look]);
  const scene = (createdScene = new THREE.Scene());
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 7000);
  buildEnvironment(scene, null, { skipCity: true, skipGround: true });
  envBuilt = true;
  renderer.shadowMap.autoUpdate = false;
  let shadowDirty = true;
  const origin = params ? new THREE.Vector3(0, .12, 0) : carMeetOrigin;
  const yaw = carMeetYaw;
  let stageKit = (createdStageKit = params ? null : buildCarMeetStage(scene, RENDER.gfxPreset === 'low', camera));
  const markStageReflection = () => {
    if (pauseLatch.powerMode !== 'throttled') stageKit?.markReflectionDirty();
  };
  const markGarageReflection = () => {
    if (pauseLatch.powerMode !== 'throttled') garageBay?.markReflectionDirty();
  };
  const online = createOnlineMeet(scene, camera, markStageReflection);
  function releaseStage() {
    if (!stageKit) return;
    stageKit.dispose();
    disposeScene(stageKit.stage);
    stageKit = null;
  }
  let preview = resolved;
  let shot: Shot = 'title';
  let focus: GarageFocus = 'overview';
  let visual = getCarModel(resolved.car.model).build(resolved.paint, resolved.mods);
  function place() {
    visual.root.position.copy(origin);
    visual.root.rotation.y = params ? 0 : yaw;
    scene.add(visual.root);
  }
  place();
  stageKit?.setHero(resolved.car.id,resolved.paint.base,visual);
  const key = new THREE.DirectionalLight(0xfff0dc, 0);
  key.position.set(origin.x - 10, origin.y + 8, origin.z + 12);
  key.target.position.copy(origin);
  const rim = new THREE.DirectionalLight(0x5ce4ff, 0);
  rim.position.set(origin.x + 12, origin.y + 5, origin.z - 10);
  rim.target.position.copy(origin);
  const fill = new THREE.PointLight(0xd8efff, 0, 14, 1.6);
  fill.position.set(origin.x - 1.5, origin.y + 4.4, origin.z + 2.5);
  scene.add(key, key.target, rim, rim.target, fill);
  const SHOWROOM_LIGHTS: Record<LookPresetId, {
    keyColor: number; key: number;
    rimColor: number; rim: number;
    fillColor: number; fill: number;
  }> = {
    daylight:   { keyColor: 0xfff0dc, key: 0,    rimColor: 0x5ce4ff, rim: 0,    fillColor: 0xd8efff, fill: 0 },
    goldenHour: { keyColor: 0xfff0dc, key: 0.34, rimColor: 0x5ce4ff, rim: 0.39, fillColor: 0xd8efff, fill: 0.45 },
    dusk:       { keyColor: 0xffa894, key: 0.56, rimColor: 0xc28cff, rim: 0.48, fillColor: 0x9aa8dc, fill: 0.58 },
    night:      { keyColor: 0xffe2bc, key: 0.72, rimColor: 0x48d8ff, rim: 0.92, fillColor: 0x8cc8e8, fill: 0.72 },
  };
  function syncLights() {
    const active = params || isMeetShot(shot);
    const rig = SHOWROOM_LIGHTS[RENDER.lookPreset] ?? SHOWROOM_LIGHTS.night;
    // Keep lights permanently visible so Three.js never recompiles shaders when switching time-of-day or shot.
    key.color.setHex(rig.keyColor);
    rim.color.setHex(rig.rimColor);
    fill.color.setHex(rig.fillColor);
    key.intensity = active ? rig.key * (shot === 'online' ? 2.5 : 1) : 0;
    rim.intensity = active ? rig.rim : 0;
    fill.intensity = active ? rig.fill * (shot === 'online' ? 6 : 1) : 0;
  }
  syncLights();
  if (params) {
    const stage = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.6, .12, 80),
      new THREE.MeshStandardMaterial({ color: 0x3a4350, roughness: .34, metalness: .14 }));
    stage.position.y = .06;
    stage.receiveShadow = true;
    scene.add(stage);
  }
  prepareSunMeshes(scene);
  scene.add(camera);
  let garageBay: ReturnType<typeof buildGarageBay> | null = null;
  function ensureGarageBay() {
    if (!garageBay && !params) {
      garageBay = buildGarageBay(scene, RENDER.gfxPreset === 'low', camera);
      garageBay.setCar(preview);
    }
    return garageBay;
  }
  const prevCamPos = new THREE.Vector3();
  let prevTargetY = 0;
  let camTracked = false;
  const fx = (createdFx = createPostFx(renderer, scene, camera));
  const glide = params ? null : carTransition(fx.composer);
  const caption = (createdCaption = document.createElement('div'));
  caption.textContent = `${getCarModel(resolved.car.model).name} · ${resolved.paint.finish}`;
  caption.style.cssText = 'position:fixed;left:32px;top:28px;color:#fff;font:600 22px system-ui;text-shadow:0 1px 5px #234';
  if (params) document.body.append(caption);
  const hint = document.getElementById('hint');
  const oldHint = hint?.innerHTML ?? ''; if (hint) hint.innerHTML = '';
  const target = origin.clone().setY(params ? .65 : origin.y + 1.13);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const start = performance.now();
  let idleSince = performance.now();
  let wasIdle = false;
  const setIdle = (next: boolean) => {
    if (wasIdle === next) return;
    wasIdle = next;
    onIdle?.(next);
  };
  const wake = () => { idleSince = performance.now(); setIdle(false); };
  const current = [...shots.title], from = [...current];
  let move = 0, carId = resolved.car.id;
  let dragging = false, dragId = -1, lastX = 0, lastY = 0;
  let dragYaw = 0, targetDragYaw = 0, dragPitch = 0, targetDragPitch = 0, dragZoom = 0, targetDragZoom = 0;
  let prevFrame = performance.now();
  const targetShot = (s: keyof typeof shots, f: GarageFocus) => (s === 'picker' || s === 'garage') ? garageShots[f] : shots[s];
  // Build the two neighbouring models in spare frames so first-time selection
  // does not have to generate their body and wheel geometry on the input path.
  const structModsKeyOf = (mods: CarMods) => {
    const fam = isTunerPattern(mods.livery) ? 'tuner' : mods.livery === 'clean' ? 'clean' : `crew:${mods.livery}`;
    return `${mods.wing}|${mods.bodyKit ?? 'stock'}|${mods.rim ?? ''}|${mods.tyreWall ?? 'stock'}|${fam}|${mods.crewNumber ?? ''}`;
  };
  const spares = new Map<string, { visual: typeof visual; structModsKey: string }>();
  const deferredDisposals: THREE.Group[] = [];
  function deferDispose(root: THREE.Group) {
    deferredDisposals.push(root);
  }
  function flushDisposals() {
    while (deferredDisposals.length) disposeScene(deferredDisposals.pop()!);
  }
  let disposed = false;
  const isPaused = () => pauseLatch.paused;
  let currentPaint = resolved.paint;
  let currentModsKey = JSON.stringify(resolved.mods);
  let currentStructModsKey = structModsKeyOf(resolved.mods);
  let warmup = 0;
  let warmDelay = 0;
  function warmNeighbours(delay = 0) {
    if (params || isPaused()) return;
    if (warmDelay) { window.clearTimeout(warmDelay); warmDelay = 0; }
    if (warmup) { window.cancelIdleCallback(warmup); warmup = 0; }
    const index = ROSTER.indexOf(carId);
    const neighbours = [-1, 1].map(step => ROSTER[(index + step + ROSTER.length) % ROSTER.length]);
    for (const [id, spare] of spares) {
      if (!neighbours.includes(id) || spare.structModsKey !== currentStructModsKey) {
        deferDispose(spare.visual.root);
        spares.delete(id);
      }
    }
    const id = neighbours.find(id => id !== carId && !spares.has(id));
    if (!id || !window.requestIdleCallback) return;
    const schedule = () => {
      warmDelay = 0;
      const mods = JSON.parse(currentModsKey) as CarMods;
      const modsStructKey = currentStructModsKey;
      warmup = window.requestIdleCallback(() => {
        warmup = 0;
        if (disposed || modsStructKey !== currentStructModsKey) return;
        spares.set(id, {
          visual: getCarModel(getCar(id).model).build(currentPaint, mods),
          structModsKey: modsStructKey,
        });
        warmNeighbours();
      });
    };
    if (delay > 0) warmDelay = window.setTimeout(schedule, delay);
    else schedule();
  }
  warmNeighbours();

  // Incrementally warm extra livery/crew/tyre shader variants one unique material at a time
  // once the player enters Bay 07 (never during Title or Home, so menu navigation never stalls).
  let garageWarmupGroup: THREE.Group | null = null;
  let garageWarmed = false;
  let garageWarmQueue: THREE.Mesh[] | null = null;
  let garageWarmDelay = 0;
  let garageWarmIdle = 0;
  function ensureWarmupGroup() {
    if (garageWarmupGroup) return garageWarmupGroup;
    const group = new THREE.Group();
    const model = getCarModel('arcade-coupe');
    const tuner = resolveLoadout({ carId: 'shinkai-rs', slots: { livery: 'livery:stripes', tyreWall: 'tyre:tread7' } });
    const crew = resolveLoadout({ carId: 'shinkai-rs', slots: { livery: `livery:${CREWS[0].id}` } });
    group.add(model.build(tuner.paint, tuner.mods).root, model.build(crew.paint, crew.mods).root);
    garageWarmupGroup = group;
    return group;
  }
  function compileInGarageContext(target: THREE.Object3D) {
    const bay = ensureGarageBay();
    if (!bay) return;
    const wasMeeting = isMeetShot(shot);
    const prevShadow = renderer.shadowMap.enabled;
    if (wasMeeting) {
      stageKit?.setVisible(false);
      bay.setVisible(true);
    }
    const prevTarget = renderer.getRenderTarget();
    key.intensity = rim.intensity = fill.intensity = 0;
    renderer.shadowMap.enabled = false;
    renderer.setRenderTarget(fx.composer.renderTarget1);
    renderer.compile(target, camera, scene);
    renderer.setRenderTarget(prevTarget);
    renderer.shadowMap.enabled = prevShadow;
    if (wasMeeting) {
      bay.setVisible(false);
      stageKit?.setVisible(true);
    }
    syncLights();
  }
  function runNextWarmStep(): boolean {
    if (params || disposed || isPaused() || garageWarmed) return false;
    if (isMeetShot(shot)) return false;
    if (dragging) return true;
    if (!garageWarmQueue) {
      const extra = ensureWarmupGroup();
      const seen = new Set<THREE.Material>();
      garageWarmQueue = [];
      extra.traverse(o => {
        if (!(o instanceof THREE.Mesh)) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        if (mats.some(m => !seen.has(m))) {
          for (const m of mats) seen.add(m);
          garageWarmQueue!.push(o);
        }
      });
      return garageWarmQueue.length > 0;
    }
    const nextMesh = garageWarmQueue.shift();
    if (nextMesh) {
      compileInGarageContext(nextMesh);
      if (garageWarmQueue.length > 0) return true;
    }
    garageWarmed = true;
    return false;
  }
  function scheduleGarageWarmup(delay = 250) {
    if (params || disposed || isPaused() || garageWarmed) return;
    if (garageWarmDelay) { window.clearTimeout(garageWarmDelay); garageWarmDelay = 0; }
    if (garageWarmIdle) { window.cancelIdleCallback(garageWarmIdle); garageWarmIdle = 0; }
    const step = () => {
      garageWarmDelay = 0;
      const tick = () => {
        garageWarmIdle = 0;
        if (runNextWarmStep() && !disposed && !isPaused()) {
          garageWarmDelay = window.setTimeout(step, 90);
        }
      };
      if (window.requestIdleCallback) {
        garageWarmIdle = window.requestIdleCallback(tick, { timeout: 600 });
      } else {
        tick();
      }
    };
    if (delay > 0) garageWarmDelay = window.setTimeout(step, delay);
    else step();
  }
  let pending: ReturnType<typeof resolveLoadout> | undefined;
  let selectedAt = 0;
  const setShot = (next: Shot) => {
    wake();
    if (shot === next) return;
    if (shot === 'online') online.clear();
    visual.root.visible = next !== 'online';
    if (stageKit) stageKit.heroShadow.visible = next !== 'online';
    const meeting = isMeetShot(next);
    if (meeting) {
      garageBay?.setVisible(false);
      stageKit?.setVisible(true);
      setEnvironmentSkyVisible(true);
      markStageReflection();
    } else {
      stageKit?.setVisible(false);
      setEnvironmentSkyVisible(false);
      const bay = ensureGarageBay();
      bay?.setCar(preview);
      bay?.setVisible(true);
      markGarageReflection();
      if (!garageWarmed) scheduleGarageWarmup(350);
    }
    shadowDirty = true;
    current[0] += dragYaw;
    current[1] += dragZoom;
    current[2] += dragPitch;
    dragYaw = targetDragYaw = 0;
    dragPitch = targetDragPitch = 0;
    dragZoom = targetDragZoom = 0;
    shot = next;
    syncLights();
    current.forEach((v, i) => from[i] = v);
    move = performance.now();
  };
  const setFocus = (nextFocus: GarageFocus) => {
    wake();
    const needsReset = focus !== nextFocus || Math.abs(targetDragYaw) > 0.001 || Math.abs(targetDragPitch) > 0.001 || Math.abs(targetDragZoom) > 0.001;
    if (!needsReset) return;
    current[0] += dragYaw;
    current[1] += dragZoom;
    current[2] += dragPitch;
    dragYaw = targetDragYaw = 0;
    dragPitch = targetDragPitch = 0;
    dragZoom = targetDragZoom = 0;
    focus = nextFocus;
    current.forEach((v, i) => from[i] = v);
    move = performance.now();
  };
  // Fit the full car through a complete orbit, using the limiting horizontal/vertical FOV.
  const bounds = new THREE.Box3();
  const size = new THREE.Vector3();
  let distance = 8.2;
  const fit = () => {
    if (!params) return;
    bounds.setFromObject(visual.root).getSize(size);
    const radius = Math.hypot(size.x, size.z) / 2;
    const vertical = THREE.MathUtils.degToRad(camera.fov) / 2;
    const horizontal = Math.atan(Math.tan(vertical) * camera.aspect);
    distance = Math.max(8.2, radius * 1.15 / Math.sin(Math.min(vertical, horizontal)));
  };
  fit();
  const install = (next: ReturnType<typeof resolveLoadout>) => {
    const { car, paint, mods } = next;
    const modsKey = JSON.stringify(mods);
    const nextStructModsKey = structModsKeyOf(mods);
    const paintChanged = paint.base !== currentPaint.base || paint.finish !== currentPaint.finish
      || paint.accent !== currentPaint.accent || paint.flop !== currentPaint.flop || modsKey !== currentModsKey;
    const inPlace = car.id === carId && nextStructModsKey === currentStructModsKey
      && updateCarVisual(visual, paint, getCarModel(car.model).style, mods);
    if (inPlace) {
      if (paintChanged) {
        currentPaint = paint;
        currentModsKey = modsKey;
        stageKit?.setHero(carId, paint.base, visual);
        markGarageReflection();
        caption.textContent = `${getCarModel(car.model).name} · ${paint.finish}`;
      }
      preview = next;
      garageBay?.setCar(preview);
      return;
    }

    const carChanged = car.id !== carId;
    const structChanged = nextStructModsKey !== currentStructModsKey;
    const oldVisual = visual;
    scene.remove(oldVisual.root);
    if (params || !carChanged) {
      deferDispose(oldVisual.root);
    } else {
      const prevSpare = spares.get(carId);
      if (prevSpare) deferDispose(prevSpare.visual.root);
      spares.set(carId, { visual: oldVisual, structModsKey: currentStructModsKey });
    }
    const cached = spares.get(car.id);
    spares.delete(car.id);
    if (cached && cached.structModsKey === nextStructModsKey
      && updateCarVisual(cached.visual, paint, getCarModel(car.model).style, mods)) {
      visual = cached.visual;
    } else {
      if (cached) deferDispose(cached.visual.root);
      visual = getCarModel(car.model).build(paint, mods);
    }
    currentPaint = paint;
    currentModsKey = modsKey;
    carId = car.id;
    currentStructModsKey = nextStructModsKey;
    stageKit?.setHero(carId, paint.base, visual);
    if (carChanged || structChanged) warmNeighbours(structChanged ? 150 : 0);
    preview = next;
    garageBay?.setCar(preview);
    markGarageReflection();
    place();
    prepareSunMeshes(visual.root);
    if (isMeetShot(shot) || Boolean(params)) shadowDirty = true;
    caption.textContent = `${getCarModel(car.model).name} · ${paint.finish}`;
    fit();
  };
  const setCar = (next: CarLoadout) => {
    const selection = resolveLoadout(next);
    pending = undefined;
    if (selection.car.id !== carId && !!(shot === 'picker' || shot === 'garage') && !reduced.matches) {
      selectedAt = performance.now();
      pending = selection;
    } else install(selection);
  };
  function switchCar(selection: ReturnType<typeof resolveLoadout>) {
    const delta = ROSTER.indexOf(selection.car.id) - ROSTER.indexOf(carId);
    const wrapped = Math.abs(delta) > ROSTER.length / 2;
    glide?.begin(Math.sign(delta) * (wrapped ? -1 : 1), selectedAt);
    install(selection);
    pending = undefined;
  }
  const uiOrbitBlock = '.picker-panel, .cards, .primary, .garage-topbar, .work-order, footer, button, input';
  const onPointerDown = (e: PointerEvent) => {
    if (params || (shot !== 'garage' && shot !== 'picker') || e.button !== 0) return;
    const hit = e.target instanceof Element ? e.target : null;
    if (hit?.closest(uiOrbitBlock)) return;
    dragging = true;
    dragId = e.pointerId;
    lastX = e.clientX;
    lastY = e.clientY;
    document.body.style.cursor = 'grabbing';
  };
  const onWheel = (e: WheelEvent) => {
    if (params || isPaused() || (shot !== 'garage' && shot !== 'picker')) return;
    const hit = e.target instanceof Element ? e.target : null;
    if (hit?.closest(uiOrbitBlock)) return;
    const step = e.deltaMode === 1 ? e.deltaY * 24 : e.deltaMode === 2 ? e.deltaY * 240 : e.deltaY;
    if (step === 0) return;
    e.preventDefault();
    wake();
    targetDragZoom = THREE.MathUtils.clamp(targetDragZoom + step * 0.0045, -2.2, 1.55);
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!dragging || e.pointerId !== dragId) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    targetDragYaw -= dx * 0.0065;
    targetDragPitch = THREE.MathUtils.clamp(targetDragPitch + dy * 0.0055, -0.35, 1.15);
  };
  const stopDrag = () => {
    if (!dragging) return;
    dragging = false;
    dragId = -1;
    document.body.style.cursor = '';
    markGarageReflection();
  };
  window.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', stopDrag);
  window.addEventListener('pointercancel', stopDrag);
  window.addEventListener('blur', stopDrag);
  window.addEventListener('wheel', onWheel, { passive: false });

  let angle = 0.88, last = performance.now(), raf = 0, garageReflTick = 0;
  let lastRenderMs = performance.now(), throttleTimer = 0;
  const THROTTLE_FRAME_MS = 83;
  function clearThrottleTimer() {
    if (throttleTimer) { window.clearTimeout(throttleTimer); throttleTimer = 0; }
  }
  function scheduleThrottleKick(delay: number) {
    clearThrottleTimer();
    throttleTimer = window.setTimeout(() => {
      throttleTimer = 0;
      if (disposed || isPaused() || pauseLatch.powerMode !== 'throttled') return;
      if (!raf) raf = requestAnimationFrame(frame);
    }, delay);
  }
  function scheduleNextFrame(now: number) {
    if (disposed || isPaused()) return;
    if (pauseLatch.powerMode === 'throttled') {
      const elapsed = Math.max(0, now - lastRenderMs);
      scheduleThrottleKick(Math.max(16, THROTTLE_FRAME_MS - elapsed));
      return;
    }
    if (!raf) raf = requestAnimationFrame(frame);
  }
  const frame = (now: number) => {
    raf = 0;
    if (disposed || isPaused()) { clearThrottleTimer(); return; }
    if (pauseLatch.powerMode === 'throttled') {
      const elapsed = now - lastRenderMs;
      if (elapsed < THROTTLE_FRAME_MS) {
        scheduleThrottleKick(Math.max(16, THROTTLE_FRAME_MS - elapsed));
        return;
      }
    }
    if (stageKit && stageKit.low !== (RENDER.gfxPreset === 'low')) {
      releaseStage();
      stageKit = buildCarMeetStage(scene, RENDER.gfxPreset === 'low', camera);
      prepareSunMeshes(stageKit.stage);
      stageKit.setHero(carId,currentPaint.base,visual);
      stageKit.heroShadow.visible = shot !== 'online';
      stageKit.setVisible(isMeetShot(shot));
      shadowDirty = true;
    }
    if (garageBay && garageBay.low !== (RENDER.gfxPreset === 'low')) {
      const wasVisible = garageBay.root.visible;
      garageBay.dispose();
      disposeScene(garageBay.root);
      garageBay = buildGarageBay(scene, RENDER.gfxPreset === 'low', camera);
      garageBay.setCar(preview);
      garageBay.setVisible(wasVisible);
      garageWarmed = false;
      garageWarmQueue = null;
      if (wasVisible) scheduleGarageWarmup(250);
    }
    const frameDt = Math.min(0.05, Math.max(0.001, (now - prevFrame) / 1000));
    prevFrame = now;
    const damp = 1 - Math.exp(-14 * frameDt);
    dragYaw = THREE.MathUtils.lerp(dragYaw, targetDragYaw, damp);
    dragPitch = THREE.MathUtils.lerp(dragPitch, targetDragPitch, damp);
    dragZoom = THREE.MathUtils.lerp(dragZoom, targetDragZoom, damp);
    const still = reduced.matches || (shot === 'online' && document.documentElement.classList.contains('reduced-motion'));
    const idle = !params && !reduced.matches && (shot === 'home' || shot === 'title') && now - idleSince >= 8000;
    setIdle(idle);
    if (params) {
      angle += Math.min(.05, (now - last) / 1000) * .12;
      last = now;
      camera.position.set(Math.sin(angle) * distance, target.y + distance * .32, Math.cos(angle) * distance);
    } else if (shot === 'online') {
      online.frame(now, still);
    } else {
      const meeting = shot === 'home' || shot === 'title';
      const dest = targetShot(shot, focus);
      const t = reduced.matches ? 1 : THREE.MathUtils.clamp((now - move) / (meeting ? 760 : 420), 0, 1);
      const ease = 1 - (1 - t) ** 3;
      const dAng = ((dest[0] - from[0] + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
      current[0] = from[0] + dAng * ease;
      for (let i = 1; i < current.length; i++) {
        current[i] = THREE.MathUtils.lerp(from[i], dest[i], ease);
      }
      const phase = (now - start) * Math.PI / 20000;
      const drift = meeting && !reduced.matches ? 1 : 0;
      const inGarage = !meeting;
      angle = yaw + current[0] + (inGarage ? dragYaw : 0) + drift * .088 * Math.sin(phase);
      const aspectScale = inGarage ? Math.min(1.22, Math.max(1, 16 / 9 / camera.aspect)) : Math.max(1, 16 / 9 / camera.aspect);
      const baseDistance = (current[1] - drift * .21 * Math.sin(phase * 2)) * aspectScale;
      distance = inGarage
        ? THREE.MathUtils.clamp((current[1] + dragZoom) * aspectScale, 3.4, Math.max(7.85, baseDistance))
        : baseDistance;
      const camY = inGarage
        ? THREE.MathUtils.clamp(origin.y + current[2] + dragPitch, 0.42, 3.6)
        : origin.y + current[2] + drift * .135 * Math.cos(phase);
      camera.position.set(origin.x + Math.sin(angle) * distance, camY, origin.z + Math.cos(angle) * distance);
      camera.setViewOffset(innerWidth, innerHeight, -innerWidth * current[3], 0, innerWidth, innerHeight);
    }
    const inGarage = !params && (shot === 'picker' || shot === 'garage');
    if (!params) {
      target.y = origin.y + current[4] + current[5] * (Math.max(1, 16 / 9 / camera.aspect) - 1);
      const boost = visual.underglowMat.userData.boost;
      const meetGlow = 0.08 + 0.92 * Math.min(1, RENDER.nightGlow);
      visual.underglowMat.opacity = inGarage
        ? Math.min(focus === 'underglow' ? .48 : .24, RENDER.carUnderglowOpacity * boost * (focus === 'underglow' ? .6 : .32))
        : Math.min(.34, .14 * boost) * meetGlow;
    }
    const sec = still ? 0 : (now - start) / 1000;
    stageKit?.update(sec);
    garageBay?.update(sec);
    if (shot !== 'online') camera.lookAt(target);
    if (inGarage && garageBay) {
      const moved = !camTracked || prevCamPos.distanceToSquared(camera.position) > 1e-8 || Math.abs(target.y - prevTargetY) > 1e-5;
      if (moved) {
        camTracked = true;
        prevCamPos.copy(camera.position);
        prevTargetY = target.y;
        // Update subtle epoxy reflection at half rate while dragging so orbiting stays smooth.
        if (pauseLatch.powerMode !== 'throttled' && (!dragging || (garageReflTick++ & 1) === 0)) {
          garageBay.markReflectionDirty();
        }
      }
    }
    if (shadowDirty) {
      if (inGarage) renderer.shadowMap.enabled = false;
      else {
        updateSunShadow(renderer, visual.root);
        renderer.shadowMap.needsUpdate = true;
      }
      shadowDirty = false;
    }
    const animate = inGarage && !reduced.matches;
    glide?.frame(now, animate);
    fx.composer.render();
    flushDisposals();
    if (pending) {
      if (animate) glide?.remember();
      switchCar(pending);
    }
    lastRenderMs = now;
    scheduleNextFrame(now);
  };
  const setLook = (next: LookPresetId) => {
    if (RENDER.lookPreset === next) return;
    applyLookPreset(next, renderer, fx.bloom);
    syncLights();
    if (isMeetShot(shot)) {
      stageKit?.refreshLook();
    } else {
      garageBay?.refreshLook();
    }
    shadowDirty = true;
  };
  function syncPause(wasPaused: boolean) {
    const nowPaused = isPaused();
    if (nowPaused && !wasPaused) {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      clearThrottleTimer();
      if (warmDelay) { window.clearTimeout(warmDelay); warmDelay = 0; }
      if (warmup) { window.cancelIdleCallback(warmup); warmup = 0; }
      if (garageWarmDelay) { window.clearTimeout(garageWarmDelay); garageWarmDelay = 0; }
      if (garageWarmIdle) { window.cancelIdleCallback(garageWarmIdle); garageWarmIdle = 0; }
    } else if (!nowPaused && wasPaused) {
      prevFrame = performance.now();
      last = prevFrame;
      markStageReflection();
      markGarageReflection();
      if (!raf && !throttleTimer) raf = requestAnimationFrame(frame);
      if (shot === 'picker' || shot === 'garage') {
        if (!garageWarmed) scheduleGarageWarmup(250);
      }
    }
  }
  const setPaused = (nextPaused: boolean) => {
    if (disposed) return;
    const wasPaused = isPaused();
    if (!pauseLatch.setOpaquePaused(nextPaused)) return;
    clearThrottleTimer();
    syncPause(wasPaused);
  };
  const setPowerMode = (mode: PowerMode) => {
    if (disposed) return;
    const wasPaused = isPaused();
    if (!pauseLatch.setPowerMode(mode)) return;
    clearThrottleTimer();
    const nowPaused = isPaused();
    if (wasPaused !== nowPaused) {
      syncPause(wasPaused);
      return;
    }
    if (nowPaused) return;
    if (mode === 'active') {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      prevFrame = performance.now();
      last = prevFrame;
      stageKit?.markReflectionDirty();
      garageBay?.markReflectionDirty();
      if (!raf) raf = requestAnimationFrame(frame);
    } else if (!raf) {
      scheduleNextFrame(performance.now());
    }
  };
  const resize = () => {
    renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix(); fit(); fx.resize(innerWidth, innerHeight);
    markStageReflection();
    markGarageReflection();
  };
  window.addEventListener('resize', resize); raf = requestAnimationFrame(frame);
  return { scene, online, get visual() { return visual; }, get shot() { return shot; }, camera, setCar, setShot, setFocus, setLook, setPaused, setPowerMode, wake, dispose() {
    if (disposed) return; disposed = true;
    online.clear();
    setIdle(false);
    renderer.shadowMap.autoUpdate = true;
    clearThrottleTimer();
    cancelAnimationFrame(raf); window.removeEventListener('resize', resize); caption.remove();
    window.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', stopDrag);
    window.removeEventListener('pointercancel', stopDrag);
    window.removeEventListener('blur', stopDrag);
    window.removeEventListener('wheel', onWheel);
    document.body.style.cursor = '';
    if (hint) hint.innerHTML = oldHint;
    if (warmDelay) window.clearTimeout(warmDelay);
    if (warmup) window.cancelIdleCallback(warmup);
    if (garageWarmDelay) window.clearTimeout(garageWarmDelay);
    if (garageWarmIdle) window.cancelIdleCallback(garageWarmIdle);
    for (const spare of spares.values()) disposeScene(spare.visual.root);
    spares.clear();
    flushDisposals();
    if (garageWarmupGroup) {
      disposeScene(garageWarmupGroup);
      garageWarmupGroup = null;
    }
    releaseStage();
    if (garageBay) {
      garageBay.dispose();
      disposeScene(garageBay.root);
    }
    glide?.dispose();
    fx.dispose(); disposeEnvironment(); disposeCityBuild(); disposeScene(scene); clearCarMaterials();
    restoreRuntimeConfig(configSnapshot, { renderOnly: true });
  } };
  } catch (error) {
    renderer.shadowMap.autoUpdate = prevShadowAutoUpdate;
    createdCaption?.remove();
    if (createdStageKit) {
      createdStageKit.dispose();
      disposeScene(createdStageKit.stage);
    }
    createdFx?.dispose();
    if (envBuilt) {
      disposeEnvironment();
      disposeCityBuild();
    }
    if (createdScene) disposeScene(createdScene);
    clearCarMaterials();
    restoreRuntimeConfig(configSnapshot, { renderOnly: true });
    throw error;
  }
}
