import * as THREE from 'three';
import type { WingStyle } from '../customization';
import { mapPanels, plateCode } from './crewDecals';
import { kanjoHatch, rallySedan, solsticeGt } from './extraShapes';
import { box, profile, merge, newParts, type ModelGeometry, type ModelStyle, type Parts, type Part, type Anchor } from './kit';

// z, half width at sill, shoulder height, centre height. Each car authors its own surfaces.
export type Section = [number, number, number, number];
export type Cabin = [number, number, number, number]; // z, half width, belt height, roof height
export type ShapeBuilder = (p: Parts, anchors: Anchor[], wing: WingStyle) => void;
export const SHAPES: Record<string, ShapeBuilder> = {
  'arcade-coupe': coupe,
  'bay-muscle': muscle,
  'vector-wedge': wedge,
  'kanjo-hatch': kanjoHatch,
  'rally-sedan': rallySedan,
  'solstice-gt': solsticeGt,
};

/**
 * Closed automotive body shell with lower rocker tuck, door undercut, crisp shoulder crease
 * (to catch horizon reflections), crowned fenders, and sculpted wheel arches.
 */
export function shell(sections: Section[]) {
  // Reserve steering sweep plus the lowest catalogue stance.
  const archR = 0.475;
  const zs = sections.map(s => s[0]);
  for (const wheel of [-1.45, 1.45]) {
    for (let i = 0; i <= 24; i++) zs.push(wheel + Math.cos(i * Math.PI / 24) * archR);
  }
  const rings = [...new Set(zs)].sort((a, b) => a - b).map(z => {
    const i = Math.min(sections.length - 2, Math.max(0, sections.findIndex(s => s[0] >= z) - 1));
    const a = sections[i], b = sections[i + 1], t = (z - a[0]) / (b[0] - a[0]);
    const w = THREE.MathUtils.lerp(a[1], b[1], t);
    const shoulder = THREE.MathUtils.lerp(a[2], b[2], t);
    const crown = THREE.MathUtils.lerp(a[3], b[3], t);

    let bottom = 0.27;
    for (const wheel of [-1.45, 1.45]) {
      const dz = Math.abs(z - wheel);
      if (dz <= archR) bottom = Math.max(bottom, 0.42 + Math.sqrt(Math.max(0, archR * archR - dz * dz)));
    }

    const cut = THREE.MathUtils.smoothstep(bottom, 0.33, 0.56);
    const flankLo = Math.max(bottom + 0.02, 0.38);
    const creaseY = Math.max(flankLo + 0.04, shoulder - 0.09);
    const topFenderY = Math.max(creaseY + 0.02, shoulder - 0.018);
    const beltY = Math.max(topFenderY + 0.015, shoulder + 0.014);

    const skirtW = THREE.MathUtils.lerp(w * 1.005, w * 0.99, cut);
    const hipW = THREE.MathUtils.lerp(w * 0.955, w * 0.992, cut);
    const side = [
      [0.65, 0.28],
      [0.66, bottom],
      [w * 0.985, bottom],
      [skirtW, flankLo],
      [hipW, (flankLo + creaseY) * 0.52],
      [w * 1.015, creaseY],
      [w * 0.945, topFenderY],
      [w * 0.855, beltY],
      [w * 0.58, crown + 0.02],
    ];
    return [
      [0, 0.26, z],
      ...side.map(([x, y]) => [x, y, z]),
      [0, crown + 0.046, z],
      ...side.slice().reverse().map(([x, y]) => [-x, y, z]),
    ];
  });
  const body=loft(rings);
  body.userData.panel='shell';
  return body;
}

