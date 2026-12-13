import { CAR } from '../../car/carConfig';
import type { CarPhysics } from '../../car/CarPhysics';
import type { CarEntity, CarHitParticipant, World } from '../world';
import type { GameBus } from '../events';
import type { System } from '../system';

/**
 * A scrape along a wall hits again and again; hits closer together than this are one impact.
 * (Seconds of sim time; sim detail, not a feel knob.)
 */
const WALL_HIT_GAP = 0.25;
const NEAR_MISS_GAP = 0.45;
/** During a scrape, a hit still emits if it is harder than this (m/s)... */
const ESCALATION_MIN_IMPACT = 6;
/** ...and at least this many times the hardest impact since the scrape began. */
const ESCALATION_RATIO = 1.5;

interface Prev {
  airborne: boolean;
  grounded: boolean;
  drifting: boolean;
  boosting: boolean;
  nearWall: boolean;
  nearCar: boolean;
  lastNearWallT: number;
  lastNearCarT: number;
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
  const byPhys = new Map<CarPhysics, CarEntity>();
  for (const car of world.cars) byPhys.set(car.phys, car);
  world.resetHooks.push(() => prev.clear());
  const stateOf = (car: CarEntity) => {
    let s = prev.get(car);
    if (!s) {
      s = {
        airborne: false, grounded: true, drifting: false, boosting: false,
        nearWall: false, nearCar: false, lastNearWallT: -Infinity, lastNearCarT: -Infinity,
        lastWallImpactT: -Infinity, scrapeMax: 0,
      };
      prev.set(car, s);
    }
    return s;
  };

  return {
    step() {
      for (const car of world.cars) {
        const p = car.phys;
        const s = stateOf(car);

        if (p.airborne && !s.airborne) bus.emit('takeoff', { car });
        if (p.grounded && !s.grounded && p.landedAirTime > 0
          && (p.landedAirTime >= CAR.landingMinAir || p.landImpact >= 3)) {
          bus.emit('landing', { car, impact: p.landImpact, airTime: p.landedAirTime });
        }
        s.airborne = p.airborne;
        s.grounded = p.grounded;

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
        if (p.nearMissWall && !s.nearWall && world.time - s.lastNearWallT >= NEAR_MISS_GAP) {
          s.lastNearWallT = world.time;
          bus.emit('nearMiss', { car, kind: 'wall' });
        }
        if (p.nearMissCar && !s.nearCar && world.time - s.lastNearCarT >= NEAR_MISS_GAP) {
          s.lastNearCarT = world.time;
          bus.emit('nearMiss', { car, kind: 'car' });
        }
        if (p.drifting !== s.drifting) bus.emit(p.drifting ? 'driftStart' : 'driftEnd', { car });
        if (p.boosting !== s.boosting) bus.emit(p.boosting ? 'nitroStart' : 'nitroEnd', { car });

        s.nearWall = p.nearMissWall;
        s.nearCar = p.nearMissCar;
        s.drifting = p.drifting;
        s.boosting = p.boosting;
      }

      if (world.contacts.length) {
        const traffic = world.traffic;
        if (traffic) {
          const lookup = traffic.lookup;
          for (let k = 0; k < world.contacts.length; k++) {
            const c = world.contacts[k];
            const recA = lookup.getByColliderHandle(c.a.collider.handle);
            const recB = lookup.getByColliderHandle(c.b.collider.handle);
            if (!recA || !recB) continue;
            const a: CarHitParticipant = recA.entrant ?? {
              phys: recA.phys,
              role: 'traffic',
              slotId: recA.slotId,
              generation: recA.generation,
            };
            const b: CarHitParticipant = recB.entrant ?? {
              phys: recB.phys,
              role: 'traffic',
              slotId: recB.slotId,
              generation: recB.generation,
            };
            bus.emit('carHit', { a, b, impulse: c.impulse });
          }
        } else {
          if (byPhys.size !== world.cars.length) {
            byPhys.clear();
            for (const car of world.cars) byPhys.set(car.phys, car);
          }
          for (let k = 0; k < world.contacts.length; k++) {
            const c = world.contacts[k];
            bus.emit('carHit', { a: byPhys.get(c.a)!, b: byPhys.get(c.b)!, impulse: c.impulse });
          }
        }
      }
    },
  };
}
