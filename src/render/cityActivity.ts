import * as THREE from 'three';
import { CREWS } from '../car/crews';
import { RACE } from '../game/raceConfig';
import type { RaceState } from '../game/systems/race';
import type { StartArea } from '../track/route';
import type { NetworkCityPlan } from './cityPlanning';
import {
  HARBOUR_PASTELS,
  Harbour,
  boatGeometries,
  craneTrolleyGeometry,
  wheelDynamicGeometries,
} from './harbourArt';

export interface CityActivityRig {
  update(time: number, race?: Pick<RaceState, 'phase' | 'countdownLeft' | 'elapsed'> | null): void;
}

export interface DronePose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  gimbalYaw: number;
  gimbalPitch: number;
}

const TAU = Math.PI * 2;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth01 = (v: number) => {
  const c = clamp01(v);
  return c * c * (3 - 2 * c);
};

interface ShuttleRoute {
  readonly a: readonly [number, number, number];
  readonly b: readonly [number, number, number];
  readonly arcLateral: number;
  readonly arcLift: number;
  readonly period: number;
  readonly dwellFrac: number;
  readonly phase: number;
}

const DRONE_ROUTES: readonly ShuttleRoute[] = [
  // 0: Boulevard Delivery Cargo (east terrace north <-> south, above skytube & barriers)
  { a: [14, 19.8, 174], b: [12, 20.6, 48], arcLateral: 3.5, arcLift: 2.2, period: 18, dwellFrac: 0.16, phase: 0.1 },
  // 1: Express Parcel Courier (west boulevard <-> north of shinkaiOverpass)
  { a: [-15, 22.0, 64], b: [-12, 23.6, -66], arcLateral: -4.0, arcLift: 2.5, period: 20, dwellFrac: 0.16, phase: 0.42 },
  // 2: Kuroshio Port Inspection Rig (crane boom <-> warehouse gantry, strictly above harbourJump y_max = 18.52)
  { a: [-254, 29.0, 172], b: [-202, 26.0, 236], arcLateral: -6.0, arcLift: 2.4, period: 22, dwellFrac: 0.2, phase: 0.25 },
];

function shuttleDronePose(route: ShuttleRoute, time: number): DronePose {
  const u = (((time / route.period + route.phase) % 1) + 1) % 1;
  const moveFrac = 0.5 - route.dwellFrac;
  let f = 0;
  let dir = 0;
  let speedScale = 0;

  if (u < route.dwellFrac) {
    f = 0;
  } else if (u < 0.5) {
    const t = (u - route.dwellFrac) / moveFrac;
    f = smooth01(t);
    dir = 1;
    speedScale = 6 * t * (1 - t);
  } else if (u < 0.5 + route.dwellFrac) {
    f = 1;
  } else {
    const t = (u - 0.5 - route.dwellFrac) / moveFrac;
    f = 1 - smooth01(t);
    dir = -1;
    speedScale = 6 * t * (1 - t);
  }

  const dx = route.b[0] - route.a[0];
  const dy = route.b[1] - route.a[1];
  const dz = route.b[2] - route.a[2];
  const len = Math.hypot(dx, dz) || 1;
  const nx = -dz / len;
  const nz = dx / len;
  const arc = Math.sin(Math.PI * f);

  const x = route.a[0] + dx * f + nx * route.arcLateral * arc;
  const y = route.a[1] + dy * f + route.arcLift * arc + 0.18 * Math.sin(time * 2.1);
  const z = route.a[2] + dz * f + nz * route.arcLateral * arc;

  // Compute local velocity direction for yaw, forward pitch, and lateral bank
  const vx = dir * (dx + nx * route.arcLateral * Math.PI * Math.cos(Math.PI * f));
  const vz = dir * (dz + nz * route.arcLateral * Math.PI * Math.cos(Math.PI * f));
  const yaw = dir !== 0 ? Math.atan2(vx, vz) : Math.atan2(dx, dz);
  const pitch = 0.16 * speedScale;
  const roll = dir * 0.14 * speedScale * Math.cos(Math.PI * f);
  return { x, y, z, yaw, pitch, roll, gimbalYaw: 0, gimbalPitch: -0.25 };
}

