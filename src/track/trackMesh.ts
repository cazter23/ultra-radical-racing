import * as THREE from 'three';
import { RENDER } from '../render/renderConfig';
import { TRACK } from './trackConfig';
import { Track } from './Track';
import { createSection } from './route';

const CYAN = 0x00e8ff;
const MAGENTA = 0xff36c6;
const EDGE_YELLOW = 0xf5c038;
const MARKING_WHITE = 0xf2f6fb;
const REFLECTOR_AMBER = 0xffbe38;
const REFLECTOR_WHITE = 0xf2f7ff;

interface TrackMaterialRefs {
  road: THREE.MeshStandardMaterial;
  yellowMark: THREE.MeshBasicMaterial;
  whiteMark: THREE.MeshBasicMaterial;
  checker: THREE.MeshBasicMaterial;
  wallInner: THREE.MeshStandardMaterial;
  wallBody: THREE.MeshStandardMaterial;
  kerb: THREE.MeshStandardMaterial;
  wallAccent: THREE.MeshBasicMaterial;
  reflectors: THREE.MeshBasicMaterial;
  gantrySign: THREE.MeshBasicMaterial;
  gantryRail: THREE.MeshBasicMaterial;
}
let trackRefs: TrackMaterialRefs | null = null;

/** Pushes live daylight road, barrier, marking & accent tuning from RENDER without rebuilding track geometry. */
export function refreshTrackMaterials() {
  if (!trackRefs) return;
  const rb = RENDER.roadBrightness;
  trackRefs.road.color.setRGB(rb, rb, rb);
  trackRefs.road.roughness = RENDER.roadRoughness;

  const mb = RENDER.markingBrightness;
  trackRefs.yellowMark.color.copy(glow(EDGE_YELLOW, mb));
  trackRefs.whiteMark.color.copy(glow(MARKING_WHITE, mb));
  trackRefs.checker.color.setRGB(mb, mb, mb);

  const bb = RENDER.barrierBrightness;
  trackRefs.wallInner.color.setRGB(bb, bb, bb);
  trackRefs.wallBody.color.setRGB(bb * 0.98, bb * 0.98, bb);
  trackRefs.kerb.color.setRGB(bb, bb, bb);

  const wg = RENDER.wallNeonGlow;
  trackRefs.wallAccent.color.setRGB(wg, wg, wg);
  trackRefs.wallAccent.visible = wg > 0.01;
  trackRefs.gantryRail.color.setRGB(wg, wg, wg);
  trackRefs.gantryRail.visible = wg > 0.01;

  const rfb = RENDER.reflectorBrightness;
  trackRefs.reflectors.color.setRGB(rfb, rfb, rfb);
  trackRefs.reflectors.visible = rfb > 0.01;

  const gsb = RENDER.gantrySignBrightness;
  trackRefs.gantrySign.color.setRGB(gsb, gsb, gsb);
}

/** HDR colour (values > 1) so bloom picks it up. */
export function glow(hex: number, intensity: number) {
  return new THREE.Color(hex).multiplyScalar(intensity);
}

/** Deterministic PRNG (mulberry32) so procedural road/concrete textures are identical every run. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Merges multiple indexed/non-indexed BufferGeometries into one draw call and disposes inputs. */
function mergeGeometries(geos: THREE.BufferGeometry[], withColor = false): THREE.BufferGeometry {
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  let base = 0;
  for (const g of geos) {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const u = g.getAttribute('uv');
    const c = withColor ? g.getAttribute('color') : undefined;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      if (n) norm.push(n.getX(i), n.getY(i), n.getZ(i));
      else norm.push(0, 1, 0);
      if (u) uv.push(u.getX(i), u.getY(i));
      else uv.push(0, 0);
      if (withColor) {
        if (c) col.push(c.getX(i), c.getY(i), c.getZ(i));
        else col.push(1, 1, 1);
      }
    }
    if (g.index) {
      for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + base);
    } else {
      for (let i = 0; i < p.count; i++) idx.push(base + i);
    }
    base += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (withColor) out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setIndex(idx);
  return out;
}

