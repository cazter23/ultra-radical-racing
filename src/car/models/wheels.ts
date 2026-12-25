import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TyreWallStyle } from '../customization';
import type { AxleStyle, ModelStyle, RotorHeatUniform } from './kit';

export interface WheelGeometry {
  tyre: THREE.BufferGeometry;
  rim: THREE.BufferGeometry;
  brake: THREE.BufferGeometry;
  caliper: THREE.BufferGeometry;
}

const wheels = new Map<string, WheelGeometry>();
const rearBrakes = new Map<string, { brake: THREE.BufferGeometry; caliper: THREE.BufferGeometry }>();
const farWheelSets = new Map<string, THREE.BufferGeometry>();
const sidewallTextures = new Map<TyreWallStyle, THREE.DataTexture>();

function box(w: number, h: number, d: number, x: number, y: number, z: number) {
  return new THREE.BoxGeometry(w, h, d).translate(x, y, z);
}

function zeroUv(g: THREE.BufferGeometry) {
  const uv = g.getAttribute('uv');
  if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.02, 0.02);
  return g;
}

function tagLip(g: THREE.BufferGeometry, lip: number) {
  const count = g.getAttribute('position').count;
  g.setAttribute('aLip', new THREE.BufferAttribute(new Float32Array(count).fill(lip), 1));
  return g;
}

function mergeApp(parts: THREE.BufferGeometry[]) {
  const normalized = parts.map(g => (g.index ? g.toNonIndexed() : g));
  const result = mergeGeometries(normalized, false)!;
  for (const g of new Set([...parts, ...normalized])) g.dispose();
  result.clearGroups();
  result.userData.appLifetime = true;
  return result;
}

const lodMatrix = new THREE.Matrix4();
const lodQuat = new THREE.Quaternion();
const lodEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const lodPos = new THREE.Vector3();
const lodScale = new THREE.Vector3(1, 1, 1);

function wheelMatrix(x: number, y: number, z: number, camberZ: number) {
  lodEuler.set(0, 0, camberZ);
  return lodMatrix.compose(lodPos.set(x, y, z), lodQuat.setFromEuler(lodEuler), lodScale).clone();
}

function bakeWheels(
  entries: { geometry: THREE.BufferGeometry; matrix?: THREE.Matrix4; part?: number; hex?: number }[],
  keep: string[],
) {
  const color = new THREE.Color();
  const pieces = entries.map(({ geometry, matrix, part, hex }) => {
    const g = new THREE.BufferGeometry();
    for (const name of keep) if (geometry.attributes[name]) g.setAttribute(name, geometry.attributes[name].clone());
    if (matrix) g.applyMatrix4(matrix);
    if (part != null) {
      const count = g.attributes.position.count;
      g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(count).fill(part), 1));
      color.set(part > 0 ? 0xffffff : hex ?? 0xffffff);
      const c = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        c[i * 3] = color.r;
        c[i * 3 + 1] = color.g;
        c[i * 3 + 2] = color.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    }
    return g;
  });
  const result = mergeGeometries(pieces, false)!;
  for (const g of pieces) g.dispose();
  result.userData.appLifetime = true;
  return result;
}

