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
  shell,
  type Cabin,
} from './shapes';
import { box, profile, type Anchor, type ModelStyle, type Parts } from './kit';

interface TunerKitSpec {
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

type DecalPanelRow = readonly [number, number, number, number, number, number, number];

function afterburnerTail(p: Parts, x: number, y: number, z: number, radius = 0.088) {
  p.dark.push(new THREE.CylinderGeometry(radius, radius, 0.036, 24).rotateX(Math.PI / 2).translate(x, y, z));
  p.chrome.push(new THREE.TorusGeometry(radius * 0.9, 0.008, 8, 24).translate(x, y, z - 0.018));
  p.tail.push(new THREE.TorusGeometry(radius * 0.72, 0.016, 8, 24).translate(x, y, z - 0.024));
  p.tail.push(new THREE.CircleGeometry(radius * 0.36, 18).rotateY(Math.PI).translate(x, y, z - 0.022));
  p.lens.push(new THREE.SphereGeometry(radius * 0.86, 20, 10).scale(1, 1, 0.22).translate(x, y, z - 0.03));
}

/** Wide-hipped rotary time-attack coupe: pinched waist, double-bubble roof, triple oval tails, center twin pipes. */
export function roninCoupe(p: Parts, anchors: Anchor[], wing: WingStyle, style?: ModelStyle) {
  p.paint.push(shell([
    [-2.26, 0.89, 0.82, 0.83], [-2.00, 1.00, 0.91, 0.87], [-1.45, 1.07, 0.99, 0.90],
    [-0.60, 0.96, 0.87, 0.85], [0.25, 0.96, 0.85, 0.83], [1.45, 1.03, 0.90, 0.71],
    [1.96, 0.91, 0.67, 0.59], [2.28, 0.76, 0.48, 0.46],
  ], style));
  const cabin: Cabin[] = [
    [-2.02, 0.59, 0.86, 0.89], [-1.52, 0.69, 0.90, 1.06],
    [-1.02, 0.74, 0.88, 1.24], [-0.36, 0.70, 0.86, 1.31],
    [0.18, 0.66, 0.85, 1.26], [0.88, 0.57, 0.79, 0.83],
  ];
  canopy(p, cabin, cabin.slice(2, 5), 2);
  // Subtle double-bubble roof domes flanking the centerline.
  for (const side of [-1, 1]) {
    p.paint.push(planarUv(profile([
      [-0.92, 1.275], [-0.58, 1.365], [-0.26, 1.372], [0.06, 1.328], [0.08, 1.28], [-0.92, 1.25],
    ], 0.24, side * 0.23, 0.012)));
  }
  fittings(p, 0.46, 0.90, 1.03, 1.075, false, style);

  // Recessed side fender extractor vents behind front arches + hood heat vent.
  for (const side of [-1, 1]) {
    p.dark.push(profile([
      [0.72, 0.45], [0.99, 0.48], [1.01, 0.74], [0.76, 0.73],
    ], 0.055, side * 0.998, 0.004));
    p.paint.push(neutralUv(box(0.04, 0.02, 0.24, side * 1.018, 0.60, 0.86)));
    p.dark.push(profile([[1.12, 0.77], [1.40, 0.74], [1.40, 0.758], [1.12, 0.788]], 0.20, side * 0.34, 0.003));
  }

  // Slim jewel-projector front lamps + wide smiling lower intercooler mouth.
  const lampPts: [number, number][] = [[1.96, 0.615], [2.22, 0.515], [2.23, 0.555], [1.97, 0.655]];
  const lensPts: [number, number][] = lampPts.map(([z, y]) => [z + 0.008, y + 0.011]);
  for (const side of [-1, 1]) {
    p.dark.push(profile(lampPts, 0.32, side * 0.56, 0.005));
    p.lens.push(profile(lensPts, 0.29, side * 0.56, 0.004));
    for (const dx of [-0.08, 0.06]) {
      p.head.push(new THREE.CylinderGeometry(0.024, 0.024, 0.026, 12).rotateX(Math.PI / 2).translate(side * (0.56 + dx), 0.585, 2.185));
    }
    p.head.push(rail([[side * 0.42, 0.57, 2.21], [side * 0.68, 0.58, 2.19], [side * 0.71, 0.65, 2.00]], 0.01));
    block(p, 'dark', 0.022, 0.08, 0.25, side * 0.94, 0.296, 2.18);
    block(p, 'dark', 0.11, 0.016, 0.14, side * 0.87, 0.365, 2.16);
  }
  block(p, 'dark', 1.38, 0.18, 0.032, 0, 0.375, 2.295);
  intercooler(p, 1.06, 0.125, 0.375, 2.318);
  p.dark.push(profile([[1.96, 0.268], [2.32, 0.256], [2.31, 0.286], [1.98, 0.30]], 1.90));
  block(p, 'marker', 0.055, 0.016, 0.075, 0.58, 0.285, 2.33);

  // Full-width smoked blackout tail panel with triple oval glow pods per side.
  block(p, 'dark', 1.74, 0.14, 0.036, 0, 0.72, -2.295);
  for (const side of [-1, 1]) {
    for (const x of [0.41, 0.59, 0.77]) {
      p.tail.push(new THREE.TorusGeometry(0.044, 0.012, 8, 20).scale(1.38, 0.82, 1).translate(side * x, 0.72, -2.318));
      p.tail.push(new THREE.CircleGeometry(0.026, 16).scale(1.25, 0.72, 1).rotateY(Math.PI).translate(side * x, 0.72, -2.316));
    }
  }
  block(p, 'lens', 1.72, 0.108, 0.01, 0, 0.72, -2.332);

  // Swept curved time-attack rear wing spanning deck.
  let wingAnchor: [number, number, number] = [0.92, 1.04, -2.28];
  if (wing === 'stock') {
    for (const side of [-1, 1]) {
      p.dark.push(profile([[-2.16, 0.83], [-1.92, 0.84], [-2.00, 1.06], [-2.18, 1.05]], 0.042, side * 0.62, 0.004));
      p.dark.push(profile([[-2.30, 0.96], [-1.98, 0.96], [-2.02, 1.12], [-2.28, 1.10]], 0.034, side * 0.92, 0.004));
    }
    p.accent.push(profile([[-2.29, 0.99], [-1.98, 1.01], [-2.04, 1.075], [-2.28, 1.05]], 1.84, 0, 0.006));
  } else {
    wingAnchor = customWing(p, wing, 0.84, wing === 'gt' ? 1.98 : 1.78);
  }

  details(
    p,
    [[0.995, 0.84, 0.42], [0.98, 0.56, 0.38], [0.995, 0.43, 0.18], [1.005, 0.43, -0.66], [1.03, 0.69, -0.84]],
    [[0.49, 0.87, 0.72], [0.51, 0.82, 1.16], [0.47, 0.73, 1.60], [0.37, 0.62, 1.94]],
    [[0.62, 0.92, -1.94], [0.62, 0.895, -2.06], [0.30, 0.89, -2.12], [0, 0.895, -2.12]],
    [0.978, 0.78, -0.54],
    0.52,
    0.60,
    { x: -0.48, y: 0.375, z: 2.335 },
  );
  diffuser(p, 1.76, 0.32, -2.18);
  exhausts(p, anchors, [{ name: 'L', x: 0.14, y: 0.38, radius: 0.068 }, { name: 'R', x: -0.14, y: 0.38, radius: 0.068 }]);
  rearAnchors(anchors, 0.66, 0.72, -2.34, ...wingAnchor);
}

/** Widebody twin-turbo sport wagon: long flat roofline to z = -2.02, squared flares, roof rails, quad outboard tips. */
export function kuroganeTourer(p: Parts, anchors: Anchor[], wing: WingStyle, style?: ModelStyle) {
  p.paint.push(shell([
    [-2.26, 0.94, 0.92, 0.92], [-2.02, 1.02, 0.95, 0.93], [-1.45, 1.06, 0.98, 0.94],
    [-0.65, 1.00, 0.93, 0.92], [0.35, 0.99, 0.91, 0.91], [1.45, 1.04, 0.96, 0.82],
    [1.96, 0.96, 0.77, 0.73], [2.26, 0.86, 0.64, 0.62],
  ], style));
  const cabin: Cabin[] = [
    [-2.14, 0.69, 0.93, 0.97], [-2.02, 0.76, 0.95, 1.38],
    [-1.25, 0.77, 0.95, 1.43], [-0.45, 0.76, 0.93, 1.42],
    [0.26, 0.74, 0.91, 1.38], [0.92, 0.64, 0.86, 0.89],
  ];
  canopy(p, cabin, cabin.slice(1, 5), 3);
  // Extra C-pillar trim and twin longitudinal touring roof rails.
  for (const side of [-1, 1]) {
    const [, cw, cb, ch] = cabin[2];
    p.dark.push(rail([[side * (cw + 0.004), cb, -1.25], [side * cw * 0.935, ch - 0.072, -1.25]], 0.02));
    p.chrome.push(rail([
      [side * 0.44, 1.468, -1.94],
      [side * 0.45, 1.515, -1.25],
      [side * 0.44, 1.505, -0.45],
      [side * 0.42, 1.462, 0.16],
    ], 0.014));
    for (const [rz, ry] of [[-1.92, 1.445], [-1.25, 1.49], [-0.45, 1.48], [0.14, 1.44]] as const) {
      block(p, 'dark', 0.036, 0.048, 0.09, side * 0.435, ry, rz);
    }
  }
  fittings(p, 0.36, 0.96, 1.035, 1.055, true, style);

  // Bold boxy front grille with exposed FMIC + sharp rectangular projector headlamps.
  const lampPts: [number, number][] = [[1.98, 0.72], [2.22, 0.65], [2.23, 0.715], [1.99, 0.785]];
  const lensPts: [number, number][] = lampPts.map(([z, y]) => [z + 0.009, y + 0.011]);
  for (const side of [-1, 1]) {
    p.dark.push(profile(lampPts, 0.34, side * 0.64, 0.005));
    p.lens.push(profile(lensPts, 0.31, side * 0.64, 0.004));
    block(p, 'head', 0.11, 0.034, 0.03, side * 0.57, 0.72, 2.20);
    block(p, 'head', 0.08, 0.034, 0.03, side * 0.70, 0.72, 2.19);
    block(p, 'marker', 0.075, 0.046, 0.02, side * 0.83, 0.68, 2.22);
    block(p, 'dark', 0.22, 0.11, 0.026, side * 0.69, 0.39, 2.265);
    block(p, 'dark', 0.022, 0.082, 0.24, side * 0.95, 0.30, 2.18);
  }
  block(p, 'dark', 0.90, 0.145, 0.03, 0, 0.675, 2.275);
  block(p, 'chrome', 0.90, 0.018, 0.014, 0, 0.675, 2.294);
  block(p, 'accent', 0.86, 0.014, 0.012, 0, 0.62, 2.294);
  block(p, 'dark', 1.16, 0.20, 0.03, 0, 0.40, 2.278);
  intercooler(p, 1.04, 0.14, 0.40, 2.30);
  p.dark.push(profile([[1.96, 0.272], [2.31, 0.26], [2.30, 0.29], [1.98, 0.306]], 1.92));

  // Rear: tall vertical-corner L-shaped LED tail clusters flanking wide tailgate.
  for (const side of [-1, 1]) {
    block(p, 'dark', 0.42, 0.26, 0.035, side * 0.68, 0.80, -2.288);
    block(p, 'tail', 0.048, 0.20, 0.014, side * 0.81, 0.81, -2.312);
    block(p, 'tail', 0.28, 0.04, 0.014, side * 0.69, 0.72, -2.312);
    block(p, 'marker', 0.045, 0.06, 0.014, side * 0.81, 0.88, -2.312);
    block(p, 'lens', 0.38, 0.23, 0.01, side * 0.68, 0.80, -2.326);
  }

  // Extended roof-edge touring spoiler anchored at rear roof (y ~ 1.40, z ~ -2.18).
  let wingAnchor: [number, number, number] = [0.76, 1.44, -2.25];
  if (wing === 'stock') {
    p.accent.push(profile([[-2.26, 1.39], [-1.96, 1.375], [-1.98, 1.425], [-2.27, 1.455]], 1.54, 0, 0.008));
    for (const side of [-1, 1]) {
      p.dark.push(profile([[-2.22, 1.32], [-1.98, 1.31], [-1.96, 1.41], [-2.25, 1.44]], 0.046, side * 0.75, 0.004));
    }
  } else if (wing === 'ducktail') {
    for (const side of [-1, 1]) block(p, 'dark', 0.04, 0.14, 0.24, side * 0.72, 1.44, -2.12);
    p.accent.push(profile([[-2.28, 1.41], [-1.96, 1.38], [-2.02, 1.52], [-2.30, 1.54]], 1.54));
    wingAnchor = [0.77, 1.53, -2.29];
  } else {
    wingAnchor = customWing(p, wing, 0.94, wing === 'gt' ? 1.98 : 1.84);
  }

  details(
    p,
    [[1.00, 0.90, 0.34], [0.99, 0.56, 0.32], [1.005, 0.43, 0.14], [1.015, 0.43, -0.82], [1.03, 0.76, -0.96]],
    [[0.52, 0.91, 0.74], [0.53, 0.86, 1.24], [0.50, 0.78, 1.72], [0.42, 0.71, 1.98]],
    [[0.66, 0.94, -1.96], [0.66, 0.92, -2.10], [0.32, 0.92, -2.15], [0, 0.92, -2.15]],
    [1.005, 0.82, -0.60],
    0.54,
    0.66,
    { x: -0.46, y: 0.40, z: 2.315 },
  );
  diffuser(p, 1.82, 0.34, -2.18);
  exhausts(p, anchors, [
    { name: 'R', x: -0.72, y: 0.36, radius: 0.058 },
    { name: 'R_inner', x: -0.56, y: 0.36, radius: 0.058 },
    { name: 'L_inner', x: 0.56, y: 0.36, radius: 0.058 },
    { name: 'L', x: 0.72, y: 0.36, radius: 0.058 },
  ]);
  rearAnchors(anchors, 0.74, 0.80, -2.335, ...wingAnchor);
}

/** Wangan Midnight twin-turbo GT: boxy blistered fenders, twin hood bulge, quad round afterburner tails. */
export function koruSpecV(p: Parts, anchors: Anchor[], wing: WingStyle, style?: ModelStyle) {
  p.paint.push(shell([
    [-2.26, 0.96, 0.96, 0.97], [-1.98, 1.06, 1.00, 0.98], [-1.45, 1.09, 1.03, 0.99],
    [-0.65, 1.00, 0.96, 0.96], [0.35, 0.99, 0.94, 0.95], [1.45, 1.06, 0.98, 0.87],
    [1.96, 0.97, 0.80, 0.76], [2.26, 0.88, 0.67, 0.65],
  ], style));
  const cabin: Cabin[] = [
    [-1.76, 0.68, 0.98, 1.00], [-1.34, 0.77, 1.00, 1.40],
    [-0.55, 0.76, 0.96, 1.44], [0.24, 0.74, 0.95, 1.38],
    [0.88, 0.64, 0.89, 0.92],
  ];
  canopy(p, cabin, cabin.slice(1, 4), 2);
  fittings(p, 0.34, 1.00, 1.055, 1.085, true, style);

  // Sculpted twin NACA/vented hood bulge atop the tall front deck.
  p.paint.push(planarUv(profile([[0.86, 0.915], [1.66, 0.835], [1.60, 0.895], [0.92, 0.975]], 0.74)));
  for (const side of [-1, 1]) {
    p.dark.push(profile([[1.12, 0.946], [1.46, 0.906], [1.46, 0.922], [1.12, 0.962]], 0.14, side * 0.21, 0.003));
  }

  // Sharp rectangular dual-projector headlamps + slim center grille slit with accent badge bar.
  const lampPts: [number, number][] = [[1.98, 0.735], [2.22, 0.665], [2.23, 0.728], [1.99, 0.80]];
  const lensPts: [number, number][] = lampPts.map(([z, y]) => [z + 0.009, y + 0.011]);
  for (const side of [-1, 1]) {
    p.dark.push(profile(lampPts, 0.36, side * 0.63, 0.005));
    p.lens.push(profile(lensPts, 0.33, side * 0.63, 0.004));
    for (const dx of [-0.075, 0.065]) {
      p.head.push(new THREE.CylinderGeometry(0.025, 0.025, 0.028, 12).rotateX(Math.PI / 2).translate(side * (0.63 + dx), 0.73, 2.20));
    }
    block(p, 'marker', 0.07, 0.048, 0.02, side * 0.84, 0.70, 2.225);
    block(p, 'dark', 0.20, 0.125, 0.028, side * 0.74, 0.41, 2.268);
    block(p, 'dark', 0.022, 0.085, 0.24, side * 0.96, 0.30, 2.18);
  }
  block(p, 'dark', 0.86, 0.105, 0.03, 0, 0.70, 2.275);
  block(p, 'accent', 0.28, 0.022, 0.016, 0, 0.70, 2.295);
  // Oversized front bumper opening with prominent silver intercooler core.
  block(p, 'dark', 1.24, 0.21, 0.032, 0, 0.41, 2.278);
  intercooler(p, 1.06, 0.155, 0.41, 2.30);
  p.dark.push(profile([[1.96, 0.27], [2.32, 0.258], [2.31, 0.288], [1.98, 0.304]], 1.94));

  // Iconic quad round afterburner taillights (2 per side).
  for (const side of [-1, 1]) {
    block(p, 'dark', 0.64, 0.21, 0.035, side * 0.59, 0.83, -2.288);
    for (const x of [0.45, 0.73]) {
      afterburnerTail(p, side * x, 0.83, -2.305, 0.088);
    }
  }

  // Signature chunky twin-blade pedestal GT-R style wing.
  let wingAnchor: [number, number, number] = [0.92, 1.32, -2.25];
  if (wing === 'stock') {
    for (const side of [-1, 1]) {
      p.paint.push(neutralUv(profile([[-2.24, 0.96], [-1.92, 0.97], [-1.96, 1.34], [-2.26, 1.34]], 0.055, side * 0.86, 0.005)));
      p.dark.push(profile([[-2.28, 1.20], [-1.94, 1.20], [-1.96, 1.37], [-2.29, 1.37]], 0.038, side * 0.92, 0.004));
    }
    p.accent.push(profile([[-2.26, 1.22], [-1.96, 1.22], [-1.98, 1.275], [-2.27, 1.265]], 1.84, 0, 0.006));
    p.dark.push(profile([[-2.25, 1.30], [-1.98, 1.30], [-2.00, 1.345], [-2.26, 1.34]], 1.82, 0, 0.004));
  } else {
    wingAnchor = customWing(p, wing, 0.97, wing === 'gt' ? 2.06 : 1.90);
  }

  details(
    p,
    [[1.005, 0.92, 0.34], [0.995, 0.58, 0.32], [1.015, 0.44, 0.14], [1.025, 0.44, -0.78], [1.045, 0.78, -0.94]],
    [[0.52, 0.94, 0.72], [0.53, 0.89, 1.24], [0.50, 0.81, 1.72], [0.42, 0.74, 1.98]],
    [[0.68, 0.98, -1.78], [0.68, 0.98, -2.08], [0.32, 0.98, -2.14], [0, 0.98, -2.14]],
    [1.01, 0.86, -0.58],
    0.55,
    0.68,
    { x: -0.48, y: 0.41, z: 2.318 },
  );
  diffuser(p, 1.84, 0.34, -2.18);
  exhausts(p, anchors, [{ name: 'L', x: 0.62, y: 0.36, radius: 0.085 }, { name: 'R', x: -0.62, y: 0.36, radius: 0.085 }]);
  rearAnchors(anchors, 0.59, 0.83, -2.34, ...wingAnchor);
}

export const TUNER_MODEL_STYLES: Record<string, { name: string; style: ModelStyle }> = {
  'ronin-coupe': {
    name: 'Ronin RX',
    style: {
      headSegments: 14, lampSegments: 0,
      front: { radius: 0.36, width: 0.32, track: 1.01 },
      rear: { radius: 0.38, width: 0.37, track: 1.06 },
      ride: { front: -0.036, rear: -0.026 },
      camber: { front: 0.026, rear: 0.044 },
      rim: 'te37', caliper: 0xff6a1a, neon: false, boostHex: 0xff8c24,
    },
  },
  'kurogane-wagon': {
    name: 'Kurogane Tourer',
    style: {
      headSegments: 12, lampSegments: 0,
      front: { radius: 0.38, width: 0.33, track: 1.02 },
      rear: { radius: 0.39, width: 0.36, track: 1.05 },
      ride: { front: -0.018, rear: -0.006 },
      camber: { front: 0.018, rear: 0.03 },
      rim: 'mesh', caliper: 0xd92638, neon: false, boostHex: 0xff3b3b,
    },
  },
  'koru-gt': {
    name: 'Koru Spec-V',
    style: {
      headSegments: 12, lampSegments: 0,
      front: { radius: 0.38, width: 0.33, track: 1.02 },
      rear: { radius: 0.39, width: 0.37, track: 1.06 },
      ride: { front: -0.028, rear: -0.018 },
      camber: { front: 0.022, rear: 0.036 },
      rim: 'mesh', caliper: 0xd99b26, neon: false, boostHex: 0x3b82ff,
    },
  },
};

export const TUNER_KIT_SPECS: Record<string, TunerKitSpec> = {
  'ronin-coupe': {
    frontFlare: 1.03, rearFlare: 1.075, noseZ: 2.28, chinY: 0.256,
    hoodZ0: 1.04, hoodZ1: 1.56, hoodY0: 0.79, hoodY1: 0.71, hoodW: 0.72,
    roofZ: -0.98, roofY: 1.285, diffuserY: 0.29,
  },
  'kurogane-wagon': {
    frontFlare: 1.035, rearFlare: 1.055, noseZ: 2.26, chinY: 0.26,
    hoodZ0: 1.04, hoodZ1: 1.56, hoodY0: 0.88, hoodY1: 0.80, hoodW: 0.74,
    roofZ: -1.96, roofY: 1.41, diffuserY: 0.30, squared: true,
  },
  'koru-gt': {
    frontFlare: 1.055, rearFlare: 1.085, noseZ: 2.26, chinY: 0.258,
    hoodZ0: 1.02, hoodZ1: 1.58, hoodY0: 0.95, hoodY1: 0.88, hoodW: 0.78,
    roofZ: -1.32, roofY: 1.41, diffuserY: 0.30, squared: true,
  },
};

export const TUNER_DECAL_PANELS: Record<string, DecalPanelRow> = {
  'ronin-coupe': [-0.08, 1.54, 0.39, 0.37, -0.42, 0.90, 0.66],
  'kurogane-wagon': [-0.02, 1.62, 0.40, 0.40, -0.86, 1.85, 0.67],
  'koru-gt': [0.02, 1.62, 0.40, 0.41, -0.54, 1.18, 0.70],
};

export const TUNER_PLATE_CODES: Record<string, string> = {
  'ronin-coupe': 'RX',
  'kurogane-wagon': 'GTW',
  'koru-gt': 'SV',
};
