import type { CircuitArtPlugin } from '../circuitArtRegistry';
import { emitKuroganeKit, reserveKurogane } from '../kuroganeKit';
import { createKuroganeMotionRig } from '../kuroganeMotion';
import { kuroganePaddockCars, kuroganeSpectators } from '../districtPasses/kuroganePaddock';
import { kuroganeGalleryFrames, kuroganeOverlookCars, kuroganePromenadeCars } from '../districtPasses/kuroganeRidge';

export const kuroganeArtPlugin: CircuitArtPlugin = {
  id: 'kurogane-ridge',
  skipGenericBroadcastSpire: true,
  reserve: reserveKurogane,
  emitKit: emitKuroganeKit,
  createMotionRig: createKuroganeMotionRig,
  extraTunnelFrames: kuroganeGalleryFrames,
  parkedCars: route => [...kuroganePaddockCars(), ...kuroganeOverlookCars(route), ...kuroganePromenadeCars(route)],
  spectators: (route, low) => kuroganeSpectators(low, route),
};
