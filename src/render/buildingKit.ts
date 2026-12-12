// Akiba shop kit. All parts use the city's shared instanced geometry and materials.
import { Color } from 'three';
import type { CityBatches } from './cityKit';
import type { PlannedBuilding, PlannedPole } from './cityPlan';
import { DISTRICTS, FLOOR } from './districts';
import { RENDER } from './renderConfig';
import { emitVendingKiosk } from './streetscape';

const rules = DISTRICTS.commercial;
const pick = (colors: readonly number[], seed: number) => colors[Math.floor(seed * colors.length)];

// Coordinates along the shopfront, above pavement and out towards the street.
function frontage(out: CityBatches, b: PlannedBuilding) {
  const { tx, tz, nx, nz, yaw, d, y0 } = b;
  const point = (u: number, y: number, v: number) => ({
    x: b.cx + tx*u - nx*(d/2 + v), y: y0 + y, z: b.cz + tz*u - nz*(d/2 + v),
  });
  const box = (u: number, y: number, v: number, width: number, height: number, depth: number, color: Color) =>
    out.containers.push({ ...point(u, y, v), yaw, sx: depth, sy: height, sz: width, color });
  return { point, box };
}

function store(out: CityBatches, b: PlannedBuilding, paint: Color, trim: Color) {
  const { point, box } = frontage(out, b);
  const w = b.w - 0.06;
  for (const side of [-1, 1]) box(side*(w/2 - 0.15), 1.6, 0.05, 0.28, 3.2, 0.22, trim);
  box(0, 3.1, 0.63, w, 0.18, 1.32, paint);
  box(0, 2.92, 1.24, w, 0.32, 0.13, paint);
  box(0, 2.78, 1.25, w, 0.055, 0.14, trim);
  if (b.seed < 0.42) {
    for (let i = -3; i <= 3; i++) box(w*i/8, 2.96, 1.316, w/16, 0.26, 0.018, trim);
  }

  const u = (b.seed < 0.5 ? 1 : -1) * (w/2 - 0.54);
  const h = 4 + b.seed*2;
  for (const y of [4.1, 3.6 + h]) box(u, y, 0.3, 0.18, 0.15, 0.7, trim);
  const ink = paint.getHex() === 0xfffaf0 ? new Color(0x284778) : paint;
  box(u, 3.85 + h/2, 1, 0.28, h + 0.16, 1.52, trim);
  out.buildings.push({ ...point(u, 3.85 + h/2, 1), yaw: b.yaw, sx: 1.4, sy: h, sz: 0.32,
    color: ink, style: b.seed < 0.5 ? 10 : 11 });
}

function middle(out: CityBatches, b: PlannedBuilding, paint: Color, trim: Color) {
  const { box } = frontage(out, b);
  const width = b.w * (b.shop === 'bay' ? 0.54 : 0.62);
  for (let y = FLOOR; y < b.h - 0.1; y += FLOOR) {
    if (b.shop === 'bay') {
      box(0, y + 1.6, 0.18, width, 1.85, 0.4, new Color(0x53819a));
      box(0, y + 2.57, 0.24, width + 0.16, 0.13, 0.54, trim);
      box(0, y + 0.65, 0.24, width + 0.16, 0.18, 0.54, paint);
      for (const side of [-1, 1]) box(side*width/5, y + 1.6, 0.4, 0.09, 1.73, 0.09, trim);
    } else {
      box(0, y + 0.12, 0.43, width, 0.24, 0.92, trim);
      box(0, y + 0.6, 0.82, width, 0.8, 0.12, trim);
      box(0, y + 1.05, 0.82, width, 0.12, 0.14, paint);
      for (const side of [-1, 1]) box(side*(width/2 - 0.07), y + 0.6, 0.37, 0.14, 0.8, 0.8, trim);
    }
  }
}

function roof(out: CityBatches, b: PlannedBuilding, trim: Color) {
  const { box } = frontage(out, b);
  for (const v of [-0.1, 0.1 - b.d]) box(0, b.h + 0.3, v, b.w, 0.6, 0.2, trim);
  for (const side of [-1, 1]) box(side*(b.w/2 - 0.1), b.h + 0.3, -b.d/2, 0.2, 0.6, b.d - 0.4, trim);
  const steel = new Color(0x586675);
  if (b.seed > 0.47) {
    for (const u of [-0.85, 0.85]) box(u, b.h + 0.6, -3, 0.15, 1.2, 1.7, steel);
    box(0, b.h + 2, -3, 2.5, 1.7, 2, trim);
    for (const y of [1.35, 2.62]) box(0, b.h + y, -3, 2.54, 0.09, 2.04, steel);
  } else {
    for (const u of [-1, 1]) {
      box(u, b.h + 0.6, -2, 1.6, 1.2, 1, trim);
      box(u, b.h + 0.6, -1.48, 1.25, 0.8, 0.08, steel);
    }
  }
}

