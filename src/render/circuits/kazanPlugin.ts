import type { CircuitArtPlugin } from '../circuitArtRegistry';
import { emitKazanKit, reserveKazan } from '../kazanKit';
import { createKazanMotionRig } from '../kazanMotion';
import { kazanSpectators, kazanYardCars } from '../districtPasses/kazanDistrict';

export const kazanArtPlugin: CircuitArtPlugin = {
  id: 'kazan-steelworks',
  skipGenericBroadcastSpire: true,
  warmTunnelLighting: true,
  reserve: reserveKazan,
  filterDecor(decorPlan) {
    // Keep Kazan Steelworks & open-pit quarry free of generic urban kiosks/canopies/parked cars & floating rim masts.
    decorPlan.props = decorPlan.props.filter(
      p => (p.kind === 'floodlight' || p.kind === 'utility')
        && !(p.x > -24 && p.x < 24 && p.z > -255 && p.z < -20)
        && !(p.x >= -520 && p.x <= 20 && p.z >= 100 && p.z <= 580),
    );
  },
  emitKit: emitKazanKit,
  createMotionRig: createKazanMotionRig,
  parkedCars: kazanYardCars,
  spectators: kazanSpectators,
};
