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
  planarUv,
  rail,
  rearAnchors,
  shell,
  type Cabin,
} from './shapes';
import { box, profile, type Anchor, type ModelStyle, type Parts } from './kit';

type KitSpec = {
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
};

type PanelRow = readonly [number, number, number, number, number, number, number];

export const SUPER_MODEL_STYLES: Record<string, { name: string; style: ModelStyle }> = {
  'sirocco-gt': {
    name: 'Sirocco',
    style: {
      headSegments: 14, lampSegments: 0,
      front: { radius: 0.37, width: 0.32, track: 1.02 },
      rear: { radius: 0.40, width: 0.39, track: 1.09 },
      ride: { front: -0.035, rear: -0.025 },
      camber: { front: 0.022, rear: 0.038 },
      rim: 'five-spoke', caliper: 0xf2d129, neon: false, boostHex: 0xff5226,
    },
  },
  'velune-gt': {
    name: 'Velune 45',
    style: {
      headSegments: 18, lampSegments: 16,
      front: { radius: 0.37, width: 0.32, track: 1.03 },
      rear: { radius: 0.39, width: 0.38, track: 1.08 },
      ride: { front: -0.04, rear: -0.032 },
      camber: { front: 0.024, rear: 0.038 },
      rim: 'cyber-disc', caliper: 0x00e5ff, neon: true, boostHex: 0x00f0ff,
    },
  },
  'helios-lt': {
    name: 'Helios-9',
    style: {
      headSegments: 16, lampSegments: 12,
      front: { radius: 0.36, width: 0.32, track: 1.03 },
      rear: { radius: 0.39, width: 0.40, track: 1.10 },
      ride: { front: -0.044, rear: -0.034 },
      camber: { front: 0.025, rear: 0.04 },
      rim: 'turbine', caliper: 0xff246a, neon: true, boostHex: 0x9c66ff,
    },
  },
};

export const SUPER_KIT_SPECS: Record<string, KitSpec> = {
  'sirocco-gt': {
    frontFlare: 1.04, rearFlare: 1.115, noseZ: 2.32, chinY: 0.244,
    hoodZ0: 0.96, hoodZ1: 1.62, hoodY0: 0.839, hoodY1: 0.726, hoodW: 0.72,
    roofZ: -1.12, roofY: 1.28, diffuserY: 0.28,
  },
  'velune-gt': {
    frontFlare: 1.04, rearFlare: 1.105, noseZ: 2.30, chinY: 0.232,
    hoodZ0: 1.46, hoodZ1: 1.94, hoodY0: 0.664, hoodY1: 0.560, hoodW: 0.64,
    roofZ: -0.24, roofY: 1.28, diffuserY: 0.28,
  },
  'helios-lt': {
    frontFlare: 1.04, rearFlare: 1.12, noseZ: 2.31, chinY: 0.224,
    hoodZ0: 1.44, hoodZ1: 1.94, hoodY0: 0.609, hoodY1: 0.500, hoodW: 0.58,
    roofZ: -0.50, roofY: 1.23, diffuserY: 0.27,
  },
};

export const SUPER_DECAL_PANELS: Record<string, PanelRow> = {
  'sirocco-gt': [0.0, 1.54, 0.40, 0.38, -0.62, 1.00, 0.66],
  'velune-gt': [0.26, 1.18, 0.39, 0.33, 0.08, 0.64, 0.65],
  'helios-lt': [0.26, 1.12, 0.38, 0.31, 0.04, 1.08, 0.66],
};

export const SUPER_PLATE_CODES: Record<string, string> = {
  'sirocco-gt': 'V12',
  'velune-gt': '45',
  'helios-lt': 'H9',
};

