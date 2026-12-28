// Dynamic golden-hour motion rig for Course 6 ("Tatsumi Wangan Loop", `c6-tatsumi-wangan`):
// - Golden-hour Bay Hydrofoil & Coastal Cargo Barge gliding across East Tokyo Bay channel
// - Animated ETC lane-open cyan/green chevron bars scrolling over `tollExpress` canopy
// - Rotating Tatsumi PA rooftop golden-amber floodlight beacon overlooking `paBypass`
// (S3 Immersed Bay Tube pulsing `tunnelWave` light sweep is wired automatically via `cityMotion.ts`.)
// Visual only, Node-safe, zero per-frame allocations, clean GPU disposal via `disposeCityGroup`.
import * as THREE from 'three';
import type { NetworkRoute } from '../track/NetworkRoute';
import { Harbour } from './harbourArt';
import { laterLapFactor, type RacePresentation } from './racePresentation';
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

function buildApproachAirlinerGroup(low: boolean): THREE.Group {
  const airliner = new THREE.Group();
  airliner.name = 'Tatsumi Approach Airliner';

  const h = new Harbour();
  // Widebody passenger aircraft facing local +Z (40 m long, 38 m swept wingspan)
  h.cylinder(0, 0, 0, 4.4, 34, P.hullWhite);
  h.box(0, 0.25, 0, 4.2, 4.3, 33, P.hullWhite); // crisp fuselage core
  h.box(0, 0.35, 19.5, 2.8, 3.0, 6.5, P.hullWhite); // tapered nose cone
  h.box(0, 0.95, 17.8, 2.95, 1.0, 2.2, P.glassBlue); // flight-deck windscreen
  h.box(0, 0.55, 1.0, 4.35, 0.58, 24.0, P.hullNavy); // Tokyo Bay livery stripe + passenger window line
  // Swept main wings with upturned winglets
  h.box(-9.8, -0.45, -1.2, 16.5, 0.65, 6.2, P.steelWhite, 0.26);
  h.box(9.8, -0.45, -1.2, 16.5, 0.65, 6.2, P.steelWhite, -0.26);
  h.box(-17.8, 0.85, -3.5, 0.45, 2.4, 2.2, P.hullOrange);
  h.box(17.8, 0.85, -3.5, 0.45, 2.4, 2.2, P.hullOrange);
  // Twin underwing turbofan engines
  for (const ex of [-6.8, 6.8]) {
    h.box(ex, -1.75, 1.6, 2.3, 2.3, 4.8, P.steelSilver);
    h.box(ex, -1.75, 4.05, 2.0, 2.0, 0.4, P.steelDark);
  }
  // Vertical tail fin & horizontal stabilizers
  h.box(0, 5.2, -15.4, 0.68, 8.6, 5.4, P.hullNavy);
  h.box(0, 5.8, -15.4, 0.76, 1.8, 4.8, P.tealCyan);
  h.box(0, 0.5, -16.8, 13.4, 0.42, 3.0, P.steelWhite);
  // Extended nose & main landing gear struts for credible final-approach landing silhouette
  if (!low) {
    h.box(0, -2.9, 13.8, 0.35, 2.8, 0.35, P.steelSlate);
    h.box(0, -4.3, 13.8, 0.9, 0.9, 0.9, P.steelDark);
    for (const gx of [-3.8, 3.8]) {
      h.box(gx, -3.0, -1.4, 0.42, 3.1, 0.42, P.steelSlate);
      h.box(gx, -4.5, -1.4, 1.15, 1.15, 1.75, P.steelDark);
    }
  }

  const bodyMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.32,
    metalness: 0.36,
  });
  const body = new THREE.Mesh(h.finish().geometry, bodyMat);
  body.name = 'Tatsumi Airliner Hull';
  body.userData.disposeMaterial = true;
  body.userData.noShadowCast = true;
  body.frustumCulled = false;
  airliner.add(body);

  // Navigation lights (port red, starboard green) + twin bright warm-white landing headlights
  const addNavLight = (name: string, x: number, y: number, z: number, hex: number, size: number) => {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(size, size, size),
      new THREE.MeshBasicMaterial({ color: hex }),
    );
    m.name = name;
    m.position.set(x, y, z);
    m.userData.disposeMaterial = true;
    m.userData.noShadowCast = true;
    airliner.add(m);
  };
  addNavLight('Airliner Port Nav', 18.0, 0.1, -3.5, P.beaconRed, 0.95);
  addNavLight('Airliner Starboard Nav', -18.0, 0.1, -3.5, P.etcGreen, 0.95);
  addNavLight('Airliner Nose Landing Light', 0, -2.4, 14.5, 0xfff6dc, 1.35);

  return airliner;
}

