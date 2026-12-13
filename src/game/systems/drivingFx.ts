import * as THREE from 'three';
import type { Car } from '../../car/Car';
import type { CarPhysics } from '../../car/CarPhysics';
import { anchorsFor } from '../../render/fx/carAnchors';
import { DRIVING_FX } from '../../render/fx/drivingFxConfig';
import { createFxPools, type FxPools } from '../../render/fx/fxPools';
import type { ParticleSpawn } from '../../render/fx/particlePool';
import { SkidMarks, newSkidTrail, type SkidTrail } from '../../render/fx/skidMarks';
import { StreetSkids } from '../../render/fx/streetSkids';
import { RENDER } from '../../render/renderConfig';
import type { GameBus } from '../events';
import { FX } from '../fx';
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
  burnout: number; // s left of the start-line wheelspin window
  driftT: number; // s of the current drift
  driftX: number; driftZ: number; // where it began
  lastX: number; lastZ: number; // where the car was last frame
  prevY: number; prevVy: number; havePrev: boolean;
  bottomCool: number; // s before another bottoming-out burst
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The system plus the particle pools it owns (updated and disposed here, spawned into by the nitro and wind systems too). */
export type DrivingFxSystem = System & { pools: FxPools };

/**
 * Frame system: tyre smoke and skid marks while sliding or braking hard (wider the more the car
 * slips), start-line burnouts, a lingering haze over a long drift, sparks and a light pulse on wall
 * hits, scrapes and car contact (ricocheting along the wall, with scuffs on the barrier), underbody
 * sparks on hard landings and bottoming out, dust on landings, plus a static mesh of old marks laid
 * on the street when the race loads. Visual only: reads car state and bus events, never writes the
 * simulation. Where effects attach comes from the car's FX anchors, not its mesh. Every racer gets
 * effects within `spawnRange` of the camera.
 */
