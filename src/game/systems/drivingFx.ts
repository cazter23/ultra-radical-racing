import * as THREE from 'three';
import type { Car } from '../../car/Car';
import type { CarPhysics } from '../../car/CarPhysics';
import { DRIVING_FX } from '../../render/fx/drivingFxConfig';
import { ParticlePool, type ParticleSpawn } from '../../render/fx/particlePool';
import { SkidMarks, newSkidTrail, type SkidTrail } from '../../render/fx/skidMarks';
import { RENDER } from '../../render/renderConfig';
import type { GameBus } from '../events';
import type { System } from '../system';
import type { World } from '../world';

// Rear wheel contact patches in car space (carMesh.ts wheel layout): x across, z forward.
const REAR_X = 0.98;
const REAR_Z = -1.45;
const SIDE_REACH = 1.0; // m from the car centre to the wall-side flank (body half-width ~0.95), where sparks start
const BREAK_JUMP = 4; // m: a longer gap between mark points starts a new trail (teleport, reset)

interface CarFx {
  trails: [SkidTrail, SkidTrail];
  smokeAcc: [number, number];
  sparkAcc: number;
  revision: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/**
 * Frame system: tyre smoke and skid marks while sliding or braking hard, sparks on wall hits,
 * scrapes and car contact, dust on hard landings. Visual only: reads car state and bus events,
 * never writes the simulation. Every car gets effects within `spawnRange` of the camera.
 */
export function drivingFxSystem(world: World<Car>, bus: GameBus, scene: THREE.Scene, camera: THREE.Camera): System {
  const scale = RENDER.gfxPreset === 'low' ? 0.5 : 1;
  const smoke = new ParticlePool(Math.round(DRIVING_FX.smokePool * scale), { additive: false, stretch: 0 });
  const sparks = new ParticlePool(Math.round(DRIVING_FX.sparkPool * scale), { additive: true, stretch: DRIVING_FX.sparkStretch });
  const skids = new SkidMarks(Math.round(DRIVING_FX.skidPool * scale));
  scene.add(skids.mesh, smoke.mesh, sparks.mesh);

  const state: CarFx[] = world.cars.map(c => ({
    trails: [newSkidTrail(), newSkidTrail()],
    smokeAcc: [0, 0],
    sparkAcc: 0,
    revision: c.phys.placementRevision,
  }));
  const s: ParticleSpawn = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size0: 1, size1: 1, alpha: 1, r: 1, g: 1, b: 1, drag: 0, gravity: 0 };

  const inRange = (x: number, z: number) => {
    const r = DRIVING_FX.spawnRange;
    const dx = x - camera.position.x, dz = z - camera.position.z;
    return dx * dx + dz * dz < r * r;
  };

  const spark = (x: number, y: number, z: number, p: CarPhysics, ox: number, oz: number) => {
    const out = rand(1.5, 7);
    s.x = x; s.y = y; s.z = z;
    s.vx = p.vx * 0.55 + ox * out + rand(-2, 2);
    s.vy = rand(1, 5.5);
    s.vz = p.vz * 0.55 + oz * out + rand(-2, 2);
    s.life = DRIVING_FX.sparkLife * rand(0.5, 1.2);
    s.size0 = DRIVING_FX.sparkSize; s.size1 = DRIVING_FX.sparkSize * 0.5;
    s.alpha = 1;
    const k = DRIVING_FX.sparkBrightness * rand(0.7, 1.2);
    s.r = 1 * k; s.g = 0.55 * k; s.b = 0.18 * k;
    s.drag = 1.2; s.gravity = 14;
    sparks.spawn(s);
  };

  /** Sparks along the flank touching the wall (wall normal points from the car into the wall). */
  const wallSpark = (p: CarPhysics) => {
    const n = p.wallNormal;
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    const along = rand(-1.7, 1.7);
    spark(p.x + n.nx * SIDE_REACH + fx * along, p.y + rand(0.2, 0.6), p.z + n.nz * SIDE_REACH + fz * along, p, -n.nx, -n.nz);
  };

