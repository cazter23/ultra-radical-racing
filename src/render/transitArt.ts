import * as THREE from 'three';
import { RENDER } from './renderConfig';
import { cityAccent } from './buildingMaterials';
import type { CityBatches } from './cityKit';
import type { NetworkCityPlan, PlannedOverhead } from './cityPlanning';
import { Harbour } from './harbourArt';
import type { RacePresentation } from './racePresentation';
import {
  SHINKAI_TRANSIT,
  createTransitSample,
  sampleCarriagePoseInto,
  samplePathPoint,
  sampleTransitInto,
  type CompiledTransitRoute,
  type TransitSample,
} from './transit';

export interface TransitRig {
  update(time: number, presentation?: RacePresentation): void;
}

const CONCRETE_C = new THREE.Color(0xdad5c9);
const CREAM_C = new THREE.Color(0xfff9e8);
const STEEL_C = new THREE.Color(0x445367);
const BLUE_C = new THREE.Color(0x1265b8);
const GOLD_C = new THREE.Color(0xffc225);
const INK_C = new THREE.Color(0x172735);

/**
 * Akiba monorail viaduct crossing + credible north block portal & south covered rail gallery (F5).
 * Replaces the old baked static train with clean tracks ready for the moving Akiba Commuter Line.
 */
export function emitAkibaRailViaduct(out: CityBatches, o: PlannedOverhead): void {
  const { x, z, y0, yaw, rx, rz, leftPier, rightPier, clearanceY, accentHex } = o.span;
  const deck = y0 + clearanceY;
  const width = leftPier + rightPier;
  const mid = (rightPier - leftPier) * 0.5;
  const box = (u: number, y: number, v: number, sx: number, sy: number, sz: number, color: THREE.Color) =>
    out.containers.push({ x: x + rx * u + rz * v, y, z: z + rz * u - rx * v, yaw, sx, sy, sz, color });

  const pierAt = (u: number) => {
    box(u, y0 + clearanceY * 0.5, 0, 1.8, clearanceY, 2.4, CONCRETE_C);
    box(u, deck - 0.6, 0, 3.8, 1.2, 4.2, CONCRETE_C);
    box(u, deck - 0.1, 0, 3.0, 0.4, 4.4, STEEL_C);
  };
  const guidewaySpan = (u0: number, u1: number) => {
    const len = Math.abs(u1 - u0);
    const uc = (u0 + u1) * 0.5;
    box(uc, deck + 0.72, 0, len, 1.5, 3.8, CONCRETE_C);
    box(uc, deck + 1.47, 0, len, 0.32, 4.9, CREAM_C);
    for (const side of [-1, 1]) {
      box(uc, deck + 1.88, side * 2.28, len, 0.56, 0.28, CONCRETE_C);
      box(uc, deck + 1.72, side * 0.78, len, 0.2, 0.14, STEEL_C);
    }
  };

  // Main street crossing piers & span (preserved footprint)
  for (const u of [-leftPier, rightPier]) pierAt(u);
  guidewaySpan(-20, 20);
  out.glow.push({
    x: x + rx * mid,
    y: deck + 0.05,
    z: z + rz * mid,
    yaw,
    sx: width + 16,
    sy: 0.14,
    sz: 4.0,
    color: cityAccent(accentHex, RENDER.neonBrightness * 1.1, x, z),
  });

  // North approach (z = -166..-188.2) & portal collar into the 19.8 m flats block
  guidewaySpan(-20, -45);
  pierAt(-32);
  for (const side of [-1, 1]) {
    box(-44.1, deck + 4.0, side * 2.38, 4.2, 4.8, 0.46, INK_C);
    box(-42.2, deck + 4.0, side * 2.48, 0.9, 5.2, 0.65, BLUE_C);
  }
  box(-44.1, deck + 6.45, 0, 4.2, 0.9, 5.2, CONCRETE_C);
  box(-42.2, deck + 6.55, 0, 0.95, 1.0, 5.5, BLUE_C);
  box(-42.1, deck + 6.1, 0, 1.0, 0.22, 5.54, GOLD_C);

  // South approach (z = -126..-123.5) & covered rail gallery (z = -123.5..-96)
  guidewaySpan(20, 50);
  pierAt(34);
  pierAt(48);
  const galLen = 27.5;
  const galU = 22.5 + galLen * 0.5;
  for (const side of [-1, 1]) {
    box(galU, deck + 4.0, side * 2.38, galLen, 4.8, 0.46, INK_C);
    box(galU, deck + 3.9, side * 2.63, galLen, 0.24, 0.14, GOLD_C);
    box(22.5, deck + 4.0, side * 2.48, 0.9, 5.2, 0.65, BLUE_C);
  }
  box(galU, deck + 6.45, 0, galLen, 0.9, 5.2, CONCRETE_C);
  box(22.5, deck + 6.55, 0, 0.95, 1.0, 5.5, BLUE_C);
  box(22.5, deck + 6.1, 0, 1.0, 0.22, 5.54, GOLD_C);
  box(49.7, deck + 4.0, 0, 0.6, 4.8, 4.6, INK_C);
}

