// Per-archetype Neo-Tokyo building massing emitters, split from buildingPrefabs.ts.
// Pure geometry emission over a precomputed BuildingEmitContext; no PRNG draws here.
import * as THREE from 'three';
import { RENDER } from './renderConfig';
import { cityAccent, type BuildingStyle } from './buildingMaterials';
import type { PropVariant } from './cityProps';
import type { CityBatches } from './cityKit';
import type { BuildingPlot, DistrictKind } from './buildingPrefabs';

export const NEON_PALETTE = [0x00e8ff, 0xff36c6, 0xff9a28, 0x38b8ff, 0x76ff4a] as const;

/** Returns yaw where local +X points AWAY from the street (tall wedge back) and -X faces the street. */
export function awayFromStreetYaw(yaw: number, tx: number, tz: number, nx: number, nz: number) {
  return tz * nx - tx * nz >= 0 ? yaw : yaw + Math.PI;
}

/** Mutable rooftop state shared between the archetype branch and the shared dressing sections. */
export interface BuildingEmitState {
  topX: number;
  topZ: number;
  topW: number;
  topD: number;
  topY: number;
  hasRoofGlowCap: boolean;
  skipStorefront: boolean;
  skipBoxRoofCap: boolean;
  skipStepTier: boolean;
  fasciaY: number;
  isPortal: boolean;
  isCylinder: boolean;
}

/** Precomputed per-plot frame and helpers passed into each archetype emitter. */
export interface BuildingEmitContext {
  out: CityBatches;
  plot: BuildingPlot;
  style: BuildingStyle;
  cx: number;
  y0: number;
  cz: number;
  yaw: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  w: number;
  d: number;
  h: number;
  row: 0 | 1 | 2;
  rnd: () => number;
  district: DistrictKind;
  detail: boolean;
  tint: THREE.Color;
  hA: number;
  hB: number;
  hC: number;
  hD: number;
  accentHex: number;
  frameHex: number;
  state: BuildingEmitState;
}

export type ArchetypeEmitter = (ctx: BuildingEmitContext) => void;

/** Emits a layered rooftop mechanical deck (HVAC bank + intake shroud + comms mast). */
export function emitRooftopMech(
  out: CityBatches,
  topX: number,
  topY: number,
  topZ: number,
  yaw: number,
  tx: number,
  tz: number,
  nx: number,
  nz: number,
  topW: number,
  topD: number,
  hA: number,
  hB: number,
) {
  if (topW < 6.5 || topD < 6.5) return;
  const mw = Math.min(topW * 0.38, 6.8);
  const md = Math.min(topD * 0.38, 6.8);
  const mh = 2.2 + hB * 2.2;
  const ox = (hA - 0.5) * (topD - md) * 0.42;
  const oz = (hB - 0.5) * (topW - mw) * 0.42;
  const mx = topX + nx * ox + tx * oz;
  const mz = topZ + nz * ox + tz * oz;

  out.dark.push({ x: mx, y: topY + 0.35 + mh / 2, z: mz, yaw, sx: md, sy: mh, sz: mw });
  const subW = mw * 0.55;
  const subD = md * 0.48;
  const subH = mh * 0.62;
  out.dark.push({
    x: mx - nx * (md * 0.62),
    y: topY + 0.35 + subH / 2,
    z: mz - nz * (md * 0.62),
    yaw,
    sx: subD,
    sy: subH,
    sz: subW,
  });
  out.fins.push({
    x: mx,
    y: topY + 0.35 + mh + 0.75,
    z: mz,
    yaw: yaw + (hA > 0.5 ? 0 : Math.PI),
    sx: md * 0.72,
    sy: 1.5,
    sz: mw * 0.75,
  });
}

