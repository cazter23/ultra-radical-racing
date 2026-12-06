// Neon city dressing around a route: street-front buildings, a taller back row, a distant skyline,
// street lamps, sign gantries over straights and pavement beyond the walls. Visual only: no
// colliders, nothing the fixed step reads. Browser-only (canvas textures, Three.js scene).
//
// Placement is seeded from RENDER.citySeed (never Math.random), so every load looks the same.
// Everything shares a handful of materials and draws as six instanced/merged meshes.
import * as THREE from 'three';
import { RENDER } from './renderConfig';
import { TRACK } from '../track/trackConfig';
import { glow } from '../track/trackMesh';
import type { Track } from '../track/Track';
import type { BarrierRun } from '../track/route';

const NEON = [0x00e5ff, 0xff2bd6, 0x8a5cff, 0xffd400, 0xff4f7a];
const LAMP_WARM = 0xffd6a0;
const LAMP_COOL = 0xbfe4ff;
const WIN_CELLS = 16; // window texture is WIN_CELLS × WIN_CELLS windows
const WIN_CELL_M = [2.4, 3.3] as const; // metres per window cell (width, floor height)

/** Small seeded PRNG (mulberry32): same seed, same city. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- occupancy grid: what's road, what's a building ------------------------------------------

const CELL = 1.5; // m
const STEP = 0.6; // m between test points; under half a cell so no cell is skipped
const ROAD = 1; // road and wall collider bands, out to the walls' outer faces
const CLEAR = 2; // a margin beyond the outer faces that buildings keep clear of
const TAKEN = 4; // a building, pole or pillar (marked one cell wider so neighbours never touch)

class Occupancy {
  readonly bits: Uint8Array;
  readonly w: number;
  readonly h: number;
  constructor(readonly x0: number, readonly z0: number, x1: number, z1: number) {
    this.w = Math.ceil((x1 - x0) / CELL);
    this.h = Math.ceil((z1 - z0) / CELL);
    this.bits = new Uint8Array(this.w * this.h);
  }
  private cell(x: number, z: number) {
    const i = Math.floor((x - this.x0) / CELL);
    const j = Math.floor((z - this.z0) / CELL);
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i;
  }
  has(x: number, z: number, mask: number) {
    const c = this.cell(x, z);
    return c >= 0 && (this.bits[c] & mask) !== 0;
  }
  mark(x: number, z: number, bit: number, dilate = false) {
    if (!dilate) {
      const c = this.cell(x, z);
      if (c >= 0) this.bits[c] |= bit;
      return;
    }
    for (let dz = -CELL; dz <= CELL; dz += CELL) for (let dx = -CELL; dx <= CELL; dx += CELL) this.mark(x + dx, z + dz, bit);
  }
}

/** Calls `fn` on points covering a rectangle (centre, unit along-axis a, half extents). Stops on false. */
function rectPoints(cx: number, cz: number, ax: number, az: number, hw: number, hd: number, fn: (x: number, z: number) => boolean | void) {
  const nu = Math.max(1, Math.ceil((2 * hw) / STEP));
  const nv = Math.max(1, Math.ceil((2 * hd) / STEP));
  // across axis b = (-az, ax)
  for (let iu = 0; iu <= nu; iu++) {
    const u = -hw + (2 * hw * iu) / nu;
    for (let iv = 0; iv <= nv; iv++) {
      const v = -hd + (2 * hd * iv) / nv;
      if (fn(cx + ax * u - az * v, cz + az * u + ax * v) === false) return false;
    }
  }
  return true;
}

// ---- instance buffers ---------------------------------------------------------------------------

interface Box { x: number; y: number; z: number; yaw: number; sx: number; sy: number; sz: number; color?: THREE.Color }

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, boxes: Box[]) {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, boxes.length));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  boxes.forEach((b, i) => {
    q.setFromAxisAngle(up, b.yaw);
    mesh.setMatrixAt(i, m.compose(p.set(b.x, b.y, b.z), q, s.set(b.sx, b.sy, b.sz)));
    if (b.color) mesh.setColorAt(i, b.color);
  });
  mesh.count = boxes.length;
  mesh.computeBoundingSphere();
  return mesh;
}

