// Reusable daytime city prop materials, procedural sign atlases, and instanced box/curved geometries:
//  1) Green overhead highway gantry signboards (2×2 atlas: directional arrows, route shields, districts)
//  2) Translucent futuristic holographic street, blade, corner-chevron & curved media signs (4×2 = 8 variants)
// Decoupled from city.ts's flat-route placer so future 3D city circuits can reuse them directly.
import * as THREE from 'three';
import { RENDER } from './renderConfig';
import { seeded } from './buildingMaterials';

export type GantryVariant = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type PropVariant = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

const GANTRY_QUADS: readonly (readonly [number, number])[] = [
  [0.0, 0.0],  // 0: SKYLINE DIST / DOWNTOWN LOOP (legacy/test unchanged)
  [0.25, 0.0], // 1: HARBOR EXPY / BAYVIEW DR (legacy/test unchanged)
  [0.5, 0.0],  // 2: MIDTOWN CTR / CIVIC PLAZA (legacy/test unchanged)
  [0.75, 0.0], // 3: METRO RING / WATERFRONT (legacy/test unchanged)
  [0.0, 0.5],  // 4: M6 SHARP RIGHT -> AKIBA WEST / CIVIC
  [0.25, 0.5], // 5: M6 SHARP LEFT -> CIRCUIT / AKIBA NORTH (J2 fork)
  [0.5, 0.5],  // 6: M6 HIGHWAY ON-RAMP -> SHUTO SKYWAY / BAY TUNNEL
  [0.75, 0.5], // 7: M6 HAIRPIN / WATERFRONT -> PIER 7 / SHINKAI BLVD
] as const;

const HOLO_QUADS: readonly (readonly [number, number])[] = [
  [0.0, 0.0],  // 0: Landscape triple speed chevrons
  [0.25, 0.0], // 1: Landscape wedge-car wireframe + telemetry
  [0.5, 0.0],  // 2: Tall vertical stacked upward chevrons
  [0.75, 0.0], // 3: Tall isometric hexagon/cube emblem + cyber-glyph bars
  [0.0, 0.5],  // 4: Bold directional corner-warning triple chevron (hairpins / sharp turns!)
  [0.25, 0.5], // 5: Tall Akihabara stacked geometric katakana-block neon bars
  [0.5, 0.5],  // 6: Wide circular cyber-gauge emblem + speed bars (commercial billboards)
  [0.75, 0.5], // 7: Diagonal metro-district badge + segmented telemetry matrix
] as const;

/** Creates a unit box geometry carrying a per-instance `aVariant` (vec2 2×2 gantry atlas quadrant). */
export function createGantryBoxGeometry(variants: GantryVariant[]) {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const data = new Float32Array(Math.max(1, variants.length) * 2);
  for (let i = 0; i < variants.length; i++) {
    const q = GANTRY_QUADS[variants[i]];
    data[i * 2] = q[0];
    data[i * 2 + 1] = q[1];
  }
  geo.setAttribute('aVariant', new THREE.InstancedBufferAttribute(data, 2));
  return geo;
}

/** Creates a unit box geometry carrying a per-instance `aVariant` (vec2 4×2 holo atlas tile). */
export function createVariantBoxGeometry(variants: PropVariant[]) {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const data = new Float32Array(Math.max(1, variants.length) * 2);
  for (let i = 0; i < variants.length; i++) {
    const q = HOLO_QUADS[variants[i]];
    data[i * 2] = q[0];
    data[i * 2 + 1] = q[1];
  }
  geo.setAttribute('aVariant', new THREE.InstancedBufferAttribute(data, 2));
  return geo;
}

/**
 * Unit 90° curved wrap-around corner holographic billboard (`[-0.5, 0.5]^3`, 8 smooth vertical segments)
 * compatible with `propMaterials.streetSign`.
 */
