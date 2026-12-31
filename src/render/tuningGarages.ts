import * as THREE from 'three';
import { BRANDS, CREWS } from '../car/crews';
import type { NetworkRoute } from '../track/NetworkRoute';
import { createSection } from '../track/route';
import type { NetworkCityPlan, PlannedBuilding } from './cityPlanning';
import { FLOOR } from './districts';
import { GROUND_Y, Harbour, harbourMesh } from './harbourArt';
import type { DisplayCar } from './meetCars';

const [apex, red, pixel] = CREWS;
const [tyres, parts, optics, power, , auto] = BRANDS;
const charcoal = 0x242a34;
const steel = 0x3b4554;
const silver = 0xd4dae3;
const white = 0xf2f6fa;
const glassTint = 0x5fb8d9;
const css = (hex: number) => '#' + hex.toString(16).padStart(6, '0');

export interface SupportCheck {
  site: 'redshift' | 'pixel' | 'apex';
  label: string;
  carY: number;
  supportTopY: number;
  x: number;
  z: number;
}

export interface TuningGaragesData {
  staticAtlas: ReturnType<Harbour['finish']>;
  glassGeo: THREE.BufferGeometry;
  shutterGeo: THREE.BufferGeometry;
  signGeo: THREE.BufferGeometry;
  rubberGeo: THREE.BufferGeometry;
  cars: DisplayCar[];
  supportChecks: SupportCheck[];
}

export function pixelShop(plan: NetworkCityPlan): PlannedBuilding | undefined {
  return plan.buildings.find(b => b.shop === 'bay' && b.w >= 9 && b.d >= 6);
}

export function apexLab(plan: NetworkCityPlan): PlannedBuilding | undefined {
  const isCandidate = (b: PlannedBuilding) =>
    b.kind === 'building' && b.row === 0 && !b.shop && !b.tower && !b.midrise && b.w >= 20 && b.d >= 10;
  return plan.buildings.find(b => isCandidate(b) && b.cx > 335 && b.cx < 370 && b.cz > -35 && b.cz < -15)
    ?? plan.buildings.find(b => isCandidate(b) && b.cx > 410 && b.cx < 460 && b.cz > -130 && b.cz < -40);
}

export function garageSites(plan: NetworkCityPlan) {
  const px = pixelShop(plan);
  const ax = apexLab(plan);
  const replaced = new Set<PlannedBuilding>();
  if (px) replaced.add(px);
  if (ax) replaced.add(ax);
  return { pixel: px, apex: ax, docksLot: plan.docks?.lots[1], replaced };
}

/** Pure shader-matched shutter bottom height (m) for Pixel Riot's right service bay. */
export function pixelShutterBottomY(time: number, low: boolean): number {
  if (low) return 3.55;
  const wave = 0.5 - 0.5 * Math.cos((time * Math.PI * 2) / 11.0);
  return 2.50 + 1.35 * wave;
}

function localToWorld(ox: number, oz: number, yaw: number, u: number, v: number) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return { x: ox + u * c + v * s, z: oz - u * s + v * c };
}

function addCar(
  cars: DisplayCar[],
  checks: SupportCheck[],
  site: SupportCheck['site'],
  label: string,
  ox: number, oz: number, yaw: number,
  u: number, v: number, carYaw: number,
  y: number, supportTopY: number,
  crew: typeof red | typeof pixel | typeof apex,
  modelId: NonNullable<DisplayCar['modelId']>,
  wing: DisplayCar['wing'],
) {
  const { x, z } = localToWorld(ox, oz, yaw, u, v);
  cars.push({ x, y, z, yaw: carYaw, crew, modelId, wing, groupKey: site });
  checks.push({ site, label, carY: y, supportTopY, x, z });
}

