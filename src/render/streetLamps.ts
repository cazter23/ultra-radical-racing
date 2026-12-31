// Per-circuit themed street lamp silhouettes & luminaire colour temperatures.
// Emits directly into existing instanced city-kit batches (+0 draw calls).
import * as THREE from 'three';
import { glow } from './glow';
import type { CityDecorator } from '../track/route';
import type { CityBatches } from './cityKit';
import type { NetworkCityPlan } from './cityPlan';
import { RENDER } from './renderConfig';

export type StreetLampSpec = NetworkCityPlan['lamps'][number];
type StreetLampEmitter = (batches: CityBatches, l: StreetLampSpec, lampIndex: number) => void;

function emitSakuragiCanalLamp(batches: CityBatches, l: StreetLampSpec): void {
  // Intimate 5.8 m ornamental cast-iron heritage lantern pole with warm glowing glass globe & brass finial
  const H = 5.8;
  const brass = new THREE.Color(0xcfa14e);
  batches.dark.push({ x: l.x, y: l.y0 + 0.45, z: l.z, yaw: l.yaw, sx: 0.42, sy: 0.9, sz: 0.42 });
  batches.dark.push({ x: l.x, y: l.y0 + H / 2, z: l.z, yaw: l.yaw, sx: 0.18, sy: H, sz: 0.18 });
  const bx = l.x - l.nx * 0.68;
  const bz = l.z - l.nz * 0.68;
  batches.dark.push({ x: l.x - l.nx * 0.36, y: l.y0 + H - 0.18, z: l.z - l.nz * 0.36, yaw: l.yaw, sx: 0.78, sy: 0.12, sz: 0.12 });
  batches.containers.push({ x: bx, y: l.y0 + H + 0.08, z: bz, yaw: l.yaw, sx: 0.46, sy: 0.14, sz: 0.46, color: brass });
  batches.glow.push({ x: bx, y: l.y0 + H - 0.32, z: bz, yaw: l.yaw, sx: 0.42, sy: 0.56, sz: 0.42, color: glow(0xffcf78, RENDER.lampBrightness * 1.1) });
  batches.pools.push({ x: bx, y: l.y0 + 0.05, z: bz, yaw: l.yaw, sx: 13, sy: 1, sz: 13, color: new THREE.Color(0xffc868).multiplyScalar(RENDER.lampPoolStrength) });
}

function emitKuroganeRidgeLamp(batches: CityBatches, l: StreetLampSpec): void {
  // 8.2 m galvanized curved cobra-head coastal mountain highway lamp (warm sodium amber)
  const arm = l.reach + 1.1;
  const H = 8.2;
  const galv = new THREE.Color(0xa6b2be);
  batches.containers.push({ x: l.x, y: l.y0 + H * 0.46, z: l.z, yaw: l.yaw, sx: 0.2, sy: H * 0.92, sz: 0.2, color: galv });
  batches.containers.push({ x: l.x - l.nx * (arm * 0.42), y: l.y0 + H - 0.32, z: l.z - l.nz * (arm * 0.42), yaw: l.yaw, sx: arm * 0.9, sy: 0.14, sz: 0.14, color: galv });
  const hx = l.x - l.nx * (arm - 0.45);
  const hz = l.z - l.nz * (arm - 0.45);
  batches.dark.push({ x: hx, y: l.y0 + H - 0.12, z: hz, yaw: l.yaw, sx: 0.95, sy: 0.18, sz: 0.42 });
  batches.glow.push({ x: hx, y: l.y0 + H - 0.26, z: hz, yaw: l.yaw, sx: 0.82, sy: 0.12, sz: 0.34, color: glow(0xffaa40, RENDER.lampBrightness) });
  batches.pools.push({ x: hx, y: l.y0 + 0.05, z: hz, yaw: l.yaw, sx: 15, sy: 1, sz: 15, color: new THREE.Color(0xffa638).multiplyScalar(RENDER.lampPoolStrength) });
}

