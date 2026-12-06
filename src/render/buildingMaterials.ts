// High-detail procedural Daytime Neo-Tokyo building materials, 2K facade + 1K relief/mask atlases,
// and custom 3D interior-mapping parallax + normal-relief + Fresnel specular shader.
// Track-agnostic & decoupled from city.ts so future 3D elevated city tracks reuse this kit directly.
// Browser-only (canvas textures, Three.js materials).
import * as THREE from 'three';
import { RENDER } from './renderConfig';

export type BuildingStyle = 0 | 1 | 2 | 3;

/** UV quadrant origin (u0, v0) inside the 2×2 facade atlas for each Neo-Tokyo architectural style. */
export const BUILDING_STYLE_QUADS: readonly (readonly [number, number])[] = [
  [0.0, 0.0], // 0: Deep technical curtain-glass + brushed titanium ribs
  [0.5, 0.0], // 1: Layered Neo-Tokyo concrete + angled brise-soleil louvres
  [0.0, 0.5], // 2: Dark graphite titanium monolith + razor-thin HDR data seams
  [0.5, 0.5], // 3: High-tech ribbed corporate megablock + recessed visor bands
] as const;

export const WIN_CELLS = 16; // each quadrant holds WIN_CELLS × WIN_CELLS window bays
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

// ---- Dual-canvas pixel-registered painter (2K albedo + 1K height/glass/meta detail) -------------

interface DualPainter {
  ga: CanvasRenderingContext2D; // 2048×2048 albedo (2× detail coords)
  gd: CanvasRenderingContext2D; // 1024×1024 detail (R=height, G=glassMask, B=metal/emissive or roomLit)
  ox: number; // detail-space tile origin X (0 or 512)
  oy: number; // detail-space tile origin Y (0 or 512)
}

function detRgb(height: number, glass: number, meta: number) {
  const r = Math.max(0, Math.min(255, Math.round(height * 255)));
  const g = Math.max(0, Math.min(255, Math.round(glass * 255)));
  const b = Math.max(0, Math.min(255, Math.round(meta * 255)));
  return `rgb(${r},${g},${b})`;
}

/** Paints aligned rectangles into both the 2K albedo atlas and 1K linear detail atlas. */
function rect(p: DualPainter, x: number, y: number, w: number, h: number, col: string, height: number, glass: number, meta: number) {
  p.ga.fillStyle = col;
  p.ga.fillRect((p.ox + x) * 2, (p.oy + y) * 2, w * 2, h * 2);
  p.gd.fillStyle = detRgb(height, glass, meta);
  p.gd.fillRect(p.ox + x, p.oy + y, w, h);
}

/** Paints crisp extra micro-detail directly onto the 2K albedo (e.g. subtle reflections, mullions). */
function hiRect(p: DualPainter, x: number, y: number, w: number, h: number, col: string) {
  p.ga.fillStyle = col;
  p.ga.fillRect((p.ox + x) * 2, (p.oy + y) * 2, w * 2, h * 2);
}