/** Shared topology only: authored cross-sections decide the silhouette, with planar top-down UVs for liveries. */
export function loft(rings: number[][][]) {
  const vertices = rings.flat(2);
  const n = rings[0].length;
  const indices: number[] = [];
  const uvs: number[] = [];
  for (let r = 0; r < rings.length; r++) {
    for (let j = 0; j < n; j++) {
      const [x, , z] = rings[r][j];
      uvs.push(
        THREE.MathUtils.clamp(0.5 + x * 0.4, 0.02, 0.98),
        THREE.MathUtils.clamp((z + 2.35) / 4.7, 0.02, 0.98),
      );
    }
  }
  for (let r = 0; r < rings.length - 1; r++) {
    for (let j = 0; j < n; j++) {
      const a = r * n + j, b = r * n + (j + 1) % n, c = a + n, d = b + n;
      indices.push(a, b, c, b, d, c);
    }
  }
  for (let j = 1; j < n - 1; j++) {
    indices.push(0, j + 1, j);
    const end = (rings.length - 1) * n;
    indices.push(end, end + j, end + j + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/** Thin curved exterior windshield sun-strip offset cleanly outside the front glass to avoid z-fighting. */
function sunStrip(z0: number, w0: number, h0: number, z1: number, w1: number, h1: number) {
  const arc = (z: number, w: number, h: number) => [
    [w * 0.91, h - 0.078 + 0.012, z + 0.014],
    [w * 0.64, h + 0.014, z + 0.014],
    [0, h + 0.036, z + 0.014],
    [-w * 0.64, h + 0.014, z + 0.014],
    [-w * 0.91, h - 0.078 + 0.012, z + 0.014],
  ];
  const r0 = arc(z0, w0, h0);
  const r1 = arc(z1, w1, h1);
  const vertices = [...r0.flat(), ...r1.flat()];
  const uvs = [0, 0, 0.25, 0, 0.5, 0, 0.75, 0, 1, 0, 0, 1, 0.25, 1, 0.5, 1, 0.75, 1, 1, 1];
  const indices: number[] = [];
  for (let j = 0; j < 4; j++) {
    const a = j, b = j + 1, c = 5 + j, d = 6 + j;
    indices.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function rail(points: number[][], radius = 0.024) {
  return new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p[0], p[1], p[2]))),
    Math.max(4, points.length * 5),
    radius,
    6,
    false,
  );
}

export function canopy(p: Parts, stations: Cabin[], roof: Cabin[], pillar: number, trim: Part = 'dark') {
  p.glass.push(loft(stations.map(([z, w, base, h]) => [
    [-w, base, z], [w, base, z], [w * 0.93, h - 0.085, z], [w * 0.65, h, z],
    [0, h + 0.024, z], [-w * 0.65, h, z], [-w * 0.93, h - 0.085, z],
  ])));
  // Roof cap follows the glass crown; thin loft gives crisp shoulder highlights.
  p.paint.push(loft(roof.map(([z, w, , h]) => [
    [-w * 0.68, h + 0.012, z], [w * 0.68, h + 0.012, z], [w * 0.64, h + 0.042, z],
    [0, h + 0.056, z], [-w * 0.64, h + 0.042, z],
  ])));
  p.paint.at(-1)!.userData.panel='roof';
  // Windshield sun-strip brow strictly outside the glass and ahead of the roof cap.
  const [zTop, wTop, , hTop] = stations[stations.length - 2];
  const [zBase, wBase, bBase, hBase] = stations[stations.length - 1];
  const loH = Math.max(bBase + 0.06, hBase);
  const f0 = 0.03;
  const f1 = 0.22;
  p.dark.push(sunStrip(
    THREE.MathUtils.lerp(zTop, zBase, f0),
    THREE.MathUtils.lerp(wTop, wBase, f0),
    THREE.MathUtils.lerp(hTop, loH, f0),
    THREE.MathUtils.lerp(zTop, zBase, f1),
    THREE.MathUtils.lerp(wTop, wBase, f1),
    THREE.MathUtils.lerp(hTop, loH, f1),
  ));

  p.dark.at(-1)!.userData.panel='brow';
  for (const side of [-1, 1]) {
    p.dark.push(rail(stations.map(([z, w, , h]) => [side * w * 0.935, h - 0.072, z]), 0.028));
    p.dark.push(rail(stations.map(([z, w, base]) => [side * (w + 0.004), base + 0.006, z]), 0.018));
    if (trim === 'chrome') {
      p.chrome.push(rail(stations.map(([z, w, , h]) => [side * w * 0.935, h - 0.054, z]), 0.01));
      p.chrome.push(rail(stations.map(([z, w, base]) => [side * (w + 0.014), base + 0.01, z]), 0.01));
    }
    const [z, w, base, h] = stations[pillar];
    p.dark.push(rail([[side * (w + 0.004), base, z], [side * w * 0.935, h - 0.072, z]], 0.02));
  }
}

export function neutralUv(g: THREE.BufferGeometry) {
  const uv = g.getAttribute('uv');
  if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.04, 0.5);
  return g;
}

export function planarUv(g: THREE.BufferGeometry) {
  const pos = g.getAttribute('position');
  const uv = g.getAttribute('uv');
  if (pos && uv) {
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(
        i,
        THREE.MathUtils.clamp(0.5 + pos.getX(i) * 0.4, 0.02, 0.98),
        THREE.MathUtils.clamp((pos.getZ(i) + 2.35) / 4.7, 0.02, 0.98),
      );
    }
  }
  return g;
}

