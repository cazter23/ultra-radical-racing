import * as THREE from 'three';
import { box, profile, merge, newParts, type ModelGeometry, type Parts, type Part, type Anchor } from './kit';

// z, half width at sill, shoulder height, centre height. Each car authors its own surfaces.
type Section = [number, number, number, number];
type Cabin = [number, number, number, number]; // z, half width, belt height, roof height
export const SHAPES: Record<string, (p: Parts, anchors: Anchor[]) => void> = { 'arcade-coupe': coupe, 'bay-muscle': muscle, 'vector-wedge': wedge };

/** Closed loft with a crowned top and recessed inner wheel wells. Tyre centres stay in the kit. */
function shell(sections: Section[]) {
  const zs = sections.map(s => s[0]);
  for (const wheel of [-1.45, 1.45]) for (let i = 0; i <= 24; i++) zs.push(wheel + Math.cos(i * Math.PI / 24) * 0.455);
  const rings = [...new Set(zs)].sort((a, b) => a - b).map(z => {
    const i = Math.min(sections.length - 2, Math.max(0, sections.findIndex(s => s[0] >= z) - 1));
    const a = sections[i], b = sections[i + 1], t = (z - a[0]) / (b[0] - a[0]);
    const w = THREE.MathUtils.lerp(a[1], b[1], t), shoulder = THREE.MathUtils.lerp(a[2], b[2], t);
    const crown = THREE.MathUtils.lerp(a[3], b[3], t);
    let bottom = 0.3;
    for (const wheel of [-1.45, 1.45]) if (Math.abs(z - wheel) <= 0.455) bottom = 0.38 + Math.sqrt(Math.max(0, 0.455 ** 2 - (z - wheel) ** 2));
    const side = [[0.71, 0.3], [0.71, bottom], [w, bottom], [w, shoulder - 0.065],
      [w * 0.93, shoulder], [w * 0.68, crown + 0.025]];
    return [[0, 0.3, z], ...side.map(([x, y]) => [x, y, z]), [0, crown + 0.055, z],
      ...side.slice().reverse().map(([x, y]) => [-x, y, z])];
  });
  return loft(rings);
}

/** Shared topology only: the authored cross-sections decide the actual silhouette. */
function loft(rings: number[][][]) {
  const vertices = rings.flat(2), n = rings[0].length, indices: number[] = [];
  for (let r = 0; r < rings.length - 1; r++) for (let j = 0; j < n; j++) {
    const a = r * n + j, b = r * n + (j + 1) % n, c = a + n, d = b + n;
    indices.push(a, b, c, b, d, c);
  }
  for (let j = 1; j < n - 1; j++) {
    indices.push(0, j + 1, j);
    const end = (rings.length - 1) * n; indices.push(end, end + j, end + j + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(vertices.length / 3 * 2), 2));
  g.setIndex(indices); g.computeVertexNormals();
  return g;
}

function rail(points: number[][], radius = 0.028) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))),
    Math.max(4, points.length * 5), radius, 6, false);
}

function canopy(p: Parts, stations: Cabin[], roof: Cabin[], pillar: number) {
  p.glass.push(loft(stations.map(([z, w, base, h]) => [
    [-w, base, z], [w, base, z], [w * 0.94, h - 0.09, z], [w * 0.65, h, z],
    [0, h + 0.025, z], [-w * 0.65, h, z], [-w * 0.94, h - 0.09, z],
  ])));
  // Roof cap follows the glass crown; thin loft gives bevel-like shoulder highlights.
  p.paint.push(loft(roof.map(([z, w, , h]) => [
    [-w * 0.69, h + 0.015, z], [w * 0.69, h + 0.015, z], [w * 0.65, h + 0.045, z],
    [0, h + 0.06, z], [-w * 0.65, h + 0.045, z],
  ])));
  for (const side of [-1, 1]) {
    p.paint.push(rail(stations.map(([z, w, , h]) => [side * w * 0.94, h - 0.075, z])));
    const [z, w, base, h] = stations[pillar];
    p.paint.push(rail([[side * w, base, z], [side * w * 0.94, h - 0.075, z]], 0.037));
  }
}

function block(p: Parts, part: Part, w: number, h: number, d: number, x: number, y: number, z: number) {
  p[part].push(box(w, h, d, x, y, z));
}

