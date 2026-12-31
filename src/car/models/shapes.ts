import * as THREE from 'three';
import type { BodyKitStyle, WingStyle } from '../customization';
import type { CarModelId } from './modelMeta';
import { applyBodyKit } from './bodyKits';
import { mapPanels, plateCode } from './crewDecals';
import { kanjoHatch, rallySedan, solsticeGt } from './extraShapes';
import { baysideFastback, kitsuneFastback, soraSpyder } from './streetShapes';
import { heliosLongtail, siroccoGt, veluneGt } from './superShapes';
import { koruSpecV, kuroganeTourer, roninCoupe } from './tunerShapes';
import { box, profile, merge, newParts, type ModelGeometry, type ModelStyle, type Parts, type Anchor } from './kit';
import {
  shell, rail, canopy, neutralUv, planarUv, block, fittings,
  exhausts, details, intercooler, roundLamp, rearAnchors, diffuser, hinges, customWing, type Cabin,
} from './shapeHelpers';

export type ShapeBuilder = (p: Parts, anchors: Anchor[], wing: WingStyle, style?: ModelStyle, bodyKit?: BodyKitStyle) => void;
export const SHAPES: Record<CarModelId, ShapeBuilder> = {
  'arcade-coupe': coupe,
  'bay-muscle': muscle,
  'vector-wedge': wedge,
  'kanjo-hatch': kanjoHatch,
  'rally-sedan': rallySedan,
  'solstice-gt': solsticeGt,
  'kitsune-fastback': kitsuneFastback,
  'sora-spyder': soraSpyder,
  'bayside-gt': baysideFastback,
  'ronin-coupe': roninCoupe,
  'kurogane-wagon': kuroganeTourer,
  'koru-gt': koruSpecV,
  'sirocco-gt': siroccoGt,
  'velune-gt': veluneGt,
  'helios-lt': heliosLongtail,
};