/** Builds the dedicated Shuto Airport Express elevated guideway and east/west covered portals. */
function buildShutoGuideway(route: CompiledTransitRoute, low: boolean): THREE.Mesh {
  const h = new Harbour();
  const concrete = 0xcfd6e0;
  const silver = 0xe8eef4;
  const steel = 0x26384b;
  const teal = 0x00b8aa;
  const ink = 0x132030;
  const { startCoverS, endCoverS } = route.def;

  const p0: [number, number, number] = [0, 0, 0];
  const p1: [number, number, number] = [0, 0, 0];
  const step = low ? 6.5 : 4.2;
  const openLen = endCoverS - startCoverS;
  const segs = Math.max(12, Math.ceil(openLen / step));

  // Open guideway girder + parapets + rails + fluted piers (skipping shinkaiBlvd |x| < 14.5)
  let nextPierS = startCoverS + 14;
  const blvdEastPierX = 16;
  const blvdWestPierX = -16;
  let placedEastBlvdPier = false;
  let placedWestBlvdPier = false;

  const emitPier = (x: number, y: number, z: number, yaw: number) => {
    h.at(x, z, yaw);
    h.box(0, 0.45, 0, 2.5, 0.9, 2.5, steel);
    h.box(0, (y - 1.55) * 0.5, 0, 1.8, y - 1.55, 1.9, concrete);
    h.box(0, y - 1.35, 0, 3.6, 0.75, 2.3, silver);
    h.box(0, y - 1.0, 0, 3.8, 0.22, 2.5, steel);
  };

  for (let i = 0; i < segs; i++) {
    const s0 = startCoverS + (openLen * i) / segs;
    const s1 = startCoverS + (openLen * (i + 1)) / segs;
    samplePathPoint(route, s0, p0);
    samplePathPoint(route, s1, p1);
    const dx = p1[0] - p0[0];
    const dz = p1[2] - p0[2];
    const len = Math.hypot(dx, dz) || 1;
    const yaw = Math.atan2(dx, dz);
    const cx = (p0[0] + p1[0]) * 0.5;
    const cy = (p0[1] + p1[1]) * 0.5;
    const cz = (p0[2] + p1[2]) * 0.5;
    h.at(cx, cz, yaw);
    h.box(0, cy - 0.88, 0, 3.4, 0.96, len + 0.14, concrete);
    h.box(0, cy - 1.4, 0, 2.1, 0.24, len + 0.12, steel);
    for (const side of [-1, 1]) {
      h.box(side * 1.58, cy - 0.08, 0, 0.24, 0.72, len + 0.12, silver);
      h.box(side * 1.71, cy + 0.1, 0, 0.06, 0.16, len + 0.12, teal);
      h.box(side * 0.72, cy - 0.28, 0, 0.12, 0.2, len + 0.12, steel);
    }

    if (!placedEastBlvdPier && cx < blvdEastPierX + 1.5 && cz < -40) {
      emitPier(cx, cy, cz, yaw);
      placedEastBlvdPier = true;
      nextPierS = (s0 + s1) * 0.5 + 26;
    } else if (!placedWestBlvdPier && cx < blvdWestPierX + 1.5 && cx > blvdWestPierX - 2.5 && cz < -40) {
      emitPier(cx, cy, cz, yaw);
      placedWestBlvdPier = true;
      nextPierS = (s0 + s1) * 0.5 + 26;
    } else if (s0 >= nextPierS && Math.abs(cx) > 15.0) {
      emitPier(cx, cy, cz, yaw);
      nextPierS = s0 + 27;
    }
  }

  // East covered AORA portal collar flush into the x:[40.3, 53.7] north office building
  samplePathPoint(route, startCoverS, p0);
  samplePathPoint(route, startCoverS - 12, p1);
  const eastYaw = Math.atan2(p0[0] - p1[0], p0[2] - p1[2]);
  const ey = p0[1];
  h.at(p0[0], p0[2], eastYaw);
  for (const side of [-1, 1]) {
    h.box(side * 1.85, ey + 1.8, -5.0, 0.42, 4.4, 11.5, ink);
    h.box(side * 2.02, ey + 1.8, 0.1, 0.58, 4.8, 1.1, silver);
    h.box(side * 2.18, ey + 2.0, 0.1, 0.14, 3.6, 1.16, teal);
  }
  h.box(0, ey + 4.1, -5.0, 4.2, 0.72, 11.5, silver);
  h.box(0, ey + 4.2, 0.15, 4.65, 0.9, 1.2, steel);
  h.box(0, ey + 4.0, 0.78, 4.68, 0.18, 0.08, teal);
  h.box(0, ey + 1.8, -9.8, 3.8, 4.3, 0.6, ink);

  // West covered AORA portal & enclosed elevated gallery (s = endCoverS .. endCoverS + 32)
  samplePathPoint(route, endCoverS, p0);
  samplePathPoint(route, endCoverS + 16, p1);
  const westYaw = Math.atan2(p1[0] - p0[0], p1[2] - p0[2]);
  const wy = p0[1];
  const wgLen = 32;
  h.at(p0[0], p0[2], westYaw);
  h.box(0, wy - 0.88, wgLen * 0.5, 4.0, 0.96, wgLen, concrete);
  for (const side of [-1, 1]) {
    h.box(side * 1.9, wy + 1.8, wgLen * 0.5, 0.44, 4.4, wgLen, ink);
    h.box(side * 2.05, wy + 1.8, 0, 0.6, 4.8, 1.1, silver);
    h.box(side * 2.2, wy + 2.0, 0, 0.14, 3.6, 1.16, teal);
    h.box(side * 2.15, wy + 2.8, wgLen * 0.5, 0.12, 0.24, wgLen, teal);
  }
  h.box(0, wy + 4.1, wgLen * 0.5, 4.4, 0.76, wgLen, silver);
  h.box(0, wy + 4.2, 0, 4.7, 0.9, 1.2, steel);
  h.box(0, wy + 4.0, -0.62, 4.74, 0.18, 0.08, teal);
  h.box(0, wy + 1.8, wgLen - 0.3, 3.8, 4.3, 0.6, ink);
  for (const pz of [10, 26]) {
    h.box(0, (wy - 1.4) * 0.5, pz, 1.8, wy - 1.4, 2.0, concrete);
    h.box(0, wy - 1.3, pz, 3.8, 0.7, 2.4, silver);
  }

  const data = h.finish();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.15 });
  const mesh = new THREE.Mesh(data.geometry, mat);
  mesh.name = 'Shuto Airport Express Guideway';
  mesh.userData.disposeMaterial = true;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// ---- Articulated Train Carriage Geometries --------------------------------------------------------------

