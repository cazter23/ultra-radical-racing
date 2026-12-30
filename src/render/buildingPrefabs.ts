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
import {
  NEON_PALETTE,
  emitCantilever,
  emitCylinder,
  emitDataVault,
  emitExoskeleton,
  emitLowDetailBuilding,
  emitMountedBladeSign,
  emitMonolith,
  emitPavilion,
  emitPodium,
  emitRooftopMech,
  emitSkyGate,
  emitSpire,
  emitTwinBlade,
  emitZiggurat,
  type ArchetypeEmitter,
  type BuildingEmitContext,
  type BuildingEmitState,
} from './buildingArchetypes';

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

export { NEON_PALETTE };
export { hash01 };

const neonGlow = (rnd: () => number, x: number, z: number) =>
  cityAccent(NEON_PALETTE[Math.floor(rnd() * NEON_PALETTE.length)], RENDER.neonBrightness * (0.85 + rnd() * 0.3), x, z);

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

const ARCHETYPE_EMITTERS: Record<BuildingArchetype, ArchetypeEmitter> = {
  pavilion: emitPavilion,
  dataVault: emitDataVault,
  cylinder: emitCylinder,
  spire: emitSpire,
  skyGate: emitSkyGate,
  ziggurat: emitZiggurat,
  cantilever: emitCantilever,
  exoskeleton: emitExoskeleton,
  twinBlade: emitTwinBlade,
  podium: emitPodium,
  monolith: emitMonolith,
};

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

  const state: BuildingEmitState = {
    topX: cx,
    topZ: cz,
    topW: w,
    topD: d,
    topY: y0 + h,
    hasRoofGlowCap: false,
    skipStorefront: false,
    skipBoxRoofCap: false,
    skipStepTier: false,
    fasciaY: y0 + 4.25,
    isPortal: false,
    isCylinder: false,
  };
  const ctx: BuildingEmitContext = {
    out,
    plot,
    style,
    cx,
    y0,
    cz,
    yaw,
    tx,
    tz,
    nx,
    nz,
    w,
    d,
    h,
    row,
    rnd,
    district,
    detail,
    tint,
    hA,
    hB,
    hC,
    hD,
    accentHex,
    frameHex,
    state,
  };

  // ---- 1. Primary Architectural Massing (10 Neo-Tokyo Archetypes) -------------------------------
  if (!detail) emitLowDetailBuilding(ctx);
  else ARCHETYPE_EMITTERS[arch](ctx);

  // ---- 2. Stepped Upper Tier & Rooftop Neon Cap (exact PRNG sequence preserved) -----------------
  emitUpperTierAndCap(ctx);

  // ---- 3. Rooftop Architectural Crowns, HVAC Banks, Spires & Mid-Skyline Holo Pylons -----------
  emitRooftopCrowns(ctx);

  if (row !== 0) return;

  // ---- 4. Street-Front Dressing: Glazed Arcade, Sidewalk Canopy & Mounted Neo-Tokyo Signage -----
  emitStreetFrontDressing(ctx);
}

/** Shared rooftop step/cap section. Keeps the seeded PRNG draw order identical to the original. */
function emitUpperTierAndCap(ctx: BuildingEmitContext) {
  const { out, h, row, rnd, detail, hC, tint, style, nx, nz, yaw } = ctx;
  const { state } = ctx;
  if (h > 18 && rnd() < 0.35) {
    const w2 = state.topW * (0.45 + rnd() * 0.35);
    const d2 = state.topD * (0.45 + rnd() * 0.35);
    const h2 = h * (0.15 + rnd() * 0.35);
    const back = ((state.topD - d2) / 2) * rnd();
    if (!state.skipStepTier) {
      const x2 = state.topX + nx * back;
      const z2 = state.topZ + nz * back;
      (detail && hC > 0.45 ? out.chamfered : out.buildings).push({
        x: x2,
        y: state.topY + h2 / 2,
        z: z2,
        yaw,
        sx: d2,
        sy: h2,
        sz: w2,
        color: tint,
        style,
      });
      if (detail) {
        out.dark.push({
          x: state.topX,
          y: state.topY + 0.22,
          z: state.topZ,
          yaw,
          sx: state.topD * 1.02,
          sy: 0.44,
          sz: state.topW * 1.02,
        });
      }
      state.topX = x2;
      state.topZ = z2;
      state.topW = w2;
      state.topD = d2;
      state.topY += h2;
    }
  } else if (rnd() < (row === 2 ? 0.25 : 0.3)) {
    const capCol = neonGlow(rnd, state.topX, state.topZ); // preserve PRNG draw count
    if (!state.skipBoxRoofCap) {
      if (row === 2) {
        out.glow.push({
          x: state.topX,
          y: state.topY + 0.4,
          z: state.topZ,
          yaw,
          sx: state.topD * 1.02,
          sy: 0.8,
          sz: state.topW * 1.02,
          color: capCol,
        });
        state.hasRoofGlowCap = true;
      } else {
        out.glow.push({
          x: state.topX - nx * (state.topD / 2 - 0.2),
          y: state.topY + 0.2,
          z: state.topZ - nz * (state.topD / 2 - 0.2),
          yaw,
          sx: 0.35,
          sy: 0.35,
          sz: state.topW,
          color: capCol,
        });
      }
    }
  }
}