function drawPosterArt(c: CanvasRenderingContext2D, label: string): boolean {
  if (label === 'REDSHIFT MURAL') {
    c.fillStyle = '#1d151b'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#f52339';
    c.beginPath(); c.moveTo(0, 256); c.lineTo(190, 0); c.lineTo(290, 0); c.lineTo(100, 256); c.fill();
    c.fillStyle = '#ff8d16';
    c.beginPath(); c.moveTo(120, 256); c.lineTo(310, 0); c.lineTo(355, 0); c.lineTo(165, 256); c.fill();
    c.fillStyle = '#ffffff'; c.font = 'italic 900 78px Arial';
    c.fillText('REDSHIFT', 24, 128, 464);
    c.fillStyle = '#ffb870'; c.font = 'bold 28px Arial';
    c.fillText('KUROSHIO MOTOR WORKS  /  BAY 01-02', 24, 188, 464);
    return true;
  }
  if (label === 'PIXEL DYNO' || label === 'ECU 404') {
    c.fillStyle = '#120826'; c.fillRect(0, 0, 512, 256);
    c.strokeStyle = '#6227b8'; c.lineWidth = 2;
    for (let x = 32; x < 512; x += 48) { c.beginPath(); c.moveTo(x, 20); c.lineTo(x, 236); c.stroke(); }
    for (let y = 40; y < 256; y += 44) { c.beginPath(); c.moveTo(20, y); c.lineTo(492, y); c.stroke(); }
    c.strokeStyle = label === 'PIXEL DYNO' ? '#baff19' : '#ff28de'; c.lineWidth = 6;
    c.beginPath();
    c.moveTo(24, 210); c.lineTo(135, 175); c.lineTo(260, 108); c.lineTo(395, 58); c.lineTo(486, 46);
    c.stroke();
    c.fillStyle = '#ffffff'; c.font = 'bold 34px monospace';
    c.fillText(label === 'PIXEL DYNO' ? 'PIXEL RIOT // DYNO 404' : 'DIGITAL CUSTOMS // MAP B', 24, 46, 464);
    c.fillStyle = '#baff19'; c.font = 'bold 24px monospace';
    c.fillText(label === 'PIXEL DYNO' ? 'BOOST 1.65 BAR   9,200 RPM' : 'AFR 11.8   IGN +14°   OK', 24, 234, 464);
    return true;
  }
  if (label === 'APEX CFD' || label === 'APEX TELEMETRY') {
    c.fillStyle = '#071624'; c.fillRect(0, 0, 512, 256);
    c.strokeStyle = '#00eaff'; c.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      c.beginPath();
      c.moveTo(20, 72 + i * 26);
      c.bezierCurveTo(180, 72 + i * 26, 260, 42 + i * 18, 492, 62 + i * 22);
      c.stroke();
    }
    c.fillStyle = '#ffffff'; c.font = 'bold 34px Arial';
    c.fillText(label === 'APEX CFD' ? 'APEX//01  AERO LAB' : 'SHUTO TELEMETRY // 01', 24, 44, 464);
    c.fillStyle = '#6cf4ff'; c.font = 'bold 22px monospace';
    c.fillText(label === 'APEX CFD' ? 'CL -1.42   CD 0.27   BALANCE 48/52' : 'ALIGNMENT +0.02°   CAMBER -2.8°', 24, 234, 464);
    return true;
  }
  if (label === 'STICKER BOMB') {
    c.fillStyle = '#1b1130'; c.fillRect(0, 0, 512, 256);
    const cols = ['#ff28de', '#baff19', '#00eaff', '#ff8d16', '#f52339', '#ffffff'];
    for (let i = 0; i < 18; i++) {
      c.save();
      c.translate(40 + (i % 6) * 82, 42 + Math.floor(i / 6) * 76);
      c.rotate(((i % 5) - 2) * 0.16);
      c.fillStyle = cols[i % cols.length];
      c.fillRect(-38, -22, 76, 44);
      c.fillStyle = '#0e1320';
      c.font = '900 18px monospace';
      c.fillText(['404', 'RIOT', 'NAMI', 'APEX', 'KORU', 'RS'][i % 6], -26, 6, 52);
      c.restore();
    }
    return true;
  }
  if (label === 'SHUTTER') {
    c.fillStyle = '#2d1c4a'; c.fillRect(0, 0, 512, 256);
    for (let y = 0; y < 256; y += 16) {
      c.fillStyle = y % 32 === 0 ? '#402669' : '#351f58';
      c.fillRect(0, y, 512, 13);
    }
    c.fillStyle = '#baff19'; c.fillRect(0, 226, 512, 14);
    c.fillStyle = '#ff28de'; c.fillRect(0, 240, 512, 16);
    return true;
  }
  if (label === 'PIXEL SIGN') {
    c.fillStyle = '#1e0b3c'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#baff19'; c.fillRect(14, 16, 484, 10); c.fillRect(14, 230, 484, 10);
    c.fillStyle = '#ff28de'; c.font = '900 72px monospace';
    c.fillText('PIXEL RIOT', 28, 128, 456);
    c.fillStyle = '#ffffff'; c.font = 'bold 30px monospace';
    c.fillText('404  //  DIGITAL CUSTOMS', 28, 194, 456);
    return true;
  }
  return false;
}

function garageTile(c: CanvasRenderingContext2D, label: string) {
  c.fillStyle = '#fff';
  c.fillRect(0, 0, 512, 256);
  if (!label) return;
  if (drawPosterArt(c, label)) return;
  if (label === 'BAY 01' || label === 'BAY 02' || label === 'BAY 03' || label === 'BAY 04') {
    c.fillStyle = '#1f232c'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#f52339'; c.fillRect(0, 0, 512, 34);
    c.fillStyle = '#ff8d16'; c.fillRect(0, 222, 512, 34);
    c.fillStyle = '#ffffff'; c.textAlign = 'center'; c.font = '900 108px Arial';
    c.fillText(label, 256, 168, 440);
    c.textAlign = 'start';
    return;
  }
  const all = [...CREWS, ...BRANDS];
  const brand = all.find(b => b.name === label);
  if (!brand) return;
  c.fillStyle = css(brand.ink); c.fillRect(0, 0, 512, 256);
  c.fillStyle = css(brand.accent); c.fillRect(22, 24, 48, 8);
  c.font = 'bold 20px Arial'; c.fillText(brand.trade, 82, 36, 400);
  c.fillStyle = css(brand.primary); c.font = 'italic 900 96px Arial';
  c.fillText(brand.name, 24, 158, 464);
  c.fillStyle = css(brand.accent);
  for (let i = 0; i < 16; i++) c.fillRect(14 + i * 31, 214, 24, 18);
}

