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
  rearAnchors,
  roundLamp,
  shell,
  type Cabin,
} from './shapeHelpers';
import { box, profile, type Anchor, type ModelStyle, type Parts } from './kit';

/** Compact 90s JDM hot-hatch: upright rear glass, roof lip wing, boxy grille, N1 cannon exhaust. */
export function kanjoHatch(p: Parts, anchors: Anchor[], wing: WingStyle, style?: ModelStyle) {
  p.paint.push(shell([
    [-2.26, 0.90, 0.88, 0.87], [-1.96, 0.98, 0.91, 0.88], [-1.45, 1.01, 0.92, 0.89],
    [-0.55, 0.97, 0.88, 0.87], [0.35, 0.96, 0.87, 0.86], [1.45, 1.00, 0.90, 0.77],
    [1.94, 0.92, 0.71, 0.65], [2.22, 0.78, 0.54, 0.52],
  ], style));
  const cabin: Cabin[] = [
    [-2.14, 0.67, 0.90, 0.95],
    [-1.98, 0.76, 0.92, 1.39],
    [-1.20, 0.77, 0.91, 1.455],
    [-0.35, 0.75, 0.90, 1.42],
    [0.24, 0.73, 0.89, 1.38],
    [0.94, 0.63, 0.83, 0.86],
  ];
  canopy(p, cabin, cabin.slice(1, 5), 2);
  fittings(p, 0.42, 0.91, 1.00, 1.01, true, style);

  // Sloped boxy JDM front lamps + amber corner markers cleanly ahead of front fender contour.
  const lampPts: [number, number][] = [[1.96, 0.67], [2.19, 0.565], [2.20, 0.62], [1.97, 0.725]];
  const lensPts: [number, number][] = lampPts.map(([z, y]) => [z + 0.009, y + 0.011]);
  for (const side of [-1, 1]) {
    p.dark.push(profile(lampPts, 0.34, side * 0.56, 0.005));
    p.lens.push(profile(lensPts, 0.31, side * 0.56, 0.004));
    for(let i=0;i<4;i++) block(p,'head',.057,.03,.035,side*(.433+i*.074),.649,2.174);
    block(p, 'marker', 0.075, 0.048, 0.02, side * 0.74, 0.605, 2.195);
    block(p, 'dark', 0.16, 0.095, 0.025, side * 0.66, 0.365, 2.242);
    block(p, 'head', 0.085, 0.055, 0.012, side * 0.66, 0.365, 2.256);
    block(p, 'dark', 0.02, 0.075, 0.22, side * 0.92, 0.295, 2.12);
  }

  // Upper Kanjo mesh grille + lower bumper FMIC + carbon chin lip + tow hook.
  block(p, 'dark', 0.76, 0.085, 0.025, 0, 0.575, 2.238);
  block(p, 'accent', 0.76, 0.014, 0.014, 0, 0.575, 2.254);
  block(p, 'dark', 1.12, 0.16, 0.03, 0, 0.365, 2.245);
  intercooler(p, 0.86, 0.115, 0.365, 2.268);
  p.dark.push(profile([[1.92, 0.27], [2.26, 0.258], [2.25, 0.286], [1.94, 0.302]], 1.84));
  block(p, 'marker', 0.055, 0.016, 0.07, 0.52, 0.282, 2.278);

  // Upright hatch tail cluster + compact rear diffuser + angled single cannon pipe.
  block(p, 'dark', 1.72, 0.15, 0.035, 0, 0.74, -2.285);
  for (const side of [-1, 1]) {
    for(let i=0;i<5;i++) for(let row=0;row<2;row++){
      if(i===0 && row===1) continue;
      block(p,'tail',.061,.042,.014,side*(.38+i*.078),.764-row*.058,-2.308);
    }
    block(p,'dark',.23,.155,.093,side*.759,.447,-2.29);
    block(p,'accent',.177,.028,.018,side*.759,.45,-2.34);
    block(p, 'marker', 0.12, 0.048, 0.014, side * 0.80, 0.76, -2.308);
  }
  block(p, 'lens', 1.66, 0.12, 0.01, 0, 0.74, -2.322);

  let wingAnchor: [number, number, number] = [0.72, 1.43, -2.14];
  if (wing === 'stock') {
    p.accent.push(profile([[-2.24,1.42],[-1.81,1.403],[-1.82,1.46],[-2.24,1.519]],1.57,0,.01));
    for(const s of [-1,1])
      p.dark.push(profile([[-2.18,1.338],[-1.9,1.32],[-1.85,1.44],[-2.22,1.485]],.052,s*.707,.004));
  } else if (wing === 'ducktail') {
    for (const side of [-1, 1]) block(p, 'dark', 0.04, 0.14, 0.24, side * 0.68, 1.47, -2.12);
    p.accent.push(profile([[-2.25, 1.44], [-1.88, 1.40], [-1.96, 1.56], [-2.28, 1.58]], 1.52));
    wingAnchor = [0.75, 1.57, -2.27];
  } else {
    wingAnchor = customWing(p, wing, wing==='gt'?1.13:0.92, 1.88);
  }

  details(
    p,
    [[0.985, 0.86, 0.40], [0.975, 0.57, 0.36], [0.99, 0.43, 0.18], [1.00, 0.43, -0.70], [1.01, 0.72, -0.88]],
    [[0.49, 0.88, 0.76], [0.51, 0.82, 1.22], [0.47, 0.74, 1.65], [0.38, 0.66, 1.94]],
    [[0.66, 0.92, -1.96], [0.66, 0.90, -2.12], [0.30, 0.90, -2.16], [0, 0.90, -2.16]],
    [0.98, 0.80, -0.58],
    0.52,
    0.64,
    { x: -0.44, y: 0.365, z: 2.282 },
  );
  diffuser(p, 1.62, 0.33, -2.18);
  exhausts(p, anchors, [{ name: 'R', x: -0.56, y: 0.36, radius: 0.09 }]);
  rearAnchors(anchors, 0.66, 0.74, -2.33, ...wingAnchor);
}

