// Dynamic daylight motion rig for Course 7 ("Sakuragi Old Town & Canal", `c7-sakuragi-canal`):
// - Vintage cream-and-sage streetcar gliding along the parallel West S0 Tram Avenue track
// - Sunlit turquoise-and-cream canal waterbus gliding beneath the S5 Drawbridge along the Main Canal
// - Gentle breeze sway on overhead Market Arcade banners (`InstancedMesh`, 1 draw call)
// - Animated tram crossing lamps at S0 & S6 tram intersections (`InstancedMesh`, 1 draw call)
// Visual only, Node-safe, zero per-frame allocations, clean GPU disposal via `disposeCityGroup`.
import * as THREE from 'three';
import type { NetworkRoute } from '../track/NetworkRoute';
import { edgeFrame } from './cityPlanning';
import { Harbour } from './harbourArt';
import { laterLapFactor, type RacePresentation } from './racePresentation';
import type { TransitRig } from './transitArt';
import {
  SAKURAGI_MAIN_CANAL_X,
  SAKURAGI_MAIN_CANAL_Z_RANGE,
  SAKURAGI_PALETTE as P,
  SAKURAGI_TRAM_X,
  SAKURAGI_TRAM_Z_RANGE,
  sampleMarketBannerPoses,
} from './districtPasses/sakuragiCommon';

function buildStreetcarGeo(low: boolean): THREE.BufferGeometry {
  const h = new Harbour();
  // Vintage cream-and-sage Sakuragi streetcar (2.5 m wide x 3.2 m tall x 12.6 m long)
  h.box(0, 0.45, 0, 2.0, 0.55, 11.4, P.ironDark); // bogies & skirts
  h.box(0, 1.35, 0, 2.52, 1.25, 12.6, P.tramSage); // lower sage-green body
  h.box(0, 2.42, 0, 2.50, 1.05, 12.4, P.tramCream); // upper cream saloon
  h.box(0, 2.42, 0, 2.54, 0.72, 10.6, P.warmWindow); // panoramic wooden-frame windows
  h.box(0, 1.88, 0, 2.58, 0.16, 12.64, P.brassTrim); // brass beltline trim
  h.box(0, 3.06, 0, 2.34, 0.28, 12.0, P.tramRoof); // clerestory roof
  // Dual circular vintage headlamps on both ends (+Z and -Z)
  for (const ez of [-6.35, 6.35]) {
    h.box(0, 1.28, ez, 0.46, 0.46, 0.14, P.amberLamp);
    h.box(0, 2.86, ez, 1.35, 0.28, 0.12, P.coralSign);
  }
  if (!low) {
    // Diamond trolley pantograph rising toward the contact wire
    h.beam([0, 3.22, -0.7], [0, 4.15, 0], 0.08, P.ironDark);
    h.beam([0, 3.22, 0.7], [0, 4.15, 0], 0.08, P.ironDark);
    h.box(0, 4.2, 0, 1.4, 0.08, 0.14, P.brassTrim);
  }
  return h.finish().geometry;
}

function buildWaterbusGeo(low: boolean): THREE.BufferGeometry {
  const h = new Harbour();
  // Low-profile sunlit canal waterbus (3.4 m wide x 1.9 m tall x 13.8 m long — clears S5 slab +3.55 m!)
  h.box(0, 0.45, 0, 3.3, 0.75, 13.6, P.tramCream); // sleek cream hull
  h.box(0, 0.26, 0, 3.4, 0.28, 13.8, P.trussTeal); // turquoise waterline stripe
  h.box(0, 1.28, -0.4, 2.85, 0.95, 9.6, P.glassSky); // panoramic sightseeing glass cabin
  h.box(0, 1.82, -0.4, 2.7, 0.18, 9.4, P.tramCream); // sun-deck roof
  h.box(0, 1.92, -0.4, 2.76, 0.10, 9.5, P.coralSign); // coral roof accent strip
  if (!low) {
    h.box(0, 1.05, 5.4, 2.4, 0.35, 2.0, P.timberWarm); // teak bow viewing deck
    h.box(0, 0.12, -7.8, 2.1, 0.08, 2.8, P.awningCream); // subtle white foam stern wake
  }
  return h.finish().geometry;
}

/**
 * Builds the Sakuragi Old Town & Canal daylight motion rig:
 * vintage streetcar along S0 tramway, canal waterbus beneath S5 Drawbridge,
 * swaying Market Arcade banners, and alternating tram crossing flashers.
 */
