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
  // Translucent dark cyber-tinted glass backing (alpha ~0.58) so the sunlit facade shows subtly behind it
  g.fillStyle = 'rgba(18, 36, 56, 0.58)';
  g.fillRect(ox, oy, s, s);

  // Subtle horizontal scanlines inside the hologram
  g.fillStyle = 'rgba(255, 255, 255, 0.06)';
  for (let y = 18; y < s - 18; y += 14) {
    g.fillRect(ox + 16, oy + y, s - 32, 3);
  }

  // Luminous crisp outer border frame (white in atlas → tinted per instance by neon vColor)
  g.strokeStyle = 'rgba(255, 255, 255, 0.96)';
  g.lineWidth = 14;
  g.strokeRect(ox + 16, oy + 16, s - 32, s - 32);

  // Thin inner accent frame
  g.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  g.lineWidth = 4;
  g.strokeRect(ox + 34, oy + 34, s - 68, s - 68);

  // Bold corner brackets
  g.fillStyle = '#ffffff';
  const bk = 44;
  for (const [cx, cy, dx, dy] of [
    [ox + 10, oy + 10, 1, 1],
    [ox + s - 10, oy + 10, -1, 1],
    [ox + 10, oy + s - 10, 1, -1],
    [ox + s - 10, oy + s - 10, -1, -1],
  ]) {
    g.fillRect(cx, cy, dx * bk, dy * 10);
    g.fillRect(cx, cy, dx * 10, dy * bk);
  }

  // Variant-specific stylized futuristic graphic emblem (no copyrighted copy; pure clean shapes)
  g.fillStyle = 'rgba(255, 255, 255, 0.94)';
  g.strokeStyle = 'rgba(255, 255, 255, 0.94)';
  if (variant === 0) {
    // Triple futuristic speed chevrons + clean header bar (Reference 1 street-edge vibe)
    g.fillRect(ox + 64, oy + 72, s - 128, 22);
    for (let k = 0; k < 3; k++) {
      const cx = ox + 130 + k * 96;
      const cy = oy + s * 0.56;
      g.lineWidth = 22;
      g.beginPath();
      g.moveTo(cx - 34, cy - 82);
      g.lineTo(cx + 34, cy);
      g.lineTo(cx - 34, cy + 82);
      g.stroke();
    }
    g.fillRect(ox + 64, oy + s - 94, (s - 128) * 0.65, 16);
  } else if (variant === 1) {
    // Stylized holographic car-silhouette & telemetry bars (echoes Reference 1's glowing car billboard)
    g.lineWidth = 14;
    g.beginPath();
    g.moveTo(ox + 84, oy + s * 0.58);
    g.lineTo(ox + 136, oy + s * 0.42);
    g.lineTo(ox + 210, oy + s * 0.34);
    g.lineTo(ox + 336, oy + s * 0.34);
    g.lineTo(ox + 404, oy + s * 0.46);
    g.lineTo(ox + 432, oy + s * 0.58);
    g.closePath();
    g.stroke();
    // Wheels
    g.beginPath();
    g.arc(ox + 158, oy + s * 0.6, 30, 0, Math.PI * 2);
    g.arc(ox + 356, oy + s * 0.6, 30, 0, Math.PI * 2);
    g.stroke();
    // Glowing telemetry bars below
    for (let k = 0; k < 5; k++) {
      g.fillRect(ox + 78 + k * 74, oy + s - 122, 54, 18 + Math.floor(rnd() * 16));
    }
  } else if (variant === 2) {
    // Vertical stacked cyber-glyph blocks (reads great on tall narrow blade signs)
    for (let r = 0; r < 4; r++) {
      const y = oy + 76 + r * 92;
      g.fillRect(ox + 86, y, s - 172, 18);
      g.fillRect(ox + 86, y + 30, (s - 172) * (0.45 + ((r * 37) % 50) / 100), 28);
      g.fillRect(ox + s - 146, y + 30, 60, 28);
    }
  } else {
    // Circular target emblem + bold diagonal stripes
    g.lineWidth = 16;
    g.beginPath();
    g.arc(ox + s * 0.5, oy + s * 0.44, 102, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(ox + s * 0.5, oy + s * 0.44, 48, 0, Math.PI * 2);
    g.fill();
    for (let k = 0; k < 4; k++) {
      g.fillRect(ox + 76 + k * 92, oy + s - 128, 66, 34);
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