// ---- shared materials (built once, kept across rebuilds) ---------------------------------------

let materials: ReturnType<typeof createMaterials> | null = null;

function windowTexture() {
  const px = 32;
  const c = document.createElement('canvas');
  c.width = c.height = WIN_CELLS * px;
  const g = c.getContext('2d')!;
  const rnd = seeded(7);
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  const lit = ['#ffcf8a', '#ffcf8a', '#ffe2b8', '#e6eeff', '#8fd8ff', '#ff9ad8'];
  for (let row = 0; row < WIN_CELLS; row++) {
    const occupancy = 0.06 + rnd() * rnd() * 0.6; // some floors busy, most quiet
    for (let col = 0; col < WIN_CELLS; col++) {
      const x = col * px;
      const y = row * px;
      if (rnd() < occupancy) {
        const k = 0.45 + rnd() * 0.55;
        const base = new THREE.Color(lit[Math.floor(rnd() * lit.length)]).multiplyScalar(k);
        g.fillStyle = `#${base.getHexString()}`;
      } else {
        const v = 16 + Math.floor(rnd() * 14); // dark glass, a touch lighter than the wall
        g.fillStyle = `rgb(${v},${v + 4},${v + 22})`;
      }
      g.fillRect(x + 6, y + 6, px - 12, px - 11);
      if (rnd() < 0.25) {
        // half-drawn blind
        g.fillStyle = 'rgba(0,0,0,0.75)';
        g.fillRect(x + 6, y + 6, px - 12, (px - 11) * (0.3 + rnd() * 0.4));
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function radialTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function pavementTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128; // 4 m
  const g = c.getContext('2d')!;
  const rnd = seeded(11);
  g.fillStyle = '#15121d';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    const v = 16 + rnd() * 14;
    g.fillStyle = `rgb(${v},${v - 3},${v + 6})`;
    g.fillRect(rnd() * 128, rnd() * 128, 1.5, 1.5);
  }
  g.strokeStyle = '#08070c';
  g.lineWidth = 2;
  g.strokeRect(1, 1, 126, 126);
  g.beginPath();
  g.moveTo(64, 0);
  g.lineTo(64, 128);
  g.moveTo(0, 64);
  g.lineTo(128, 64);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function createMaterials() {
  const facadeUniforms = {
    uWindow: { value: RENDER.windowBrightness },
    uFacade: { value: new THREE.Color(0x1c1828) },
    uStreet: { value: new THREE.Color(0x3a1838) },
    uCell: { value: new THREE.Vector2(WIN_CELL_M[0], WIN_CELL_M[1]) },
  };
  // Facades: dark base, emissive window grid scaled per face to the instance's size (so every
  // building gets same-sized windows), a per-instance offset into the window texture, and a
  // faint glow at street level that fades with height.
  const facade = new THREE.MeshBasicMaterial({ map: windowTexture() });
  facade.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, facadeUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uCell;\nvarying float vCityY;')
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        #ifdef USE_INSTANCING
        {
          vec3 cs = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          float sideFace = step(0.5, abs(normal.x));
          float endFace = step(0.5, abs(normal.z));
          vec2 face = sideFace * cs.zy + endFace * cs.xy;
          float h1 = fract(sin(float(gl_InstanceID) * 12.9898 + 78.233) * 43758.5453);
          float h2 = fract(h1 * 57.31 + 0.37);
          vec2 offs = floor(vec2(h1, h2) * ${WIN_CELLS}.0) / ${WIN_CELLS}.0;
          vMapUv = (sideFace + endFace) > 0.5 ? uv * face / (uCell * ${WIN_CELLS}.0) + offs : vec2(0.5 / 512.0);
          vCityY = (modelMatrix * instanceMatrix * vec4(position, 1.0)).y;
        }
        #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uWindow;\nuniform vec3 uFacade;\nuniform vec3 uStreet;\nvarying float vCityY;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 cityTint = vec3(1.0);
        #ifdef USE_COLOR
          cityTint = vColor.rgb;
        #endif
        diffuseColor.rgb = uFacade * cityTint + diffuseColor.rgb * uWindow + uStreet * exp(-max(vCityY, 0.0) / 5.0);`,
      );
  };

  // Light pools: additive, so fog has to darken them rather than blend them towards the fog colour.
  const pool = new THREE.MeshBasicMaterial({
    map: radialTexture(),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  pool.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <fog_fragment>',
      `#ifdef USE_FOG
        #ifdef FOG_EXP2
          float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
        #else
          float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
        #endif
        gl_FragColor.rgb *= 1.0 - fogFactor;
      #endif`,
    );
  };

  return {
    facadeUniforms,
    facade,
    dark: new THREE.MeshStandardMaterial({ color: 0x1b1726, metalness: 0.6, roughness: 0.45 }),
    glow: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    pool,
    pavement: new THREE.MeshBasicMaterial({ map: pavementTexture(), color: new THREE.Color(1.15, 1.15, 1.15) }),
  };
}

// ---- route helpers ------------------------------------------------------------------------------

/** Distance along the route of sample i. */
const sampleS = (track: Track, i: number) => (track.sampleS ? track.sampleS[i] : i * track.ds);

/** Nearest sample at or after distance s. */
function indexAtS(track: Track, s: number) {
  const w = track.wrapS(s);
  if (!track.sampleS) return Math.round(w / track.ds) % track.n;
  let lo = 0;
  let hi = track.n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track.sampleS[mid] < w) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

const runOf = (track: Track, side: 1 | -1) => track.barriers.find(r => r.side === side)!;
const outerOf = (p: BarrierRun['points'][number]) => Math.abs(p.offset) + p.thickness;

/** Smallest gap from (x, z) to any section's wall outer face (negative = inside a road band). */
function roadClearance(track: Track, x: number, z: number) {
  const left = runOf(track, -1).points;
  const right = runOf(track, 1).points;
  let best = Infinity;
  for (let k = 0; k < track.n; k++) {
    const dx = x - track.px[k];
    const dz = z - track.pz[k];
    const lat = -dx * track.tz[k] + dz * track.tx[k];
    const d = Math.hypot(dx, dz) - outerOf(lat >= 0 ? right[k] : left[k]);
    if (d < best) best = d;
  }
  return best;
}

/** Street-front setback for the road half-width on this side: tight streets get close buildings. */
const setbackAt = (p: BarrierRun['points'][number]) =>
  RENDER.citySetback + RENDER.citySetbackPerWidth * Math.max(0, Math.abs(p.offset) - 0.4 - 7);

// ---- the build ------------------------------------------------------------------------------------

interface Ctx {
  track: Track;
  rnd: () => number;
  grid: Occupancy;
  buildings: Box[];
  dark: Box[];
  glow: Box[];
  pools: Box[];
}

const neon = (rnd: () => number, k = 1) => glow(NEON[Math.floor(rnd() * NEON.length)], RENDER.neonBrightness * k * (0.85 + rnd() * 0.3));

function rasterRoad(ctx: Ctx, clear: number) {
  const { track, grid } = ctx;
  for (const run of track.barriers) {
    for (let i = 0; i < track.n; i++) {
      const j = (i + 1) % track.n;
      const a = run.points[i];
      const b = run.points[j];
      const steps = Math.max(1, Math.ceil(Math.hypot(track.px[j] - track.px[i], track.pz[j] - track.pz[i]) / STEP));
      for (let k = 0; k < steps; k++) {
        const f = k / steps;
        const cx = track.px[i] + (track.px[j] - track.px[i]) * f;
        const cz = track.pz[i] + (track.pz[j] - track.pz[i]) * f;
        let nx = a.nx + (b.nx - a.nx) * f;
        let nz = a.nz + (b.nz - a.nz) * f;
        const len = Math.hypot(nx, nz);
        nx /= len;
        nz /= len;
        const out = outerOf(a) + (outerOf(b) - outerOf(a)) * f;
        for (let l = 0; l <= out + clear + STEP; l += STEP) {
          grid.mark(cx + nx * Math.min(l, out + clear), cz + nz * Math.min(l, out + clear), l <= out ? ROAD : CLEAR);
        }
      }
    }
  }
}

/** Places one building if its footprint is clear; returns false otherwise. `nx, nz` points away from the road. */
function tryBuilding(ctx: Ctx, fx: number, fz: number, tx: number, tz: number, nx: number, nz: number, w: number, d: number, h: number, row: number) {
  const { grid } = ctx;
  const cx = fx + nx * (d / 2);
  const cz = fz + nz * (d / 2);
  // along-axis is the tangent; rectPoints' across axis (-tz, tx) is ±n, which is all a box needs.
  const free = rectPoints(cx, cz, tx, tz, w / 2, d / 2, (x, z) => !grid.has(x, z, ROAD | CLEAR | TAKEN));
  if (!free) return false;
  rectPoints(cx, cz, tx, tz, w / 2, d / 2, (x, z) => grid.mark(x, z, TAKEN, true));
  addBuilding(ctx, cx, cz, Math.atan2(tx, tz), tx, tz, nx, nz, w, d, h, row);
  return true;
}

function addBuilding(ctx: Ctx, cx: number, cz: number, yaw: number, tx: number, tz: number, nx: number, nz: number, w: number, d: number, h: number, row: number) {
  const { rnd } = ctx;
  const tints = [new THREE.Color(1, 0.9, 0.78), new THREE.Color(0.85, 0.95, 1.1), new THREE.Color(1, 1, 1), new THREE.Color(1.05, 0.85, 1.05)];
  const tint = tints[Math.floor(rnd() * tints.length)];
  ctx.buildings.push({ x: cx, y: h / 2, z: cz, yaw, sx: d, sy: h, sz: w, color: tint });

  // Stepped top on some of the taller blocks, pushed away from the street.
  if (h > 18 && rnd() < 0.35) {
    const w2 = w * (0.45 + rnd() * 0.35);
    const d2 = d * (0.45 + rnd() * 0.35);
    const h2 = h * (0.15 + rnd() * 0.35);
    const back = ((d - d2) / 2) * rnd();
    ctx.buildings.push({ x: cx + nx * back, y: h + h2 / 2, z: cz + nz * back, yaw, sx: d2, sy: h2, sz: w2, color: tint });
  } else if (rnd() < (row === 2 ? 0.25 : 0.3)) {
    // Neon strip along the roof's street edge (the whole cap on skyline towers).
    if (row === 2) ctx.glow.push({ x: cx, y: h + 0.4, z: cz, yaw, sx: d * 1.02, sy: 0.8, sz: w * 1.02, color: neon(rnd) });
    else ctx.glow.push({ x: cx - nx * (d / 2 - 0.2), y: h + 0.2, z: cz - nz * (d / 2 - 0.2), yaw, sx: 0.35, sy: 0.35, sz: w, color: neon(rnd) });
  }
  if (row !== 0) return;

  // Street-front dressing: shop windows, a fascia sign, a blade sign sticking out over the pavement.
  const fx = cx - nx * (d / 2);
  const fz = cz - nz * (d / 2);
  if (rnd() < 0.55) {
    const warm = rnd() < 0.6;
    const c = warm ? new THREE.Color(0xffa060).multiplyScalar(0.12 + rnd() * 0.16) : neon(rnd, 0.08);
    ctx.glow.push({ x: fx - nx * 0.06, y: 1.5, z: fz - nz * 0.06, yaw, sx: 0.1, sy: 2.4, sz: w * 0.85, color: c });
  }
  if (rnd() < 0.45) {
    ctx.glow.push({ x: fx - nx * 0.12, y: 3.9, z: fz - nz * 0.12, yaw, sx: 0.2, sy: 0.8, sz: w * (0.55 + rnd() * 0.3), color: neon(rnd) });
  }
  if (h > 10 && rnd() < 0.32) {
    const a = (rnd() - 0.5) * Math.max(0, w - 3);
    const bh = Math.min(4 + rnd() * 5, h - 5);
    ctx.glow.push({ x: fx - nx * 0.8 + tx * a, y: 4.6 + bh / 2, z: fz - nz * 0.8 + tz * a, yaw, sx: 1.4, sy: bh, sz: 0.25, color: neon(rnd) });
  }
}

/** One row of buildings along a wall's outer face. Row 0 is the street front; row 1 sits behind it. */
function streetRow(ctx: Ctx, run: BarrierRun, row: 0 | 1) {
  const { track, rnd } = ctx;
  const pts = run.points;
  const n = pts.length;
  const ox = new Float64Array(n);
  const oz = new Float64Array(n);
  const L = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    ox[i] = pts[i].x + pts[i].nx * pts[i].thickness;
    oz[i] = pts[i].z + pts[i].nz * pts[i].thickness;
    if (i > 0) L[i] = L[i - 1] + Math.hypot(ox[i] - ox[i - 1], oz[i] - oz[i - 1]);
  }
  L[n] = L[n - 1] + Math.hypot(ox[0] - ox[n - 1], oz[0] - oz[n - 1]);
  const at = (s: number) => {
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (L[mid] <= s) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };

  const hMin = RENDER.cityHeightMin * (row ? 1.6 : 1);
  const hMax = RENDER.cityHeightMax * (row ? 1.7 : 1);
  let cursor = rnd() * 8;
  while (cursor < L[n] - 6) {
    const w = row ? 14 + rnd() * 22 : 9 + rnd() * 19;
    const d = row ? 14 + rnd() * 18 : 10 + rnd() * 14;
    const h = hMin + (hMax - hMin) * Math.pow(rnd(), row ? 1.3 : 1.7);
    const gap = 0.8 + rnd() * 4;
    if (rnd() > RENDER.cityDensity) {
      cursor += w * 0.7 + gap;
      continue;
    }
    let placed = 0;
    for (const [ww, dd] of [[w, d], [w * 0.55, d * 0.7]]) {
      const i = at(cursor + ww / 2);
      const p = pts[i];
      const set = setbackAt(p) + (row ? 27 + rnd() * 6 : 0);
      if (tryBuilding(ctx, ox[i] + p.nx * set, oz[i] + p.nz * set, track.tx[i], track.tz[i], p.nx, p.nz, ww, dd, h, row)) {
        placed = ww;
        break;
      }
    }
    cursor += placed ? placed + gap : 3;
  }
}

