import { DDA } from '../../ai/aiConfig';
import { RACE } from '../raceConfig';
import type { System } from '../system';
import type { World } from '../world';

/** Confirmed progress snapshot before driving; never use XZ proximity for race gaps. */
export function rivalAssistanceSystem(world: World, laps?: number): System {
  world.resetHooks.push(() => {
    for (const car of world.cars) { car.driver?.clearCatchup?.(); car.driver?.clearDifficulty?.(); }
  });
  return { step(dt) {
    const race = world.race;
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
      car.driver.updateDifficulty?.(car.phys, active ? world.dda.requested : 0, dt, freeze, !active || !world.dda.eligible);
    }
  } };
}
