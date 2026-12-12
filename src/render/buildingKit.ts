// Akiba shop kit. All parts use the city's shared instanced geometry and materials.
import { Color } from 'three';
import type { CityBatches } from './cityKit';
import type { PlannedBuilding, PlannedPole, PlannedOverhead } from './cityPlan';
import { BUSINESSES, DISTRICTS, FLOOR } from './districts';
import { RENDER } from './renderConfig';
import { emitStreetTree, emitVendingKiosk } from './streetscape';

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
  const { type, slot } = b.business!;
  const { layout, board } = BUSINESSES[type];
  const depth = layout === 'band' ? 0.68 : layout === 'hanging' ? 1.14 : 1.6 + b.seed*0.18;
  // Leave a recessed door between the display and a projecting return at one end.
  const side = b.seed < 0.5 ? -1 : 1;
  const door = side*(w/2 - 1.17);
  const glass = new Color(0x254659);
  box(door, 1.32, 0.08, 1.56, 2.64, 0.18, glass);
  box(door, 1.22, 0.19, 1.48, 0.095, 0.08, trim);
  if (b.seed < 0.65) {
    for (const dx of [-0.82, 0.82]) box(door+dx, 1.35, 0.26, 0.14, 2.7, 0.55, trim);
    box(-side*0.9, 0.19, 0.22, w-2.25, 0.38, 0.51, paint);
  }
  box(0, 3.1, depth/2, w, 0.18, depth, paint);
  box(0, 2.92, depth - 0.09, w, 0.42, 0.13, paint);
  box(0, 2.72, depth - 0.08, w, 0.055, 0.14, trim);
  if (layout === 'cream') {
    for (let i = -3; i <= 3; i++) {
      box(w*i/8, 2.96, depth - 0.02, w/16, 0.32, 0.018, trim);
      box(w*i/8, 3.20, depth/2, w/16, 0.025, depth, trim);
    }
  }

  const [scale, height, projection] = board;
  const width = scale*w;
  const yBoard = 3.23 + height/2;
  if (layout === 'hanging') {
    for (const u of [-width/3, width/3]) box(u, 4.47, projection/2, 0.08, 0.56, projection, glass);
  }
  box(0, yBoard, projection/2, width, height, projection, trim);
  out.buildings.push({ ...point(0, yBoard, projection), yaw: b.yaw + Math.PI/2,
    sx: width - 0.1, sy: height - 0.1, sz: 0.1, color: paint, style: { face: 'board', index: slot } });
  if (b.corner || b.seed < 0.24) return;

  const u = (b.seed < 0.6 ? 1 : -1) * (w/2 - 0.54);
  const h = Math.min(b.h - 5, 6 + (b.seed*11 % 1)*3);
  const y = 5 + h/2;
  box(u, y, 0.9, 0.28, h + 0.18, 1.8, trim);
  out.buildings.push({ ...point(u, y, 0.9), yaw: b.yaw, sx: 1.72, sy: h, sz: 0.34,
    color: paint, style: { face: 'blade', index: slot } });
}

