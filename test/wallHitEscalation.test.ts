// A scrape is one wallHit, but a much harder hit in the middle of it is a new impact. Drives the
// event-detection system directly with scripted impacts so the numbers are exact.
import { describe, expect, it } from 'vitest';
import { CarPhysics } from '../src/car/CarPhysics';
import { EventBus, type GameEvents } from '../src/game/events';
import { eventDetectionSystem } from '../src/game/systems/eventDetection';
import { createWorld } from '../src/game/world';
import { DT, getTrack, newPhysics } from './harness';

function rig() {
  const phys = new CarPhysics(getTrack(), newPhysics(getTrack()));
  const car = { phys, role: 'player' as const, driver: null };
  const world = createWorld(getTrack(), [car]);
  const bus = new EventBus<GameEvents>();
  const hits: number[] = [];
  bus.on('wallHit', (e) => hits.push(e.impact));
  const sys = eventDetectionSystem(world, bus);
  /** One fixed step with this wall impact (0 = no contact). */
  const step = (impact: number) => {
    phys.wallImpact = impact;
    sys.step!(DT);
    world.time += DT;
  };
  const scrape = (seconds: number, impact: number) => {
    for (let i = 0; i < Math.round(seconds / DT); i++) step(impact);
  };
  return { step, scrape, hits };
}

describe('wallHit during a scrape', () => {
  it('a scrape followed by a much harder hit emits twice', () => {
    const r = rig();
    r.step(5); // glancing contact: starts the scrape
    r.scrape(1, 1.5); // keeps scraping
    r.step(9); // hard hit mid-scrape: > 6 and ≥ 1.5 × 5
    r.scrape(0.5, 1.5);
    expect(r.hits).toEqual([5, 9]);
  });

  it('a scrape alone is still one event', () => {
    const r = rig();
    r.step(5);
    r.scrape(2, 1.2);
    expect(r.hits).toEqual([5]);
  });

  it('does not emit for a harder hit that is not 1.5× the scrape so far', () => {
    const r = rig();
    r.step(5);
    r.scrape(0.5, 1);
    r.step(7); // > 6 but < 7.5
    expect(r.hits).toEqual([5]);
  });

  it('does not emit for a 1.5× hit that is under 6 m/s', () => {
    const r = rig();
    r.step(2);
    r.scrape(0.5, 0.5);
    r.step(5.5); // ≥ 1.5 × 2 but ≤ 6
    expect(r.hits).toEqual([2]);
  });

  it('compares against the largest impact since the scrape began, not the last one', () => {
    const r = rig();
    r.step(5);
    r.scrape(0.3, 1);
    r.step(9); // escalation #1
    r.scrape(0.3, 1);
    r.step(12); // 12 < 1.5 × 9: swallowed
    r.step(14); // 14 < 1.5 × 12 (swallowed hits still count toward the largest): swallowed
    r.step(22); // 22 ≥ 1.5 × 14: escalation #2
    expect(r.hits).toEqual([5, 9, 22]);
  });

  it('a new scrape after a gap starts the comparison afresh', () => {
    const r = rig();
    r.step(20);
    r.scrape(0.3, 0); // gap > 0.25 s
    r.step(7); // a new, lighter impact: a fresh event, not compared with the old 20
    expect(r.hits).toEqual([20, 7]);
  });
});
