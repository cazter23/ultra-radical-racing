import type { CircuitArtPlugin } from '../circuitArtRegistry';
import { emitYotsubaKit, reserveYotsuba } from '../yotsubaKit';
import { createYotsubaMotionRig } from '../yotsubaMotion';
import { yotsubaPlazaCars, yotsubaSpectators } from '../districtPasses/yotsubaConcourse';

export const yotsubaArtPlugin: CircuitArtPlugin = {
  id: 'yotsuba-metro',
  skipGenericBroadcastSpire: true,
  reserve: reserveYotsuba,
  filterDecor(decorPlan) {
    // Keep S0 concourse & S2 sunken rail cutting clear of generic sidewalk canopies/kiosks,
    // and strip generic neon canopies across S1 market storefronts & S5 plaza planters.
    decorPlan.props = decorPlan.props.filter(
      p => p.kind !== 'canopy'
        && !(p.kind === 'kiosk' && p.x >= -23 && p.x <= 74 && p.z >= 16 && p.z <= 202)
        && !(p.x >= -20 && p.x <= 20 && p.z >= -180 && p.z <= -10)
        && !(p.x >= 320 && p.x <= 435 && p.z >= -340 && p.z <= -120),
    );
  },
  emitKit: emitYotsubaKit,
  createMotionRig: createYotsubaMotionRig,
  parkedCars: yotsubaPlazaCars,
  spectators: yotsubaSpectators,
};