  const offWall = bus.on('wallHit', ({ car, impact }) => {
    const p = car.phys;
    if (!DRIVING_FX.enabled || impact < 2 || !inRange(p.x, p.z)) return;
    const count = Math.round(DRIVING_FX.sparkHitCount * Math.min(2, Math.max(0.2, impact / 20)));
    for (let k = 0; k < count; k++) wallSpark(p);
  });

  const offCarHit = bus.on('carHit', ({ a, b, impulse }) => {
    const pa = a.phys, pb = b.phys;
    const x = (pa.x + pb.x) / 2, z = (pa.z + pb.z) / 2;
    if (!DRIVING_FX.enabled || impulse < 1.5 || !inRange(x, z)) return;
    const y = (pa.y + pb.y) / 2 + 0.5;
    let nx = pb.x - pa.x, nz = pb.z - pa.z;
    const len = Math.hypot(nx, nz) || 1;
    nx /= len; nz /= len;
    const count = Math.round(DRIVING_FX.sparkCarHitCount * Math.min(2, impulse / 10));
    for (let k = 0; k < count; k++) {
      // Throw sideways from the contact, either way along the perpendicular.
      const side = Math.random() < 0.5 ? -1 : 1;
      spark(x, y, z, Math.random() < 0.5 ? pa : pb, -nz * side, nx * side);
    }
  });

  const offLanding = bus.on('landing', ({ car, impact }) => {
    const p = car.phys;
    if (!DRIVING_FX.enabled || impact < DRIVING_FX.dustMinImpact || !inRange(p.x, p.z)) return;
    const count = Math.round(DRIVING_FX.dustCount * Math.min(1.6, impact / 15));
    for (let k = 0; k < count; k++) {
      const a = Math.random() * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const out = rand(3, 6.5);
      s.x = p.x + ca * rand(0.8, 1.8); s.y = p.y + 0.2; s.z = p.z + sa * rand(1.2, 2.4);
      s.vx = p.vx * 0.25 + ca * out; s.vy = rand(0.4, 1.6); s.vz = p.vz * 0.25 + sa * out;
      s.life = DRIVING_FX.dustLife * rand(0.7, 1.3);
      s.size0 = 0.7; s.size1 = DRIVING_FX.dustSize * rand(0.7, 1.2);
      s.alpha = DRIVING_FX.dustOpacity;
      const g = rand(0.58, 0.68);
      s.r = g * 1.04; s.g = g; s.b = g * 0.9;
      s.drag = 2.8; s.gravity = 0;
      smoke.spawn(s);
    }
    if (impact >= DRIVING_FX.sparkLandingImpact) {
      for (let k = 0; k < 14; k++) {
        const a = Math.random() * Math.PI * 2;
        spark(p.x, p.y + 0.15, p.z, p, Math.cos(a), Math.sin(a));
      }
    }
  });

  const clearAll = () => {
    smoke.clear();
    sparks.clear();
    skids.clear();
    for (let i = 0; i < state.length; i++) {
      const st = state[i];
      st.trails[0].active = st.trails[1].active = false;
      st.smokeAcc[0] = st.smokeAcc[1] = 0;
      st.sparkAcc = 0;
      st.revision = world.cars[i].phys.placementRevision;
    }
  };
  world.resetHooks.push(clearAll);

