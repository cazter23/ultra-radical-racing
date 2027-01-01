// Crest inspection works and rock-cut profiles, emitted into the Arashi structures batch.
import type { CompiledEdge, NetworkRoute } from '../../track/NetworkRoute';
import { headingOf, isClearOfRoadEnvelope } from '../circuitClearance';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import {
  ARASHI_INTAKE_TOWER_US, ARASHI_PALETTE as P, ARASHI_SPILLWAY_US, ARASHI_UPPER_WATER_Y, arashiHash,
} from './arashiCommon';

export function emitCrestInspectionWorks(h: Harbour, crest: CompiledEdge, low: boolean): void {
  for (const u of ARASHI_SPILLWAY_US) {
    for (const offset of [-10.5, 10.5]) {
      const f = edgeFrame(crest, u + offset, 0.56, 0.56);
      h.at(f.x, f.z, headingOf(f.tx, f.tz), f.y);
      const x = f.leftOuter + 0.56;
      // Each crown sits over an existing downstream divider pier and carries its inspection landing.
      h.box(x + 2.85, -0.9, 0, 5.7, 2.35, 3.8, P.damConcreteDark);
      h.box(x + 2.63, 0.63, 0, 5.26, 0.82, 3.55, P.damConcreteMid);
      h.box(x + 1.08, 1.48, 0, 2.16, 1.05, 3.2, P.damConcrete);
      h.box(x + 1.17, 2.06, 0, 2.34, 0.24, 3.44, P.damConcreteMid);
      for (const z of [-1.03, -0.58, 0.68]) {
        const n = arashiHash(u, z, offset);
        h.quad([x - 0.012, 1.96, z + 0.17], [x - 0.012, 1.96, z],
          [x - 0.012, 1.04 + n * 0.42, z + 0.05], [x - 0.012, 1.17, z + 0.12], 0xc5c9c2);
      }

      // Only one divider in each pair is a point of access. The other stays solid.
      if (offset > 0) continue;
      h.box(x + 9.6, -1.2, 0, 3.1, 0.36, 4.15, P.steelDark);
      for (const z of [-1.85, 1.85]) {
        h.box(x + 9.6, -0.1, z, 3.1, 0.10, 0.10, P.mastSteel);
        h.box(x + 11.08, -0.59, z, 0.12, 1.22, 0.12, P.steelMid);
      }
      for (const z of [-0.34, 0.34]) h.box(x + 11.26, -4.43, z, 0.12, 9.7, 0.12, P.mastSteel);
      for (let y = -8.65; y < -0.5; y += low ? 0.82 : 0.47) {
        h.box(x + 11.26, y, 0, 0.10, 0.08, 0.72, P.steelMid);
      }
      h.box(x + 4.67, 0.12, 0, 4.88, 0.19, 1.12, P.steelDark);
      for (let i = 0; i < 6; i++) {
        const y = -i * 0.19;
        h.box(x + 7.2 + i * 0.27, y, 0, 0.29, 0.13, 1.12, P.steelDark);
      }
      for (const z of [-0.52, 0.52]) {
        h.box(x + 4.91, 1.04, z, 4.56, 0.09, 0.08, P.steelMid);
        h.beam([x + 7.17, 1.04, z], [x + 8.57, 0.01, z], 0.09, P.steelMid);
        h.box(x + 7.18, 0.58, z, 0.09, 1.0, 0.09, P.steelMid);
      }
      h.box(x + 7.16, 0.19, 0, 0.17, 0.06, 1.07, P.hazardYellow);
    }
  }

  for (const u of ARASHI_INTAKE_TOWER_US) {
    const f = edgeFrame(crest, u, 0.56, 0.56);
    h.at(f.x, f.z, headingOf(f.tx, f.tz), f.y);
    const x = -(f.rightOuter + 0.53);
    // Set the gate behind two monolithic jambs and align it with the intake tower gangway.
    for (const z of [-1.49, 1.49]) {
      h.box(x - 1.20, -1.65, z, 2.4, 7.3, 1.13, P.damConcreteMid);
      h.box(x - 1.19, 2.04, z, 2.56, 0.28, 1.31, P.damConcrete);
    }
    h.box(x - 1.56, 0.03, 0, 2.9, 0.37, 2.06, P.damConcreteDark);
    h.box(x - 0.30, 0.98, 0, 0.14, 1.76, 1.69, P.steelDark);
    h.box(x - 0.21, 1.86, 0, 0.18, 0.12, 1.75, P.hazardYellow);
    for (const z of [-0.64, 0, 0.64]) h.box(x - 0.20, 1.02, z, 0.08, 1.58, 0.07, P.steelMid);
    h.panel(x + 0.016, 1.10, 1.49, 0.86, 1.11, 'RESERVOIR_DATUM', 0xffffff, Math.PI / 2);
    const waterY = ARASHI_UPPER_WATER_Y - f.y;
    h.panel(x - 2.416, waterY / 2, 1.49, 0.86, -waterY + 0.34, 'RESERVOIR_GAUGE', 0xffffff, -Math.PI / 2);
  }
}

