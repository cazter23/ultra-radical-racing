// Invisible flat ground ribbon from the same sampled barrier faces as trackWalls. Node-safe.
import type { Track } from '../track/Track';

export function groundMesh(track: Track): { vertices: Float32Array; indices: Uint32Array } {
  const runs = track.barriers;
  const left = runs.find(run => run.side === -1)!;
  const right = runs.find(run => run.side === 1)!;
  const n = track.n;
  const vertices = new Float32Array(n * 6);
  const indices = new Uint32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const l = left.points[i];
    const r = right.points[i];
    vertices.set([l.x, 0, l.z, r.x, 0, r.z], i * 6);
    const a = i * 2;
    const b = ((i + 1) % n) * 2;
    // Shared vertices, including the closing segment; normals point up on both flat routes.
    indices.set([a, b, a + 1, a + 1, b, b + 1], i * 6);
  }
  return { vertices, indices };
}

export const WORLD_FLOOR_EXTENT = 20_000;

/** Flat query fallback beyond the road, including wall-less handling and probes past barriers. */
export function worldFloor(): { vertices: Float32Array; indices: Uint32Array } {
  const extent = WORLD_FLOOR_EXTENT;
  return {
    vertices: new Float32Array([-extent, 0, -extent, -extent, 0, extent,
      extent, 0, extent, extent, 0, -extent]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  };
}
