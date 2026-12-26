// Reusable Node-safe GPU-instanced organic foliage, understory, geology & coastal craft kit.
// Designed for C2 Kurogane Ridge, C7 Sakuragi Old Town, and future circuits:
// - Pure BufferGeometry archetype builders (zero DOM/canvas, Vitest/Node safe).
// - Per-instance color modulation + look-responsive world-space shader (`RENDER.nightGlow`).
// - Deterministic Low-graphics thinning while preserving hero/priority placements.
// - Full disposal via `CityBatches.customMeshes` (`userData.disposeMaterial = true`).
import * as THREE from 'three';
import { RENDER } from './renderConfig';
import { URR_SURFACE_GLSL_COMMON } from './surfaceShader';

export interface FoliageInstance {
  x: number;
  y: number;
  z: number;
  yaw: number;
  sx: number;
  sy: number;
  sz: number;
  /** Per-instance multiplicative tint around white (e.g. deep shadow, emerald, coastal blue-pine, sunlit warm). */
  color: number;
  pitch?: number;
  roll?: number;
  /** Priority instances are always kept even on Low graphics. */
  priority?: boolean;
}

// ---- Deterministic local geometry-building helpers (zero runtime allocations) ----

export function foliageHash(a: number, b: number, c: number): number {
  const s = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453;
  return s - Math.floor(s);
}
const gHash = foliageHash;

export class FoliageGeoBuilder {
  readonly pos: number[] = [];
  readonly norm: number[] = [];
  readonly col: number[] = [];
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly c = new THREE.Vector3();
  private readonly ab = new THREE.Vector3();
  private readonly ac = new THREE.Vector3();
  private readonly n = new THREE.Vector3();
  private readonly cA = new THREE.Color();
  private readonly cB = new THREE.Color();
  private readonly cC = new THREE.Color();

  tri(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    colA: number, colB = colA, colC = colA,
  ): void {
    this.a.set(ax, ay, az);
    this.b.set(bx, by, bz);
    this.c.set(cx, cy, cz);
    this.ab.subVectors(this.b, this.a);
    this.ac.subVectors(this.c, this.a);
    this.n.crossVectors(this.ab, this.ac);
    const len = this.n.length();
    if (len < 1e-6) return;
    this.n.divideScalar(len);
    this.cA.setHex(colA);
    this.cB.setHex(colB);
    this.cC.setHex(colC);
    this.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    this.norm.push(this.n.x, this.n.y, this.n.z, this.n.x, this.n.y, this.n.z, this.n.x, this.n.y, this.n.z);
    this.col.push(this.cA.r, this.cA.g, this.cA.b, this.cB.r, this.cB.g, this.cB.b, this.cC.r, this.cC.g, this.cC.b);
  }

  /** Double-sided triangle for slender blades/fronds/leaf sprays. */
  triDouble(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    colA: number, colB = colA, colC = colA,
  ): void {
    this.tri(ax, ay, az, bx, by, bz, cx, cy, cz, colA, colB, colC);
    this.tri(ax, ay, az, cx, cy, cz, bx, by, bz, colA, colC, colB);
  }

  /** Multi-segment tapered organic tube/trunk/culm along a polyline of `[x, y, z, radius]` rings. */
  tube(
    rings: readonly (readonly [number, number, number, number])[],
    sides: number,
    colBot: number,
    colTop: number,
    capTop = true,
  ): void {
    const c0 = new THREE.Color(colBot);
    const c1 = new THREE.Color(colTop);
    const ct = new THREE.Color();
    const ringPts: [number, number, number][][] = [];
    const ringHex: number[] = [];

    for (let r = 0; r < rings.length; r++) {
      const [cx, cy, cz, rad] = rings[r];
      const t = rings.length > 1 ? r / (rings.length - 1) : 0;
      ct.copy(c0).lerp(c1, t);
      ringHex.push(ct.getHex());
      const pts: [number, number, number][] = [];
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * Math.PI * 2 + r * 0.23;
        pts.push([cx + Math.cos(a) * rad, cy, cz + Math.sin(a) * rad]);
      }
      ringPts.push(pts);
    }