function coupe(p: Parts, anchors: Anchor[], wing: WingStyle, style?: ModelStyle) {
  // Coke-bottle JDM street coupe: pinched waist (0.97), wide rear haunches (1.06), planted wide nose (0.76).
  p.paint.push(shell([
    [-2.26, 0.88, 0.80, 0.81], [-2.02, 0.99, 0.90, 0.87], [-1.45, 1.096, 1.035, 0.92],
    [-0.65, 0.97, 0.88, 0.86], [0.25, 0.97, 0.86, 0.85], [1.45, 1.03, 0.92, 0.72],
    [1.96, 0.92, 0.68, 0.60], [2.28, 0.76, 0.49, 0.47],
  ], style));
  const cabin: Cabin[] = [
    [-1.96, 0.61, 0.88, 0.90], [-1.45, 0.70, 0.92, 1.08],
    [-0.99, 0.76, 0.90, 1.25], [-0.35, 0.72, 0.88, 1.33],
    [0.12, 0.68, 0.87, 1.28], [0.85, 0.59, 0.81, 0.84],
  ];
  canopy(p, cabin, cabin.slice(2, 5), 2);
  fittings(p, 0.44, 0.92, 1.03, 1.065, false, style);

  // Sloped hood extractor louvers following the hood contour cleanly without slicing into paint.
  for (const side of [-1, 1]) {
    p.dark.push(profile([[1.12, 0.785], [1.38, 0.758], [1.38, 0.774], [1.12, 0.80]], 0.22, side * 0.34, 0.003));
  }

  // Follow the upper lens edge with a swept running light.
  const lampPts: [number, number][] = [[1.96, 0.63], [2.22, 0.525], [2.23, 0.562], [1.97, 0.67]];
  const lensPts: [number, number][] = lampPts.map(([z, y]) => [z + 0.008, y + 0.011]);
  for (const side of [-1, 1]) {
    p.dark.push(profile(lampPts, 0.30, side * 0.57, 0.006));
    p.lens.push(profile(lensPts, 0.27, side * 0.57, 0.004));
    p.head.push(rail([[side*.436,.59,2.201],[side*.668,.59,2.201],[side*.697,.625,2.116],[side*.697,.676,1.996]],.013));
    block(p,'head',.128,.021,.033,side*.554,.634,2.096);
  }

  // Front bumper intake + FMIC + clean carbon lip + tow hook, each strictly stepped ahead of z = 2.28.
  block(p, 'dark', 1.22, 0.175, 0.03, 0, 0.375, 2.295);
  intercooler(p, 0.90, 0.12, 0.375, 2.318);
  p.dark.push(profile([[1.96, 0.27], [2.31, 0.258], [2.30, 0.286], [1.98, 0.302]], 1.88));
  for (const side of [-1, 1]) {
    block(p, 'dark', 0.022, 0.078, 0.24, side * 0.94, 0.298, 2.18);
    block(p, 'dark', 0.10, 0.016, 0.13, side * 0.88, 0.365, 2.16);
  }
  block(p, 'marker', 0.055, 0.016, 0.075, 0.56, 0.285, 2.33);

  // Rear: wide smoked LED lightbar, twin red blade signatures, swept ducktail, multi-fin diffuser.
  block(p, 'dark', 1.74, 0.12, 0.035, 0, 0.72, -2.295);
  block(p,'tail',1.66,.031,.014,0,.748,-2.318);
  for(const s of [-1,1]){
    block(p,'tail',.32,.016,.014,s*.66,.698,-2.318);
    block(p,'tail',.022,.049,.014,s*.82,.722,-2.318);
    p.dark.push(profile([[-2.23,.77],[-1.78,.91],[-1.93,.963],[-2.25,.83]],.082,s*.826,.006));
  }
  block(p, 'lens', 1.70, 0.09, 0.01, 0, 0.722, -2.332);
  let wingAnchor: [number, number, number] = [0.89, 0.995, -2.30];
  if (wing==='stock') {
    p.dark.push(profile([[-2.24,.816],[-1.99,.859],[-2.12,.914],[-2.27,.892]],1.68,0,.009));
    p.accent.push(profile([[-2.29,.888],[-2.09,.898],[-2.12,.928],[-2.29,.945]],1.79,0,.006));
    wingAnchor=[.895,.945,-2.29];
  } else if (wing === 'ducktail') {
    p.accent.push(profile([[-2.25, 0.835], [-1.96, 0.875], [-2.12, 0.975], [-2.30, 0.995]], 1.78));
  } else {
    wingAnchor = customWing(p, wing, 0.84, wing === 'gt' ? 1.98 : 1.78);
  }

  details(
    p,
    [[1.00, 0.86, 0.43], [0.985, 0.57, 0.39], [1.00, 0.43, 0.20], [1.01, 0.43, -0.66], [1.035, 0.70, -0.85]],
    [[0.49, 0.885, 0.70], [0.51, 0.83, 1.15], [0.47, 0.74, 1.60], [0.37, 0.63, 1.94]],
    [[0.62, 0.92, -1.92], [0.62, 0.895, -2.04], [0.30, 0.89, -2.10], [0, 0.895, -2.10]],
    [0.985, 0.80, -0.55],
    0.52,
    0.61,
    { x: -0.46, y: 0.375, z: 2.335 },
  );
  diffuser(p, 1.72);
  exhausts(p, anchors, [{ name: 'L', x: 0.55, y: 0.41, radius: 0.075 }, { name: 'R', x: -0.55, y: 0.41, radius: 0.075 }]);
  rearAnchors(anchors, 0.76, 0.74, -2.34, ...wingAnchor);
}

