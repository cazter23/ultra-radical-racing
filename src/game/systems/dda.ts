import { DDA, type RaceDifficulty } from '../../ai/aiConfig';
import {
  findTrackReference, PaceEstimator, resolveSectorSeconds, SectorClock,
  type DdaDiagnostics, type DdaReferenceBook,
} from '../../ai/dda';
import reference from '../../ai/ddaReference.json';
import { NetworkRoute } from '../../track/NetworkRoute';
import type { GameBus } from '../events';
import type { System } from '../system';
import type { World } from '../world';

const REFERENCE_BOOK = reference as DdaReferenceBook;

function resolveRaceDifficulty(world: World): RaceDifficulty {
  for (let i = 0; i < world.cars.length; i++) {
    const car = world.cars[i];
    if (car.role === 'rival' && car.driver) return car.driver.raceDifficulty;
  }
  return 'normal';
}

/** Runs after race progress; measurements become requests for the next fixed step. */
export function ddaSystem(world: World, bus: GameBus): System {
  const diagnostics = world.dda as DdaDiagnostics;
  const estimator = new PaceEstimator(diagnostics);
  const trackRef = world.track instanceof NetworkRoute
    ? findTrackReference(world.track, REFERENCE_BOOK)
    : null;
  const difficulty = resolveRaceDifficulty(world);
  const sectorSeconds = trackRef
    ? resolveSectorSeconds(trackRef, world.player.phys.stats, difficulty)
    : null;
  const clock = new SectorClock(world.track.length, sectorSeconds?.length ?? 8);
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
      const playerState = race?.cars.get(world.player);
      let reason = 'Learning clean sectors';
      if (!DDA.enabled || DDA.strength <= 0) reason = 'Disabled';
      else if (world.players.length > 1) reason = 'Multiplayer';
      else if (!trackRef) reason = 'Uncalibrated track';
      else if (world.player.driver) reason = 'Autopilot';
      else if (!sectorSeconds) reason = 'Uncalibrated car';
      else if (!race || race.phase !== 'racing' || !playerState || playerState.finishTime !== null) reason = 'Waiting for race';
      if (reason !== 'Learning clean sectors') {
        if (reason !== previousReason) reset();
        diagnostics.eligible = false; diagnostics.requested = 0; diagnostics.reason = previousReason = reason;
        return;
      }
      diagnostics.eligible = true; previousReason = reason; diagnostics.reason = reason;
      if (race!.wrongWay) clock.invalidate();
      const sample = clock.step(playerState!.progress, race!.elapsed, world.player.phys.placementRevision);
      if (sample) estimator.add(sample.seconds, sectorSeconds![sample.sector]);
      if (diagnostics.samples >= 3) diagnostics.reason = 'Adapting';
    },
    dispose() { for (const unsubscribe of listeners) unsubscribe(); },
  };
}