/** Emits a projecting vertical holographic blade sign anchored with two 3D steel mounting brackets. */
export function emitMountedBladeSign(
  out: CityBatches,
  wallX: number,
  wallZ: number,
  yCenter: number,
  yaw: number,
  nx: number,
  nz: number,
  proj: number,
  height: number,
  hex: number,
  variant: PropVariant,
) {
  const sx = wallX - nx * proj;
  const sz = wallZ - nz * proj;
  out.signs.push({
    x: sx,
    y: yCenter,
    z: sz,
    yaw,
    sx: Math.min(2.15, proj * 1.48),
    sy: height,
    sz: 0.24,
    color: cityAccent(hex, 1, sx, sz),
    variant,
  });
  const bx = wallX - nx * (proj * 0.52);
  const bz = wallZ - nz * (proj * 0.52);
  for (const dy of [-height * 0.36, height * 0.36]) {
    out.dark.push({ x: bx, y: yCenter + dy, z: bz, yaw, sx: proj * 0.96, sy: 0.16, sz: 0.16 });
  }
}

/** Low-detail fallback: a single box prism. */
export function emitLowDetailBuilding(ctx: BuildingEmitContext) {
  const { out, cx, y0, cz, yaw, w, d, h, style, tint } = ctx;
  out.buildings.push({ x: cx, y: y0 + h / 2, z: cz, yaw, sx: d, sy: h, sz: w, color: tint, style });
}

/** Archetype 10a: Slanted-Roof Cyber-Pavilion / Showroom (bold diagonal wedge breaking flat rooflines). */
export function emitPavilion(ctx: BuildingEmitContext) {
  const { out, cx, y0, cz, yaw, tx, tz, nx, nz, w, d, h, tint, hB, hC, hD, accentHex, state } = ctx;
  state.skipBoxRoofCap = true;
  state.skipStepTier = true;
  const pavStyle: BuildingStyle = hB < 0.48 ? 5 : hB < 0.72 ? 4 : hB < 0.88 ? 1 : 6;
  const sideways = hC > 0.55 && w >= d * 0.9;
  if (sideways) {
    const sideYaw = yaw + (hD > 0.5 ? Math.PI / 2 : -Math.PI / 2);
    out.wedges.push({ x: cx, y: y0 + h / 2, z: cz, yaw: sideYaw, sx: w, sy: h, sz: d, color: tint, style: pavStyle });
  } else {
    const wYaw = awayFromStreetYaw(yaw, tx, tz, nx, nz);
    out.wedges.push({ x: cx, y: y0 + h / 2, z: cz, yaw: wYaw, sx: d, sy: h, sz: w, color: tint, style: pavStyle });
    // Crisp glowing accent bar along the lower street-facing eaves
    const eaveY = y0 + h * 0.42;
    out.glow.push({
      x: cx - nx * (d * 0.5 + 0.14),
      y: eaveY,
      z: cz - nz * (d * 0.5 + 0.14),
      yaw,
      sx: 0.18,
      sy: 0.16,
      sz: w * 0.94,
      color: cityAccent(accentHex, RENDER.neonBrightness * 1.15, cx, cz),
    });
  }
  state.fasciaY = y0 + Math.min(4.1, h * 0.34);
}

