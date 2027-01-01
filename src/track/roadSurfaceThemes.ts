// Procedural stub-safe road surface, kerb, and per-edge overlay textures + wet-reflection palettes
// for all 8 circuit surface themes (Track Identity Phase 1).
// Browser-only (uses DOM canvas textures & Three.js). Strictly uses fillRect/beginPath/moveTo/lineTo/stroke
// so headless tests using testTrack.test.ts's minimal 2D canvas stub pass cleanly.
import * as THREE from 'three';
import {
  CIRCUIT_VISUAL_THEMES,
  getCircuitVisualTheme,
  type MarkingThemeSpec,
  type WetSurfaceSpec,
} from './circuitVisualThemes';
import type { EdgeSurfaceOverlay, RoadSurfaceTheme } from './route';

export type { MarkingThemeSpec, WetSurfaceSpec };

function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Linear RG slopes and B roughness. Wrap both the brushed streaks and their derivatives. */
export function createRoadDetailTexture(seed: number, brush: number): THREE.DataTexture {
  const size = 256;
  const rnd = seeded(seed);
  const height = new Float32Array(size * size);
  const data = new Uint8Array(size * size * 4);
  // A second, coarser grain survives minification in the chase camera. Elongate
  // the concrete grain across the slab, blending through the tile boundaries.
  const cols = brush ? 16 : 64;
  const rows = 64;
  const coarse = Float32Array.from({ length: cols * rows }, rnd);
  for (let y = 0; y < size; y++) {
    const v = y * rows / size;
    const top = Math.floor(v) * cols;
    const bottom = (top + cols) % coarse.length;
    for (let x = 0; x < size; x++) {
      const u = x * cols / size;
      const left = Math.floor(u);
      const right = (left + 1) % cols;
      const a = THREE.MathUtils.lerp(coarse[top + left], coarse[top + right], u - left);
      const b = THREE.MathUtils.lerp(coarse[bottom + left], coarse[bottom + right], u - left);
      const cluster = THREE.MathUtils.lerp(a, b, v - Math.floor(v));
      height[y * size + x] = THREE.MathUtils.lerp(rnd(), cluster, 0.55 + 0.35 * brush);
    }
  }

  for (let y = 0; y < size; y++) {
    const row = y * size;
    const prev = ((y + size - 1) % size) * size;
    const next = ((y + 1) % size) * size;
    for (let x = 0; x < size; x++) {
      const i = row + x;
      const dx = height[row + (x + size - 1) % size] - height[row + (x + 1) % size];
      const dz = height[prev + x] - height[next + x];
      data[4 * i] = Math.round(128 + 127 * dx);
      data[4 * i + 1] = Math.round(128 + 127 * dz);
      data[4 * i + 2] = Math.round(255 * height[i]);
      data[4 * i + 3] = 255;
    }
  }

  const map = new THREE.DataTexture(data, size, size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

/** Per-circuit wet-road shader reflection palettes & puddle roughness floors (sourced from circuitVisualThemes.ts). */
export const WET_SURFACE_SPECS: Readonly<Record<RoadSurfaceTheme, WetSurfaceSpec>> = {
  cyber: CIRCUIT_VISUAL_THEMES.cyber.wet,
  touge: CIRCUIT_VISUAL_THEMES.touge.wet,
  harbour: CIRCUIT_VISUAL_THEMES.harbour.wet,
  dam: CIRCUIT_VISUAL_THEMES.dam.wet,
  metro: CIRCUIT_VISUAL_THEMES.metro.wet,
  wangan: CIRCUIT_VISUAL_THEMES.wangan.wet,
  heritage: CIRCUIT_VISUAL_THEMES.heritage.wet,
  industrial: CIRCUIT_VISUAL_THEMES.industrial.wet,
};

function makeRepeatTexture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Short broken repairs with a feathered edge and a narrow, darker sealant core. */
function drawTarRepairs(g: CanvasRenderingContext2D, rnd: () => number) {
  for (let i = 0; i < 6; i++) {
    let x = 70 + rnd() * 372, y = 12 + rnd() * 280;
    const drift = (rnd() - 0.5) * 10;
    g.beginPath();
    g.moveTo(x, y);
    for (let j = 0; j < 14; j++) {
      x = THREE.MathUtils.clamp(x + drift + (rnd() - 0.5) * 14, 5, 507);
      y += 5 + rnd() * 10;
      g.lineTo(x, y);
    }
    g.lineWidth = 5;
    g.strokeStyle = 'rgba(18,22,26,0.25)';
    g.stroke();
    g.lineWidth = 1.8;
    g.strokeStyle = 'rgba(14,17,19,0.64)';
    g.stroke();
  }
}

/** Generates a 512×512 tileable road surface texture tailored to one of the 8 circuit themes. */
export function createThemedRoadTexture(theme: RoadSurfaceTheme = 'cyber'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;

  const vt = getCircuitVisualTheme(theme);
  const rnd = seeded(vt.roadTexSeed);

  if (theme === 'harbour') {
    // Sunlit pale precast concrete-aggregate highway slabs + 6 m transverse panel seams & freight tyre paths
    g.fillStyle = vt.roadBaseHex;
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 16000; i++) {
      const v = 92 + Math.floor(rnd() * 30);
      g.fillStyle = `rgb(${v},${v},${v - 2})`;
      g.fillRect(rnd() * 512, rnd() * 512, 1 + Math.floor(rnd() * 2), 1 + Math.floor(rnd() * 3));
    }
    // Subtle brushed concrete transverse grooves & slab expansion joints (2 per 12 m tile)
    for (let y = 0; y < 512; y += 256) {
      g.fillStyle = 'rgba(38, 42, 48, 0.42)';
      g.fillRect(0, y, 512, 4);
      g.fillStyle = 'rgba(218, 222, 226, 0.22)';
      g.fillRect(0, y + 4, 512, 2);
    }
    g.fillStyle = 'rgba(42, 46, 52, 0.24)';
    g.fillRect(254, 0, 3, 512);
    // Warm salt-haze stays subtle and route-aligned via roadWear; avoid world-space edge stripes that cross lanes.
    return makeRepeatTexture(c);
  }

  if (theme === 'touge' || theme === 'dam') {
    const ridge = theme === 'touge';
    g.fillStyle = vt.roadBaseHex;
    g.fillRect(0, 0, 512, 512);
    // Feathered patches of darker binder or pale mineral bloom, wrapped at tile edges.
    for (let i = 0; i < 64; i++) {
      const x = rnd() * 512, y = rnd() * 512;
      const w = 8 + rnd() * 60, h = 8 + rnd() * 48;
      g.fillStyle = i % 3 ? 'rgba(20,26,31,0.021)' : 'rgba(220,216,187,0.030)';
      for (let border = 0; border <= 18; border += 3) {
        for (const dx of [-512, 0, 512]) for (const dy of [-512, 0, 512]) {
          g.fillRect(x + dx - border, y + dy - border, w + border * 2, h + border * 2);
        }
      }
    }
    // Exposed granite chips on the ridge, fine pinholes in cast concrete at the dam.
    for (let i = 0; i < 18000; i++) {
      const v = ridge ? 39 + Math.floor(rnd() * 56) : 92 + Math.floor(rnd() * 42);
      g.fillStyle = `rgb(${v},${v + 4},${v + 6})`;
      g.fillRect(rnd() * 512, rnd() * 512, ridge && rnd() < 0.4 ? 2 : 1, 1 + Math.floor(rnd() * 2));
    }
    if (ridge) drawTarRepairs(g, rnd);
    return makeRepeatTexture(c);
  }

  if (theme === 'metro' || theme === 'wangan') {
    // Keep only non-directional aggregate on world UVs. Repairs and polished
    // bands follow the route via the longer wear map, including on bends.
    const metro = theme === 'metro';
    g.fillStyle = vt.roadBaseHex;
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 18000; i++) {
      const v = metro ? 57 + Math.floor(rnd() * 54) : 54 + Math.floor(rnd() * 18);
      g.fillStyle = metro ? `rgb(${v + 5},${v + 2},${v})` : `rgb(${v},${v + 4},${v + 11})`;
      g.fillRect(rnd() * 512, rnd() * 512, 1, metro && rnd() < 0.4 ? 2 : 1);
    }
    return makeRepeatTexture(c);
  }

  if (theme === 'heritage' || theme === 'industrial') {
    const canal = theme === 'heritage';
    g.fillStyle = vt.roadBaseHex;
    g.fillRect(0, 0, 512, 512);
    // Soft clusters of sun-bleached binder or iron dust. Wrap the clusters
    // across both tile edges instead of painting bands across the traffic lanes.
    for (let i = 0; i < 52; i++) {
      const x = rnd() * 512, y = rnd() * 512;
      const w = 10 + rnd() * 68, h = 8 + rnd() * 44;
      g.fillStyle = canal ? 'rgba(222,191,144,0.026)' : 'rgba(168,72,26,0.062)';
      for (let j = 0; j < 190; j++) {
        const px = (x + (rnd() + rnd() - 1) * w + 512) % 512;
        const py = (y + (rnd() + rnd() - 1) * h + 512) % 512;
        g.fillRect(px, py, 2 + rnd() * 7, 2 + rnd() * 4);
      }
    }
    for (let i = 0; i < 19500; i++) {
      const v = canal ? 72 + Math.floor(rnd() * 53) : 40 + Math.floor(rnd() * 52);
      g.fillStyle = canal ? `rgb(${v + 12},${v + 3},${v - 9})`
        : rnd() < 0.19 ? `rgb(${v + 46},${v + 8},${v - 14})` : `rgb(${v},${v},${v + 2})`;
      g.fillRect(rnd() * 512, rnd() * 512, 1 + Math.floor(rnd() * 2), 1 + Math.floor(rnd() * 2));
    }
    return makeRepeatTexture(c);
  }

  // 'cyber': default sunlit neutral charcoal-slate metropolitan asphalt (matches original baseline)
  g.fillStyle = vt.roadBaseHex;
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 18000; i++) {
    const v = 66 + Math.floor(rnd() * 24);
    g.fillStyle = `rgb(${v},${v},${v + 4})`;
    g.fillRect(rnd() * 512, rnd() * 512, 1, 1 + Math.floor(rnd() * 4));
  }
  for (let i = 0; i < 24; i++) {
    const x = rnd() * 512, y = rnd() * 512;
    const w = 24 + rnd() * 140, h = 16 + rnd() * 90;
    for (let border = 8; border >= 0; border -= 2) {
      g.fillStyle = i % 3 ? 'rgba(18,18,18,0.018)' : 'rgba(155,150,140,0.02)';
      for (const dx of [-512, 0, 512]) for (const dy of [-512, 0, 512]) {
        g.fillRect(x + dx - border, y + dy - border, w + border * 2, h + border * 2);
      }
    }
  }
  // Contained fine hairline cracks so world-space tile borders never show hard cut seams.
  g.strokeStyle = 'rgba(22, 24, 30, 0.22)';
  g.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    let cx = 56 + rnd() * 400;
    let cy = 24 + rnd() * 200;
    const len = 140 + rnd() * 140;
    g.beginPath();
    g.moveTo(cx, cy);
    for (let s = 1; s <= 7; s++) {
      cy += len / 7;
      cx = THREE.MathUtils.clamp(cx + (rnd() - 0.5) * 18, 16, 496);
      g.lineTo(cx, Math.min(496, cy));
    }
    g.stroke();
  }
  return makeRepeatTexture(c);
}

