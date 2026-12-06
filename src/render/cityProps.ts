// Reusable daytime city prop materials, procedural sign atlases, and instanced box geometries:
//  1) Green overhead highway gantry signboards (directional arrows, route shields, district names)
//  2) Translucent futuristic holographic street-front & blade signs (Reference-1 arcade aesthetic)
// Decoupled from city.ts's temporary flat-route placer so the future 3D city circuit can reuse them.
import * as THREE from 'three';
import { RENDER } from './renderConfig';
import { seeded } from './buildingMaterials';

export type PropVariant = 0 | 1 | 2 | 3;

const VARIANT_QUADS: readonly (readonly [number, number])[] = [
  [0.0, 0.0],
  [0.5, 0.0],
  [0.0, 0.5],
  [0.5, 0.5],
] as const;

/** Creates a unit box geometry carrying a per-instance `aVariant` (vec2 atlas quadrant) attribute. */
export function createVariantBoxGeometry(variants: PropVariant[]) {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const data = new Float32Array(Math.max(1, variants.length) * 2);
  for (let i = 0; i < variants.length; i++) {
    const q = VARIANT_QUADS[variants[i]];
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
  arrow2: 'up' | 'diag';
}

const GANTRY_COPY: readonly GantryCopy[] = [
  { route: '01', line1: 'SKYLINE DIST', dist1: '1.4 MI', line2: 'DOWNTOWN LOOP', arrow2: 'diag' },
  { route: '07', line1: 'HARBOR EXPY', dist1: '2.1 MI', line2: 'BAYVIEW DR', arrow2: 'diag' },
  { route: '42', line1: 'MIDTOWN CTR', dist1: '0.8 MI', line2: 'CIVIC PLAZA', arrow2: 'up' },
  { route: '88', line1: 'METRO RING', dist1: '3.2 MI', line2: 'WATERFRONT', arrow2: 'diag' },
];

function drawArrow(g: CanvasRenderingContext2D, cx: number, cy: number, size: number, diag: boolean) {
  g.save();
  g.translate(cx, cy);
  if (diag) g.rotate(Math.PI / 4);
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
  // Classic highway emerald green backing with subtle top-to-bottom sunlit gradient
  const grad = g.createLinearGradient(ox, oy, ox, oy + h);
  grad.addColorStop(0, '#18755b');
  grad.addColorStop(1, '#125e49');
  g.fillStyle = grad;
  g.fillRect(ox, oy, w, h);

  // Crisp white rounded highway sign border
  g.strokeStyle = '#f2f7fb';
  g.lineWidth = 8;
  g.strokeRect(ox + 14, oy + 14, w - 28, h - 28);

  // Subtle horizontal divider separating primary and exit destinations
  g.fillStyle = 'rgba(242, 247, 251, 0.35)';
  g.fillRect(ox + 28, oy + h * 0.54, w - 56, 3);

  // Route shield badge (top-left)
  g.fillStyle = '#f4f8fc';
  g.fillRect(ox + 34, oy + 38, 68, 56);
  g.fillStyle = '#125e49';
  g.fillRect(ox + 39, oy + 43, 58, 12);
  g.fillStyle = '#0e362c';
  g.font = 'bold 30px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(copy.route, ox + 68, oy + 76);

  // Row 1 destination + distance
  g.fillStyle = '#f6faff';
  g.font = 'bold 34px sans-serif';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText(copy.line1, ox + 118, oy + 68);
  g.font = 'bold 26px sans-serif';
  g.textAlign = 'right';
  g.fillStyle = '#d8f4ea';
  g.fillText(copy.dist1, ox + w - 34, oy + 68);

  // Row 2 exit destination + directional lane arrow
  drawArrow(g, ox + 68, oy + h * 0.77, 22, copy.arrow2 === 'diag');
  g.fillStyle = '#f6faff';
  g.font = 'bold 31px sans-serif';
  g.textAlign = 'left';
  g.fillText(copy.line2, ox + 118, oy + h * 0.77);

  // Subtle top-right forward chevron arrow
  drawArrow(g, ox + w - 54, oy + h * 0.77, 18, false);
}

function gantrySignAtlasTexture() {
  const tw = 512;
  const th = 256;
  const c = document.createElement('canvas');
  c.width = tw * 2;
  c.height = th * 2;
  const g = c.getContext('2d')!;

  // WebGL flipY=true maps bottom canvas half (y=th..2*th) to UV v=0..0.5
  paintGantryTile(g, 0, th, tw, th, GANTRY_COPY[0]);    // (0.0, 0.0)
  paintGantryTile(g, tw, th, tw, th, GANTRY_COPY[1]);   // (0.5, 0.0)
  paintGantryTile(g, 0, 0, tw, th, GANTRY_COPY[2]);     // (0.0, 0.5)
  paintGantryTile(g, tw, 0, tw, th, GANTRY_COPY[3]);    // (0.5, 0.5)

  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ---- 2. Reference-1 Translucent Holographic Street Signage (2×2 atlas, 1024×1024) ---------------

function paintHoloTile(g: CanvasRenderingContext2D, ox: number, oy: number, s: number, variant: number, rnd: () => number) {
  // Translucent dark cyber-tinted glass backing so sunlit architecture shows subtly behind the hologram
  g.fillStyle = 'rgba(14, 28, 46, 0.62)';
  g.fillRect(ox, oy, s, s);

  // Fine holographic scanlines + subtle vertical technical grid
  g.fillStyle = 'rgba(255, 255, 255, 0.055)';
  for (let y = 16; y < s - 16; y += 12) {
    g.fillRect(ox + 16, oy + y, s - 32, 2.5);
  }

  // Crisp glowing outer vector border + inner telemetry hairline
  g.strokeStyle = 'rgba(255, 255, 255, 0.98)';
  g.lineWidth = 14;
  g.strokeRect(ox + 16, oy + 16, s - 32, s - 32);

  g.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  g.lineWidth = 4;
  g.strokeRect(ox + 34, oy + 34, s - 68, s - 68);

  // Heavy structural corner lock brackets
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

  g.fillStyle = 'rgba(255, 255, 255, 0.95)';
  g.strokeStyle = 'rgba(255, 255, 255, 0.95)';
  g.lineCap = 'square';
  g.lineJoin = 'miter';

  if (variant === 0) {
    // Landscape / pylon: triple layered speed chevrons + micro-tick header/footer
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
    // Landscape: sharp futuristic wedge-car wireframe + segmented telemetry bars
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
    // Speed lines & segmented telemetry bars
    g.fillRect(ox + 68, oy + 76, 140, 12);
    g.fillRect(ox + 224, oy + 76, 86, 12);
    for (let k = 0; k < 6; k++) {
      g.fillRect(ox + 74 + k * 62, oy + s - 122, 44, 18 + Math.floor(rnd() * 18));
    }
  } else if (variant === 2) {
    // Tall Neo-Tokyo vertical blade: stacked bold upward chevrons + side tick rails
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
    // Crisp technical telemetry bars top & bottom
    g.fillRect(ox + 74, oy + 58, s - 148, 16);
    for (let k = 0; k < 4; k++) {
      g.fillRect(ox + 74 + k * 92, oy + s - 96, 68, 22);
    }
    for (let y = 84; y < s - 110; y += 26) {
      g.fillRect(ox + 48, oy + y, 16, 8);
      g.fillRect(ox + s - 64, oy + y, 16, 8);
    }
  } else {
    // Tall Neo-Tokyo vertical blade: isometric wireframe hexagon/cube emblem + stacked cyber-glyph bars
    const cx = ox + s * 0.5;
    const cy = oy + s * 0.5;
    const R = 98;
    // Outer hexagon + internal isometric cube edges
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
    // Stacked geometric equalizer bars above & below emblem (clean abstract Neo-Tokyo signage)
    for (let r = 0; r < 3; r++) {
      const yt = oy + 62 + r * 30;
      const yb = oy + s - 144 + r * 30;
      const wt = (s - 156) * (0.45 + ((r * 31 + 20) % 55) / 100);
      const wb = (s - 156) * (0.55 + ((r * 43 + 15) % 45) / 100);
      g.fillRect(ox + 78, yt, wt, 16);
      g.fillRect(ox + s - 78 - 54, yt, 54, 16);
      g.fillRect(ox + 78, yb, wb, 16);
    }
  }
}

function streetSignAtlasTexture() {
  const tile = 512;
  const c = document.createElement('canvas');
  c.width = c.height = tile * 2;
  const g = c.getContext('2d')!;
  const rnd = seeded(23);

  paintHoloTile(g, 0, tile, tile, 0, rnd);     // (0.0, 0.0)
  paintHoloTile(g, tile, tile, tile, 1, rnd);  // (0.5, 0.0)
  paintHoloTile(g, 0, 0, tile, 2, rnd);        // (0.0, 0.5)
  paintHoloTile(g, tile, 0, tile, 3, rnd);     // (0.5, 0.5)

  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function createCityPropMaterials() {
  // 1. Overhead green highway gantry signs (textured on ±Z driver-facing sides; solid green metal on edges)
  const gantryUniforms = {
    uGantryBright: { value: RENDER.gantrySignBrightness },
  };
  const gantrySign = new THREE.MeshBasicMaterial({ map: gantrySignAtlasTexture() });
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
        vSignUv = aVariant + (0.004 + uv * 0.492);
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
            // Solid dark highway-green frame edge on sides/top/bottom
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

  // 2. Translucent Reference-1 holographic street-front & blade signage
  const signUniforms = {
    uSignBright: { value: RENDER.signBrightness },
  };
  const streetSign = new THREE.MeshBasicMaterial({
    map: streetSignAtlasTexture(),
    transparent: true,
    depthWrite: false,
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
        vSignUv = aVariant + (0.004 + uv * 0.492);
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
        // Bright graphic lines & borders carry HDR neon glow; dark glass backing stays translucent & readable
        float luma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        float graphic = smoothstep(0.18, 0.65, luma);
        vec3 glassBg = mix(vec3(0.04, 0.08, 0.14), tint * 0.28, 0.55);
        vec3 neonInk = mix(tint, vec3(1.0), 0.22) * uSignBright;
        diffuseColor.rgb = mix(glassBg, neonInk, graphic);
        diffuseColor.a = mix(0.56, 0.95, graphic);`,
      );
  };

  return {
    gantryUniforms,
    signUniforms,
    gantrySign,
    streetSign,
  };
}

export type CityPropMaterials = ReturnType<typeof createCityPropMaterials>;

/** Pushes live signage & gantry brightness values from RENDER without rebuilding. */
export function updateCityPropMaterials(props: CityPropMaterials) {
  props.gantryUniforms.uGantryBright.value = RENDER.gantrySignBrightness;
  props.signUniforms.uSignBright.value = RENDER.signBrightness;
}
