import { hashUnit } from './cityPlanning';
import type { StartArea } from '../track/route';
// Akiba and boulevard kit. All parts use the city's shared instanced geometry and materials.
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
  const { type, slot } = b.business!;
  const { layout, board, frontage: style } = BUSINESSES[type];
  const depth = layout === 'band' ? 0.68 : layout === 'hanging' ? 1.14 : 1.55 + b.seed * 0.22;
  const side = b.seed < 0.5 ? -1 : 1;
  const door = side * (w / 2 - 1.17);
  const glass = new Color(0x254659);
  const warmWood = new Color(0x5b3724);
  const brick = new Color(0x8a4838);
  const steel = new Color(0x5d6a78);

  // Distinct ground-floor architectural treatments per store category
  if (style === 'norenTimber') {
    // Traditional wooden pilasters, koshi lattice mullions & tiled projecting eave (hisashi)
    for (const s of [-1, 1]) box(s * (w / 2 - 0.16), 1.65, 0.14, 0.34, 3.3, 0.34, warmWood);
    box(door, 1.32, 0.08, 1.52, 2.64, 0.18, glass);
    for (let k = -2; k <= 2; k++) {
      const lx = -side * 0.9 + k * ((w - 2.6) / 6);
      box(lx, 1.5, 0.20, 0.08, 2.35, 0.14, warmWood);
    }
    // Stepped dark slate eave roof + hanging cloth noren valance
    box(0, 3.16, depth * 0.45, w + 0.2, 0.24, depth * 0.95, new Color(0x2a333e));
    box(0, 3.34, depth * 0.25, w + 0.1, 0.20, depth * 0.55, new Color(0x2a333e));
    for (let i = -2; i <= 2; i++) {
      box(i * (w / 5.4), 2.62, depth * 0.85, w / 6.2, 0.78, 0.08, paint);
    }
  } else if (style === 'shutterGarage') {
    // Wide open industrial steel bay with ribbed shutter box, gooseneck frame & hazard kickplate
    for (const s of [-1, 1]) box(s * (w / 2 - 0.22), 1.65, 0.16, 0.44, 3.3, 0.42, steel);
    box(0, 3.05, 0.28, w, 0.62, 0.56, steel);
    box(0, 2.74, 0.30, w - 0.4, 0.12, 0.58, paint);
    box(door, 1.32, 0.08, 1.56, 2.64, 0.18, glass);
    box(0, 0.16, 0.22, w - 0.3, 0.32, 0.36, trim);
  } else if (style === 'brickArch') {
    // Masonry piers, recessed transom arch header & timber shop plinth
    for (const s of [-1, 1]) box(s * (w / 2 - 0.24), 1.65, 0.16, 0.48, 3.3, 0.38, brick);
    box(0, 3.12, 0.18, w, 0.44, 0.42, brick);
    box(0, 2.86, 0.22, w - 0.2, 0.12, 0.46, new Color(0xd8cbb4));
    box(door, 1.32, 0.08, 1.52, 2.64, 0.18, glass);
    box(-side * 0.9, 0.28, 0.22, w - 2.3, 0.56, 0.44, warmWood);
    box(0, 3.05, depth * 0.52, w - 0.2, 0.18, depth * 0.85, paint);
  } else if (style === 'neonArcade') {
    // Stepped cantilevered high-tech portal frame with glowing side fins
    for (const s of [-1, 1]) {
      box(s * (w / 2 - 0.18), 1.7, 0.24, 0.36, 3.4, 0.62, trim);
      out.glow.push({ ...point(s * (w / 2 - 0.18), 1.7, 0.58), yaw: b.yaw, sx: 0.12, sy: 2.9, sz: 0.12, color: paint });
    }
    box(0, 3.18, depth * 0.5, w + 0.18, 0.36, depth, trim);
    box(0, 2.94, depth - 0.05, w + 0.12, 0.18, 0.16, paint);
    box(door, 1.32, 0.08, 1.64, 2.64, 0.18, glass);
  } else if (style === 'cornerGlass') {
    // Clean modern brushed-steel mullioned showroom canopy
    for (const s of [-1, 1]) box(s * (w / 2 - 0.14), 1.6, 0.10, 0.26, 3.2, 0.26, steel);
    box(door, 1.32, 0.08, 1.56, 2.64, 0.18, glass);
    box(door, 1.22, 0.19, 1.48, 0.09, 0.08, steel);
    box(0, 3.10, depth * 0.48, w, 0.20, depth * 0.96, steel);
    box(0, 2.94, depth * 0.92, w, 0.28, 0.14, paint);
  } else {
    // awningTerrace: classic striped fabric cafe/florist awning & recessed door surround
    for (const s of [-1, 1]) box(s * (w / 2 - 0.15), 1.6, 0.05, 0.28, 3.2, 0.22, trim);
    box(door, 1.32, 0.08, 1.56, 2.64, 0.18, glass);
    box(door, 1.22, 0.19, 1.48, 0.095, 0.08, trim);
    for (const dx of [-0.82, 0.82]) box(door + dx, 1.35, 0.26, 0.14, 2.7, 0.55, trim);
    box(-side * 0.9, 0.19, 0.22, w - 2.25, 0.38, 0.51, paint);
    box(0, 3.12, depth / 2, w, 0.18, depth, paint);
    box(0, 2.92, depth - 0.09, w, 0.42, 0.13, paint);
    box(0, 2.72, depth - 0.08, w, 0.055, 0.14, trim);
    for (let i = -3; i <= 3; i++) {
      box((w * i) / 8, 2.96, depth + 0.02, w / 16, 0.32, 0.08, new Color(0xf4ead8));
      box((w * i) / 8, 3.24, depth / 2, w / 16, 0.07, depth, new Color(0xf4ead8));
    }
  }

  const [scale, height, projection] = board;
  const width = scale * w;
  const yBoard = 3.28 + height / 2;
  if (layout === 'hanging') {
    for (const u of [-width / 3, width / 3]) box(u, 4.47, projection / 2, 0.08, 0.56, projection, glass);
  }
  box(0, yBoard, projection / 2, width, height, projection, trim);
  out.buildings.push({
    ...point(0, yBoard, projection + 0.08),
    yaw: b.yaw + Math.PI / 2,
    sx: width - 0.1,
    sy: height - 0.1,
    sz: 0.12,
    color: paint,
    style: { face: 'board', index: slot },
  });
  if (b.corner || b.seed < 0.24) return;

  const u = (b.seed < 0.6 ? 1 : -1) * (w / 2 - 0.54);
  const h = Math.min(b.h - 5, 6 + ((b.seed * 11) % 1) * 3);
  const y = 5 + h / 2;
  box(u, y, 0.9, 0.24, h + 0.18, 1.8, trim);
  out.buildings.push({
    ...point(u, y, 0.9),
    yaw: b.yaw,
    sx: 1.72,
    sy: h,
    sz: 0.42,
    color: paint,
    style: { face: 'blade', index: slot },
  });
}

