import { DDA } from '../../ai/aiConfig';
import { PaceEstimator, SectorClock, type DdaDiagnostics } from '../../ai/dda';
import reference from '../../ai/ddaReference.json';
import type { CarStats } from '../../car/carStats';
import { NetworkRoute } from '../../track/NetworkRoute';
import { SHINKAI_BAY_TRACK } from '../../track/shinkaiBayDef';
import type { GameBus } from '../events';
import type { System } from '../system';
import type { World } from '../world';

/** Runs after race progress; measurements become requests for the next fixed step. */
export function ddaSystem(world: World, bus: GameBus): System {
  const diagnostics = world.dda as DdaDiagnostics;
  const estimator = new PaceEstimator(diagnostics);
  const clock = new SectorClock(world.track.length);
  const listeners = [
    bus.on('wallHit', e => { if (e.car === world.player && e.impact > DDA.impactThreshold) clock.invalidate(); }),
    bus.on('carHit', e => {
      if ((e.a === world.player || e.b === world.player) && e.impulse > DDA.impactThreshold) clock.invalidate();
    }),
    bus.on('wrongWay', e => { if (e.car === world.player && e.on) clock.invalidate(); }),
  ];
  const reset = () => { estimator.reset(); clock.reset(); };
  world.resetHooks.push(reset);
  let previousReason = '';
  return {
    step() {
      const race = world.race;
      const stats = world.player.phys.stats;
      let reason = 'Learning clean sectors';
      if (!DDA.enabled || DDA.strength <= 0) reason = 'Disabled';
      else if (!(world.track instanceof NetworkRoute) || world.track.definition !== SHINKAI_BAY_TRACK ||
        Math.abs(world.track.length - reference.length) > 0.001) reason = 'Uncalibrated track';
      else if (world.player.driver) reason = 'Autopilot';
      else if ((Object.keys(reference.stats) as (keyof CarStats)[]).some(k => stats[k] !== reference.stats[k])) reason = 'Uncalibrated car';
      else if (!race || race.phase !== 'racing' || race.cars.get(world.player)?.finishTime !== null) reason = 'Waiting for race';
      if (reason !== 'Learning clean sectors') {
        if (reason !== previousReason) reset();
        diagnostics.eligible = false; diagnostics.requested = 0; diagnostics.reason = previousReason = reason;
        return;
      }
      diagnostics.eligible = true; previousReason = reason; diagnostics.reason = reason;
      if (race!.wrongWay) clock.invalidate();
      const sample = clock.step(race!.cars.get(world.player)!.progress, race!.elapsed, world.player.phys.placementRevision);
      if (sample) estimator.add(sample.seconds, reference.seconds[sample.sector]);
      if (diagnostics.samples >= 3) diagnostics.reason = 'Adapting';
    },
    dispose() { for (const unsubscribe of listeners) unsubscribe(); },
  };
}
