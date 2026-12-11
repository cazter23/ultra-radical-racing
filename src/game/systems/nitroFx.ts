import * as THREE from 'three';
import type { Car } from '../../car/Car';
import { anchorsFor, CarFrame, type FxPoint } from '../../render/fx/carAnchors';
import { DRIVING_FX } from '../../render/fx/drivingFxConfig';
import { ExhaustFlames } from '../../render/fx/exhaustFlames';
import type { FxPools } from '../../render/fx/fxPools';
import { LightTrails, newLightTrail, type LightTrail } from '../../render/fx/lightTrails';
import type { ParticleSpawn } from '../../render/fx/particlePool';
import { RENDER } from '../../render/renderConfig';
import type { GameBus } from '../events';
import { FX } from '../fx';
import type { System } from '../system';
import type { World } from '../world';

const BREAK_JUMP = 8; // m: a longer gap between ribbon points starts a new ribbon (teleport, reset)
const rand = (a: number, b: number) => a + Math.random() * (b - a);

interface CarNitro {
  trails: LightTrail[];
  colour: THREE.Color; // car colour in linear space, the ribbon's cool end
  revision: number;
}

/**
 * Frame system: nitro visuals for every racer. Shader flames at each exhaust anchor, a backfire on
 * nitroStart (flash, sparks, smoke), dark smoke on nitroEnd, and glowing ribbons behind the
 * taillight anchors while boosting. Visual only: reads `boostVis` and the car's pose, spawns into
 * the shared driving-FX particle pools, and honours both `FX.enabled` and `DRIVING_FX.enabled`.
 */
