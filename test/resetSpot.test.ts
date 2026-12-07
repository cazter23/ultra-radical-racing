// R reset placement (src/game/resetSpot.ts) and what placeAt leaves behind.
import { afterEach, describe, expect, it } from 'vitest';
import { CAR_HALF_LENGTH } from '../src/car/carBody';
import type { CarPhysics } from '../src/car/CarPhysics';
import { EventBus, type GameEvents } from '../src/game/events';
import { buildRaceWorld, defaultRaceSetup, type RaceSetup } from '../src/game/raceSetup';
import { resetLateral } from '../src/game/resetSpot';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import type { World } from '../src/game/world';
import { emptyInput, type DriveInput } from '../src/input/Keyboard';
import type { NetworkRoute } from '../src/track/NetworkRoute';
import { DT } from './harness';

const CLEAR = 2 * CAR_HALF_LENGTH + 1;
const worlds: World[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.physics.free();
});

function world(overrides: Partial<RaceSetup>) {
  const w = buildRaceWorld(defaultRaceSetup(overrides));
  worlds.push(w);
  return w;
}
const gap = (a: CarPhysics, b: CarPhysics) => Math.hypot(a.x - b.x, a.z - b.z);
/** Game.ts's R handler, minus the visuals. */
const pressR = (w: World) => {
  const p = w.player.phys;
  p.placeAt(p.s, resetLateral(w, p, p.s));
};

describe('R reset spot', () => {
  it('keeps the centreline when nothing is near', () => {
    const w = world({ trackId: 'legacy', entrants: [{ driver: 'player' }] });
    const p = w.player.phys;
    expect(resetLateral(w, p, p.s)).toBe(0);
  });

  it('moves clear of a rival sitting on the centreline', () => {
    const w = world({ trackId: 'legacy', entrants: [{ driver: { ai: { skill: 0.9 } } }, { driver: 'player' }] });
    const p = w.player.phys, rival = w.cars[0].phys;
    rival.placeAt(p.s, 0);
    pressR(w);
    expect(gap(p, rival)).toBeGreaterThanOrEqual(CLEAR);
  });

  it('never lands on a centre-lane civilian or a stopped wreck', () => {
    const w = world({ trackId: 'legacy', entrants: [{ driver: 'player' }], traffic: { enabled: true, densityMul: 1 } });
    const systems = createStepSystems(w, new EventBus<GameEvents>(), () => emptyInput(), { countdown: false });
    stepWorld(w, systems, DT);
    const civ = w.traffic!.avoidanceObstacles.find((o) => Math.abs(o.lateral) < 0.5)!.phys;
    expect(civ).toBeDefined();
    const p = w.player.phys;
    p.placeAt(civ.s, 8.67); // stopped alongside, in the right lane
    pressR(w); // the old reset put the player at lateral 0: 0.00 m from the civilian
    expect(gap(p, civ)).toBeGreaterThanOrEqual(CLEAR);
  });

  it('never lands on a wreck that slid onto the centreline', () => {
    const w = world({ trackId: 'legacy', entrants: [{ driver: 'player' }], traffic: { enabled: true, densityMul: 1 } });
    const systems = createStepSystems(w, new EventBus<GameEvents>(), () => emptyInput(), { countdown: false });
    stepWorld(w, systems, DT);
    const slot = w.traffic!.pool.slots.find((s) => s.active)!; // obstacles follow ascending slot order
    const wreck = w.traffic!.avoidanceObstacles[0].phys;
    slot.wrecked = true;
    wreck.placeAt(wreck.s, 0.4); // pushed sideways, stopped
    const p = w.player.phys;
    p.placeAt(wreck.s, -8.67); // stopped beside it, so it stays visible and is never retired
    for (let i = 0; i < 90; i++) stepWorld(w, systems, DT);
    expect(slot.active && slot.wrecked).toBe(true);
    pressR(w);
    expect(gap(p, wreck)).toBeGreaterThanOrEqual(CLEAR);
  });

  it('ignores a car on the other deck (bridge over the street)', () => {
    const w = world({ trackId: 'elevation', entrants: [{ driver: { ai: { skill: 0.9 } } }, { driver: 'player' }] });
    const route = w.track as NetworkRoute;
    const bridgeS = route.occurrences.find((o) => o.edgeId === 'bridge')!.startS + 100; // x = 0, y = 8
    const p = w.player.phys, rival = w.cars[0].phys;
    rival.placeAt(bridgeS, 0);
    p.placeAt(250, 0); // street at z = 0, directly under the bridge
    expect(gap(p, rival)).toBeLessThan(0.5);
    expect(resetLateral(w, p, p.s)).toBe(0);
  });
});

describe('placeAt', () => {
  it('leaves the car at rest with no stale drift, boost or motion readouts (nitro kept)', () => {
    const w = world({ trackId: 'legacy', entrants: [{ driver: 'player' }] });
    let input: DriveInput = { ...emptyInput(), throttle: 1 };
    const systems = createStepSystems(w, new EventBus<GameEvents>(), () => input, { countdown: false });
    const p = w.player.phys;
    for (let i = 0; i < 360; i++) stepWorld(w, systems, DT);
    p.nitro = 1;
    input = { throttle: 1, brake: 0, steer: 1, nitro: true, handbrake: true };
    for (let i = 0; i < 60; i++) stepWorld(w, systems, DT);
    expect(p.drifting && p.boosting && p.handbraking).toBe(true);
    const nitro = p.nitro;

    p.placeAt(p.s, 0);
    expect({ fwd: p.fwdSpeed, lat: p.latSpeed, slip: p.slip, longAccel: p.longAccel, speed: p.speed })
      .toEqual({ fwd: 0, lat: 0, slip: 0, longAccel: 0, speed: 0 });
    expect([p.drifting, p.handbraking, p.boosting, p.nearMissWall, p.nearMissCar]).toEqual([false, false, false, false, false]);
    expect(p.nitro).toBe(nitro);
  });
});
