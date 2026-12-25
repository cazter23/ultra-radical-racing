import { DDA } from '../../ai/aiConfig';
import { RACE } from '../raceConfig';
import type { System } from '../system';
import type { World } from '../world';

/** Confirmed progress snapshot before driving; never use XZ proximity for race gaps. */
export function rivalAssistanceSystem(world: World, laps?: number, mpCatchup = false): System {
  world.resetHooks.push(() => {
    for (const car of world.cars) { car.driver?.clearCatchup?.(); car.driver?.clearDifficulty?.(); }
  });
  return { step(dt) {
    const race = world.race;
    if (world.players.length > 1) {
      let leadProgress = -Infinity;
      let anyHumanUnfinished = false;
      for (const p of world.players) {
        const st = race?.cars.get(p);
        if (st && st.finishTime === null) {
          anyHumanUnfinished = true;
          if (st.progress > leadProgress) leadProgress = st.progress;
        }
      }
      for (const car of world.cars) {
        if (car.role !== 'rival' || !car.driver) continue;
        const own = race?.cars.get(car);
        const gap = mpCatchup && race?.phase === 'racing' && anyHumanUnfinished && own?.finishTime === null
          ? leadProgress - own.progress : 0;
        car.driver.updateCatchup?.(car.phys, gap > 0 && gap < world.track.length ? gap : 0, dt);
        car.driver.updateDifficulty?.(car.phys, 0, dt, false, true);
      }
      return;
    }

    const player = race?.cars.get(world.player);
    for (const car of world.cars) {
      if (car.role !== 'rival' || !car.driver) continue;
      const own = race?.cars.get(car);
      const gap = race?.phase === 'racing' && player?.finishTime === null && own?.finishTime === null
        ? player.progress - own.progress : 0;
      car.driver.updateCatchup?.(car.phys, gap > 0 && gap < world.track.length ? gap : 0, dt);
      const active = race?.phase === 'racing' && player?.finishTime === null && own?.finishTime === null;
      const freeze = Math.abs(gap) < DDA.closeGap ||
        (player?.progress ?? 0) >= world.track.length * ((laps ?? RACE.laps) - DDA.finishFraction);
      // An Ace's standing assist doesn't depend on the player's DDA eligibility.
      car.driver.updateDifficulty?.(car.phys, active ? world.dda.requested : 0, dt, freeze, !active || (!world.dda.eligible && !car.driver.isAce));
    }
  } };
}
