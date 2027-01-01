import type { CompiledEdge, NetworkRoute } from '../../track/NetworkRoute';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import { headingOf, TATSUMI_PALETTE as P } from './tatsumiCommon';

type Side = -1 | 1;

function bayStraight(h: Harbour, straight: CompiledEdge): void {
  for (const [u, code] of [[85, 'BAY_KM_04'], [183, 'BAY_KM_05'], [273, 'BAY_KM_06']] as const) {
    const f = edgeFrame(straight, u, 0, 0);
    h.at(f.x, f.z, headingOf(f.tx, f.tz), f.y);
    const x = -(f.rightOuter + 1.05);
    h.box(x, 0.55, 0, 0.09, 1.18, 0.10, P.steelSlate);
    h.box(x, 1.16, 0, 0.84, 0.45, 0.12, P.steelDark);
    h.panel(x, 1.16, -0.065, 0.80, 0.41, code, 0xffffff, Math.PI);
  }
  // Narrow access shelf for the bridge utilities, segmented at the expansion joints.
  // The openings between the brackets leave the cantilever edge visible from the water.
  h.at(0, 0);
  for (let z = -283; z <= -11; z += 16) {
    h.box(10.35, -0.084, z, 3.08, 0.34, 15.89, P.concreteMid);
    h.box(11.92, -0.15, z, 0.13, 0.23, 15.89, P.steelSlate);
    h.box(11.97, 0.08, z, 0.10, 0.09, 15.89, P.steelDark);
    h.box(10.35, 0.048, z + 7.98, 3.06, 0.079, 0.11, P.steelDeep);
  }
  // The inland verge is a cable reservation with stretches of pitched concrete
  // banking, separated by short access courts at the maintenance stairs.
  for (const [start, end] of [[-289, -231], [-196, -135], [-106, -66], [-47, -12]]) {
    for (let z = start; z < end; z += 12) {
      const far = Math.min(z + 12, end);
      const c = Math.floor(-z / 12) % 3 ? 0x818780 : 0x999e94;
      h.quad([-13.6, -0.08, z], [-16.3, 1.53, z], [-16.3, 1.53, far], [-13.6, -0.08, far], c);
      h.box(-16.4, 1.58, (z + far) / 2, 0.45, 0.18, far - z - 0.05, P.concreteDark);
      h.box(-13.64, 0.024, (z + far) / 2, 0.39, 0.15, far - z, P.steelSlate);
    }
  }
  h.at(-14.6, -105.9);
  for (let i = 0; i < 6; i++) {
    h.box(-i * 0.45, (i + 1) * 0.119 - 0.13, 0, 0.448, (i + 1) * 0.238, 2.48, P.concreteMid);
  }
  for (const z of [-1.15, 1.15]) {
    h.beam([0.16, 0.78, z], [-2.45, 1.98, z], 0.086, P.steelSilver);
    h.box(0.12, 0.42, z, 0.093, 0.90, 0.093, P.steelSilver);
    h.box(-2.38, 1.53, z, 0.093, 0.92, 0.093, P.steelSilver);
  }
  // Gantry controller and locked utility cabinets, tucked beside the pylon on the land side.
  h.at(-11.3, -119);
  h.box(0, 0.12, 0, 1.8, 0.36, 4.0, P.concreteMid);
  h.box(-0.12, 1.03, -0.76, 1.19, 1.57, 1.48, 0x76898b);
  h.box(0.51, 1.08, -0.76, 0.11, 1.34, 1.23, 0xa2afab);
  h.box(0.58, 1.06, -0.33, 0.08, 0.18, 0.048, P.steelDeep);
  h.box(-0.12, 0.77, 0.94, 1.18, 1.04, 1.28, P.steelSlate);
}

function tubeService(h: Harbour, edge: CompiledEdge, low: boolean): void {
  const tunnel = edge.definition.tunnels![0];
  const step = low ? 14 : 10;
  const rail = (u: number, side: Side, setback: number) => {
    const f = edgeFrame(edge, u, 0, 0);
    const lateral = side * ((side < 0 ? f.leftOuter : f.rightOuter) + setback);
    return [f.x + lateral * f.rx, f.y + 1.69, f.z + lateral * f.rz] as [number, number, number];
  };
  h.at(0, 0);
  for (let u = tunnel.startU + 3; u < tunnel.endU - 4; u += step) {
    const end = Math.min(u + step, tunnel.endU - 4);
    for (const side of [-1, 1] as const) {
      h.beam(rail(u, side, 1.03), rail(end, side, 1.03), 0.29, P.steelDeep, 0.30);
      h.beam(rail(u + 0.065, side, 0.873), rail(end - 0.065, side, 0.873), 0.080, P.serviceAmber, 0.063);
    }
  }
}

function islandPanels(h: Harbour, edge: CompiledEdge): void {
  // Put absorptive panels on the inside of each short cut and step them down to
  // the open rail at the bend exits. Keep them below the existing chevron signs.
  for (const [start, end, side, top] of [[9, 67, -1, 2.4], [116, 146, 1, 1.72], [199, 256, -1, 2.18]] as const) {
    const count = Math.ceil((end - start) / 4.8);
    for (let i = 0; i < count; i++) {
      const length = (end - start) / count;
      const u = start + (i + 0.5) * length;
      const f = edgeFrame(edge, u, 0, 0);
      const x = -side * ((side < 0 ? f.leftOuter : f.rightOuter) + 2.0);
      const panelH = i < count - 5 ? top : 0.62 + (top - 0.62) * (count - i - 1) / 5;
      h.at(f.x, f.z, headingOf(f.tx, f.tz), f.y);
      h.box(x, 0.22, 0, 0.73, 0.58, length - 0.04, P.concreteDark);
      h.box(x, 0.45 + panelH * 0.5, 0, 0.23, panelH, length - 0.11, 0x3d5457);
      h.box(x, 0.48 + panelH, 0, 0.31, 0.075, length - 0.07, 0x617071);
      for (let j = 0; j < 3; j++) {
        h.box(x + side * 0.12, 0.44 + (j + 0.6) * panelH / 3.1, 0, 0.035, 0.039, length - 0.17, 0x253c3d);
      }
      h.box(x, 0.51 + panelH * 0.5, -length / 2 + 0.06, 0.40, panelH + 0.16, 0.10, P.steelSlate);
    }
  }
}

export function emitTatsumiRoadside(h: Harbour, route: NetworkRoute, low: boolean): void {
  if (route.definition.cityDecorator !== 'tatsumi-wangan') return;
  bayStraight(h, route.edgeById('s0BayStraight')!);
  tubeService(h, route.edgeById('s3ImmersedTube')!, low);
  islandPanels(h, route.edgeById('s4IslandSBends')!);
}
