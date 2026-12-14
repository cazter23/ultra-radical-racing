import * as THREE from 'three';
import type { LiveryPattern } from '../customization';

export type TunerPattern =
  | 'stripes'
  | 'kanjo'
  | 'carbon-hood'
  | 'skyline-twin'
  | 'heat-split'
  | 'cyber-circuit'
  | 'midnight-sweep'
  | 'akiba-drift'
  | 'two-tone'
  | 'full-carbon';

const TUNER_PATTERNS = new Set<string>([
  'stripes',
  'kanjo',
  'carbon-hood',
  'skyline-twin',
  'heat-split',
  'cyber-circuit',
  'midnight-sweep',
  'akiba-drift',
  'two-tone',
  'full-carbon',
]);

const GLOW_PATTERNS = new Set<TunerPattern>(['cyber-circuit', 'akiba-drift']);
const STACK_PATTERNS = new Set<TunerPattern>(['skyline-twin', 'heat-split', 'kanjo', 'akiba-drift']);

export function isTunerPattern(pattern: LiveryPattern): pattern is TunerPattern {
  return TUNER_PATTERNS.has(pattern);
}

const SIZE = 1024;
const HALF = SIZE / 2;
const FLANK_H = 448;
const STACK_Y0 = 960;
const STACK_H = 64;

type Channel = 'dark' | 'accent' | 'white';

const GLYPHS: Record<string, string> = {
  '0': 'ehjlphe', '1': '4c4444e', '2': 'eh1248v', '3': 'u11e11u', '4': '26aiv22',
  '5': 'vggu11u', '6': 'egguhhe', '7': 'v124888', '8': 'ehhehhe', '9': 'ehhf11e',
  A: 'ehhvhhh', B: 'uhhuhhu', C: 'fgggggf', D: 'uhhhhhu', E: 'vgguggv',
  F: 'vgguggg', G: 'fggnhhf', H: 'hhhvhhh', I: 'e44444e', J: '7111hhe', K: 'hikokih',
  L: 'ggggggv', M: 'hrllhhh', N: 'hpljhhh', O: 'ehhhhhe', P: 'uhhuggg', Q: 'ehhhlid',
  R: 'uhhukih', S: 'fgge11u', T: 'v444444', U: 'hhhhhhe', V: 'hhhhha4',
  W: 'hhhllla', X: 'hha4ahh', Y: 'hha4444', Z: 'v1248gv', '/': '112448g', ' ': '0000000',
};

const atlasCache = new Map<TunerPattern, THREE.DataTexture>();

function smooth01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function pointSegDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax, vy = by - ay;
  const wx = px - ax, wy = py - ay;
  const lenSq = vx * vx + vy * vy;
  const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, (wx * vx + wy * vy) / lenSq)) : 0;
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

const CH_BYTES: Record<Channel, [number, number, number]> = {
  dark: [255, 0, 0],
  accent: [0, 255, 0],
  white: [0, 0, 255],
};

