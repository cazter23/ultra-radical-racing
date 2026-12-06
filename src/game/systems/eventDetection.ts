import type { CarEntity, World } from '../world';
import type { GameBus } from '../events';
import type { System } from '../system';

/**
 * A scrape along a wall hits again and again; hits closer together than this are one impact.
 * (Seconds of sim time; sim detail, not a feel knob.)
 */
const WALL_HIT_GAP = 0.25;

interface Prev {
  drifting: boolean;
  boosting: boolean;
  nearWall: boolean;
  nearCar: boolean;
  lastWallImpactT: number;
}

/**
 * Fixed step 3: turns physics state into events. `CarPhysics` knows nothing about the bus; this
 * compares each car with how it was last step and emits once per transition. Runs inside the
 * fixed step, so events are deterministic.
 */
export function eventDetectionSystem(world: World, bus: GameBus): System {
  const prev = new Map<CarEntity, Prev>();
  const stateOf = (car: CarEntity) => {
    let s = prev.get(car);
    if (!s) {
      s = { drifting: false, boosting: false, nearWall: false, nearCar: false, lastWallImpactT: -Infinity };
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
          if (world.time - s.lastWallImpactT > WALL_HIT_GAP) bus.emit('wallHit', { car, impact: p.wallImpact });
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
