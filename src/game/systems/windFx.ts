import * as THREE from 'three';
import type { Car } from '../../car/Car';
import { anchorsFor, CarFrame, type CarFxAnchors, type FxPoint } from '../../render/fx/carAnchors';
import { DRIVING_FX } from '../../render/fx/drivingFxConfig';
import type { FxPools } from '../../render/fx/fxPools';
import { LightTrails, newLightTrail, type LightTrail } from '../../render/fx/lightTrails';
import { DEBRIS_GRIT, DEBRIS_LEAF, DEBRIS_PAPER, type ParticleSpawn } from '../../render/fx/particlePool';
import { RENDER } from '../../render/renderConfig';
import { createSection } from '../../track/route';
import { FX } from '../fx';
import type { System } from '../system';
import type { World } from '../world';

const BREAK_JUMP = 8; // m: a longer gap between ribbon points starts a new ribbon (teleport, reset)
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

interface CarWind {
  tips: LightTrail[];
  debrisAcc: number;
  revision: number;
}

/**
 * Frame system: what the car does to the air at speed, for every racer. Wake debris: grit and paper
 * bits the car lifts off the road behind its rear wheels and curls along the road (more beside
 * barriers). Wingtip vapour: two faint ribbons off the spoiler-tip anchors at high speed or in a hard
 * corner. Visual only. Honours `FX.enabled` and `DRIVING_FX.enabled`.
 */
