import * as THREE from 'three';
import type { TrafficRuntime } from './TrafficRuntime';

/**
 * Instanced civilian traffic visuals (decision 0012 §6):
 * - Draw call 1: shared low-poly commuter hull (body, painted roof, tinted cabin, skirt, wheels)
 *   with vertex colours + per-instance paint tint via `instanceColor`.
 * - Draw call 2: merged headlights + HDR red taillights.
 * Active slots are packed contiguously into `[0, activeCount)` with `prev → current` pose
 * interpolation; inactive slots are hidden (`mesh.count = activeCount`). Zero per-frame allocations.
 */

const CIVILIAN_PALETTE = [
  0xe4e8ee, // pearl white
  0xb8c2ce, // silver metallic
  0x6b7788, // cool grey
  0x3b638c, // slate blue
  0x2e6f74, // muted teal
  0xc9b896, // warm champagne
  0xdca428, // commuter taxi amber
  0x8e2c36, // deep crimson
  0x4e6c5a, // sage green
  0x2c364a, // charcoal navy
].map((hex) => new THREE.Color(hex));

interface ColoredBoxSpec {
  w: number;
  h: number;
  d: number;
  x: number;
  y: number;
  z: number;
  r: number;
  g: number;
  b: number;
}

/** Merges coloured axis-aligned boxes into one non-indexed `BufferGeometry` with `color` attribute. */
function buildColoredBoxes(parts: readonly ColoredBoxSpec[]): THREE.BufferGeometry {
  const boxes = parts.map((p) => {
    const g = new THREE.BoxGeometry(p.w, p.h, p.d).toNonIndexed();
    g.translate(p.x, p.y, p.z);
    return { g, p };
  });

  let totalVerts = 0;
  for (const { g } of boxes) totalVerts += g.attributes.position.count;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);

  let offset = 0;
  for (const { g, p } of boxes) {
    const pos = g.attributes.position as THREE.BufferAttribute;
    const norm = g.attributes.normal as THREE.BufferAttribute;
    const count = pos.count;
    positions.set(pos.array as Float32Array, offset * 3);
    normals.set(norm.array as Float32Array, offset * 3);
    for (let i = 0; i < count; i++) {
      const ci = (offset + i) * 3;
      colors[ci] = p.r;
      colors[ci + 1] = p.g;
      colors[ci + 2] = p.b;
    }
    offset += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return merged;
}

function buildCivilianHullGeometry(): THREE.BufferGeometry {
  // White (1,1,1) surfaces receive the full per-instance paint colour; dark glass/trim/wheels stay dark.
  const paint: [number, number, number] = [1, 1, 1];
  const glass: [number, number, number] = [0.13, 0.18, 0.26];
  const trim: [number, number, number] = [0.16, 0.17, 0.2];
  const tyre: [number, number, number] = [0.09, 0.1, 0.12];

  return buildColoredBoxes([
    // Main lower chassis body (faces +Z, matches 3 m capsule core with realistic overhangs)
    { w: 1.84, h: 0.54, d: 4.1, x: 0, y: 0.53, z: 0, r: paint[0], g: paint[1], b: paint[2] },
    // Hood slope step
    { w: 1.76, h: 0.14, d: 1.35, x: 0, y: 0.84, z: 1.25, r: paint[0], g: paint[1], b: paint[2] },
    // Tinted cabin greenhouse
    { w: 1.54, h: 0.44, d: 2.02, x: 0, y: 1.02, z: -0.18, r: glass[0], g: glass[1], b: glass[2] },
    // Painted roof cap
    { w: 1.5, h: 0.08, d: 1.72, x: 0, y: 1.27, z: -0.2, r: paint[0], g: paint[1], b: paint[2] },
    // Dark lower bumper/skirt trim
    { w: 1.88, h: 0.16, d: 4.18, x: 0, y: 0.26, z: 0, r: trim[0], g: trim[1], b: trim[2] },
    // Four wheels
    { w: 0.28, h: 0.62, d: 0.64, x: 0.85, y: 0.31, z: 1.26, r: tyre[0], g: tyre[1], b: tyre[2] },
    { w: 0.28, h: 0.62, d: 0.64, x: -0.85, y: 0.31, z: 1.26, r: tyre[0], g: tyre[1], b: tyre[2] },
    { w: 0.28, h: 0.62, d: 0.64, x: 0.85, y: 0.31, z: -1.26, r: tyre[0], g: tyre[1], b: tyre[2] },
    { w: 0.28, h: 0.62, d: 0.64, x: -0.85, y: 0.31, z: -1.26, r: tyre[0], g: tyre[1], b: tyre[2] },
  ]);
}

function buildCivilianLightsGeometry(): THREE.BufferGeometry {
  // HDR vertex colours (> 1) bloom gently through UnrealBloomPass while staying crisp in daylight.
  return buildColoredBoxes([
    // Red taillights at rear (-Z)
    { w: 0.46, h: 0.14, d: 0.06, x: 0.56, y: 0.62, z: -2.06, r: 1.85, g: 0.14, b: 0.22 },
    { w: 0.46, h: 0.14, d: 0.06, x: -0.56, y: 0.62, z: -2.06, r: 1.85, g: 0.14, b: 0.22 },
    // Warm-white headlights at front (+Z)
    { w: 0.42, h: 0.13, d: 0.06, x: 0.56, y: 0.56, z: 2.06, r: 1.45, g: 1.38, b: 1.18 },
    { w: 0.42, h: 0.13, d: 0.06, x: -0.56, y: 0.56, z: 2.06, r: 1.45, g: 1.38, b: 1.18 },
  ]);
}

function lerpAngle(a: number, b: number, t: number): number {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * t;
}

