import * as THREE from 'three';
import type { Car } from '../../car/Car';
import type { CarPhysics } from '../../car/CarPhysics';
import { anchorsFor } from '../../render/fx/carAnchors';
import { DRIVING_FX } from '../../render/fx/drivingFxConfig';
import { createFxPools, type FxPools } from '../../render/fx/fxPools';
import type { ParticleSpawn } from '../../render/fx/particlePool';
import { SkidMarks, newSkidTrail, type SkidTrail } from '../../render/fx/skidMarks';
import { RENDER } from '../../render/renderConfig';
import type { GameBus } from '../events';
import type { System } from '../system';
import type { World } from '../world';

const BREAK_JUMP = 4; // m: a longer gap between mark points starts a new trail (teleport, reset)

interface CarFx {
  rear: [SkidTrail, SkidTrail];
  front: [SkidTrail, SkidTrail];
  scuff: SkidTrail;
  smokeAcc: [number, number];
  sparkAcc: number;
  revision: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The system plus the particle pools it owns (updated and disposed here, spawned into by the nitro system too). */
export type DrivingFxSystem = System & { pools: FxPools };

/**
 * Frame system: tyre smoke and skid marks while sliding or braking hard, sparks and a contact flash on
 * wall hits, scrapes and car contact (plus dark scuffs on the barrier), dust on hard landings. Visual
 * only: reads car state and bus events, never writes the simulation. Where effects attach comes from
 * the car's FX anchors, not its mesh. Every racer gets effects within `spawnRange` of the camera.
 */
export function drivingFxSystem(world: World<Car>, bus: GameBus, scene: THREE.Scene, camera: THREE.Camera): DrivingFxSystem {
  const scale = RENDER.gfxPreset === 'low' ? 0.5 : 1;
  const pools = createFxPools(scene);
  const { smoke, sparks, flash } = pools;
  const skids = new SkidMarks(Math.round(DRIVING_FX.skidPool * scale), { color: new THREE.Color(0.018, 0.019, 0.022), tread: DRIVING_FX.skidTread });
  const scuffs = new SkidMarks(Math.round(DRIVING_FX.scuffPool * scale), { color: new THREE.Color(0.02, 0.018, 0.016), tread: 0 });
  scene.add(skids.mesh, scuffs.mesh);

  const anchors = world.cars.map(c => anchorsFor(c.vis.root));
  const state: CarFx[] = world.cars.map(c => ({
    rear: [newSkidTrail(), newSkidTrail()],
    front: [newSkidTrail(), newSkidTrail()],
    scuff: newSkidTrail(),
    smokeAcc: [0, 0],
    sparkAcc: 0,
    revision: c.phys.placementRevision,
  }));
  // Separate spawn objects: sparks carry a road height and bounce, smoke and flashes must not.
  const s: ParticleSpawn = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size0: 1, size1: 1, alpha: 1, r: 1, g: 1, b: 1, drag: 0, gravity: 0 };
  const sp: ParticleSpawn = { ...s, floorY: 0, bounce: 0 };

  const inRange = (x: number, z: number) => {
    const r = DRIVING_FX.spawnRange;
    const dx = x - camera.position.x, dz = z - camera.position.z;
    return dx * dx + dz * dz < r * r;
  };

  /** One spark. `ground` is the road height under the car, or NaN in the air (no bounce). */
  const spark = (x: number, y: number, z: number, p: CarPhysics, ox: number, oz: number, ground: number, hot = 1) => {
    const ember = Math.random() < DRIVING_FX.sparkEmberShare;
    const out = rand(1.5, 7) * (ember ? 0.3 : 1);
    sp.x = x; sp.y = y; sp.z = z;
    sp.vx = p.vx * (ember ? 0.2 : 0.55) + ox * out + rand(-2, 2) * (ember ? 0.3 : 1);
    sp.vy = rand(1, 5.5) * (ember ? 0.4 : 1);
    sp.vz = p.vz * (ember ? 0.2 : 0.55) + oz * out + rand(-2, 2) * (ember ? 0.3 : 1);
    sp.life = DRIVING_FX.sparkLife * rand(0.5, 1.5) * (ember ? rand(2.5, 4) : 1);
    const size = DRIVING_FX.sparkSize * rand(0.6, 1.4) * (ember ? 0.8 : 1);
    sp.size0 = size; sp.size1 = size * 0.5;
    sp.alpha = 1;
    sp.r = DRIVING_FX.sparkBrightness * rand(0.7, 1.2) * hot * (ember ? 0.45 : 1); // heat pool: r is the brightness
    sp.drag = ember ? 2.4 : 1.2;
    sp.gravity = ember ? 9 : 14;
    sp.floorY = Number.isNaN(ground) ? -1e9 : ground;
    sp.bounce = DRIVING_FX.sparkBounce * rand(0.7, 1.2);
    sparks.spawn(sp);
  };