/** Style 0: Deep technical curtain-glass skyscraper with brushed titanium ribs & mechanical floors. */
function paintTechGlass(p: DualPainter, tile: number, rnd: () => number) {
  const px = tile / WIN_CELLS; // 32 detail px (64 albedo px)
  // Brushed titanium base frame
  rect(p, 0, 0, tile, tile, '#7e8999', 0.72, 0, 0.56);

  const glassCols = ['#1b4d82', '#235e9c', '#2c6fb0', '#163f6b', '#367fc0', '#20568e'];
  for (let row = 0; row < WIN_CELLS; row++) {
    const y = row * px;
    const isMechFloor = row === 5 || row === 12;

    if (isMechFloor) {
      // Recessed technical louver plant floor (breaks vertical monotony on tall skyscrapers)
      rect(p, 0, y, tile, px, '#353d49', 0.35, 0, 0.42);
      rect(p, 0, y, tile, 3, '#a4b0c2', 0.94, 0, 0.6);
      rect(p, 0, y + px - 2, tile, 2, '#222832', 0.28, 0, 0.32);
      for (let ly = 5; ly < px - 3; ly += 4) {
        rect(p, 0, y + ly, tile, 2, '#5a6576', 0.62, 0, 0.5);
        rect(p, 0, y + ly + 2, tile, 2, '#222834', 0.22, 0, 0.25);
      }
      // Subtle cool cyan technical indicator strip tucked along top of mechanical floor
      if (row === 5) {
        rect(p, 0, y + 3, tile, 1.5, '#2ae8ff', 0.78, 0, 0.96);
      }
      continue;
    }

    // Proud horizontal titanium spandrel beam + shadow lip
    rect(p, 0, y, tile, 4, '#9aa6b8', 0.88, 0, 0.58);
    rect(p, 0, y + 4, tile, 1.5, '#3b4452', 0.32, 0, 0.35);
    const floorLight = 0.25 + rnd() * 0.55;

    for (let col = 0; col < WIN_CELLS; col++) {
      const x = col * px;
      // Vertical titanium rib (every 4th bay gets a heavier structural exoskeleton pier)
      const heavyRib = col % 4 === 0;
      const ribW = heavyRib ? 5 : 2.5;
      rect(p, x, y, ribW, px, heavyRib ? '#b6c2d2' : '#8591a3', heavyRib ? 0.96 : 0.8, 0, 0.62);
      if (heavyRib) {
        hiRect(p, x + 0.5, y, 1, px, '#d6e0ec');
        hiRect(p, x + ribW - 1, y, 1, px, '#4a5464');
      }

      // Recessed dark window bezel
      const gx = x + ribW + 0.5;
      const gw = px - ribW - 1.5;
      rect(p, gx, y + 5.5, gw, px - 6.5, '#202a38', 0.25, 0, 0.3);

      // Deep reflective glass bay (B = room lighting variation for 3D interior mapping)
      const c = new THREE.Color(glassCols[Math.floor(rnd() * glassCols.length)]);
      if (rnd() < floorLight) c.lerp(new THREE.Color('#6dbef2'), 0.22 + rnd() * 0.28);
      else if (rnd() < 0.3) c.multiplyScalar(0.75);
      const roomLit = 0.22 + rnd() * 0.72;
      rect(p, gx + 1, y + 6.5, gw - 2, px - 8.5, `#${c.getHexString()}`, 0.06, 1.0, roomLit);

      // Fine crisp intermediate mullion bar (high-res only so glass still reads continuous)
      hiRect(p, gx + gw * 0.5 - 0.4, y + 6.5, 0.8, px - 8.5, 'rgba(130, 152, 178, 0.55)');
      hiRect(p, gx + 1, y + 6.5, gw - 2, 2.2, 'rgba(195, 236, 255, 0.35)');
      hiRect(p, gx + 1, y + px - 4, gw - 2, 2, 'rgba(12, 24, 42, 0.42)');
    }
  }
}