function createCanvas() {
  const data = new Uint8Array(SIZE * SIZE * 4);
  const blend = (x: number, y: number, ch: Channel, cov: number, mode = 0) => {
    if (x < 0 || x >= SIZE || y < 0 || y >= SIZE || cov <= 0.002) return;
    const c = Math.min(1, cov);
    const i = (y * SIZE + x) * 4;
    let r = data[i] / 255;
    let g = data[i + 1] / 255;
    let b = data[i + 2] / 255;
    const inv = 1 - c;
    r *= inv;
    g *= inv;
    b *= inv;
    if (ch === 'dark') r += c;
    else if (ch === 'accent') g += c;
    else b += c;
    const sum = r + g + b;
    if (sum > 1) {
      r /= sum;
      g /= sum;
      b /= sum;
    }
    data[i] = Math.round(r * 255);
    data[i + 1] = Math.round(g * 255);
    data[i + 2] = Math.round(b * 255);
    data[i + 3] = Math.round(Math.max(data[i + 3], mode * c * 255));
  };

  const putSolid = (x: number, y: number, rB: number, gB: number, bB: number, mB: number) => {
    const i = (y * SIZE + x) * 4;
    data[i] = rB;
    data[i + 1] = gB;
    data[i + 2] = bB;
    if (mB > data[i + 3]) data[i + 3] = mB;
  };

  const rect = (x0: number, y0: number, x1: number, y1: number, ch: Channel, mode = 0, feather = 1.35) => {
    const minX = Math.max(0, Math.floor(x0 - feather));
    const maxX = Math.min(SIZE - 1, Math.ceil(x1 + feather));
    const minY = Math.max(0, Math.floor(y0 - feather));
    const maxY = Math.min(SIZE - 1, Math.ceil(y1 + feather));
    const inX0 = Math.max(minX, Math.ceil(x0 + feather));
    const inX1 = Math.min(maxX, Math.floor(x1 - feather));
    const inY0 = Math.max(minY, Math.ceil(y0 + feather));
    const inY1 = Math.min(maxY, Math.floor(y1 - feather));
    const [rB, gB, bB] = CH_BYTES[ch];
    const mB = Math.round(mode * 255);
    for (let y = minY; y <= maxY; y++) {
      const cy = Math.min(y - y0, y1 - y);
      if (y >= inY0 && y <= inY1 && inX1 >= inX0) {
        for (let x = minX; x < inX0; x++) {
          const d = Math.min(x - x0, x1 - x, cy);
          if (d > -feather) blend(x, y, ch, smooth01(-feather, feather, d), mode);
        }
        for (let x = inX0; x <= inX1; x++) putSolid(x, y, rB, gB, bB, mB);
        for (let x = inX1 + 1; x <= maxX; x++) {
          const d = Math.min(x - x0, x1 - x, cy);
          if (d > -feather) blend(x, y, ch, smooth01(-feather, feather, d), mode);
        }
      } else {
        for (let x = minX; x <= maxX; x++) {
          const d = Math.min(x - x0, x1 - x, cy);
          if (d <= -feather) continue;
          blend(x, y, ch, smooth01(-feather, feather, d), mode);
        }
      }
    }
  };

  const quad = (
    p0: [number, number],
    p1: [number, number],
    p2: [number, number],
    p3: [number, number],
    ch: Channel,
    mode = 0,
    feather = 1.4,
  ) => {
    const minY = Math.max(0, Math.floor(Math.min(p0[1], p1[1], p2[1], p3[1]) - feather));
    const maxY = Math.min(SIZE - 1, Math.ceil(Math.max(p0[1], p1[1], p2[1], p3[1]) + feather));
    const pts = [p0, p1, p2, p3] as const;
    const edges = [
      [p0, p1],
      [p1, p2],
      [p2, p3],
      [p3, p0],
    ].map(([a, b]) => {
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      return { ax: a[0], ay: a[1], nx: -dy / len, ny: dx / len };
    });
    const cx = (p0[0] + p1[0] + p2[0] + p3[0]) * 0.25;
    const cy = (p0[1] + p1[1] + p2[1] + p3[1]) * 0.25;
    const signs = edges.map(e => ((cx - e.ax) * e.nx + (cy - e.ay) * e.ny >= 0 ? 1 : -1));
    const [rB, gB, bB] = CH_BYTES[ch];
    const mB = Math.round(mode * 255);
    const pad = Math.ceil(feather + 2);
    for (let y = minY; y <= maxY; y++) {
      let spanMin = SIZE, spanMax = -1;
      for (let k = 0; k < 4; k++) {
        const a = pts[k], b = pts[(k + 1) & 3];
        const loY = Math.min(a[1], b[1]) - feather;
        const hiY = Math.max(a[1], b[1]) + feather;
        if (y < loY || y > hiY) continue;
        const dy = b[1] - a[1];
        if (Math.abs(dy) < 1e-4) {
          spanMin = Math.min(spanMin, a[0], b[0]);
          spanMax = Math.max(spanMax, a[0], b[0]);
        } else {
          const t = Math.max(0, Math.min(1, (y - a[1]) / dy));
          const x = a[0] + (b[0] - a[0]) * t;
          spanMin = Math.min(spanMin, x);
          spanMax = Math.max(spanMax, x);
        }
      }
      if (spanMax < spanMin) continue;
      const xStart = Math.max(0, Math.floor(spanMin - pad));
      const xEnd = Math.min(SIZE - 1, Math.ceil(spanMax + pad));
      for (let x = xStart; x <= xEnd; x++) {
        let minD = Infinity;
        for (let k = 0; k < 4; k++) {
          const e = edges[k];
          const d = ((x - e.ax) * e.nx + (y - e.ay) * e.ny) * signs[k];
          if (d < minD) minD = d;
        }
        if (minD <= -feather) continue;
        if (minD >= feather) putSolid(x, y, rB, gB, bB, mB);
        else blend(x, y, ch, smooth01(-feather, feather, minD), mode);
      }
    }
  };

  const line = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    halfW: number,
    ch: Channel,
    mode = 0,
    feather = 1.35,
  ) => {
    const pad = halfW + feather;
    const minX = Math.max(0, Math.floor(Math.min(x0, x1) - pad));
    const maxX = Math.min(SIZE - 1, Math.ceil(Math.max(x0, x1) + pad));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1) - pad));
    const maxY = Math.min(SIZE - 1, Math.ceil(Math.max(y0, y1) + pad));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const d = halfW - pointSegDist(x, y, x0, y0, x1, y1);
        if (d <= -feather) continue;
        blend(x, y, ch, smooth01(-feather, feather, d), mode);
      }
    }
  };

  const text = (str: string, x0: number, y0: number, w: number, h: number, ch: Channel, skew = 0.14) => {
    const dx = w / Math.max(1, str.length * 6 - 1);
    const dy = h / 7;
    for (let i = 0; i < str.length; i++) {
      const rows = GLYPHS[str[i]];
      if (!rows) continue;
      for (let j = 0; j < 7; j++) {
        const bits = parseInt(rows[j], 32);
        const shift = (6 - j) * dx * skew;
        for (let k = 0; k < 5; k++) {
          if (!(bits & (16 >> k))) continue;
          const rx = x0 + (i * 6 + k) * dx + shift;
          const ry = y0 + j * dy;
          rect(rx, ry, rx + dx * 0.96, ry + dy * 0.96, ch, 0, 0.7);
        }
      }
    }
  };

  return { data, blend, rect, quad, line, text };
}

