// Dynamic harbour motion rig for Course 3 ("Minato Freight & Interchange", `c3-minato-interchange`):
// - Sliding quay gantry crane trolleys with suspended ISO containers along East & South berths
// - Harbour tugboat crossing the recessed barge slip right below S5 Container Quay jump at t ~ 34-39 s
// - Rotating marine VTS radar dish atop the 75 m Minato Port Control Tower
// - Diesel freight locomotive + container flatcars creeping along the parallel S3 rail siding at t ~ 20-24 s
// Visual only, zero per-frame allocations, clean GPU disposal via `disposeCityGroup`.
import * as THREE from 'three';
import type { NetworkRoute } from '../track/NetworkRoute';
import { craneTrolleyGeometry, Harbour } from './harbourArt';
import { laterLapFactor, type RacePresentation } from './racePresentation';
import type { TransitRig } from './transitArt';
import {
  MINATO_CRANES,
  MINATO_PALETTE as P,
  MINATO_RADAR_Y,
  MINATO_RAIL_SIDING_PATH,
  MINATO_TOWER_X,
  MINATO_TOWER_Z,
  MINATO_TUG_PATH,
} from './districtPasses/minatoCommon';
import { computeJumpStraddleCrane } from './districtPasses/minatoScenes';

interface PathSample {
  segs: { x0: number; y0: number; z0: number; dx: number; dy: number; dz: number; len: number; dStart: number }[];
  total: number;
}

function compilePath(pts: readonly (readonly [number, number, number])[]): PathSample {
  const segs: PathSample['segs'] = [];
  let total = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0, z0] = pts[i];
    const [x1, y1, z1] = pts[i + 1];
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dy, dz) || 1;
    segs.push({ x0, y0, z0, dx, dy, dz, len, dStart: total });
    total += len;
  }
  return { segs, total };
}

function samplePolylineInto(path: PathSample, dist: number, outPos: THREE.Vector3): number {
  const d = Math.max(0, Math.min(path.total, dist));
  for (const s of path.segs) {
    if (d <= s.dStart + s.len || s === path.segs[path.segs.length - 1]) {
      const f = (d - s.dStart) / s.len;
      outPos.set(s.x0 + s.dx * f, s.y0 + s.dy * f, s.z0 + s.dz * f);
      return Math.atan2(s.dx, s.dz);
    }
  }
  return 0;
}

function buildFreightLocoGeo(): THREE.BufferGeometry {
  const h = new Harbour();
  // Heavy coastal diesel-electric freight locomotive (15.5 m long, cobalt/crimson/yellow livery)
  h.box(0, 0.55, 0, 2.8, 0.85, 14.8, P.steelDark);
  h.box(0, 1.05, 0, 3.05, 0.3, 15.4, P.safetyYellow);
  // Long engine hood + high operator cab
  h.box(0, 2.15, -1.6, 2.65, 2.0, 9.8, P.cargoCobalt);
  h.box(0, 1.95, -1.6, 2.74, 0.36, 9.9, P.craneRed);
  h.box(0, 2.55, 4.4, 2.95, 2.8, 3.8, P.craneRed);
  h.box(0, 3.05, 4.4, 3.02, 0.95, 3.2, P.vtsGlass);
  h.box(0, 4.02, 4.4, 3.1, 0.2, 4.0, P.shipWhite);
  // Twin warm headlamps on lead nose (+Z)
  for (const sx of [-0.8, 0.8]) {
    h.box(sx, 1.55, 7.75, 0.42, 0.32, 0.16, P.warmLit);
  }
  return h.finish().geometry;
}

function buildFlatcarGeo(containerHex: number): THREE.BufferGeometry {
  const h = new Harbour();
  // Intermodal container flatcar carrying one 40 ft ISO shipping container
  h.box(0, 0.48, 0, 2.6, 0.65, 13.6, P.steelDark);
  h.box(0, 0.92, 0, 2.85, 0.24, 14.2, P.steelMid);
  h.box(0, 2.34, 0, 2.52, 2.6, 12.2, containerHex);
  return h.finish().geometry;
}

