import * as THREE from 'three';
import type { Car } from '../../car/Car';
import { SPEED_LINES } from '../../render/renderConfig';
import { speedLineLevel, streakCount, streakFade, streakLength, streakSpawn, type StreakSpot } from '../../render/speedLineCurves';
import type { TrackProjection } from '../../track/Track';
import { createProjection, createSection } from '../../track/route';
import { NetworkRoute } from '../../track/NetworkRoute';
import { FX } from '../fx';
import type { System } from '../system';
import type { World } from '../world';

const N = 120; // streak pool size
const V = 6; // vertices per streak: rear, middle and front pairs
const WALL_MARGIN = 0.6; // m inside the wall line that streaks stay within
const BRIGHT_AT = 0.4; // where along the trail the brightest point sits (0 rear .. 1 front)

/**
 * Per-frame system: faint wind streaks from about 150 km/h. Browser-only.
 *
 * Each streak is a still point of air in the world, to the side of and below the car's path. It is
 * drawn as a motion-blur trail: from the point forward along the car's velocity, `speed × trailTime`
 * long, fading out at both ends. Because the points are in the world and the trail follows the
 * velocity, streaks pass in proper perspective, bend with turns and slide sideways in a drift.
 * They are dim cool white, under the bloom threshold, and the car and walls hide them.
 *
 * One mesh of N ribbons, rewritten in place every frame; nothing is allocated. With FX off the
 * mesh is hidden and the system does nothing.
 */
