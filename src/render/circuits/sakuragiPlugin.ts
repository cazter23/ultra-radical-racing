import type { CircuitArtPlugin } from '../circuitArtRegistry';
import { emitSakuragiKit, reserveSakuragi } from '../sakuragiKit';
import { createSakuragiMotionRig } from '../sakuragiMotion';
import { sakuragiSpectators, sakuragiStreetCars } from '../districtPasses/sakuragiStreets';

export const sakuragiArtPlugin: CircuitArtPlugin = {
  id: 'sakuragi-canal',
  skipGenericBroadcastSpire: true,
  reserve: reserveSakuragi,
  filterDecor(decorPlan) {
    // Keep Sakuragi free of generic modern urban canopies, kiosks and utility boxes while keeping functional race infrastructure.
    decorPlan.props = decorPlan.props.filter(
      p => p.kind !== 'canopy'
        && p.kind !== 'kiosk'
        && p.kind !== 'utility'
        && !(p.x >= -20 && p.x <= -8 && p.z >= -205 && p.z <= -8)
        && !(p.x >= 18 && p.x <= 58 && p.z >= -30 && p.z <= 155),
    );
  },
  emitKit: emitSakuragiKit,
  createMotionRig: createSakuragiMotionRig,
  parkedCars: sakuragiStreetCars,
  spectators: sakuragiSpectators,
};