export function createCurvedBillboardGeometry(variants: PropVariant[], segs = 8) {
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const r = 0.5;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const a = -Math.PI * 0.25 + t * Math.PI * 0.5; // -45° .. +45° arc wrapping a corner
    const x = Math.sin(a) * r;
    const z = Math.cos(a) * r;
    const nx = Math.sin(a);
    const nz = Math.cos(a);
    pos.push(x, -0.5, z, x, 0.5, z);
    norm.push(nx, 0, nz, nx, 0, nz);
    uv.push(t, 0, t, 1);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    idx.push(a, a + 2, a + 3, a, a + 3, a + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);

  const data = new Float32Array(Math.max(1, variants.length) * 2);
  for (let i = 0; i < variants.length; i++) {
    const q = HOLO_QUADS[variants[i]];
    data[i * 2] = q[0];
    data[i * 2 + 1] = q[1];
  }
  geo.setAttribute('aVariant', new THREE.InstancedBufferAttribute(data, 2));
  return geo;
}

// ---- 1. Green Highway Gantry Signboards (2×2 atlas, 1024×512) -----------------------------------

interface GantryCopy {
  route: string;
  line1: string;
  dist1: string;
  line2: string;
  arrow2: 'up' | 'diag' | 'right' | 'left' | 'hairpin';
}

const GANTRY_COPY: readonly GantryCopy[] = [
  { route: '01', line1: 'SKYLINE DIST', dist1: '1.4 MI', line2: 'DOWNTOWN LOOP', arrow2: 'diag' },
  { route: '07', line1: 'HARBOR EXPY', dist1: '2.1 MI', line2: 'BAYVIEW DR', arrow2: 'diag' },
  { route: '42', line1: 'MIDTOWN CTR', dist1: '0.8 MI', line2: 'CIVIC PLAZA', arrow2: 'up' },
  { route: '88', line1: 'METRO RING', dist1: '3.2 MI', line2: 'WATERFRONT', arrow2: 'diag' },
  { route: 'J1', line1: 'AKIBA WEST', dist1: 'TURN R', line2: 'CIVIC CROSS', arrow2: 'right' },
  { route: 'J2', line1: 'CIRCUIT NORTH', dist1: 'TURN L', line2: 'MIDTOWN BYPASS', arrow2: 'left' },
  { route: 'E1', line1: 'SHUTO SKYWAY', dist1: 'RAMP', line2: 'BAY TUNNEL', arrow2: 'diag' },
  { route: 'P7', line1: 'PIER 7 HAIRPIN', dist1: '180°', line2: 'SHINKAI BLVD', arrow2: 'hairpin' },
];

function drawArrow(g: CanvasRenderingContext2D, cx: number, cy: number, size: number, kind: GantryCopy['arrow2'] | boolean) {
  g.save();
  g.translate(cx, cy);
  if (kind === true || kind === 'diag') g.rotate(Math.PI / 4);
  else if (kind === 'right') g.rotate(Math.PI / 2);
  else if (kind === 'left') g.rotate(-Math.PI / 2);
  else if (kind === 'hairpin') g.rotate(-Math.PI * 0.75);
  g.fillStyle = '#f4f8fc';
  g.beginPath();
  g.moveTo(0, -size);
  g.lineTo(size * 0.72, -size * 0.15);
  g.lineTo(size * 0.28, -size * 0.15);
  g.lineTo(size * 0.28, size * 0.85);
  g.lineTo(-size * 0.28, size * 0.85);
  g.lineTo(-size * 0.28, -size * 0.15);
  g.lineTo(-size * 0.72, -size * 0.15);
  g.closePath();
  g.fill();
  g.restore();
}

