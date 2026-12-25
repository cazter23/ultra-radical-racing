import type { BodyKitStyle, CarMods, PaintSpec, WingStyle } from '../customization';
import type { CarVisual } from '../carMesh';
import { buildVisual, type BuildVisualOptions, type ModelGeometry, type ModelStyle } from './kit';
import { CAR_MODEL_META, type BodyKitSpec, type CarModelId, type CarModelVisualMeta, type DecalPanelRow } from './modelMeta';
import { SHAPES, buildGeometry } from './shapes';
import { STREET_MODEL_STYLES } from './streetShapes';
import { SUPER_MODEL_STYLES } from './superShapes';
import { TUNER_MODEL_STYLES } from './tunerShapes';

export { CAR_MODEL_META, type BodyKitSpec, type CarModelId, type CarModelVisualMeta, type DecalPanelRow };

export interface CarModelDef {
  id: CarModelId;
  name: string;
  style: ModelStyle;
  readonly meta: CarModelVisualMeta;
  build(paint: PaintSpec, mods?: CarMods, options?: BuildVisualOptions): CarVisual;
}
function model(id: CarModelId, name: string, style: ModelStyle): CarModelDef {
  const cache = new Map<string, ModelGeometry>();
  const meta = CAR_MODEL_META[id];
  return {
    id, name, style, meta,
    build(paint, mods, options) {
      const wing: WingStyle = mods?.wing ?? 'stock';
      const kit: BodyKitStyle = mods?.bodyKit ?? 'stock';
      const key = `${wing}:${kit}`;
      let geometry = cache.get(key);
      if (!geometry) {
        geometry = buildGeometry(id, SHAPES[id], style, wing, kit);
        cache.set(key, geometry);
      }
      return buildVisual(geometry, paint, style, mods, options);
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
  'kitsune-fastback': model('kitsune-fastback', STREET_MODEL_STYLES['kitsune-fastback'].name, STREET_MODEL_STYLES['kitsune-fastback'].style),
  'sora-spyder': model('sora-spyder', STREET_MODEL_STYLES['sora-spyder'].name, STREET_MODEL_STYLES['sora-spyder'].style),
  'bayside-gt': model('bayside-gt', STREET_MODEL_STYLES['bayside-gt'].name, STREET_MODEL_STYLES['bayside-gt'].style),
  'ronin-coupe': model('ronin-coupe', TUNER_MODEL_STYLES['ronin-coupe'].name, TUNER_MODEL_STYLES['ronin-coupe'].style),
  'kurogane-wagon': model('kurogane-wagon', TUNER_MODEL_STYLES['kurogane-wagon'].name, TUNER_MODEL_STYLES['kurogane-wagon'].style),
  'koru-gt': model('koru-gt', TUNER_MODEL_STYLES['koru-gt'].name, TUNER_MODEL_STYLES['koru-gt'].style),
  'sirocco-gt': model('sirocco-gt', SUPER_MODEL_STYLES['sirocco-gt'].name, SUPER_MODEL_STYLES['sirocco-gt'].style),
  'velune-gt': model('velune-gt', SUPER_MODEL_STYLES['velune-gt'].name, SUPER_MODEL_STYLES['velune-gt'].style),
  'helios-lt': model('helios-lt', SUPER_MODEL_STYLES['helios-lt'].name, SUPER_MODEL_STYLES['helios-lt'].style),
} satisfies Record<CarModelId, CarModelDef>;
export function isCarModelId(id: string): id is CarModelId { return Object.hasOwn(CAR_MODELS, id); }
export function getCarModel(id: string): CarModelDef {
  return isCarModelId(id) ? CAR_MODELS[id] : CAR_MODELS['arcade-coupe'];
}
