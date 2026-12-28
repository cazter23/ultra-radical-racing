// Dynamic coastal motion rig for Kurogane Ridge (`c2-kurogane-ridge`):
// - Ridge Coastal Express (3-car train across the mountainside viaduct at t ~ 19-22 s on Lap 1)
// - Two illuminated Kurogane Bay Ferries gliding underneath s5BridgeJump at t ~ 34-38 s
// - Harbour patrol drones, 3 offshore wind turbine rotors, S2 Cliff Gallery exhaust fans,
//   Kurogane Ridge Station departure light bar, Observatory Spire lighthouse beam (High), & Strait Marina yachts
// Visual only, zero per-frame allocations, clean GPU disposal via `disposeCityGroup`.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { NetworkRoute } from '../track/NetworkRoute';
import { edgeFrame } from './cityPlanning';
import { kuroganeMarinaMoorings } from './districtPasses/kuroganeCoast';
import { GALLERY_FAN_US } from './districtPasses/kuroganeRidge';
import { Harbour } from './harbourArt';
import { RIDGE_EXPRESS_PATH } from './kuroganeKit';
import { laterLapFactor, type RacePresentation } from './racePresentation';
import { RENDER } from './renderConfig';
import type { TransitRig } from './transitArt';

const TURBINE_HUBS: readonly (readonly [number, number, number, number])[] = [
  [240, 62.0, -160, 0.6],
  [310, 62.0, 60, 0.6],
  [220, 62.0, 290, 0.6],
] as const;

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

function buildExpressCarGeo(role: 'lead' | 'mid' | 'tail', low: boolean): THREE.BufferGeometry {
  const h = new Harbour();
  const L = 16.0;
  const W = 2.96;
  const silver = 0xe6edf4;
  const dark = 0x162230;
  const teal = 0x00c8d8;
  const amber = 0xff9e2c;

  h.box(0, 0.44, 0, W * 0.84, 0.68, L * 0.9, dark);
  h.box(0, 1.92, 0, W, 2.45, L - (role === 'mid' ? 0 : 1.6), silver);
  h.box(0, 1.28, 0, W + 0.04, 0.28, L - (role === 'mid' ? 0 : 1.5), teal);
  h.box(0, 2.26, 0, W + 0.03, 0.92, L - 1.2, dark);
  if (!low) h.box(0, 3.24, 0, W * 0.65, 0.22, L * 0.72, 0x9aa9b8);

  if (role !== 'mid') {
    const dir = role === 'lead' ? 1 : -1;
    const zTip = dir * (L * 0.5 - 0.35);
    h.box(0, 1.48, zTip - dir * 0.45, W * 0.88, 1.4, 1.2, silver);
    const lamp = role === 'lead' ? 0xdfffff : 0xff2c40;
    for (const sx of [-0.75, 0.75]) h.box(sx, 1.25, zTip + dir * 0.16, 0.42, 0.22, 0.14, lamp);
  }
  h.box(0, 1.52, 0, W + 0.06, 0.12, L * 0.9, amber);
  return h.finish().geometry;
}