/** Pure deterministic pose sampler for the 4 city drones (Node-safe). */
export function sampleDronePose(
  index: number,
  time: number,
  race?: Pick<RaceState, 'phase' | 'countdownLeft' | 'elapsed'> | null,
): DronePose {
  if (index < 3) return shuttleDronePose(DRONE_ROUTES[index], time);

  // Drone 3: Grid Broadcast Cinema Rig — preserves exact countdown sweep & launch exit.
  if (race) {
    const sweep = Math.min(1, race.countdownLeft / Math.max(0.01, RACE.countdownSeconds));
    const t = Math.min(1, race.elapsed / 4);
    const exit = t * t * (3 - 2 * t);
    const baseX = 6 * Math.cos(sweep * Math.PI) + Math.sin(time) * exit;
    const baseY = 7.4 + exit * 9;
    const baseZ = 104 - 39 * exit;
    const baseYaw = -0.45 * Math.cos(sweep * Math.PI);
    const basePitch = 0.28;
    const baseRoll = 0.14 * Math.sin(sweep * Math.PI);

    if (race.elapsed < 4) {
      return {
        x: baseX,
        y: baseY,
        z: baseZ,
        yaw: baseYaw,
        pitch: basePitch,
        roll: baseRoll,
        gimbalYaw: -baseYaw * 0.5,
        gimbalPitch: -0.32,
      };
    }
    const post = race.elapsed - 4;
    const handoff = smooth01(post / 3);
    const orbitX = Math.sin(time) * (1 - handoff) + 7.5 * Math.sin(post * 0.34) * handoff;
    const orbitY = 16.4 + (1.0 + 0.45 * Math.sin(time * 1.4)) * handoff;
    const orbitZ = 65 + 16 * Math.sin(post * 0.23) * handoff;
    const orbitYaw = -0.35 * Math.cos(post * 0.34) * handoff;
    const orbitRoll = 0.14 * Math.sin(post * 0.34) * handoff;
    return {
      x: orbitX,
      y: orbitY,
      z: orbitZ,
      yaw: baseYaw * (1 - handoff) + orbitYaw,
      pitch: basePitch * (1 - handoff) + 0.1 * handoff,
      roll: baseRoll * (1 - handoff) + orbitRoll,
      gimbalYaw: -Math.atan2(orbitX, 18) * 0.65,
      gimbalPitch: -0.42,
    };
  }

  return {
    x: 6.5 * Math.cos(time * 0.42),
    y: 17.2 + 0.4 * Math.sin(time * 1.5),
    z: 86 + 18 * Math.sin(time * 0.25),
    yaw: -0.4 * Math.cos(time * 0.42),
    pitch: 0.12,
    roll: 0.14 * Math.sin(time * 0.42),
    gimbalYaw: 0.3 * Math.sin(time * 0.5),
    gimbalPitch: -0.35,
  };
}

// ---- Drone Builders -------------------------------------------------------------------------------------

const ROTOR_OFFSETS: readonly [number, number, number][] = [
  [-0.95, 0.24, -0.78],
  [0.95, 0.24, -0.78],
  [-0.95, 0.24, 0.78],
  [0.95, 0.24, 0.78],
];