function buildRedshiftKuroshio(
  h: Harbour,
  cars: DisplayCar[],
  checks: SupportCheck[],
  lot: NonNullable<NetworkCityPlan['docks']>['lots'][number],
  low: boolean,
) {
  const [cx, cz, w, d, yaw, floors] = lot;
  const height = FLOOR * floors;
  const fx = cx + Math.sin(yaw) * (d / 2);
  const fz = cz + Math.cos(yaw) * (d / 2);
  h.at(fx, fz, yaw);

  // Dock apron slab under the workshop and its forecourt: open ground sits at GROUND_Y, so without
  // it the burnout marks and lineup cars (y = 0) would hover 15 cm up.
  h.box(0, GROUND_Y / 2, (6 - d) / 2, w, -GROUND_Y, d + 6, 0x8e9396);

  // Rear half + upper mezzanine + bay divider piers (keeping twin bays z = 0..-9.2 open).
  h.box(0, height / 2, -16.5, w, height, 15, charcoal);
  h.box(0, 7.4, -4.5, w, 5.0, 9.0, steel);
  h.box(0, height + 0.25, -d / 2, w + 0.8, 0.5, d + 0.8, 0x1a1e26);
  for (const u of [-33.3, -13.6, 0, 13.6, 33.3]) {
    h.box(u, 2.45, -4.5, 1.4, 4.9, 9.0, charcoal);
  }
  // Weathered industrial I-beam columns & orange header fascia.
  for (const u of [-12.6, -2.4, 2.4, 12.6]) {
    h.box(u, 2.45, -0.1, 0.35, 4.9, 0.4, red.primary);
    h.box(u, 4.7, -0.05, 0.5, 0.3, 0.48, red.accent);
  }
  h.box(0, 5.05, 0.2, 26, 0.35, 0.48, red.primary);
  h.panel(0, 7.3, 0.12, 26, 3.6, 'REDSHIFT MURAL');

  // Overhead ventilation ducts and warm work lights across both bays.
  for (const bayU of [-7.5, 7.5]) {
    h.box(bayU, 0.05, -4.5, 9.8, 0.1, 9.0, 0x303642);
    h.box(bayU, 4.55, -0.25, 9.2, 0.65, 0.55, 0x5d6775); // rolled shutter box
    for (let s = 0; s < 3; s++) h.box(bayU, 4.28 + s * 0.11, -0.22, 9.0, 0.05, 0.6, 0x8995a5);
    h.box(bayU, 4.48, -4.6, 0.58, 0.42, 8.2, 0x9aa4b2); // overhead air duct
    h.box(bayU, 4.22, -4.6, 8.2, 0.12, 0.32, 0xff9a44); // warm red-orange work light bar
    // Apron burnout marks cleanly in front of each bay (y = 0.02).
    for (const tire of [-0.95, 0.95]) {
      h.box(bayU + tire, 0.015, 2.35, 0.34, 0.02, 3.8, 0x181a20);
      h.box(bayU + tire + (bayU < 0 ? -0.18 : 0.18), 0.015, 4.4, 0.32, 0.02, 1.5, 0x1c1e24, bayU < 0 ? -0.22 : 0.22);
    }
  }

  // Bay 1 (u = -7.5): two-post mechanical lift + raised Muscle GT + exposed engine on hoist.
  for (const side of [-1, 1]) {
    h.box(-7.5 + side * 1.95, 2.05, -4.2, 0.34, 3.9, 0.42, red.primary);
    h.box(-7.5 + side * 1.95, 0.15, -4.2, 0.68, 0.1, 0.72, charcoal);
    h.box(-7.5 + side * 1.1, 1.38, -4.2, 1.45, 0.12, 0.22, steel);
  }
  h.box(-7.5, 4.02, -4.2, 4.2, 0.22, 0.3, red.primary);
  h.box(-7.5, 1.41, -4.2, 3.0, 0.14, 4.8, 0x5c6675);
  addCar(cars, checks, 'redshift', 'Kuroshio Bay 1 Lift', fx, fz, yaw, -7.5, -4.2, yaw, 1.48, 1.48, red, 'bay-muscle', 'gt');

  // Exposed engine assembly on mobile crane hoist (u = -3.7, v = -3.6).
  h.box(-3.7, 0.14, -3.6, 1.3, 0.08, 1.6, red.primary);
  h.box(-3.7, 1.25, -4.35, 0.14, 2.2, 0.14, red.primary);
  h.box(-3.7, 2.28, -3.9, 0.14, 0.14, 1.15, red.primary);
  h.box(-3.7, 1.18, -3.5, 0.56, 0.48, 0.74, silver);
  for (const s of [-0.19, 0.19]) h.box(-3.7 + s, 1.46, -3.5, 0.14, 0.1, 0.68, red.primary);
  if (!low) {
    h.cylinder(-3.7, 1.18, -3.05, 0.32, 0.22, 0xd9e2ec);
    h.box(-3.7, 1.85, -3.5, 0.04, 0.75, 0.04, 0x99a3b0);
  }

  // Bay 2 (u = +7.5): low service plates + Shinkai RS + crates + tyres + wheel rack.
  h.box(7.5, 0.14, -4.2, 2.75, 0.08, 4.8, 0x525c6b);
  addCar(cars, checks, 'redshift', 'Kuroshio Bay 2 Service', fx, fz, yaw, 7.5, -4.2, yaw + 0.05, 0.18, 0.18, red, 'arcade-coupe', 'gt');

  // Tool chests, wheel racks, crates, used tyres, murals & posters.
  for (let i = 0; i < 4; i++) {
    h.box(-11.4, 0.25 + i * 0.26, -2.5, 1.25, 0.22, 0.85, red.primary);
    h.box(-11.4, 0.28 + i * 0.26, -2.06, 1.0, 0.04, 0.05, silver);
  }
  for (const [tu, tv, cnt] of [[-11.4, -5.8, 4], [11.4, -2.2, 3], [11.2, -7.2, 4]] as const) {
    for (let i = 0; i < cnt; i++) h.cylinder(tu, 0.26 + i * 0.36, tv, 0.86, 0.34, 0x14171c);
  }
  // Wheel rack & delivery crates in Bay 2.
  h.box(11.3, 1.35, -4.8, 0.8, 2.5, 2.6, steel);
  for (let r = 0; r < 3; r++) h.cylinder(11.3, 0.75 + r * 0.72, -4.8, 0.66, 0.32, silver);
  for (const [cu, cv, cy] of [[4.1, -6.5, 0.55], [4.1, -7.8, 0.55], [4.1, -7.2, 1.45]] as const) {
    h.box(cu, cy, cv, 1.15, 0.9, 1.1, 0xb88952);
    h.panel(cu, cy, cv + 0.56, 0.95, 0.6, cy > 1 ? tyres.name : parts.name);
  }
  for (let i = 0; i < 3; i++) h.panel(-4.5 + i * 4.5, 2.9, -8.9, 3.8, 1.8, [parts.name, tyres.name, red.name][i]);

  // Flanking solid bays (with recessed interior behind the cracked shutter at u = -20).
  h.box(23.5, 2.45, -4.5, 18.4, 4.9, 8.8, charcoal);
  h.box(-29.2, 2.45, -4.5, 7.2, 4.9, 8.8, charcoal);
  h.box(-20.0, 2.45, -5.2, 8.4, 4.9, 7.4, charcoal);
  for (const [idx, u] of ([-29, -20, 20, 29] as const).entries()) {
    const cracked = idx === 1;
    h.box(u, cracked ? 3.1 : 2.35, -0.05, 7.6, cracked ? 3.4 : 4.7, 0.16, 0x3b4554);
    for (let j = 0; j < (cracked ? 7 : 10); j++) {
      h.box(u, (cracked ? 1.65 : 0.35) + j * 0.42, 0.05, 7.5, 0.06, 0.08, 0x626f80);
    }
    if (cracked) {
      h.box(u, 0.75, -0.4, 7.5, 1.4, 0.8, 0x3d2215);
      h.box(u - 1.5, 0.55, -0.25, 1.1, 0.9, 0.9, 0xb88952);
    }
    h.panel(u + 4.4, 3.6, 0.1, 1.7, 1.6, `BAY 0${idx + 1}`);
    h.panel(u, 7.3, 0.1, 7.6, 2.8, idx % 2 === 0 ? tyres.name : parts.name);
  }
  for (const u of [-19, 19]) h.panel(u, height + 1.6, -0.5, 11.5, 2.5, red.name);

  // Rooftop industrial exhaust cowls.
  if (!low) {
    for (const u of [-24, -10, 10, 24]) {
      h.cylinder(u, height + 0.8, -10, 1.4, 1.3, steel);
      h.cylinder(u, height + 1.55, -10, 1.75, 0.25, 0x5c6675);
    }
  }

  // Adjacent modified vehicle lineup outside on the apron (grounded y = 0.0).
  type LineupModel = NonNullable<DisplayCar['modelId']>;
  const lineup: [number, LineupModel, DisplayCar['wing']][] = [
    [16.5, 'rally-sedan', 'gt'],
    [22.5, 'arcade-coupe', 'ducktail'],
    ...(low ? [] : [[28.5, 'bay-muscle', 'gt'] as [number, LineupModel, DisplayCar['wing']]]),
  ];
  for (const [lu, modelId, wing] of lineup) {
    addCar(cars, checks, 'redshift', `Kuroshio Lineup ${modelId}`, fx, fz, yaw, lu, 3.1, yaw + 0.42, 0.0, 0.0, red, modelId, wing);
  }
}

