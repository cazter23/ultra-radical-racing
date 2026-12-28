// Dynamic alpine storm motion rig for Arashi Dam & Canyon (`c4-arashi-dam`):
// - Dusk aerial cable-car gliding across the gorge above S0/S1 at t ~ 16-22 s
// - Animated intake warning beacons atop the 4 S3 Dam Crest intake towers
// - Rotating ceiling ventilation fans inside `damTunnelWest`
// - UV-scrolling spillway water-foam ribbons down the 4 dam spillway chutes + S5 flank discharge chutes
// - Staggered UV-scrolling Waterfall Gallery cascades pouring past `s1EastClimb` open windows + gorge mist plumes
// Visual only, Node-safe, zero per-frame allocations, clean GPU disposal via `disposeCityGroup`.
import * as THREE from 'three';
import type { NetworkRoute } from '../track/NetworkRoute';
import { edgeFrame } from './cityPlanning';
import { Harbour } from './harbourArt';
import { laterLapFactor, type RacePresentation } from './racePresentation';
import { RENDER } from './renderConfig';
import type { TransitRig } from './transitArt';
import {
  ARASHI_CABLEWAY_PATH,
  ARASHI_INTAKE_TOWER_US,
  ARASHI_PALETTE as P,
  ARASHI_SPILLWAY_US,
  ARASHI_TUNNEL_FAN_US,
  headingOf,
} from './districtPasses/arashiCommon';

interface PathSeg {
  x0: number;
  y0: number;
  z0: number;
  dx: number;
  dy: number;
  dz: number;
  len: number;
  dStart: number;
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
    const len = Math.hypot(dx, dy, dz) || 1;
    segs.push({ x0, y0, z0, dx, dy, dz, len, dStart: total });
    total += len;
  }
  return { segs, total };
}

function samplePathInto(path: { segs: PathSeg[]; total: number }, dist: number, outPos: THREE.Vector3): number {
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

/** Mountain ropeway cable-car cabin hanging beneath its twin haul-cable hanger arm. */
function buildCableCarGeo(low: boolean): THREE.BufferGeometry {
  const h = new Harbour();
  const crimson = 0xc8323c;
  const cream = 0xe8e4d8;
  const warmGlass = 0xffcf7a;

  h.box(0, 0.6, 0, 3.1, 0.42, 3.8, P.steelDark);
  h.beam([0, 0.5, -1.1], [0, -2.2, -0.5], 0.24, P.steelMid);
  h.beam([0, 0.5, 1.1], [0, -2.2, 0.5], 0.24, P.steelMid);
  h.box(0, -2.25, 0, 3.2, 0.42, 6.2, P.steelDark);
  h.box(0, -3.7, 0, 3.4, 2.5, 6.6, crimson);
  h.box(0, -3.1, 0, 3.5, 1.05, 6.0, warmGlass);
  h.box(0, -4.65, 0, 3.45, 0.45, 6.5, cream);
  if (!low) {
    for (const dz of [-2.2, 0, 2.2]) {
      h.box(0, -3.1, dz, 3.56, 1.1, 0.22, P.steelDark);
    }
  }
  return h.finish().geometry;
}

/** Four-blade tunnel ceiling jet-fan rotor (spins around local Y axis). */
function buildTunnelFanRotorGeo(): THREE.BufferGeometry {
  const h = new Harbour();
  h.cylinder(0, 0, 0, 0.52, 0.22, P.sodium);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    h.beam([Math.sin(a) * 0.2, 0, Math.cos(a) * 0.2], [Math.sin(a) * 1.05, 0, Math.cos(a) * 1.05], 0.26, P.mastSteel, 0.06);
  }
  return h.finish().geometry;
}

/** Procedural Node-safe seamless vertical whitewater foam-streak texture for spillways & waterfalls. */
function createSpillwayFoamTexture(size = 64, brokenEdges = false): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const wobble = brokenEdges ? Math.sin(v * Math.PI * 6) * 0.08 : 0;
      const edgeFade = Math.max(0, Math.sin(Math.min(1, Math.max(0, u + wobble)) * Math.PI));
      const streak1 = 0.5 + 0.5 * Math.sin(u * Math.PI * 10 + Math.sin(v * Math.PI * 2) * 1.2);
      const streak2 = 0.5 + 0.5 * Math.sin(u * Math.PI * 18 - v * Math.PI * 4);
      const foam = 0.55 + 0.45 * Math.sin(v * Math.PI * 6 + streak1 * 2.5);
      const intensity = Math.min(1, (0.35 + 0.45 * streak1 + 0.2 * streak2) * foam);
      const alpha = Math.max(0, Math.min(1, edgeFade * (brokenEdges ? 0.24 + 0.72 * intensity : 0.28 + 0.68 * intensity)));
      const k = (y * size + x) * 4;
      data[k] = Math.round(182 + 73 * intensity);
      data[k + 1] = Math.round(224 + 31 * intensity);
      data[k + 2] = Math.round(240 + 15 * intensity);
      data[k + 3] = Math.round(alpha * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, brokenEdges ? 2.6 : 2.2);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** Procedural Node-safe soft radial mist/spray plume texture. */
