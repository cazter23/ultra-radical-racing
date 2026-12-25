// M3: Elevated Viaduct & On-Ramp Architectural Kit (visual only — no colliders).
// Emits fluted hammerhead T-piers, coffered box-girder deck undersides, stepped concrete retaining walls,
// and optional translucent acoustic highway sound walls into `CityBatches`.
import * as THREE from 'three';
import { cityAccent } from './buildingMaterials';
import { RENDER } from './renderConfig';
import type { CityBatches } from './cityKit';

const CONCRETE_LIGHT = new THREE.Color(0xc8ced8);
const CONCRETE_MID = new THREE.Color(0xb4bcc8);
const CONCRETE_DARK = new THREE.Color(0x9aa4b4);

export interface ViaductPierOptions {
  /** Hammerhead cap width spanning under the deck (default 9.5 m). */
  capWidth?: number;
  /** Optional HDR cyan/magenta vertical accent strip on hero piers (e.g. framing Shinkai Blvd). */
  heroAccentHex?: number;
  /** Optional circuit-specific concrete/steel colour override. */
  baseColor?: THREE.Color;
}

export interface ViaductFrame {
  x: number;
  /** Road deck surface Y (m). Box-girder underside sits at `y - slabThickness`. */
  y: number;
  z: number;
  tx: number;
  tz: number;
  /** Unit right-hand normal `(-tz, tx)`. */
  rx: number;
  rz: number;
  /** Left half-width of deck (positive distance from centreline). */
  leftHalf: number;
  /** Right half-width of deck (positive distance from centreline). */
  rightHalf: number;
}

export interface RetainingWallSample {
  x: number;
  /** Ground elevation `y0` at the base of the retaining wall (m). */
  y0: number;
  /** Top elevation of the retaining wall following the ramp slope (m). */
  topY: number;
  z: number;
  /** Outward unit normal pointing away from the road into the city. */
  nx: number;
  nz: number;
}

export interface SoundWallSample {
  x: number;
  /** Deck elevation `y0` (m); sound wall glass sits at `y0 + baseHeight .. y0 + baseHeight + glassHeight`. */
  y0: number;
  z: number;
  tx: number;
  tz: number;
  /** Outward unit normal pointing away from the road. */
  nx: number;
  nz: number;
}

/**
 * M3a: Fluted hammerhead T-pier supporting elevated expressway decks (`y0` ground up to `y0 + height`).
 * 0 new draw calls (composes into `containers`, `dark`, `glow`).
 */
export function emitViaductPier(
  out: CityBatches,
  x: number,
  y0: number,
  z: number,
  yaw: number,
  height: number,
  options: ViaductPierOptions = {},
) {
  const h = Math.max(2.5, height);
  const capW = options.capWidth ?? 9.5;
  const plinthH = 0.8;
  const capH = 1.1;
  const shaftH = Math.max(0.8, h - plinthH - capH);
  const shaftY = y0 + plinthH + shaftH * 0.5;

  const colLight = options.baseColor ?? CONCRETE_LIGHT;
  const colMid = options.baseColor ? options.baseColor.clone().multiplyScalar(0.88) : CONCRETE_MID;

  // Precast concrete plinth
  out.containers.push({ x, y: y0 + plinthH * 0.5, z, yaw, sx: 2.8, sy: plinthH, sz: 2.8, color: colMid });

  // Main column shaft + recessed vertical shadow flutes
  out.containers.push({ x, y: shaftY, z, yaw, sx: 2.2, sy: shaftH, sz: 2.2, color: colLight });
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  for (const s of [-0.72, 0.72]) {
    // Flutes on ±Z faces
    out.dark.push({
      x: x + cos * s,
      y: shaftY,
      z: z - sin * s,
      yaw,
      sx: 0.22,
      sy: shaftH * 0.92,
      sz: 2.28,
    });
  }

  // Tapered hammerhead cap (lower corbel + upper bearing beam)
  out.containers.push({
    x,
    y: y0 + h - capH * 0.72,
    z,
    yaw,
    sx: capW * 0.68,
    sy: capH * 0.52,
    sz: 2.4,
    color: colMid,
  });
  out.containers.push({
    x,
    y: y0 + h - capH * 0.25,
    z,
    yaw,
    sx: capW,
    sy: capH * 0.52,
    sz: 2.6,
    color: colLight,
  });

  // Elastomeric bearing pads under the box girder
  for (const s of [-capW * 0.34, capW * 0.34]) {
    out.dark.push({
      x: x + cos * s,
      y: y0 + h + 0.06,
      z: z - sin * s,
      yaw,
      sx: 0.9,
      sy: 0.14,
      sz: 1.4,
    });
  }

  // Optional subtle vertical neon accent strip on hero piers
  if (options.heroAccentHex !== undefined) {
    const col = cityAccent(options.heroAccentHex, RENDER.neonBrightness * 1.15);
    out.glow.push({
      x,
      y: shaftY,
      z,
      yaw,
      sx: 0.14,
      sy: shaftH * 0.85,
      sz: 2.32,
      color: col,
    });
  }
}

