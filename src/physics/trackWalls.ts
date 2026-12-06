// Track walls as collider geometry. Node-safe (plain arrays, no Rapier calls).
import type { Track } from '../track/Track';
import type { RaceRoute } from '../track/route';
import { createSection } from '../track/route';

const section = createSection();

/** Distance to a local barrier's inner face; absent barriers have infinite clearance. */
export function wallLine(track: RaceRoute, s = 0, side: 1 | -1 = 1) {
  const p = track.sampleAt(s, section);
  const barrier = side === 1 ? p.rightBarrier : p.leftBarrier;
  return barrier ? Math.abs(barrier.offset) : Infinity;
}

/**
 * How thick each wall collider is, outward from its inner face (m). A car moves at most ~0.8 m per
 * step, and soft CCD stops it at the face anyway; the thickness is a second line of defence, so a car
 * shoved into a wall is pushed back toward the road, never out the far side.
 */
export const WALL_THICKNESS = 3;
/** Half the wall collider's height (m). Cars live at y = 0 for now (phase 3 adds elevation). */
export const WALL_HALF_HEIGHT = 2;

/**
 * One wall as a closed, consistently oriented triangle mesh: a band along the whole loop with its
 * inner face on the wall line, `WALL_THICKNESS` thick. One mesh per wall (not one box per segment)
 * so Rapier's internal-edge fix applies: a car scraping along it doesn't snag on the joins between
 * segments. `side` is +1 for the right-hand wall, -1 for the left.
 */
export function wallMesh(track: Track, side: 1 | -1): { vertices: Float32Array; indices: Uint32Array } {
  const n = track.n;
  const run = track.barriers.find(run => run.side === side)!;
  const H = WALL_HALF_HEIGHT;
  // Per sample, 4 vertices: inner bottom, inner top, outer top, outer bottom.
  const v = new Float32Array(n * 12);
  for (let i = 0; i < n; i++) {
    const p = run.points[i];
    const ix = p.x;
    const iz = p.z;
    const ox = ix + p.nx * p.thickness;
    const oz = iz + p.nz * p.thickness;
    v.set([ix, -H, iz, ix, H, iz, ox, H, oz, ox, -H, oz], i * 12);
  }

  // Wind each triangle so its normal points out of the solid band (what the internal-edge fix needs).
  const idx: number[] = [];
  const tri = (a: number, b: number, c: number, ex: number, ey: number, ez: number) => {
    const ux = v[b * 3] - v[a * 3];
    const uy = v[b * 3 + 1] - v[a * 3 + 1];
    const uz = v[b * 3 + 2] - v[a * 3 + 2];
    const wx = v[c * 3] - v[a * 3];
    const wy = v[c * 3 + 1] - v[a * 3 + 1];
    const wz = v[c * 3 + 2] - v[a * 3 + 2];
    const dot = (uy * wz - uz * wy) * ex + (uz * wx - ux * wz) * ey + (ux * wy - uy * wx) * ez;
    if (dot >= 0) idx.push(a, b, c);
    else idx.push(a, c, b);
  };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const nx = run.points[i].nx;
    const nz = run.points[i].nz;
    // [first corner, second corner, outward direction of the face between them]
    const faces: [number, number, number, number, number][] = [
      [0, 1, -nx, 0, -nz], // inner face, toward the road
      [1, 2, 0, 1, 0], // top
      [2, 3, nx, 0, nz], // outer face
      [3, 0, 0, -1, 0], // bottom
    ];
    for (const [a, b, ex, ey, ez] of faces) {
      const a0 = i * 4 + a;
      const b0 = i * 4 + b;
      const a1 = j * 4 + a;
      const b1 = j * 4 + b;
      tri(a0, b0, b1, ex, ey, ez);
      tri(a0, b1, a1, ex, ey, ez);
    }
  }
  return { vertices: v, indices: new Uint32Array(idx) };
}
