// Reusable sculpted 3D architectural BufferGeometries for the Daytime Neo-Tokyo building kit:
//  1) Chamfered/beveled tower prism (45° vertical bevels catching directional sunlight, metric UVs)
//  2) Cylindrical / elliptical drum tower (16-sided smooth vertical curtain-wall drum, seamless arc UVs)
//  3) Tapered octagonal obelisk / landmark spire (8-sided beveled tapering shaft)
//  4) Slanted-roof architectural wedge (diagonal roofline with level world-proportional side UVs)
//  5) Open 3D structural steel X-brace exoskeleton truss bay
//  6) Tapered angled architectural crown fin / twin-blade crest
// Track-agnostic & zero external downloads; intended to be instanced across flat or 3D elevated tracks.
import * as THREE from 'three';
import { attachStyleAttribute, type BuildingStyle } from './buildingMaterials';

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

function pushQuadUV(
  acc: MeshAccum,
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number],
  n: [number, number, number],
  uv0: [number, number],
  uv1: [number, number],
  uv2: [number, number],
  uv3: [number, number],
) {
  const base = acc.pos.length / 3;
  acc.pos.push(...p0, ...p1, ...p2, ...p3);
  acc.norm.push(...n, ...n, ...n, ...n);
  acc.uv.push(...uv0, ...uv1, ...uv2, ...uv3);
  acc.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function faceNormal(
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
): [number, number, number] {
  const ab = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const ac = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
  const n = ab.cross(ac).normalize();
  return [n.x, n.y, n.z];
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
 * per-instance `aStyle` attribute. Drop-in compatible with `materials.facade`.
 */
export function createChamferedBuildingGeometry(styles: BuildingStyle[], bevel = 0.085) {
  const c = 0.5 - bevel;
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

  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i];
    const [x1, z1] = ring[(i + 1) % ring.length];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const edgeLen = Math.hypot(dx, dz);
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

  return attachStyleAttribute(finalizeGeometry(acc), styles);
}

/**
 * Unit 16-sided cylindrical / elliptical architectural drum tower (`[-0.5, 0.5]^3`).
 * Uses cumulative perimeter arc-length UVs so windows wrap seamlessly around circular or oval towers
 * while keeping curved Fresnel reflections and directional sun highlights smooth.
 */
export function createCylinderBuildingGeometry(styles: BuildingStyle[], sides = 16) {
  const ring: [number, number][] = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    ring.push([0.5 * Math.sin(a), 0.5 * Math.cos(a)]);
  }

  const acc: MeshAccum = { pos: [], norm: [], uv: [], idx: [] };
  let uCursor = 0;
  for (let i = 0; i < sides; i++) {
    const [x0, z0] = ring[i];
    const [x1, z1] = ring[(i + 1) % sides];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const edgeLen = Math.hypot(dx, dz);
    const nx = -dz / edgeLen;
    const nz = dx / edgeLen;
    pushQuad(
      acc,
      [x0, -0.5, z0],
      [x1, -0.5, z1],
      [x1, 0.5, z1],
      [x0, 0.5, z0],
      [nx, 0, nz],
      uCursor,
      0,
      uCursor + edgeLen,
      1,
    );
    uCursor += edgeLen;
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
  for (let i = 0; i < sides; i++) {
    acc.idx.push(topCenter, topCenter + 1 + i, topCenter + 1 + ((i + 1) % sides));
  }

  // Bottom soffit cap (-Y)
  const botCenter = acc.pos.length / 3;
  acc.pos.push(0, -0.5, 0);
  acc.norm.push(0, -1, 0);
  acc.uv.push(0.5, 0.5);
  for (const [x, z] of ring) {
    acc.pos.push(x, -0.5, z);
    acc.norm.push(0, -1, 0);
    acc.uv.push(x + 0.5, z + 0.5);
  }
  for (let i = 0; i < sides; i++) {
    acc.idx.push(botCenter, botCenter + 1 + ((i + 1) % sides), botCenter + 1 + i);
  }

  return attachStyleAttribute(finalizeGeometry(acc), styles);
}

/**
 * Unit tapered chamfered-octagonal obelisk / landmark spire (`[-0.5, 0.5]^3`).
 * Tapers smoothly from 100% width at the base to `topScale` at the crown (normal.y < 0.5 so facade
 * glass and diagrid cladding wrap cleanly up all 8 tapered faces).
 */
export function createTaperedBuildingGeometry(styles: BuildingStyle[], topScale = 0.54, bevel = 0.08) {
  const c = 0.5 - bevel;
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

  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i];
    const [x1, z1] = ring[(i + 1) % ring.length];
    const edgeLen = Math.hypot(x1 - x0, z1 - z0);
    const p0: [number, number, number] = [x0, -0.5, z0];
    const p1: [number, number, number] = [x1, -0.5, z1];
    const p2: [number, number, number] = [x1 * topScale, 0.5, z1 * topScale];
    const p3: [number, number, number] = [x0 * topScale, 0.5, z0 * topScale];
    const n = faceNormal(p0, p1, p3);
    pushQuad(acc, p0, p1, p2, p3, n, 0, 0, edgeLen * (0.5 + 0.5 * topScale), 1);
  }

  // Top crown roof cap (+Y)
  const topCenter = acc.pos.length / 3;
  acc.pos.push(0, 0.5, 0);
  acc.norm.push(0, 1, 0);
  acc.uv.push(0.5, 0.5);
  for (const [x, z] of ring) {
    acc.pos.push(x * topScale, 0.5, z * topScale);
    acc.norm.push(0, 1, 0);
    acc.uv.push(x * topScale + 0.5, z * topScale + 0.5);
  }
  for (let i = 0; i < ring.length; i++) {
    acc.idx.push(topCenter, topCenter + 1 + i, topCenter + 1 + ((i + 1) % ring.length));
  }

  // Bottom soffit cap (-Y)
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

  return attachStyleAttribute(finalizeGeometry(acc), styles);
}

