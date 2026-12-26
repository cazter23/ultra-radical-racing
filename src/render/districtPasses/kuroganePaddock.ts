// K1: Kurogane Causeway & Midnight Start Paddock (S0: crew-branded pit garages with illuminated
// telemetry/dyno walls, sponsor pit barriers, articulated Race Control & timing tower grandstand,
// space-truss circuit gateway arch, parked tuner cars, spectators & seawall promenade deck).
import * as THREE from 'three';
import { CREWS } from '../../car/crews';
import type { NetworkRoute } from '../../track/NetworkRoute';
import { glow } from '../../track/trackMesh';
import { cityAccent } from '../buildingMaterials';
import type { CityBatches } from '../cityKit';
import type { Harbour } from '../harbourArt';
import { edgeFrame } from '../cityPlanning';
import type { DisplayCar } from '../meetCars';
import { RENDER } from '../renderConfig';
import { KUROGANE_PALETTE as P } from './kuroganeCommon';

const CREW_BAYS = [
  { z: -70, name: 'apex', sign: 'APEX//01', wall: 'APEX TELEM', primary: P.cyan, secondary: 0xd8f6ff },
  { z: -154, name: 'pixel', sign: 'PIXEL RIOT', wall: 'PIXEL DYNO', primary: P.magenta, secondary: P.lime },
  { z: -190, name: 'redshift', sign: 'REDSHIFT', wall: 'REDSHIFT BAY', primary: P.crimson, secondary: 0xff9a28 },
] as const;

/**
 * Emits K1 Causeway & Midnight Start Paddock architecture into the shared Kurogane Harbour mesh & batches.
 */
