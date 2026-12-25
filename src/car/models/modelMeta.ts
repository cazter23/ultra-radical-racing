// Pure-data visual manifest keyed by CarModelId: body-kit geometry anchors, crew-decal UV panel
// layouts, and stock rear-plate codes. Node-safe and compile-time exhaustive with `CAR_MODELS`.

export interface BodyKitSpec {
  readonly frontFlare: number;
  readonly rearFlare: number;
  readonly noseZ: number;
  readonly chinY: number;
  readonly hoodZ0: number;
  readonly hoodZ1: number;
  readonly hoodY0: number;
  readonly hoodY1: number;
  readonly hoodW: number;
  readonly roofZ: number;
  readonly roofY: number;
  readonly diffuserY: number;
  readonly squared?: boolean;
}

/** [doorZ, doorWidth, lowerY, height, roofZ, roofLen, rearQuarterY] */
export type DecalPanelRow = readonly [number, number, number, number, number, number, number];

export interface CarModelVisualMeta {
  readonly bodyKit: BodyKitSpec;
  readonly decalPanel: DecalPanelRow;
  readonly plateCode: string;
}

export const CAR_MODEL_META = {
  'arcade-coupe': {
    bodyKit: { frontFlare: 1.03, rearFlare: 1.065, noseZ: 2.28, chinY: 0.258, hoodZ0: 1.05, hoodZ1: 1.56, hoodY0: 0.80, hoodY1: 0.72, hoodW: 0.72, roofZ: -0.95, roofY: 1.29, diffuserY: 0.29 },
    decalPanel: [-0.02, 1.66, 0.39, 0.38, -0.38, 0.86, 0.65],
    plateCode: 'RS',
  },
  'bay-muscle': {
    bodyKit: { frontFlare: 1.055, rearFlare: 1.125, noseZ: 2.26, chinY: 0.278, hoodZ0: 0.72, hoodZ1: 1.38, hoodY0: 1.04, hoodY1: 0.99, hoodW: 0.78, roofZ: -1.48, roofY: 1.48, diffuserY: 0.31 },
    decalPanel: [-0.04, 1.63, 0.41, 0.44, -1.08, 0.68, 0.71],
    plateCode: 'GT',
  },
  'vector-wedge': {
    bodyKit: { frontFlare: 1.045, rearFlare: 1.095, noseZ: 2.28, chinY: 0.222, hoodZ0: 1.44, hoodZ1: 1.88, hoodY0: 0.65, hoodY1: 0.54, hoodW: 0.64, roofZ: -0.52, roofY: 1.14, diffuserY: 0.28 },
    decalPanel: [0.29, 1.08, 0.39, 0.32, 0.15, 0.98, 0.64],
    plateCode: 'S',
  },
  'kanjo-hatch': {
    bodyKit: { frontFlare: 1.00, rearFlare: 1.01, noseZ: 2.22, chinY: 0.258, hoodZ0: 1.10, hoodZ1: 1.58, hoodY0: 0.82, hoodY1: 0.75, hoodW: 0.72, roofZ: -1.94, roofY: 1.42, diffuserY: 0.29, squared: true },
    decalPanel: [0, 1.68, 0.39, 0.39, -0.84, 1.45, 0.65],
    plateCode: 'R',
  },
  'rally-sedan': {
    bodyKit: { frontFlare: 1.07, rearFlare: 1.08, noseZ: 2.26, chinY: 0.258, hoodZ0: 1.06, hoodZ1: 1.58, hoodY0: 0.90, hoodY1: 0.82, hoodW: 0.74, roofZ: -1.32, roofY: 1.42, diffuserY: 0.30 },
    decalPanel: [0.03, 1.64, 0.4, 0.41, -0.51, 1.18, 0.68],
    plateCode: 'EVO',
  },
  'solstice-gt': {
    bodyKit: { frontFlare: 1.04, rearFlare: 1.12, noseZ: 2.28, chinY: 0.224, hoodZ0: 1.44, hoodZ1: 1.88, hoodY0: 0.66, hoodY1: 0.55, hoodW: 0.64, roofZ: -0.56, roofY: 1.16, diffuserY: 0.28 },
    decalPanel: [0.28, 1.14, 0.38, 0.32, 0.05, 0.8, 0.63],
    plateCode: 'LM',
  },
  'kitsune-fastback': {
    bodyKit: { frontFlare: 1.02, rearFlare: 1.065, noseZ: 2.30, chinY: 0.252, hoodZ0: 1.04, hoodZ1: 1.56, hoodY0: 0.745, hoodY1: 0.665, hoodW: 0.70, roofZ: -0.98, roofY: 1.28, diffuserY: 0.29 },
    decalPanel: [-0.10, 1.56, 0.40, 0.36, -0.44, 1.16, 0.63],
    plateCode: 'KTS',
  },
  'sora-spyder': {
    bodyKit: { frontFlare: 0.99, rearFlare: 1.055, noseZ: 2.18, chinY: 0.252, hoodZ0: 1.18, hoodZ1: 1.66, hoodY0: 0.695, hoodY1: 0.615, hoodW: 0.66, roofZ: -0.34, roofY: 1.28, diffuserY: 0.29 },
    decalPanel: [0.08, 1.28, 0.39, 0.34, 0.03, 0.76, 0.64],
    plateCode: 'MR',
  },
  'bayside-gt': {
    bodyKit: { frontFlare: 1.01, rearFlare: 1.055, noseZ: 2.26, chinY: 0.258, hoodZ0: 0.78, hoodZ1: 1.48, hoodY0: 0.94, hoodY1: 0.895, hoodW: 0.76, roofZ: -0.92, roofY: 1.40, diffuserY: 0.29, squared: true },
    decalPanel: [-0.30, 1.38, 0.41, 0.40, -0.49, 0.88, 0.66],
    plateCode: '280',
  },
  'ronin-coupe': {
    bodyKit: { frontFlare: 1.03, rearFlare: 1.075, noseZ: 2.28, chinY: 0.256, hoodZ0: 1.04, hoodZ1: 1.56, hoodY0: 0.79, hoodY1: 0.71, hoodW: 0.72, roofZ: -0.98, roofY: 1.285, diffuserY: 0.29 },
    decalPanel: [-0.08, 1.54, 0.39, 0.37, -0.42, 0.90, 0.66],
    plateCode: 'RX',
  },
  'kurogane-wagon': {
    bodyKit: { frontFlare: 1.035, rearFlare: 1.055, noseZ: 2.26, chinY: 0.26, hoodZ0: 1.04, hoodZ1: 1.56, hoodY0: 0.88, hoodY1: 0.80, hoodW: 0.74, roofZ: -1.96, roofY: 1.41, diffuserY: 0.30, squared: true },
    decalPanel: [-0.02, 1.62, 0.40, 0.40, -0.86, 1.85, 0.67],
    plateCode: 'GTW',
  },
  'koru-gt': {
    bodyKit: { frontFlare: 1.055, rearFlare: 1.085, noseZ: 2.26, chinY: 0.258, hoodZ0: 1.02, hoodZ1: 1.58, hoodY0: 0.95, hoodY1: 0.88, hoodW: 0.78, roofZ: -1.32, roofY: 1.41, diffuserY: 0.30, squared: true },
    decalPanel: [0.02, 1.62, 0.40, 0.41, -0.54, 1.18, 0.70],
    plateCode: 'SV',
  },
  'sirocco-gt': {
    bodyKit: { frontFlare: 1.04, rearFlare: 1.115, noseZ: 2.32, chinY: 0.244, hoodZ0: 0.96, hoodZ1: 1.62, hoodY0: 0.839, hoodY1: 0.726, hoodW: 0.72, roofZ: -1.12, roofY: 1.28, diffuserY: 0.28 },
    decalPanel: [0.0, 1.54, 0.40, 0.38, -0.62, 1.00, 0.66],
    plateCode: 'V12',
  },
  'velune-gt': {
    bodyKit: { frontFlare: 1.04, rearFlare: 1.105, noseZ: 2.30, chinY: 0.232, hoodZ0: 1.46, hoodZ1: 1.94, hoodY0: 0.664, hoodY1: 0.560, hoodW: 0.64, roofZ: -0.24, roofY: 1.28, diffuserY: 0.28 },
    decalPanel: [0.26, 1.18, 0.39, 0.33, 0.08, 0.64, 0.65],
    plateCode: '45',
  },
  'helios-lt': {
    bodyKit: { frontFlare: 1.04, rearFlare: 1.12, noseZ: 2.31, chinY: 0.224, hoodZ0: 1.44, hoodZ1: 1.94, hoodY0: 0.609, hoodY1: 0.500, hoodW: 0.58, roofZ: -0.50, roofY: 1.23, diffuserY: 0.27 },
    decalPanel: [0.26, 1.12, 0.38, 0.31, 0.04, 1.08, 0.66],
    plateCode: 'H9',
  },
} satisfies Record<string, CarModelVisualMeta>;

export type CarModelId = keyof typeof CAR_MODEL_META;

export function hasCarModelMeta(modelId: string): modelId is CarModelId {
  return Object.hasOwn(CAR_MODEL_META, modelId);
}