    for (let r = 0; r < rings.length - 1; r++) {
      const p0 = ringPts[r];
      const p1 = ringPts[r + 1];
      const h0 = ringHex[r];
      const h1 = ringHex[r + 1];
      for (let s = 0; s < sides; s++) {
        const sn = (s + 1) % sides;
        this.tri(
          p0[s][0], p0[s][1], p0[s][2],
          p1[s][0], p1[s][1], p1[s][2],
          p1[sn][0], p1[sn][1], p1[sn][2],
          h0, h1, h1,
        );
        this.tri(
          p0[s][0], p0[s][1], p0[s][2],
          p1[sn][0], p1[sn][1], p1[sn][2],
          p0[sn][0], p0[sn][1], p0[sn][2],
          h0, h1, h0,
        );
      }
    }
    if (capTop && rings.length > 0) {
      const last = rings[rings.length - 1];
      const pts = ringPts[ringPts.length - 1];
      const hTop = ringHex[ringHex.length - 1];
      for (let s = 0; s < sides; s++) {
        const sn = (s + 1) % sides;
        this.tri(
          last[0], last[1] + last[3] * 0.35, last[2],
          pts[sn][0], pts[sn][1], pts[sn][2],
          pts[s][0], pts[s][1], pts[s][2],
          hTop,
        );
      }
    }
  }

  /**
   * Sculpted organic faceted foliage cluster (drooping bough pad, cloud-pruned pine pad, or bloom umbel).
   * Uses a jittered multi-ring dome/polyhedron with underside shadow darkening and sunlit crown highlights.
   */
  foliagePad(
    cx: number, cy: number, cz: number,
    rx: number, ry: number, rz: number,
    colBot: number, colMid: number, colTop: number,
    seed: number,
    opts?: { sides?: number; droop?: number; flatBottom?: boolean; tiltX?: number; tiltZ?: number },
  ): void {
    const sides = opts?.sides ?? 7;
    const droop = opts?.droop ?? 0.25;
    const flatBottom = opts?.flatBottom ?? false;
    const tiltX = opts?.tiltX ?? 0;
    const tiltZ = opts?.tiltZ ?? 0;

    const pt = (lx: number, ly: number, lz: number): [number, number, number] => [
      cx + lx,
      cy + ly + lx * tiltX + lz * tiltZ,
      cz + lz,
    ];

    const botY = flatBottom ? -ry * 0.35 : -ry * 0.85;
    const bot = pt(0, botY, 0);
    const top = pt((gHash(seed, 1, 2) - 0.5) * rx * 0.22, ry, (gHash(seed, 3, 4) - 0.5) * rz * 0.22);

    const lowRing: [number, number, number][] = [];
    const hiRing: [number, number, number][] = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 + gHash(seed, i, 5) * 0.35;
      const jit = 0.78 + gHash(seed + i * 3, 7, 11) * 0.44;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      lowRing.push(pt(ca * rx * jit, -ry * (0.14 + droop * jit * 0.55), sa * rz * jit));
      const hiJit = 0.72 + gHash(seed + i * 5, 13, 17) * 0.36;
      hiRing.push(pt(ca * rx * 0.62 * hiJit, ry * (0.44 + (hiJit - 0.72) * 0.45), sa * rz * 0.62 * hiJit));
    }

    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      // Underside shadow facets
      this.tri(bot[0], bot[1], bot[2], lowRing[i][0], lowRing[i][1], lowRing[i][2], lowRing[j][0], lowRing[j][1], lowRing[j][2], colBot);
      // Mid skirt facets (rich layered needles)
      this.tri(lowRing[i][0], lowRing[i][1], lowRing[i][2], hiRing[i][0], hiRing[i][1], hiRing[i][2], hiRing[j][0], hiRing[j][1], hiRing[j][2], colBot, colMid, colMid);
      this.tri(lowRing[i][0], lowRing[i][1], lowRing[i][2], hiRing[j][0], hiRing[j][1], hiRing[j][2], lowRing[j][0], lowRing[j][1], lowRing[j][2], colBot, colMid, colBot);
      // Sunlit upper crown facets
      this.tri(hiRing[i][0], hiRing[i][1], hiRing[i][2], top[0], top[1], top[2], hiRing[j][0], hiRing[j][1], hiRing[j][2], colMid, colTop, colMid);
    }
  }

  /** Arching 3-segment curved botanical blade/frond (for ferns, pampas grass, bamboo leaf sprays). */
  archingFrond(
    x0: number, y0: number, z0: number,
    yaw: number, len: number, width: number, archH: number, droop: number,
    colBase: number, colTip: number,
  ): void {
    const dx = Math.sin(yaw);
    const dz = Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);

    const p0: [number, number, number] = [x0, y0, z0];
    const p1L: [number, number, number] = [x0 + dx * len * 0.36 - rx * width * 0.5, y0 + archH * 0.78, z0 + dz * len * 0.36 - rz * width * 0.5];
    const p1R: [number, number, number] = [x0 + dx * len * 0.36 + rx * width * 0.5, y0 + archH * 0.78, z0 + dz * len * 0.36 + rz * width * 0.5];
    const p2L: [number, number, number] = [x0 + dx * len * 0.72 - rx * width * 0.34, y0 + archH - droop * 0.35, z0 + dz * len * 0.72 - rz * width * 0.34];
    const p2R: [number, number, number] = [x0 + dx * len * 0.72 + rx * width * 0.34, y0 + archH - droop * 0.35, z0 + dz * len * 0.72 + rz * width * 0.34];
    const tip: [number, number, number] = [x0 + dx * len, y0 + archH - droop, z0 + dz * len];

    this.triDouble(p0[0], p0[1], p0[2], p1L[0], p1L[1], p1L[2], p1R[0], p1R[1], p1R[2], colBase, colBase, colBase);
    this.triDouble(p1L[0], p1L[1], p1L[2], p2L[0], p2L[1], p2L[2], p2R[0], p2R[1], p2R[2], colBase, colTip, colTip);
    this.triDouble(p1L[0], p1L[1], p1L[2], p2R[0], p2R[1], p2R[2], p1R[0], p1R[1], p1R[2], colBase, colTip, colBase);
    this.triDouble(p2L[0], p2L[1], p2L[2], tip[0], tip[1], tip[2], p2R[0], p2R[1], p2R[2], colTip, colTip, colTip);
  }

  /** Tapered oriented cylinder/strut from `p0` to `p1` (for pine limbs & concrete tetrapod legs). */
  limb(
    p0: readonly [number, number, number],
    p1: readonly [number, number, number],
    r0: number,
    r1: number,
    sides: number,
    col0: number,
    col1 = col0,
    capEnd = true,
  ): void {
    const dir = new THREE.Vector3(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
    const len = dir.length();
    if (len < 1e-5) return;
    dir.divideScalar(len);
    const up = Math.abs(dir.y) > 0.92 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const u = new THREE.Vector3().crossVectors(up, dir).normalize();
    const v = new THREE.Vector3().crossVectors(dir, u).normalize();

    const base: [number, number, number][] = [];
    const top: [number, number, number][] = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const nx = u.x * ca + v.x * sa;
      const ny = u.y * ca + v.y * sa;
      const nz = u.z * ca + v.z * sa;
      base.push([p0[0] + nx * r0, p0[1] + ny * r0, p0[2] + nz * r0]);
      top.push([p1[0] + nx * r1, p1[1] + ny * r1, p1[2] + nz * r1]);
    }
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      this.tri(base[i][0], base[i][1], base[i][2], top[i][0], top[i][1], top[i][2], top[j][0], top[j][1], top[j][2], col0, col1, col1);
      this.tri(base[i][0], base[i][1], base[i][2], top[j][0], top[j][1], top[j][2], base[j][0], base[j][1], base[j][2], col0, col1, col0);
    }
    if (capEnd) {
      const capPt: [number, number, number] = [p1[0] + dir.x * r1 * 0.45, p1[1] + dir.y * r1 * 0.45, p1[2] + dir.z * r1 * 0.45];
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        this.tri(capPt[0], capPt[1], capPt[2], top[j][0], top[j][1], top[j][2], top[i][0], top[i][1], top[i][2], col1);
      }
    }
  }

  /** Sculpted columnar basalt rock prism with fractured sides and mossy shoulder cap. */
  basaltColumn(
    cx: number, yBot: number, yTop: number, cz: number,
    rx: number, rz: number, sides: number, seed: number,
    colShadow: number, colFace: number, colCap: number,
  ): void {
    const leanX = (gHash(seed, 1, 9) - 0.5) * rx * 0.35;
    const leanZ = (gHash(seed, 2, 13) - 0.5) * rz * 0.35;
    const midY = yBot + (yTop - yBot) * 0.62;
    const r0: [number, number, number][] = [];
    const r1: [number, number, number][] = [];
    const r2: [number, number, number][] = [];

    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 + gHash(seed, i, 3) * 0.22;
      const jit = 0.78 + gHash(seed + i * 7, 5, 11) * 0.42;
      const ca = Math.cos(a) * jit;
      const sa = Math.sin(a) * jit;
      r0.push([cx + ca * rx * 1.18, yBot, cz + sa * rz * 1.18]);
      r1.push([cx + leanX * 0.5 + ca * rx * 0.94, midY + (gHash(seed, i, 19) - 0.5) * 0.45, cz + leanZ * 0.5 + sa * rz * 0.94]);
      r2.push([cx + leanX + ca * rx * 0.62, yTop - gHash(seed, i, 23) * 0.45, cz + leanZ + sa * rz * 0.62]);
    }
    const peak: [number, number, number] = [cx + leanX, yTop + 0.32, cz + leanZ];
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      const sideCol = i % 2 === 0 ? colFace : colShadow;
      this.tri(r0[i][0], r0[i][1], r0[i][2], r1[i][0], r1[i][1], r1[i][2], r1[j][0], r1[j][1], r1[j][2], colShadow, sideCol, sideCol);
      this.tri(r0[i][0], r0[i][1], r0[i][2], r1[j][0], r1[j][1], r1[j][2], r0[j][0], r0[j][1], r0[j][2], colShadow, sideCol, colShadow);
      this.tri(r1[i][0], r1[i][1], r1[i][2], r2[i][0], r2[i][1], r2[i][2], r2[j][0], r2[j][1], r2[j][2], sideCol, colFace, colFace);
      this.tri(r1[i][0], r1[i][1], r1[i][2], r2[j][0], r2[j][1], r2[j][2], r1[j][0], r1[j][1], r1[j][2], sideCol, colFace, sideCol);
      this.tri(r2[i][0], r2[i][1], r2[i][2], peak[0], peak[1], peak[2], r2[j][0], r2[j][1], r2[j][2], colCap, colCap, colCap);
    }
  }

  finish(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.norm, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }
}
const GeoBuilder = FoliageGeoBuilder;

