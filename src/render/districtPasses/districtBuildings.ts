import type { Harbour } from '../harbourArt';
import type { SceneryLots } from './sceneryLots';
import { emitBackAlleyFace } from './storefrontKit';

export function plotSeed(x: number, z: number) {
  const v = Math.sin(x * 19.41 + z * 41.37) * 41513.17;
  return Math.floor((v - Math.floor(v)) * 10000);
}

// Reserve the entire apron before placing smaller plots in the alleys.
export function placePlots(
  lots: SceneryLots,
  bounds: readonly [number, number, number, number],
  sizes: number[][],
  build: (
    x: number,
    z: number,
    w: number,
    d: number,
    dist: number,
    seed: number,
    frontMask: readonly [boolean, boolean, boolean, boolean],
  ) => boolean,
) {
  const [x0, z0, x1, z1] = bounds;
  for (const [w, d, dx, dz, range] of sizes) {
    const hw = w / 2 + 2;
    const hd = d / 2 + 2;
    for (let z = z0; z <= z1; z += dz) {
      for (let x = x0; x <= x1; x += dx) {
        if (!lots.free(x, z, hw, hd)) continue;
        const dist = lots.distance(x, z);
        if (dist <= range) {
          const mask = lots.roadFacingMask(x, z);
          if (build(x, z, w, d, dist, plotSeed(x, z), mask)) {
            lots.block(x - hw, z - hd, x + hw, z + hd);
          }
        }
      }
    }
  }
}

export function elevations(
  h: Harbour,
  w: number,
  d: number,
  y: number,
  height: number,
  label: string,
  offset = 0.07,
  faceMask?: readonly [boolean, boolean, boolean, boolean],
) {
  // Face order: [0: +Z, 1: +X, 2: -Z, 3: -X]
  if (!faceMask || faceMask[0]) h.panel(0, y, d / 2 + offset, w - 0.44, height, label, 0xffffff, 0);
  if (!faceMask || faceMask[2]) h.panel(0, y, -(d / 2 + offset), w - 0.44, height, label, 0xffffff, Math.PI);
  if (!faceMask || faceMask[1]) h.panel(w / 2 + offset, y, 0, d - 0.44, height, label, 0xffffff, Math.PI / 2);
  if (!faceMask || faceMask[3]) h.panel(-(w / 2 + offset), y, 0, d - 0.44, height, label, 0xffffff, -Math.PI / 2);
}

// Curated district tenant rosters (matched to brandRoster.ts entries so streetFacades renders
// rich dual-language signage with category interiors instead of flat text bars).
const MODERN_LOBBIES = [
  'ARIAKE ROASTERS', 'TOYOSU MARINE', 'WANGAN MOTORS', 'KAIYO GALLERY',
  'SEASIDE BAKERY', 'KAIGAN DINER', 'BAYFRONT LAB', 'DAIBA HOTEL BAY',
  'SUMIDA CYCLES', 'HORIZON LOUNGE', 'PACIFIC CHANDLERY', 'SHIOBAKI GRILL',
  'TATSUMI WORKS', 'BAYSIDE TUNING', 'PIER 06 COFFEE', 'SUNSET MART 24',
] as const;

const OLD_TOWN_LOBBIES = [
  'SAKURAGI TEA', 'KURA POTTERY', 'RYOKAN AOI', 'UDON HACHIBAN',
  'TSUKI BAKERY', 'MORI BOOKBINDER', 'KAMO ROASTERY', 'HANA ANTIQUES',
  'YANAGI INDIGO', 'ASAHI WOODBLOCK', 'KAWABE WAGASHI', 'FUJI HARDWARE',
] as const;

function defaultFrontMask(seed: number): [boolean, boolean, boolean, boolean] {
  // When no road-orientation mask is supplied, expose 1 primary street face (+ optional corner face)
  // rather than stamping identical front doors onto all 4 sides.
  const primary = seed % 4;
  const mask: [boolean, boolean, boolean, boolean] = [false, false, false, false];
  mask[primary] = true;
  if (seed % 3 === 0) mask[(primary + 1) % 4] = true;
  return mask;
}