export function emitIntakeTower(h: Harbour, x: number, index: number, low: boolean): void {
  h.cylinder(x, 23.0, 0, 6.2, 18.0, P.damConcrete);
  h.cylinder(x, ARASHI_UPPER_WATER_Y + 0.28, 0, 6.24, 0.72, P.damStain);
  h.cylinder(x, 30.84, 0, 7.52, 0.46, P.damConcreteMid);
  h.box(x, 32.6, 0, 6.8, 3.2, 6.8, P.turbineWall);
  h.box(x, 34.25, 0, 7.16, 0.19, 7.16, P.damConcreteMid);
  h.box(x, 34.52, 0, 7.4, 0.47, 7.4, P.steelDark);

  // The lower service landing wraps the shaft and meets the crest gangway.
  h.box(x + 2.4, 24.1, 0, 2.2, 0.6, 3.2, P.steelMid);
  h.box(x + 0.95, 24.13, -2.35, 2.8, 0.32, 3.42, P.steelMid);
  h.box(x + 2.30, 24.85, -2.82, 0.10, 0.09, 2.42, P.mastSteel);
  for (const end of [-3.98, -1.67]) {
    h.box(x + 2.30, 24.54, end, 0.11, 0.70, 0.11, P.steelMid);
  }
  for (const dx of [-0.42, 0.42]) {
    h.box(x + dx, 27.98, -3.85, 0.105, 7.56, 0.105, P.mastSteel);
    for (const y of [24.58, 26.55, 28.55, 30.42]) {
      h.box(x + dx, y, -3.43, 0.11, 0.13, 0.94, P.steelDark);
    }
  }
  for (let y = 24.51; y < 31.30; y += low ? 0.49 : 0.34) {
    h.box(x, y, -3.85, 0.88, 0.078, 0.084, P.mastSteel);
  }

  // Lit control-room glazing faces the deck and the approach, under a solid precast cap.
  h.box(x + 3.45, 32.53, 0, 0.16, 1.15, 4.55, P.warmWindow);
  h.box(x, 32.53, -3.448, 4.62, 1.15, 0.14, index % 2 === 0 ? 0x93bec4 : P.smokedGlass);
  h.box(x, 32.53, 3.448, 4.62, 1.15, 0.14, P.smokedGlass);
  for (const s of [-1, 1]) {
    h.box(x + 3.55, 32.53, s * 1.09, 0.19, 1.29, 0.12, P.turbineTrim);
    h.box(x + s * 0.76, 32.53, -3.53, 0.12, 1.29, 0.13, P.turbineTrim);
  }
  h.box(x, 31.77, -3.54, 4.72, 0.17, 0.26, P.damConcrete);
  h.panel(x, 33.68, -3.415, 2.44, 0.62, `INTAKE_0${index + 1}`, 0xffffff, Math.PI);
}

export function emitSpillwayHoist(h: Harbour, operating: boolean): void {
  h.box(13.45, 27.11, 0, 1.65, 0.36, 20.7, P.spillwaySteel);
  if (!operating) return;
  h.box(13.45, 28.33, 0, 1.43, 0.23, 20.7, P.steelMid);
  for (let z = -8.8; z < 8.7; z += 2.2) {
    const up = Math.round((z + 8.8) / 2.2) % 2 === 0;
    h.beam([13.95, up ? 27.31 : 28.31, z], [13.95, up ? 28.31 : 27.31, z + 2.2], 0.15, P.steelMid, 0.31);
  }
  h.box(13.45, 27.73, 0, 1.14, 0.64, 1.34, P.hazardYellow);
  h.box(13.45, 24.62, 0, 0.085, 5.81, 0.085, P.cableSteel);
  h.box(13.45, 21.67, 0, 0.31, 0.33, 0.32, P.steelMid);
}