/** Common small fixtures; shells, canopy, lamps, bumpers and aero belong to each model. */
function fittings(p: Parts, mirrorZ: number, mirrorY: number, rearFlare: number) {
  for (const side of [-1, 1]) {
    block(p, 'dark', 0.09, 0.12, 1.95, side, 0.3, 0);
    block(p, 'strip', 0.018, 0.022, 1.7, side * 1.055, 0.33, 0);
    block(p, 'dark', 0.18, 0.04, 0.07, side * 0.84, mirrorY, mirrorZ);
    p.accent.push(profile([[-0.1, -0.045], [0.08, -0.04], [0.1, 0.025], [-0.06, 0.055]], 0.19)
      .translate(side * 0.99, mirrorY + 0.04, mirrorZ));
    block(p, 'glass', 0.15, 0.055, 0.018, side * 0.99, mirrorY + 0.04, mirrorZ - 0.11);
    for (const z of [-1.45, 1.45]) {
      const lip: [number, number][] = [];
      for (let i = 0; i <= 24; i++) { const a = i * Math.PI / 24; lip.push([z + Math.cos(a) * 0.49, 0.38 + Math.sin(a) * 0.49]); }
      for (let i = 24; i >= 0; i--) { const a = i * Math.PI / 24; lip.push([z + Math.cos(a) * 0.455, 0.38 + Math.sin(a) * 0.455]); }
      p.paint.push(profile(lip, 0.018, side * (z < 0 ? rearFlare : 1.02), 0.008));
    }
  }
}

function exhausts(p: Parts, anchors: Anchor[], x: number, y: number) {
  for (const side of [-1, 1]) {
    p.dark.push(new THREE.TorusGeometry(0.072, 0.021, 8, 16).translate(side * x, y, -2.30));
    block(p, 'dark', 0.11, 0.11, 0.04, side * x, y, -2.27);
    anchors.push({ name: `fx_exhaust_${side > 0 ? 'L' : 'R'}`, x: side * x, y, z: -2.325 });
  }
}
function rearAnchors(anchors: Anchor[], lampX: number, lampY: number, lampZ: number, wingX: number, wingY: number, wingZ: number) {
  for (const side of [-1, 1]) for (const [kind, x, y, z] of [
    ['taillight', side * lampX, lampY, lampZ], ['spoiler', side * wingX, wingY, wingZ],
  ] as const) anchors.push({ name: `fx_${kind}_${side > 0 ? 'L' : 'R'}`, x, y, z });
}
function diffuser(p: Parts, width: number) {
  block(p, 'dark', width, 0.16, 0.24, 0, 0.36, -2.14);
  for (const x of [-0.6, -0.3, 0, 0.3, 0.6]) block(p, 'dark', 0.025, 0.12, 0.37, x, 0.29, -2.11);
}

function coupe(p: Parts, anchors: Anchor[]) {
  p.paint.push(shell([
    [-2.26, 0.82, 0.79, 0.8], [-2.02, 0.94, 0.88, 0.86], [-1.45, 1.03, 0.98, 0.9],
    [-0.65, 1.0, 0.88, 0.87], [0.25, 0.98, 0.86, 0.86], [1.45, 1.02, 0.93, 0.72],
    [1.95, 0.86, 0.68, 0.59], [2.26, 0.66, 0.48, 0.46],
  ]));
  const cabin: Cabin[] = [[-1.94, 0.62, 0.88, 0.9], [-1.45, 0.71, 0.92, 1.08],
    [-0.87, 0.74, 0.9, 1.29], [-0.35, 0.73, 0.89, 1.34], [0.12, 0.69, 0.88, 1.29], [0.85, 0.6, 0.82, 0.84]];
  canopy(p, cabin, cabin.slice(2, 5), 2);
  fittings(p, 0.44, 0.93, 1.045);
  // Low swept ducktail is part of the rear deck, leaving the fastback visible from chase.
  p.accent.push(profile([[-2.23, 0.83], [-1.98, 0.87], [-2.12, 0.96], [-2.28, 0.98]], 1.72));
  for (const side of [-1, 1]) {
    p.head.push(profile([[1.96, 0.61], [2.18, 0.52], [2.18, 0.57], [1.96, 0.67]], 0.39, side * 0.65));
    p.tail.push(profile([[-2.265, 0.68], [-2.29, 0.68], [-2.29, 0.73], [-2.265, 0.75]], 0.64, side * 0.49, 0.008));
  }
  p.dark.push(profile([[1.95, 0.3], [2.3, 0.27], [2.28, 0.32], [2.0, 0.36]], 1.81));
  block(p, 'dark', 1.13, 0.13, 0.05, 0, 0.405, 2.24);
  diffuser(p, 1.68); exhausts(p, anchors, 0.55, 0.43);
  rearAnchors(anchors, 0.62, 0.71, -2.30, 0.86, 0.98, -2.28);
}