function buildFerryGeo(low: boolean): THREE.BufferGeometry {
  const h = new Harbour();
  const hull = 0x172432;
  const deck = 0xdbe4ed;
  const cabin = 0x102030;
  const cyan = 0x00e5ff;
  const warm = 0xffb848;

  // Catamaran twin hulls + upper coastal night ferry deckhouse
  for (const sx of [-2.8, 2.8]) h.box(sx, 0.75, 0, 2.2, 1.9, 28.0, hull);
  h.box(0, 1.85, 0, 8.6, 0.8, 26.5, deck);
  h.box(0, 3.3, -1.2, 6.8, 2.2, 17.5, hull);
  h.box(0, 3.45, -1.2, 7.05, 0.9, 15.0, cabin);
  h.box(0, 4.55, 2.0, 5.4, 1.25, 7.2, deck);
  h.box(0, 4.65, 2.3, 5.6, 0.55, 5.6, cabin);

  // Illuminated cabin windows & bridge nav lights
  for (const dz of [-6, -2, 2, 6]) {
    for (const sx of [-3.54, 3.54]) h.box(sx, 3.45, dz - 1.2, 0.1, 0.55, 2.6, warm);
  }
  h.box(-3.9, 5.2, 2.5, 0.35, 0.35, 0.45, 0xff2c3d);
  h.box(3.9, 5.2, 2.5, 0.35, 0.35, 0.45, 0x20ff88);
  h.box(0, 2.05, 13.1, 7.6, 0.16, 0.4, cyan);
  if (!low) h.box(0, 0.1, -15.5, 5.4, 0.08, 6.0, 0xbbe8ff);
  return h.finish().geometry;
}

function buildTurbineRotorGeo(): THREE.BufferGeometry {
  const h = new Harbour();
  const blade = 0xe8eff5;
  const red = 0xff3444;
  h.cylinder(0, 0, 1.5, 2.6, 3.2, blade);
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3;
    const dx = Math.sin(a);
    const dy = Math.cos(a);
    h.beam([dx * 1.2, dy * 1.2, 1.6], [dx * 25.0, dy * 25.0, 1.6], 1.15, blade);
    h.beam([dx * 25.0, dy * 25.0, 1.6], [dx * 28.5, dy * 28.5, 1.6], 0.85, red);
  }
  return h.finish().geometry;
}

function buildDroneGeo(): THREE.BufferGeometry {
  const h = new Harbour();
  h.box(0, 0, 0, 1.0, 0.36, 1.4, 0x1a2634);
  h.box(0, 0.18, 0.35, 0.6, 0.18, 0.55, 0x00e5ff);
  for (const [rx, rz] of [[-0.95, -0.75], [0.95, -0.75], [-0.95, 0.75], [0.95, 0.75]]) {
    h.beam([0, 0.04, 0], [rx, 0.22, rz], 0.12, 0x2b3b4c);
    h.cylinder(rx, 0.28, rz, 0.82, 0.05, 0x708498);
  }
  return h.finish().geometry;
}

function buildGalleryFanRotorGeo(): THREE.BufferGeometry {
  const h = new Harbour();
  const blade = 0xcfd9e3;
  const hub = 0x00d8ec;
  h.cylinder(0, 0, 0, 0.56, 0.24, hub);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    h.beam([Math.sin(a) * 0.22, 0, Math.cos(a) * 0.22], [Math.sin(a) * 1.12, 0, Math.cos(a) * 1.12], 0.28, blade, 0.06);
  }
  return h.finish().geometry;
}

function buildYachtGeo(): THREE.BufferGeometry {
  const h = new Harbour();
  const hull = 0xe8eff5;
  const navy = 0x16293d;
  const teak = 0x9b6b43;
  const glass = 0x1e3c52;
  const warm = 0xffcf70;
  h.box(0, 0.45, 0, 3.2, 1.0, 12.2, hull);
  h.box(0, 0.95, -0.3, 2.8, 0.14, 11.4, teak);
  h.box(0, 0.3, 0, 3.26, 0.2, 11.8, navy);
  h.box(0, 1.55, -0.8, 2.2, 1.05, 5.4, hull);
  h.box(0, 1.62, -0.4, 2.26, 0.48, 4.4, glass);
  for (const sx of [-1.14, 1.14]) h.box(sx, 1.55, -1.0, 0.06, 0.3, 2.8, warm);
  h.cylinder(0, 4.4, 0.2, 0.16, 6.2, 0xd8e2ec);
  return h.finish().geometry;
}

const BEAM_LENGTH = 140;
const BEAM_TILT = 0.11; // rad below horizontal
const BEAM_FADE_START = 0.4; // fraction of the length at full brightness before the quadratic fade to black
const BEAM_OPACITY = 0.16;

