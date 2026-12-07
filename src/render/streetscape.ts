// Eye-level urban streetscape, stylized foliage & holographic corner-warning chevron resource pack.
// Track-agnostic & y0-elevation-aware so any flat or 3D city track can emit palms, street trees,
// traffic signals, transit shelters, sidewalk guardrails and blind-corner chevrons cleanly.
import * as THREE from 'three';
import { RENDER } from './renderConfig';
import { glow } from '../track/trackMesh';
import type { CityBatches } from './cityKit';

interface MeshAccum {
  pos: number[];
  norm: number[];
  idx: number[];
}

function pushTri(
  acc: MeshAccum,
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
) {
  const ab = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const ac = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
  const n = ab.cross(ac).normalize();
  const base = acc.pos.length / 3;
  acc.pos.push(...a, ...b, ...c);
  acc.norm.push(n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z);
  acc.idx.push(base, base + 1, base + 2);
}

function finalize(acc: MeshAccum) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(acc.norm, 3));
  g.setIndex(acc.idx);
  return g;
}

/**
 * Slender gently curved palm trunk (`y = 0 .. 1`, radius ~0.04 at base tapering to ~0.025 at top).
 * Scaled per instance with `(scale, height, scale)`.
 */
export function createPalmTrunkGeometry() {
  const acc: MeshAccum = { pos: [], norm: [], idx: [] };
  const segs = 5;
  const sides = 6;
  const rings: [number, number, number][][] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const y = t;
    const bendX = Math.sin(t * Math.PI * 0.65) * 0.08;
    const r = 0.042 * (1 - t * 0.42);
    const ring: [number, number, number][] = [];
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      ring.push([bendX + Math.cos(a) * r, y, Math.sin(a) * r]);
    }
    rings.push(ring);
  }
  for (let i = 0; i < segs; i++) {
    for (let s = 0; s < sides; s++) {
      const sn = (s + 1) % sides;
      const a = rings[i][s];
      const b = rings[i][sn];
      const c = rings[i + 1][sn];
      const d = rings[i + 1][s];
      pushTri(acc, a, b, c);
      pushTri(acc, a, c, d);
    }
  }
  return finalize(acc);
}

/**
 * Stylized arcade daylight palm frond crown (7 arched V-folded fronds radiating from `(0, 0, 0)`).
 * Lightweight (~42 tris/instance) and reads sharply at 250 km/h against sunlit sky and facades.
 */
export function createPalmCrownGeometry() {
  const acc: MeshAccum = { pos: [], norm: [], idx: [] };
  const fronds = 7;
  for (let f = 0; f < fronds; f++) {
    const angle = (f / fronds) * Math.PI * 2 + (f % 2) * 0.14;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const px = -dz;
    const pz = dx;
    const len = 0.92 + (f % 3) * 0.08;
    const wMid = 0.22;
    const lift = 0.24 + (f % 2) * 0.08;
    const droop = -0.34 - (f % 2) * 0.08;

    const root: [number, number, number] = [0, 0.02, 0];
    const midC: [number, number, number] = [dx * len * 0.48, lift, dz * len * 0.48];
    const midL: [number, number, number] = [midC[0] + px * wMid, lift - 0.07, midC[2] + pz * wMid];
    const midR: [number, number, number] = [midC[0] - px * wMid, lift - 0.07, midC[2] - pz * wMid];
    const tip: [number, number, number] = [dx * len, droop, dz * len];

    // Upper-left & upper-right arched V-blades
    pushTri(acc, root, midC, midL);
    pushTri(acc, root, midR, midC);
    pushTri(acc, midC, tip, midL);
    pushTri(acc, midC, midR, tip);
  }
  return finalize(acc);
}

/**
 * Sculpted faceted Neo-Tokyo street-tree canopy (3 overlapping sunlit low-poly foliage clusters,
 * zero ugly cross-plane billboard artifacts).
 */