/** Archetype 10b: Cyber-Industrial Data-Centre / Substation Vault (windowless ribbed block + exhaust truss). */
export function emitDataVault(ctx: BuildingEmitContext) {
  const { out, cx, y0, cz, yaw, tx, tz, nx, nz, w, d, h, tint, hB, hC, state } = ctx;
  state.skipStorefront = true;
  state.skipStepTier = true;
  const useChamfer = hB > 0.4;
  (useChamfer ? out.chamfered : out.buildings).push({
    x: cx,
    y: y0 + h / 2,
    z: cz,
    yaw,
    sx: d,
    sy: h,
    sz: w,
    color: tint,
    style: 7,
  });
  // Heavy external vertical cooling-fin ribs on street face
  const ribs = w > 16 ? 5 : 3;
  const fx = cx - nx * (d / 2 + 0.18);
  const fz = cz - nz * (d / 2 + 0.18);
  for (let r = 0; r < ribs; r++) {
    const u = -0.4 + (0.8 * r) / (ribs - 1);
    out.dark.push({
      x: fx + tx * (w * u),
      y: y0 + h * 0.5,
      z: fz + tz * (w * u),
      yaw,
      sx: 0.5,
      sy: h * 0.96,
      sz: 0.45,
    });
  }
  // Horizontal amber/cyan utility status strip near roof cornice
  out.glow.push({
    x: cx - nx * (d / 2 + 0.14),
    y: y0 + h - 0.85,
    z: cz - nz * (d / 2 + 0.14),
    yaw,
    sx: 0.16,
    sy: 0.18,
    sz: w * 0.86,
    color: cityAccent(hC > 0.5 ? NEON_PALETTE[2] : NEON_PALETTE[0], RENDER.neonBrightness * 1.15),
  });
  // Oversized rooftop 3D steel exhaust shroud cage
  const cageH = 2.8 + hB * 2.2;
  out.trusses.push({ x: cx, y: y0 + h + cageH / 2, z: cz, yaw, sx: d * 0.62, sy: cageH, sz: w * 0.66 });
  out.dark.push({ x: cx, y: y0 + h + cageH * 0.42, z: cz, yaw, sx: d * 0.52, sy: cageH * 0.84, sz: w * 0.54 });
  state.topY = y0 + h + cageH;
  state.skipBoxRoofCap = true;
}

/** Archetype 6: Cylindrical / Oval Glass Drum Tower (smooth curved curtain-wall + circular structural rings). */
export function emitCylinder(ctx: BuildingEmitContext) {
  const { out, cx, y0, cz, yaw, nx, nz, w, d, h, tint, hA, hB, hC, accentHex, state } = ctx;
  state.isCylinder = true;
  state.skipStorefront = true;
  state.skipBoxRoofCap = true;
  state.skipStepTier = true;
  const cylStyle: BuildingStyle = hB < 0.30 ? 4 : hB < 0.68 ? 0 : 5;
  // Slight oval or circular footprint strictly inside plot bounds
  const diamD = d * (0.9 + hC * 0.08);
  const diamW = hA > 0.5 ? Math.min(w * 0.94, diamD * 1.12) : w * 0.92;
  const baseH = Math.min(h * 0.18, 6.2);
  // Recessed dark-graphite circular podium collar
  out.cylinders.push({
    x: cx,
    y: y0 + baseH / 2,
    z: cz,
    yaw,
    sx: diamD * 0.88,
    sy: baseH,
    sz: diamW * 0.88,
    color: new THREE.Color(0xc8d4e4),
    style: 2,
  });
  // Primary smooth 16-sided glass drum shaft
  const shaftH = h - baseH;
  out.cylinders.push({
    x: cx,
    y: y0 + baseH + shaftH / 2,
    z: cz,
    yaw,
    sx: diamD,
    sy: shaftH,
    sz: diamW,
    color: tint,
    style: cylStyle,
  });
  // Circular projecting dark structural belt rings every ~15 m (reuses cylinder geometry!)
  const ringCount = Math.max(1, Math.min(4, Math.floor(shaftH / 15)));
  for (let r = 0; r <= ringCount; r++) {
    const ry = y0 + baseH + (shaftH * r) / ringCount;
    out.cylinders.push({
      x: cx,
      y: ry,
      z: cz,
      yaw,
      sx: diamD * 1.045,
      sy: r === ringCount ? 0.95 : 0.72,
      sz: diamW * 1.045,
      color: new THREE.Color(0xd2dce8),
      style: 2,
    });
  }
  // Recessed circular rooftop mechanical drum + crown accent beacon
  const capH = 2.6 + hC * 3.0;
  out.cylinders.push({
    x: cx,
    y: y0 + h + capH / 2,
    z: cz,
    yaw,
    sx: diamD * 0.62,
    sy: capH,
    sz: diamW * 0.62,
    color: tint,
    style: 2,
  });
  if (h > 26) {
    out.glow.push({
      x: cx - nx * (diamD * 0.46),
      y: y0 + h + 0.15,
      z: cz - nz * (diamD * 0.46),
      yaw,
      sx: 0.24,
      sy: 0.28,
      sz: diamW * 0.44,
      color: cityAccent(accentHex, RENDER.neonBrightness * 1.15, cx, cz),
    });
    state.hasRoofGlowCap = true;
  }
  state.topW = diamW * 0.62;
  state.topD = diamD * 0.62;
  state.topY = y0 + h + capH;
}

