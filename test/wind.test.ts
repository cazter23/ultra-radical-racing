// The wind layer's new parts: buffet, whistle and the gust envelope.
import { describe, expect, it } from 'vitest';
import { AUDIO } from '../src/audio/audioConfig';
import { gustEnvelope, windBuffetGain, windFilterHz, windGain, windWhistleGain, windWhistleHz } from '../src/audio/audioCurves';

/** Deterministic random numbers for the envelope tests. */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('wind bands', () => {
  it('the rush stays darker than the old bright hiss, even at top speed', () => {
    expect(windFilterHz(62)).toBeLessThan(3000);
    expect(windFilterHz(70)).toBeGreaterThan(windFilterHz(20));
  });

  it('the buffet is silent at rest and grows like the rush (speed²)', () => {
    expect(windBuffetGain(0)).toBe(0);
    expect(windBuffetGain(40) / windBuffetGain(20)).toBeCloseTo(4, 6);
    expect(windBuffetGain(40) / windGain(40)).toBeCloseTo(AUDIO.windBuffetGain / AUDIO.windGain, 9);
  });

  it('the whistle is silent below ~90 km/h, then eases in, and its pitch rises with speed', () => {
    expect(windWhistleGain(AUDIO.windWhistleStart - 1)).toBe(0);
    expect(windWhistleGain(20)).toBe(0);
    expect(windWhistleGain(45)).toBeGreaterThan(0);
    expect(windWhistleGain(AUDIO.windWhistleFull)).toBeCloseTo(AUDIO.windWhistleGain, 9);
    expect(windWhistleGain(90)).toBeCloseTo(AUDIO.windWhistleGain, 9);
    expect(windWhistleHz(60)).toBeGreaterThan(windWhistleHz(30));
  });
});

describe('gust envelope', () => {
  const env = gustEnvelope(10, 1000, 0.7, seeded(42));

  it('has the requested length and stays within [-1, 1]', () => {
    expect(env.length).toBe(10_000);
    for (const v of env) {
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('loops seamlessly: the last sample flows into the first', () => {
    const typicalStep = Math.max(...env.slice(1).map((v, i) => Math.abs(v - env[i])));
    expect(Math.abs(env[0] - env[env.length - 1])).toBeLessThanOrEqual(typicalStep * 1.01);
  });

  it('is slow: it never changes faster than a gust could (no audible wobble)', () => {
    // At 0.7 turning points per second, a swing from -1 to +1 takes over a second; per ms that is tiny.
    for (let i = 1; i < env.length; i++) expect(Math.abs(env[i] - env[i - 1])).toBeLessThan(0.01);
  });

  it('actually varies, and is the same for the same random numbers', () => {
    expect(Math.max(...env) - Math.min(...env)).toBeGreaterThan(0.5);
    expect(gustEnvelope(10, 1000, 0.7, seeded(42))).toEqual(env);
  });
});