function buildPixelRiot(
  h: Harbour,
  glassH: Harbour,
  shutterH: Harbour,
  signH: Harbour,
  cars: DisplayCar[],
  checks: SupportCheck[],
  b: PlannedBuilding,
  low: boolean,
) {
  const fx = b.cx - b.nx * (b.d / 2);
  const fz = b.cz - b.nz * (b.d / 2);
  const yaw = Math.atan2(-b.nx, -b.nz);
  const w = b.w;
  const d = b.d;
  h.at(fx, fz, yaw);
  glassH.at(fx, fz, yaw);
  shutterH.at(fx, fz, yaw);
  signH.at(fx, fz, yaw);

  // Upper tower & structural piers (purple framing + acid-green louvers).
  h.box(0, 4.9 + (b.h - 4.9) / 2, -d / 2, w, b.h - 4.9, d, pixel.ink);
  h.box(0, 2.45, -d + 0.35, w, 4.9, 0.7, 0x150c27); // back wall
  for (const side of [-1, 1]) h.box(side * (w / 2 - 0.25), 2.45, -d / 2, 0.5, 4.9, d, pixel.ink);
  h.box(1.2, 2.45, -d / 2, 0.45, 4.9, d, 0x4b1d85); // divider between showroom & service bay
  for (let y = 7.6; y < b.h - 0.8; y += 3.1) {
    h.box(0, y, 0.05, w - 0.2, 1.35, 0.16, 0x22143e);
    h.box(0, y - 0.75, 0.1, w - 0.3, 0.09, 0.14, y % 6.2 < 3 ? pixel.accent : pixel.primary);
  }
  for (const side of [-1, 1]) h.box(side * (w / 2 - 0.15), b.h * 0.55, 0.14, 0.22, b.h * 0.85, 0.22, pixel.accent);

  // Left Showroom (u in [-w/2+0.5, +0.95]): glass front, illuminated plinth, Hero Hatchback #1.
  const showU = -2.0;
  h.box(showU, 0.12, -3.5, 3.6, 0.24, 5.2, 0x1d1138);
  h.box(showU, 0.22, -3.5, 3.74, 0.06, 5.34, pixel.accent);
  addCar(cars, checks, 'pixel', 'Pixel Showroom Hero', fx, fz, yaw, showU, -3.5, yaw + 0.32, 0.24, 0.24, pixel, 'kanjo-hatch', 'gt');

  glassH.box(showU, 2.42, -0.08, 6.0, 4.6, 0.08, glassTint);
  for (const mx of [-4.9, -2.0, 0.9]) h.box(mx, 2.42, -0.04, 0.12, 4.7, 0.16, 0x521d99);

  // Interior diagnostics, large tuning screens, LED parts wall, benches & cable reels.
  h.panel(showU, 2.9, -8.25, 4.6, 2.2, 'PIXEL DYNO');
  h.panel(3.2, 2.9, -8.25, 3.2, 1.9, 'ECU 404');
  // LED parts display & bench
  h.box(-4.3, 1.85, -5.8, 0.6, 2.8, 2.2, 0x1b1132);
  for (let row = 0; row < 4; row++) {
    h.box(-3.98, 0.9 + row * 0.58, -5.8, 0.06, 0.16, 1.8, row % 2 ? pixel.accent : pixel.primary);
  }
  if (!low) {
    // Rolling diagnostics cart & cable reels
    h.box(-4.2, 0.65, -2.1, 0.75, 1.1, 0.6, 0x262936);
    h.panel(-4.18, 1.48, -2.1, 0.65, 0.42, 'ECU 404');
    h.box(0.45, 0.52, -6.6, 0.9, 0.95, 1.8, 0x2a1a4a);
    h.cylinder(0.45, 1.18, -6.2, 0.55, 0.28, pixel.accent);
    h.cylinder(0.45, 1.18, -7.0, 0.55, 0.28, pixel.primary);
  }

  // Right Service Bay (u in [+1.45, +w/2-0.5]): Hatchback #2 + animated commercial roller shutter.
  const bayU = 3.3;
  h.box(bayU, 0.06, -4.4, 3.4, 0.12, 7.6, 0x24163d);
  addCar(cars, checks, 'pixel', 'Pixel Bay 2 Hatch', fx, fz, yaw, bayU, -4.2, yaw, 0.12, 0.12, pixel, 'kanjo-hatch', 'stock');
  h.box(bayU, 5.25, -0.15, 3.6, 2.2, 0.52, pixel.ink); // shutter housing hiding lifted slats
  shutterH.panel(bayU, 3.45, -0.18, 3.35, 1.9, 'SHUTTER');

  // Layered stickers & decals on pilasters + animated header & blade sign.
  h.panel(-w / 2 + 0.35, 1.65, 0.04, 0.65, 2.2, 'STICKER BOMB');
  h.panel(1.2, 1.65, 0.04, 0.44, 2.2, 'STICKER BOMB');
  h.panel(bayU, 1.75, -8.25, 2.2, 1.1, optics.name);
  h.box(0, 5.75, 0.16, w - 0.4, 2.1, 0.3, 0x2b1354);
  signH.panel(0, 5.75, 0.33, w - 0.7, 1.85, 'PIXEL SIGN');
  h.box(w / 2 - 0.18, 10.6, 0.72, 0.28, 7.2, 1.4, 0x2b1354);
  signH.panel(w / 2 - 0.02, 10.6, 0.72, 1.25, 6.9, 'PIXEL SIGN', 0xffffff, Math.PI / 2);
}

