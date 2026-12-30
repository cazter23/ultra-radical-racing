import { describe, expect, it } from 'vitest';
import type { NetworkRoute } from '../src/track/NetworkRoute';
import {
  buildTerrainSurfaceSampler,
  clampUnderRoad,
  emitTerrainRibbon,
  lowestRoadYAt,
  type TerrainPoint,
} from '../src/render/terrainBuilder';

function makeRoute(
  edges: readonly {
    px: number[];
    pz: number[];
    py: number[];
    left: number[];
    right: number[];
  }[],
): NetworkRoute {
  return {
    compiledEdges: edges.map(e => ({
      sampleCount: e.px.length,
      px: e.px,
      pz: e.pz,
      py: e.py,
      leftRibbonOffsets: e.left,
      rightRibbonOffsets: e.right,
    })),
  } as unknown as NetworkRoute;
}

function captureTriangles(rings: readonly (readonly TerrainPoint[])[], options?: Parameters<typeof emitTerrainRibbon>[2]) {
  const tris: [TerrainPoint, TerrainPoint, TerrainPoint][] = [];
  emitTerrainRibbon(rings, (a, b, c) => tris.push([a, b, c]), options);
  return tris;
}

const pt = (x: number, y: number, z = 0): TerrainPoint => ({ x, y, z });

describe('emitTerrainRibbon', () => {
  it('triangulates with the default flipped winding and closed end caps', () => {
    const rings = [
      [pt(0, 0), pt(0, 2)],
      [pt(4, 0), pt(4, 2)],
    ];
    const tris = captureTriangles(rings);
    expect(tris).toHaveLength(4);
    // Checkerboard cell (r=0,c=0) is `alt = true`: (p00,p11,p10) then (p00,p01,p11).
    expect(tris[0]).toEqual([pt(0, 0), pt(4, 2), pt(4, 0)]);
    expect(tris[1]).toEqual([pt(0, 0), pt(0, 2), pt(4, 2)]);
    // Caps use the default capBaseY = -2.4; first ring reverses, last ring does not.
    expect(tris[2]).toEqual([pt(0, -2.4), pt(0, 2), pt(0, 0)]);
    expect(tris[3]).toEqual([pt(4, -2.4), pt(4, 0), pt(4, 2)]);
  });

  it('reverses triangle winding and cap orientation when flipWinding is false', () => {
    const rings = [
      [pt(0, 0), pt(0, 2)],
      [pt(4, 0), pt(4, 2)],
    ];
    const tris = captureTriangles(rings, { flipWinding: false });
    expect(tris[0]).toEqual([pt(0, 0), pt(4, 0), pt(4, 2)]);
    expect(tris[1]).toEqual([pt(0, 0), pt(4, 2), pt(0, 2)]);
    expect(tris[2]).toEqual([pt(0, -2.4), pt(0, 0), pt(0, 2)]);
    expect(tris[3]).toEqual([pt(4, -2.4), pt(4, 2), pt(4, 0)]);
  });

  it('alternates the quad diagonal across checkerboard cells', () => {
    const rings = [
      [pt(0, 0), pt(2, 0), pt(4, 0)],
      [pt(0, 1), pt(2, 1), pt(4, 1)],
    ];
    const tris = captureTriangles(rings, { capEnds: false });
    expect(tris).toHaveLength(4);
    expect(tris[0]).toEqual([pt(0, 0), pt(2, 1), pt(0, 1)]);
    expect(tris[1]).toEqual([pt(0, 0), pt(2, 0), pt(2, 1)]);
    // Second cell (r=0,c=1) is `alt = false`: (p00,p01,p10) then (p10,p01,p11).
    expect(tris[2]).toEqual([pt(2, 0), pt(4, 0), pt(2, 1)]);
    expect(tris[3]).toEqual([pt(2, 1), pt(4, 0), pt(4, 1)]);
  });

  it('omits end caps when capEnds is false', () => {
    const rings = [
      [pt(0, 0), pt(0, 2)],
      [pt(4, 0), pt(4, 2)],
    ];
    expect(captureTriangles(rings, { capEnds: false })).toHaveLength(2);
  });

  it("anchors each cap hub to its ring's first point for capBaseY 'ring0'", () => {
    const rings = [
      [pt(0, 1), pt(0, 5)],
      [pt(4, 3), pt(4, 7)],
    ];
    const tris = captureTriangles(rings, { capBaseY: 'ring0' });
    expect(tris).toHaveLength(4);
    expect(tris[2][0]).toEqual(pt(0, 1));
    expect(tris[3][0]).toEqual(pt(4, 3));
  });

  it('emits nothing for fewer than two rings', () => {
    expect(captureTriangles([])).toHaveLength(0);
    expect(captureTriangles([[pt(0, 0), pt(0, 2)]])).toHaveLength(0);
  });
});

