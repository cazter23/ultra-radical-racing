// Orientation-aware multi-tenant storefront & non-box urban architecture kit.
// Eliminates 4-sided front-door cloning and uniform Monopoly cubes by giving every building
// distinct road-facing multi-tenant shop bays, realistic Japanese back-alley party walls,
// and 10+ varied architectural silhouettes. All exterior protrusions stay <= 1.45 m so
// footprints placed through `SceneryLots` (+2 m buffer) never intrude into any road envelope.
// Node-safe: pure Harbour geometry + tile labels.
import type { Harbour } from '../harbourArt';
import {
  type BrandAllocator,
  type BrandPoolId,
  type DistrictBrand,
  type StorefrontArchetype,
} from './brandRoster';

export type BuildingMassingArchetype =
  | 'pencilTower'
  | 'steppedSetback'
  | 'lCornerBlock'
  | 'chamferCorner'
  | 'cantileverBrutalist'
  | 'machiyaRow'
  | 'brickWarehouse'
  | 'glassAtrium'
  | 'residentialFlats'
  | 'courtyardLowrise';

const MASSING_ARCHETYPES: readonly BuildingMassingArchetype[] = [
  'pencilTower',
  'steppedSetback',
  'lCornerBlock',
  'chamferCorner',
  'cantileverBrutalist',
  'machiyaRow',
  'brickWarehouse',
  'glassAtrium',
  'residentialFlats',
  'courtyardLowrise',
];

function hexFromCss(css: string): number {
  return parseInt(css.replace('#', ''), 16) || 0x3a647a;
}

/**
 * Emits one 3D ground-floor storefront bay centered at `(0, 0, 0)` facing local `+Z`
 * (width along local X, depth protruding along local `+Z` strictly `<= 1.42 m`).
 */