/** Builds and caches forged rim, sidewall-UV tyre, slotted rotor, and multi-piston caliper geometry for one side (+1 left, -1 right). */
export function wheelGeometry(axle: AxleStyle, style: ModelStyle, side: 1 | -1 = 1): WheelGeometry {
  const key = `${style.rim}:${axle.radius}:${axle.width}:${side}`;
  const cached = wheels.get(key);
  if (cached) return cached;

  const { radius: r, width } = axle;
  const rimR = r * 0.74;
  const innerSide = -side;
  const tyre: THREE.BufferGeometry[] = [
    zeroUv(new THREE.CylinderGeometry(r, r, width * 0.78, 40, 1, true).rotateZ(Math.PI / 2)),
    // Closed inner tyre sidewall on the hidden axle-facing side (zero visible holes from underbody angles).
    zeroUv(new THREE.RingGeometry(rimR * 0.92, r, 24).rotateY(innerSide * Math.PI / 2).translate(innerSide * width * 0.39, 0, 0)),
  ];
  const rim: THREE.BufferGeometry[] = [
    tagLip(new THREE.CircleGeometry(rimR * 0.935, 20).rotateY(innerSide * Math.PI / 2).translate(innerSide * width * 0.38, 0, 0), -1),
  ];
  const brake: THREE.BufferGeometry[] = [];
  const caliper: THREE.BufferGeometry[] = [];

  {
    const face = side * width * 0.51;
    const dish = style.rim === 'deep-dish' ? 0.082
      : style.rim === 'mesh' ? 0.052
      : style.rim === 'te37' ? 0.044
      : style.rim === 'turbine' || style.rim === 'cyber-disc' ? 0.025
      : 0.032;
    const concave = style.rim === 'cyber-disc' ? 0.018
      : style.rim === 'turbine' ? 0.024
      : style.rim === 'te37' ? 0.05
      : 0.042;
    const outerX = face - side * dish;
    const hubX = outerX - side * concave;

    // Outer sidewall ring retains polar [0..1] circular UVs for lettering / 2045 shoulder rings.
    tyre.push(new THREE.RingGeometry(rimR * 0.98, r * 0.91, 40).rotateY(side * Math.PI / 2).translate(side * width * 0.42, 0, 0));
    tyre.push(zeroUv(new THREE.TorusGeometry(r * 0.91, r * 0.09, 9, 40).rotateY(Math.PI / 2).translate(side * width * 0.39, 0, 0)));
    tyre.push(zeroUv(new THREE.TorusGeometry(r * 0.81, 0.011, 6, 40).rotateY(Math.PI / 2).translate(face * 0.96, 0, 0)));

    // Stepped outer lip (aLip = +1), full-width dark inner barrel (aLip = -1), spokes/hub (aLip = 0).
    rim.push(tagLip(new THREE.TorusGeometry(rimR, 0.016, 8, 40).rotateY(Math.PI / 2).translate(face, 0, 0), 1));
    rim.push(tagLip(new THREE.CylinderGeometry(rimR, rimR * 0.955, dish + 0.015, 40, 1, true)
      .rotateZ(Math.PI / 2).translate(face - side * (dish + 0.015) / 2, 0, 0), 1));
    rim.push(tagLip(new THREE.CylinderGeometry(rimR * 0.935, rimR * 0.935, width * 0.80, 32, 1, true)
      .rotateZ(Math.PI / 2).translate(outerX - side * width * 0.40, 0, 0), -1));
    rim.push(tagLip(new THREE.CylinderGeometry(0.068, 0.074, 0.024, 20).rotateZ(Math.PI / 2).translate(hubX, 0, 0), 0));

    // Hardware: center-lock nut or perimeter lugs/bolts.
    if (style.rim === 'turbine' || style.rim === 'cyber-disc') {
      rim.push(tagLip(new THREE.TorusGeometry(rimR * 0.92, 0.013, 6, 40).rotateY(Math.PI / 2).translate(outerX - side * 0.005, 0, 0), 1));
      rim.push(tagLip(new THREE.CylinderGeometry(0.048, 0.056, 0.03, 6).rotateZ(Math.PI / 2).translate(hubX + side * 0.015, 0, 0), 1));
    } else {
      const lugs = style.rim === 'te37' || style.rim === 'mesh' ? 6 : 5;
      for (let i = 0; i < lugs; i++) {
        const la = (i * Math.PI * 2) / lugs;
        rim.push(tagLip(
          new THREE.CylinderGeometry(0.011, 0.011, 0.022, 6).rotateZ(Math.PI / 2)
            .translate(hubX + side * 0.012, Math.cos(la) * 0.044, Math.sin(la) * 0.044),
          1,
        ));
      }
    }

    if (style.rim === 'deep-dish' || style.rim === 'mesh') {
      for (let i = 0; i < 16; i++) {
        const ba = (i * Math.PI * 2) / 16;
        rim.push(tagLip(
          new THREE.CylinderGeometry(0.006, 0.006, 0.012, 6).rotateZ(Math.PI / 2)
            .translate(outerX + side * 0.005, Math.cos(ba) * (rimR * 0.91), Math.sin(ba) * (rimR * 0.91)),
          1,
        ));
      }
    }

    const innerR = 0.058;
    const outerR = rimR * 0.95;
    const midR = (innerR + outerR) / 2;
    const spokeLen = outerR - innerR;
    const tilt = Math.atan2(concave, spokeLen);
    const xMid = (hubX + outerX) / 2;

    if (style.rim === 'cyber-disc') {
      // 2045 aero turbofan cover with recessed radial cooling slats and beveled outer ring.
      rim.push(tagLip(new THREE.CylinderGeometry(rimR * 0.9, rimR * 0.85, 0.02, 32).rotateZ(Math.PI / 2)
        .translate(outerX - side * 0.012, 0, 0), 0));
      rim.push(tagLip(new THREE.TorusGeometry(rimR * 0.56, 0.01, 6, 32).rotateY(Math.PI / 2)
        .translate(outerX + side * 0.002, 0, 0), 1));
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI * 2) / 12;
        const fin = box(0.016, rimR * 0.34, 0.022, 0, 0, 0);
        fin.rotateX(0.28);
        rim.push(tagLip(fin.translate(outerX + side * 0.003, rimR * 0.72, 0).rotateX(a), 1));
      }
    } else if (style.rim === 'mesh') {
      // 10 Y-spoke forged mesh wheel.
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI * 2) / 10;
        const stem = box(0.018, spokeLen * 0.44, 0.018, 0, 0, 0);
        stem.rotateZ(-side * tilt);
        rim.push(tagLip(stem.translate((hubX + xMid) * 0.5, innerR + spokeLen * 0.22, 0).rotateX(a), 0));
        for (const forkSide of [-1, 1]) {
          const branch = box(0.016, spokeLen * 0.62, 0.014, 0, 0, 0);
          branch.rotateX(forkSide * 0.34).rotateZ(-side * tilt);
          rim.push(tagLip(
            branch.translate(xMid + side * 0.006, innerR + spokeLen * 0.66, forkSide * 0.026).rotateX(a),
            0,
          ));
        }
      }
    } else {
      const spokeCount = style.rim === 'turbine' ? 10 : style.rim === 'te37' ? 6 : 5;
      for (let i = 0; i < spokeCount; i++) {
        const a = (i * Math.PI * 2) / spokeCount;
        if (style.rim === 'five-spoke') {
          // Symmetric split-5 twin spoke pairs.
          for (const forkSide of [-1, 1]) {
            const twin = box(0.02, spokeLen, 0.02, 0, 0, 0);
            twin.rotateX(forkSide * 0.1).rotateZ(-side * tilt);
            rim.push(tagLip(twin.translate(xMid, midR, forkSide * 0.024).rotateX(a), 0));
          }
        } else {
          const wZ = style.rim === 'deep-dish' ? 0.048 : style.rim === 'te37' ? 0.042 : 0.026;
          const spoke = new THREE.BoxGeometry(0.022, spokeLen, wZ);
          if (style.rim === 'turbine') spoke.rotateX(0.36);
          spoke.rotateZ(-side * tilt);
          rim.push(tagLip(spoke.translate(xMid, midR, 0).rotateX(a), 0));
        }
      }
    }

    const rotorX = hubX - side * 0.018;
    brake.push(new THREE.CylinderGeometry(rimR * 0.84, rimR * 0.84, 0.014, 32).rotateZ(Math.PI / 2).translate(rotorX, 0, 0));
    brake.push(new THREE.RingGeometry(rimR * 0.69, rimR * 0.88, 32).rotateY(side * Math.PI / 2).translate(rotorX + side * 0.008, 0, 0));
    for (let k = 0; k < 12; k++) {
      tyre.push(zeroUv(box(0.003, 0.034, 0.007, 0, 0, 0).rotateX(0.38).translate(rotorX + side * 0.01, rimR * 0.75, 0).rotateX((k * Math.PI) / 6)));
    }
    caliper.push(box(0.04, 0.085, 0.092, rotorX + side * 0.01, 0.043, -rimR * 0.63));
    caliper.push(box(0.044, 0.145, 0.072, rotorX + side * 0.01, 0.035, -rimR * 0.63));
  }

  const built = {
    tyre: mergeApp(tyre),
    rim: mergeApp(rim),
    brake: mergeApp(brake),
    caliper: mergeApp(caliper),
  };
  built.brake.setAttribute('rotorLocal', built.brake.attributes.position.clone());
  wheels.set(key, built);
  return built;
}