function buildApexLab(
  h: Harbour,
  glassH: Harbour,
  cars: DisplayCar[],
  checks: SupportCheck[],
  b: PlannedBuilding,
  low: boolean,
) {
  const fx = b.cx - b.nx * (b.d / 2);
  const fz = b.cz - b.nz * (b.d / 2);
  const yaw = Math.atan2(-b.nx, -b.nz);
  const w = b.w;
  const d = b.d;
  h.at(fx, fz, yaw);
  glassH.at(fx, fz, yaw);

  // Crisp white & silver architectural structure with cyan trims.
  h.box(0, 0.05, -d / 2, w - 0.3, 0.1, d - 0.2, 0xd8e1ea);
  h.box(0, 3.35, -d + 0.35, w, 6.7, 0.7, 0x101c2a);
  h.box(0, 6.7 + (b.h - 6.7) / 2, -d / 2, w, b.h - 6.7, d, white);
  for (const u of [-w / 2 + 0.35, 3.9, w / 2 - 0.35]) {
    h.box(u, 3.35, -d / 2, 0.7, 6.7, d, white);
    h.box(u, 3.35, 0.05, 0.22, 6.7, 0.16, apex.accent);
  }
  // Upper tower glazing bands, horizontal silver louvers & vertical cyan spine.
  for (let y = 9.0; y < b.h - 1.2; y += 3.3) {
    h.box(0, y, 0.04, w - 0.5, 1.75, 0.14, 0x204d6c);
    h.box(0, y + 1.15, 0.16, w - 0.2, 0.22, 0.36, silver);
  }
  h.box(-4.2, b.h * 0.62, 0.2, 0.34, b.h * 0.68, 0.22, apex.accent);
  h.box(-4.2, 7.6, 0.2, 11.5, 1.9, 0.34, 0x0b1a28);
  h.panel(-4.2, 7.6, 0.39, 11.1, 1.65, apex.name);

  // Left Glazed Showroom (u in [-11.8, +3.5]): alignment platform + Solstice LM + aero & CFD displays.
  glassH.box(-4.2, 3.2, -0.08, 15.2, 6.2, 0.08, glassTint);
  for (const mu of [-10.0, -4.2, 1.6]) h.box(mu, 3.2, -0.02, 0.12, 6.3, 0.16, silver);

  // Alignment platform (topY = 0.42) + 4 corner laser sensor towers + Solstice LM hero car.
  h.box(-4.2, 0.21, -5.2, 3.4, 0.42, 5.6, 0x283546);
  h.box(-4.2, 0.39, -5.2, 3.5, 0.06, 5.7, silver);
  h.box(-4.2, 0.14, -2.35, 3.5, 0.08, 0.12, apex.accent);
  for (const sx of [-1.8, 1.8]) for (const sz of [-2.4, 2.4]) {
    h.box(-4.2 + sx, 0.9, -5.2 + sz, 0.14, 1.0, 0.14, white);
    h.box(-4.2 + sx, 1.38, -5.2 + sz, 0.18, 0.14, 0.18, apex.accent);
  }
  addCar(cars, checks, 'apex', 'APEX Alignment Platform', fx, fz, yaw, -4.2, -5.2, yaw - 0.18, 0.42, 0.42, apex, 'solstice-gt', 'gt');

  // Aero component display pedestals (carbon GT wing + splitter).
  h.box(-9.6, 0.45, -4.4, 2.2, 0.9, 1.1, white);
  h.box(-9.6, 1.2, -4.4, 0.16, 0.6, 0.16, silver);
  h.box(-9.6, 1.52, -4.4, 1.95, 0.08, 0.45, 0x161b24); // carbon GT wing display
  for (const end of [-0.96, 0.96]) h.box(-9.6 + end, 1.52, -4.4, 0.05, 0.32, 0.52, apex.accent);
  if (!low) {
    h.box(-9.6, 0.45, -7.2, 2.0, 0.9, 1.0, white);
    h.box(-9.6, 0.96, -7.2, 1.85, 0.08, 0.72, 0x161b24); // splitter blade
  }

  // Technical CFD / telemetry screens & precision tool cabinets.
  h.panel(-4.2, 3.6, -10.1, 6.2, 2.6, 'APEX CFD');
  h.panel(-9.6, 3.6, -10.1, 3.6, 2.1, 'APEX TELEMETRY');
  h.panel(1.6, 3.6, -10.1, 3.2, 2.1, auto.name);
  for (const cu of [1.4, 2.6]) {
    h.box(cu, 0.95, -6.5, 0.95, 1.7, 3.2, white);
    h.box(cu, 1.0, -4.88, 0.85, 1.5, 0.06, silver);
    h.box(cu, 1.78, -6.5, 0.98, 0.08, 3.24, apex.accent);
  }

  // Right Branded Service Bay (u in [+4.3, +12.0]): canopy + charger + streamlined service van.
  h.box(8.1, 4.75, -1.8, 7.6, 0.24, 3.8, white);
  h.box(8.1, 4.75, 0.12, 7.6, 0.1, 0.1, apex.accent);
  h.box(11.3, 1.35, -4.5, 0.65, 2.5, 0.5, white);
  h.panel(10.95, 1.6, -4.5, 0.5, 1.1, power.name, 0xffffff, -Math.PI / 2);

  // Streamlined branded APEX//01 service van grounded flush at y = 0.10.
  const vx = 8.0, vz = -4.5, vy = 0.10, vyaw = yaw + 0.22;
  const wv = localToWorld(fx, fz, yaw, vx, vz);
  h.at(wv.x, wv.z, vyaw);
  for (const ax of [-1.4, 1.4]) for (const side of [-0.92, 0.92]) {
    h.box(side, vy + 0.34, ax, 0.24, 0.68, 0.68, 0x161a22);
    h.box(side * 1.04, vy + 0.34, ax, 0.06, 0.38, 0.38, silver);
  }
  h.box(0, vy + 0.68, 0, 1.92, 0.72, 4.65, white);
  h.box(0, vy + 0.64, 0, 1.96, 0.14, 4.4, apex.accent);
  h.box(0, vy + 1.32, -0.35, 1.76, 0.66, 3.25, 0x182b3c); // dark wraparound cabin glass
  h.box(0, vy + 1.66, -0.45, 1.72, 0.12, 2.95, white);
  h.box(0, vy + 1.78, -0.6, 0.85, 0.12, 0.9, silver); // telemetry roof pod
  for (const side of [-1, 1]) h.panel(side * 0.98, vy + 0.72, -0.2, 2.4, 0.42, apex.name, 0xffffff, side * Math.PI / 2);
}

