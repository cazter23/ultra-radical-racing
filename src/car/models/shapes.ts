import * as THREE from 'three';
import { box, profile, merge, newParts, type ModelGeometry, type Part } from './kit';

interface ShapeDef {
  hood: number; rear: number; roof: number; roofFront: number; roofRear: number;
  glassFront: number; glassRear: number; cabinWidth: number; wingY: number; wingZ: number;
  wingWidth: number; exhaustX: number; lampY: number; wedge?: boolean; muscle?: boolean;
}
export const SHAPES: Record<string, ShapeDef> = {
  'arcade-coupe': { hood: 0.86, rear: 0.91, roof: 1.38, roofFront: -0.05, roofRear: -0.95,
    glassFront: 0.72, glassRear: -1.55, cabinWidth: 1.48, wingY: 1.2, wingZ: -2.0, wingWidth: 2.04, exhaustX: 0.61, lampY: 0.72 },
  'bay-muscle': { hood: 0.97, rear: 0.96, roof: 1.43, roofFront: -0.38, roofRear: -0.94,
    glassFront: 0.3, glassRear: -1.95, cabinWidth: 1.58, wingY: 1.02, wingZ: -2.03, wingWidth: 1.92, exhaustX: 0.77, lampY: 0.75, muscle: true },
  'vector-wedge': { hood: 0.78, rear: 0.98, roof: 1.19, roofFront: 0.16, roofRear: -0.55,
    glassFront: 1.02, glassRear: -1.3, cabinWidth: 1.38, wingY: 1.32, wingZ: -1.95, wingWidth: 2.08, exhaustX: 0.27, lampY: 0.79, wedge: true },
};

/** The open lower edge wraps around both tyre envelopes instead of hiding tyres in a box. */
function archEdge() {
  const pts: [number, number][] = [[2.24, 0.3]];
  for (const z of [1.45, -1.45]) {
    pts.push([z + 0.45, 0.3], [z + 0.45, 0.38]);
    for (let i = 0; i <= 16; i++) {
      const a = i * Math.PI / 16;
      pts.push([z + Math.cos(a) * 0.45, 0.38 + Math.sin(a) * 0.45]);
    }
    pts.push([z - 0.45, 0.3]);
  }
  pts.push([-2.22, 0.3]);
  return pts;
}

