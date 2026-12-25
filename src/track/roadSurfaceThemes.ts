// Procedural stub-safe road surface, kerb, and per-edge overlay textures + wet-reflection palettes
// for all 8 circuit surface themes (Track Identity Phase 1).
// Browser-only (uses DOM canvas textures & Three.js). Strictly uses fillRect/beginPath/moveTo/lineTo/stroke
// so headless tests using testTrack.test.ts's minimal 2D canvas stub pass cleanly.
import * as THREE from 'three';
import type { EdgeSurfaceOverlay, RoadSurfaceTheme } from './route';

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

export interface WetSurfaceSpec {
  readonly colA: readonly [number, number, number];
  readonly colB: readonly [number, number, number];
  readonly colC: readonly [number, number, number];
  readonly neonScale: number;
  readonly puddleRough: number;
  readonly dampDarken: number;
}

/** Per-circuit wet-road shader reflection palettes & puddle roughness floors. */
export const WET_SURFACE_SPECS: Readonly<Record<RoadSurfaceTheme, WetSurfaceSpec>> = {
  cyber: {
    colA: [0.02, 0.72, 0.95],
    colB: [0.95, 0.14, 0.48],
    colC: [0.98, 0.56, 0.16],
    neonScale: 1.0,
    puddleRough: 0.06,
    dampDarken: 0.54,
  },
  touge: {
    colA: [0.95, 0.58, 0.22],
    colB: [0.36, 0.58, 0.85],
    colC: [0.85, 0.34, 0.24],
    neonScale: 0.48,
    puddleRough: 0.18,
    dampDarken: 0.62,
  },
  harbour: {
    colA: [0.84, 0.88, 0.94],
    colB: [0.92, 0.74, 0.44],
    colC: [0.48, 0.66, 0.82],
    neonScale: 0.14,
    puddleRough: 0.24,
    dampDarken: 0.72,
  },
  dam: {
    colA: [0.96, 0.60, 0.22],
    colB: [0.42, 0.62, 0.84],
    colC: [0.72, 0.56, 0.36],
    neonScale: 0.42,
    puddleRough: 0.14,
    dampDarken: 0.60,
  },
  metro: {
    colA: [0.98, 0.74, 0.26],
    colB: [0.76, 0.86, 0.98],
    colC: [0.95, 0.48, 0.20],
    neonScale: 0.58,
    puddleRough: 0.10,
    dampDarken: 0.58,
  },
  wangan: {
    colA: [0.98, 0.68, 0.24],
    colB: [0.82, 0.90, 1.0],
    colC: [0.46, 0.36, 0.92],
    neonScale: 0.62,
    puddleRough: 0.09,
    dampDarken: 0.56,
  },
  heritage: {
    colA: [0.92, 0.84, 0.70],
    colB: [0.68, 0.78, 0.88],
    colC: [0.86, 0.58, 0.36],
    neonScale: 0.08,
    puddleRough: 0.26,
    dampDarken: 0.76,
  },
  industrial: {
    colA: [1.0, 0.42, 0.10],
    colB: [0.96, 0.64, 0.20],
    colC: [0.36, 0.44, 0.54],
    neonScale: 0.68,
    puddleRough: 0.11,
    dampDarken: 0.56,
  },
};

