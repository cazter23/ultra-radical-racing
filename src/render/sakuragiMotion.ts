// Dynamic daylight motion rig for Course 7 ("Sakuragi Old Town & Canal", `c7-sakuragi-canal`):
// - Vintage cream-and-sage streetcar gliding along the parallel West S0 Tram Avenue track
// - Sunlit turquoise-and-cream canal waterbus gliding beneath the S5 Drawbridge along the Main Canal
// - Gentle breeze sway on overhead Market Arcade banners (`InstancedMesh`, 1 draw call)
// - Animated tram crossing lamps at S0 & S6 tram intersections (`InstancedMesh`, 1 draw call)
// Visual only, Node-safe, zero per-frame allocations, clean GPU disposal via `disposeCityGroup`.
import * as THREE from 'three';
import type { NetworkRoute } from '../track/NetworkRoute';
import { Harbour } from './harbourArt';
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

  function update(time: number): void {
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

    // 3. Gentle daylight breeze sway on overhead Market Arcade hanging banners
    for (let i = 0; i < bannerPoses.length; i++) {
      const bp = bannerPoses[i];
      const sway = Math.sin(time * 1.85 + i * 0.75) * 0.085;
      scratchObj.position.set(bp.x, bp.y, bp.z);
      scratchObj.rotation.set(sway * 0.45, bp.yaw, sway);
      scratchObj.updateMatrix();
      bannersMesh.setMatrixAt(i, scratchObj.matrix);
    }
    if (bannerPoses.length > 0) bannersMesh.instanceMatrix.needsUpdate = true;

    // 4. Alternating warm red tram crossing flashers (1.6 Hz)
    const blink = Math.floor(time * 3.2) % 2 === 0;
    for (let i = 0; i < lampSpots.length; i++) {
      const active = i % 2 === 0 ? blink : !blink;
      lampsMesh.setColorAt(i, active ? lampOnCol : lampOffCol);
    }
    if (lampsMesh.instanceColor) lampsMesh.instanceColor.needsUpdate = true;
  }

  update(0);
  return { update };
}