const NARU_DOOR_DX = [-5.8, 0, 5.8] as const;

function buildNaruCarGeo(role: 'lead' | 'mid' | 'tail', low: boolean): THREE.BufferGeometry {
  const h = new Harbour();
  const L = 17.6;
  const W = 3.16;
  const silver = 0xe8edf2;
  const white = 0xfafcff;
  const navy = 0x162436;
  const teal = 0x008b82;
  const amber = 0xffb82c;
  const dark = 0x151c26;

  // Bogies & underframe
  h.box(0, 0.44, 0, W * 0.82, 0.72, L * 0.92, dark);
  if (!low) {
    for (const bz of [-5.8, 5.8]) {
      h.box(0, 0.36, bz, W * 0.88, 0.52, 2.4, 0x263242);
    }
  }
  // Main passenger shell (leave nose/tail taper zones clear for lead/tail cab)
  const mainLen = role === 'mid' ? L : L - 2.3;
  const mainZ = role === 'lead' ? -1.15 : role === 'tail' ? 1.15 : 0;
  h.box(0, 2.15, mainZ, W, 2.75, mainLen, silver);
  h.box(0, 3.55, mainZ, W * 0.84, 0.28, mainLen * 0.96, white);
  // Roof HVAC & pantograph pods
  if (!low) {
    for (const rz of [-4.2, 4.2]) h.box(0, 3.74, rz * 0.85, 1.9, 0.34, 2.6, 0x9aa9b8);
    if (role === 'mid') h.box(0, 3.92, 0, 1.5, 0.14, 1.8, 0x3b4958);
  }
  // Express livery stripes & recessed windows
  h.box(0, 1.48, mainZ, W + 0.04, 0.36, mainLen, teal);
  h.box(0, 1.72, mainZ, W + 0.04, 0.12, mainLen, amber);
  h.box(0, 2.45, mainZ, W + 0.02, 1.08, mainLen - 0.6, navy);

  // Platform-side (+X) doorway pockets vs street-side (-X) closed doors
  for (const dx of NARU_DOOR_DX) {
    if (!low) {
      // Dark interior vestibule behind animated sliding doors on +X
      h.box(W * 0.5 - 0.05, 2.02, dx, 0.14, 2.16, 1.68, 0x0c141d);
      h.box(W * 0.5 + 0.03, 3.16, dx, 0.08, 0.14, 1.72, amber);
    } else {
      h.box(W * 0.5 + 0.02, 2.02, dx, 0.08, 2.16, 1.65, 0x5c7286);
    }
    // Opposite (-X) side static door framing
    h.box(-W * 0.5 - 0.02, 2.02, dx, 0.06, 2.16, 1.65, 0x76899b);
  }

  // Aerodynamic sloped cab end (+Z on lead, -Z on tail)
  if (role !== 'mid') {
    const dir = role === 'lead' ? 1 : -1;
    const zTip = dir * (L * 0.5 - 0.55);
    const zShoulder = dir * (L * 0.5 - 2.3);
    h.box(0, 1.45, (zTip + zShoulder) * 0.5, W * 0.92, 1.45, 2.2, silver);
    h.box(0, 2.55, zShoulder + dir * 0.75, W * 0.86, 1.25, 1.5, navy);
    h.box(0, 3.2, zShoulder + dir * 0.45, W * 0.8, 0.45, 1.2, white);
    h.box(0, 1.05, zTip + dir * 0.35, W * 0.74, 0.42, 0.6, teal);
    // Headlights (lead +Z) or tail lamps (tail -Z)
    const lampCol = role === 'lead' ? 0xfff8e6 : 0xff2b38;
    for (const sx of [-1, 1]) {
      h.box(sx * 0.95, 1.45, zTip + dir * 0.48, 0.48, 0.24, 0.12, lampCol);
    }
  }
  return h.finish().geometry;
}