function paintGantryTile(g: CanvasRenderingContext2D, ox: number, oy: number, w: number, h: number, copy: GantryCopy) {
  const grad = g.createLinearGradient(ox, oy, ox, oy + h);
  grad.addColorStop(0, '#18755b');
  grad.addColorStop(1, '#125e49');
  g.fillStyle = grad;
  g.fillRect(ox, oy, w, h);

  g.strokeStyle = '#f2f7fb';
  g.lineWidth = 8;
  g.strokeRect(ox + 14, oy + 14, w - 28, h - 28);

  g.fillStyle = 'rgba(242, 247, 251, 0.35)';
  g.fillRect(ox + 28, oy + h * 0.54, w - 56, 3);

  g.fillStyle = '#f4f8fc';
  g.fillRect(ox + 34, oy + 38, 68, 56);
  g.fillStyle = '#125e49';
  g.fillRect(ox + 39, oy + 43, 58, 12);
  g.fillStyle = '#0e362c';
  g.font = 'bold 30px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(copy.route, ox + 68, oy + 76);

  g.fillStyle = '#f6faff';
  g.font = 'bold 34px sans-serif';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText(copy.line1, ox + 118, oy + 68);
  g.font = 'bold 26px sans-serif';
  g.textAlign = 'right';
  g.fillStyle = '#d8f4ea';
  g.fillText(copy.dist1, ox + w - 34, oy + 68);

  drawArrow(g, ox + 68, oy + h * 0.77, 22, copy.arrow2);
  g.fillStyle = '#f6faff';
  g.font = 'bold 31px sans-serif';
  g.textAlign = 'left';
  g.fillText(copy.line2, ox + 118, oy + h * 0.77);

  drawArrow(g, ox + w - 54, oy + h * 0.77, 18, false);
}