/** Wide-arched AWD street-rally sedan: tall hood scoop, twin round fog pods, boxed WRC wing. */
export function rallySedan(p: Parts, anchors: Anchor[], wing: WingStyle, style?: ModelStyle) {
  p.paint.push(shell([
    [-2.26, 0.94, 0.94, 0.95], [-1.98, 1.04, 0.97, 0.96], [-1.45, 1.08, 0.99, 0.97],
    [-0.65, 0.99, 0.94, 0.95], [0.35, 0.98, 0.92, 0.94], [1.45, 1.07, 0.97, 0.84],
    [1.96, 0.97, 0.78, 0.75], [2.26, 0.86, 0.64, 0.62],
  ], style));
  const cabin: Cabin[] = [
    [-1.70, 0.68, 0.95, 0.98],
    [-1.34, 0.76, 0.97, 1.395],
    [-0.55, 0.75, 0.95, 1.45],
    [0.28, 0.74, 0.93, 1.385],
    [0.92, 0.64, 0.86, 0.88],
  ];
  canopy(p, cabin, cabin.slice(1, 4), 2);
  fittings(p, 0.36, 0.99, 1.07, 1.08, false, style);

  // Raised central rally hood scoop + forward intake aperture + side hood vents.
  p.paint.push(planarUv(profile([[0.90, 0.88], [1.54, 0.84], [1.52, 0.98], [0.95, 0.95]], 0.62)));
  block(p, 'dark', 0.54, 0.085, 0.03, 0, 0.915, 1.535);
  for (const side of [-1, 1]) {
    p.dark.push(profile([[1.10, 0.875], [1.38, 0.845], [1.38, 0.862], [1.10, 0.892]], 0.18, side * 0.44, 0.003));
  }

  // Sharp horizontal headlamps + upper mesh grille cleanly proud of z = 2.26.
  const lampPts: [number, number][] = [[1.98, 0.75], [2.22, 0.66], [2.23, 0.715], [1.99, 0.80]];
  const lensPts: [number, number][] = lampPts.map(([z, y]) => [z + 0.009, y + 0.011]);
  for (const side of [-1, 1]) {
    p.dark.push(profile(lampPts, 0.34, side * 0.63, 0.005));
    p.lens.push(profile(lensPts, 0.31, side * 0.63, 0.004));
    block(p,'head',.291,.024,.032,side*.623,.745,2.194);
    p.head.push(box(.03,.022,.168,0,0,0).rotateX(.34).translate(side*.755,.775,2.11));
    block(p, 'marker', 0.07, 0.045, 0.02, side * 0.83, 0.695, 2.225);
    roundLamp(p, side * 0.68, 0.43, 2.275);
    block(p, 'dark', 0.022, 0.08, 0.24, side * 0.95, 0.30, 2.18);
  }
  block(p, 'dark', 0.88, 0.125, 0.03, 0, 0.685, 2.275);
  block(p, 'accent', 0.88, 0.016, 0.014, 0, 0.685, 2.295);

  // Oversized rally bumper FMIC + carbon chin lip.
  block(p, 'dark', 1.06, 0.18, 0.03, 0, 0.41, 2.278);
  intercooler(p, 0.94, 0.135, 0.41, 2.30);
  p.dark.push(profile([[1.96, 0.27], [2.32, 0.258], [2.31, 0.288], [1.98, 0.304]], 1.92));

  // Sedan rear tail bars + boxed WRC bi-plane wing + twin titanium exhausts.
  for (const side of [-1, 1]) {
    block(p, 'dark', 0.56, 0.155, 0.035, side * 0.58, 0.81, -2.285);
    block(p,'tail',.48,.028,.014,side*.58,.861,-2.308);
    p.tail.push(box(.16,.032,.014,0,0,0).rotateZ(side*.74).translate(side*.75,.811,-2.308));
    block(p,'tail',.17,.022,.014,side*.609,.755,-2.308);
    for(let j=0;j<3;j++){
      p.dark.push(box(.12,.044,.16,0,0,0).rotateX(.32).translate(side*.47,.945-.012*j,1.02+.17*j));
      p.dark.push(profile([[-1.115,1.40],[-.98,1.40],[-1.095,1.54]],.023,side*(.16+j*.126),.003));
    }
    block(p, 'lens', 0.52, 0.13, 0.01, side * 0.58, 0.81, -2.322);
  }

  let wingAnchor: [number, number, number] = [0.89, 1.36, -2.24];
  if (wing === 'stock') {
    for (const side of [-1, 1]) {
      p.paint.push(neutralUv(profile([[-2.24, 0.95], [-1.92, 0.96], [-1.96, 1.38], [-2.26, 1.38]], 0.045, side * 0.86, 0.004)));
    }
    p.accent.push(profile([[-2.25, 1.32], [-1.95, 1.32], [-1.98, 1.38], [-2.26, 1.36]], 1.76));
    p.dark.push(profile([[-2.22, 1.06], [-1.94, 1.06], [-1.96, 1.11], [-2.23, 1.10]], 1.70));
  } else {
    wingAnchor = customWing(p, wing, 0.96, wing === 'gt' ? 2.04 : 1.88);
  }

  details(
    p,
    [[1.00, 0.91, 0.34], [0.99, 0.57, 0.32], [1.01, 0.43, 0.15], [1.02, 0.43, -0.78], [1.04, 0.76, -0.94]],
    [[0.52, 0.92, 0.72], [0.53, 0.87, 1.24], [0.50, 0.79, 1.72], [0.42, 0.72, 1.98]],
    [[0.68, 0.97, -1.74], [0.68, 0.97, -2.08], [0.32, 0.97, -2.14], [0, 0.97, -2.14]],
    [1.00, 0.84, -0.58],
    0.55,
    0.66,
    { x: -0.46, y: 0.56, z: 2.315 },
  );
  diffuser(p, 1.78, 0.34, -2.18);
  exhausts(p, anchors, [{ name: 'L', x: 0.58, y: 0.37, radius: 0.075 }, { name: 'R', x: -0.58, y: 0.37, radius: 0.075 }]);
  rearAnchors(anchors, 0.64, 0.81, -2.335, ...wingAnchor);
}

