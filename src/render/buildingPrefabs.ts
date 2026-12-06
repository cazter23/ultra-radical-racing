// Track-agnostic Daytime Neo-Tokyo architectural building & elevated transit skytube prefabs.
// Accepts world-space footprints with explicit `y0` ground elevation so the future 3D elevated
// city circuits can import and emit the exact same high-detail buildings without rewriting art.
import * as THREE from 'three';
import { RENDER } from './renderConfig';
import { glow } from '../track/trackMesh';
import type { BuildingStyle } from './buildingMaterials';
import type { PropVariant } from './cityProps';

export interface BoxInstance {
  x: number;
  y: number;
  z: number;
  yaw: number;
  sx: number;
  sy: number;
  sz: number;
  color?: THREE.Color;
}

export interface BuildingBoxInstance extends BoxInstance {
  style: BuildingStyle;
}

export interface VariantBoxInstance extends BoxInstance {
  variant: PropVariant;
}

export interface CityBatches {
  buildings: BuildingBoxInstance[];
  chamfered: BuildingBoxInstance[];
  dark: BoxInstance[];
  trusses: BoxInstance[];
  fins: BoxInstance[];
  glow: BoxInstance[];
  signs: VariantBoxInstance[];
}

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

/** Deterministic spatial hash in [0, 1) — drives architectural detail without perturbing seeded RNG. */
export function hash01(x: number, z: number, salt: number) {
  const s = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

const neonGlow = (rnd: () => number, k = 1) =>
  glow(NEON_PALETTE[Math.floor(rnd() * NEON_PALETTE.length)], RENDER.neonBrightness * k * (0.85 + rnd() * 0.3));

function pickNeoTokyoStyle(cx: number, cz: number, h: number, row: number): BuildingStyle {
  const u = hash01(cx, cz, row + 3);
  if (row === 2 || h > 44) {
    if (u < 0.38) return 0; // deep technical curtain-glass skyscraper
    if (u < 0.70) return 2; // dark graphite titanium monolith + data veins
    if (u < 0.88) return 3; // ribbed corporate megablock
    return 1;               // concrete + angled brise-soleil
  }
  if (row === 1) {
    if (u < 0.30) return 0;
    if (u < 0.58) return 2;
    if (u < 0.82) return 3;
    return 1;
  }
  // Street front: high-contrast alternation of bright concrete/louvre, dark graphite, tech glass & ribbed blocks
  if (u < 0.28) return 1;
  if (u < 0.56) return 2;
  if (u < 0.80) return 0;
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
  // Secondary cooling unit & angled exhaust cowl beside the main penthouse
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
    color: new THREE.Color(hex),
    variant,
  });
  // Top & bottom 3D brushed-titanium cantilever mounting brackets bridging wall to blade frame
  const bx = wallX - nx * (proj * 0.52);
  const bz = wallZ - nz * (proj * 0.52);
  for (const dy of [-height * 0.36, height * 0.36]) {
    out.dark.push({ x: bx, y: yCenter + dy, z: bz, yaw, sx: proj * 0.96, sy: 0.16, sz: 0.16 });
  }
}

/**
 * Emits one high-detail Daytime Neo-Tokyo building into `out`.
 * Preserves the caller's seeded PRNG draw sequence when called from `city.ts`.
 */