/** Front-mid V12 exotic GT: long sculpted hood, cab-back glasshouse, sweeping haunches, fast Kammback tail. */
export function siroccoGt(p: Parts, anchors: Anchor[], wing: WingStyle, style?: ModelStyle) {
  p.paint.push(shell([
    [-2.26, 0.94, 0.87, 0.86], [-1.98, 1.05, 0.96, 0.90], [-1.45, 1.11, 1.04, 0.93],
    [-0.78, 1.00, 0.90, 0.88], [0.10, 0.98, 0.88, 0.86], [0.72, 1.00, 0.90, 0.82],
    [1.45, 1.05, 0.93, 0.72], [1.96, 0.92, 0.68, 0.59], [2.32, 0.75, 0.46, 0.44],
  ], style));
  const cabin: Cabin[] = [
    [-2.02, 0.60, 0.88, 0.91],
    [-1.56, 0.69, 0.91, 1.11],
    [-1.12, 0.73, 0.90, 1.24],
    [-0.58, 0.71, 0.88, 1.29],
    [-0.12, 0.66, 0.87, 1.23],
    [0.30, 0.57, 0.85, 0.87],
  ];
  canopy(p, cabin, cabin.slice(2, 5), 2);
  fittings(p, -0.02, 0.91, 1.04, 1.115, false, style);

  // Subtle sculpted V12 hood crown + twin dark heat-extraction louver bays along z = +0.92..+1.52.
  p.paint.push(planarUv(profile([[0.46, 0.865], [1.84, 0.66], [1.74, 0.70], [0.54, 0.90]], 0.44)));
  for (const side of [-1, 1]) {
    p.dark.push(profile([[0.92, 0.828], [1.52, 0.735], [1.52, 0.756], [0.92, 0.848]], 0.21, side * 0.36, 0.004));
    for (let i = 0; i < 4; i++) {
      const z = 1.00 + i * 0.135;
      const y = THREE.MathUtils.lerp(0.846, 0.758, i / 3);
      p.dark.push(box(0.18, 0.012, 0.042, 0, 0, 0).rotateX(0.22).translate(side * 0.36, y, z));
    }
    // Deep front-fender extractor gill behind the front wheel arch.
    p.dark.push(profile([[0.64, 0.54], [0.92, 0.58], [0.88, 0.77], [0.62, 0.73]], 0.045, side * 0.985, 0.004));
    p.accent.push(box(0.016, 0.014, 0.24, 0, 0, 0).rotateX(-0.12).translate(side * 1.01, 0.67, 0.76));
  }

  // Slanted razor-blade headlamps swept cleanly proud of the front fender contour.
  const lampPts: [number, number][] = [[1.92, 0.635], [2.25, 0.495], [2.26, 0.532], [1.93, 0.675]];
  const lensPts: [number, number][] = lampPts.map(([z, y]) => [z + 0.009, y + 0.011]);
  for (const side of [-1, 1]) {
    p.dark.push(profile(lampPts, 0.30, side * 0.56, 0.005));
    p.lens.push(profile(lensPts, 0.27, side * 0.56, 0.004));
    p.head.push(rail([[side * 0.42, 0.528, 2.238], [side * 0.56, 0.578, 2.13], [side * 0.67, 0.652, 1.955]], 0.012));
    block(p, 'head', 0.14, 0.018, 0.032, side * 0.535, 0.566, 2.15);
    // Aggressive outer bumper canards & side splitter endplates.
    block(p, 'dark', 0.022, 0.088, 0.28, side * 0.95, 0.295, 2.20);
  }

  // Wide shark-mouth front intake + dark inner fangs + subtle intercooler + razor chin splitter.
  block(p, 'dark', 1.44, 0.19, 0.035, 0, 0.37, 2.332);
  intercooler(p, 0.96, 0.125, 0.37, 2.352);
  for (const side of [-1, 1]) {
    p.dark.push(box(0.03, 0.185, 0.04, 0, 0, 0).rotateZ(side * 0.26).translate(side * 0.56, 0.37, 2.358));
  }
  p.dark.push(profile([[1.98, 0.258], [2.365, 0.24], [2.355, 0.272], [2.00, 0.292]], 1.92));
  block(p, 'marker', 0.055, 0.016, 0.075, 0.58, 0.268, 2.365);

  // Rear Kammback fascia: smoked bezel + exotic quad-slashed/dual-ring tail cluster + carbon diffuser.
  block(p, 'dark', 1.78, 0.135, 0.035, 0, 0.75, -2.295);
  for (const side of [-1, 1]) {
    for (const x of [0.46, 0.72]) {
      p.tail.push(new THREE.TorusGeometry(0.046, 0.01, 6, 20).translate(side * x, 0.75, -2.318));
    }
    p.tail.push(box(0.46, 0.016, 0.012, 0, 0, 0).rotateZ(side * 0.09).translate(side * 0.59, 0.752, -2.322));
    // Sculpted rear corner aero strakes framing the diffuser.
    p.dark.push(profile([[-2.33, 0.20], [-1.96, 0.22], [-2.08, 0.37], [-2.33, 0.44]], 0.032, side * 0.80, 0.004));
  }
  block(p, 'lens', 1.72, 0.105, 0.01, 0, 0.75, -2.334);

  // Stock wing: sculpted integrated active-style deck lip (never touches p.blade unless wing === 'gt').
  let wingAnchor: [number, number, number] = [0.88, 0.945, -2.30];
  if (wing === 'stock') {
    p.dark.push(profile([[-2.25, 0.865], [-1.98, 0.885], [-2.08, 0.925], [-2.27, 0.905]], 1.70, 0, 0.006));
    p.accent.push(profile([[-2.29, 0.905], [-2.04, 0.912], [-2.08, 0.945], [-2.30, 0.955]], 1.76, 0, 0.006));
    for (const side of [-1, 1]) {
      p.dark.push(profile([[-2.30, 0.885], [-2.04, 0.895], [-2.08, 0.955], [-2.30, 0.962]], 0.032, side * 0.88, 0.004));
    }
  } else {
    wingAnchor = customWing(p, wing, 0.88, wing === 'gt' ? 2.04 : 1.82);
  }

  details(
    p,
    [[1.00, 0.86, 0.22], [0.99, 0.56, 0.20], [1.00, 0.42, 0.02], [1.01, 0.42, -0.76], [1.04, 0.72, -0.94]],
    [[0.52, 0.88, 0.34], [0.54, 0.82, 0.92], [0.50, 0.73, 1.56], [0.39, 0.62, 1.98]],
    [[0.64, 0.91, -1.96], [0.64, 0.895, -2.08], [0.32, 0.89, -2.14], [0, 0.895, -2.14]],
    [0.99, 0.78, -0.58],
    0.54,
    0.61,
    { x: -0.46, y: 0.37, z: 2.368 },
  );
  diffuser(p, 1.84, 0.32, -2.18);
  exhausts(p, anchors, [
    { name: 'R', x: -0.64, y: 0.39, radius: 0.056 },
    { name: 'R_inner', x: -0.48, y: 0.39, radius: 0.056 },
    { name: 'L_inner', x: 0.48, y: 0.39, radius: 0.056 },
    { name: 'L', x: 0.64, y: 0.39, radius: 0.056 },
  ]);
  rearAnchors(anchors, 0.64, 0.75, -2.345, ...wingAnchor);
}

