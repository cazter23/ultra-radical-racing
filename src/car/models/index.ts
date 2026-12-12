import type { PaintSpec } from '../customization';
import type { CarVisual } from '../carMesh';
import { buildVisual, type ModelGeometry } from './kit';
import { SHAPES, buildGeometry } from './shapes';

export interface CarModelDef { id: string; name: string; build(paint: PaintSpec): CarVisual }
function model(id: string, name: string): CarModelDef {
  let geometry: ModelGeometry | undefined;
  return { id, name, build(paint) { return buildVisual(geometry ??= buildGeometry(SHAPES[id]), paint); } };
}
export const CAR_MODELS: Record<string, CarModelDef> = {
  'arcade-coupe': model('arcade-coupe', 'Shinkai RS'),
  'bay-muscle': model('bay-muscle', 'Breaker GT'),
  'vector-wedge': model('vector-wedge', 'Vector S'),
};
export function getCarModel(id: string): CarModelDef {
  return Object.hasOwn(CAR_MODELS, id) ? CAR_MODELS[id] : CAR_MODELS['arcade-coupe'];
}