function emitMinatoInterchangeLamp(batches: CityBatches, l: StreetLampSpec): void {
  // Tall 10.5 m galvanized twin-head industrial harbour mast (crisp white metal-halide)
  const arm = l.reach + 1.1;
  const H = 10.5;
  const galv = new THREE.Color(0x98a4b2);
  batches.containers.push({ x: l.x, y: l.y0 + 0.4, z: l.z, yaw: l.yaw, sx: 0.56, sy: 0.8, sz: 0.56, color: new THREE.Color(0x6e7682) });
  batches.containers.push({ x: l.x, y: l.y0 + H / 2, z: l.z, yaw: l.yaw, sx: 0.26, sy: H, sz: 0.26, color: galv });
  const hx = l.x - l.nx * (arm * 0.72);
  const hz = l.z - l.nz * (arm * 0.72);
  batches.containers.push({ x: l.x - l.nx * (arm * 0.36), y: l.y0 + H - 0.15, z: l.z - l.nz * (arm * 0.36), yaw: l.yaw, sx: arm * 0.85, sy: 0.18, sz: 0.18, color: galv });
  batches.dark.push({ x: hx, y: l.y0 + H - 0.04, z: hz, yaw: l.yaw, sx: 0.65, sy: 0.24, sz: 1.45 });
  batches.glow.push({ x: hx, y: l.y0 + H - 0.22, z: hz, yaw: l.yaw, sx: 0.52, sy: 0.14, sz: 1.28, color: glow(0xeef6ff, RENDER.lampBrightness * 1.08) });
  batches.pools.push({ x: hx, y: l.y0 + 0.05, z: hz, yaw: l.yaw, sx: 17, sy: 1, sz: 17, color: new THREE.Color(0xe4f0ff).multiplyScalar(RENDER.lampPoolStrength) });
}

function emitArashiDamLamp(batches: CityBatches, l: StreetLampSpec): void {
  // Rugged 6.8 m concrete-plinth hydro-dam parapet lamp with angled dark hood & deep sodium amber
  const arm = l.reach + 1.1;
  const H = 6.8;
  batches.containers.push({ x: l.x, y: l.y0 + 0.65, z: l.z, yaw: l.yaw, sx: 0.62, sy: 1.3, sz: 0.62, color: new THREE.Color(0x88909a) });
  batches.dark.push({ x: l.x, y: l.y0 + H / 2, z: l.z, yaw: l.yaw, sx: 0.24, sy: H, sz: 0.24 });
  const hx = l.x - l.nx * (arm * 0.7);
  const hz = l.z - l.nz * (arm * 0.7);
  batches.dark.push({ x: l.x - l.nx * (arm * 0.35), y: l.y0 + H - 0.12, z: l.z - l.nz * (arm * 0.35), yaw: l.yaw, sx: arm * 0.75, sy: 0.18, sz: 0.2 });
  batches.dark.push({ x: hx, y: l.y0 + H - 0.1, z: hz, yaw: l.yaw, sx: 0.9, sy: 0.26, sz: 0.56 });
  batches.glow.push({ x: hx, y: l.y0 + H - 0.28, z: hz, yaw: l.yaw, sx: 0.76, sy: 0.14, sz: 0.44, color: glow(0xff9a2e, RENDER.lampBrightness * 1.1) });
  batches.pools.push({ x: hx, y: l.y0 + 0.05, z: hz, yaw: l.yaw, sx: 15, sy: 1, sz: 15, color: new THREE.Color(0xff9628).multiplyScalar(RENDER.lampPoolStrength) });
}