function middle(out: CityBatches, b: PlannedBuilding, paint: Color, trim: Color) {
  const { box } = frontage(out, b);
  const width = b.w * (b.shop === 'bay' ? 0.54 : 0.62);
  for (let y = b.corner === 'billboard' ? 5*FLOOR : 2*FLOOR; y < b.h - 0.1; y += FLOOR) {
    const variant = Math.floor(b.seed*113 + y/FLOOR) % 5;
    if ((b.shop === 'bay') !== (variant === 0)) {
      if (variant === 2) box(-width*0.37, y+1.6, 0.39, width*0.19, 1.72, 0.05, trim);
      box(0, y + 1.6, 0.18, width, 1.85, 0.4, new Color(0x53819a));
      box(0, y + 2.57, 0.24, width + 0.16, 0.13, 0.54, trim);
      box(0, y + 0.65, 0.24, width + 0.16, 0.18, 0.54, paint);
      for (const side of [-1, 1]) box(side*width/5, y + 1.6, 0.4, 0.09, 1.73, 0.09, trim);
    } else {
      if (variant === 1) {
        box(-width*0.28, y+0.85, 0.39, 0.58, 1.2, 0.5, new Color(0x438455));
      } else if (variant === 3) {
        box(width*0.26, y+1.46, 0.23, 1, 0.7, 0.42, trim);
        box(width*0.26, y+1.46, 0.46, 0.75, 0.44, 0.05, new Color(0x516774));
      }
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
function rod(out: CityBatches, a: Point, b: Point, size: number, color?: Color) {
  const x = b.x-a.x, y = b.y-a.y, z = b.z-a.z;
  const batch = color ? out.containers : out.dark;
  batch.push({ color, x: (a.x+b.x)/2, y: (a.y+b.y)/2, z: (a.z+b.z)/2,
    yaw: Math.atan2(x,z), pitch: -Math.atan2(y, Math.hypot(x,z)), sx: size, sy: size, sz: Math.hypot(x,y,z) });
}

function furniture(out: CityBatches, b: PlannedBuilding, paint: Color, trim: Color) {
  const { box, point } = frontage(out, b);
  if (!b.furniture) return;
  const prop = BUSINESSES[b.business!.type].prop;
  const dark = new Color(0x25394a);
  if (prop === 'seats') {
    box(0, 0.38, 1, 0.12, 0.76, 0.12, dark);
    box(0, 0.76, 1, 0.82, 0.09, 0.76, trim);
    for (const u of [-0.68, 0.68]) {
      box(u, 0.24, 1, 0.43, 0.48, 0.5, paint);
      box(u*1.26, 0.7, 1, 0.08, 0.52, 0.5, paint);
    }
  } else if (prop === 'board') {
    for (const v of [0.7, 1.4]) rod(out, point(0, 0, v), point(0, 1.25, 1.05), 0.1, paint);
    box(0, 0.76, 1.29, 0.76, 0.92, 0.15, dark);
    for (const y of [0.61, 0.76, 1]) box(0, y, 1.38, 0.49, 0.05, 0.04, trim);
  } else if (prop === 'capsules' || prop === 'crates') {
    for (const u of [-0.35, 0.35]) for (const y of [0.34, 1.02]) {
      if (prop === 'crates' && u < 0 && y > 1) continue;
      box(u, y, 1, 0.66, 0.66, 0.65, paint);
      box(u, y+0.09, 1.34, 0.52, prop === 'crates' ? 0.09 : 0.36, 0.07, trim);
      if (prop === 'capsules') box(u, y-0.19, 1.34, 0.21, 0.14, 0.08, dark);
    }
  } else if (prop === 'vending') {
    const p = point(0, -0.04, 1.05);
    emitVendingKiosk(out, p.x, p.y, p.z, Math.atan2(-b.nx, -b.nz), paint.getHex());
    for (let i = -2; i <= 2; i++) box(i*0.18, 1.38, 1.55, 0.11, 0.34, 0.04, trim);
  } else if (prop === 'buckets') {
    for (const u of [-0.6, 0, 0.6]) {
      box(u, 0.26, 1, 0.46, 0.52, 0.5, trim);
      box(u, 0.63, 1, 0.39, 0.33, 0.42, new Color(0x53924c));
      box(u, 0.89, 1, 0.55, 0.25, 0.6, u ? paint : new Color(0xffbe35));
    }
  } else if (prop === 'bicycle') {
    box(0, 0.1, 1, 1.9, 0.2, 0.24, dark);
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

export function emitMidrise(out: CityBatches, b: PlannedBuilding) {
  const trim = new Color(0xfff9e7);
  const color = new Color(pick(rules.palette, b.seed*13 % 1));
  const { box } = frontage(out, b);
  const office = b.midrise === 'office';
  out.buildings.push({ x: b.cx, y: b.h/2, z: b.cz, yaw: b.yaw, sx: b.d, sy: b.h,
    sz: b.w, color, style: office ? 0 : 9 });
  if (RENDER.buildingDetail < 1) return;
  const rail = new Color(office ? 0xa5cddd : 0x7faaba);
  for (let y = FLOOR; y < b.h - 0.1; y += FLOOR) {
    box(0, y, 0.32, b.w*0.95, 0.24, 0.75, trim);
    if (!office || y > b.h - 2*FLOOR) box(0, y + 0.55, 0.68, b.w*0.95, 0.9, 0.1, rail);
  }
  roof(out, b, trim);
}

// A continuous striped fascia bends through a quarter circle between the two sign faces.
function billboard(out: CityBatches, b: PlannedBuilding, end: PlannedBuilding, paint: Color) {
  const cream = new Color(0xfff6d6), blue = new Color(0x135caa), gold = new Color(0xffc526);
  const bands = [
    { y: 5.7, h: 0.8, color: blue }, { y: 6.35, h: 0.5, color: gold },
    { y: 10.6, h: 8, color: paint }, { y: 14.85, h: 0.5, color: cream },
    { y: 15.5, h: 0.8, color: blue },
  ];
  for (const side of [b, end]) {
    const { point, box } = frontage(out, side);
    for (const { y, h, color } of bands) box(0, y, 1.2, side.w, h, 2.44, color);
    out.buildings.push({ ...point(0, 10.6, 2.48), yaw: side.yaw + Math.PI/2,
      sx: side.w - 0.24, sy: 3.2, sz: 0.18, color: paint, style: 11 });
  }
  const { point } = frontage(out, b);
  const step = Math.PI/16;
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5)*step;
    // Painted rising sun, continuous across the curved return.
    const height = 5.6*Math.sqrt(1 - ((i - 3.5)/4)**2);
    out.containers.push({ ...point(b.w/2 + 2.44*Math.sin(a), 10.6, 2.44*Math.cos(a)),
      yaw: b.yaw - a, sx: 0.08, sy: height, sz: 0.47, color: gold });
    for (const { y, h, color } of bands) {
      out.containers.push({ ...point(b.w/2 + 2.2*Math.sin(a), y, 2.2*Math.cos(a)),
        yaw: b.yaw - a, sx: 0.44, sy: h, sz: 4.84*Math.tan(step/2), color });
    }
  }
}

function plaza(out: CityBatches, b: PlannedBuilding, paint: Color, trim: Color) {
  const { point, box } = frontage(out, b);
  box(0, 0.04, 6.5, 18, 0.18, 13, new Color(0xe3d6bb));
  for (const side of [-1, 1]) {
    for (const v of [3, 6, 9]) box(side*3.3, 2.3, v, 0.32, 4.5, 0.32, trim);
    box(side*3.3, 4.55, 5, 0.5, 0.58, 10, paint);
    box(side*3.3, 0.14, 6.5, 0.4, 0.04, 13, trim);
  }
  for (let i = 0; i < 7; i++) {
    box(i-3, 5.55 - (i-3)**2*0.1, 5, 1, 0.34, 10, i%2 ? trim : paint);
  }
  out.buildings.push({ ...point(0, 4.8, 10.1), yaw: b.yaw + Math.PI/2,
    sx: 7.4, sy: 1.9, sz: 0.36, color: paint, style: 10 });
  for (const [u, v] of [[-6, 4], [-6, 10], [6, 9]]) {
    const p = point(u, 0.13, v);
    emitStreetTree(out, p.x, p.y, p.z, b.yaw, 1.35);
  }
}

export function emitShop(out: CityBatches, b: PlannedBuilding) {
  const tint = new Color(pick(rules.palette, (b.seed * 13) % 1));
  const paint = new Color(BUSINESSES[b.business!.type].color);
  const trim = new Color(0xfffaf0);
  for (const base of [true, false]) {
    const sy = base ? FLOOR + 0.04 : b.h - FLOOR;
    out.buildings.push({ x: b.cx, y: b.y0 + (base ? -0.04 : FLOOR) + sy/2, z: b.cz,
      yaw: b.yaw, sx: b.d, sy, sz: b.w, color: tint, style: base ? { face: 'display', index: b.business!.type } : 9 });
  }
  store(out, b, paint, trim);
  if (RENDER.buildingDetail >= 1) {
    middle(out, b, paint, trim);
    roof(out, b, trim);
    furniture(out, b, paint, trim);
  }
  // Turn the retail frontage around the +t end of the same footprint.
  if (b.shop === 'corner') {
    const end = { ...b, tx: b.nx, tz: b.nz, nx: -b.tx, nz: -b.tz,
      yaw: Math.atan2(b.nx, b.nz), w: b.d, d: b.w };
    store(out, end, paint, trim);
    middle(out, end, paint, trim);
    if (b.corner === 'billboard') billboard(out, b, end, paint);
    else plaza(out, b, paint, trim);
  }
}

/** Span-local X crosses the road. Only the two reserved piers extend below the deck. */
export function emitAkibaCrossing(out: CityBatches, o: PlannedOverhead) {
  const { x, z, y0, yaw, rx, rz, leftPier, rightPier, clearanceY } = o.span;
  const deck = y0 + clearanceY;
  const width = leftPier + rightPier;
  const mid = (rightPier - leftPier)/2;
  const box = (u: number, y: number, v: number, sx: number, sy: number, sz: number, color: Color) =>
    out.containers.push({ x: x + rx*u + rz*v, y, z: z + rz*u - rx*v, yaw, sx, sy, sz, color });
  const concrete = new Color(0xdad5c9), cream = new Color(0xfff9e8), steel = new Color(0x445367);
  const blue = new Color(0x1265b8), glass = new Color(0x183e5b), gold = new Color(0xffc225);
  const rail = o.kind === 'monorail';
  for (const u of [-leftPier, rightPier]) {
    box(u, y0 + clearanceY/2, 0, rail ? 1.8 : 1.2, clearanceY, 2.4, concrete);
    box(u, deck - 0.6, 0, 3.8, 1.2, 4.2, concrete);
    box(u, deck - 0.1, 0, 3, 0.4, 4.4, steel);
  }
  if (rail) {
    const span = width + 16;
    box(mid, deck + 0.72, 0, span, 1.5, 3.8, concrete);
    box(mid, deck + 1.47, 0, span, 0.32, 4.9, cream);
    for (const side of [-1, 1]) {
      box(mid, deck + 1.88, side*2.28, span, 0.56, 0.28, concrete);
      box(mid, deck + 1.72, side*0.78, span, 0.2, 0.14, steel);
    }
    for (let car = -1; car <= 1; car++) {
      const u = mid + car*12.3, y = deck + 3.75;
      box(u, y, 0, 12, 3.1, 2.98, cream);
      box(u, y - 1.78, 0, 10.8, 0.48, 2.36, steel);
      box(u, y + 1.75, 0, 6.8, 0.42, 2.2, concrete);
      box(u, y - 0.85, 0, 12.02, 0.46, 3.04, blue);
      box(u, y - 0.5, 0, 12.02, 0.18, 3.05, gold);
      box(u, y + 1.42, 0, 12.02, 0.2, 3.04, blue);
      for (const dx of [-5, -3.2, -1.1, 1.1, 3.2, 5]) {
        const door = Math.abs(dx) === 3.2;
        if (door) box(u + dx, y, 0, 1.54, 2.72, 3.01, concrete);
        box(u + dx, y + 0.45, 0, door ? 1.16 : 1.8, 1.31, 3.06, glass);
        if (door) box(u + dx, y, 0, 0.07, 2.68, 3.09, steel);
      }
      if (car) box(u + car*6, y + 0.45, 0, 0.08, 1.52, 2.76, glass);
    }
    return;
  }

  // Covered gallery with a raised translucent-looking clerestory and two signed faces.
  box(mid, deck, 0, width + 2, 0.6, 4, cream);
  box(mid, deck + 1.85, 0, width + 1, 3.1, 3.55, new Color(0x72b8cb));
  for (let i = 0; i <= 12; i++) box(mid + width*(i/12 - 0.5), deck + 1.85, 0, 0.18, 3.1, 3.76, cream);
  for (let i = -3; i <= 3; i++) {
    box(mid, deck + 4.1 - i*i*0.085, i*0.64, width + 2.3, 0.42, 0.65, i%2 ? cream : blue);
  }
  for (const side of [-1, 1]) {
    box(mid, deck + 0.42, side*2, width + 2, 0.96, 0.24, blue);
    box(mid, deck + 0.95, side*2, width + 2, 0.13, 0.25, gold);
    for (const u of [-10, 10]) {
      box(mid + u, deck + 1.85, side*2, 3, 2.28, 0.26, gold);
      for (const dy of [-0.45, 0, 0.45]) box(mid + u, deck + 1.85 + dy, side*2.15, 2 - Math.abs(dy)*2, 0.3, 0.1, cream);
    }
    out.buildings.push({ x: x + rx*mid + rz*side*2.15, y: deck + 1.85, z: z + rz*mid - rx*side*2.15,
      yaw, sx: 15, sy: 3.25, sz: 0.42, color: blue, style: 10 });
  }
}

export function emitPole(out: CityBatches, p: PlannedPole) {
  const { x, z, yaw, from } = p;
  out.containers.push({ x, z, y: 4.96, yaw, sx: 0.23, sy: 10, sz: 0.23, color: new Color(0x879499) });
  out.dark.push({ x, z, y: 9.6, yaw, sx: 1.55, sy: 0.13, sz: 0.16 });
  if (Math.sin(x*2 + z*3) > 0.2) {
    out.containers.push({ x: x + Math.cos(yaw)*0.39, z: z - Math.sin(yaw)*0.39,
      y: 7.9, yaw, sx: 0.62, sy: 1.12, sz: 0.64, color: new Color(0x475360) });
  }
  if (!from) return;
  const cable = new Color(0x151e28);
  for (const offset of [-0.65, 0, 0.65]) {
    const point = (t: number) => ({
      x: from.x + (x-from.x)*t + (Math.cos(from.yaw)*(1-t) + Math.cos(yaw)*t)*offset,
      z: from.z + (z-from.z)*t - (Math.sin(from.yaw)*(1-t) + Math.sin(yaw)*t)*offset,
      y: 9.65 - 4*t*(1-t)*(1.25 + offset*0.3),
    });
    for (let i = 0; i < 4; i++) rod(out, point(i/4), point((i+1)/4), 0.094, cable);
  }
}
