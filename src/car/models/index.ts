import type { PaintSpec } from '../customization';
import type { CarVisual } from '../carMesh';
import { buildVisual, type ModelGeometry, type ModelStyle } from './kit';
import { SHAPES, buildGeometry } from './shapes';

export interface CarModelDef { id: string; name: string; style: ModelStyle; build(paint: PaintSpec): CarVisual }
function model(id: string, name: string, style: ModelStyle): CarModelDef {
  let geometry: ModelGeometry | undefined;
  return { id, name, style, build(paint) { return buildVisual(geometry ??= buildGeometry(SHAPES[id], style), paint, style); } };
}
export const CAR_MODELS: Record<string, CarModelDef> = {
  'arcade-coupe': model('arcade-coupe', 'Shinkai RS', {
    front: { radius: 0.37, width: 0.30, track: 0.98 }, rear: { radius: 0.38, width: 0.32, track: 0.99 },
    ride: { front: 0, rear: 0 }, rim: 'five-spoke', caliper: 0xc42f32, neon: false,
  }),
  'bay-muscle': model('bay-muscle', 'Breaker GT', {
    front: { radius: 0.38, width: 0.31, track: 0.99 }, rear: { radius: 0.42, width: 0.37, track: 1.03 },
    ride: { front: 0, rear: 0.045 }, rim: 'deep-dish', caliper: 0xc89437, neon: false,
  }),
  'vector-wedge': model('vector-wedge', 'Vector S', {
    front: { radius: 0.35, width: 0.29, track: 0.98 }, rear: { radius: 0.37, width: 0.34, track: 1.06 },
    ride: { front: -0.035, rear: -0.025 }, rim: 'turbine', caliper: 0xd4bd32, neon: true,
  }),
};
export function getCarModel(id: string): CarModelDef {
  return Object.hasOwn(CAR_MODELS, id) ? CAR_MODELS[id] : CAR_MODELS['arcade-coupe'];
}
