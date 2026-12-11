import { afterEach, expect, it } from 'vitest';
import { CATCHUP, DDA, COMPETITIVE_AI, COMPETITIVE_PACES } from '../src/ai/aiConfig';
import { AIDriver } from '../src/ai/AIDriver';
import { advanceDifficulty, newDdaDiagnostics, PaceEstimator, SectorClock } from '../src/ai/dda';
import reference from '../src/ai/ddaReference.json';
import { EventBus, type GameEvents } from '../src/game/events';
import { buildRaceWorld, defaultRaceSetup } from '../src/game/raceSetup';
import { restartRace } from '../src/game/restart';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { ddaSystem } from '../src/game/systems/dda';
import { rivalAssistanceSystem } from '../src/game/systems/rivalAssistance';
import { emptyInput } from '../src/input/Keyboard';
import { NetworkRoute } from '../src/track/NetworkRoute';
const saved = { ...DDA }, savedCatchup = { ...CATCHUP };
afterEach(() => { Object.assign(DDA, saved); Object.assign(CATCHUP, savedCatchup); });

it('times sectors across lap boundaries and discards the standing start and repositioned partials', () => {
  const c = new SectorClock(800);
  expect(c.step(-10, 0, 1)).toBeNull();
  expect(c.step(10, 2, 1)).toBeNull(); // start line at t=1
  expect(c.step(110, 12, 1)).toBeNull(); // standing-start sector discarded
  expect(c.step(210, 22, 1)).toEqual({ sector: 1, seconds: 10 });
  c.invalidate(); expect(c.step(310, 32, 1)).toBeNull();
  expect(c.step(410, 42, 1)).toEqual({ sector: 3, seconds: 10 });
  expect(c.step(700, 45, 2)).toBeNull();
  expect(c.step(810, 56, 2)).toBeNull();
  expect(c.step(910, 66, 2)).toEqual({ sector: 0, seconds: 10 });
  c.reset(); expect(c.step(110, 0, 1)).toBeNull();
});

it.each([['fast', 0.9, 1], ['slow', 1.12, -1], ['neutral', 1.01, 0]] as const)(
  '%s pace needs three samples and ignores one exceptional sector', (_, multiplier, target) => {
    const state = newDdaDiagnostics(), estimator = new PaceEstimator(state);
    estimator.add(10 * multiplier, 10); estimator.add(10 * multiplier, 10);
    expect(state.requested).toBe(0);
    estimator.add(10 * multiplier, 10); expect(state.requested).toBe(target);
    estimator.add(1, 10); expect(state.requested).toBe(target);
    estimator.add(10 * multiplier, 10); expect(state.samples).toBe(5);
    estimator.add(10 * multiplier, 10); expect(state.samples).toBe(5);
    estimator.reset(); expect(state.samples).toBe(0); expect(state.requested).toBe(0);
  });
it('slews slowly, freezes increases and allows decreases', () => {
  expect(advanceDifficulty(0, 1, 1, false)).toBe(0.05);
  expect(advanceDifficulty(0, -1, 1, false)).toBe(-0.025);
  expect(advanceDifficulty(0, 1, 1, true)).toBe(0);
  expect(advanceDifficulty(0.5, 0, 1, true)).toBe(0.475);
});

function world() { return buildRaceWorld(defaultRaceSetup({ trackId: 'c1-shinkai-bay', seed: 42, laps: 3 })); }
it('records manual-player sectors, ignores crashes and resets, and disables unsupported conditions', () => {
  const w = world(), bus = new EventBus<GameEvents>();
  try {
    createStepSystems(w, bus, emptyInput, { countdown: false });
    const system = ddaSystem(w, bus), state = w.race!.cars.get(w.player)!;
    const size = w.track.length / 8;
    let time = 0;
    const cross = (progress: number, seconds = 5) => {
      state.progress = progress; time += seconds; w.race!.elapsed = time; system.step!(1 / 120);
    };
    cross(0); cross(size); // start sector discarded
    cross(size * 2); cross(size * 3); cross(size * 4);
    expect(w.dda.samples).toBe(3); expect(w.dda.requested).toBeGreaterThan(0);
    const learned = w.dda.requested;
    bus.emit('wallHit', { car: w.player, impact: 4 }); cross(size * 5);
    expect(w.dda.samples).toBe(3); expect(w.dda.requested).toBe(learned);
    w.player.phys.placeAt(w.player.phys.s, 0); cross(size * 5 + 1);
    cross(size * 6); expect(w.dda.samples).toBe(3);
    w.player.phys.stats.maxSpeed += 1; system.step!(1 / 120);
    expect(w.dda.reason).toBe('Uncalibrated car'); expect(w.dda.requested).toBe(0);
    w.player.phys.stats.maxSpeed -= 1; DDA.enabled = false; system.step!(1 / 120);
    expect(w.dda.reason).toBe('Disabled');
    restartRace(w); expect(w.dda.samples).toBe(0);
    system.dispose!();
  } finally { w.physics.free(); }
});