function buildCultureAndRubber(
  h: Harbour,
  plan: NetworkCityPlan,
  route: NetworkRoute,
  pixelPlot: PlannedBuilding | undefined,
  low: boolean,
) {
  // Concentrated Akiba sticker/poster clusters on 2 shops flanking Pixel Riot.
  if (pixelPlot && !low) {
    const nearbyShops = plan.buildings
      .filter(b => b.shop && !b.corner && b !== pixelPlot && Math.hypot(b.cx - pixelPlot.cx, b.cz - pixelPlot.cz) < 42)
      .slice(0, 2);
    for (const s of nearbyShops) {
      h.at(s.cx - s.nx * (s.d / 2), s.cz - s.nz * (s.d / 2), Math.atan2(-s.nx, -s.nz));
      h.panel(-s.w * 0.32, 1.55, 0.26, 0.85, 1.6, 'STICKER BOMB');
      h.panel(s.w * 0.32, 1.85, 0.26, 1.15, 0.85, optics.name);
    }
  }

  // Subtle drift-corner rubber buildup inside forward lane tyre tracks (never covering lane paint).
  const cornerIds = ['civicTurn', 'j2Turn', 'pierHairpin', 'j5Turn'];
  const pos: number[] = [];
  const idx: number[] = [];
  const sec = createSection();
  for (const id of cornerIds) {
    const occ = route.occurrences.find(o => o.edgeId === id);
    if (!occ) continue;
    const step = 3.5;
    const count = Math.max(3, Math.floor((occ.endS - occ.startS) / step));
    for (const tire of [-0.78, 0.78]) {
      const base = pos.length / 3;
      let pts = 0;
      for (let i = 0; i <= count; i++) {
        const s = occ.startS + ((occ.endS - occ.startS) * i) / count;
        route.sampleAt(s, sec);
        const fwd = sec.lanes.find(l => l.direction === 1);
        const lat = (fwd ? fwd.centre : sec.rightWidth * 0.45) + tire;
        const cx = sec.position.x + sec.right.x * lat;
        const cz = sec.position.z + sec.right.z * lat;
        const y = sec.position.y + 0.016;
        const hw = 0.24;
        pos.push(
          cx - sec.right.x * hw, y, cz - sec.right.z * hw,
          cx + sec.right.x * hw, y, cz + sec.right.z * hw,
        );
        if (pts > 0) {
          const b = base + pts * 2;
          idx.push(b - 2, b, b - 1, b - 1, b, b + 1);
        }
        pts++;
      }
    }
  }
  const rubberGeo = new THREE.BufferGeometry();
  rubberGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  rubberGeo.setIndex(idx);
  rubberGeo.computeVertexNormals();
  return rubberGeo;
}

