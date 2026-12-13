import * as THREE from 'three';
import { getCar, ROSTER } from './cars';
import { carTransition } from '../render/carTransition';
import { getCarModel } from './models';
import { resolveLoadout, type CarLoadout } from './customization';
import { clearCarMaterials } from './carMesh';
import { disposeScene } from '../game/Game';
import { disposeEnvironment, buildEnvironment, prepareSunMeshes, updateSunShadow } from '../render/environment';
import { LOOK_PRESETS } from '../render/lookPresets';
import { RENDER } from '../render/renderConfig';
import { overlook, parkingPier } from '../render/bayOverlook';
import { modelBackdrop } from '../render/modelBackdrop';
import { disposeCityBuild } from '../render/city';
import { createPostFx } from '../render/postfx';
import { getTrackDef } from '../tracks/registry';

// Horizontal orbit angle, distance, height above deck and horizontal framing.
const shots = {
  title: [0.66, 7.25, 1.06, .155],
  home: [0.84, 7.40, 1.28, .15],
  picker: [1.02, 7.85, 1.36, .16],
  garage: [0.78, 7.85, 1.32, .15],
};
export type Shot = keyof typeof shots;

/** One preview on the app renderer. A URL opens the standalone, centred version. */
export function createShowroom(renderer: THREE.WebGLRenderer, initial: string | CarLoadout, onIdle?: (idle: boolean) => void) {
  const params = typeof initial === 'string' ? new URLSearchParams(initial) : null;
  const loadout = typeof initial === 'string'
    ? { carId: params!.get('car') ?? 'default', slots: { paint: params!.get('paint') ?? '' } } : initial;
  const resolved = resolveLoadout(loadout);
  if (!params) {
    RENDER.lookPreset = 'daylight';
    Object.assign(RENDER, LOOK_PRESETS.daylight);
  }
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 7000);
  buildEnvironment(scene, getTrackDef(params ? 'legacy' : 'c1-shinkai-bay').build());
  const origin = params ? new THREE.Vector3(0, .12, 0) : overlook;
  const yaw = -.82;
  const meetGroup = params ? null : parkingPier(scene);
  let modelName = resolved.car.name;
  let visual = getCarModel(resolved.car.model).build(resolved.paint, resolved.mods);
  function place() {
    visual.root.position.copy(origin);
    visual.root.rotation.y = params ? 0 : yaw;
    scene.add(visual.root);
  }
  place();
  if (params) {
    const stage = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.6, .12, 80),
      new THREE.MeshStandardMaterial({ color: 0x667582, roughness: .6 }));
    stage.position.y = .06;
    stage.receiveShadow = true;
    scene.add(stage);
  }
  prepareSunMeshes(scene);
  scene.add(camera);
  const backdrop = params ? null : modelBackdrop(camera);
  const fx = createPostFx(renderer, scene, camera);
  const glide = params ? null : carTransition(fx.composer);
  const caption = document.createElement('div');
  caption.textContent = `${getCarModel(resolved.car.model).name} · ${resolved.paint.finish}`;
  caption.style.cssText = 'position:fixed;left:32px;top:28px;color:#fff;font:600 22px system-ui;text-shadow:0 1px 5px #234';
  if (params) document.body.append(caption);
  const hint = document.getElementById('hint');
  const oldHint = hint?.innerHTML ?? ''; if (hint) hint.innerHTML = '';
  const target = origin.clone().setY(params ? .65 : origin.y + .87);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let wheel = visual.frontPivots[0];
  const detail = new THREE.Vector3();
  let idleSince = performance.now();
  let wasIdle = false;
  const setIdle = (next: boolean) => {
    if (wasIdle === next) return;
    wasIdle = next;
    onIdle?.(next);
  };
  const wake = () => { idleSince = performance.now(); setIdle(false); };
  // Local car coordinates, with a short dolly within each cut. The fourth cut returns to the bay.
  function commercial(elapsed: number) {
    const cut = Math.floor(elapsed / 4800) % 4;
    const t = elapsed % 4800 / 4800;
    if (cut === 0) {
      detail.copy(wheel.position);
      camera.position.copy(detail);
      camera.position.x += 2.14;
      camera.position.y += .18 + .22 * t;
      camera.position.z += .96 - .66 * t;
    } else if (cut === 1) {
      camera.position.set(3.8 + .8 * t, 1.24, -4.7);
      detail.set(0, .86, -.48);
    } else if (cut === 2) {
      camera.position.set(1.85 - .74 * t, 1.48, 4.05);
      detail.set(.3, .81, 1.6);
    } else {
      camera.position.set(5.35, 1.14 + .62 * t, 5.23);
      detail.set(0, .83, 0);
    }
    visual.root.localToWorld(camera.position);
    visual.root.localToWorld(detail);
    camera.setViewOffset(innerWidth, innerHeight, -innerWidth * .16, 0, innerWidth, innerHeight);
  }
  let shot: Shot = 'title';
  const current = [...shots.title], from = [...current];
  let move = 0, carId = resolved.car.id;
  // Build the two neighbouring models in spare frames so first-time selection
  // does not have to generate their body and wheel geometry on the input path.
  const spares = new Map<string, typeof visual>();
  let currentPaint = resolved.paint;
  let currentModsKey = JSON.stringify(resolved.mods);
  let warmup = 0;
  function warmNeighbours() {
    if (params) return;
    if (warmup) window.cancelIdleCallback(warmup);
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
    const mods = JSON.parse(currentModsKey);
    warmup = window.requestIdleCallback(() => {
      spares.set(id, getCarModel(getCar(id).model).build(currentPaint, mods));
      warmNeighbours();
    });
  }
  warmNeighbours();
  let pending: ReturnType<typeof resolveLoadout> | undefined;
  let selectedAt = 0;
  const setShot = (next: Shot) => {
    wake();
    if (meetGroup) meetGroup.visible = next === 'title' || next === 'home';
    if (backdrop) {
      backdrop.panel.visible = next === 'picker' || next === 'garage';
      if (backdrop.panel.visible) backdrop.select(modelName);
    }
    if (shot === next) return;
    shot = next;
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
  const install = ({ car, paint, mods }: ReturnType<typeof resolveLoadout>) => {
    scene.remove(visual.root);
    const modsKey = JSON.stringify(mods);
    if (paint.base !== currentPaint.base || paint.finish !== currentPaint.finish || paint.accent !== currentPaint.accent || modsKey !== currentModsKey) {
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
    warmNeighbours();
    modelName = car.name;
    if (backdrop?.panel.visible) backdrop.select(modelName);
    wheel = visual.frontPivots[0];
    place();
    prepareSunMeshes(visual.root);
    caption.textContent = `${getCarModel(car.model).name} · ${paint.finish}`;
    fit();
  };
  const setCar = (next: CarLoadout) => {
    const selection = resolveLoadout(next);
    pending = undefined;
    if (selection.car.id !== carId && backdrop?.panel.visible && !reduced.matches) {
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
  let angle = 0.88, last = performance.now(), raf = 0, disposed = false;
  const frame = (now: number) => {
    if (disposed) return;
    const idle = !params && !reduced.matches && (shot === 'home' || shot === 'title') && now - idleSince >= 8000;
    setIdle(idle);
    if (idle) {
      commercial(now - idleSince - 8000);
    } else if (params) {
      angle += Math.min(.05, (now - last) / 1000) * .12;
      last = now;
      camera.position.set(Math.sin(angle) * distance, target.y + distance * .32, Math.cos(angle) * distance);
    } else {
      const t = reduced.matches ? 1 : THREE.MathUtils.clamp((now - move) / 180, 0, 1);
      for (let i = 0; i < current.length; i++) {
        current[i] = THREE.MathUtils.lerp(from[i], shots[shot][i], 1 - (1 - t) ** 3);
      }
      angle = yaw + current[0] + (reduced.matches ? 0 : .045 * Math.sin(now / 4100));
      distance = current[1] * Math.max(1, 16 / 9 / camera.aspect);
      camera.position.set(origin.x + Math.sin(angle) * distance, origin.y + current[2], origin.z + Math.cos(angle) * distance);
      camera.setViewOffset(innerWidth, innerHeight, -innerWidth * current[3], 0, innerWidth, innerHeight);
      if (backdrop?.panel.visible) backdrop.frame(current[3]);
    }
    camera.lookAt(idle ? detail : target);
    updateSunShadow(renderer, visual.root);
    const animate = !!backdrop?.panel.visible && !reduced.matches;
    if (pending && (!animate || !glide?.blending)) switchCar(pending);
    glide?.frame(now, animate);
    fx.composer.render();
    if (animate) glide?.remember(!!pending);
    // Only a mid-glide reversal needs a fresh composite before switching.
    if (pending) switchCar(pending);
    raf = requestAnimationFrame(frame);
  };
  const resize = () => {
    renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix(); fit(); fx.resize(innerWidth, innerHeight);
  };
  window.addEventListener('resize', resize); raf = requestAnimationFrame(frame);
  return { scene, get visual() { return visual; }, camera, setCar, setShot, wake, dispose() {
    if (disposed) return; disposed = true;
    setIdle(false);
    cancelAnimationFrame(raf); window.removeEventListener('resize', resize); caption.remove();
    if (hint) hint.innerHTML = oldHint;
    if (warmup) window.cancelIdleCallback(warmup);
    for (const spare of spares.values()) disposeScene(spare.root);
    spares.clear();
    glide?.dispose();
    backdrop?.dispose();
    fx.dispose(); disposeEnvironment(); disposeCityBuild(); disposeScene(scene); clearCarMaterials();
  } };
}