function muscle(p: Parts, anchors: Anchor[], wing: WingStyle, style?: ModelStyle) {
  // Widebody street muscle: muscular squared haunches, raised shoulders, long hood.
  p.paint.push(shell([
    [-2.26, 0.98, 1.00, 1.02], [-1.96, 1.09, 1.03, 0.99], [-1.45, 1.133, 1.145, 1.03],
    [-0.85, 1.06, 1.00, 0.97], [-0.25, 1.02, 0.97, 0.98], [0.65, 1.00, 0.96, 0.98],
    [1.45, 1.05, 0.97, 0.97], [1.96, 0.98, 0.90, 0.93], [2.26, 0.90, 0.79, 0.83],
  ], style));
  const cabin: Cabin[] = [
    [-1.82, 0.72, 1.00, 1.02], [-1.52, 0.81, 1.02, 1.44],
    [-1.13, 0.79, 1.00, 1.54], [-0.70, 0.77, 1.00, 1.52], [-0.36, 0.74, 0.99, 1.01],
  ];
  canopy(p, cabin, cabin.slice(1, 4), 1, 'chrome');
  fittings(p, -0.30, 1.06, 1.055, 1.125, false, style);

  // Body-colour hood power bulge with rear cowl intake & twin racing stripes.
  p.paint.push(planarUv(profile([[0.12, 1.00], [1.45, 0.99], [1.32, 1.09], [0.22, 1.11]], 0.72)));
  block(p, 'dark', 0.62, 0.075, 0.04, 0, 1.065, 0.205);
  for (const x of [-0.30, 0.30]) block(p, 'accent', 0.11, 0.012, 1.68, x, 1.032, 0.92);

  for(const s of [-1,1]){
    p.dark.push(profile([[.44,.982],[1.43,.969],[1.36,1.038],[.53,1.084]],.237,s*.532,.004));
    for(let i=0;i<5;i++) block(p,'chrome',.196,.016,.036,s*.532,1.081-i*.009,.58+i*.164);
    for(let i=0;i<3;i++) block(p,'dark',.31,.025,.04,s*.71,.635+i*.03,-2.274);
  }
  // Recessed full-width front grille + brushed surround + quad halo round headlamps stepped cleanly ahead of z = 2.26.
  block(p, 'dark', 1.78, 0.255, 0.03, 0, 0.72, 2.275);
  block(p, 'chrome', 1.82, 0.27, 0.014, 0, 0.72, 2.292);
  block(p, 'dark', 1.74, 0.23, 0.016, 0, 0.72, 2.298);
  for (let y = 0.64; y < 0.82; y += 0.042) block(p, 'chrome', 0.86, 0.008, 0.014, 0, y, 2.312);
  for (const side of [-1, 1]) {
    for (const x of [0.58, 0.81]) roundLamp(p, side * x, 0.725, 2.302);
  }

  // Lower intercooler grille + thin carbon chin spoiler with chrome support struts.
  block(p, 'dark', 1.38, 0.145, 0.03, 0, 0.42, 2.28);
  intercooler(p, 1.04, 0.105, 0.42, 2.30);
  p.dark.push(profile([[1.96, 0.29], [2.32, 0.278], [2.31, 0.306], [1.98, 0.32]], 1.92));
  for (const side of [-1, 1]) {
    p.chrome.push(rail([[side * 0.48, 0.306, 2.305], [side * 0.48, 0.44, 2.27]], 0.008));
  }
  block(p, 'chrome', 1.98, 0.08, 0.16, 0, 0.48, -2.22);

  // Recessed quad tail lamps with satin chrome surround + sculpted street wing.
  for (const side of [-1, 1]) {
    block(p, 'dark', 0.64, 0.22, 0.035, side * 0.60, 0.83, -2.285);
    block(p, 'chrome', 0.62, 0.20, 0.014, side * 0.60, 0.83, -2.308);
    for (const x of [0.45, 0.75]) {
      block(p,'dark',.253,.152,.005,side*x,.83,-2.319);
      for(const offset of [-.065,0,.065])
        p.tail.push(box(.041,.124,.009,0,0,0).rotateZ(-side*.22).translate(side*(x+offset),.83,-2.326));
      block(p, 'lens', 0.255, 0.14, 0.008, side * x, 0.83, -2.334);
    }
  }
  let wingAnchor: [number, number, number] = [1.01, 1.23, -2.26];
  if (wing === 'stock') {
    for (const side of [-1, 1]) block(p, 'dark', 0.065, 0.12, 0.18, side * 0.72, 1.12, -2.02);
    p.accent.push(profile([[-2.25,1.135],[-1.9,1.115],[-1.92,1.18],[-2.26,1.223]],2.02,0,.008));
    for(const s of [-1,1]) p.dark.push(profile([[-2.27,1.085],[-1.91,1.094],[-1.98,1.204],[-2.28,1.25]],.04,s*1.013,.004));
  } else {
    wingAnchor = customWing(p, wing, 1.03, wing === 'gt' ? 2.08 : 1.94);
  }
  diffuser(p, 1.84, 0.35, -2.18);

  details(
    p,
    [[1.02, 0.94, -0.28], [1.00, 0.58, -0.27], [1.03, 0.44, -0.48], [1.05, 0.44, -0.92], [1.08, 0.82, -1.02]],
    [[0.62, 1.02, -0.12], [0.62, 1.02, 0.80], [0.61, 1.01, 1.62], [0.50, 0.955, 1.96]],
    [[0.72, 1.04, -1.85], [0.72, 1.065, -2.12], [0.30, 1.07, -2.16], [0, 1.075, -2.16]],
    [1.04, 0.90, -0.82],
    0.58,
    0.72,
    { x: 0, y: 0.42, z: 2.32 },
  );
  const tips = [-0.86, -0.67, 0.67, 0.86].map((x, i) => ({ name: ['R', 'R_inner', 'L_inner', 'L'][i], x, y: 0.34, radius: 0.065 }));
  exhausts(p, anchors, tips);
  rearAnchors(anchors, 0.60, 0.83, -2.345, ...wingAnchor);
}

