import type { NetworkRoute } from '../../track/NetworkRoute';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import { isClearOfRoadEnvelope } from '../circuitClearance';
import { glow } from '../glow';
import type { Harbour } from '../harbourArt';
import { headingOf, kazanHash, KAZAN_PALETTE as P } from './kazanCommon';

const SOOT = 0x252427;
const DUST = 0x906d4c;
const SHALE = [0x655449, 0x4b4644, 0x776657] as const;

function catwalk(h: Harbour, x: number, z: number, y: number, len: number, side: number, low: boolean): void {
  for (const edge of [-0.81, 0.81]) h.box(x + edge, y, z, 0.16, 0.24, len, P.steelDark);
  const stride = low ? 0.65 : 0.36;
  for (let k = -len / 2 + 0.23; k < len / 2; k += stride) {
    h.box(x, y + 0.05, z + k, 1.56, 0.09, stride * 0.42, P.steelLight);
  }
  h.box(x + side * 0.82, y + 1.02, z, 0.11, 0.12, len, P.hazardYellow);
  for (const k of [-len / 2 + 0.1, 0, len / 2 - 0.1]) {
    h.box(x, y * 0.5 - 0.04, z + k, 1.69, y, 0.23, P.steelDark);
    h.box(x + side * 0.82, y + 0.5, z + k, 0.11, 1.0, 0.13, P.steelDark);
  }
}

export function emitFoundryServiceFront(h: Harbour, b: CityBatches, low: boolean): void {
  h.surface(SOOT, 0.72, 0.32);
  h.at(0, -80);
  // The black hot-blast main runs alongside, before disappearing into the mill gate.
  h.horizontalTank(-14.4, 4.35, 0, 2.25, 42, SOOT, Math.PI / 2);
  h.horizontalTank(-16.1, 2.58, -1, 0.74, 39, P.rustSteel, Math.PI / 2);
  for (const z of [-18, -6, 6, 18]) {
    h.box(-14.4, 0.28, z, 3.55, 0.62, 2.45, P.stainedConcrete);
    h.beam([-15.58, 0.58, z], [-14.85, 3.37, z], 0.32, SOOT, 0.43);
    h.beam([-13.22, 0.58, z], [-13.95, 3.37, z], 0.32, SOOT, 0.43);
    h.box(-14.4, 3.2, z, 2.95, 0.36, 0.61, P.rustDark);
    h.horizontalTank(-14.4, 4.35, z, 2.43, 0.38, P.rustSteel, Math.PI / 2);
  }
  h.cylinder(-14.4, 2.28, -20, 2.25, 4.55, SOOT);
  h.horizontalTank(-14.4, 4.35, -20, 2.49, 1.95, SOOT, Math.PI / 2);
  catwalk(h, -11.95, 0, 0.44, 35.2, 1, low);

  for (const z of [-69, -92]) {
    h.at(13.05, z);
    // A narrow trench opening frames the furnace colour beneath the cooler steelwork.
    h.box(0, 0.20, 0, 4.4, 0.47, 7.1, P.stainedConcrete);
    h.box(0.56, 1.72, 0, 2.35, 2.7, 6.4, P.refractoryDark);
    h.box(-0.64, 1.56, 0, 0.13, 1.8, 5.7, SOOT);
    // Deep lintel and sloping refractory sill frame the orange vent slots.
    h.box(-0.94, 2.21, 0, 0.72, 0.18, 5.83, P.steelMid);
    h.beam([-1.32, 1.12, 0], [-0.69, 1.40, 0], 0.16, P.furnaceBounce, 5.8);
    for (const end of [-2.73, 2.73]) {
      h.box(-0.93, 1.68, end, 0.68, 1.45, 0.24, P.steelMid);
    }
    for (const slot of [-2.25, -1.35, -0.45, 0.45, 1.35, 2.25]) {
      h.box(-0.84, 1.75, slot, 0.40, 0.89, 0.11, P.rustSteel);
    }
    b.glow.push({
      x: 12.32, y: 1.73, z, yaw: 0, sx: 0.12, sy: 0.64, sz: 5.08, color: glow(P.moltenOrange, 1.08),
    });
    h.box(0.48, 3.21, 0, 2.64, 0.35, 6.6, SOOT);
    h.cylinder(0.66, 4.15, 1.9, 1.09, 1.72, P.rustSteel);
    h.cylinder(0.66, 4.93, 1.9, 1.23, 0.23, P.steelMid);
  }

  // Short inspection walks at the hall mouth stop before the ladle and hearth.
  h.at(0, -135);
  catwalk(h, 11.85, 0, 0.59, 13, -1, low);
  catwalk(h, -11.85, 0, 0.59, 13, 1, low);
}

export function emitQuarryShoulder(h: Harbour, route: NetworkRoute, low: boolean): void {
  const edge = route.edgeById('s4QuarryPlunge');
  if (!edge) return;
  h.surface(DUST, 0.96, 0.02);
  for (const color of SHALE) h.surface(color, 0.97, 0.02);
  // Above the pit mouth, only the rock side is reinforced. Below it the existing
  // terraces take over, leaving the inward flank open to the machines and benches.
  for (let u = 40; u <= 148; u += low ? 22 : 15) {
    const f = edgeFrame(edge, u, 0.56, 0.56);
    const lat = f.rightOuter + 5.7;
    const x = f.x + f.rx * lat, z = f.z + f.rz * lat;
    const fits = [-3.8, 3.8].every(a => [-5, 5].every(t =>
      isClearOfRoadEnvelope(route, x + f.rx * a + f.tx * t, z + f.rz * a + f.tz * t, -0.35, f.y + 2.1, 0.85)));
    if (!fits) continue;
    h.at(x, z, headingOf(f.tx, f.tz));
    const rise = f.y * 0.67 + 0.6 + kazanHash(u, 9) * 0.8;
    const toe = -0.24;
    const rear = -3.65, front = 3.6;
    const shoulder = 0.8 + kazanHash(u, 3);
    h.quad([shoulder, rise * 0.72, -3.5], [shoulder, rise, 2.9], [front, toe, 4.5], [front, toe, -4.8], DUST);
    h.quad([-2.5, rise + 0.25, -2.5], [-1.9, rise + 0.6, 1.7], [shoulder, rise, 2.9], [shoulder, rise * 0.72, -3.5], SHALE[2]);
    h.quad([rear, toe, -4.5], [rear, toe, 3.9], [-1.9, rise + 0.6, 1.7], [-2.5, rise + 0.25, -2.5], SHALE[1]);
    h.quad([shoulder, rise, 2.9], [-1.9, rise + 0.6, 1.7], [rear, toe, 3.9], [front, toe, 4.5], SHALE[0]);
    h.quad([-2.5, rise + 0.25, -2.5], [shoulder, rise * 0.72, -3.5], [front, toe, -4.8], [rear, toe, -4.5], SHALE[0]);
  }
}