function gantrySignAtlasTexture() {
  const tw = 512;
  const th = 256;
  const c = document.createElement('canvas');
  c.width = tw * 4;  // 2048×512 (4×2 = 8 variants; 0–3 match legacy 2×2 identically)
  c.height = th * 2;
  const g = c.getContext('2d')!;

  // Bottom row (oy = th) maps to UV v = 0..0.5; top row (oy = 0) maps to UV v = 0.5..1.0
  paintGantryTile(g, 0, th, tw, th, GANTRY_COPY[0]);
  paintGantryTile(g, tw, th, tw, th, GANTRY_COPY[1]);
  paintGantryTile(g, tw * 2, th, tw, th, GANTRY_COPY[2]);
  paintGantryTile(g, tw * 3, th, tw, th, GANTRY_COPY[3]);
  paintGantryTile(g, 0, 0, tw, th, GANTRY_COPY[4]);
  paintGantryTile(g, tw, 0, tw, th, GANTRY_COPY[5]);
  paintGantryTile(g, tw * 2, 0, tw, th, GANTRY_COPY[6]);
  paintGantryTile(g, tw * 3, 0, tw, th, GANTRY_COPY[7]);

  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ---- 2. Translucent Holographic Street, Blade & Chevron Signage (4×2 atlas, 2048×1024) ----------

function paintHoloTile(g: CanvasRenderingContext2D, ox: number, oy: number, s: number, variant: number, rnd: () => number) {
  g.fillStyle = 'rgba(14, 28, 46, 0.62)';
  g.fillRect(ox, oy, s, s);

  // Subtle holographic scanlines
  g.fillStyle = 'rgba(255, 255, 255, 0.055)';
  for (let y = 16; y < s - 16; y += 12) {
    g.fillRect(ox + 16, oy + y, s - 32, 2.5);
  }

  // Outer vector border (except variant 4 corner chevron which uses bold open floating arrows!)
  if (variant !== 4) {
    g.strokeStyle = 'rgba(255, 255, 255, 0.98)';
    g.lineWidth = 14;
    g.strokeRect(ox + 16, oy + 16, s - 32, s - 32);

    g.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    g.lineWidth = 4;
    g.strokeRect(ox + 34, oy + 34, s - 68, s - 68);

    g.fillStyle = '#ffffff';
    const bk = 46;
    for (const [cx, cy, dx, dy] of [
      [ox + 10, oy + 10, 1, 1],
      [ox + s - 10, oy + 10, -1, 1],
      [ox + 10, oy + s - 10, 1, -1],
      [ox + s - 10, oy + s - 10, -1, -1],
    ]) {
      g.fillRect(cx, cy, dx * bk, dy * 10);
      g.fillRect(cx, cy, dx * 10, dy * bk);
    }
  }

  g.fillStyle = 'rgba(255, 255, 255, 0.96)';
  g.strokeStyle = 'rgba(255, 255, 255, 0.96)';
  g.lineCap = 'square';
  g.lineJoin = 'miter';

  if (variant === 0) {
    g.fillRect(ox + 60, oy + 66, s - 120, 18);
    for (let k = 0; k < 3; k++) {
      const cx = ox + 132 + k * 96;
      const cy = oy + s * 0.54;
      g.lineWidth = 22;
      g.beginPath();
      g.moveTo(cx - 34, cy - 86);
      g.lineTo(cx + 36, cy);
      g.lineTo(cx - 34, cy + 86);
      g.stroke();
    }
    for (let k = 0; k < 7; k++) {
      g.fillRect(ox + 64 + k * 54, oy + s - 92, 36, 16);
    }
  } else if (variant === 1) {
    g.lineWidth = 14;
    g.beginPath();
    g.moveTo(ox + 76, oy + s * 0.58);
    g.lineTo(ox + 136, oy + s * 0.42);
    g.lineTo(ox + 206, oy + s * 0.33);
    g.lineTo(ox + 342, oy + s * 0.33);
    g.lineTo(ox + 412, oy + s * 0.45);
    g.lineTo(ox + 436, oy + s * 0.58);
    g.closePath();
    g.stroke();
    g.beginPath();
    g.arc(ox + 156, oy + s * 0.6, 30, 0, Math.PI * 2);
    g.arc(ox + 358, oy + s * 0.6, 30, 0, Math.PI * 2);
    g.stroke();
    g.fillRect(ox + 68, oy + 76, 140, 12);
    g.fillRect(ox + 224, oy + 76, 86, 12);
    for (let k = 0; k < 6; k++) {
      g.fillRect(ox + 74 + k * 62, oy + s - 122, 44, 18 + Math.floor(rnd() * 18));
    }
  } else if (variant === 2) {
    const cx = ox + s * 0.5;
    for (let k = 0; k < 4; k++) {
      const cy = oy + 128 + k * 78;
      g.lineWidth = 22;
      g.beginPath();
      g.moveTo(cx - 124, cy + 36);
      g.lineTo(cx, cy - 32);
      g.lineTo(cx + 124, cy + 36);
      g.stroke();
    }
    g.fillRect(ox + 74, oy + 58, s - 148, 16);
    for (let k = 0; k < 4; k++) {
      g.fillRect(ox + 74 + k * 92, oy + s - 96, 68, 22);
    }
    for (let y = 84; y < s - 110; y += 26) {
      g.fillRect(ox + 48, oy + y, 16, 8);
      g.fillRect(ox + s - 64, oy + y, 16, 8);
    }
  } else if (variant === 3) {
    const cx = ox + s * 0.5;
    const cy = oy + s * 0.5;
    const R = 98;
    g.lineWidth = 14;
    g.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 3;
      const px = cx + Math.cos(a) * R;
      const py = cy + Math.sin(a) * R;
      if (k === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
    g.stroke();
    g.lineWidth = 10;
    for (const k of [0, 2, 4]) {
      const a = -Math.PI / 2 + (k * Math.PI) / 3;
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
      g.stroke();
    }
    for (let r = 0; r < 3; r++) {
      const yt = oy + 62 + r * 30;
      const yb = oy + s - 144 + r * 30;
      const wt = (s - 156) * (0.45 + ((r * 31 + 20) % 55) / 100);
      const wb = (s - 156) * (0.55 + ((r * 43 + 15) % 45) / 100);
      g.fillRect(ox + 78, yt, wt, 16);
      g.fillRect(ox + s - 78 - 54, yt, 54, 16);
      g.fillRect(ox + 78, yb, wb, 16);
    }
  } else if (variant === 4) {
    // Bold floating holographic corner-warning triple chevron (Reference 1 & 2 turn cue!)
    g.fillStyle = 'rgba(10, 22, 38, 0.25)';
    g.fillRect(ox, oy, s, s);
    g.lineWidth = 36;
    for (let k = 0; k < 3; k++) {
      const cx = ox + 110 + k * 130;
      const cy = oy + s * 0.5;
      g.beginPath();
      g.moveTo(cx - 56, cy - 155);
      g.lineTo(cx + 64, cy);
      g.lineTo(cx - 56, cy + 155);
      g.stroke();
    }
  } else if (variant === 5) {
    // Tall Akihabara stacked geometric katakana-block neon glyphs
    for (let k = 0; k < 5; k++) {
      const gy = oy + 58 + k * 82;
      g.lineWidth = 14;
      g.strokeRect(ox + 84, gy, s - 168, 56);
      // Clean abstract geometric strokes inside each character block
      const m = k % 3;
      if (m === 0) {
        g.fillRect(ox + 110, gy + 16, s - 220, 12);
        g.fillRect(ox + s * 0.5 - 8, gy + 16, 16, 30);
      } else if (m === 1) {
        g.fillRect(ox + 110, gy + 14, 14, 30);
        g.fillRect(ox + 144, gy + 14, s - 254, 12);
        g.fillRect(ox + 144, gy + 34, s - 280, 12);
      } else {
        g.fillRect(ox + 110, gy + 14, s - 220, 10);
        g.fillRect(ox + 130, gy + 34, s - 260, 12);
      }
    }
  } else if (variant === 6) {
    // Wide commercial billboard: glowing circular cyber-gauge emblem + horizontal telemetry bars
    const cx = ox + s * 0.34;
    const cy = oy + s * 0.5;
    g.lineWidth = 18;
    g.beginPath();
    g.arc(cx, cy, 105, Math.PI * 0.25, Math.PI * 1.85);
    g.stroke();
    g.lineWidth = 10;
    g.beginPath();
    g.arc(cx, cy, 66, 0, Math.PI * 1.5);
    g.stroke();
    for (let k = 0; k < 5; k++) {
      const bw = 120 + ((k * 37) % 80);
      g.fillRect(ox + s * 0.56, oy + 122 + k * 56, bw, 22);
    }
  } else {
    // Diagonal metro-district badge + segmented spectrum matrix
    g.lineWidth = 16;
    g.beginPath();
    g.moveTo(ox + 72, oy + 170);
    g.lineTo(ox + 180, oy + 72);
    g.lineTo(ox + s - 72, oy + 72);
    g.lineTo(ox + s - 72, oy + 210);
    g.lineTo(ox + 72, oy + 210);
    g.closePath();
    g.stroke();
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 6; c++) {
        if ((r + c * 2) % 3 !== 0) {
          g.fillRect(ox + 76 + c * 60, oy + 250 + r * 48, 44, 28);
        }
      }
    }
  }
}