export function drivingFxSystem(world: World<Car>, bus: GameBus, scene: THREE.Scene, camera: THREE.Camera): DrivingFxSystem {
  const scale = RENDER.gfxPreset === 'low' ? 0.5 : 1;
  const pools = createFxPools(scene);
  const { smoke, sparks, flash, glow } = pools;
  const skids = new SkidMarks(Math.round(DRIVING_FX.skidPool * scale), { color: new THREE.Color(0.018, 0.019, 0.022), tread: DRIVING_FX.skidTread });
  const scuffs = new SkidMarks(Math.round(DRIVING_FX.scuffPool * scale), { color: new THREE.Color(0.02, 0.018, 0.016), tread: 0 });
  // Old marks from earlier traffic on this street: built once, in their own mesh, never the live ring.
  const street = new StreetSkids(world.track, DRIVING_FX.streetSkidSeed, DRIVING_FX.streetSkids ? Math.round(DRIVING_FX.streetSkidBudget * scale) : 0, DRIVING_FX.skidLift - 0.004);
  scene.add(skids.mesh, scuffs.mesh, street.mesh);

  const anchors = world.cars.map(c => anchorsFor(c.vis.root));
  const state: CarFx[] = world.cars.map(c => ({
    rear: [newSkidTrail(), newSkidTrail()],
    front: [newSkidTrail(), newSkidTrail()],
    scuff: newSkidTrail(),
    smokeAcc: [0, 0],
    sparkAcc: 0,
    revision: c.phys.placementRevision,
    burnout: 0, driftT: 0, driftX: 0, driftZ: 0, lastX: 0, lastZ: 0,
    prevY: 0, prevVy: 0, havePrev: false, bottomCool: 0,
  }));
  // Separate spawn objects: sparks carry a road height and bounce, smoke and flashes must not.
  const s: ParticleSpawn = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size0: 1, size1: 1, alpha: 1, r: 1, g: 1, b: 1, drag: 0, gravity: 0 };
  const sp: ParticleSpawn = { ...s, floorY: 0, bounce: 0 };

  const on = () => FX.enabled && DRIVING_FX.enabled;
  const inRange = (x: number, z: number) => {
    const r = DRIVING_FX.spawnRange;
    const dx = x - camera.position.x, dz = z - camera.position.z;
    return dx * dx + dz * dz < r * r;
  };

  /**
   * One spark. `bx, bz` is the horizontal velocity it carries off (embers keep a third of it), `ox, oz`
   * the unit direction it is thrown out along at `outMin..outMax` m/s. `ground` is the road height
   * under the car, or NaN in the air (no bounce).
   */
  const spark = (x: number, y: number, z: number, bx: number, bz: number, ox: number, oz: number, ground: number, hot = 1, outMin = 1.5, outMax = 7) => {
    const ember = Math.random() < DRIVING_FX.sparkEmberShare;
    const out = rand(outMin, outMax) * (ember ? 0.3 : 1);
    const carry = ember ? 0.36 : 1;
    sp.x = x; sp.y = y; sp.z = z;
    sp.vx = bx * carry + ox * out + rand(-2, 2) * (ember ? 0.3 : 1);
    sp.vy = rand(1, 5.5) * (ember ? 0.4 : 1);
    sp.vz = bz * carry + oz * out + rand(-2, 2) * (ember ? 0.3 : 1);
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

  // Crash light budget. A pile-up fires many contacts within a few milliseconds, and every one adds
  // an additive flash, glows and sparks; stacked, they blow out to white. Each new crash light is
  // dimmed by how much crash light is still fresh. Sim time, so it decays the same at any frame rate.
  let heat = 0;
  let heatAt = 0;
  const lightShare = (k: number) => {
    const t = world.time;
    heat *= Math.exp(-Math.max(0, t - heatAt) / Math.max(0.02, DRIVING_FX.crashLightDecay));
    heatAt = t;
    const share = 1 / (1 + heat * DRIVING_FX.crashLightDim);
    heat += k;
    return share;
  };

  /** A fading orange light on the road at (x, y, z) and, against a wall, on the barrier face (`wall` = unit normal into the wall). */
  const hitGlow = (x: number, y: number, z: number, k: number, p: CarPhysics, wall: { nx: number; nz: number } | null, share = 1) => {
    const r = DRIVING_FX.hitGlowRadius * Math.min(1.2, k), g = DRIVING_FX.hitGlowBrightness * Math.min(1, 0.4 + k) * share;
    const n = p.support;
    const tx = wall ? -wall.nz : Math.cos(p.heading), tz = wall ? wall.nx : -Math.sin(p.heading);
    glow.pulse(x, y + 0.02, z, n.nx, n.ny, n.nz, tx, 0, tz, r, r * 0.8, g, g * 0.45, g * 0.12, DRIVING_FX.hitGlowLife);
    if (wall) glow.pulse(x, y + 0.45, z, -wall.nx, 0, -wall.nz, tx, 0, tz, r * 0.9, r * 0.55, g, g * 0.45, g * 0.12, DRIVING_FX.hitGlowLife);
  };

  /** The point on the car's wall-side flank (wall normal points from the car into the wall). */
  const flank = (i: number, p: CarPhysics, along: number, out: { x: number; z: number }) => {
    const n = p.wallNormal;
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    out.x = p.x + n.nx * anchors[i].halfWidth + fx * along;
    out.z = p.z + n.nz * anchors[i].halfWidth + fz * along;
  };
  const pt = { x: 0, z: 0 };

  /**
   * A wall spark. Its velocity is the car's reflected off the wall plane (the contact normal points
   * into the wall), so a scrape sends them along the wall the way the car is going and a hard hit
   * bounces them back out. Each keeps a random share of that speed, which fans them along the wall.
   */
  const wallSpark = (i: number, p: CarPhysics) => {
    const n = p.wallNormal;
    flank(i, p, rand(-0.75, 0.75) * anchors[i].halfLength, pt);
    const vn = Math.max(0, p.vx * n.nx + p.vz * n.nz); // speed into the wall
    const k = DRIVING_FX.sparkRicochet * (1 - DRIVING_FX.sparkFan * Math.random());
    const rx = (p.vx - 2 * vn * n.nx) * k, rz = (p.vz - 2 * vn * n.nz) * k;
    spark(pt.x, p.y + rand(0.2, 0.6), pt.z, rx, rz, -n.nx, -n.nz, p.airborne ? NaN : p.y, 1, 0.5, 2.2 + vn * 0.2);
  };

  /** Sparks dragged along the road from under the car, between its wheels. */
  const underbody = (i: number, car: Car, k: number) => {
    const p = car.phys;
    const a = anchors[i];
    const h = car.vis.root.rotation.y;
    const ch = Math.cos(h), sh = Math.sin(h);
    const zf = a.frontWheels[0].z, zr = a.rearWheels[0].z;
    const count = Math.round(DRIVING_FX.sparkBottomOut * Math.min(2, k));
    for (let n = 0; n < count; n++) {
      const lx = rand(-0.6, 0.6), lz = rand(zr, zf);
      const drag = rand(0.7, 0.95);
      spark(p.x + lx * ch + lz * sh, p.y + 0.08, p.z - lx * sh + lz * ch, p.vx * drag, p.vz * drag, 0, 0, p.y, 1, 0, 0);
    }
    const g = DRIVING_FX.hitGlowBrightness * 0.6 * lightShare(Math.min(1.4, k) * 0.6), r = 2.4 * Math.min(1.4, k);
    glow.pulse(p.x, p.y + 0.02, p.z, p.support.nx, p.support.ny, p.support.nz, sh, 0, ch, r * 1.3, r, g, g * 0.45, g * 0.12, DRIVING_FX.hitGlowLife);
  };

  const offWall = bus.on('wallHit', ({ car, impact }) => {
    const i = world.cars.indexOf(car as Car);
    const p = car.phys;
    if (i < 0 || !on() || impact < 2 || !inRange(p.x, p.z)) return;
    const k = Math.min(1.6, Math.max(0.35, impact / 20));
    const share = lightShare(k);
    const count = Math.round(DRIVING_FX.sparkHitCount * Math.min(1.5, Math.max(0.2, impact / 20)) * share);
    for (let n = 0; n < count; n++) wallSpark(i, p);
    flank(i, p, 0, pt);
    flashAt(pt.x, p.y + 0.5, pt.z, k, DRIVING_FX.flashBrightness * share);
    hitGlow(pt.x, p.y, pt.z, k, p, p.wallNormal, share);
  });

  const offCarHit = bus.on('carHit', ({ a, b, impulse }) => {
    const pa = a.phys, pb = b.phys;
    const x = (pa.x + pb.x) / 2, z = (pa.z + pb.z) / 2;
    if (!on() || impulse < 1.5 || !inRange(x, z)) return;
    const y = (pa.y + pb.y) / 2 + 0.5;
    const ground = pa.airborne || pb.airborne ? NaN : (pa.y + pb.y) / 2;
    let nx = pb.x - pa.x, nz = pb.z - pa.z;
    const len = Math.hypot(nx, nz) || 1;
    nx /= len; nz /= len;
    const k = Math.min(1.5, Math.max(0.3, impulse / 10));
    const share = lightShare(k);
    const count = Math.round(DRIVING_FX.sparkCarHitCount * Math.min(1.5, impulse / 10) * share);
    for (let n = 0; n < count; n++) {
      // Throw sideways from the contact, either way along the perpendicular.
      const side = Math.random() < 0.5 ? -1 : 1;
      const src = Math.random() < 0.5 ? pa : pb;
      spark(x, y, z, src.vx * 0.55, src.vz * 0.55, -nz * side, nx * side, ground);
    }
    flashAt(x, y, z, k, DRIVING_FX.flashBrightness * share);
    hitGlow(x, y - 0.5, z, k, pa, null, share);
  });

  const offLanding = bus.on('landing', ({ car, impact }) => {
    if (!on()) return;
    const p = car.phys;
    const i = world.cars.indexOf(car as Car);
    if (i >= 0) state[i].bottomCool = 0.5; // the landing burst is this touchdown's scrape
    if (impact < DRIVING_FX.dustMinImpact || !inRange(p.x, p.z)) return;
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
    if (impact >= DRIVING_FX.sparkLandingImpact && i >= 0) underbody(i, car as Car, impact / DRIVING_FX.sparkLandingImpact);
  });

  /** The flash of rubber and smoke every racer leaves off the line. */
  const offStart = bus.on('raceStart', () => {
    if (!on()) return;
    for (let i = 0; i < world.cars.length; i++) {
      state[i].burnout = DRIVING_FX.burnoutTime;
      const p = world.cars[i].phys;
      if (!inRange(p.x, p.z)) continue;
      const h = world.cars[i].vis.root.rotation.y;
      const ch = Math.cos(h), sh = Math.sin(h);
      for (const rw of anchors[i].rearWheels) {
        // A light grey wisp per wheel: the whole grid fires at once, so big pale puffs become a fog wall.
        for (let k = 0; k < DRIVING_FX.startPuffs; k++) {
          s.x = p.x + rw.x * ch + rw.z * sh + rand(-0.3, 0.3); s.y = p.y + 0.3; s.z = p.z - rw.x * sh + rw.z * ch + rand(-0.3, 0.3);
          s.vx = rand(-1.2, 1.2) - sh * rand(0.5, 3); s.vy = rand(0.3, 1.0); s.vz = rand(-1.2, 1.2) - ch * rand(0.5, 3);
          s.life = rand(0.7, 1.1);
          s.size0 = 0.5; s.size1 = rand(1.8, 2.6);
          s.alpha = DRIVING_FX.startPuffOpacity;
          const g = rand(0.55, 0.68);
          s.r = g; s.g = g; s.b = g * 1.02;
          s.drag = 1.6; s.gravity = 0;
          smoke.spawn(s);
        }
      }
    }
  });

  const endTrails = (st: CarFx) => {
    st.rear[0].active = st.rear[1].active = st.front[0].active = st.front[1].active = false;
    st.scuff.active = false;
  };

  const clearAll = () => {
    heat = heatAt = 0;
    pools.clear();
    skids.clear();
    scuffs.clear();
    for (let i = 0; i < state.length; i++) {
      const st = state[i];
      endTrails(st);
      st.smokeAcc[0] = st.smokeAcc[1] = 0;
      st.sparkAcc = 0;
      st.burnout = 0;
      st.driftT = 0;
      st.havePrev = false;
      st.bottomCool = 0;
      st.revision = world.cars[i].phys.placementRevision;
    }
  };
  world.resetHooks.push(clearAll);

  /** Writes one mark point for a wheel, or ends its trail. `k` is the mark strength 0..1, `wide` a width multiplier. */
  const mark = (trail: SkidTrail, on: boolean, wx: number, wy: number, wz: number, px: number, pz: number, k: number, wide: number) => {
    if (!on) {
      trail.active = false;
      return;
    }
    const gap = trail.active ? Math.hypot(wx - trail.cx, wz - trail.cz) : Infinity;
    if (trail.active && gap > BREAK_JUMP) trail.active = false;
    if (!trail.active || gap >= DRIVING_FX.skidStep) {
      const width = (DRIVING_FX.skidWidth / 2) * (DRIVING_FX.skidMinWidth + (1 - DRIVING_FX.skidMinWidth) * k) * wide;
      const alpha = Math.min(1, 0.12 + 0.88 * Math.pow(k, 0.75));
      skids.extend(trail, wx, wy + DRIVING_FX.skidLift, wz, px, 0, pz, width, alpha);
    }
  };

  /** A faint low cloud that stays over the corner after a long drift, spread along the slide. */
  const driftHaze = (st: CarFx, y: number) => {
    const n = Math.min(10, Math.max(3, Math.round(st.driftT * 2.5)));
    for (let k = 0; k < n; k++) {
      const u = Math.random();
      s.x = st.driftX + (st.lastX - st.driftX) * u + rand(-2, 2);
      s.y = y + rand(0.3, 0.9);
      s.z = st.driftZ + (st.lastZ - st.driftZ) * u + rand(-2, 2);
      s.vx = rand(-0.3, 0.3); s.vy = rand(0.05, 0.3); s.vz = rand(-0.3, 0.3);
      s.life = DRIVING_FX.driftHazeLife * rand(0.8, 1.2);
      s.size0 = 2.5; s.size1 = DRIVING_FX.driftHazeSize * rand(0.8, 1.2);
      s.alpha = DRIVING_FX.driftHazeOpacity;
      const g = rand(0.74, 0.82);
      s.r = g; s.g = g; s.b = g * 1.03;
      s.drag = 0.6; s.gravity = 0;
      smoke.spawn(s);
    }
  };

  const carFx = (i: number, car: Car, st: CarFx, dt: number) => {
    const p = car.phys;
    const root = car.vis.root;
    const a = anchors[i];
    if (st.revision !== p.placementRevision) {
      st.revision = p.placementRevision;
      endTrails(st);
      st.driftT = 0;
      st.havePrev = false;
    }
    const pos = root.position;
    if (!inRange(pos.x, pos.z)) {
      endTrails(st);
      st.driftT = 0;
      st.havePrev = false;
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
    let smokeK = fast ? Math.max(slideK, braking ? 0.25 : 0) : 0;
    // Mark strength follows slip continuously (braking alone leaves a lighter mark).
    let markK = fast ? Math.max(slideK, braking ? 0.6 : 0) : 0;
    // Marks widen with the slip angle: they fan out at the apex of a drift.
    let wide = 1 + DRIVING_FX.skidSlipWidth * Math.min(1, p.slip / DRIVING_FX.skidSlipCap) * (fast && sliding ? 1 : 0);
    let smokeRate = DRIVING_FX.smokeRate;

    // Start-line wheelspin: two short black stripes and a smoke cloud while the car pulls away.
    if (st.burnout > 0) {
      st.burnout -= dt;
      if (grounded && p.fwdSpeed < DRIVING_FX.burnoutMaxSpeed && p.longAccel > 3) {
        const spin = 1 - p.fwdSpeed / DRIVING_FX.burnoutMaxSpeed;
        markK = Math.max(markK, 0.55 + 0.4 * spin);
        smokeK = Math.max(smokeK, 0.3 * spin + 0.1); // a light haze: the whole grid spins up at once
        wide = Math.max(wide, 1.3);
        if (slideK <= 0) smokeRate = DRIVING_FX.burnoutSmoke; // its own (lower) rate unless the car is also sliding
      } else if (p.fwdSpeed >= DRIVING_FX.burnoutMaxSpeed) {
        st.burnout = 0;
      }
    }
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
      // A burnout lays its marks straight along the car, not along a velocity that is still near zero.
      const mx = st.burnout > 0 && vspeed < 3 ? ch : px, mz = st.burnout > 0 && vspeed < 3 ? -sh : pz;
      mark(st.rear[w], marking, wx, wy, wz, mx, mz, markK, wide);

      const fdx = fw.x * ch + fw.z * sh;
      const fdz = -fw.x * sh + fw.z * ch;
      mark(st.front[w], frontK > 0.02, pos.x + fdx, roadY(fdx, fdz), pos.z + fdz, px, pz, frontK, wide);

      if (smokeK > 0) {
        st.smokeAcc[w] += smokeRate * smokeK * dt;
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

    // Drift haze: remember where a slide began; when a long one ends, leave a cloud over it.
    if (p.drifting && grounded) {
      if (st.driftT === 0) { st.driftX = pos.x; st.driftZ = pos.z; }
      st.driftT += dt;
      st.lastX = pos.x; st.lastZ = pos.z;
    } else if (st.driftT > 0) {
      if (st.driftT >= DRIVING_FX.driftHazeMin) driftHaze(st, pos.y);
      st.driftT = 0;
    }

    // Bottoming out: a hard upward kick of the car on the road (a dip or the foot of a ramp) scrapes the floor.
    st.bottomCool -= dt;
    if (st.havePrev && dt > 0.003) {
      const vy = (pos.y - st.prevY) / dt;
      const acc = (vy - st.prevVy) / dt;
      st.prevVy = vy;
      if (grounded && speed > DRIVING_FX.bottomOutMinSpeed && acc > DRIVING_FX.bottomOutAccel && st.bottomCool <= 0) {
        st.bottomCool = 0.5;
        underbody(i, car, Math.min(1.6, acc / DRIVING_FX.bottomOutAccel));
      }
    }
    st.prevY = pos.y;
    st.havePrev = true;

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
      // The scrape lights the road and the barrier, orange and flickering.
      const sk = Math.min(1, speed / 40);
      const gr = DRIVING_FX.sparkGlowRadius * (0.6 + 0.4 * sk);
      const gb = DRIVING_FX.sparkGlowBrightness * sk * (0.55 + 0.45 * Math.random());
      // Centred behind the car, where the sparks trail, so the car body doesn't hide it from the chase camera.
      const tx = -wn.nz, tz = wn.nx;
      const back = a.halfLength * 0.6 + gr * 0.45;
      const gx = sx - Math.sin(p.heading) * back, gz = sz - Math.cos(p.heading) * back;
      glow.add(gx, roadY(gx - pos.x, gz - pos.z) + 0.02, gz, n.nx, n.ny, n.nz, tx, 0, tz, gr * 1.3, gr * 0.8, gb, gb * 0.45, gb * 0.12);
      glow.add(gx, sy, gz, -wn.nx, 0, -wn.nz, tx, 0, tz, gr * 1.3, gr * 0.6, gb, gb * 0.45, gb * 0.12);
    } else {
      st.sparkAcc = 0;
      st.scuff.active = false;
    }
  };

  let wasOn = true;
  const system: DrivingFxSystem = {
    pools,
    frame(dt) {
      const live = on();
      if (live !== wasOn) {
        wasOn = live;
        skids.mesh.visible = scuffs.mesh.visible = live;
        if (!live) {
          clearAll();
          street.update(0);
        }
      }
      if (!live) return;
      for (let i = 0; i < world.cars.length; i++) carFx(i, world.cars[i], state[i], dt);
      pools.update(dt);
      skids.update(dt, DRIVING_FX.skidLife, DRIVING_FX.skidOpacity, DRIVING_FX.skidTread);
      scuffs.update(dt, 0, DRIVING_FX.scuffOpacity);
      street.update(DRIVING_FX.streetSkidOpacity);
    },
    dispose() {
      offWall(); offCarHit(); offLanding(); offStart();
      const index = world.resetHooks.indexOf(clearAll);
      if (index >= 0) world.resetHooks.splice(index, 1);
      pools.dispose();
      skids.dispose();
      scuffs.dispose();
      street.dispose();
    },
  };
  return system;
}