function remapSingleTileUV(geo: THREE.BufferGeometry) {
  const uv = geo.getAttribute('uv');
  if (!uv) return geo;
  for (let i = 0; i < uv.count; i++) {
    const u = (uv.getX(i) * 4 - 1.01) / 0.98;
    const v = (0.98 - (1 - uv.getY(i)) * 8) / 0.96;
    uv.setXY(i, Math.max(0, Math.min(1, u)), Math.max(0, Math.min(1, v)));
  }
  uv.needsUpdate = true;
  return geo;
}

export function buildTuningGaragesData(
  plan: NetworkCityPlan,
  route: NetworkRoute,
  low: boolean,
): TuningGaragesData {
  const h = new Harbour()
    .surface(charcoal, 0.5, 0.35).surface(steel, 0.42, 0.6)
    .surface(silver, 0.3, 0.75).surface(glassTint, 0.12, 0.4);
  const glassH = new Harbour();
  const shutterH = new Harbour();
  const signH = new Harbour();
  const cars: DisplayCar[] = [];
  const supportChecks: SupportCheck[] = [];

  const { pixel: px, apex: ax, docksLot } = garageSites(plan);
  if (docksLot) buildRedshiftKuroshio(h, cars, supportChecks, docksLot, low);
  if (px) buildPixelRiot(h, glassH, shutterH, signH, cars, supportChecks, px, low);
  if (ax) buildApexLab(h, glassH, cars, supportChecks, ax, low);

  const rubberGeo = buildCultureAndRubber(h, plan, route, px, low);
  const staticAtlas = h.finish();
  if (staticAtlas.tiles.length > 32) throw new Error('Workshop atlas is full');

  const glassGeo = glassH.finish().geometry;
  const shutterGeo = remapSingleTileUV(shutterH.finish().geometry);
  const signGeo = remapSingleTileUV(signH.finish().geometry);

  return { staticAtlas, glassGeo, shutterGeo, signGeo, rubberGeo, cars, supportChecks };
}

