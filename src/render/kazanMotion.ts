// Dynamic dusk motion rig for Course 8 ("Kazan Steelworks & Quarry", `c8-kazan-steelworks`):
// - Animated overhead ore-conveyor hopper buckets gliding along trusses above S0 Foundry Yard & S3 Slag Canal
// - Pulsing molten-orange blast-furnace flare beacons atop Twin Blast Furnaces, Cooling Stack & Ore Crusher
// - Rotating ceiling exhaust fans inside `slagTunnel` (`KAZAN_TUNNEL_FAN_US`)
// - Lightweight UV-scrolling rising furnace steam/heat vent ribbons (zero particle emitters, zero per-frame allocs)
// Visual only, Node-safe, clean GPU disposal via `disposeCityGroup`.
import * as THREE from 'three';
import type { NetworkRoute } from '../track/NetworkRoute';
import { edgeFrame } from './cityPlanning';
import { Harbour } from './harbourArt';
import { laterLapFactor, type RacePresentation } from './racePresentation';
import { RENDER } from './renderConfig';
import type { TransitRig } from './transitArt';
import {
  KAZAN_CRUSHER_POS,
  KAZAN_FURNACE_TOWERS,
  KAZAN_HEARTH_POS,
  KAZAN_LADLE_POS,
  KAZAN_OVERHEAD_CONVEYOR_PATH,
  KAZAN_PALETTE as P,
  KAZAN_SLAG_CONVEYOR_PATH,
  KAZAN_TUNNEL_FAN_US,
} from './districtPasses/kazanCommon';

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
    segs.push({ x0, y0, z0, dx, dy, dz, len, dStart: total, yaw: Math.atan2(dx, dz) });
    total += len;
  }
  return { segs, total };
}

function samplePathInto(path: { segs: PathSeg[]; total: number }, dist: number, outPos: THREE.Vector3): number {
  const d = ((dist % path.total) + path.total) % path.total;
  for (let i = 0; i < path.segs.length; i++) {
    const s = path.segs[i];
    if (d <= s.dStart + s.len || i === path.segs.length - 1) {
      const f = (d - s.dStart) / s.len;
      outPos.set(s.x0 + s.dx * f, s.y0 + s.dy * f, s.z0 + s.dz * f);
      return s.yaw;
    }
  }
  return 0;
}

/** Heavy steel overhead ore-conveyor hopper bucket riding beneath its trolley arm. */
function buildHopperBucketGeo(): THREE.BufferGeometry {
  const h = new Harbour();
  h.box(0, 0.72, 0, 1.4, 0.36, 1.8, P.steelDark);
  h.box(0, 0.12, 0, 0.36, 1.0, 0.36, P.steelLight);
  h.box(0, -0.58, 0, 1.9, 1.15, 2.2, P.rustSteel);
  h.box(0, -0.05, 0, 1.75, 0.35, 1.95, P.oreOchre); // raw iron ore heap
  return h.finish().geometry;
}

/** Four-blade tunnel ceiling exhaust fan rotor (spins around local Y axis). */
function buildTunnelFanRotorGeo(): THREE.BufferGeometry {
  const h = new Harbour();
  h.cylinder(0, 0, 0, 0.52, 0.22, P.moltenOrange);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    h.beam(
      [Math.sin(a) * 0.2, 0, Math.cos(a) * 0.2],
      [Math.sin(a) * 1.08, 0, Math.cos(a) * 1.08],
      0.26,
      P.galvSteel,
      0.06,
    );
  }
  return h.finish().geometry;
}

/** Node-safe seamless vertical steam-plume DataTexture (scrolls gently upward along V). */
function createSteamPlumeTexture(size = 64): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const edgeFade = Math.sin(u * Math.PI);
      const topFade = Math.sin(v * Math.PI);
      const wisp1 = 0.5 + 0.5 * Math.sin(u * Math.PI * 6 + Math.sin(v * Math.PI * 2) * 1.6);
      const wisp2 = 0.5 + 0.5 * Math.sin(u * Math.PI * 10 - v * Math.PI * 4);
      const alpha = Math.max(0, Math.min(1, edgeFade * edgeFade * topFade * (0.14 + 0.34 * wisp1 * wisp2)));
      const k = (y * size + x) * 4;
      // Warm dusk furnace-lit steam plume tint
      data[k] = 248;
      data[k + 1] = 196;
      data[k + 2] = 158;
      data[k + 3] = Math.round(alpha * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 1.4);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** Builds one merged crossed-quad steam-vent & distant quarry bench dust geometry. */
