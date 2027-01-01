import type { CircuitArtPlugin } from '../circuitArtRegistry';
import { emitMinatoKit, reserveMinato } from '../minatoKit';
import { createMinatoMotionRig } from '../minatoMotion';
import { minatoCustomsCars, minatoSpectators } from '../districtPasses/minatoInterchange';

export const minatoArtPlugin: CircuitArtPlugin = {
  id: 'minato-interchange',
  skipGenericBroadcastSpire: true,
  reserve: reserveMinato,
  filterDecor(decorPlan) {
    decorPlan.props = decorPlan.props.filter(p => p.kind === 'floodlight' || (p.kind === 'utility' && p.y0 < 2));
  },
  emitKit: emitMinatoKit,
  createMotionRig: createMinatoMotionRig,
  parkedCars: minatoCustomsCars,
  spectators: minatoSpectators,
};