function streetSignAtlasTexture() {
  const tile = 512;
  const c = document.createElement('canvas');
  c.width = tile * 4;  // 2048×1024 (4×2 = 8 holographic variants)
  c.height = tile * 2;
  const g = c.getContext('2d')!;
  const rnd = seeded(23);

  // Canvas Y=0 is top; WebGL flipY=true maps bottom half (oy=512) to UV v=0..0.5, top half (oy=0) to v=0.5..1.0
  paintHoloTile(g, 0, tile, tile, 0, rnd);        // (0.00, 0.0)
  paintHoloTile(g, tile, tile, tile, 1, rnd);     // (0.25, 0.0)
  paintHoloTile(g, tile * 2, tile, tile, 2, rnd); // (0.50, 0.0)
  paintHoloTile(g, tile * 3, tile, tile, 3, rnd); // (0.75, 0.0)
  paintHoloTile(g, 0, 0, tile, 4, rnd);           // (0.00, 0.5) corner chevron
  paintHoloTile(g, tile, 0, tile, 5, rnd);        // (0.25, 0.5) katakana blocks
  paintHoloTile(g, tile * 2, 0, tile, 6, rnd);    // (0.50, 0.5) circular cyber gauge
  paintHoloTile(g, tile * 3, 0, tile, 7, rnd);    // (0.75, 0.5) district matrix

  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function createCityPropMaterials() {
  const gantryTex = gantrySignAtlasTexture();
  const streetTex = streetSignAtlasTexture();

  // 1. Overhead green highway gantry signs (2×2 atlas)
  const gantryUniforms = {
    uGantryBright: { value: RENDER.gantrySignBrightness },
  };
  const gantrySign = new THREE.MeshBasicMaterial({ map: gantryTex });
  gantrySign.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, gantryUniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aVariant;
        varying vec2 vSignUv;
        varying float vFrontFace;`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vSignUv = aVariant + vec2(0.002, 0.004) + uv * vec2(0.246, 0.492);
        vFrontFace = step(0.5, abs(normal.z));`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uGantryBright;
        varying vec2 vSignUv;
        varying float vFrontFace;`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          if (vFrontFace > 0.5) {
            diffuseColor *= texture2D(map, vSignUv);
          } else {
            diffuseColor.rgb *= vec3(0.03, 0.14, 0.10);
          }
        #endif`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb *= uGantryBright;`,
      );
  };

  // 2. Translucent Reference-1/2 holographic street, blade, curved billboard & corner-chevron signage (4×2 atlas)
  const signUniforms = {
    uSignBright: { value: RENDER.signBrightness },
  };
  const streetSign = new THREE.MeshBasicMaterial({
    map: streetTex,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  streetSign.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, signUniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aVariant;
        varying vec2 vSignUv;
        varying float vTopBottom;`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vSignUv = aVariant + vec2(0.002, 0.004) + uv * vec2(0.246, 0.492);
        vTopBottom = step(0.5, abs(normal.y));`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uSignBright;
        varying vec2 vSignUv;
        varying float vTopBottom;`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          if (vTopBottom > 0.5) {
            diffuseColor = vec4(0.85, 0.92, 1.0, 0.72);
          } else {
            diffuseColor *= texture2D(map, vSignUv);
          }
        #endif`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 tint = vec3(1.0);
        #ifdef USE_COLOR
          tint = vColor.rgb;
        #endif
        float luma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        float graphic = smoothstep(0.18, 0.65, luma);
        vec3 glassBg = mix(vec3(0.04, 0.08, 0.14), tint * 0.28, 0.55);
        vec3 neonInk = mix(tint, vec3(1.0), 0.22) * uSignBright;
        diffuseColor.rgb = mix(glassBg, neonInk, graphic);
        diffuseColor.a = mix(diffuseColor.a * 0.78, 0.96, graphic);`,
      );
  };

  return {
    gantryUniforms,
    signUniforms,
    gantrySign,
    streetSign,
    dispose() {
      gantryTex.dispose();
      streetTex.dispose();
      gantrySign.dispose();
      streetSign.dispose();
    },
  };
}

export type CityPropMaterials = ReturnType<typeof createCityPropMaterials>;

/** Pushes live signage & gantry brightness values from RENDER without rebuilding. */
export function updateCityPropMaterials(props: CityPropMaterials) {
  props.gantryUniforms.uGantryBright.value = RENDER.gantrySignBrightness;
  props.signUniforms.uSignBright.value = RENDER.signBrightness;
}