export function emitNeoTokyoBuilding(out: CityBatches, plot: BuildingPlot) {
  const { cx, y0, cz, yaw, tx, tz, nx, nz, w, d, h, row, rnd } = plot;
  const tints = [
    new THREE.Color(0xf4f8fc),
    new THREE.Color(0xe3ecf7),
    new THREE.Color(0xdce6f2),
    new THREE.Color(0xeef2f8),
  ];
  const tint = tints[Math.floor(rnd() * tints.length)];
  const style = pickNeoTokyoStyle(cx, cz, h, row);
  const detail = RENDER.buildingDetail >= 1;
  const hA = hash01(cx, cz, 11);
  const hB = hash01(cx, cz, 29);
  const hC = hash01(cx, cz, 53);
  const accentHex = NEON_PALETTE[Math.floor(hC * 3)]; // cyan, hot magenta, or electric amber

  const targetList = (useChamfer: boolean) => (useChamfer ? out.chamfered : out.buildings);

  let topX = cx;
  let topZ = cz;
  let topW = w;
  let topD = d;
  let topY = y0 + h;
  let hasRoofGlowCap = false;
  let isCantilever = false;

  // ---- 1. Primary Architectural Massing (5 Neo-Tokyo Archetypes) --------------------------------
  if (!detail) {
    out.buildings.push({ x: cx, y: y0 + h / 2, z: cz, yaw, sx: d, sy: h, sz: w, color: tint, style });
  } else if (row === 0 && h >= 14 && w >= 10 && d >= 10 && hA < 0.34) {
    // Archetype 1: Cantilevered Cyber-Metro Megablock (recessed 3D X-brace truss core + bold overhang)
    isCantilever = true;
    const coreH = Math.min(h * 0.42, 6.8 + hB * 3.0);
    const upperH = h - coreH;
    const coreD = d * 0.62;
    const coreW = w * 0.72;
    const coreShift = (d - coreD) * 0.42; // pushed away from street so upper block dramatically overhangs!
    const coreX = cx + nx * coreShift;
    const coreZ = cz + nz * coreShift;

    // Dark brushed-titanium inner core + exposed 3D X-brace steel exoskeleton cage around base
    out.dark.push({ x: coreX, y: y0 + coreH / 2, z: coreZ, yaw, sx: coreD * 0.84, sy: coreH, sz: coreW * 0.84 });
    out.trusses.push({ x: coreX, y: y0 + coreH / 2, z: coreZ, yaw, sx: coreD * 1.04, sy: coreH, sz: coreW * 1.04 });

    // Flanking colonnade buttress fins supporting the street-side cantilever lip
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

    // Thick structural transfer slab + recessed glowing neon underside strip
    out.dark.push({ x: cx, y: y0 + coreH + 0.35, z: cz, yaw, sx: d + 0.35, sy: 0.7, sz: w + 0.35 });
    out.glow.push({
      x: cx - nx * (d * 0.46),
      y: y0 + coreH + 0.08,
      z: cz - nz * (d * 0.46),
      yaw,
      sx: 0.22,
      sy: 0.16,
      sz: w * 0.92,
      color: glow(accentHex, RENDER.neonBrightness * 1.15),
    });

    // Overhanging chamfered upper block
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
    // Crisp dark visor cornice capping the cantilevered volume
    out.dark.push({ x: cx, y: y0 + coreH + 0.7 + upperH + 0.25, z: cz, yaw, sx: d + 0.45, sy: 0.5, sz: w + 0.45 });
    topY = y0 + coreH + 0.7 + upperH;
  } else if (row === 0 && w >= 12 && h >= 16 && hA < 0.66) {
    // Archetype 2: Exoskeleton Ribbed Mid-Rise (chamfered tower + external vertical ribs + mid truss band)
    const useChamfer = hB > 0.3;
    const bandY = y0 + h * 0.48;
    const bandH = 2.6;
    const lowH = bandY - y0;
    const hiH = h - lowH - bandH;
    targetList(useChamfer).push({ x: cx, y: y0 + lowH / 2, z: cz, yaw, sx: d, sy: lowH, sz: w, color: tint, style });
    // Recessed dark mechanical transfer floor wrapped in 3D steel trusses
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
    // External vertical titanium exoskeleton ribs running full height on street face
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
    // Full-height razor-thin glowing corner spine on one street-front edge
    const edgeSign = hC > 0.5 ? 1 : -1;
    out.glow.push({
      x: fx + tx * (w * 0.46 * edgeSign),
      y: y0 + h * 0.54,
      z: fz + tz * (w * 0.46 * edgeSign),
      yaw,
      sx: 0.16,
      sy: h * 0.78,
      sz: 0.16,
      color: glow(accentHex, RENDER.neonBrightness * 1.1),
    });
    topW = w * 0.96;
    topD = d * 0.96;
  } else if ((row >= 1 || h > 34) && h > 30 && hA < 0.55) {
    // Archetype 4: Twin-Blade Skyline Megatower (Option 2 iconic stepped multi-shaft skyline hero!)
    const baseH = h * 0.48;
    const coreH = h * 0.52;
    out.chamfered.push({ x: cx, y: y0 + baseH / 2, z: cz, yaw, sx: d, sy: baseH, sz: w, color: tint, style });
    out.dark.push({ x: cx, y: y0 + baseH + 0.3, z: cz, yaw, sx: d * 1.03, sy: 0.65, sz: w * 1.03 });

    // Central upper chamfered tower shaft
    const cw = w * 0.68;
    const cd = d * 0.72;
    out.chamfered.push({ x: cx, y: y0 + baseH + coreH / 2, z: cz, yaw, sx: cd, sy: coreH, sz: cw, color: tint, style });

    // Asymmetrical flanking shoulder wing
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
      style: style === 2 ? 0 : 2,
    });

    // Vertical illuminated spine running up the central core
    out.glow.push({
      x: cx - nx * (cd / 2 + 0.08),
      y: y0 + h * 0.58,
      z: cz - nz * (cd / 2 + 0.08),
      yaw,
      sx: 0.24,
      sy: h * 0.66,
      sz: 0.24,
      color: glow(accentHex, RENDER.neonBrightness * 1.15),
    });

    topW = cw;
    topD = cd;
    // Dual iconic angled blade crests crowning the megatower summit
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
  } else if (row === 0 && w > 13 && h > 16) {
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
    // Archetype 5: Monolith Arcology Block (chamfered graphite/tech prism with mid-tower collar)
    const useChamfer = hB > 0.35;
    targetList(useChamfer).push({ x: cx, y: y0 + h / 2, z: cz, yaw, sx: d, sy: h, sz: w, color: tint, style });
    if (h > 22) {
      out.dark.push({ x: cx, y: y0 + h * 0.62, z: cz, yaw, sx: d * 1.03, sy: 1.1, sz: w * 1.03 });
    }
  }

  // ---- 2. Stepped Upper Tier & Rooftop Neon Cap (exact PRNG sequence preserved) -----------------
  if (h > 18 && rnd() < 0.35) {
    const w2 = topW * (0.45 + rnd() * 0.35);
    const d2 = topD * (0.45 + rnd() * 0.35);
    const h2 = h * (0.15 + rnd() * 0.35);
    const back = ((topD - d2) / 2) * rnd();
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
  } else if (rnd() < (row === 2 ? 0.25 : 0.3)) {
    if (row === 2) {
      out.glow.push({
        x: topX,
        y: topY + 0.4,
        z: topZ,
        yaw,
        sx: topD * 1.02,
        sy: 0.8,
        sz: topW * 1.02,
        color: neonGlow(rnd),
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
        color: neonGlow(rnd),
      });
    }
  }

  // ---- 3. Rooftop Architectural Crowns, HVAC Banks, Spires & Mid-Skyline Holo Pylons -----------
  if (detail) {
    if (!hasRoofGlowCap) {
      out.dark.push({ x: topX, y: topY + 0.22, z: topZ, yaw, sx: topD * 1.025, sy: 0.44, sz: topW * 1.025 });
    }
    if (topY - y0 > 20 && hA > 0.35) {
      emitRooftopMech(out, topX, topY, topZ, yaw, tx, tz, nx, nz, topW, topD, hA, hB);
    }
    // Tall rooftop Neo-Tokyo holographic pylon on select row-1 / tall street-front towers
    if (row <= 1 && topY - y0 >= 22 && topW >= 8 && hC > 0.66) {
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
        color: new THREE.Color(accentHex),
        variant: (hB > 0.5 ? 2 : 0) as PropVariant,
      });
    }
    // Skyline antenna spires & beacons
    if ((row >= 1 || topY - y0 > 34) && topY - y0 > 32 && hB > 0.52) {
      const spireH = 8 + hA * 14;
      out.dark.push({ x: topX, y: topY + spireH / 2, z: topZ, yaw, sx: 0.36, sy: spireH, sz: 0.36 });
      if (hC > 0.48) {
        // Secondary offset twin antenna mast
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
      if (row === 2 && hA > 0.62) {
        const beaconHex = hB > 0.78 ? NEON_PALETTE[1] : NEON_PALETTE[0];
        out.glow.push({
          x: topX,
          y: topY + spireH * 0.86,
          z: topZ,
          yaw,
          sx: 0.65,
          sy: 0.6,
          sz: 0.65,
          color: glow(beaconHex, RENDER.neonBrightness * 1.08),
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
    if (!isCantilever) {
      const c = warm
        ? new THREE.Color(0x4b7499).multiplyScalar(shade + 0.02)
        : new THREE.Color(0x325b82).multiplyScalar(shade);
      out.glow.push({ x: fx - nx * 0.06, y: y0 + 1.5, z: fz - nz * 0.06, yaw, sx: 0.1, sy: 2.5, sz: w * 0.84, color: c });
      if (detail) {
        // Sleek cantilevered metal canopy kept strictly clear of barrier walls
        const proj = Math.min(0.85, Math.max(0.25, RENDER.citySetback * 0.36));
        out.dark.push({ x: fx - nx * (proj / 2), y: y0 + 3.22, z: fz - nz * (proj / 2), yaw, sx: proj, sy: 0.26, sz: w * 0.88 });
        // Subtle vertical structural framing mullions across ground-floor arcade
        for (const u of [-0.42, 0, 0.42]) {
          out.dark.push({ x: fx - nx * 0.14 + tx * (w * u), y: y0 + 1.6, z: fz - nz * 0.14 + tz * (w * u), yaw, sx: 0.28, sy: 3.2, sz: 0.28 });
        }
      }
    }
  }

  // Horizontal street-front holographic fascia sign
  if (rnd() < 0.45) {
    const sw = w * (0.55 + rnd() * 0.3);
    const hex = NEON_PALETTE[Math.floor(rnd() * NEON_PALETTE.length)];
    rnd(); // preserve seeded PRNG draw count
    const variant: PropVariant = hA < 0.5 ? 0 : 1;
    const fasciaY = isCantilever ? y0 + 8.8 : y0 + 4.25;
    out.signs.push({
      x: fx - nx * 0.18,
      y: fasciaY,
      z: fz - nz * 0.18,
      yaw,
      sx: 0.18,
      sy: 1.25,
      sz: sw,
      color: new THREE.Color(hex),
      variant,
    });
  }

  // Tall Option-2 vertical holographic blade sign mounted with 3D titanium brackets
  let hasBlade = false;
  if (h > 10 && rnd() < 0.32) {
    hasBlade = true;
    const a = (rnd() - 0.5) * Math.max(0, w - 3);
    const bh = Math.min(6.0 + rnd() * 5.2, Math.max(4.8, h - 4.2));
    const hex = NEON_PALETTE[Math.floor(rnd() * NEON_PALETTE.length)];
    rnd(); // preserve seeded PRNG draw count
    const variant: PropVariant = hB < 0.5 ? 2 : 3;
    emitMountedBladeSign(
      out,
      fx + tx * a,
      fz + tz * a,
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
  // Extra spatial-hash Neo-Tokyo blade sign on tall street-front buildings (preserves seeded RNG)
  if (detail && !hasBlade && h > 16 && hC > 0.72) {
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
      (hA > 0.5 ? 2 : 3) as PropVariant,
    );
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

  // Heavy structural titanium support towers + 3D X-brace collars + vertical accent rails outside the road
  const railColor = glow(accentHex, RENDER.neonBrightness * 1.32);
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

  // Structural under-deck truss spine + upper roof fairing
  out.dark.push({ x: mx, y: deckY - 0.35, z: mz, yaw, sx: totalSpan + 1.4, sy: 0.7, sz: tubeW + 0.5 });
  out.dark.push({ x: mx, y: deckY + tubeH + 0.35, z: mz, yaw, sx: totalSpan + 1.4, sy: 0.7, sz: tubeW + 0.5 });

  // Segmented 3D steel truss bays running beneath the transit tube deck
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

  // Enclosed glazed transit corridor cabin (reuses tech-glass Style 0 with 3D depth/reflections)
  out.buildings.push({
    x: mx,
    y: deckY + tubeH / 2,
    z: mz,
    yaw,
    sx: totalSpan,
    sy: tubeH,
    sz: tubeW,
    color: new THREE.Color(0xdcebf8),
    style: 0,
  });

  // Crisp twin horizontal glowing guide rails tucked along the bottom edges of the skytube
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