/** Archetype 7: Tapered Faceted Spire / Obelisk Landmark (sculptural narrowing octagonal skyscraper). */
export function emitSpire(ctx: BuildingEmitContext) {
  const { out, cx, y0, cz, yaw, tx, tz, nx, nz, w, d, h, tint, hB, hC, accentHex, state } = ctx;
  state.skipBoxRoofCap = true;
  state.skipStepTier = true;
  const spireStyle: BuildingStyle = hB < 0.32 ? 4 : hB < 0.68 ? 5 : 0;
  const podH = Math.min(h * 0.26, 12.5);
  const spireH = h - podH;
  // Broad chamfered podium base + structural transition collar
  out.chamfered.push({ x: cx, y: y0 + podH / 2, z: cz, yaw, sx: d, sy: podH, sz: w, color: tint, style: spireStyle === 5 ? 5 : 2 });
  out.dark.push({ x: cx, y: y0 + podH + 0.3, z: cz, yaw, sx: d * 1.03, sy: 0.65, sz: w * 1.03 });
  // Tapered octagonal spire shaft
  out.tapered.push({
    x: cx,
    y: y0 + podH + spireH / 2,
    z: cz,
    yaw,
    sx: d * 0.96,
    sy: spireH,
    sz: w * 0.96,
    color: tint,
    style: spireStyle,
  });
  // Crown collar + optional slanted glass wedge apex + needle spire
  const crownW = w * 0.52;
  const crownD = d * 0.52;
  out.dark.push({ x: cx, y: y0 + h + 0.3, z: cz, yaw, sx: crownD * 1.05, sy: 0.6, sz: crownW * 1.05 });
  const apexH = 4.2 + hC * 6.5;
  out.wedges.push({
    x: cx,
    y: y0 + h + 0.6 + apexH / 2,
    z: cz,
    yaw: awayFromStreetYaw(yaw, tx, tz, nx, nz),
    sx: crownD * 0.94,
    sy: apexH,
    sz: crownW * 0.94,
    color: tint,
    style: spireStyle,
  });
  // Illuminated beacon strip at the spire shoulder
  out.glow.push({
    x: cx - nx * (crownD * 0.5 + 0.14),
    y: y0 + h + 0.32,
    z: cz - nz * (crownD * 0.5 + 0.14),
    yaw,
    sx: 0.22,
    sy: 0.26,
    sz: crownW * 0.85,
    color: cityAccent(accentHex, RENDER.neonBrightness * 1.2, cx, cz),
  });
  state.hasRoofGlowCap = true;
  state.topW = crownW * 0.8;
  state.topD = crownD * 0.8;
  state.topY = y0 + h + 0.6 + apexH;
}