/** Arch positions from trackMesh, so lamps and gantries keep away from them. */
function archS(track: Track) {
  const count = Math.floor(track.length / TRACK.archSpacing);
  return Array.from({ length: count }, (_, a) => track.wrapS(TRACK.startS + (a * track.length) / count));
}

function nearAny(track: Track, s: number, list: number[], gap: number) {
  return list.some(t => {
    const d = Math.abs(track.wrapS(s) - t);
    return Math.min(d, track.length - d) < gap;
  });
}

function gantries(ctx: Ctx, arches: number[]) {
  const { track, rnd, grid } = ctx;
  const placed: number[] = [];
  const left = runOf(track, -1).points;
  const right = runOf(track, 1).points;
  for (let s = TRACK.startS + 60; s < TRACK.startS + track.length - 60; s += 10) {
    if (nearAny(track, s, placed, RENDER.gantrySpacing) || nearAny(track, s, arches, 45)) continue;
    let straight = true;
    for (let ds = -20; ds <= 20 && straight; ds += 5) {
      if (Math.abs(track.curvature[indexAtS(track, s + ds)]) > 1 / 260) straight = false;
    }
    if (!straight) continue;
    const i = indexAtS(track, s);
    const x = track.px[i];
    const z = track.pz[i];
    const tx = track.tx[i];
    const tz = track.tz[i];
    const rx = -tz; // right-hand normal
    const rz = tx;
    const L = outerOf(left[i]) + 0.9;
    const R = outerOf(right[i]) + 0.9;
    const pillars = [[x - rx * L, z - rz * L], [x + rx * R, z + rz * R]];
    if (pillars.some(([px, pz]) => roadClearance(track, px, pz) < 0.4 || grid.has(px, pz, TAKEN))) continue;
    const yaw = Math.atan2(tx, tz);
    const H = 9;
    for (const [px, pz] of pillars) {
      ctx.dark.push({ x: px, y: H / 2, z: pz, yaw, sx: 0.8, sy: H, sz: 0.8 });
      grid.mark(px, pz, TAKEN, true);
    }
    const mid = (R - L) / 2;
    const span = L + R;
    ctx.dark.push({ x: x + rx * mid, y: H, z: z + rz * mid, yaw, sx: span + 0.8, sy: 0.9, sz: 0.9 });
    ctx.glow.push({ x: x + rx * mid, y: H - 0.5, z: z + rz * mid, yaw, sx: span, sy: 0.12, sz: 0.14, color: neon(rnd, 0.9) });
    const panels = span > 32 ? 3 : 2;
    for (let k = 0; k < panels; k++) {
      const lat = -L + 2.5 + ((span - 5) * (k + 0.5)) / panels;
      ctx.glow.push({ x: x + rx * lat, y: H - 1.5, z: z + rz * lat, yaw, sx: Math.min(5, span / panels - 1.5), sy: 1.5, sz: 0.16, color: neon(rnd) });
    }
    placed.push(track.wrapS(s));
  }
  return placed;
}