function emitYotsubaMetroLamp(batches: CityBatches, l: StreetLampSpec, lampIndex: number): void {
  // 8.6 m dark-slate urban metro pole with cantilevered golden transit banner bracket & warm golden-white head
  const arm = l.reach + 1.1;
  const H = 8.6;
  batches.dark.push({ x: l.x, y: l.y0 + H / 2, z: l.z, yaw: l.yaw, sx: 0.22, sy: H, sz: 0.22 });
  // Golden-slate metro route banner suspended cleanly outside the road edge
  batches.containers.push({ x: l.x + l.nx * 0.48, y: l.y0 + 5.1, z: l.z + l.nz * 0.48, yaw: l.yaw, sx: 0.68, sy: 1.55, sz: 0.08, color: new THREE.Color(lampIndex % 2 === 0 ? 0xeab308 : 0x384252) });
  batches.dark.push({ x: l.x - l.nx * (arm / 2), y: l.y0 + H - 0.1, z: l.z - l.nz * (arm / 2), yaw: l.yaw, sx: arm, sy: 0.15, sz: 0.15 });
  const hx = l.x - l.nx * (arm - 0.5);
  const hz = l.z - l.nz * (arm - 0.5);
  batches.glow.push({ x: hx, y: l.y0 + H - 0.26, z: hz, yaw: l.yaw, sx: 1.05, sy: 0.16, sz: 0.44, color: glow(0xffe4a0, RENDER.lampBrightness) });
  batches.pools.push({ x: hx, y: l.y0 + 0.05, z: hz, yaw: l.yaw, sx: 16, sy: 1, sz: 16, color: new THREE.Color(0xffdf94).multiplyScalar(RENDER.lampPoolStrength) });
}

function emitTatsumiWanganLamp(batches: CityBatches, l: StreetLampSpec, lampIndex: number): void {
  // Tall 10.0 m sleek Wangan expressway high-mast with curved twin-tier arm & alternating sodium gold / white
  const arm = l.reach + 1.1;
  const H = 10.0;
  const silver = new THREE.Color(0xc4ceda);
  batches.containers.push({ x: l.x, y: l.y0 + H / 2, z: l.z, yaw: l.yaw, sx: 0.22, sy: H, sz: 0.22, color: silver });
  batches.containers.push({ x: l.x - l.nx * (arm * 0.52), y: l.y0 + H - 0.08, z: l.z - l.nz * (arm * 0.52), yaw: l.yaw, sx: arm * 1.06, sy: 0.14, sz: 0.16, color: silver });
  const hx = l.x - l.nx * (arm - 0.35);
  const hz = l.z - l.nz * (arm - 0.35);
  const lampHex = lampIndex % 2 === 0 ? 0xffc248 : 0xe2f2ff;
  batches.glow.push({ x: hx, y: l.y0 + H - 0.24, z: hz, yaw: l.yaw, sx: 1.25, sy: 0.16, sz: 0.46, color: glow(lampHex, RENDER.lampBrightness * 1.05) });
  batches.pools.push({ x: hx, y: l.y0 + 0.05, z: hz, yaw: l.yaw, sx: 18, sy: 1, sz: 18, color: new THREE.Color(lampHex).multiplyScalar(RENDER.lampPoolStrength) });
}

function emitKazanSteelworksLamp(batches: CityBatches, l: StreetLampSpec): void {
  // Chunky 9.4 m dark-iron I-beam caged refinery flood-mast with double floodlights & red-orange top safety beacon
  const arm = l.reach + 1.1;
  const H = 9.4;
  batches.containers.push({ x: l.x, y: l.y0 + 0.45, z: l.z, yaw: l.yaw, sx: 0.65, sy: 0.9, sz: 0.65, color: new THREE.Color(0x5a463c) });
  batches.dark.push({ x: l.x, y: l.y0 + H / 2, z: l.z, yaw: l.yaw, sx: 0.32, sy: H, sz: 0.32 });
  const hx = l.x - l.nx * (arm * 0.72);
  const hz = l.z - l.nz * (arm * 0.72);
  batches.dark.push({ x: l.x - l.nx * (arm * 0.36), y: l.y0 + H - 0.2, z: l.z - l.nz * (arm * 0.36), yaw: l.yaw, sx: arm * 0.85, sy: 0.24, sz: 0.24 });
  batches.glow.push({ x: hx, y: l.y0 + H - 0.38, z: hz, yaw: l.yaw, sx: 0.92, sy: 0.22, sz: 0.96, color: glow(0xff9e36, RENDER.lampBrightness * 1.12) });
  batches.glow.push({ x: l.x, y: l.y0 + H + 0.28, z: l.z, yaw: l.yaw, sx: 0.28, sy: 0.28, sz: 0.28, color: glow(0xff4818, RENDER.lampBrightness * 1.2) });
  batches.pools.push({ x: hx, y: l.y0 + 0.05, z: hz, yaw: l.yaw, sx: 16, sy: 1, sz: 16, color: new THREE.Color(0xff9830).multiplyScalar(RENDER.lampPoolStrength) });
}