export function block(
  h: Harbour,
  w: number,
  d: number,
  height: number,
  seed: number,
  close: boolean,
  old = false,
  frontMask?: readonly [boolean, boolean, boolean, boolean],
) {
  const mask = frontMask ?? defaultFrontMask(seed);
  const kind = old
    ? ['brick', 'plaster', 'tile'][seed % 3]
    : ['office', 'flats', 'store', 'hotel', 'tile', 'curtain'][seed % 6];
  const wall = kind === 'brick' ? 0x934639 : [0xe8d5bd, 0x667482, 0xbfa58b, 0xe7e5db, 0x789396, 0x566474][seed % 6];
  const trim = [0x303949, 0x73473b, 0x345f67, 0x4b5848][Math.floor(seed / 5) % 4];
  const high = height > 38;
  const archetype = seed % 5; // 0: cornice, 1: stepped setback, 2: gable cap, 3: cantilevered canopy, 4: penthouse crown

  h.box(0, 0, 0, w + 3.0, 0.36, d + 3.0, old ? 0xb5a692 : 0x9f978d);

  // Varied massing: stepped upper setback on archetype 1 (mid/tall buildings)
  const stepped = !old && archetype === 1 && height > 18;
  const lowerH = stepped ? height * 0.62 : height;
  h.box(0, lowerH / 2, 0, w, lowerH, d, wall);
  if (stepped) {
    const upperW = w * 0.74;
    const upperD = d * 0.74;
    const upperH = height - lowerH;
    h.box(0, lowerH + 0.28, 0, w + 0.8, 0.56, d + 0.8, trim);
    h.box(0, lowerH + upperH / 2, 0, upperW, upperH, upperD, wall);
    elevations(h, upperW, upperD, lowerH + upperH / 2, Math.max(3, upperH - 0.6), 'FACADE_' + kind + '_small');
  }

  const base = high ? 0 : 4;
  const tiers = high ? Math.ceil(lowerH / 54) : Math.max(1, Math.round((lowerH - base) / 11));
  const rise = (lowerH - base) / tiers;
  const label = high
    ? 'FACADE_tower_' + ['slate', 'sea', 'bronze', 'cream'][seed % 4]
    : 'FACADE_' + kind + (w < 17 ? '_small' : '_wide');

  const alleyTile = kind === 'brick' ? 'ALLEY_brick' : kind === 'plaster' ? 'ALLEY_plaster' : 'ALLEY_concrete';
  const alleyMask: [boolean, boolean, boolean, boolean] = [!mask[0], !mask[1], !mask[2], !mask[3]];

  if (high) {
    for (let i = 0; i < tiers; i++) elevations(h, w, d, base + rise * (i + 0.5), rise - 0.3, label);
  } else {
    // Street-facing faces receive architectural glazing + multi-tenant ground storefronts;
    // back/side faces receive weathered back-alley party walls instead of cloned front doors!
    for (let i = 0; i < tiers; i++) {
      elevations(h, w, d, base + rise * (i + 0.5), rise - 0.3, label, 0.07, mask);
    }
    const alleyTiers = Math.max(1, Math.round(lowerH / 11));
    const alleyRise = lowerH / alleyTiers;
    for (let i = 0; i < alleyTiers; i++) {
      elevations(h, w, d, alleyRise * (i + 0.5), alleyRise - 0.25, alleyTile, 0.07, alleyMask);
    }

    const roster = old ? OLD_TOWN_LOBBIES : MODERN_LOBBIES;
    // Split wide street faces (>= 16 m) into 2 distinct adjacent tenants!
    const emitGroundFace = (faceIdx: number, span: number, depthOff: number, rotY: number) => {
      if (!mask[faceIdx]) return;
      const splits = span >= 16 ? 2 : 1;
      const bw = (span - 0.44) / splits;
      for (let s = 0; s < splits; s++) {
        const u = (s - (splits - 1) * 0.5) * bw;
        const tenant = roster[(seed + faceIdx * 3 + s * 5) % roster.length];
        const px = Math.sin(rotY) * depthOff + Math.cos(rotY) * u;
        const pz = Math.cos(rotY) * depthOff - Math.sin(rotY) * u;
        h.panel(px, 2.1, pz, bw - 0.16, 3.65, 'LOBBY_' + tenant, 0xffffff, rotY);
      }
    };
    emitGroundFace(0, w, d / 2 + 0.07, 0);
    emitGroundFace(2, w, d / 2 + 0.07, Math.PI);
    emitGroundFace(1, d, w / 2 + 0.07, Math.PI / 2);
    emitGroundFace(3, d, w / 2 + 0.07, -Math.PI / 2);

    const canopyPad = archetype === 3 ? 2.4 : 1.5;
    h.box(0, 4.05, 0, w + canopyPad, archetype === 3 ? 0.42 : 0.34, d + canopyPad, trim);
  }

  if (close && kind === 'flats') {
    for (let j = 0; j < tiers * 3; j++) {
      const y = base + (rise * j) / 3;
      h.box(0, y, 0, w + 2.0, 0.24, d + 2.0, 0xede2d3);
      for (const side of [-1, 1]) {
        h.box(0, y + 0.48, side * (d / 2 + 0.9), w + 1.8, 0.86, 0.12, 0x70909a);
        h.box(side * (w / 2 + 0.9), y + 0.48, 0, 0.12, 0.86, d + 1.8, 0x70909a);
      }
    }
  } else if (close) {
    for (const side of [-1, 1]) {
      for (let i = -1; i <= 1; i++) {
        h.box(i * w * 0.48, lowerH / 2, side * (d / 2 + 0.1), 0.3, lowerH, 0.42, trim);
        h.box(side * (w / 2 + 0.1), lowerH / 2, i * d * 0.48, 0.42, lowerH, 0.3, trim);
      }
    }
  }

  const roofW = stepped ? w * 0.74 : w;
  const roofD = stepped ? d * 0.74 : d;
  h.box(0, height, 0, roofW + 0.9, 0.46, roofD + 0.9, trim);

  if (!high && (old || archetype === 2) && height < 22) {
    const roofCol = old ? [0x3d4854, 0x7b4332, 0x2c4a4c][seed % 3] : trim;
    h.box(0, height + 0.75, 0, roofW * 0.82, 1.1, roofD * 0.82, roofCol);
    h.box(0, height + 1.55, 0, roofW * 0.50, 0.85, roofD * 0.56, roofCol);
  } else {
    const crown = high ? 6 + (seed % 10) : 1.6 + (seed % 3) * 0.6;
    h.box(-roofW * 0.1, height + crown / 2, 0, roofW * (high ? 0.7 : 0.43), crown, roofD * 0.54, 0x657382);
    if (high) {
      h.box(-roofW * 0.1, height + crown, 0, roofW * 0.71, 0.65, roofD * 0.55, 0xb6d9dd);
      if (seed % 3 === 1) h.box(-roofW * 0.1, height + crown + 6, 0, 0.65, 12, 0.65, trim);
      if (seed % 3 === 2) for (const t of [0.32, 0.65]) h.box(0, lowerH * t, 0, w + 0.6, 1.7, d + 0.6, trim);
    }
  }
  if (close && !old) {
    for (const sign of [-1, 1]) h.cylinder(roofW * 0.28, height + 0.7, (sign * roofD) / 5, 1.6, 1, 0x959faa);
  }
}

export { emitBackAlleyFace };

export function visitor(h: Harbour, x: number, y: number, z: number, shirt: number) {
  for (const dx of [-0.105, 0.105]) h.box(x + dx, y + 0.39, z, 0.17, 0.78, 0.23, 0x2a3544);
  h.box(x, y + 1.08, z, 0.48, 0.69, 0.32, shirt);
  h.box(x, y + 1.55, z, 0.32, 0.34, 0.32, 0xdfa780);
  h.box(x, y + 1.72, z, 0.36, 0.15, 0.36, 0x322335);
}