export function emitKuroganePaddock(h: Harbour, batches: CityBatches, _route: NetworkRoute, low: boolean): void {
  const nightMix = Math.min(1, RENDER.nightGlow);

  // 1. Grounded Paddock Concrete Service Apron West of s0Causeway (x in [-41, -12.4], z in [-210, -50])
  h.at(-26.8, -130, 0);
  h.box(0, 0.14, 0, 28.6, 0.28, 162.0, P.concreteDark);
  h.box(13.8, 0.18, 0, 1.0, 0.36, 162.0, P.concrete);
  for (let dz = -70; dz <= 70; dz += 14) {
    h.box(9.5, 0.29, dz, 5.2, 0.04, 0.28, P.concrete);
  }
  // Trackside motorsport sponsor barrier boards along paddock edge (strictly outside road barrier!)
  for (const bz of [-88, -132, -172]) {
    h.at(-13.4, bz, 0);
    h.box(0, 0.62, 0, 0.26, 1.05, 8.6, P.steelDark);
    h.panel(0.16, 0.64, 0, 8.3, 0.92, 'SPONSOR BAND', 0xffffff, Math.PI * 0.5);
  }

  // 2. Three High-Detail Crew-Branded Pit Service Garages (APEX//01, PIXEL RIOT, REDSHIFT)
  for (const bay of CREW_BAYS) {
    h.at(-23.0, bay.z, 0);
    // Bright concrete & steel rear garage housing + illuminated telemetry/dyno/mural rear work wall
    h.box(-5.8, 3.0, 0, 3.6, 5.6, 22.8, P.concreteMid);
    h.box(-3.8, 2.5, 0, 0.4, 4.6, 21.0, P.plasterLight);
    // Crisp illuminated rear garage graphics visible through the open pit bays!
    for (const wz of [-5.2, 5.2]) {
      h.box(-3.55, 2.45, wz, 0.18, 3.1, 7.6, P.steelDark);
      h.panel(-3.42, 2.45, wz, 7.3, 2.85, bay.wall, 0xffffff, Math.PI * 0.5);
    }
    // Open-frame structural side walls (concrete knee wall + vertical steel H-columns)
    for (const dz of [-11.0, 11.0]) {
      h.box(-1.6, 0.78, dz, 8.8, 1.44, 0.55, P.concreteMid);
      h.box(1.5, 2.8, dz, 0.55, 5.2, 0.55, P.steelMid);
      h.box(-3.6, 2.8, dz, 0.72, 5.2, 0.72, P.concrete);
      if (!low) {
        // Side-wall louver & crew accent band so approaching drivers see depth on side walls too!
        h.box(-5.6, 4.4, dz + Math.sign(dz) * 0.2, 3.2, 0.55, 0.18, bay.primary);
      }
    }
    // Cantilevered structural steel paddock canopy + diagonal roof tie-rods + fascia truss
    h.box(1.5, 5.55, 0, 13.4, 0.62, 24.0, P.steelMid);
    h.box(8.0, 5.65, 0, 0.55, 1.15, 24.0, P.steelDark);
    h.box(-1.0, 6.0, 0, 8.2, 0.4, 20.4, P.concreteDark);
    for (const dz of [-9.6, -3.2, 3.2, 9.6]) {
      h.box(6.4, 2.8, dz, 0.62, 5.3, 0.62, P.plasterLight);
      h.box(6.4, 0.48, dz, 0.88, 0.52, 0.88, P.basaltMid);
      // Structural diagonal steel knee brace under canopy
      h.beam([6.4, 4.1, dz], [3.6, 5.45, dz], 0.2, P.steelDark);
    }
    // Raised corrugated roll-up shutter headers tucked beneath canopy
    h.box(1.4, 4.55, 0, 0.45, 1.05, 20.6, P.shutterMetal);

    // Large vivid illuminated Crew Fascia Signboard mounted proudly on the canopy front (`+X`)!
    h.box(8.25, 5.9, 0, 0.26, 2.05, 13.8, P.steelDark);
    h.panel(8.42, 5.9, 0, 13.4, 1.88, bay.sign, 0xffffff, Math.PI * 0.5);
    // Flanking sponsor badges on left/right wings of the pit canopy
    for (const sz of [-9.4, 9.4]) {
      h.box(8.2, 5.65, sz, 0.22, 1.15, 4.4, P.steelDark);
      h.panel(8.34, 5.65, sz, 4.15, 1.0, 'SPONSOR BAND', 0xffffff, Math.PI * 0.5);
    }

    // Visible pit-bay service equipment: 2-post lift columns, tool chests, workbenches & stacked tyres
    for (const tz of [-6.4, 0, 6.4]) {
      h.box(-2.8, 0.85, tz, 1.1, 1.25, 2.5, bay.name === 'redshift' ? P.crimson : P.steelDark);
      h.box(-2.8, 1.52, tz, 1.15, 0.12, 2.55, P.concrete);
      h.cylinder(4.8, 0.52, tz + 1.9, 0.95, 0.65, P.windowFrame);
    }
    if (!low) {
      // Twin-post hydraulic pit lift & pit-wall timing monitor stand
      for (const lz of [-1.45, 1.45]) {
        h.box(1.2, 1.6, lz, 0.24, 3.0, 0.24, bay.name === 'apex' ? P.coastalTeal : P.crimson);
      }
      h.box(7.8, 1.25, 0, 0.65, 1.05, 1.2, P.steelDark);
      h.panel(8.16, 1.42, 0, 1.05, 0.62, 'RACE CONTROL', 0xffffff, Math.PI * 0.5);
    }

    // Crew color canopy trim + warm overhead service-bay luminaires + ground light pools
    const colA = cityAccent(bay.primary, RENDER.neonBrightness * 1.15, -23, bay.z);
    const colB = cityAccent(bay.secondary, RENDER.neonBrightness * 1.0, -23, bay.z);
    batches.glow.push({ x: -14.8, y: 4.82, z: bay.z, yaw: 0, sx: 0.16, sy: 0.18, sz: 22.8, color: colA });
    batches.glow.push({ x: -14.8, y: 7.0, z: bay.z, yaw: 0, sx: 0.14, sy: 0.14, sz: 14.2, color: colB });

    for (const tz of [-6.4, 0, 6.4]) {
      if (nightMix > 0.1) {
        batches.glow.push({
          x: -20.8, y: 4.95, z: bay.z + tz, yaw: 0, sx: 2.2, sy: 0.12, sz: 3.4,
          color: glow(0xffe6bf, 0.95 * (0.35 + 0.65 * nightMix)),
        });
      }
    }
    if (nightMix > 0.15) {
      for (const tz of [-6.0, 6.0]) {
        batches.pools.push({
          x: -16.2, y: 0.34, z: bay.z + tz, yaw: 0, sx: 9.5, sy: 1, sz: 9.5,
          color: new THREE.Color(0xffdfa8).multiplyScalar(0.24 * nightMix),
        });
      }
    }
  }

  // 3. Articulated Spectator Grandstand & Race Control Timing Tower overlooking Starting Grid (z = -110)
  h.at(-28.5, -110, 0);
  for (let tier = 0; tier < 4; tier++) {
    h.box(4.8 - tier * 2.2, 0.9 + tier * 1.15, 0, 2.3, 1.1, 42.0, tier % 2 === 0 ? P.concreteMid : P.plasterLight);
  }
  // Front concrete safety parapet + continuous crisp motorsport sponsor fascia panels!
  h.box(6.0, 1.35, 0, 0.24, 1.3, 42.0, P.steelDark);
  for (const sz of [-15.0, -5.0, 5.0, 15.0]) {
    h.panel(6.16, 1.35, sz, 9.4, 1.16, 'SPONSOR BAND', 0xffffff, Math.PI * 0.5);
  }
  // Raked steel canopy ribs cantilevering toward the grid with diagonal tension bracing
  for (const dz of [-18, -10.8, -3.6, 3.6, 10.8, 18]) {
    h.box(-4.2, 5.1, dz, 0.74, 9.8, 0.74, P.steelMid);
    h.beam([-4.5, 9.4, dz], [6.6, 10.8, dz], 0.65, P.plasterLight);
    if (!low) {
      h.beam([-4.2, 7.2, dz], [1.8, 10.0, dz], 0.22, P.steelDark);
    }
  }
  h.box(1.1, 10.35, 0, 11.8, 0.55, 43.8, P.steelDark);
  // Bold KUROGANE GP illuminated grandstand roof fascia header!
  h.box(6.85, 11.4, 0, 0.34, 2.1, 18.4, P.coastalNavy);
  h.panel(7.05, 11.4, 0, 17.8, 1.92, 'KUROGANE GP', 0xffffff, Math.PI * 0.5);

  // Cantilevered Press & Race Control Tower with mullioned glass + LIVE TIMING leaderboard display
  h.box(-3.0, 7.25, 0, 4.6, 3.3, 22.8, P.concreteMid);
  h.box(-0.7, 8.95, 0, 0.34, 0.22, 23.0, P.spireSilver);
  for (const dz of [-7.6, -2.6, 2.6, 7.6]) {
    h.box(-0.72, 7.25, dz, 0.24, 1.95, 4.0, P.windowFrame);
    h.box(-0.65, 7.25, dz, 0.12, 1.72, 3.7, nightMix > 0.15 ? P.warmWindow : P.curtainGlass);
    h.box(-0.58, 7.25, dz, 0.08, 1.78, 0.12, P.windowFrame);
    if (nightMix > 0.15) {
      batches.glow.push({
        x: -29.06, y: 7.25, z: -110 + dz, yaw: 0, sx: 0.08, sy: 1.4, sz: 3.3,
        color: glow(P.warmLobby, 0.58 * nightMix),
      });
    }
  }
  // Towering Race Control Live Timing Board & rooftop comms mast framed cleanly ahead of starting grid
  h.box(4.8, 10.6, -24.0, 1.6, 4.8, 8.6, P.steelDark);
  h.box(4.8, 4.2, -24.0, 1.1, 8.4, 1.2, P.steelMid);
  h.panel(5.66, 10.6, -24.0, 8.1, 4.2, 'RACE CONTROL', 0xffffff, Math.PI * 0.5);
  h.cylinder(4.8, 15.2, -24.0, 0.18, 4.6, P.spireSilver);

  const standCyan = cityAccent(P.cyan, RENDER.neonBrightness * 1.1, -28.5, -110);
  batches.glow.push({ x: -21.9, y: 10.42, z: -110, yaw: 0, sx: 0.22, sy: 0.22, sz: 42.4, color: standCyan });
  if (nightMix > 0.15) {
    for (const dz of [-14, 0, 14]) {
      batches.glow.push({
        x: -24.6, y: 9.88, z: -110 + dz, yaw: 0, sx: 0.55, sy: 0.14, sz: 5.5,
        color: glow(0xffe8c4, 0.92 * nightMix),
      });
    }
  }

  // Raised start-marshal platform strictly outside west barrier (x = -13.2, z = -110)
  h.at(-13.2, -110, 0);
  h.box(0, 0.46, 0, 1.6, 0.92, 2.2, P.concrete);
  h.box(-0.72, 1.25, 0, 0.1, 0.9, 2.2, P.steelMid);

  // 4. Space-Truss Causeway Gateway Portal Arch across s0Causeway at z = -255 (clear headroom 7.5 m)
  h.at(0, -255, 0);
  for (const side of [-1, 1]) {
    h.box(side * 12.6, 5.2, 0, 1.7, 10.4, 2.6, P.steelMid);
    h.box(side * 12.0, 0.85, 0, 2.3, 1.7, 3.4, P.concreteMid);
    h.beam([side * 12.2, 6.4, 0], [side * 9.5, 8.8, 0], 0.85, P.plasterLight);
    if (!low) {
      h.beam([side * 12.6, 2.0, -1.1], [side * 12.6, 8.2, 1.1], 0.16, P.spireSilver);
      h.beam([side * 12.6, 2.0, 1.1], [side * 12.6, 8.2, -1.1], 0.16, P.spireSilver);
    }
  }
  h.box(0, 8.65, 0, 27.4, 1.65, 2.8, P.steelDark);
  h.box(0, 9.7, 0, 25.2, 0.45, 2.0, P.plasterLight);
  // Crisp centered KUROGANE GP illuminated gantry header panel facing approaching cars (+Z)
  h.box(0, 9.15, 1.48, 12.8, 2.35, 0.34, P.coastalNavy);
  h.panel(0, 9.15, 1.68, 12.4, 2.15, 'KUROGANE GP', 0xffffff, 0);
  batches.glow.push({ x: 0, y: 7.95, z: -253.55, yaw: 0, sx: 24.4, sy: 0.2, sz: 0.2, color: cityAccent(P.cyan, RENDER.neonBrightness * 1.15, 0, -255) });
  batches.glow.push({ x: 0, y: 10.45, z: -253.55, yaw: 0, sx: 13.0, sy: 0.16, sz: 0.2, color: cityAccent(P.magenta, RENDER.neonBrightness * 1.05, 0, -255) });

  // 5. East Seawall Promenade Deck Bays, Banner Pylons & Restrained Marker Lights (x = 12.4..17.4, z = -295..0)
  const deckStep = low ? 48 : 30;
  for (let z = -285; z <= -15; z += deckStep) {
    h.at(14.8, z, 0);
    h.box(0, 0.14, 0, 4.8, 0.28, 18.0, P.cedar);
    h.box(2.2, 0.55, 0, 0.22, 0.85, 17.6, P.steelMid);
  }
  const colors = [0x00e5ff, 0xff246a, 0xffb428];
  for (let i = 0, z = -270; z <= -25; z += 40, i++) {
    batches.dark.push({ x: 12.5, y: 4.1, z, yaw: 0, sx: 0.18, sy: 8.2, sz: 0.18 });
    batches.containers.push({
      x: 13.3, y: 5.7, z, yaw: 0, sx: 1.2, sy: 2.6, sz: 0.08,
      color: new THREE.Color(colors[i % colors.length]),
    });
    batches.glow.push({
      x: 12.65, y: 0.42, z, yaw: 0, sx: 0.14, sy: 0.12, sz: 2.6,
      color: glow(colors[i % colors.length], RENDER.neonBrightness * 0.72),
    });
  }
}

