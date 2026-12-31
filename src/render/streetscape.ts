// Eye-level urban streetscape, stylized foliage & holographic corner-warning chevron resource pack.
// Track-agnostic & y0-elevation-aware so any flat or 3D city track can emit palms, street trees,
// traffic signals, transit shelters, sidewalk guardrails and blind-corner chevrons cleanly.
import * as THREE from 'three';
import { cityAccent } from './buildingMaterials';
import { RENDER } from './renderConfig';
import { glow } from './glow';
import { getCircuitVisualTheme } from '../track/circuitVisualThemes';
import type { RoadSurfaceTheme } from '../track/route';
import type { CityBatches } from './cityKit';
import type { GantryVariant } from './cityProps';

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
  const g = finalize(acc);
  const p = g.getAttribute('position');
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const rad = Math.hypot(p.getX(i), p.getZ(i));
    const bright = 0.74 + Math.min(0.36, rad * 0.38);
    col[i * 3] = bright * 0.95;
    col[i * 3 + 1] = bright * 1.04;
    col[i * 3 + 2] = bright * 0.88;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/**
 * Sculpted organic street-tree canopy: 8 asymmetric jittered foliage clusters with radial/vertical
 * vertex AO baked into vertex colors so daylight trees read as layered foliage instead of spheres.
 */