/** Archetype 8: Twin-Tower Sky-Gate (Portal) Block — two slim shafts with an open sky-void + high glazed skybridge. */
export function emitSkyGate(ctx: BuildingEmitContext) {
  const { out, cx, y0, cz, yaw, tx, tz, nx, nz, w, d, h, tint, hA, hB, hC, accentHex, frameHex, state } = ctx;
  state.isPortal = true;
  state.skipStorefront = true;
  state.skipBoxRoofCap = true;
  state.skipStepTier = true;
  const shaftW = w * 0.34;
  const gapW = w - shaftW * 2; // ~32% open sky portal right through the building!
  const offsetZ = (w - shaftW) * 0.5;
  const shaftStyle: BuildingStyle = hB < 0.28 ? 4 : hB < 0.64 ? 5 : 0;
  const bridgeH = Math.min(4.2, h * 0.18);
  const bridgeY = y0 + h * (0.62 + hC * 0.14);

  for (const side of [-1, 1] as const) {
    const sxPos = cx + tx * (side * offsetZ);
    const szPos = cz + tz * (side * offsetZ);
    const towerH = side === 1 && hA > 0.55 ? h * 0.9 : h;
    out.chamfered.push({
      x: sxPos,
      y: y0 + towerH / 2,
      z: szPos,
      yaw,
      sx: d * 0.94,
      sy: towerH,
      sz: shaftW,
      color: tint,
      style: shaftStyle,
    });
    out.dark.push({ x: sxPos, y: y0 + towerH + 0.25, z: szPos, yaw, sx: d * 0.98, sy: 0.5, sz: shaftW * 1.04 });
    // Inner portal vertical neon edge trim framing the sky-void
    out.glow.push({
      x: sxPos - tx * (side * (shaftW * 0.5 + 0.08)) - nx * (d * 0.44),
      y: y0 + bridgeY * 0.5,
      z: szPos - tz * (side * (shaftW * 0.5 + 0.08)) - nz * (d * 0.44),
      yaw,
      sx: 0.16,
      sy: Math.max(4, bridgeY - y0 - 1.5),
      sz: 0.16,
      color: cityAccent(frameHex, RENDER.neonBrightness * 1.12),
    });
  }

  // Elevated enclosed glazed sky-lobby + 3D steel X-brace truss spanning the open central portal
  const spanW = gapW + 1.2;
  out.trusses.push({ x: cx, y: bridgeY - 0.85, z: cz, yaw, sx: d * 0.66, sy: 1.5, sz: spanW });
  out.buildings.push({
    x: cx,
    y: bridgeY + bridgeH / 2,
    z: cz,
    yaw,
    sx: d * 0.72,
    sy: bridgeH,
    sz: spanW,
    color: new THREE.Color(0xeaf4ff),
    style: 0,
  });
  out.dark.push({ x: cx, y: bridgeY + bridgeH + 0.24, z: cz, yaw, sx: d * 0.78, sy: 0.48, sz: spanW + 0.4 });
  out.glow.push({
    x: cx - nx * (d * 0.37),
    y: bridgeY - 0.12,
    z: cz - nz * (d * 0.37),
    yaw,
    sx: 0.18,
    sy: 0.16,
    sz: gapW * 0.96,
    color: cityAccent(accentHex, RENDER.neonBrightness * 1.2, cx, cz),
  });
  state.topX = cx - tx * offsetZ;
  state.topZ = cz - tz * offsetZ;
  state.topW = shaftW;
  state.topD = d * 0.94;
}