function buildAkibaCarGeo(role: 'lead' | 'mid' | 'tail', low: boolean): THREE.BufferGeometry {
  const h = new Harbour();
  const L = 12.0;
  const W = 2.98;
  const cream = 0xfff8e8;
  const blue = 0x1265b8;
  const gold = 0xffc225;
  const glass = 0x16334d;
  const steel = 0x3b4b5d;

  h.box(0, 0.42, 0, W * 0.78, 0.68, L * 0.9, steel);
  const bodyLen = role === 'mid' ? L : L - 1.1;
  const bodyZ = role === 'lead' ? -0.55 : role === 'tail' ? 0.55 : 0;
  h.box(0, 2.02, bodyZ, W, 2.65, bodyLen, cream);
  h.box(0, 1.28, bodyZ, W + 0.04, 0.44, bodyLen, blue);
  h.box(0, 1.58, bodyZ, W + 0.05, 0.18, bodyLen, gold);
  h.box(0, 3.22, bodyZ, W + 0.03, 0.22, bodyLen, blue);
  if (!low) {
    h.box(0, 3.48, bodyZ, 1.95, 0.36, L * 0.52, 0xc9d2db);
  }
  // Windows & commuter door frames
  for (const dz of [-4.2, -1.6, 1.6, 4.2]) {
    if (role !== 'mid' && Math.abs(dz) > 3.8 && dz * (role === 'lead' ? 1 : -1) > 0) continue;
    h.box(0, 2.38, dz, W + 0.03, 1.08, 1.75, glass);
  }
  for (const dz of [-3.0, 3.0]) {
    h.box(0, 2.02, dz, W + 0.04, 2.15, 1.28, 0xd4dae2);
    h.box(0, 2.38, dz, W + 0.06, 1.1, 0.95, glass);
    if (!low) h.box(0, 2.02, dz, W + 0.07, 2.15, 0.06, steel);
  }

  if (role !== 'mid') {
    const dir = role === 'lead' ? 1 : -1;
    const zCab = dir * (L * 0.5 - 0.85);
    h.box(0, 1.65, zCab, W * 0.96, 1.85, 1.2, cream);
    h.box(0, 2.55, zCab - dir * 0.05, W * 0.9, 1.02, 1.0, glass);
    h.box(0, 1.28, zCab + dir * 0.35, W * 0.97, 0.42, 0.55, blue);
    h.box(0, 1.56, zCab + dir * 0.36, W * 0.98, 0.16, 0.55, gold);
    const lamp = role === 'lead' ? 0xfff3cc : 0xff2838;
    for (const sx of [-1, 1]) h.box(sx * 0.92, 1.15, zCab + dir * 0.64, 0.4, 0.22, 0.1, lamp);
  }
  return h.finish().geometry;
}