/**
 * Generates a Node-safe 1024x1024 linear 4-channel livery mask atlas:
 * - Bottom half (y 0..511, texV 0..0.5): top-down hood/roof/trunk wrap.
 * - Flank zone (y 512..959, texV 0.5..0.9375): anti-aliased side-flank vinyl artwork.
 * - Stack zone (y 960..1023, x 0..511): door-edge vertical sponsor stack; (x 512..1023): brow trim.
 */
export function tunerAtlas(pattern: TunerPattern): THREE.DataTexture {
  const cached = atlasCache.get(pattern);
  if (cached) return cached;

  const { data, blend, rect, quad, line, text } = createCanvas();

  // Top-down wrap: x in [0..1023] (center 512); y in [0..511] (rear 0 -> nose 511).
  if (pattern === 'stripes') {
    for (const s of [-1, 1]) {
      rect(512 + s * 22, 0, 512 + s * 88, HALF - 1, 'dark', 0);
      rect(512 + s * 102, 0, 512 + s * 120, HALF - 1, 'accent', 0);
      rect(512 + s * 128, 0, 512 + s * 135, HALF - 1, 'white', 0);
    }
  } else if (pattern === 'kanjo') {
    for (const s of [-1, 1]) {
      quad([512 + s * 190, 290], [512 + s * 460, 125], [512 + s * 460, 220], [512 + s * 190, 385], 'dark', 0);
      quad([512 + s * 190, 396], [512 + s * 460, 231], [512 + s * 460, 260], [512 + s * 190, 425], 'accent', 0);
      quad([512 + s * 190, 434], [512 + s * 460, 269], [512 + s * 460, 286], [512 + s * 190, 451], 'white', 0);
    }
    rect(340, 320, 684, 511, 'dark', 1);
  } else if (pattern === 'carbon-hood') {
    quad([286, 305], [738, 305], [712, 511], [312, 511], 'dark', 1);
    rect(360, 130, 664, 295, 'dark', 1);
    line(286, 305, 312, 511, 3.5, 'accent');
    line(738, 305, 712, 511, 3.5, 'accent');
  } else if (pattern === 'skyline-twin') {
    for (const s of [-1, 1]) {
      rect(512 + s * 20, 0, 512 + s * 96, HALF - 1, 'accent', 0);
      rect(512 + s * 110, 0, 512 + s * 126, HALF - 1, 'white', 0);
    }
  } else if (pattern === 'heat-split') {
    quad([0, 0], [1023, 0], [1023, 336], [0, 94], 'dark', 1);
    line(0, 96, 1023, 338, 11, 'accent');
    line(0, 115, 1023, 357, 4.5, 'white');
  } else if (pattern === 'cyber-circuit') {
    rect(356, 0, 434, HALF - 1, 'dark', 1);
    rect(448, 0, 472, HALF - 1, 'accent', 0);
    rect(482, 0, 490, HALF - 1, 'white', 1);
    for (let k = 0; k < 5; k++) {
      const y = 305 + k * 38;
      line(550, y, 628, y, 4.5, 'accent');
      line(628, y, 665, y + 22, 4.5, 'white', 1);
    }
  } else if (pattern === 'midnight-sweep') {
    quad([356, 250], [668, 250], [546, 511], [478, 511], 'dark', 0);
    line(354, 250, 476, 511, 8, 'accent');
    line(670, 250, 548, 511, 8, 'accent');
    line(340, 250, 464, 511, 3, 'white');
    line(684, 250, 560, 511, 3, 'white');
  } else if (pattern === 'akiba-drift') {
    quad([260, 40], [510, 0], [620, 260], [340, 340], 'dark', 1);
    quad([420, 270], [790, 290], [680, 511], [350, 480], 'dark', 1);
    line(260, 40, 340, 340, 7, 'accent');
    line(420, 270, 790, 290, 7, 'accent');
    line(350, 480, 790, 290, 3.5, 'white', 1);
  } else if (pattern === 'two-tone') {
    rect(0, 0, 1023, 185, 'dark', 0);
    rect(0, 185, 1023, 200, 'accent', 0);
    rect(0, 202, 1023, 210, 'white', 0);
  } else if (pattern === 'full-carbon') {
    rect(0, 0, SIZE - 1, HALF - 1, 'dark', 1);
    for (const s of [-1, 1]) {
      line(512 + s * 170, 250, 512 + s * 135, 511, 3.2, 'accent');
      rect(512 + s * 110, 0, 512 + s * 116, 240, 'white', 0);
    }
  }

  // Side-flank vinyl artwork: y in [512 .. 512+FLANK_H-1]; row=0 is bottom sill, row=FLANK_H-1 is top shoulder.
  const fy = (h: number) => HALF + h * (FLANK_H - 1);
  const fx = (s: number) => s * (SIZE - 1);
  if (pattern === 'stripes') {
    rect(0, fy(0.08), SIZE - 1, fy(0.20), 'dark');
    rect(0, fy(0.22), SIZE - 1, fy(0.27), 'accent');
    rect(0, fy(0.285), SIZE - 1, fy(0.31), 'white');
  } else if (pattern === 'kanjo') {
    quad([fx(0.06), fy(0.02)], [fx(0.26), fy(0.02)], [fx(0.50), fy(0.95)], [fx(0.30), fy(0.95)], 'dark', 1);
    quad([fx(0.28), fy(0.02)], [fx(0.33), fy(0.02)], [fx(0.57), fy(0.95)], [fx(0.52), fy(0.95)], 'accent');
    rect(fx(0.40), fy(0.24), fx(0.58), fy(0.72), 'white');
    rect(fx(0.415), fy(0.28), fx(0.565), fy(0.68), 'dark');
    text('07', fx(0.435), fy(0.34), fx(0.11), FLANK_H * 0.28, 'white', 0.16);
  } else if (pattern === 'carbon-hood') {
    rect(0, fy(0), SIZE - 1, fy(0.15), 'dark', 1);
    rect(0, fy(0.15), SIZE - 1, fy(0.18), 'accent');
  } else if (pattern === 'skyline-twin') {
    // 2F2F sweeping lower rocker band + twin forward-angled rear-quarter slash bars + pinstripe outline.
    rect(fx(0.08), fy(0.05), fx(0.94), fy(0.24), 'accent');
    rect(fx(0.10), fy(0.255), fx(0.92), fy(0.29), 'white');
    quad([fx(0.18), fy(0.20)], [fx(0.32), fy(0.20)], [fx(0.60), fy(0.84)], [fx(0.46), fy(0.84)], 'accent');
    quad([fx(0.06), fy(0.20)], [fx(0.16), fy(0.20)], [fx(0.42), fy(0.76)], [fx(0.32), fy(0.76)], 'accent');
    line(fx(0.62), fy(0.84), fx(0.34), fy(0.20), 6, 'white');
  } else if (pattern === 'heat-split') {
    // NFS Heat diagonal rear carbon-wrap split with multi-colour razor slashes.
    quad([0, fy(0)], [fx(0.46), fy(0)], [fx(0.66), fy(1)], [0, fy(1)], 'dark', 1);
    quad([fx(0.47), fy(0)], [fx(0.53), fy(0)], [fx(0.73), fy(1)], [fx(0.67), fy(1)], 'accent');
    quad([fx(0.55), fy(0)], [fx(0.585), fy(0)], [fx(0.785), fy(1)], [fx(0.75), fy(1)], 'white');
    line(fx(0.14), fy(0.78), fx(0.46), fy(0.78), 5, 'accent');
  } else if (pattern === 'cyber-circuit') {
    // 2045 Futurism: horizontal speed-data bar + glowing angled chevrons & circuit nodes.
    rect(fx(0.12), fy(0.20), fx(0.88), fy(0.32), 'dark', 1);
    rect(fx(0.14), fy(0.235), fx(0.86), fy(0.285), 'accent');
    for (let k = 0; k < 5; k++) {
      const s0 = 0.20 + k * 0.085;
      quad([fx(s0), fy(0.38)], [fx(s0 + 0.032), fy(0.38)], [fx(s0 - 0.045), fy(0.70)], [fx(s0 - 0.077), fy(0.70)], 'accent');
      line(fx(s0 + 0.042), fy(0.38), fx(s0 - 0.035), fy(0.70), 3.2, 'white', 1);
    }
    line(fx(0.66), fy(0.54), fx(0.86), fy(0.54), 3, 'white', 1);
  } else if (pattern === 'midnight-sweep') {
    // Sweeping 2000s street spear curving gracefully across flank with crisp accent & white edge.
    const maxH = FLANK_H - 1;
    for (let x = 80; x < 944; x++) {
      const s = x / (SIZE - 1);
      const curveY = 0.14 + 0.62 * Math.pow(1 - s, 1.32);
      const halfThick = 0.065 + 0.125 * (1 - s);
      const band = halfThick + 0.065;
      const edgeFade = smooth01(80, 102, x) * smooth01(944, 922, x);
      const rowLo = Math.max(0, Math.floor((curveY - band) * maxH));
      const rowHi = Math.min(maxH, Math.ceil((curveY + band) * maxH));
      for (let row = rowLo; row <= rowHi; row++) {
        const h = row / maxH;
        const dist = Math.abs(h - curveY);
        const y = HALF + row;
        if (dist < halfThick) blend(x, y, 'dark', smooth01(halfThick, halfThick - 0.012, dist) * edgeFade, 0);
        else if (dist < halfThick + 0.035) blend(x, y, 'accent', smooth01(halfThick + 0.038, halfThick + 0.025, dist) * edgeFade, 0);
        else if (dist <= band) blend(x, y, 'white', smooth01(halfThick + 0.06, halfThick + 0.046, dist) * edgeFade, 0);
      }
    }
  } else if (pattern === 'akiba-drift') {
    // Aggressive asymmetric angular street-drift shatter shards + glowing ticks.
    quad([fx(0.06), fy(0.10)], [fx(0.46), fy(0.12)], [fx(0.58), fy(0.46)], [fx(0.14), fy(0.66)], 'dark', 1);
    quad([fx(0.42), fy(0.50)], [fx(0.78), fy(0.24)], [fx(0.88), fy(0.32)], [fx(0.50), fy(0.68)], 'accent');
    quad([fx(0.22), fy(0.68)], [fx(0.46), fy(0.58)], [fx(0.40), fy(0.86)], [fx(0.16), fy(0.84)], 'dark', 1);
    line(fx(0.12), fy(0.70), fx(0.60), fy(0.46), 4.5, 'white', 1);
    line(fx(0.52), fy(0.18), fx(0.90), fy(0.18), 4, 'white', 1);
  } else if (pattern === 'two-tone') {
    // Crisp JDM two-tone lower body wrap below the character shoulder crease.
    rect(0, fy(0), SIZE - 1, fy(0.46), 'dark', 1);
    rect(0, fy(0.46), SIZE - 1, fy(0.51), 'accent');
    rect(0, fy(0.515), SIZE - 1, fy(0.545), 'white');
  } else if (pattern === 'full-carbon') {
    rect(0, fy(0), SIZE - 1, fy(1), 'dark', 1);
    rect(fx(0.10), fy(0.16), fx(0.90), fy(0.195), 'accent');
    rect(fx(0.16), fy(0.66), fx(0.86), fy(0.685), 'white');
  }

  // Sponsor stack zone (x 0..511, y 960..1023) for crisp door-edge vertical sponsor stacks.
  if (STACK_PATTERNS.has(pattern)) {
    const sponsors = ['KORU', 'TREAD 7', 'NAMI', 'VOLTIDE'];
    for (let k = 0; k < 4; k++) {
      const y0 = STACK_Y0 + k * 16;
      rect(6, y0 + 2, 504, y0 + 14, 'dark', 0, 0.8);
      rect(6, y0 + 2, 22, y0 + 14, 'accent', 0, 0.8);
      text(sponsors[k], 40, y0 + 4, 440, 8, 'white', 0.14);
    }
  }

  const tex = new THREE.DataTexture(data, SIZE, SIZE);
  tex.colorSpace = THREE.NoColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  tex.userData.appLifetime = true;
  atlasCache.set(pattern, tex);
  return tex;
}

