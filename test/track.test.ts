import { describe, expect, it } from 'vitest';
import { TRACK } from '../src/track/trackConfig';
import { getTrack } from './harness';

describe('track', () => {
  const track = getTrack();

  it('is a 2.5–3.5 km loop', () => {
    expect(track.length).toBeGreaterThan(2500);
    expect(track.length).toBeLessThan(3500);
  });

  it(`has no corner tighter than ${TRACK.minRadiusWarn} m`, () => {
    const maxCurv = Math.max(...Array.from(track.curvature, Math.abs));
    expect(1 / maxCurv).toBeGreaterThanOrEqual(TRACK.minRadiusWarn);
  });

  it('projects points back to the distance and lateral offset they came from', () => {
    const pt = { x: 0, z: 0, tx: 0, tz: 1 };
    const proj = { index: -1, s: 0, lateral: 0, tx: 0, tz: 1 };
    for (const s of [0, 300, 1234, 2000, track.length - 10]) {
      for (const lateral of [-9, 0, 6]) {
        track.sampleAt(s, pt);
        // right-hand normal n = (-tz, tx)
        const x = pt.x - pt.tz * lateral;
        const z = pt.z + pt.tx * lateral;
        track.project(x, z, -1, proj);
        expect(Math.abs(proj.s - s)).toBeLessThan(0.5);
        expect(Math.abs(proj.lateral - lateral)).toBeLessThan(0.1);
      }
    }
  });
});
