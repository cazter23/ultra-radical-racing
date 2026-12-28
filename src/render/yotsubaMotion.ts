// Dynamic golden-hour motion rig for Course 5 ("Yotsuba Metro Circuit", `c5-yotsuba-metro`):
// - Dual-direction commuter trains gliding through the S2 sunken trench alongside `trenchLower`
//   (timed to meet the driver around t ~ 13-17 s on Lap 1, clear of both road lanes and `arcadeUpper`)
// - Animated golden-hour station departure tickers mounted in S0 Concourse & S3 Central Station
// - Subtle concourse banner sway flanking `s0Concourse`
// Visual only, Node-safe, zero per-frame allocations, clean GPU disposal via `disposeCityGroup`.
import * as THREE from 'three';
import type { NetworkRoute } from '../track/NetworkRoute';
import { edgeFrame } from './cityPlanning';
import { Harbour } from './harbourArt';
import { laterLapFactor, type RacePresentation } from './racePresentation';
import type { TransitRig } from './transitArt';
import {
  headingOf,
  sampleTrenchRailPath,
  YOTSUBA_BANNER_ZS,
  YOTSUBA_PALETTE as P,
  YOTSUBA_TRENCH_TRACK_LATS,
} from './districtPasses/yotsubaCommon';
import { computeCathedralBridgeSpec } from './districtPasses/yotsubaScenes';

interface PathSeg {
  x0: number;
  y0: number;
  z0: number;
  dx: number;
  dy: number;
  dz: number;
  len: number;
  dStart: number;
  yaw: number;
  pitch: number;
}

function compilePath(pts: readonly (readonly [number, number, number])[]) {
  const segs: PathSeg[] = [];
  let total = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0, z0] = pts[i];
    const [x1, y1, z1] = pts[i + 1];
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const horiz = Math.hypot(dx, dz) || 1;
    const len = Math.hypot(dx, dy, dz) || 1;
    segs.push({
      x0,
      y0,
      z0,
      dx,
      dy,
      dz,
      len,
      dStart: total,
      yaw: Math.atan2(dx, dz),
      pitch: -Math.atan2(dy, horiz),
    });
    total += len;
  }
  return { segs, total };
}

function samplePathInto(
  path: { segs: PathSeg[]; total: number },
  dist: number,
  outPos: THREE.Vector3,
  outAngles: { yaw: number; pitch: number },
): void {
  const d = Math.max(0, Math.min(path.total, dist));
  for (let i = 0; i < path.segs.length; i++) {
    const s = path.segs[i];
    if (d <= s.dStart + s.len || i === path.segs.length - 1) {
      const f = (d - s.dStart) / s.len;
      outPos.set(s.x0 + s.dx * f, s.y0 + s.dy * f, s.z0 + s.dz * f);
      outAngles.yaw = s.yaw;
      outAngles.pitch = s.pitch;
      return;
    }
  }
}