function pickPaletteColor(slotId: number, generation: number): THREE.Color {
  const hash = (Math.imul(slotId + 1, 2654435761) ^ Math.imul(generation + 1, 2246822519)) >>> 0;
  return CIVILIAN_PALETTE[hash % CIVILIAN_PALETTE.length];
}

const WHITE_LIGHT = new THREE.Color(1, 1, 1);
const HAZARD_ON_LIGHT = new THREE.Color(2.0, 1.8, 0.12);
const HAZARD_OFF_LIGHT = new THREE.Color(0.12, 0.08, 0.08);
const WRECK_TINT_MUL = 0.36;
const HAZARD_HALF_PERIOD = 0.2; // 2.5 Hz hazard flasher blink (0.2 s on / 0.2 s off)

export class TrafficVisuals {
  readonly hullMesh: THREE.InstancedMesh;
  readonly lightsMesh: THREE.InstancedMesh;
  readonly maxInstances: number;

  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3(1, 1, 1);
  private readonly tmpAxisY = new THREE.Vector3(0, 1, 0);
  private readonly tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpHullColor = new THREE.Color();

  constructor(
    private readonly runtime: TrafficRuntime,
    scene: THREE.Scene,
  ) {
    this.maxInstances = Math.max(40, runtime.capacity);

    const hullGeo = buildCivilianHullGeometry();
    const hullMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      metalness: 0.45,
      roughness: 0.28,
    });
    this.hullMesh = new THREE.InstancedMesh(hullGeo, hullMat, this.maxInstances);
    this.hullMesh.frustumCulled = false;
    this.hullMesh.count = 0;

    const lightsGeo = buildCivilianLightsGeometry();
    const lightsMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
    });
    this.lightsMesh = new THREE.InstancedMesh(lightsGeo, lightsMat, this.maxInstances);
    this.lightsMesh.frustumCulled = false;
    this.lightsMesh.count = 0;

    // Pre-initialize instanceColor buffers once at setup so sync() allocates nothing.
    this.tmpMat.identity();
    for (let i = 0; i < this.maxInstances; i++) {
      this.hullMesh.setMatrixAt(i, this.tmpMat);
      this.hullMesh.setColorAt(i, CIVILIAN_PALETTE[0]);
      this.lightsMesh.setMatrixAt(i, this.tmpMat);
      this.lightsMesh.setColorAt(i, WHITE_LIGHT);
    }
    this.hullMesh.instanceMatrix.needsUpdate = true;
    if (this.hullMesh.instanceColor) this.hullMesh.instanceColor.needsUpdate = true;
    this.lightsMesh.instanceMatrix.needsUpdate = true;
    if (this.lightsMesh.instanceColor) this.lightsMesh.instanceColor.needsUpdate = true;

    scene.add(this.hullMesh);
    scene.add(this.lightsMesh);
  }

  /** Interpolates active civilian transforms (`prev → current`) and hides inactive slots. */
  sync(alpha: number): void {
    const pool = this.runtime.pool;
    const vehicles = this.runtime.vehicles;
    const cap = Math.min(this.runtime.capacity, this.maxInstances);
    let activeIdx = 0;

    for (let s = 0; s < cap; s++) {
      const slot = pool.slots[s];
      if (!slot.active) continue;
      const p = vehicles[s];

      this.tmpPos.set(
        p.prevX + (p.x - p.prevX) * alpha,
        p.prevY + (p.y - p.prevY) * alpha,
        p.prevZ + (p.z - p.prevZ) * alpha,
      );
      const heading = lerpAngle(p.prevHeading, p.heading, alpha);
      // Pitch with the grade (0011 §6 sign: nose-up is negative rotation.x); level roads stay yaw-only.
      const n = p.support;
      let pitch = 0;
      if (p.airborne) {
        const air = -Math.atan2(p.vy, Math.max(1, p.speed)) * 0.5;
        pitch = air > 0.35 ? 0.35 : air < -0.35 ? -0.35 : air;
      } else if (n.nx !== 0 || n.nz !== 0) {
        pitch = -Math.atan(-(n.nx * Math.sin(heading) + n.nz * Math.cos(heading)) / n.ny);
      }
      if (pitch === 0) {
        this.tmpQuat.setFromAxisAngle(this.tmpAxisY, heading);
      } else {
        this.tmpEuler.set(pitch, heading, 0, 'YXZ');
        this.tmpQuat.setFromEuler(this.tmpEuler);
      }
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);

      const baseColor = pickPaletteColor(slot.id, slot.generation);
      this.hullMesh.setMatrixAt(activeIdx, this.tmpMat);
      this.lightsMesh.setMatrixAt(activeIdx, this.tmpMat);
      if (slot.wrecked) {
        this.tmpHullColor.copy(baseColor).multiplyScalar(WRECK_TINT_MUL);
        this.hullMesh.setColorAt(activeIdx, this.tmpHullColor);
        const hazardOn = (Math.floor(slot.wreckTime / HAZARD_HALF_PERIOD) & 1) === 0;
        this.lightsMesh.setColorAt(activeIdx, hazardOn ? HAZARD_ON_LIGHT : HAZARD_OFF_LIGHT);
      } else {
        this.hullMesh.setColorAt(activeIdx, baseColor);
        this.lightsMesh.setColorAt(activeIdx, WHITE_LIGHT);
      }
      activeIdx += 1;
    }

    this.hullMesh.count = activeIdx;
    this.lightsMesh.count = activeIdx;
    if (activeIdx > 0) {
      this.hullMesh.instanceMatrix.needsUpdate = true;
      if (this.hullMesh.instanceColor) this.hullMesh.instanceColor.needsUpdate = true;
      this.lightsMesh.instanceMatrix.needsUpdate = true;
      if (this.lightsMesh.instanceColor) this.lightsMesh.instanceColor.needsUpdate = true;
    }
  }
}