/** Track-bred roof-scoop hyper-coupe: overhead air snorkel, flying buttresses, center exhausts. */
export function solsticeGt(p: Parts, anchors: Anchor[], wing: WingStyle, style?: ModelStyle) {
  p.paint.push(shell([
    [-2.26, 0.94, 0.88, 0.87], [-1.96, 1.07, 0.96, 0.91], [-1.45, 1.137, 1.066, 0.94],
    [-0.70, 0.98, 0.87, 0.86], [0.15, 0.96, 0.82, 0.82], [1.45, 1.04, 0.88, 0.62],
    [1.94, 0.90, 0.61, 0.50], [2.28, 0.76, 0.39, 0.38],
  ], style));
  const cabin: Cabin[] = [
    [-0.96, 0.60, 0.89, 0.94],
    [-0.57, 0.66, 0.87, 1.135],
    [0.06, 0.71, 0.85, 1.25],
    [0.55, 0.68, 0.81, 1.24],
    [0.98, 0.61, 0.74, 1.06],
    [1.36, 0.46, 0.66, 0.71],
  ];
  canopy(p, cabin, cabin.slice(1, 4), 2);
  fittings(p, 0.88, 0.88, 1.04, 1.12, false, style);

  // Overhead roof air-scoop snorkel + carbon intake bezel + rear flying buttresses.
  p.paint.push(planarUv(profile([[-0.88, 1.14], [0.22, 1.26], [0.18, 1.38], [-0.40, 1.38]], 0.34)));
  block(p, 'dark', 0.26, 0.08, 0.03, 0, 1.315, 0.225);
  for (const side of [-1, 1]) {
    p.paint.push(planarUv(profile([[-1.94, 0.92], [-0.82, 0.92], [-0.78, 1.12], [-1.82, 0.97]], 0.14, side * 0.56)));
    // Deep rear-quarter intake scoops with neon accent blade.
    p.dark.push(profile([[-0.94, 0.44], [-0.42, 0.46], [-0.34, 0.78], [-0.94, 0.80]], 0.06, side * 1.01));
    block(p, 'strip', 0.014, 0.012, 0.46, side * 1.055, 0.62, -0.70);
    // Nose aero dive planes & vertical front splitter canards.
    block(p, 'dark', 0.022, 0.095, 0.32, side * 0.98, 0.295, 2.16);
  }

  // Swept nose LED headlamps stepped strictly outside the front fender slope.
  const slitLamp: [number, number][] = [[1.96, 0.52], [2.22, 0.415], [2.23, 0.455], [1.97, 0.56]];
  const slitLens: [number, number][] = slitLamp.map(([z, y]) => [z + 0.008, y + 0.011]);
  for (const side of [-1, 1]) {
    p.dark.push(profile(slitLamp, 0.34, side * 0.55, 0.005));
    p.lens.push(profile(slitLens, 0.31, side * 0.55, 0.004));
    for(const x of [.485,.612]) p.head.push(box(.035,.02,.238,0,0,0)
      .rotateX(.384).translate(side*x,.527,2.108));
  }

  // Razor full-width carbon splitter + dual front brake/aero ducts.
  p.dark.push(profile([[1.96, 0.24], [2.33, 0.224], [2.32, 0.256], [1.98, 0.278]], 1.96));
  for (const x of [-0.48, 0.48]) block(p, 'dark', 0.44, 0.10, 0.03, x, 0.335, 2.295);
  block(p, 'marker', 0.055, 0.016, 0.075, 0, 0.252, 2.335);

  // Rear engine deck louvers between flying buttresses + quad afterburner LED tails.
  for (let i = 0; i < 6; i++) {
    p.dark.push(box(0.84, 0.022, 0.075, 0, 0, 0).rotateX(0.16).translate(0, 0.955, -1.04 - i * 0.13));
  }
  block(p, 'dark', 1.78, 0.145, 0.035, 0, 0.78, -2.29);
  for (const side of [-1, 1]) {
    // Lit outer rings and deep venturi strakes frame the paired centre pipes.
    for(const x of [.46,.744]){
      p.tail.push(new THREE.TorusGeometry(.054,.012,6,20).scale(1.79,1,1).translate(side*x,.78,-2.312));
    }
    for(const x of [.34,.55,.78]){
      p.dark.push(profile([[-2.34,.192],[-1.96,.218],[-2.1,.35],[-2.34,.46]],.036,side*x,.004));
      block(p,'accent',.035,.13,.013,side*x,.308,-2.35);
    }
    p.dark.push(profile([[-2.14,.948],[-.61,1.07],[-.6,1.18],[-1.37,1.153]],.039,side*.548,.004));
  }
  block(p, 'lens', 1.72, 0.115, 0.01, 0, 0.78, -2.326);

  let wingAnchor: [number, number, number] = [1.05, 1.42, -2.20];
  if (wing === 'stock' || wing === 'gt') {
    wingAnchor = customWing(p, 'gt', 0.89, 2.10);
  } else {
    wingAnchor = customWing(p, wing, 0.89, 1.92);
  }

  details(
    p,
    [[0.99, 0.78, 0.86], [0.98, 0.50, 0.54], [1.00, 0.40, 0.26], [1.02, 0.40, -0.48], [1.05, 0.78, -0.68]],
    [[0.40, 0.72, 1.32], [0.43, 0.65, 1.66], [0.35, 0.54, 1.96], [0, 0.48, 2.08]],
    [[0.62, 0.95, -1.02], [0.64, 0.94, -1.88], [0.34, 0.94, -1.94], [0, 0.94, -1.94]],
    [1.00, 0.72, -0.45],
    0.55,
    0.59,
    null,
  );
  diffuser(p, 1.90, 0.32, -2.18);
  exhausts(p, anchors, [{ name: 'L', x: 0.16, y: 0.43, radius: 0.08 }, { name: 'R', x: -0.16, y: 0.43, radius: 0.08 }]);
  rearAnchors(anchors, 0.64, 0.78, -2.335, ...wingAnchor);
}
