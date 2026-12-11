// Guards the arcade handling feel. Thresholds have headroom over the measured
// values recorded in docs/TUNING.md. If you change the feel on purpose, update
// both the thresholds here and that doc, and say so in your summary.
import { DEFAULT_CAR } from '../src/car/cars';
import { CarPhysics } from '../src/car/CarPhysics';
import { steerAndYaw } from '../src/car/handling';
import { emptyInput } from '../src/input/Keyboard';
import { describe, expect, it } from 'vitest';
import { DT, newPhysics, openTrack, simulate, turnResponse } from './harness';

const track = openTrack();

describe.each([120, 200, 250])('turning at %i km/h (keyboard full lock)', (kmh) => {
  const r = turnResponse(track, kmh);

  it('responds quickly — path reaches 90% of its turn rate within 0.35 s', () => {
    expect(r.path90).toBeLessThanOrEqual(0.35);
  });

  it('stays planted — under 6° of slide in a normal turn', () => {
    expect(r.steadySlipDeg).toBeLessThanOrEqual(6);
  });

  it('settles within 0.3 s of letting go', () => {
    expect(r.settle).toBeLessThanOrEqual(0.3);
  });

  it('does not count as a drift or fill nitro', () => {
    expect(r.everDrifting).toBe(false);
    expect(r.nitroGained).toBe(0);
  });

  it('is not twitchy — a 100 ms tap turns the car at most 10°', () => {
    expect(r.tapHeadingDeg).toBeLessThanOrEqual(10);
  });
});

describe('turns stay wide at speed', () => {
  it('full lock circle is at least 28 m at 200 km/h and 40 m at 250 km/h', () => {
    expect(turnResponse(track, 200).radius).toBeGreaterThanOrEqual(28);
    expect(turnResponse(track, 250).radius).toBeGreaterThanOrEqual(40);
  });
});

describe('Shift drift at 200 km/h', () => {
  // Shift + right for 0.8 s, keep steering to 1.4 s, then let go.
  const rows = simulate(track, 200, 2.4, (t) => ({ steer: t < 1.4 ? 1 : 0, handbrake: t < 0.8 }));
  const at = (t: number) => rows.find((r) => r.t >= t)!;

  it('builds a real drift angle', () => {
    expect(Math.abs(at(0.8).slipDeg)).toBeGreaterThanOrEqual(25);
  });

  it('never spins — slip stays at or under the cap', () => {
    const maxSlip = Math.max(...rows.map((r) => Math.abs(r.slipDeg)));
    expect(maxSlip).toBeLessThanOrEqual((DEFAULT_CAR.stats.maxSlip * 180) / Math.PI + 1);
  });

  it('keeps most of its speed', () => {
    expect(at(1.4).kmh).toBeGreaterThanOrEqual(170);
  });

  it('fills nitro', () => {
    expect(rows[rows.length - 1].nitro).toBeGreaterThanOrEqual(0.15);
  });

  it('straightens out within 0.4 s of letting go', () => {
    const straight = rows.find((r) => r.t > 1.4 && Math.abs(r.slipDeg) < 3);
    expect(straight).toBeDefined();
    expect(straight!.t - 1.4).toBeLessThanOrEqual(0.4);
  });
});

const originalDrift = { ...DEFAULT_CAR.stats, driftSteerResponse: 18, driftSteerReturn: 30,
  driftYawResponse: 30, handbrakeGrip: 1.1, handbrakeDrag: 0.12 };

describe.each([120, 200, 250])('sharp drift at %i km/h', kmh => {
  it('turns in and changes travel direction faster than the original in both directions', () => {
    for (const direction of [-1, 1]) {
      const input = (t: number) => ({ steer: t < 1.4 ? direction : 0, handbrake: t < 0.8 });
      const rows = simulate(track, kmh, 2.4, input), old = simulate(track, kmh, 2.4, input, originalDrift);
      const at = (r: typeof rows, t: number) => r.find(row => row.t >= t)!;
      expect(Math.abs(at(rows, 0.1).yaw)).toBeGreaterThan(Math.abs(at(old, 0.1).yaw) * 1.2);
      expect(Math.abs(at(rows, 0.2).path)).toBeGreaterThan(Math.abs(at(old, 0.2).path) * 1.1);
      expect(at(rows, 0.8).kmh).toBeLessThan(at(old, 0.8).kmh);
      expect(Math.max(...rows.map(r => Math.abs(r.slipDeg)))).toBeLessThanOrEqual(DEFAULT_CAR.stats.maxSlip * 180 / Math.PI + 1);
      expect(Math.abs(rows.at(-1)!.slipDeg)).toBeLessThan(3);
    }
  });

  it('countersteers sooner than the original without slowing rotation or resisting input', () => {
    for (const direction of [-1, 1]) {
      const input = (t: number) => ({ steer: t < 0.8 ? direction : -direction, handbrake: t < 0.8 });
      const rows = simulate(track, kmh, 1.3, input), old = simulate(track, kmh, 1.3, input, originalDrift);
      const reversed = (r: typeof rows) => r.find(row => row.t > 0.8 && row.yaw * direction < 0)!.t;
      expect(reversed(rows)).toBeLessThan(reversed(old));
      expect(rows.some(r => r.t > 0.8 && Math.abs(r.slipDeg) < 3)).toBe(true);
    }
  });
});

it('does not apply deliberate drift response settings to collision slides', () => {
  const state = () => ({ stats: { ...DEFAULT_CAR.stats }, heading: -0.5, vx: 0, vz: 50,
    yawRate: 0, steer: 1, slip: 0.5, handbraking: false, driftInputActive: false });
  const a = state(), b = state();
  b.stats.driftSteerResponse = 1; b.stats.driftSteerReturn = 1; b.stats.driftYawResponse = 1;
  const input = { ...emptyInput(), throttle: 1, steer: 1 };
  expect(steerAndYaw(a, input, DT)).toBe(steerAndYaw(b, input, DT));
  expect(a.heading).toBe(b.heading); expect(a.yawRate).toBe(b.yawRate);
});

it('clears drift input state on reset, placement, pool reuse, wrecking, flight and recovery', () => {
  for (const reuse of ['reset', 'place', 'activate', 'deactivate', 'wreck', 'air', 'settled']) {
    const physics = newPhysics(track), car = new CarPhysics(track, physics);
    try {
      car.placeAt(60, 0); car.driftInputActive = true;
      if (reuse === 'reset') { physics.reset(); car.reset(); }
      if (reuse === 'place') car.placeAt(60, 0);
      if (reuse === 'activate') car.activateAt(0, 0, 0, 0, 30);
      if (reuse === 'deactivate') car.deactivate();
      if (reuse === 'wreck') car.prepareWreckStep(DT);
      if (reuse === 'air') { car.airborne = true; car.drive(emptyInput(), DT); }
      if (reuse === 'settled') car.drive(emptyInput(), DT);
      expect(car.driftInputActive, reuse).toBe(false);
    } finally { physics.free(); }
  }
});