export function emitStorefrontBay(
  h: Harbour,
  opts: {
    width: number;
    brand: DistrictBrand;
    seed: number;
    detailed: boolean;
    /** Optional override tile label (defaults to `SHOP_<brand.id>`). */
    tileLabel?: string;
    /** Maximum safe outward protrusion along `+Z` (default 1.35 m). */
    maxProtrusion?: number;
  },
): void {
  const { width, brand, seed, detailed } = opts;
  const maxP = Math.min(1.42, opts.maxProtrusion ?? 1.35);
  const label = opts.tileLabel ?? `SHOP_${brand.id}`;
  const accent = hexFromCss(brand.accent);
  const trim = brand.frontage === 'norenTimber' ? 0x4b2f24 : 0x26303c;
  const cream = 0xf4ebd6;
  const arch: StorefrontArchetype = brand.frontage;

  // Textured ground-floor shopfront panel flush at z = +0.08
  h.panel(0, 2.02, 0.08, Math.max(2.0, width - 0.24), 3.72, label, 0xffffff, 0);

  // Vertical framing pilasters separating adjacent tenants on a multi-tenant frontage
  for (const s of [-1, 1]) {
    h.box(s * (width * 0.5 - 0.12), 2.02, 0.14, 0.24, 4.04, 0.28, trim);
  }

  switch (arch) {
    case 'norenTimber': {
      // Deep timber eave, split dyed noren curtains, cedar mullions & hanging paper lantern
      const reach = Math.min(maxP, 1.18);
      h.box(0, 3.92, reach * 0.5, width + 0.12, 0.24, reach, 0x3b2c26);
      const slits = Math.max(3, Math.min(6, Math.round(width / 1.4)));
      const segW = (width - 0.6) / slits;
      for (let i = 0; i < slits; i++) {
        const lx = -width * 0.5 + 0.3 + (i + 0.5) * segW;
        h.box(lx, 3.22, reach * 0.65, segW - 0.09, 0.96, 0.07, accent);
      }
      if (detailed) {
        const side = seed % 2 === 0 ? 1 : -1;
        h.cylinder(side * (width * 0.5 - 0.55), 3.05, reach * 0.72, 0.48, 0.86, 0xf25835);
        h.cylinder(side * (width * 0.5 - 0.55), 3.54, reach * 0.72, 0.52, 0.12, trim);
        // Wooden menu stand beside entry
        h.box(-side * (width * 0.34), 0.58, 0.55, 0.54, 1.04, 0.42, 0x6c4632);
      }
      break;
    }

    case 'stripedAwningCafe': {
      const reach = Math.min(maxP, 1.32);
      const stripes = Math.max(5, Math.min(11, Math.round(width / 0.85)));
      const sw = (width - 0.2) / stripes;
      for (let i = 0; i < stripes; i++) {
        const lx = -width * 0.5 + 0.1 + (i + 0.5) * sw;
        h.beam([lx, 3.92, 0.08], [lx, 3.36, reach], 0.14, i % 2 === 0 ? accent : cream, sw);
      }
      h.box(0, 3.22, reach, width - 0.18, 0.24, 0.08, accent);
      if (detailed) {
        // Low window-box planters & outdoor menu board
        h.box(-width * 0.24, 0.42, 0.48, width * 0.34, 0.52, 0.52, 0x5c4234);
        h.box(-width * 0.24, 0.82, 0.48, width * 0.32, 0.42, 0.46, 0x4b7d48);
      }
      break;
    }

    case 'neonArcadeBay': {
      // Boxed projecting marquee header + glowing trim strip + vertical blade sign
      const reach = Math.min(maxP, 1.24);
      h.box(0, 3.95, reach * 0.45, width - 0.12, 0.62, reach * 0.9, 0x161c28);
      h.box(0, 3.66, reach * 0.92, width - 0.24, 0.12, 0.08, accent);
      if (detailed) {
        const s = seed % 2 === 0 ? 1 : -1;
        h.box(s * (width * 0.5 - 0.35), 5.3, reach * 0.6, 0.26, 2.35, 1.05, trim);
        h.box(s * (width * 0.5 - 0.35), 5.3, reach * 0.6, 0.30, 2.05, 0.82, accent);
        // Illuminated vending kiosk tucked to one side
        h.box(-s * (width * 0.38), 1.02, 0.48, 0.92, 1.92, 0.66, accent);
        h.box(-s * (width * 0.38), 1.35, 0.84, 0.76, 0.86, 0.06, 0xf2f6fa);
      }
      break;
    }

    case 'halfOpenShutter': {
      const reach = Math.min(maxP, 1.05);
      h.box(0, 3.95, reach * 0.46, width - 0.16, 0.38, reach * 0.92, 0x3b444e);
      h.box(0, 3.74, reach * 0.92, width - 0.22, 0.16, 0.10, accent);
      if (detailed) {
        // Stacked beverage/parts crates flanking the garage shutter
        const s = seed % 2 === 0 ? 1 : -1;
        h.box(s * (width * 0.36), 0.36, 0.48, 0.72, 0.58, 0.54, accent);
        h.box(s * (width * 0.36), 0.92, 0.48, 0.64, 0.52, 0.48, 0x8a6a4a);
      }
      break;
    }

    case 'brickArchShop': {
      const reach = Math.min(maxP, 0.92);
      h.box(0, 3.96, 0.24, width + 0.16, 0.34, 0.46, 0xd8c4a8);
      h.box(0, 3.55, reach * 0.5, width * 0.84, 0.20, reach, accent);
      if (detailed) {
        for (const s of [-1, 1]) {
          h.box(s * (width * 0.44), 0.52, 0.44, 0.56, 0.62, 0.56, 0x7c4636);
          h.cylinder(s * (width * 0.44), 1.12, 0.44, 0.56, 0.68, 0x487646);
        }
      }
      break;
    }

    case 'cornerChamferEntry': {
      const reach = Math.min(maxP, 1.18);
      h.box(0, 3.94, reach * 0.48, width, 0.46, reach * 0.96, accent);
      h.box(0, 4.22, reach * 0.48, width + 0.1, 0.14, reach, cream);
      if (detailed) {
        for (const s of [-1, 1]) {
          h.cylinder(s * (width * 0.42), 0.46, 0.66, 0.18, 0.88, 0xc2cbd4);
        }
      }
      break;
    }

    case 'industrialLoadingBay': {
      const reach = Math.min(maxP, 1.35);
      h.box(0, 4.18, reach * 0.5, width - 0.12, 0.26, reach, 0x5c6670);
      h.box(0, 4.02, reach, width - 0.16, 0.24, 0.12, 0xe8a828);
      for (const s of [-1, 1]) {
        h.beam([s * (width * 0.42), 4.85, 0.08], [s * (width * 0.42), 4.18, reach * 0.85], 0.12, 0x38424d);
        if (detailed) h.cylinder(s * (width * 0.44), 0.52, 0.62, 0.24, 1.0, 0xe8a828);
      }
      break;
    }

    case 'recessedGlassGallery':
    default: {
      const reach = Math.min(maxP, 1.05);
      h.box(0, 3.92, reach * 0.48, width - 0.16, 0.20, reach * 0.96, 0x2a3642);
      h.box(0, 3.92, reach * 0.96, width - 0.16, 0.09, 0.09, accent);
      if (detailed) {
        h.box(-width * 0.36, 0.42, 0.50, 1.25, 0.44, 0.46, 0x8e969e);
      }
      break;
    }
  }
}