function buildShutoCarGeo(role: 'lead' | 'mid' | 'tail', low: boolean): THREE.BufferGeometry {
  const h = new Harbour();
  const L = 16.5;
  const W = 2.90;
  const white = 0xf7fafd;
  const silver = 0xd2dce6;
  const teal = 0x00bfa8;
  const glass = 0x102030;
  const dark = 0x192534;

  // Aerodynamic lower skirt & flush bogies
  h.box(0, 0.46, 0, W * 0.88, 0.72, L * 0.9, dark);
  const bodyLen = role === 'mid' ? L : L - 4.4;
  const bodyZ = role === 'lead' ? -2.2 : role === 'tail' ? 2.2 : 0;

  h.box(0, 1.98, bodyZ, W, 2.48, bodyLen, white);
  h.box(0, 1.08, bodyZ, W + 0.03, 0.56, bodyLen, silver);
  h.box(0, 1.44, bodyZ, W + 0.04, 0.22, bodyLen, teal);
  // Continuous panoramic dark smoked-glass window band
  h.box(0, 2.22, bodyZ, W + 0.03, 0.88, bodyLen - 0.4, glass);
  h.box(0, 3.24, bodyZ, W * 0.82, 0.26, bodyLen * 0.98, silver);
  if (!low) {
    h.box(0, 3.42, bodyZ, W * 0.5, 0.14, bodyLen * 0.85, teal);
  }

  if (role !== 'mid') {
    const dir = role === 'lead' ? 1 : -1;
    // Multi-step aerodynamic Shinkansen / AORA bullet nose cone
    const steps = low ? 3 : 5;
    for (let i = 0; i < steps; i++) {
      const f = (i + 0.5) / steps;
      const segLen = 4.5 / steps;
      const z = dir * (L * 0.5 - 4.5 + f * 4.5);
      const w = W * (1 - 0.58 * f * f);
      const hgt = 2.48 * (1 - 0.62 * Math.pow(f, 1.4));
      const y = 0.74 + hgt * 0.5;
      h.box(0, y, z, w, hgt, segLen + 0.12, white);
      h.box(0, 1.05, z, w + 0.02, 0.44 * (1 - 0.35 * f), segLen + 0.12, silver);
      h.box(0, 1.38 - 0.22 * f, z, w + 0.03, 0.18, segLen + 0.12, teal);
      if (i < steps - 1) {
        h.box(0, y + hgt * 0.22, z, w + 0.02, hgt * 0.34, segLen + 0.06, glass);
      }
    }
    // Crisp LED light blades
    const lamp = role === 'lead' ? 0xd8ffff : 0xff2846;
    const zTip = dir * (L * 0.5 - 0.32);
    for (const sx of [-1, 1]) h.box(sx * 0.55, 1.18, zTip, 0.38, 0.12, 0.25, lamp);
  }
  return h.finish().geometry;
}