function buildDroneGeometry(kind: 0 | 1 | 2 | 3): THREE.BufferGeometry {
  const h = new Harbour();
  const dark = 0x1a2634;
  const silver = 0xdbe4ec;
  if (kind === 0) {
    // Heavy delivery quad with slung cargo container
    h.box(0, 0.04, 0, 0.96, 0.36, 1.32, 0xffaa24);
    h.box(0, 0.24, 0.25, 0.54, 0.22, 0.52, silver);
    h.box(0, -0.42, 0, 0.88, 0.52, 1.05, 0x107a7a);
    h.box(0, -0.42, 0, 0.92, 0.14, 1.08, 0xffcc38);
  } else if (kind === 1) {
    // Sleek express parcel courier with twin underbelly pods
    h.box(0, 0.05, 0, 0.74, 0.28, 1.24, silver);
    h.box(0, 0.18, 0.35, 0.5, 0.18, 0.48, 0x00d8e8);
    for (const sx of [-0.26, 0.26]) h.box(sx, -0.26, 0, 0.32, 0.28, 0.86, 0x26384d);
  } else if (kind === 2) {
    // Port inspection rig with forward sensor boom & twin optics canisters
    h.box(0, 0.04, 0, 0.9, 0.34, 1.15, 0xe85b28);
    h.box(0, 0.06, 0.78, 0.24, 0.2, 0.55, 0xffc42c);
    h.box(0, -0.24, 0.42, 0.64, 0.24, 0.38, dark);
    h.box(0, -0.24, 0.64, 0.46, 0.14, 0.1, 0x3bf0ff);
  } else {
    // Broadcast cinema rig (carbon frame + top telemetry mast; camera gimbal is articulated child)
    h.box(0, 0.06, 0, 0.88, 0.3, 1.12, dark);
    h.box(0, 0.24, -0.1, 0.62, 0.14, 0.7, 0x00e5ff);
    h.cylinder(0, 0.42, -0.35, 0.08, 0.35, silver);
  }
  for (const [rx, ry, rz] of ROTOR_OFFSETS) {
    h.beam([0, 0.06, 0], [rx, ry - 0.05, rz], 0.11, dark);
    h.cylinder(rx, ry - 0.02, rz, 0.24, 0.18, 0x2a3b4c);
  }
  return h.finish().geometry;
}

function buildGimbalGeometry(): THREE.BufferGeometry {
  const h = new Harbour();
  h.cylinder(0, -0.1, 0, 0.12, 0.24, 0x263546);
  h.box(0, -0.26, 0, 0.46, 0.28, 0.52, 0x162030);
  h.cylinder(0, -0.26, 0.3, 0.2, 0.2, 0x48c9e8);
  h.box(0, -0.1, 0.2, 0.1, 0.08, 0.08, 0xff2840);
  return h.finish().geometry;
}

interface DroneRig {
  update(time: number, race?: Pick<RaceState, 'phase' | 'countdownLeft' | 'elapsed'> | null): void;
}

function buildDrones(group: THREE.Group): DroneRig {
  const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.25 });
  const bodies: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const mesh = new THREE.Mesh(buildDroneGeometry(i as 0 | 1 | 2 | 3), bodyMat);
    mesh.name = `City drone ${i}`;
    mesh.userData.disposeMaterial = i === 0;
    mesh.castShadow = true;
    group.add(mesh);
    bodies.push(mesh);
  }

  const gimbal = new THREE.Mesh(buildGimbalGeometry(), bodyMat);
  gimbal.name = 'Broadcast gimbal';
  bodies[3].add(gimbal);

  // 16 blurred twin-blade rotors (4 per drone)
  const rotorH = new Harbour();
  rotorH.box(0, 0, 0, 0.88, 0.03, 0.11, 0x2c3844);
  rotorH.box(0, 0, 0, 0.11, 0.03, 0.88, 0x2c3844);
  rotorH.cylinder(0, 0.02, 0, 0.14, 0.06, 0xd8e2ec);
  const rotors = new THREE.InstancedMesh(rotorH.finish().geometry, bodyMat, 16);
  rotors.name = 'Drone rotors';
  rotors.frustumCulled = false;

  // 16 navigation & anti-collision strobe lights
  const navGeo = new THREE.BoxGeometry(0.11, 0.08, 0.11);
  const navMat = new THREE.MeshBasicMaterial();
  const navLights = new THREE.InstancedMesh(navGeo, navMat, 16);
  navLights.name = 'Drone nav lights';
  navLights.userData.disposeMaterial = true;
  navLights.frustumCulled = false;

  group.add(rotors, navLights);

  const dronePos = new THREE.Vector3();
  const droneQuat = new THREE.Quaternion();
  const droneEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const localVec = new THREE.Vector3();
  const rotorQuat = new THREE.Quaternion();
  const spinQuat = new THREE.Quaternion();
  const spinEuler = new THREE.Euler();
  const scaleOne = new THREE.Vector3(1, 1, 1);
  const mat4 = new THREE.Matrix4();
  const col = new THREE.Color();

  function update(time: number, race?: Pick<RaceState, 'phase' | 'countdownLeft' | 'elapsed'> | null): void {
    let idx = 0;
    for (let i = 0; i < 4; i++) {
      const p = sampleDronePose(i, time, race);
      const body = bodies[i];
      body.position.set(p.x, p.y, p.z);
      body.rotation.set(p.pitch, p.yaw, p.roll, 'YXZ');
      if (i === 3) {
        gimbal.rotation.set(p.gimbalPitch, p.gimbalYaw, 0, 'YXZ');
      }
      dronePos.set(p.x, p.y, p.z);
      droneEuler.set(p.pitch, p.yaw, p.roll, 'YXZ');
      droneQuat.setFromEuler(droneEuler);

      for (let r = 0; r < 4; r++) {
        const [rx, ry, rz] = ROTOR_OFFSETS[r];
        localVec.set(rx, ry + 0.06, rz).applyQuaternion(droneQuat).add(dronePos);
        spinEuler.set(0, time * 38 + i * 1.1 + r * 0.7, 0);
        rotorQuat.copy(droneQuat).multiply(spinQuat.setFromEuler(spinEuler));
        mat4.compose(localVec, rotorQuat, scaleOne);
        rotors.setMatrixAt(idx, mat4);

        localVec.set(rx, ry + 0.11, rz).applyQuaternion(droneQuat).add(dronePos);
        mat4.compose(localVec, droneQuat, scaleOne);
        navLights.setMatrixAt(idx, mat4);

        const strobe = r === 0 && Math.sin(time * 9 + i * 1.7) > 0.72;
        if (strobe) col.setRGB(3.6, 3.6, 3.8);
        else if (rx < 0) col.setRGB(3.5, 0.25, 0.2);
        else col.setRGB(0.2, 3.5, 1.4);
        navLights.setColorAt(idx, col);
        idx++;
      }
    }
    rotors.instanceMatrix.needsUpdate = true;
    navLights.instanceMatrix.needsUpdate = true;
    if (navLights.instanceColor) navLights.instanceColor.needsUpdate = true;
  }

  return { update };
}