/** 6 angled static tuner cars parked in the Midnight Paddock bay stalls (`y = 0.28 m`). */
export function kuroganePaddockCars(): DisplayCar[] {
  const [apex, redshift, pixel] = CREWS;
  return [
    { x: -15.2, y: 0.28, z: -76, yaw: 1.26, crew: apex, modelId: 'shinkai-rs', wing: 'gt', groupKey: 'k-paddock' },
    { x: -15.4, y: 0.28, z: -64, yaw: 1.38, crew: apex, modelId: 'solstice-lm', wing: 'gt', groupKey: 'k-paddock' },
    { x: -15.2, y: 0.28, z: -160, yaw: 1.22, crew: pixel, modelId: 'kanjo-r', wing: 'ducktail', groupKey: 'k-paddock' },
    { x: -15.4, y: 0.28, z: -148, yaw: 1.34, crew: pixel, modelId: 'vector-s', wing: 'gt', groupKey: 'k-paddock' },
    { x: -15.2, y: 0.28, z: -196, yaw: 1.24, crew: redshift, modelId: 'strada-evo', wing: 'gt', groupKey: 'k-paddock' },
    { x: -15.4, y: 0.28, z: -184, yaw: 1.36, crew: redshift, modelId: 'breaker-gt', wing: 'ducktail', groupKey: 'k-paddock' },
  ];
}

