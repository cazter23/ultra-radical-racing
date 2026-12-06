import * as THREE from 'three';
import { TRACK } from './trackConfig';
import { Track } from './Track';
import { createSection } from './route';

const CYAN = 0x00e5ff;
const MAGENTA = 0xff2bd6;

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
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0a0814';
  g.fillRect(0, 0, 256, 256);
  // speckle
  for (let i = 0; i < 2500; i++) {
    const v = 14 + Math.random() * 14;
    g.fillStyle = `rgb(${v},${v - 2},${v + 8})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 1.5, 1.5);
  }
  // faint cross-grid that streams past at speed
  g.strokeStyle = 'rgba(120, 80, 255, 0.18)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, 1);
  g.lineTo(256, 1);
  g.stroke();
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
      g.fillStyle = (x + y) % 2 ? '#111' : '#ddd';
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

  // Road
  const road = new THREE.Mesh(
    ribbon(track, i => wall(-1).points[i].offset, i => wall(1).points[i].offset, 0, 0, 12),
    new THREE.MeshStandardMaterial({ map: roadTexture(), roughness: 0.55, metalness: 0.4 }),
  );
  group.add(road);

  // Edge lines (glowing) and lane dashes
  const lineMat = (hex: number, k: number) =>
    new THREE.MeshBasicMaterial({ color: glow(hex, k), side: THREE.DoubleSide });
  group.add(new THREE.Mesh(ribbon(track, i => -left(i) + 0.3, i => -left(i) + 0.7, 0.02, 0.02), lineMat(CYAN, 1.5)));
  group.add(new THREE.Mesh(ribbon(track, i => right(i) - 0.7, i => right(i) - 0.3, 0.02, 0.02), lineMat(MAGENTA, 1.5)));
  const dashEvery = Math.round(9 / track.ds);
  const dash = (i: number) => track.sampleS
    ? Math.floor(track.sampleS[i] / 9) % 2 === 0
    : Math.floor(i / dashEvery) % 2 === 0;
  const laneMat = lineMat(0xb8a8ff, 0.9);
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

  // Walls (dark, double-sided) with a low glow strip
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x140c26,
    emissive: 0x0a0418,
    roughness: 0.4,
    metalness: 0.6,
    side: THREE.DoubleSide,
  });
  for (const [side, hex] of [
    [-1, CYAN],
    [1, MAGENTA],
  ] as const) {
    const run = wall(side);
    const lat = (i: number) => run.points[i].offset;
    group.add(new THREE.Mesh(ribbon(track, lat, lat, 0, H), wallMat));
    group.add(new THREE.Mesh(ribbon(track, i => lat(i) - side * 0.02, i => lat(i) - side * 0.02, 0.28, 0.38), lineMat(hex, 1.1)));

    // Neon tube along the top of the wall
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < track.n; i += 4) {
      pts.push(new THREE.Vector3(run.points[i].x, H, run.points[i].z));
    }
    const tubeCurve = new THREE.CatmullRomCurve3(pts, true);
    group.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(tubeCurve, track.n, 0.12, 6, true),
        new THREE.MeshBasicMaterial({ color: glow(hex, 2.6) }),
      ),
    );
  }

  // Wall marker posts every 10 m — strong speed cue
  const step = Math.round(10 / track.ds);
  const count = Math.ceil(track.n / step) * 2;
  const posts = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.18, H * 0.75, 0.5),
    new THREE.MeshBasicMaterial({ color: glow(0xd8ccff, 0.9) }),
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

  // Arches across the track
  const archCount = Math.floor(track.length / TRACK.archSpacing);
  for (let a = 0; a < archCount; a++) {
    const s = TRACK.startS + (a * track.length) / archCount;
    group.add(buildArch(track, s, a === 0 ? 0xffffff : a % 2 ? MAGENTA : CYAN, a === 0));
  }

  // Start/finish checker strip
  const sp = track.sampleAt(TRACK.startS, createSection());
  const startStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(sp.leftWidth + sp.rightWidth, 3),
    new THREE.MeshBasicMaterial({ map: checkerTexture(), color: glow(0xffffff, 0.8) }),
  );
  startStrip.rotation.order = 'YXZ';
  startStrip.rotation.set(-Math.PI / 2, Math.atan2(sp.tx, sp.tz), 0);
  const centre = (sp.rightWidth - sp.leftWidth) / 2;
  startStrip.position.set(sp.x - sp.tz * centre, 0.03, sp.z + sp.tx * centre);
  group.add(startStrip);

  return group;
}

function buildArch(track: Track, s: number, hex: number, isStart: boolean) {
  const p = track.sampleAt(s, createSection());
  const g = new THREE.Group();
  g.position.set(p.x, 0, p.z);
  g.rotation.y = Math.atan2(p.tx, p.tz);
  const leftSpan = p.leftWidth + 1.2;
  const rightSpan = p.rightWidth + 1.2;
  const centre = (leftSpan - rightSpan) / 2;
  const height = isStart ? 10 : 8.5;
  const thick = isStart ? 0.7 : 0.45;
  const mat = new THREE.MeshBasicMaterial({ color: glow(hex, isStart ? 2 : 2.4) });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x110a1e, metalness: 0.7, roughness: 0.3 });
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