/** Futuristic electric hyper-GT: cab-forward teardrop canopy, sealed aero nose, continuous LED blades. */
export function veluneGt(p: Parts, anchors: Anchor[], wing: WingStyle, style?: ModelStyle) {
  p.paint.push(shell([
    [-2.26, 0.92, 0.89, 0.88], [-1.96, 1.04, 0.97, 0.92], [-1.45, 1.10, 1.02, 0.94],
    [-0.72, 1.02, 0.90, 0.87], [0.18, 0.98, 0.84, 0.82], [0.95, 1.00, 0.86, 0.75],
    [1.45, 1.04, 0.91, 0.62], [1.96, 0.91, 0.63, 0.51], [2.30, 0.76, 0.42, 0.40],
  ], style));
  const cabin: Cabin[] = [
    [-1.46, 0.54, 0.91, 0.95],
    [-0.90, 0.66, 0.89, 1.13],
    [-0.24, 0.72, 0.86, 1.24],
    [0.40, 0.71, 0.83, 1.25],
    [0.92, 0.64, 0.78, 1.11],
    [1.38, 0.48, 0.70, 0.74],
  ];
  // Short roof spine lets the full-length teardrop canopy stay visually glass-dominant.
  canopy(p, cabin, cabin.slice(2, 4), 2);
  fittings(p, 0.88, 0.88, 1.04, 1.105, false, style);

  for (const side of [-1, 1]) {
    // Swept rear aero buttresses framing the glass tail with glowing EV flow channels.
    p.paint.push(planarUv(profile([[-2.08, 0.91], [-0.74, 0.91], [-0.62, 1.10], [-1.06, 1.11], [-2.06, 0.965]], 0.125, side * 0.58, 0.008)));
    p.dark.push(profile([[-1.96, 0.93], [-0.94, 0.94], [-0.98, 0.99], [-1.92, 0.96]], 0.22, side * 0.36, 0.004));
    p.strip.push(rail([[side * 0.58, 1.11, -0.82], [side * 0.58, 1.03, -1.52], [side * 0.58, 0.965, -2.02]], 0.008));

    // Smooth sealed side aero channels with glowing cyan/magenta accent blade.
    p.dark.push(profile([[-0.92, 0.42], [-0.34, 0.46], [-0.26, 0.78], [-0.90, 0.80]], 0.052, side * 1.025, 0.004));
    block(p, 'strip', 0.014, 0.012, 0.54, side * 1.055, 0.62, -0.60);
    // Front lower sealed aero channel blade (no radiator grille).
    p.dark.push(profile([[1.96, 0.30], [2.29, 0.285], [2.29, 0.365], [1.98, 0.39]], 0.34, side * 0.60, 0.004));
    block(p, 'strip', 0.28, 0.012, 0.018, side * 0.60, 0.335, 2.302);
    block(p, 'dark', 0.02, 0.072, 0.26, side * 0.95, 0.278, 2.18);
  }

  // Smooth sealed aero nose + continuous razor-thin full-width LED blade across the front.
  block(p, 'dark', 1.56, 0.068, 0.032, 0, 0.465, 2.298);
  block(p, 'head', 1.48, 0.02, 0.018, 0, 0.468, 2.316);
  for (const side of [-1, 1]) {
    p.head.push(rail([[side * 0.72, 0.468, 2.306], [side * 0.81, 0.545, 2.16], [side * 0.84, 0.632, 1.98]], 0.011));
  }
  block(p, 'lens', 1.54, 0.058, 0.01, 0, 0.468, 2.326);
  // Sealed lower splitter slot with glowing horizontal aero accent blades.
  block(p, 'dark', 1.18, 0.088, 0.028, 0, 0.335, 2.295);
  block(p, 'strip', 0.92, 0.012, 0.014, 0, 0.335, 2.314);
  p.dark.push(profile([[1.98, 0.244], [2.345, 0.228], [2.335, 0.258], [2.00, 0.278]], 1.94));
  block(p, 'strip', 1.24, 0.01, 0.014, 0, 0.246, 2.348);

  // Rear: continuous razor-thin full-width LED blade + clean deep venturi diffuser.
  block(p, 'dark', 1.80, 0.086, 0.035, 0, 0.78, -2.295);
  block(p, 'tail', 1.72, 0.022, 0.016, 0, 0.78, -2.318);
  block(p, 'lens', 1.76, 0.068, 0.01, 0, 0.78, -2.334);
  for (const side of [-1, 1]) {
    p.dark.push(profile([[-2.34, 0.195], [-1.96, 0.218], [-2.10, 0.35], [-2.34, 0.43]], 0.034, side * 0.72, 0.004));
    p.dark.push(profile([[-2.34, 0.195], [-1.98, 0.218], [-2.10, 0.33], [-2.34, 0.39]], 0.028, side * 0.48, 0.004));
    p.strip.push(new THREE.TorusGeometry(0.082, 0.008, 6, 24).translate(side * 0.26, 0.37, -2.352));
  }
  block(p, 'strip', 0.40, 0.01, 0.014, 0, 0.295, -2.342);

  // Stock wing: low floating split active aero blade (never touches p.blade unless wing === 'gt').
  let wingAnchor: [number, number, number] = [0.94, 1.07, -2.24];
  if (wing === 'stock') {
    for (const side of [-1, 1]) {
      p.dark.push(profile([[-2.14, 0.905], [-1.94, 0.905], [-2.00, 1.06], [-2.16, 1.06]], 0.036, side * 0.64, 0.004));
      p.accent.push(profile([[-2.24, 1.04], [-1.92, 1.04], [-1.97, 1.075], [-2.24, 1.07]], 0.80, side * 0.54, 0.005));
      p.dark.push(profile([[-2.26, 1.015], [-1.92, 1.015], [-1.97, 1.095], [-2.25, 1.09]], 0.028, side * 0.94, 0.004));
      block(p, 'strip', 0.78, 0.008, 0.012, side * 0.54, 1.06, -2.246);
    }
  } else {
    wingAnchor = customWing(p, wing, 0.90, wing === 'gt' ? 2.04 : 1.84);
  }

  details(
    p,
    [[1.00, 0.78, 0.84], [0.99, 0.51, 0.58], [1.01, 0.41, 0.30], [1.02, 0.41, -0.44], [1.05, 0.79, -0.64]],
    [[0.40, 0.71, 1.38], [0.43, 0.63, 1.68], [0.35, 0.52, 2.00], [0, 0.47, 2.12]],
    [[0.62, 0.94, -1.36], [0.62, 0.93, -1.96], [0.32, 0.93, -2.04], [0, 0.93, -2.04]],
    [1.01, 0.74, -0.38],
    0.54,
    0.59,
    null,
  );
  diffuser(p, 1.88, 0.31, -2.18);
  exhausts(p, anchors, [
    { name: 'L', x: 0.26, y: 0.37, radius: 0.072 },
    { name: 'R', x: -0.26, y: 0.37, radius: 0.072 },
  ]);
  rearAnchors(anchors, 0.72, 0.78, -2.345, ...wingAnchor);
}

