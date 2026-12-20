import * as THREE from 'three';
import type { WingStyle } from '../customization';
import {
  block,
  canopy,
  customWing,
  details,
  diffuser,
  exhausts,
  fittings,
  intercooler,
  neutralUv,
  planarUv,
  rail,
  rearAnchors,
  roundLamp,
  shell,
  type Cabin,
} from './shapes';
import { box, profile, type Anchor, type ModelStyle, type Parts } from './kit';

interface StreetKitSpec {
  frontFlare: number;
  rearFlare: number;
  noseZ: number;
  chinY: number;
  hoodZ0: number;
  hoodZ1: number;
  hoodY0: number;
  hoodY1: number;
  hoodW: number;
  roofZ: number;
  roofY: number;
  diffuserY: number;
  squared?: boolean;
}

type StreetPanelRow = readonly [number, number, number, number, number, number, number];

export const STREET_MODEL_STYLES: Record<string, { name: string; style: ModelStyle }> = {
  'kitsune-fastback': {
    name: 'Kitsune',
    style: {
      headSegments: 12,
      lampSegments: 0,
      front: { radius: 0.36, width: 0.30, track: 0.99 },
      rear: { radius: 0.37, width: 0.34, track: 1.03 },
      ride: { front: -0.03, rear: -0.015 },
      camber: { front: 0.03, rear: 0.048 },
      rim: 'five-spoke',
      caliper: 0xff3855,
      neon: false,
      boostHex: 0xff4d6d,
    },
  },
  'sora-spyder': {
    name: 'Sora Spyder',
    style: {
      headSegments: 10,
      lampSegments: 0,
      front: { radius: 0.34, width: 0.28, track: 0.96 },
      rear: { radius: 0.36, width: 0.33, track: 1.01 },
      ride: { front: -0.032, rear: -0.022 },
      camber: { front: 0.026, rear: 0.042 },
      rim: 'te37',
      caliper: 0x00e5ff,
      neon: false,
      boostHex: 0x26f7ff,
    },
  },
  'bayside-gt': {
    name: 'Bayside 280',
    style: {
      headSegments: 0,
      lampSegments: 0,
      front: { radius: 0.37, width: 0.30, track: 0.99 },
      rear: { radius: 0.39, width: 0.35, track: 1.03 },
      ride: { front: -0.02, rear: -0.005 },
      camber: { front: 0.018, rear: 0.032 },
      rim: 'deep-dish',
      caliper: 0xd99b26,
      neon: false,
      boostHex: 0xffb338,
    },
  },
};

export const STREET_KIT_SPECS: Record<string, StreetKitSpec> = {
  'kitsune-fastback': {
    frontFlare: 1.02,
    rearFlare: 1.065,
    noseZ: 2.30,
    chinY: 0.252,
    hoodZ0: 1.04,
    hoodZ1: 1.56,
    hoodY0: 0.745,
    hoodY1: 0.665,
    hoodW: 0.70,
    roofZ: -0.98,
    roofY: 1.28,
    diffuserY: 0.29,
  },
  'sora-spyder': {
    frontFlare: 0.99,
    rearFlare: 1.055,
    noseZ: 2.18,
    chinY: 0.252,
    hoodZ0: 1.18,
    hoodZ1: 1.66,
    hoodY0: 0.695,
    hoodY1: 0.615,
    hoodW: 0.66,
    roofZ: -0.34,
    roofY: 1.28,
    diffuserY: 0.29,
  },
  'bayside-gt': {
    frontFlare: 1.01,
    rearFlare: 1.055,
    noseZ: 2.26,
    chinY: 0.258,
    hoodZ0: 0.78,
    hoodZ1: 1.48,
    hoodY0: 0.94,
    hoodY1: 0.895,
    hoodW: 0.76,
    roofZ: -0.92,
    roofY: 1.40,
    diffuserY: 0.29,
    squared: true,
  },
};