function middle(out: CityBatches, b: PlannedBuilding, paint: Color, trim: Color) {
  const { box } = frontage(out, b);
  const width = b.w * (b.shop === 'bay' ? 0.54 : 0.62);
  for (let y = b.corner === 'billboard' ? 5*FLOOR : 2*FLOOR; y < b.h - 0.1; y += FLOOR) {
    const variant = Math.floor(b.seed*113 + y/FLOOR) % 5;
    if ((b.shop === 'bay') !== (variant === 0)) {
      if (variant === 2) box(-width*0.37, y+1.6, 0.44, width*0.19, 1.72, 0.09, trim);
      box(0, y + 1.6, 0.18, width, 1.85, 0.4, new Color(0x53819a));
      box(0, y + 2.57, 0.24, width + 0.16, 0.13, 0.54, trim);
      box(0, y + 0.65, 0.24, width + 0.16, 0.18, 0.54, paint);
      for (const side of [-1, 1]) box(side*width/5, y + 1.6, 0.42, 0.09, 1.73, 0.11, trim);
    } else {
      if (variant === 1) {
        box(-width*0.28, y+0.85, 0.39, 0.58, 1.2, 0.5, new Color(0x438455));
      } else if (variant === 3) {
        box(width*0.26, y+1.46, 0.23, 1, 0.7, 0.42, trim);
        box(width*0.26, y+1.46, 0.50, 0.75, 0.44, 0.09, new Color(0x516774));
      }
      box(0, y + 0.12, 0.43, width, 0.24, 0.92, trim);
      box(0, y + 0.6, 0.82, width, 0.8, 0.12, trim);
      box(0, y + 1.05, 0.82, width, 0.12, 0.14, paint);
      for (const side of [-1, 1]) box(side*(width/2 - 0.07), y + 0.6, 0.34, 0.14, 0.76, 0.74, trim);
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
  const trim = new Color(0xd0d8e2);
  const color = new Color(pick(rules.palette, b.seed*13 % 1));
  const { box } = frontage(out, b);
  const office = b.midrise === 'office';
  out.buildings.push({ x: b.cx, y: b.h/2, z: b.cz, yaw: b.yaw, sx: b.d, sy: b.h,
    sz: b.w, color, style: office ? 0 : 9 });
  if (RENDER.buildingDetail < 1) return;
  const rail = new Color(office ? 0x6b8ca2 : 0x5c768a);
  for (let y = FLOOR; y < b.h - 0.1; y += FLOOR) {
    box(0, y, 0.32, b.w*0.95, 0.24, 0.75, trim);
    if (!office || y > b.h - 2*FLOOR) box(0, y + 0.55, 0.68, b.w*0.95, 0.9, 0.1, rail);
  }
  roof(out, b, trim);
}

// A continuous striped fascia bends through a quarter circle between the two sign faces.
function billboard(out: CityBatches, b: PlannedBuilding, end: PlannedBuilding, paint: Color) {
  const cream = new Color(0xd8e0ea), blue = new Color(0x0f2547), gold = new Color(0xffc526);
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
  box(0, 0.04, 6.5, 18, 0.18, 13, new Color(0x848e9c));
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
  const trim = new Color(0xc8d1dc);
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
  const concrete = new Color(0x9ca6b2), cream = new Color(0xd4dce6), steel = new Color(0x445367);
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

// Boulevard. The podium follows the lot boundary, with a narrower glazed shaft above.
const ivory = new Color(0xdce4ee), bronze = new Color(0xb28658), glass = new Color(0x68a6c2);
const navy = new Color(0x101b38), cyan = new Color(0x00e5ff), pink = new Color(0xff246a);
const raceColors = [navy, cyan, pink, new Color(0xffda28), ivory];

type TowerLook = {
  style: 15 | 16 | 17 | 18 | 19;
  mass: 'straight' | 'setback' | 'double' | 'chamfer' | 'round';
  top: 'step' | 'fin' | 'lattice' | 'garden' | 'pad' | 'spire' | 'plain';
};

// Pick two well-separated curved silhouettes in the central cluster. The rest
// use a coprime walk over the 20 cladding/massing combinations on conflict.
export function towerLooks(buildings: PlannedBuilding[], area: StartArea) {
  const towers = buildings.filter(b => b.tower);
  const hero = (b: PlannedBuilding) => b.cx === area.meet.hero[0] && b.cz === area.meet.hero[1];
  const round: PlannedBuilding[] = [];
  const candidates = towers.filter(b => !hero(b) && b.cz < area.skyline.cluster &&
    area.lots.some(([x,z]) => x===b.cx && z===b.cz) &&
    Math.min(b.w,b.d) >= 17 && b.h >= 24*FLOOR);
  for (const b of candidates.sort((a,b) => a.seed-b.seed)) {
    if (round.every(o => Math.hypot(o.cx-b.cx,o.cz-b.cz)>65)) round.push(b);
    if (round.length === 2) break;
  }
  const looks = new Map<PlannedBuilding,TowerLook>();
  const masses = ['straight','setback','double','chamfer'] as const;
  const styles = [15,16,17,18,19] as const;
  for (const b of towers) {
    const neighbours: TowerLook[] = [];
    for (const [other,look] of looks) {
      if (Math.hypot(b.cx-other.cx,b.cz-other.cz)<48) neighbours.push(look);
    }
    if (b.plainRoof) {
      const lowMasses = b.h < 9 * FLOOR ? (['straight', 'chamfer'] as const) : (['straight', 'setback', 'chamfer'] as const);
      let picked: TowerLook | undefined;
      for (const strict of [true, false]) {
        for (let i = 0; i < 15 && !picked; i++) {
          const id = (Math.floor(hashUnit(b.cx, b.cz, 221) * 15) + 7 * i) % 15;
          const mass = lowMasses[id % lowMasses.length];
          const style = styles[Math.floor(id / lowMasses.length) % 5];
          if (strict ? neighbours.some(n => n.style === style) : neighbours.some(n => n.mass === mass && n.style === style)) continue;
          picked = { mass, style, top: 'plain' };
        }
        if (picked) break;
      }
      looks.set(b, picked ?? { mass: lowMasses[0], style: styles[Math.floor(b.seed * 5) % 5], top: 'plain' });
      continue;
    }
    const crowns = b.row ? ['step','fin','lattice'] as const : ['step','garden','pad'] as const;
    for (let i=0;i<20;i++) {
      const id = (Math.floor(hashUnit(b.cx,b.cz,221)*20)+7*i)%20;
      const mass = round.includes(b) ? 'round' : masses[Math.floor(id/5)];
      const style = mass === 'round' ? (round[0]===b ? 18 : 19) : styles[id%5];
      if (neighbours.some(n => n.mass===mass && n.style===style)) continue;
      const start = Math.floor(b.seed*crowns.length);
      const top = hero(b) ? 'spire' : [0,1,2].map(k => crowns[(start+k)%3])
        .find(roof => !neighbours.some(n => n.style===style && n.top===roof));
      if (!top) continue;
      looks.set(b,{mass,style,top});
      break;
    }
  }
  return looks;
}

export function emitTower(out: CityBatches, b: PlannedBuilding, area: StartArea, look: TowerLook) {
  const { cx: x, cz: z, yaw, w, d, h, seed } = b;
  const { mass, top, style } = look;
  const hotel = b.tower === 'hotel';
  const stone = new Color(0xe0e6ee).lerp(new Color(0xa6b0be),hashUnit(x,z,222)*0.72);
  const rawLobby = (2 + Math.floor(seed*4))*FLOOR;
  const lobby = top === 'plain' ? Math.min(rawLobby, Math.max(FLOOR, Math.floor(h / FLOOR / 3) * FLOOR)) : rawLobby;
  const trim = hotel ? bronze : new Color(0xd6e0e4);
  const { box } = frontage(out, b);
  out.buildings.push({ x, y: lobby/2, z, yaw, sx: d, sy: lobby, sz: w, color: stone, style: hotel ? 16 : 15 });
  // Only the authored lots have a forecourt for projecting canopies and murals.
  if (!b.row && area.lots.some(([u,v]) => x===u && z===v)) {
    const mural = area.meet.murals.find(([u,v]) => x===u && z===v);
    // The two event displays occupy the whole mural frontage.
    if (mural && z!==78 && z!==106) {
      const p = frontage(out,b).point(0,(lobby+4.95)/2,0.38);
      out.buildings.push({...p, yaw:b.nx>0 ? -Math.PI/2 : Math.PI/2,
        sx:w*0.98, sy:lobby-5, sz:0.1, color:ivory, style:([20,21,22] as const)[mural[2]]});
    }
    box(0, 2.4, 0.09, w*0.94, 4.8, 0.25, glass);
    for (let i = -3; i <= 3; i++) box(i*w*0.156, 2.5, 0.3, 0.42, 5, 0.6, stone);
    box(0, 4.8, 1.5, w*0.56, 0.48, 3.4, trim);
    box(0, 4.53, 1.5, w*0.55, 0.12, 3.2, navy);
    for (const i of [-1, 1]) box(i*w*0.24, 2.24, 2.7, 0.22, 4.48, 0.22, trim);
    box(0, lobby-0.25, 0.14, w, 0.5, 0.4, trim);
  }
  const round = mass === 'round';
  const batch = round ? out.cylinders : mass === 'chamfer' ? out.chamfered : out.buildings;
  const cap = top === 'plain' ? 0.8 : top === 'garden' || top === 'pad' ? 1 : 5;
  const height = h-lobby-cap;
  const tiers = mass === 'double' ? 3 : mass === 'setback' ? 2 : 1;
  const shoulder = 0.5+0.2*hashUnit(x,z,223);
  let sx = round ? Math.min(w,d)*0.75 : d*0.89;
  let sz = round ? sx : w*(hotel ? 0.91 : 0.85);
  let base = lobby;
  for (let i=0;i<tiers;i++) {
    const end = i===tiers-1 ? h-cap : lobby+height*(i===0 ? shoulder : 0.83);
    if (i>0) {
      out.containers.push({x,y:base-0.22,z,yaw,sx:sx+0.3,sy:0.44,sz:sz+0.3,color:trim});
      sx *= 0.78;
      sz *= 0.81;
    }
    batch.push({x,y:(base+end)/2,z,yaw,sx,sy:end-base,sz,color:stone,style});
    base = end;
  }
  if (round) {
    batch.push({x,y:base+0.4,z,yaw,sx,sy:0.8,sz,color:trim,style:15});
  } else {
    out.containers.push({x,y:base+0.4,z,yaw,sx:sx+0.35,sy:0.8,sz:sz+0.35,color:trim});
  }
  if (top === 'lattice') {
    out.trusses.push({x,y:base+2.9,z,yaw,sx:sx*0.86,sy:4.2,sz:sz*0.86});
    out.containers.push({x,y:h,z,yaw,sx:sx*0.9,sy:0.42,sz:sz*0.9,color:ivory});
  } else if (top === 'fin') {
    for (const side of [-1,1]) {
      const u = side*sz*0.31;
      out.containers.push({x:x+b.tx*u,y:base+2.75,z:z+b.tz*u,yaw,sx:sx*0.68,sy:4.5,sz:0.56,color:trim});
      out.glow.push({x:x+b.tx*u,y:h,z:z+b.tz*u,yaw,sx:sx*0.69,sy:0.28,sz:0.6,color:ivory});
    }
  } else if (top === 'step' || top === 'spire') {
    batch.push({ x, y: base+2.9, z, yaw, sx: sx*0.74, sy: 4.2, sz: sz*0.74, color: stone, style: 15 });
    if (top === 'spire') {
      out.containers.push({x,y:h+9,z,yaw,sx:1.1,sy:18,sz:1.1,color:ivory});
      out.containers.push({x,y:h+22,z,yaw,sx:0.45,sy:8,sz:0.45,color:bronze});
    }
  } else if (top === 'garden') {
    for (const side of [-1,1]) {
      const u = side*sz*0.29;
      emitStreetTree(out,x+b.tx*u,h-cap+0.84,z+b.tz*u,yaw,0.85);
    }
  } else if (top === 'plain') {
    // Plain flat roof with parapet coping only; skyway roof kit sits at y = h.
  } else {
    const size = Math.min(sx,sz)*0.78;
    const y = h-cap+0.9;
    out.containers.push({x,y,z,yaw,sx:size,sy:0.18,sz:size,color:navy});
    for (const i of [-1,1]) out.containers.push({x:x+b.tx*i*size*0.2,y:y+0.1,z:z+b.tz*i*size*0.2,
      yaw,sx:size*0.68,sy:0.04,sz:0.1*size,color:ivory});
    out.containers.push({x,y:y+0.12,z,yaw,sx:size*0.1,sy:0.04,sz:0.42*size,color:ivory});
  }
}

function painted(out: CityBatches) {
  return (x: number, y: number, z: number, sx: number, sy: number, sz: number, color: Color, yaw = 0) =>
    out.containers.push({ x, y, z, sx, sy, sz, color, yaw });
}

function emitConcourse(out: CityBatches, area: StartArea) {
  const box = painted(out);
  const [fx,fz] = area.meet.flagger;
  box(fx,0.46,fz,1.46,0.92,1.65,navy);
  const [sx,sz] = area.stand;
  const steel = new Color(0x76869c);
  for (let row=0;row<3;row++) {
    const x = sx+3.1-row*1.6, h = 1.35+row*1.72;
    box(x,h-0.1,sz,1.6,0.2,64.8,bronze);
    box(x+0.77,h+1,sz,0.075,0.075,64.8,steel);
    for (let i=0;i<=12;i++) {
      const z = sz-32.4+i*5.4;
      box(x+0.77,(h+1)/2,z,0.105,h+1,0.105,steel);
      if (i===12) continue;
      rod(out,{x:x+0.75,y:0.15,z},{x:x+0.75,y:h,z:z+5.4},0.09,steel);
      if (row===0 && i%3!==2) {
        out.buildings.push({x:x+0.81,y:1.17,z:z+2.7,yaw:Math.PI/2,sx:5.32,sy:1.36,sz:0.06,
          color: i%2 ? pink : navy, style: i%2 ? 14 : 13});
      }
      if (row===2 && i%2===0) {
        box(x-0.7,4,z,0.12,8,0.12,steel);
        box(x-0.7,7.35,z+1.22,0.12,1.26,2.45,raceColors[i%5]);
      }
    }
  }
  const [x,z] = area.portal;
  out.buildings.push({ x,y:7.5,z:z+0.73,yaw:0,sx:4.6,sy:1.44,sz:0.17,color:navy,style:13 });
  for (const [u,v] of area.meet.tents) {
    for (const a of [-1,1]) for (const b of [-1,1]) box(u+a*1.8,1.5,v+b*2.12,0.1,3,0.1,steel);
    box(u,1,v,1.3,1.8,3.6,navy);
    out.buildings.push({x:u-Math.sign(u)*1.88,y:2.78,z:v,sx:4.65,sy:0.8,sz:0.1,
      yaw:-Math.sign(u)*Math.PI/2,style:u<0 ? 14 : 13,color:navy});
  }
  const [bx,bz] = area.meet.booth;
  box(bx-1.1,0.3,bz,1.1,0.6,3.9,steel);
  for (const side of [-1,1]) box(bx,1.9,bz+side*2.7,1.2,3.8,1.35,navy);
  box(bx,0.86,bz,1.6,1.6,4,pink);
  box(bx,1.69,bz,1.8,0.14,4.2,navy);
  for (const dz of [-1,1]) box(bx,1.8,bz+dz,0.75,0.1,0.75,steel);
  const [tx,tz] = area.meet.truck;
  box(tx,2.02,tz-0.8,2.6,2.82,5,ivory);
  box(tx,1.62,tz+2.38,2.5,2.1,1.58,pink);
  box(tx,2.16,tz+2.48,2.52,0.83,1.48,glass);
  box(tx+1.31,2.08,tz-0.8,0.05,1.47,4,navy);
  box(tx+1.6,1.42,tz-0.8,0.72,0.15,4,bronze);
  for (let i=0;i<12;i++) box(tx+1.86,2.94,tz-3+i*0.4,1.2,0.22,0.4,i%2 ? pink : ivory);
  for (const [u,v] of area.meet.cabinets) {
    box(u,1,v,0.94,1.94,1.36,steel);
    for (let i=0;i<14;i++) box(u-Math.sign(u)*0.48,0.63+i*0.09,v+Math.sin(i*5)*0.42,0.04,0.12,0.25,raceColors[i%5],i%2 ? 0.1 : -0.1);
  }
  for (const [i,variant] of ([6,7,8,9,10,11] as const).entries()) {
    out.roadDecals.push({ x:i%2 ? 4.5 : -4.5, y:0.022, z:area.meet.gridZ+i*6, yaw:0, sx:3.55, sy:1, sz:5.2, variant });
  }
}

export function emitBoulevard(out: CityBatches, area: StartArea) {
  emitConcourse(out,area);
  const { street, crossing } = area;
  const box = painted(out);
  for (const side of [-1, 1]) {
    for (let z = street.from+4; z < street.to; z += 5) box(side*(street.lampX-0.35), 0.46, z, 0.18, 0.92, 0.18, navy);
    // Stone pier courses over the existing 2.2 m hammerhead shafts.
    for (let i = 0; i < 8; i++) box(side*crossing.pierX, 1.17+i*0.73, crossing.z, 2.46, 0.7, 2.46, ivory);
  }
  box(0, 7.65, crossing.z, 34, 0.34, 14, glass);
  box(0, 8.1, crossing.z+7.55, 34, 1.75, 0.64, navy);
  box(0, 7.18, crossing.z+7.55, 34, 0.14, 0.65, cyan);
  out.buildings.push({ x: 0, y: 8.1, z: crossing.z+7.93, yaw: 0, sx: 13, sy: 1.73, sz: 0.15, color: navy, style: 12 });

  // J1 southwest quadrant between the grid and the blocked west arm.
  const [cx,cz] = area.square;
  box(cx, 0.04, cz, 20, 0.2, 13, ivory);
  box(cx+3, 0.49, cz, 8, 0.7, 8, bronze);
  box(cx+3, 0.85, cz, 7.6, 0.08, 7.6, cyan);
  // Three folded sails on the reflecting pool.
  for (let i = -1; i <= 1; i++) {
    const x = cx+3+i*2, z = cz+i;
    const peak = { x: x+2, y: 12-i*2, z };
    rod(out, { x, y: 0.85, z }, peak, 1.2, i ? ivory : bronze);
    rod(out, { x: x-1, y: 6, z }, peak, 0.75, i ? glass : bronze);
  }
  for (const x of [-8, -4, 8]) emitStreetTree(out, cx+x, 0.14, cz-3, 0, 1.3);
}

export function emitPromenadeBridge(out: CityBatches, o: PlannedOverhead) {
  const box = painted(out);
  const { z, leftPier, rightPier } = o.span;
  const span = leftPier+rightPier+2;
  for (const x of [-leftPier, rightPier]) box(x, 5, z, 1.3, 10, 3.8, ivory);
  box(0, 10, z, span, 0.55, 4.6, ivory);
  box(0, 14, z, span, 0.38, 4.6, ivory);
  box(0, 12, z-1.8, span, 3.6, 0.18, glass);
  for (let x = -12; x <= 12; x += 6) {
    rod(out, { x, y: 13.7, z: z+1.92 }, { x: x+1.1, y: 11.6, z: z+1.92 }, 0.12, ivory);
  }
  for (let x = -15; x <= 15; x += 3) box(x, 12, z, 0.17, 3.72, 4.15, ivory);

  box(0, 10.86, z+2, span, 1.15, 0.08, new Color(0x99cbd6));
  box(0, 11.48, z+2, span, 0.09, 0.12, ivory);
}