// ---- Reusable Hero Archetype Geometry Builders ----

/**
 * Multi-tier asymmetric Japanese coastal cedar (`sugi`, ~15 m tall unit).
 * Long textured dark-reddish bark trunk anchored to `y = -2.2 m` (never floats on steep slopes!)
 * topped with overhanging multi-lobed organic bough clusters & a wispy ragged crown spire.
 */
export function createCoastalCedarGeometry(): THREE.BufferGeometry {
  const g = new GeoBuilder();
  const barkBot = 0x3b271c;
  const barkTop = 0x523929;
  const boughDark = 0x152e20;
  const boughMid = 0x244c33;
  const boughTip = 0x3d6d3f;

  // Slightly curving tapered sugi trunk with flared root skirt
  g.tube([
    [0, -2.2, 0, 0.56],
    [0.02, 0.2, -0.02, 0.42],
    [0.09, 3.8, 0.04, 0.30],
    [0.04, 8.2, -0.05, 0.21],
    [-0.04, 12.2, 0.02, 0.12],
    [0, 14.8, 0, 0.04],
  ], 6, barkBot, barkTop, true);

  // 5 asymmetric whorls of clustered overhanging bough pads (3-4 pads per whorl)
  const tiers: readonly { y: number; rad: number; padR: number; padH: number; count: number; phase: number }[] = [
    { y: 4.8, rad: 1.55, padR: 2.05, padH: 1.05, count: 4, phase: 0.2 },
    { y: 7.0, rad: 1.45, padR: 1.90, padH: 1.05, count: 4, phase: 1.05 },
    { y: 9.2, rad: 1.20, padR: 1.65, padH: 1.00, count: 3, phase: 0.55 },
    { y: 11.3, rad: 0.90, padR: 1.38, padH: 0.95, count: 3, phase: 1.65 },
    { y: 13.1, rad: 0.52, padR: 1.05, padH: 0.90, count: 3, phase: 0.85 },
  ];
  for (let t = 0; t < tiers.length; t++) {
    const tr = tiers[t];
    for (let k = 0; k < tr.count; k++) {
      const seed = t * 31 + k * 17 + 5;
      const a = tr.phase + (k / tr.count) * Math.PI * 2 + (gHash(seed, 1, 2) - 0.5) * 0.42;
      const dist = tr.rad * (0.78 + gHash(seed, 3, 4) * 0.44);
      const px = Math.cos(a) * dist;
      const pz = Math.sin(a) * dist;
      const py = tr.y + (gHash(seed, 5, 6) - 0.5) * 0.65;
      const sx = tr.padR * (0.85 + gHash(seed, 7, 8) * 0.34);
      const sz = tr.padR * (0.82 + gHash(seed, 9, 10) * 0.32);
      g.foliagePad(px, py, pz, sx, tr.padH, sz, boughDark, boughMid, boughTip, seed, {
        sides: 6,
        droop: 0.42,
        tiltX: -Math.cos(a) * 0.16,
        tiltZ: -Math.sin(a) * 0.16,
      });
    }
  }
  // Ragged cedar leader spire crown
  g.foliagePad(0.08, 14.6, -0.05, 0.92, 1.55, 0.88, boughDark, boughMid, boughTip, 99, { sides: 6, droop: 0.25 });
  return g.finish();
}