function wedge(p: Parts, anchors: Anchor[], wing: WingStyle, style?: ModelStyle) {
  // Mid-engine JGTC / street cyber wedge: ultra-low nose, wide rear track, dramatic flanks.
  p.paint.push(shell([
    [-2.26, 0.90, 0.90, 0.91], [-1.95, 1.05, 1.00, 0.94], [-1.45, 1.09, 1.01, 0.94],
    [-0.75, 1.07, 0.96, 0.87], [0.05, 0.98, 0.83, 0.83], [1.45, 1.04, 0.90, 0.61],
    [1.92, 0.88, 0.60, 0.49], [2.28, 0.74, 0.38, 0.37],
  ], style));
  const cabin: Cabin[] = [
    [-1.02, 0.61, 0.89, 0.94], [-0.54, 0.69, 0.87, 1.11],
    [-0.08, 0.74, 0.86, 1.21], [0.42, 0.72, 0.82, 1.245],
    [0.79, 0.64, 0.76, 1.18], [1.13, 0.55, 0.70, 0.95], [1.40, 0.40, 0.66, 0.69],
  ];
  canopy(p, cabin, cabin.slice(1, 5), 2);
  fittings(p, 0.96, 0.90, 1.045, 1.095, false, style);

  const slitLamp: [number, number][] = [[1.98, 0.50], [2.22, 0.405], [2.23, 0.435], [1.99, 0.53]];
  const slitLens: [number, number][] = slitLamp.map(([z, y]) => [z + 0.008, y + 0.011]);
  for (const side of [-1, 1]) {
    // Deep side intake ducts + horizontal aero vane + side neon accent.
    p.dark.push(profile([[-0.94, 0.44], [-0.40, 0.47], [-0.30, 0.80], [-0.92, 0.83]], 0.055, side * 1.02));
    p.paint.push(neutralUv(box(0.06, 0.025, 0.48, side * 1.03, 0.64, -0.68)));
    block(p, 'strip', 0.014, 0.012, 0.46, side * 1.052, 0.64, -0.68);

    // Parallel sloped nose headlamp pockets + sharp slit LEDs + flush lens cover.
    p.dark.push(profile(slitLamp, 0.36, side * 0.54, 0.005));
    p.lens.push(profile(slitLens, 0.33, side * 0.54, 0.004));
    p.head.push(rail([[side*.39,.462,2.207],[side*.603,.472,2.18],[side*.684,.536,2.02]],.012));

    // Buttresses form a pair of open channels along the engine cover.
    p.paint.push(planarUv(profile([[-2.12,.935],[-.61,.92],[-.45,1.095],[-.98,1.126],[-2.12,.99]],.118,side*.62,.008)));
    p.dark.push(profile([[-2.02,.95],[-1.01,.97],[-1.04,1.014],[-1.96,.982]],.23,side*.41,.005));
    // Twin-blade rear LED taillights.
    block(p, 'dark', 0.66, 0.14, 0.035, side * 0.61, 0.82, -2.295);
    p.tail.push(box(.62,.022,.014,0,0,0).rotateZ(side*.135).translate(side*.61,.82,-2.318));
    p.tail.push(box(.22,.019,.014,0,0,0).rotateZ(-side*.31).translate(side*.802,.821,-2.318));
    block(p, 'lens', 0.62, 0.11, 0.01, side * 0.61, 0.82, -2.332);

    // Front splitter dive planes.
    block(p, 'dark', 0.02, 0.072, 0.28, side * 0.96, 0.278, 2.18);
  }

  let wingAnchor: [number, number, number] = [1.04, 1.44, -2.20];
  if (wing === 'stock' || wing === 'gt') {
    hinges(p,.66,.945,1.405);
    for (const side of [-1, 1]) {
      p.dark.push(profile([[-2.10, 0.94], [-1.85, 0.94], [-1.96, 1.46], [-2.12, 1.46]], 0.04, side * 0.66, 0.004));
      p.dark.push(profile([[-2.24, 1.32], [-1.80, 1.32], [-1.86, 1.56], [-2.18, 1.53]], 0.036, side * 1.04, 0.005));
    }
    (wing==='gt' ? p.blade : p.accent).push(profile([[-2.22, 1.36], [-1.80, 1.36], [-1.87, 1.45], [-2.20, 1.41]], 2.06));
  } else {
    wingAnchor = customWing(p, wing, 0.93, 1.88);
  }

  // Thin razor front splitter + dual front cooling ducts stepped cleanly proud of z = 2.28.
  p.dark.push(profile([[1.96, 0.24], [2.32, 0.222], [2.31, 0.254], [1.98, 0.276]], 1.92));
  for (const x of [-0.52, 0.52]) block(p, 'dark', 0.38, 0.095, 0.03, x, 0.33, 2.295);
  block(p, 'marker', 0.055, 0.016, 0.075, 0, 0.25, 2.33);
  // Slatted mid-engine rear bay louvres.
  for (let i = 0; i < 6; i++) {
    p.dark.push(box(1.10, 0.024, 0.08, 0, 0, 0).rotateX(0.18).translate(0, 0.985, -1.20 - i * 0.13));
  }

  details(
    p,
    [[1.005, 0.78, 0.90], [0.995, 0.50, 0.57], [1.01, 0.40, 0.30], [1.03, 0.40, -0.45], [1.06, 0.80, -0.65]],
    [[0.39, 0.70, 1.35], [0.42, 0.63, 1.65], [0.34, 0.52, 1.98], [0, 0.47, 2.08]],
    [[0.61, 0.97, -1.14], [0.64, 0.97, -1.90], [0.35, 0.99, -1.96], [0, 0.99, -1.96]],
    [1.02, 0.74, -0.45],
    0.55,
    0.58,
    null,
  );
  diffuser(p, 1.88, 0.32, -2.18);
  exhausts(p, anchors, [{ name: 'centre', x: 0, y: 0.36, radius: 0.125 }]);
  rearAnchors(anchors, 0.62, 0.82, -2.34, ...wingAnchor);
}