it('freezes nearby and final-quarter increases, resets all learned state and respects the shared budget', () => {
  const w = world();
  try {
    createStepSystems(w, new EventBus(), emptyInput, { countdown: false, laps: 3 });
    const rival = w.cars[0], driver = rival.driver!;
    const controller = rivalAssistanceSystem(w, 3);
    const diagnostics = w.dda as ReturnType<typeof newDdaDiagnostics>;
    diagnostics.requested = 1; diagnostics.eligible = true;
    const own = w.race!.cars.get(rival)!, player = w.race!.cars.get(w.player)!;
    own.progress = 100; player.progress = 120;
    controller.step!(1); expect(driver.difficultyAdjustment).toBe(0);
    player.progress = 500;
    for (let i = 0; i < 25; i++) controller.step!(1);
    expect(driver.difficultyAdjustment).toBe(1);
    const guidance = Object.create(w.track) as NetworkRoute;
    guidance.curvatureAt = () => 0; guidance.verticalCurvatureAt = () => 0; guidance.isJumpAt = () => false;
    const delay = COMPETITIVE_AI.nitroInitialDelayMax;
    COMPETITIVE_AI.nitroInitialDelayMax = 0;
    const solo = new AIDriver(guidance, -3.6, 0.94, 0, 71, true), car = rival.phys;
    COMPETITIVE_AI.nitroInitialDelayMax = delay;
    car.placeAt(80, -3.6); car.fwdSpeed = 60; car.nitro = 0;
    for (let i = 0; i < 25; i++) { solo.updateCatchup(car, 500, 1); solo.updateDifficulty(car, 1, 1, false); }
    solo.drive(car, [car], 0, 1 / 120);
    expect(solo.driveModifiers(car).speed).toBeCloseTo(1 + Math.max(DDA.speedBonus, CATCHUP.speedBonus * CATCHUP.strength));
    CATCHUP.enabled = false;
    solo.updateCatchup(car, 500, 1); solo.drive(car, [car], 0, 1 / 120);
    expect(solo.driveModifiers(car).speed).toBeCloseTo(1.03);
    car.nitro = 1; solo.drive(car, [car], 0, 1 / 120);
    expect(solo.driveModifiers(car).speed).toBe(1);
    driver.clearDifficulty(); player.progress = w.track.length * 2.8;
    controller.step!(1); expect(driver.difficultyAdjustment).toBe(0);
    restartRace(w); expect(driver.difficultyAdjustment).toBe(0); expect(w.dda.requested).toBe(0);
  } finally { w.physics.free(); }
});

it('runs a manual-input proxy deterministically with DDA on/off and learns sustained slow driving', () => {
  const run = (enabled: boolean) => {
    DDA.enabled = enabled;
    const w = world();
    try {
      const proxy = new AIDriver(w.track, -3.6, 0.94, 0, 71, true);
      const systems = createStepSystems(w, new EventBus(), () => {
        const input = proxy.drive(w.player.phys, w.physList, w.time, 1 / 120, 0.85);
        input.nitro = false; return input;
      }, { countdown: false });
      const simulate = () => {
        let contacts = 0, walls = 0, minimumRequest = 0, minimumApplied = 0;
        for (let i = 0; i < 120 * 70; i++) {
          stepWorld(w, systems, 1 / 120);
          minimumRequest = Math.min(minimumRequest, w.dda.requested);
          minimumApplied = Math.min(minimumApplied, ...w.cars.map(c => c.driver?.difficultyAdjustment ?? 0));
          contacts += w.contacts.length;
          walls += w.cars.filter(c => c.phys.touchingWall).length;
        }
        return { minimumRequest, minimumApplied, requested: w.dda.requested, samples: w.dda.samples, contacts, walls,
          positions: w.cars.map(c => [c.phys.x, c.phys.z, c.driver?.difficultyAdjustment ?? 0]) };
      };
      const first = simulate();
      restartRace(w); proxy.reset(); expect(simulate()).toEqual(first);
      return first;
    } finally { w.physics.free(); }
  };
  const off = run(false), on = run(true);
  expect(off.requested).toBe(0); expect(on.samples).toBeGreaterThanOrEqual(3);
  expect(on.minimumRequest).toBeLessThan(0);
  expect(on.minimumApplied).toBeLessThan(0);
  expect(on.contacts).toBeLessThanOrEqual(off.contacts);
  expect(on.walls).toBeLessThanOrEqual(off.walls);
  expect(reference.seconds).toHaveLength(8);
});

it('does not ease difficulty for one deliberately slow sector and rejects invalid sample values', () => {
  const state = newDdaDiagnostics(), estimator = new PaceEstimator(state);
  for (let i = 0; i < 5; i++) estimator.add(9, 10);
  estimator.add(100, 10); expect(state.requested).toBe(1);
  estimator.add(NaN, 10); estimator.add(0, 10);
  expect(state.samples).toBe(5); expect(state.requested).toBe(1);
});

it.each(['easy', 'normal', 'hard'] as const)('%s unlocks only three planning points and clears them on reset or disable', difficulty => {
  const w = buildRaceWorld(defaultRaceSetup({ trackId: 'c1-shinkai-bay', seed: 42, difficulty }));
  try {
    const d = w.cars[0].driver!, car = w.cars[0].phys;
    const base = COMPETITIVE_PACES[difficulty].lateralGrip;
    expect(d.cornerPlanningBudget).toBe(base);
    d.updateDifficulty(car, 1, 10, false); expect(d.cornerPlanningBudget).toBe(base + 1.5);
    d.updateDifficulty(car, 1, 10, false); expect(d.cornerPlanningBudget).toBe(base + 3);
    DDA.strength = 0.5; expect(d.cornerPlanningBudget).toBe(base + 1.5);
    DDA.enabled = false; expect(d.cornerPlanningBudget).toBe(base);
    DDA.enabled = true; d.reset(); expect(d.cornerPlanningBudget).toBe(base);
    d.updateDifficulty(car, -1, 40, false); expect(d.cornerPlanningBudget).toBe(base);
  } finally { w.physics.free(); }
});
