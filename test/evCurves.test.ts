// The electric motor voice: every tone follows road speed, loudness follows speed and torque.
import { describe, expect, it } from 'vitest';
import { AUDIO } from '../src/audio/audioConfig';
import {
  evAvasGain,
  evAvasHz,
  evBodyGain,
  evBodyHz,
  evGearGain,
  evGearHz,
  evGearRippleHz,
  evInverterGain,
  evInverterHz,
  evMotorHz,
  evRoadGain,
  evWhineGain,
} from '../src/audio/evCurves';

describe('electric motor pitch', () => {
  it('the whine is proportional to road speed and still at a standstill', () => {
    expect(evMotorHz(0)).toBe(0);
    expect(evMotorHz(-5)).toBe(0);
    expect(evMotorHz(40)).toBeCloseTo(2 * evMotorHz(20), 9);
  });

  it('spans a real EV whine range: a few hundred Hz around town, under 2.5 kHz at top speed', () => {
    expect(evMotorHz(50 / 3.6)).toBeGreaterThan(250);
    expect(evMotorHz(50 / 3.6)).toBeLessThan(600);
    expect(evMotorHz(62)).toBeGreaterThan(1200);
    expect(evMotorHz(62)).toBeLessThan(2500);
  });

  it('the gear whine is a fixed, non-integer multiple of the motor whine', () => {
    for (const v of [5, 30, 60]) expect(evGearHz(v) / evMotorHz(v)).toBeCloseTo(AUDIO.evGearOrder, 9);
    expect(Number.isInteger(AUDIO.evGearOrder)).toBe(false);
    expect(Number.isInteger(1 / AUDIO.evGearOrder)).toBe(false);
  });

  it('the gear ripple is audio-rate roughness at speed, not a slow wobble', () => {
    expect(evGearRippleHz(100 / 3.6)).toBeGreaterThan(30);
  });

  it('the inverter whistle falls as speed rises, down to its floor', () => {
    expect(evInverterHz(0)).toBe(AUDIO.evInverterHz);
    expect(evInverterHz(10)).toBeLessThan(evInverterHz(2));
    expect(evInverterHz(80)).toBe(AUDIO.evInverterMinHz);
  });

  it('the sport-sound layer is low and rises with speed', () => {
    expect(evBodyHz(60)).toBeGreaterThan(evBodyHz(10));
    expect(evBodyHz(62)).toBeLessThan(300);
  });
});

describe('electric motor loudness', () => {
  it('the whine is silent at a standstill and grows as the motor spins up', () => {
    expect(evWhineGain(0, 1)).toBe(0);
    let prev = -1;
    for (let v = 0; v <= 80; v += 2) {
      const g = evWhineGain(v, 1);
      expect(g).toBeGreaterThanOrEqual(prev);
      prev = g;
    }
    expect(evWhineGain(AUDIO.evWhineFullSpeed, 1)).toBeCloseTo(1, 9);
  });

  it('the whine follows torque: much louder on throttle, but regen still whines when lifted', () => {
    expect(evWhineGain(40, 1)).toBeGreaterThan(2 * evWhineGain(40, 0));
    expect(evWhineGain(40, 0)).toBeGreaterThan(0);
    expect(evWhineGain(40, 0) / evWhineGain(40, 1)).toBeCloseTo(AUDIO.evRegenLoad, 9);
  });

  it('the gears whine whether driving or lifted, a bit more under load', () => {
    expect(evGearGain(40, 0)).toBeGreaterThan(0);
    expect(evGearGain(40, 1)).toBeGreaterThan(evGearGain(40, 0));
    expect(evGearGain(0, 1)).toBe(0);
  });

  it('the inverter whistle is only heard pulling away under throttle', () => {
    expect(evInverterGain(0, 1)).toBe(0);
    expect(evInverterGain(4, 1)).toBeGreaterThan(0);
    expect(evInverterGain(4, 0)).toBe(0);
    expect(evInverterGain(AUDIO.evInverterFadeSpeed, 1)).toBe(0);
  });

  it('the sport sound follows throttle and keeps a little on a lift', () => {
    expect(evBodyGain(20, 1)).toBeGreaterThan(evBodyGain(20, 0));
    expect(evBodyGain(20, 0)).toBeGreaterThan(0);
  });

  it('tyre roar is silent at rest, grows with speed and is capped', () => {
    expect(evRoadGain(0)).toBe(0);
    expect(evRoadGain(60)).toBeGreaterThan(evRoadGain(30));
    expect(evRoadGain(500)).toBeCloseTo(AUDIO.evRoadGain * 1.6, 9);
  });

  it('the low-speed warning hum is on at a standstill and gone by ~30 km/h', () => {
    expect(evAvasGain(0)).toBe(AUDIO.evAvasGain);
    expect(evAvasGain(AUDIO.evAvasFadeSpeed / 2)).toBeLessThan(evAvasGain(0));
    expect(evAvasGain(AUDIO.evAvasFadeSpeed)).toBe(0);
    expect(evAvasGain(60)).toBe(0);
    expect(evAvasHz(5)).toBeGreaterThan(evAvasHz(0));
  });
});