function makePanelTexture(draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  draw(canvas.getContext('2d')!);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.anisotropy = 4;
  return map;
}

export function tuningGarages(
  plan: NetworkCityPlan,
  route: NetworkRoute,
  clock: THREE.IUniform<number>,
  low: boolean,
) {
  const data = buildTuningGaragesData(plan, route, low);
  const group = new THREE.Group();
  group.name = 'Shinkai crew workshops';

  const staticMesh = harbourMesh(data.staticAtlas, garageTile, { compact: true });
  staticMesh.name = 'Crew workshops structure';
  staticMesh.receiveShadow = true;
  group.add(staticMesh);

  if (data.glassGeo.attributes.position.count > 0) {
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x70c8e8, roughness: 0.12, metalness: 0.35,
      transparent: true, opacity: 0.23, depthWrite: false, side: THREE.DoubleSide,
    });
    const glassMesh = new THREE.Mesh(data.glassGeo, glassMat);
    glassMesh.name = 'Workshop showroom glass';
    glassMesh.renderOrder = 2;
    glassMesh.userData.disposeMaterial = true;
    group.add(glassMesh);
  } else {
    data.glassGeo.dispose();
  }

  if (data.shutterGeo.attributes.position.count > 0) {
    const shutterMap = makePanelTexture(c => drawPosterArt(c, 'SHUTTER'));
    const shutterMat = new THREE.MeshStandardMaterial({
      map: shutterMap, roughness: 0.55, metalness: 0.35, side: THREE.DoubleSide,
    });
    shutterMat.customProgramCacheKey = () => (low ? 'pixel-shutter-low' : 'pixel-shutter-high');
    if (!low) {
      shutterMat.onBeforeCompile = shader => {
        shader.uniforms.uClock = clock;
        shader.vertexShader = 'uniform float uClock;\n' + shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float wave = 0.5 - 0.5 * cos(uClock * 0.571198664);
           transformed.y += 1.35 * wave;`,
        );
      };
    } else {
      shutterMat.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           transformed.y += 1.05;`,
        );
      };
    }
    const shutterMesh = new THREE.Mesh(data.shutterGeo, shutterMat);
    shutterMesh.name = 'Pixel Riot commercial shutter';
    shutterMesh.userData.disposeMaterial = true;
    shutterMesh.userData.disposeMaps = true;
    group.add(shutterMesh);
  } else {
    data.shutterGeo.dispose();
  }

  if (data.signGeo.attributes.position.count > 0) {
    const signMap = makePanelTexture(c => drawPosterArt(c, 'PIXEL SIGN'));
    const signMat = new THREE.MeshBasicMaterial({ map: signMap, side: THREE.DoubleSide });
    signMat.addEventListener('dispose', () => signMap.dispose());
    signMat.customProgramCacheKey = () => (low ? 'pixel-sign-low' : 'pixel-sign-high');
    if (!low) {
      signMat.onBeforeCompile = shader => {
        shader.uniforms.uClock = clock;
        shader.fragmentShader = 'uniform float uClock;\n' + shader.fragmentShader.replace(
          '#include <map_fragment>',
          `#include <map_fragment>
           float sweep = 1.0 - smoothstep(0.0, 0.14, abs(vMapUv.x - fract(uClock * 0.22)));
           float pulse = 0.85 + 0.15 * sin(uClock * 3.14159);
           diffuseColor.rgb *= (1.15 * pulse + 0.85 * sweep);`,
        );
      };
    }
    const signMesh = new THREE.Mesh(data.signGeo, signMat);
    signMesh.name = 'Pixel Riot signage';
    signMesh.userData.disposeMaterial = true;
    group.add(signMesh);
  } else {
    data.signGeo.dispose();
  }

  if (data.rubberGeo.attributes.position.count > 0) {
    const rubberMat = new THREE.MeshBasicMaterial({
      color: 0x14161c, transparent: true, opacity: 0.24,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
    });
    const rubberMesh = new THREE.Mesh(data.rubberGeo, rubberMat);
    rubberMesh.name = 'Drift corner rubber';
    rubberMesh.userData.disposeMaterial = true;
    group.add(rubberMesh);
  } else {
    data.rubberGeo.dispose();
  }

  return { group, cars: data.cars, supportChecks: data.supportChecks };
}
