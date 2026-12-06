import * as THREE from 'three';
import { RENDER } from '../render/renderConfig';
import { TRACK } from './trackConfig';
import { Track } from './Track';
import { createSection } from './route';

const CYAN = 0x00d8ff;
const MAGENTA = 0xff36c6;
const EDGE_YELLOW = 0xf5c038;
const MARKING_WHITE = 0xf0f4fa;

interface TrackMaterialRefs {
  road: THREE.MeshStandardMaterial;
  wallStrips: { mat: THREE.MeshBasicMaterial; hex: number; scale: number }[];
}
let trackRefs: TrackMaterialRefs | null = null;

/** Pushes live daylight road & accent tuning from RENDER without rebuilding track geometry. */
export function refreshTrackMaterials() {
  if (!trackRefs) return;
  trackRefs.road.color.setRGB(RENDER.roadBrightness, RENDER.roadBrightness, RENDER.roadBrightness);
  trackRefs.road.roughness = RENDER.roadRoughness;
  for (const s of trackRefs.wallStrips) {
    s.mat.color.copy(glow(s.hex, RENDER.wallNeonGlow * s.scale));
  }
}

/** HDR colour (values > 1) so bloom picks it up. */
export function glow(hex: number, intensity: number) {
  return new THREE.Color(hex).multiplyScalar(intensity);
}

/**
 * Builds a strip that follows the track between two lateral offsets/heights.
 * `keep(i)` can drop segments (dashed lines).
 */
function ribbon(
  track: Track,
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
    pos.push(track.px[k] - track.tz[k] * lat, y, track.pz[k] + track.tx[k] * lat);
    uv.push(u, (track.sampleS ? (i < n ? track.sampleS[i] : track.length) : i * track.ds) / vScale);
    return pos.length / 3 - 1;
  };
  for (let i = 0; i < n; i++) {
    if (keep && !keep(i)) continue;
    const a0 = vert(i, latA, yA, 0);
    const b0 = vert(i, latB, yB, 1);
    const a1 = vert(i + 1, latA, yA, 0);
    const b1 = vert(i + 1, latB, yB, 1);
    idx.push(a0, b0, a1, b0, b1, a1); // CCW seen from above / from the road side
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function roadTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  // Deterministic PRNG (uses only fillRect/beginPath/moveTo/lineTo/stroke for testTrack.test.ts stub)
  let s = 20261206;
  const rnd = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  // Neutral-warm sunlit charcoal-grey city asphalt (high contrast for white/yellow markings & cars)
  g.fillStyle = '#535359';
  g.fillRect(0, 0, 512, 512);
  // Subtle longitudinal brushed tyre-wear lanes & specular sheen tracks
  for (let i = 0; i < 12; i++) {
    g.fillStyle = i % 2 ? 'rgba(255, 255, 255, 0.032)' : 'rgba(24, 24, 30, 0.065)';
    g.fillRect(i * 42 + 6, 0, 22, 512);
  }
  // Fine neutral asphalt aggregate micro-grain + longitudinal micro-streaks
  for (let i = 0; i < 18000; i++) {
    const v = 72 + Math.floor(rnd() * 22);
    g.fillStyle = `rgb(${v},${v},${v + 3})`;
    g.fillRect(rnd() * 512, rnd() * 512, 1, 1 + Math.floor(rnd() * 4));
  }
  // Subtle realistic transverse paving expansion seams every 6 m (road-level speed rhythm)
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

export function buildTrackMesh(track: Track): THREE.Group {
  const group = new THREE.Group();
  const section = createSection();
  const left = (i: number) => track.sectionAt(i, section).leftWidth;
  const right = (i: number) => track.sectionAt(i, section).rightWidth;
  const wall = (side: 1 | -1) => track.barriers.find(run => run.side === side)!;
  const H = TRACK.wallHeight;
  const wallStrips: { mat: THREE.MeshBasicMaterial; hex: number; scale: number }[] = [];

  // Road (satin sunlit charcoal-slate asphalt; lower metalness keeps it grounded instead of baby-blue)
  const roadMat = new THREE.MeshStandardMaterial({
    map: roadTexture(),
    color: new THREE.Color(RENDER.roadBrightness, RENDER.roadBrightness, RENDER.roadBrightness),
    roughness: RENDER.roadRoughness,
    metalness: 0.1,
  });
  const road = new THREE.Mesh(
    ribbon(track, i => wall(-1).points[i].offset, i => wall(1).points[i].offset, 0, 0, 12),
    roadMat,
  );
  group.add(road);

  // Painted street markings (sub-bloom daylight yellow/white lines)
  const lineMat = (hex: number, k: number) =>
    new THREE.MeshBasicMaterial({ color: glow(hex, k), side: THREE.DoubleSide });
  group.add(new THREE.Mesh(ribbon(track, i => -left(i) + 0.3, i => -left(i) + 0.7, 0.02, 0.02), lineMat(EDGE_YELLOW, 0.96)));
  group.add(new THREE.Mesh(ribbon(track, i => right(i) - 0.7, i => right(i) - 0.3, 0.02, 0.02), lineMat(MARKING_WHITE, 0.96)));
  const dashEvery = Math.round(9 / track.ds);
  const dash = (i: number) => track.sampleS
    ? Math.floor(track.sampleS[i] / 9) % 2 === 0
    : Math.floor(i / dashEvery) % 2 === 0;
  const laneMat = lineMat(MARKING_WHITE, 0.94);
  if (!track.sampleS) {
    // Preserve the legacy painted thirds and its exact dash phase.
    for (const lane of [(i: number) => -left(i) / 3, (i: number) => right(i) / 3]) {
      group.add(new THREE.Mesh(ribbon(track, i => lane(i) - 0.15, i => lane(i) + 0.15, 0.02, 0.02, 1, dash), laneMat));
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
      group.add(new THREE.Mesh(ribbon(track, i => centre(i)! - 0.15, i => centre(i)! + 0.15, 0.02, 0.02, 1, keep), laneMat));
    }
  }

  // Walls (sunlit concrete barriers, double-sided; emissive hex 0x0a0418 retained for testTrack.test.ts)
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xb0b8c6,
    emissive: 0x0a0418,
    roughness: 0.85,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: 0x8692a6,
    metalness: 0.76,
    roughness: 0.24,
  });
  for (const [side, hex] of [
    [-1, CYAN],
    [1, MAGENTA],
  ] as const) {
    const run = wall(side);
    const lat = (i: number) => run.points[i].offset;
    group.add(new THREE.Mesh(ribbon(track, lat, lat, 0, H), wallMat));
    const accentMat = lineMat(hex, RENDER.wallNeonGlow);
    wallStrips.push({ mat: accentMat, hex, scale: 1 });
    group.add(new THREE.Mesh(ribbon(track, i => lat(i) - side * 0.02, i => lat(i) - side * 0.02, 0.28, 0.38), accentMat));

    // Brushed sunlit steel guardrail along the top of the concrete barrier
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < track.n; i += 4) {
      pts.push(new THREE.Vector3(run.points[i].x, H, run.points[i].z));
    }
    const tubeCurve = new THREE.CatmullRomCurve3(pts, true);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(tubeCurve, track.n, 0.12, 6, true), railMat));
  }

  // Wall delineator posts every 10 m — crisp daytime speed cue
  const step = Math.round(10 / track.ds);
  const count = Math.ceil(track.n / step) * 2;
  const posts = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.18, H * 0.75, 0.5),
    new THREE.MeshStandardMaterial({ color: 0xeaf0f8, roughness: 0.45, metalness: 0.12 }),
    count,
  );
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  let c = 0;
  for (let i = 0; i < track.n; i += step) {
    const yaw = Math.atan2(track.tx[i], track.tz[i]);
    q.setFromAxisAngle(up, yaw);
    for (const side of [-1, 1] as const) {
      const lat = side * (Math.abs(wall(side).points[i].offset) - 0.1);
      m.compose(
        new THREE.Vector3(track.px[i] - track.tz[i] * lat, H * 0.55, track.pz[i] + track.tx[i] * lat),
        q,
        new THREE.Vector3(1, 1, 1),
      );
      posts.setMatrixAt(c++, m);
    }
  }
  posts.count = c;
  group.add(posts);

  // Arches across the track (sunlit steel frames with controlled cyan/magenta accents)
  const archCount = Math.floor(track.length / TRACK.archSpacing);
  for (let a = 0; a < archCount; a++) {
    const s = track.startS + (a * track.length) / archCount;
    group.add(buildArch(track, s, a === 0 ? CYAN : a % 2 ? MAGENTA : CYAN, a === 0, wallStrips));
  }

  // Start/finish checker strip (sunlit painted tarmac, below bloom threshold)
  const sp = track.sampleAt(track.startS, createSection());
  const startStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(sp.leftWidth + sp.rightWidth, 3),
    new THREE.MeshBasicMaterial({ map: checkerTexture(), color: new THREE.Color(0.95, 0.95, 0.95) }),
  );
  startStrip.rotation.order = 'YXZ';
  startStrip.rotation.set(-Math.PI / 2, Math.atan2(sp.tx, sp.tz), 0);
  const centre = (sp.rightWidth - sp.leftWidth) / 2;
  startStrip.position.set(sp.x - sp.tz * centre, 0.03, sp.z + sp.tx * centre);
  group.add(startStrip);

  trackRefs = { road: roadMat, wallStrips };
  return group;
}

