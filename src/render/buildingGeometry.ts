// Reusable sculpted 3D architectural BufferGeometries for the Daytime Neo-Tokyo building kit:
//  1) Chamfered/beveled tower prism (45° vertical bevels catching directional sunlight, metric UVs)
//  2) Open 3D structural steel X-brace exoskeleton truss bay
//  3) Tapered angled architectural crown fin / twin-blade crest
// Track-agnostic & zero external downloads; intended to be instanced across flat or 3D elevated tracks.
import * as THREE from 'three';
import { BUILDING_STYLE_QUADS, type BuildingStyle } from './buildingMaterials';

interface MeshAccum {
  pos: number[];
  norm: number[];
  uv: number[];
  idx: number[];
}

function pushQuad(
  acc: MeshAccum,
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number],
  n: [number, number, number],
  u0: number,
  v0: number,
  u1: number,
  v1: number,
) {
  const base = acc.pos.length / 3;
  acc.pos.push(...p0, ...p1, ...p2, ...p3);
  acc.norm.push(...n, ...n, ...n, ...n);
  acc.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
  acc.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/** Appends an axis-aligned or oriented box (given center, half-extents, and optional quaternion) into `acc`. */
function appendBox(
  acc: MeshAccum,
  cx: number,
  cy: number,
  cz: number,
  hx: number,
  hy: number,
  hz: number,
  rot?: THREE.Quaternion,
) {
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const xformP = (x: number, y: number, z: number): [number, number, number] => {
    v.set(x * hx, y * hy, z * hz);
    if (rot) v.applyQuaternion(rot);
    return [v.x + cx, v.y + cy, v.z + cz];
  };
  const xformN = (nx: number, ny: number, nz: number): [number, number, number] => {
    n.set(nx, ny, nz);
    if (rot) n.applyQuaternion(rot);
    return [n.x, n.y, n.z];
  };

  // +Z, -Z, +X, -X, +Y, -Y faces (CCW outward)
  pushQuad(acc, xformP(-1, -1, 1), xformP(1, -1, 1), xformP(1, 1, 1), xformP(-1, 1, 1), xformN(0, 0, 1), 0, 0, 1, 1);
  pushQuad(acc, xformP(1, -1, -1), xformP(-1, -1, -1), xformP(-1, 1, -1), xformP(1, 1, -1), xformN(0, 0, -1), 0, 0, 1, 1);
  pushQuad(acc, xformP(1, -1, 1), xformP(1, -1, -1), xformP(1, 1, -1), xformP(1, 1, 1), xformN(1, 0, 0), 0, 0, 1, 1);
  pushQuad(acc, xformP(-1, -1, -1), xformP(-1, -1, 1), xformP(-1, 1, 1), xformP(-1, 1, -1), xformN(-1, 0, 0), 0, 0, 1, 1);
  pushQuad(acc, xformP(-1, 1, 1), xformP(1, 1, 1), xformP(1, 1, -1), xformP(-1, 1, -1), xformN(0, 1, 0), 0, 0, 1, 1);
  pushQuad(acc, xformP(-1, -1, -1), xformP(1, -1, -1), xformP(1, -1, 1), xformP(-1, -1, 1), xformN(0, -1, 0), 0, 0, 1, 1);
}

/** Appends a square-section strut connecting world points `a` and `b` with half-thickness `r`. */
function appendStrut(acc: MeshAccum, a: THREE.Vector3, b: THREE.Vector3, r: number) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 1e-4) return;
  dir.divideScalar(len);
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  appendBox(acc, mid.x, mid.y, mid.z, r, len * 0.5, r, q);
}

function finalizeGeometry(acc: MeshAccum) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(acc.norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uv, 2));
  geo.setIndex(acc.idx);
  return geo;
}

/**
 * Unit chamfered-corner architectural prism (`[-0.5, 0.5]^3`) with 45° corner bevels and
 * per-instance `aStyle` (vec2 atlas quadrant) attribute. Drop-in compatible with `materials.facade`.
 */
export function createChamferedBuildingGeometry(styles: BuildingStyle[], bevel = 0.085) {
  const c = 0.5 - bevel;
  // 8-point chamfered footprint walking along +T (CCW outward around +Y)
  const ring: readonly [number, number][] = [
    [-c, 0.5],
    [c, 0.5],
    [0.5, c],
    [0.5, -c],
    [c, -0.5],
    [-c, -0.5],
    [-0.5, -c],
    [-0.5, c],
  ];

  const acc: MeshAccum = { pos: [], norm: [], uv: [], idx: [] };

  // 8 vertical faces (4 main walls + 4 crisp 45° chamfered corners)
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i];
    const [x1, z1] = ring[(i + 1) % ring.length];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const edgeLen = Math.hypot(dx, dz);
    // Outward normal = cross((dx, 0, dz), (0, 1, 0)) = (-dz, 0, dx) normalized
    const nx = -dz / edgeLen;
    const nz = dx / edgeLen;
    pushQuad(
      acc,
      [x0, -0.5, z0],
      [x1, -0.5, z1],
      [x1, 0.5, z1],
      [x0, 0.5, z0],
      [nx, 0, nz],
      0,
      0,
      edgeLen,
      1,
    );
  }

  // Top roof cap (+Y)
  const topCenter = acc.pos.length / 3;
  acc.pos.push(0, 0.5, 0);
  acc.norm.push(0, 1, 0);
  acc.uv.push(0.5, 0.5);
  for (const [x, z] of ring) {
    acc.pos.push(x, 0.5, z);
    acc.norm.push(0, 1, 0);
    acc.uv.push(x + 0.5, z + 0.5);
  }
  for (let i = 0; i < ring.length; i++) {
    acc.idx.push(topCenter, topCenter + 1 + i, topCenter + 1 + ((i + 1) % ring.length));
  }

  // Bottom soffit cap (-Y, visible under cantilevered overhangs)
  const botCenter = acc.pos.length / 3;
  acc.pos.push(0, -0.5, 0);
  acc.norm.push(0, -1, 0);
  acc.uv.push(0.5, 0.5);
  for (const [x, z] of ring) {
    acc.pos.push(x, -0.5, z);
    acc.norm.push(0, -1, 0);
    acc.uv.push(x + 0.5, z + 0.5);
  }
  for (let i = 0; i < ring.length; i++) {
    acc.idx.push(botCenter, botCenter + 1 + ((i + 1) % ring.length), botCenter + 1 + i);
  }

  const geo = finalizeGeometry(acc);
  const quadData = new Float32Array(Math.max(1, styles.length) * 2);
  for (let i = 0; i < styles.length; i++) {
    const q = BUILDING_STYLE_QUADS[styles[i]];
    quadData[i * 2] = q[0];
    quadData[i * 2 + 1] = q[1];
  }
  geo.setAttribute('aStyle', new THREE.InstancedBufferAttribute(quadData, 2));
  return geo;
}