function buildCommuterCarGeo(isLead: boolean, low: boolean): THREE.BufferGeometry {
  const h = new Harbour();
  // Brushed stainless steel Yotsuba Metro commuter EMU car (2.9 m wide x 3.4 m tall x 14.6 m long)
  h.box(0, 0.42, 0, 2.35, 0.52, 13.8, P.steelDark); // bogie undercarriage
  h.box(0, 1.98, 0, 2.86, 2.65, 14.6, P.trainSteel); // stainless body shell
  h.box(0, 1.48, 0, 2.92, 0.36, 14.64, P.trainStripe); // signature golden-hour livery waist band
  h.box(0, 2.35, 0, 2.90, 0.96, 12.6, P.warmWindow); // warm backlit passenger saloon windows
  h.box(0, 3.38, 0, 2.68, 0.24, 14.2, P.trainRoof); // roof shell
  // Vertical carriage sliding-door seams & passenger silhouettes inside lit golden-hour saloon windows
  for (const dz of [-4.6, -1.5, 1.5, 4.6]) {
    h.box(0, 2.02, dz, 2.94, 2.15, 0.16, P.steelDark);
    if (!low) {
      h.box(0, 2.28, dz + 0.72, 2.93, 0.62, 0.34, P.slateDeep);
    }
  }
  if (!low) {
    h.box(0, 3.60, -2.6, 1.65, 0.26, 3.2, P.steelBrushed); // roof HVAC unit
    h.box(0, 3.60, 2.6, 1.65, 0.26, 3.2, P.steelBrushed);
    // Diamond commuter pantograph arm reaching up toward the catenary wire
    h.beam([0, 3.55, -0.5], [0, 4.35, 0.4], 0.08, P.steelDark);
    h.beam([0, 4.35, 0.4], [0, 4.82, -0.2], 0.08, P.steelDark);
    h.box(0, 4.84, -0.2, 1.45, 0.08, 0.14, P.brassTrim);
  }
  if (isLead) {
    // Sloped cab nose + dual warm LED headlamps on +Z
    h.box(0, 2.1, 7.35, 2.75, 2.1, 0.32, P.slateDeep);
    h.box(-0.82, 1.28, 7.52, 0.46, 0.28, 0.14, P.amberGlow);
    h.box(0.82, 1.28, 7.52, 0.46, 0.28, 0.14, P.amberGlow);
    h.box(0, 2.95, 7.5, 1.85, 0.34, 0.12, P.tealAccent);
  }
  return h.finish().geometry;
}