/**
 * Dresses a non-road-facing back-alley or party wall (centered at local origin, outward `+Z`)
 * with weathered masonry/concrete, AC units, vertical exhaust risers & optional steel fire escapes.
 */
export function emitBackAlleyFace(
  h: Harbour,
  w: number,
  height: number,
  seed: number,
  detailed: boolean,
  alleyStyle: 'concrete' | 'brick' | 'metal' | 'plaster' | 'mural',
): void {
  const tile = `ALLEY_${alleyStyle}`;
  const tiers = Math.max(1, Math.round(height / 11));
  const rise = height / tiers;
  for (let i = 0; i < tiers; i++) {
    h.panel(0, rise * (i + 0.5), 0.07, Math.max(2.0, w - 0.36), Math.max(2.0, rise - 0.22), tile, 0xffffff, 0);
  }
  if (!detailed || alleyStyle === 'mural') return;

  // Vertical stainless exhaust riser pipe along one edge
  const pipeX = (seed % 2 === 0 ? 1 : -1) * (w * 0.38);
  h.cylinder(pipeX, height * 0.5, 0.28, 0.34, Math.max(3, height - 0.6), 0x8f9aa4);
  for (let y = 3.5; y < height - 1; y += 5.5) {
    h.box(pipeX, y, 0.16, 0.54, 0.12, 0.36, 0x3a424c);
  }

  // Stacked exterior AC outdoor condenser units
  const acCount = Math.min(3, Math.max(1, Math.floor(height / 6)));
  for (let i = 0; i < acCount; i++) {
    const ay = 2.6 + i * 3.4;
    const ax = -pipeX * 0.65;
    h.box(ax, ay, 0.34, 1.15, 0.78, 0.56, 0xcfd4d8);
    h.box(ax, ay, 0.64, 0.84, 0.56, 0.05, 0x3a434e);
  }

  // Steel exterior fire-escape landings on taller mid-rise/high-rise back walls
  if (height >= 14 && w >= 10 && seed % 2 === 0) {
    const fx = 0;
    for (let y = 4.5; y < height - 3; y += 3.6) {
      h.box(fx, y, 0.52, 3.6, 0.14, 0.92, 0x3b444f);
      h.box(fx, y + 0.52, 0.94, 3.6, 0.08, 0.08, 0x3b444f);
      if (y + 3.6 < height - 3) {
        h.beam([fx - 1.4, y + 0.1, 0.68], [fx + 1.4, y + 3.6, 0.68], 0.12, 0x2e3742);
      }
    }
  }
}

