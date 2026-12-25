import type { CircuitArtPlugin } from '../circuitArtRegistry';
import { emitArashiKit, reserveArashi } from '../arashiKit';
import { createArashiMotionRig } from '../arashiMotion';
import { arashiSpectators, arashiYardCars } from '../districtPasses/arashiDamStructures';

export const arashiArtPlugin: CircuitArtPlugin = {
  id: 'arashi-dam',
  skipGenericBroadcastSpire: true,
  warmTunnelLighting: true,
  reserve: reserveArashi,
  filterDecor(decorPlan) {
    // Keep Arashi Dam's mountain hydro canyon free of generic urban kiosks/canopies/parked cars,
    // and clear S0 Powerhouse straight of extra floodlight masts so the Arch Dam vista stays clean.
    decorPlan.props = decorPlan.props.filter(
      p => (p.kind === 'floodlight' || p.kind === 'utility') && !(p.x > -24 && p.x < 24 && p.z > -255 && p.z < -25),
    );
  },
  emitKit: emitArashiKit,
  createMotionRig: createArashiMotionRig,
  parkedCars: arashiYardCars,
  spectators: arashiSpectators,
};
