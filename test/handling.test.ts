// Guards the arcade handling feel. Thresholds have headroom over the measured
// values recorded in docs/TUNING.md. If you change the feel on purpose, update
// both the thresholds here and that doc, and say so in your summary.
import { DEFAULT_CAR } from '../src/car/cars';
import { describe, expect, it } from 'vitest';
import { openTrack, simulate, turnResponse } from './harness';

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

  it('straightens out within 0.6 s of letting go', () => {
    const straight = rows.find((r) => r.t > 1.4 && Math.abs(r.slipDeg) < 3);
    expect(straight).toBeDefined();
    expect(straight!.t - 1.4).toBeLessThanOrEqual(0.6);
  });
});