/**
 * Open 3D structural steel exoskeleton truss bay (`[-0.5, 0.5]^3`):
 * 4 corner columns, top/bottom perimeter chords, and diagonal X-braces on all four faces.
 */
export function createTrussBayGeometry() {
  const acc: MeshAccum = { pos: [], norm: [], uv: [], idx: [] };
  const c = 0.455;
  const colR = 0.045;
  const beamR = 0.038;
  const braceR = 0.026;

  // 4 corner vertical steel columns
  for (const sx of [-c, c]) {
    for (const sz of [-c, c]) {
      appendBox(acc, sx, 0, sz, colR, 0.5, colR);
    }
  }

  // Top & bottom perimeter girders
  for (const sy of [-0.462, 0.462]) {
    appendBox(acc, 0, sy, c, 0.5, beamR, beamR);
    appendBox(acc, 0, sy, -c, 0.5, beamR, beamR);
    appendBox(acc, c, sy, 0, beamR, beamR, 0.5);
    appendBox(acc, -c, sy, 0, beamR, beamR, 0.5);
  }

  // Diagonal X-braces across ±Z and ±X structural faces
  const y0 = -0.45;
  const y1 = 0.45;
  for (const sz of [-c, c]) {
    appendStrut(acc, new THREE.Vector3(-c, y0, sz), new THREE.Vector3(c, y1, sz), braceR);
    appendStrut(acc, new THREE.Vector3(c, y0, sz), new THREE.Vector3(-c, y1, sz), braceR);
  }
  for (const sx of [-c, c]) {
    appendStrut(acc, new THREE.Vector3(sx, y0, -c), new THREE.Vector3(sx, y1, c), braceR);
    appendStrut(acc, new THREE.Vector3(sx, y0, c), new THREE.Vector3(sx, y1, -c), braceR);
  }

  return finalizeGeometry(acc);
}

/**
 * Sculpted angled architectural blade / slanted crown fin (`[-0.5, 0.5]^3`).
 * Slopes sharply upward along +Z and tapers cleanly in X — used for Neo-Tokyo twin-blade
 * megatower crests, slanted roof shrouds, and angled cantilever structural buttresses.
 */
export function createFinCrownGeometry() {
  const acc: MeshAccum = { pos: [], norm: [], uv: [], idx: [] };
  const bx = 0.5;
  const tx = 0.36;
  const yBot = -0.5;
  const yLow = -0.04;
  const yHigh = 0.5;

  // 8 vertices of the sloped tapered prism
  const bFL: [number, number, number] = [-bx, yBot, 0.5];
  const bFR: [number, number, number] = [bx, yBot, 0.5];
  const bBR: [number, number, number] = [bx, yBot, -0.5];
  const bBL: [number, number, number] = [-bx, yBot, -0.5];

  const tFL: [number, number, number] = [-tx, yHigh, 0.5];
  const tFR: [number, number, number] = [tx, yHigh, 0.5];
  const tBR: [number, number, number] = [tx, yLow, -0.5];
  const tBL: [number, number, number] = [-tx, yLow, -0.5];

  const faceNormal = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
  ): [number, number, number] => {
    const ab = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const ac = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    const n = ab.cross(ac).normalize();
    return [n.x, n.y, n.z];
  };

  // Front (+Z), Back (-Z), Right (+X), Left (-X), Slanted Top (+Y/+Z), Bottom (-Y)
  pushQuad(acc, bFL, bFR, tFR, tFL, faceNormal(bFL, bFR, tFL), 0, 0, 1, 1);
  pushQuad(acc, bBR, bBL, tBL, tBR, faceNormal(bBR, bBL, tBR), 0, 0, 1, 1);
  pushQuad(acc, bFR, bBR, tBR, tFR, faceNormal(bFR, bBR, tFR), 0, 0, 1, 1);
  pushQuad(acc, bBL, bFL, tFL, tBL, faceNormal(bBL, bFL, tBL), 0, 0, 1, 1);
  pushQuad(acc, tFL, tFR, tBR, tBL, faceNormal(tFL, tFR, tBL), 0, 0, 1, 1);
  pushQuad(acc, bBL, bBR, bFR, bFL, [0, -1, 0], 0, 0, 1, 1);

  return finalizeGeometry(acc);
}