/**
 * M3b: Coffered box-girder deck underside & chamfered outer fascia trim along an elevated viaduct span.
 * Emits 1 merged concrete `Mesh` into `out.customMeshes` (+1 draw call) + periodic cross-bracing ribs into `out.containers`.
 */
export function emitViaductBoxGirder(
  out: CityBatches,
  frames: readonly ViaductFrame[],
  slabThickness = 1.2,
) {
  if (frames.length < 2) return;

  // Cross-section profile (6 points from left outer lip -> left chamfer -> left soffit -> right soffit -> right chamfer -> right outer lip)
  const pos: number[] = [];
  const idx: number[] = [];
  const ringVerts = 6;

  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    const yTop = f.y - 0.12;
    const yMid = f.y - slabThickness * 0.42;
    const yBot = f.y - slabThickness;
    const lOut = -f.leftHalf - 0.35;
    const rOut = f.rightHalf + 0.35;
    const lIn = -f.leftHalf * 0.62;
    const rIn = f.rightHalf * 0.62;

    const pts: [number, number][] = [
      [lOut, yTop],
      [lOut, yMid],
      [lIn, yBot],
      [rIn, yBot],
      [rOut, yMid],
      [rOut, yTop],
    ];
    for (const [lat, y] of pts) {
      pos.push(f.x + f.rx * lat, y, f.z + f.rz * lat);
    }
  }

  for (let i = 0; i < frames.length - 1; i++) {
    const r0 = i * ringVerts;
    const r1 = (i + 1) * ringVerts;
    for (let k = 0; k < ringVerts - 1; k++) {
      const a = r0 + k;
      const b = r0 + k + 1;
      const c = r1 + k;
      const d = r1 + k + 1;
      idx.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    color: 0xc8ced8,
    roughness: 0.82,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.disposeMaterial = true;
  out.customMeshes.push(mesh);

  // Cross-bracing underside diaphragm ribs roughly every 12 m
  let dist = 0;
  let nextRib = 6;
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1];
    const b = frames[i];
    dist += Math.hypot(b.x - a.x, b.z - a.z);
    if (dist >= nextRib) {
      nextRib += 12;
      const midLat = (b.rightHalf - b.leftHalf) * 0.5;
      const spanW = (b.leftHalf + b.rightHalf) * 0.84;
      const yaw = Math.atan2(b.tx, b.tz);
      out.containers.push({
        x: b.x + b.rx * midLat,
        y: b.y - slabThickness * 0.65,
        z: b.z + b.rz * midLat,
        yaw,
        sx: spanW,
        sy: 0.36,
        sz: 0.55,
        color: CONCRETE_DARK,
      });
    }
  }
}

