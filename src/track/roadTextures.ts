// Procedural canvas road, barrier, kerb, checker, and start-sign textures.

// Browser-only (uses DOM canvas textures and Three.js).

import * as THREE from 'three';
import type { BarrierTheme, RoadSurfaceTheme } from './route';
import { getCircuitVisualTheme } from './circuitVisualThemes';
import { createThemedKerbTexture, createThemedRoadTexture } from './roadSurfaceThemes';
import { createThemedStartSignTexture } from './startPortals';

/** Deterministic PRNG (mulberry32) so procedural road/concrete textures are identical every run. */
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

/** Procedural tileable road asphalt/concrete texture for the given circuit surface theme. */
export function createRoadTexture(theme: RoadSurfaceTheme = 'cyber') {
  return createThemedRoadTexture(theme);
}

// A 24 m × 48 m sheet at equal scale on both axes. Leave the borders clear
// so a repair never gets sliced in half or mirrored into the neighbouring lane.
function drawMetroRepairs(g: CanvasRenderingContext2D, rnd: () => number) {
  const cuts = [
    [133, 38, 58, 115], [173, 94, 126, 29], [314, 178, 42, 151],
    [222, 340, 64, 48], [278, 375, 104, 20], [150, 466, 34, 208],
    [138, 532, 101, 39], [326, 620, 58, 100], [195, 789, 80, 54],
    [268, 825, 26, 134], [352, 900, 51, 38],
  ];
  for (const [x, y, w, h] of cuts) {
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(x - 1, y - 1, w + 2, h + 2);
    g.fillStyle = rnd() < 0.5 ? '#ededed' : '#bdbdbd';
    g.fillRect(x, y, w, h);
    for (let i = 0; i < 50; i++) {
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.fillRect(x + rnd() * w, y + (rnd() < 0.5 ? -2 : h), 1 + rnd() * 4, 2);
    }
  }
  // Recessed inspection covers with slotted lids, about 75 cm square.
  for (const [x, y] of [[147, 78], [350, 664], [272, 870]]) {
    g.fillStyle = '#383838';
    g.fillRect(x, y, 16, 16);
    g.fillStyle = '#cecece';
    g.fillRect(x + 1, y + 1, 14, 14);
    g.fillStyle = '#595959';
    for (let j = 3; j < 14; j += 3) g.fillRect(x + 3, y + j, 10, 1.5);
  }
}