/** Generates a 128×256 tileable kerb & gutter apron texture tailored to one of the 8 circuit themes. */
export function createThemedKerbTexture(theme: RoadSurfaceTheme = 'cyber'): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const rnd = seeded(4042 + theme.length * 131 + theme.charCodeAt(0) * 17);

  if (theme === 'touge') {
    // Red-and-white Japanese mountain touge rumble kerb + dark mossy concrete drainage gutter
    g.fillStyle = '#8b929a';
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 64) {
      g.fillStyle = (y / 64) % 2 === 0 ? '#d83838' : '#eff3f8';
      g.fillRect(10, y + 2, 76, 60);
      g.fillStyle = '#4e555e';
      g.fillRect(0, y, w, 3);
    }
    // Moss-tinted gutter lip toward asphalt
    g.fillStyle = '#5f6860';
    g.fillRect(88, 0, 40, h);
    g.fillStyle = '#3c453e';
    g.fillRect(86, 0, 4, h);
    for (let i = 0; i < 600; i++) {
      g.fillStyle = i % 3 ? 'rgba(39,55,32,0.34)' : 'rgba(148,147,78,0.32)';
      g.fillRect(90 + rnd() * 36, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 8);
    }
    return makeRepeatTexture(c);
  }

  if (theme === 'harbour') {
    // Yellow-and-black industrial port freight curb apron + steel scupper drain slots
    g.fillStyle = '#a4acb6';
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 64) {
      g.fillStyle = (y / 64) % 2 === 0 ? '#e4a622' : '#262b34';
      g.fillRect(6, y + 2, 68, 60);
    }
    g.fillStyle = '#7e8692';
    g.fillRect(76, 0, 52, h);
    // Steel scupper grates every 4 m
    for (const gy of [24, 152]) {
      g.fillStyle = '#2d343e';
      g.fillRect(84, gy, 34, 42);
      g.fillStyle = '#8e98a6';
      for (let sy = gy + 4; sy < gy + 40; sy += 7) g.fillRect(86, sy, 30, 3);
    }
    return makeRepeatTexture(c);
  }

  if (theme === 'dam') {
    // Heavy bevelled hydro-concrete drainage trough with recessed run-off channel & rust-water streaks
    g.fillStyle = '#9aa2ac';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#68717c';
    g.fillRect(58, 0, 34, h);
    g.fillStyle = '#4c545e';
    g.fillRect(68, 0, 14, h);
    for (let i = 0; i < 1200; i++) {
      const v = 110 + Math.floor(rnd() * 52);
      g.fillStyle = `rgba(${v},${v + 2},${v + 4},0.30)`;
      g.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
    for (let y = 0; y < h; y += 64) {
      g.fillStyle = '#484f58';
      g.fillRect(0, y, w, 4);
      g.fillStyle = 'rgba(128, 78, 44, 0.24)';
      g.fillRect(14, y + 6, 44, 12);
    }
    return makeRepeatTexture(c);
  }

  if (theme === 'metro') {
    // Crisp Street-GP red/white apex kerb + warm golden inner transit pinstripe + steel vent grates
    g.fillStyle = '#bcc4d0';
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 64) {
      g.fillStyle = (y / 64) % 2 === 0 ? '#dc343c' : '#f4f7fb';
      g.fillRect(8, y + 2, 74, 60);
      g.fillStyle = '#5a6270';
      g.fillRect(0, y, w, 3);
    }
    g.fillStyle = '#eab308';
    g.fillRect(84, 0, 12, h);
    g.fillStyle = '#38404c';
    g.fillRect(98, 0, 30, h);
    for (let y = 8; y < h; y += 16) {
      g.fillStyle = '#7e8896';
      g.fillRect(102, y, 22, 6);
    }
    return makeRepeatTexture(c);
  }

  if (theme === 'wangan') {
    // Wide smooth Shuto expressway concrete apron with bright reflective lip & clean 4 m joints
    g.fillStyle = '#c4ccd6';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#dde4ee';
    g.fillRect(16, 0, 84, h);
    g.fillStyle = '#6f7886';
    g.fillRect(0, 0, 8, h);
    g.fillRect(w - 8, 0, 8, h);
    for (let i = 0; i < 900; i++) {
      const v = 172 + Math.floor(rnd() * 38);
      g.fillStyle = `rgba(${v},${v + 2},${v + 5},0.24)`;
      g.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
    for (const y of [0, 128]) {
      g.fillStyle = '#5e6674';
      g.fillRect(0, y, w, 3);
    }
    return makeRepeatTexture(c);
  }

  if (theme === 'heritage') {
    // Dressed warm-granite ishidatami cobblestone gutter blocks + dark cast-iron storm drains
    g.fillStyle = '#a9a08f';
    g.fillRect(0, 0, w, h);
    const stones = ['#c6beb0', '#b7ae9e', '#d0c8ba', '#ada494', '#bfb6a6'];
    for (let row = 0; row < 8; row++) {
      const y = row * 32;
      const shift = (row % 2) * 28;
      for (let x = -28; x < w + 28; x += 56) {
        g.fillStyle = stones[(row * 3 + Math.abs(Math.floor(x / 28))) % stones.length];
        g.fillRect(x + shift + 2, y + 2, 52, 28);
      }
      g.fillStyle = '#6d665a';
      g.fillRect(0, y, w, 2);
    }
    // Cast-iron storm drain inset
    g.fillStyle = '#2d3034';
    g.fillRect(72, 112, 46, 32);
    g.fillStyle = '#5a5f66';
    for (let sx = 76; sx < 114; sx += 7) g.fillRect(sx, 116, 3, 24);
    return makeRepeatTexture(c);
  }

  if (theme === 'industrial') {
    // Slag-dark concrete + steel diamond-ribbed checker-plate gutter strip + rust seam stains
    g.fillStyle = '#474c54';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#5b626c';
    g.fillRect(46, 0, 74, h);
    // Checker-plate tread hatches
    g.fillStyle = '#8b94a0';
    for (let y = 6; y < h; y += 16) {
      for (let x = 52; x < 116; x += 18) {
        g.fillRect(x, y, 8, 3);
        g.fillRect(x + 8, y + 6, 3, 8);
      }
    }
    // Oxidized rust & safety-orange outer toe stripe
    g.fillStyle = '#7e4832';
    g.fillRect(0, 0, 28, h);
    g.fillStyle = '#d87a24';
    g.fillRect(28, 0, 14, h);
    for (let y = 0; y < h; y += 64) {
      g.fillStyle = '#242830';
      g.fillRect(0, y, w, 4);
    }
    return makeRepeatTexture(c);
  }

  // 'cyber': default bright dry urban concrete kerb
  g.fillStyle = '#d0d6e0';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#dfe5ee';
  g.fillRect(28, 0, 72, h);
  g.fillStyle = '#7e8796';
  g.fillRect(0, 0, 6, h);
  g.fillRect(w - 6, 0, 6, h);
  for (let i = 0; i < 1400; i++) {
    const v = 178 + Math.floor(rnd() * 46);
    g.fillStyle = `rgba(${v},${v + 2},${v + 5},0.32)`;
    g.fillRect(rnd() * w, rnd() * h, 2, 2);
  }
  for (let y = 0; y < h; y += 64) {
    g.fillStyle = '#6e7788';
    g.fillRect(0, y, w, 3);
    g.fillStyle = 'rgba(246, 250, 255, 0.6)';
    g.fillRect(0, y + 3, w, 2);
  }
  return makeRepeatTexture(c);
}

