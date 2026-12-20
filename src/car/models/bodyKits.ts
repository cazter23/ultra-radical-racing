import type { BodyKitStyle } from '../customization';
import { box, profile, type ModelStyle, type Parts } from './kit';
import { axleArch, block, neutralUv, planarUv, rail } from './shapes';
import { STREET_KIT_SPECS } from './streetShapes';
import { SUPER_KIT_SPECS } from './superShapes';
import { TUNER_KIT_SPECS } from './tunerShapes';

interface KitSpec {
  frontFlare: number;
  rearFlare: number;
  noseZ: number;
  chinY: number;
  hoodZ0: number;
  hoodZ1: number;
  hoodY0: number;
  hoodY1: number;
  hoodW: number;
  roofZ: number;
  roofY: number;
  diffuserY: number;
  squared?: boolean;
}

const KIT_SPECS: Record<string, KitSpec> = {
  'arcade-coupe': { frontFlare: 1.03, rearFlare: 1.065, noseZ: 2.28, chinY: 0.258, hoodZ0: 1.05, hoodZ1: 1.56, hoodY0: 0.80, hoodY1: 0.72, hoodW: 0.72, roofZ: -0.95, roofY: 1.29, diffuserY: 0.29 },
  'bay-muscle': { frontFlare: 1.055, rearFlare: 1.125, noseZ: 2.26, chinY: 0.278, hoodZ0: 0.72, hoodZ1: 1.38, hoodY0: 1.04, hoodY1: 0.99, hoodW: 0.78, roofZ: -1.48, roofY: 1.48, diffuserY: 0.31 },
  'vector-wedge': { frontFlare: 1.045, rearFlare: 1.095, noseZ: 2.28, chinY: 0.222, hoodZ0: 1.44, hoodZ1: 1.88, hoodY0: 0.65, hoodY1: 0.54, hoodW: 0.64, roofZ: -0.52, roofY: 1.14, diffuserY: 0.28 },
  'kanjo-hatch': { frontFlare: 1.00, rearFlare: 1.01, noseZ: 2.22, chinY: 0.258, hoodZ0: 1.10, hoodZ1: 1.58, hoodY0: 0.82, hoodY1: 0.75, hoodW: 0.72, roofZ: -1.94, roofY: 1.42, diffuserY: 0.29, squared: true },
  'rally-sedan': { frontFlare: 1.07, rearFlare: 1.08, noseZ: 2.26, chinY: 0.258, hoodZ0: 1.06, hoodZ1: 1.58, hoodY0: 0.90, hoodY1: 0.82, hoodW: 0.74, roofZ: -1.32, roofY: 1.42, diffuserY: 0.30 },
  'solstice-gt': { frontFlare: 1.04, rearFlare: 1.12, noseZ: 2.28, chinY: 0.224, hoodZ0: 1.44, hoodZ1: 1.88, hoodY0: 0.66, hoodY1: 0.55, hoodW: 0.64, roofZ: -0.56, roofY: 1.16, diffuserY: 0.28 },
};

// Merged lazily on first use so ESM imports stay free of circular TDZ with shapes.ts.
let allKitSpecs: Record<string, KitSpec> | null = null;
function kitSpecFor(modelId: string): KitSpec {
  if (!allKitSpecs) {
    allKitSpecs = { ...KIT_SPECS, ...STREET_KIT_SPECS, ...TUNER_KIT_SPECS, ...SUPER_KIT_SPECS };
  }
  return allKitSpecs[modelId] ?? allKitSpecs['arcade-coupe'];
}

function addOverfender(
  p: Parts,
  zCenter: number,
  arch: { centerY: number; radius: number },
  xPos: number,
  thickness: number,
  rOutAdd: number,
  squared: boolean,
  withStrip: boolean,
) {
  const curve = (v: number) => (squared ? Math.sign(v) * Math.abs(v) ** 0.61 : v);
  const lip: [number, number][] = [];
  const rIn = arch.radius + 0.005;
  const rOut = arch.radius + rOutAdd;
  for (const outer of [true, false]) {
    for (let i = 0; i <= 20; i++) {
      const a = ((outer ? i : 20 - i) * Math.PI) / 20;
      const r = outer ? rOut : rIn;
      lip.push([zCenter + curve(Math.cos(a)) * r, arch.centerY + curve(Math.sin(a)) * r]);
    }
  }
  p.paint.push(neutralUv(profile(lip, thickness, xPos, 0.005)));
  if (withStrip) {
    const side = Math.sign(xPos);
    const barZ = zCenter + (zCenter > 0 ? -rOut - 0.015 : rOut + 0.015);
    p.strip.push(box(0.012, 0.14, 0.016, xPos + side * (thickness * 0.45), arch.centerY + rIn * 0.48, barZ));
  }
}

