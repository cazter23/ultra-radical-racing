// Dynamic golden-hour motion rig for Course 6 ("Tatsumi Wangan Loop", `c6-tatsumi-wangan`):
// - Golden-hour Bay Hydrofoil & Coastal Cargo Barge gliding across East Tokyo Bay channel
// - Animated ETC lane-open cyan/green chevron bars scrolling over `tollExpress` canopy
// - Rotating Tatsumi PA rooftop golden-amber floodlight beacon overlooking `paBypass`
// (S3 Immersed Bay Tube pulsing `tunnelWave` light sweep is wired automatically via `cityMotion.ts`.)
// Visual only, Node-safe, zero per-frame allocations, clean GPU disposal via `disposeCityGroup`.
import * as THREE from 'three';
import type { NetworkRoute } from '../track/NetworkRoute';
import { Harbour } from './harbourArt';
import type { TransitRig } from './transitArt';
import {
  TATSUMI_PALETTE as P,
  tatsumiPaDeckAnchor,
  tatsumiTollCanopyAnchor,
} from './districtPasses/tatsumiCommon';

function buildHydrofoilGeo(low: boolean): THREE.BufferGeometry {
  const h = new Harbour();
  // Sleek Tokyo Bay sunset hydrofoil ferry (28 m long x 7.5 m wide)
  h.box(0, 0.9, 0, 6.8, 1.6, 26.0, P.hullNavy);
  h.box(0, 1.85, 0.5, 6.4, 0.5, 24.5, P.hullOrange);
  h.box(0, 3.1, -1.5, 5.4, 2.2, 16.5, P.hullWhite);
  h.box(0, 3.4, -1.0, 5.55, 0.9, 13.5, P.glassBlue);
  h.box(0, 4.6, 1.5, 3.8, 1.2, 5.2, P.hullWhite); // bridge deck
  if (!low) {
    h.box(0, 5.5, -2.5, 0.5, 2.2, 0.5, P.steelSilver); // radar mast
    h.box(0, 1.1, 13.5, 5.2, 1.1, 2.8, P.hullNavy); // bow prow
  }
  return h.finish().geometry;
}

function buildBayBargeGeo(low: boolean): THREE.BufferGeometry {
  const h = new Harbour();
  // Low coastal container barge gliding in the outer bay channel (42 m long x 12 m wide)
  h.box(0, 0.8, 0, 11.4, 2.2, 42.0, P.steelDeep);
  h.box(0, 2.1, 0, 11.8, 0.45, 42.4, P.refineryRust);
  h.box(0, 3.6, 5.5, 8.8, 2.6, 11.5, P.lngStripe);
  h.box(0, 3.6, -7.5, 8.8, 2.6, 11.5, P.tealCyan);
  h.box(0, 5.2, -16.5, 7.2, 5.6, 5.8, P.hullWhite); // aft wheelhouse
  if (!low) {
    h.box(0, 6.4, -16.2, 7.35, 1.1, 2.8, P.glassBlue);
    h.box(0, 6.2, 5.5, 8.4, 2.4, 11.0, P.hullNavy);
  }
  return h.finish().geometry;
}