/**
 * Unit slanted-roof architectural wedge (`[-0.5, 0.5]^3`).
 * Full height (`y = +0.5`) along `+X`, sloping smoothly down to `y = -0.5 + frontHeight` along `-X`.
 * Side walls use affine height-proportional UVs (`v = y + 0.5`) so floor slabs and windows stay
 * dead horizontal right into the diagonal roofline, while the sloped top receives sunlit roof shading.
 */
export function createWedgeBuildingGeometry(styles: BuildingStyle[], frontHeight = 0.42) {
  const yF = -0.5 + frontHeight;
  const bBL: [number, number, number] = [-0.5, -0.5, -0.5];
  const bBR: [number, number, number] = [0.5, -0.5, -0.5];
  const bFR: [number, number, number] = [0.5, -0.5, 0.5];
  const bFL: [number, number, number] = [-0.5, -0.5, 0.5];

  const tBL: [number, number, number] = [-0.5, yF, -0.5];
  const tBR: [number, number, number] = [0.5, 0.5, -0.5];
  const tFR: [number, number, number] = [0.5, 0.5, 0.5];
  const tFL: [number, number, number] = [-0.5, yF, 0.5];

  const acc: MeshAccum = { pos: [], norm: [], uv: [], idx: [] };

  // Low front wall (-X)
  pushQuad(acc, bBL, bFL, tFL, tBL, [-1, 0, 0], 0, 0, 1, frontHeight);
  // Tall back wall (+X)
  pushQuad(acc, bFR, bBR, tBR, tFR, [1, 0, 0], 0, 0, 1, 1);
  // Trapezoidal +Z side wall (affine UVs keep floors strictly level)
  pushQuadUV(acc, bFL, bFR, tFR, tFL, [0, 0, 1], [0, 0], [1, 0], [1, 1], [0, frontHeight]);
  // Trapezoidal -Z side wall
  pushQuadUV(acc, bBR, bBL, tBL, tBR, [0, 0, -1], [0, 0], [1, 0], [1, frontHeight], [0, 1]);
  // Slanted roof (+Y / -X, normal.y > 0.5 -> vRoof = 1)
  pushQuad(acc, tFL, tFR, tBR, tBL, faceNormal(tFL, tFR, tBL), 0, 0, 1, 1);
  // Bottom cap (-Y)
  pushQuad(acc, bBL, bBR, bFR, bFL, [0, -1, 0], 0, 0, 1, 1);

  return attachStyleAttribute(finalizeGeometry(acc), styles);
}

/**
 * Unit architectural ribbed expo/stadium dome (`[-0.5, 0.5]^3`) compatible with `materials.facade`.
 * Uses faceted radial rings from base (`y = -0.5`, radius `0.5`) to crown (`y = +0.5`) with smooth
 * perimeter UVs so diagrid or curtain-glass styles wrap naturally across the stadium shell.
 */
