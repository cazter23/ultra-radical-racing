import { paintDisplays, paintSigns } from './shopArt';
import type { Business } from './districts';
// High-detail procedural Daytime Neo-Tokyo building materials, 12-style (4×3) albedo +
// linear height/glass/meta atlases, and custom 3D interior-mapping parallax + normal-relief
// + Fresnel specular shader.
// Track-agnostic & decoupled from city.ts so future 3D elevated city tracks reuse this kit directly.
// Browser-only (canvas textures, Three.js materials).
import * as THREE from 'three';
import { BIOME_PALETTES, type BiomeThemeId } from './lookPresets';
import { bindStreetSky } from '../track/streetStyle';
import { RENDER } from './renderConfig';

// Map authored neon IDs at batch creation. Signals and hazard lamps use glow() directly.
const summerPaint = new Map([
  [0x00e8ff, 0x1e78b4], [0xff9a28, 0xd98a26],
  [0x38b8ff, 0x4b94c8], [0x76ff4a, 0x2e9e6c],
]);

/** Deterministic spatial hash in [0, 1) — drives architectural detail without perturbing seeded RNG. */
export function hash01(x: number, z: number, salt: number) {
  const s = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

const summerAccents = [0xd83b54, 0x1e78b4, 0xd99224, 0x2e9e6c, 0xc8d2de];

export function cityAccent(hex: number, intensity = 1, x = 0, z = 0) {
  const day = RENDER.lookPreset === 'daylight';
  if (!day) return new THREE.Color(hex).multiplyScalar(intensity);
  const paint = hex === 0xff36c6
    ? summerAccents[Math.floor(hash01(x, z, 107) * summerAccents.length)]
    : summerPaint.get(hex) ?? hex;
  return new THREE.Color(paint).multiplyScalar(Math.min(1, intensity));
}

export type BuildingStyle = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | { face: 'blade' | 'board' | 'display'; index: number };

/** Tile origins in quarter-width and half-height units (normalised in the shader) for each Neo-Tokyo architectural style. */
export const BUILDING_STYLE_QUADS: readonly (readonly [number, number])[] = [
  [0.0, 0.0],  // 0: Deep technical curtain-glass + brushed titanium ribs
  [0.25, 0.0], // 1: Layered Neo-Tokyo concrete + angled brise-soleil louvres
  [0.5, 0.0],  // 2: Dark graphite titanium monolith + razor-thin HDR data seams
  [0.75, 0.0], // 3: High-tech ribbed corporate megablock + recessed visor bands
  [0.0, 0.5],  // 4: Diagrid / diamond-truss sky-glass curtain wall
  [0.25, 0.5], // 5: Sunlit pearl-white / warm-champagne ceramic + bronze ribbon glass
  [0.5, 0.5],  // 6: Terraced ribbon-window concrete + recessed emerald sky-planters
  [0.75, 0.5], // 7: Windowless cyber-industrial / data-centre ribbed vault + vents
  [0, 1], [0.25, 1], // 8–9: shopfront and residential
  [0.75, 1], [0.75, 2], // 10–11: arcade and corner
  [0.5, 1], [0.5, 2], [0.5, 3], // 12-14: boulevard lettering
  [1,0], [1,1], [1,2], [1,3], [1,4], // stone, sandstone, precast, mullions, hotel
  [1,5], [1,6], [1,7], // painted murals
] as const;

export const WIN_CELLS = 16; // each style tile holds WIN_CELLS × WIN_CELLS window bays
export const WIN_CELL_M = [2.4, 3.3] as const; // metres per window bay (width, floor height)

const DEG = Math.PI / 180;

/** Small seeded PRNG (mulberry32): same seed, same textures & city. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sunDirFromConfig(out = new THREE.Vector3()) {
  const az = RENDER.sunAzimuth * DEG;
  const el = RENDER.sunElevation * DEG;
  const ce = Math.cos(el);
  return out.set(Math.sin(az) * ce, Math.sin(el), Math.cos(az) * ce).normalize();
}

// ---- Dual-canvas 1:1 pixel-registered painter (2048×1536 albedo + 2048×1536 linear detail) ------

interface DualPainter {
  ga: CanvasRenderingContext2D; // 2048×1536 albedo (512×512 per style, 4×3 grid)
  gd: CanvasRenderingContext2D; // 2048×1536 linear detail (R=height, G=glassMask, B=metal/emissive or roomLit)
  ox: number; // tile origin X (0, 512, 1024, 1536)
  oy: number; // tile origin Y (0 or 512)
}

function detRgb(height: number, glass: number, meta: number) {
  const r = Math.max(0, Math.min(255, Math.round(height * 255)));
  const g = Math.max(0, Math.min(255, Math.round(glass * 255)));
  const b = Math.max(0, Math.min(255, Math.round(meta * 255)));
  return `rgb(${r},${g},${b})`;
}

/** Paints pixel-aligned rectangles into both the albedo atlas and linear detail atlas. */
function rect(p: DualPainter, x: number, y: number, w: number, h: number, col: string, height: number, glass: number, meta: number) {
  p.ga.fillStyle = col;
  p.ga.fillRect(p.ox + x, p.oy + y, w, h);
  p.gd.fillStyle = detRgb(height, glass, meta);
  p.gd.fillRect(p.ox + x, p.oy + y, w, h);
}

/** Paints subtle albedo-only micro-detail (mullion highlights, subtle reflection gradients). */
function hiRect(p: DualPainter, x: number, y: number, w: number, h: number, col: string) {
  p.ga.fillStyle = col;
  p.ga.fillRect(p.ox + x, p.oy + y, w, h);
}

/** Strokes a pixel-registered diagonal structural bar into both albedo and detail atlases. */
function diagBar(
  p: DualPainter,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  width: number,
  col: string,
  height: number,
  glass: number,
  meta: number,
) {
  p.ga.strokeStyle = col;
  p.ga.lineWidth = width;
  p.ga.lineCap = 'square';
  p.ga.beginPath();
  p.ga.moveTo(p.ox + x0, p.oy + y0);
  p.ga.lineTo(p.ox + x1, p.oy + y1);
  p.ga.stroke();

  p.gd.strokeStyle = detRgb(height, glass, meta);
  p.gd.lineWidth = width;
  p.gd.lineCap = 'square';
  p.gd.beginPath();
  p.gd.moveTo(p.ox + x0, p.oy + y0);
  p.gd.lineTo(p.ox + x1, p.oy + y1);
  p.gd.stroke();
}

/** Style 0: Deep technical curtain-glass skyscraper with brushed titanium ribs & mechanical floors. */
function paintTechGlass(p: DualPainter, tile: number, rnd: () => number) {
  const px = tile / WIN_CELLS; // 32 px per bay
  rect(p, 0, 0, tile, tile, '#7e8999', 0.72, 0, 0.56);

  const glassCols = ['#1b4d82', '#235e9c', '#2c6fb0', '#163f6b', '#367fc0', '#20568e'];
  for (let row = 0; row < WIN_CELLS; row++) {
    const y = row * px;
    const isMechFloor = row === 5 || row === 12;

    if (isMechFloor) {
      rect(p, 0, y, tile, px, '#353d49', 0.35, 0, 0.42);
      rect(p, 0, y, tile, 3, '#a4b0c2', 0.94, 0, 0.6);
      rect(p, 0, y + px - 2, tile, 2, '#222832', 0.28, 0, 0.32);
      for (let ly = 5; ly < px - 3; ly += 4) {
        rect(p, 0, y + ly, tile, 2, '#5a6576', 0.62, 0, 0.5);
        rect(p, 0, y + ly + 2, tile, 2, '#222834', 0.22, 0, 0.25);
      }
      if (row === 5) {
        rect(p, 0, y + 3, tile, 1.5, '#2ae8ff', 0.78, 0, 0.96);
      }
      continue;
    }

    rect(p, 0, y, tile, 4, '#9aa6b8', 0.88, 0, 0.58);
    rect(p, 0, y + 4, tile, 1.5, '#3b4452', 0.32, 0, 0.35);
    const floorLight = 0.25 + rnd() * 0.55;

    for (let col = 0; col < WIN_CELLS; col++) {
      const x = col * px;
      const heavyRib = col % 4 === 0;
      const ribW = heavyRib ? 5 : 2.5;
      rect(p, x, y, ribW, px, heavyRib ? '#b6c2d2' : '#8591a3', heavyRib ? 0.96 : 0.8, 0, 0.62);
      if (heavyRib) {
        hiRect(p, x + 0.5, y, 1, px, '#d6e0ec');
        hiRect(p, x + ribW - 1, y, 1, px, '#4a5464');
      }

      const gx = x + ribW + 0.5;
      const gw = px - ribW - 1.5;
      rect(p, gx, y + 5.5, gw, px - 6.5, '#202a38', 0.25, 0, 0.3);

      const c = new THREE.Color(glassCols[Math.floor(rnd() * glassCols.length)]);
      if (rnd() < floorLight) c.lerp(new THREE.Color('#6dbef2'), 0.22 + rnd() * 0.28);
      else if (rnd() < 0.3) c.multiplyScalar(0.75);
      const roomLit = 0.22 + rnd() * 0.72;
      rect(p, gx + 1, y + 6.5, gw - 2, px - 8.5, `#${c.getHexString()}`, 0.06, 1.0, roomLit);

      hiRect(p, gx + gw * 0.5 - 0.4, y + 6.5, 0.8, px - 8.5, 'rgba(130, 152, 178, 0.55)');
      hiRect(p, gx + 1, y + 6.5, gw - 2, 2.2, 'rgba(195, 236, 255, 0.35)');
      hiRect(p, gx + 1, y + px - 4, gw - 2, 2, 'rgba(12, 24, 42, 0.42)');
    }
  }
}

/** Style 1: Layered Neo-Tokyo architectural concrete + heavy angled brise-soleil sun-louvre bays. */
function paintConcreteLouvre(p: DualPainter, tile: number, rnd: () => number) {
  const px = tile / WIN_CELLS;
  rect(p, 0, 0, tile, tile, '#d3dce8', 0.68, 0, 0.14);

  const glassCols = ['#143c64', '#1d4d7c', '#103152', '#265c8e'];
  for (let row = 0; row < WIN_CELLS; row++) {
    const y = row * px;
    rect(p, 0, y, tile, 1.5, '#8692a2', 0.38, 0, 0.12);
    rect(p, 0, y + 1.5, tile, 2, '#edf3fa', 0.84, 0, 0.14);
    rect(p, 0, y + 3.5, tile, 5.5, '#d6dfeb', 0.72, 0, 0.14);
    rect(p, 0, y + 9, tile, 2, '#5a6372', 0.34, 0, 0.22);
    rect(p, 0, y + 11, tile, px - 12, '#222b38', 0.18, 0, 0.28);

    for (let col = 0; col < WIN_CELLS; col++) {
      const x = col * px;
      hiRect(p, x, y + 1.5, 0.8, 7.5, 'rgba(82, 92, 108, 0.45)');
      hiRect(p, x + 5, y + 5, 1.2, 1.2, 'rgba(72, 82, 98, 0.42)');
      hiRect(p, x + px - 6, y + 5, 1.2, 1.2, 'rgba(72, 82, 98, 0.42)');

      const c = new THREE.Color(glassCols[Math.floor(rnd() * glassCols.length)]);
      if (rnd() < 0.35) c.lerp(new THREE.Color('#70bdf0'), 0.24);
      const roomLit = 0.2 + rnd() * 0.7;
      rect(p, x + 2, y + 12, px - 4, px - 14, `#${c.getHexString()}`, 0.05, 1.0, roomLit);

      if (col % 3 === 0) {
        rect(p, x, y + 9, 4.5, px - 9, '#b6c0ce', 0.88, 0, 0.18);
        hiRect(p, x + 0.5, y + 9, 1, px - 9, '#dce3ee');
      } else {
        rect(p, x, y + 11, 2, px - 12, '#4a5566', 0.56, 0, 0.45);
      }

      if ((col + row) % 2 === 0 || row % 3 === 1) {
        const lx = x + (col % 3 === 0 ? 4.5 : 2);
        const lw = px - (col % 3 === 0 ? 4.5 : 2);
        rect(p, lx, y + 12.5, lw, 2.2, '#9ca8ba', 0.96, 0, 0.58);
        rect(p, lx, y + 14.7, lw, 1.4, '#363f4e', 0.42, 0, 0.35);
        rect(p, lx, y + 17.5, lw, 2.0, '#929eb0', 0.92, 0, 0.56);
        rect(p, lx, y + 19.5, lw, 1.2, '#303846', 0.38, 0, 0.32);
      }
    }
  }
}

/** Style 2: Dark graphite/titanium cyber-monolith with beveled armour seams & razor-thin HDR data veins. */
function paintGraphiteMonolith(p: DualPainter, tile: number, rnd: () => number) {
  const px = tile / WIN_CELLS;
  rect(p, 0, 0, tile, tile, '#4e5868', 0.72, 0, 0.52);

  const glassCols = ['#1b5b96', '#2672b4', '#16497a', '#3184c8'];
  const accents = ['#00ebff', '#ff36c6', '#ffa024'];
  for (let row = 0; row < WIN_CELLS; row++) {
    const y = row * px;
    rect(p, 0, y, tile, 1.5, '#252c38', 0.22, 0, 0.3);
    rect(p, 0, y + 1.5, tile, 2.5, '#727e92', 0.9, 0, 0.62);
    rect(p, 0, y + 4, tile, 1.2, '#333b48', 0.35, 0, 0.36);

    const hasHorizVein = row === 3 || row === 11;
    if (hasHorizVein) {
      const acc = row === 3 ? accents[0] : accents[1];
      rect(p, 0, y + 4.5, tile, 1.4, acc, 0.82, 0, 0.96);
    }

    for (let col = 0; col < WIN_CELLS; col++) {
      const x = col * px;
      const panelTone = (row + col) % 2 === 0 ? '#556072' : '#485262';
      rect(p, x + 1, y + 5.5, px - 2, px - 6.5, panelTone, 0.74, 0, 0.52);
      rect(p, x, y + 5, 1.2, px - 5, '#252c38', 0.22, 0, 0.3);
      hiRect(p, x + 1.2, y + 5.5, 1.0, px - 6.5, '#78859a');

      if ((col + row * 3) % 5 !== 0) {
        rect(p, x + 5.5, y + 7.5, px - 11, px - 10, '#181e28', 0.22, 0, 0.28);
        const c = new THREE.Color(glassCols[Math.floor(rnd() * glassCols.length)]);
        if (rnd() < 0.42) c.lerp(new THREE.Color('#7cd2ff'), 0.28);
        const roomLit = 0.28 + rnd() * 0.72;
        rect(p, x + 6.8, y + 8.5, px - 13.6, px - 12, `#${c.getHexString()}`, 0.05, 1.0, roomLit);
        hiRect(p, x + 6.8, y + 8.5, px - 13.6, 2, 'rgba(180, 238, 255, 0.42)');
      } else {
        rect(p, x + 4.5, y + 8, px - 9, px - 11, '#2a303b', 0.36, 0, 0.44);
        for (let ly = 10; ly < px - 4; ly += 4) {
          rect(p, x + 5.5, y + ly, px - 11, 1.8, '#535d6e', 0.76, 0, 0.56);
        }
      }

      if (col === 4 && row >= 4 && row <= 10) {
        rect(p, x + 1.2, y + 5.5, 1.3, px - 6, accents[0], 0.85, 0, 0.96);
      } else if (col === 12 && row >= 7 && row <= 14) {
        rect(p, x + 1.2, y + 5.5, 1.3, px - 6, accents[2], 0.85, 0, 0.96);
      }
    }
  }
}

/** Style 3: High-tech ribbed corporate megablock with proud silver exoskeleton fins & wide visor glass. */
function paintRibbedMegablock(p: DualPainter, tile: number, rnd: () => number) {
  const px = tile / WIN_CELLS;
  rect(p, 0, 0, tile, tile, '#adb8c7', 0.76, 0, 0.52);

  const glassCols = ['#20588c', '#2b6da8', '#1a4975', '#397fc0'];
  for (let row = 0; row < WIN_CELLS; row++) {
    const y = row * px;
    const isGallery = row % 4 === 0;
    rect(p, 0, y, tile, 5, isGallery ? '#737f92' : '#c2ccd9', isGallery ? 0.62 : 0.88, 0, 0.54);
    rect(p, 0, y + 5, tile, 1.6, '#394252', 0.32, 0, 0.34);

    for (let col = 0; col < WIN_CELLS; col++) {
      const x = col * px;
      rect(p, x + 2, y + 6.6, px - 4, px - 7.6, '#1c2533', 0.22, 0, 0.28);
      const c = new THREE.Color(glassCols[Math.floor(rnd() * glassCols.length)]);
      if (rnd() < 0.45) c.lerp(new THREE.Color('#88d4ff'), 0.25);
      const roomLit = 0.24 + rnd() * 0.72;
      rect(p, x + 3, y + 7.6, px - 6, px - 9.6, `#${c.getHexString()}`, 0.05, 1.0, roomLit);
      hiRect(p, x + 3, y + 7.6, px - 6, 2.2, 'rgba(205, 240, 255, 0.42)');

      const majorFin = col % 2 === 0;
      const fw = majorFin ? 4.2 : 2.2;
      rect(p, x, y, fw, px, majorFin ? '#cfd8e5' : '#8e99ab', majorFin ? 0.98 : 0.82, 0, 0.6);
      hiRect(p, x + 0.4, y, 1, px, '#eef4fb');
      hiRect(p, x + fw - 0.9, y, 0.9, px, '#525d6e');

      if (isGallery) {
        rect(p, x + fw, y + px * 0.52, px - fw, 3.2, '#434d5e', 0.72, 0, 0.5);
      }
    }
  }
}

/** Style 4: Diagrid / diamond-truss sky-glass curtain wall (breaks orthogonal rectangular grids). */
function paintDiagridGlass(p: DualPainter, tile: number, rnd: () => number) {
  const px = tile / WIN_CELLS;
  const glassCols = ['#1f6494', '#2a7ab0', '#18527d', '#348dc4', '#226c9e'];

  // Full luminous cerulean-aqua glass curtain wall with subtle floor slabs behind the diagrid
  for (let row = 0; row < WIN_CELLS; row++) {
    const y = row * px;
    for (let col = 0; col < WIN_CELLS; col++) {
      const x = col * px;
      const c = new THREE.Color(glassCols[Math.floor(rnd() * glassCols.length)]);
      if (rnd() < 0.45) c.lerp(new THREE.Color('#7ed4fa'), 0.22);
      const roomLit = 0.24 + rnd() * 0.72;
      rect(p, x, y, px, px, `#${c.getHexString()}`, 0.06, 1.0, roomLit);
      // Faint recessed glass seam + floor slab line inside curtain wall
      rect(p, x, y, px, 2.2, '#435870', 0.42, 0, 0.48);
      hiRect(p, x, y + 2.2, 1.2, px - 2.2, 'rgba(130, 178, 210, 0.35)');
    }
  }

  // Bold diagonal brushed-silver structural diamond exoskeleton spanning 2×2 window bays (64×64 px)
  p.ga.save();
  p.gd.save();
  p.ga.beginPath();
  p.ga.rect(p.ox, p.oy, tile, tile);
  p.ga.clip();
  p.gd.beginPath();
  p.gd.rect(p.ox, p.oy, tile, tile);
  p.gd.clip();

  const cell = px * 2; // 64 px diamond pitch
  for (let gy = -1; gy <= WIN_CELLS / 2; gy++) {
    for (let gx = -1; gx <= WIN_CELLS / 2; gx++) {
      const x0 = gx * cell;
      const y0 = gy * cell;
      const x1 = x0 + cell;
      const y1 = y0 + cell;
      // Shadow flange under each diagonal strut for crisp 3D relief
      diagBar(p, x0, y0 + 2, x1, y1 + 2, 6.4, '#364454', 0.52, 0, 0.44);
      diagBar(p, x1, y0 + 2, x0, y1 + 2, 6.4, '#364454', 0.52, 0, 0.44);
      // Bright brushed-silver structural steel diagonal X-bar
      diagBar(p, x0, y0, x1, y1, 4.4, '#cfdbe8', 0.96, 0, 0.68);
      diagBar(p, x1, y0, x0, y1, 4.4, '#cfdbe8', 0.96, 0, 0.68);
    }
  }

  // Machined structural node hubs at diamond intersections + subtle cyan node lights every 4th row
  for (let gy = 0; gy <= WIN_CELLS / 2; gy++) {
    const cy = gy * cell;
    for (let gx = 0; gx <= WIN_CELLS / 2; gx++) {
      const cx = gx * cell;
      rect(p, cx - 4.5, cy - 4.5, 9, 9, '#dce6f2', 1.0, 0, 0.7);
      if (gy % 2 === 1 && gx % 2 === 0) {
        rect(p, cx - 1.5, cy - 1.5, 3, 3, '#22ecff', 0.95, 0, 0.96);
      }
      // Mid-diamond intersection node
      const mx = cx + cell * 0.5;
      const my = cy + cell * 0.5;
      rect(p, mx - 3.5, my - 3.5, 7, 7, '#c2d0e0', 0.96, 0, 0.65);
    }
  }

  p.ga.restore();
  p.gd.restore();
}

/** Style 5: Sunlit pearl-white / warm-champagne high-tech ceramic cladding + sleek bronze-tinted ribbon glass. */
function paintPearlChampagne(p: DualPainter, tile: number, rnd: () => number) {
  const px = tile / WIN_CELLS;
  // Warm sunlit Japanese ceramic/alucobond ivory-champagne base (crisp warm contrast against blue/graphite towers)
  rect(p, 0, 0, tile, tile, '#e4dfd6', 0.78, 0, 0.24);

  const glassCols = ['#244459', '#2f536b', '#1b374a', '#3b647d'];
  for (let row = 0; row < WIN_CELLS; row++) {
    const y = row * px;
    const isFeatureBand = row % 4 === 2;

    // Warm chamfered ceramic spandrel courses
    rect(p, 0, y, tile, 1.4, '#9e978c', 0.34, 0, 0.18);
    rect(p, 0, y + 1.4, tile, 2.2, '#f5f2eb', 0.92, 0, 0.28);
    rect(p, 0, y + 3.6, tile, isFeatureBand ? 11.4 : 8.4, isFeatureBand ? '#d6cfc2' : '#e6e1d7', 0.8, 0, 0.24);
    // Warm anodized bronze drip lip above ribbon glazing
    const glassTop = y + (isFeatureBand ? 15 : 12);
    rect(p, 0, glassTop - 1.8, tile, 1.8, '#5a534c', 0.44, 0, 0.52);

    const glassH = px - (glassTop - y) - 2.2;
    rect(p, 0, glassTop, tile, glassH + 1.2, '#222830', 0.18, 0, 0.34);

    for (let col = 0; col < WIN_CELLS; col++) {
      const x = col * px;
      // Subtle ceramic tile vertical joints & slight warm albedo shift per panel
      const panelCol = (col + row) % 3 === 0 ? '#ebe7df' : '#ded8cd';
      hiRect(p, x + 1, y + 3.6, px - 2, isFeatureBand ? 10 : 7, panelCol);
      hiRect(p, x, y + 1.4, 1, isFeatureBand ? 12 : 9, 'rgba(122, 114, 102, 0.45)');

      // Continuous recessed bronze-teal smoked ribbon window
      const c = new THREE.Color(glassCols[Math.floor(rnd() * glassCols.length)]);
      if (rnd() < 0.35) c.lerp(new THREE.Color('#8ecae8'), 0.24);
      const roomLit = 0.24 + rnd() * 0.72;
      rect(p, x + 1.4, glassTop + 0.8, px - 2.8, glassH - 0.8, `#${c.getHexString()}`, 0.05, 1.0, roomLit);
      hiRect(p, x + 1.4, glassTop + 0.8, px - 2.8, 1.8, 'rgba(255, 240, 212, 0.32)');

      // Slim dark-bronze mullion divider; wider ceramic pilaster every 4 bays
      if (col % 4 === 0) {
        rect(p, x, y + 3.6, 5, px - 3.6, '#d9d2c5', 0.94, 0, 0.26);
        hiRect(p, x + 0.6, y + 3.6, 1.2, px - 3.6, '#f6f3ec');
        hiRect(p, x + 4, y + 3.6, 1, px - 3.6, '#8c8478');
      } else {
        rect(p, x, glassTop, 1.6, glassH + 1, '#4c4640', 0.56, 0, 0.54);
      }
    }
  }
}

/** Style 6: Terraced ribbon-window concrete + recessed emerald urban sky-planter greenery bands. */
function paintTerracedPlanter(p: DualPainter, tile: number, rnd: () => number) {
  const px = tile / WIN_CELLS;
  rect(p, 0, 0, tile, tile, '#cfd7e3', 0.72, 0, 0.14);

  const glassCols = ['#194e78', '#226192', '#144166', '#2d74a8'];
  const leafCols = ['#2f7356', '#3b8766', '#489b76', '#255c44', '#55aa84'];
  for (let row = 0; row < WIN_CELLS; row++) {
    const y = row * px;
    const isPlanterFloor = row % 3 === 1;

    // Thick projecting sunlit concrete balcony / terrace slab
    rect(p, 0, y, tile, 2, '#eef4fb', 0.94, 0, 0.14);
    rect(p, 0, y + 2, tile, 6.5, '#d4dce7', 0.82, 0, 0.14);
    rect(p, 0, y + 8.5, tile, 2.2, '#626d7e', 0.34, 0, 0.2);

    // Wide continuous recessed ribbon glazing
    const winY = y + 10.7;
    const winH = isPlanterFloor ? px - 18.5 : px - 11.7;
    rect(p, 0, winY, tile, winH, '#1b2430', 0.16, 0, 0.28);

    for (let col = 0; col < WIN_CELLS; col++) {
      const x = col * px;
      const c = new THREE.Color(glassCols[Math.floor(rnd() * glassCols.length)]);
      if (rnd() < 0.4) c.lerp(new THREE.Color('#7ecaf4'), 0.24);
      const roomLit = 0.24 + rnd() * 0.72;
      rect(p, x + 1.2, winY + 0.8, px - 2.4, winH - 1.6, `#${c.getHexString()}`, 0.05, 1.0, roomLit);
      rect(p, x, winY, 1.4, winH, '#4b5768', 0.52, 0, 0.44);

      if (isPlanterFloor) {
        // Concrete planter trough rim along lower terrace edge + lush dappled greenery clusters (matte, zero bloom)
        const py = y + px - 7.8;
        rect(p, x, py + 4.4, px, 3.4, '#bfc9d6', 0.88, 0, 0.12);
        rect(p, x, py + 3.6, px, 1.2, '#6c7686', 0.45, 0, 0.15);
        for (let k = 0; k < 6; k++) {
          const lx = x + k * 5.2 + rnd() * 1.4;
          const lh = 4.2 + rnd() * 3.2;
          const lc = leafCols[Math.floor(rnd() * leafCols.length)];
          rect(p, lx, py + 4.6 - lh, 4.8, lh, lc, 0.7 + rnd() * 0.22, 0, 0.06);
        }
      }
    }
  }
}

/** Style 7: Windowless cyber-industrial / data-centre ribbed titanium & precast vault with cooling louvers. */
function paintIndustrialVault(p: DualPainter, tile: number, rnd: () => number) {
  const px = tile / WIN_CELLS;
  // Heavy architectural precast slate-titanium shell (largely windowless for visual rest & urban variety)
  rect(p, 0, 0, tile, tile, '#687384', 0.74, 0, 0.46);

  for (let row = 0; row < WIN_CELLS; row++) {
    const y = row * px;
    const isVentBand = row % 4 === 1 || row % 4 === 2;

    // Deep horizontal precast panel joint + top catch-light
    rect(p, 0, y, tile, 2, '#343c48', 0.22, 0, 0.3);
    rect(p, 0, y + 2, tile, 2.2, '#9aa6b8', 0.9, 0, 0.56);

    for (let col = 0; col < WIN_CELLS; col++) {
      const x = col * px;
      // Alternating corrugated titanium vs matte precast concrete vault plates
      const plateCol = (row + col) % 2 === 0 ? '#748092' : '#636e80';
      rect(p, x + 2.4, y + 4.2, px - 3.6, px - 5.4, plateCol, 0.74, 0, 0.44);

      // Heavy vertical structural ribs every 2 bays
      const heavy = col % 2 === 0;
      const rw = heavy ? 4.4 : 2.0;
      rect(p, x, y + 2, rw, px - 2, heavy ? '#8f9cae' : '#4a5362', heavy ? 0.96 : 0.62, 0, 0.58);
      if (heavy) {
        hiRect(p, x + 0.5, y + 2, 1.1, px - 2, '#c2cede');
      }

      if (isVentBand && col % 3 !== 0) {
        // Oversized recessed dark cooling-intake louver bank
        const vx = x + rw + 2;
        const vw = px - rw - 4;
        rect(p, vx, y + 6.5, vw, px - 9.5, '#262d38', 0.24, 0, 0.36);
        for (let ly = 8; ly < px - 4; ly += 3.6) {
          rect(p, vx + 1, y + ly, vw - 2, 1.7, '#7c889a', 0.84, 0, 0.58);
          rect(p, vx + 1, y + ly + 1.7, vw - 2, 1.3, '#1e242e', 0.22, 0, 0.3);
        }
      } else if (row % 4 === 0 && col % 4 === 2) {
        // Sparse armoured control-room slit window
        rect(p, x + 5, y + 10, px - 8, 9, '#192230', 0.22, 0, 0.3);
        rect(p, x + 6, y + 11, px - 10, 7, '#1d5688', 0.06, 1.0, 0.45 + rnd() * 0.45);
      } else {
        // Corrugated vertical stiffening ribs on solid vault plating
        for (let rx = x + rw + 3.5; rx < x + px - 2.5; rx += 5) {
          rect(p, rx, y + 5.5, 1.6, px - 8, '#8793a6', 0.86, 0, 0.52);
          hiRect(p, rx + 1.6, y + 5.5, 1, px - 8, 'rgba(34, 42, 54, 0.45)');
        }
      }

      // Sparse industrial amber / cyan server-status slit (HDR accent seam)
      if (row === 4 && col % 4 === 1) {
        rect(p, x + rw + 3, y + 5.5, px - rw - 6, 2.0, '#ff9e24', 0.84, 0, 0.96);
      } else if (row === 12 && col % 4 === 3) {
        rect(p, x + rw + 3, y + 5.5, px - rw - 6, 2.0, '#00e8ff', 0.84, 0, 0.96);
      }
    }
  }
}

/** One 3.3 m floor per cell. Shop glass reaches the pavement, flats have paired sashes. */
function paintResidential(p: DualPainter, tile: number) {
  const size = tile / WIN_CELLS;
  rect(p, 0, 0, tile, tile, '#d4dae2', 0.82, 0, 0.05);
  for (let y = 0; y < tile; y += size) {
    for (let x = 0; x < tile; x += size) {
      rect(p, x, y, size, 1, '#8b95a4', 0.5, 0, 0.1);
      rect(p, x, y, 1, size, '#b4beca', 0.5, 0, 0.1);
      rect(p, x + 4, y + 6, 24, 18, '#243448', 0.35, 0, 0.2);
      rect(p, x + 5, y + 7, 22, 16, '#28506e', 0.2, 1, 0.1);
      rect(p, x + size/2, y + 7, 1.5, 16, '#d4dae2', 0.7, 0, 0.2);
      rect(p, x + 5, y + 11, 22, 1, '#3b4a5c', 0.6, 0, 0.15);
      rect(p, x + 3, y + 24, 26, 2, '#eef2f6', 1, 0, 0.1);
    }
  }
}

function paintFascias(p: DualPainter, tile: number, names: string[]) {
  rect(p, 0, 0, tile, tile, '#000', 0.6, 0, 0);
  const g = p.ga;
  g.save();
  g.translate(p.ox, p.oy);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'italic 900 164px sans-serif';
  names.forEach((name, i) => {
    const y = (i + 0.5)*tile/names.length;
    if (names.length === 3 && i > 0) {
      // Drag a dry brush under the crew wordmarks, keeping the civic lettering clean.
      g.save();
      g.translate(tile/2,y);
      g.rotate(i===1 ? -0.035 : 0.035);
      g.font = 'italic 900 130px sans-serif';
      g.fillText(name,0,-3,tile-50);
      for (let j=0;j<7;j++) g.fillRect(-210+9*j,50+j*1.6,420-17*j,1.3);
      g.restore();
    } else g.fillText(name, tile/2, y + 4, tile - 60);
  });
  g.restore();
}

// Sixteen bays per four-storey repeat, followed by three one-off mural panels.
function downtownAtlas() {
  const c = document.createElement('canvas');
  c.width = 2048; c.height = 1024;
  const g = c.getContext('2d')!;
  function fill(x: number,y: number,w: number,h: number,color: string) {
    g.fillStyle=color; g.fillRect(x,y,w,h);
  }
  for (let tile=0;tile<8;tile++) {
    g.save();
    g.translate(tile%4*512,Math.floor(tile/4)*512);
    g.beginPath(); g.rect(0,0,512,512); g.clip();
    if (tile<5) {
      // Four by four bays. Keep a wide masonry pier between openings so that
      // the downsampled tower still reads as stone from the opposite shore.
      const wall = ['#c8cfd8','#5e6978','#b8c1cc','#4c6d86','#c9c3b8'][tile];
      const shadow = ['#7a8492','#38414e','#76808c','#2c4152','#827c72'][tile];
      fill(0,0,512,512,wall);
      for (let j=0;j<4;j++) for (let i=0;i<4;i++) {
        const x=i*128, y=j*128;
        const pane = ['#223b4e','#1a2f40','#2b4a60','#1e3547'][(i+3*j+i*j+tile)%4];
        if (tile===3) {
          fill(x,y,128,128,j%2 ? '#3e5c72' : '#47687f');
          fill(x,y,128,21,'#405868');
          fill(x,y+2,128,14,'#7392a5');
          for (let u=0;u<128;u+=32) {
            fill(x+u,y,7,128,'#324a56');
            fill(x+u+1,y,3,128,'#9ec2d8');
            fill(x+u+7,y+21,3,107,'#58788a');
          }
          continue;
        }
        if (tile===2) {
          // Broad paired ribbon windows behind heavy precast floor slabs.
          fill(x,y,128,9,'#d6d9d7');
          fill(x,y+9,128,3,'#e4eaf2');
          fill(x,y+37,128,62,'#384b54');
          fill(x,y+47,128,49,pane);
          fill(x+62,y+38,5,61,'#a8aca8');
          fill(x,y+98,128,6,'#a0a5a2');
          if (i%2===0) {
            fill(x,y,30,128,'#d4dbe4');
            fill(x+28,y+32,6,72,'#b4b7b1');
          }
          continue;
        }
        const pad = [30,25,18,0,14][tile];
        const left = x+pad, lintel = y+(tile===2 ? 24 : 31);
        const width = 128-2*pad, height = y+110-lintel;
        // Spandrel with metal drip edge and ashlar joints at the corners.
        fill(x,y,128,3,shadow);
        fill(x,y+3,128,3,'#dfe5ec');
        fill(x,y+15,128,2,shadow);
        fill(x,y,2,128,shadow);
        for (let k=0;k<3;k++) {
          fill(x,y+40+k*30,pad,1,shadow);
          fill(x+128-pad,y+40+k*30,pad,1,shadow);
        }
        // Bevelled reveals, deep header shadow and bright sill.
        fill(left-4,lintel-4,width+8,height+9,shadow);
        fill(left,lintel,width,height,'#243642');
        fill(left+6,lintel+10,width-9,height-13,pane);
        fill(left+7,lintel+12,width-12,4,'#93a1a2');
        fill(x+62,lintel,5,height,'#263c47');
        fill(x+63,lintel,2,height,'#b6b3a4');
        fill(left-5,y+110,width+10,5,'#dfe5ec');
        fill(left-5,y+115,width+10,3,shadow);
        if (tile===4) {
          fill(left+8,lintel+12,12,52,'#5c6f7e');
          fill(x,y+78,128,38,'#81999b');
          for (let u=0;u<128;u+=16) fill(x+u,y+78,3,38,'#495860');
          fill(x,y+77,128,5,'#513f37');
          fill(x,y+115,128,11,'#dfe5ec');
        }
      }
    } else {
      g.scale(2,2);
      const colors = ['#122046','#00d5ec','#ff2769','#ffdc38','#fff3d5'];
      fill(0,0,256,256,colors[tile-5]);
      g.fillStyle=colors[8-tile];
      g.beginPath();g.arc(55+(tile-5)*70,93,64,0,Math.PI*2);g.fill();
      for (let k=0;k<6;k++) {
        g.strokeStyle=colors[(k+tile)%5];g.lineWidth=21-k;
        g.beginPath();g.moveTo(-10,143+k*18);
        g.bezierCurveTo(72,20+k*18,151,293+k*12,267,65+k*17);g.stroke();
      }
    }
    g.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createFacadeAtlases() {
  const tile = 512;
  const ca = document.createElement('canvas');
  ca.width = tile * 4;  // 2048×1536 albedo (12 styles @ 512×512)
  ca.height = tile * 3;
  const ga = ca.getContext('2d')!;

  const cd = document.createElement('canvas');
  cd.width = tile * 4;  // 2048×1536 linear detail (1:1 pixel-registered: R=height, G=glass, B=meta)
  cd.height = tile * 3;
  const gd = cd.getContext('2d')!;

  const rnd = seeded(7);

  // The new row occupies the top third. Translate the original painters down one tile.
  rect({ ga, gd, ox: 0, oy: 0 }, 0, 0, tile, tile, '#fff', 0.5, 0, 0);
  paintDisplays(ga);
  paintResidential({ ga, gd, ox: tile, oy: 0 }, tile);
  paintFascias({ ga, gd, ox: tile * 2, oy: 0 }, tile, ['SHINKAI BAY', 'ZANVO', 'RINLU']);
  paintFascias({ ga, gd, ox: tile * 3, oy: 0 }, tile, ['AKIBA ARCADE', 'SUN STREET']);
  ga.translate(0, tile);
  gd.translate(0, tile);
  paintTechGlass({ ga, gd, ox: 0, oy: tile }, tile, rnd);                // Style 0: (0.00, 0.0)
  paintConcreteLouvre({ ga, gd, ox: tile, oy: tile }, tile, rnd);        // Style 1: (0.25, 0.0)
  paintGraphiteMonolith({ ga, gd, ox: tile * 2, oy: tile }, tile, rnd);  // Style 2: (0.50, 0.0)
  paintRibbedMegablock({ ga, gd, ox: tile * 3, oy: tile }, tile, rnd);   // Style 3: (0.75, 0.0)

  paintDiagridGlass({ ga, gd, ox: 0, oy: 0 }, tile, rnd);                // Style 4: (0.00, 0.5)
  paintPearlChampagne({ ga, gd, ox: tile, oy: 0 }, tile, rnd);           // Style 5: (0.25, 0.5)
  paintTerracedPlanter({ ga, gd, ox: tile * 2, oy: 0 }, tile, rnd);      // Style 6: (0.50, 0.5)
  paintIndustrialVault({ ga, gd, ox: tile * 3, oy: 0 }, tile, rnd);      // Style 7: (0.75, 0.5)

  const albedo = new THREE.CanvasTexture(ca);
  albedo.wrapS = albedo.wrapT = THREE.ClampToEdgeWrapping;
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = 8;

  const detail = new THREE.CanvasTexture(cd);
  detail.wrapS = detail.wrapT = THREE.ClampToEdgeWrapping;
  detail.colorSpace = THREE.NoColorSpace;
  detail.anisotropy = 8;

  return { albedo, detail };
}

/** Procedural brushed-titanium / industrial ribbed panel textures for structural cores, trusses & crowns. */
function createStructuralMetalTextures() {
  const s = 256;
  const ca = document.createElement('canvas');
  ca.width = ca.height = s;
  const ga = ca.getContext('2d')!;

  const cb = document.createElement('canvas');
  cb.width = cb.height = s;
  const gb = cb.getContext('2d')!;

  const rnd = seeded(31);
  ga.fillStyle = '#5e6b7e';
  ga.fillRect(0, 0, s, s);
  gb.fillStyle = '#808080';
  gb.fillRect(0, 0, s, s);

  for (let i = 0; i < 480; i++) {
    const y = rnd() * s;
    const len = 18 + rnd() * 72;
    const x = rnd() * s;
    const v = 82 + Math.floor(rnd() * 34);
    ga.fillStyle = `rgba(${v},${v + 8},${v + 18},0.22)`;
    ga.fillRect(x, y, len, 1.5);
    const bv = 112 + Math.floor(rnd() * 36);
    gb.fillStyle = `rgb(${bv},${bv},${bv})`;
    gb.fillRect(x, y, len, 1.5);
  }

  ga.strokeStyle = '#333c4a';
  ga.lineWidth = 3;
  gb.strokeStyle = '#282828';
  gb.lineWidth = 3;
  for (const step of [0, 64, 128, 192]) {
    ga.beginPath();
    ga.moveTo(0, step);
    ga.lineTo(s, step);
    ga.moveTo(step, 0);
    ga.lineTo(step, s);
    ga.stroke();

    gb.beginPath();
    gb.moveTo(0, step);
    gb.lineTo(s, step);
    gb.moveTo(step, 0);
    gb.lineTo(step, s);
    gb.stroke();

    ga.fillStyle = 'rgba(195, 212, 232, 0.24)';
    ga.fillRect(0, step + 2, s, 2);
    gb.fillStyle = '#d4d4d4';
    gb.fillRect(0, step + 2, s, 2);
  }

  const map = new THREE.CanvasTexture(ca);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const bump = new THREE.CanvasTexture(cb);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.colorSpace = THREE.NoColorSpace;
  bump.anisotropy = 4;

  return { map, bump };
}

function radialTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function pavementTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256; // 4 m
  const g = c.getContext('2d')!;
  const rnd = seeded(11);
  g.fillStyle = '#a4adb9';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    const v = 144 + Math.floor(rnd() * 34);
    g.fillStyle = `rgb(${v - 2},${v},${v + 6})`;
    g.fillRect(rnd() * 256, rnd() * 256, 2, 2);
  }
  g.strokeStyle = '#6c7688';
  g.lineWidth = 3;
  g.strokeRect(1.5, 1.5, 253, 253);
  g.beginPath();
  g.moveTo(128, 0);
  g.lineTo(128, 256);
  g.moveTo(0, 128);
  g.lineTo(256, 128);
  g.stroke();
  g.fillStyle = 'rgba(225, 236, 248, 0.25)';
  g.fillRect(3, 3, 250, 3);
  g.fillRect(3, 130, 250, 3);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Attaches the per-instance `aStyle` (vec2 4×3 atlas tile origin) attribute to any facade geometry. */
export function attachStyleAttribute(geo: THREE.BufferGeometry, styles: BuildingStyle[]) {
  const quadData = new Float32Array(Math.max(1, styles.length) * 2);
  for (let i = 0; i < styles.length; i++) {
    const style = styles[i];
    // Negative X selects the separate board/blade atlas. Y carries slot or display index.
    const q = typeof style === 'number' ? BUILDING_STYLE_QUADS[style]
      : [style.face === 'display' ? 0 : style.face === 'blade' ? -1 : -2, style.index + 1];
    quadData[i * 2] = q[0];
    quadData[i * 2 + 1] = q[1];
  }
  geo.setAttribute('aStyle', new THREE.InstancedBufferAttribute(quadData, 2));
  return geo;
}

/** Creates a unit box geometry carrying a per-instance `aStyle` attribute. */
export function createBuildingBoxGeometry(styles: BuildingStyle[]) {
  return attachStyleAttribute(new THREE.BoxGeometry(1, 1, 1), styles);
}

export function createBuildingMaterials(biome: BiomeThemeId = RENDER.cityBiome) {
  const { albedo, detail } = createFacadeAtlases();
  const metal = createStructuralMetalTextures();
  const poolTex = radialTexture();
  const paveTex = pavementTexture();
  const pal = BIOME_PALETTES[biome];

  const facadeUniforms = {
    uDowntown: { value: downtownAtlas() },
    uDetailMap: { value: detail },
    uSigns: { value: null as THREE.CanvasTexture | null },
    uWindow: { value: RENDER.windowBrightness },
    uFacade: { value: RENDER.facadeBrightness },
    uShade: { value: RENDER.facadeShade },
    uInteriorDepth: { value: RENDER.interiorDepth },
    uRelief: { value: RENDER.facadeRelief },
    uSpecular: { value: RENDER.facadeSpecular },
    uNeonBright: { value: RENDER.neonBrightness },
    uNightGlow: { value: RENDER.nightGlow },
    uCladdingShift: { value: new THREE.Color(pal.claddingShift) },
    uGlassShift: { value: new THREE.Color(pal.glassShift) },
    uSunDir: { value: sunDirFromConfig() },
    uSunColor: { value: new THREE.Color(RENDER.sunColor) },
    uShadowTint: { value: new THREE.Color('#647eb5') },
    uSkyTint: { value: new THREE.Color(RENDER.skyMid) },
    uSkyTop: { value: new THREE.Color(RENDER.skyTop) },
    uSkyHorizon: { value: new THREE.Color(RENDER.skyHorizon) },
    uCell: { value: new THREE.Vector2(WIN_CELL_M[0], WIN_CELL_M[1]) },
  };

  // High-detail Daytime Neo-Tokyo facade shader:
  // - Supports Box, Chamfered, Cylinder, Tapered Obelisk & Slanted Wedge geometries via universal tangent sizing
  // - Seam-free 4×3 textureGrad sampling on 2048×1536 albedo + 2048×1536 height/glass/meta detail atlas
  // - 2-tap height normal perturbation (crisp sunlit bevels, diagrid struts, louvres, mullions)
  // - Analytic 3D interior-mapping parallax rooms behind every glass window pane
  // - View-angle Fresnel sky reflections + GGX-style directional sun specular + thin HDR data seams
  const facade = new THREE.MeshBasicMaterial({ map: albedo });
  facade.defines = { SUMMER_DAY: RENDER.lookPreset === 'daylight' };
  facade.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, facadeUniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aStyle;
        uniform vec2 uCell;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec2 vTileUv;
        varying vec2 vQuad;
        varying float vRoof;
        varying float vInstHash;`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vTileUv = uv;
        vQuad = vec2(0.0);
        vRoof = step(0.5, abs(normal.y));
        vInstHash = 37.0;
        vec4 cityWp = modelMatrix * vec4(position, 1.0);
        #ifdef USE_INSTANCING
        {
          vec3 cs = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          // Universal horizontal width metric for orthogonal boxes, 45° chamfers, cylinders, tapered spires & wedges
          vec2 hDir = normalize(vec2(-normal.z, normal.x) + vec2(1e-5, 0.0));
          float faceW = length(hDir * cs.xz);
          vec2 face = vec2(faceW, cs.y);
          float h1 = fract(sin(float(gl_InstanceID) * 12.9898 + 78.233) * 43758.5453);
          float h2 = fract(h1 * 57.31 + 0.37);
          // Pass an exact integer instance key so fragment-side floor(vInstHash + 0.5) is immune to
          // perspective-interpolation ULP drift across triangles.
          vInstHash = mod(float(gl_InstanceID), 1024.0);
          vec2 offs = floor(vec2(h1, h2) * ${WIN_CELLS}.0) / ${WIN_CELLS}.0;
          vTileUv = vRoof < 0.5 ? uv * face / (uCell * ${WIN_CELLS}.0) + offs : uv * cs.xz * 0.12;
          // Tile coordinates use half-row units for the original two rows.
          vQuad = vec2(aStyle.x, min(aStyle.y, 1.0) * (2.0/3.0));
          if (aStyle.x > 0.99) {
            vQuad = aStyle;
            vTileUv = aStyle.y > 4.5 ? uv : uv * max(vec2(1.),floor(face/vec2(3.,3.3)+0.5)) * 0.25;
          } else if (aStyle.y > 0.9 && vRoof < 0.5) {
            vTileUv = uv * max(vec2(1.0), floor(face / uCell + 0.5)) / ${WIN_CELLS}.0 + offs;
            float word = aStyle.y - 1.0;
            if (aStyle.x < 0.0) {
              vec2 origin = vec2(mod(word, 8.0)*256.0, (15.0-floor(word/8.0))*128.0);
              vec2 pixel = aStyle.x < -1.5 ? vec2(3.0, 82.0) + uv * vec2(210.0, 44.0)
                : vec2(218.0, 2.0) + uv * vec2(36.0, 124.0);
              vTileUv = (origin + pixel) / 2048.0;
            } else if (aStyle.x > 0.49) {
              float rows = aStyle.x > 0.74 ? 2.0 : 3.0;
              vTileUv = vec2(0.02 + uv.x*0.96, 1.0 - (word + 0.05 + (1.0-uv.y)*0.90)/rows);
            } else if (aStyle.x == 0.0) {
              vTileUv = (vec2(mod(word, 3.0), 3.0-floor(word/3.0)) + 0.04 + uv*0.92) / vec2(3.0, 4.0);
            }
          }
          cityWp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          mat3 instRot = mat3(instanceMatrix[0].xyz / cs.x, instanceMatrix[1].xyz / cs.y, instanceMatrix[2].xyz / cs.z);
          vWorldNormal = normalize(mat3(modelMatrix) * instRot * normal);
        }
        #endif
        vWorldPos = cityWp.xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uDetailMap;
        uniform sampler2D uDowntown;
        uniform sampler2D uSigns;
        uniform float uWindow;
        uniform float uFacade;
        uniform float uShade;
        uniform float uInteriorDepth;
        uniform float uRelief;
        uniform float uSpecular;
        uniform float uNeonBright;
        uniform float uNightGlow;
        uniform vec3 uCladdingShift;
        uniform vec3 uGlassShift;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uShadowTint;
        uniform vec3 uSkyTint;
        uniform vec3 uSkyTop;
        uniform vec3 uSkyHorizon;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec2 vTileUv;
        varying vec2 vQuad;
        varying float vRoof;
        varying float vInstHash;

        const vec2 ATLAS_INSET = vec2(0.002, 0.004/1.5);
        const vec2 ATLAS_SPAN  = vec2(0.246, 0.492/1.5);

        // Precision-invariant integer-safe hash (sine-free): avoids sin() * 43758 ULP blow-up across GPUs.
        float ntHash(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        // Fast branchless analytic 3D interior room raycast inside one window cell.
        // detailFade (0 = far/grazing, 1 = close) smoothly collapses high-frequency blinds & ceiling
        // panels into a stable pre-integrated average so distant windows never strobe or shimmer.
        vec3 sampleInteriorRoom(vec2 cellUv, vec2 cellId, vec3 rayW, vec3 T, vec3 wn, float roomLit, float depthScale, float detailFade) {
          float rU = dot(rayW, T);
          float rV = rayW.y;
          float rD = max(0.08, -dot(rayW, wn));
          float roomDepth = mix(0.32, 0.95, clamp(depthScale, 0.0, 1.2));

          float tX = (rU > 0.0 ? (1.0 - cellUv.x) : -cellUv.x) / (abs(rU) > 1e-4 ? rU : 1e-4);
          float tY = (rV > 0.0 ? (1.0 - cellUv.y) : -cellUv.y) / (abs(rV) > 1e-4 ? rV : 1e-4);
          float tZ = roomDepth / rD;
          float tHit = min(min(tX, tY), tZ);

          vec2 hitUV = cellUv + vec2(rU, rV) * tHit;
          float hitZ = clamp((rD * tHit) / roomDepth, 0.0, 1.0);

          float instKey = floor(vInstHash + 0.5);
          float seed = ntHash(cellId + vec2(instKey * 17.0, instKey * 31.0));
          float stableLit = smoothstep(0.28, 0.86, roomLit * 0.65 + 0.22);
          float litRoom = mix(stableLit, smoothstep(0.32, 0.82, roomLit * 0.65 + seed * 0.45), detailFade);
          vec3 lightTint = mix(vec3(0.76, 0.92, 1.0), vec3(1.0, 0.93, 0.82), mix(0.38, smoothstep(0.55, 0.68, fract(seed * 7.1)), detailFade));

          vec3 roomCol;
          if (tHit == tZ) {
            vec3 wallBase = mix(vec3(0.06, 0.11, 0.19), vec3(0.22, 0.31, 0.44), litRoom);
            float deskBand = smoothstep(0.22, 0.27, hitUV.y) * (1.0 - smoothstep(0.55, 0.62, hitUV.y));
            wallBase += lightTint * (deskBand * litRoom * 0.36 * detailFade);
            roomCol = wallBase * 0.74;
          } else if (tHit == tY) {
            if (rV > 0.0) {
              float panelX = smoothstep(0.12, 0.22, hitUV.x) * (1.0 - smoothstep(0.78, 0.88, hitUV.x));
              float panelZ = smoothstep(0.10, 0.20, hitZ) * (1.0 - smoothstep(0.72, 0.84, hitZ));
              vec3 ceilBase = mix(vec3(0.09, 0.15, 0.24), vec3(0.32, 0.42, 0.56), litRoom);
              float lampAmt = mix(0.34, panelX * panelZ * 1.12, detailFade);
              roomCol = ceilBase + lightTint * (lampAmt * litRoom);
            } else {
              roomCol = mix(vec3(0.04, 0.07, 0.12), vec3(0.11, 0.16, 0.23), litRoom) * (1.0 - 0.38 * hitZ);
            }
          } else {
            vec3 sideBase = mix(vec3(0.06, 0.11, 0.19), vec3(0.19, 0.27, 0.39), litRoom);
            roomCol = sideBase * mix(0.86, 0.42, hitZ);
          }

          float hasBlind = smoothstep(0.62, 0.68, fract(seed * 13.7));
          float blind = hasBlind * smoothstep(0.68, 0.76, cellUv.y) * detailFade;
          roomCol = mix(roomCol, vec3(0.32, 0.42, 0.54), blind * 0.48);

          vec3 avgRoom = mix(vec3(0.08, 0.13, 0.21), vec3(0.28, 0.37, 0.49), stableLit);
          return mix(avgRoom, roomCol * mix(1.0, 0.58, hitZ), 0.25 + 0.75 * detailFade);
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `vec4 detailSample = vec4(0.65, 0.0, 0.15, 1.0);
        vec2 ntDdx = vec2(0.0);
        vec2 ntDdy = vec2(0.0);
        vec2 ntTileUv = fract(vTileUv);
        #ifdef USE_MAP
          if (vRoof > 0.5) {
            // Distance-filtered architectural roof slab: seams & grain fade out cleanly before sub-pixel aliasing
            vec2 roofDeriv = fwidth(vTileUv);
            float roofFoot = max(roofDeriv.x, roofDeriv.y);
            float roofFade = 1.0 - smoothstep(0.05, 0.28, roofFoot);
            vec2 rf = fract(vTileUv);
            float fw = max(roofFoot * 1.5, 0.015);
            float seam = (1.0 - smoothstep(0.02, 0.02 + fw, rf.x) * smoothstep(0.02, 0.02 + fw, rf.y)) * roofFade;
            float grain = mix(0.04, ntHash(floor(vTileUv * 8.0)) * 0.08, roofFade);
            vec3 roofBase = vec3(0.50, 0.54, 0.60) + grain - seam * 0.12;
            diffuseColor.rgb *= roofBase;
          } else if (vQuad.x < 0.99) {
            vec2 atlasUv = vQuad + ATLAS_INSET + ntTileUv * ATLAS_SPAN;
            // Allow broader mip selection at distance/grazing angles while still preventing atlas tile bleed.
            ntDdx = clamp(dFdx(vTileUv) * ATLAS_SPAN, vec2(-0.08, -0.14/1.5), vec2(0.08, 0.14/1.5));
            ntDdy = clamp(dFdy(vTileUv) * ATLAS_SPAN, vec2(-0.08, -0.14/1.5), vec2(0.08, 0.14/1.5));
            diffuseColor *= textureGrad(map, atlasUv, ntDdx, ntDdy);
            detailSample = textureGrad(uDetailMap, atlasUv, ntDdx, ntDdy);
          }
        #endif`,
      )
      .replace(
        '#include <color_fragment>',
        `float brandMask = diffuseColor.r;
        #include <color_fragment>
        vec3 cityTint = vec3(1.0);
        #ifdef USE_COLOR
          cityTint = vColor.rgb;
        #endif
        vec3 wn = normalize(vWorldNormal);
        float roof = max(vRoof, step(0.5, wn.y));
        vec3 sunD = normalize(uSunDir);
        vec3 viewVec = normalize(cameraPosition - vWorldPos);
        float camDist = length(cameraPosition - vWorldPos);
        float gridCells = vQuad.x > 0.99 ? 4.0 : ${WIN_CELLS}.0;
        vec2 cellDeriv = fwidth(vTileUv * gridCells);
        float cellFoot = max(cellDeriv.x, cellDeriv.y);
        // Smooth anti-aliasing weights: 1.0 up close, 0.0 once a window cell shrinks below ~2 screen pixels
        float detailFade = (1.0 - smoothstep(0.22, 0.78, cellFoot)) * (1.0 - smoothstep(170.0, 440.0, camDist));
        float reliefFade = (1.0 - smoothstep(0.14, 0.56, cellFoot)) * (1.0 - smoothstep(120.0, 320.0, camDist));

        // Unpack linear detail channels: R=height, G=glassMask, B=metal/emissive(solid) or roomLit(glass)
        float glass = smoothstep(0.35, 0.65, detailSample.g) * (1.0 - roof);
        float emissiveSeam = (1.0 - glass) * (1.0 - roof) * smoothstep(0.80, 0.94, detailSample.b);
        float metalness = (1.0 - glass) * (1.0 - roof) * clamp(detailSample.b * 1.4, 0.0, 0.85);

        // 2-tap height finite-difference normal perturbation (attenuated smoothly at distance to eliminate shimmer)
        vec3 T = roof < 0.5 ? normalize(cross(vec3(0.0, 1.0, 0.0), wn)) : vec3(1.0, 0.0, 0.0);
        vec3 pN = wn;
        if (roof < 0.5 && vQuad.x < 0.99 && uRelief > 0.01 && reliefFade > 0.01) {
          const float du = 1.0 / 512.0;
          vec2 uvR = vQuad + ATLAS_INSET + fract(vTileUv + vec2(du, 0.0)) * ATLAS_SPAN;
          vec2 uvU = vQuad + ATLAS_INSET + fract(vTileUv + vec2(0.0, du)) * ATLAS_SPAN;
          float hC = detailSample.r;
          float hR = textureGrad(uDetailMap, uvR, ntDdx, ntDdy).r;
          float hU = textureGrad(uDetailMap, uvU, ntDdx, ntDdy).r;
          pN = normalize(wn + (T * (hC - hR) + vec3(0.0, 1.0, 0.0) * (hC - hU)) * (uRelief * 2.5 * reliefFade));
        }

        // Directional sunlit vs cool-shadow lighting using perturbed micro-normal
        float ndl = dot(pN, sunD);
        float sunLit = smoothstep(-0.12, 0.36, ndl);
        vec3 shadeCol = mix(vec3(uShade), uShadowTint * (uShade * 1.52), 0.52);
        vec3 litCol = mix(vec3(1.0), uSunColor, 0.34) * 1.02;
        vec3 light = mix(shadeCol, litCol, sunLit);
        light = mix(light, litCol * 1.04, roof * 0.72);
        float ao = mix(0.74, 1.0, smoothstep(0.0, 9.0, vWorldPos.y));

        // Solid architectural cladding, ceramic, concrete, greenery & brushed titanium response
        vec3 halfV = normalize(sunD + viewVec);
        float ndh = max(0.0, dot(pN, halfV));
        float metalExp = mix(14.0, mix(18.0, 44.0, metalness), reliefFade);
        float metalSpec = pow(ndh, metalExp) * (0.14 + 0.46 * metalness) * sunLit * uSpecular * mix(0.45, 1.0, reliefFade);
        float claddingFres = pow(1.0 - max(0.0, dot(pN, viewVec)), 3.0) * metalness * 0.24 * uSpecular;
        #ifdef SUMMER_DAY
          // Subtle neutral lift so shared dark steel/concrete towers stay readable in daylight without pastel wash.
          vec3 panel = mix(diffuseColor.rgb, vec3(0.86, 0.88, 0.90), 0.08);
        #else
          vec3 panel = diffuseColor.rgb;
        #endif
        vec3 claddingCol = panel * uCladdingShift * cityTint * uFacade * light * ao
          + uSunColor * metalSpec + uSkyTint * claddingFres;

        // Glass panes: rich cobalt/aqua daytime glass revealing 3D parallax interiors under Fresnel sky reflection
        vec3 glassCol = claddingCol;
        if (glass > 0.02) {
          vec2 cellScaled = vTileUv * ${WIN_CELLS}.0;
          vec2 cellUv = fract(cellScaled);
          vec2 cellId = floor(cellScaled);
          vec3 reflDir = reflect(-viewVec, pN);
          float reflUp = clamp(reflDir.y * 0.5 + 0.5, 0.0, 1.0);
          #ifdef SUMMER_DAY
            // Vertical panes see mostly the pale horizon, with deeper blue high on the towers.
            vec3 skyRefl = mix(uSkyHorizon, uSkyTint, smoothstep(0.38, 0.98, reflUp));
          #else
            vec3 skyRefl = mix(uSkyHorizon, mix(uSkyTint, uSkyTop, smoothstep(0.42, 0.90, reflUp)), smoothstep(0.08, 0.52, reflUp));
          #endif
          float skyGrad = smoothstep(0.0, 75.0, vWorldPos.y);
          vec3 deepGlass = mix(diffuseColor.rgb * uGlassShift * 0.78, skyRefl * 0.88, 0.24 + 0.26 * skyGrad) * uWindow;

          float ndv = max(0.0, dot(wn, viewVec));
          float fresnel = clamp(0.14 + 0.80 * pow(1.0 - ndv, 3.0), 0.14, 0.94);

          vec3 room = sampleInteriorRoom(cellUv, cellId, -viewVec, T, wn, detailSample.b, uInteriorDepth, detailFade);
          float roomVis = clamp(uInteriorDepth, 0.0, 1.0) * (1.0 - fresnel * 0.72);
          // At goldenHour / dusk / night, lit interior rooms radiate warm/cyan office glow through glass
          float nightMask = smoothstep(0.42, 0.82, detailSample.b) * clamp(uNightGlow, 0.0, 1.5);
          vec3 nightRoom = room * (1.0 + nightMask * 2.25) + vec3(0.18, 0.15, 0.11) * nightMask * 0.42;
          vec3 combinedGlass = mix(deepGlass * light * ao, nightRoom * (0.92 + 0.32 * uWindow), max(roomVis, nightMask * 0.72));
          #ifdef SUMMER_DAY
            combinedGlass = mix(combinedGlass, skyRefl * (0.82 * uWindow), (0.27 + fresnel * 0.52) * uSpecular);
          #else
            combinedGlass = mix(combinedGlass, skyRefl * (0.95 * uWindow), fresnel * 0.44 * uSpecular);
          #endif

          // Soften specular lobe & peak with distance so distant glass never triggers 1-px bloom fireflies
          float glassExp = mix(22.0, 96.0, reliefFade);
          float glassSpec = pow(max(0.0, dot(pN, halfV)), glassExp) * sunLit * mix(0.28, 1.05, reliefFade) * uSpecular;
          glassCol = combinedGlass + uSunColor * (glassSpec + sunLit * 0.06 * uSpecular);
        }

        vec3 finalRgb = mix(claddingCol, glassCol, glass);

        // Razor-thin HDR Neo-Tokyo architectural data seams (distance-damped so sub-pixel lines don't strobe bloom)
        if (emissiveSeam > 0.01) {
          #ifdef SUMMER_DAY
            vec3 seamGlow = cityTint * light * 0.72;
          #else
            vec3 seamGlow = diffuseColor.rgb * (uNeonBright * mix(0.55, 1.12, detailFade));
          #endif
          finalRgb = mix(finalRgb, seamGlow, emissiveSeam * mix(0.45, 1.0, detailFade));
        }

        if (vQuad.x < 0.0 && roof < 0.5) {
          vec3 sCol = texture2D(uSigns, vTileUv).rgb;
          float sPeak = max(sCol.r, max(sCol.g, sCol.b));
          float sNeon = smoothstep(0.32, 0.72, sPeak) * clamp(uNightGlow, 0.0, 1.0);
          finalRgb = sCol * (0.42 + light * 0.72 + sNeon * 0.92);
        } else if (vQuad.y > 0.6 && vQuad.x < 0.1 && roof < 0.5) {
          float dPeak = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
          float dWarm = smoothstep(0.36, 0.78, dPeak) * clamp(uNightGlow, 0.0, 1.0);
          finalRgb = mix(finalRgb, diffuseColor.rgb * (0.32 + light * 0.62 + dWarm * 0.68), 0.78);
        }
        if (vQuad.x > 0.99 && roof < 0.5) {
          // Perspective interpolation can land just below a row boundary.
          float tile = floor(vQuad.y+0.5);
          vec2 cell = vec2(mod(tile,4.),1.-floor(tile/4.));
          vec2 scale = vec2(0.25,0.5);
          vec2 coord = (cell + 0.004 + fract(vTileUv)*0.992)*scale;
          vec2 dtDdx = clamp(dFdx(vTileUv)*scale, vec2(-0.08, -0.14), vec2(0.08, 0.14));
          vec2 dtDdy = clamp(dFdy(vTileUv)*scale, vec2(-0.08, -0.14), vec2(0.08, 0.14));
          vec3 paint = textureGrad(uDowntown,coord,dtDdx,dtDdy).rgb;
          float dtAmb = mix(0.40, 0.18, clamp(uNightGlow, 0.0, 1.0));
          finalRgb = paint * (dtAmb + 0.78*light);
          if (tile < 4.5) {
            // Isolate true dark blue glass panes from cool grey/blue-tinted masonry walls & bright mullions.
            float blueRatio = paint.b / (paint.r + 0.01);
            float pane = smoothstep(2.05, 2.45, blueRatio) * (1.0 - smoothstep(0.16, 0.24, paint.r));
            float glazing = tile == 3.0 ? 0.42 : tile == 4.0 ? 0.18 : 0.065;
            vec3 reflected = reflect(-viewVec,wn);
            vec3 sky = mix(uSkyHorizon,uSkyTint,smoothstep(0.0,0.65,reflected.y));
            finalRgb *= mix(cityTint,vec3(1.),pane);
            finalRgb = mix(finalRgb,sky,pane*glazing*uSpecular);
            float instKey = floor(vInstHash + 0.5);
            float winHash = ntHash(floor(vTileUv * 4.0) + vec2(instKey * 19.0 + tile * 3.0, instKey * 7.0 + tile * 11.0));
            float litFactor = mix(0.35, smoothstep(0.54, 0.66, winHash), detailFade);
            float officeLit = pane * litFactor * clamp(uNightGlow, 0.0, 1.0);
            vec3 officeCol = mix(vec3(0.45, 0.85, 1.0), vec3(1.0, 0.84, 0.55), mix(0.5, smoothstep(0.30, 0.40, fract(winHash * 11.7)), detailFade));
            finalRgb += officeCol * officeLit * 0.58;
          }
        } else if (vQuad.y > 0.6 && vQuad.x > 0.49 && roof < 0.5) {
          finalRgb = mix(cityTint, vec3(1.0), brandMask) * light;
        }
        diffuseColor.rgb = finalRgb;`,
      );
  };

  // Light pools: additive, so fog has to darken them rather than blend them towards the fog colour.
  const pool = new THREE.MeshBasicMaterial({
    map: poolTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    visible: RENDER.lampPoolStrength > 0.001,
  });
  pool.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <fog_fragment>',
      `#ifdef USE_FOG
        #ifdef FOG_EXP2
          float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
        #else
          float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
        #endif
        gl_FragColor.rgb *= 1.0 - fogFactor;
      #endif`,
    );
  };

  const dark = new THREE.MeshStandardMaterial({
    color: pal.metalColor,
    map: metal.map,
    bumpMap: metal.bump,
    bumpScale: 0.045,
    metalness: 0.52,
    roughness: 0.36,
  });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pavementScale = () => 0.74 + 0.44 * (1 - Math.min(1, RENDER.nightGlow));
  const pavementRoughness = () => 0.86 - 0.36 * Math.min(1, RENDER.roadWetness);
  const pavement = new THREE.MeshStandardMaterial({
    color: new THREE.Color(pal.pavementBase).multiplyScalar(pavementScale()),
    map: paveTex,
    roughness: pavementRoughness(),
    metalness: 0.04,
  });

  pavement.onBeforeRender = bindStreetSky;

  return {
    facadeUniforms,
    setShopSigns(shops: Business[]) {
      facadeUniforms.uSigns.value?.dispose();
      const signs = shops.length ? new THREE.CanvasTexture(paintSigns(shops)) : null;
      if (signs) {
        signs.colorSpace = THREE.SRGBColorSpace;
        signs.anisotropy = 8;
      }
      facadeUniforms.uSigns.value = signs;
    },
    facade,
    dark,
    glow: glowMat,
    pool,
    pavement,
    dispose() {
      facadeUniforms.uSigns.value?.dispose();
      facadeUniforms.uDowntown.value.dispose();
      albedo.dispose();
      detail.dispose();
      metal.map.dispose();
      metal.bump.dispose();
      poolTex.dispose();
      paveTex.dispose();
      facade.dispose();
      dark.dispose();
      glowMat.dispose();
      pool.dispose();
      pavement.dispose();
    },
  };
}