function buildTugboatGeo(low: boolean): THREE.BufferGeometry {
  const h = new Harbour();
  // Classic coastal harbour tugboat (18 m long, crimson/navy hull, white wheelhouse, yellow funnel)
  h.box(0, 0.8, 0, 6.4, 2.1, 16.5, P.hullNavy);
  h.box(0, 0.25, 0, 6.5, 0.7, 16.8, P.hullBootRed);
  h.box(0, 1.0, 8.6, 4.4, 2.0, 2.6, P.hullNavy); // rounded bow push knee
  h.box(0, 1.2, 9.95, 3.8, 1.4, 0.7, P.steelDark); // black bow rubber fender
  h.box(0, 1.92, 0, 5.9, 0.22, 16.0, P.craneRed); // main deck
  // Wheelhouse superstructure + panoramic bridge windows
  h.box(0, 3.2, 1.2, 4.4, 2.4, 6.6, P.shipWhite);
  h.box(0, 3.8, 1.6, 4.55, 0.95, 5.2, P.vtsGlass);
  h.box(0, 4.5, 1.2, 4.7, 0.22, 6.9, P.shipWhite);
  // Yellow/black harbour funnel stack + radar mast
  h.cylinder(0, 4.8, -3.4, 1.5, 3.2, P.safetyYellow);
  h.cylinder(0, 6.1, -3.4, 1.56, 0.75, P.steelDark);
  h.cylinder(0, 5.9, 1.8, 0.24, 2.6, P.shipWhite);
  if (!low) for (const s of [-1, 1]) {
    for (let z = -0.8; z < 4.4; z += 1.2) h.box(s * 2.29, 3.8, z, 0.12, 1.14, 0.11, P.windowFrame);
    for (let z = -7; z <= 7; z += 2) h.box(s * 2.85, 2.38, z, 0.1, 0.82, 0.1, P.shipWhite);
    h.box(s * 2.85, 2.78, 0, 0.1, 0.1, 14, P.shipWhite);
    h.cylinder(s * 1.6, 2.35, -6.74, 0.8, 0.68, P.steelMid);
  }
  // Subtle port/starboard bridge wing lamps
  h.box(-2.45, 4.6, 2.2, 0.3, 0.3, 0.35, P.beaconRed);
  h.box(2.45, 4.6, 2.2, 0.3, 0.3, 0.35, 0x28ff88);
  // Crisp white water wake ribbon trailing astern
  if (!low) h.box(0, 0.08, -11.5, 4.2, 0.08, 7.0, 0xd8f4ff);
  return h.finish().geometry;
}

function buildRadarDishGeo(): THREE.BufferGeometry {
  const h = new Harbour();
  // Marine VTS horizontal slotted-waveguide radar array (8.8 m span)
  h.cylinder(0, 0.3, 0, 1.3, 0.9, P.steelMid);
  h.box(0, 0.95, 0, 8.8, 0.55, 0.75, P.shipWhite);
  h.box(0, 0.95, 0.42, 8.2, 0.32, 0.14, P.craneRed);
  return h.finish().geometry;
}

/** 76 m coastal container feeder ship that stages in open South Harbour on Lap 1 and departs outward on later laps. */
function buildDepartingShipGeo(low: boolean): THREE.BufferGeometry {
  const h = new Harbour();
  // Dark navy hull + boot-red waterline + raked bow (+Z)
  h.box(0, 0.4, 0, 15.6, 2.2, 62.0, P.hullBootRed);
  h.box(0, 3.3, 0, 16.0, 4.4, 64.0, P.hullNavy);
  h.box(0, 5.6, 0, 16.2, 0.35, 64.2, P.shipWhite);
  h.box(0, 3.6, 35.0, 10.6, 4.8, 10.0, P.hullNavy);
  h.box(0, 4.0, 41.2, 4.6, 5.2, 5.0, P.hullNavy);
  // Two container bays amidships
  const stacks: readonly [number, number][] = [[14, P.cargoCobalt], [0, P.cargoRust], [-12, P.cargoOchre]];
  for (const [sz, col] of stacks) {
    for (const sx of [-4.2, 0, 4.2]) {
      h.box(sx, 7.1, sz, 3.4, 2.7, 11.4, col);
      if (!low) h.box(sx, 9.8, sz, 3.4, 2.5, 11.4, sx === 0 ? P.cargoTeal : P.cargoCream);
    }
  }
  // Aft white wheelhouse + crimson/dark funnel
  h.box(0, 10.8, -24.5, 13.4, 10.2, 9.2, P.shipWhite);
  h.box(0, 14.8, -21.0, 16.8, 1.8, 3.4, P.shipWhite);
  h.box(0, 14.9, -19.2, 16.2, 0.85, 0.2, P.vtsGlass);
  h.box(0, 16.4, -27.2, 3.4, 4.6, 4.2, P.craneRed);
  h.box(0, 18.8, -27.2, 3.5, 0.9, 4.3, P.steelDark);
  // Crisp white wake ribbon trailing astern
  if (!low) h.box(0, 0.12, -41.0, 11.5, 0.08, 18.0, 0xd8f4ff);
  return h.finish().geometry;
}