/**
 * M3c: Stepped precast concrete retaining wall (abutment) along a sloped ramp (`y0` ground to `topY(u)`).
 * Emits 1 merged concrete `Mesh` into `out.customMeshes` (+1 draw call) + vertical expansion pilasters into `out.containers`.
 */
export function emitRetainingWall(
  out: CityBatches,
  samples: readonly RetainingWallSample[],
  thickness = 0.65,
) {
  if (samples.length < 2) return;

  const pos: number[] = [];
  const idx: number[] = [];

  // 4 verts per sample: outer-bottom, outer-top, inner-top, inner-bottom
  for (const s of samples) {
    const top = Math.max(s.y0 + 0.15, s.topY);
    const ox = s.x + s.nx * thickness;
    const oz = s.z + s.nz * thickness;
    pos.push(
      ox, s.y0, oz,
      ox, top, oz,
      s.x, top, s.z,
      s.x, s.y0, s.z,
    );
  }

  for (let i = 0; i < samples.length - 1; i++) {
    const r0 = i * 4;
    const r1 = (i + 1) * 4;
    // Outer face (0->1)
    idx.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
    // Top cap (1->2)
    idx.push(r0 + 1, r0 + 2, r1 + 1, r0 + 2, r1 + 2, r1 + 1);
    // Inner face (2->3)
    idx.push(r0 + 2, r0 + 3, r1 + 2, r0 + 3, r1 + 3, r1 + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    color: 0xc2c9d4,
    roughness: 0.86,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.disposeMaterial = true;
  out.customMeshes.push(mesh);

  // Recessed expansion pilasters every ~6 m
  let dist = 0;
  let nextPilaster = 3;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1];
    const b = samples[i];
    dist += Math.hypot(b.x - a.x, b.z - a.z);
    if (dist >= nextPilaster) {
      nextPilaster += 6;
      const h = Math.max(0.2, b.topY - b.y0);
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      out.containers.push({
        x: b.x + b.nx * (thickness + 0.08),
        y: b.y0 + h * 0.5,
        z: b.z + b.nz * (thickness + 0.08),
        yaw,
        sx: 0.24,
        sy: h,
        sz: 0.42,
        color: CONCRETE_MID,
      });
    }
  }
}

/**
 * M3d: Translucent acoustic highway sound wall (tinted sky-blue acrylic/glass panels + steel H-posts every 4 m).
 * Emits 1 merged transparent glass `Mesh` into `out.customMeshes` (+1 draw call) + steel posts into `out.dark`.
 */
export function emitViaductSoundWall(
  out: CityBatches,
  samples: readonly SoundWallSample[],
  baseHeight = 1.2,
  glassHeight = 1.3,
) {
  if (samples.length < 2) return;

  const pos: number[] = [];
  const idx: number[] = [];

  for (const s of samples) {
    const yBot = s.y0 + baseHeight;
    const yTop = yBot + glassHeight;
    pos.push(s.x, yBot, s.z, s.x, yTop, s.z);
  }

  for (let i = 0; i < samples.length - 1; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    idx.push(a, b, c, b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    color: 0x7ac0e8,
    roughness: 0.15,
    metalness: 0.4,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  mesh.userData.disposeMaterial = true;
  out.customMeshes.push(mesh);

  // Brushed-steel H-posts every 4 m
  let dist = 0;
  let nextPost = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (i > 0) {
      const prev = samples[i - 1];
      dist += Math.hypot(s.x - prev.x, s.z - prev.z);
    }
    if (dist >= nextPost || i === samples.length - 1) {
      nextPost = dist + 4.0;
      const yaw = Math.atan2(s.tx, s.tz);
      out.dark.push({
        x: s.x,
        y: s.y0 + baseHeight + glassHeight * 0.5,
        z: s.z,
        yaw,
        sx: 0.12,
        sy: glassHeight + 0.08,
        sz: 0.14,
      });
    }
  }
}