function buildArch(
  track: Track,
  s: number,
  hex: number,
  isStart: boolean,
  wallStrips: { mat: THREE.MeshBasicMaterial; hex: number; scale: number }[],
) {
  const p = track.sampleAt(s, createSection());
  const g = new THREE.Group();
  g.position.set(p.x, 0, p.z);
  g.rotation.y = Math.atan2(p.tx, p.tz);
  const leftSpan = p.leftWidth + 1.2;
  const rightSpan = p.rightWidth + 1.2;
  const centre = (leftSpan - rightSpan) / 2;
  const height = isStart ? 10 : 8.5;
  const thick = isStart ? 0.7 : 0.45;
  const scale = isStart ? 0.96 : 0.86;
  const mat = new THREE.MeshBasicMaterial({ color: glow(hex, RENDER.wallNeonGlow * scale) });
  wallStrips.push({ mat, hex, scale });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x6c7a90, metalness: 0.56, roughness: 0.34 });
  for (const side of [-1, 1]) {
    const span = side < 0 ? rightSpan : leftSpan;
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1, height, 1), darkMat);
    pillar.position.set(side * span, height / 2, 0);
    g.add(pillar);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(thick * 0.6, height, thick * 0.6), mat);
    stripe.position.set(side * (span - 0.55), height / 2, 0);
    g.add(stripe);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(leftSpan + rightSpan + 1, 1, 1), darkMat);
  beam.position.set(centre, height, 0);
  g.add(beam);
  const beamGlow = new THREE.Mesh(new THREE.BoxGeometry(leftSpan + rightSpan, thick, thick), mat);
  beamGlow.position.set(centre, height - 0.6, 0);
  g.add(beamGlow);
  return g;
}
