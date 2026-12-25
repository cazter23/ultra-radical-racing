// 8 bespoke Start/Finish portal architectures & stub-safe signboards (Track Identity Phase 4).
// Browser-only (uses Three.js & minimal DOM canvas ops). Every portal preserves >= 6.0 m road clearance
// and aligns cleanly with the animated 6-lamp `gridLights` bar at y = 6.51 m.
import * as THREE from 'three';
import { RENDER } from '../render/renderConfig';
import type { RoadSurfaceTheme, Section } from './route';

function glowCol(hex: number, intensity: number) {
  return new THREE.Color(hex).multiplyScalar(intensity);
}

function tintGeo(g: THREE.BufferGeometry, color: THREE.Color) {
  const n = g.getAttribute('position').count;
  const cols = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    cols[i * 3] = color.r;
    cols[i * 3 + 1] = color.g;
    cols[i * 3 + 2] = color.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}

function boxColored(x: number, y: number, z: number, sx: number, sy: number, sz: number, color: THREE.Color) {
  return tintGeo(new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z), color);
}

function mergeGeos(geos: THREE.BufferGeometry[], withColor = false): THREE.BufferGeometry {
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  let base = 0;
  for (const g of geos) {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const u = g.getAttribute('uv');
    const c = withColor ? g.getAttribute('color') : undefined;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      if (n) norm.push(n.getX(i), n.getY(i), n.getZ(i));
      else norm.push(0, 1, 0);
      if (u) uv.push(u.getX(i), u.getY(i));
      else uv.push(0, 0);
      if (withColor) {
        if (c) col.push(c.getX(i), c.getY(i), c.getZ(i));
        else col.push(1, 1, 1);
      }
    }
    if (g.index) {
      for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + base);
    } else {
      for (let i = 0; i < p.count; i++) idx.push(base + i);
    }
    base += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (withColor) out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setIndex(idx);
  return out;
}

interface StartSignPalette {
  readonly bg: readonly [string, string, string, string];
  readonly border: string;
  readonly text: string;
  readonly label: string;
  readonly accentBar: string;
  readonly lampFill: string;
}

const START_SIGN_PALETTES: Readonly<Record<RoadSurfaceTheme, StartSignPalette>> = {
  cyber: {
    bg: ['#19795e', '#166f56', '#14664f', '#125e49'],
    border: '#f2f7fb',
    text: '#f6faff',
    label: 'START  /  FINISH',
    accentBar: '#f2f7fb',
    lampFill: '#b42038',
  },
  touge: {
    bg: ['#184a86', '#154279', '#123a6c', '#10325e'],
    border: '#f4f7fb',
    text: '#f8fbff',
    label: 'KUROGANE RIDGE',
    accentBar: '#d9382e',
    lampFill: '#d8362a',
  },
  harbour: {
    bg: ['#1c3450', '#182e48', '#15283f', '#122236'],
    border: '#f5a623',
    text: '#fff4da',
    label: 'MINATO FREIGHT',
    accentBar: '#f5a623',
    lampFill: '#e87820',
  },
  dam: {
    bg: ['#2d3844', '#28323d', '#232c36', '#1f2730'],
    border: '#eab434',
    text: '#f5f2e6',
    label: 'ARASHI HYDRO DAM',
    accentBar: '#eab434',
    lampFill: '#e89024',
  },
  metro: {
    bg: ['#242b36', '#202630', '#1c212a', '#181d25'],
    border: '#eab308',
    text: '#fff8e2',
    label: 'YOTSUBA METRO',
    accentBar: '#eab308',
    lampFill: '#d83838',
  },
  wangan: {
    bg: ['#156850', '#135f49', '#115642', '#0f4d3b'],
    border: '#f4f8fc',
    text: '#f6faff',
    label: 'TATSUMI WANGAN',
    accentBar: '#7042d8',
    lampFill: '#c82438',
  },
  heritage: {
    bg: ['#eee5d3', '#e7decb', '#e0d6c2', '#d8ceb9'],
    border: '#3a2b22',
    text: '#2c2019',
    label: 'SAKURAGI CANAL',
    accentBar: '#b84232',
    lampFill: '#a82e24',
  },
  industrial: {
    bg: ['#25282e', '#21242a', '#1d2026', '#191c21'],
    border: '#f09424',
    text: '#ffebd0',
    label: 'KAZAN STEELWORKS',
    accentBar: '#e85e1e',
    lampFill: '#ff5218',
  },
};

