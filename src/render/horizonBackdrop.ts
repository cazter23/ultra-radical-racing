// Single-draw-call distant horizon backdrop rings (urban silhouettes, distant coastal foothills,
// mountain ranges & across-the-bay skylines) mounted outside the playable circuit bounds so
// daylight, golden-hour, dusk, and night vistas blend seamlessly into fog without flat grey voids.
import * as THREE from 'three';
import type { DrivingRoute } from '../track/DrivingRoute';
import { NetworkRoute } from '../track/NetworkRoute';
import { trackDefForRoute } from '../tracks/registry';
import type { HorizonProfile } from './lookPresets';
import { RENDER } from './renderConfig';

interface RoadBounds {
  samplesX: number[];
  samplesZ: number[];
  maxR: number;
}

function collectRoadBounds(track: DrivingRoute, cx: number, cz: number): RoadBounds {
  const samplesX: number[] = [];
  const samplesZ: number[] = [];
  let maxR = 0;
  const push = (x: number, z: number) => {
    samplesX.push(x);
    samplesZ.push(z);
    const r = Math.hypot(x - cx, z - cz);
    if (r > maxR) maxR = r;
  };
  if (track instanceof NetworkRoute) {
    for (const edge of track.compiledEdges) {
      const stride = Math.max(1, Math.floor(edge.sampleCount / Math.max(4, Math.ceil(edge.length / 16))));
      for (let i = 0; i < edge.sampleCount; i += stride) {
        push(edge.px[i], edge.pz[i]);
      }
      if (edge.sampleCount > 0) {
        push(edge.px[edge.sampleCount - 1], edge.pz[edge.sampleCount - 1]);
      }
    }
  } else {
    const stride = Math.max(1, Math.floor(track.n / 200));
    for (let i = 0; i < track.n; i += stride) {
      push(track.px[i], track.pz[i]);
    }
  }
  return { samplesX, samplesZ, maxR };
}

function minRoadDistSq(bounds: RoadBounds, x: number, z: number): number {
  let best = Infinity;
  const { samplesX, samplesZ } = bounds;
  for (let i = 0; i < samplesX.length; i++) {
    const dx = x - samplesX[i];
    const dz = z - samplesZ[i];
    const d2 = dx * dx + dz * dz;
    if (d2 < best) best = d2;
  }
  return best;
}

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function profileForTrack(track: DrivingRoute): HorizonProfile {
  return trackDefForRoute(track)?.horizonProfile ?? 'metro';
}

function pushQuad(
  pos: number[],
  norm: number[],
  col: number[],
  idx: number[],
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
  d: [number, number, number],
  color: THREE.Color,
) {
  const base = pos.length / 3;
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
  const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
  let nx = aby * acz - abz * acy;
  let ny = abz * acx - abx * acz;
  let nz = abx * acy - aby * acx;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len; ny /= len; nz /= len;
  for (const p of [a, b, c, d]) {
    pos.push(p[0], p[1], p[2]);
    norm.push(nx, ny, nz);
    col.push(color.r, color.g, color.b);
  }
  idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function pushBox(
  pos: number[],
  norm: number[],
  col: number[],
  idx: number[],
  cx: number,
  y0: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  yaw: number,
  wallCol: THREE.Color,
  roofCol: THREE.Color,
) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  const hw = w * 0.5, hd = d * 0.5;
  const pt = (lx: number, ly: number, lz: number): [number, number, number] => [
    cx + lx * cs + lz * sn,
    ly,
    cz - lx * sn + lz * cs,
  ];
  const y1 = y0 + h;
  const p00 = pt(-hw, y0, -hd), p10 = pt(hw, y0, -hd), p11 = pt(hw, y0, hd), p01 = pt(-hw, y0, hd);
  const q00 = pt(-hw, y1, -hd), q10 = pt(hw, y1, -hd), q11 = pt(hw, y1, hd), q01 = pt(-hw, y1, hd);
  const sideCol = wallCol.clone().multiplyScalar(0.92);
  // Outward-facing CCW quads (-Z, +X, +Z, -X, +Y)
  pushQuad(pos, norm, col, idx, p00, q00, q10, p10, wallCol);
  pushQuad(pos, norm, col, idx, p10, q10, q11, p11, sideCol);
  pushQuad(pos, norm, col, idx, p11, q11, q01, p01, wallCol);
  pushQuad(pos, norm, col, idx, p01, q01, q00, p00, sideCol);
  pushQuad(pos, norm, col, idx, q00, q01, q11, q10, roofCol);
}