/** Attaches uniform vertex colour to a geometry so multi-colour strips share one draw call. */
function tintGeometry(g: THREE.BufferGeometry, color: THREE.Color) {
  const n = g.getAttribute('position').count;
  const cols = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    cols[i * 3] = color.r;
    cols[i * 3 + 1] = color.g;
    cols[i * 3 + 2] = color.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}

/**
 * Builds a strip that follows the track between two lateral offsets/heights relative to per-sample Y.
 * `keep(i)` can drop segments (dashed lines).
 */
function ribbon(
  track: Track,
  sampleY: Float64Array,
  latA: number | ((i: number) => number),
  latB: number | ((i: number) => number),
  yA: number,
  yB: number,
  vScale = 1,
  keep?: (i: number) => boolean,
) {
  const n = track.n;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const vert = (i: number, offset: number | ((i: number) => number), y: number, u: number) => {
    const k = i % n;
    const lat = typeof offset === 'number' ? offset : offset(k);
    // normal n = (-tz, tx)
    pos.push(track.px[k] - track.tz[k] * lat, sampleY[k] + y, track.pz[k] + track.tx[k] * lat);
    uv.push(u, (track.sampleS ? (i < n ? track.sampleS[i] : track.length) : i * track.ds) / vScale);
    return pos.length / 3 - 1;
  };
  for (let i = 0; i < n; i++) {
    if (keep && !keep(i)) continue;
    const a0 = vert(i, latA, yA, 0);
    const b0 = vert(i, latB, yB, 1);
    const a1 = vert(i + 1, latA, yA, 0);
    const b1 = vert(i + 1, latB, yB, 1);
    idx.push(a0, b0, a1, b0, b1, a1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Sunlit neutral charcoal-slate asphalt: fine mineral aggregate, tyre-wear lanes and 6 m expansion seams. */
function roadTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  const rnd = seeded(20261206);
  // Uses only fillRect/beginPath/moveTo/lineTo/stroke for testTrack.test.ts canvas stub compatibility.
  g.fillStyle = '#535359';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 12; i++) {
    g.fillStyle = i % 2 ? 'rgba(255, 255, 255, 0.032)' : 'rgba(24, 24, 30, 0.065)';
    g.fillRect(i * 42 + 6, 0, 22, 512);
  }
  for (let i = 0; i < 18000; i++) {
    const v = 72 + Math.floor(rnd() * 22);
    g.fillStyle = `rgb(${v},${v},${v + 3})`;
    g.fillRect(rnd() * 512, rnd() * 512, 1, 1 + Math.floor(rnd() * 4));
  }
  for (const y of [2, 258]) {
    g.strokeStyle = 'rgba(28, 28, 34, 0.32)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(512, y);
    g.stroke();
    g.strokeStyle = 'rgba(164, 166, 174, 0.14)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0, y + 2);
    g.lineTo(512, y + 2);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * Daylight precast concrete Jersey-barrier texture (256×256, #c8ced8 light urban concrete per LOOK-SPEC).
 * U (x = 0..256) maps height from road base (0) to wall top (H).
 * V (y = 0..256) maps 8 m along the track (two 4 m precast barrier blocks per tile).
 */
function barrierTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const rnd = seeded(9091);

  // Upper sunlit concrete wall face (0.43..1.10 m)
  g.fillStyle = '#c8ced8';
  g.fillRect(0, 0, size, size);
  // Bottom toe/kerb splash band (0..0.16 m)
  g.fillStyle = '#9aa2b0';
  g.fillRect(0, 0, 34, size);
  // Sloped lower Jersey-barrier bevel (0.16..0.43 m) catching overhead daylight
  g.fillStyle = '#dce2eb';
  g.fillRect(34, 0, 58, size);
  // Top coping lip (1.10..1.20 m) for a crisp edge against buildings & sky
  g.fillStyle = '#e0e6f0';
  g.fillRect(234, 0, 22, size);

  // Horizontal Jersey-barrier bevel creases & catch-lights
  g.fillStyle = '#6f7888';
  g.fillRect(33, 0, 3, size);
  g.fillRect(92, 0, 3, size);
  g.fillRect(232, 0, 2, size);
  g.fillStyle = 'rgba(244, 248, 255, 0.58)';
  g.fillRect(36, 0, 2, size);
  g.fillRect(95, 0, 2, size);
  g.fillRect(235, 0, 2, size);

  // Concrete aggregate speckle & subtle vertical weathering
  for (let i = 0; i < 3200; i++) {
    const v = 162 + Math.floor(rnd() * 54);
    g.fillStyle = `rgba(${v},${v + 2},${v + 6},0.28)`;
    g.fillRect(rnd() * size, rnd() * size, 2, 2);
  }
  for (let i = 0; i < 42; i++) {
    g.fillStyle = 'rgba(82, 90, 106, 0.16)';
    g.fillRect(102 + rnd() * 124, rnd() * size, 16 + rnd() * 44, 2 + rnd() * 3);
  }

  // Vertical 4 m precast block expansion joints (y = 0, 128 on 8 m repeat) + base drainage scuppers
  for (const y of [0, size / 2]) {
    g.fillStyle = '#5c6474';
    g.fillRect(0, y, size, 3);
    g.fillStyle = 'rgba(242, 247, 255, 0.55)';
    g.fillRect(0, y + 3, size, 2);
    // Base drainage notch centred in each 4 m precast block
    g.fillStyle = '#535a68';
    g.fillRect(0, y + 54, 14, 20);
  }

  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * Light-concrete urban kerb & gutter apron texture (128×256).
 * U spans across the kerb width (0..1); V maps 8 m along the track (four 2 m kerb blocks per tile).
 */
function kerbTexture() {
  const w = 128;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const rnd = seeded(4042);

  // Bright dry urban concrete (#d0d6e0) so road edge reads sharply at 250 km/h
  g.fillStyle = '#d0d6e0';
  g.fillRect(0, 0, w, h);

  // Subtle highlight crown down the centre of the sloped kerb & darker edge grooves
  g.fillStyle = '#dfe5ee';
  g.fillRect(28, 0, 72, h);
  g.fillStyle = '#7e8796';
  g.fillRect(0, 0, 6, h);
  g.fillRect(w - 6, 0, 6, h);

  // Fine dry concrete speckle
  for (let i = 0; i < 1400; i++) {
    const v = 178 + Math.floor(rnd() * 46);
    g.fillStyle = `rgba(${v},${v + 2},${v + 5},0.32)`;
    g.fillRect(rnd() * w, rnd() * h, 2, 2);
  }

  // Kerb block joints every 2 m (64 px on 8 m repeat)
  for (let y = 0; y < h; y += 64) {
    g.fillStyle = '#6e7788';
    g.fillRect(0, y, w, 3);
    g.fillStyle = 'rgba(246, 250, 255, 0.6)';
    g.fillRect(0, y + 3, w, 2);
  }

  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function checkerTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 32;
  const g = c.getContext('2d')!;
  for (let x = 0; x < 16; x++)
    for (let y = 0; y < 4; y++) {
      g.fillStyle = (x + y) % 2 ? '#1e232e' : '#f2f5fa';
      g.fillRect(x * 8, y * 8, 8, 8);
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  return t;
}

/**
 * Daylight start/finish gantry signboard matching cityProps.ts highway gantries:
 * emerald highway green (#18755b -> #125e49), crisp white highway border, checker band,
 * START / FINISH lettering and five dark start-light bezels.
 * Guarded so it remains safe under testTrack.test.ts's minimal 2D canvas stub.
 */
function startSignTexture() {
  const w = 512;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;

  // Highway emerald green backing (banded with fillRect so it works without createLinearGradient in stubs)
  const bands = [
    [0, 32, '#19795e'],
    [32, 32, '#166f56'],
    [64, 32, '#14664f'],
    [96, 32, '#125e49'],
  ] as const;
  for (const [y, bh, col] of bands) {
    g.fillStyle = col;
    g.fillRect(0, y, w, bh);
  }

  // Crisp white highway sign outer border (drawn via fillRect)
  g.fillStyle = '#f2f7fb';
  g.fillRect(6, 6, w - 12, 4);
  g.fillRect(6, h - 10, w - 12, 4);
  g.fillRect(6, 6, 4, h - 12);
  g.fillRect(w - 10, 6, 4, h - 12);

  // Crisp top checker band inside the highway frame (sub-bloom #f2f5fa / #1e232e)
  const sq = 12;
  const cols = Math.floor((w - 28) / sq);
  const ox = Math.floor((w - cols * sq) / 2);
  for (let x = 0; x < cols; x++) {
    for (let row = 0; row < 2; row++) {
      g.fillStyle = (x + row) % 2 === 0 ? '#f2f5fa' : '#1e232e';
      g.fillRect(ox + x * sq, 14 + row * sq, sq, sq);
    }
  }

  // Subtle white divider beneath checker band
  g.fillStyle = 'rgba(242, 247, 251, 0.45)';
  g.fillRect(16, 42, w - 32, 2);

  // Clean highway lettering in upper-middle zone (guarded for headless test canvas stub)
  if (typeof g.fillText === 'function') {
    g.fillStyle = '#f6faff';
    g.font = 'bold 34px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('START  /  FINISH', w / 2, 64);
  }

  // Lower dark recessed start-light housing bar + 5 individual lamp bezels
  g.fillStyle = '#18202c';
  g.fillRect(w / 2 - 154, 84, 308, 28);
  g.fillStyle = '#384658';
  g.fillRect(w / 2 - 154, 84, 308, 2);
  for (let k = 0; k < 5; k++) {
    const lx = w / 2 - 120 + k * 60;
    g.fillStyle = '#0c1018';
    g.fillRect(lx - 18, 88, 36, 20);
    g.fillStyle = '#b42038';
    g.fillRect(lx - 11, 92, 22, 12);
  }

  // Small crisp lane-mark chevrons on far left and right flanks
  g.strokeStyle = '#f2f7fb';
  g.lineWidth = 3;
  for (const cx of [44, w - 44]) {
    for (const dy of [-10, 4]) {
      g.beginPath();
      g.moveTo(cx - 12, 66 + dy);
      g.lineTo(cx, 76 + dy);
      g.lineTo(cx + 12, 66 + dy);
      g.stroke();
    }
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function buildTrackMesh(track: Track): THREE.Group {
  const group = new THREE.Group();
  const section = createSection();
  const left = (i: number) => track.sectionAt(i, section).leftWidth;
  const right = (i: number) => track.sectionAt(i, section).rightWidth;
  const wall = (side: 1 | -1) => track.barriers.find(run => run.side === side)!;
  const H = TRACK.wallHeight;

  // Per-sample road elevation (0 on flat routes; ready for E4b elevation without flat assumptions).
  const sampleY = new Float64Array(track.n);
  for (let i = 0; i < track.n; i++) {
    sampleY[i] = track.sectionAt(i, section).position.y;
  }

  // 1. Road surface (must remain group.children[0] with collider-aligned edge vertices for testTrack.test.ts)
  const rb = RENDER.roadBrightness;
  const roadMat = new THREE.MeshStandardMaterial({
    map: roadTexture(),
    color: new THREE.Color(rb, rb, rb),
    roughness: RENDER.roadRoughness,
    metalness: 0.1,
  });
  const road = new THREE.Mesh(
    ribbon(track, sampleY, i => wall(-1).points[i].offset, i => wall(1).points[i].offset, 0, 0, 12),
    roadMat,
  );
  group.add(road);

  // 2. Light-concrete urban kerb / gutter apron where the road meets each barrier (1 merged draw call)
  const bb = RENDER.barrierBrightness;
  const kerbMat = new THREE.MeshStandardMaterial({
    map: kerbTexture(),
    color: new THREE.Color(bb, bb, bb),
    roughness: 0.86,
    metalness: 0.04,
  });
  const KERB_W = 0.4;
  const kerbGeos: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const run = wall(side);
    const lat = (i: number) => run.points[i].offset;
    const latIn = (i: number) => run.points[i].offset - side * KERB_W;
    // Left (-1): outer -> inner gives upward + road-facing normal; Right (+1): inner -> outer gives upward + road-facing normal.
    if (side === -1) {
      kerbGeos.push(ribbon(track, sampleY, lat, latIn, 0.085, 0.012, 8));
    } else {
      kerbGeos.push(ribbon(track, sampleY, latIn, lat, 0.012, 0.085, 8));
    }
  }
  group.add(new THREE.Mesh(mergeGeometries(kerbGeos), kerbMat));

  // 3. Painted daylight street markings (sub-bloom): amber-yellow left edge + merged white right edge & lane dashes (2 draw calls)
  const mb = RENDER.markingBrightness;
  const yellowMarkMat = new THREE.MeshBasicMaterial({
    color: glow(EDGE_YELLOW, mb),
    side: THREE.DoubleSide,
  });
  const whiteMarkMat = new THREE.MeshBasicMaterial({
    color: glow(MARKING_WHITE, mb),
    side: THREE.DoubleSide,
  });
  group.add(new THREE.Mesh(ribbon(track, sampleY, i => -left(i) + 0.3, i => -left(i) + 0.56, 0.018, 0.018), yellowMarkMat));

  const whiteMarkGeos: THREE.BufferGeometry[] = [
    ribbon(track, sampleY, i => right(i) - 0.56, i => right(i) - 0.3, 0.018, 0.018),
  ];
  const dashEvery = Math.round(9 / track.ds);
  const dash = (i: number) =>
    track.sampleS ? Math.floor(track.sampleS[i] / 9) % 2 === 0 : Math.floor(i / dashEvery) % 2 === 0;
  if (!track.sampleS) {
    // Preserve the legacy painted thirds and its exact dash phase.
    for (const lane of [(i: number) => -left(i) / 3, (i: number) => right(i) / 3]) {
      whiteMarkGeos.push(ribbon(track, sampleY, i => lane(i) - 0.11, i => lane(i) + 0.11, 0.018, 0.018, 1, dash));
    }
  } else {
    // A separator exists only between adjacent physical lane IDs on this section.
    const pairs = new Map<string, readonly [string, string]>();
    for (let i = 0; i < track.n; i++) {
      const lanes = track.sectionAt(i, section).lanes;
      for (let k = 1; k < lanes.length; k++) {
        pairs.set(`${lanes[k - 1].id}/${lanes[k].id}`, [lanes[k - 1].id, lanes[k].id]);
      }
    }
    for (const [a, b] of pairs.values()) {
      const centre = (i: number): number | undefined => {
        const lanes = track.sectionAt(i, section).lanes;
        const k = lanes.findIndex(l => l.id === a);
        return k >= 0 && lanes[k + 1]?.id === b ? (lanes[k].centre + lanes[k + 1].centre) / 2 : undefined;
      };
      const keep = (i: number) => dash(i) && centre(i) !== undefined && centre((i + 1) % track.n) !== undefined;
      whiteMarkGeos.push(ribbon(track, sampleY, i => centre(i)! - 0.11, i => centre(i)! + 0.11, 0.018, 0.018, 1, keep));
    }
  }
  group.add(new THREE.Mesh(mergeGeometries(whiteMarkGeos), whiteMarkMat));

  // 4. Daylight precast concrete Jersey barriers:
  //    - 2 collider-aligned inner faces keeping emissive 0x0a0418 (emissiveIntensity 0) for testTrack.test.ts
  //    - 1 merged concrete top coping + sloped outer back wall
  //    - 1 merged vertex-coloured thin cyan (left) / magenta (right) accent line
  const concreteTex = barrierTexture();
  const wallInnerMat = new THREE.MeshStandardMaterial({
    map: concreteTex,
    color: new THREE.Color(bb, bb, bb),
    emissive: 0x0a0418,
    emissiveIntensity: 0,
    roughness: 0.86,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const wallBodyMat = new THREE.MeshStandardMaterial({
    map: concreteTex,
    color: new THREE.Color(bb * 0.98, bb * 0.98, bb),
    roughness: 0.88,
    metalness: 0.04,
  });
  const wg = RENDER.wallNeonGlow;
  const wallAccentMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    color: new THREE.Color(wg, wg, wg),
    side: THREE.DoubleSide,
    visible: wg > 0.01,
  });

  const TOP_W = 0.38;
  const BASE_W = 0.56;
  const barrierBodyGeos: THREE.BufferGeometry[] = [];
  const accentGeos: THREE.BufferGeometry[] = [];
  for (const [side, hex] of [
    [-1, CYAN],
    [1, MAGENTA],
  ] as const) {
    const run = wall(side);
    const lat = (i: number) => run.points[i].offset;
    const latTopOut = (i: number) => run.points[i].offset + side * TOP_W;
    const latBaseOut = (i: number) => run.points[i].offset + side * BASE_W;

    // Exact collider-aligned inner concrete face (2 meshes: side -1, then side +1)
    group.add(new THREE.Mesh(ribbon(track, sampleY, lat, lat, 0, H, 8), wallInnerMat));

    // Solid concrete top coping (+UP normal) and sloped outer Jersey back (outward normal)
    if (side === -1) {
      barrierBodyGeos.push(ribbon(track, sampleY, latTopOut, lat, H, H, 8));
      barrierBodyGeos.push(ribbon(track, sampleY, latBaseOut, latTopOut, 0, H, 8));
    } else {
      barrierBodyGeos.push(ribbon(track, sampleY, lat, latTopOut, H, H, 8));
      barrierBodyGeos.push(ribbon(track, sampleY, latTopOut, latBaseOut, H, 0, 8));
    }

    // One thin cyan/magenta accent line recessed near the upper concrete lip (2.5 cm inward to avoid z-fighting)
    const stripGeo = ribbon(
      track,
      sampleY,
      i => lat(i) - side * 0.025,
      i => lat(i) - side * 0.025,
      H - 0.16,
      H - 0.11,
    );
    accentGeos.push(tintGeometry(stripGeo, new THREE.Color(hex)));
  }
  group.add(new THREE.Mesh(mergeGeometries(barrierBodyGeos), wallBodyMat));
  group.add(new THREE.Mesh(mergeGeometries(accentGeos, true), wallAccentMat));

  // 5. Urban barrier reflector delineators every 10 m (2 instanced draw calls replacing marker posts)
  const delinIndices: number[] = [];
  if (track.sampleS) {
    let nextS = 0;
    for (let i = 0; i < track.n; i++) {
      if (track.sampleS[i] >= nextS) {
        delinIndices.push(i);
        nextS = Math.floor(track.sampleS[i] / 10) * 10 + 10;
      }
    }
  } else {
    const step = Math.max(1, Math.round(10 / track.ds));
    for (let i = 0; i < track.n; i += step) delinIndices.push(i);
  }
  const delinCount = delinIndices.length * 2;
  const housingMat = new THREE.MeshStandardMaterial({ color: 0x3b4352, roughness: 0.48, metalness: 0.42 });
  const rfb = RENDER.reflectorBrightness;
  const reflectorMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(rfb, rfb, rfb),
    visible: rfb > 0.01,
  });
  const housings = new THREE.InstancedMesh(new THREE.BoxGeometry(0.055, 0.14, 0.42), housingMat, delinCount);
  const reflectors = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.075, 0.32), reflectorMat, delinCount);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scale = new THREE.Vector3(1, 1, 1);
  const colAmber = new THREE.Color(REFLECTOR_AMBER);
  const colWhite = new THREE.Color(REFLECTOR_WHITE);
  let c = 0;
  for (const i of delinIndices) {
    const yaw = Math.atan2(track.tx[i], track.tz[i]);
    q.setFromAxisAngle(up, yaw);
    const y = sampleY[i] + 0.74;
    for (const side of [-1, 1] as const) {
      const wallOffset = wall(side).points[i].offset;
      const hLat = wallOffset - side * 0.026;
      const rLat = wallOffset - side * 0.044;
      housings.setMatrixAt(c, m.compose(pos.set(track.px[i] - track.tz[i] * hLat, y, track.pz[i] + track.tx[i] * hLat), q, scale));
      reflectors.setMatrixAt(c, m.compose(pos.set(track.px[i] - track.tz[i] * rLat, y, track.pz[i] + track.tx[i] * rLat), q, scale));
      reflectors.setColorAt(c, side === -1 ? colAmber : colWhite);
      c++;
    }
  }
  housings.count = c;
  reflectors.count = c;
  group.add(housings);
  group.add(reflectors);

  // 6. Single daylight Start/Finish gantry at track.startS (styled to match cityProps.ts highway gantries)
  const gantry = buildStartGantry(track);
  group.add(gantry.group);

  // 7. Start/finish checker strip on the asphalt (sub-bloom)
  const sp = track.sampleAt(track.startS, createSection());
  const checkerMat = new THREE.MeshBasicMaterial({
    map: checkerTexture(),
    color: new THREE.Color(mb, mb, mb),
  });
  const startStrip = new THREE.Mesh(new THREE.PlaneGeometry(sp.leftWidth + sp.rightWidth, 3), checkerMat);
  startStrip.rotation.order = 'YXZ';
  startStrip.rotation.set(-Math.PI / 2, Math.atan2(sp.tx, sp.tz), 0);
  const centre = (sp.rightWidth - sp.leftWidth) / 2;
  startStrip.position.set(sp.x - sp.tz * centre, sp.position.y + 0.025, sp.z + sp.tx * centre);
  group.add(startStrip);

  trackRefs = {
    road: roadMat,
    yellowMark: yellowMarkMat,
    whiteMark: whiteMarkMat,
    checker: checkerMat,
    wallInner: wallInnerMat,
    wallBody: wallBodyMat,
    kerb: kerbMat,
    wallAccent: wallAccentMat,
    reflectors: reflectorMat,
    gantrySign: gantry.signMat,
    gantryRail: gantry.railMat,
  };
  return group;
}

/** Coloured box helper for merging multi-colour emissive elements into one draw call. */
function coloredBox(x: number, y: number, z: number, sx: number, sy: number, sz: number, color: THREE.Color) {
  return tintGeometry(new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z), color);
}

/**
 * Single daylight urban Start/Finish gantry at `track.startS` matching cityProps.ts green highway gantries:
 * brushed steel double-chord truss, emerald-green checker/START-FINISH signboard, five start-light pods,
 * and a thin under-truss accent rail (4 lightweight draw calls total).
 */
function buildStartGantry(track: Track) {
  const p = track.sampleAt(track.startS, createSection());
  const g = new THREE.Group();
  g.position.set(p.x, p.position.y, p.z);
  g.rotation.y = Math.atan2(p.tx, p.tz);

  // Local +X is LEFT of travel direction, local -X is RIGHT.
  const leftBarrier = p.leftBarrier ? Math.abs(p.leftBarrier.offset) : p.leftWidth + 0.4;
  const rightBarrier = p.rightBarrier ? Math.abs(p.rightBarrier.offset) : p.rightWidth + 0.4;
  const leftSpan = leftBarrier + 1.3;
  const rightSpan = rightBarrier + 1.3;
  const span = leftSpan + rightSpan;
  const centre = (leftSpan - rightSpan) / 2;
  const H = 9.8;

  // 1. Sunlit brushed-steel portal columns, concrete plinths, double-chord overhead truss & web struts (1 merged draw call)
  const steelGeos: THREE.BufferGeometry[] = [];
  for (const x of [-rightSpan, leftSpan]) {
    steelGeos.push(new THREE.BoxGeometry(0.82, H, 0.82).translate(x, H / 2, 0));
    steelGeos.push(new THREE.BoxGeometry(1.28, 0.6, 1.28).translate(x, 0.3, 0));
    steelGeos.push(new THREE.BoxGeometry(1.06, 0.42, 1.06).translate(x, H - 0.85, 0));
  }
  // Upper & lower horizontal truss chords
  const lowerChordY = H - 1.15;
  steelGeos.push(new THREE.BoxGeometry(span + 1.1, 0.36, 0.7).translate(centre, H, 0));
  steelGeos.push(new THREE.BoxGeometry(span + 0.9, 0.32, 0.7).translate(centre, lowerChordY, 0));
  // Vertical & diagonal truss web struts
  const bays = Math.max(6, Math.round(span / 3.0));
  const bayW = span / bays;
  const diagLen = Math.hypot(bayW * 0.88, 1.08);
  const diagAngle = Math.atan2(1.08, bayW * 0.88);
  for (let k = 1; k < bays; k++) {
    const sx = -rightSpan + bayW * k;
    steelGeos.push(new THREE.BoxGeometry(0.18, 1.15, 0.5).translate(sx, H - 0.575, 0));
  }
  for (let k = 0; k < bays; k++) {
    const mx = -rightSpan + bayW * (k + 0.5);
    const dir = k % 2 === 0 ? 1 : -1;
    steelGeos.push(
      new THREE.BoxGeometry(diagLen, 0.12, 0.15)
        .rotateZ(dir * diagAngle)
        .translate(mx, H - 0.575, 0.23),
    );
    steelGeos.push(
      new THREE.BoxGeometry(diagLen, 0.12, 0.15)
        .rotateZ(-dir * diagAngle)
        .translate(mx, H - 0.575, -0.23),
    );
  }
  // Signboard hangs cleanly below the lower truss chord (6.0 m road clearance, 100% unobstructed)
  const boardW = Math.min(13.2, span * 0.5);
  const boardH = 2.45;
  const boardY = lowerChordY - 0.22 - boardH / 2;
  steelGeos.push(new THREE.BoxGeometry(boardW + 0.44, boardH + 0.28, 0.28).translate(centre, boardY, 0));
  // Steel hanger brackets linking the signboard frame up to the lower truss chord
  for (const hx of [centre - boardW * 0.35, centre + boardW * 0.35]) {
    steelGeos.push(new THREE.BoxGeometry(0.24, 0.42, 0.44).translate(hx, lowerChordY - 0.2, 0));
  }

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x9aa8bc, metalness: 0.52, roughness: 0.36 });
  g.add(new THREE.Mesh(mergeGeometries(steelGeos), steelMat));

  // 2. Emerald highway-green Start/Finish signboard matching cityProps.ts (1 draw call, sub-bloom)
  const gsb = RENDER.gantrySignBrightness;
  const signMat = new THREE.MeshBasicMaterial({
    map: startSignTexture(),
    color: new THREE.Color(gsb, gsb, gsb),
  });
  const sign = new THREE.Mesh(new THREE.BoxGeometry(boardW, boardH, 0.36), signMat);
  sign.position.set(centre, boardY, 0);
  g.add(sign);

  // 3. Five crisp glowing racing-red start-light pods protruding on both faces of the board (1 merged draw call)
  const lightGeos: THREE.BufferGeometry[] = [];
  const redCol = glow(0xff2846, 1.55);
  const podY = boardY - boardH * 0.265;
  for (let k = 0; k < 5; k++) {
    const lx = centre + ((k - 2) * (boardW * 60)) / 512;
    lightGeos.push(coloredBox(lx, podY, 0, boardW * 0.048, 0.24, 0.44, redCol));
  }
  g.add(new THREE.Mesh(mergeGeometries(lightGeos, true), new THREE.MeshBasicMaterial({ vertexColors: true })));

  // 4. Thin under-truss cyan accent rail on flanking wings + column edge trims (zero overlap with signboard; 1 draw call)
  const railGeos: THREE.BufferGeometry[] = [
    coloredBox(leftSpan - 0.44, H * 0.46, 0, 0.07, H * 0.72, 0.12, new THREE.Color(CYAN)),
    coloredBox(-rightSpan + 0.44, H * 0.46, 0, 0.07, H * 0.72, 0.12, new THREE.Color(MAGENTA)),
  ];
  const wingGap = boardW / 2 + 0.3;
  const leftWingStart = centre + wingGap;
  const leftWingEnd = leftSpan - 0.45;
  if (leftWingEnd - leftWingStart > 0.4) {
    railGeos.push(
      coloredBox((leftWingStart + leftWingEnd) / 2, lowerChordY - 0.22, 0, leftWingEnd - leftWingStart, 0.1, 0.14, new THREE.Color(CYAN)),
    );
  }
  const rightWingStart = -rightSpan + 0.45;
  const rightWingEnd = centre - wingGap;
  if (rightWingEnd - rightWingStart > 0.4) {
    railGeos.push(
      coloredBox((rightWingStart + rightWingEnd) / 2, lowerChordY - 0.22, 0, rightWingEnd - rightWingStart, 0.1, 0.14, new THREE.Color(CYAN)),
    );
  }
  const wg = RENDER.wallNeonGlow;
  const railMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    color: new THREE.Color(wg, wg, wg),
    visible: wg > 0.01,
  });
  g.add(new THREE.Mesh(mergeGeometries(railGeos, true), railMat));

  return { group: g, signMat, railMat };
}