describe('buildTerrainSurfaceSampler', () => {
  const pos = [0, 0, 0, 10, 2, 0, 0, 5, 10];
  const norm = [0, 0.8, 0, 0, 0.8, 0, 0, 0.8, 0];

  it('interpolates sloped triangle elevation for both number[] and Float32Array input', () => {
    for (const [p, n] of [
      [pos, norm],
      [new Float32Array(pos), new Float32Array(norm)],
    ] as const) {
      const surface = buildTerrainSurfaceSampler(p, n);
      const sample = surface.sample(2, 1);
      expect(sample.onTerrain).toBe(true);
      expect(sample.y).toBeCloseTo(0.9, 6);
      expect(sample.ny).toBeCloseTo(0.8, 6);
    }
  });

  it('falls back to the base floor outside triangles or outside indexed buckets', () => {
    const surface = buildTerrainSurfaceSampler(pos, norm);
    // Same 24 m cell bucket as the triangle, but outside the triangle itself.
    expect(surface.sample(20, 20)).toEqual({ y: -0.15, ny: 1.0, onTerrain: false });
    // Far away, no bucket at all.
    expect(surface.sample(500, 500)).toEqual({ y: -0.15, ny: 1.0, onTerrain: false });
  });

  it('skips downward/vertical triangles at or below minNy (default 0.05 and custom)', () => {
    const flatPos = [0, 0, 0, 10, 0, 0, 0, 0, 10];
    for (const ny of [-1, 0, 0.05]) {
      const surface = buildTerrainSurfaceSampler(flatPos, [0, ny, 0, 0, ny, 0, 0, ny, 0]);
      expect(surface.sample(2, 1)).toEqual({ y: -0.15, ny: 1.0, onTerrain: false });
    }
    const steepNorm = [0, 0.1, 0, 0, 0.1, 0, 0, 0.1, 0];
    expect(buildTerrainSurfaceSampler(flatPos, steepNorm, 24, 0.05).sample(2, 1).onTerrain).toBe(true);
    expect(buildTerrainSurfaceSampler(flatPos, steepNorm, 18, 0.12).sample(2, 1).onTerrain).toBe(false);
  });
});

describe('clampUnderRoad / lowestRoadYAt', () => {
  const elevated = makeRoute([
    { px: [0, 100], pz: [0, 0], py: [10, 10], left: [-5, -5], right: [5, 5] },
  ]);
  const ground = makeRoute([
    { px: [0, 100], pz: [0, 0], py: [0, 0], left: [-5, -5], right: [5, 5] },
  ]);

  it('returns the lowest road elevation within the ribbon margin or Infinity outside', () => {
    expect(lowestRoadYAt(elevated, 50, 0)).toBe(10);
    expect(lowestRoadYAt(elevated, 50, 8)).toBe(Infinity);
    expect(lowestRoadYAt(elevated, 50, 8, 4)).toBe(10);
    expect(lowestRoadYAt(elevated, -10, 0)).toBe(Infinity);
    expect(lowestRoadYAt(elevated, -3, 0)).toBe(Infinity);
    expect(lowestRoadYAt(elevated, -3, 0, 4)).toBe(10);
  });

  it('clamps terrain below viaduct decks with configurable clearance and leaves lower points untouched', () => {
    expect(clampUnderRoad(elevated, 50, 9, 0)).toBeCloseTo(8.15, 6);
    expect(clampUnderRoad(elevated, 50, 9, 0, 2.6, 2.0)).toBeCloseTo(8.0, 6);
    expect(clampUnderRoad(elevated, 50, 5, 0)).toBe(5);
    expect(clampUnderRoad(elevated, 50, 9, 8)).toBe(9);
    expect(clampUnderRoad(elevated, 50, 9, 8, 4)).toBeCloseTo(8.15, 6);
  });

  it('sinks terrain strictly below -0.45 m over ground-level roads and returns y when clear', () => {
    expect(clampUnderRoad(ground, 50, 2, 0)).toBe(-0.45);
    expect(clampUnderRoad(ground, 50, -1, 0)).toBe(-1);
    expect(clampUnderRoad(elevated, 50, 7, 50)).toBe(7);
  });
});