// A 4 m repeat with half-metre setts. Draw both halves of each staggered
// edge block with the same colour and bevel so adjacent tiles meet cleanly.
function drawCanalPavers(g: CanvasRenderingContext2D, rnd: () => number) {
  g.fillStyle = '#655e53';
  g.fillRect(0, 0, 256, 256);
  const tones = ['#a49b8c', '#968d7e', '#aba08e', '#938878', '#a9a091', '#9c9385'];
  for (let row = 0; row < 16; row++) {
    const y = row * 16;
    for (let col = 0; col < 8; col++) {
      const x = col * 32 + (row % 2) * 16;
      const stone = tones[Math.floor(rnd() * tones.length)];
      const chip = 1 + Math.floor(rnd() * 3);
      for (let left = x; left >= -16; left -= 256) {
        g.fillStyle = stone;
        g.fillRect(left + 1, y + 1, 31, 15);
        g.fillStyle = 'rgba(247,226,195,0.46)';
        g.fillRect(left + 2, y + 1, 28, 1);
        g.fillRect(left + 1, y + 2, 1, 12);
        g.fillStyle = 'rgba(42,37,32,0.32)';
        g.fillRect(left + 1, y + 15, 31, 1);
        g.fillRect(left + 31, y + 2, 1, 13);
        g.fillRect(left + 1, y + 1, chip, 1);
      }
    }
  }
  for (let i = 0; i < 3800; i++) {
    g.fillStyle = i % 2 ? 'rgba(255,239,215,0.24)' : 'rgba(54,48,40,0.22)';
    g.fillRect(rnd() * 256, rnd() * 256, 1, 1);
  }
}