/** Le Mans longtail aero prototype: bubble canopy, dorsal shark fin, extended upper longtail deck. */
export function heliosLongtail(p: Parts, anchors: Anchor[], wing: WingStyle, style?: ModelStyle) {
  // Lower shell terminates at z = -2.26 so bumper insert, plate, diffuser, and exhausts stay unburied.
  p.paint.push(shell([
    [-2.26, 0.93, 0.87, 0.86], [-1.96, 1.06, 0.95, 0.90], [-1.45, 1.115, 1.00, 0.91],
    [-0.75, 1.01, 0.87, 0.83], [0.18, 0.97, 0.81, 0.78], [0.98, 1.01, 0.85, 0.69],
    [1.45, 1.05, 0.90, 0.56], [1.96, 0.91, 0.61, 0.45], [2.31, 0.76, 0.39, 0.35],
  ], style));
  const cabin: Cabin[] = [
    [-0.98, 0.44, 0.85, 0.90],
    [-0.50, 0.56, 0.83, 1.09],
    [0.06, 0.61, 0.81, 1.19],
    [0.58, 0.59, 0.79, 1.18],
    [1.02, 0.52, 0.74, 1.02],
    [1.40, 0.40, 0.66, 0.64],
  ];
  canopy(p, cabin, cabin.slice(1, 4), 2);
  fittings(p, 0.90, 0.85, 1.04, 1.12, false, style);

  // Overhead LMP roof intake scoop + central dorsal shark fin running to the tail wing.
  p.paint.push(planarUv(profile([[-0.38, 1.18], [0.46, 1.23], [0.42, 1.32], [-0.24, 1.31]], 0.28)));
  block(p, 'dark', 0.20, 0.065, 0.03, 0, 1.275, 0.465);
  p.paint.push(planarUv(profile([[-2.28, 0.88], [-0.36, 1.14], [-0.36, 1.24], [-1.02, 1.20], [-2.26, 1.18]], 0.036, 0, 0.004)));
  p.strip.push(rail([[0, 1.245, -0.38], [0, 1.205, -1.04], [0, 1.188, -2.24]], 0.008));

  // Extended upper longtail aero deck & tapered rear flanks strictly above y = 0.72..0.80.
  p.paint.push(planarUv(profile([[-2.40, 0.808], [-1.00, 0.84], [-1.00, 0.92], [-2.39, 0.885]], 1.66, 0, 0.008)));
  for (const side of [-1, 1]) {
    p.paint.push(planarUv(profile([[-2.40, 0.78], [-1.96, 0.73], [-1.72, 0.92], [-2.38, 0.915]], 0.22, side * 0.74, 0.008)));
    p.dark.push(profile([[-2.38, 0.795], [-2.02, 0.775], [-2.02, 0.815], [-2.38, 0.822]], 0.34, side * 0.50, 0.004));
    // Front fender pressure-relief louvers seated flush along each raised wheel arch crest.
    const louverYs = [0.856, 0.872, 0.879, 0.863];
    for (let i = 0; i < louverYs.length; i++) {
      const z = 1.24 + i * 0.12;
      p.dark.push(box(0.20, 0.012, 0.048, 0, 0, 0).rotateX(0.1).translate(side * 0.82, louverYs[i], z));
    }
    // Deep LMP sidepod cooling duct + glowing accent edge.
    p.dark.push(profile([[-0.96, 0.41], [-0.30, 0.44], [-0.24, 0.76], [-0.94, 0.79]], 0.06, side * 1.025, 0.004));
    block(p, 'strip', 0.014, 0.012, 0.56, side * 1.058, 0.60, -0.62);
    // Vertical endurance-prototype LED blade headlamps along front fender crests.
    p.dark.push(profile([[1.96, 0.45], [2.25, 0.39], [2.25, 0.54], [1.96, 0.71]], 0.095, side * 0.75, 0.005));
    p.head.push(box(0.024, 0.22, 0.022, 0, 0, 0).rotateX(-1.04).translate(side * 0.75, 0.56, 2.125));
    p.head.push(box(0.02, 0.14, 0.02, 0, 0, 0).rotateX(-1.04).translate(side * 0.785, 0.525, 2.175));
    p.lens.push(profile([[1.97, 0.46], [2.26, 0.40], [2.26, 0.55], [1.97, 0.72]], 0.072, side * 0.75, 0.004));
    // Front splitter endplates & dive planes.
    block(p, 'dark', 0.022, 0.105, 0.34, side * 0.98, 0.285, 2.16);
    // Tall outer multi-strake LMP diffuser tunnels.
    for (const x of [0.40, 0.64, 0.86]) {
      p.dark.push(profile([[-2.35, 0.19], [-1.96, 0.215], [-2.10, 0.35], [-2.35, 0.43]], 0.032, side * x, 0.004));
      block(p, 'accent', 0.03, 0.11, 0.012, side * x, 0.295, -2.358);
    }
  }

  // Ultra-low LMP front splitter + twin nose cooling channels.
  p.dark.push(profile([[1.98, 0.236], [2.365, 0.218], [2.355, 0.248], [2.00, 0.272]], 1.98));
  for (const x of [-0.44, 0.44]) block(p, 'dark', 0.46, 0.085, 0.03, x, 0.315, 2.325);
  block(p, 'marker', 0.055, 0.016, 0.075, 0, 0.244, 2.365);

  // Rear: razor-thin wide tail light strip recessed cleanly under the longtail deck (y = 0.785).
  block(p, 'dark', 1.72, 0.058, 0.035, 0, 0.785, -2.295);
  block(p, 'tail', 1.66, 0.018, 0.014, 0, 0.785, -2.325);
  block(p, 'lens', 1.68, 0.048, 0.01, 0, 0.785, -2.340);

  // Stock wing: wide low-drag Le Mans swan-neck wing integrated with the dorsal fin (never touches p.blade).
  let wingAnchor: [number, number, number] = [1.04, 1.34, -2.28];
  if (wing === 'stock') {
    // Central pylon integrates smoothly into the dorsal shark fin.
    p.dark.push(profile([[-2.28, 0.88], [-1.96, 0.88], [-2.02, 1.35], [-2.26, 1.35]], 0.048, 0, 0.004));
    for (const side of [-1, 1]) {
      p.dark.push(profile([[-2.18, 0.88], [-1.94, 0.88], [-2.02, 1.36], [-2.18, 1.36]], 0.034, side * 0.68, 0.004));
      p.dark.push(profile([[-2.32, 1.18], [-1.86, 1.18], [-1.92, 1.44], [-2.28, 1.42]], 0.036, side * 1.04, 0.005));
    }
    p.accent.push(profile([[-2.30, 1.29], [-1.88, 1.29], [-1.94, 1.36], [-2.28, 1.335]], 2.08));
  } else {
    wingAnchor = customWing(p, wing, 0.89, wing === 'gt' ? 2.12 : 1.94);
  }

  details(
    p,
    [[0.99, 0.77, 0.86], [0.98, 0.49, 0.56], [1.00, 0.39, 0.28], [1.02, 0.39, -0.46], [1.05, 0.76, -0.68]],
    [[0.39, 0.66, 1.36], [0.41, 0.58, 1.68], [0.34, 0.48, 1.98], [0, 0.42, 2.10]],
    [[0.62, 0.90, -1.04], [0.62, 0.89, -1.94], [0.32, 0.89, -2.02], [0, 0.89, -2.02]],
    [1.00, 0.72, -0.40],
    0.525,
    0.57,
    null,
  );
  diffuser(p, 1.90, 0.30, -2.18);
  // Twin high-mounted center exhausts cleanly above rear plate (plate top 0.60) and below tail strip (0.77).
  exhausts(p, anchors, [
    { name: 'L', x: 0.15, y: 0.685, radius: 0.052 },
    { name: 'R', x: -0.15, y: 0.685, radius: 0.052 },
  ]);
  rearAnchors(anchors, 0.72, 0.785, -2.35, ...wingAnchor);
}