export function windFxSystem(world: World<Car>, scene: THREE.Scene, camera: THREE.Camera, pools: FxPools): System {
  const scale = RENDER.gfxPreset === 'low' ? 0.5 : 1;
  const anchors = world.cars.map(c => anchorsFor(c.vis.root));
  const ribbons = new LightTrails(Math.round(DRIVING_FX.vapourPool * scale), 'vapour');
  scene.add(ribbons.mesh);
  const state: CarWind[] = world.cars.map((c, i) => ({
    tips: anchors[i].spoilerTips.map(newLightTrail),
    debrisAcc: 0,
    revision: c.phys.placementRevision,
  }));
  const frame = new CarFrame();
  const at: FxPoint = { x: 0, y: 0, z: 0 };
  const section = createSection();
  const s: ParticleSpawn = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size0: 1, size1: 1, alpha: 1, r: 1, g: 1, b: 1, drag: 0, gravity: 0, floorY: 0, bounce: 0, swirl: 0 };

  const clearAll = () => {
    ribbons.clear();
    for (let i = 0; i < state.length; i++) {
      for (const t of state[i].tips) t.active = false;
      state[i].debrisAcc = 0;
      state[i].revision = world.cars[i].phys.placementRevision;
    }
  };
  world.resetHooks.push(clearAll);

  /**
   * How close the car runs to the road's edge, 0 (clean middle) to 1 (beside the barrier). Grit,
   * litter and leaves collect at the edges, so running wide kicks up far more than the clean line.
   */
  const edgeK = (car: Car) => {
    const p = car.phys;
    const sec = world.track.sampleAt(p.proj.s, section);
    const limit = p.proj.lateral < 0 ? sec.leftWidth : sec.rightWidth;
    const gap = limit - Math.abs(p.proj.lateral);
    return 1 - smooth(1.2, DRIVING_FX.debrisWallReach, gap);
  };

  const bit = (car: Car, wheel: number, a: CarFxAnchors, edge: number) => {
    const p = car.phys;
    const rw = a.rearWheels[wheel];
    frame.point(rw.x * 0.9, 0.06, rw.z - 0.5, at);
    const roll = Math.random();
    const leaf = roll < DRIVING_FX.debrisLeafShare * edge;
    const paper = !leaf && roll < DRIVING_FX.debrisLeafShare * edge + DRIVING_FX.debrisPaperShare;
    const flake = leaf || paper;
    const side = wheel === 0 ? 1 : -1; // left wheel (+x) throws toward the left of travel
    const sp = Math.hypot(p.vx, p.vz) || 1;
    const fx = p.vx / sp, fz = p.vz / sp;
    const lx = -fz * side, lz = fx * side; // sideways, away from the car's centre line
    const throwOut = rand(0.6, 3.2);
    s.x = at.x + rand(-0.15, 0.15); s.y = at.y; s.z = at.z + rand(-0.15, 0.15);
    s.vx = p.vx * rand(0.35, 0.7) + lx * throwOut;
    s.vz = p.vz * rand(0.35, 0.7) + lz * throwOut;
    s.vy = flake ? rand(1.8, 4.4) : rand(0.8, 2.8);
    s.life = DRIVING_FX.debrisLife * rand(0.8, 1.3) * (flake ? 1.4 : 1);
    const size = DRIVING_FX.debrisSize * (flake ? rand(1.5, 2.2) : rand(0.6, 1.25));
    s.size0 = size; s.size1 = size;
    s.alpha = DRIVING_FX.debrisOpacity;
    if (leaf) {
      // Green to autumn yellow-brown.
      const t = Math.random();
      s.r = 0.22 + 0.4 * t; s.g = 0.32 + 0.12 * t; s.b = 0.08 + 0.04 * t;
      s.shape = DEBRIS_LEAF;
    } else if (paper) {
      const g = rand(0.68, 0.86); // off-white litter, slightly yellowed
      s.r = g; s.g = g * 0.97; s.b = g * 0.88;
      s.shape = DEBRIS_PAPER;
    } else {
      // Mostly dark asphalt grit, with the odd paler concrete chip.
      const g = Math.random() < 0.25 ? rand(0.32, 0.42) : rand(0.12, 0.24);
      s.r = g * 1.08; s.g = g; s.b = g * 0.92;
      s.shape = DEBRIS_GRIT;
    }
    s.drag = flake ? 1.9 : 0.8; // flakes float, grit carries
    s.gravity = flake ? 2.6 : 9;
    s.floorY = p.y;
    s.bounce = flake ? 0.12 : 0.38;
    s.tumble = flake ? rand(5, 11) : rand(6, 16);
    s.flutter = flake ? DRIVING_FX.debrisFlutter * rand(0.6, 1.3) : 0;
    s.swirl = side * DRIVING_FX.debrisSwirl * rand(0.6, 1.3); // the two wheels curl opposite ways
    pools.debris.spawn(s);
  };

  let wasLive = true;
  return {
    frame(dt) {
      const live = FX.enabled && DRIVING_FX.enabled;
      if (!live) {
        if (wasLive) {
          wasLive = false;
          ribbons.clear();
          for (let i = 0; i < state.length; i++) {
            for (const t of state[i].tips) t.active = false;
            state[i].debrisAcc = 0;
          }
        }
        return;
      }
      wasLive = true;
      const r = DRIVING_FX.spawnRange;
      const cam = camera.position;
      for (let i = 0; i < world.cars.length; i++) {
        const car = world.cars[i];
        const st = state[i];
        const p = car.phys;
        const root = car.vis.root;
        if (st.revision !== p.placementRevision) {
          st.revision = p.placementRevision;
          for (const t of st.tips) t.active = false; // teleported: never draw a ribbon across the map
        }
        const dx = root.position.x - cam.x, dz = root.position.z - cam.z;
        if (!live || dx * dx + dz * dz > r * r) {
          st.debrisAcc = 0;
          for (const t of st.tips) t.active = false;
          continue;
        }
        const speed = p.speed;
        frame.update(root);

        // Wake debris from the rear wheels.
        if (!p.airborne && speed > DRIVING_FX.debrisMinSpeed) {
          const edge = edgeK(car);
          const rate = DRIVING_FX.debrisRate * smooth(DRIVING_FX.debrisMinSpeed, DRIVING_FX.debrisFullSpeed, speed) * (1 + (DRIVING_FX.debrisWallBoost - 1) * edge);
          st.debrisAcc += rate * dt;
          let wheel = 0;
          while (st.debrisAcc >= 1) {
            st.debrisAcc -= 1;
            bit(car, wheel, anchors[i], edge);
            wheel ^= 1;
          }
        } else {
          st.debrisAcc = 0;
        }

        // Wingtip vapour at high speed, or at lower speed in a hard corner.
        const speedK = smooth(DRIVING_FX.vapourMinSpeed, DRIVING_FX.vapourFullSpeed, speed);
        const cornerK = speed > 22 ? smooth(DRIVING_FX.vapourCornerAccel * 0.6, DRIVING_FX.vapourCornerAccel * 1.6, speed * Math.abs(p.yawRate)) : 0;
        const k = Math.max(speedK, cornerK);
        const a = anchors[i];
        for (let t = 0; t < a.spoilerTips.length; t++) {
          const trail = st.tips[t];
          if (k < 0.05) {
            trail.active = false;
            continue;
          }
          const tip = a.spoilerTips[t];
          frame.point(tip.x, tip.y, tip.z, at);
          const gap = trail.active ? Math.hypot(at.x - trail.x, at.y - trail.y, at.z - trail.z) : Infinity;
          if (trail.active && gap > BREAK_JUMP) trail.active = false;
          if (!trail.active || gap >= DRIVING_FX.vapourStep) {
            ribbons.extend(trail, at.x, at.y, at.z, 1, 1, 1, DRIVING_FX.vapourWidth * (0.5 + 0.5 * k), DRIVING_FX.vapourOpacity * k);
          }
        }
      }
      ribbons.update(dt, DRIVING_FX.vapourLife, 1);
    },
    dispose() {
      const index = world.resetHooks.indexOf(clearAll);
      if (index >= 0) world.resetHooks.splice(index, 1);
      ribbons.dispose();
    },
  };
}