export function speedLinesSystem(world: World<Car>, scene: THREE.Scene, camera: THREE.Camera): System {
  const positions = new Float32Array(N * V * 3);
  const colors = new Float32Array(N * V * 3);
  const index = new Uint16Array(N * 12);
  for (let i = 0; i < N; i++) {
    const v = i * V; // 0,1 rear · 2,3 middle · 4,5 front
    index.set([v, v + 1, v + 2, v + 1, v + 3, v + 2, v + 2, v + 3, v + 4, v + 3, v + 5, v + 4], i * 12);
  }
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
  const colAttr = new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('color', colAttr);
  geo.setIndex(new THREE.BufferAttribute(index, 1));

  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false, // but depth-tested, so the car and walls hide streaks behind them
    side: THREE.DoubleSide,
    fog: false, // fog colour would add light under additive blending; streakFade does the fading
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);

  // Per-streak state: world position of the air point, brightness variation, alive last frame.
  const px = new Float32Array(N);
  const py = new Float32Array(N);
  const pz = new Float32Array(N);
  const vary = new Float32Array(N);
  const active = new Uint8Array(N);
  const spot: StreakSpot = { ahead: 0, lateral: 0, height: 0 };
  const proj: TrackProjection = { index: -1, s: 0, lateral: 0, tx: 0, tz: 1 };
  const section = createSection();
  const networkProjection = createProjection();
  let level = 0;

  world.resetHooks.push(() => {
    level = 0;
    active.fill(0);
    mesh.visible = false;
  });

  /** Put streak i somewhere ahead of the car, to one side, low, and inside the walls. */
  function respawn(i: number, cx: number, cz: number, dx: number, dz: number, fresh: boolean) {
    streakSpawn(Math.random(), Math.random(), Math.random(), Math.random(), fresh, spot);
    // Right of travel direction d is (-dz, dx).
    let x = cx + dx * spot.ahead - dz * spot.lateral;
    let z = cz + dz * spot.ahead + dx * spot.lateral;
    const track = world.track;
    if (track instanceof NetworkRoute) {
      const car = world.player.phys;
      const aheadSign = dx * car.proj.tx + dz * car.proj.tz >= 0 ? 1 : -1;
      const aheadS = track.wrapS(car.proj.s + aheadSign * spot.ahead);
      const refSec = track.sampleAt(aheadS, section);
      const refY = refSec.position.y;
      const projected = track.project(x, refY, z, car.routeProjection.hint, networkProjection);
      if (projected && Math.abs(projected.surfaceY - refY) <= 2.0) {
        proj.s = projected.s;
        proj.lateral = projected.lateral;
        const frame = track.sampleAt(projected.s, section);
        proj.tx = frame.tx; proj.tz = frame.tz;
      } else {
        proj.s = aheadS;
        proj.tx = refSec.tx;
        proj.tz = refSec.tz;
        proj.lateral = (x - refSec.x) * -refSec.tz + (z - refSec.z) * refSec.tx;
      }
    } else track.project(x, z, world.player.phys.proj.index, proj);
    const p = track.sampleAt(proj.s, section);
    const limit = (proj.lateral < 0 ? p.leftWidth : p.rightWidth) - WALL_MARGIN;
    if (Math.abs(proj.lateral) > limit) {
      // Pull it back onto the road along the track normal n = (-tz, tx).
      const over = proj.lateral - Math.sign(proj.lateral) * limit;
      x -= -proj.tz * over;
      z -= proj.tx * over;
    }
    px[i] = x;
    py[i] = p.position.y + spot.height;
    pz[i] = z;
    vary[i] = 0.6 + Math.random() * 0.8;
  }

  function hideStreak(i: number) {
    positions.fill(0, i * V * 3, (i + 1) * V * 3);
    active[i] = 0;
  }

  return {
    frame(dt) {
      if (!FX.enabled) {
        level = 0; // off means off: hidden at once, no update cost
        mesh.visible = false;
        active.fill(0);
        return;
      }
      const car = world.player;
      const p = car.phys;
      const speed = p.speed;
      const target = speedLineLevel(speed * 3.6, car.boostVis);
      level += (target - level) * (1 - Math.exp(-6 * Math.min(dt, 0.1)));
      if (level < 0.01 || speed < 1) {
        mesh.visible = false;
        active.fill(0);
        return;
      }
      mesh.visible = true;

      // Travel direction from the velocity (not the nose), so a drift shows as sideways streaks.
      const dx = p.vx / speed;
      const dz = p.vz / speed;
      const root = car.vis.root.position; // interpolated, matches what's on screen
      const cx = root.x;
      const cz = root.z;
      const cam = camera.position;
      const camAhead = (cam.x - cx) * dx + (cam.z - cz) * dz; // negative: the camera is behind

      const alive = streakCount(level, N);
      const len = streakLength(speed, car.boostVis);
      const strength = SPEED_LINES.brightness * Math.min(1, level);
      const hw = SPEED_LINES.width;

      for (let i = 0; i < N; i++) {
        if (i >= alive) {
          if (active[i]) hideStreak(i);
          continue;
        }
        if (!active[i]) {
          respawn(i, cx, cz, dx, dz, true);
          active[i] = 1;
        }
        const aheadNow = (px[i] - cx) * dx + (pz[i] - cz) * dz;
        const side = Math.abs((px[i] - cx) * -dz + (pz[i] - cz) * dx);
        if (aheadNow + len < camAhead - 1) {
          // Fully behind the camera: recycle far ahead.
          respawn(i, cx, cz, dx, dz, false);
        } else if (aheadNow > SPEED_LINES.aheadMax * 1.5 || side > SPEED_LINES.sideMax * 3) {
          // Lost (a reset teleport or a hairpin): spread out again around the car.
          respawn(i, cx, cz, dx, dz, true);
        }
        const ahead = (px[i] - cx) * dx + (pz[i] - cz) * dz;

        // Trail points: rear (the air point), bright middle, front.
        const x0 = px[i];
        const y0 = py[i];
        const z0 = pz[i];
        const xm = x0 + dx * len * BRIGHT_AT;
        const zm = z0 + dz * len * BRIGHT_AT;
        const x1 = x0 + dx * len;
        const z1 = z0 + dz * len;

        // Ribbon width across the view: side = normalize(d × (mid − camera)).
        const vx = xm - cam.x;
        const vy = y0 - cam.y;
        const vz = zm - cam.z;
        let sx = -dz * vy;
        let sy = dz * vx - dx * vz;
        let sz = dx * vy;
        const sl = Math.hypot(sx, sy, sz) || 1;
        sx = (sx / sl) * hw;
        sy = (sy / sl) * hw;
        sz = (sz / sl) * hw;

        const o = i * V * 3;
        positions[o] = x0 + sx;
        positions[o + 1] = y0 + sy;
        positions[o + 2] = z0 + sz;
        positions[o + 3] = x0 - sx;
        positions[o + 4] = y0 - sy;
        positions[o + 5] = z0 - sz;
        positions[o + 6] = xm + sx;
        positions[o + 7] = y0 + sy;
        positions[o + 8] = zm + sz;
        positions[o + 9] = xm - sx;
        positions[o + 10] = y0 - sy;
        positions[o + 11] = zm - sz;
        positions[o + 12] = x1 + sx;
        positions[o + 13] = y0 + sy;
        positions[o + 14] = z1 + sz;
        positions[o + 15] = x1 - sx;
        positions[o + 16] = y0 - sy;
        positions[o + 17] = z1 - sz;

        // Ends black (fade out under additive blending), middle a cool white.
        const b = strength * vary[i] * streakFade(ahead);
        colors.fill(0, o, o + 6);
        colors[o + 6] = colors[o + 9] = 0.85 * b;
        colors[o + 7] = colors[o + 10] = 0.92 * b;
        colors[o + 8] = colors[o + 11] = 1.0 * b;
        colors.fill(0, o + 12, o + 18);
      }
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
    },
  };
}