// A pitched local Z axis joins two points. Used for thin wires and bicycle tubing.
type Point = { x: number; y: number; z: number };
function rod(out: CityBatches, a: Point, b: Point, size: number) {
  const x = b.x-a.x, y = b.y-a.y, z = b.z-a.z;
  out.dark.push({ x: (a.x+b.x)/2, y: (a.y+b.y)/2, z: (a.z+b.z)/2,
    yaw: Math.atan2(x,z), pitch: -Math.atan2(y, Math.hypot(x,z)), sx: size, sy: size, sz: Math.hypot(x,y,z) });
}

function furniture(out: CityBatches, b: PlannedBuilding, paint: Color, trim: Color) {
  const { box, point } = frontage(out, b);
  if (b.furniture === 'vending') {
    const p = point(0, -0.04, 1.05);
    emitVendingKiosk(out, p.x, p.y, p.z, Math.atan2(-b.nx, -b.nz), paint.getHex());
    for (let i = -2; i <= 2; i++) box(i*0.18, 1.38, 1.55, 0.11, 0.34, 0.04, trim);
  } else if (b.furniture === 'planter') {
    box(0, 0.23, 1, 1.8, 0.54, 0.8, trim);
    box(0, 0.65, 1, 1.68, 0.36, 0.72, new Color(0x53924c));
  } else if (b.furniture === 'bicycle') {
    const at = (u: number, y: number) => point(u, y, 1);
    for (const u of [-0.55, 0.55]) {
      const rim = (a: number) => at(u + Math.cos(a)*0.32, 0.29 + Math.sin(a)*0.32);
      for (let i = 0; i < 10; i++) rod(out, rim(i*Math.PI/5), rim((i+1)*Math.PI/5), 0.05);
      rod(out, at(u, 0.29), at(-0.08, 0.32), 0.04);
      rod(out, at(u, 0.29), at(u*0.67, 0.95), 0.05);
      rod(out, at(-0.08, 0.32), at(u*0.67, 0.77), 0.05);
    }
    box(0, 0.77, 1, 0.74, 0.07, 0.07, paint);
    box(-0.37, 0.96, 1, 0.25, 0.08, 0.17, paint);
    box(0.37, 0.96, 1, 0.08, 0.08, 0.54, trim);
  }
}

export function emitShop(out: CityBatches, b: PlannedBuilding) {
  const tint = new Color(pick(rules.palette, (b.seed * 13) % 1));
  const paint = new Color(pick(rules.accents, b.seed));
  const trim = new Color(0xfffaf0);
  for (const base of [true, false]) {
    const sy = base ? FLOOR + 0.04 : b.h - FLOOR;
    out.buildings.push({ x: b.cx, y: b.y0 + (base ? -0.04 : FLOOR) + sy/2, z: b.cz,
      yaw: b.yaw, sx: b.d, sy, sz: b.w, color: tint, style: base ? 8 : 9 });
  }
  store(out, b, paint, trim);
  if (RENDER.buildingDetail >= 1) {
    middle(out, b, paint, trim);
    roof(out, b, trim);
    furniture(out, b, paint, trim);
  }
  // D1 can turn the retail frontage around the +t end of the same footprint.
  if (b.shop === 'corner') {
    const end = { ...b, tx: b.nx, tz: b.nz, nx: -b.tx, nz: -b.tz,
      yaw: Math.atan2(b.nx, b.nz), w: b.d, d: b.w };
    store(out, end, paint, trim);
    middle(out, end, paint, trim);
  }
}

export function emitPole(out: CityBatches, p: PlannedPole) {
  const { x, z, yaw, from } = p;
  out.containers.push({ x, z, y: 4.96, yaw, sx: 0.23, sy: 10, sz: 0.23, color: new Color(0x879499) });
  out.dark.push({ x, z, y: 9.6, yaw, sx: 1.55, sy: 0.13, sz: 0.16 });
  if (!from) return;
  for (const offset of [-0.65, 0, 0.65]) {
    const point = (t: number) => ({
      x: from.x + (x-from.x)*t + (Math.cos(from.yaw)*(1-t) + Math.cos(yaw)*t)*offset,
      z: from.z + (z-from.z)*t - (Math.sin(from.yaw)*(1-t) + Math.sin(yaw)*t)*offset,
      y: 9.65 - 4*t*(1-t)*(1.25 + offset*0.3),
    });
    for (let i = 0; i < 4; i++) rod(out, point(i/4), point((i+1)/4), 0.052);
  }
}
