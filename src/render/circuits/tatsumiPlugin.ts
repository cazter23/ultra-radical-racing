import type { CircuitArtPlugin } from '../circuitArtRegistry';
import { emitTatsumiKit, reserveTatsumi } from '../tatsumiKit';
import { createTatsumiMotionRig } from '../tatsumiMotion';
import { tatsumiPaCars, tatsumiSpectators } from '../districtPasses/tatsumiDistrict';

export const tatsumiArtPlugin: CircuitArtPlugin = {
  id: 'tatsumi-wangan',
  reserve: reserveTatsumi,
  filterDecor(decorPlan, route) {
    // Keep East Tokyo Bay water, S3 immersed tube cutting (no floating y=0 cars over the -7 m bore!),
    // and S5 PA/ETC plazas clear of generic urban props, and suppress generic Shinkai fork gantries.
    decorPlan.forks = [];
    const tube = route.edgeById('s3ImmersedTube');
    const nearTube = (x: number, z: number) => {
      if (!tube) return false;
      for (let i = 0; i < tube.sampleCount; i += 3) {
        if (Math.hypot(tube.px[i] - x, tube.pz[i] - z) < 26) return true;
      }
      return false;
    };
    decorPlan.props = decorPlan.props.filter(
      p =>
        p.kind !== 'canopy'
        && p.x <= 18
        && !nearTube(p.x, p.z)
        && !(p.x >= -525 && p.x <= -135 && p.z >= 170 && p.z <= 350),
    );
  },
  emitKit: emitTatsumiKit,
  createMotionRig: createTatsumiMotionRig,
  parkedCars: tatsumiPaCars,
  spectators: tatsumiSpectators,
};