/** Rear brakes never steer, so both corners share one brake and one caliper draw. */
export function rearBrakeGeometry(axle: AxleStyle, style: ModelStyle, camberZ: number) {
  const key = `${style.rim}:${axle.radius}:${axle.width}:${axle.track}:${camberZ}`;
  const cached = rearBrakes.get(key);
  if (cached) return cached;
  const corners = ([1, -1] as const).map(side => ({
    wheel: wheelGeometry(axle, style, side),
    matrix: wheelMatrix(side * axle.track, axle.radius, -1.45, side * camberZ),
  }));
  const built = {
    brake: bakeWheels(corners.map(({ wheel, matrix }) => ({ geometry: wheel.brake, matrix })), ['position', 'normal', 'rotorLocal']),
    caliper: bakeWheels(corners.map(({ wheel, matrix }) => ({ geometry: wheel.caliper, matrix })), ['position', 'normal']),
  };
  rearBrakes.set(key, built);
  return built;
}

export function farWheelGeometry(style: ModelStyle, wheelStyle: ModelStyle, camberF: number, camberR: number, tyreHex: number) {
  const key = [
    wheelStyle.rim, style.front.radius, style.front.width, style.front.track,
    style.rear.radius, style.rear.width, style.rear.track, camberF, camberR,
  ].join(':');
  const cached = farWheelSets.get(key);
  if (cached) return cached;
  const entries: Parameters<typeof bakeWheels>[0] = [];
  for (const z of [1.45, -1.45]) {
    for (const side of [1, -1] as const) {
      const axle = z > 0 ? style.front : style.rear;
      const wheel = wheelGeometry(axle, wheelStyle, side);
      const matrix = wheelMatrix(side * axle.track, axle.radius, z, side * (z > 0 ? camberF : camberR));
      entries.push({ geometry: wheel.tyre, matrix, part: 0, hex: tyreHex }, { geometry: wheel.rim, matrix, part: 3 });
    }
  }
  const built = bakeWheels(entries, ['position', 'normal']);
  farWheelSets.set(key, built);
  return built;
}