  /** An HDR glow at a contact point, scaled by `k` (1 = a 20 m/s hit). */
  const flashAt = (x: number, y: number, z: number, k: number, brightness = DRIVING_FX.flashBrightness, life = DRIVING_FX.flashLife) => {
    s.x = x; s.y = y; s.z = z;
    s.vx = s.vy = s.vz = 0;
    s.life = life;
    s.size0 = DRIVING_FX.flashSize * 0.3 * k; s.size1 = DRIVING_FX.flashSize * k;
    s.alpha = 1;
    s.r = brightness; s.g = brightness * 0.72; s.b = brightness * 0.38;
    s.drag = 0; s.gravity = 0;
    flash.spawn(s);
  };

  /** The point on the car's wall-side flank (wall normal points from the car into the wall). */
  const flank = (i: number, p: CarPhysics, along: number, out: { x: number; z: number }) => {
    const n = p.wallNormal;
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    out.x = p.x + n.nx * anchors[i].halfWidth + fx * along;
    out.z = p.z + n.nz * anchors[i].halfWidth + fz * along;
  };
  const pt = { x: 0, z: 0 };

  const wallSpark = (i: number, p: CarPhysics) => {
    const n = p.wallNormal;
    flank(i, p, rand(-0.75, 0.75) * anchors[i].halfLength, pt);
    spark(pt.x, p.y + rand(0.2, 0.6), pt.z, p, -n.nx, -n.nz, p.airborne ? NaN : p.y);
  };

  const offWall = bus.on('wallHit', ({ car, impact }) => {
    const i = world.cars.indexOf(car as Car);
    const p = car.phys;
    if (i < 0 || !DRIVING_FX.enabled || impact < 2 || !inRange(p.x, p.z)) return;
    const count = Math.round(DRIVING_FX.sparkHitCount * Math.min(2, Math.max(0.2, impact / 20)));
    for (let k = 0; k < count; k++) wallSpark(i, p);
    flank(i, p, 0, pt);
    flashAt(pt.x, p.y + 0.5, pt.z, Math.min(1.6, Math.max(0.35, impact / 20)));
  });