/** Style 1: Layered Neo-Tokyo architectural concrete + heavy angled brise-soleil sun-louvre bays. */
function paintConcreteLouvre(p: DualPainter, tile: number, rnd: () => number) {
  const px = tile / WIN_CELLS;
  // Clean sunlit cast architectural concrete (crisp bright contrast against deep louvred glass)
  rect(p, 0, 0, tile, tile, '#d3dce8', 0.68, 0, 0.14);

  const glassCols = ['#143c64', '#1d4d7c', '#103152', '#265c8e'];
  for (let row = 0; row < WIN_CELLS; row++) {
    const y = row * px;
    // Concrete floor slab with crisp expansion seam & sunlit top bevel
    rect(p, 0, y, tile, 1.5, '#8692a2', 0.38, 0, 0.12);
    rect(p, 0, y + 1.5, tile, 2, '#edf3fa', 0.84, 0, 0.14);
    rect(p, 0, y + 3.5, tile, 5.5, '#d6dfeb', 0.72, 0, 0.14);
    // Deep shadow recess beneath slab brow
    rect(p, 0, y + 9, tile, 2, '#5a6372', 0.34, 0, 0.22);

    // Recessed horizontal window ribbon channel
    rect(p, 0, y + 11, tile, px - 12, '#222b38', 0.18, 0, 0.28);

    for (let col = 0; col < WIN_CELLS; col++) {
      const x = col * px;
      // Subtle cast-concrete vertical panel seam + form-tie dots on the spandrel
      hiRect(p, x, y + 1.5, 0.8, 7.5, 'rgba(82, 92, 108, 0.45)');
      hiRect(p, x + 5, y + 5, 1.2, 1.2, 'rgba(72, 82, 98, 0.42)');
      hiRect(p, x + px - 6, y + 5, 1.2, 1.2, 'rgba(72, 82, 98, 0.42)');

      // Recessed glass pane
      const c = new THREE.Color(glassCols[Math.floor(rnd() * glassCols.length)]);
      if (rnd() < 0.35) c.lerp(new THREE.Color('#70bdf0'), 0.24);
      const roomLit = 0.2 + rnd() * 0.7;
      rect(p, x + 2, y + 12, px - 4, px - 14, `#${c.getHexString()}`, 0.05, 1.0, roomLit);

      // Vertical brushed-steel window divider + structural concrete pilaster every 3rd bay
      if (col % 3 === 0) {
        rect(p, x, y + 9, 4.5, px - 9, '#b6c0ce', 0.88, 0, 0.18);
        hiRect(p, x + 0.5, y + 9, 1, px - 9, '#dce3ee');
      } else {
        rect(p, x, y + 11, 2, px - 12, '#4a5566', 0.56, 0, 0.45);
      }

      // Signature Option-2 angled metallic brise-soleil sun-louvre blade shading upper half of window!
      if ((col + row) % 2 === 0 || row % 3 === 1) {
        const lx = x + (col % 3 === 0 ? 4.5 : 2);
        const lw = px - (col % 3 === 0 ? 4.5 : 2);
        rect(p, lx, y + 12.5, lw, 2.2, '#9ca8ba', 0.96, 0, 0.58); // sunlit angled blade top
        rect(p, lx, y + 14.7, lw, 1.4, '#363f4e', 0.42, 0, 0.35); // blade underside shadow
        rect(p, lx, y + 17.5, lw, 2.0, '#929eb0', 0.92, 0, 0.56); // second louvre blade
        rect(p, lx, y + 19.5, lw, 1.2, '#303846', 0.38, 0, 0.32);
      }
    }
  }
}