// ---- Material with Covered-Portal World Clip ------------------------------------------------------------

interface ClipBounds {
  axis: 'x' | 'z';
  min: number;
  max: number;
}

function makeTrainMaterial(name: string, clip?: ClipBounds): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.32,
    metalness: 0.22,
  });
  mat.name = name;
  if (clip) {
    mat.onBeforeCompile = shader => {
      shader.uniforms.uClipMin = { value: clip.min };
      shader.uniforms.uClipMax = { value: clip.max };
      shader.vertexShader =
        'varying vec3 vTrainWorld;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vTrainWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );
      const coord = clip.axis === 'x' ? 'vTrainWorld.x' : 'vTrainWorld.z';
      shader.fragmentShader =
        'varying vec3 vTrainWorld; uniform float uClipMin; uniform float uClipMax;\n' +
        shader.fragmentShader.replace(
          '#include <clipping_planes_fragment>',
          `if (${coord} < uClipMin || ${coord} > uClipMax) discard;\n#include <clipping_planes_fragment>`,
        );
    };
  }
  return mat;
}

// ---- Runtime Rig Assembly -------------------------------------------------------------------------------

interface LineVisuals {
  route: CompiledTransitRoute;
  sample: TransitSample;
  meshes: THREE.Mesh[];
}

function createLineVisuals(
  group: THREE.Group,
  route: CompiledTransitRoute,
  builder: (role: 'lead' | 'mid' | 'tail', low: boolean) => THREE.BufferGeometry,
  low: boolean,
  clip?: ClipBounds,
): LineVisuals {
  const leadGeo = builder('lead', low);
  const midGeo = builder('mid', low);
  const tailGeo = builder('tail', low);
  const mat = makeTrainMaterial(route.def.name, clip);
  const count = route.def.carriageCount;
  const meshes: THREE.Mesh[] = [];
  for (let i = 0; i < count; i++) {
    const geo = i === 0 ? leadGeo : i === count - 1 ? tailGeo : midGeo;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `${route.def.name} car ${i}`;
    mesh.userData.disposeMaterial = i === 0;
    mesh.frustumCulled = false;
    mesh.castShadow = !low;
    mesh.receiveShadow = true;
    group.add(mesh);
    meshes.push(mesh);
  }
  return { route, sample: createTransitSample(route), meshes };
}

interface NaruDoorRig {
  trainDoors: THREE.InstancedMesh;
  platformDoors: THREE.InstancedMesh;
  indicators: THREE.InstancedMesh;
  stationZ: number;
  stationX: number;
}

