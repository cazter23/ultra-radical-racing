// The sound-design curves: pure functions from game state to audio parameters.
import { describe, expect, it } from 'vitest';
import { AUDIO } from '../src/audio/audioConfig';
import {
  carCrunchStrength,
  downshiftBlip,
  engineFilterHz,
  engineGain,
  enginePitchHz,
  screechGain,
  shiftDip,
  wallCrunchStrength,
  whooshStrength,
  windFilterHz,
  windGain,
} from '../src/audio/audioCurves';

describe('engine curves', () => {
  it('pitch rises with rpm', () => {
    let prev = -1;
    for (let rpm = 900; rpm <= 8000; rpm += 100) {
      const hz = enginePitchHz(rpm);
      expect(hz).toBeGreaterThan(prev);
      prev = hz;
    }
    expect(enginePitchHz(8000)).toBeGreaterThan(5 * enginePitchHz(900) / 1.5);
  });

  it('pitch is the firing frequency: rpm/60 × cylinders/2', () => {
    expect(enginePitchHz(6000)).toBeCloseTo((6000 / 60) * (AUDIO.engineCylinders / 2), 6);
  });

  it('the filter opens and the engine gets louder with throttle and rpm', () => {
    expect(engineFilterHz(4000, 1)).toBeGreaterThan(engineFilterHz(4000, 0));
    expect(engineFilterHz(7000, 0.5)).toBeGreaterThan(engineFilterHz(2000, 0.5));
    expect(engineGain(4000, 1)).toBeGreaterThan(engineGain(4000, 0));
    expect(engineGain(7500, 1)).toBeGreaterThan(engineGain(1000, 1));
  });

  it('a shift dips the volume and it recovers; a downshift blips the rpm up and it fades', () => {
    expect(shiftDip(0)).toBeLessThan(1 - AUDIO.shiftDipDepth * 0.9);
    expect(shiftDip(0.05)).toBeGreaterThan(shiftDip(0));
    expect(shiftDip(1)).toBeGreaterThan(0.99);
    expect(downshiftBlip(0)).toBe(AUDIO.downshiftBlipRpm);
    expect(downshiftBlip(1)).toBeLessThan(5);
  });
});

describe('wind', () => {
  it('gain is monotonic in speed', () => {
    let prev = -1;
    for (let v = 0; v <= 100; v += 2) {
      const g = windGain(v);
      expect(g).toBeGreaterThanOrEqual(prev);
      prev = g;
    }
    expect(windGain(0)).toBe(0);
  });

  it('gain is roughly quadratic: doubling speed ≈ 4× the gain', () => {
    for (const v of [10, 15, 20, 30]) expect(windGain(2 * v) / windGain(v)).toBeCloseTo(4, 1);
  });

  it('the cutoff opens with speed, and wind is far louder at 250 km/h than at 100', () => {
    expect(windFilterHz(70)).toBeGreaterThan(windFilterHz(28));
    expect(windGain(250 / 3.6)).toBeGreaterThan(5 * windGain(100 / 3.6));
  });
});

describe('screech', () => {
  it('is silent when not drifting, whatever the slip', () => {
    for (const slip of [0, 0.2, 0.6]) expect(screechGain(false, slip, 60)).toBe(0);
  });

  it('follows slip and speed while drifting', () => {
    expect(screechGain(true, 0.5, 60)).toBeGreaterThan(screechGain(true, 0.2, 60));
    expect(screechGain(true, 0.5, 60)).toBeGreaterThan(screechGain(true, 0.5, 5));
    expect(screechGain(true, 0.05, 60)).toBe(0);
  });
});

describe('one-shots', () => {
  it('a car near-miss whooshes louder than a wall one', () => {
    expect(whooshStrength('car')).toBeGreaterThan(whooshStrength('wall'));
  });

  it('crunch scales with impact and ignores light taps', () => {
    expect(wallCrunchStrength(1)).toBe(0);
    expect(wallCrunchStrength(20)).toBeGreaterThan(wallCrunchStrength(8));
    expect(wallCrunchStrength(80)).toBe(1);
    expect(carCrunchStrength(10)).toBeGreaterThan(carCrunchStrength(3));
    expect(carCrunchStrength(0.1)).toBe(0);
  });
});