/** Style 2: Dark graphite/titanium cyber-monolith with beveled armour seams & razor-thin HDR data veins. */
function paintGraphiteMonolith(p: DualPainter, tile: number, rnd: () => number) {
  const px = tile / WIN_CELLS;
  // Style 2: Deep architectural gunmetal/titanium composite plating (readable bevels even in shade)
  rect(p, 0, 0, tile, tile, '#4e5868', 0.72, 0, 0.52);

  const glassCols = ['#1b5b96', '#2672b4', '#16497a', '#3184c8'];
  const accents = ['#00ebff', '#ff36c6', '#ffa024'];
  for (let row = 0; row < WIN_CELLS; row++) {
    const y = row * px;
    // Heavy machined horizontal titanium seam + bright bevel catch-light
    rect(p, 0, y, tile, 1.5, '#252c38', 0.22, 0, 0.3);
    rect(p, 0, y + 1.5, tile, 2.5, '#727e92', 0.90, 0, 0.62);
    rect(p, 0, y + 4, tile, 1.2, '#333b48', 0.35, 0, 0.36);

    const hasHorizVein = row === 3 || row === 11;
    if (hasHorizVein) {
      const acc = row === 3 ? accents[0] : accents[1];
      rect(p, 0, y + 4.5, tile, 1.4, acc, 0.82, 0, 0.96);
    }

    for (let col = 0; col < WIN_CELLS; col++) {
      const x = col * px;
      // Alternating subtle composite panel shade variation
      const panelTone = (row + col) % 2 === 0 ? '#556072' : '#485262';
      rect(p, x + 1, y + 5.5, px - 2, px - 6.5, panelTone, 0.74, 0, 0.52);
      // Machined vertical seam groove + micro bevel
      rect(p, x, y + 5, 1.2, px - 5, '#252c38', 0.22, 0, 0.3);
      hiRect(p, x + 1.2, y + 5.5, 1.0, px - 6.5, '#78859a');

      // Narrow recessed high-tech vertical window slit (70% of bays; rest are solid armoured vent panels)
      if ((col + row * 3) % 5 !== 0) {
        rect(p, x + 5.5, y + 7.5, px - 11, px - 10, '#181e28', 0.22, 0, 0.28);
        const c = new THREE.Color(glassCols[Math.floor(rnd() * glassCols.length)]);
        if (rnd() < 0.42) c.lerp(new THREE.Color('#7cd2ff'), 0.28);
        const roomLit = 0.28 + rnd() * 0.72;
        rect(p, x + 6.8, y + 8.5, px - 13.6, px - 12, `#${c.getHexString()}`, 0.05, 1.0, roomLit);
        hiRect(p, x + 6.8, y + 8.5, px - 13.6, 2, 'rgba(180, 238, 255, 0.42)');
      } else {
        // Recessed armoured intake louvre panel
        rect(p, x + 4.5, y + 8, px - 9, px - 11, '#2a303b', 0.36, 0, 0.44);
        for (let ly = 10; ly < px - 4; ly += 4) {
          rect(p, x + 5.5, y + ly, px - 11, 1.8, '#535d6e', 0.76, 0, 0.56);
        }
      }

      // Occasional razor-thin vertical HDR data channel tucked into a structural seam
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
  // Bright brushed-silver titanium base
  rect(p, 0, 0, tile, tile, '#adb8c7', 0.76, 0, 0.52);

  const glassCols = ['#20588c', '#2b6da8', '#1a4975', '#397fc0'];
  for (let row = 0; row < WIN_CELLS; row++) {
    const y = row * px;
    const isGallery = row % 4 === 0;

    // Horizontal recessed structural band
    rect(p, 0, y, tile, 5, isGallery ? '#737f92' : '#c2ccd9', isGallery ? 0.62 : 0.88, 0, 0.54);
    rect(p, 0, y + 5, tile, 1.6, '#394252', 0.32, 0, 0.34);

    for (let col = 0; col < WIN_CELLS; col++) {
      const x = col * px;
      // Wide panoramic recessed visor glass
      rect(p, x + 2, y + 6.6, px - 4, px - 7.6, '#1c2533', 0.22, 0, 0.28);
      const c = new THREE.Color(glassCols[Math.floor(rnd() * glassCols.length)]);
      if (rnd() < 0.45) c.lerp(new THREE.Color('#88d4ff'), 0.25);
      const roomLit = 0.24 + rnd() * 0.72;
      rect(p, x + 3, y + 7.6, px - 6, px - 9.6, `#${c.getHexString()}`, 0.05, 1.0, roomLit);
      hiRect(p, x + 3, y + 7.6, px - 6, 2.2, 'rgba(205, 240, 255, 0.42)');

      // Proud projecting vertical titanium exoskeleton fins between bays
      const majorFin = col % 2 === 0;
      const fw = majorFin ? 4.2 : 2.2;
      rect(p, x, y, fw, px, majorFin ? '#cfd8e5' : '#8e99ab', majorFin ? 0.98 : 0.82, 0, 0.6);
      hiRect(p, x + 0.4, y, 1, px, '#eef4fb');
      hiRect(p, x + fw - 0.9, y, 0.9, px, '#525d6e');

      // Horizontal dark louver bar across gallery floors
      if (isGallery) {
        rect(p, x + fw, y + px * 0.52, px - fw, 3.2, '#434d5e', 0.72, 0, 0.5);
      }
    }
  }
}

function createFacadeAtlases() {
  const detTile = 512;
  const ca = document.createElement('canvas');
  ca.width = ca.height = detTile * 4; // 2048×2048 albedo
  const ga = ca.getContext('2d')!;

  const cd = document.createElement('canvas');
  cd.width = cd.height = detTile * 2; // 1024×1024 linear detail (R=height, G=glass, B=meta)
  const gd = cd.getContext('2d')!;

  const rnd = seeded(7);

  // Canvas Y=0 is top; WebGL flipY=true maps bottom canvas half (y=512..1024) to UV v=0..0.5
  paintTechGlass({ ga, gd, ox: 0, oy: detTile }, detTile, rnd);           // (0.0, 0.0) Style 0
  paintConcreteLouvre({ ga, gd, ox: detTile, oy: detTile }, detTile, rnd); // (0.5, 0.0) Style 1
  paintGraphiteMonolith({ ga, gd, ox: 0, oy: 0 }, detTile, rnd);           // (0.0, 0.5) Style 2
  paintRibbedMegablock({ ga, gd, ox: detTile, oy: 0 }, detTile, rnd);      // (0.5, 0.5) Style 3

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

  // Subtle brushed directional streaks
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

  // Machined structural panel seam grid + rivet/bolt recesses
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

    // Sunlit bevel edge next to each seam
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
  // Subtle sunlit tile bevel
  g.fillStyle = 'rgba(225, 236, 248, 0.25)';
  g.fillRect(3, 3, 250, 3);
  g.fillRect(3, 130, 250, 3);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Creates a unit box geometry carrying a per-instance `aStyle` (vec2 atlas quadrant) attribute. */
export function createBuildingBoxGeometry(styles: BuildingStyle[]) {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const quadData = new Float32Array(Math.max(1, styles.length) * 2);
  for (let i = 0; i < styles.length; i++) {
    const q = BUILDING_STYLE_QUADS[styles[i]];
    quadData[i * 2] = q[0];
    quadData[i * 2 + 1] = q[1];
  }
  geo.setAttribute('aStyle', new THREE.InstancedBufferAttribute(quadData, 2));
  return geo;
}

export function createBuildingMaterials() {
  const { albedo, detail } = createFacadeAtlases();
  const metal = createStructuralMetalTextures();

  const facadeUniforms = {
    uDetailMap: { value: detail },
    uWindow: { value: RENDER.windowBrightness },
    uFacade: { value: RENDER.facadeBrightness },
    uShade: { value: RENDER.facadeShade },
    uInteriorDepth: { value: RENDER.interiorDepth },
    uRelief: { value: RENDER.facadeRelief },
    uSpecular: { value: RENDER.facadeSpecular },
    uNeonBright: { value: RENDER.neonBrightness },
    uSunDir: { value: sunDirFromConfig() },
    uSunColor: { value: new THREE.Color(RENDER.sunColor) },
    uShadowTint: { value: new THREE.Color('#647eb5') },
    uSkyTint: { value: new THREE.Color(RENDER.skyMid) },
    uSkyTop: { value: new THREE.Color(RENDER.skyTop) },
    uSkyHorizon: { value: new THREE.Color(RENDER.skyHorizon) },
    uCell: { value: new THREE.Vector2(WIN_CELL_M[0], WIN_CELL_M[1]) },
  };

  // High-detail Daytime Neo-Tokyo facade shader:
  // - Supports both BoxGeometry and ChamferedBuildingGeometry (45° bevels) via universal tangent sizing
  // - Seam-free 2×2 textureGrad sampling on 2K albedo + 1K height/glass/meta detail atlas
  // - 2-tap height normal perturbation (crisp sunlit bevels, louvres, mullions)
  // - Analytic 3D interior-mapping parallax rooms behind every glass window pane
  // - View-angle Fresnel sky reflections + GGX-style directional sun specular + thin HDR data seams
  const facade = new THREE.MeshBasicMaterial({ map: albedo });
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
        vInstHash = 0.37;
        vec4 cityWp = modelMatrix * vec4(position, 1.0);
        #ifdef USE_INSTANCING
        {
          vec3 cs = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          // Universal horizontal width metric for orthogonal box faces AND 45° chamfer bevels
          vec2 hDir = normalize(vec2(-normal.z, normal.x) + vec2(1e-5, 0.0));
          float faceW = length(hDir * cs.xz);
          vec2 face = vec2(faceW, cs.y);
          float h1 = fract(sin(float(gl_InstanceID) * 12.9898 + 78.233) * 43758.5453);
          float h2 = fract(h1 * 57.31 + 0.37);
          vInstHash = h1;
          vec2 offs = floor(vec2(h1, h2) * ${WIN_CELLS}.0) / ${WIN_CELLS}.0;
          vTileUv = vRoof < 0.5 ? uv * face / (uCell * ${WIN_CELLS}.0) + offs : uv * cs.xz * 0.12;
          vQuad = aStyle;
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
        uniform float uWindow;
        uniform float uFacade;
        uniform float uShade;
        uniform float uInteriorDepth;
        uniform float uRelief;
        uniform float uSpecular;
        uniform float uNeonBright;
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

        float ntHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        // Fast branchless analytic 3D interior room raycast inside one window cell
        vec3 sampleInteriorRoom(vec2 cellUv, vec2 cellId, vec3 rayW, vec3 T, vec3 wn, float roomLit, float depthScale) {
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

          float seed = ntHash(cellId + vInstHash * 17.3);
          float litRoom = smoothstep(0.32, 0.82, roomLit * 0.65 + seed * 0.45);
          vec3 lightTint = mix(vec3(0.76, 0.92, 1.0), vec3(1.0, 0.93, 0.82), step(0.62, fract(seed * 7.1)));

          vec3 roomCol;
          if (tHit == tZ) {
            // Back office wall + subtle monitor/window-strip gradient
            vec3 wallBase = mix(vec3(0.06, 0.11, 0.19), vec3(0.22, 0.31, 0.44), litRoom);
            float deskBand = smoothstep(0.22, 0.27, hitUV.y) * (1.0 - smoothstep(0.55, 0.62, hitUV.y));
            wallBase += lightTint * (deskBand * litRoom * 0.36);
            roomCol = wallBase * 0.74;
          } else if (tHit == tY) {
            if (rV > 0.0) {
              // Ceiling with crisp recessed LED light panel (reads clearly at speed!)
              float panelX = step(0.16, hitUV.x) * step(hitUV.x, 0.84);
              float panelZ = step(0.14, hitZ) * step(hitZ, 0.78);
              vec3 ceilBase = mix(vec3(0.09, 0.15, 0.24), vec3(0.32, 0.42, 0.56), litRoom);
              roomCol = ceilBase + lightTint * (panelX * panelZ * litRoom * 1.25);
            } else {
              // Dark modern office floor slab
              roomCol = mix(vec3(0.04, 0.07, 0.12), vec3(0.11, 0.16, 0.23), litRoom) * (1.0 - 0.38 * hitZ);
            }
          } else {
            // Side partition wall with realistic depth falloff
            vec3 sideBase = mix(vec3(0.06, 0.11, 0.19), vec3(0.19, 0.27, 0.39), litRoom);
            roomCol = sideBase * mix(0.86, 0.42, hitZ);
          }

          // Subtle upper window-blind drop in ~35% of rooms
          float hasBlind = step(0.65, fract(seed * 13.7));
          float blind = hasBlind * step(0.72, cellUv.y);
          roomCol = mix(roomCol, vec3(0.32, 0.42, 0.54), blind * 0.52);

          return roomCol * mix(1.0, 0.58, hitZ);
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
            // Detailed architectural concrete roof slab with expansion grid & gravel tone variation
            vec2 rf = fract(vTileUv);
            float seam = 1.0 - (step(0.03, rf.x) * step(0.03, rf.y));
            float grain = ntHash(floor(vTileUv * 8.0)) * 0.08;
            vec3 roofBase = vec3(0.48, 0.52, 0.58) + grain - seam * 0.12;
            diffuseColor.rgb *= roofBase;
          } else {
            vec2 atlasUv = vQuad + (0.004 + ntTileUv * 0.492);
            ntDdx = clamp(dFdx(vTileUv) * 0.492, vec2(-0.08), vec2(0.08));
            ntDdy = clamp(dFdy(vTileUv) * 0.492, vec2(-0.08), vec2(0.08));
            diffuseColor *= textureGrad(map, atlasUv, ntDdx, ntDdy);
            detailSample = textureGrad(uDetailMap, atlasUv, ntDdx, ntDdy);
          }
        #endif`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 cityTint = vec3(1.0);
        #ifdef USE_COLOR
          cityTint = vColor.rgb;
        #endif
        vec3 wn = normalize(vWorldNormal);
        float roof = max(vRoof, step(0.5, wn.y));
        vec3 sunD = normalize(uSunDir);
        vec3 viewVec = normalize(cameraPosition - vWorldPos);

        // Unpack linear detail channels: R=height, G=glassMask, B=metal/emissive(solid) or roomLit(glass)
        float glass = smoothstep(0.35, 0.65, detailSample.g) * (1.0 - roof);
        float emissiveSeam = (1.0 - glass) * (1.0 - roof) * smoothstep(0.80, 0.94, detailSample.b);
        float metalness = (1.0 - glass) * (1.0 - roof) * clamp(detailSample.b * 1.4, 0.0, 0.85);

        // 2-tap height finite-difference normal perturbation (razor-sharp bevels, louvres & mullions)
        vec3 T = roof < 0.5 ? normalize(cross(vec3(0.0, 1.0, 0.0), wn)) : vec3(1.0, 0.0, 0.0);
        vec3 pN = wn;
        if (roof < 0.5 && uRelief > 0.01) {
          const float du = 1.0 / 512.0;
          vec2 uvR = vQuad + (0.004 + fract(vTileUv + vec2(du, 0.0)) * 0.492);
          vec2 uvU = vQuad + (0.004 + fract(vTileUv + vec2(0.0, du)) * 0.492);
          float hC = detailSample.r;
          float hR = textureGrad(uDetailMap, uvR, ntDdx, ntDdy).r;
          float hU = textureGrad(uDetailMap, uvU, ntDdx, ntDdy).r;
          pN = normalize(wn + (T * (hC - hR) + vec3(0.0, 1.0, 0.0) * (hC - hU)) * (uRelief * 2.8));
        }

        // Directional sunlit vs cool-shadow lighting using perturbed micro-normal
        float ndl = dot(pN, sunD);
        float sunLit = smoothstep(-0.12, 0.36, ndl);
        vec3 shadeCol = mix(vec3(uShade), uShadowTint * (uShade * 1.52), 0.52);
        vec3 litCol = mix(vec3(1.0), uSunColor, 0.34) * 1.02;
        vec3 light = mix(shadeCol, litCol, sunLit);
        light = mix(light, litCol * 1.04, roof * 0.72);
        float ao = mix(0.74, 1.0, smoothstep(0.0, 9.0, vWorldPos.y));

        // Solid architectural cladding & brushed titanium response
        vec3 halfV = normalize(sunD + viewVec);
        float ndh = max(0.0, dot(pN, halfV));
        float metalSpec = pow(ndh, mix(18.0, 52.0, metalness)) * (0.14 + 0.52 * metalness) * sunLit * uSpecular;
        float claddingFres = pow(1.0 - max(0.0, dot(pN, viewVec)), 3.0) * metalness * 0.24 * uSpecular;
        vec3 claddingCol = diffuseColor.rgb * cityTint * uFacade * light * ao
          + uSunColor * metalSpec + uSkyTint * claddingFres;

        // Glass panes: rich cobalt daytime glass revealing 3D parallax interiors under Fresnel sky reflection
        vec3 glassCol = claddingCol;
        if (glass > 0.02) {
          vec2 cellScaled = vTileUv * ${WIN_CELLS}.0;
          vec2 cellUv = fract(cellScaled);
          vec2 cellId = floor(cellScaled);
          vec3 reflDir = reflect(-viewVec, pN);
          float reflUp = clamp(reflDir.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 skyRefl = mix(uSkyHorizon, mix(uSkyTint, uSkyTop, smoothstep(0.42, 0.90, reflUp)), smoothstep(0.08, 0.52, reflUp));
          float skyGrad = smoothstep(0.0, 75.0, vWorldPos.y);
          vec3 deepGlass = mix(diffuseColor.rgb * 0.78, skyRefl * 0.88, 0.24 + 0.26 * skyGrad) * uWindow;

          float ndv = max(0.0, dot(wn, viewVec));
          float fresnel = clamp(0.14 + 0.80 * pow(1.0 - ndv, 3.0), 0.14, 0.94);

          vec3 room = sampleInteriorRoom(cellUv, cellId, -viewVec, T, wn, detailSample.b, uInteriorDepth);
          float roomVis = clamp(uInteriorDepth, 0.0, 1.0) * (1.0 - fresnel * 0.72);
          vec3 combinedGlass = mix(deepGlass * light * ao, room * (0.92 + 0.32 * uWindow), roomVis);
          // Crisp Fresnel sky reflection dominates at grazing angles without washing out straight-on interiors
          combinedGlass = mix(combinedGlass, skyRefl * (0.95 * uWindow), fresnel * 0.44 * uSpecular);

          float glassSpec = pow(max(0.0, dot(pN, halfV)), 110.0) * sunLit * 1.15 * uSpecular;
          glassCol = combinedGlass + uSunColor * (glassSpec + sunLit * 0.06 * uSpecular);
        }

        vec3 finalRgb = mix(claddingCol, glassCol, glass);

        // Razor-thin HDR Neo-Tokyo architectural data seams (bloom cleanly without washing out facades)
        if (emissiveSeam > 0.01) {
          vec3 seamGlow = diffuseColor.rgb * (uNeonBright * 1.15);
          finalRgb = mix(finalRgb, seamGlow, emissiveSeam);
        }

        diffuseColor.rgb = finalRgb;`,
      );
  };

  // Light pools: additive, so fog has to darken them rather than blend them towards the fog colour.
  const pool = new THREE.MeshBasicMaterial({
    map: radialTexture(),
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

  return {
    facadeUniforms,
    facade,
    dark: new THREE.MeshStandardMaterial({
      color: 0xb6c4d8,
      map: metal.map,
      bumpMap: metal.bump,
      bumpScale: 0.045,
      metalness: 0.52,
      roughness: 0.36,
    }),
    glow: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    pool,
    pavement: new THREE.MeshStandardMaterial({ map: pavementTexture(), roughness: 0.86, metalness: 0.04 }),
  };
}

export type BuildingMaterials = ReturnType<typeof createBuildingMaterials>;

/** Pushes live sun, sky, glass, interior parallax, relief, specular and lamp-pool values from RENDER. */
export function updateBuildingMaterials(mats: BuildingMaterials) {
  const u = mats.facadeUniforms;
  u.uWindow.value = RENDER.windowBrightness;
  u.uFacade.value = RENDER.facadeBrightness;
  u.uShade.value = RENDER.facadeShade;
  u.uInteriorDepth.value = RENDER.interiorDepth;
  u.uRelief.value = RENDER.facadeRelief;
  u.uSpecular.value = RENDER.facadeSpecular;
  u.uNeonBright.value = RENDER.neonBrightness;
  sunDirFromConfig(u.uSunDir.value);
  u.uSunColor.value.set(RENDER.sunColor);
  u.uSkyTint.value.set(RENDER.skyMid);
  u.uSkyTop.value.set(RENDER.skyTop);
  u.uSkyHorizon.value.set(RENDER.skyHorizon);
  mats.pool.visible = RENDER.lampPoolStrength > 0.001;
}