  const carFx = (car: Car, st: CarFx, dt: number) => {
    const p = car.phys;
    const root = car.vis.root;
    if (st.revision !== p.placementRevision) {
      st.revision = p.placementRevision;
      st.trails[0].active = st.trails[1].active = false;
    }
    const pos = root.position;
    if (!DRIVING_FX.enabled || !inRange(pos.x, pos.z)) {
      st.trails[0].active = st.trails[1].active = false;
      return;
    }
    const speed = p.speed;
    const grounded = !p.airborne;
    const fast = grounded && speed > DRIVING_FX.smokeMinSpeed;
    const sliding = p.drifting || p.handbraking;
    let slipK = Math.min(1, Math.max(0, (p.slip - DRIVING_FX.smokeMinSlip) / (DRIVING_FX.smokeFullSlip - DRIVING_FX.smokeMinSlip)));
    if (p.handbraking) slipK = Math.max(slipK, 0.35);
    const braking = p.longAccel < -DRIVING_FX.brakeAccel && p.fwdSpeed > DRIVING_FX.smokeMinSpeed;
    const smokeK = fast ? Math.max(sliding ? slipK : 0, braking ? 0.25 : 0) : 0;
    const marking = fast && ((sliding && slipK > 0.05) || braking);
    const markAlpha = Math.min(1, 0.35 + 0.65 * Math.max(sliding ? slipK : 0, braking ? 0.6 : 0));

    const h = root.rotation.y;
    const ch = Math.cos(h), sh = Math.sin(h);
    const n = p.support;
    const sp = Math.max(1e-3, Math.hypot(p.vx, p.vz));
    const px = -p.vz / sp, pz = p.vx / sp; // sideways to the direction of travel

    for (let w = 0; w < 2; w++) {
      const lx = w === 0 ? REAR_X : -REAR_X;
      const dx = lx * ch + REAR_Z * sh;
      const dz = -lx * sh + REAR_Z * ch;
      const wx = pos.x + dx, wz = pos.z + dz;
      const wy = pos.y + (n.ny > 0.2 ? -(n.nx * dx + n.nz * dz) / n.ny : 0);
      const trail = st.trails[w];
      if (marking) {
        const gap = trail.active ? Math.hypot(wx - trail.cx, wz - trail.cz) : Infinity;
        if (trail.active && gap > BREAK_JUMP) trail.active = false;
        if (!trail.active || gap >= DRIVING_FX.skidStep) {
          skids.extend(trail, wx, wy + DRIVING_FX.skidLift, wz, px, pz, DRIVING_FX.skidWidth / 2, markAlpha);
        }
      } else {
        trail.active = false;
      }

      if (smokeK > 0) {
        st.smokeAcc[w] += DRIVING_FX.smokeRate * smokeK * dt;
        while (st.smokeAcc[w] >= 1) {
          st.smokeAcc[w] -= 1;
          const spread = DRIVING_FX.smokeSpread;
          s.x = wx + rand(-0.25, 0.25); s.y = wy + 0.3; s.z = wz + rand(-0.25, 0.25);
          s.vx = p.vx * DRIVING_FX.smokeCarry + rand(-spread, spread);
          s.vy = DRIVING_FX.smokeRise * rand(0.4, 1.4);
          s.vz = p.vz * DRIVING_FX.smokeCarry + rand(-spread, spread);
          s.life = DRIVING_FX.smokeLife * rand(0.7, 1.3);
          s.size0 = DRIVING_FX.smokeSizeStart; s.size1 = DRIVING_FX.smokeSizeEnd * rand(0.8, 1.2);
          s.alpha = DRIVING_FX.smokeOpacity * (0.5 + 0.5 * smokeK);
          const g = DRIVING_FX.smokeBrightness * rand(0.92, 1.0);
          s.r = g; s.g = g; s.b = g * 1.02;
          s.drag = 1.6; s.gravity = 0;
          smoke.spawn(s);
        }
      } else {
        st.smokeAcc[w] = 0;
      }
    }

    if (p.touchingWall && speed > 6) {
      st.sparkAcc += DRIVING_FX.sparkScrapeRate * speed * dt;
      while (st.sparkAcc >= 1) {
        st.sparkAcc -= 1;
        wallSpark(p);
      }
    } else {
      st.sparkAcc = 0;
    }
  };

  return {
    frame(dt) {
      for (let i = 0; i < world.cars.length; i++) carFx(world.cars[i], state[i], dt);
      smoke.update(dt);
      sparks.update(dt);
      skids.update(dt, DRIVING_FX.skidLife, DRIVING_FX.skidOpacity);
    },
    dispose() {
      offWall(); offCarHit(); offLanding();
      const index = world.resetHooks.indexOf(clearAll);
      if (index >= 0) world.resetHooks.splice(index, 1);
      smoke.dispose();
      sparks.dispose();
      skids.dispose();
    },
  };
}