function muscle(p: Parts, anchors: Anchor[]) {
  p.paint.push(shell([
    [-2.26, 0.96, 1.0, 1.03], [-1.96, 1.06, 1.02, 0.99], [-1.45, 1.09, 1.07, 1.0],
    [-0.85, 1.06, 1.0, 0.97], [-0.25, 1.01, 0.97, 0.98], [0.65, 0.99, 0.96, 0.98],
    [1.45, 1.02, 0.96, 0.97], [1.96, 0.96, 0.9, 0.94], [2.26, 0.88, 0.79, 0.84],
  ]));
  const cabin: Cabin[] = [[-1.82, 0.72, 1.0, 1.02], [-1.45, 0.79, 1.02, 1.51],
    [-1.13, 0.79, 1.0, 1.55], [-0.7, 0.77, 1.0, 1.53], [-0.36, 0.74, 0.99, 1.01]];
  canopy(p, cabin, cabin.slice(1, 4), 1);
  fittings(p, -0.3, 1.07, 1.105);
  // Broad bonnet scoop, twin stripes, squared-off grille and deep bumper.
  p.dark.push(profile([[0.15, 1.02], [1.25, 1.02], [1.18, 1.16], [0.48, 1.13]], 0.62));
  for (const x of [-0.3, 0.3]) block(p, 'accent', 0.115, 0.012, 1.65, x, 1.038, 0.9);
  block(p, 'dark', 1.7, 0.22, 0.08, 0, 0.68, 2.25);
  block(p, 'dark', 1.94, 0.13, 0.25, 0, 0.37, 2.16);
  for (const side of [-1, 1]) {
    for (const x of [0.59, 0.79]) p.head.push(profile([[2.27, 0.66], [2.29, 0.66], [2.29, 0.8], [2.27, 0.8]], 0.14, side * x, 0.015));
    for (const x of [0.43, 0.64, 0.85]) block(p, 'tail', 0.095, 0.19, 0.035, side * x, 0.81, -2.285);
    block(p, 'dark', 0.09, 0.12, 0.18, side * 0.7, 1.12, -2.0);
  }
  p.accent.push(profile([[-2.24, 1.12], [-1.9, 1.12], [-1.9, 1.2], [-2.24, 1.23]], 1.98));
  diffuser(p, 1.9); exhausts(p, anchors, 0.78, 0.48);
  rearAnchors(anchors, 0.64, 0.81, -2.31, 0.99, 1.23, -2.24);
}

function wedge(p: Parts, anchors: Anchor[]) {
  p.paint.push(shell([
    [-2.26, 0.87, 0.9, 0.91], [-1.95, 1.01, 1.0, 0.94], [-1.45, 1.06, 1.01, 0.94],
    [-0.75, 1.04, 0.88, 0.88], [0.05, 0.99, 0.84, 0.84], [1.45, 1.02, 0.91, 0.63],
    [1.9, 0.85, 0.62, 0.51], [2.28, 0.69, 0.39, 0.39],
  ]));
  const cabin: Cabin[] = [[-1.02, 0.62, 0.9, 0.94], [-0.54, 0.7, 0.88, 1.12],
    [-0.08, 0.73, 0.87, 1.27], [0.42, 0.71, 0.83, 1.3], [0.79, 0.65, 0.77, 1.19],
    [1.13, 0.56, 0.71, 0.96], [1.4, 0.41, 0.67, 0.7]];
  canopy(p, cabin, cabin.slice(1, 5), 2);
  fittings(p, 0.96, 0.91, 1.075);
  for (const side of [-1, 1]) {
    p.dark.push(profile([[-1.05, 0.46], [-0.42, 0.5], [-0.32, 0.8], [-0.9, 0.83]], 0.045, side * 1.01));
    p.head.push(profile([[1.91, 0.6], [2.17, 0.46], [2.17, 0.51], [1.91, 0.66]], 0.36, side * 0.69, 0.012));
    block(p, 'tail', 0.58, 0.055, 0.04, side * 0.62, 0.82, -2.28);
    block(p, 'dark', 0.075, 0.38, 0.18, side * 0.69, 1.16, -1.94);
    p.dark.push(profile([[-2.18, 1.31], [-1.78, 1.31], [-1.83, 1.54], [-2.12, 1.52]], 0.045, side * 1.02));
  }
  p.accent.push(profile([[-2.18, 1.34], [-1.78, 1.34], [-1.84, 1.43], [-2.16, 1.4]], 2.02));
  p.dark.push(profile([[1.95, 0.26], [2.31, 0.23], [2.3, 0.29], [1.98, 0.34]], 1.91));
  for (const x of [-0.53, 0.53]) block(p, 'dark', 0.36, 0.1, 0.07, x, 0.37, 2.24);
  for (let i = 0; i < 5; i++) block(p, 'dark', 1.12, 0.025, 0.065, 0, 0.99, -1.35 - i * 0.12);
  diffuser(p, 1.83); exhausts(p, anchors, 0.26, 0.53);
  rearAnchors(anchors, 0.62, 0.82, -2.31, 1.02, 1.43, -2.18);
}

export function buildGeometry(build: (p: Parts, anchors: Anchor[]) => void): ModelGeometry {
  const p = newParts(), anchors: Anchor[] = [];
  build(p, anchors);
  const parts = Object.fromEntries(Object.entries(p).map(([key, gs]) => [key, merge(gs)])) as ModelGeometry['parts'];
  return { parts, anchors };
}