function buildNaruDoors(group: THREE.Group, stationHall: readonly [number, number]): NaruDoorRig {
  const [hx, hz] = stationHall;
  const platformX = hx + 4.08;
  const doorGeo = new THREE.BoxGeometry(0.08, 2.08, 0.80);
  const trainDoorMat = new THREE.MeshStandardMaterial({ color: 0x627e96, roughness: 0.25, metalness: 0.45 });
  const psdMat = new THREE.MeshStandardMaterial({
    color: 0x89c4d6,
    roughness: 0.18,
    metalness: 0.2,
    transparent: true,
    opacity: 0.78,
  });
  const trainDoors = new THREE.InstancedMesh(doorGeo, trainDoorMat, 24);
  trainDoors.name = 'Naru train doors';
  trainDoors.userData.disposeMaterial = true;
  trainDoors.frustumCulled = false;

  const platformDoors = new THREE.InstancedMesh(doorGeo, psdMat, 24);
  platformDoors.name = 'Naru platform screen doors';
  platformDoors.userData.disposeMaterial = true;
  platformDoors.frustumCulled = false;

  // 12 doorway indicator LEDs + 2 departure signal heads
  const ledGeo = new THREE.BoxGeometry(0.14, 0.16, 1.35);
  const ledMat = new THREE.MeshBasicMaterial();
  const indicators = new THREE.InstancedMesh(ledGeo, ledMat, 14);
  indicators.name = 'Naru platform indicators';
  indicators.userData.disposeMaterial = true;
  indicators.frustumCulled = false;

  group.add(trainDoors, platformDoors, indicators);
  return { trainDoors, platformDoors, indicators, stationZ: hz, stationX: platformX };
}