export interface TunerUniforms {
  uTunerMap: { value: THREE.DataTexture };
  uLiveryAccent: { value: THREE.Color };
  uHasStack: { value: number };
  uLiveryGlow: { value: number };
}

export interface BrowUniforms {
  uBrowAccent: { value: THREE.Color };
  uBrowActive: { value: number };
}

export function tunerFlags(pattern: TunerPattern) {
  return {
    hasStack: STACK_PATTERNS.has(pattern) ? 1 : 0,
    glowTrace: GLOW_PATTERNS.has(pattern) ? 1 : 0,
    browActive: pattern === 'carbon-hood' || pattern === 'two-tone' || pattern === 'full-carbon' ? 0 : 1,
  };
}

/**
 * Attaches the unified 1024px 4-channel mixed-finish tuner vinyl shader to `mat`.
 * All tuner patterns share one WebGL program so switching patterns/accents updates uniforms in-place.
 */
export function applyTunerLivery(mat: THREE.MeshPhysicalMaterial, pattern: TunerPattern, accentHex: number) {
  const tex = tunerAtlas(pattern);
  const { hasStack, glowTrace } = tunerFlags(pattern);
  const tunerUniforms: TunerUniforms = {
    uTunerMap: { value: tex },
    uLiveryAccent: { value: new THREE.Color(accentHex) },
    uHasStack: { value: hasStack },
    uLiveryGlow: { value: glowTrace },
  };
  mat.userData.tunerUniforms = tunerUniforms;
  mat.map = tex;
  const bound = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    bound.call(mat, shader, renderer);
    shader.uniforms.uTunerMap = tunerUniforms.uTunerMap;
    shader.uniforms.uLiveryAccent = tunerUniforms.uLiveryAccent;
    shader.uniforms.uHasStack = tunerUniforms.uHasStack;
    shader.uniforms.uLiveryGlow = tunerUniforms.uLiveryGlow;
    shader.vertexShader = 'varying vec3 vTunerPos, vTunerNorm;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vTunerPos = position;
      vTunerNorm = normal;`,
    );
    shader.fragmentShader = `
      uniform sampler2D uTunerMap;
      uniform vec3 uLiveryAccent;
      uniform float uHasStack, uLiveryGlow;
      varying vec3 vTunerPos, vTunerNorm;
      vec3 tunerCarbonColor() {
        vec2 wc = floor(vTunerPos.xz * 78.0 + vec2(vTunerPos.y * 55.0));
        float diag = mod(wc.x + wc.y, 4.0);
        float band = mod(floor(wc.x * 0.5) + floor(wc.y * 0.5), 2.0);
        float shade = diag < 2.0 ? (band > 0.5 ? 0.085 : 0.042) : (band > 0.5 ? 0.022 : 0.056);
        return vec3(shade, shade * 1.05, shade * 1.15);
      }
      void blendTunerInk(vec4 ink, float weight, inout vec3 col, inout float darkMix, inout float accentMix, inout float glowInk) {
        float cov = clamp(ink.r + ink.g + ink.b, 0.0, 1.0) * weight;
        if (cov <= 0.002) return;
        float invSum = 1.0 / max(ink.r + ink.g + ink.b, 0.0001);
        vec3 charCol = mix(vec3(0.025, 0.032, 0.045), tunerCarbonColor(), smoothstep(0.35, 0.85, ink.a));
        vec3 inkCol = (charCol * ink.r + uLiveryAccent * ink.g + vec3(0.90, 0.93, 0.97) * ink.b) * invSum;
        col = mix(col, inkCol, cov);
        darkMix = max(darkMix, ink.r * invSum * cov);
        accentMix = max(accentMix, (ink.g + ink.b) * invSum * cov);
        glowInk = max(glowInk, ink.b * smoothstep(0.45, 0.95, ink.a) * weight);
      }
    ` + shader.fragmentShader
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          float liveryDark = 0.0;
          float liveryAccent = 0.0;
          float liveryGlow = 0.0;
          vec4 topInk = texture2D(uTunerMap, vec2(vMapUv.x, vMapUv.y * 0.498));
          blendTunerInk(topInk, 1.0, diffuseColor.rgb, liveryDark, liveryAccent, liveryGlow);
          float flankMask = smoothstep(0.38, 0.60, abs(vTunerNorm.x)) * step(0.58, abs(vTunerPos.x));
          if (flankMask > 0.01 && vTunerPos.y >= 0.24 && vTunerPos.y <= 0.98) {
            float sideU = clamp((vTunerPos.z + 2.25) / 4.5, 0.0, 1.0);
            float sideV = clamp((vTunerPos.y - 0.25) / 0.70, 0.0, 1.0);
            vec4 sideInk = texture2D(uTunerMap, vec2(sideU, 0.501 + sideV * 0.435));
            blendTunerInk(sideInk, flankMask, diffuseColor.rgb, liveryDark, liveryAccent, liveryGlow);
            if (uHasStack > 0.5 && vTunerPos.z >= 0.16 && vTunerPos.z <= 0.54 && vTunerPos.y >= 0.42 && vTunerPos.y <= 0.72) {
              float sx = (vTunerPos.z - 0.16) / 0.38;
              float uStack = (vTunerPos.x >= 0.0 ? (1.0 - sx) : sx) * 0.495;
              float sy = (vTunerPos.y - 0.42) / 0.30;
              float vStack = ${(STACK_Y0 / SIZE).toFixed(4)} + (1.0 - sy) * ${(STACK_H / SIZE).toFixed(4)};
              vec4 stackInk = texture2D(uTunerMap, vec2(uStack, vStack));
              blendTunerInk(stackInk, flankMask, diffuseColor.rgb, liveryDark, liveryAccent, liveryGlow);
            }
          }
          if (uLiveryGlow > 0.5) {
            totalEmissiveRadiance += uLiveryAccent * liveryGlow * (0.22 + 0.36 * uNightCarRim);
          }
        #endif`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        #ifdef USE_MAP
          roughnessFactor = mix(roughnessFactor, 0.24, liveryAccent * 0.85);
          roughnessFactor = mix(roughnessFactor, 0.56, liveryDark * 0.92);
        #endif`,
      )
      .replace(
        '#include <clearcoat_roughness_fragment>',
        `#include <clearcoat_roughness_fragment>
        #ifdef USE_MAP
          clearcoatRoughnessFactor = mix(clearcoatRoughnessFactor, 0.46, liveryDark * 0.9);
        #endif`,
      );
  };
  mat.customProgramCacheKey = () => `${prevKey ? prevKey() : ''}:tuner-livery-v3`;
}