export const STREET_DECAL_PANELS: Record<string, StreetPanelRow> = {
  'kitsune-fastback': [-0.10, 1.56, 0.40, 0.36, -0.44, 1.16, 0.63],
  'sora-spyder': [0.08, 1.28, 0.39, 0.34, 0.03, 0.76, 0.64],
  'bayside-gt': [-0.30, 1.38, 0.41, 0.40, -0.49, 0.88, 0.66],
};

export const STREET_PLATE_CODES: Record<string, string> = {
  'kitsune-fastback': 'KTS',
  'sora-spyder': 'MR',
  'bayside-gt': '280',
};

/** 90s touge drift fastback: wedge pop-up nose, long fastback glass, wide smoked tail bar, left shotgun twins. */
export function kitsuneFastback(p: Parts, anchors: Anchor[], wing: WingStyle, style?: ModelStyle) {
  p.paint.push(shell([
    [-2.26, 0.88, 0.81, 0.82],
    [-1.98, 0.99, 0.88, 0.85],
    [-1.45, 1.07, 0.95, 0.87],
    [-0.68, 0.96, 0.85, 0.83],
    [0.25, 0.95, 0.83, 0.81],
    [1.45, 1.02, 0.89, 0.65],
    [1.98, 0.90, 0.63, 0.54],
    [2.30, 0.74, 0.43, 0.40],
  ], style));

  const cabin: Cabin[] = [
    [-2.05, 0.60, 0.85, 0.88],
    [-1.56, 0.69, 0.88, 1.06],
    [-1.02, 0.74, 0.86, 1.24],
    [-0.36, 0.71, 0.84, 1.30],
    [0.14, 0.67, 0.83, 1.25],
    [0.86, 0.58, 0.78, 0.81],
  ];
  canopy(p, cabin, cabin.slice(2, 5), 2);
  fittings(p, 0.44, 0.86, 1.02, 1.065, false, style);

  // Recessed pop-up headlamp lids and slim slit parking/xenon lamps tucked underneath the wedge nose.
  for (const side of [-1, 1]) {
    p.paint.push(
      planarUv(profile([[1.98, 0.568], [2.16, 0.502], [2.16, 0.514], [1.98, 0.580]], 0.25, side * 0.56, 0.002)),
    );
    p.dark.push(rail([
      [side * 0.435, 0.582, 1.975],
      [side * 0.685, 0.582, 1.975],
      [side * 0.685, 0.516, 2.165],
      [side * 0.435, 0.516, 2.165],
      [side * 0.435, 0.582, 1.975],
    ], 0.0032));

    // Slim recessed xenon/amber slit lamps on the sharp leading edge.
    block(p, 'dark', 0.32, 0.044, 0.036, side * 0.50, 0.426, 2.294);
    block(p, 'head', 0.20, 0.022, 0.014, side * 0.46, 0.426, 2.313);
    block(p, 'marker', 0.078, 0.022, 0.014, side * 0.61, 0.426, 2.313);
    block(p, 'lens', 0.30, 0.034, 0.008, side * 0.50, 0.426, 2.322);

    // Subtle front bumper brake ducts and corner splitters.
    block(p, 'dark', 0.17, 0.068, 0.025, side * 0.64, 0.325, 2.298);
    block(p, 'dark', 0.02, 0.068, 0.22, side * 0.90, 0.285, 2.18);
  }

  // Low nose cooling mouth, compact FMIC, chin lip, and subtle front tow loop.
  block(p, 'dark', 1.06, 0.128, 0.03, 0, 0.34, 2.295);
  intercooler(p, 0.80, 0.095, 0.34, 2.314);
  p.dark.push(profile([[1.98, 0.264], [2.325, 0.250], [2.315, 0.278], [2.00, 0.294]], 1.80));
  block(p, 'marker', 0.052, 0.015, 0.068, 0.48, 0.274, 2.332);

  // Rear: wide smoked tail bar, dual inner red rectangles, center reverse strip.
  block(p, 'dark', 1.72, 0.142, 0.035, 0, 0.72, -2.288);
  block(p, 'chrome', 0.28, 0.034, 0.012, 0, 0.72, -2.309);
  for (const side of [-1, 1]) {
    block(p, 'tail', 0.21, 0.072, 0.014, side * 0.36, 0.72, -2.31);
    block(p, 'tail', 0.21, 0.072, 0.014, side * 0.60, 0.72, -2.31);
    block(p, 'dark', 0.018, 0.08, 0.016, side * 0.48, 0.72, -2.312);
    block(p, 'marker', 0.095, 0.068, 0.014, side * 0.78, 0.72, -2.31);
  }
  block(p, 'lens', 1.68, 0.118, 0.01, 0, 0.72, -2.324);

  let wingAnchor: [number, number, number] = [0.87, 0.89, -2.28];
  if (wing === 'stock') {
    p.dark.push(profile([[-2.25, 0.818], [-2.02, 0.855], [-2.12, 0.882], [-2.27, 0.865]], 1.66, 0, 0.006));
    p.accent.push(profile([[-2.28, 0.862], [-2.09, 0.868], [-2.13, 0.892], [-2.29, 0.896]], 1.74, 0, 0.005));
  } else if (wing === 'ducktail') {
    p.accent.push(profile([[-2.26, 0.83], [-1.96, 0.86], [-2.14, 0.99], [-2.32, 1.015]], 1.78, 0, 0.006));
    for (const side of [-1, 1]) {
      p.dark.push(profile([[-2.27, 0.82], [-2.00, 0.85], [-2.15, 0.995], [-2.32, 1.02]], 0.032, side * 0.89, 0.003));
    }
    wingAnchor = [0.89, 1.01, -2.31];
  } else {
    wingAnchor = customWing(p, wing, 0.83, wing === 'gt' ? 1.98 : 1.76);
  }

  details(
    p,
    [[0.97, 0.82, 0.42], [0.955, 0.56, 0.38], [0.975, 0.42, 0.16], [0.985, 0.42, -0.68], [1.01, 0.68, -0.88]],
    [[0.46, 0.83, 0.72], [0.49, 0.77, 1.18], [0.46, 0.68, 1.64], [0.39, 0.58, 1.98]],
    [[0.62, 0.87, -1.94], [0.62, 0.85, -2.08], [0.30, 0.85, -2.14], [0, 0.85, -2.14]],
    [0.965, 0.76, -0.58],
    0.545,
    0.58,
    { x: -0.46, y: 0.34, z: 2.326 },
  );
  diffuser(p, 1.68, 0.33, -2.18);
  block(p, 'dark', 0.34, 0.115, 0.05, -0.60, 0.37, -2.265);
  exhausts(p, anchors, [
    { name: 'R_inner', x: -0.52, y: 0.37, radius: 0.062 },
    { name: 'R', x: -0.68, y: 0.37, radius: 0.062 },
  ]);
  rearAnchors(anchors, 0.60, 0.72, -2.332, ...wingAnchor);
}