export type BuildingMaterials = ReturnType<typeof createBuildingMaterials>;

/** Pushes live sun, sky, glass, nightGlow, biome palette, relief, specular and lamp-pool values from RENDER. */
export function updateBuildingMaterials(mats: BuildingMaterials) {
  const day = RENDER.lookPreset === 'daylight';
  if (mats.facade.defines?.SUMMER_DAY !== day) {
    mats.facade.defines = { SUMMER_DAY: day };
    mats.facade.needsUpdate = true;
  }
  const u = mats.facadeUniforms;
  const pal = BIOME_PALETTES[RENDER.cityBiome];
  u.uWindow.value = RENDER.windowBrightness;
  u.uFacade.value = RENDER.facadeBrightness;
  u.uShade.value = RENDER.facadeShade;
  u.uInteriorDepth.value = RENDER.interiorDepth;
  u.uRelief.value = RENDER.facadeRelief;
  u.uSpecular.value = RENDER.facadeSpecular;
  u.uNeonBright.value = RENDER.neonBrightness;
  u.uNightGlow.value = RENDER.nightGlow;
  u.uCladdingShift.value.set(pal.claddingShift);
  u.uGlassShift.value.set(pal.glassShift);
  sunDirFromConfig(u.uSunDir.value);
  u.uSunColor.value.set(RENDER.sunColor);
  u.uSkyTint.value.set(RENDER.skyMid);
  u.uSkyTop.value.set(RENDER.skyTop);
  u.uSkyHorizon.value.set(RENDER.skyHorizon);
  mats.dark.color.setHex(pal.metalColor);
  mats.pavement.color.set(pal.pavementBase).multiplyScalar(0.74 + 0.44 * (1 - Math.min(1, RENDER.nightGlow)));
  mats.pavement.roughness = 0.86 - 0.36 * Math.min(1, RENDER.roadWetness);
  mats.pool.visible = RENDER.lampPoolStrength > 0.001;
}
