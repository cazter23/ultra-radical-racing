// Headless checks that the fixed-step systems turn physics state into events: once per
// transition, never once per step.
import { afterEach, describe, expect, it } from 'vitest';
import { CarPhysics } from '../src/car/CarPhysics';
import { EventBus, type GameEvents } from '../src/game/events';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { createWorld } from '../src/game/world';
import { emptyInput } from '../src/input/Keyboard';
import { DT, eventRig, freeEventRigs, getTrack, newPhysics, openTrack } from './harness';

const seconds = (s: number) => Math.round(s / DT);
const physicsWorlds: ReturnType<typeof newPhysics>[] = [];
afterEach(() => {
  freeEventRigs();
  for (const physics of physicsWorlds.splice(0)) physics.free();
});

describe('wallHit', () => {
  it('fires once per impact, not every step of a scrape', () => {
    const r = eventRig(getTrack(), 200);
    let impactSteps = 0;
    for (let i = 0; i < seconds(1.5); i++) {
      r.input.steer = 1; // full right lock into the wall, then scrape along it
      r.step();
      if (r.phys.wallImpact > 0) impactSteps++;
    }
    expect(impactSteps).toBeGreaterThan(50); // physics reports an impact on most steps of the scrape
    expect(r.count('wallHit')).toBe(1);
    const hit = r.events.find((e) => e.type === 'wallHit')!.payload as GameEvents['wallHit'];
    expect(hit.car).toBe(r.car);
    expect(hit.impact).toBeGreaterThan(3);
  });

  it('fires again for a separate impact on the other wall', () => {
    const r = eventRig(getTrack(), 200);
    for (let i = 0; i < seconds(5); i++) {
      const t = i * DT;
      r.input.steer = t < 1.5 ? 1 : t < 2.3 ? -1 : 0; // right wall, cross the road, left wall
      r.step();
    }
    expect(r.count('wallHit')).toBe(2);
  });
});

describe('drift events', () => {
  it('a Shift drift emits exactly one driftStart and one driftEnd', () => {
    const r = eventRig(openTrack(), 200);
    for (let i = 0; i < seconds(4); i++) {
      const t = i * DT;
      const on = t > 0.3 && t < 1.3;
      r.input.handbrake = on;
      r.input.steer = on ? 1 : 0;
      r.step();
    }
    expect(r.count('driftStart')).toBe(1);
    expect(r.count('driftEnd')).toBe(1);
    expect(r.events.filter(e => e.type === 'driftStart' || e.type === 'driftEnd').map(e => e.type))
      .toEqual(['driftStart', 'driftEnd']);
  });

  it('a normal full-lock turn at 200 km/h emits no drift events', () => {
    const r = eventRig(openTrack(), 200);
    r.input.steer = 1;
    for (let i = 0; i < seconds(1.5); i++) r.step();
    expect(r.phys.slip).toBeLessThan(0.16); // really was a planted turn
    expect(r.count('driftStart')).toBe(0);
    expect(r.count('driftEnd')).toBe(0);
  });
});

describe('nitro events', () => {
  it('holding then releasing nitro emits one nitroStart and one nitroEnd', () => {
    const r = eventRig(openTrack(), 150);
    r.phys.nitro = 1;
    for (let i = 0; i < seconds(2); i++) {
      const t = i * DT;
      r.input.nitro = t > 0.3 && t < 1;
      r.step();
    }
    expect(r.events.filter(e => e.type === 'nitroStart' || e.type === 'nitroEnd').map(e => e.type))
      .toEqual(['nitroStart', 'nitroEnd']);
  });
});

describe('carHit and nearMiss', () => {
  it('a rear-end bump emits one carHit and one car nearMiss each, not one per step', () => {
    const track = getTrack();
    const physics = newPhysics(track);
    physicsWorlds.push(physics);
    const a = new CarPhysics(track, physics);
    const b = new CarPhysics(track, physics);
    a.placeAt(60, 0);
    b.placeAt(66, 0);
    a.vx = Math.sin(a.heading) * 50;
    a.vz = Math.cos(a.heading) * 50;
    const ca = { phys: a, role: 'player' as const, driver: null };
    const cb = { phys: b, role: 'rival' as const, driver: null };
    const world = createWorld(track, [ca, cb]);
    const bus = new EventBus<GameEvents>();
    const input = { ...emptyInput(), throttle: 1 };
    const systems = createStepSystems(world, bus, () => input);
    const hits: GameEvents['carHit'][] = [];
    const misses: GameEvents['nearMiss'][] = [];
    bus.on('carHit', (e) => hits.push(e));
    bus.on('nearMiss', (e) => misses.push(e));
    for (let i = 0; i < seconds(2); i++) stepWorld(world, systems, DT);
    expect(hits).toHaveLength(1);
    expect(hits[0].impulse).toBeGreaterThan(0);
    expect([hits[0].a, hits[0].b]).toEqual([ca, cb]);
    expect(misses.filter((m) => m.kind === 'car').length).toBeLessThanOrEqual(2); // at most once per car
  });
});

describe('EventBus', () => {
  it('stops delivering after unsubscribe', () => {
    const r = eventRig(openTrack(), 150);
    r.phys.nitro = 1;
    const seen: string[] = [];
    const off = r.bus.on('nitroStart', () => seen.push('start'));
    r.bus.on('nitroEnd', () => seen.push('end'));

    r.input.nitro = true;
    for (let i = 0; i < seconds(0.3); i++) r.step();
    expect(seen).toEqual(['start']);

    off();
    r.input.nitro = false;
    for (let i = 0; i < seconds(0.3); i++) r.step();
    r.input.nitro = true; // would be a second nitroStart
    for (let i = 0; i < seconds(0.3); i++) r.step();
    expect(seen).toEqual(['start', 'end']); // nitroEnd still delivered, further nitroStart not
    expect(r.count('nitroStart')).toBe(2); // other subscribers still see it
  });

  it('delivers to every subscriber and tolerates unsubscribing during emit', () => {
    const bus = new EventBus<{ ping: number }>();
    const got: number[] = [];
    const off = bus.on('ping', (n) => {
      got.push(n);
      off();
    });
    bus.on('ping', (n) => got.push(n * 10));
    bus.emit('ping', 1);
    bus.emit('ping', 2);
    expect(got).toEqual([1, 10, 20]);
  });
});