// ---- Downtown Flags & Broadcast Camera Equipment --------------------------------------------------------

const FLAG_SPOTS: readonly { x: number; z: number; crewIdx: number }[] = [
  { x: -13.2, z: 83.5, crewIdx: 0 },
  { x: 13.2, z: 83.5, crewIdx: 1 },
  { x: 13.2, z: 65.5, crewIdx: 1 },
  { x: 13.2, z: 72.5, crewIdx: 1 },
  { x: 13.2, z: 108.5, crewIdx: 0 },
  { x: 13.2, z: 115.5, crewIdx: 0 },
  { x: -13.2, z: 154.5, crewIdx: 2 },
  { x: -13.2, z: 162.5, crewIdx: 2 },
  { x: -13.2, z: 52.0, crewIdx: 0 },
  { x: -13.2, z: 34.0, crewIdx: 2 },
];

function buildEventFlags(group: THREE.Group, clock: THREE.IUniform<number>): void {
  const poleH = new Harbour();
  const pos: number[] = [];
  const norm: number[] = [];
  const col: number[] = [];
  const pin: number[] = [];
  const idx: number[] = [];
  const cTmp = new THREE.Color();

  for (let f = 0; f < FLAG_SPOTS.length; f++) {
    const { x, z, crewIdx } = FLAG_SPOTS[f];
    const crew = CREWS[crewIdx];
    const dir = Math.sign(x);
    poleH.at(x, z);
    poleH.box(0, 0.14, 0, 0.56, 0.28, 0.56, 0x1a2230);
    poleH.cylinder(0, 2.7, 0, 0.08, 5.4, 0xcad5de);
    poleH.box(dir * 0.52, 5.15, 0, 1.08, 0.06, 0.06, 0xcad5de);

    // Subdivided cloth banner anchored at mast (pin = 0) waving outward away from road (pin = 1)
    const rows = 6;
    const cols = 4;
    const baseV = pos.length / 3;
    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      const y = 2.0 + v * 3.1;
      for (let q = 0; q <= cols; q++) {
        const u = q / cols;
        const px = x + dir * (0.06 + u * 1.05);
        pos.push(px, y, z);
        norm.push(0, 0, 1);
        const stripe = r === 1 || r === 4 ? crew.accent : crew.primary;
        cTmp.setHex(stripe);
        col.push(cTmp.r, cTmp.g, cTmp.b);
        pin.push(u, f * 1.37 + v * 0.45);
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let q = 0; q < cols; q++) {
        const a = baseV + r * (cols + 1) + q;
        const b = a + 1;
        const c = a + cols + 1;
        const d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
  }

  const poleMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.3 });
  const poles = new THREE.Mesh(poleH.finish().geometry, poleMat);
  poles.name = 'Event flag masts';
  poles.userData.disposeMaterial = true;

  const clothGeo = new THREE.BufferGeometry();
  clothGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  clothGeo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  clothGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  clothGeo.setAttribute('aWave', new THREE.Float32BufferAttribute(pin, 2));
  clothGeo.setIndex(idx);

  const clothMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    side: THREE.DoubleSide,
  });
  clothMat.onBeforeCompile = shader => {
    shader.uniforms.uClock = clock;
    shader.vertexShader =
      'attribute vec2 aWave; uniform float uClock;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float amp = aWave.x * aWave.x * 0.24;
        transformed.z += sin(uClock * 4.4 + aWave.y + aWave.x * 3.1) * amp;
        transformed.y += cos(uClock * 3.2 + aWave.y) * aWave.x * 0.05;`,
      );
  };
  const cloths = new THREE.Mesh(clothGeo, clothMat);
  cloths.name = 'Event flags';
  cloths.userData.disposeMaterial = true;
  group.add(poles, cloths);
}

function buildBroadcastCameras(group: THREE.Group, startZ: number): (time: number) => void {
  const dark = 0x1a2433;
  const silver = 0xcfd9e2;
  const cyan = 0x00e5ff;

  // Grounded pedestals for 2 trackside jib cranes strictly behind barriers (|x| = 13.5)
  const jibSites: readonly [number, number, number][] = [
    [13.5, 100.5, -1],
    [-13.5, 62.5, 1],
  ];
  const baseH = new Harbour();
  for (const [x, z] of jibSites) {
    baseH.at(x, z);
    baseH.box(0, 0.25, 0, 1.35, 0.5, 1.35, dark);
    baseH.cylinder(0, 1.4, 0, 0.32, 2.2, silver);
    baseH.box(0, 2.45, 0, 0.45, 0.3, 0.45, cyan);
  }
  const baseMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.35 });
  const bases = new THREE.Mesh(baseH.finish().geometry, baseMat);
  bases.name = 'Trackside camera bases';
  bases.userData.disposeMaterial = true;
  group.add(bases);

  // Articulated jib boom arm (pivot at (0,0,0), camera extends along +Z, counterweight along -Z)
  const armH = new Harbour();
  armH.box(0, 0, 0.4, 0.2, 0.22, 3.6, silver);
  armH.box(0, 0.08, -1.2, 0.38, 0.34, 0.65, dark);
  armH.box(0, -0.18, 2.1, 0.36, 0.28, 0.46, dark);
  armH.cylinder(0, -0.18, 2.4, 0.16, 0.16, 0x48c9e8);
  armH.box(0, 0.02, 2.15, 0.09, 0.08, 0.09, 0xff2840);
  const armGeo = armH.finish().geometry;
  const jibs: THREE.Mesh[] = [];
  for (let i = 0; i < jibSites.length; i++) {
    const [x, z] = jibSites[i];
    const jib = new THREE.Mesh(armGeo, baseMat);
    jib.position.set(x, 2.55, z);
    jib.name = `Trackside camera jib ${i}`;
    group.add(jib);
    jibs.push(jib);
  }

  // Start-gantry overhead rail-cam trolley strictly >= 9.9 m above the road
  const railCamH = new Harbour();
  railCamH.box(0, 0, 0, 0.72, 0.24, 0.48, silver);
  railCamH.box(0, -0.28, 0, 0.16, 0.34, 0.16, dark);
  railCamH.box(0, -0.48, 0.08, 0.42, 0.26, 0.48, dark);
  railCamH.cylinder(0, -0.48, 0.36, 0.18, 0.16, 0x48c9e8);
  railCamH.box(0, -0.32, 0.2, 0.08, 0.07, 0.08, 0xff2840);
  const railCam = new THREE.Mesh(railCamH.finish().geometry, baseMat);
  railCam.position.set(0, 10.15, startZ + 0.92);
  railCam.name = 'Start gantry rail camera';
  group.add(railCam);

  return (time: number) => {
    for (let i = 0; i < jibs.length; i++) {
      const baseYaw = jibSites[i][2] > 0 ? Math.PI * 0.65 : -Math.PI * 0.65;
      jibs[i].rotation.set(
        0.12 * Math.sin(time * 0.65 + i * 2.1),
        baseYaw + 0.28 * Math.sin(time * 0.45 + i * 1.4),
        0,
        'YXZ',
      );
    }
    railCam.position.x = 4.8 * Math.sin(time * 0.48);
    railCam.rotation.y = 0.32 * Math.cos(time * 0.48);
  };
}

// ---- Harbour Motion (Cranes, Boats, Observation Wheel) --------------------------------------------------

function buildHarbourActivity(group: THREE.Group, plan: NetworkCityPlan, waterY: number): (time: number) => void {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.12 });
  let ownsMat = true;
  const takeMat = () => {
    const v = ownsMat;
    ownsMat = false;
    return v;
  };
  const updaters: ((time: number) => void)[] = [];
  const obj = new THREE.Object3D();
  const color = new THREE.Color();

  // 1. Sliding crane trolleys on horizontal-boom cranes (!raised)
  if (plan.docks) {
    const flatCranes = plan.docks.cranes
      .map((c, idx) => ({ x: c[0], z: c[1], yaw: c[2], raised: c[3], idx }))
      .filter(c => !c.raised);
    if (flatCranes.length) {
      const trolleyGeo = craneTrolleyGeometry();
      const trolleys = new THREE.InstancedMesh(trolleyGeo, mat, flatCranes.length);
      trolleys.name = 'Harbour crane trolleys';
      trolleys.userData.disposeMaterial = takeMat();
      trolleys.frustumCulled = false;
      group.add(trolleys);

      updaters.push((time: number) => {
        for (let i = 0; i < flatCranes.length; i++) {
          const c = flatCranes[i];
          // Crane 0 points +X toward harbourJump (x = -232): keep trolley strictly in [-12, +14] (x <= -253)
          const minZ = c.idx === 0 ? -12 : -8;
          const maxZ = c.idx === 0 ? 14 : 38;
          const u = 0.5 - 0.5 * Math.cos(time * 0.26 + i * 1.9);
          const localZ = minZ + (maxZ - minZ) * smooth01(u);
          const sin = Math.sin(c.yaw);
          const cos = Math.cos(c.yaw);
          obj.position.set(c.x + sin * localZ, 25, c.z + cos * localZ);
          obj.rotation.set(0, c.yaw, 0);
          obj.scale.set(1, 1, 1);
          obj.updateMatrix();
          trolleys.setMatrixAt(i, obj.matrix);
        }
        trolleys.instanceMatrix.needsUpdate = true;
      });
    }
  }

  // 2. Rocking moored boats & rotating observation wheel with upright gondolas
  if (plan.promenade) {
    const a = plan.promenade;
    const motorPos: { x: number; z: number; yaw: number; phase: number }[] = [];
    const sailPos: { x: number; z: number; yaw: number; phase: number }[] = [];
    const [mx, mz, n] = a.marina;
    for (let i = 0; i < n; i++) {
      const u = mx + 16 * (i - (n - 1) / 2);
      for (const side of [-1, 1]) {
        const entry = { x: u + side * 3, z: mz + 6, yaw: Math.PI, phase: i * 1.3 + side * 0.7 };
        if (i % 2 === 0 && side === 1) sailPos.push(entry);
        else motorPos.push(entry);
      }
    }
    a.sails.forEach(([u, v, yaw], i) => sailPos.push({ x: u, z: v, yaw, phase: i * 1.7 + 0.4 }));

    const { motor, sail } = boatGeometries();
    const sailMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.55,
      side: THREE.DoubleSide,
    });
    const motorMesh = new THREE.InstancedMesh(motor, mat, motorPos.length);
    motorMesh.name = 'Marina motorboats';
    motorMesh.userData.disposeMaterial = takeMat();
    motorMesh.frustumCulled = false;

    const sailMesh = new THREE.InstancedMesh(sail, sailMat, sailPos.length);
    sailMesh.name = 'Bay sailboats';
    sailMesh.userData.disposeMaterial = true;
    sailMesh.frustumCulled = false;
    group.add(motorMesh, sailMesh);

    const [wx, wz, wyaw, wr] = a.wheel;
    const wy = wr + 7;
    const { rotor, gondolaFrame, gondolaShell } = wheelDynamicGeometries(wr);
    const rotorMesh = new THREE.Mesh(rotor, mat);
    rotorMesh.position.set(wx, wy, wz);
    rotorMesh.rotation.y = wyaw;
    rotorMesh.name = 'Observation wheel rotor';

    const gondFrames = new THREE.InstancedMesh(gondolaFrame, mat, 20);
    gondFrames.name = 'Observation wheel frames';
    gondFrames.frustumCulled = false;

    const gondShells = new THREE.InstancedMesh(gondolaShell, mat, 20);
    gondShells.name = 'Observation wheel cabins';
    gondShells.frustumCulled = false;
    for (let i = 0; i < 20; i++) {
      gondShells.setColorAt(i, color.setHex(HARBOUR_PASTELS[i % 5]));
    }
    if (gondShells.instanceColor) gondShells.instanceColor.needsUpdate = true;

    group.add(rotorMesh, gondFrames, gondShells);

    const wCos = Math.cos(wyaw);
    const wSin = Math.sin(wyaw);
    const omega = 0.085;

    updaters.push((time: number) => {
      for (let i = 0; i < motorPos.length; i++) {
        const b = motorPos[i];
        obj.position.set(b.x, waterY + 0.05 * Math.sin(time * 1.3 + b.phase), b.z);
        obj.rotation.set(0.016 * Math.sin(time * 1.1 + b.phase), b.yaw, 0.032 * Math.cos(time * 1.45 + b.phase), 'YXZ');
        obj.scale.set(1, 1, 1);
        obj.updateMatrix();
        motorMesh.setMatrixAt(i, obj.matrix);
      }
      motorMesh.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < sailPos.length; i++) {
        const b = sailPos[i];
        obj.position.set(b.x, waterY + 0.06 * Math.sin(time * 1.15 + b.phase), b.z);
        obj.rotation.set(0.014 * Math.sin(time * 0.95 + b.phase), b.yaw, 0.038 * Math.cos(time * 1.25 + b.phase), 'YXZ');
        obj.scale.set(1, 1, 1);
        obj.updateMatrix();
        sailMesh.setMatrixAt(i, obj.matrix);
      }
      sailMesh.instanceMatrix.needsUpdate = true;

      const rotZ = time * omega;
      rotorMesh.rotation.z = rotZ;
      for (let i = 0; i < 20; i++) {
        const angle = (i * TAU) / 20 + rotZ;
        const lu = wr * Math.cos(angle);
        const lb = wr * Math.sin(angle);
        obj.position.set(wx + lu * wCos, wy + lb, wz - lu * wSin);
        obj.rotation.set(0, wyaw, 0.014 * Math.sin(time * 1.35 + i * 0.8), 'YXZ');
        obj.scale.set(1, 1, 1);
        obj.updateMatrix();
        gondFrames.setMatrixAt(i, obj.matrix);
        gondShells.setMatrixAt(i, obj.matrix);
      }
      gondFrames.instanceMatrix.needsUpdate = true;
      gondShells.instanceMatrix.needsUpdate = true;
    });
  }

  return (time: number) => {
    for (const fn of updaters) fn(time);
  };
}

export function createShinkaiCityActivity(
  group: THREE.Group,
  plan: NetworkCityPlan,
  clock: THREE.IUniform<number>,
  area: StartArea | undefined,
  startZ: number,
  waterY: number,
): CityActivityRig {
  const drones = buildDrones(group);
  const updateCams = area ? buildBroadcastCameras(group, startZ) : undefined;
  if (area) buildEventFlags(group, clock);
  const updateHarbour = plan.docks || plan.promenade ? buildHarbourActivity(group, plan, waterY) : undefined;

  function update(time: number, race?: Pick<RaceState, 'phase' | 'countdownLeft' | 'elapsed'> | null): void {
    drones.update(time, race);
    updateCams?.(time);
    updateHarbour?.(time);
  }

  update(0, null);
  return { update };
}
