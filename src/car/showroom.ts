import * as THREE from 'three';
import { getCar, ROSTER } from './cars';
import { carTransition } from '../render/carTransition';
import { getCarModel } from './models';
import { resolveLoadout, type CarLoadout } from './customization';
import { clearCarMaterials } from './carMesh';
import { disposeScene } from '../game/Game';
import { applyLookPreset, disposeEnvironment, buildEnvironment, prepareSunMeshes, setEnvironmentSkyVisible, updateSunShadow } from '../render/environment';
import { LOOK_PRESET_IDS, LOOK_PRESETS, type LookPresetId } from '../render/lookPresets';
import { RENDER } from '../render/renderConfig';
import { carMeetOrigin, carMeetYaw, buildCarMeetStage } from '../render/carMeetStage';
import { buildGarageBay } from '../render/garageBay';
import { disposeCityBuild } from '../render/city';
import { createPostFx } from '../render/postfx';

// Horizontal orbit angle, distance, height above deck, horizontal framing, look-at height,
// and extra look-at lift per unit of narrowness (meet shots pull back on narrow windows and would show mostly floor).
const shots = {
  title: [0.76, 6.94, 1.25, .153, 1.42, 1.3],
  home: [0.91, 7.08, 1.33, .152, 1.38, 1.3],
  picker: [0.76, 6.25, 1.26, .145, .82, 0],
  garage: [0.76, 6.25, 1.26, .145, .82, 0],
};
export type Shot = keyof typeof shots;
export type GarageFocus = 'overview' | 'paint' | 'wheels' | 'body' | 'headlights' | 'underglow' | 'tune';

const garageShots: Record<GarageFocus, number[]> = {
  overview: [0.76, 6.25, 1.26, 0.145, 0.82, 0],
  paint: [0.76, 6.25, 1.26, 0.145, 0.82, 0],
  wheels: [1.50, 5.45, 0.78, 0.145, 0.58, 0],
  body: [2.44, 6.45, 1.28, 0.145, 0.86, 0],
  headlights: [0.34, 5.45, 0.94, 0.145, 0.68, 0],
  underglow: [0.96, 6.15, 0.78, 0.145, 0.58, 0],
  tune: [0.58, 5.55, 1.18, 0.145, 0.78, 0],
};