export function createShinkaiTransitRig(
  group: THREE.Group, plan: NetworkCityPlan, low: boolean, skywayEdgeId?: string,
): TransitRig {
  const lines: LineVisuals[] = [];
  if (plan.station) {
    lines.push(
      createLineVisuals(group, SHINKAI_TRANSIT.naru, buildNaruCarGeo, low, {
        axis: 'z',
        min: -350,
        max: -84,
      }),
    );
  }
  const hasAkiba = plan.overheads.some(o => o.span.akiba && o.kind === 'monorail');
  if (hasAkiba) {
    lines.push(
      createLineVisuals(group, SHINKAI_TRANSIT.akiba, buildAkibaCarGeo, low, {
        axis: 'z',
        min: -195,
        max: -102,
      }),
    );
  }
  const hasSkyway = plan.tunnels.some(t => t.authored && t.edgeId === skywayEdgeId);
  if (hasSkyway) {
    group.add(buildShutoGuideway(SHINKAI_TRANSIT.shuto, low));
    lines.push(
      createLineVisuals(group, SHINKAI_TRANSIT.shuto, buildShutoCarGeo, low, {
        axis: 'x',
        min: -282,
        max: 46,
      }),
    );
  }

  const naruLine = lines.find(l => l.route.def.id === 'naru');
  const naruDoors = !low && plan.station && naruLine ? buildNaruDoors(group, plan.station.hall) : undefined;

  // Preallocated scratch objects (zero per-frame allocations)
  const scratchObj = new THREE.Object3D();
  const scratchColor = new THREE.Color();
  const carCenterOffset = new THREE.Vector3();
  const localDoorPos = new THREE.Vector3();
  const carRot = new THREE.Euler(0, 0, 0, 'YXZ');
  const doorQuat = new THREE.Quaternion();
  const naruCarCenters = [-27.75, -9.25, 9.25, 27.75] as const;

  function updateNaruDoors(rig: NaruDoorRig, sample: TransitSample, time: number): void {
    const slide = sample.doorOpen * 0.62;
    const hideTrainDoors = !naruLine || sample.phase === 'hidden';
    let idx = 0;
    for (let c = 0; c < 4; c++) {
      const pose = sample.carriages[c];
      carRot.set(pose.pitch, pose.yaw, 0, 'YXZ');
      doorQuat.setFromEuler(carRot);
      carCenterOffset.set(pose.x, pose.y, pose.z);
      const carHidden = hideTrainDoors || !pose.visible;
      for (let d = 0; d < 3; d++) {
        const dzBase = NARU_DOOR_DX[d];
        for (const leaf of [-1, 1]) {
          if (carHidden) {
            scratchObj.scale.setScalar(0);
          } else {
            localDoorPos.set(1.57, 2.02, dzBase + leaf * (0.41 + slide)).applyQuaternion(doorQuat).add(carCenterOffset);
            scratchObj.position.copy(localDoorPos);
            scratchObj.quaternion.copy(doorQuat);
            scratchObj.scale.set(1, 1, 1);
          }
          scratchObj.updateMatrix();
          rig.trainDoors.setMatrixAt(idx, scratchObj.matrix);

          // Platform screen doors remain grounded at the station platform edge in lockstep
          const pz = rig.stationZ + naruCarCenters[c] + dzBase + leaf * (0.42 + slide);
          scratchObj.position.set(rig.stationX, 8.68, pz);
          scratchObj.rotation.set(0, 0, 0);
          scratchObj.scale.set(1, 1, 1);
          scratchObj.updateMatrix();
          rig.platformDoors.setMatrixAt(idx, scratchObj.matrix);
          idx++;
        }
      }
    }
    rig.trainDoors.instanceMatrix.needsUpdate = true;
    rig.platformDoors.instanceMatrix.needsUpdate = true;

    // Sequence platform-edge LED indicators and departure signal heads
    let indIdx = 0;
    for (let c = 0; c < 4; c++) {
      for (let d = 0; d < 3; d++) {
        const dz = rig.stationZ + naruCarCenters[c] + NARU_DOOR_DX[d];
        scratchObj.position.set(rig.stationX + 0.16, 9.86, dz);
        scratchObj.rotation.set(0, 0, 0);
        scratchObj.scale.set(1, 1, 1);
        scratchObj.updateMatrix();
        rig.indicators.setMatrixAt(indIdx, scratchObj.matrix);

        if (sample.signal === 'incoming') {
          const wave = 0.5 + 0.5 * Math.sin(time * 7 - indIdx * 0.75);
          scratchColor.setRGB(3.2 * wave + 0.4, 1.8 * wave + 0.2, 0.15);
        } else if (sample.signal === 'boarding') {
          scratchColor.setRGB(0.2, 3.2, 1.5);
        } else if (sample.signal === 'closing') {
          const blink = Math.sin(time * 14) > 0 ? 1 : 0.2;
          scratchColor.setRGB(3.6 * blink, 0.7 * blink, 0.15);
        } else if (sample.signal === 'clear') {
          scratchColor.setRGB(0.25, 2.8, 3.4);
        } else {
          scratchColor.setRGB(0.18, 0.52, 0.58);
        }
        rig.indicators.setColorAt(indIdx, scratchColor);
        indIdx++;
      }
    }
    // Two platform-end departure signal heads
    for (const endZ of [-37.5, 37.5]) {
      scratchObj.position.set(rig.stationX - 0.15, 11.2, rig.stationZ + endZ);
      scratchObj.rotation.set(0, 0, 0);
      scratchObj.scale.set(2.2, 3.2, 0.45);
      scratchObj.updateMatrix();
      rig.indicators.setMatrixAt(indIdx, scratchObj.matrix);
      if (sample.signal === 'clear') scratchColor.setRGB(0.2, 3.6, 1.4);
      else if (sample.signal === 'closing') scratchColor.setRGB(3.6, 1.4, 0.1);
      else if (sample.signal === 'boarding') scratchColor.setRGB(3.2, 0.3, 0.2);
      else scratchColor.setRGB(0.25, 1.1, 1.4);
      rig.indicators.setColorAt(indIdx, scratchColor);
      indIdx++;
    }
    rig.indicators.instanceMatrix.needsUpdate = true;
    if (rig.indicators.instanceColor) rig.indicators.instanceColor.needsUpdate = true;
  }

  function update(time: number): void {
    for (const line of lines) {
      const sample = sampleTransitInto(line.route, time, line.sample);
      for (let i = 0; i < line.meshes.length; i++) {
        const pose = sample.carriages[i];
        const mesh = line.meshes[i];
        mesh.visible = pose.visible;
        if (pose.visible) {
          mesh.position.set(pose.x, pose.y, pose.z);
          mesh.rotation.set(pose.pitch, pose.yaw, 0, 'YXZ');
        }
      }
      if (line === naruLine && naruDoors) {
        updateNaruDoors(naruDoors, sample, time);
      }
    }
  }

  update(0);
  return { update };
}

export { sampleCarriagePoseInto };