export function createStreetTreeCrownGeometry() {
  const parts = [
    new THREE.IcosahedronGeometry(0.42, 1).scale(1.05, 0.88, 1.05).translate(0, 0.36, 0),
    new THREE.IcosahedronGeometry(0.32, 1).scale(1.1, 0.82, 1.0).translate(0.24, 0.16, 0.15),
    new THREE.IcosahedronGeometry(0.3, 1).scale(1.0, 0.85, 1.1).translate(-0.22, 0.18, -0.14),
    new THREE.IcosahedronGeometry(0.26, 1).scale(1.05, 0.8, 1.05).translate(-0.1, 0.48, 0.14),
  ];
  const pos: number[] = [];
  const norm: number[] = [];
  for (const g of parts) {
    const nonIdx = g.toNonIndexed();
    nonIdx.computeVertexNormals();
    const p = nonIdx.getAttribute('position');
    const n = nonIdx.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      norm.push(n.getX(i), n.getY(i), n.getZ(i));
    }
    nonIdx.dispose();
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  return out;
}

// ---- Track-agnostic y0-aware streetscape & foliage emitters -------------------------------------

/** Emits a Reference-1/2 boulevard palm tree in a crisp concrete sidewalk planter. */
export function emitPalmTree(out: CityBatches, x: number, y0: number, z: number, yaw: number, scale = 1) {
  const h = 7.4 * scale;
  const crownS = 2.6 * scale;
  // Architectural concrete planter box at base
  out.dark.push({ x, y: y0 + 0.28, z, yaw, sx: 1.25 * scale, sy: 0.56, sz: 1.25 * scale });
  // Gently curved slender palm trunk
  out.palmTrunks.push({ x, y: y0 + 0.4, z, yaw, sx: h, sy: h, sz: h });
  // Crown offset matches the trunk's slight bend (`sin(0.65 * pi) * 0.08 * h` along local +X)
  const bend = Math.sin(0.65 * Math.PI) * 0.08 * h;
  const cx = x + Math.cos(yaw) * bend;
  const cz = z - Math.sin(yaw) * bend;
  const tint = new THREE.Color(0xdcf0dc).lerp(new THREE.Color(0xf6fff2), (Math.sin(x + z) * 0.5 + 0.5) * 0.35);
  out.palmCrowns.push({ x: cx, y: y0 + 0.4 + h, z: cz, yaw, sx: crownS, sy: crownS * 0.9, sz: crownS, color: tint });
}

/** Emits a manicured downtown street tree in a concrete sidewalk planter. */
export function emitStreetTree(out: CityBatches, x: number, y0: number, z: number, yaw: number, scale = 1) {
  const trunkH = 2.4 * scale;
  const crownS = 2.55 * scale;
  out.dark.push({ x, y: y0 + 0.24, z, yaw, sx: 1.3 * scale, sy: 0.48, sz: 1.3 * scale });
  out.palmTrunks.push({ x, y: y0 + 0.35, z, yaw, sx: trunkH * 1.15, sy: trunkH, sz: trunkH * 1.15 });
  const tint = new THREE.Color(0xcce6cc).lerp(new THREE.Color(0xeef8e6), (Math.cos(x * 0.3 + z * 0.2) * 0.5 + 0.5) * 0.4);
  out.treeCrowns.push({ x, y: y0 + 0.35 + trunkH, z, yaw, sx: crownS, sy: crownS * 1.05, sz: crownS, color: tint });
}

/**
 * Emits a Reference-1 cantilevered urban traffic signal mast arm facing oncoming traffic.
 * `inwardX, inwardZ` points from the sidewalk pole toward the road centreline.
 */
export function emitTrafficSignal(
  out: CityBatches,
  x: number,
  y0: number,
  z: number,
  yaw: number,
  inwardX: number,
  inwardZ: number,
  armLen = 4.2,
) {
  const H = 6.2;
  out.dark.push({ x, y: y0 + H / 2, z, yaw, sx: 0.24, sy: H, sz: 0.24 });
  out.dark.push({ x, y: y0 + 0.3, z, yaw, sx: 0.52, sy: 0.6, sz: 0.52 });
  // Cantilever mast arm reaching out over the sidewalk edge (never intruding below 5.6 m)
  const ax = x + inwardX * (armLen * 0.5);
  const az = z + inwardZ * (armLen * 0.5);
  out.dark.push({ x: ax, y: y0 + H - 0.2, z: az, yaw, sx: armLen, sy: 0.18, sz: 0.18 });
  // Dark traffic-light signal housing + crisp green/amber/red lenses
  const hx = x + inwardX * (armLen * 0.72);
  const hz = z + inwardZ * (armLen * 0.72);
  out.dark.push({ x: hx, y: y0 + H - 0.68, z: hz, yaw, sx: 0.38, sy: 1.02, sz: 0.34 });
  const bright = Math.max(1.2, RENDER.neonBrightness * 0.95);
  out.glow.push({ x: hx, y: y0 + H - 0.4, z: hz, yaw, sx: 0.2, sy: 0.2, sz: 0.38, color: glow(0xff3848, bright * 0.55) });
  out.glow.push({ x: hx, y: y0 + H - 0.68, z: hz, yaw, sx: 0.2, sy: 0.2, sz: 0.38, color: glow(0xffb828, bright * 0.45) });
  out.glow.push({ x: hx, y: y0 + H - 0.96, z: hz, yaw, sx: 0.22, sy: 0.22, sz: 0.38, color: glow(0x28ff88, bright * 1.1) });
}