/** Node-safe 512x512 sidewall texture for tyre lettering, street stripe, or 2045 neon sidewall ring. */
function sidewallTexture(style: TyreWallStyle): THREE.DataTexture | null {
  if (style === 'stock') return null;
  const cached = sidewallTextures.get(style);
  if (cached) return cached;

  const S = 512;
  const half = S / 2;
  const data = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) {
    data[i * 4] = 21;
    data[i * 4 + 1] = 24;
    data[i * 4 + 2] = 30;
    data[i * 4 + 3] = 255;
  }

  const paint = (x: number, y: number, hex: number, alpha = 1) => {
    if (x < 0 || x >= S || y < 0 || y >= S) return;
    const i = (y * S + x) * 4;
    const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
    data[i] = Math.round(data[i] * (1 - alpha) + r * alpha);
    data[i + 1] = Math.round(data[i + 1] * (1 - alpha) + g * alpha);
    data[i + 2] = Math.round(data[i + 2] * (1 - alpha) + b * alpha);
  };

  const smooth = (e0: number, e1: number, v: number) => {
    const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };

  const GLYPHS: Record<string, string> = {
    '0': 'ehjlphe', '2': 'eh1248v', '4': '26aiv22', '5': 'vggu11u', '7': 'v124888',
    A: 'ehhvhhh', C: 'fgggggf', D: 'uhhhhhu', E: 'vgguggv', I: 'e44444e',
    K: 'hikokih', L: 'ggggggv', R: 'uhhukih', S: 'fgge11u', T: 'v444444', '/': '112448g', ' ': '0000000',
  };

  if (style === 'whitewall' || style === 'neon-cyan' || style === 'neon-magenta') {
    const col = style === 'neon-cyan' ? 0x00e5ff : style === 'neon-magenta' ? 0xff246a : 0xebeef4;
    const w = style === 'whitewall' ? 0.022 : 0.018;
    const rLoSq = Math.max(0, (0.875 - (w + 0.01)) * half) ** 2;
    const rHiSq = ((0.875 + w + 0.01) * half) ** 2;
    for (let y = 0; y < S; y++) {
      const dy = y - half + 0.5;
      const dy2 = dy * dy;
      for (let x = 0; x < S; x++) {
        const dx = x - half + 0.5;
        const rSq = dx * dx + dy2;
        if (rSq < rLoSq || rSq > rHiSq) continue;
        const rn = Math.sqrt(rSq) / half;
        const d = Math.abs(rn - 0.875);
        if (d < w + 0.01) paint(x, y, col, smooth(w + 0.008, w - 0.006, d));
      }
    }
  } else if (style === 'tread7') {
    // Crisp arc lettering "TREAD 7" on opposite sides of the sidewall band [0.83 .. 0.94].
    const str = 'TREAD 7';
    for (const baseAngle of [0, Math.PI]) {
      const span = 1.05;
      const stepA = span / (str.length * 6);
      for (let i = 0; i < str.length; i++) {
        const rows = GLYPHS[str[i]];
        if (!rows) continue;
        for (let j = 0; j < 7; j++) {
          const bits = parseInt(rows[j], 32);
          const rn = 0.925 - (j / 6) * 0.068;
          for (let k = 0; k < 5; k++) {
            if (!(bits & (16 >> k))) continue;
            const ang = baseAngle - span * 0.5 + (i * 6 + k) * stepA;
            const cx = half + Math.cos(ang) * rn * half;
            const cy = half + Math.sin(ang) * rn * half;
            for (let oy = -2; oy <= 2; oy++) {
              for (let ox = -2; ox <= 2; ox++) {
                paint(Math.round(cx + ox), Math.round(cy + oy), 0xedeff2, 0.9);
              }
            }
          }
        }
      }
    }
    // Thin yellow accent arc segments between the text blocks.
    for (const midAngle of [Math.PI * 0.5, Math.PI * 1.5]) {
      for (let a = midAngle - 0.34; a <= midAngle + 0.34; a += 0.006) {
        for (const rOff of [-1.5, 0, 1.5]) {
          const rn = 0.885 * half + rOff;
          paint(Math.round(half + Math.cos(a) * rn), Math.round(half + Math.sin(a) * rn), 0xf5c828, 0.95);
        }
      }
    }
  }

  const tex = new THREE.DataTexture(data, S, S);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  tex.userData.appLifetime = true;
  sidewallTextures.set(style, tex);
  return tex;
}