/** Appends a continuous distant mountain ridge ring wrapping around `(cx, cz)` at radius `r`. */
function appendMountainRing(
  pos: number[],
  norm: number[],
  col: number[],
  idx: number[],
  cx: number,
  cz: number,
  rInner: number,
  rOuter: number,
  baseY: number,
  minH: number,
  maxH: number,
  segs: number,
  seed: number,
  baseCol: THREE.Color,
  peakCol: THREE.Color,
  skipAngle?: (a: number) => boolean,
) {
  const cTmp = new THREE.Color();
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    if (skipAngle?.((a0 + a1) * 0.5)) continue;
    const h0 = minH + (maxH - minH) * (0.45 + 0.35 * Math.sin(a0 * 5 + seed) + 0.20 * hash(i + seed * 19));
    const h1 = minH + (maxH - minH) * (0.45 + 0.35 * Math.sin(a1 * 5 + seed) + 0.20 * hash(((i + 1) % segs) + seed * 19));
    const rMid = (rInner + rOuter) * 0.5;
    const in0: [number, number, number] = [cx + Math.cos(a0) * rInner, baseY, cz + Math.sin(a0) * rInner];
    const in1: [number, number, number] = [cx + Math.cos(a1) * rInner, baseY, cz + Math.sin(a1) * rInner];
    const pk0: [number, number, number] = [cx + Math.cos(a0) * rMid, baseY + h0, cz + Math.sin(a0) * rMid];
    const pk1: [number, number, number] = [cx + Math.cos(a1) * rMid, baseY + h1, cz + Math.sin(a1) * rMid];
    const out0: [number, number, number] = [cx + Math.cos(a0) * rOuter, baseY - 12, cz + Math.sin(a0) * rOuter];
    const out1: [number, number, number] = [cx + Math.cos(a1) * rOuter, baseY - 12, cz + Math.sin(a1) * rOuter];
    cTmp.copy(baseCol).lerp(peakCol, 0.45 + 0.25 * hash(i * 3 + seed));
    // Inner face facing inward toward the circuit (+Y, inward normal) + outer back-slope
    pushQuad(pos, norm, col, idx, in0, in1, pk1, pk0, cTmp);
    pushQuad(pos, norm, col, idx, pk0, pk1, out1, out0, baseCol);
  }
}

/** Appends a ring of varied distant skyline / suburban fabric silhouettes beyond the circuit perimeter. */
function appendSkylineRing(
  pos: number[],
  norm: number[],
  col: number[],
  idx: number[],
  bounds: RoadBounds,
  cx: number,
  cz: number,
  rMin: number,
  rMax: number,
  count: number,
  hMin: number,
  hMax: number,
  seed: number,
  palette: readonly number[],
  skipAngle?: (a: number) => boolean,
) {
  const wallCol = new THREE.Color();
  const roofCol = new THREE.Color();
  const crownCol = new THREE.Color();
  const minClear = 250;
  for (let i = 0; i < count; i++) {
    const a = ((i + hash(i + seed * 11) * 0.7) / count) * Math.PI * 2;
    if (skipAngle?.(a)) continue;
    const w = 22 + hash(i * 5 + seed) * 32;
    const d = 18 + hash(i * 7 + seed) * 26;
    const halfDiag = Math.hypot(w, d) * 0.5;
    const reqDistSq = (minClear + halfDiag) * (minClear + halfDiag);
    let r = rMin + (rMax - rMin) * hash(i * 3 + seed * 7);
    let bx = cx + Math.cos(a) * r;
    let bz = cz + Math.sin(a) * r;
    // Push any silhouette strictly clear of every track edge & branch
    let tries = 0;
    while (minRoadDistSq(bounds, bx, bz) < reqDistSq && tries < 6) {
      r += 110;
      bx = cx + Math.cos(a) * r;
      bz = cz + Math.sin(a) * r;
      tries++;
    }
    if (minRoadDistSq(bounds, bx, bz) < reqDistSq) continue;

    const h = hMin + Math.pow(hash(i * 11 + seed * 3), 1.35) * (hMax - hMin);
    const hex = palette[Math.floor(hash(i * 13 + seed) * palette.length)];
    const yaw = -a + hash(i) * 0.4;
    wallCol.setHex(hex);
    roofCol.copy(wallCol).multiplyScalar(0.84);
    pushBox(pos, norm, col, idx, bx, -2, bz, w, h, d, yaw, wallCol, roofCol);
    // Stepped upper mechanical penthouse on taller distant towers for varied skyline rhythm
    if (h > 36 && hash(i * 17 + seed) > 0.45) {
      crownCol.copy(wallCol).multiplyScalar(0.88);
      pushBox(pos, norm, col, idx, bx, -2 + h, bz, w * 0.56, 4 + hash(i * 23) * 8, d * 0.56, yaw, crownCol, roofCol);
    }
  }
}

