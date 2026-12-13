import * as THREE from 'three';
import type { Car } from '../../car/Car';
import { anchorsFor, CarFrame, type CarFxAnchors, type FxPoint } from '../../render/fx/carAnchors';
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
  colour: THREE.Color; // vehicle-specific boost accent in linear space
  revision: number;
  burst: number; // 0..1 onset accent decaying rapidly after nitroStart
  boostTime: number; // s of continuous boost, for the ember trickle
  emberAcc: number;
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
    colour: new THREE.Color(c.vis.boostHex ?? c.hex),
    revision: c.phys.placementRevision,
    burst: 0,
    boostTime: 0,
    emberAcc: 0,
  }));

  const frame = new CarFrame();
  const at: FxPoint = { x: 0, y: 0, z: 0 };
  const dir: FxPoint = { x: 0, y: 0, z: 0 };
  const s: ParticleSpawn = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size0: 1, size1: 1, alpha: 1, r: 1, g: 1, b: 1, drag: 0, gravity: 0 };
  const sp: ParticleSpawn = { ...s, floorY: 0, bounce: 0 };
  const headCol = new THREE.Color();

  const active = (x: number, z: number) => {
    if (!FX.enabled || !DRIVING_FX.enabled) return false;
    const r = DRIVING_FX.spawnRange;
    const dx = x - camera.position.x, dz = z - camera.position.z;
    return dx * dx + dz * dz < r * r;
  };

  const offStart = bus.on('nitroStart', ({ car }) => {
    const i = world.cars.indexOf(car as Car);
    if (i < 0) return;
    state[i].burst = 1;
    if (!active(car.phys.x, car.phys.z)) return;
    const p = car.phys;
    const root = world.cars[i].vis.root;
    const col = state[i].colour;
    frame.update(root);
    // The backfire lights the road behind the car for an instant.
    const sn = p.support;
    frame.dir(0, 0, 1, dir);
    const fl = Math.hypot(dir.x, dir.z) || 1;
    frame.point(0, 0, -2.6, at);
    const pulseG = DRIVING_FX.nitroGlowBrightness * 2.1;
    pools.glow.pulse(at.x, p.y + 0.02, at.z, sn.nx, sn.ny, sn.nz, dir.x / fl, 0, dir.z / fl, 3.2, 2.0,
      pulseG * (0.45 + 0.55 * col.r), pulseG * (0.28 + 0.55 * col.g), pulseG * (0.12 + 0.55 * col.b), 0.3);
    for (const e of anchors[i].exhausts) {
      frame.point(e.x, e.y, e.z, at);
      frame.dir(e.dx, e.dy, e.dz, dir);
      // HDR flash at the nozzle
      s.x = at.x; s.y = at.y; s.z = at.z;
      s.vx = p.vx; s.vy = 0; s.vz = p.vz;
      s.life = 0.14;
      s.size0 = 0.25; s.size1 = 0.9;
      s.alpha = 1;
      // Warm core blended with the model's boost accent; stays below blinding white in chase view.
      s.r = DRIVING_FX.backfireFlash * (0.55 + 0.45 * col.r);
      s.g = DRIVING_FX.backfireFlash * (0.3 + 0.45 * col.g);
      s.b = DRIVING_FX.backfireFlash * (0.12 + 0.45 * col.b);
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
        s.size0 = 0.25; s.size1 = rand(0.9, 1.4);
        s.alpha = 0.25;
        const g = rand(0.3, 0.4); // a thin dark wisp, not a pale cloud over the car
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
      state[i].burst = state[i].boostTime = state[i].emberAcc = 0;
      state[i].revision = world.cars[i].phys.placementRevision;
    }
  };
  world.resetHooks.push(clearAll);

  const side = { x: 0, y: 0, z: 0 };
  /**
   * The flame lights the world: an orange glow on the road under and behind the exhausts, a warm tint
   * on the car's rear, and (after a long boost) a steady trickle of embers from the pipes.
   * `frame` must already hold this car's pose.
   */
  const glowAndEmbers = (car: Car, st: CarNitro, a: CarFxAnchors, b: number, dt: number) => {
    const p = car.phys;
    const flick = () => 1 - DRIVING_FX.nitroGlowFlicker * Math.random();
    const g = DRIVING_FX.nitroGlowBrightness * b;
    const n = p.support;
    // Road glow: an ellipse along the car, from under the tail to well behind it.
    const along = DRIVING_FX.nitroGlowRadius * (0.5 + 0.5 * b);
    frame.dir(0, 0, 1, dir);
    const fl = Math.hypot(dir.x, dir.z) || 1;
    const fx = dir.x / fl, fz = dir.z / fl;
    const back = 0.8 + along * 0.5;
    const root = car.vis.root.position;
    const gx = root.x - fx * back, gz = root.z - fz * back;
    const gy = root.y + (n.ny > 0.2 ? (n.nx * fx * back + n.nz * fz * back) / n.ny : 0);
    const k = flick();
    // Axis in the road plane: forward with its slope removed.
    let ax = fx, ay = 0, az = fz;
    const d = ax * n.nx + az * n.nz;
    ax -= n.nx * d; ay -= n.ny * d; az -= n.nz * d;
    const al = Math.hypot(ax, ay, az) || 1;
    const col = st.colour;
    pools.glow.add(
      gx, gy + 0.02, gz, n.nx, n.ny, n.nz, ax / al, ay / al, az / al, along, along * 0.5,
      g * (0.42 + 0.58 * col.r) * k,
      g * (0.22 + 0.58 * col.g) * k,
      g * (0.08 + 0.58 * col.b) * k,
    );
    // Brief reflected boost light on the rear bodywork (shader surface + subtle panel glow).
    const su = car.vis.surfaceUniforms;
    if (su) {
      su.uBoostRear.value = Math.min(1, b * (0.55 + 0.45 * st.burst));
      su.uBoostColor.value.copy(col);
    }
    if (DRIVING_FX.rearTint > 0 && a.taillights.length) {
      let tx = 0, ty = 0, tz = 0;
      for (const t of a.taillights) { tx += t.x; ty += t.y; tz += t.z; }
      const m = 1 / a.taillights.length;
      frame.point(tx * m, ty * m - 0.06, tz * m, at);
      frame.dir(0, 0, -1, dir);
      frame.dir(1, 0, 0, side);
      const t = DRIVING_FX.rearTint * b * flick();
      pools.glow.add(at.x, at.y, at.z, dir.x, dir.y, dir.z, side.x, side.y, side.z, a.halfWidth * 0.95, 0.5,
        t * (0.45 + 0.5 * col.r), t * (0.2 + 0.5 * col.g), t * (0.08 + 0.5 * col.b));
    }
    // Embers once the boost has been going a while.
    st.boostTime = b > 0.5 ? st.boostTime + dt : 0;
    if (st.boostTime < DRIVING_FX.emberDelay) {
      st.emberAcc = 0;
      return;
    }
    st.emberAcc += DRIVING_FX.emberRate * dt;
    const floorY = p.airborne ? -1e9 : p.y;
    while (st.emberAcc >= 1) {
      st.emberAcc -= 1;
      const ex = a.exhausts[(Math.random() * a.exhausts.length) | 0];
      frame.point(ex.x, ex.y, ex.z, at);
      frame.dir(ex.dx, ex.dy, ex.dz, dir);
      const out = rand(2, 7);
      sp.x = at.x; sp.y = at.y; sp.z = at.z;
      sp.vx = p.vx * 0.8 + dir.x * out + rand(-1.6, 1.6);
      sp.vy = dir.y * out + rand(0.3, 2.6);
      sp.vz = p.vz * 0.8 + dir.z * out + rand(-1.6, 1.6);
      sp.life = DRIVING_FX.sparkLife * rand(1.2, 2.4);
      const size = DRIVING_FX.sparkSize * rand(0.5, 0.9);
      sp.size0 = size; sp.size1 = size * 0.5;
      sp.alpha = 1;
      sp.r = DRIVING_FX.sparkBrightness * rand(0.4, 0.8);
      sp.drag = 1.8; sp.gravity = 9;
      sp.floorY = floorY;
      sp.bounce = DRIVING_FX.sparkBounce * 0.7;
      pools.sparks.spawn(sp);
    }
  };

  /** Projected night headlight cones and crimson taillight spill onto grounded wet asphalt. */
  const emitNightRoadLights = (car: Car, a: CarFxAnchors, nightK: number, brake: number) => {
    const p = car.phys;
    const n = p.support;
    frame.dir(0, 0, 1, dir);
    const fl = Math.hypot(dir.x, dir.z) || 1;
    const fx = dir.x / fl, fz = dir.z / fl;
    let ax = fx, ay = 0, az = fz;
    const d = ax * n.nx + az * n.nz;
    ax -= n.nx * d; ay -= n.ny * d; az -= n.nz * d;
    const al = Math.hypot(ax, ay, az) || 1;
    ax /= al; ay /= al; az /= al;
    const root = car.vis.root.position;
    const slopeY = (dist: number) => n.ny > 0.2 ? -(n.nx * fx * dist + n.nz * fz * dist) / n.ny : 0;

    const beamB = DRIVING_FX.headlightBeamBrightness * nightK;
    if (beamB > 0.001) {
      headCol.setHex(car.vis.headlightHex ?? 0xf2f8ff);
      frame.dir(1, 0, 0, side);
      const sl = Math.hypot(side.x, side.z) || 1;
      const sx = side.x / sl, sz = side.z / sl;
      const fwdDist = a.halfLength + DRIVING_FX.headlightBeamLength * 0.42;
      const rx = DRIVING_FX.headlightBeamLength * 0.55;
      const ry = DRIVING_FX.headlightBeamWidth * 0.55;
      for (const lat of [-0.55, 0.55]) {
        const bx = root.x + fx * fwdDist + sx * lat;
        const bz = root.z + fz * fwdDist + sz * lat;
        const by = root.y + slopeY(fwdDist);
        pools.glow.add(
          bx, by + 0.02, bz, n.nx, n.ny, n.nz, ax, ay, az, rx, ry,
          headCol.r * beamB, headCol.g * beamB, headCol.b * beamB,
        );
      }
    }

    const tailB = DRIVING_FX.tailRoadGlow * nightK * (0.65 + 0.9 * brake);
    if (tailB > 0.001) {
      const backDist = -2.4;
      const tx = root.x + fx * backDist;
      const tz = root.z + fz * backDist;
      const ty = root.y + slopeY(backDist);
      pools.glow.add(
        tx, ty + 0.02, tz, n.nx, n.ny, n.nz, ax, ay, az, 2.2, 1.6,
        tailB * 1.0, tailB * 0.09, tailB * 0.14,
      );
    }
  };

  return {
    frame(dt, _alpha, time) {
      if (!FX.enabled || !DRIVING_FX.enabled) {
        clearAll();
        return;
      }
      flames.begin(time, DRIVING_FX.flameBrightness, DRIVING_FX.flameFlicker);
      const burstDecay = Math.exp(-Math.min(dt, 0.1) / 0.14);
      const nightK = RENDER.nightGlow;
      for (let i = 0; i < world.cars.length; i++) {
        const car = world.cars[i];
        const st = state[i];
        const root = car.vis.root;
        st.burst *= burstDecay;
        if (st.burst < 0.002) st.burst = 0;
        if (st.revision !== car.phys.placementRevision) {
          st.revision = car.phys.placementRevision;
          endTrails(st); // teleported (respawn, reset): never draw a ribbon across the map
        }
        if (!active(root.position.x, root.position.z)) {
          endTrails(st);
          st.boostTime = st.emberAcc = 0;
          continue;
        }
        const p = car.phys;
        const grounded = !p.airborne;
        const b = car.boostVis;
        const kmh = p.speed * 3.6;
        const brake = grounded ? (world.inputs?.get(car)?.brake ?? 0) : 0;
        const drifting = grounded && (p.drifting || p.handbraking);
        const needNightLights = nightK > 0.15 && grounded;
        const boostLit = b > 0.15;
        const nightLit = !boostLit && nightK > 0.35 && grounded
          && (kmh >= DRIVING_FX.nightTrailMinKmh || (brake > 0.15 && kmh > 40) || (drifting && kmh > 55));

        if (b < 0.03 && !needNightLights && !nightLit) {
          endTrails(st);
          st.boostTime = st.emberAcc = 0;
          continue;
        }

        frame.update(root);
        const a = anchors[i];
        if (needNightLights) emitNightRoadLights(car, a, nightK, brake);

        if (b >= 0.03) {
          const burstScale = 1 + 0.32 * st.burst;
          for (let e = 0; e < a.exhausts.length; e++) {
            const ex = a.exhausts[e];
            frame.point(ex.x, ex.y, ex.z, at);
            frame.dir(ex.dx, ex.dy, ex.dz, dir);
            flames.add({
              x: at.x, y: at.y, z: at.z, dx: dir.x, dy: dir.y, dz: dir.z,
              length: DRIVING_FX.flameLength * (0.5 + 0.5 * b) * burstScale,
              halfWidth: DRIVING_FX.flameWidth * (0.7 + 0.3 * b) * (1 + 0.18 * st.burst),
              intensity: Math.min(1.2, b * (1 + 0.2 * st.burst)),
              seed: i * 1.71 + e * 0.93,
              r: st.colour.r, g: st.colour.g, b: st.colour.b,
            });
          }
          glowAndEmbers(car, st, a, b, dt);
        } else {
          st.boostTime = st.emberAcc = 0;
        }

        if (!boostLit && !nightLit) {
          endTrails(st);
          continue;
        }
        const speedK = Math.min(1, Math.max(0, (kmh - DRIVING_FX.nightTrailMinKmh) / 110));
        const nAlpha = Math.min(0.75, nightK * (0.28 + 0.34 * speedK + 0.32 * brake + (drifting ? 0.22 : 0)));
        const tr = boostLit ? st.colour.r : 1.0;
        const tg = boostLit ? st.colour.g : 0.08;
        const tb = boostLit ? st.colour.b : 0.14;
        const tWidth = boostLit ? DRIVING_FX.trailWidth * b : DRIVING_FX.trailWidth * (0.42 + 0.22 * brake);
        const tAlpha = boostLit ? b : nAlpha;
        for (let t = 0; t < a.taillights.length; t++) {
          const trail = st.trails[t];
          const tl = a.taillights[t];
          frame.point(tl.x, tl.y, tl.z, at);
          const gap = trail.active ? Math.hypot(at.x - trail.x, at.y - trail.y, at.z - trail.z) : Infinity;
          if (trail.active && gap > BREAK_JUMP) trail.active = false;
          if (!trail.active || gap >= DRIVING_FX.trailStep) {
            ribbons.extend(trail, at.x, at.y, at.z, tr, tg, tb, tWidth, tAlpha);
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