/** Generates a 256×256 procedural texture for a per-edge visual road surface overlay. */
export function createOverlayTexture(kind: EdgeSurfaceOverlay, theme?: RoadSurfaceTheme): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const rnd = seeded(7717 + kind.length * 97 + kind.charCodeAt(0) * 31);

  if (kind === 'cobble') {
    drawCanalPavers(g, rnd);
  } else if (kind === 'tramRails') {
    // Dressed granite tramway bed inlaid with twin bright steel streetcar rails & dark flangeways
    g.fillStyle = '#756f65';
    g.fillRect(0, 0, size, size);
    const tones = ['#948d81', '#888175', '#9e978b', '#7f786c'];
    for (let r = 0; r < 8; r++) {
      const shift = (r % 2) * 24;
      for (let x = -48; x < size + 48; x += 48) {
        g.fillStyle = tones[(r * 3 + Math.abs(Math.floor((x + 48) / 48))) % tones.length];
        g.fillRect(x + shift + 2, r * 32 + 2, 44, 28);
      }
    }
    // Outer granite curbing strips
    g.fillStyle = '#5c574f';
    g.fillRect(0, 0, 10, size);
    g.fillRect(size - 10, 0, 10, size);
    // Twin steel tram rails (x = 58 & x = 186) with recessed flange grooves
    for (const rx of [56, 184]) {
      g.fillStyle = '#252930';
      g.fillRect(rx - 4, 0, 20, size);
      g.fillStyle = '#d4dde8';
      g.fillRect(rx + 2, 0, 9, size);
      g.fillStyle = '#f2f7fc';
      g.fillRect(rx + 4, 0, 3, size);
    }
  } else if (kind === 'concreteDeck') {
    // Weathered hydro-dam brushed concrete deck panels with drainage grooves & construction seams
    g.fillStyle = '#8b929c';
    g.fillRect(0, 0, size, size);
    for (let i = 0; i < 2000; i++) {
      const v = 114 + Math.floor(rnd() * 44);
      g.fillStyle = `rgba(${v},${v + 2},${v + 5},0.28)`;
      g.fillRect(rnd() * size, rnd() * size, 2, 2);
    }
    for (let y = 0; y < size; y += 128) {
      g.fillStyle = '#4c535e';
      g.fillRect(0, y, size, 4);
      g.fillStyle = 'rgba(220, 228, 238, 0.32)';
      g.fillRect(0, y + 4, size, 2);
    }
    for (let x = 0; x < size; x += 64) {
      g.fillStyle = 'rgba(68, 74, 84, 0.28)';
      g.fillRect(x, 0, 2, size);
    }
  } else if (kind === 'steelGrate') {
    // Dark industrial steel deck with bright cross-ribbed expansion grate bays & bolted flange strips
    g.fillStyle = '#313740';
    g.fillRect(0, 0, size, size);
    g.fillStyle = '#606a78';
    for (let y = 0; y < size; y += 16) g.fillRect(0, y, size, 4);
    for (let x = 0; x < size; x += 24) g.fillRect(x, 0, 4, size);
    g.fillStyle = '#8d98a6';
    for (let y = 0; y < size; y += 128) g.fillRect(0, y, size, 7);
    g.fillStyle = '#7e4a34';
    g.fillRect(0, 0, 12, size);
    g.fillRect(size - 12, 0, 12, size);
  } else if (kind === 'freightRails') {
    // Weathered timber/concrete freight crossing apron inlaid with twin heavy rust-edged steel rails
    g.fillStyle = '#484542';
    g.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 24) {
      g.fillStyle = (y / 24) % 2 === 0 ? '#544e48' : '#3d3936';
      g.fillRect(0, y, size, 20);
    }
    if (theme === 'industrial') {
      // Steel service panels flanking the rail heads. Rust leaches from the bolts.
      for (const x of [24, 92, 158, 224]) {
        for (let y = 0; y < size; y += 64) {
          g.fillStyle = '#25262a';
          g.fillRect(x - 13, y, 26, 64);
          g.fillStyle = '#575858';
          g.fillRect(x - 12, y + 1, 24, 61);
          for (const bolt of [x - 7, x + 7]) {
            g.fillStyle = 'rgba(150,66,27,0.36)';
            for (let i = 0; i < 8; i++) g.fillRect(bolt + rnd() * 8 - 4, y + 4, 2, 6 + rnd() * 25);
            g.fillStyle = '#252324';
            g.fillRect(bolt - 2, y + 4, 5, 5);
            g.fillStyle = '#b0a99c';
            g.fillRect(bolt - 1, y + 5, 3, 3);
          }
        }
      }
    }
    for (const rx of [52, 184]) {
      g.fillStyle = '#202226';
      g.fillRect(rx - 6, 0, 26, size);
      g.fillStyle = '#7d442c';
      g.fillRect(rx - 2, 0, 18, size);
      g.fillStyle = '#c8d2de';
      g.fillRect(rx + 3, 0, 8, size);
    }
  } else {
    // 'expansionJoints': dark steel toothed bridge expansion-joint plate with bolted flange strips
    g.fillStyle = '#38404a';
    g.fillRect(0, 0, size, size);
    g.fillStyle = '#788494';
    g.fillRect(0, 22, size, 34);
    g.fillRect(0, size - 56, size, 34);
    g.fillStyle = '#1c2026';
    g.fillRect(0, 114, size, 28);
    // Interlocking steel finger teeth across the joint gap
    g.fillStyle = '#9aa6b6';
    for (let x = 4; x < size; x += 20) {
      g.fillRect(x, 96, 9, 44);
      g.fillRect(x + 10, 116, 9, 44);
    }
  }

  return makeRepeatTexture(c);
}

