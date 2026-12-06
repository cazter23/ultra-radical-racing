import type { CarEntity, World } from '../world';
import type { GameBus } from '../events';
import type { System } from '../system';

/**
 * A scrape along a wall hits again and again; hits closer together than this are one impact.
 * (Seconds of sim time; sim detail, not a feel knob.)
 */
const WALL_HIT_GAP = 0.25;
/** During a scrape, a hit still emits if it is harder than this (m/s)... */
const ESCALATION_MIN_IMPACT = 6;
/** ...and at least this many times the hardest impact since the scrape began. */
const ESCALATION_RATIO = 1.5;

interface Prev {
  drifting: boolean;
  boosting: boolean;
  nearWall: boolean;
  nearCar: boolean;
  lastWallImpactT: number;
  /** Hardest impact since the current scrape began. */
  scrapeMax: number;
}

/**
 * Fixed step 3: turns physics state into events. `CarPhysics` knows nothing about the bus; this
 * compares each car with how it was last step and emits once per transition. Runs inside the
 * fixed step, so events are deterministic.
 */
export function eventDetectionSystem(world: World, bus: GameBus): System {
  const prev = new Map<CarEntity, Prev>();
  world.resetHooks.push(() => prev.clear());
  const stateOf = (car: CarEntity) => {
    let s = prev.get(car);
    if (!s) {
      s = { drifting: false, boosting: false, nearWall: false, nearCar: false, lastWallImpactT: -Infinity, scrapeMax: 0 };
      prev.set(car, s);
    }
    return s;
  };

  return {
    step() {
      for (const car of world.cars) {
        const p = car.phys;
        const s = stateOf(car);

        if (p.wallImpact > 0) {
          const impact = p.wallImpact;
          const newScrape = world.time - s.lastWallImpactT > WALL_HIT_GAP;
          if (newScrape) s.scrapeMax = 0;
          // A scrape is one event, but a much harder hit in the middle of it is a new impact.
          const escalated = !newScrape && impact > ESCALATION_MIN_IMPACT && impact >= ESCALATION_RATIO * s.scrapeMax;
          if (newScrape || escalated) bus.emit('wallHit', { car, impact });
          if (impact > s.scrapeMax) s.scrapeMax = impact;
          s.lastWallImpactT = world.time;
        }
        if (p.nearMissWall && !s.nearWall) bus.emit('nearMiss', { car, kind: 'wall' });
        if (p.nearMissCar && !s.nearCar) bus.emit('nearMiss', { car, kind: 'car' });
        if (p.drifting !== s.drifting) bus.emit(p.drifting ? 'driftStart' : 'driftEnd', { car });
        if (p.boosting !== s.boosting) bus.emit(p.boosting ? 'nitroStart' : 'nitroEnd', { car });

        s.nearWall = p.nearMissWall;
        s.nearCar = p.nearMissCar;
        s.drifting = p.drifting;
        s.boosting = p.boosting;
      }

      if (world.contacts.length) {
        const byPhys = new Map(world.cars.map((c) => [c.phys, c]));
        for (const c of world.contacts) bus.emit('carHit', { a: byPhys.get(c.a)!, b: byPhys.get(c.b)!, impulse: c.impulse });
      }
    },
  };
}