/**
 * Gnarled wind-sculpted Japanese coastal black pine (`kuromatsu`, ~8.5 m tall unit).
 * Asymmetric leaning trunk with spreading limbs and layered cloud-pruned flat-bottom needle pads.
 */
export function createWindsweptPineGeometry(): THREE.BufferGeometry {
  const g = new GeoBuilder();
  const barkBot = 0x3b312a;
  const barkTop = 0x57483d;
  const padDark = 0x163125;
  const padMid = 0x25503a;
  const padTop = 0x42724d;

  // Leaning gnarled coastal trunk
  g.tube([
    [0, -2.0, 0, 0.44],
    [0.08, 0.4, 0.05, 0.34],
    [0.42, 2.3, 0.18, 0.25],
    [0.82, 4.4, -0.10, 0.18],
    [0.64, 6.2, -0.22, 0.12],
  ], 6, barkBot, barkTop, true);

  // Spreading crooked limbs
  g.limb([0.42, 2.4, 0.16], [-1.45, 3.8, 0.95], 0.19, 0.09, 5, barkBot, barkTop);
  g.limb([0.65, 3.5, 0.04], [2.15, 4.7, -0.75], 0.17, 0.08, 5, barkBot, barkTop);
  g.limb([0.78, 4.5, -0.12], [-0.45, 5.8, -1.65], 0.14, 0.07, 5, barkBot, barkTop);
  g.limb([0.66, 5.7, -0.20], [1.45, 6.9, 0.85], 0.12, 0.06, 5, barkBot, barkTop);

  // Layered cloud-pruned coastal pine needle pads
  g.foliagePad(-1.65, 4.15, 1.05, 2.25, 0.88, 1.85, padDark, padMid, padTop, 11, { sides: 7, flatBottom: true, droop: 0.15 });
  g.foliagePad(2.30, 5.05, -0.82, 2.40, 0.92, 1.95, padDark, padMid, padTop, 23, { sides: 7, flatBottom: true, droop: 0.15 });
  g.foliagePad(-0.55, 6.15, -1.78, 1.95, 0.85, 1.75, padDark, padMid, padTop, 37, { sides: 7, flatBottom: true, droop: 0.14 });
  g.foliagePad(1.55, 7.15, 0.92, 1.80, 0.80, 1.65, padDark, padMid, padTop, 53, { sides: 6, flatBottom: true, droop: 0.12 });
  g.foliagePad(0.35, 7.75, -0.18, 2.10, 0.98, 1.90, padDark, padMid, padTop, 71, { sides: 7, flatBottom: true, droop: 0.15 });
  return g.finish();
}

