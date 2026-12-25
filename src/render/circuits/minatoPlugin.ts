import type { CircuitArtPlugin } from '../circuitArtRegistry';
import { emitMinatoKit, reserveMinato } from '../minatoKit';
import { createMinatoMotionRig } from '../minatoMotion';
import { minatoCustomsCars, minatoSpectators } from '../districtPasses/minatoInterchange';

export const minatoArtPlugin: CircuitArtPlugin = {
  id: 'minato-interchange',
  skipGenericBroadcastSpire: true,
  reserve: reserveMinato,
  emitKit: emitMinatoKit,
  createMotionRig: createMinatoMotionRig,
  parkedCars: minatoCustomsCars,
  spectators: minatoSpectators,
};