/** Archetype 9: Terraced Ziggurat Arcology (3–4 receding concrete/greenery terraces + angled penthouse). */
export function emitZiggurat(ctx: BuildingEmitContext) {
  const { out, cx, y0, cz, yaw, tx, tz, nx, nz, w, d, h, tint, hA, hB, hC, state } = ctx;
  state.skipStepTier = true;
  const zigStyle: BuildingStyle = hB < 0.62 ? 6 : 5; // emerald sky-planters or warm pearl-champagne
  const tiers = h > 28 ? 4 : 3;
  let curY = y0;
  let curW = w;
  let curD = d;
  let curX = cx;
  let curZ = cz;
  for (let t = 0; t < tiers; t++) {
    const frac = t === 0 ? 0.34 : t === tiers - 1 ? 1 - 0.34 - (tiers - 2) * 0.26 : 0.26;
    const th = h * frac;
    const useChamfer = t >= 1 && hC > 0.4;
    (useChamfer ? out.chamfered : out.buildings).push({
      x: curX,
      y: curY + th / 2,
      z: curZ,
      yaw,
      sx: curD,
      sy: th,
      sz: curW,
      color: tint,
      style: zigStyle,
    });
    // Projecting architectural terrace slab coping
    out.dark.push({ x: curX, y: curY + th + 0.2, z: curZ, yaw, sx: curD + 0.36, sy: 0.42, sz: curW + 0.36 });
    curY += th;
    if (t < tiers - 1) {
      const nextW = curW * 0.79;
      const nextD = curD * 0.8;
      // Shift upper tiers slightly away from street to create dramatic sunlit front balconies!
      const shiftD = (curD - nextD) * 0.36;
      curX += nx * shiftD;
      curZ += nz * shiftD;
      curW = nextW;
      curD = nextD;
    }
  }
  // Diagonal glass wedge penthouse crowning the terraced arcology
  const pentH = 3.4 + hA * 2.6;
  out.wedges.push({
    x: curX,
    y: curY + 0.4 + pentH / 2,
    z: curZ,
    yaw: awayFromStreetYaw(yaw, tx, tz, nx, nz),
    sx: curD * 0.78,
    sy: pentH,
    sz: curW * 0.78,
    color: tint,
    style: 4,
  });
  state.skipBoxRoofCap = true;
  state.topX = curX;
  state.topZ = curZ;
  state.topW = curW * 0.78;
  state.topD = curD * 0.78;
  state.topY = curY + 0.4 + pentH;
}

/** Archetype 1: Cantilevered Cyber-Metro Megablock (recessed 3D X-brace truss core + bold overhang). */
export function emitCantilever(ctx: BuildingEmitContext) {
  const { out, cx, y0, cz, yaw, tx, tz, nx, nz, w, d, h, tint, hB, accentHex, style, state } = ctx;
  state.skipStorefront = true;
  state.fasciaY = y0 + 8.8;
  const coreH = Math.min(h * 0.42, 6.8 + hB * 3.0);
  const upperH = h - coreH;
  const coreD = d * 0.62;
  const coreW = w * 0.72;
  const coreShift = (d - coreD) * 0.42;
  const coreX = cx + nx * coreShift;
  const coreZ = cz + nz * coreShift;

  out.dark.push({ x: coreX, y: y0 + coreH / 2, z: coreZ, yaw, sx: coreD * 0.84, sy: coreH, sz: coreW * 0.84 });
  out.trusses.push({ x: coreX, y: y0 + coreH / 2, z: coreZ, yaw, sx: coreD * 1.04, sy: coreH, sz: coreW * 1.04 });

  for (const side of [-1, 1] as const) {
    const fzOff = side * (w * 0.36);
    out.fins.push({
      x: cx + tx * fzOff + nx * (coreShift * 0.2),
      y: y0 + coreH * 0.62,
      z: cz + tz * fzOff + nz * (coreShift * 0.2),
      yaw: yaw + Math.PI / 2,
      sx: 0.75,
      sy: coreH * 0.72,
      sz: coreD * 0.55,
    });
  }

  out.dark.push({ x: cx, y: y0 + coreH + 0.35, z: cz, yaw, sx: d + 0.35, sy: 0.7, sz: w + 0.35 });
  out.glow.push({
    x: cx - nx * (d * 0.46),
    y: y0 + coreH + 0.08,
    z: cz - nz * (d * 0.46),
    yaw,
    sx: 0.22,
    sy: 0.16,
    sz: w * 0.92,
    color: cityAccent(accentHex, RENDER.neonBrightness * 1.15, cx, cz),
  });

  out.chamfered.push({
    x: cx,
    y: y0 + coreH + 0.7 + upperH / 2,
    z: cz,
    yaw,
    sx: d,
    sy: upperH,
    sz: w,
    color: tint,
    style,
  });
  out.dark.push({ x: cx, y: y0 + coreH + 0.7 + upperH + 0.25, z: cz, yaw, sx: d + 0.45, sy: 0.5, sz: w + 0.45 });
  state.topY = y0 + coreH + 0.7 + upperH;
}