export function nitroFxSystem(world: World<Car>, bus: GameBus, scene: THREE.Scene, camera: THREE.Camera, pools: FxPools): System {
  const scale = RENDER.gfxPreset === 'low' ? 0.5 : 1;
  const anchors = world.cars.map(c => anchorsFor(c.vis.root));
  const flames = new ExhaustFlames(Math.max(1, anchors.reduce((n, a) => n + a.exhausts.length, 0)));
  const ribbons = new LightTrails(Math.round(DRIVING_FX.trailPool * scale));
  scene.add(flames.mesh, ribbons.mesh);
  const state: CarNitro[] = world.cars.map((c, i) => ({
    trails: anchors[i].taillights.map(newLightTrail),
    colour: new THREE.Color(c.hex),
    revision: c.phys.placementRevision,
  }));

  const frame = new CarFrame();
  const at: FxPoint = { x: 0, y: 0, z: 0 };
  const dir: FxPoint = { x: 0, y: 0, z: 0 };
  const s: ParticleSpawn = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size0: 1, size1: 1, alpha: 1, r: 1, g: 1, b: 1, drag: 0, gravity: 0 };
  const sp: ParticleSpawn = { ...s, floorY: 0, bounce: 0 };

  const active = (x: number, z: number) => {
    if (!FX.enabled || !DRIVING_FX.enabled) return false;
    const r = DRIVING_FX.spawnRange;
    const dx = x - camera.position.x, dz = z - camera.position.z;
    return dx * dx + dz * dz < r * r;
  };

  const offStart = bus.on('nitroStart', ({ car }) => {
    const i = world.cars.indexOf(car as Car);
    if (i < 0 || !active(car.phys.x, car.phys.z)) return;
    const p = car.phys;
    const root = world.cars[i].vis.root;
    frame.update(root);
    for (const e of anchors[i].exhausts) {
      frame.point(e.x, e.y, e.z, at);
      frame.dir(e.dx, e.dy, e.dz, dir);
      // HDR flash at the nozzle
      s.x = at.x; s.y = at.y; s.z = at.z;
      s.vx = p.vx; s.vy = 0; s.vz = p.vz;
      s.life = 0.14;
      s.size0 = 0.3; s.size1 = 1.5;
      s.alpha = 1;
      s.r = DRIVING_FX.backfireFlash * 0.7; s.g = DRIVING_FX.backfireFlash * 0.85; s.b = DRIVING_FX.backfireFlash;
      s.drag = 4; s.gravity = 0;
      pools.flash.spawn(s);
      // A few sparks thrown out of the pipe
      for (let k = 0; k < DRIVING_FX.backfireSparks; k++) {
        const out = rand(6, 16);
        sp.x = at.x; sp.y = at.y; sp.z = at.z;
        sp.vx = p.vx * 0.9 + dir.x * out + rand(-2.5, 2.5);
        sp.vy = dir.y * out + rand(0.5, 3.5);
        sp.vz = p.vz * 0.9 + dir.z * out + rand(-2.5, 2.5);
        sp.life = DRIVING_FX.sparkLife * rand(0.6, 1.4);
        const size = DRIVING_FX.sparkSize * rand(0.6, 1.3);
        sp.size0 = size; sp.size1 = size * 0.5;
        sp.alpha = 1;
        sp.r = DRIVING_FX.sparkBrightness * rand(0.8, 1.3); // heat pool: r is the brightness
        sp.drag = 1.4; sp.gravity = 14;
        sp.floorY = p.airborne ? -1e9 : p.y;
        sp.bounce = DRIVING_FX.sparkBounce;
        pools.sparks.spawn(sp);
      }
      // A pale puff that the car leaves behind
      for (let k = 0; k < DRIVING_FX.backfireSmoke; k++) {
        s.x = at.x + rand(-0.1, 0.1); s.y = at.y; s.z = at.z + rand(-0.1, 0.1);
        s.vx = p.vx * 0.4 + dir.x * rand(2, 6) + rand(-0.8, 0.8);
        s.vy = rand(0.3, 1.2);
        s.vz = p.vz * 0.4 + dir.z * rand(2, 6) + rand(-0.8, 0.8);
        s.life = rand(0.6, 1.0);
        s.size0 = 0.3; s.size1 = rand(1.2, 1.9);
        s.alpha = 0.4;
        const g = rand(0.5, 0.62);
        s.r = g; s.g = g; s.b = g * 1.04;
        s.drag = 2.2; s.gravity = 0;
        pools.smoke.spawn(s);
      }
    }
  });

  const offEnd = bus.on('nitroEnd', ({ car }) => {
    const i = world.cars.indexOf(car as Car);
    if (i < 0 || !active(car.phys.x, car.phys.z)) return;
    const p = car.phys;
    frame.update(world.cars[i].vis.root);
    for (const e of anchors[i].exhausts) {
      frame.point(e.x, e.y, e.z, at);
      frame.dir(e.dx, e.dy, e.dz, dir);
      for (let k = 0; k < DRIVING_FX.endSmoke; k++) {
        s.x = at.x + rand(-0.12, 0.12); s.y = at.y + rand(-0.05, 0.1); s.z = at.z + rand(-0.12, 0.12);
        s.vx = p.vx * 0.5 + dir.x * rand(1, 4) + rand(-0.7, 0.7);
        s.vy = rand(0.4, 1.4);
        s.vz = p.vz * 0.5 + dir.z * rand(1, 4) + rand(-0.7, 0.7);
        s.life = rand(0.9, 1.5);
        s.size0 = 0.35; s.size1 = rand(1.9, 2.8);
        s.alpha = DRIVING_FX.endSmokeOpacity;
        const g = rand(0.08, 0.16); // dark, unburnt-fuel soot
        s.r = g; s.g = g; s.b = g * 1.05;
        s.drag = 1.8; s.gravity = 0;
        pools.smoke.spawn(s);
      }
    }
  });

  const endTrails = (st: CarNitro) => {
    for (const t of st.trails) t.active = false;
  };
  const clearAll = () => {
    ribbons.clear();
    flames.clear();
    for (let i = 0; i < state.length; i++) {
      endTrails(state[i]);
      state[i].revision = world.cars[i].phys.placementRevision;
    }
  };
  world.resetHooks.push(clearAll);

  return {
    frame(dt, _alpha, time) {
      flames.begin(time, DRIVING_FX.flameBrightness, DRIVING_FX.flameFlicker);
      for (let i = 0; i < world.cars.length; i++) {
        const car = world.cars[i];
        const st = state[i];
        const root = car.vis.root;
        if (st.revision !== car.phys.placementRevision) {
          st.revision = car.phys.placementRevision;
          endTrails(st); // teleported (respawn, reset): never draw a ribbon across the map
        }
        const b = car.boostVis;
        if (b < 0.03 || !active(root.position.x, root.position.z)) {
          endTrails(st);
          continue;
        }
        frame.update(root);
        const a = anchors[i];
        for (let e = 0; e < a.exhausts.length; e++) {
          const ex = a.exhausts[e];
          frame.point(ex.x, ex.y, ex.z, at);
          frame.dir(ex.dx, ex.dy, ex.dz, dir);
          flames.add({
            x: at.x, y: at.y, z: at.z, dx: dir.x, dy: dir.y, dz: dir.z,
            length: DRIVING_FX.flameLength * (0.5 + 0.5 * b),
            halfWidth: DRIVING_FX.flameWidth * (0.7 + 0.3 * b),
            intensity: b,
            seed: i * 1.71 + e * 0.93,
          });
        }
        const lit = b > 0.15;
        for (let t = 0; t < a.taillights.length; t++) {
          const trail = st.trails[t];
          const tl = a.taillights[t];
          if (!lit) {
            trail.active = false;
            continue;
          }
          frame.point(tl.x, tl.y, tl.z, at);
          const gap = trail.active ? Math.hypot(at.x - trail.x, at.y - trail.y, at.z - trail.z) : Infinity;
          if (trail.active && gap > BREAK_JUMP) trail.active = false;
          if (!trail.active || gap >= DRIVING_FX.trailStep) {
            ribbons.extend(trail, at.x, at.y, at.z, st.colour.r, st.colour.g, st.colour.b, DRIVING_FX.trailWidth * b, b);
          }
        }
      }
      flames.end();
      ribbons.update(dt, DRIVING_FX.trailLife, DRIVING_FX.trailBrightness);
    },
    dispose() {
      offStart(); offEnd();
      const index = world.resetHooks.indexOf(clearAll);
      if (index >= 0) world.resetHooks.splice(index, 1);
      flames.dispose();
      ribbons.dispose();
    },
  };
}