function buildSteamVentsGeo(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];

  const appendCross = (cx: number, y0: number, cz: number, w: number, h: number, hex: number) => {
    const hw = w * 0.5;
    const cc = new THREE.Color(hex);
    for (const yaw of [0, Math.PI * 0.5]) {
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      const base = pos.length / 3;
      pos.push(
        cx - hw * c, y0, cz + hw * s,
        cx + hw * c, y0, cz - hw * s,
        cx + hw * 1.45 * c, y0 + h, cz - hw * 1.45 * s,
        cx - hw * 1.45 * c, y0 + h, cz + hw * 1.45 * s,
      );
      uv.push(0, 0, 1, 0, 1, 1, 0, 1);
      for (let k = 0; k < 4; k++) col.push(cc.r, cc.g, cc.b);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  };

  for (const bf of KAZAN_FURNACE_TOWERS) {
    appendCross(bf.x, bf.y0 + bf.height + 1.8, bf.z, 9.0, 22.0, 0xffd0aa);
  }
  // Rising steam plume venting up through the Furnace Hall clerestory directly above the ladle quench bay
  appendCross(KAZAN_LADLE_POS[0] + 0.5, 4.5, KAZAN_LADLE_POS[2] - 4.0, 6.2, 16.5, 0xffe4c8);
  // Heat-haze steam plume rising out of the glowing Slag Canal beneath `conveyorJump`
  appendCross(-176, 0.8, -52, 16.0, 11.0, 0xffcaa2);
  // Restrained cold ash-dust trail drifting along a distant open-pit quarry haul bench (z ~ 350..410)
  appendCross(-420, 2.0, 355, 18.0, 7.5, 0x9aa0a8);
  appendCross(-410, 3.2, 398, 16.0, 6.8, 0x9298a0);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  return geo;
}

/**
 * Builds the Kazan Steelworks & Quarry motion rig:
 * animated overhead ore-conveyor hopper buckets, pulsing molten-orange blast-furnace flare beacons,
 * rotating `slagTunnel` ceiling exhaust fans, and UV-scrolling furnace steam/heat vents.
 */