function lamps(ctx: Ctx, avoid: number[]) {
  const { track, grid } = ctx;
  for (const side of [-1, 1] as const) {
    const pts = runOf(track, side).points;
    let count = 0;
    for (let s = side === 1 ? RENDER.lampSpacing / 2 : 0; s < track.length; s += RENDER.lampSpacing) {
      if (nearAny(track, s, avoid, 8)) continue;
      const i = indexAtS(track, s);
      const p = pts[i];
      const reach = p.thickness + 0.6;
      const bx = p.x + p.nx * reach;
      const bz = p.z + p.nz * reach;
      if (roadClearance(track, bx, bz) < 0.3 || grid.has(bx, bz, TAKEN)) continue;
      grid.mark(bx, bz, TAKEN, true);
      const yaw = Math.atan2(track.tx[i], track.tz[i]);
      const H = 8.5;
      const arm = reach + 1.1; // the head hangs 0.8 m out over the road edge
      ctx.dark.push({ x: bx, y: H / 2, z: bz, yaw, sx: 0.22, sy: H, sz: 0.22 });
      ctx.dark.push({ x: bx - p.nx * (arm / 2), y: H - 0.1, z: bz - p.nz * (arm / 2), yaw, sx: arm, sy: 0.15, sz: 0.15 });
      const hx = bx - p.nx * (arm - 0.5);
      const hz = bz - p.nz * (arm - 0.5);
      const hex = count++ % 5 === 4 ? LAMP_COOL : LAMP_WARM;
      ctx.glow.push({ x: hx, y: H - 0.28, z: hz, yaw, sx: 1, sy: 0.16, sz: 0.45, color: glow(hex, RENDER.lampBrightness) });
      ctx.pools.push({ x: hx, y: 0.05, z: hz, yaw, sx: 16, sy: 1, sz: 16, color: new THREE.Color(hex).multiplyScalar(RENDER.lampPoolStrength) });
    }
  }
}