/** A layered rock face with irregular diagonal joints and a buried foot. Local -X is uphill. */
export function emitSlateCut(h: Harbour, face: number, y: number, span: number, rise: number, seed: number): void {
  const z0 = -span * 0.5;
  const z1 = span * 0.5;
  const split = (arashiHash(seed, 4) - 0.5) * span * 0.48;
  const toe: [number, number, number] = [face, y - 0.55, split - 0.3];
  const joint: [number, number, number] = [face + 0.26, y + rise * 0.49, split + 0.8];
  const crest: [number, number, number] = [face - 0.65, y + rise, split - 0.6];
  const lower0: [number, number, number] = [face - 0.06, y - 0.62, z0];
  const lower1: [number, number, number] = [face - 0.06, y - 0.62, z1];
  const shelf0: [number, number, number] = [face - 0.35, y + rise * 0.36, z0];
  const shelf1: [number, number, number] = [face - 0.35, y + rise * 0.36, z1];
  const top0: [number, number, number] = [face - 0.84, y + rise * 0.87, z0];
  const top1: [number, number, number] = [face - 0.84, y + rise * 0.87, z1];
  h.quad(lower0, shelf0, joint, toe, P.basaltDark);
  h.quad(toe, joint, shelf1, lower1, P.basaltMid);
  h.quad(shelf0, top0, crest, joint, P.basaltFace);
  h.quad(joint, crest, top1, shelf1, P.basaltDark);
  h.quad(top0, [face - 2.7, y + rise * 0.70, z0], [face - 2.7, y + rise * 0.8, split], crest, P.basaltCap);
  h.quad(crest, [face - 2.7, y + rise * 0.8, split], [face - 2.7, y + rise * 0.70, z1], top1, P.basaltMid);
  h.quad(lower0, [face - 2.7, y - 0.62, z0], [face - 2.7, y + rise * 0.70, z0], top0, P.basaltDark);
  h.quad(lower1, top1, [face - 2.7, y + rise * 0.70, z1], [face - 2.7, y - 0.62, z1], P.basaltShadow);
}

export function emitRimDrain(h: Harbour, route: NetworkRoute): void {
  const rim = route.edgeById('s2bRimClimb');
  if (!rim) return;
  for (let u = 170; u < rim.length - 4; u += 5) {
    const f = edgeFrame(rim, u, 0.56, 0.56);
    const outer = f.rightOuter + 1.85;
    if (!isClearOfRoadEnvelope(route, f.x + f.rx * outer, f.z + f.rz * outer, f.y - 0.55, f.y + 6, 1.4)) continue;
    h.at(f.x, f.z, headingOf(f.tx, f.tz), f.y);
    h.box(-outer + 0.66, -0.55, 0, 1.48, 0.76, 5.04, P.damConcreteDark);
    h.box(-outer + 0.15, -0.05, 0, 0.49, 0.23, 5.04, P.damStain);
    h.box(-outer + 1.11, -0.04, 0, 0.13, 0.34, 5.04, P.damConcreteMid);
    h.box(-outer + 0.65, -0.14, 0, 0.67, 0.06, 5.04, 0x385c64);
    emitSlateCut(h, -outer - 0.1, -0.24, 5.05, 3.8 + arashiHash(u, 6) * 2.7, u);
  }
}

type Point = readonly [number, number, number];

/** A round steel penstock segment between two saddles, with a raised flange at the downstream joint. */
export function emitPenstock(h: Harbour, a: Point, b: Point, radius: number, low: boolean): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const run = Math.hypot(dx, dz);
  const len = Math.hypot(run, dy);
  const tx = run > 0 ? dx / run : 1;
  const tz = run > 0 ? dz / run : 0;
  const n = low ? 8 : 12;
  const flange = radius * 1.14;
  const inset = Math.min(0.16 / len, 0.2);
  const at = (end: Point, j: number, r: number, setback = 0): [number, number, number] => {
    const angle = j * Math.PI * 2 / n;
    const c = Math.cos(angle) * r;
    const s = Math.sin(angle) * r;
    return [end[0] - tz * c - tx * dy / len * s - dx * setback,
      end[1] + run / len * s - dy * setback, end[2] + tx * c - tz * dy / len * s - dz * setback];
  };
  for (let i = 0; i < n; i++) {
    h.quad(at(a, i, radius), at(b, i, radius), at(b, i + 1, radius), at(a, i + 1, radius), P.spillwaySteel);
    h.quad(at(b, i, flange, inset), at(b, i, flange), at(b, i + 1, flange), at(b, i + 1, flange, inset), P.steelMid);
    h.quad(at(b, i, radius), at(b, i + 1, radius), at(b, i + 1, flange), at(b, i, flange), P.steelDark);
    h.quad(at(b, i, radius, inset), at(b, i, flange, inset),
      at(b, i + 1, flange, inset), at(b, i + 1, radius, inset), P.steelMid);
  }
}