  const offCarHit = bus.on('carHit', ({ a, b, impulse }) => {
    const pa = a.phys, pb = b.phys;
    const x = (pa.x + pb.x) / 2, z = (pa.z + pb.z) / 2;
    if (!DRIVING_FX.enabled || impulse < 1.5 || !inRange(x, z)) return;
    const y = (pa.y + pb.y) / 2 + 0.5;
    const ground = pa.airborne || pb.airborne ? NaN : (pa.y + pb.y) / 2;
    let nx = pb.x - pa.x, nz = pb.z - pa.z;
    const len = Math.hypot(nx, nz) || 1;
    nx /= len; nz /= len;
    const count = Math.round(DRIVING_FX.sparkCarHitCount * Math.min(2, impulse / 10));
    for (let k = 0; k < count; k++) {
      // Throw sideways from the contact, either way along the perpendicular.
      const side = Math.random() < 0.5 ? -1 : 1;
      spark(x, y, z, Math.random() < 0.5 ? pa : pb, -nz * side, nx * side, ground);
    }
    flashAt(x, y, z, Math.min(1.5, Math.max(0.3, impulse / 10)));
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
        spark(p.x, p.y + 0.15, p.z, p, Math.cos(a), Math.sin(a), p.y);
      }
    }
  });

  const endTrails = (st: CarFx) => {
    st.rear[0].active = st.rear[1].active = st.front[0].active = st.front[1].active = false;
    st.scuff.active = false;
  };

  const clearAll = () => {
    pools.clear();
    skids.clear();
    scuffs.clear();
    for (let i = 0; i < state.length; i++) {
      const st = state[i];
      endTrails(st);
      st.smokeAcc[0] = st.smokeAcc[1] = 0;
      st.sparkAcc = 0;
      st.revision = world.cars[i].phys.placementRevision;
    }
  };
  world.resetHooks.push(clearAll);

  /** Writes one mark point for a wheel, or ends its trail. `k` is the mark strength 0..1. */
  const mark = (trail: SkidTrail, on: boolean, wx: number, wy: number, wz: number, px: number, pz: number, k: number) => {
    if (!on) {
      trail.active = false;
      return;
    }
    const gap = trail.active ? Math.hypot(wx - trail.cx, wz - trail.cz) : Infinity;
    if (trail.active && gap > BREAK_JUMP) trail.active = false;
    if (!trail.active || gap >= DRIVING_FX.skidStep) {
      const width = (DRIVING_FX.skidWidth / 2) * (DRIVING_FX.skidMinWidth + (1 - DRIVING_FX.skidMinWidth) * k);
      const alpha = Math.min(1, 0.12 + 0.88 * Math.pow(k, 0.75));
      skids.extend(trail, wx, wy + DRIVING_FX.skidLift, wz, px, 0, pz, width, alpha);
    }
  };

  const carFx = (i: number, car: Car, st: CarFx, dt: number) => {
    const p = car.phys;
    const root = car.vis.root;
    const a = anchors[i];
    if (st.revision !== p.placementRevision) {
      st.revision = p.placementRevision;
      endTrails(st);
    }
    const pos = root.position;
    if (!DRIVING_FX.enabled || !inRange(pos.x, pos.z)) {
      endTrails(st);
      return;
    }
    const speed = p.speed;
    const grounded = !p.airborne;
    const fast = grounded && speed > DRIVING_FX.smokeMinSpeed;
    const sliding = p.drifting || p.handbraking;
    let slipK = Math.min(1, Math.max(0, (p.slip - DRIVING_FX.smokeMinSlip) / (DRIVING_FX.smokeFullSlip - DRIVING_FX.smokeMinSlip)));
    if (p.handbraking) slipK = Math.max(slipK, 0.35);
    const braking = p.longAccel < -DRIVING_FX.brakeAccel && p.fwdSpeed > DRIVING_FX.smokeMinSpeed;
    const slideK = sliding ? slipK : 0;
    const smokeK = fast ? Math.max(slideK, braking ? 0.25 : 0) : 0;
    // Mark strength follows slip continuously (braking alone leaves a lighter mark).
    const markK = fast ? Math.max(slideK, braking ? 0.6 : 0) : 0;
    const marking = markK > DRIVING_FX.skidMinSlipK;
    const frontK = fast && sliding ? smooth(DRIVING_FX.skidFrontSlipK, 1, slipK) * DRIVING_FX.skidFrontStrength : 0;

    const h = root.rotation.y;
    const ch = Math.cos(h), sh = Math.sin(h);
    const n = p.support;
    const vspeed = Math.max(1e-3, Math.hypot(p.vx, p.vz));
    const px = -p.vz / vspeed, pz = p.vx / vspeed; // sideways to the direction of travel
    const roadY = (dx: number, dz: number) => pos.y + (n.ny > 0.2 ? -(n.nx * dx + n.nz * dz) / n.ny : 0);

    for (let w = 0; w < 2; w++) {
      const rw = a.rearWheels[w], fw = a.frontWheels[w];
      const dx = rw.x * ch + rw.z * sh;
      const dz = -rw.x * sh + rw.z * ch;
      const wx = pos.x + dx, wz = pos.z + dz, wy = roadY(dx, dz);
      mark(st.rear[w], marking, wx, wy, wz, px, pz, markK);

      const fdx = fw.x * ch + fw.z * sh;
      const fdz = -fw.x * sh + fw.z * ch;
      mark(st.front[w], frontK > 0.02, pos.x + fdx, roadY(fdx, fdz), pos.z + fdz, px, pz, frontK);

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

    if (p.touchingWall && speed > 6 && grounded) {
      st.sparkAcc += DRIVING_FX.sparkScrapeRate * speed * dt;
      while (st.sparkAcc >= 1) {
        st.sparkAcc -= 1;
        wallSpark(i, p);
      }
      // A dark scrape on the barrier face, just in front of the wall, along the car's travel.
      const wn = p.wallNormal;
      const reach = a.halfWidth + wn.distance - 0.03;
      const sx = pos.x + wn.nx * reach, sz = pos.z + wn.nz * reach;
      const sy = pos.y + DRIVING_FX.scuffHeight;
      const t = st.scuff;
      const gap = t.active ? Math.hypot(sx - t.cx, sz - t.cz) : Infinity;
      if (t.active && gap > BREAK_JUMP) t.active = false;
      if (!t.active || gap >= DRIVING_FX.scuffStep) {
        const sk = Math.min(1, speed / 40);
        scuffs.extend(t, sx, sy, sz, 0, 1, 0, (DRIVING_FX.scuffWidth / 2) * (0.6 + 0.4 * sk), 0.45 + 0.55 * sk);
      }
    } else {
      st.sparkAcc = 0;
      st.scuff.active = false;
    }
  };

  const system: DrivingFxSystem = {
    pools,
    frame(dt) {
      for (let i = 0; i < world.cars.length; i++) carFx(i, world.cars[i], state[i], dt);
      pools.update(dt);
      skids.update(dt, DRIVING_FX.skidLife, DRIVING_FX.skidOpacity, DRIVING_FX.skidTread);
      scuffs.update(dt, 0, DRIVING_FX.scuffOpacity);
    },
    dispose() {
      offWall(); offCarHit(); offLanding();
      const index = world.resetHooks.indexOf(clearAll);
      if (index >= 0) world.resetHooks.splice(index, 1);
      pools.dispose();
      skids.dispose();
      scuffs.dispose();
    },
  };
  return system;
}