export function block(p: Parts, part: Part, w: number, h: number, d: number, x: number, y: number, z: number) {
  p[part].push(box(w, h, d, x, y, z));
}

/** Shared street-tuner skirts, aero mirrors, and tight flared wheel-arch lips. */
export function fittings(p: Parts, mirrorZ: number, mirrorY: number, frontFlare: number, rearFlare: number, squared=false) {
  const curve=(v:number)=>squared?Math.sign(v)*Math.abs(v)**.61:v;
  for (const side of [-1, 1]) {
    // Sculpted side-skirt aero blades with outer rear winglets.
    block(p, 'dark', 0.17, 0.098, 1.86, side * 0.988, 0.306, 0);
    p.dark.at(-1)!.userData.panel='sill';
    p.accent.push(profile([[-.92,.219],[.93,.226],[.91,.253],[-.68,.254],[-.92,.34]],.15,side*1.012,.004));
    block(p, 'dark', 0.018, 0.095, 0.21, side * 1.082, 0.295, -0.8);
    block(p, 'strip', 0.012, 0.008, 1.48, side * 1.075, 0.267, 0);

    // Aerodynamic swept wing mirror on dual-strut stalk.
    block(p, 'dark', 0.15, 0.026, 0.05, side * 0.85, mirrorY - 0.01, mirrorZ + 0.02);
    p.paint.push(
      neutralUv(
        profile([[-0.075, -0.03], [0.03, -0.04], [0.10, -0.005], [0.09, 0.028], [0.01, 0.045], [-0.075, 0.038]], 0.155, 0, 0.01)
          .rotateY(-side * 0.22)
          .translate(side * 0.96, mirrorY + 0.03, mirrorZ),
      ),
    );
    block(p, 'dark', 0.135, 0.06, 0.01, side * 0.96, mirrorY + 0.032, mirrorZ - 0.082);

    // Flared arch with a flat outer crown on the city hatch.
    for (const z of [-1.45, 1.45]) {
      const lip: [number, number][] = [];
      for(const outer of [true,false]) for(let i=0;i<=20;i++){
        const a=(outer?i:20-i)*Math.PI/20;
        const r=outer ? .523 : .474;
        lip.push([z+curve(Math.cos(a))*r,.42+curve(Math.sin(a))*r]);
      }
      const x=side*(z<0?rearFlare:frontFlare);
      p.paint.push(neutralUv(profile(lip,.092,x,.005)));
    }
  }
}

export function exhausts(p: Parts, anchors: Anchor[], tips: { name: string; x: number; y: number; radius: number }[]) {
  for (const { name, x, y, radius } of tips) {
    p.chrome.push(new THREE.CylinderGeometry(radius, radius, 0.13, 24, 1, true).rotateX(Math.PI / 2).translate(x, y, -2.295));
    p.chrome.push(new THREE.TorusGeometry(radius, 0.011, 8, 24).translate(x, y, -2.355));
    p.dark.push(new THREE.CircleGeometry(radius * 0.86, 24).rotateY(Math.PI).translate(x, y, -2.32));
    anchors.push({ name: `fx_exhaust_${name}`, x, y, z: -2.365 });
  }
}

function plate(p: Parts, x: number, y: number, z: number, out: number) {
  block(p, 'dark', 0.36, 0.15, 0.02, x, y, z);
  block(p, 'chrome', 0.32, 0.125, 0.01, x, y, z + out * 0.012);
  if(out<0) {
    p.chrome.at(-1)!.userData.rearPlate=true;
    return;
  }
  block(p, 'dark', 0.18, 0.015, 0.006, x, y + 0.034, z + out * 0.018);
  block(p, 'dark', 0.24, 0.026, 0.006, x, y - 0.015, z + out * 0.018);
}