/**
 * Lush mountain understory cluster: arching fern fronds + leafy shrub mounds dotted with
 * wild Japanese blue/periwinkle/violet mountain hydrangeas (`ajisai`).
 */
export function createFernHydrangeaClusterGeometry(): THREE.BufferGeometry {
  const g = new GeoBuilder();
  const fernBase = 0x224a2a;
  const fernTip = 0x4d7e3f;
  const shrubDark = 0x1b3c24;
  const shrubMid = 0x2d5b35;
  const shrubTop = 0x427242;
  const bloomColors = [0x6b92de, 0x8979d8, 0x5ba3d4, 0x9c88e0, 0x769ee6] as const;

  // Low mossy earth cushion anchored below slope so nothing floats
  g.foliagePad(0, 0.05, 0, 1.65, 0.55, 1.55, 0x28241d, 0x2f432c, 0x3b5835, 3, { sides: 6, flatBottom: false, droop: 0.5 });

  // 9 arching fern fronds fanning outward at two heights
  for (let i = 0; i < 9; i++) {
    const yaw = (i / 9) * Math.PI * 2 + gHash(i, 7, 13) * 0.35;
    const len = 1.35 + gHash(i, 11, 17) * 0.65;
    const archH = 0.65 + (i % 2) * 0.35;
    g.archingFrond(0, 0.18, 0, yaw, len, 0.42, archH, 0.52, fernBase, fernTip);
  }

  // 3 leafy hydrangea shrub cushions with clustered blossom globes
  const shrubs: readonly [number, number, number, number, number][] = [
    [-0.65, 0.55, 0.42, 0.95, 0.62],
    [0.72, 0.52, 0.35, 0.88, 0.58],
    [0.05, 0.68, -0.62, 1.05, 0.68],
  ];
  for (let s = 0; s < shrubs.length; s++) {
    const [sx, sy, sz, sr, sh] = shrubs[s];
    g.foliagePad(sx, sy, sz, sr, sh, sr * 0.92, shrubDark, shrubMid, shrubTop, 40 + s * 13, { sides: 6, droop: 0.28 });
    // 3 faceted hydrangea blossom umbels perched on each shrub cushion
    for (let b = 0; b < 3; b++) {
      const ba = s * 2.1 + b * 2.09;
      const bx = sx + Math.cos(ba) * sr * 0.48;
      const bz = sz + Math.sin(ba) * sr * 0.48;
      const by = sy + sh * 0.65 + (b === 0 ? 0.18 : 0.04);
      const bHex = bloomColors[(s * 3 + b) % bloomColors.length];
      g.foliagePad(bx, by, bz, 0.28, 0.24, 0.28, 0x3b4d78, bHex, 0xb8ccfa, 80 + s * 9 + b, { sides: 5, droop: 0.1 });
    }
  }
  return g.finish();
}