/** Two opposed light cones whose vertex colour fades to pure black, which additive blending renders as nothing. */
function buildLighthouseSweepGeo(): THREE.BufferGeometry {
  const cyan = new THREE.Color(0x64f0ff);
  const mkBeam = (dir: -1 | 1) => {
    const g = new THREE.CylinderGeometry(0.55, 11.0, BEAM_LENGTH, 18, 6, true);
    const pos = g.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const t = 0.5 - pos.getY(i) / BEAM_LENGTH; // 0 at the emitter, 1 at the open far end
      const fade = Math.max(0, 1 - Math.max(0, t - BEAM_FADE_START) / (1 - BEAM_FADE_START)) ** 2;
      colors[i * 3] = cyan.r * fade;
      colors[i * 3 + 1] = cyan.g * fade;
      colors[i * 3 + 2] = cyan.b * fade;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    // Point open wide bell outward from origin along +Z or -Z tilted slightly downward
    g.rotateX(dir > 0 ? -Math.PI / 2 + BEAM_TILT : Math.PI / 2 - BEAM_TILT);
    g.translate(0, -Math.sin(BEAM_TILT) * BEAM_LENGTH / 2, dir * Math.cos(BEAM_TILT) * BEAM_LENGTH / 2);
    return g;
  };
  const a = mkBeam(1);
  const b = mkBeam(-1);
  const merged = mergeGeometries([a, b]);
  a.dispose();
  b.dispose();
  return merged;
}