export function createStreetTreeCrownGeometry() {
  const specs: readonly [number, number, number, number, number, number, number][] = [
    // [rad, sx, sy, sz, tx, ty, tz]
    [0.34, 1.15, 0.78, 1.05, 0.02, 0.44, -0.02],
    [0.29, 1.08, 0.72, 1.18, 0.28, 0.24, 0.16],
    [0.28, 1.12, 0.74, 0.96, -0.26, 0.26, -0.15],
    [0.26, 0.96, 0.78, 1.12, -0.16, 0.22, 0.25],
    [0.25, 1.10, 0.74, 1.02, 0.22, 0.20, -0.22],
    [0.24, 1.05, 0.80, 1.05, -0.08, 0.56, 0.14],
    [0.21, 1.12, 0.72, 0.95, 0.16, 0.50, -0.12],
    [0.19, 1.00, 0.76, 1.10, -0.22, 0.44, 0.04],
  ];
  const pos: number[] = [];
  const norm: number[] = [];
  const col: number[] = [];
  for (let si = 0; si < specs.length; si++) {
    const [rad, sx, sy, sz, tx, ty, tz] = specs[si];
    const g = new THREE.IcosahedronGeometry(rad, 1);
    const gp = g.getAttribute('position');
    for (let i = 0; i < gp.count; i++) {
      const vx = gp.getX(i), vy = gp.getY(i), vz = gp.getZ(i);
      const jitter = 0.88 + 0.24 * Math.abs(Math.sin(vx * 17.3 + vy * 23.1 + vz * 19.7 + si * 2.3));
      gp.setXYZ(i, vx * sx * jitter + tx, vy * sy * jitter + ty, vz * sz * jitter + tz);
    }
    const nonIdx = g.toNonIndexed();
    nonIdx.computeVertexNormals();
    const p = nonIdx.getAttribute('position');
    const n = nonIdx.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      pos.push(x, y, z);
      norm.push(n.getX(i), n.getY(i), n.getZ(i));
      // Sunlit canopy crown on top, deeper forest shadow underneath and inside
      const ao = Math.max(0.58, Math.min(1.16, 0.62 + y * 0.72 + Math.hypot(x, z) * 0.28));
      const warm = si % 3 === 0 ? 1.06 : si % 3 === 1 ? 0.94 : 1.0;
      col.push(ao * 0.92 * warm, ao * 1.04, ao * 0.86);
    }
    nonIdx.dispose();
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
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
    color: cityAccent(0x00e8ff),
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
 * One driver-facing chevron board: illuminated Variant-4 panel over an opaque dark plate and frame post.
 * Every face of the sign box reads `>>>` from outside and the sign material is translucent and double-sided,
 * so without the plate the mirrored far face shows through as `XXX`. The plate swallows that far face.
 * Left turns mirror the panel (negative `sx`), so the face the driver actually sees reads `<<<`.
 */
function emitChevronBoard(
  out: CityBatches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  turnSign: 1 | -1,
  hex: number,
  width: number,
  height: number,
) {
  const panelYaw = yaw - turnSign * 0.22; // local -Z faces the approaching driver
  out.signs.push({
    x, y, z, yaw: panelYaw, sx: turnSign * width, sy: height, sz: 0.12,
    // Signal colour in every look: cityAccent's muted daylight paint vanishes against the dark plate.
    color: new THREE.Color(hex),
    variant: 4,
  });
  // Spans 0.03..0.11 m behind the panel centre, enclosing the far sign face at 0.06 m.
  out.dark.push({
    x: x + Math.sin(panelYaw) * 0.07, y, z: z + Math.cos(panelYaw) * 0.07,
    yaw: panelYaw, sx: width + 0.06, sy: height + 0.05, sz: 0.08,
  });
}

/** Post behind the plate, so it never cuts through the arrows. */
function emitChevronPost(out: CityBatches, x: number, y0: number, z: number, yaw: number, height: number, size: number) {
  const back = 0.11 + size / 2;
  out.dark.push({ x: x + Math.sin(yaw) * back, y: y0 + height / 2, z: z + Math.cos(yaw) * back, yaw, sx: size, sy: height, sz: size });
}

/** Physical non-holographic chevron board (yellow/black metal touge/industrial/dam or enamel heritage). */
function emitPhysicalChevronBoard(
  out: CityBatches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  turnSign: 1 | -1,
  width: number,
  height: number,
  theme: RoadSurfaceTheme,
) {
  const panelYaw = yaw - turnSign * 0.22;
  const rx = Math.cos(panelYaw);
  const rz = -Math.sin(panelYaw);
  const fx = -Math.sin(panelYaw);
  const fz = -Math.cos(panelYaw);
  const cSpec = getCircuitVisualTheme(theme).chevron;
  const bgCol = new THREE.Color(cSpec.bgHex);
  const arrowCol = new THREE.Color(cSpec.arrowHex);
  out.containers.push({ x, y, z, yaw: panelYaw, sx: width, sy: height, sz: 0.14, color: bgCol });
  // Bold 3-bar physical directional chevrons pointing toward turnSign on approaching face
  for (const offset of [-width * 0.28, 0, width * 0.28]) {
    const tipX = x + rx * (offset + turnSign * 0.18) + fx * 0.08;
    const tipZ = z + rz * (offset + turnSign * 0.18) + fz * 0.08;
    const backX = x + rx * (offset - turnSign * 0.14) + fx * 0.08;
    const backZ = z + rz * (offset - turnSign * 0.14) + fz * 0.08;
    out.containers.push({ x: tipX, y, z: tipZ, yaw: panelYaw, sx: 0.24, sy: height * 0.28, sz: 0.05, color: arrowCol });
    out.containers.push({ x: backX, y: y + height * 0.22, z: backZ, yaw: panelYaw, sx: 0.24, sy: height * 0.26, sz: 0.05, color: arrowCol });
    out.containers.push({ x: backX, y: y - height * 0.22, z: backZ, yaw: panelYaw, sx: 0.24, sy: height * 0.26, sz: 0.05, color: arrowCol });
  }
  if (cSpec.beaconHex !== null) {
    out.glow.push({
      x,
      y: y + height * 0.5 + 0.2,
      z,
      yaw: panelYaw,
      sx: 0.34,
      sy: 0.28,
      sz: 0.34,
      color: glow(cSpec.beaconHex, Math.max(1.1, RENDER.neonBrightness * 1.25)),
    });
  }
}

/**
 * Emits a corner-warning chevron panel outside a sharp turn, facing drivers travelling along `yaw`.
 * `turnSign > 0` = right turn (`>>>`); `turnSign < 0` = left turn (`<<<`).
 */
export function emitCornerChevron(
  out: CityBatches,
  x: number,
  y0: number,
  z: number,
  yaw: number,
  turnSign: 1 | -1,
  hex: number,
  theme: RoadSurfaceTheme = 'cyber',
) {
  const cSpec = getCircuitVisualTheme(theme).chevron;
  emitChevronPost(out, x, y0, z, yaw, 2.7, 0.14);
  if (cSpec.useHolo) {
    emitChevronBoard(out, x, y0 + 2.55, z, yaw, turnSign, cSpec.holoHexOverride ?? hex, 3.1, 1.55);
  } else {
    emitPhysicalChevronBoard(out, x, y0 + 2.55, z, yaw, turnSign, 3.1, 1.55, theme);
  }
}

// ---- M6: Junction Route-Guidance Signage (cantilever arms, fork gantries & double chevrons) -----

/**
 * M6a: Cantilever directional junction signboard ahead of a 90° city turn.
 * `inwardX, inwardZ` points from the sidewalk pole toward the road centreline. 0 new draw calls.
 */
export function emitJunctionCantileverSign(
  out: CityBatches,
  x: number,
  y0: number,
  z: number,
  yaw: number,
  inwardX: number,
  inwardZ: number,
  variant: GantryVariant,
  armLen = 6.4,
) {
  const H = 7.4;
  // Steel vertical pole + concrete pedestal
  out.dark.push({ x, y: y0 + H * 0.5, z, yaw, sx: 0.32, sy: H, sz: 0.32 });
  out.dark.push({ x, y: y0 + 0.35, z, yaw, sx: 0.72, sy: 0.7, sz: 0.72 });
  // Overhanging cantilever arm at y0 + 6.9 m (6.0 m clearance below signboard)
  const ax = x + inwardX * (armLen * 0.5);
  const az = z + inwardZ * (armLen * 0.5);
  out.dark.push({ x: ax, y: y0 + H - 0.35, z: az, yaw, sx: armLen, sy: 0.24, sz: 0.24 });
  // Emerald highway directional signboard (4.6 m × 1.8 m)
  const sx = x + inwardX * (armLen * 0.65);
  const sz = z + inwardZ * (armLen * 0.65);
  out.gantrySigns.push({
    x: sx,
    y: y0 + 6.9,
    z: sz,
    yaw,
    sx: 4.6,
    sy: 1.8,
    sz: 0.22,
    variant,
  });
}

/**
 * M6b: Full-span overhead fork gantry (e.g. J2 Akiba Cross / J4 Skyway Plaza) with 2 emerald signboards.
 * `rx, rz` is the right-hand road normal; `leftPier` / `rightPier` are positive offsets behind barriers.
 * 0 new draw calls.
 */
export function emitForkOverheadGantry(
  out: CityBatches,
  x: number,
  y0: number,
  z: number,
  yaw: number,
  rx: number,
  rz: number,
  leftPier: number,
  rightPier: number,
  leftVariant: GantryVariant,
  rightVariant: GantryVariant = 2,
  clearanceY = 6.2,
) {
  const span = leftPier + rightPier;
  const midOff = (rightPier - leftPier) * 0.5;
  const mx = x + rx * midOff;
  const mz = z + rz * midOff;
  const beamY = y0 + clearanceY + 1.1;

  // Left & right steel truss legs strictly behind barriers
  for (const lat of [-leftPier, rightPier]) {
    out.trusses.push({
      x: x + rx * lat,
      y: y0 + (clearanceY + 1.4) * 0.5,
      z: z + rz * lat,
      yaw,
      sx: 0.72,
      sy: clearanceY + 1.4,
      sz: 0.72,
    });
  }
  // Overhead steel cross-truss
  out.trusses.push({ x: mx, y: beamY, z: mz, yaw, sx: span + 0.8, sy: 0.85, sz: 0.72 });
  // Two highway signboards mounted flush on the approaching-driver face (-travel = -0.48 m) of the cross-truss
  const frontX = -Math.sin(yaw) * 0.48;
  const frontZ = -Math.cos(yaw) * 0.48;
  const offset = Math.min(span * 0.22, 3.6);
  out.gantrySigns.push({
    x: mx - rx * offset + frontX,
    y: beamY,
    z: mz - rz * offset + frontZ,
    yaw,
    sx: 5.2,
    sy: 1.95,
    sz: 0.24,
    variant: leftVariant,
  });
  out.gantrySigns.push({
    x: mx + rx * offset + frontX,
    y: beamY,
    z: mz + rz * offset + frontZ,
    yaw,
    sx: 4.4,
    sy: 1.75,
    sz: 0.24,
    variant: rightVariant,
  });
}

/**
 * M6c: Stacked double-height corner holographic chevron array for tight R = 36–40 m corners.
 * 0 new draw calls (reuses `signs` Variant 4).
 */
export function emitDoubleCornerChevron(
  out: CityBatches,
  x: number,
  y0: number,
  z: number,
  yaw: number,
  turnSign: 1 | -1,
  hex = 0xff36c6,
  theme: RoadSurfaceTheme = 'cyber',
) {
  const cSpec = getCircuitVisualTheme(theme).chevron;
  emitChevronPost(out, x, y0, z, yaw, 4.4, 0.16);
  for (const h of [2.15, 3.85]) {
    if (cSpec.useHolo) {
      emitChevronBoard(out, x, y0 + h, z, yaw, turnSign, cSpec.holoHexOverride ?? hex, 3.3, 1.45);
    } else {
      emitPhysicalChevronBoard(out, x, y0 + h, z, yaw, turnSign, 3.3, 1.45, theme);
    }
  }
}

/**
 * High-contrast roadside distance countdown board (150 m = 3 bars, 75 m = 2 bars) placed ahead of
 * tight corners (`R <= 50 m`). Local -Z faces approaching drivers along `yaw = atan2(tx, tz)`. 0 new draw calls.
 */
export function emitBrakingBoard(
  out: CityBatches,
  x: number,
  y0: number,
  z: number,
  yaw: number,
  distanceMeters: 150 | 75,
  theme: RoadSurfaceTheme = 'cyber',
) {
  const tx = Math.sin(yaw);
  const tz = Math.cos(yaw);
  const fx = -tx; // faces approaching driver (local -Z)
  const fz = -tz;
  const bb = getCircuitVisualTheme(theme).brakingBoard;
  const amber = glow(bb.beaconHex, Math.max(1.1, RENDER.neonBrightness * 1.3));
  const boardCol = new THREE.Color(bb.boardHex);
  const barCol = new THREE.Color(bb.barHex);

  // Support pole & themed backing board
  out.dark.push({ x, y: y0 + 1.45, z, yaw, sx: 0.16, sy: 2.9, sz: 0.16 });
  out.containers.push({ x, y: y0 + 2.35, z, yaw, sx: 1.35, sy: 1.95, sz: 0.14, color: boardCol });

  // Countdown bars on the approaching-driver face: 3 bars for 150 m, 2 bars for 75 m
  const barYs = distanceMeters === 150 ? [2.85, 2.35, 1.85] : [2.62, 2.04];
  for (const by of barYs) {
    out.containers.push({
      x: x + fx * 0.085,
      y: y0 + by,
      z: z + fz * 0.085,
      yaw,
      sx: 0.96,
      sy: 0.24,
      sz: 0.04,
      color: barCol,
    });
  }

  // Top beacon bar (small warm cap on heritage, bold beacon strip on high-speed circuits)
  out.glow.push({
    x,
    y: y0 + 3.42,
    z,
    yaw,
    sx: bb.compactBeacon ? 0.36 : 1.35,
    sy: bb.compactBeacon ? 0.26 : 0.16,
    sz: bb.compactBeacon ? 0.36 : 0.18,
    color: amber,
  });
}


export {
  emitVendingKiosk,
  emitUtilityCluster,
  emitSidewalkCanopy,
  emitHarbourFloodlight,
  createParkedCarGeometry,
  emitParkedCar,
  emitSplitGoreAttenuator,
} from './streetProps';