/** Emits a sleek Neo-Tokyo glass & brushed-titanium roadside transit/bus shelter. */
export function emitTransitShelter(out: CityBatches, x: number, y0: number, z: number, yaw: number, tx: number, tz: number) {
  const len = 5.4;
  const depth = 1.6;
  const h = 2.75;
  // Roof canopy + slim backlit ceiling strip
  out.dark.push({ x, y: y0 + h, z, yaw, sx: depth + 0.3, sy: 0.16, sz: len + 0.3 });
  out.glow.push({ x, y: y0 + h - 0.1, z, yaw, sx: 0.28, sy: 0.06, sz: len * 0.82, color: glow(0xd8f4ff, 1.15) });
  // Three slim rear support posts + bench
  for (const u of [-0.44, 0, 0.44]) {
    out.dark.push({ x: x + tx * (len * u), y: y0 + h / 2, z: z + tz * (len * u), yaw, sx: 0.14, sy: h, sz: 0.14 });
  }
  out.dark.push({ x, y: y0 + 0.52, z, yaw, sx: 0.48, sy: 0.1, sz: len * 0.72 });
  // Translucent holographic timetable / route ad panel on one end of the shelter
  out.signs.push({
    x: x + tx * (len * 0.46),
    y: y0 + 1.45,
    z: z + tz * (len * 0.46),
    yaw,
    sx: depth * 0.72,
    sy: 2.1,
    sz: 0.14,
    color: new THREE.Color(0x00e8ff),
    variant: 7,
  });
}

/** Emits a brushed-steel tubular pedestrian sidewalk guardrail segment (`Reference 1`). */
export function emitSidewalkGuardrail(out: CityBatches, x: number, y0: number, z: number, yaw: number, tx: number, tz: number, len = 6.0) {
  out.dark.push({ x, y: y0 + 0.92, z, yaw, sx: 0.08, sy: 0.08, sz: len });
  out.dark.push({ x, y: y0 + 0.52, z, yaw, sx: 0.06, sy: 0.06, sz: len });
  const posts = Math.max(2, Math.round(len / 2) + 1);
  for (let k = 0; k < posts; k++) {
    const u = -0.5 + k / (posts - 1);
    out.dark.push({ x: x + tx * (len * u), y: y0 + 0.48, z: z + tz * (len * u), yaw, sx: 0.08, sy: 0.96, sz: 0.08 });
  }
}

/**
 * Emits a floating Reference-1/2 holographic corner-warning chevron panel outside a sharp turn.
 * `turnSign > 0` = right turn (arrows point right); `turnSign < 0` = left turn (arrows point left).
 * Reuses the instanced `signs` batch (Variant 4) for zero extra draw calls!
 */
export function emitCornerChevron(
  out: CityBatches,
  x: number,
  y0: number,
  z: number,
  yaw: number,
  turnSign: 1 | -1,
  hex: number,
) {
  // Wide along local X (3.1 m), facing ±Z toward oncoming cars, canted slightly toward the corner apex.
  // On +Z face uv.x runs left->right (right-pointing chevrons); on -Z face uv.x runs right->left (left-pointing).
  const panelYaw = (turnSign > 0 ? yaw + Math.PI : yaw) - turnSign * 0.22;
  out.dark.push({ x, y: y0 + 1.35, z, yaw, sx: 0.14, sy: 2.7, sz: 0.14 });
  out.signs.push({
    x,
    y: y0 + 2.55,
    z,
    yaw: panelYaw,
    sx: 3.1,
    sy: 1.55,
    sz: 0.12,
    color: new THREE.Color(hex),
    variant: 4,
  });
}