/** Single-sided additive beam with Fresnel-feathered edges. Fog is off: it would tint the faded end back into view. */
function createBeamMaterial(): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: BEAM_OPACITY,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
    fog: false,
  });
  mat.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBeamNormal;\nvarying vec3 vBeamView;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvBeamNormal = normalMatrix * normal;\nvBeamView = -mvPosition.xyz;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBeamNormal;\nvarying vec3 vBeamView;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.a *= pow(abs(dot(normalize(vBeamNormal), normalize(vBeamView))), 1.6);`,
      );
  };
  return mat;
}

export function createKuroganeMotionRig(group: THREE.Group, route: NetworkRoute, low: boolean): TransitRig {
  const sharedMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.36,
    metalness: 0.24,
  });

  // 1. Ridge Coastal Express (3-car train along y = 23.0 m hillside viaduct)
  const trainPath = compilePath(RIDGE_EXPRESS_PATH);
  const leadGeo = buildExpressCarGeo('lead', low);
  const midGeo = buildExpressCarGeo('mid', low);
  const tailGeo = buildExpressCarGeo('tail', low);
  const trainCars: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const geo = i === 0 ? leadGeo : i === 2 ? tailGeo : midGeo;
    const mesh = new THREE.Mesh(geo, sharedMat);
    mesh.name = `Ridge Coastal Express car ${i}`;
    mesh.userData.disposeMaterial = i === 0;
    mesh.frustumCulled = false;
    mesh.castShadow = !low;
    mesh.receiveShadow = true;
    group.add(mesh);
    trainCars.push(mesh);
  }

  // 2. Two Illuminated Kurogane Bay Ferries (phased so lead crosses under s5BridgeJump at t ~ 34-38 s)
  const ferryGeo = buildFerryGeo(low);
  const ferryPaths = [
    compilePath([[-355, -1.8, 108], [-112, -1.8, 128]]),
    compilePath([[-108, -1.8, 62], [-328, -1.8, 44]]),
  ] as const;
  const ferries: THREE.Mesh[] = ferryPaths.map((_, idx) => {
    const mesh = new THREE.Mesh(ferryGeo, sharedMat);
    mesh.name = `Kurogane Bay Ferry ${idx}`;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  });

  // 3. Offshore Wind Turbine Rotors (3 turbines in East bay)
  const rotorGeo = buildTurbineRotorGeo();
  const rotors: THREE.Mesh[] = TURBINE_HUBS.map(([hx, hy, hz, yaw], idx) => {
    const mesh = new THREE.Mesh(rotorGeo, sharedMat);
    mesh.name = `Kurogane Turbine Rotor ${idx}`;
    mesh.position.set(hx, hy, hz);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = yaw;
    group.add(mesh);
    return mesh;
  });

  // 4. Harbour Patrol Drones over Kurogane Strait & Spire headland
  const droneGeo = buildDroneGeo();
  const droneCount = low ? 1 : 3;
  const drones = new THREE.InstancedMesh(droneGeo, sharedMat, droneCount);
  drones.name = 'Kurogane Patrol Drones';
  drones.frustumCulled = false;
  group.add(drones);

  // 5. Spinning S2 Cliff Gallery Ceiling Exhaust Fan Rotors
  const s2 = route.edgeById('s2CliffGallery');
  const fanGeo = buildGalleryFanRotorGeo();
  const galleryFans: THREE.Mesh[] = s2
    ? GALLERY_FAN_US.map((u, idx) => {
        const f = edgeFrame(s2, u, 0.7, 0.7);
        const mesh = new THREE.Mesh(fanGeo, sharedMat);
        mesh.name = `Kurogane Gallery Fan ${idx}`;
        mesh.position.set(f.x, f.y + 6.45, f.z);
        mesh.userData.noShadowCast = true;
        group.add(mesh);
        return mesh;
      })
    : [];

  // 6. Kurogane Ridge Station Departure Light Bar synced with Express transit window
  const stationBarMat = new THREE.MeshBasicMaterial({ color: 0x00e8ff });
  const stationBar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 62.0), stationBarMat);
  stationBar.name = 'Kurogane Station Departure Bar';
  stationBar.position.set(-601.5, 24.4, -300);
  stationBar.rotation.y = -0.016;
  stationBar.userData.disposeMaterial = true;
  group.add(stationBar);

  // 7. Moored Rocking Night Yachts along K6 Strait Marina
  const yachtGeo = buildYachtGeo();
  const moorings = kuroganeMarinaMoorings(route);
  const yachts: { mesh: THREE.Mesh; baseY: number; phase: number }[] = moorings.map((m, idx) => {
    const mesh = new THREE.Mesh(yachtGeo, sharedMat);
    mesh.name = `Kurogane Marina Yacht ${idx}`;
    mesh.position.set(m.x, -1.8, m.z);
    mesh.rotation.set(0, m.yaw, 0);
    mesh.receiveShadow = true;
    group.add(mesh);
    return { mesh, baseY: -1.8, phase: idx * 1.4 };
  });

  // 8. Observatory Spire Rotating Lighthouse Sweep Beam (High preset only)
  let lighthouseBeam: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null;
  if (!low) {
    lighthouseBeam = new THREE.Mesh(buildLighthouseSweepGeo(), createBeamMaterial());
    lighthouseBeam.name = 'Kurogane Observatory Sweep Beam';
    lighthouseBeam.position.set(-137.0, 74.0, 427.5);
    lighthouseBeam.userData.disposeMaterial = true;
    lighthouseBeam.userData.noShadowCast = true;
    lighthouseBeam.frustumCulled = false;
    group.add(lighthouseBeam);
  }

  // 9. Drifting Silver Sea Mist below the ridge roads & beneath `s5BridgeJump` (High only; leaves road decks clear!)
  let seaMist: THREE.InstancedMesh | null = null;
  let seaMistMat: THREE.MeshBasicMaterial | null = null;
  const mistSeeds: readonly { x: number; y: number; z: number; sx: number; sz: number; yaw: number; speed: number }[] = [
    // Valley below `s1ViaductClimb` / `s2CliffGallery` (`y = 3.2..5.5 m`, well below `y = 14 m` road!)
    { x: -165, y: 3.6, z: -335, sx: 68, sz: 34, yaw: 0.25, speed: 1.8 },
    { x: -295, y: 4.8, z: -368, sx: 76, sz: 38, yaw: -0.18, speed: 1.4 },
    { x: -410, y: 5.2, z: -340, sx: 72, sz: 36, yaw: 0.32, speed: 1.6 },
    // Between western ridges below `s3aRidgeClimb` / S4 switchbacks
    { x: -468, y: 4.4, z: -185, sx: 56, sz: 32, yaw: 0.12, speed: 1.5 },
    // Floating silver cloud-mist sheets strictly BELOW `s5BridgeJump` (`y = 2.6..4.4 m`, leaving ferry hole clear!)
    { x: -348, y: 3.8, z: 46, sx: 78, sz: 44, yaw: 0.4, speed: 2.1 },
    { x: -190, y: 4.2, z: 184, sx: 84, sz: 48, yaw: -0.22, speed: 1.9 },
    { x: -362, y: 4.4, z: 198, sx: 82, sz: 46, yaw: 0.18, speed: 1.7 },
  ];
  if (!low) {
    const mistGeo = new THREE.PlaneGeometry(1, 1);
    mistGeo.rotateX(-Math.PI * 0.5);
    seaMistMat = new THREE.MeshBasicMaterial({
      color: 0xb8cfe0,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    seaMist = new THREE.InstancedMesh(mistGeo, seaMistMat, mistSeeds.length);
    seaMist.name = 'Kurogane Silver Sea Mist';
    seaMist.userData.disposeMaterial = true;
    seaMist.userData.noShadowCast = true;
    seaMist.frustumCulled = false;
    group.add(seaMist);
  }

  const scratchPos = new THREE.Vector3();
  const scratchObj = new THREE.Object3D();

  function update(time: number, presentation?: RacePresentation): void {
    const lapVar = laterLapFactor(presentation);
    const lapIdx = presentation ? Math.max(0, presentation.laterLap) : 0;
    // Express sweep: period 48 s, reaches S3a->J1_SPLIT zone (-605, 23, -295..-245) at t ~ 19-22 s
    const trainCycle = (((time - 1.2) % 48) + 48) % 48;
    const headDist = -45 + trainCycle * 35.5;
    let trainZAtStation = -9999;
    for (let i = 0; i < trainCars.length; i++) {
      const carDist = headDist - i * 16.8;
      const visible = carDist >= 4 && carDist <= trainPath.total - 4;
      const car = trainCars[i];
      car.visible = visible;
      if (visible) {
        const yaw = samplePolylineInto(trainPath, carDist, scratchPos);
        car.position.set(scratchPos.x, scratchPos.y + 0.15, scratchPos.z);
        car.rotation.set(0, yaw, 0);
        if (i === 0) trainZAtStation = scratchPos.z;
      }
    }

    // Pulse Kurogane Ridge Station departure light bar amber when Express arrives at platform
    const arriving = trainZAtStation >= -385 && trainZAtStation <= -230;
    const pulse = 0.7 + 0.3 * Math.sin(time * (arriving ? 9.0 : 2.2));
    stationBarMat.color.setRGB(
      (arriving ? 1.0 : 0.08) * pulse * 2.1,
      (arriving ? 0.62 : 0.88) * pulse * 2.1,
      (arriving ? 0.18 : 1.0) * pulse * 2.1,
    );

    // Ferries glide across bay channel (t = 34-38 s puts ferry 0 right under s5BridgeJump around x=-280, z=114)
    for (let i = 0; i < ferries.length; i++) {
      const fp = ferryPaths[i];
      const period = 48;
      const offset = i === 0 ? -19.0 : 4.0;
      const frac = ((((time + offset) / period) % 1) + 1) % 1;
      const yaw = samplePolylineInto(fp, frac * fp.total, scratchPos);
      ferries[i].position.set(scratchPos.x, scratchPos.y + Math.sin(time * 1.4 + i) * 0.08, scratchPos.z);
      ferries[i].rotation.set(0, yaw, 0);
    }

    // Turbine blades rotate smoothly
    for (let i = 0; i < rotors.length; i++) {
      rotors[i].rotation.z = time * (0.42 + i * 0.04) + i * 1.1;
    }

    // Gallery exhaust fans spin overhead
    for (let i = 0; i < galleryFans.length; i++) {
      galleryFans[i].rotation.y = time * 5.2 + i * 1.1;
    }

    // Moored yachts bob gently along strait slips
    for (const y of yachts) {
      y.mesh.position.y = y.baseY + Math.sin(time * 1.6 + y.phase) * 0.07;
      y.mesh.rotation.z = Math.sin(time * 1.15 + y.phase) * 0.032;
    }

    // Observatory Spire lighthouse beam sweeps the bay: off in daylight, dimmer at golden hour and dusk
    if (lighthouseBeam) {
      lighthouseBeam.visible = RENDER.nightGlow > 0.1;
      lighthouseBeam.material.opacity = BEAM_OPACITY * Math.min(1, RENDER.nightGlow);
      lighthouseBeam.rotation.y = time * 0.42;
    }

    // Harbour patrol drones loop cleanly at y = 26..32 m above the bay & Spire headland
    for (let i = 0; i < droneCount; i++) {
      const a = time * (0.28 + i * 0.05) + i * 2.1;
      const cx = i === 0 ? -245 : i === 1 ? -145 : -205;
      const cz = i === 0 ? 115 : i === 1 ? 375 : 220;
      const rx = i === 1 ? 34 : 46;
      const rz = i === 1 ? 26 : 38;
      scratchObj.position.set(cx + Math.cos(a) * rx, 26 + i * 3 + Math.sin(time * 1.8 + i) * 0.7, cz + Math.sin(a) * rz);
      scratchObj.rotation.set(0.08, Math.atan2(-Math.sin(a) * rx, Math.cos(a) * rz), -0.06);
      scratchObj.scale.set(1, 1, 1);
      scratchObj.updateMatrix();
      drones.setMatrixAt(i, scratchObj.matrix);
    }
    drones.instanceMatrix.needsUpdate = true;

    // Slowly drifting silver sea mist hovering below the ridge roads & bridge deck
    // On later laps, distant fog banks roll thicker & shift gently across the valley/bay while keeping decks clear!
    if (seaMist && seaMistMat) {
      const fogSwell = lapIdx % 2 === 1 ? 1.0 : 0.65;
      seaMistMat.opacity = 0.22 + lapVar * 0.12 * fogSwell;
      const scaleMult = 1 + lapVar * (0.28 * fogSwell);
      const liftY = lapVar * (0.75 * fogSwell);
      for (let i = 0; i < mistSeeds.length; i++) {
        const ms = mistSeeds[i];
        const driftX = Math.sin(time * (0.14 + lapVar * 0.05) * ms.speed + i * 1.3 + lapIdx * 1.1) * (14.0 + lapVar * 12.0);
        const driftZ = Math.cos(time * (0.11 + lapVar * 0.04) * ms.speed + i * 0.9 + lapIdx * 0.7) * (9.0 + lapVar * 8.0);
        scratchObj.position.set(ms.x + driftX, ms.y + liftY + Math.sin(time * 0.25 + i) * 0.28, ms.z + driftZ);
        scratchObj.rotation.set(0, ms.yaw, 0);
        scratchObj.scale.set(ms.sx * scaleMult, 1, ms.sz * scaleMult);
        scratchObj.updateMatrix();
        seaMist.setMatrixAt(i, scratchObj.matrix);
      }
      seaMist.instanceMatrix.needsUpdate = true;
    }
  }

  update(0);
  return { update };
}