/** Fine stamped panel seams, flush handles, side markers, and recessed JDM-style plates. */
export function details(
  p: Parts,
  door: number[][],
  hood: number[][],
  boot: number[][],
  handle: number[],
  plateY: number,
  markerY: number,
  frontPlate: { x: number; y: number; z: number } | null = { x: 0, y: plateY, z: 2.31 },
) {
  for (const side of [-1, 1]) {
    for (const points of [door, hood, boot]) {
      p.dark.push(rail(points.map(([x, y, z]) => [side * x, y, z]), 0.0022));
    }
    const [x, y, z] = handle;
    block(p, 'dark', 0.014, 0.028, 0.17, side * x, y, z);
    block(p, 'paint', 0.016, 0.012, 0.125, side * (x + 0.005), y + 0.004, z);
    block(p, 'marker', 0.018, 0.032, 0.085, side * 0.935, markerY, 1.94);
    block(p, 'tail', 0.016, 0.028, 0.08, side * 0.945, markerY, -2.02);
  }
  plate(p, 0, plateY, -2.31, -1);
  if (frontPlate) plate(p, frontPlate.x, frontPlate.y, frontPlate.z, 1);
}

/** Visible front-mount intercooler assembly tucked cleanly ahead of the front intake bezel. */
export function intercooler(p: Parts, w: number, h: number, y: number, z: number) {
  block(p, 'chrome', w, h, 0.016, 0, y, z);
  for (const side of [-1, 1]) {
    block(p, 'chrome', 0.055, h + 0.008, 0.022, side * (w * 0.5 + 0.022), y, z);
  }
  const rows = 3;
  for (let i = 0; i < rows; i++) {
    const fy = y - h * 0.32 + (i * h * 0.64) / (rows - 1);
    block(p, 'dark', w * 0.94, 0.012, 0.01, 0, fy, z + 0.011);
  }
}

export function roundLamp(p: Parts, x: number, y: number, z = 2.295) {
  p.dark.push(new THREE.CylinderGeometry(0.095, 0.095, 0.036, 24).rotateX(Math.PI / 2).translate(x, y, z));
  p.chrome.push(new THREE.TorusGeometry(0.082, 0.008, 8, 24).translate(x, y, z + 0.02));
  p.head.push(new THREE.TorusGeometry(0.062, 0.009, 6, 24).translate(x, y, z + 0.024));
  p.lens.push(new THREE.SphereGeometry(0.078, 20, 10).scale(1, 1, 0.24).translate(x, y, z + 0.028));
}

export function rearAnchors(anchors: Anchor[], lampX: number, lampY: number, lampZ: number, wingX: number, wingY: number, wingZ: number) {
  for (const side of [-1, 1]) {
    for (const [kind, x, y, z] of [
      ['taillight', side * lampX, lampY, lampZ],
      ['spoiler', side * wingX, wingY, wingZ],
    ] as const) {
      anchors.push({ name: `fx_${kind}_${side > 0 ? 'L' : 'R'}`, x, y, z });
    }
  }
}

export function diffuser(p: Parts, width: number, y = 0.33, z = -2.18) {
  block(p, 'dark', width, 0.14, 0.24, 0, y + 0.03, z);
  for (const x of [-0.62, -0.31, 0, 0.31, 0.62]) {
    block(p, 'dark', 0.022, 0.115, 0.34, x, y - 0.035, z + 0.03);
  }
}

// Fixed pivot shaft and ram end on the airfoil's rotation axis.
function hinges(p:Parts,strutX:number,deck:number,axis:number) {
  for(const side of [-1,1]) {
    const x=side*strutX;
    block(p,'dark',.135,.067,.35,x,deck,-2.01);
    p.chrome.push(new THREE.CylinderGeometry(.046,.046,.142,12)
      .rotateZ(Math.PI/2).translate(x,axis,-2.01));
    p.chrome.push(rail([[x+side*.052,deck,-1.87],[x+side*.052,axis,-2.01]],.015));
    p.dark.push(rail([[x+side*.052,deck,-1.87],[x+side*.052,deck+(axis-deck)*.53,-1.944]],.027));
  }
}

/** Shared swappable rear wing helper; returns [wingX, wingY, wingZ] for fx_spoiler anchors. */
export function customWing(p: Parts, style: Exclude<WingStyle, 'stock'>, deckY: number, width: number): [number, number, number] {
  const half = width / 2;
  if (style === 'none') return [half * 0.92, deckY + 0.02, -2.26];
  if (style === 'ducktail') {
    p.accent.push(profile([[-2.25, deckY], [-1.96, deckY + 0.04], [-2.12, deckY + 0.14], [-2.30, deckY + 0.16]], width));
    return [half, deckY + 0.16, -2.30];
  }
  // Swan-neck GT wing with carbon uprights, sculpted endplates, and cambered accent airfoil.
  const topY = deckY + 0.48;
  const strutX = half * 0.64;
  hinges(p,strutX,deckY,topY-.015);
  for (const side of [-1, 1]) {
    p.dark.push(profile([[-2.10, deckY + 0.01], [-1.86, deckY + 0.01], [-1.96, topY + 0.04], [-2.12, topY + 0.04]], 0.038, side * strutX, 0.004));
    p.dark.push(profile([[-2.24, topY - 0.10], [-1.80, topY - 0.10], [-1.86, topY + 0.14], [-2.18, topY + 0.11]], 0.036, side * half, 0.005));
  }
  p.blade.push(profile([[-2.22, topY - 0.06], [-1.80, topY - 0.06], [-1.87, topY + 0.03], [-2.20, topY - 0.01]], width));
  return [half, topY + 0.02, -2.20];
}