export interface KuroganeFigure {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pose: 'stand' | 'cheer' | 'film' | 'sit' | 'lean' | 'point';
  flagger?: boolean;
}

/** Grandstand spectators, start marshal & Touge Overlook Meet photographers/guests for gfx=high (empty on gfx=low). */
export function kuroganeSpectators(low: boolean, route?: NetworkRoute): KuroganeFigure[] {
  if (low) return [];
  const poses: KuroganeFigure['pose'][] = ['stand', 'cheer', 'film', 'sit', 'lean'];
  const list: KuroganeFigure[] = [
    { x: -13.1, y: 0.92, z: -110, yaw: Math.PI / 2, pose: 'cheer', flagger: true },
  ];
  for (let tier = 0; tier < 4; tier++) {
    const x = -23.6 - tier * 2.2;
    const y = 1.45 + tier * 1.15;
    for (let k = 0; k < 11; k++) {
      const z = -128 + k * 3.6 + (tier % 2) * 0.9;
      list.push({ x, y, z, yaw: Math.PI / 2, pose: poses[(k + tier * 2) % poses.length] });
    }
  }
  // Overlook car-meet photographers & guests gathered around the open bonnet, vending shelter & lookout rail!
  const s2 = route?.edgeById('s2CliffGallery');
  if (s2) {
    const f = edgeFrame(s2, 232, 0.5, 0.5);
    const lat = f.rightOuter + 11.5;
    const cx = f.x + f.rx * lat;
    const cz = f.z + f.rz * lat;
    const yaw = Math.atan2(f.tx, f.tz);
    const meetPeople: readonly [number, number, number, KuroganeFigure['pose']][] = [
      [-6.8, -1.6, yaw + 0.4, 'film'],
      [-2.0, -2.2, yaw + 1.1, 'lean'],
      [0.4, -2.0, yaw - 0.8, 'point'],
      [4.2, -1.8, yaw + 2.4, 'film'],
      [6.4, 2.2, yaw + 1.6, 'stand'],
      [-4.2, 6.2, yaw + 0.2, 'stand'],
      [1.8, 7.6, yaw - 0.4, 'lean'],
      [7.8, 7.2, yaw + 0.5, 'film'],
    ];
    for (const [du, dLat, pYaw, pose] of meetPeople) {
      list.push({
        x: cx + f.tx * du + f.rx * dLat,
        y: f.y + 0.14,
        z: cz + f.tz * du + f.rz * dLat,
        yaw: pYaw,
        pose,
      });
    }
  }
  return list;
}
