import * as THREE from 'three';
import type { Car } from '../../car/Car';
import { anchorsFor, CarFrame, type FxPoint } from '../../render/fx/carAnchors';
import { DRIVING_FX } from '../../render/fx/drivingFxConfig';
import type { MotionBlurPass } from '../../render/postfx';
import { RENDER, MOTION_BLUR } from '../../render/renderConfig';
import type { GameBus } from '../events';
import { FX } from '../fx';
import type { System } from '../system';
import type { World } from '../world';

const HAZE_RANGE = 90; // m: farther racers' flames are too small to wobble the air
const smooth = (x: number) => {
  const t = x < 0 ? 0 : x > 1 ? 1 : x;
  return t * t * (3 - 2 * t);
};

/**
 * Frame system: feeds the post-fx motion pass. Edge blur follows the player's speed (from about
 * 150 km/h to top speed) plus a steady extra amount from `boostVis` and a short punch and warm flash on
 * the player's nitroStart. Heat haze is a distortion band along each boosting racer's flame, projected
 * to screen space. Visual only: reads car state and the bus, writes only the pass. Everything is off
 * (the pass disables itself) with F, on ?gfx=low and when `MOTION_BLUR.enabled` is false.
 */
export function screenFxSystem(world: World<Car>, bus: GameBus, camera: THREE.PerspectiveCamera, motion: MotionBlurPass): System {
  const anchors = world.cars.map(c => anchorsFor(c.vis.root));
  const frame = new CarFrame();
  const at: FxPoint = { x: 0, y: 0, z: 0 };
  const dir: FxPoint = { x: 0, y: 0, z: 0 };
  const v = new THREE.Vector3();
  let punch = 0;
  let flash = 0;
  let level = 0; // smoothed speed blur 0..1

  const offStart = bus.on('nitroStart', ({ car }) => {
    if (car !== world.player || !FX.enabled || !MOTION_BLUR.enabled) return;
    punch = 1;
    flash = 1;
  });
  const clearAll = () => {
    punch = flash = level = 0;
    motion.strength = motion.flash = 0;
    motion.clearHaze();
    motion.commit(0);
  };
  world.resetHooks.push(clearAll);

  /** View-space point to screen UV and depth. False behind the camera. */
  const toScreen = (x: number, y: number, z: number, out: { u: number; v: number; d: number }) => {
    v.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
    const d = -v.z;
    if (d < 0.3) return false;
    const e = camera.projectionMatrix.elements;
    out.u = 0.5 + 0.5 * (v.x * e[0]) / d;
    out.v = 0.5 + 0.5 * (v.y * e[5]) / d;
    out.d = d;
    return true;
  };
  const a = { u: 0, v: 0, d: 0 };
  const b = { u: 0, v: 0, d: 0 };

  return {
    frame(dt, _alpha, time) {
      motion.clearHaze();
      if (!FX.enabled || !MOTION_BLUR.enabled || !motion.allowed) {
        punch = flash = level = 0;
        motion.strength = motion.flash = 0;
        motion.commit(time);
        return;
      }
      const player = world.player;
      const kmh = player.phys.speed * 3.6;
      const speedK = smooth((kmh - MOTION_BLUR.startKmh) / (MOTION_BLUR.fullKmh - MOTION_BLUR.startKmh));
      level += (speedK - level) * (1 - Math.exp(-7 * Math.min(dt, 0.1)));
      punch *= Math.exp(-Math.min(dt, 0.1) * 3 / Math.max(MOTION_BLUR.punchTime, 0.02));
      flash *= Math.exp(-Math.min(dt, 0.1) * 3 / Math.max(MOTION_BLUR.flashTime, 0.02));
      if (punch < 0.001) punch = 0;
      if (flash < 0.001) flash = 0;
      const boost = player.boostVis;
      motion.strength = MOTION_BLUR.strength * Math.min(2.4, level + MOTION_BLUR.nitroAdd * boost + MOTION_BLUR.punch * punch);
      motion.flash = MOTION_BLUR.flash * flash;

      // Heat haze behind the exhausts of every boosting racer in view.
      if (RENDER.gfxPreset !== 'low' && DRIVING_FX.enabled && MOTION_BLUR.hazeStrength > 0) {
        camera.updateMatrixWorld();
        const cam = camera.position;
        const tanHalf = Math.tan((camera.fov * Math.PI) / 360);
        for (let i = 0; i < world.cars.length; i++) {
          const car = world.cars[i];
          const k = car.boostVis;
          if (k < 0.25) continue;
          const root = car.vis.root;
          if (Math.hypot(root.position.x - cam.x, root.position.z - cam.z) > HAZE_RANGE) continue;
          frame.update(root);
          for (const ex of anchors[i].exhausts) {
            frame.point(ex.x, ex.y, ex.z, at);
            frame.dir(ex.dx, ex.dy, ex.dz, dir);
            const len = DRIVING_FX.flameLength * (0.5 + 0.5 * k) * 0.9;
            if (!toScreen(at.x, at.y, at.z, a) || !toScreen(at.x + dir.x * len, at.y + dir.y * len, at.z + dir.z * len, b)) continue;
            const radius = Math.max(0.008, MOTION_BLUR.hazeRadius / (2 * a.d * tanHalf));
            const closeFade = car === player ? 1 : Math.min(1, Math.max(0, (a.d - 4.0) / 3.5));
            const intensity = Math.min(1, (k - 0.2) * 1.4) * closeFade;
            if (intensity > 0.02 && !motion.addHaze(a.u, a.v, b.u, b.v, radius, intensity)) return motion.commit(time);
          }
        }
      }
      motion.commit(time);
    },
    dispose() {
      offStart();
      const index = world.resetHooks.indexOf(clearAll);
      if (index >= 0) world.resetHooks.splice(index, 1);
    },
  };
}
