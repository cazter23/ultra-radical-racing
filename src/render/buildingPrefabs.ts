// Track-agnostic Daytime Neo-Tokyo architectural building & elevated transit skytube prefabs.
// Accepts world-space footprints with explicit `y0` ground elevation so the future 3D elevated
// city circuits can import and emit the exact same high-detail buildings without rewriting art.
import * as THREE from 'three';
import { RENDER } from './renderConfig';
import { originalRules } from './districts';
import { cityAccent, hash01, type BuildingStyle } from './buildingMaterials';
import type { PropVariant } from './cityProps';
import type {
  BoxInstance,
  BuildingBoxInstance,
  CityBatches,
  VariantBoxInstance,
} from './cityKit';

export type { BoxInstance, BuildingBoxInstance, CityBatches, VariantBoxInstance };

export type DistrictKind = 'downtown' | 'commercial' | 'industrial' | 'waterfront' | 'mixed';

export type BuildingArchetype =
  | 'cantilever'
  | 'exoskeleton'
  | 'podium'
  | 'twinBlade'
  | 'monolith'
  | 'cylinder'
  | 'spire'
  | 'skyGate'
  | 'ziggurat'
  | 'pavilion'
  | 'dataVault';

export interface BuildingPlot {
  cx: number;
  y0: number; // ground elevation (0 on flat routes; road/terrain height on 3D tracks)
  cz: number;
  yaw: number;
  tx: number; // unit tangent along street (local +Z)
  tz: number;
  nx: number; // unit normal pointing AWAY from the street
  nz: number;
  w: number; // width along street (local Z)
  d: number; // depth away from street (local X)
  h: number; // total base height (m)
  row: 0 | 1 | 2; // 0 = street front, 1 = mid back row, 2 = distant skyline
  rnd: () => number; // seeded PRNG (call order preserved for flat-route parity)
  /** Optional district theme biasing style & archetype selection for future multi-district maps. */
  district?: DistrictKind;
  /** Optional explicit archetype override for hand-authored map plots. */
  archetype?: BuildingArchetype;
  /** Optional explicit facade style override (0..7) for hand-authored map plots. */
  style?: BuildingStyle;
}

export interface SkytubeSpan {
  x: number;
  y0: number;
  z: number;
  yaw: number;
  rx: number; // unit right-hand vector across road
  rz: number;
  leftPier: number; // distance left of center to outer pier
  rightPier: number; // distance right of center to outer pier
  clearanceY: number; // underside clearance above y0 (e.g. 15.5 m)
  accentHex: number;
}

export const NEON_PALETTE = [0x00e8ff, 0xff36c6, 0xff9a28, 0x38b8ff, 0x76ff4a] as const;

export { hash01 };

const neonGlow = (rnd: () => number, x: number, z: number) =>
  cityAccent(NEON_PALETTE[Math.floor(rnd() * NEON_PALETTE.length)], RENDER.neonBrightness * (0.85 + rnd() * 0.3), x, z);

/** Returns yaw where local +X points AWAY from the street (tall wedge back) and -X faces the street. */
function awayFromStreetYaw(yaw: number, tx: number, tz: number, nx: number, nz: number) {
  return tz * nx - tx * nz >= 0 ? yaw : yaw + Math.PI;
}