/** Deep open South Harbour departure channel (strictly in water south of seawall, clear of MV KUROSHIO STAR & tug slip). */
const MINATO_DEPART_SHIP_PATH: readonly (readonly [number, number, number])[] = [
  [145, -1.8, 495],
  [295, -1.8, 528],
  [460, -1.8, 568],
] as const;

export function createMinatoMotionRig(group: THREE.Group, route: NetworkRoute, low: boolean): TransitRig {
  const sharedMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.44,
    metalness: 0.28,
  });

  // 1. Sliding Quay Gantry Crane Trolleys (5 in High, 3 East Berth cranes in Low)
  const trolleyGeo = craneTrolleyGeometry();
  const activeCranes = low ? MINATO_CRANES.slice(0, 3) : MINATO_CRANES;
  const trolleys: {
    mesh: THREE.Mesh;
    x: number;
    z: number;
    yaw: number;
    dirX: number;
    dirZ: number;
    boomY: number;
    minSlide: number;
    maxSlide: number;
    phase: number;
  }[] = activeCranes.map((cr, idx) => {
    const mesh = new THREE.Mesh(trolleyGeo, sharedMat);
    mesh.name = `Minato Crane Trolley ${idx}`;
    mesh.userData.disposeMaterial = idx === 0;
    mesh.frustumCulled = false;
    mesh.rotation.y = cr.yaw;
    mesh.userData.noShadowCast = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return {
      mesh,
      x: cr.x,
      z: cr.z,
      yaw: cr.yaw,
      dirX: Math.sin(cr.yaw),
      dirZ: Math.cos(cr.yaw),
      boomY: cr.boomY - 1.0,
      minSlide: 6.0,
      maxSlide: cr.boomLen - 8.0,
      phase: idx * 1.37,
    };
  });

  // 1b. Hero S5 Straddle Quay Crane running trolley + safely offset suspended container (retained on Low!)
  const jumpCrane = computeJumpStraddleCrane(route);
  if (jumpCrane) {
    const mesh = new THREE.Mesh(trolleyGeo, sharedMat);
    mesh.name = 'Minato Jump Crane Trolley';
    mesh.frustumCulled = false;
    mesh.rotation.y = jumpCrane.boomYaw;
    mesh.userData.noShadowCast = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    trolleys.push({
      mesh,
      x: jumpCrane.x,
      z: jumpCrane.z,
      yaw: jumpCrane.boomYaw,
      dirX: jumpCrane.dirX,
      dirZ: jumpCrane.dirZ,
      boomY: jumpCrane.boomY - 1.0,
      minSlide: jumpCrane.trolleyMin,
      maxSlide: jumpCrane.trolleyMax,
      phase: 0.85,
    });
  }

  // 2. Harbour Tugboat crossing the recessed barge slip right below S5 Container Quay jump at t ~ 34-39 s
  const tugPath = compilePath(MINATO_TUG_PATH);
  const tugGeo = buildTugboatGeo(low);
  const tugMesh = new THREE.Mesh(tugGeo, sharedMat);
  tugMesh.name = 'Minato Harbour Tugboat';
  tugMesh.frustumCulled = false;
  tugMesh.userData.noShadowCast = true;
  tugMesh.receiveShadow = true;
  group.add(tugMesh);

  // 3. Rotating Marine VTS Port Radar Dish atop the 75 m Minato Port Control Tower
  const radarGeo = buildRadarDishGeo();
  const radarMesh = new THREE.Mesh(radarGeo, sharedMat);
  radarMesh.name = 'Minato Port Radar Dish';
  radarMesh.position.set(MINATO_TOWER_X, MINATO_RADAR_Y, MINATO_TOWER_Z);
  radarMesh.userData.noShadowCast = true;
  group.add(radarMesh);

  // 4. Freight Locomotive + Container Flatcars creeping along the parallel S3 rail siding (t ~ 20-24 s)
  const railPath = compilePath(MINATO_RAIL_SIDING_PATH);
  const locoGeo = buildFreightLocoGeo();
  const carColors = [P.cargoOchre, P.cargoRust, P.cargoTeal] as const;
  const flatGeos = (low ? carColors.slice(0, 2) : carColors).map(c => buildFlatcarGeo(c));
  const trainUnits: THREE.Mesh[] = [];
  const locoMesh = new THREE.Mesh(locoGeo, sharedMat);
  locoMesh.name = 'Minato Freight Loco';
  locoMesh.frustumCulled = false;
  locoMesh.userData.noShadowCast = true;
  locoMesh.receiveShadow = true;
  group.add(locoMesh);
  trainUnits.push(locoMesh);

  flatGeos.forEach((geo, idx) => {
    const mesh = new THREE.Mesh(geo, sharedMat);
    mesh.name = `Minato Freight Car ${idx + 1}`;
    mesh.frustumCulled = false;
    mesh.userData.noShadowCast = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    trainUnits.push(mesh);
  });

  // 5. Departing coastal container feeder ship in open South Harbour channel (holds berth on Lap 1, steams seaward on Lap 2+)
  const departPath = compilePath(MINATO_DEPART_SHIP_PATH);
  const departShip = new THREE.Mesh(buildDepartingShipGeo(low), sharedMat);
  departShip.name = 'Minato Departing Ship';
  departShip.frustumCulled = false;
  departShip.userData.noShadowCast = true;
  departShip.receiveShadow = true;
  group.add(departShip);

  const scratchPos = new THREE.Vector3();

  function update(time: number, presentation?: RacePresentation): void {
    const lapVar = laterLapFactor(presentation);
    const lapIdx = presentation ? Math.max(0, presentation.laterLap) : 0;

    // 1. Sliding quay crane trolleys smoothly traversing each boom (including S5 Hero Straddle Crane over water)
    for (let i = 0; i < trolleys.length; i++) {
      const tr = trolleys[i];
      const slide = tr.minSlide + (tr.maxSlide - tr.minSlide) * (0.5 + 0.5 * Math.sin(time * (0.24 + i * 0.03) + tr.phase));
      tr.mesh.position.set(tr.x + tr.dirX * slide, tr.boomY, tr.z + tr.dirZ * slide);
    }

    // 2. Harbour tugboat crosses directly under S5 jump crest (z ~ 373 m) at t ~ 34-39 s (48 s cycle)
    const tugPeriod = 48.0;
    const tugFrac = ((((time - 20.6 + lapIdx * 6.5) / tugPeriod) % 1) + 1) % 1;
    const tugYaw = samplePolylineInto(tugPath, tugFrac * tugPath.total, scratchPos);
    tugMesh.position.set(scratchPos.x, scratchPos.y + Math.sin(time * 1.5) * 0.08, scratchPos.z);
    tugMesh.rotation.set(0, tugYaw, Math.sin(time * 1.1) * 0.025);

    // 3. Port Control Tower radar array sweeps steadily at 71.2 m
    radarMesh.rotation.y = time * 1.15;

    // 4. Freight locomotive + flatcars creep South along S3 rail siding at t ~ 20-24 s (48 s cycle)
    const railCycle = (((time - 2.0) % 48.0) + 48.0) % 48.0;
    const headDist = -20.0 + railCycle * 11.5;
    for (let i = 0; i < trainUnits.length; i++) {
      const unitDist = headDist - i * 15.6;
      const visible = unitDist >= 4 && unitDist <= railPath.total - 4;
      const unit = trainUnits[i];
      unit.visible = visible;
      if (visible) {
        const yaw = samplePolylineInto(railPath, unitDist, scratchPos);
        unit.position.set(scratchPos.x, scratchPos.y + 0.08, scratchPos.z);
        unit.rotation.set(0, yaw, 0);
      }
    }

    // 5. Departing coastal feeder ship: holds near outer berth on Lap 1, then steams steadily out to open harbour on Lap 2+
    const departFrac = lapVar <= 0
      ? 0.05 + 0.04 * (0.5 + 0.5 * Math.sin(time * 0.08))
      : Math.min(1, 0.14 + lapVar * 0.34 + (presentation ? presentation.lapProgress * 0.38 : 0) + (((time * 0.008) % 0.14 + 0.14) % 0.14));
    const shipYaw = samplePolylineInto(departPath, departFrac * departPath.total, scratchPos);
    departShip.position.set(scratchPos.x, scratchPos.y + Math.sin(time * 1.05 + 0.7) * 0.10, scratchPos.z);
    departShip.rotation.set(Math.sin(time * 0.8) * 0.008, shipYaw, Math.cos(time * 0.95) * 0.018);
  }

  update(0);
  return { update };
}