/** Shared rooftop crowns, mechanical decks, spires and mid-skyline holo pylons. */
function emitRooftopCrowns(ctx: BuildingEmitContext) {
  const { out, cx, y0, cz, yaw, tx, tz, nx, nz, row, detail, hA, hB, hC, accentHex } = ctx;
  const { state } = ctx;
  if (detail) {
    if (!state.hasRoofGlowCap && !state.skipBoxRoofCap) {
      out.dark.push({
        x: state.topX,
        y: state.topY + 0.22,
        z: state.topZ,
        yaw,
        sx: state.topD * 1.025,
        sy: 0.44,
        sz: state.topW * 1.025,
      });
    }
    if (!state.skipBoxRoofCap && state.topY - y0 > 20 && hA > 0.35) {
      emitRooftopMech(out, state.topX, state.topY, state.topZ, yaw, tx, tz, nx, nz, state.topW, state.topD, hA, hB);
    }
    if (!state.skipBoxRoofCap && row <= 1 && state.topY - y0 >= 22 && state.topW >= 8 && hC > 0.66) {
      const pyH = 7.5 + hA * 6.5;
      const pyW = Math.min(3.2, state.topW * 0.22);
      const px = state.topX - nx * (state.topD * 0.38);
      const pz = state.topZ - nz * (state.topD * 0.38);
      out.dark.push({ x: px + nx * 0.35, y: state.topY + pyH * 0.45, z: pz + nz * 0.35, yaw, sx: 0.35, sy: pyH * 0.9, sz: 0.35 });
      out.signs.push({
        x: px,
        y: state.topY + pyH / 2 + 0.6,
        z: pz,
        yaw,
        sx: 0.24,
        sy: pyH,
        sz: pyW,
        color: cityAccent(accentHex, 1, cx, cz),
        variant: (hB > 0.5 ? 2 : 0) as PropVariant,
      });
    }
    if ((row >= 1 || state.topY - y0 > 34) && state.topY - y0 > 30 && hB > 0.48) {
      const spireH = 8 + hA * 15;
      out.dark.push({ x: state.topX, y: state.topY + spireH / 2, z: state.topZ, yaw, sx: 0.36, sy: spireH, sz: 0.36 });
      if (hC > 0.48 && !state.isCylinder) {
        out.dark.push({
          x: state.topX + tx * (state.topW * 0.16),
          y: state.topY + spireH * 0.36,
          z: state.topZ + tz * (state.topW * 0.16),
          yaw,
          sx: 0.24,
          sy: spireH * 0.72,
          sz: 0.24,
        });
      }
      if (row === 2 && hA > 0.58) {
        const beaconHex = hB > 0.78 ? NEON_PALETTE[1] : NEON_PALETTE[0];
        out.glow.push({
          x: state.topX,
          y: state.topY + spireH * 0.86,
          z: state.topZ,
          yaw,
          sx: 0.65,
          sy: 0.6,
          sz: 0.65,
          color: cityAccent(beaconHex, RENDER.neonBrightness * 1.08, cx, cz),
        });
      }
    }
  }
}

/** Shared street-front glazed arcade, sidewalk canopy and mounted Neo-Tokyo signage. */
function emitStreetFrontDressing(ctx: BuildingEmitContext) {
  const { out, cx, y0, cz, yaw, tx, tz, nx, nz, w, d, h, rnd, detail, district, hA, hB, hC, hD, accentHex } = ctx;
  const { state } = ctx;
  const fx = cx - nx * (d / 2);
  const fz = cz - nz * (d / 2);
  if (rnd() < 0.55) {
    const warm = rnd() < 0.6;
    if (!warm) rnd(); // preserve seeded PRNG call count
    const shade = 0.58 + rnd() * 0.16;
    if (!state.skipStorefront) {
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
    if (!state.isPortal && !state.isCylinder) {
      const variant: PropVariant = (hA < 0.35 ? 0 : hA < 0.68 ? 1 : hA < 0.85 ? 6 : 7) as PropVariant;
      out.signs.push({
        x: fx - nx * 0.18,
        y: state.fasciaY,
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
    if (!state.isCylinder) {
      const anchorA = state.isPortal ? (a >= 0 ? w * 0.34 : -w * 0.34) : a;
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
  if (detail && !hasBlade && !state.isCylinder && !state.isPortal && h > 16 && (district === 'commercial' ? hC > 0.42 : hC > 0.7)) {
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
  if (detail && district === 'commercial' && !state.isCylinder && !state.isPortal && h > 15 && w > 12 && hD > 0.72) {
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