/**
 * Slender Japanese bamboo grove clump (`takebayashi`, ~9.5 m tall unit):
 * 8 gently fanning pale-jade segmented culms topped with airy emerald feathery leaf sprays.
 */
export function createBambooGroveGeometry(): THREE.BufferGeometry {
  const g = new GeoBuilder();
  const culmBot = 0x4b6832;
  const culmTop = 0x76944a;
  const leafDark = 0x2c562a;
  const leafTip = 0x578942;

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + gHash(i, 3, 7) * 0.4;
    const baseR = 0.25 + gHash(i, 5, 11) * 0.95;
    const bx = Math.cos(a) * baseR;
    const bz = Math.sin(a) * baseR;
    const lean = 0.45 + gHash(i, 13, 19) * 0.75;
    const h = 7.4 + gHash(i, 23, 29) * 2.4;
    const r = 0.075 + (i % 3) * 0.014;

    const tx = bx + Math.cos(a) * lean;
    const tz = bz + Math.sin(a) * lean;
    g.tube([
      [bx, -1.6, bz, r * 1.15],
      [bx + Math.cos(a) * lean * 0.15, h * 0.28, bz + Math.sin(a) * lean * 0.15, r],
      [bx + Math.cos(a) * lean * 0.52, h * 0.65, bz + Math.sin(a) * lean * 0.52, r * 0.82],
      [tx, h, tz, r * 0.45],
    ], 5, culmBot, culmTop, true);

    // 2 arching feathery bamboo leaf sprays per culm in the upper canopy
    for (let lf = 0; lf < 2; lf++) {
      const ly = h * (0.58 + lf * 0.30);
      const frac = ly / h;
      const lx = bx + Math.cos(a) * lean * frac;
      const lz = bz + Math.sin(a) * lean * frac;
      const lyaw = a + (lf === 0 ? 0.85 : -0.75);
      g.archingFrond(lx, ly, lz, lyaw, 1.85, 0.72, 0.45, 0.62, leafDark, leafTip);
      g.archingFrond(lx, ly + 0.15, lz, lyaw + 1.8, 1.55, 0.62, 0.35, 0.52, leafDark, leafTip);
    }
  }
  return g.finish();
}

/**
 * Coastal pampas grass (`susuki`) & mossy cliff scrub tuft (~2.6 m tall):
 * arching silver-olive grass blades and tall feathery sunlit champagne/silver plumes.
 */
export function createPampasScrubGeometry(): THREE.BufferGeometry {
  const g = new GeoBuilder();
  const scrubDark = 0x26442a;
  const scrubMid = 0x3b5f35;
  const bladeBot = 0x4f6438;
  const bladeTop = 0x8b8a5a;
  const plumeBase = 0xc5baa0;
  const plumeTip = 0xe8e2ce;

  // Low scrub/moss cushion
  g.foliagePad(0, 0.12, 0, 1.15, 0.52, 1.10, 0x252d21, scrubDark, scrubMid, 19, { sides: 6, droop: 0.4 });

  // 10 arching pampas grass blades
  for (let i = 0; i < 10; i++) {
    const yaw = (i / 10) * Math.PI * 2 + gHash(i, 2, 9) * 0.32;
    const len = 1.4 + gHash(i, 4, 11) * 0.65;
    g.archingFrond(0, 0.18, 0, yaw, len, 0.18, 1.05 + (i % 3) * 0.22, 0.72, bladeBot, bladeTop);
  }
  // 6 tall feathery silver-cream susuki plumes
  for (let p = 0; p < 6; p++) {
    const yaw = (p / 6) * Math.PI * 2 + 0.3;
    const lean = 0.42 + gHash(p, 7, 15) * 0.45;
    const topY = 1.95 + gHash(p, 11, 21) * 0.72;
    const px = Math.cos(yaw) * lean;
    const pz = Math.sin(yaw) * lean;
    g.limb([Math.cos(yaw) * 0.12, 0.1, Math.sin(yaw) * 0.12], [px, topY, pz], 0.04, 0.025, 4, bladeBot, bladeTop, false);
    g.archingFrond(px, topY - 0.1, pz, yaw, 0.78, 0.26, 0.34, 0.22, plumeBase, plumeTip);
  }
  return g.finish();
}