function makeRepeatTexture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Generates a 512×512 tileable road surface texture tailored to one of the 8 circuit themes. */
export function createThemedRoadTexture(theme: RoadSurfaceTheme = 'cyber'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;

  const seedMap: Record<RoadSurfaceTheme, number> = {
    cyber: 20261206,
    touge: 20261212,
    harbour: 20261218,
    dam: 20261224,
    metro: 20261230,
    wangan: 20261236,
    heritage: 20261242,
    industrial: 20261248,
  };
  const rnd = seeded(seedMap[theme]);

  if (theme === 'harbour') {
    // Sunlit pale precast concrete-aggregate highway slabs + 6 m transverse panel seams & freight tyre paths
    g.fillStyle = '#6c7178';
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
    // Warm salt-haze & dark rubber wear near shoulders
    for (const edgeX of [0, 488]) {
      g.fillStyle = 'rgba(44, 46, 50, 0.16)';
      g.fillRect(edgeX, 0, 24, 512);
    }
    return makeRepeatTexture(c);
  }

  if (theme === 'touge') {
    // Coarse dark mountain tarmac with granite grit, damp rainwater runoff streaks & mossy shoulder edge
    g.fillStyle = '#41454b';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 20000; i++) {
      const v = 50 + Math.floor(rnd() * 34);
      g.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
      g.fillRect(rnd() * 512, rnd() * 512, 1 + Math.floor(rnd() * 2), 1 + Math.floor(rnd() * 3));
    }
    // Weathered mountain tar-snake repair seams
    g.strokeStyle = 'rgba(18, 20, 24, 0.34)';
    g.lineWidth = 2.5;
    for (let i = 0; i < 9; i++) {
      let cx = 28 + rnd() * 456;
      g.beginPath();
      g.moveTo(cx, 0);
      for (let s = 1; s <= 8; s++) {
        cx += (rnd() - 0.5) * 24;
        g.lineTo(cx, (s * 512) / 8);
      }
      g.stroke();
    }
    // Damp moss/pine-needle tinted outer shoulder grime
    for (const edgeX of [0, 486]) {
      g.fillStyle = 'rgba(32, 46, 36, 0.28)';
      g.fillRect(edgeX, 0, 26, 512);
    }
    return makeRepeatTexture(c);
  }

  if (theme === 'dam') {
    // Weathered damp slate-grey hydro mountain tarmac with longitudinal rainwater wash bands
    g.fillStyle = '#4b5159';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 17000; i++) {
      const v = 64 + Math.floor(rnd() * 28);
      g.fillStyle = `rgb(${v},${v + 3},${v + 7})`;
      g.fillRect(rnd() * 512, rnd() * 512, 1, 2 + Math.floor(rnd() * 4));
    }
    for (let i = 0; i < 18; i++) {
      const x = rnd() * 512;
      const w = 18 + rnd() * 44;
      g.fillStyle = i % 2 === 0 ? 'rgba(26, 32, 40, 0.08)' : 'rgba(148, 158, 170, 0.06)';
      g.fillRect(x, 0, w, 512);
    }
    for (const y of [128, 384]) {
      g.fillStyle = 'rgba(34, 40, 48, 0.24)';
      g.fillRect(0, y, 512, 2);
    }
    return makeRepeatTexture(c);
  }

  if (theme === 'metro') {
    // Smooth warm-charcoal metropolitan avenue asphalt with crisp utility trench seams
    g.fillStyle = '#4b4c52';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 15000; i++) {
      const v = 64 + Math.floor(rnd() * 22);
      g.fillStyle = `rgb(${v + 2},${v + 1},${v + 3})`;
      g.fillRect(rnd() * 512, rnd() * 512, 1, 1 + Math.floor(rnd() * 3));
    }
    // Clean resurfaced metro utility trench bands
    for (let i = 0; i < 16; i++) {
      const x = rnd() * 512, y = rnd() * 512;
      const w = 32 + rnd() * 96, h = 24 + rnd() * 88;
      g.fillStyle = i % 2 === 0 ? 'rgba(24, 24, 28, 0.045)' : 'rgba(162, 152, 134, 0.035)';
      g.fillRect(x, y, w, h);
    }
    // Subtle recessed utility cover frames near outer curb lanes
    for (const [ux, uy] of [[52, 96], [442, 340]]) {
      g.fillStyle = 'rgba(34, 38, 44, 0.36)';
      g.fillRect(ux, uy, 22, 22);
      g.fillStyle = 'rgba(116, 122, 132, 0.28)';
      g.fillRect(ux + 3, uy + 3, 16, 16);
    }
    return makeRepeatTexture(c);
  }

  if (theme === 'wangan') {
    // Sleek dark high-speed Shuto expressway asphalt with smooth longitudinal rolling bands
    g.fillStyle = '#3f434a';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 14000; i++) {
      const v = 54 + Math.floor(rnd() * 18);
      g.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
      g.fillRect(rnd() * 512, rnd() * 512, 1, 2 + Math.floor(rnd() * 5));
    }
    // Crisp dark high-speed lane polishing tracks
    for (const lx of [76, 196, 316, 436]) {
      g.fillStyle = 'rgba(18, 22, 28, 0.12)';
      g.fillRect(lx - 20, 0, 40, 512);
    }
    for (const edgeX of [0, 496]) {
      g.fillStyle = 'rgba(22, 26, 34, 0.22)';
      g.fillRect(edgeX, 0, 16, 512);
    }
    return makeRepeatTexture(c);
  }

  if (theme === 'heritage') {
    // Sunlit warm stone-grey aged Old-Town tarmac with warm sandstone aggregate & stone-edge gutter fade
    g.fillStyle = '#605c54';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 18000; i++) {
      const v = 82 + Math.floor(rnd() * 30);
      g.fillStyle = `rgb(${v + 4},${v + 1},${v - 5})`;
      g.fillRect(rnd() * 512, rnd() * 512, 1 + Math.floor(rnd() * 2), 1 + Math.floor(rnd() * 3));
    }
    for (let i = 0; i < 20; i++) {
      const x = rnd() * 512, y = rnd() * 512;
      const w = 28 + rnd() * 110, h = 20 + rnd() * 75;
      g.fillStyle = i % 2 === 0 ? 'rgba(148, 138, 120, 0.04)' : 'rgba(54, 48, 42, 0.04)';
      g.fillRect(x, y, w, h);
    }
    // Warm dressed-granite border hint along outer 18 px
    for (const edgeX of [0, 494]) {
      g.fillStyle = 'rgba(164, 154, 138, 0.22)';
      g.fillRect(edgeX, 0, 18, 512);
    }
    return makeRepeatTexture(c);
  }

  if (theme === 'industrial') {
    // Dark basalt-grit foundry tarmac dusted with iron-ore ochre near shoulders & heavy oil/slag marks
    g.fillStyle = '#3b3a3d';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 20000; i++) {
      const v = 46 + Math.floor(rnd() * 28);
      const rust = rnd() < 0.16;
      g.fillStyle = rust ? `rgb(${v + 22},${v + 6},${v - 4})` : `rgb(${v},${v},${v + 2})`;
      g.fillRect(rnd() * 512, rnd() * 512, 1 + Math.floor(rnd() * 2), 1 + Math.floor(rnd() * 3));
    }
    // Iron-ore dust bands hugging outer shoulders
    for (const [ex, w] of [[0, 42], [470, 42], [42, 24], [446, 24]] as const) {
      g.fillStyle = w > 30 ? 'rgba(128, 72, 42, 0.22)' : 'rgba(128, 72, 42, 0.10)';
      g.fillRect(ex, 0, w, 512);
    }
    // Heavy tar & crack scars
    g.strokeStyle = 'rgba(16, 14, 16, 0.36)';
    g.lineWidth = 2.5;
    for (let i = 0; i < 7; i++) {
      let cx = 56 + rnd() * 400;
      g.beginPath();
      g.moveTo(cx, 0);
      for (let s = 1; s <= 8; s++) {
        cx += (rnd() - 0.5) * 26;
        g.lineTo(cx, (s * 512) / 8);
      }
      g.stroke();
    }
    return makeRepeatTexture(c);
  }

  // 'cyber': default sunlit neutral charcoal-slate metropolitan asphalt (matches original baseline)
  g.fillStyle = '#4e5057';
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
  g.strokeStyle = 'rgba(22, 24, 30, 0.22)';
  g.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    let cx = 40 + rnd() * 432;
    let cy = 0;
    g.beginPath();
    g.moveTo(cx, cy);
    for (let s = 1; s <= 8; s++) {
      cy = (s * 512) / 8;
      cx += (rnd() - 0.5) * 18;
      g.lineTo(cx, cy);
    }
    g.stroke();
  }
  for (const edgeX of [0, 494]) {
    g.fillStyle = 'rgba(28, 30, 36, 0.14)';
    g.fillRect(edgeX, 0, 18, 512);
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

/** Generates a 256×256 procedural texture for a per-edge visual road surface overlay. */
export function createOverlayTexture(kind: EdgeSurfaceOverlay): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const rnd = seeded(7717 + kind.length * 97 + kind.charCodeAt(0) * 31);

  if (kind === 'cobble') {
    // Warm Japanese granite ishidatami sett pavers
    g.fillStyle = '#7b7468';
    g.fillRect(0, 0, size, size);
    const tones = ['#a49b8c', '#968d7e', '#b0a797', '#8b8375', '#a9a091', '#9c9385'];
    const rowH = 32;
    const colW = 64;
    for (let r = 0; r < size / rowH; r++) {
      const shift = (r % 2) * (colW / 2);
      for (let x = -colW; x < size + colW; x += colW) {
        g.fillStyle = tones[(r * 5 + Math.abs(Math.floor((x + colW) / colW)) * 3) % tones.length];
        g.fillRect(x + shift + 2, r * rowH + 2, colW - 4, rowH - 4);
      }
    }
    for (let i = 0; i < 1800; i++) {
      const v = 122 + Math.floor(rnd() * 48);
      g.fillStyle = `rgba(${v},${v - 4},${v - 10},0.22)`;
      g.fillRect(rnd() * size, rnd() * size, 2, 2);
    }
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

export interface MarkingThemeSpec {
  readonly leftEdgeHex: number;
  readonly rightEdgeHex: number;
  readonly dashPeriod: number;
  readonly dashFill: number;
  readonly brightnessScale: number;
  readonly centerDoubleAmber: boolean;
  readonly jumpAccentHex: number;
  /** Pair of [primaryHex, secondaryHex] for recessed cat's-eye road studs, or null when omitted. */
  readonly catEyeColors: readonly [number, number] | null;
}

/** Per-circuit road paint language, dash cadence, jump-chevron colour, and cat's-eye stud palette. */
export const MARKING_THEME_SPECS: Readonly<Record<RoadSurfaceTheme, MarkingThemeSpec>> = {
  cyber: {
    leftEdgeHex: 0xf5c038,
    rightEdgeHex: 0xf2f6fb,
    dashPeriod: 9.0,
    dashFill: 0.5,
    brightnessScale: 1.0,
    centerDoubleAmber: false,
    jumpAccentHex: 0x00e8ff,
    catEyeColors: [0x00e8ff, 0xf2f7ff],
  },
  touge: {
    leftEdgeHex: 0xffae22,
    rightEdgeHex: 0xf2f6fb,
    dashPeriod: 8.0,
    dashFill: 0.46,
    brightnessScale: 0.96,
    centerDoubleAmber: true,
    jumpAccentHex: 0xff4c3b,
    catEyeColors: [0xffb430, 0xff4238],
  },
  harbour: {
    leftEdgeHex: 0xf5a623,
    rightEdgeHex: 0xf2f6fb,
    dashPeriod: 9.0,
    dashFill: 0.5,
    brightnessScale: 0.96,
    centerDoubleAmber: false,
    jumpAccentHex: 0xf5a623,
    catEyeColors: null,
  },
  dam: {
    leftEdgeHex: 0xe8b434,
    rightEdgeHex: 0xe4e8ee,
    dashPeriod: 9.0,
    dashFill: 0.48,
    brightnessScale: 0.92,
    centerDoubleAmber: false,
    jumpAccentHex: 0xffaa30,
    catEyeColors: [0xffb038, 0xeef4ff],
  },
  metro: {
    leftEdgeHex: 0xf2b824,
    rightEdgeHex: 0xf4f8fc,
    dashPeriod: 8.0,
    dashFill: 0.5,
    brightnessScale: 1.0,
    centerDoubleAmber: false,
    jumpAccentHex: 0xf2b824,
    catEyeColors: null,
  },
  wangan: {
    leftEdgeHex: 0xf5c038,
    rightEdgeHex: 0xf4f8fc,
    dashPeriod: 12.0,
    dashFill: 0.45,
    brightnessScale: 1.0,
    centerDoubleAmber: false,
    jumpAccentHex: 0xffbe46,
    catEyeColors: [0xf4f8ff, 0xffc048],
  },
  heritage: {
    leftEdgeHex: 0xe4dfd2,
    rightEdgeHex: 0xe4dfd2,
    dashPeriod: 7.5,
    dashFill: 0.42,
    brightnessScale: 0.88,
    centerDoubleAmber: false,
    jumpAccentHex: 0xd86048,
    catEyeColors: null,
  },
  industrial: {
    leftEdgeHex: 0xe87828,
    rightEdgeHex: 0xe8a034,
    dashPeriod: 9.0,
    dashFill: 0.46,
    brightnessScale: 0.94,
    centerDoubleAmber: false,
    jumpAccentHex: 0xff7e24,
    catEyeColors: [0xff7e24, 0xffbe32],
  },
};
