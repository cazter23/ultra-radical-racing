import * as THREE from 'three';
import { TRACK } from './trackConfig';
import { Track } from './Track';
import { createSection } from './route';
import {
  buildStartCheckerStrip,
  buildStartGantry,
  createStreetMaterials,
  CYAN,
  MAGENTA,
  mergeGeometries,
  REFLECTOR_AMBER,
  REFLECTOR_WHITE,
  refreshTrackMaterials,
  setTrackMaterialRefs,
  tintGeometry,
} from './streetStyle';

export { glow } from '../render/glow';
export { refreshTrackMaterials };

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

  const mats = createStreetMaterials();
  mats.barrierTrimMat.dispose();
  mats.accentMarkMat.dispose();
  mats.catEyeMat.dispose();

  // 1. Road surface (must remain group.children[0] with collider-aligned edge vertices for testTrack.test.ts)
  const road = new THREE.Mesh(
    ribbon(track, sampleY, i => wall(-1).points[i].offset, i => wall(1).points[i].offset, 0, 0, 12),
    mats.roadMat,
  );
  road.geometry.setAttribute('uv1', road.geometry.getAttribute('uv').clone());
  road.userData.noShadowCast = true;
  group.add(road);

  // 2. Light-concrete urban kerb / gutter apron where the road meets each barrier (1 merged draw call)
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
  const kerbs = new THREE.Mesh(mergeGeometries(kerbGeos), mats.kerbMat);
  kerbs.userData.noShadowCast = true;
  group.add(kerbs);

  // 3. Painted daylight street markings (sub-bloom): amber-yellow left edge + merged white right edge & lane dashes (2 draw calls)
  group.add(new THREE.Mesh(ribbon(track, sampleY, i => -left(i) + 0.3, i => -left(i) + 0.56, 0.018, 0.018), mats.yellowMarkMat));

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
  group.add(new THREE.Mesh(mergeGeometries(whiteMarkGeos), mats.whiteMarkMat));

  // 4. Daylight precast concrete Jersey barriers:
  //    - 2 collider-aligned inner faces keeping emissive 0x0a0418 (emissiveIntensity 0) for testTrack.test.ts
  //    - 1 merged concrete top coping + sloped outer back wall
  //    - 1 merged vertex-coloured thin cyan (left) / magenta (right) accent line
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
    group.add(new THREE.Mesh(ribbon(track, sampleY, lat, lat, 0, H, 8), mats.wallInnerMat!));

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
  group.add(new THREE.Mesh(mergeGeometries(barrierBodyGeos), mats.wallBodyMat));
  group.add(new THREE.Mesh(mergeGeometries(accentGeos, true), mats.wallAccentMat));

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
  const housings = new THREE.InstancedMesh(new THREE.BoxGeometry(0.055, 0.14, 0.42), mats.housingMat, delinCount);
  const reflectors = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.075, 0.32), mats.reflectorMat, delinCount);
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
  housings.computeBoundingSphere();
  reflectors.computeBoundingSphere();
  group.add(housings);
  group.add(reflectors);

  // 6. Single daylight Start/Finish gantry at track.startS (styled to match cityProps.ts highway gantries)
  const sp = track.sampleAt(track.startS, createSection());
  const gantry = buildStartGantry(sp);
  group.add(gantry.group);

  // 7. Start/finish checker strip on the asphalt (sub-bloom)
  group.add(buildStartCheckerStrip(sp, mats.checkerMat));

  setTrackMaterialRefs({
    road: mats.roadMat,
    yellowMark: mats.yellowMarkMat,
    whiteMark: mats.whiteMarkMat,
    checker: mats.checkerMat,
    wallInner: mats.wallInnerMat!,
    wallBody: mats.wallBodyMat,
    kerb: mats.kerbMat,
    wallAccent: mats.wallAccentMat,
    reflectors: mats.reflectorMat,
    gantrySign: gantry.signMat,
    gantryRail: gantry.railMat,
  });
  return group;
}