export function createTyreMaterial(style: TyreWallStyle = 'stock') {
  const map = sidewallTexture(style);
  const neonHex = style === 'neon-cyan' ? 0x00e5ff : style === 'neon-magenta' ? 0xff246a : 0;
  return new THREE.MeshStandardMaterial({
    color: map ? 0xffffff : 0x15181e,
    map,
    roughness: 0.88,
    ...(map ? { emissive: neonHex, emissiveMap: map, emissiveIntensity: neonHex ? 0.95 : 0 } : {}),
  });
}

export interface RimUniforms {
  uRimLipColor: { value: THREE.Color };
  uRimLipRoughness: { value: number };
  uHasLip: { value: number };
}

/** Patches `mat` (after `boundedReflections`) for two-tone stepped lip + darkened inner barrel. */
export function decorateRimMaterial(
  mat: THREE.MeshStandardMaterial,
  lipColor?: number,
  lipRoughness = 0.1,
) {
  const hasLip = lipColor !== undefined;
  const rimUniforms: RimUniforms = {
    uRimLipColor: { value: new THREE.Color(lipColor ?? mat.color.getHex()) },
    uRimLipRoughness: { value: lipRoughness },
    uHasLip: { value: hasLip ? 1 : 0 },
  };
  mat.userData.rimUniforms = rimUniforms;
  const bound = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    bound.call(mat, shader, renderer);
    shader.uniforms.uRimLipColor = rimUniforms.uRimLipColor;
    shader.uniforms.uRimLipRoughness = rimUniforms.uRimLipRoughness;
    shader.uniforms.uHasLip = rimUniforms.uHasLip;
    shader.vertexShader = 'attribute float aLip; varying float vRimLip;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvRimLip = aLip;',
    );
    shader.fragmentShader = 'uniform vec3 uRimLipColor; uniform float uRimLipRoughness, uHasLip; varying float vRimLip;\n' + shader.fragmentShader
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (vRimLip < -0.5) {
          diffuseColor.rgb *= 0.22;
        } else if (vRimLip > 0.5 && uHasLip > 0.5) {
          diffuseColor.rgb = uRimLipColor;
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        if (vRimLip < -0.5) {
          roughnessFactor = 0.65;
        } else if (vRimLip > 0.5 && uHasLip > 0.5) {
          roughnessFactor = uRimLipRoughness;
        }`,
      );
  };
  mat.customProgramCacheKey = () => `${prevKey ? prevKey() : ''}:rim-lip-v2`;
  return mat;
}

/** Machined slotted brake rotor material retaining `uRotorHeat` braking glow. */
export function createBrakeMaterial(rotorHeatUniform: RotorHeatUniform) {
  const brakeMat = new THREE.MeshStandardMaterial({ color: 0x626a74, roughness: 0.28, metalness: 0.84 });
  brakeMat.onBeforeCompile = shader => {
    shader.uniforms.uRotorHeat = rotorHeatUniform;
    shader.vertexShader = 'attribute vec3 rotorLocal; varying vec3 vRotorPos;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vRotorPos = rotorLocal;`,
    );
    shader.fragmentShader = 'uniform float uRotorHeat; varying vec3 vRotorPos;\n' + shader.fragmentShader
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float bRad = length(vRotorPos.yz);
        float bBand = smoothstep(0.14, 0.16, bRad) * (1.0 - smoothstep(0.28, 0.30, bRad));
        float bAng = atan(vRotorPos.z, vRotorPos.y);
        float slotLine = smoothstep(0.90, 0.96, sin(bAng * 8.0 + bRad * 34.0)) * bBand;
        float lathe = 0.92 + 0.08 * sin(bRad * 260.0);
        diffuseColor.rgb *= mix(lathe, 0.24, slotLine);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float rDist = length(vRotorPos.yz);
        float ring = smoothstep(0.125, 0.195, rDist) * (1.0 - 0.22 * smoothstep(0.24, 0.29, rDist));
        float radialHeat = 0.04 + 0.96 * ring;
        float arcHeat = 0.8 + 0.35 * smoothstep(0.08, -0.22, vRotorPos.z);
        float localHeat = clamp(uRotorHeat * radialHeat * arcHeat, 0.0, 1.0);
        totalEmissiveRadiance *= (0.04 + 1.35 * radialHeat * arcHeat);
        vec3 hotHue = mix(vec3(1.0, 0.22, 0.04), vec3(1.45, 0.62, 0.14), localHeat);
        totalEmissiveRadiance += hotHue * (uRotorHeat * uRotorHeat) * radialHeat * arcHeat * 0.55;`,
      );
  };
  brakeMat.customProgramCacheKey = () => 'brake-rotor-heat-v3';
  return brakeMat;
}