/** Paints a matching tuner windshield banner stripe + edge trim onto `dark` brow panels (`printCoord.z == 3`). */
export function applyTunerBrow(darkMat: THREE.MeshStandardMaterial, pattern: TunerPattern, accentHex: number) {
  const browUniforms: BrowUniforms = {
    uBrowAccent: { value: new THREE.Color(accentHex) },
    uBrowActive: { value: tunerFlags(pattern).browActive },
  };
  darkMat.userData.browUniforms = browUniforms;
  const bound = darkMat.onBeforeCompile;
  const prevKey = darkMat.customProgramCacheKey?.bind(darkMat);
  darkMat.onBeforeCompile = (shader, renderer) => {
    bound.call(darkMat, shader, renderer);
    shader.uniforms.uBrowAccent = browUniforms.uBrowAccent;
    shader.uniforms.uBrowActive = browUniforms.uBrowActive;
    shader.vertexShader = 'attribute vec3 printCoord; varying vec3 vBrowPrint;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvBrowPrint = printCoord;',
    );
    shader.fragmentShader = 'uniform vec3 uBrowAccent; uniform float uBrowActive; varying vec3 vBrowPrint;\n' + shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      if (uBrowActive > 0.5 && abs(vBrowPrint.z - 3.0) < 0.25) {
        float bx = vBrowPrint.x;
        float by = vBrowPrint.y;
        float endBand = smoothstep(0.05, 0.08, bx) * smoothstep(0.95, 0.92, bx);
        float bottomTrim = smoothstep(0.72, 0.78, by) * smoothstep(0.96, 0.90, by);
        float centerTick = smoothstep(0.16, 0.14, abs(bx - 0.5)) * smoothstep(0.24, 0.30, by) * smoothstep(0.62, 0.56, by);
        float ticks = step(0.55, fract(bx * 18.0)) * (1.0 - endBand) * smoothstep(0.20, 0.30, by) * smoothstep(0.84, 0.74, by);
        diffuseColor.rgb = mix(diffuseColor.rgb, uBrowAccent, clamp(bottomTrim + ticks * 0.85, 0.0, 1.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.95, 0.98), centerTick * 0.85);
        totalEmissiveRadiance += uBrowAccent * (bottomTrim * 0.14 + ticks * 0.10);
      }`,
    );
  };
  darkMat.customProgramCacheKey = () => `${prevKey ? prevKey() : ''}:tuner-brow-v2`;
}