function emitNeoTokyoLamp(batches: CityBatches, l: StreetLampSpec): void {
  // Default / 'shinkai-bay': sleek 8.5 m Neo-Tokyo cyber cantilever pole (+ festival pennants)
  const arm = l.reach + 1.1;
  const H = 8.5;
  if (l.banner !== undefined) {
    const colors = [0x00e5ff, 0xff246a, 0xffda28, 0x101b38, 0xff246a];
    for (let i = 0; i < 6; i++) {
      const sx = 2.3 - Math.abs(i - 2.5) * 0.28;
      batches.containers.push({
        x: l.x + l.nx * sx / 2, y: 7.8 - i * 0.25, z: l.z, sx, sy: 0.26, sz: 0.07, yaw: 0,
        color: new THREE.Color(i === 4 ? 0xfff8e9 : colors[l.banner]),
      });
      batches.containers.push({
        x: l.x, y: 1.7 + i * 0.22, z: l.z, sx: 0.25, sy: 0.15, sz: 0.25, yaw: i,
        color: new THREE.Color(colors[i % 5]),
      });
    }
  }
  batches.dark.push({ x: l.x, y: l.y0 + H / 2, z: l.z, yaw: l.yaw, sx: 0.22, sy: H, sz: 0.22 });
  batches.dark.push({ x: l.x - l.nx * (arm / 2), y: l.y0 + H - 0.1, z: l.z - l.nz * (arm / 2), yaw: l.yaw, sx: arm, sy: 0.15, sz: 0.15 });
  const hx = l.x - l.nx * (arm - 0.5);
  const hz = l.z - l.nz * (arm - 0.5);
  batches.glow.push({ x: hx, y: l.y0 + H - 0.28, z: hz, yaw: l.yaw, sx: 1, sy: 0.16, sz: 0.45, color: glow(l.hex, RENDER.lampBrightness) });
  batches.pools.push({ x: hx, y: l.y0 + 0.05, z: hz, yaw: l.yaw, sx: 16, sy: 1, sz: 16, color: new THREE.Color(l.hex).multiplyScalar(RENDER.lampPoolStrength) });
}

const LAMP_EMITTERS: Readonly<Record<CityDecorator, StreetLampEmitter>> = {
  'shinkai-bay': emitNeoTokyoLamp,
  'kurogane-ridge': emitKuroganeRidgeLamp,
  'minato-interchange': emitMinatoInterchangeLamp,
  'arashi-dam': emitArashiDamLamp,
  'yotsuba-metro': emitYotsubaMetroLamp,
  'tatsumi-wangan': emitTatsumiWanganLamp,
  'sakuragi-canal': emitSakuragiCanalLamp,
  'kazan-steelworks': emitKazanSteelworksLamp,
};

/** Returns true if the circuit decorator has an explicit street lamp emitter entry. */
export function hasLampEmitter(decorator: CityDecorator | undefined): boolean {
  return decorator !== undefined && Object.hasOwn(LAMP_EMITTERS, decorator);
}

/** Emits a circuit-themed street lamp silhouette & luminaire colour temperature into existing instanced batches (+0 draw calls). */
export function emitThemedStreetLamp(
  batches: CityBatches,
  l: StreetLampSpec,
  decorator: CityDecorator | undefined,
  lampIndex: number,
): void {
  const emit = decorator && Object.hasOwn(LAMP_EMITTERS, decorator) ? LAMP_EMITTERS[decorator] : emitNeoTokyoLamp;
  emit(batches, l, lampIndex);
}