/** Distributes all 8 Neo-Tokyo architectural styles by height, urban row, and optional district. */
function pickNeoTokyoStyle(cx: number, cz: number, h: number, row: number, district: DistrictKind): BuildingStyle {
  const u = hash01(cx, cz, row + 3);
  if (district === 'industrial') {
    if (u < 0.36) return 7; // windowless cyber-industrial vault
    if (u < 0.66) return 2; // dark graphite monolith
    if (u < 0.84) return 3; // ribbed corporate block
    return 1;
  }
  if (district === 'waterfront') {
    if (u < 0.34) return 6; // terraced sky-planters
    if (u < 0.64) return 5; // warm pearl-champagne ceramic
    if (u < 0.84) return 4; // bright diagrid sky-glass
    return 0;
  }
  if (district === 'commercial') {
    if (u < 0.26) return 5; // bright pearl-champagne
    if (u < 0.48) return 1; // concrete + brise-soleil
    if (u < 0.68) return 3; // ribbed megablock
    if (u < 0.84) return 4; // diagrid glass
    return 6;
  }
  if (district === 'downtown') {
    if (u < 0.28) return 0; // deep tech curtain glass
    if (u < 0.54) return 4; // diagrid diamond-truss glass
    if (u < 0.76) return 2; // graphite monolith
    return 5;
  }
  if (row === 2 || h > 44) {
    if (u < 0.28) return 0; // deep technical curtain-glass skyscraper
    if (u < 0.44) return 4; // diagrid diamond-truss sky-glass
    if (u < 0.66) return 2; // dark graphite titanium monolith + data veins
    if (u < 0.84) return 5; // sunlit pearl-champagne ceramic + bronze glass
    return 3;               // ribbed corporate megablock
  }
  if (row === 1) {
    if (u < 0.20) return 0;
    if (u < 0.34) return 4;
    if (u < 0.54) return 5;
    if (u < 0.72) return 6; // terraced ribbon-window + emerald sky-planters
    if (u < 0.86) return 2;
    return 3;
  }
  // Street front: lively mix of bright ceramic, terraced planters, concrete louvres, diagrid glass & graphite
  if (u < 0.20) return 5;
  if (u < 0.38) return 6;
  if (u < 0.56) return 1;
  if (u < 0.68) return 4;
  if (u < 0.82) return 2;
  if (u < 0.92) return 0;
  return 3;
}