/** Pocket mid-engine targa roadster: short overhangs, targa hoop, twin nacelles, dual round tails, center twins. */
export function soraSpyder(p: Parts, anchors: Anchor[], wing: WingStyle, style?: ModelStyle) {
  p.paint.push(shell([
    [-2.26, 0.88, 0.82, 0.83],
    [-1.96, 0.99, 0.89, 0.86],
    [-1.45, 1.06, 0.95, 0.87],
    [-0.72, 0.96, 0.86, 0.83],
    [0.18, 0.93, 0.81, 0.78],
    [1.45, 1.00, 0.86, 0.62],
    [1.90, 0.88, 0.62, 0.52],
    [2.18, 0.74, 0.44, 0.41],
  ], style));

  const cabin: Cabin[] = [
    [-0.58, 0.62, 0.84, 0.87],
    [-0.36, 0.68, 0.83, 1.24],
    [0.02, 0.68, 0.81, 1.25],
    [0.42, 0.65, 0.79, 1.20],
    [0.98, 0.56, 0.74, 0.79],
  ];
  canopy(p, cabin, cabin.slice(1, 4), 1);
  fittings(p, 0.56, 0.84, 0.99, 1.055, false, style);

  // Painted targa roll-hoop arch behind the seats framing the open-feel mid-engine silhouette.
  p.paint.push(neutralUv(rail([
    [-0.72, 0.84, -0.35],
    [-0.64, 1.20, -0.36],
    [-0.44, 1.29, -0.36],
    [0, 1.315, -0.36],
    [0.44, 1.29, -0.36],
    [0.64, 1.20, -0.36],
    [0.72, 0.84, -0.35],
  ], 0.048)));

  // Twin sculpted speedster nacelles trailing into the rear deck + sculpted side engine-intake scoops.
  for (const side of [-1, 1]) {
    p.paint.push(
      planarUv(profile([[-1.82, 0.87], [-0.46, 0.86], [-0.42, 1.18], [-0.88, 1.06]], 0.22, side * 0.42, 0.012)),
    );
    p.dark.push(profile([[-0.92, 0.46], [-0.42, 0.48], [-0.36, 0.77], [-0.90, 0.79]], 0.055, side * 0.96, 0.005));
    p.paint.push(neutralUv(box(0.052, 0.022, 0.42, side * 0.975, 0.63, -0.64)));

    // Compact swept tear-drop front headlamps cleanly hugging the short hood slope.
    const lampPts: [number, number][] = [[1.88, 0.555], [2.11, 0.468], [2.12, 0.502], [1.89, 0.588]];
    const lensPts: [number, number][] = lampPts.map(([z, y]) => [z + 0.008, y + 0.01]);
    p.dark.push(profile(lampPts, 0.28, side * 0.54, 0.005));
    p.lens.push(profile(lensPts, 0.25, side * 0.54, 0.004));
    p.head.push(box(0.042, 0.022, 0.16, 0, 0, 0).rotateX(0.36).translate(side * 0.49, 0.542, 2.005));
    p.head.push(box(0.042, 0.020, 0.14, 0, 0, 0).rotateX(0.36).translate(side * 0.59, 0.532, 2.025));

    // Compact nose cooling ducts + front chin end-fences.
    block(p, 'dark', 0.18, 0.072, 0.025, side * 0.56, 0.34, 2.18);
    block(p, 'dark', 0.02, 0.068, 0.20, side * 0.88, 0.285, 2.08);
  }

  // Recessed rear deck engine slats nestled between the twin nacelles.
  p.dark.push(box(0.56, 0.024, 0.88, 0, 0.875, -1.16));
  for (let i = 0; i < 6; i++) {
    p.dark.push(box(0.54, 0.018, 0.068, 0, 0, 0).rotateX(0.18).translate(0, 0.902, -0.78 - i * 0.14));
  }

  // Compact front mouth, FMIC, and short chin splitter ahead of z = 2.18.
  block(p, 'dark', 0.94, 0.132, 0.03, 0, 0.355, 2.182);
  intercooler(p, 0.72, 0.095, 0.355, 2.202);
  p.dark.push(profile([[1.88, 0.265], [2.225, 0.252], [2.215, 0.280], [1.90, 0.296]], 1.78));
  block(p, 'marker', 0.05, 0.015, 0.065, 0.44, 0.275, 2.23);

  // Rear: dual round-in-bezel tail lamps + compact center deck mesh grille.
  block(p, 'dark', 1.72, 0.165, 0.035, 0, 0.725, -2.286);
  block(p, 'dark', 0.56, 0.105, 0.014, 0, 0.725, -2.308);
  for (const ry of [0.695, 0.725, 0.755]) {
    block(p, 'chrome', 0.52, 0.008, 0.012, 0, ry, -2.314);
  }
  for (const side of [-1, 1]) {
    for (const x of [0.47, 0.69]) {
      p.chrome.push(new THREE.TorusGeometry(0.064, 0.008, 8, 20).translate(side * x, 0.725, -2.308));
      p.tail.push(new THREE.TorusGeometry(0.048, 0.011, 8, 20).translate(side * x, 0.725, -2.312));
      p.dark.push(new THREE.CircleGeometry(0.040, 16).rotateY(Math.PI).translate(side * x, 0.725, -2.306));
      p.lens.push(new THREE.SphereGeometry(0.060, 16, 8).scale(1, 1, 0.2).translate(side * x, 0.725, -2.318));
    }
  }

  let wingAnchor: [number, number, number] = [0.85, 0.92, -2.29];
  if (wing === 'stock') {
    p.dark.push(profile([[-2.25, 0.825], [-2.02, 0.865], [-2.14, 0.905], [-2.27, 0.888]], 1.62, 0, 0.006));
    p.accent.push(profile([[-2.28, 0.88], [-2.08, 0.885], [-2.14, 0.922], [-2.30, 0.925]], 1.70, 0, 0.005));
  } else {
    wingAnchor = customWing(p, wing, 0.84, wing === 'gt' ? 1.96 : 1.78);
  }

  details(
    p,
    [[0.96, 0.80, 0.62], [0.95, 0.54, 0.52], [0.965, 0.41, 0.24], [0.975, 0.41, -0.44], [1.00, 0.72, -0.62]],
    [[0.44, 0.79, 0.98], [0.47, 0.72, 1.38], [0.44, 0.64, 1.74], [0.35, 0.56, 1.96]],
    [[0.58, 0.88, -1.78], [0.58, 0.86, -2.08], [0.28, 0.86, -2.14], [0, 0.86, -2.14]],
    [0.955, 0.74, -0.34],
    0.545,
    0.58,
    { x: -0.42, y: 0.355, z: 2.214 },
  );
  diffuser(p, 1.66, 0.34, -2.18);
  exhausts(p, anchors, [
    { name: 'L', x: 0.16, y: 0.405, radius: 0.06 },
    { name: 'R', x: -0.16, y: 0.405, radius: 0.06 },
  ]);
  rearAnchors(anchors, 0.58, 0.725, -2.325, ...wingAnchor);
}