/** Generates a 512×128 stub-safe Start/Finish signboard tailored to the active circuit theme. */
export function createThemedStartSignTexture(theme: RoadSurfaceTheme = 'cyber'): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const pal = START_SIGN_PALETTES[theme];

  for (let i = 0; i < 4; i++) {
    g.fillStyle = pal.bg[i];
    g.fillRect(0, i * 32, w, 32);
  }

  // Wangan ETC Toll-Plaza side lane panels (purple ETC left, emerald EXPRESS right)
  if (theme === 'wangan') {
    g.fillStyle = '#5a32b8';
    g.fillRect(10, 10, 104, h - 20);
    g.fillStyle = '#18885c';
    g.fillRect(w - 114, 10, 104, h - 20);
  }

  // Outer sign border
  g.fillStyle = pal.border;
  g.fillRect(6, 6, w - 12, 4);
  g.fillRect(6, h - 10, w - 12, 4);
  g.fillRect(6, 6, 4, h - 12);
  g.fillRect(w - 10, 6, 4, h - 12);

  // Top checker band (or hazard stripe on harbour/industrial)
  const sq = 12;
  const cols = Math.floor((w - 28) / sq);
  const ox = Math.floor((w - cols * sq) / 2);
  for (let x = 0; x < cols; x++) {
    for (let row = 0; row < 2; row++) {
      if (theme === 'industrial' || theme === 'harbour') {
        g.fillStyle = (x + row) % 2 === 0 ? pal.border : '#1c2028';
      } else if (theme === 'heritage') {
        g.fillStyle = (x + row) % 2 === 0 ? '#b84232' : '#f4ede0';
      } else {
        g.fillStyle = (x + row) % 2 === 0 ? '#f2f5fa' : '#1e232e';
      }
      g.fillRect(ox + x * sq, 14 + row * sq, sq, sq);
    }
  }

  // Divider bar
  g.fillStyle = pal.accentBar;
  g.fillRect(16, 40, w - 32, 4);

  if (typeof g.fillText === 'function') {
    g.fillStyle = pal.text;
    g.font = 'bold 30px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(pal.label, w / 2, 64);
    if (theme === 'wangan') {
      g.fillStyle = '#ffffff';
      g.font = 'bold 24px sans-serif';
      g.fillText('ETC', 62, 64);
      g.fillText('EXP', w - 62, 64);
    }
  }

  // Lower start-light housing bar + 5 individual lamp bezels
  g.fillStyle = theme === 'heritage' ? '#3a2b22' : '#18202c';
  g.fillRect(w / 2 - 154, 84, 308, 28);
  g.fillStyle = pal.accentBar;
  g.fillRect(w / 2 - 154, 84, 308, 2);
  for (let k = 0; k < 5; k++) {
    const lx = w / 2 - 120 + k * 60;
    g.fillStyle = '#0c1018';
    g.fillRect(lx - 18, 88, 36, 20);
    g.fillStyle = pal.lampFill;
    g.fillRect(lx - 11, 92, 22, 12);
  }

  // Flank lane chevrons
  g.strokeStyle = pal.border;
  g.lineWidth = 3;
  for (const cx of [44, w - 44]) {
    if (theme === 'wangan') continue;
    for (const dy of [-10, 4]) {
      g.beginPath();
      g.moveTo(cx - 12, 66 + dy);
      g.lineTo(cx, 76 + dy);
      g.lineTo(cx + 12, 66 + dy);
      g.stroke();
    }
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * Builds one of 8 bespoke Start/Finish portal structures at a sampled start `Section` (4 lightweight draw calls).
 * Always clears >= 6.0 m above the road surface and frames `gridLights` at y = 6.51 m.
 */
export function buildThemedStartGantry(p: Section, theme: RoadSurfaceTheme = 'cyber') {
  const g = new THREE.Group();
  g.position.set(p.x, p.position.y, p.z);
  g.rotation.y = Math.atan2(p.tx, p.tz);

  const leftBarrier = p.leftBarrier ? Math.abs(p.leftBarrier.offset) : p.leftWidth + 0.4;
  const rightBarrier = p.rightBarrier ? Math.abs(p.rightBarrier.offset) : p.rightWidth + 0.4;
  const leftSpan = leftBarrier + 1.3;
  const rightSpan = rightBarrier + 1.3;
  const span = leftSpan + rightSpan;
  const centre = (leftSpan - rightSpan) / 2;
  const H = theme === 'harbour' || theme === 'industrial' ? 10.6 : theme === 'heritage' ? 9.4 : 9.8;
  const lowerChordY = H - 1.15;

  const structGeos: THREE.BufferGeometry[] = [];
  const lightGeos: THREE.BufferGeometry[] = [];
  const railGeos: THREE.BufferGeometry[] = [];

  const boardW = Math.min(13.2, span * 0.5);
  const boardH = 2.45;
  const boardY = Math.max(7.35, lowerChordY - 0.22 - boardH / 2);

  // Per-theme portal 3D silhouette (vertex-colored structure so 1 draw call carries multi-tone steel/stone/wood!)
  const colMain = new THREE.Color(
    theme === 'touge' ? 0x3b4450
    : theme === 'harbour' ? 0xdca024
    : theme === 'dam' ? 0x9aa2ac
    : theme === 'metro' ? 0x38404c
    : theme === 'wangan' ? 0xd4dce6
    : theme === 'heritage' ? 0x4a3428
    : theme === 'industrial' ? 0x3e393a
    : 0x9aa8bc,
  );
  const colTrim = new THREE.Color(
    theme === 'touge' ? 0xc83228
    : theme === 'harbour' ? 0x263242
    : theme === 'dam' ? 0x424a54
    : theme === 'metro' ? 0xeab308
    : theme === 'wangan' ? 0x3c4858
    : theme === 'heritage' ? 0xcfa14e
    : theme === 'industrial' ? 0x8f462c
    : 0x627082,
  );

  // Portal columns & base plinths
  const colW = theme === 'dam' ? 1.45 : theme === 'industrial' || theme === 'harbour' ? 1.1 : theme === 'heritage' ? 0.72 : 0.82;
  for (const x of [-rightSpan, leftSpan]) {
    structGeos.push(boxColored(x, H / 2, 0, colW, H, colW, colMain));
    structGeos.push(boxColored(x, 0.35, 0, colW + 0.5, 0.7, colW + 0.5, colTrim));
    structGeos.push(boxColored(x, H - 0.85, 0, colW + 0.28, 0.44, colW + 0.28, colTrim));
    if (theme === 'harbour' || theme === 'industrial') {
      // Heavy twin-leg A-frame outer stabilizer columns
      const outX = x + Math.sign(x) * 1.15;
      structGeos.push(boxColored(outX, H * 0.48, 0, 0.55, H * 0.96, 0.72, colTrim));
      structGeos.push(boxColored((x + outX) * 0.5, H * 0.5, 0, 1.2, 0.28, 0.55, colMain));
    } else if (theme === 'dam') {
      // Stepped hydro-intake concrete buttress shoulders
      structGeos.push(boxColored(x, 2.2, 0, colW + 0.45, 4.4, colW + 0.55, colMain));
    }
  }

  // Overhead span architecture per theme
  if (theme === 'touge') {
    // Sweeping vermilion torii-inspired twin overhanging crossbeams (kasagi & nuki)
    structGeos.push(boxColored(centre, H + 0.38, 0, span + 4.4, 0.52, 0.95, colTrim));
    structGeos.push(boxColored(centre, H + 0.72, 0, span + 4.8, 0.22, 1.08, colMain));
    structGeos.push(boxColored(centre, lowerChordY, 0, span + 2.4, 0.38, 0.72, colTrim));
    for (const sx of [-rightSpan * 0.52, 0, leftSpan * 0.52]) {
      structGeos.push(boxColored(sx, H - 0.38, 0, 0.36, 1.4, 0.46, colTrim));
    }
  } else if (theme === 'wangan') {
    // Iconic Japanese Shuto ETC Toll-Plaza Canopy Arch + illuminated overhead gate bays
    structGeos.push(boxColored(centre, H + 0.25, 0, span + 2.6, 0.95, 2.8, colMain));
    structGeos.push(boxColored(centre, H - 0.35, 0, span + 2.2, 0.36, 2.4, colTrim));
    structGeos.push(boxColored(centre, lowerChordY, 0, span + 1.2, 0.32, 0.9, colMain));
    const etcPurple = glowCol(0x8852ff, 1.45);
    const etcGreen = glowCol(0x22e088, 1.45);
    for (const [gx, col] of [[centre - boardW * 0.72, etcPurple], [centre + boardW * 0.72, etcGreen]] as const) {
      if (Math.abs(gx - centre) < span * 0.46) {
        structGeos.push(boxColored(gx, boardY + 0.4, 0, 3.2, 1.2, 0.42, colTrim));
        lightGeos.push(boxColored(gx, boardY + 0.4, 0, 2.6, 0.55, 0.48, col));
      }
    }
  } else if (theme === 'heritage') {
    // Dark-cedar timber historic canal street arch with eaves roof + warm hanging chochin lanterns
    structGeos.push(boxColored(centre, H + 0.32, 0, span + 3.4, 0.42, 1.9, colMain));
    structGeos.push(boxColored(centre, H + 0.62, 0, span + 2.2, 0.28, 1.3, colTrim));
    structGeos.push(boxColored(centre, lowerChordY, 0, span + 1.4, 0.36, 0.68, colMain));
    const lanternWarm = glowCol(0xffc966, 1.45);
    const count = 4;
    for (let k = 0; k < count; k++) {
      const f = (k + 0.5) / count;
      const lx = -rightSpan + 1.6 + f * (span - 3.2);
      if (Math.abs(lx - centre) < boardW * 0.54) continue;
      structGeos.push(boxColored(lx, lowerChordY - 0.35, 0, 0.08, 0.5, 0.08, colTrim));
      lightGeos.push(boxColored(lx, lowerChordY - 0.85, 0, 0.46, 0.64, 0.46, lanternWarm));
    }
  } else if (theme === 'metro') {
    // Stepped curved-feel charcoal & gold metro concourse canopy
    structGeos.push(boxColored(centre, H + 0.15, 0, span + 2.0, 0.48, 2.2, colMain));
    structGeos.push(boxColored(centre, H + 0.48, 0, span * 0.72, 0.34, 1.6, colTrim));
    structGeos.push(boxColored(centre, lowerChordY, 0, span + 1.0, 0.32, 0.78, colMain));
  } else {
    // Truss bridge ('cyber', 'harbour', 'dam', 'industrial') with upper/lower chords & diagonal web struts
    structGeos.push(boxColored(centre, H, 0, span + 1.1, theme === 'industrial' ? 0.52 : 0.36, 0.78, colMain));
    structGeos.push(boxColored(centre, lowerChordY, 0, span + 0.9, theme === 'industrial' ? 0.44 : 0.32, 0.74, colMain));
    const bays = Math.max(6, Math.round(span / 3.0));
    const bayW = span / bays;
    const diagLen = Math.hypot(bayW * 0.88, 1.08);
    const diagAngle = Math.atan2(1.08, bayW * 0.88);
    for (let k = 1; k < bays; k++) {
      const sx = -rightSpan + bayW * k;
      structGeos.push(boxColored(sx, H - 0.575, 0, 0.18, 1.15, 0.5, colTrim));
    }
    for (let k = 0; k < bays; k++) {
      const mx = -rightSpan + bayW * (k + 0.5);
      const dir = k % 2 === 0 ? 1 : -1;
      structGeos.push(
        tintGeo(new THREE.BoxGeometry(diagLen, 0.12, 0.15).rotateZ(dir * diagAngle).translate(mx, H - 0.575, 0.23), colTrim),
      );
      structGeos.push(
        tintGeo(new THREE.BoxGeometry(diagLen, 0.12, 0.15).rotateZ(-dir * diagAngle).translate(mx, H - 0.575, -0.23), colTrim),
      );
    }
    if (theme === 'industrial' || theme === 'harbour') {
      // Overhead crane trolley box & rooftop amber/orange beacons
      structGeos.push(boxColored(centre, H + 0.55, 0, span * 0.32, 0.62, 1.25, colTrim));
      const beaconCol = glowCol(theme === 'industrial' ? 0xff5a18 : 0xffaa28, 1.6);
      for (const bx of [-rightSpan, centre, leftSpan]) {
        lightGeos.push(boxColored(bx, H + 0.72, 0, 0.44, 0.42, 0.44, beaconCol));
      }
    }
  }

  // Signboard frame & hanger brackets
  structGeos.push(boxColored(centre, boardY, 0, boardW + 0.44, boardH + 0.28, 0.28, colTrim));
  for (const hx of [centre - boardW * 0.35, centre + boardW * 0.35]) {
    structGeos.push(boxColored(hx, lowerChordY - 0.2, 0, 0.24, 0.42, 0.44, colMain));
  }

  const steelMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    color: 0xffffff,
    metalness: theme === 'heritage' || theme === 'dam' ? 0.18 : 0.52,
    roughness: theme === 'heritage' ? 0.72 : theme === 'dam' ? 0.78 : 0.36,
  });
  g.add(new THREE.Mesh(mergeGeos(structGeos, true), steelMat));

  // 2. Themed Start/Finish signboard
  const gsb = RENDER.gantrySignBrightness;
  const signMat = new THREE.MeshBasicMaterial({
    map: createThemedStartSignTexture(theme),
    color: new THREE.Color(gsb, gsb, gsb),
  });
  const sign = new THREE.Mesh(new THREE.BoxGeometry(boardW, boardH, 0.36), signMat);
  sign.position.set(centre, boardY, 0);
  g.add(sign);

  // 3. Five crisp glowing start-light pods protruding on both faces (+ theme beacons/lanterns)
  const podHex = theme === 'industrial' ? 0xff4c18 : theme === 'heritage' ? 0xff9436 : 0xff2846;
  const redCol = glowCol(podHex, 1.55);
  const podY = boardY - boardH * 0.265;
  for (let k = 0; k < 5; k++) {
    const lx = centre + ((k - 2) * (boardW * 60)) / 512;
    lightGeos.push(boxColored(lx, podY, 0, boardW * 0.048, 0.24, 0.44, redCol));
  }
  g.add(new THREE.Mesh(mergeGeos(lightGeos, true), new THREE.MeshBasicMaterial({ vertexColors: true })));

  // 4. Theme-specific accent rail along columns & flanking wings (warm brass on heritage, gold on metro, amber on dam/industrial, cyan/magenta on cyber)
  const railLeftHex =
    theme === 'touge' ? 0xff4c3b
    : theme === 'harbour' ? 0xf5a623
    : theme === 'dam' ? 0xffa638
    : theme === 'metro' ? 0xeab308
    : theme === 'wangan' ? 0x7c4dff
    : theme === 'heritage' ? 0xffc66e
    : theme === 'industrial' ? 0xff6a1c
    : 0x00e8ff;
  const railRightHex =
    theme === 'touge' ? 0xf4f7fb
    : theme === 'harbour' ? 0x46b8d4
    : theme === 'dam' ? 0x70d8ec
    : theme === 'metro' ? 0xfff0c2
    : theme === 'wangan' ? 0x22e088
    : theme === 'heritage' ? 0xffc66e
    : theme === 'industrial' ? 0xffbe2e
    : 0xff36c6;

  railGeos.push(
    boxColored(leftSpan - colW * 0.55, H * 0.46, 0, 0.07, H * 0.72, 0.12, new THREE.Color(railLeftHex)),
    boxColored(-rightSpan + colW * 0.55, H * 0.46, 0, 0.07, H * 0.72, 0.12, new THREE.Color(railRightHex)),
  );
  const wingGap = boardW / 2 + 0.3;
  const leftWingStart = centre + wingGap;
  const leftWingEnd = leftSpan - 0.45;
  if (leftWingEnd - leftWingStart > 0.4) {
    railGeos.push(
      boxColored((leftWingStart + leftWingEnd) / 2, lowerChordY - 0.22, 0, leftWingEnd - leftWingStart, 0.1, 0.14, new THREE.Color(railLeftHex)),
    );
  }
  const rightWingStart = -rightSpan + 0.45;
  const rightWingEnd = centre - wingGap;
  if (rightWingEnd - rightWingStart > 0.4) {
    railGeos.push(
      boxColored((rightWingStart + rightWingEnd) / 2, lowerChordY - 0.22, 0, rightWingEnd - rightWingStart, 0.1, 0.14, new THREE.Color(railRightHex)),
    );
  }
  const wg = RENDER.wallNeonGlow;
  const railMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    color: new THREE.Color(wg, wg, wg),
    visible: wg > 0.01,
  });
  g.add(new THREE.Mesh(mergeGeos(railGeos, true), railMat));

  return { group: g, signMat, railMat };
}