export interface AuthoredBlockOptions {
  x: number;
  z: number;
  w: number;
  d: number;
  height: number;
  seed: number;
  detailed: boolean;
  pool: BrandPoolId;
  allocator: BrandAllocator;
  /** Which cardinal faces (`[+Z, +X, -Z, -X]`) face a street and receive storefronts. */
  frontMask: readonly [boolean, boolean, boolean, boolean];
  /** Optional explicit massing archetype (otherwise chosen deterministically from `seed` & footprint). */
  archetype?: BuildingMassingArchetype;
  /** Optional base rotation Y in radians (default 0). */
  yaw?: number;
  /** Base ground elevation Y (default 0). */
  baseY?: number;
}

function chooseArchetype(w: number, d: number, height: number, pool: BrandPoolId, seed: number): BuildingMassingArchetype {
  if (pool === 'oldTown') {
    const picks: readonly BuildingMassingArchetype[] = ['machiyaRow', 'brickWarehouse', 'courtyardLowrise', 'machiyaRow', 'steppedSetback'];
    return picks[seed % picks.length];
  }
  if (pool === 'port' || pool === 'industrial') {
    const picks: readonly BuildingMassingArchetype[] = ['brickWarehouse', 'cantileverBrutalist', 'steppedSetback', 'lCornerBlock'];
    return picks[seed % picks.length];
  }
  if (w <= 11 && d <= 11 && height >= 16) return 'pencilTower';
  return MASSING_ARCHETYPES[seed % MASSING_ARCHETYPES.length];
}

function facePose(face: number, w: number, d: number): { ox: number; oz: number; span: number; rotY: number } {
  switch (face) {
    case 0: return { ox: 0, oz: d * 0.5, span: w, rotY: 0 };
    case 1: return { ox: w * 0.5, oz: 0, span: d, rotY: Math.PI * 0.5 };
    case 2: return { ox: 0, oz: -d * 0.5, span: w, rotY: Math.PI };
    default: return { ox: -w * 0.5, oz: 0, span: d, rotY: -Math.PI * 0.5 };
  }
}

/**
 * Emits a full orientation-aware, multi-tenant urban building with non-box architectural massing,
 * split ground-floor shops on road-facing sides, and weathered back-alley service walls on side/rear faces.
 */