/**
 * Sculpted stepped volcanic basalt rock outcrop (~4.5 m tall × 5.6 m wide) with fractured
 * hexagonal/pentagonal columns and mossy top ledges, deeply skirted (`y = -2.4 m`) for steep slopes.
 */
export function createBasaltOutcropGeometry(): THREE.BufferGeometry {
  const g = new GeoBuilder();
  const rockShadow = 0x283442;
  const rockMid = 0x415062;
  const rockLight = 0x5c6d7e;
  const mossCap = 0x3b563e;

  g.basaltColumn(0, -2.4, 4.2, 0, 1.85, 1.65, 6, 11, rockShadow, rockMid, mossCap);
  g.basaltColumn(-1.55, -2.4, 3.0, 0.85, 1.45, 1.35, 5, 23, rockShadow, rockLight, rockLight);
  g.basaltColumn(1.65, -2.4, 2.5, -0.75, 1.55, 1.25, 6, 37, rockShadow, rockMid, mossCap);
  g.basaltColumn(0.45, -2.4, 1.85, 1.55, 1.35, 1.20, 5, 53, rockShadow, rockLight, mossCap);
  g.basaltColumn(-0.85, -2.4, 2.25, -1.45, 1.25, 1.35, 5, 71, rockShadow, rockMid, rockLight);
  return g.finish();
}

/**
 * Authentic Japanese concrete coastal seawall tetrapod (`shōha block`, ~2.8 m span):
 * four sturdy tapered legs radiating at tetrahedral 109.5° angles with weathered concrete tones.
 */
export function createTetrapodGeometry(): THREE.BufferGeometry {
  const g = new GeoBuilder();
  const wetBase = 0x626b74;
  const concMid = 0x9199a1;
  const concTip = 0xaab2ba;

  // Regular tetrahedron unit leg vectors (centered at y = 0.45 so resting tripod sits neatly on ground/waterline)
  const legs: readonly (readonly [number, number, number])[] = [
    [0, 1.0, 0],
    [0.9428, -0.3333, 0],
    [-0.4714, -0.3333, 0.8165],
    [-0.4714, -0.3333, -0.8165],
  ];
  const center: [number, number, number] = [0, 0.45, 0];
  const legLen = 1.42;

  for (let i = 0; i < legs.length; i++) {
    const [dx, dy, dz] = legs[i];
    const tip: [number, number, number] = [
      center[0] + dx * legLen,
      center[1] + dy * legLen,
      center[2] + dz * legLen,
    ];
    const c0 = i === 0 ? concMid : wetBase;
    const c1 = i === 0 ? concTip : concMid;
    g.limb(center, tip, 0.48, 0.29, 6, c0, c1, true);
  }
  return g.finish();
}

// ---- Shared Material & InstancedMesh Emitter ----

export interface FoliageMaterialOptions {
  /** Roughness (default 0.88 for organic leaves/bark, 0.92 for rock/concrete). */
  roughness?: number;
  metalness?: number;
  /** Render double-sided (true for fronds/grass/bamboo leaves). */
  doubleSide?: boolean;
  /** Subtle world-space dappled variation strength (0..0.3, default 0.14). */
  dapple?: number;
  /** Night moonlight indirect fill tint (defaults to cool coastal moonlight). */
  nightFillRgb?: readonly [number, number, number];
  /** Unique shader cache tag. */
  cacheTag: string;
}