/** Archetype 2: Exoskeleton Ribbed Mid-Rise (chamfered tower + external vertical ribs + mid truss band). */
export function emitExoskeleton(ctx: BuildingEmitContext) {
  const { out, cx, y0, cz, yaw, tx, tz, nx, nz, w, d, h, tint, hB, hC, frameHex, style, state } = ctx;
  const useChamfer = hB > 0.3;
  const bandY = y0 + h * 0.48;
  const bandH = 2.6;
  const lowH = bandY - y0;
  const hiH = h - lowH - bandH;
  (useChamfer ? out.chamfered : out.buildings).push({ x: cx, y: y0 + lowH / 2, z: cz, yaw, sx: d, sy: lowH, sz: w, color: tint, style });
  out.dark.push({ x: cx, y: bandY + bandH / 2, z: cz, yaw, sx: d * 0.88, sy: bandH, sz: w * 0.88 });
  out.trusses.push({ x: cx, y: bandY + bandH / 2, z: cz, yaw, sx: d * 0.98, sy: bandH, sz: w * 0.98 });
  (useChamfer ? out.chamfered : out.buildings).push({
    x: cx,
    y: bandY + bandH + hiH / 2,
    z: cz,
    yaw,
    sx: d * 0.96,
    sy: hiH,
    sz: w * 0.96,
    color: tint,
    style,
  });
  const ribCount = w > 18 ? 4 : 3;
  const fx = cx - nx * (d / 2 + 0.12);
  const fz = cz - nz * (d / 2 + 0.12);
  for (let r = 0; r < ribCount; r++) {
    const u = -0.44 + (0.88 * r) / (ribCount - 1);
    out.dark.push({
      x: fx + tx * (w * u),
      y: y0 + h / 2,
      z: fz + tz * (w * u),
      yaw,
      sx: 0.42,
      sy: h + 0.6,
      sz: 0.48,
    });
  }
  const edgeSign = hC > 0.5 ? 1 : -1;
  out.glow.push({
    x: fx + tx * (w * 0.46 * edgeSign),
    y: y0 + h * 0.54,
    z: fz + tz * (w * 0.46 * edgeSign),
    yaw,
    sx: 0.16,
    sy: h * 0.78,
    sz: 0.16,
    color: cityAccent(frameHex, RENDER.neonBrightness * 1.1),
  });
  state.topW = w * 0.96;
  state.topD = d * 0.96;
}