/** Body-only description; shared kit handles materials, wheel hierarchy and ground pools. */
export function buildGeometry(d: ShapeDef): ModelGeometry {
  const p = newParts();
  const addBox = (part: Part, w: number, h: number, depth: number, x: number, y: number, z: number) =>
    p[part].push(box(w, h, depth, x, y, z));
  const top: [number, number][] = [[-2.22, d.rear - 0.08], [-1.85, d.rear], [0.65, d.hood + 0.02], [1.9, d.hood], [2.24, d.hood - 0.19]];
  p.paint.push(profile([...top, [2.24, 0.38], [-2.22, 0.38]], 1.48));
  for (const side of [-1, 1]) {
    p.paint.push(profile([[-2.22, d.rear - 0.08], [-1.45, Math.max(0.94, d.rear)], [0, Math.max(0.92, d.hood)], [1.45, Math.max(0.94, d.hood)], [2.24, d.hood - 0.19], ...archEdge()], 0.29, side * 0.885));
    // Raised arch lips follow the opening, with clearance for the rotating tyre.
    for (const z of [-1.45, 1.45]) {
      const lip: [number, number][] = [];
      for (let i = 0; i <= 20; i++) { const a = i * Math.PI / 20; lip.push([z + Math.cos(a) * 0.49, 0.38 + Math.sin(a) * 0.49]); }
      for (let i = 20; i >= 0; i--) { const a = i * Math.PI / 20; lip.push([z + Math.cos(a) * 0.45, 0.38 + Math.sin(a) * 0.45]); }
      p.paint.push(profile(lip, 0.055, side * 1.035));
    }
    addBox('dark', 0.1, 0.12, 1.92, side * 1.0, 0.3, 0);
    addBox('strip', 0.018, 0.023, 1.7, side * 1.055, 0.33, 0);
    // Mirror stem, painted housing, and a separate reflective face.
    addBox('dark', 0.18, 0.045, 0.07, side * 0.83, 0.98, 0.34);
    addBox('accent', 0.22, 0.11, 0.18, side * 1.0, 1.0, 0.32);
    addBox('glass', 0.17, 0.065, 0.015, side * 1.0, 1.0, 0.222);
    addBox('dark', 0.025, 0.03, 0.18, side * 1.035, 0.87, -0.2);
  }
  // Glass canopy, with a solid roof panel and visible B pillars on both flanks.
  p.glass.push(profile([[d.glassRear, d.rear + 0.015], [d.glassFront, d.hood + 0.025],
    [d.roofFront, d.roof - 0.035], [d.roofRear, d.roof - 0.035]], d.cabinWidth));
  p.paint.push(profile([[d.roofRear - 0.07, d.roof - 0.035], [d.roofFront + 0.04, d.roof - 0.035],
    [d.roofFront - 0.02, d.roof + 0.025], [d.roofRear, d.roof + 0.025]], d.cabinWidth + 0.05));
  for (const side of [-1, 1]) {
    const x = side * (d.cabinWidth / 2 + 0.012);
    addBox('paint', 0.035, d.roof - d.rear - 0.06, 0.085, x, (d.roof + d.rear) / 2, d.roofRear + 0.18);
    // A-pillar follows the windscreen rake.
    p.paint.push(profile([[d.glassFront, d.hood], [d.glassFront + 0.045, d.hood],
      [d.roofFront + 0.055, d.roof], [d.roofFront, d.roof]], 0.055, x));
  }
  // Independent bumper, splitter, rear diffuser and grille volumes.
  addBox('dark', 1.96, 0.14, 0.25, 0, 0.34, 2.16);
  addBox('dark', 2.08, 0.055, 0.4, 0, 0.25, 2.12);
  addBox('dark', 1.88, 0.23, 0.24, 0, 0.38, -2.15);
  for (const x of [-0.65, -0.32, 0, 0.32, 0.65]) addBox('dark', 0.035, 0.14, 0.42, x, 0.3, -2.06);
  addBox('dark', d.muscle ? 1.6 : 1.05, 0.15, 0.025, 0, 0.55, 2.25);
  // Accent hood racing lines and model-specific rear aero.
  for (const x of [-0.18, 0.18]) addBox('accent', 0.105, 0.012, d.muscle ? 1.35 : 0.9, x, d.hood + 0.025, 1.22);
  for (const x of [-0.68, 0.68]) addBox('dark', 0.065, d.wingY - d.rear, 0.12, x, (d.wingY + d.rear) / 2, d.wingZ);
  addBox('accent', d.wingWidth, 0.065, d.muscle ? 0.2 : 0.36, 0, d.wingY, d.wingZ);
  if (d.wedge) for (const x of [-1.02, 1.02]) addBox('dark', 0.045, 0.19, 0.4, x, d.wingY + 0.02, d.wingZ);
  if (d.muscle) addBox('dark', 0.6, 0.07, 0.65, 0, d.hood + 0.065, 0.96);
  if (d.wedge) for (const x of [-0.99, 0.99]) addBox('dark', 0.09, 0.19, 0.43, x, 0.69, -0.6);
  const anchors = [];
  for (const side of [-1, 1]) {
    const lens = d.wedge ? [[1.84, 0.66], [2.2, 0.62], [2.2, 0.69], [1.84, 0.73]] as [number, number][]
      : [[2.2, 0.62], [2.28, 0.62], [2.28, d.muscle ? 0.77 : 0.7], [2.2, 0.74]] as [number, number][];
    p.head.push(profile(lens, d.muscle ? 0.49 : 0.46, side * 0.66));
    addBox('tail', d.wedge ? 0.55 : 0.7, 0.065, 0.035, side * 0.6, d.lampY, -2.24);
    if (d.muscle) addBox('tail', 0.7, 0.035, 0.035, side * 0.6, d.lampY - 0.09, -2.24);
    // Exhaust bores are dark, with a metal collar represented by the dark kit material.
    p.dark.push(new THREE.TorusGeometry(0.08, 0.025, 8, 16).translate(side * d.exhaustX, 0.46, -2.29));
    addBox('dark', 0.12, 0.12, 0.045, side * d.exhaustX, 0.46, -2.27);
    for (const [kind, x, y, z] of [
      ['exhaust', side * d.exhaustX, 0.46, -2.32], ['taillight', side * 0.6, d.lampY, -2.26],
      ['spoiler', side * d.wingWidth / 2, d.wingY + 0.033, d.wingZ - (d.muscle ? 0.1 : 0.18)],
    ] as const) anchors.push({ name: `fx_${kind}_${side > 0 ? 'L' : 'R'}`, x, y, z });
  }
  const parts = Object.fromEntries(Object.entries(p).map(([key, gs]) => [key, merge(gs)])) as ModelGeometry['parts'];
  return { parts, anchors };
}
