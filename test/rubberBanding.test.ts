import { afterEach, expect, it } from 'vitest';
import { CATCHUP } from '../src/ai/aiConfig';
import { buildRaceWorld, defaultRaceSetup } from '../src/game/raceSetup';
import { EventBus } from '../src/game/events';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { restartRace } from '../src/game/restart';
import { emptyInput } from '../src/input/Keyboard';
const saved = { ...CATCHUP };
afterEach(() => Object.assign(CATCHUP, saved));

function run(seed: number, enabled: boolean, strength = saved.strength) {
  CATCHUP.enabled = enabled;
  CATCHUP.strength = strength;
  const w = buildRaceWorld(defaultRaceSetup({ trackId: 'c1-shinkai-bay', seed, autopilot: true }));
  try {
    for (const [i, c] of w.cars.entries()) {
      c.phys.placeAt(w.track.startS + (c === w.player ? 300 : 60 - i * 12), i % 2 ? 3.6 : -3.6);
      c.phys.vx = Math.sin(c.phys.heading) * 60; c.phys.vz = Math.cos(c.phys.heading) * 60;
      c.phys.fwdSpeed = 60; c.phys.nitro = 0;
    }
    const systems = createStepSystems(w, new EventBus(), emptyInput, { countdown: false });
    let contacts = 0, blockedSteps = 0, walls = 0, assistanceSteps = 0, maximumSpeedBonus = 0;
    const simulate = () => {
      const trace: number[] = [];
      for (let n = 0; n < 120 * 25; n++) {
        stepWorld(w, systems, 1 / 120);
        if (n % 120 === 0) trace.push(w.cars[0].phys.x, w.cars[0].phys.z);
        contacts += w.contacts.filter(c => c.a !== w.player.phys && c.b !== w.player.phys).length;
        for (const c of w.cars.filter(c => c !== w.player)) {
          if (c.phys.touchingWall) walls++;
          if (c.phys.fwdSpeed < 20) blockedSteps++;
          if (c.driver!.driveModifiers(c.phys).speed > 1) assistanceSteps++;
          maximumSpeedBonus = Math.max(maximumSpeedBonus, c.driver!.driveModifiers(c.phys).speed - 1);
        }
      }
      return trace;
    };
    simulate();
    const player = w.race!.cars.get(w.player)!.progress;
    const gap = player - Math.max(...w.cars.filter(c => c !== w.player).map(c => w.race!.cars.get(c)!.progress));
    const metrics = { gap, contacts, blockedSteps, walls, assistanceSteps, maximumSpeedBonus };
    restartRace(w);
    const first = simulate(); restartRace(w); expect(simulate()).toEqual(first);
    return metrics;
  } finally { w.physics.free(); }
}

it.each([42, 1234])('seed %i: light catch-up helps without extra contacts and stays below the 1x bonus', seed => {
  const off = run(seed, false), original = run(seed, true, 1), on = run(seed, true);
  console.log('Catch-up comparison', seed, { off, original, on });
  expect(on.assistanceSteps).toBeGreaterThan(0);
  expect(on.gap).toBeLessThan(off.gap);
  // The new 0.35 default intentionally replaces the old stronger-than-1x requirement.
  // Compare the actual applied budget: final gap also depends on passing and ordinary nitro.
  expect(on.maximumSpeedBonus).toBeGreaterThan(0);
  expect(on.maximumSpeedBonus).toBeLessThanOrEqual(CATCHUP.speedBonus * saved.strength + 1e-12);
  expect(on.maximumSpeedBonus).toBeLessThan(original.maximumSpeedBonus);
  expect(on.contacts).toBeLessThanOrEqual(off.contacts);
  expect(on.walls).toBeLessThanOrEqual(off.walls);
}, 120_000);