/** One preview on the app renderer. A URL opens the standalone, centred version. */
export function createShowroom(renderer: THREE.WebGLRenderer, initial: string | CarLoadout, onIdle?: (idle: boolean) => void) {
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
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 7000);
  buildEnvironment(scene, null, { skipCity: true, skipGround: true });
  renderer.shadowMap.autoUpdate = false;
  let shadowDirty = true;
  const origin = params ? new THREE.Vector3(0, .12, 0) : carMeetOrigin;
  const yaw = carMeetYaw;
  let stageKit = params ? null : buildCarMeetStage(scene, RENDER.gfxPreset === 'low', camera);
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
  function syncLights() {
    const n = Math.min(1, RENDER.nightGlow);
    const gain = params || shot === 'title' || shot === 'home' ? n : 0;
    key.intensity = 1.05 * gain;
    rim.intensity = 1.21 * gain;
    fill.intensity = 1.4 * gain;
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
  const fx = createPostFx(renderer, scene, camera);
  const glide = params ? null : carTransition(fx.composer);
  const caption = document.createElement('div');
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
  let dragYaw = 0, targetDragYaw = 0, dragPitch = 0, targetDragPitch = 0;
  let prevFrame = performance.now();
  const targetShot = (s: Shot, f: GarageFocus) => (s === 'picker' || s === 'garage') ? garageShots[f] : shots[s];
  // Build the two neighbouring models in spare frames so first-time selection
  // does not have to generate their body and wheel geometry on the input path.
  const spares = new Map<string, typeof visual>();
  let currentPaint = resolved.paint;
  let currentModsKey = JSON.stringify(resolved.mods);
  let warmup = 0;
  let warmDelay = 0;
  function warmNeighbours(delay = 0) {
    if (params) return;
    if (warmDelay) { window.clearTimeout(warmDelay); warmDelay = 0; }
    if (warmup) { window.cancelIdleCallback(warmup); warmup = 0; }
    const index = ROSTER.indexOf(carId);
    const neighbours = [-1, 1].map(step => ROSTER[(index + step + ROSTER.length) % ROSTER.length]);
    for (const [id, spare] of spares) {
      if (!neighbours.includes(id)) {
        disposeScene(spare.root);
        spares.delete(id);
      }
    }
    const id = neighbours.find(id => id !== carId && !spares.has(id));
    if (!id || !window.requestIdleCallback) return;
    const schedule = () => {
      warmDelay = 0;
      const mods = JSON.parse(currentModsKey);
      warmup = window.requestIdleCallback(() => {
        warmup = 0;
        spares.set(id, getCarModel(getCar(id).model).build(currentPaint, mods));
        warmNeighbours();
      });
    };
    if (delay > 0) warmDelay = window.setTimeout(schedule, delay);
    else schedule();
  }
  warmNeighbours();
  let pending: ReturnType<typeof resolveLoadout> | undefined;
  let selectedAt = 0;
  const setShot = (next: Shot) => {
    wake();
    const meeting = next === 'title' || next === 'home';
    if (meeting) {
      garageBay?.setVisible(false);
      stageKit?.setVisible(true);
      setEnvironmentSkyVisible(true);
    } else {
      stageKit?.setVisible(false);
      setEnvironmentSkyVisible(false);
      const bay = ensureGarageBay();
      bay?.setCar(preview);
      bay?.setVisible(true);
      bay?.markReflectionDirty();
    }
    shadowDirty = true;
    if (shot === next) return;
    current[0] += dragYaw;
    current[2] += dragPitch;
    dragYaw = targetDragYaw = 0;
    dragPitch = targetDragPitch = 0;
    shot = next;
    syncLights();
    current.forEach((v, i) => from[i] = v);
    move = performance.now();
  };
  const setFocus = (nextFocus: GarageFocus) => {
    wake();
    const needsReset = focus !== nextFocus || Math.abs(targetDragYaw) > 0.001 || Math.abs(targetDragPitch) > 0.001;
    if (!needsReset) return;
    current[0] += dragYaw;
    current[2] += dragPitch;
    dragYaw = targetDragYaw = 0;
    dragPitch = targetDragPitch = 0;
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
    scene.remove(visual.root);
    const modsKey = JSON.stringify(mods);
    const rebuildSpares = paint.base !== currentPaint.base || paint.finish !== currentPaint.finish || paint.accent !== currentPaint.accent || modsKey !== currentModsKey;
    if (rebuildSpares) {
      for (const spare of spares.values()) disposeScene(spare.root);
      spares.clear();
      currentPaint = paint;
      currentModsKey = modsKey;
      disposeScene(visual.root);
    } else if (params) disposeScene(visual.root);
    else spares.set(carId, visual);
    visual = spares.get(car.id) ?? getCarModel(car.model).build(paint, mods);
    spares.delete(car.id);
    carId = car.id;
    stageKit?.setHero(carId,paint.base,visual);
    warmNeighbours(rebuildSpares ? 350 : 0);
    preview = next;
    garageBay?.setCar(preview);
    place();
    prepareSunMeshes(visual.root);
    shadowDirty = true;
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
  const onPointerDown = (e: PointerEvent) => {
    if (params || (shot !== 'garage' && shot !== 'picker') || e.button !== 0) return;
    const hit = e.target instanceof Element ? e.target : null;
    if (hit?.closest('.picker-panel, .cards, .primary, .garage-topbar, footer, button, input')) return;
    dragging = true;
    dragId = e.pointerId;
    lastX = e.clientX;
    lastY = e.clientY;
    document.body.style.cursor = 'grabbing';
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
  };
  window.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', stopDrag);
  window.addEventListener('pointercancel', stopDrag);
  window.addEventListener('blur', stopDrag);

  let angle = 0.88, last = performance.now(), raf = 0, disposed = false;
  const frame = (now: number) => {
    if (disposed) return;
    if (stageKit && stageKit.low !== (RENDER.gfxPreset === 'low')) {
      releaseStage();
      stageKit = buildCarMeetStage(scene, RENDER.gfxPreset === 'low', camera);
      prepareSunMeshes(stageKit.stage);
      stageKit.setHero(carId,currentPaint.base,visual);
      stageKit.setVisible(shot === 'title' || shot === 'home');
      shadowDirty = true;
    }
    if (garageBay && garageBay.low !== (RENDER.gfxPreset === 'low')) {
      const wasVisible = garageBay.root.visible;
      garageBay.dispose();
      disposeScene(garageBay.root);
      garageBay = buildGarageBay(scene, RENDER.gfxPreset === 'low', camera);
      garageBay.setCar(preview);
      garageBay.setVisible(wasVisible);
    }
    const frameDt = Math.min(0.05, Math.max(0.001, (now - prevFrame) / 1000));
    prevFrame = now;
    const damp = 1 - Math.exp(-14 * frameDt);
    dragYaw = THREE.MathUtils.lerp(dragYaw, targetDragYaw, damp);
    dragPitch = THREE.MathUtils.lerp(dragPitch, targetDragPitch, damp);
    const idle = !params && !reduced.matches && (shot === 'home' || shot === 'title') && now - idleSince >= 8000;
    setIdle(idle);
    if (params) {
      angle += Math.min(.05, (now - last) / 1000) * .12;
      last = now;
      camera.position.set(Math.sin(angle) * distance, target.y + distance * .32, Math.cos(angle) * distance);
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
      distance = (current[1] - drift * .21 * Math.sin(phase * 2)) * aspectScale;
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
      visual.underglowMat.opacity = inGarage
        ? Math.min(focus === 'underglow' ? .48 : .24, RENDER.carUnderglowOpacity * boost * (focus === 'underglow' ? .6 : .32)) : Math.min(.34, .14 * boost);
    }
    const sec = reduced.matches ? 0 : (now - start) / 1000;
    stageKit?.update(sec);
    garageBay?.update(sec);
    camera.lookAt(target);
    if (inGarage && garageBay && (!camTracked || prevCamPos.distanceToSquared(camera.position) > 1e-8 || Math.abs(target.y - prevTargetY) > 1e-5)) {
      camTracked = true;
      prevCamPos.copy(camera.position);
      prevTargetY = target.y;
      garageBay.markReflectionDirty();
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
    if (pending) {
      if (animate) glide?.remember();
      switchCar(pending);
    }
    raf = requestAnimationFrame(frame);
  };
  const setLook = (next: LookPresetId) => {
    if (RENDER.lookPreset === next) return;
    applyLookPreset(next, renderer, fx.bloom);
    syncLights();
    stageKit?.refreshLook();
    garageBay?.refreshLook();
    shadowDirty = true;
  };
  const resize = () => {
    renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix(); fit(); fx.resize(innerWidth, innerHeight);
    garageBay?.markReflectionDirty();
  };
  window.addEventListener('resize', resize); raf = requestAnimationFrame(frame);
  return { scene, get visual() { return visual; }, camera, setCar, setShot, setFocus, setLook, wake, dispose() {
    if (disposed) return; disposed = true;
    setIdle(false);
    renderer.shadowMap.autoUpdate = true;
    cancelAnimationFrame(raf); window.removeEventListener('resize', resize); caption.remove();
    window.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', stopDrag);
    window.removeEventListener('pointercancel', stopDrag);
    window.removeEventListener('blur', stopDrag);
    document.body.style.cursor = '';
    if (hint) hint.innerHTML = oldHint;
    if (warmDelay) window.clearTimeout(warmDelay);
    if (warmup) window.cancelIdleCallback(warmup);
    for (const spare of spares.values()) disposeScene(spare.root);
    spares.clear();
    releaseStage();
    if (garageBay) {
      garageBay.dispose();
      disposeScene(garageBay.root);
    }
    glide?.dispose();
    fx.dispose(); disposeEnvironment(); disposeCityBuild(); disposeScene(scene); clearCarMaterials();
  } };
}
