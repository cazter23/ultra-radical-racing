import * as THREE from 'three';
import { getCarModel } from './models';
import { resolveLoadout, type CarLoadout } from './customization';
import { clearCarMaterials } from './carMesh';
import { disposeScene } from '../game/Game';
import { buildEnvironment, disposeEnvironment, prepareSunMeshes, updateSunShadow } from '../render/environment';
import { overlook, parkingPier } from '../render/bayOverlook';
import { disposeCityBuild } from '../render/city';
import { createPostFx } from '../render/postfx';
import { getTrackDef } from '../tracks/registry';

// Horizontal orbit angle, distance, height above deck and horizontal framing.
const shots = {
  title: [0.66, 7.35, 1.15, .155],
  home: [0.86, 7.55, 1.41, .15],
  picker: [1.02, 8.25, 1.64, .15],
  garage: [0.78, 7.85, 1.32, .15],
};
export type Shot = keyof typeof shots;

/** One preview on the app renderer. A URL opens the standalone, centred version. */
export function createShowroom(renderer: THREE.WebGLRenderer, initial: string | CarLoadout) {
  const params = typeof initial === 'string' ? new URLSearchParams(initial) : null;
  const loadout = typeof initial === 'string'
    ? { carId: params!.get('car') ?? 'default', slots: { paint: params!.get('paint') ?? '' } } : initial;
  const resolved = resolveLoadout(loadout);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 7000);
  const sky = buildEnvironment(scene, getTrackDef(params ? 'legacy' : 'c1-shinkai-bay').build());
  const origin = params ? new THREE.Vector3(0, .12, 0) : overlook;
  const yaw = -.82;
  if (!params) {
    parkingPier(scene);
    if (scene.fog instanceof THREE.FogExp2) scene.fog.density = .00165;
    sky.uMid.value.setRGB(.015, .31, .98);
    sky.uHorizon.value.setRGB(.46, .84, 1);
    sky.uCloudAmount.value = .74;
  }
  let visual = getCarModel(resolved.car.model).build(resolved.paint);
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
  const fx = createPostFx(renderer, scene, camera);
  const caption = document.createElement('div');
  caption.textContent = `${getCarModel(resolved.car.model).name} · ${resolved.paint.finish}`;
  caption.style.cssText = 'position:fixed;left:32px;top:28px;color:#fff;font:600 22px system-ui;text-shadow:0 1px 5px #234';
  if (params) document.body.append(caption);
  const hint = document.getElementById('hint');
  const oldHint = hint?.innerHTML ?? ''; if (hint) hint.innerHTML = '';
  const target = origin.clone().setY(params ? .65 : origin.y + .87);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let shot: Shot = 'title';
  const current = [...shots.title], from = [...current];
  let move = 0, whip = 0, carId = resolved.car.id;
  const setShot = (next: Shot) => {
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
  const setCar = (next: CarLoadout) => {
    const { car, paint } = resolveLoadout(next);
    scene.remove(visual.root);
    disposeScene(visual.root);
    visual = getCarModel(car.model).build(paint);
    if (car.id !== carId) whip = performance.now();
    carId = car.id;
    place();
    prepareSunMeshes(visual.root);
    caption.textContent = `${getCarModel(car.model).name} · ${paint.finish}`;
    fit();
  };
  let angle = 0.88, last = performance.now(), raf = 0, disposed = false;
  const frame = (now: number) => {
    if (disposed) return;
    if (params) {
      angle += Math.min(.05, (now - last) / 1000) * .12;
      last = now;
      camera.position.set(Math.sin(angle) * distance, target.y + distance * .32, Math.cos(angle) * distance);
    } else {
      const t = reduced.matches ? 1 : THREE.MathUtils.clamp((now - move) / 180, 0, 1);
      for (let i = 0; i < current.length; i++) {
        current[i] = THREE.MathUtils.lerp(from[i], shots[shot][i], 1 - (1 - t) ** 3);
      }
      const swing = whip && !reduced.matches ? .16 * Math.max(0, 1 - (now - whip) / 150) ** 3 : 0;
      angle = yaw + current[0] + swing + (reduced.matches ? 0 : .045 * Math.sin(now / 4100));
      distance = current[1] * Math.max(1, 16 / 9 / camera.aspect);
      camera.position.set(origin.x + Math.sin(angle) * distance, origin.y + current[2], origin.z + Math.cos(angle) * distance);
      camera.setViewOffset(innerWidth, innerHeight, -innerWidth * current[3], 0, innerWidth, innerHeight);
    }
    camera.lookAt(target);
    updateSunShadow(renderer, visual.root);
    fx.composer.render(); raf = requestAnimationFrame(frame);
  };
  const resize = () => {
    renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix(); fit(); fx.resize(innerWidth, innerHeight);
  };
  window.addEventListener('resize', resize); raf = requestAnimationFrame(frame);
  return { scene, get visual() { return visual; }, camera, setCar, setShot, dispose() {
    if (disposed) return; disposed = true;
    cancelAnimationFrame(raf); window.removeEventListener('resize', resize); caption.remove();
    if (hint) hint.innerHTML = oldHint;
    fx.dispose(); disposeEnvironment(); disposeCityBuild(); disposeScene(scene); clearCarMaterials();
  } };
}