/** Route wear uses the existing indirect-light map. Its default span is 12 m × 48 m. */
export function createRoadWearTexture(theme: RoadSurfaceTheme = 'cyber', routeWear = false) {
  const c = document.createElement('canvas');
  const metro = theme === 'metro';
  const wangan = theme === 'wangan';
  const freight = theme === 'industrial';
  const wide = metro || freight;
  c.width = wide ? 512 : 256;
  c.height = theme === 'dam' || wide ? 1024 : 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, c.width, c.height);
  if (metro) drawMetroRepairs(g, seeded(getCircuitVisualTheme(theme).roadTexSeed));
  if (theme === 'heritage') {
    // Narrow, faded trench repairs parallel to the old tram line.
    for (const [x, y, length] of [[59, 18, 42], [178, 92, 71], [82, 195, 28]]) {
      g.fillStyle = '#a4a4a4';
      g.fillRect(x, y, 5, length);
      g.fillStyle = '#dedede';
      g.fillRect(x + 1, y + 1, 3, length - 2);
    }
  }
  if (freight) {
    // Heavy concrete repairs beneath pairs of closely spaced truck tyres.
    for (const [x, y, w, h] of [[92, 56, 103, 94], [287, 203, 124, 71], [133, 352, 78, 140],
      [322, 496, 66, 93], [103, 646, 108, 78], [295, 827, 121, 145]]) {
      g.fillStyle = '#777777';
      g.fillRect(x, y, w, h);
      g.fillStyle = '#cecece';
      g.fillRect(x + 2, y + 2, w - 4, h - 4);
      g.fillStyle = '#eeeeee';
      g.fillRect(x + 3, y + 3, w - 6, 2);
    }
  }
  // Only the freight finish retains faint background traffic; wangan aligns wheelPolish to lane widths in the shader.
  const lanePaths = [110, 146, 195, 231, 281, 317, 366, 402];
  const paths = !routeWear ? [30, 66, 158, 194] : freight ? lanePaths : [];
  for (const x of paths) {
    if (freight) {
      g.fillStyle = 'rgba(0,0,0,0.14)';
      g.fillRect(x - 7, 0, 6, c.height);
      g.fillRect(x + 1, 0, 6, c.height);
    }
    const radius = wangan ? 52 : freight ? 24 : 16;
    for (let step = 8; step > 0; step--) {
      const width = radius * step / 8;
      g.fillStyle = !routeWear ? 'rgba(0,0,0,0.042)' : wangan ? 'rgba(0,0,0,0.032)' : 'rgba(0,0,0,0.021)';
      g.fillRect(x - width / 2, 0, width, c.height);
    }
  }
  if (theme === 'dam') {
    // Four 12 m pours per route-aligned wear tile. Water collects along the
    // construction joints and runs away in narrow, irregular fans.
    const rnd = seeded(getCircuitVisualTheme(theme).roadTexSeed);
    for (let y = 128; y < c.height; y += 256) {
      for (let i = 0; i < 8; i++) {
        const x = 10 + rnd() * 236;
        for (let j = 0; j < 12; j++) {
          g.fillStyle = 'rgba(0,0,0,0.047)';
          g.fillRect(x + rnd() * 10 - 5, y, 1 + rnd() * 4, 6 + rnd() * 66);
        }
      }
      g.fillStyle = 'rgba(0,0,0,0.12)';
      g.fillRect(0, y - 3, c.width, 8);
      g.fillStyle = '#484848';
      g.fillRect(0, y, c.width, 2);
      g.fillStyle = '#e8e8e8';
      g.fillRect(0, y + 2, c.width, 1);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.channel = 1;
  if (wide) {
    t.repeat.x = 0.5;
    t.offset.x = 0.5;
  } else if (wangan) {
    t.repeat.x = 3;
  }
  t.anisotropy = 8;
  return t;
}

// Stripe UVs run across the paint and along the road in metres. Mipmaps
// soften the chips and beads at distance without breaking the dash silhouette.
export function createStripeFinish(theme: 'metro' | 'wangan') {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 256;
  const g = c.getContext('2d')!;
  const rnd = seeded(getCircuitVisualTheme(theme).roadTexSeed);
  const metro = theme === 'metro';
  g.fillStyle = metro ? '#dedcd6' : '#f6f8fc';
  g.fillRect(0, 0, 32, 256);
  if (metro) {
    g.fillStyle = '#faf8ef';
    g.fillRect(2, 0, 5, 256);
    g.fillRect(27, 0, 3, 256);
  }
  for (let i = 0; i < 540; i++) {
    g.fillStyle = metro ? 'rgba(64,59,54,0.48)' : '#ffffff';
    g.fillRect(rnd() * 32, rnd() * 256, metro ? 1 + rnd() * 4 : 2, metro ? 1 + rnd() * 3 : 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.y = 0.25;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * Daylight precast concrete Jersey-barrier texture (256×256, #c8ced8 light urban concrete per LOOK-SPEC).
 * U (x = 0..256) maps height from road base (0) to wall top (H).
 * V (y = 0..256) maps 8 m along the track (two 4 m precast barrier blocks per tile).
 */
export function createBarrierTexture(theme: BarrierTheme = 'cyber') {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const rnd = seeded(9091);

  if (theme === 'touge') {
    // Galvanized W-beam steel mountain guardrail: metallic ribbed profile + bolt splice plates every 4 m
    g.fillStyle = '#aeb7c4';
    g.fillRect(0, 0, size, size);
    // Lower mountain concrete toe curb (0..0.28 H)
    g.fillStyle = '#8b929c';
    g.fillRect(0, 0, 58, size);
    g.fillStyle = '#626872';
    g.fillRect(56, 0, 4, size);
    // Double corrugated W-beam bright ridges & dark recessed valley
    g.fillStyle = '#d8e0ea';
    g.fillRect(88, 0, 32, size);
    g.fillRect(156, 0, 34, size);
    g.fillStyle = '#6e7886';
    g.fillRect(120, 0, 36, size);
    g.fillStyle = '#eef4fc';
    g.fillRect(92, 0, 8, size);
    g.fillRect(160, 0, 8, size);
    // Subtle red-and-white reflective touge edge dashes near top lip
    for (let y = 0; y < size; y += 32) {
      g.fillStyle = (y / 32) % 2 === 0 ? '#d83838' : '#f2f6fa';
      g.fillRect(202, y, 22, 32);
    }
    // Galvanized grain & splice bolt plates every 4 m
    for (let i = 0; i < 1600; i++) {
      const v = 148 + Math.floor(rnd() * 58);
      g.fillStyle = `rgba(${v},${v + 4},${v + 10},0.22)`;
      g.fillRect(rnd() * size, rnd() * size, 2, 3);
    }
    for (const y of [0, size / 2]) {
      g.fillStyle = '#4e5662';
      g.fillRect(72, y, 130, 5);
      g.fillStyle = '#2d333d';
      for (const bx of [98, 138, 174]) g.fillRect(bx, y + 8, 6, 6);
    }
  } else if (theme === 'heritage') {
    // Dressed ashlar granite & warm sandstone parapet wall for Sakuragi Old Town
    g.fillStyle = '#b9b2a4';
    g.fillRect(0, 0, size, size);
    // Damp moss/patina base plinth
    g.fillStyle = '#7e7d72';
    g.fillRect(0, 0, 38, size);
    // Light dressed-granite cornice coping along top
    g.fillStyle = '#d9d3c7';
    g.fillRect(216, 0, 40, size);
    g.fillStyle = '#8b8477';
    g.fillRect(213, 0, 4, size);
    // Staggered ashlar stone courses with warm/cool natural granite variation
    const courseXs = [38, 96, 156, 213];
    const tones = ['#c5beb0', '#b2aba0', '#ccc5b8', '#a69f92', '#beb8aa'];
    for (let ci = 0; ci < courseXs.length - 1; ci++) {
      const x0 = courseXs[ci], xw = courseXs[ci + 1] - x0;
      const offset = (ci % 2) * 32;
      for (let y = -32; y < size + 32; y += 64) {
        g.fillStyle = tones[Math.abs(ci * 7 + Math.floor((y + 32) / 64) * 3) % tones.length];
        g.fillRect(x0 + 2, y + offset + 2, xw - 4, 60);
        g.fillStyle = '#6c665c';
        g.fillRect(x0, y + offset, xw, 3);
      }
      g.fillStyle = '#6e685e';
      g.fillRect(x0, 0, 3, size);
    }
    for (let i = 0; i < 2400; i++) {
      const v = 135 + Math.floor(rnd() * 68);
      g.fillStyle = `rgba(${v},${v - 4},${v - 12},0.22)`;
      g.fillRect(rnd() * size, rnd() * size, 2, 2);
    }
  } else if (theme === 'industrial') {
    // Weathered rust-steel & yellow/black hazard-striped foundry crash beam for Kazan Steelworks
    g.fillStyle = '#4c535e';
    g.fillRect(0, 0, size, size);
    // Dark concrete footing curb
    g.fillStyle = '#636872';
    g.fillRect(0, 0, 62, size);
    // Corrugated dark-steel lower beam + oxidized rust-plate shadow bands
    g.fillStyle = '#7b4a36';
    g.fillRect(62, 0, 34, size);
    g.fillStyle = '#363d48';
    g.fillRect(96, 0, 74, size);
    // Bold yellow-and-black industrial hazard chevron band near upper edge
    for (let y = 0; y < size; y += 32) {
      g.fillStyle = (y / 32) % 2 === 0 ? '#e5a824' : '#20242b';
      g.fillRect(172, y, 52, 32);
    }
    // Steel top flange lip
    g.fillStyle = '#69727f';
    g.fillRect(224, 0, 32, size);
    for (let i = 0; i < 2200; i++) {
      const rustPick = rnd() < 0.45;
      g.fillStyle = rustPick ? 'rgba(138,72,42,0.28)' : 'rgba(28,32,38,0.28)';
      g.fillRect(rnd() * size, rnd() * size, 3, 2);
    }
    for (const y of [0, size / 2]) {
      g.fillStyle = '#1e232a';
      g.fillRect(0, y, size, 4);
    }
  } else if (theme === 'metro') {
    // Dark charcoal-slate architectural metro transit parapet + horizontal aluminium louver recesses + golden channel
    g.fillStyle = '#48505c';
    g.fillRect(0, 0, size, size);
    // Darker footing kerb plinth
    g.fillStyle = '#333942';
    g.fillRect(0, 0, 44, size);
    // Horizontal brushed-aluminium louver slots
    for (let x = 58; x < 176; x += 22) {
      g.fillStyle = '#6c7686';
      g.fillRect(x, 0, 10, size);
      g.fillStyle = '#2d333c';
      g.fillRect(x + 10, 0, 4, size);
    }
    // Warm golden-amber metro transit stripe recessed near top
    g.fillStyle = '#eab308';
    g.fillRect(184, 0, 26, size);
    g.fillStyle = '#282d36';
    g.fillRect(181, 0, 3, size);
    g.fillRect(210, 0, 3, size);
    // Sleek light-slate top coping
    g.fillStyle = '#9aa4b4';
    g.fillRect(216, 0, 40, size);
    for (let i = 0; i < 1800; i++) {
      const v = 64 + Math.floor(rnd() * 44);
      g.fillStyle = `rgba(${v},${v + 4},${v + 8},0.22)`;
      g.fillRect(rnd() * size, rnd() * size, 2, 2);
    }
    for (const y of [0, size / 2]) {
      g.fillStyle = '#20252e';
      g.fillRect(0, y, size, 4);
      g.fillStyle = 'rgba(220,230,242,0.35)';
      g.fillRect(0, y + 4, size, 2);
    }
  } else if (theme === 'harbour') {
    // Heavy marine precast port bumper wall + horizontal yellow/black dock rub-rail fenders & splice plates
    g.fillStyle = '#9da5b0';
    g.fillRect(0, 0, size, size);
    // Damp sea-spray concrete base plinth
    g.fillStyle = '#707884';
    g.fillRect(0, 0, 46, size);
    // Heavy black vulcanized rubber dock rub-rail blocks with yellow hazard end-caps
    for (let y = 0; y < size; y += 64) {
      g.fillStyle = '#22262e';
      g.fillRect(92, y + 6, 56, 38);
      g.fillStyle = '#e4a622';
      g.fillRect(92, y + 44, 56, 16);
      g.fillStyle = '#5c6470';
      g.fillRect(92, y + 2, 56, 4);
    }
    // Galvanized marine top cap band
    g.fillStyle = '#c4ccd6';
    g.fillRect(210, 0, 46, size);
    g.fillStyle = '#4e5662';
    g.fillRect(206, 0, 4, size);
    for (let i = 0; i < 2400; i++) {
      const v = 126 + Math.floor(rnd() * 52);
      g.fillStyle = `rgba(${v},${v + 2},${v + 4},0.26)`;
      g.fillRect(rnd() * size, rnd() * size, 2, 2);
    }
    for (const y of [0, size / 2]) {
      g.fillStyle = '#464e5a';
      g.fillRect(0, y, size, 5);
    }
  } else if (theme === 'shuto' || theme === 'dam') {
    // Shuto Expressway ribbed precast parapet or Arashi heavy weathered hydro-dam concrete
    const isDam = theme === 'dam';
    g.fillStyle = isDam ? '#9ea5af' : '#bcc4d0';
    g.fillRect(0, 0, size, size);
    g.fillStyle = isDam ? '#747c87' : '#8d96a4';
    g.fillRect(0, 0, 44, size);
    // Formwork lift recesses & vertical architectural flutes
    for (let y = 0; y < size; y += 16) {
      g.fillStyle = isDam ? 'rgba(58,64,74,0.22)' : 'rgba(92,102,118,0.18)';
      g.fillRect(68, y, 148, 3);
    }
    g.fillStyle = isDam ? '#626a76' : '#dfe6f0';
    g.fillRect(224, 0, 32, size);
    if (!isDam) {
      // Shuto crisp white/slate upper highway band
      g.fillStyle = '#e8eef6';
      g.fillRect(194, 0, 26, size);
    } else {
      // Hydro-dam dark tie-rod pockets & rust water-streak stains
      for (const y of [32, 96, 160, 224]) {
        g.fillStyle = '#484f59';
        g.fillRect(142, y, 10, 10);
        g.fillStyle = 'rgba(122,74,46,0.26)';
        g.fillRect(74, y + 2, 68, 6);
      }
    }
    for (let i = 0; i < 2800; i++) {
      const v = isDam ? 118 + Math.floor(rnd() * 54) : 154 + Math.floor(rnd() * 52);
      g.fillStyle = `rgba(${v},${v + 2},${v + 5},0.26)`;
      g.fillRect(rnd() * size, rnd() * size, 2, 2);
    }
    for (const y of [0, size / 2]) {
      g.fillStyle = '#4d5563';
      g.fillRect(0, y, size, 4);
      g.fillStyle = 'rgba(235,242,250,0.45)';
      g.fillRect(0, y + 4, size, 2);
    }
  } else {
    // 'cyber': Upper sunlit concrete wall face (0.43..1.10 m)
    g.fillStyle = '#c8ced8';
    g.fillRect(0, 0, size, size);
    // Bottom toe/kerb splash band (0..0.16 m)
    g.fillStyle = '#9aa2b0';
    g.fillRect(0, 0, 34, size);
    // Sloped lower Jersey-barrier bevel (0.16..0.43 m) catching overhead daylight
    g.fillStyle = '#dce2eb';
    g.fillRect(34, 0, 58, size);
    // Top coping lip (1.10..1.20 m) for a crisp edge against buildings & sky
    g.fillStyle = '#e0e6f0';
    g.fillRect(234, 0, 22, size);

    // Horizontal Jersey-barrier bevel creases & catch-lights
    g.fillStyle = '#6f7888';
    g.fillRect(33, 0, 3, size);
    g.fillRect(92, 0, 3, size);
    g.fillRect(232, 0, 2, size);
    g.fillStyle = 'rgba(244, 248, 255, 0.58)';
    g.fillRect(36, 0, 2, size);
    g.fillRect(95, 0, 2, size);
    g.fillRect(235, 0, 2, size);

    // Concrete aggregate speckle & subtle vertical weathering
    for (let i = 0; i < 3200; i++) {
      const v = 162 + Math.floor(rnd() * 54);
      g.fillStyle = `rgba(${v},${v + 2},${v + 6},0.28)`;
      g.fillRect(rnd() * size, rnd() * size, 2, 2);
    }
    for (let i = 0; i < 42; i++) {
      g.fillStyle = 'rgba(82, 90, 106, 0.16)';
      g.fillRect(102 + rnd() * 124, rnd() * size, 16 + rnd() * 44, 2 + rnd() * 3);
    }
    // Low-bevel tyre-rub scuffs from close barrier scrapes.
    for (let i = 0; i < 24; i++) {
      g.fillStyle = 'rgba(28, 32, 40, 0.24)';
      g.fillRect(34 + rnd() * 64, rnd() * size, 4 + rnd() * 14, 14 + rnd() * 46);
    }

    // Vertical 4 m precast block expansion joints (y = 0, 128 on 8 m repeat) + base drainage scuppers
    for (const y of [0, size / 2]) {
      g.fillStyle = '#5c6474';
      g.fillRect(0, y, size, 3);
      g.fillStyle = 'rgba(242, 247, 255, 0.55)';
      g.fillRect(0, y + 3, size, 2);
      // Base drainage notch centred in each 4 m precast block
      g.fillStyle = '#535a68';
      g.fillRect(0, y + 54, 14, 20);
    }
  }

  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * Kerb & gutter apron texture (128×256) tailored per circuit surface theme.
 * U spans across the kerb width (0..1); V maps 8 m along the track.
 */
export function createKerbTexture(theme: RoadSurfaceTheme = 'cyber') {
  return createThemedKerbTexture(theme);
}

export function createCheckerTexture() {
  // 32 px squares + anisotropic mips keep the grid crisp when seen at a shallow angle from the grid.
  const cell = 32;
  const c = document.createElement('canvas');
  c.width = 16 * cell;
  c.height = 4 * cell;
  const g = c.getContext('2d')!;
  for (let x = 0; x < 16; x++)
    for (let y = 0; y < 4; y++) {
      g.fillStyle = (x + y) % 2 ? '#1e232e' : '#f2f5fa';
      g.fillRect(x * cell, y * cell, cell, cell);
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  return t;
}

/**
 * Themed Start/Finish gantry signboard (512×128, stub-safe under testTrack.test.ts's minimal 2D canvas stub).
 */
export function createStartSignTexture(theme: RoadSurfaceTheme = 'cyber') {
  return createThemedStartSignTexture(theme);
}