function skyline(ctx: Ctx, minX: number, minZ: number, maxX: number, maxZ: number) {
  const { track, rnd, grid } = ctx;
  const want = Math.round(240 * RENDER.cityDensity);
  const yaw0 = 0.3;
  let placed = 0;
  for (let tries = 0; tries < want * 6 && placed < want; tries++) {
    const x = minX + rnd() * (maxX - minX);
    const z = minZ + rnd() * (maxZ - minZ);
    const w = 16 + rnd() * 26;
    const d = 16 + rnd() * 26;
    const yaw = yaw0 + (rnd() < 0.5 ? 0 : Math.PI / 2);
    const h = (30 + 120 * Math.pow(rnd(), 1.3)) * (RENDER.cityHeightMax / 55);
    const ax = Math.sin(yaw);
    const az = Math.cos(yaw);
    if (roadClearance(track, x, z) < 45 + Math.max(w, d) / 2) continue;
    if (!rectPoints(x, z, ax, az, w / 2, d / 2, (px, pz) => !grid.has(px, pz, ROAD | CLEAR | TAKEN))) continue;
    rectPoints(x, z, ax, az, w / 2, d / 2, (px, pz) => grid.mark(px, pz, TAKEN, true));
    // across axis for addBuilding's "away from road" offsets: any perpendicular will do here
    addBuilding(ctx, x, z, yaw, ax, az, -az, ax, w, d, h, 2);
    placed++;
  }
}