export function createDomeGeometry(styles: BuildingStyle[], radialSegs = 16, rings = 5) {
  const acc: MeshAccum = { pos: [], norm: [], uv: [], idx: [] };

  for (let r = 0; r < rings; r++) {
    const t0 = r / rings;
    const t1 = (r + 1) / rings;
    const phi0 = t0 * (Math.PI * 0.48);
    const phi1 = t1 * (Math.PI * 0.48);
    const rad0 = 0.5 * Math.cos(phi0);
    const rad1 = 0.5 * Math.cos(phi1);
    const y0 = -0.5 + Math.sin(phi0);
    const y1 = -0.5 + Math.sin(phi1);

    for (let s = 0; s < radialSegs; s++) {
      const a0 = (s / radialSegs) * Math.PI * 2;
      const a1 = ((s + 1) / radialSegs) * Math.PI * 2;
      const p0: [number, number, number] = [rad0 * Math.sin(a0), y0, rad0 * Math.cos(a0)];
      const p1: [number, number, number] = [rad0 * Math.sin(a1), y0, rad0 * Math.cos(a1)];
      const p2: [number, number, number] = [rad1 * Math.sin(a1), y1, rad1 * Math.cos(a1)];
      const p3: [number, number, number] = [rad1 * Math.sin(a0), y1, rad1 * Math.cos(a0)];
      const n = faceNormal(p0, p1, p3);
      const u0 = (s / radialSegs) * Math.PI;
      const u1 = ((s + 1) / radialSegs) * Math.PI;
      pushQuad(acc, p0, p1, p2, p3, n, u0, t0, u1, t1);
    }
  }

  // Flat skylight crown cap (+Y)
  const topPhi = Math.PI * 0.48;
  const topRad = 0.5 * Math.cos(topPhi);
  const topY = -0.5 + Math.sin(topPhi);
  const topCenter = acc.pos.length / 3;
  acc.pos.push(0, topY, 0);
  acc.norm.push(0, 1, 0);
  acc.uv.push(0.5, 0.5);
  for (let s = 0; s < radialSegs; s++) {
    const a = (s / radialSegs) * Math.PI * 2;
    const x = topRad * Math.sin(a);
    const z = topRad * Math.cos(a);
    acc.pos.push(x, topY, z);
    acc.norm.push(0, 1, 0);
    acc.uv.push(x + 0.5, z + 0.5);
  }
  for (let s = 0; s < radialSegs; s++) {
    acc.idx.push(topCenter, topCenter + 1 + s, topCenter + 1 + ((s + 1) % radialSegs));
  }

  return attachStyleAttribute(finalizeGeometry(acc), styles);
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

  for (const sx of [-c, c]) {
    for (const sz of [-c, c]) {
      appendBox(acc, sx, 0, sz, colR, 0.5, colR);
    }
  }

  for (const sy of [-0.462, 0.462]) {
    appendBox(acc, 0, sy, c, 0.5, beamR, beamR);
    appendBox(acc, 0, sy, -c, 0.5, beamR, beamR);
    appendBox(acc, c, sy, 0, beamR, beamR, 0.5);
    appendBox(acc, -c, sy, 0, beamR, beamR, 0.5);
  }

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

  const bFL: [number, number, number] = [-bx, yBot, 0.5];
  const bFR: [number, number, number] = [bx, yBot, 0.5];
  const bBR: [number, number, number] = [bx, yBot, -0.5];
  const bBL: [number, number, number] = [-bx, yBot, -0.5];

  const tFL: [number, number, number] = [-tx, yHigh, 0.5];
  const tFR: [number, number, number] = [tx, yHigh, 0.5];
  const tBR: [number, number, number] = [tx, yLow, -0.5];
  const tBL: [number, number, number] = [-tx, yLow, -0.5];

  pushQuad(acc, bFL, bFR, tFR, tFL, faceNormal(bFL, bFR, tFL), 0, 0, 1, 1);
  pushQuad(acc, bBR, bBL, tBL, tBR, faceNormal(bBR, bBL, tBR), 0, 0, 1, 1);
  pushQuad(acc, bFR, bBR, tBR, tFR, faceNormal(bFR, bBR, tFR), 0, 0, 1, 1);
  pushQuad(acc, bBL, bFL, tFL, tBL, faceNormal(bBL, bFL, tBL), 0, 0, 1, 1);
  pushQuad(acc, tFL, tFR, tBR, tBL, faceNormal(tFL, tFR, tBL), 0, 0, 1, 1);
  pushQuad(acc, bBL, bBR, bFR, bFL, [0, -1, 0], 0, 0, 1, 1);

  return finalizeGeometry(acc);
}