function createMistPlumeTexture(size = 64): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ny = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const nx = (x / (size - 1)) * 2 - 1;
      const r2 = nx * nx + ny * ny;
      const falloff = Math.max(0, 1 - r2);
      const puff = 0.72 + 0.28 * Math.sin(nx * 5.2 + ny * 3.7) * Math.cos(ny * 4.4 - nx * 2.1);
      const alpha = Math.pow(falloff, 1.8) * puff * 0.44;
      const k = (y * size + x) * 4;
      data[k] = 220;
      data[k + 1] = 236;
      data[k + 2] = 244;
      data[k + 3] = Math.round(Math.max(0, Math.min(1, alpha)) * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** Builds merged 4-chute dam spillway + S5 flanking operating chute water-foam ribbons. */
function buildSpillwayFoamGeo(route: NetworkRoute): THREE.BufferGeometry | null {
  const s3 = route.edgeById('s3DamCrest');
  if (!s3) return null;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const halfW = 7.4;
  const steps = 8;

  for (const u of ARASHI_SPILLWAY_US) {
    const f = edgeFrame(s3, u, 0.56, 0.56);
    const base = pos.length / 3;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const out = 10.6 + t * 10.0 + Math.sin(t * Math.PI) * 0.45;
      const y = 15.6 * (1 - t) + -1.0 * t + Math.sin(t * Math.PI) * 0.55;
      const cx = f.x - f.rx * out;
      const cz = f.z - f.rz * out;
      pos.push(cx - f.tx * halfW, y, cz - f.tz * halfW, cx + f.tx * halfW, y, cz + f.tz * halfW);
      uv.push(0, t, 1, t);
    }
    for (let s = 0; s < steps; s++) {
      const a = base + s * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }

  // S5 operating side-spillway chutes pouring into the plunge pool below the jump (strictly outside barriers!)
  const s5 = route.edgeById('s5SpillwayJump');
  if (s5) {
    for (const u of [58, 108, 148]) {
      const f = edgeFrame(s5, u, 0.56, 0.56);
      const base = pos.length / 3;
      const startLat = -(f.leftOuter + 9.8);
      const endLat = -(f.leftOuter + 24.0);
      const w = 3.5;
      for (let s = 0; s <= 5; s++) {
        const t = s / 5;
        const lat = startLat + (endLat - startLat) * t;
        const y = (f.y - 0.5) * (1 - t) + -1.2 * t + Math.sin(t * Math.PI) * 0.6;
        const cx = f.x + f.rx * lat;
        const cz = f.z + f.rz * lat;
        pos.push(cx - f.tx * w, y, cz - f.tz * w, cx + f.tx * w, y, cz + f.tz * w);
        uv.push(0, t, 1, t);
      }
      for (let s = 0; s < 5; s++) {
        const a = base + s * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Hero Scene 1 animated cascade: staggered waterfall ribbons pouring off the sculpted granite cliff
 * lip outside `s1EastClimb`'s Waterfall Gallery windows (`u = 198..272 m`, right/+lat side).
 */
function buildWaterfallCascadeGeo(route: NetworkRoute, low: boolean): THREE.BufferGeometry | null {
  const s1 = route.edgeById('s1EastClimb');
  if (!s1) return null;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  const ribbons: readonly { u: number; halfW: number; latOut: number; topH: number; dropDepth: number }[] = low
    ? [
        { u: 212, halfW: 5.5, latOut: 7.4, topH: 28, dropDepth: 2.0 },
        { u: 236, halfW: 7.2, latOut: 6.8, topH: 32, dropDepth: 2.2 },
        { u: 260, halfW: 5.8, latOut: 7.5, topH: 27, dropDepth: 2.0 },
      ]
    : [
        { u: 204, halfW: 4.8, latOut: 7.8, topH: 26, dropDepth: 1.8 },
        { u: 218, halfW: 6.2, latOut: 6.6, topH: 30, dropDepth: 2.2 },
        { u: 234, halfW: 7.6, latOut: 6.2, topH: 33, dropDepth: 2.4 },
        { u: 250, halfW: 6.0, latOut: 7.2, topH: 30, dropDepth: 2.2 },
        { u: 266, halfW: 5.0, latOut: 7.8, topH: 26, dropDepth: 1.8 },
      ];

  const steps = 8;
  for (const rb of ribbons) {
    const f = edgeFrame(s1, rb.u, 0.56, 0.56);
    const base = pos.length / 3;
    const topY = f.y + rb.topH;
    const botY = f.y - rb.dropDepth;
    const startLat = f.rightOuter + rb.latOut + 2.6;
    const endLat = f.rightOuter + rb.latOut - 1.2; // arcs cleanly down past the open gallery window bay!
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      // Parabolic free-fall arc off the granite cliff lip
      const lat = startLat + (endLat - startLat) * Math.sqrt(t);
      const y = topY - (topY - botY) * (t * t * 0.72 + t * 0.28);
      const cx = f.x + f.rx * lat;
      const cz = f.z + f.rz * lat;
      pos.push(
        cx - f.tx * rb.halfW, y, cz - f.tz * rb.halfW,
        cx + f.tx * rb.halfW, y, cz + f.tz * rb.halfW,
      );
      uv.push(0, t, 1, t);
    }
    for (let s = 0; s < steps; s++) {
      const a = base + s * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the Arashi Dam & Canyon motion rig: aerial cable-car, intake tower warning beacons,
 * `damTunnelWest` spinning ventilation fans, UV-scrolling spillway foam ribbons, Waterfall Gallery
 * staggered cascades, and softly billowing gorge mist plumes.
 */
export function createArashiMotionRig(group: THREE.Group, route: NetworkRoute, low: boolean): TransitRig {
  const sharedMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.38,
    metalness: 0.26,
  });

  // 1. Dusk Aerial Cable-Car Gondola (crosses gorge above S0/S1 at t ~ 16-22 s on Lap 1 & every 45 s)
  const cablePath = compilePath(ARASHI_CABLEWAY_PATH);
  const cableCar = new THREE.Mesh(buildCableCarGeo(low), sharedMat);
  cableCar.name = 'Arashi Gorge Cable Car';
  cableCar.userData.disposeMaterial = true;
  cableCar.frustumCulled = false;
  cableCar.castShadow = !low;
  cableCar.receiveShadow = true;
  group.add(cableCar);

  // 2. Rotating Ventilation Fans inside `damTunnelWest` (single InstancedMesh, 1 draw call)
  const west = route.edgeById('damTunnelWest');
  const fanAnchors: { x: number; y: number; z: number }[] = west
    ? ARASHI_TUNNEL_FAN_US.map(u => {
        const f = edgeFrame(west, u, 0.56, 0.56);
        return { x: f.x, y: f.y + 7.25, z: f.z };
      })
    : [];
  let fansMesh: THREE.InstancedMesh | null = null;
  if (fanAnchors.length > 0) {
    fansMesh = new THREE.InstancedMesh(buildTunnelFanRotorGeo(), sharedMat, fanAnchors.length);
    fansMesh.name = 'Arashi Tunnel West Ventilation Fans';
    fansMesh.userData.noShadowCast = true;
    fansMesh.frustumCulled = false;
    group.add(fansMesh);
  }

  // 3. Animated Intake Warning Beacons atop the 4 S3 Dam Crest intake towers (1 draw call)
  const s3 = route.edgeById('s3DamCrest');
  let beaconsMesh: THREE.InstancedMesh | null = null;
  if (s3) {
    const beaconGeo = new THREE.BoxGeometry(0.85, 0.65, 0.85);
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    beaconsMesh = new THREE.InstancedMesh(beaconGeo, beaconMat, ARASHI_INTAKE_TOWER_US.length);
    beaconsMesh.name = 'Arashi Dam Intake Warning Beacons';
    beaconsMesh.userData.disposeMaterial = true;
    beaconsMesh.userData.noShadowCast = true;
    const mat4 = new THREE.Matrix4();
    ARASHI_INTAKE_TOWER_US.forEach((u, i) => {
      const f = edgeFrame(s3, u, 0.56, 0.56);
      const lat = f.rightOuter + 4.4;
      mat4.makeRotationY(headingOf(f.tx, f.tz));
      mat4.setPosition(f.x + f.rx * lat, 35.15, f.z + f.rz * lat);
      beaconsMesh!.setMatrixAt(i, mat4);
    });
    beaconsMesh.computeBoundingSphere();
    group.add(beaconsMesh);
  }

  // 4. UV-Scrolling Spillway Water-Foam Ribbons down the 4 dam chutes + S5 flank discharge chutes
  const foamGeo = buildSpillwayFoamGeo(route);
  let foamTex: THREE.DataTexture | null = null;
  let foamMat: THREE.MeshBasicMaterial | null = null;
  if (foamGeo) {
    foamTex = createSpillwayFoamTexture(64, false);
    foamMat = new THREE.MeshBasicMaterial({
      map: foamTex,
      transparent: true,
      opacity: 0.74,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    foamMat.addEventListener('dispose', () => foamTex?.dispose());
    const foamMesh = new THREE.Mesh(foamGeo, foamMat);
    foamMesh.name = 'Arashi Dam Spillway Foam Ribbons';
    foamMesh.userData.disposeMaterial = true;
    foamMesh.userData.noShadowCast = true;
    group.add(foamMesh);
  }

  // 5. Hero Scene 1: Staggered Waterfall Gallery cascade ribbons outside `s1EastClimb` windows
  const waterfallGeo = buildWaterfallCascadeGeo(route, low);
  let waterfallTex: THREE.DataTexture | null = null;
  let wfMat: THREE.MeshBasicMaterial | null = null;
  if (waterfallGeo) {
    waterfallTex = createSpillwayFoamTexture(64, true);
    wfMat = new THREE.MeshBasicMaterial({
      map: waterfallTex,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    wfMat.addEventListener('dispose', () => waterfallTex?.dispose());
    const wfMesh = new THREE.Mesh(waterfallGeo, wfMat);
    wfMesh.name = 'Arashi Waterfall Gallery Cascade';
    wfMesh.userData.disposeMaterial = true;
    wfMesh.userData.noShadowCast = true;
    group.add(wfMesh);
  }

  // 6. Soft billowing mist & spray plumes at the Dam spillway base, Waterfall plunge & S5 gorge drop
  //    (strictly below road sightline level — zero visual obstruction!)
  interface MistAnchor { x: number; y: number; z: number; sx: number; sy: number; yaw: number; phase: number }
  const mistAnchors: MistAnchor[] = [];
  if (s3) {
    for (let i = 0; i < ARASHI_SPILLWAY_US.length; i++) {
      const f = edgeFrame(s3, ARASHI_SPILLWAY_US[i], 0.56, 0.56);
      mistAnchors.push({
        x: f.x - f.rx * 22.5,
        y: 2.2,
        z: f.z - f.rz * 22.5,
        sx: 24,
        sy: 11,
        yaw: headingOf(f.tx, f.tz),
        phase: i * 1.4,
      });
    }
  }
  const s1 = route.edgeById('s1EastClimb');
  if (s1) {
    for (const [u, ph] of [[218, 0.4], [244, 2.1]] as const) {
      const f = edgeFrame(s1, u, 0.56, 0.56);
      const lat = f.rightOuter + 5.8;
      mistAnchors.push({
        x: f.x + f.rx * lat,
        y: f.y + 1.8,
        z: f.z + f.rz * lat,
        sx: 18,
        sy: 9,
        yaw: headingOf(f.tx, f.tz) + Math.PI * 0.5,
        phase: ph,
      });
    }
  }
  const s5 = route.edgeById('s5SpillwayJump');
  if (s5 && !low) {
    for (const [u, ph] of [[75, 1.1], [135, 3.2]] as const) {
      const f = edgeFrame(s5, u, 0.56, 0.56);
      const lat = -(f.leftOuter + 24.5);
      mistAnchors.push({
        x: f.x + f.rx * lat,
        y: 1.8,
        z: f.z + f.rz * lat,
        sx: 22,
        sy: 10,
        yaw: headingOf(f.tx, f.tz) + Math.PI * 0.5,
        phase: ph,
      });
    }
  }

  let mistMesh: THREE.InstancedMesh | null = null;
  let mistMat: THREE.MeshBasicMaterial | null = null;
  if (mistAnchors.length > 0) {
    const mistTex = createMistPlumeTexture(64);
    const mistGeo = new THREE.PlaneGeometry(1, 1);
    mistMat = new THREE.MeshBasicMaterial({
      map: mistTex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    mistMat.addEventListener('dispose', () => mistTex.dispose());
    mistMesh = new THREE.InstancedMesh(mistGeo, mistMat, mistAnchors.length);
    mistMesh.name = 'Arashi Gorge Spray Plumes';
    mistMesh.userData.disposeMaterial = true;
    mistMesh.userData.noShadowCast = true;
    mistMesh.frustumCulled = false;
    group.add(mistMesh);
  }

  // Pre-allocated scratch objects — zero per-frame allocations!
  const scratchPos = new THREE.Vector3();
  const scratchObj = new THREE.Object3D();
  const scratchCol = new THREE.Color();

  function update(time: number, presentation?: RacePresentation): void {
    const lapVar = laterLapFactor(presentation);
    // Aerial cable-car: 45 s smooth ping-pong cycle, crossing center gorge (x ~ -30 m) right at t = 16..22 s!
    const cycle = (((time - 7.75) % 45) + 45) % 45;
    const uNorm = cycle < 22.5 ? cycle / 22.5 : (45 - cycle) / 22.5;
    const ease = 0.08 + 0.84 * (uNorm * uNorm * (3 - 2 * uNorm));
    const yaw = samplePathInto(cablePath, ease * cablePath.total, scratchPos);
    cableCar.position.copy(scratchPos);
    cableCar.rotation.set(0, yaw, Math.sin(time * 0.7) * 0.025);

    // Spinning ventilation fans inside damTunnelWest
    if (fansMesh) {
      for (let i = 0; i < fanAnchors.length; i++) {
        const a = fanAnchors[i];
        scratchObj.position.set(a.x, a.y, a.z);
        scratchObj.rotation.set(0, time * (7.5 + (i % 2) * 1.4) + i * 0.9, 0);
        scratchObj.scale.set(1, 1, 1);
        scratchObj.updateMatrix();
        fansMesh.setMatrixAt(i, scratchObj.matrix);
      }
      fansMesh.instanceMatrix.needsUpdate = true;
    }

    // Staggered dusk intake warning beacons (pulse faster during elevated later-lap spillway release)
    if (beaconsMesh) {
      const glowScale = (0.65 + 1.15 * Math.min(1, RENDER.nightGlow)) * (1 + lapVar * 0.28);
      const rate = 3.2 + lapVar * 2.0;
      for (let i = 0; i < ARASHI_INTAKE_TOWER_US.length; i++) {
        const pulse = 0.25 + 0.75 * Math.max(0, Math.sin(time * rate - i * 0.95)) ** 2;
        if (i % 2 === 0) {
          scratchCol.setRGB(1.0, 0.62, 0.16).multiplyScalar(glowScale * pulse);
        } else {
          scratchCol.setRGB(0.18, 0.92, 1.0).multiplyScalar(glowScale * pulse);
        }
        beaconsMesh.setColorAt(i, scratchCol);
      }
      if (beaconsMesh.instanceColor) beaconsMesh.instanceColor.needsUpdate = true;
    }

    // UV-scrolling spillway & waterfall foam ribbons (elevated spillway release volume on later laps!)
    if (foamTex && foamMat) {
      foamTex.offset.y = -((time * (0.95 + lapVar * 0.62)) % 1);
      foamMat.opacity = 0.74 + lapVar * 0.18;
    }
    if (waterfallTex && wfMat) {
      waterfallTex.offset.y = -((time * (1.38 + lapVar * 0.46)) % 1);
      wfMat.opacity = 0.82 + lapVar * 0.12;
    }

    // Softly rising & pulsing spray plumes at spillway & waterfall bases (billow fuller on later laps, stay below road!)
    if (mistMesh && mistMat) {
      mistMat.opacity = 0.62 + lapVar * 0.18;
      const volScale = 1 + lapVar * 0.36;
      for (let i = 0; i < mistAnchors.length; i++) {
        const m = mistAnchors[i];
        const wave = Math.sin(time * (0.85 + lapVar * 0.35) + m.phase);
        scratchObj.position.set(m.x, m.y + lapVar * 0.65 + wave * (1.15 + lapVar * 0.35), m.z);
        scratchObj.rotation.set(0, m.yaw, 0);
        scratchObj.scale.set(m.sx * volScale * (1 + wave * 0.08), m.sy * volScale * (1 + wave * 0.12), 1);
        scratchObj.updateMatrix();
        mistMesh.setMatrixAt(i, scratchObj.matrix);
      }
      mistMesh.instanceMatrix.needsUpdate = true;
    }
  }

  update(0);
  return { update };
}