/** Emits a layered rooftop mechanical deck (HVAC bank + intake shroud + comms mast). */
function emitRooftopMech(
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
function emitMountedBladeSign(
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

/**
 * Emits one high-detail Daytime Neo-Tokyo building into `out` across 10 architectural archetypes.
 * Preserves the caller's seeded PRNG draw sequence when called from `city.ts`.
 */
export function emitNeoTokyoBuilding(out: CityBatches, plot: BuildingPlot) {
  const { cx, y0, cz, yaw, tx, tz, nx, nz, w, d, h, row, rnd } = plot;
  // Keep one seeded draw per plot, regardless of the palette.
  const tints = RENDER.lookPreset === 'daylight' && row < 2 && h < 60
    ? originalRules(plot.district ?? 'mixed').palette
    : [0xd8e0ea, 0xbec8d6, 0xccd2dc, 0xb0bccb];
  const tint = new THREE.Color(tints[Math.floor(rnd() * tints.length)]);
  const district: DistrictKind = plot.district ?? 'mixed';
  const style = plot.style ?? pickNeoTokyoStyle(cx, cz, h, row, district);
  const detail = RENDER.buildingDetail >= 1;
  const hA = hash01(cx, cz, 11);
  const hB = hash01(cx, cz, 29);
  const hC = hash01(cx, cz, 53);
  const hD = hash01(cx, cz, 79);
  const accentHex = NEON_PALETTE[Math.floor(hC * 3)]; // cyan, hot magenta, or electric amber

  // The diagrid and ribbed atlas styles tint the entire frame, including the window surrounds.
  const frameHex = RENDER.lookPreset === 'daylight'
    ? [0xd4dce6, 0x8f9eb0, 0x5c6d80][Math.floor(hD * 3)]
    : accentHex;
  if (RENDER.lookPreset === 'daylight' && (style === 3 || style === 4)) tint.setHex(frameHex);

  const targetList = (useChamfer: boolean) => (useChamfer ? out.chamfered : out.buildings);

  // Resolve final archetype (respecting explicit plot.archetype override or district weighting)
  let arch: BuildingArchetype = plot.archetype ?? 'monolith';
  if (!plot.archetype && detail) {
    if (row === 0 && h < 22 && (district === 'commercial' ? hA < 0.44 : hA < 0.32)) arch = 'pavilion';
    else if (row === 0 && h < 24 && (district === 'industrial' ? hA < 0.78 : hA < 0.54)) arch = 'dataVault';
    else if (w >= 11 && d >= 11 && h >= 16 && (district === 'downtown' || district === 'waterfront' ? hD < 0.24 : hD < 0.18)) arch = 'cylinder';
    else if ((row >= 1 || h > 28) && h >= 26 && (district === 'downtown' ? hD < 0.54 : hD < 0.43)) arch = 'spire';
    else if (w >= 16 && h >= 18 && hD < 0.59) arch = 'skyGate';
    else if (row <= 1 && w >= 12 && d >= 10 && h >= 16 && (district === 'waterfront' ? hD < 0.88 : hD < 0.75)) arch = 'ziggurat';
    else if (row === 0 && h >= 14 && w >= 10 && d >= 10 && (district === 'commercial' ? hA < 0.52 : hA < 0.34)) arch = 'cantilever';
    else if (row === 0 && w >= 12 && h >= 16 && hA < 0.66) arch = 'exoskeleton';
    else if ((row >= 1 || h > 34) && h > 30 && hA < 0.62) arch = 'twinBlade';
    else if (row === 0 && w > 13 && h > 16) arch = 'podium';
    else arch = 'monolith';
  }

  let topX = cx;
  let topZ = cz;
  let topW = w;
  let topD = d;
  let topY = y0 + h;
  let hasRoofGlowCap = false;
  let skipStorefront = false;
  let skipBoxRoofCap = false;
  let skipStepTier = false;
  let fasciaY = y0 + 4.25;
  let isPortal = false;
  let isCylinder = false;

  // ---- 1. Primary Architectural Massing (10 Neo-Tokyo Archetypes) -------------------------------
  if (!detail) {
    out.buildings.push({ x: cx, y: y0 + h / 2, z: cz, yaw, sx: d, sy: h, sz: w, color: tint, style });
  } else if (arch === 'pavilion') {
    // Archetype 10a: Slanted-Roof Cyber-Pavilion / Showroom (bold diagonal wedge breaking flat rooflines)
    skipBoxRoofCap = true;
    skipStepTier = true;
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
    fasciaY = y0 + Math.min(4.1, h * 0.34);
  } else if (arch === 'dataVault') {
    // Archetype 10b: Cyber-Industrial Data-Centre / Substation Vault (windowless ribbed block + exhaust truss)
    skipStorefront = true;
    skipStepTier = true;
    const useChamfer = hB > 0.4;
    targetList(useChamfer).push({ x: cx, y: y0 + h / 2, z: cz, yaw, sx: d, sy: h, sz: w, color: tint, style: 7 });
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
    topY = y0 + h + cageH;
    skipBoxRoofCap = true;
  } else if (arch === 'cylinder') {
    // Archetype 6: Cylindrical / Oval Glass Drum Tower (smooth curved curtain-wall + circular structural rings)
    isCylinder = true;
    skipStorefront = true;
    skipBoxRoofCap = true;
    skipStepTier = true;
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
      hasRoofGlowCap = true;
    }
    topW = diamW * 0.62;
    topD = diamD * 0.62;
    topY = y0 + h + capH;
  } else if (arch === 'spire') {
    // Archetype 7: Tapered Faceted Spire / Obelisk Landmark (sculptural narrowing octagonal skyscraper)
    skipBoxRoofCap = true;
    skipStepTier = true;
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
    hasRoofGlowCap = true;
    topW = crownW * 0.8;
    topD = crownD * 0.8;
    topY = y0 + h + 0.6 + apexH;
  } else if (arch === 'skyGate') {
    // Archetype 8: Twin-Tower Sky-Gate (Portal) Block — two slim shafts with an open sky-void + high glazed skybridge
    isPortal = true;
    skipStorefront = true;
    skipBoxRoofCap = true;
    skipStepTier = true;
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
    topX = cx - tx * offsetZ;
    topZ = cz - tz * offsetZ;
    topW = shaftW;
    topD = d * 0.94;
  } else if (arch === 'ziggurat') {
    // Archetype 9: Terraced Ziggurat Arcology (3–4 receding concrete/greenery terraces + angled penthouse)
    skipStepTier = true;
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
      targetList(useChamfer).push({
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
    skipBoxRoofCap = true;
    topX = curX;
    topZ = curZ;
    topW = curW * 0.78;
    topD = curD * 0.78;
    topY = curY + 0.4 + pentH;
  } else if (arch === 'cantilever') {
    // Archetype 1: Cantilevered Cyber-Metro Megablock (recessed 3D X-brace truss core + bold overhang)
    skipStorefront = true;
    fasciaY = y0 + 8.8;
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
    topY = y0 + coreH + 0.7 + upperH;
  } else if (arch === 'exoskeleton') {
    // Archetype 2: Exoskeleton Ribbed Mid-Rise (chamfered tower + external vertical ribs + mid truss band)
    const useChamfer = hB > 0.3;
    const bandY = y0 + h * 0.48;
    const bandH = 2.6;
    const lowH = bandY - y0;
    const hiH = h - lowH - bandH;
    targetList(useChamfer).push({ x: cx, y: y0 + lowH / 2, z: cz, yaw, sx: d, sy: lowH, sz: w, color: tint, style });
    out.dark.push({ x: cx, y: bandY + bandH / 2, z: cz, yaw, sx: d * 0.88, sy: bandH, sz: w * 0.88 });
    out.trusses.push({ x: cx, y: bandY + bandH / 2, z: cz, yaw, sx: d * 0.98, sy: bandH, sz: w * 0.98 });
    targetList(useChamfer).push({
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
    topW = w * 0.96;
    topD = d * 0.96;
  } else if (arch === 'twinBlade') {
    // Archetype 4: Twin-Blade Skyline Megatower (stepped multi-shaft skyline hero + twin slanted crests)
    const baseH = h * 0.48;
    const coreH = h * 0.52;
    out.chamfered.push({ x: cx, y: y0 + baseH / 2, z: cz, yaw, sx: d, sy: baseH, sz: w, color: tint, style });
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

    topW = cw;
    topD = cd;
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
  } else if (arch === 'podium') {
    // Archetype 3: Stepped Cyber-Plaza Podium Tower (recessed framed lobby + chamfered upper shaft)
    const ph = 6.4 + hB * 2.4;
    const wUp = w * 0.84;
    const dUp = d * 0.82;
    const hUp = h - ph;
    const backShift = (d - dUp) * 0.42;
    out.buildings.push({ x: cx, y: y0 + ph / 2, z: cz, yaw, sx: d, sy: ph, sz: w, color: tint, style });
    out.dark.push({ x: cx, y: y0 + ph + 0.2, z: cz, yaw, sx: d + 0.32, sy: 0.42, sz: w + 0.32 });
    topX = cx + nx * backShift;
    topZ = cz + nz * backShift;
    topW = wUp;
    topD = dUp;
    out.chamfered.push({
      x: topX,
      y: y0 + ph + hUp / 2,
      z: topZ,
      yaw,
      sx: dUp,
      sy: hUp,
      sz: wUp,
      color: tint,
      style,
    });
  } else {
    // Archetype 5: Monolith Arcology Block (chamfered/box prism + mid collar + optional diagonal glass crown)
    const useChamfer = hB > 0.35;
    targetList(useChamfer).push({ x: cx, y: y0 + h / 2, z: cz, yaw, sx: d, sy: h, sz: w, color: tint, style });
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
      topY = y0 + h + crownH;
      skipBoxRoofCap = true;
      skipStepTier = true;
    }
  }

  // ---- 2. Stepped Upper Tier & Rooftop Neon Cap (exact PRNG sequence preserved) -----------------
  if (h > 18 && rnd() < 0.35) {
    const w2 = topW * (0.45 + rnd() * 0.35);
    const d2 = topD * (0.45 + rnd() * 0.35);
    const h2 = h * (0.15 + rnd() * 0.35);
    const back = ((topD - d2) / 2) * rnd();
    if (!skipStepTier) {
      const x2 = topX + nx * back;
      const z2 = topZ + nz * back;
      targetList(detail && hC > 0.45).push({
        x: x2,
        y: topY + h2 / 2,
        z: z2,
        yaw,
        sx: d2,
        sy: h2,
        sz: w2,
        color: tint,
        style,
      });
      if (detail) {
        out.dark.push({ x: topX, y: topY + 0.22, z: topZ, yaw, sx: topD * 1.02, sy: 0.44, sz: topW * 1.02 });
      }
      topX = x2;
      topZ = z2;
      topW = w2;
      topD = d2;
      topY += h2;
    }
  } else if (rnd() < (row === 2 ? 0.25 : 0.3)) {
    const capCol = neonGlow(rnd, topX, topZ); // preserve PRNG draw count
    if (!skipBoxRoofCap) {
      if (row === 2) {
        out.glow.push({
          x: topX,
          y: topY + 0.4,
          z: topZ,
          yaw,
          sx: topD * 1.02,
          sy: 0.8,
          sz: topW * 1.02,
          color: capCol,
        });
        hasRoofGlowCap = true;
      } else {
        out.glow.push({
          x: topX - nx * (topD / 2 - 0.2),
          y: topY + 0.2,
          z: topZ - nz * (topD / 2 - 0.2),
          yaw,
          sx: 0.35,
          sy: 0.35,
          sz: topW,
          color: capCol,
        });
      }
    }
  }

  // ---- 3. Rooftop Architectural Crowns, HVAC Banks, Spires & Mid-Skyline Holo Pylons -----------
  if (detail) {
    if (!hasRoofGlowCap && !skipBoxRoofCap) {
      out.dark.push({ x: topX, y: topY + 0.22, z: topZ, yaw, sx: topD * 1.025, sy: 0.44, sz: topW * 1.025 });
    }
    if (!skipBoxRoofCap && topY - y0 > 20 && hA > 0.35) {
      emitRooftopMech(out, topX, topY, topZ, yaw, tx, tz, nx, nz, topW, topD, hA, hB);
    }
    if (!skipBoxRoofCap && row <= 1 && topY - y0 >= 22 && topW >= 8 && hC > 0.66) {
      const pyH = 7.5 + hA * 6.5;
      const pyW = Math.min(3.2, topW * 0.22);
      const px = topX - nx * (topD * 0.38);
      const pz = topZ - nz * (topD * 0.38);
      out.dark.push({ x: px + nx * 0.35, y: topY + pyH * 0.45, z: pz + nz * 0.35, yaw, sx: 0.35, sy: pyH * 0.9, sz: 0.35 });
      out.signs.push({
        x: px,
        y: topY + pyH / 2 + 0.6,
        z: pz,
        yaw,
        sx: 0.24,
        sy: pyH,
        sz: pyW,
        color: cityAccent(accentHex, 1, cx, cz),
        variant: (hB > 0.5 ? 2 : 0) as PropVariant,
      });
    }
    if ((row >= 1 || topY - y0 > 34) && topY - y0 > 30 && hB > 0.48) {
      const spireH = 8 + hA * 15;
      out.dark.push({ x: topX, y: topY + spireH / 2, z: topZ, yaw, sx: 0.36, sy: spireH, sz: 0.36 });
      if (hC > 0.48 && !isCylinder) {
        out.dark.push({
          x: topX + tx * (topW * 0.16),
          y: topY + spireH * 0.36,
          z: topZ + tz * (topW * 0.16),
          yaw,
          sx: 0.24,
          sy: spireH * 0.72,
          sz: 0.24,
        });
      }
      if (row === 2 && hA > 0.58) {
        const beaconHex = hB > 0.78 ? NEON_PALETTE[1] : NEON_PALETTE[0];
        out.glow.push({
          x: topX,
          y: topY + spireH * 0.86,
          z: topZ,
          yaw,
          sx: 0.65,
          sy: 0.6,
          sz: 0.65,
          color: cityAccent(beaconHex, RENDER.neonBrightness * 1.08, cx, cz),
        });
      }
    }
  }

  if (row !== 0) return;

  // ---- 4. Street-Front Dressing: Glazed Arcade, Sidewalk Canopy & Mounted Neo-Tokyo Signage -----
  const fx = cx - nx * (d / 2);
  const fz = cz - nz * (d / 2);
  if (rnd() < 0.55) {
    const warm = rnd() < 0.6;
    if (!warm) rnd(); // preserve seeded PRNG call count
    const shade = 0.58 + rnd() * 0.16;
    if (!skipStorefront) {
      const c = warm
        ? new THREE.Color(0x4b7499).multiplyScalar(shade + 0.02)
        : new THREE.Color(0x325b82).multiplyScalar(shade);
      out.glow.push({ x: fx - nx * 0.14, y: y0 + 1.5, z: fz - nz * 0.14, yaw, sx: 0.16, sy: 2.5, sz: w * 0.84, color: c });
      if (detail) {
        const proj = Math.min(0.85, Math.max(0.25, RENDER.citySetback * 0.36));
        out.dark.push({ x: fx - nx * (proj / 2), y: y0 + 3.22, z: fz - nz * (proj / 2), yaw, sx: proj, sy: 0.26, sz: w * 0.88 });
        for (const u of [-0.42, 0, 0.42]) {
          out.dark.push({ x: fx - nx * 0.14 + tx * (w * u), y: y0 + 1.6, z: fz - nz * 0.14 + tz * (w * u), yaw, sx: 0.28, sy: 3.2, sz: 0.28 });
        }
      }
    }
  }

  // Horizontal street-front holographic fascia sign (skipped across open portal gap or cylindrical drums)
  if (rnd() < 0.45) {
    const sw = w * (0.55 + rnd() * 0.3);
    const hex = NEON_PALETTE[Math.floor(rnd() * NEON_PALETTE.length)];
    rnd(); // preserve seeded PRNG draw count
    if (!isPortal && !isCylinder) {
      const variant: PropVariant = (hA < 0.35 ? 0 : hA < 0.68 ? 1 : hA < 0.85 ? 6 : 7) as PropVariant;
      out.signs.push({
        x: fx - nx * 0.18,
        y: fasciaY,
        z: fz - nz * 0.18,
        yaw,
        sx: 0.18,
        sy: 1.25,
        sz: sw,
        color: cityAccent(hex, 1, fx, fz),
        variant,
      });
    }
  }

  // Tall Neo-Tokyo vertical holographic blade sign mounted with 3D titanium brackets (including Akihabara Variant 5!)
  let hasBlade = false;
  if (h > 10 && rnd() < 0.32) {
    hasBlade = true;
    const a = (rnd() - 0.5) * Math.max(0, w - 3);
    const bh = Math.min(6.0 + rnd() * 5.2, Math.max(4.8, h - 4.2));
    const hex = NEON_PALETTE[Math.floor(rnd() * NEON_PALETTE.length)];
    rnd(); // preserve seeded PRNG draw count
    if (!isCylinder) {
      const anchorA = isPortal ? (a >= 0 ? w * 0.34 : -w * 0.34) : a;
      const variant: PropVariant = (hB < 0.34 ? 2 : hB < 0.67 ? 3 : 5) as PropVariant;
      emitMountedBladeSign(
        out,
        fx + tx * anchorA,
        fz + tz * anchorA,
        y0 + 5.6 + bh / 2,
        yaw,
        nx,
        nz,
        1.26,
        bh,
        hex,
        variant,
      );
    }
  }
  // Extra Akihabara stacked blade sign or curved wrap-around corner billboard in commercial districts
  if (detail && !hasBlade && !isCylinder && !isPortal && h > 16 && (district === 'commercial' ? hC > 0.42 : hC > 0.7)) {
    const bh = Math.min(6.8 + hA * 4.5, h - 5.0);
    const a = (hB - 0.5) * Math.max(0, w - 4);
    emitMountedBladeSign(
      out,
      fx + tx * a,
      fz + tz * a,
      y0 + 5.8 + bh / 2,
      yaw,
      nx,
      nz,
      1.26,
      bh,
      accentHex,
      (hA < 0.35 ? 2 : hA < 0.7 ? 5 : 3) as PropVariant,
    );
  }
  if (detail && district === 'commercial' && !isCylinder && !isPortal && h > 15 && w > 12 && hD > 0.72) {
    // Wrap-around curved holographic corner media screen on prominent commercial corners!
    const cornerSide = hB > 0.5 ? 1 : -1;
    out.curvedSigns.push({
      x: fx + tx * (cornerSide * (w * 0.46)) - nx * 0.2,
      y: y0 + 7.4,
      z: fz + tz * (cornerSide * (w * 0.46)) - nz * 0.2,
      yaw: yaw + (cornerSide > 0 ? 0.65 : -0.65),
      sx: 3.6,
      sy: 3.4,
      sz: 3.6,
      color: cityAccent(accentHex, 1, cx, cz),
      variant: 6,
    });
  }
}

/**
 * Emits an elevated enclosed Neo-Tokyo transit skytube spanning high above a straightaway.
 * Uses only existing instanced batches (trusses, dark titanium framing, glazed cabin, neon rails).
 */
export function emitTransitSkytube(out: CityBatches, span: SkytubeSpan) {
  const { x, y0, z, yaw, rx, rz, leftPier, rightPier, clearanceY, accentHex } = span;
  const totalSpan = leftPier + rightPier;
  const midOff = (rightPier - leftPier) / 2;
  const mx = x + rx * midOff;
  const mz = z + rz * midOff;
  const deckY = y0 + clearanceY;
  const tubeH = 3.2;
  const tubeW = 3.4;

  const railColor = cityAccent(accentHex, RENDER.neonBrightness * 1.32, x, z);
  const tx = Math.sin(yaw);
  const tz = Math.cos(yaw);
  for (const lat of [-leftPier, rightPier]) {
    const px = x + rx * lat;
    const pz = z + rz * lat;
    const pierH = clearanceY + tubeH + 1.4;
    out.dark.push({ x: px, y: y0 + pierH / 2, z: pz, yaw, sx: 1.65, sy: pierH, sz: 2.15 });
    out.trusses.push({ x: px, y: y0 + clearanceY * 0.55, z: pz, yaw, sx: 2.05, sy: clearanceY * 0.85, sz: 2.55 });
    const inward = lat > 0 ? -1 : 1;
    out.glow.push({
      x: px + rx * (inward * 0.92),
      y: y0 + clearanceY * 0.56,
      z: pz + rz * (inward * 0.92),
      yaw,
      sx: 0.16,
      sy: clearanceY * 0.78,
      sz: 0.22,
      color: railColor,
    });
  }

  out.dark.push({ x: mx, y: deckY - 0.35, z: mz, yaw, sx: totalSpan + 1.4, sy: 0.7, sz: tubeW + 0.5 });
  out.dark.push({ x: mx, y: deckY + tubeH + 0.35, z: mz, yaw, sx: totalSpan + 1.4, sy: 0.7, sz: tubeW + 0.5 });

  const trussSegs = Math.max(2, Math.round(totalSpan / 5.5));
  const segLen = totalSpan / trussSegs;
  for (let k = 0; k < trussSegs; k++) {
    const lat = -leftPier + (k + 0.5) * segLen;
    out.trusses.push({
      x: x + rx * lat,
      y: deckY - 1.45,
      z: z + rz * lat,
      yaw,
      sx: segLen * 0.96,
      sy: 1.5,
      sz: tubeW * 0.82,
    });
  }

  out.buildings.push({
    x: mx,
    y: deckY + tubeH / 2,
    z: mz,
    yaw,
    sx: totalSpan,
    sy: tubeH,
    sz: tubeW,
    color: new THREE.Color(0xe6f2ff),
    style: 4,
  });

  for (const s of [-1, 1] as const) {
    out.glow.push({
      x: mx + tx * (s * (tubeW * 0.54)),
      y: deckY - 0.22,
      z: mz + tz * (s * (tubeW * 0.54)),
      yaw,
      sx: totalSpan + 0.8,
      sy: 0.2,
      sz: 0.2,
      color: railColor,
    });
  }
}