/** Node-safe seamless scrolling ETC lane-open chevron DataTexture. */
function createEtcChevronTexture(): THREE.DataTexture {
  const w = 128;
  const h = 64;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4;
      const dy = Math.abs(y - h * 0.5);
      const chevronX = (x + Math.floor(dy * 1.1)) % 32;
      const onChevron = chevronX >= 6 && chevronX <= 15 && dy < 24;
      const border = y < 4 || y >= h - 4;
      if (border) {
        data[k] = 120;
        data[k + 1] = 88;
        data[k + 2] = 255;
        data[k + 3] = 255;
      } else if (onChevron) {
        data[k] = 46;
        data[k + 1] = 238;
        data[k + 2] = 175;
        data[k + 3] = 255;
      } else {
        data[k] = 16;
        data[k + 1] = 20;
        data[k + 2] = 36;
        data[k + 3] = 255;
      }
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function buildEtcChevronMesh(route: NetworkRoute): { mesh: THREE.Mesh; tex: THREE.DataTexture } {
  const tex = createEtcChevronTexture();
  const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
  mat.addEventListener('dispose', () => tex.dispose());
  const geo = new THREE.PlaneGeometry(10.6, 1.05);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'Tatsumi ETC Lane Chevrons';
  mesh.userData.disposeMaterial = true;
  mesh.userData.noShadowCast = true;
  const toll = tatsumiTollCanopyAnchor(route);
  if (toll) {
    // Mounted on the underside front lip of the ETC canopy facing oncoming drivers (y = 7.75 m, clear >= 7.2 m)
    mesh.position.set(toll.x - toll.tx * 7.85, 7.75, toll.z - toll.tz * 7.85);
    mesh.rotation.y = toll.yaw + Math.PI;
  }
  return { mesh, tex };
}

function buildPaBeaconGroup(route: NetworkRoute): THREE.Group {
  const pa = tatsumiPaDeckAnchor(route);
  const beacon = new THREE.Group();
  beacon.name = 'Tatsumi PA Rooftop Beacon';
  // Positioned atop the Tatsumi PA rooftop beacon pedestal (local +X = +4.8 m, y = 10.7 m)
  const wx = pa.x + Math.cos(pa.yaw) * 4.8;
  const wz = pa.z - Math.sin(pa.yaw) * 4.8;
  beacon.position.set(wx, 10.7, wz);

  const housingMat = new THREE.MeshStandardMaterial({ color: P.steelSlate, roughness: 0.4, metalness: 0.7 });
  const housing = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 1.8), housingMat);
  housing.name = 'Tatsumi PA Beacon Housing';
  housing.userData.disposeMaterial = true;
  housing.userData.noShadowCast = true;
  beacon.add(housing);

  const beamMat = new THREE.MeshBasicMaterial({
    color: P.amberGold,
    transparent: true,
    opacity: 0.26,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const coneGeo = new THREE.ConeGeometry(5.5, 42, 12, 1, true);
  coneGeo.rotateX(Math.PI * 0.5);
  coneGeo.translate(0, 0, 21);
  const beam = new THREE.Mesh(coneGeo, beamMat);
  beam.name = 'Tatsumi PA Beacon Beam';
  beam.userData.disposeMaterial = true;
  beam.userData.noShadowCast = true;
  beacon.add(beam);

  return beacon;
}

/**
 * Builds the Tatsumi Wangan Loop golden-hour motion rig:
 * East Tokyo Bay hydrofoil + barge, animated ETC lane-open chevrons, and rotating PA floodlight beacon.
 */
export function createTatsumiMotionRig(group: THREE.Group, route: NetworkRoute, low: boolean): TransitRig {
  const vesselMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.36,
    metalness: 0.34,
  });

  const hydrofoil = new THREE.Mesh(buildHydrofoilGeo(low), vesselMat);
  hydrofoil.name = 'Tatsumi Bay Hydrofoil';
  hydrofoil.userData.disposeMaterial = true;
  hydrofoil.userData.noShadowCast = true;
  hydrofoil.frustumCulled = false;
  group.add(hydrofoil);

  const barge = new THREE.Mesh(buildBayBargeGeo(low), vesselMat);
  barge.name = 'Tatsumi Bay Barge';
  barge.userData.noShadowCast = true;
  barge.frustumCulled = false;
  group.add(barge);

  const { mesh: etcMesh, tex: etcTex } = buildEtcChevronMesh(route);
  group.add(etcMesh);

  const paBeacon = buildPaBeaconGroup(route);
  group.add(paBeacon);

  function update(time: number): void {
    // 1. Bay hydrofoil gliding North-South along open East bay channel (`x = 115 m`, Z in [-155, +365], clear of S0/S1/S6)
    const hydroZ = -155 + (((time * 11.5 + 180) % 520) + 520) % 520;
    const bobA = Math.sin(time * 2.1) * 0.18;
    hydrofoil.position.set(115, -0.05 + bobA, hydroZ);
    hydrofoil.rotation.set(Math.sin(time * 1.7) * 0.015, 0, Math.cos(time * 1.9) * 0.02);

    // 2. Coastal barge moving South-North in outer bay channel (`x = 340 m`, completely clear of S1 loop X <= 262)
    const bargeZ = 420 - (((time * 5.2 + 210) % 980) + 980) % 980;
    const bobB = Math.sin(time * 1.1 + 1.4) * 0.12;
    barge.position.set(340, -0.06 + bobB, bargeZ);
    barge.rotation.set(0, Math.PI, Math.cos(time * 0.9) * 0.01);

    // 3. Scroll animated ETC lane-open chevron bars continuously
    etcTex.offset.x = -(time * 0.85) % 1;

    // 4. Rotate Tatsumi PA rooftop floodlight beacon smoothly
    paBeacon.rotation.y = time * 0.65;
  }

  update(0);
  return { update };
}
