import * as THREE from 'three';
import { getCarModel } from './models';
import { resolveLoadout } from './customization';
import { clearCarMaterials } from './carMesh';
import { disposeScene } from '../game/Game';
import { buildEnvironment, disposeEnvironment, prepareSunMeshes, updateSunShadow } from '../render/environment';
import { disposeCityBuild } from '../render/city';
import { createPostFx } from '../render/postfx';
import { getTrackDef } from '../tracks/registry';

/** Standalone preview lifecycle: no physics, input, race or audio systems. */
export function createShowroom(renderer: THREE.WebGLRenderer, search: string) {
  const params = new URLSearchParams(search);
  const resolved = resolveLoadout({ carId: params.get('car') ?? 'default', slots: { paint: params.get('paint') ?? '' } });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 7000);
  buildEnvironment(scene, getTrackDef('legacy').build());
  const visual = getCarModel(resolved.car.model).build(resolved.paint);
  visual.root.position.y = 0.12; scene.add(visual.root);
  const stage = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.6, 0.12, 80),
    new THREE.MeshStandardMaterial({ color: 0x667582, metalness: 0.35, roughness: 0.6 }));
  stage.position.y = 0.06; scene.add(stage);
  prepareSunMeshes(scene);
  const fx = createPostFx(renderer, scene, camera);
  const caption = document.createElement('div');
  caption.textContent = `${getCarModel(resolved.car.model).name} · ${resolved.paint.finish}`;
  caption.style.cssText = 'position:fixed;left:32px;top:28px;color:#fff;font:600 22px system-ui;text-shadow:0 1px 5px #234';
  document.body.append(caption);
  const hint = document.getElementById('hint');
  const oldHint = hint?.innerHTML ?? ''; if (hint) hint.innerHTML = '';
  const target = new THREE.Vector3(0, 0.65, 0);
  // Fit the full car through a complete orbit, using the limiting horizontal/vertical FOV.
  const bounds = new THREE.Box3().setFromObject(visual.root);
  const size = bounds.getSize(new THREE.Vector3());
  const radius = Math.hypot(size.x, size.z) / 2;
  let distance = 8.2;
  const fit = () => {
    const vertical = THREE.MathUtils.degToRad(camera.fov) / 2;
    const horizontal = Math.atan(Math.tan(vertical) * camera.aspect);
    distance = Math.max(8.2, radius * 1.15 / Math.sin(Math.min(vertical, horizontal)));
  };
  fit();
  let angle = 0.65, last = performance.now(), raf = 0, disposed = false;
  const frame = (now: number) => {
    if (disposed) return;
    angle += Math.min(0.05, (now - last) / 1000) * 0.12; last = now;
    camera.position.set(Math.sin(angle) * distance, target.y + distance * 0.32, Math.cos(angle) * distance); camera.lookAt(target);
    updateSunShadow(renderer, visual.root);
    fx.composer.render(); raf = requestAnimationFrame(frame);
  };
  const resize = () => {
    renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix(); fit(); fx.resize(innerWidth, innerHeight);
  };
  window.addEventListener('resize', resize); raf = requestAnimationFrame(frame);
  return { scene, visual, camera, dispose() {
    if (disposed) return; disposed = true;
    cancelAnimationFrame(raf); window.removeEventListener('resize', resize); caption.remove();
    if (hint) hint.innerHTML = oldHint;
    fx.dispose(); disposeEnvironment(); disposeCityBuild(); disposeScene(scene); clearCarMaterials();
  } };
}