export function emitAuthoredBlock(h: Harbour, opts: AuthoredBlockOptions): void {
  const { x, z, w, d, height, seed, detailed, pool, allocator, frontMask } = opts;
  const yaw = opts.yaw ?? 0;
  const baseY = opts.baseY ?? 0;
  const arch = opts.archetype ?? chooseArchetype(w, d, height, pool, seed);
  const old = pool === 'oldTown';
  const high = height > 38;

  const facadeStyle =
    arch === 'brickWarehouse' ? 'brick'
    : arch === 'machiyaRow' ? 'plaster'
    : arch === 'glassAtrium' ? 'curtain'
    : arch === 'residentialFlats' ? 'flats'
    : arch === 'cantileverBrutalist' ? 'garage'
    : old ? (['brick', 'plaster', 'tile'][seed % 3])
    : (['office', 'tile', 'hotel', 'store', 'curtain'][seed % 5]);

  const wallCol =
    facadeStyle === 'brick' ? 0x914838
    : facadeStyle === 'plaster' ? 0xd9ccb2
    : facadeStyle === 'curtain' ? 0x3b4e5e
    : facadeStyle === 'tile' ? 0xc2b8aa
    : [0xe2d2bc, 0x62707e, 0xbba48a, 0xdcd9ce, 0x708b8e][seed % 5];

  const trimCol = [0x2e3746, 0x6c4338, 0x2f5a62, 0x455244, 0x3a322d][Math.floor(seed / 3) % 5];
  const apronCol =
    old ? 0xb5a692
    : pool === 'port' || pool === 'industrial' ? 0x70747a
    : [0x9e978e, 0x858a90, 0xa89b8a][seed % 3];

  // Ground apron (stays strictly inside +1.5 m half-pad)
  h.at(x, z, yaw, baseY);
  h.box(0, 0, 0, w + 2.8, 0.34, d + 2.8, apronCol);

  const stepped = (arch === 'steppedSetback' || arch === 'glassAtrium' || arch === 'pencilTower') && height > 16;
  const lowerH = stepped ? height * 0.60 : height;

  // Primary massing body
  if (arch === 'lCornerBlock' && w >= 14 && d >= 14) {
    // True L-shaped massing leaving a recessed corner pocket plaza with planter & bench
    h.box(-w * 0.16, lowerH * 0.5, 0, w * 0.68, lowerH, d, wallCol);
    h.box(w * 0.24, lowerH * 0.5, -d * 0.18, w * 0.52, lowerH, d * 0.64, wallCol);
    if (detailed) {
      h.box(w * 0.28, 0.45, d * 0.28, 3.2, 0.55, 3.2, 0x6c655c);
      h.cylinder(w * 0.28, 2.2, d * 0.28, 0.42, 3.4, 0x563d2d);
      h.cylinder(w * 0.28, 4.1, d * 0.28, 2.8, 2.2, 0x4c7c48);
    }
  } else if (arch === 'cantileverBrutalist' && height >= 12) {
    // Shadowed recessed ground podium + overhanging ribbed upper block
    h.box(0, 2.1, 0, w - 1.1, 4.2, d - 1.1, 0x2c333c);
    h.box(0, 4.2 + (lowerH - 4.2) * 0.5, 0, w, lowerH - 4.2, d, wallCol);
  } else {
    h.box(0, lowerH * 0.5, 0, w, lowerH, d, wallCol);
  }

  // Stepped upper tier
  if (stepped) {
    const uw = w * (arch === 'pencilTower' ? 0.82 : 0.72);
    const ud = d * (arch === 'pencilTower' ? 0.82 : 0.72);
    const uh = height - lowerH;
    h.box(0, lowerH + 0.25, 0, w + 0.6, 0.5, d + 0.6, trimCol);
    h.box(0, lowerH + uh * 0.5, 0, uw, uh, ud, arch === 'glassAtrium' ? 0x325264 : wallCol);
    // Upper tier windows on all 4 sides (visible above lower rooftops)
    const uLabel = `FACADE_${facadeStyle}_small`;
    for (let f = 0; f < 4; f++) {
      const fp = facePose(f, uw, ud);
      h.panel(fp.ox + Math.sin(fp.rotY) * 0.06, lowerH + uh * 0.5, fp.oz + Math.cos(fp.rotY) * 0.06, Math.max(2, fp.span - 0.4), Math.max(2.6, uh - 0.6), uLabel, 0xffffff, fp.rotY);
    }
    if (detailed) {
      // Mid-level terrace railing around the setback
      for (const s of [-1, 1]) {
        h.box(0, lowerH + 0.95, s * (d * 0.5 + 0.1), w, 0.9, 0.10, trimCol);
        h.box(s * (w * 0.5 + 0.1), lowerH + 0.95, 0, 0.10, 0.9, d, trimCol);
      }
    }
  }

  // Emit each of the 4 cardinal elevations based on street-facing vs back-alley role
  const upperStart = high ? 0 : 4.15;
  const alleyStyle: 'concrete' | 'brick' | 'metal' | 'plaster' | 'mural' =
    facadeStyle === 'brick' ? 'brick'
    : facadeStyle === 'plaster' ? 'plaster'
    : pool === 'port' || pool === 'industrial' ? 'metal'
    : seed % 9 === 0 ? 'mural' : 'concrete';

  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);

  for (let f = 0; f < 4; f++) {
    const fp = facePose(f, w, d);
    const isFront = frontMask[f];
    const wx = x + fp.ox * cos + fp.oz * sin;
    const wz = z - fp.ox * sin + fp.oz * cos;

    // Upper facade tiers above ground floor
    if (isFront || high) {
      const tiers = high ? Math.ceil(lowerH / 54) : Math.max(1, Math.round((lowerH - upperStart) / 10.5));
      const rise = (lowerH - upperStart) / tiers;
      const upperTile = high
        ? `FACADE_tower_${['slate', 'sea', 'bronze', 'cream'][seed % 4]}`
        : `FACADE_${facadeStyle}${fp.span < 16 ? '_small' : '_wide'}`;
      h.at(wx, wz, yaw + fp.rotY, baseY);
      for (let t = 0; t < tiers; t++) {
        h.panel(0, upperStart + rise * (t + 0.5), 0.07, Math.max(2, fp.span - 0.44), Math.max(2, rise - 0.26), upperTile, 0xffffff, 0);
      }
      if (detailed && arch === 'residentialFlats' && !high) {
        for (let b = 0; b < tiers * 2; b++) {
          const by = upperStart + (rise * b) / 2;
          h.box(0, by, 0.55, fp.span - 0.6, 0.22, 1.0, 0xe8ded0);
          h.box(0, by + 0.46, 1.0, fp.span - 0.7, 0.82, 0.10, 0x6a8a94);
        }
      }
      // Ground floor: split wide street fronts into 2-3 independent tenants!
      if (!high && isFront) {
        const bayCount = fp.span >= 22 ? 3 : fp.span >= 14 ? 2 : 1;
        const bayW = fp.span / bayCount;
        for (let b = 0; b < bayCount; b++) {
          const localShift = (b - (bayCount - 1) * 0.5) * bayW;
          const bRot = yaw + fp.rotY;
          const bx = wx + localShift * Math.cos(bRot);
          const bz = wz - localShift * Math.sin(bRot);
          const brand = allocator.pick(pool, bx, bz, seed + f * 31 + b * 17);
          h.at(bx, bz, bRot, baseY);
          emitStorefrontBay(h, { width: bayW, brand, seed: seed + f * 13 + b * 7, detailed });
        }
      }
    } else {
      // Non-road face: realistic back-alley / party wall — NEVER another front door!
      h.at(wx, wz, yaw + fp.rotY, baseY);
      emitBackAlleyFace(h, fp.span, lowerH, seed + f * 19, detailed, alleyStyle);
    }
  }

  // Roofline silhouette (distinct caps per archetype)
  h.at(x, z, yaw, baseY);
  const rw = stepped ? w * (arch === 'pencilTower' ? 0.82 : 0.72) : w;
  const rd = stepped ? d * (arch === 'pencilTower' ? 0.82 : 0.72) : d;
  h.box(0, height, 0, rw + 0.7, 0.42, rd + 0.7, trimCol);

  if (arch === 'machiyaRow' && height < 20) {
    // Pitched kawara-tiled hip roof with ridge beam
    const tileCol = [0x34404d, 0x5c362c, 0x2c484a][seed % 3];
    for (const s of [-1, 1]) {
      h.beam([s * (rw * 0.5 + 0.45), height + 0.1, 0], [0, height + 2.1, 0], 0.34, tileCol, rd + 0.9);
    }
    h.box(0, height + 2.18, 0, 0.46, 0.42, rd + 1.1, tileCol);
  } else if (arch === 'brickWarehouse' && height < 24) {
    // Clerestory sawtooth skylight monitor
    h.box(0, height + 1.25, 0, rw * 0.48, 2.3, rd * 0.84, 0x5c6670);
    h.box(0, height + 1.35, 0, rw * 0.50, 1.1, rd * 0.78, 0x628ea2);
  } else if (arch === 'glassAtrium' || high) {
    const crown = high ? 6 + (seed % 9) : 2.6;
    h.box(0, height + crown * 0.5, 0, rw * 0.72, crown, rd * 0.62, 0x4b6274);
    h.box(0, height + crown, 0, rw * 0.76, 0.48, rd * 0.66, 0xb8dce0);
    if (high && seed % 2 === 0) h.cylinder(0, height + crown + 5.5, 0, 0.55, 11, trimCol);
  } else {
    // Mechanical penthouse + twin cooling towers / water tank
    h.box(-rw * 0.14, height + 1.2, 0, rw * 0.42, 2.2, rd * 0.48, 0x63707e);
    if (detailed) {
      h.cylinder(rw * 0.24, height + 1.2, rd * 0.18, 1.5, 1.8, 0x9aa4ae);
      h.box(rw * 0.24, height + 0.85, -rd * 0.22, 1.7, 1.2, 1.3, 0x7a8590);
    }
  }
}