/** Classic 70s/80s highway fastback GT: long hood, fender bullet mirrors, squared flares, chrome trim, quad round nose. */
export function baysideFastback(p: Parts, anchors: Anchor[], wing: WingStyle, style?: ModelStyle) {
  p.paint.push(shell([
    [-2.26, 0.90, 0.86, 0.88],
    [-1.96, 1.00, 0.92, 0.90],
    [-1.45, 1.055, 0.98, 0.92],
    [-0.72, 0.97, 0.91, 0.90],
    [0.25, 0.96, 0.91, 0.91],
    [1.45, 1.01, 0.93, 0.85],
    [1.96, 0.91, 0.78, 0.76],
    [2.26, 0.82, 0.68, 0.69],
  ], style));

  const cabin: Cabin[] = [
    [-1.94, 0.62, 0.91, 0.94],
    [-1.46, 0.71, 0.94, 1.24],
    [-0.96, 0.73, 0.93, 1.36],
    [-0.44, 0.72, 0.92, 1.38],
    [-0.08, 0.69, 0.92, 1.35],
    [0.52, 0.61, 0.88, 0.93],
  ];
  canopy(p, cabin, cabin.slice(2, 5), 2, 'chrome');
  // Vintage fender-top bullet mirrors + squared-off flared arches.
  fittings(p, 1.24, 0.935, 1.01, 1.055, true, style);

  // Classic long-hood center bulge with brushed chrome spine spear.
  p.paint.push(planarUv(profile([[0.56, 0.92], [1.96, 0.79], [1.92, 0.84], [0.60, 0.97]], 0.56)));
  block(p, 'chrome', 0.022, 0.012, 1.32, 0, 0.915, 1.26);

  // Front: recessed dark buckets with twin round headlamps, slatted center grille, chrome bumper bar, small chin spoiler.
  block(p, 'dark', 0.56, 0.155, 0.032, 0, 0.605, 2.272);
  for (const gy of [0.56, 0.605, 0.65]) {
    block(p, 'chrome', 0.52, 0.01, 0.014, 0, gy, 2.29);
  }
  for (const side of [-1, 1]) {
    block(p, 'dark', 0.44, 0.19, 0.035, side * 0.525, 0.605, 2.274);
    roundLamp(p, side * 0.43, 0.605, 2.284);
    roundLamp(p, side * 0.63, 0.605, 2.284);
    block(p, 'dark', 0.055, 0.105, 0.145, side * 0.40, 0.435, 2.282);
    block(p, 'marker', 0.095, 0.034, 0.018, side * 0.58, 0.365, 2.286);
  }
  block(p, 'chrome', 1.72, 0.068, 0.13, 0, 0.435, 2.275);
  block(p, 'dark', 1.06, 0.095, 0.026, 0, 0.345, 2.275);
  intercooler(p, 0.80, 0.072, 0.345, 2.292);
  p.dark.push(profile([[1.98, 0.27], [2.30, 0.258], [2.29, 0.285], [2.00, 0.30]], 1.72));

  // Rear: horizontal slatted tail bar with chrome frame, amber outer corners, and chrome rear bumper bar.
  block(p, 'dark', 1.72, 0.16, 0.035, 0, 0.74, -2.288);
  block(p, 'chrome', 1.74, 0.014, 0.016, 0, 0.818, -2.308);
  block(p, 'chrome', 1.74, 0.014, 0.016, 0, 0.662, -2.308);
  block(p, 'chrome', 0.24, 0.03, 0.014, 0, 0.74, -2.31);
  for (const side of [-1, 1]) {
    block(p, 'chrome', 0.016, 0.15, 0.016, side * 0.22, 0.74, -2.31);
    for (const ty of [0.70, 0.74, 0.78]) {
      block(p, 'tail', 0.46, 0.022, 0.014, side * 0.50, ty, -2.312);
    }
    block(p, 'marker', 0.095, 0.10, 0.014, side * 0.79, 0.74, -2.312);
  }
  block(p, 'lens', 1.68, 0.132, 0.01, 0, 0.74, -2.326);
  block(p, 'chrome', 1.84, 0.056, 0.13, 0, 0.452, -2.245);

  let wingAnchor: [number, number, number] = [0.86, 0.96, -2.28];
  if (wing === 'stock') {
    p.dark.push(profile([[-2.25, 0.875], [-2.02, 0.905], [-2.12, 0.945], [-2.27, 0.928]], 1.66, 0, 0.006));
    p.accent.push(profile([[-2.28, 0.925], [-2.08, 0.930], [-2.14, 0.960], [-2.29, 0.962]], 1.72, 0, 0.005));
  } else {
    wingAnchor = customWing(p, wing, 0.89, wing === 'gt' ? 1.98 : 1.78);
  }

  details(
    p,
    [[0.975, 0.88, 0.36], [0.965, 0.58, 0.34], [0.985, 0.43, 0.14], [0.995, 0.43, -0.78], [1.02, 0.76, -0.96]],
    [[0.52, 0.91, 0.58], [0.54, 0.88, 1.18], [0.51, 0.82, 1.74], [0.43, 0.74, 2.04]],
    [[0.64, 0.92, -1.94], [0.64, 0.90, -2.08], [0.30, 0.90, -2.14], [0, 0.90, -2.14]],
    [0.98, 0.80, -0.72],
    0.545,
    0.63,
    { x: 0, y: 0.345, z: 2.308 },
  );
  diffuser(p, 1.72, 0.33, -2.18);
  exhausts(p, anchors, [
    { name: 'L', x: 0.58, y: 0.34, radius: 0.064 },
    { name: 'R', x: -0.58, y: 0.34, radius: 0.064 },
  ]);
  rearAnchors(anchors, 0.56, 0.74, -2.334, ...wingAnchor);
}