/**
 * Builds one lightweight merged horizon backdrop mesh (`+1 draw call`, `disposeMaterial = true`)
 * enclosing the circuit's outer perimeter so open vistas never terminate in flat grey void.
 */
export function buildHorizonBackdrop(
  track: DrivingRoute,
  cx: number,
  cz: number,
  low: boolean,
): THREE.Mesh {
  const profile = profileForTrack(track);
  const bounds = collectRoadBounds(track, cx, cz);
  const pos: number[] = [];
  const norm: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];

  // Ensure every inner ring radius clears the farthest road edge by a generous fog margin.
  const skyMin = Math.max(bounds.maxR + 280, 860);
  const mtnMin = Math.max(bounds.maxR + 460, 1180);

  if (profile === 'oldTown') {
    // C7 Sakuragi: low stepped tile-roof town fabric + layered spring wooded hills (no tall commercial slab wall)
    const count = low ? 72 : 140;
    appendSkylineRing(
      pos, norm, col, idx, bounds, cx, cz, skyMin, skyMin + 380, count, 10, 28, 71,
      [0x9e9282, 0xa88a78, 0x7e8386, 0xb0a390, 0x6f757a, 0x947968],
    );
    appendMountainRing(
      pos, norm, col, idx, cx, cz, Math.max(mtnMin - 60, 1200), Math.max(mtnMin - 60, 1200) + 560, -4, 72, 178, low ? 48 : 84, 73,
      new THREE.Color(0x5b7668), new THREE.Color(0x829c8a),
    );
  } else if (profile === 'harbour') {
    // C3 Minato & C6 Tatsumi: inland urban skyline + across-the-bay distant port silhouettes + far foothills
    const isEastWater = (a: number) => Math.cos(a) > 0.25;
    appendSkylineRing(
      pos, norm, col, idx, bounds, cx, cz, Math.max(skyMin, 920), Math.max(skyMin, 920) + 420, low ? 68 : 132, 24, 92, 31,
      [0x768392, 0x8a929b, 0x637282, 0x9b958b, 0x5c6b7a],
      isEastWater,
    );
    // Across-the-bay distant industrial shoreline & shipping-lane cranes far on the eastern horizon
    const bayMin = Math.max(skyMin + 340, 1340);
    appendSkylineRing(
      pos, norm, col, idx, bounds, cx, cz, bayMin, bayMin + 320, low ? 26 : 52, 20, 64, 37,
      [0x6e7d8c, 0x86746b, 0x657482],
      (a) => !isEastWater(a),
    );
    const harbMtn = Math.max(mtnMin + 120, 1440);
    appendMountainRing(
      pos, norm, col, idx, cx, cz, harbMtn, harbMtn + 620, -6, 70, 180, low ? 48 : 84, 39,
      new THREE.Color(0x667888), new THREE.Color(0x8495a5),
      (a) => Math.cos(a) > 0.45,
    );
  } else if (profile === 'coastalRidge' || profile === 'mountainCanyon') {
    // C2 Kurogane coastal ridge (open coastal sea east/southeast + separated distant peaks)
    // vs C4 Arashi mountain canyon (full alpine ring)
    const isCoastal = profile === 'coastalRidge';
    const nearMtn = Math.max(bounds.maxR + 360, 1020);
    const seaOpen = isCoastal ? (a: number) => Math.cos(a) > 0.25 && Math.sin(a) > -0.55 : undefined;
    appendMountainRing(
      pos, norm, col, idx, cx, cz, nearMtn, nearMtn + 500, -8, isCoastal ? 88 : 95, isCoastal ? 215 : 220, low ? 52 : 92, 41,
      new THREE.Color(isCoastal ? 0x26384c : 0x3a465c), new THREE.Color(isCoastal ? 0x456078 : 0x55647c),
      seaOpen,
    );
    appendMountainRing(
      pos, norm, col, idx, cx, cz, nearMtn + 440, nearMtn + 1060, -10, isCoastal ? 145 : 135, isCoastal ? 315 : 295, low ? 44 : 76, 47,
      new THREE.Color(isCoastal ? 0x1e2e42 : 0x2f3b52), new THREE.Color(isCoastal ? 0x3f5a75 : 0x4b5874),
      isCoastal ? (a: number) => Math.cos(a) > 0.45 && Math.sin(a) > -0.35 : undefined,
    );
  } else if (profile === 'industrialBasin') {
    // C8 Kazan: outer smoke-darkened basalt mesa rim + distant refinery/blast-furnace silhouettes
    appendSkylineRing(
      pos, norm, col, idx, bounds, cx, cz, Math.max(skyMin, 920), Math.max(skyMin, 920) + 360, low ? 48 : 96, 22, 74, 81,
      [0x3a373d, 0x543931, 0x302e34, 0x62463a],
    );
    const kazMtn = Math.max(mtnMin, 1240);
    appendMountainRing(
      pos, norm, col, idx, cx, cz, kazMtn, kazMtn + 680, -10, 95, 235, low ? 48 : 84, 83,
      new THREE.Color(0x282328), new THREE.Color(0x473636),
    );
  } else {
    // C1 Shinkai & C5 Yotsuba: outer metropolitan skyline belt + far coastal foothills
    appendSkylineRing(
      pos, norm, col, idx, bounds, cx, cz, Math.max(skyMin, 920), Math.max(skyMin, 920) + 440, low ? 64 : 130, 28, 108, 15,
      [0x566475, 0x6c7988, 0x7a766e, 0x485666],
    );
    const metMtn = Math.max(mtnMin + 140, 1460);
    appendMountainRing(
      pos, norm, col, idx, cx, cz, metMtn, metMtn + 600, -6, 70, 175, low ? 44 : 76, 19,
      new THREE.Color(0x506072), new THREE.Color(0x6d7f92),
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);

  const uniforms = { uNightGlow: { value: RENDER.nightGlow } };
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.04,
  });
  mat.customProgramCacheKey = () => `urr-horizon-backdrop-v2-${profile}`;
  mat.onBeforeCompile = shader => {
    shader.uniforms.uNightGlow = uniforms.uNightGlow;
    shader.vertexShader =
      'varying vec3 vHorizPos;\nvarying vec3 vHorizNorm;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvHorizPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvHorizNorm = normalize(mat3(modelMatrix) * objectNormal);',
      );
    shader.fragmentShader =
      'uniform float uNightGlow;\nvarying vec3 vHorizPos;\nvarying vec3 vHorizNorm;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          {
            // Subtle architectural floor bands on vertical skyline walls so distant towers never look flat
            float isWall = 1.0 - smoothstep(0.35, 0.72, abs(vHorizNorm.y));
            float isUrban = smoothstep(105.0, 52.0, vHorizPos.y) * smoothstep(1.0, 6.0, vHorizPos.y) * isWall;
            float floorBand = step(0.42, fract(vHorizPos.y * 0.24));
            float bayBand = step(0.28, fract((vHorizPos.x + vHorizPos.z) * 0.16));
            diffuseColor.rgb *= mix(1.0, 0.84 + 0.16 * (1.0 - floorBand * bayBand), isUrban * 0.85);
          }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          {
            float ng = clamp(uNightGlow, 0.0, 1.0);
            if (ng > 0.02) {
              // Subtle distant city window twinkle along low urban silhouette bands at dusk/night
              float isWall = 1.0 - smoothstep(0.35, 0.72, abs(vHorizNorm.y));
              float isUrban = smoothstep(95.0, 45.0, vHorizPos.y) * smoothstep(2.0, 10.0, vHorizPos.y) * isWall;
              vec2 cell = floor(vec2(vHorizPos.x * 0.14 + vHorizPos.z * 0.14, vHorizPos.y * 0.22));
              float h = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
              float lit = step(0.84, h) * isUrban;
              vec3 winCol = mix(vec3(1.0, 0.78, 0.45), vec3(0.45, 0.85, 1.0), step(0.93, h));
              totalEmissiveRadiance += winCol * lit * ng * 0.55 + diffuseColor.rgb * vec3(0.08, 0.10, 0.16) * ng;
            }
          }`,
        );
  };

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'horizon-backdrop';
  mesh.userData.disposeMaterial = true;
  mesh.userData.noShadowCast = true;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.onBeforeRender = () => {
    uniforms.uNightGlow.value = RENDER.nightGlow;
  };
  return mesh;
}