export function createInstancedFoliageMaterial(
  low: boolean,
  opts: FoliageMaterialOptions,
): { material: THREE.MeshStandardMaterial; syncUniforms: () => void } {
  const uniforms = { uNightGlow: { value: RENDER.nightGlow } };
  const dapple = opts.dapple ?? 0.14;
  const [nr, ng, nb] = opts.nightFillRgb ?? [0.11, 0.18, 0.24];

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: opts.roughness ?? 0.88,
    metalness: opts.metalness ?? 0.02,
    side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
  mat.customProgramCacheKey = () => `urr-inst-foliage-v1-${opts.cacheTag}-${low ? 'l' : 'h'}`;
  mat.onBeforeCompile = shader => {
    shader.uniforms.uNightGlow = uniforms.uNightGlow;
    shader.vertexShader =
      'varying vec3 vFoliageWorldPos;\nvarying vec3 vFoliageWorldNorm;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 urrInstPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          urrInstPos = instanceMatrix * urrInstPos;
          vFoliageWorldNorm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
        #else
          vFoliageWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
        #endif
        vFoliageWorldPos = (modelMatrix * urrInstPos).xyz;`,
      );
    shader.fragmentShader =
      'uniform float uNightGlow;\nvarying vec3 vFoliageWorldPos;\nvarying vec3 vFoliageWorldNorm;\n' +
      shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + URR_SURFACE_GLSL_COMMON)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          {
            float d = ${low ? 'urrNoise3(vFoliageWorldPos * 0.24)' : 'urrFbm2(vFoliageWorldPos * 0.28)'};
            diffuseColor.rgb *= (1.0 + (d - 0.5) * ${(dapple * 2).toFixed(3)});
          }`,
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          {
            float ng = clamp(uNightGlow, 0.0, 1.0);
            if (ng > 0.001) {
              vec3 wn = normalize(vFoliageWorldNorm);
              float skyUp = clamp(wn.y * 0.5 + 0.5, 0.0, 1.0);
              float rim = clamp(dot(wn, normalize(vec3(0.32, 0.62, 0.72))) * 0.5 + 0.5, 0.0, 1.0);
              vec3 fill = vec3(${nr.toFixed(3)}, ${ng.toFixed(3)}, ${nb.toFixed(3)}) * (0.45 + 0.85 * skyUp) * (0.55 + 0.65 * rim);
              reflectedLight.indirectDiffuse += diffuseColor.rgb * fill * ng;
            }
          }`,
        );
  };

  return {
    material: mat,
    syncUniforms: () => {
      uniforms.uNightGlow.value = RENDER.nightGlow;
    },
  };
}

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

/**
 * Emits a properly configured, disposable `THREE.InstancedMesh` ready for `CityBatches.customMeshes`.
 * Deterministically thins non-priority instances on Low graphics according to `lowKeepRatio`.
 */
export function buildInstancedFoliageMesh(opts: {
  name: string;
  geometry: THREE.BufferGeometry;
  instances: readonly FoliageInstance[];
  low: boolean;
  /** Fraction of non-priority instances retained on Low graphics (default 0.40). */
  lowKeepRatio?: number;
  materialOptions: FoliageMaterialOptions;
}): THREE.InstancedMesh | null {
  const { name, geometry, instances, low, materialOptions } = opts;
  const keepRatio = opts.lowKeepRatio ?? 0.4;

  const filtered = low
    ? instances.filter((inst, idx) => inst.priority || gHash(idx * 13.7, inst.x * 0.3, inst.z * 0.3) < keepRatio)
    : instances;

  if (filtered.length === 0) {
    geometry.dispose();
    return null;
  }

  const { material, syncUniforms } = createInstancedFoliageMaterial(low, materialOptions);
  const mesh = new THREE.InstancedMesh(geometry, material, filtered.length);
  mesh.name = name;
  mesh.userData.disposeMaterial = true;
  mesh.castShadow = !low;
  mesh.receiveShadow = true;

  for (let i = 0; i < filtered.length; i++) {
    const it = filtered[i];
    _pos.set(it.x, it.y, it.z);
    _euler.set(it.pitch ?? 0, it.yaw, it.roll ?? 0, 'YXZ');
    _quat.setFromEuler(_euler);
    _scale.set(it.sx, it.sy, it.sz);
    _mat4.compose(_pos, _quat, _scale);
    mesh.setMatrixAt(i, _mat4);
    _color.setHex(it.color);
    mesh.setColorAt(i, _color);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
  mesh.onBeforeRender = syncUniforms;
  return mesh;
}

export {
  createGardenShrubClusterGeometry,
  createJapaneseMapleGeometry,
  createSakuraArchTreeGeometry,
  createSakuraTreeGeometry,
  createWeepingWillowGeometry,
} from './instancedTownFoliage';