export function buildGeometry(
  id: string,
  build: ShapeBuilder,
  style: ModelStyle,
  wing: WingStyle = 'stock',
  bodyKit: BodyKitStyle = 'stock',
): ModelGeometry {
  const p = newParts(), anchors: Anchor[] = [];
  build(p, anchors, wing, style, bodyKit);
  applyBodyKit(p, id, style, bodyKit);
  plateCode(p,id);
  if(wing==='stock' && p.blade.length) p.accent.push(...p.blade.splice(0));
  // A stepped bumper insert wraps the number plate without covering the pipes.
  block(p,'dark',1.74,.124,.055,0,.543,-2.277);
  p.dark.at(-1)!.userData.panel='bumper';
  // Recessed service socket and brushed surround on the rear bumper.
  p.chrome.push(new THREE.RingGeometry(.032,.041,12).rotateY(Math.PI).translate(-.821,.543,-2.306));
  p.dark.push(new THREE.CircleGeometry(.032,12).rotateY(Math.PI).translate(-.821,.543,-2.305));
  const quarter=mapPanels(p,id);
  // Bake stance into static surfaces and their effect points. Car.ts can keep animating body at y=0.
  const rake = (style.ride.front - style.ride.rear) / 2.9;
  const offset = (style.ride.front + style.ride.rear) / 2;
  const stance = new THREE.Matrix4().set(1, 0, 0, 0, 0, 1, rake, offset, 0, 0, 1, 0, 0, 0, 0, 1);
  for (const gs of Object.values(p)) for (const g of gs) g.applyMatrix4(stance);
  for (const a of anchors) a.y += offset + a.z * rake;
  const parts = Object.fromEntries(Object.entries(p).filter(([, gs]) => gs.length).map(([key, gs]) => [key, merge(gs)])) as ModelGeometry['parts'];
  return { parts, anchors, quarter };
}