/** Archetype 4: Twin-Blade Skyline Megatower (stepped multi-shaft skyline hero + twin slanted crests). */
export function emitTwinBlade(ctx: BuildingEmitContext) {
  const { out, cx, y0, cz, yaw, tx, tz, nx, nz, w, d, h, tint, hB, hC, frameHex, style, state } = ctx;
  const baseH = h * 0.48;
  const coreH = h * 0.52;
  // Slightly inset base width (0.94w -> ±0.47w) so the side wing blade (outer face at 0.50w)
  // steps cleanly proud of the podium instead of z-fighting on a coplanar side plane.
  out.chamfered.push({ x: cx, y: y0 + baseH / 2, z: cz, yaw, sx: d, sy: baseH, sz: w * 0.94, color: tint, style });
  out.dark.push({ x: cx, y: y0 + baseH + 0.3, z: cz, yaw, sx: d * 1.03, sy: 0.65, sz: w * 1.03 });

  const cw = w * 0.68;
  const cd = d * 0.72;
  out.chamfered.push({ x: cx, y: y0 + baseH + coreH / 2, z: cz, yaw, sx: cd, sy: coreH, sz: cw, color: tint, style });

  const wingSide = hB > 0.5 ? 1 : -1;
  const wingH = h * (0.68 + hC * 0.14);
  const wingW = w * 0.32;
  const wingD = d * 0.78;
  out.buildings.push({
    x: cx + tx * (wingSide * w * 0.34),
    y: y0 + wingH / 2,
    z: cz + tz * (wingSide * w * 0.34),
    yaw,
    sx: wingD,
    sy: wingH,
    sz: wingW,
    color: tint,
    style: style === 2 ? 4 : 2,
  });

  out.glow.push({
    x: cx - nx * (cd / 2 + 0.16),
    y: y0 + h * 0.58,
    z: cz - nz * (cd / 2 + 0.16),
    yaw,
    sx: 0.24,
    sy: h * 0.66,
    sz: 0.24,
    color: cityAccent(frameHex, RENDER.neonBrightness * 1.15),
  });

  state.topW = cw;
  state.topD = cd;
  const bladeH = 6.5 + hC * 9.5;
  for (const s of [-1, 1] as const) {
    out.fins.push({
      x: cx + tx * (s * cw * 0.34),
      y: y0 + h + bladeH / 2,
      z: cz + tz * (s * cw * 0.34),
      yaw: yaw + (s > 0 ? 0 : Math.PI),
      sx: cd * 0.72,
      sy: bladeH,
      sz: Math.max(1.2, cw * 0.2),
    });
  }
}

/** Archetype 3: Stepped Cyber-Plaza Podium Tower (recessed framed lobby + chamfered upper shaft). */
export function emitPodium(ctx: BuildingEmitContext) {
  const { out, cx, y0, cz, yaw, nx, nz, w, d, h, tint, hB, style, state } = ctx;
  const ph = 6.4 + hB * 2.4;
  const wUp = w * 0.84;
  const dUp = d * 0.82;
  const hUp = h - ph;
  const backShift = (d - dUp) * 0.42;
  out.buildings.push({ x: cx, y: y0 + ph / 2, z: cz, yaw, sx: d, sy: ph, sz: w, color: tint, style });
  out.dark.push({ x: cx, y: y0 + ph + 0.2, z: cz, yaw, sx: d + 0.32, sy: 0.42, sz: w + 0.32 });
  state.topX = cx + nx * backShift;
  state.topZ = cz + nz * backShift;
  state.topW = wUp;
  state.topD = dUp;
  out.chamfered.push({
    x: state.topX,
    y: y0 + ph + hUp / 2,
    z: state.topZ,
    yaw,
    sx: dUp,
    sy: hUp,
    sz: wUp,
    color: tint,
    style,
  });
}

/** Archetype 5: Monolith Arcology Block (chamfered/box prism + mid collar + optional diagonal glass crown). */
export function emitMonolith(ctx: BuildingEmitContext) {
  const { out, cx, y0, cz, yaw, tx, tz, nx, nz, w, d, h, tint, hA, hB, hC, hD, style, state } = ctx;
  const useChamfer = hB > 0.35;
  (useChamfer ? out.chamfered : out.buildings).push({ x: cx, y: y0 + h / 2, z: cz, yaw, sx: d, sy: h, sz: w, color: tint, style });
  if (h > 22) {
    out.dark.push({ x: cx, y: y0 + h * 0.62, z: cz, yaw, sx: d * 1.03, sy: 1.1, sz: w * 1.03 });
  }
  if (h > 24 && hC > 0.56) {
    const crownH = 4.5 + hA * 6.0;
    const crownYaw = awayFromStreetYaw(yaw, tx, tz, nx, nz) + (hD > 0.5 ? 0 : Math.PI);
    out.wedges.push({
      x: cx,
      y: y0 + h + crownH / 2,
      z: cz,
      yaw: crownYaw,
      sx: d * 0.96,
      sy: crownH,
      sz: w * 0.96,
      color: tint,
      style,
    });
    state.topY = y0 + h + crownH;
    state.skipBoxRoofCap = true;
    state.skipStepTier = true;
  }
}