/**
 * Builds the Tatsumi Wangan Loop golden-hour motion rig:
 * East Tokyo Bay hydrofoil + barge, descending approach airliner over S6 toward the Offshore Airport,
 * animated ETC lane-open chevrons, and rotating PA floodlight beacon.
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

  const airliner = buildApproachAirlinerGroup(low);
  const noseLandingLight = airliner.children.find(c => c.name === 'Airliner Nose Landing Light') as THREE.Mesh | undefined;
  group.add(airliner);

  const { mesh: etcMesh, tex: etcTex } = buildEtcChevronMesh(route);
  group.add(etcMesh);

  const paBeacon = buildPaBeaconGroup(route);
  group.add(paBeacon);

  // Approach glideslope straight along Offshore Runway 05/23 axis `(fx = 0.86014, fz = 0.51006)`
  // Crossing HIGH over S6 Wangan Return (`d = -360 -> (-90, 44 m, 311)`, completely safe & unmistakable!)
  // down over the South Bay ALS piers (`d = -180 -> (65, 22 m, 403)`) onto runway touchdown (`(212, 4.8 m, 490)`).
  const fx = 0.86014;
  const fz = 0.51006;
  const airYaw = Math.atan2(fx, fz);
  const tdX = 212;
  const tdZ = 490;

  function update(time: number, presentation?: RacePresentation): void {
    const lapVar = laterLapFactor(presentation);
    const lapIdx = presentation ? Math.max(0, presentation.laterLap) : 0;

    // 1. Bay hydrofoil gliding North-South along open East bay channel (`x = 115 m`, Z in [-155, +330])
    const hydroZ = -155 + (((time * 11.5 + 180 + lapIdx * 64) % 485) + 485) % 485;
    const bobA = Math.sin(time * 2.1) * 0.18;
    hydrofoil.position.set(115, -0.05 + bobA, hydroZ);
    hydrofoil.rotation.set(Math.sin(time * 1.7) * 0.015, 0, Math.cos(time * 1.9) * 0.02);

    // 2. Coastal barge moving South-North in outer bay channel (`x = 340 m`, strictly North of Offshore Airport)
    const bargeZ = 340 - (((time * 5.2 + 210 + lapIdx * 95) % 880) + 880) % 880;
    const bobB = Math.sin(time * 1.1 + 1.4) * 0.12;
    barge.position.set(340, -0.06 + bobB, bargeZ);
    barge.rotation.set(0, Math.PI, Math.cos(time * 0.9) * 0.01);

    // 3. Passenger airliner on credible descending final approach across S6 onto the Offshore Airport runway
    //    Lap 1: 22 s canonical approach; later laps vary arrival phase, glideslope steepness, crosswind crab & landing strobe!
    const period = 22.0 - lapVar * 2.5;
    const phaseShift = 0.06 + lapIdx * 0.27;
    const cycle = (((time / period + phaseShift) % 1) + 1) % 1;
    const d = -640 + cycle * 960;
    const ax = tdX + fx * d;
    const az = tdZ + fz * d;
    let ay: number;
    let pitch: number;
    let crab = 0;
    if (d < 0) {
      // Smooth 6.2°-6.9° glideslope + gentle landing flare in final 110 m before touchdown (always >= 38 m over roads!)
      const slope = 0.112 + lapVar * 0.012;
      const rawY = 5.4 + (-d) * slope;
      const flare = d > -110 ? (1 - (-d) / 110) * (1.2 + lapVar * 0.35) : 0;
      ay = rawY - flare * 0.4;
      pitch = d > -90 ? -0.03 - lapVar * 0.015 : 0.055;
      // Subtle evening bay crosswind crab on later laps that straightens out smoothly before touchdown
      crab = lapVar * (lapIdx % 2 === 1 ? 0.045 : -0.038) * Math.min(1, Math.max(0, (-d - 40) / 180));
    } else {
      // Smooth runway rollout down Runway 05/23
      ay = 5.4;
      pitch = 0.0;
    }
    airliner.position.set(ax, ay, az);
    airliner.rotation.set(pitch, airYaw + crab, Math.sin(time * 0.7) * (0.018 + lapVar * 0.012));
    if (noseLandingLight) {
      const strobe = lapVar > 0 && Math.sin(time * 10.5) > 0.55 ? 1.55 : 1.0;
      noseLandingLight.scale.setScalar(strobe);
    }

    // 4. Scroll animated ETC lane-open chevron bars continuously
    etcTex.offset.x = -(time * 0.85) % 1;

    // 5. Rotate Tatsumi PA rooftop floodlight beacon smoothly
    paBeacon.rotation.y = time * 0.65;
  }

  update(0);
  return { update };
}
