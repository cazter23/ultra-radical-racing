import type { BodyKitStyle, CarMods, PaintSpec, WingStyle } from '../customization';
import type { CarVisual } from '../carMesh';
import { buildVisual, type ModelGeometry, type ModelStyle } from './kit';
import { SHAPES, buildGeometry } from './shapes';

export interface CarModelDef { id: string; name: string; style: ModelStyle; build(paint: PaintSpec, mods?: CarMods): CarVisual }
function model(id: string, name: string, style: ModelStyle): CarModelDef {
  const cache = new Map<string, ModelGeometry>();
  return {
    id, name, style,
    build(paint, mods) {
      const wing: WingStyle = mods?.wing ?? 'stock';
      const kit: BodyKitStyle = mods?.bodyKit ?? 'stock';
      const key = `${wing}:${kit}`;
      let geometry = cache.get(key);
      if (!geometry) {
        geometry = buildGeometry(id, SHAPES[id], style, wing, kit);
        cache.set(key, geometry);
      }
      return buildVisual(geometry, paint, style, mods);
    },
  };
}
export const CAR_MODELS = {
  'arcade-coupe': model('arcade-coupe', 'Shinkai RS', {
    headSegments: 12, lampSegments: 0,
    front: { radius: 0.37, width: 0.31, track: 0.99 }, rear: { radius: 0.38, width: 0.34, track: 1.02 },
    ride: { front: -0.025, rear: -0.01 }, camber: { front: 0.02, rear: 0.038 },
    rim: 'te37', caliper: 0xd92638, neon: false, boostHex: 0x00d8ff,
  }),
  'bay-muscle': model('bay-muscle', 'Breaker GT', {
    headSegments: 0, lampSegments: 0,
    front: { radius: 0.38, width: 0.32, track: 1.01 }, rear: { radius: 0.41, width: 0.38, track: 1.05 },
    ride: { front: -0.01, rear: 0.03 }, camber: { front: 0.015, rear: 0.025 },
    rim: 'deep-dish', caliper: 0xd99b26, neon: false, boostHex: 0xff6a1a,
  }),
  'vector-wedge': model('vector-wedge', 'Vector S', {
    headSegments: 16, lampSegments: 12,
    front: { radius: 0.35, width: 0.30, track: 1.00 }, rear: { radius: 0.37, width: 0.36, track: 1.07 },
    ride: { front: -0.04, rear: -0.03 }, camber: { front: 0.024, rear: 0.042 },
    rim: 'turbine', caliper: 0xe5c72e, neon: true, boostHex: 0x5578ff,
  }),
  'kanjo-hatch': model('kanjo-hatch', 'Kanjo R', {
    headSegments: 14, lampSegments: 0,
    front: { radius: 0.35, width: 0.29, track: 0.96 }, rear: { radius: 0.35, width: 0.30, track: 0.98 },
    ride: { front: -0.02, rear: -0.015 }, camber: { front: 0.028, rear: 0.042 },
    rim: 'five-spoke', caliper: 0xf2d129, neon: false, boostHex: 0xb8ff26,
  }),
  'rally-sedan': model('rally-sedan', 'Strada EVO', {
    headSegments: 11, lampSegments: 8,
    front: { radius: 0.38, width: 0.33, track: 1.01 }, rear: { radius: 0.38, width: 0.34, track: 1.02 },
    ride: { front: -0.01, rear: 0.005 }, camber: { front: 0.02, rear: 0.028 },
    rim: 'mesh', caliper: 0xd92638, neon: false, boostHex: 0xff2b55,
  }),
  'solstice-gt': model('solstice-gt', 'Solstice LM', {
    headSegments: 18, lampSegments: 0,
    front: { radius: 0.36, width: 0.32, track: 1.03 }, rear: { radius: 0.39, width: 0.39, track: 1.09 },
    ride: { front: -0.042, rear: -0.032 }, camber: { front: 0.025, rear: 0.04 },
    rim: 'turbine', caliper: 0x00d8f5, neon: true, boostHex: 0x38ffe0,
  }),
} satisfies Record<string, CarModelDef>;
export type CarModelId = keyof typeof CAR_MODELS;
export function isCarModelId(id: string): id is CarModelId { return Object.hasOwn(CAR_MODELS, id); }
export function getCarModel(id: string): CarModelDef {
  return isCarModelId(id) ? CAR_MODELS[id] : CAR_MODELS['arcade-coupe'];
}