/** Applies Street Aero, Widebody, or 2045 Cyber kit upgrades on top of any base shell. */
export function applyBodyKit(p: Parts, modelId: string, style: ModelStyle, bodyKit: BodyKitStyle) {
  if (bodyKit === 'stock') return;
  const spec = kitSpecFor(modelId);
  const rearArch = axleArch(style, 'rear');
  const frontArch = axleArch(style, 'front');
  const isWide = bodyKit === 'widebody' || bodyKit === 'cyber';
  const isCyber = bodyKit === 'cyber';

  // Extended carbon front splitter + tension rods + bumper dive-plane canards.
  const lipFrontZ = spec.noseZ + (isWide ? 0.085 : 0.055);
  p.dark.push(profile([
    [spec.noseZ - 0.22, spec.chinY - 0.012],
    [lipFrontZ, spec.chinY - 0.022],
    [lipFrontZ - 0.01, spec.chinY + 0.008],
    [spec.noseZ - 0.20, spec.chinY + 0.016],
  ], isWide ? 1.98 : 1.92));

  for (const side of [-1, 1]) {
    p.chrome.push(rail([
      [side * 0.44, spec.chinY + 0.008, lipFrontZ - 0.02],
      [side * 0.44, spec.chinY + 0.135, spec.noseZ - 0.04],
    ], 0.007));

    // Twin stepped bumper canards strictly forward of front wheel well (z > 1.95).
    p.dark.push(profile([
      [spec.noseZ - 0.24, spec.chinY + 0.08],
      [spec.noseZ + 0.01, spec.chinY + 0.055],
      [spec.noseZ, spec.chinY + 0.072],
      [spec.noseZ - 0.24, spec.chinY + 0.098],
    ], 0.085, side * (isWide ? 0.96 : 0.92), 0.003));
    if (isCyber) {
      block(p, 'strip', 0.012, 0.085, 0.16, side * 0.99, spec.chinY + 0.055, spec.noseZ - 0.10);
      block(p, 'accent', 0.024, 0.11, 0.24, side * 0.99, spec.chinY + 0.045, spec.noseZ - 0.11);
    }

    // Extended side-skirt rocker blades strictly between wheels (|z| <= 0.88).
    const skirtX = side * (isWide ? 1.075 : 1.045);
    block(p, 'dark', isWide ? 0.12 : 0.08, 0.026, 1.72, skirtX, 0.232, 0);
    block(p, 'dark', 0.024, 0.11, 0.24, skirtX + side * 0.04, 0.285, -0.76);
    if (isCyber) {
      block(p, 'strip', 0.012, 0.014, 1.60, skirtX + side * 0.058, 0.242, 0);
    }

    // Rear bumper aero spats strictly behind rear wheel well (z <= -1.96).
    block(p, 'dark', 0.09, 0.026, 0.28, side * (spec.rearFlare + (isWide ? 0.03 : 0)), spec.diffuserY, -2.14);
    block(p, 'dark', 0.022, 0.125, 0.24, side * (spec.rearFlare + (isWide ? 0.065 : 0.025)), spec.diffuserY + 0.045, -2.15);

    if (isWide) {
      addOverfender(p, -1.45, rearArch, side * (spec.rearFlare + 0.044), 0.115, 0.055, Boolean(spec.squared), isCyber);
      addOverfender(p, 1.45, frontArch, side * (spec.frontFlare + 0.044), 0.11, 0.054, Boolean(spec.squared), isCyber);
    }
  }

  // Deep extended multi-fin underbody diffuser + cyber/widebody aero extras.
  for (const x of [-0.46, -0.18, 0.18, 0.46]) {
    block(p, 'dark', 0.02, 0.115, 0.34, x, spec.diffuserY - 0.01, -2.22);
  }
  if (isCyber) {
    block(p, 'strip', 0.62, 0.012, 0.014, 0, spec.diffuserY + 0.015, -2.35);
    // Roof vortex generators along rear trailing glass edge.
    for (let i = -2; i <= 2; i++) {
      p.dark.push(profile([
        [spec.roofZ - 0.08, spec.roofY - 0.01],
        [spec.roofZ + 0.05, spec.roofY - 0.01],
        [spec.roofZ - 0.06, spec.roofY + 0.045],
      ], 0.018, i * 0.16, 0.002));
    }
  }
  if (isWide) {
    // Vented hood extraction louvers + center cowl bridge cleanly atop hood contour.
    const hmZ = (spec.hoodZ0 + spec.hoodZ1) * 0.5;
    const hmY = (spec.hoodY0 + spec.hoodY1) * 0.5;
    p.paint.push(planarUv(profile([
      [spec.hoodZ0, spec.hoodY0],
      [spec.hoodZ1, spec.hoodY1],
      [spec.hoodZ1 - 0.08, spec.hoodY1 + 0.036],
      [spec.hoodZ0 + 0.04, spec.hoodY0 + 0.042],
    ], spec.hoodW)));
    for (const s of [-1, 1]) {
      block(p, 'dark', 0.22, 0.014, 0.32, s * (spec.hoodW * 0.26), hmY + 0.034, hmZ);
    }
    if (isCyber) {
      block(p, 'strip', 0.02, 0.012, 0.34, 0, hmY + 0.044, hmZ);
    }
  }
}