export function createSakuragiMotionRig(group: THREE.Group, route: NetworkRoute, low: boolean): TransitRig {
  const vehicleMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.38,
    metalness: 0.28,
  });

  // 1. Vintage Cream-and-Sage Streetcar gliding along S0 West parallel tramway (`x = -13.6 m`)
  const tramMesh = new THREE.Mesh(buildStreetcarGeo(low), vehicleMat);
  tramMesh.name = 'Sakuragi Vintage Streetcar';
  tramMesh.userData.disposeMaterial = true;
  tramMesh.frustumCulled = false;
  tramMesh.userData.noShadowCast = true;
  tramMesh.receiveShadow = true;
  group.add(tramMesh);

  // 2. Sunlit Canal Waterbus gliding along Main Canal (`x = 38 m`) directly beneath S5 Drawbridge (`y = +4.55 m`)
  const boatMesh = new THREE.Mesh(buildWaterbusGeo(low), vehicleMat);
  boatMesh.name = 'Sakuragi Canal Waterbus';
  boatMesh.frustumCulled = false;
  boatMesh.userData.noShadowCast = true;
  boatMesh.receiveShadow = true;
  group.add(boatMesh);

  // 3. Gentle breeze sway on overhead Market Arcade hanging banners (`InstancedMesh`, 1 draw call)
  const bannerPoses = sampleMarketBannerPoses(route, low);
  const bannerGeo = new THREE.BoxGeometry(0.10, 1.15, 0.62);
  const bannerMat = new THREE.MeshStandardMaterial({
    color: P.awningCoral,
    roughness: 0.78,
    metalness: 0.04,
  });
  const bannersMesh = new THREE.InstancedMesh(bannerGeo, bannerMat, Math.max(1, bannerPoses.length));
  bannersMesh.name = 'Sakuragi Market Banners';
  bannersMesh.userData.disposeMaterial = true;
  bannersMesh.userData.noShadowCast = true;
  const bannerColors = [P.awningCoral, P.awningCream, P.awningTeal];
  const colorTmp = new THREE.Color();
  for (let i = 0; i < bannerPoses.length; i++) {
    colorTmp.setHex(bannerColors[i % bannerColors.length]);
    bannersMesh.setColorAt(i, colorTmp);
  }
  if (bannersMesh.instanceColor) bannersMesh.instanceColor.needsUpdate = true;
  group.add(bannersMesh);

  // 4. Animated Tram Crossing Lamps flanking S0 tramway intersections (`InstancedMesh`, 1 draw call)
  const lampSpots: readonly [number, number, number][] = [
    [-10.4, 3.6, -186],
    [-10.4, 3.6, -186 + 0.55],
    [-10.4, 3.6, -24],
    [-10.4, 3.6, -24 - 0.55],
  ];
  const lampGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32);
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const lampsMesh = new THREE.InstancedMesh(lampGeo, lampMat, lampSpots.length);
  lampsMesh.name = 'Sakuragi Tram Crossing Lamps';
  lampsMesh.userData.disposeMaterial = true;
  lampsMesh.userData.noShadowCast = true;
  const scratchObj = new THREE.Object3D();
  for (let i = 0; i < lampSpots.length; i++) {
    const [lx, ly, lz] = lampSpots[i];
    scratchObj.position.set(lx, ly, lz);
    scratchObj.rotation.set(0, 0, 0);
    scratchObj.updateMatrix();
    lampsMesh.setMatrixAt(i, scratchObj.matrix);
  }
  lampsMesh.instanceMatrix.needsUpdate = true;
  group.add(lampsMesh);

  // 4b. Warm glowing Festival Market paper lanterns (`InstancedMesh`, 1 draw call; brightens warmly on later laps)
  let lanternsMesh: THREE.InstancedMesh | null = null;
  if (bannerPoses.length > 0) {
    const lanternGeo = new THREE.BoxGeometry(0.46, 0.58, 0.46);
    const lanternMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    lanternsMesh = new THREE.InstancedMesh(lanternGeo, lanternMat, bannerPoses.length);
    lanternsMesh.name = 'Sakuragi Festival Lantern Glows';
    lanternsMesh.userData.disposeMaterial = true;
    lanternsMesh.userData.noShadowCast = true;
    for (let i = 0; i < bannerPoses.length; i++) {
      const bp = bannerPoses[i];
      scratchObj.position.set(bp.x, bp.y - 0.58, bp.z);
      scratchObj.rotation.set(0, bp.yaw, 0);
      scratchObj.scale.set(1, 1, 1);
      scratchObj.updateMatrix();
      lanternsMesh.setMatrixAt(i, scratchObj.matrix);
    }
    lanternsMesh.instanceMatrix.needsUpdate = true;
    lanternsMesh.computeBoundingSphere();
    group.add(lanternsMesh);
  }

  // 5. Sparse drifting cherry blossom petals over Blossom Avenue (`s0TramAve` & `s1OldTownEast`)
  const petalCount = low ? 16 : 44;
  const petalGeo = new THREE.PlaneGeometry(0.24, 0.16);
  const petalMat = new THREE.MeshBasicMaterial({
    color: 0xfad7e2,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.84,
    depthWrite: false,
  });
  const petalsMesh = new THREE.InstancedMesh(petalGeo, petalMat, petalCount);
  petalsMesh.name = 'Sakuragi Drifting Petals';
  petalsMesh.userData.disposeMaterial = true;
  petalsMesh.userData.noShadowCast = true;
  petalsMesh.frustumCulled = false;
  const petalSeeds = Array.from({ length: petalCount }, (_, i) => {
    const h1 = Math.sin(i * 12.9898 + 4.14) * 43758.5453;
    const h2 = Math.sin(i * 78.233 + 9.21) * 43758.5453;
    const h3 = Math.sin(i * 39.425 + 1.73) * 43758.5453;
    const r1 = h1 - Math.floor(h1);
    const r2 = h2 - Math.floor(h2);
    const r3 = h3 - Math.floor(h3);
    // 75% along s0TramAve (x = -10..10, z = -205..-20), 25% along s1OldTownEast (x = 40..124, z = -258..-244)
    const onS1 = i % 4 === 3;
    return {
      bx: onS1 ? 42 + r1 * 82 : -9.5 + r1 * 19.0,
      bz: onS1 ? -257 + r2 * 14 : -202 + r2 * 182,
      phase: r3 * Math.PI * 2,
      speed: 0.72 + r1 * 0.55,
      driftX: 1.4 + r2 * 2.2,
    };
  });
  group.add(petalsMesh);

  // 6. Subtle rising food-stall steam wisps along Festival Market (`marketArcade`, High only)
  const arcade = route.edgeById('marketArcade');
  const steamAnchors: { x: number; z: number; phase: number }[] = [];
  if (!low && arcade) {
    for (const u of [34, 68, 102, 134]) {
      const f = edgeFrame(arcade, Math.min(arcade.length - 12, u), 0.56, 0.56);
      const lat = f.rightOuter + 2.3;
      steamAnchors.push({ x: f.x + f.rx * lat, z: f.z + f.rz * lat, phase: u * 0.13 });
    }
  }
  let steamMesh: THREE.InstancedMesh | null = null;
  if (steamAnchors.length > 0) {
    const steamGeo = new THREE.PlaneGeometry(1.15, 1.55);
    const steamMat = new THREE.MeshBasicMaterial({
      color: 0xfff6e8,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    steamMesh = new THREE.InstancedMesh(steamGeo, steamMat, steamAnchors.length * 2);
    steamMesh.name = 'Sakuragi Market Stall Steam';
    steamMesh.userData.disposeMaterial = true;
    steamMesh.userData.noShadowCast = true;
    steamMesh.frustumCulled = false;
    group.add(steamMesh);
  }

  const [tz0, tz1] = SAKURAGI_TRAM_Z_RANGE;
  const tramMinZ = tz0 + 10;
  const tramMaxZ = tz1 - 10;
  const tramSpan = tramMaxZ - tramMinZ;

  const [cz0, cz1] = SAKURAGI_MAIN_CANAL_Z_RANGE;
  const boatMinZ = cz0 + 14;
  const boatMaxZ = cz1 - 14;
  const boatSpan = boatMaxZ - boatMinZ;

  const lampOnCol = new THREE.Color(P.crossingRed).multiplyScalar(1.8);
  const lampOffCol = new THREE.Color(0x3a1414);
  const lanternCol = new THREE.Color();

  function update(time: number, presentation?: RacePresentation): void {
    const lapVar = laterLapFactor(presentation);
    // 1. Vintage streetcar smoothly shuttling North/South beside S0 Tram Avenue (36 s round trip)
    const tramPhase = (time / 36.0) % 1;
    const tramPingPong = tramPhase < 0.5 ? tramPhase * 2 : 2 - tramPhase * 2;
    const tramEase = 0.5 - 0.5 * Math.cos(tramPingPong * Math.PI);
    tramMesh.position.set(SAKURAGI_TRAM_X, 0.22, tramMaxZ - tramEase * tramSpan);
    tramMesh.rotation.set(0, tramPhase < 0.5 ? Math.PI : 0, 0);

    // 2. Sunlit canal waterbus gliding cleanly beneath the S5 Drawbridge (42 s round trip, meets driver at t ~ 26-34 s)
    const boatPhase = ((time + 5.0) / 42.0) % 1;
    const boatPingPong = boatPhase < 0.5 ? boatPhase * 2 : 2 - boatPhase * 2;
    const boatZ = boatMinZ + boatPingPong * boatSpan;
    const bobY = 0.08 + Math.sin(time * 2.1) * 0.04;
    boatMesh.position.set(SAKURAGI_MAIN_CANAL_X, bobY, boatZ);
    boatMesh.rotation.set(0, boatPhase < 0.5 ? 0 : Math.PI, Math.sin(time * 1.6) * 0.015);

    // 3. Gentle daylight breeze sway on overhead Market Arcade hanging banners (gustier on later laps)
    const gustWave = lapVar > 0 ? 0.5 + 0.5 * Math.sin(time * 0.65) : 0;
    const bannerGust = 1 + lapVar * (0.45 + 0.55 * gustWave);
    for (let i = 0; i < bannerPoses.length; i++) {
      const bp = bannerPoses[i];
      const sway = Math.sin(time * (1.85 + lapVar * 0.55) + i * 0.75) * 0.085 * bannerGust;
      scratchObj.position.set(bp.x, bp.y, bp.z);
      scratchObj.rotation.set(sway * 0.45, bp.yaw, sway);
      scratchObj.scale.set(1, 1, 1);
      scratchObj.updateMatrix();
      bannersMesh.setMatrixAt(i, scratchObj.matrix);
    }
    if (bannerPoses.length > 0) bannersMesh.instanceMatrix.needsUpdate = true;

    // 3b. Warm paper festival lanterns: steady cream-amber on Lap 1, heightened golden festival glow pulse on later laps
    if (lanternsMesh) {
      const glowGain = 1.0 + lapVar * (0.55 + 0.30 * Math.sin(time * 2.1));
      for (let i = 0; i < bannerPoses.length; i++) {
        const wave = 0.88 + 0.12 * Math.sin(time * (1.8 + lapVar * 1.4) + i * 0.9);
        const warmRed = i % 2 === 0;
        lanternCol.setRGB(
          (warmRed ? 1.0 : 1.0) * glowGain * wave,
          (warmRed ? 0.54 + lapVar * 0.14 : 0.82) * glowGain * wave,
          (warmRed ? 0.24 : 0.42) * glowGain * wave,
        );
        lanternsMesh.setColorAt(i, lanternCol);
      }
      if (lanternsMesh.instanceColor) lanternsMesh.instanceColor.needsUpdate = true;
    }

    // 4. Alternating warm red tram crossing flashers (1.6 Hz)
    const blink = Math.floor(time * 3.2) % 2 === 0;
    for (let i = 0; i < lampSpots.length; i++) {
      const active = i % 2 === 0 ? blink : !blink;
      lampsMesh.setColorAt(i, active ? lampOnCol : lampOffCol);
    }
    if (lampsMesh.instanceColor) lampsMesh.instanceColor.needsUpdate = true;

    // 5. Sparse drifting cherry blossom petals riding the spring breeze (gust sweep intensifies on later laps)
    const petalDriftBoost = 1 + lapVar * (0.75 + 0.65 * gustWave);
    const petalScale = 1 + lapVar * 0.16;
    petalMat.opacity = 0.84 + lapVar * 0.12 * gustWave;
    for (let i = 0; i < petalCount; i++) {
      const ps = petalSeeds[i];
      const speed = ps.speed * (1 + lapVar * 0.45);
      const cycle = ((time * speed + ps.phase) % 9.0 + 9.0) % 9.0;
      const frac = cycle / 9.0;
      const py = 8.4 - frac * 7.8;
      const px = ps.bx + Math.sin(time * (1.15 + lapVar * 0.45) + ps.phase) * ps.driftX * petalDriftBoost;
      const pz = ps.bz + Math.cos(time * (0.9 + lapVar * 0.35) + ps.phase * 1.4) * (1.6 + lapVar * 2.2);
      scratchObj.position.set(px, py, pz);
      scratchObj.rotation.set(time * (1.8 + lapVar * 0.9) + ps.phase, time * 1.3 + i, Math.sin(time * 2.2 + i) * 0.9);
      scratchObj.scale.set(petalScale, petalScale, 1);
      scratchObj.updateMatrix();
      petalsMesh.setMatrixAt(i, scratchObj.matrix);
    }
    petalsMesh.instanceMatrix.needsUpdate = true;

    // 6. Gentle rising food-stall steam wisps along Festival Market
    if (steamMesh) {
      let si = 0;
      for (const sa of steamAnchors) {
        for (let k = 0; k < 2; k++) {
          const frac = ((time * 0.38 + sa.phase + k * 0.5) % 1 + 1) % 1;
          const sy = 1.65 + frac * 2.4;
          const sc = 0.65 + frac * 0.85;
          scratchObj.position.set(sa.x + Math.sin(time * 1.1 + sa.phase + k) * 0.25, sy, sa.z);
          scratchObj.rotation.set(0, k * Math.PI * 0.5 + time * 0.25, 0);
          scratchObj.scale.set(sc, sc * (1 - frac * 0.35), 1);
          scratchObj.updateMatrix();
          steamMesh.setMatrixAt(si++, scratchObj.matrix);
        }
      }
      steamMesh.instanceMatrix.needsUpdate = true;
    }
  }

  update(0);
  return { update };
}
