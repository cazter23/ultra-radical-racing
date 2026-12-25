import type { CircuitArtPlugin } from '../circuitArtRegistry';
import { emitTatsumiKit, reserveTatsumi } from '../tatsumiKit';
import { createTatsumiMotionRig } from '../tatsumiMotion';
import { tatsumiPaCars, tatsumiSpectators } from '../districtPasses/tatsumiDistrict';

export const tatsumiArtPlugin: CircuitArtPlugin = {
  id: 'tatsumi-wangan',
  reserve: reserveTatsumi,
  filterDecor(decorPlan) {
    // Keep East Tokyo Bay water, S3 immersed tube cutting, and S5 PA/ETC plazas clear of generic urban props,
    // and suppress generic Shinkai fork gantries (tatsumiKit authors dedicated J1/J2 Wangan split portals).
    decorPlan.forks = [];
    decorPlan.props = decorPlan.props.filter(
      p => p.kind !== 'canopy' && p.x <= 18 && !(p.x >= -525 && p.x <= -135 && p.z >= 170 && p.z <= 350),
    );
  },
  emitKit: emitTatsumiKit,
  createMotionRig: createTatsumiMotionRig,
  parkedCars: tatsumiPaCars,
  spectators: tatsumiSpectators,
};