/** Material roughness/metalness defaults for each per-edge visual road surface overlay. */
export const OVERLAY_MATERIAL_PROPS: Readonly<Record<EdgeSurfaceOverlay, { roughness: number; metalness: number }>> = {
  cobble: { roughness: 0.88, metalness: 0.04 },
  tramRails: { roughness: 0.56, metalness: 0.34 },
  concreteDeck: { roughness: 0.86, metalness: 0.04 },
  steelGrate: { roughness: 0.44, metalness: 0.56 },
  freightRails: { roughness: 0.62, metalness: 0.32 },
  expansionJoints: { roughness: 0.42, metalness: 0.58 },
};

/** Per-circuit road paint language, dash cadence, jump-chevron colour, and cat's-eye stud palette (sourced from circuitVisualThemes.ts). */
export const MARKING_THEME_SPECS: Readonly<Record<RoadSurfaceTheme, MarkingThemeSpec>> = {
  cyber: CIRCUIT_VISUAL_THEMES.cyber.marking,
  touge: CIRCUIT_VISUAL_THEMES.touge.marking,
  harbour: CIRCUIT_VISUAL_THEMES.harbour.marking,
  dam: CIRCUIT_VISUAL_THEMES.dam.marking,
  metro: CIRCUIT_VISUAL_THEMES.metro.marking,
  wangan: CIRCUIT_VISUAL_THEMES.wangan.marking,
  heritage: CIRCUIT_VISUAL_THEMES.heritage.marking,
  industrial: CIRCUIT_VISUAL_THEMES.industrial.marking,
};