function coupe(p: Parts, anchors: Anchor[], wing: WingStyle) {
  // Coke-bottle JDM street coupe: pinched waist (0.97), wide rear haunches (1.06), planted wide nose (0.76).
  p.paint.push(shell([
    [-2.26, 0.88, 0.80, 0.81], [-2.02, 0.99, 0.90, 0.87], [-1.45, 1.096, 1.035, 0.92],
    [-0.65, 0.97, 0.88, 0.86], [0.25, 0.97, 0.86, 0.85], [1.45, 1.03, 0.92, 0.72],
    [1.96, 0.92, 0.68, 0.60], [2.28, 0.76, 0.49, 0.47],
  ]));
  const cabin: Cabin[] = [
    [-1.96, 0.61, 0.88, 0.90], [-1.45, 0.70, 0.92, 1.08],
    [-0.99, 0.76, 0.90, 1.25], [-0.35, 0.72, 0.88, 1.33],
    [0.12, 0.68, 0.87, 1.28], [0.85, 0.59, 0.81, 0.84],
  ];
  canopy(p, cabin, cabin.slice(2, 5), 2);
  fittings(p, 0.44, 0.92, 1.03, 1.065);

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

function muscle(p: Parts, anchors: Anchor[], wing: WingStyle) {
  // Widebody street muscle: muscular squared haunches, raised shoulders, long hood.
  p.paint.push(shell([
    [-2.26, 0.98, 1.00, 1.02], [-1.96, 1.09, 1.03, 0.99], [-1.45, 1.133, 1.145, 1.03],
    [-0.85, 1.06, 1.00, 0.97], [-0.25, 1.02, 0.97, 0.98], [0.65, 1.00, 0.96, 0.98],
    [1.45, 1.05, 0.97, 0.97], [1.96, 0.98, 0.90, 0.93], [2.26, 0.90, 0.79, 0.83],
  ]));
  const cabin: Cabin[] = [
    [-1.82, 0.72, 1.00, 1.02], [-1.52, 0.81, 1.02, 1.44],
    [-1.13, 0.79, 1.00, 1.54], [-0.70, 0.77, 1.00, 1.52], [-0.36, 0.74, 0.99, 1.01],
  ];
  canopy(p, cabin, cabin.slice(1, 4), 1, 'chrome');
  fittings(p, -0.30, 1.06, 1.055, 1.125);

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

function wedge(p: Parts, anchors: Anchor[], wing: WingStyle) {
  // Mid-engine JGTC / street cyber wedge: ultra-low nose, wide rear track, dramatic flanks.
  p.paint.push(shell([
    [-2.26, 0.90, 0.90, 0.91], [-1.95, 1.05, 1.00, 0.94], [-1.45, 1.09, 1.01, 0.94],
    [-0.75, 1.07, 0.96, 0.87], [0.05, 0.98, 0.83, 0.83], [1.45, 1.04, 0.90, 0.61],
    [1.92, 0.88, 0.60, 0.49], [2.28, 0.74, 0.38, 0.37],
  ]));
  const cabin: Cabin[] = [
    [-1.02, 0.61, 0.89, 0.94], [-0.54, 0.69, 0.87, 1.11],
    [-0.08, 0.74, 0.86, 1.21], [0.42, 0.72, 0.82, 1.245],
    [0.79, 0.64, 0.76, 1.18], [1.13, 0.55, 0.70, 0.95], [1.40, 0.40, 0.66, 0.69],
  ];
  canopy(p, cabin, cabin.slice(1, 5), 2);
  fittings(p, 0.96, 0.90, 1.045, 1.095);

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

export function buildGeometry(id:string,build: ShapeBuilder, style: ModelStyle, wing: WingStyle = 'stock'): ModelGeometry {
  const p = newParts(), anchors: Anchor[] = [];
  build(p, anchors, wing);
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
