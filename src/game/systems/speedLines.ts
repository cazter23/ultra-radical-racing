import * as THREE from 'three';
import type { Car } from '../../car/Car';
import { SPEED_LINES } from '../../render/renderConfig';
import { speedLineDensity, speedLineLength, speedLineLevel } from '../../render/speedLineCurves';
import { FX } from '../fx';
import type { System } from '../system';
import type { World } from '../world';

const N = 160; // streak pool size
const FAR_MIN = 40; // spawn depth range (m ahead of the camera)
const FAR_MAX = 140;
const EXIT_RADIUS = 1.4; // streaks are recycled once they pass this far out on the screen

// Cyan, magenta and a cool white, matching the neon look.
const TINTS: readonly (readonly [number, number, number])[] = [
  [0.25, 1.0, 1.2],
  [1.2, 0.3, 1.0],
  [0.9, 0.95, 1.1],
];

/**
 * Per-frame system: streaks rushing past the camera in the outer part of the screen, from about
 * 180 km/h. Browser-only.
 *
 * One mesh of N tapered quads that lives in camera space (a child of the camera). Each streak has
 * a fixed camera-space x/y and approaches the camera, so on screen it flies outward. Positions are
 * rewritten in place every frame; nothing is allocated. With FX off the mesh is hidden and the
 * system does nothing.
 */
export function speedLinesSystem(world: World<Car>, camera: THREE.PerspectiveCamera): System {
  const positions = new Float32Array(N * 4 * 3);
  const colors = new Float32Array(N * 4 * 3);
  const index = new Uint16Array(N * 6);
  for (let i = 0; i < N; i++) {
    const v = i * 4;
    index.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], i * 6);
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
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 999;
  mesh.visible = false;
  camera.add(mesh);

  // Per-streak state (camera-space position, current head depth, recycle depth, tint, size).
  const sx = new Float32Array(N);
  const sy = new Float32Array(N);
  const sd = new Float32Array(N);
  const sMin = new Float32Array(N);
  const sLen = new Float32Array(N); // length multiplier, so streaks vary
  let level = 0;
  let lastAspect = 0;
  let lastFov = 0;

  /** Place streak i on the outer part of the screen at a random depth, and colour it. */
  function respawn(i: number, tanHalf: number, aspect: number, fresh: boolean) {
    const rho = SPEED_LINES.innerRadius + Math.random() * (0.95 - SPEED_LINES.innerRadius);
    const theta = Math.random() * Math.PI * 2;
    const d0 = FAR_MIN + Math.random() * (FAR_MAX - FAR_MIN);
    sx[i] = Math.cos(theta) * rho * d0 * tanHalf * aspect;
    sy[i] = Math.sin(theta) * rho * d0 * tanHalf;
    sMin[i] = Math.max(1, (d0 * rho) / EXIT_RADIUS);
    // On startup spread them along their path so they don't all arrive together.
    sd[i] = fresh ? sMin[i] + Math.random() * (d0 - sMin[i]) : d0;
    sLen[i] = 0.6 + Math.random() * 0.8;
    const tint = TINTS[(Math.random() * TINTS.length) | 0];
    const b = SPEED_LINES.brightness * (0.7 + Math.random() * 0.6);
    const c = i * 12;
    colors[c] = colors[c + 3] = tint[0] * b; // head vertices bright...
    colors[c + 1] = colors[c + 4] = tint[1] * b;
    colors[c + 2] = colors[c + 5] = tint[2] * b;
    colors[c + 6] = colors[c + 7] = colors[c + 8] = 0; // ...tail vertices black = fades out additively
    colors[c + 9] = colors[c + 10] = colors[c + 11] = 0;
    colAttr.needsUpdate = true;
  }

  function reseed(tanHalf: number, aspect: number) {
    for (let i = 0; i < N; i++) respawn(i, tanHalf, aspect, true);
  }

  return {
    frame(dt) {
      if (!FX.enabled) {
        level = 0; // off means off: hidden at once, no update cost
        mesh.visible = false;
        return;
      }
      const p = world.player.phys;
      const target = speedLineLevel(p.speed * 3.6, world.player.boostVis);
      level += (target - level) * (1 - Math.exp(-6 * Math.min(dt, 0.1)));
      if (level < 0.01) {
        mesh.visible = false;
        return;
      }
      mesh.visible = true;
      mat.opacity = Math.min(1, level * 1.5);

      const tanHalf = Math.tan((camera.fov * Math.PI) / 360);
      const aspect = camera.aspect;
      // Streak positions are in camera space; rebuild them if the lens changed a lot (resize).
      if (Math.abs(aspect - lastAspect) > 0.01 || Math.abs(camera.fov - lastFov) > 12) {
        reseed(tanHalf, aspect);
        lastAspect = aspect;
        lastFov = camera.fov;
      }

      const alive = Math.round(N * speedLineDensity(level));
      const closing = p.speed * SPEED_LINES.closing * Math.min(dt, 0.1);
      const baseLen = speedLineLength(level);

      for (let i = 0; i < N; i++) {
        const o = i * 12;
        if (i >= alive) {
          // Collapse unused streaks to a point so they draw nothing.
          for (let k = 0; k < 12; k++) positions[o + k] = 0;
          continue;
        }
        sd[i] -= closing;
        if (sd[i] < sMin[i]) respawn(i, tanHalf, aspect, false);

        const x = sx[i];
        const y = sy[i];
        const dHead = sd[i];
        const dTail = dHead + baseLen * sLen[i];
        // Perpendicular to the radial direction, so the streak is a thin ribbon pointing at the centre.
        const r = Math.hypot(x, y) || 1;
        const hw = SPEED_LINES.width * dHead * tanHalf;
        const px = (-y / r) * hw;
        const py = (x / r) * hw;
        positions[o] = x + px;
        positions[o + 1] = y + py;
        positions[o + 2] = -dHead;
        positions[o + 3] = x - px;
        positions[o + 4] = y - py;
        positions[o + 5] = -dHead;
        positions[o + 6] = x;
        positions[o + 7] = y;
        positions[o + 8] = -dTail;
        positions[o + 9] = x;
        positions[o + 10] = y;
        positions[o + 11] = -dTail;
      }
      posAttr.needsUpdate = true;
    },
  };
}