/** Pavement from each wall's inner face out to the street-front building line. One merged mesh. */
function pavement(track: Track) {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (const run of track.barriers) {
    const base = pos.length / 3;
    for (let i = 0; i <= track.n; i++) {
      const p = run.points[i % track.n];
      const out = p.thickness + setbackAt(p);
      const v = (i < track.n ? sampleS(track, i) : track.length) / 4;
      pos.push(p.x, -0.04, p.z, p.x + p.nx * out, -0.04, p.z + p.nz * out);
      uv.push(0, v, out / 4, v);
    }
    for (let i = 0; i < track.n; i++) {
      const a = base + i * 2;
      // winding so the face points up on either side
      if (run.side === 1) idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      else idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// ---- public API -----------------------------------------------------------------------------------

let current: { scene: THREE.Scene; track: Track; group: THREE.Group } | null = null;
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const poolGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

/** Builds the city around `track` and adds it to `scene`. Replaces a previous build. */
export function buildCity(scene: THREE.Scene, track: Track) {
  materials ??= createMaterials();
  if (current) {
    current.scene.remove(current.group);
    current.group.traverse(o => {
      if (o instanceof THREE.InstancedMesh) o.dispose();
      if (o instanceof THREE.Mesh && o.geometry !== boxGeo && o.geometry !== poolGeo) o.geometry.dispose();
    });
  }

  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < track.n; i++) {
    minX = Math.min(minX, track.px[i]);
    maxX = Math.max(maxX, track.px[i]);
    minZ = Math.min(minZ, track.pz[i]);
    maxZ = Math.max(maxZ, track.pz[i]);
  }
  const margin = 520;
  const ctx: Ctx = {
    track,
    rnd: seeded(RENDER.citySeed),
    grid: new Occupancy(minX - margin, minZ - margin, maxX + margin, maxZ + margin),
    buildings: [],
    dark: [],
    glow: [],
    pools: [],
  };
  rasterRoad(ctx, 1.2);
  const arches = archS(track);
  const overhead = gantries(ctx, arches);
  lamps(ctx, [...arches, ...overhead]);
  const layers = Math.round(RENDER.cityLayers);
  for (const run of track.barriers) streetRow(ctx, run, 0);
  if (layers >= 2) for (const run of track.barriers) streetRow(ctx, run, 1);
  if (layers >= 3) skyline(ctx, minX - 450, minZ - 450, maxX + 450, maxZ + 450);

  const group = new THREE.Group();
  group.name = 'city';
  group.add(new THREE.Mesh(pavement(track), materials.pavement));
  for (const [boxes, geo, mat] of [
    [ctx.buildings, boxGeo, materials.facade],
    [ctx.dark, boxGeo, materials.dark],
    [ctx.glow, boxGeo, materials.glow],
    [ctx.pools, poolGeo, materials.pool],
  ] as const) {
    if (boxes.length) group.add(instanced(geo, mat, boxes));
  }
  group.userData.counts = { buildings: ctx.buildings.length, dark: ctx.dark.length, glow: ctx.glow.length, lamps: ctx.pools.length, gantries: overhead.length };
  scene.add(group);
  current = { scene, track, group };
  return group;
}

/** Rebuilds the last city with the current RENDER values (tuning panel). */
export function rebuildCity() {
  if (current) buildCity(current.scene, current.track);
}

/** Pushes live material values (window brightness) without a rebuild. */
export function refreshCityMaterials() {
  if (materials) materials.facadeUniforms.uWindow.value = RENDER.windowBrightness;
}