export function createKazanMotionRig(group: THREE.Group, route: NetworkRoute, low: boolean): TransitRig {
  const sharedMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.44,
    metalness: 0.48,
  });

  // 1. Animated overhead ore-conveyor hopper buckets along S0 Foundry Yard & S3 Slag Conveyor (1 InstancedMesh)
  const s0Path = compilePath(KAZAN_OVERHEAD_CONVEYOR_PATH);
  const s3Path = compilePath(KAZAN_SLAG_CONVEYOR_PATH);
  const s0Count = low ? 3 : 5;
  const s3Count = low ? 4 : 7;
  const totalBuckets = s0Count + s3Count;
  const bucketsMesh = new THREE.InstancedMesh(buildHopperBucketGeo(), sharedMat, totalBuckets);
  bucketsMesh.name = 'Kazan Ore Conveyor Buckets';
  bucketsMesh.userData.disposeMaterial = true;
  bucketsMesh.userData.noShadowCast = true;
  bucketsMesh.frustumCulled = false;
  group.add(bucketsMesh);

  // 2. Rotating ceiling exhaust fans inside `slagTunnel` (`KAZAN_TUNNEL_FAN_US`, 1 InstancedMesh)
  const tun = route.edgeById('slagTunnel');
  const fanAnchors: { x: number; y: number; z: number }[] = tun
    ? KAZAN_TUNNEL_FAN_US.map(u => {
        const f = edgeFrame(tun, u, 0.56, 0.56);
        return { x: f.x, y: f.y + 7.25, z: f.z };
      })
    : [];
  let fansMesh: THREE.InstancedMesh | null = null;
  if (fanAnchors.length > 0) {
    fansMesh = new THREE.InstancedMesh(buildTunnelFanRotorGeo(), sharedMat, fanAnchors.length);
    fansMesh.name = 'Kazan Slag Tunnel Exhaust Fans';
    fansMesh.userData.noShadowCast = true;
    fansMesh.frustumCulled = false;
    group.add(fansMesh);
  }

  // 3. Pulsing molten-orange blast-furnace flare beacons atop towers + Ore Crusher (1 InstancedMesh)
  const beaconAnchors: [number, number, number][] = [
    ...KAZAN_FURNACE_TOWERS.map(bf => [bf.x, bf.y0 + bf.height + 2.6, bf.z] as [number, number, number]),
    [KAZAN_CRUSHER_POS[0], KAZAN_CRUSHER_POS[1] + 35.0, KAZAN_CRUSHER_POS[2] - 2.0],
  ];
  const beaconGeo = new THREE.BoxGeometry(2.4, 1.5, 2.4);
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const beaconsMesh = new THREE.InstancedMesh(beaconGeo, beaconMat, beaconAnchors.length);
  beaconsMesh.name = 'Kazan Blast Furnace Flare Beacons';
  beaconsMesh.userData.disposeMaterial = true;
  beaconsMesh.userData.noShadowCast = true;
  const mat4 = new THREE.Matrix4();
  beaconAnchors.forEach(([x, y, z], i) => {
    mat4.makeTranslation(x, y, z);
    beaconsMesh.setMatrixAt(i, mat4);
  });
  beaconsMesh.computeBoundingSphere();
  group.add(beaconsMesh);

  // 4. Lightweight UV-scrolling furnace steam/heat vents & distant quarry bench dust (skipped on Low)
  let steamTex: THREE.DataTexture | null = null;
  if (!low) {
    steamTex = createSteamPlumeTexture(64);
    const steamMat = new THREE.MeshBasicMaterial({
      map: steamTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    steamMat.addEventListener('dispose', () => steamTex?.dispose());
    const steamMesh = new THREE.Mesh(buildSteamVentsGeo(), steamMat);
    steamMesh.name = 'Kazan Furnace Steam Vents';
    steamMesh.userData.disposeMaterial = true;
    steamMesh.userData.noShadowCast = true;
    group.add(steamMesh);
  }

  // 5. Localized ballistic shower of incandescent sparks around the Furnace Hall ladle pour (`KAZAN_LADLE_POS`)
  const sparkCount = low ? 14 : 36;
  const sparkGeo = new THREE.BoxGeometry(0.12, 0.34, 0.12);
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const sparksMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, sparkCount);
  sparksMesh.name = 'Kazan Furnace Ladle Sparks';
  sparksMesh.userData.disposeMaterial = true;
  sparksMesh.userData.noShadowCast = true;
  sparksMesh.frustumCulled = false;
  const sparkSeeds = Array.from({ length: sparkCount }, (_, i) => {
    const r = (k: number) => {
      const v = Math.sin((i + 1) * 31.7 + k * 17.3) * 43758.5453;
      return v - Math.floor(v);
    };
    return {
      vx: 0.8 + r(1) * 3.8, // spray slightly east toward shoulder edge (stays strictly clear of cars!)
      vy: 1.8 + r(2) * 4.4,
      vz: (r(3) - 0.5) * 6.4,
      phase: r(4) * 1.8,
      life: 0.85 + r(5) * 0.75,
    };
  });
  const sparkCol = new THREE.Color();
  for (let i = 0; i < sparkCount; i++) {
    sparkCol.setHex(i % 3 === 0 ? P.moltenWhite : P.moltenOrange).multiplyScalar(2.1);
    sparksMesh.setColorAt(i, sparkCol);
  }
  if (sparksMesh.instanceColor) sparksMesh.instanceColor.needsUpdate = true;
  group.add(sparksMesh);

  // 5b. Animated Open-Hearth Blast Furnace Tap Door & Molten Core Surge (`KAZAN_HEARTH_POS`, x = +14.2, z = -150)
  //     Lap 1 holds a steady glowing tap slit; later laps lift the heavy blast shutter wider with an intensified hearth surge.
  const [hx, hy, hz] = KAZAN_HEARTH_POS;
  const shutterGeo = new THREE.BoxGeometry(0.32, 1.55, 7.6);
  const shutterMat = new THREE.MeshStandardMaterial({ color: P.steelDark, roughness: 0.48, metalness: 0.65 });
  const hearthShutter = new THREE.Mesh(shutterGeo, shutterMat);
  hearthShutter.name = 'Kazan Furnace Hearth Door';
  hearthShutter.position.set(hx - 0.56, hy + 0.82, hz);
  hearthShutter.userData.disposeMaterial = true;
  hearthShutter.userData.noShadowCast = true;
  group.add(hearthShutter);

  const hearthCoreMat = new THREE.MeshBasicMaterial({ color: P.moltenWhite });
  const hearthCore = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.45, 6.2), hearthCoreMat);
  hearthCore.name = 'Kazan Furnace Opening Glow';
  hearthCore.position.set(hx - 0.36, hy - 0.05, hz);
  hearthCore.userData.disposeMaterial = true;
  hearthCore.userData.noShadowCast = true;
  group.add(hearthCore);

  // Pre-allocated scratch objects — zero per-frame allocations!
  const scratchPos = new THREE.Vector3();
  const scratchObj = new THREE.Object3D();
  const scratchCol = new THREE.Color();

  function update(time: number, presentation?: RacePresentation): void {
    const lapVar = laterLapFactor(presentation);
    // 1. Overhead ore-conveyor hopper buckets gliding smoothly along S0 & S3 trusses
    let idx = 0;
    for (let i = 0; i < s0Count; i++) {
      const dist = (i / s0Count) * s0Path.total + time * (5.8 + lapVar * 1.4);
      const yaw = samplePathInto(s0Path, dist, scratchPos);
      scratchObj.position.copy(scratchPos);
      scratchObj.rotation.set(0, yaw, Math.sin(time * 2.1 + i) * 0.03);
      scratchObj.scale.set(1, 1, 1);
      scratchObj.updateMatrix();
      bucketsMesh.setMatrixAt(idx++, scratchObj.matrix);
    }
    for (let i = 0; i < s3Count; i++) {
      const dist = (i / s3Count) * s3Path.total + time * (7.2 + lapVar * 1.6);
      const yaw = samplePathInto(s3Path, dist, scratchPos);
      scratchObj.position.copy(scratchPos);
      scratchObj.rotation.set(0, yaw, Math.sin(time * 1.9 + i * 1.3) * 0.025);
      scratchObj.scale.set(1, 1, 1);
      scratchObj.updateMatrix();
      bucketsMesh.setMatrixAt(idx++, scratchObj.matrix);
    }
    bucketsMesh.instanceMatrix.needsUpdate = true;

    // 2. Rotating ceiling exhaust fans inside `slagTunnel`
    if (fansMesh) {
      for (let i = 0; i < fanAnchors.length; i++) {
        const a = fanAnchors[i];
        scratchObj.position.set(a.x, a.y, a.z);
        scratchObj.rotation.set(0, time * (7.8 + (i % 2) * 1.3) + i * 0.85, 0);
        scratchObj.scale.set(1, 1, 1);
        scratchObj.updateMatrix();
        fansMesh.setMatrixAt(i, scratchObj.matrix);
      }
      fansMesh.instanceMatrix.needsUpdate = true;
    }

    // 3. Pulsing molten-orange blast-furnace flare beacons (brighter flare surge on later laps)
    const glowScale = (0.72 + 1.25 * Math.min(1, RENDER.nightGlow)) * (1 + lapVar * 0.35);
    for (let i = 0; i < beaconAnchors.length; i++) {
      const pulse = 0.38 + 0.62 * Math.max(0, Math.sin(time * (2.8 + lapVar * 1.1) - i * 1.05)) ** 2;
      scratchCol.setRGB(1.0, 0.44 + 0.16 * pulse + lapVar * 0.1, 0.10).multiplyScalar(glowScale * pulse);
      beaconsMesh.setColorAt(i, scratchCol);
    }
    if (beaconsMesh.instanceColor) beaconsMesh.instanceColor.needsUpdate = true;

    // 4. Gently rising furnace steam/heat vents & distant quarry dust
    if (steamTex) {
      steamTex.offset.y = -((time * (0.22 + lapVar * 0.12)) % 1);
    }

    // 5. Localized ballistic shower of sparks spraying from the suspended Furnace Hall ladle pour
    const [lx, , lz] = KAZAN_LADLE_POS;
    const sparkBoost = 1 + lapVar * 0.25;
    for (let i = 0; i < sparkCount; i++) {
      const sp = sparkSeeds[i];
      const age = (((time * (1 + lapVar * 0.2) + sp.phase) % sp.life) + sp.life) % sp.life;
      const sx = lx + 1.2 + sp.vx * age * (1 + lapVar * 0.14);
      const sy = Math.max(0.25, 1.8 + sp.vy * sparkBoost * age - 4.9 * age * age);
      const sz = lz + sp.vz * age;
      const fade = Math.max(0.15, 1 - age / sp.life) * (1 + lapVar * 0.18);
      scratchObj.position.set(sx, sy, sz);
      scratchObj.rotation.set(age * 4.5, i, age * 3.2);
      scratchObj.scale.set(fade, fade * 1.4, fade);
      scratchObj.updateMatrix();
      sparksMesh.setMatrixAt(i, scratchObj.matrix);
    }
    sparksMesh.instanceMatrix.needsUpdate = true;

    // 5b. Open-hearth blast furnace opening: lifts door + intensifies incandescent molten core on later laps
    const doorLift = lapVar * (1.05 + 0.18 * Math.sin(time * 0.9));
    hearthShutter.position.y = hy + 0.82 + doorLift;
    const hearthPulse = 0.85 + 0.15 * Math.sin(time * (3.4 + lapVar * 2.2));
    const coreScale = (0.75 + lapVar * 0.95) * hearthPulse;
    hearthCore.scale.set(1, 0.72 + lapVar * 0.42, 0.82 + lapVar * 0.22);
    hearthCoreMat.color.setRGB(
      1.6 * coreScale,
      (0.86 + lapVar * 0.44) * coreScale,
      (0.28 + lapVar * 0.34) * coreScale,
    );
  }

  update(0);
  return { update };
}