/** Node-safe seamless LED departure-board DataTexture (scrolls smoothly along U). */
function createDepartureTickerTexture(): THREE.DataTexture {
  const w = 256;
  const h = 64;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4;
      const border = y < 5 || y >= h - 5;
      const cellX = x % 16;
      const block = Math.floor(x / 16);
      // Warm amber LED departure readout blocks + cyan express platform code
      const onRow =
        (y >= 13 && y <= 24 && ((block * 5 + 3) % 7 > 1) && cellX >= 2 && cellX <= 12) ||
        (y >= 36 && y <= 49 && ((block * 3 + 1) % 5 > 0) && cellX >= 1 && cellX <= 13);
      if (border) {
        data[k] = 240;
        data[k + 1] = 184;
        data[k + 2] = 68;
        data[k + 3] = 255;
      } else if (onRow) {
        const cyan = block % 8 === 0;
        data[k] = cyan ? 52 : 255;
        data[k + 1] = cyan ? 232 : 196;
        data[k + 2] = cyan ? 225 : 88;
        data[k + 3] = 255;
      } else {
        data[k] = 18;
        data[k + 1] = 26;
        data[k + 2] = 38;
        data[k + 3] = 255;
      }
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.5, 1);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** Builds one merged mesh holding all 3 station departure tickers anchored to S0/S3 structures. */
function buildDepartureTickersGeo(route: NetworkRoute): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  const appendBoard = (cx: number, cy: number, cz: number, yaw: number, w: number, h: number) => {
    const hw = w * 0.5;
    const hh = h * 0.5;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const base = pos.length / 3;
    const corners: readonly [number, number, number, number][] = [
      [-hw, -hh, 0, 0],
      [hw, -hh, 1, 0],
      [hw, hh, 1, 1],
      [-hw, hh, 0, 1],
    ];
    for (const [lx, ly, u, v] of corners) {
      pos.push(cx + lx * c, cy + ly, cz - lx * s);
      uv.push(u, v);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  // 1. Overhead hanging LED departure board inside S0 Glass Concourse (`z = -128` arch)
  appendBoard(0, 11.6, -127.6, Math.PI, 7.6, 0.96);
  // 2. Second S0 concourse LED ticker at North exit portal (`z = -168`)
  appendBoard(0, 7.75, -167.5, Math.PI, 7.2, 0.88);
  // 3. Yotsuba Central Station canopy LED ticker facing S3 hairpin drivers
  const s3 = route.edgeById('s3StationHairpin');
  if (s3) {
    const fMid = edgeFrame(s3, s3.length * 0.5, 0.56, 0.56);
    const lat = fMid.rightOuter + 5.6;
    const bx = fMid.x + fMid.rx * lat;
    const bz = fMid.z + fMid.rz * lat;
    appendBoard(bx, 5.2, bz, headingOf(fMid.tx, fMid.tz) - Math.PI * 0.5, 8.4, 0.96);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

/**
 * Builds the Yotsuba Metro Circuit golden-hour motion rig:
 * dual-direction S2 trench commuter trains, scrolling LED departure tickers, and concourse banner sway.
 */
export function createYotsubaMotionRig(group: THREE.Group, route: NetworkRoute, low: boolean): TransitRig {
  const sharedMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.36,
    metalness: 0.38,
  });

  // 1. Dual-direction commuter trains running inside the S2 sunken trench alongside `trenchLower`
  const pathNB = compilePath(sampleTrenchRailPath(route, YOTSUBA_TRENCH_TRACK_LATS[0], false));
  const pathSB = compilePath(sampleTrenchRailPath(route, YOTSUBA_TRENCH_TRACK_LATS[1], true));
  const leadGeo = buildCommuterCarGeo(true, low);
  const coachGeo = buildCommuterCarGeo(false, low);
  const carCount = low ? 2 : 3;

  const makeTrain = (label: string, firstShared: boolean) => {
    const cars: THREE.Mesh[] = [];
    for (let i = 0; i < carCount; i++) {
      const geo = i === 0 ? leadGeo : coachGeo;
      const mesh = new THREE.Mesh(geo, sharedMat);
      mesh.name = `${label} ${i + 1}`;
      if (firstShared && i === 0) mesh.userData.disposeMaterial = true;
      mesh.frustumCulled = false;
      mesh.rotation.order = 'YXZ';
      mesh.userData.noShadowCast = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      cars.push(mesh);
    }
    return cars;
  };

  const trainNB = makeTrain('Yotsuba Commuter NB', true);
  const trainSB = makeTrain('Yotsuba Commuter SB', false);

  // 1b. Elevated Railway Cathedral Express gliding across the mid-tier steel truss bridge over S3 Hairpin!
  const cathedralBridge = computeCathedralBridgeSpec(route);
  const cathedralPath = cathedralBridge
    ? compilePath([
        [
          cathedralBridge.cx - cathedralBridge.dx * cathedralBridge.halfLen,
          cathedralBridge.y + 0.62,
          cathedralBridge.cz - cathedralBridge.dz * cathedralBridge.halfLen,
        ],
        [
          cathedralBridge.cx + cathedralBridge.dx * cathedralBridge.halfLen,
          cathedralBridge.y + 0.62,
          cathedralBridge.cz + cathedralBridge.dz * cathedralBridge.halfLen,
        ],
      ])
    : null;
  const trainCathedral = cathedralPath ? makeTrain('Yotsuba Cathedral Express', false) : [];

  // 2. Animated golden-hour station departure tickers
  const tickerTex = createDepartureTickerTexture();
  const tickerMat = new THREE.MeshBasicMaterial({ map: tickerTex, side: THREE.DoubleSide });
  tickerMat.addEventListener('dispose', () => tickerTex.dispose());
  const tickerMesh = new THREE.Mesh(buildDepartureTickersGeo(route), tickerMat);
  tickerMesh.name = 'Yotsuba Departure Tickers';
  tickerMesh.userData.disposeMaterial = true;
  tickerMesh.userData.noShadowCast = true;
  group.add(tickerMesh);

  // 3. Subtle concourse banner sway along S0 Glass Concourse (`InstancedMesh`, 1 draw call)
  const bannerGeo = new THREE.BoxGeometry(0.14, 2.2, 0.78);
  const bannerMat = new THREE.MeshStandardMaterial({
    color: P.bannerCream,
    roughness: 0.72,
    metalness: 0.08,
  });
  const bannerCount = YOTSUBA_BANNER_ZS.length * 2;
  const bannersMesh = new THREE.InstancedMesh(bannerGeo, bannerMat, bannerCount);
  bannersMesh.name = 'Yotsuba Concourse Banners';
  bannersMesh.userData.disposeMaterial = true;
  bannersMesh.userData.noShadowCast = true;
  group.add(bannersMesh);

  // Pre-allocated scratch state — zero per-frame allocations
  const scratchPos = new THREE.Vector3();
  const scratchAngles = { yaw: 0, pitch: 0 };
  const scratchObj = new THREE.Object3D();

  const updateTrain = (
    cars: readonly THREE.Mesh[],
    path: { segs: PathSeg[]; total: number },
    headDist: number,
  ) => {
    for (let i = 0; i < cars.length; i++) {
      const dist = headDist - i * 15.2;
      const visible = path.total > 12 && dist >= 4 && dist <= path.total - 4;
      const mesh = cars[i];
      mesh.visible = visible;
      if (visible) {
        samplePathInto(path, dist, scratchPos, scratchAngles);
        mesh.position.copy(scratchPos);
        mesh.rotation.set(scratchAngles.pitch, scratchAngles.yaw, 0);
      }
    }
  };

  function update(time: number, presentation?: RacePresentation): void {
    const lapVar = laterLapFactor(presentation);
    const lapIdx = presentation ? Math.max(0, presentation.laterLap) : 0;

    // 1. Dual-direction commuter trains (Lap 1: 28 s local cadence; later laps: brisk Limited Express SB + fresh crossing phase)
    const period = 28.0 - lapVar * 4.5;
    const speedNB = 11.5 + lapVar * 2.0;
    const speedSB = 11.5 + lapVar * 5.2;
    const cycA = (((time - 10.0 + lapIdx * 3.5) % period) + period) % period;
    const cycB = (((time - 10.4 - lapIdx * 2.2) % period) + period) % period;
    updateTrain(trainNB, pathNB, cycA * speedNB);
    updateTrain(trainSB, pathSB, cycB * speedSB);

    // 1b. Elevated Railway Cathedral Express gliding overhead across S3 Station Hairpin (faster Limited Express cadence on later laps)
    if (cathedralPath && trainCathedral.length > 0) {
      const catPeriod = 18.0 - lapVar * 4.5;
      const catSpeed = 12.0 + lapVar * 6.5;
      const catCyc = (((time - 4.0 + lapIdx * 2.8) % catPeriod) + catPeriod) % catPeriod;
      updateTrain(trainCathedral, cathedralPath, catCyc * catSpeed);
    }

    // 2. Scroll golden-hour departure tickers continuously (express announcement cadence on later laps)
    tickerTex.offset.x = (time * (0.14 + lapVar * 0.10)) % 1;

    // 3. Subtle concourse banner sway from warm evening draft
    let idx = 0;
    for (let zi = 0; zi < YOTSUBA_BANNER_ZS.length; zi++) {
      const bz = YOTSUBA_BANNER_ZS[zi];
      for (const side of [-1, 1]) {
        const swayZ = Math.sin(time * 1.45 + zi * 0.9 + side * 0.5) * 0.055;
        const swayX = Math.cos(time * 1.15 + zi * 0.7) * 0.032;
        scratchObj.position.set(side * 12.65, 7.15, bz);
        scratchObj.rotation.set(swayX, 0, swayZ);
        scratchObj.updateMatrix();
        bannersMesh.setMatrixAt(idx++, scratchObj.matrix);
      }
    }
    bannersMesh.instanceMatrix.needsUpdate = true;
  }

  update(0);
  return { update };
}
