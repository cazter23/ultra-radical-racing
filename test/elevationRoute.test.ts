import { describe, expect, it } from 'vitest';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { createSection, type NetworkRouteDefinition, type RoadProfile } from '../src/track/route';

const streetProfile = (halfWidth = 6): RoadProfile => ({
  leftWidth: halfWidth,
  rightWidth: halfWidth,
  bank: 0,
  lanes: [
    { id: 'a', centre: -halfWidth / 2, direction: 1 },
    { id: 'b', centre: halfWidth / 2, direction: 1 },
  ],
  leftBarrier: { offset: -halfWidth - 0.4, height: 4, thickness: 3 },
  rightBarrier: { offset: halfWidth + 0.4, height: 4, thickness: 3 },
});

/** Small valid flat oval (2 straights + 2 semicircles, r = 50 m) for validator unit tests. */
function makeOval(overrides?: Partial<NetworkRouteDefinition>): NetworkRouteDefinition {
  const r = 50;
  return {
    startS: 50,
    profiles: { base: streetProfile(6) },
    edges: [
      { id: 'east', plan: [{ kind: 'line', from: [0, 0], to: [0, 100] }], profile: 'base' },
      {
        id: 'north',
        plan: [{ kind: 'arc', center: [-r, 100], radius: r, startAngle: 0, sweep: Math.PI }],
        profile: 'base',
      },
      { id: 'west', plan: [{ kind: 'line', from: [-2 * r, 100], to: [-2 * r, 0] }], profile: 'base' },
      {
        id: 'south',
        plan: [{ kind: 'arc', center: [-r, 0], radius: r, startAngle: Math.PI, sweep: Math.PI }],
        profile: 'base',
      },
    ],
    route: [
      { edgeId: 'east', direction: 1 },
      { edgeId: 'north', direction: 1 },
      { edgeId: 'west', direction: 1 },
      { edgeId: 'south', direction: 1 },
    ],
    ...overrides,
  };
}

/** Small figure-eight with configurable bridge height and slab thickness for clearance tests. */
function makeOverpass(bridgeY: number, slabThickness = 1): NetworkRouteDefinition {
  const r = 50;
  // Ramp climbs from y=0 at (-200,0) to bridgeY at (-50,0) over 150 m; drop goes from (50,0) to (200,0).
  const rampRise = bridgeY / 150;
  const climbSegments = bridgeY === 0
    ? []
    : [{ kind: 'grade' as const, length: 150, grade: rampRise }];
  const dropSegments = bridgeY === 0
    ? []
    : [{ kind: 'grade' as const, length: 150, grade: -rampRise }];

  // Clean figure-eight: street (0,-150)->(0,100); northLoop (0,100)->(-50,150)->(-200,150)->(-250,100)->(-250,50)->(-200,0);
  // ramp (-200,0)->(-50,0); bridge (-50,0)->(50,0); drop (50,0)->(200,0);
  // southLoop (200,0)->(250,-50)->(250,-150)->(200,-200)->(50,-200)->(0,-150).
  return {
    startS: 60,
    profiles: { base: streetProfile(6) },
    edges: [
      { id: 'street', plan: [{ kind: 'line', from: [0, -150], to: [0, 100] }], profile: 'base' },
      {
        id: 'northLoop',
        plan: [
          { kind: 'arc', center: [-50, 100], radius: r, startAngle: 0, sweep: Math.PI / 2 },
          { kind: 'line', from: [-50, 150], to: [-200, 150] },
          { kind: 'arc', center: [-200, 100], radius: r, startAngle: Math.PI / 2, sweep: Math.PI / 2 },
          { kind: 'line', from: [-250, 100], to: [-250, 50] },
          { kind: 'arc', center: [-200, 50], radius: r, startAngle: Math.PI, sweep: Math.PI / 2 },
        ],
        profile: 'base',
      },
      {
        id: 'ramp',
        plan: [{ kind: 'line', from: [-200, 0], to: [-50, 0] }],
        profile: 'base',
        vertical: { startY: 0, segments: climbSegments },
      },
      {
        id: 'bridge',
        plan: [{ kind: 'line', from: [-50, 0], to: [50, 0] }],
        profile: 'base',
        vertical: { startY: bridgeY, segments: [] },
        slabThickness,
      },
      {
        id: 'drop',
        plan: [{ kind: 'line', from: [50, 0], to: [200, 0] }],
        profile: 'base',
        vertical: { startY: bridgeY, segments: dropSegments },
      },
      {
        id: 'southLoop',
        plan: [
          { kind: 'arc', center: [200, -50], radius: r, startAngle: Math.PI / 2, sweep: -Math.PI / 2 },
          { kind: 'line', from: [250, -50], to: [250, -150] },
          { kind: 'arc', center: [200, -150], radius: r, startAngle: 0, sweep: -Math.PI / 2 },
          { kind: 'line', from: [200, -200], to: [50, -200] },
          { kind: 'arc', center: [50, -150], radius: r, startAngle: -Math.PI / 2, sweep: -Math.PI / 2 },
        ],
        profile: 'base',
      },
    ],
    route: [
      { edgeId: 'street', direction: 1 },
      { edgeId: 'northLoop', direction: 1 },
      { edgeId: 'ramp', direction: 1 },
      { edgeId: 'bridge', direction: 1 },
      { edgeId: 'drop', direction: 1 },
      { edgeId: 'southLoop', direction: 1 },
    ],
  };
}

describe('NetworkRoute compiler & validator', () => {
  it('compiles a valid multi-edge loop with shared seam vertices and zero seam gap', () => {
    const route = new NetworkRoute(makeOval());
    expect(route.length).toBeCloseTo(200 + 100 * Math.PI, 6);
    expect(route.occurrences.length).toBe(4);
    expect(route.validation.maxSeamGap).toBeLessThan(1e-9);
    expect(route.validation.maxSeamVerticalStep).toBe(0);
    expect(route.barriers.length).toBe(2);
    expect(route.barriers[0].closed).toBe(true);
    expect(route.barriers[1].closed).toBe(true);
    const s0 = route.sampleAt(0, createSection());
    const sEnd = route.sampleAt(route.length - 1e-9, createSection());
    expect(Math.hypot(s0.position.x - sEnd.position.x, s0.position.y - sEnd.position.y, s0.position.z - sEnd.position.z))
      .toBeLessThan(1e-6);
  });

  it('supports reverse edge traversals with mirrored widths, lanes, tangents and curvature', () => {
    const def = makeOval();
    // Reverse the west edge in the definition and traverse it with direction: -1.
    const westRev = {
      ...def.edges[2],
      plan: [{ kind: 'line' as const, from: [-100, 0] as const, to: [-100, 100] as const }],
    };
    const route = new NetworkRoute({
      ...def,
      edges: [def.edges[0], def.edges[1], westRev, def.edges[3]],
      route: [
        { edgeId: 'east', direction: 1 },
        { edgeId: 'north', direction: 1 },
        { edgeId: 'west', direction: -1 },
        { edgeId: 'south', direction: 1 },
      ],
    });
    const midWest = route.sampleAt(100 + 50 * Math.PI + 50, createSection());
    expect(midWest.position.x).toBeCloseTo(-100, 6);
    expect(midWest.position.z).toBeCloseTo(50, 6);
    expect(midWest.tz).toBeCloseTo(-1, 6);
    expect(midWest.lanes.every(l => l.direction === -1)).toBe(true);
  });

  it('rejects an internal seam gap over 1 mm (both XZ and vertical step)', () => {
    const xzGap = makeOval();
    xzGap.edges = [
      { id: 'east', plan: [{ kind: 'line', from: [0, 0], to: [0, 99.995] }], profile: 'base' },
      ...xzGap.edges.slice(1),
    ];
    expect(() => new NetworkRoute(xzGap)).toThrow(/seam gap/i);

    const yStep = makeOval();
    yStep.edges = [
      { ...yStep.edges[0], vertical: { startY: 0, segments: [{ kind: 'grade', length: 100, grade: 0.00002 }] } },
      ...yStep.edges.slice(1),
    ];
    expect(() => new NetworkRoute(yStep)).toThrow(/seam gap/i);
  });

  it('rejects a route that does not close', () => {
    const open = makeOval({
      route: [
        { edgeId: 'east', direction: 1 },
        { edgeId: 'north', direction: 1 },
        { edgeId: 'west', direction: 1 },
      ],
    });
    expect(() => new NetworkRoute(open)).toThrow(/does not close/i);
  });

  it('rejects barriers whose offsets intrude inside the road profile', () => {
    const badLeft = makeOval({
      profiles: {
        base: {
          ...streetProfile(6),
          leftBarrier: { offset: -5.0, height: 4, thickness: 3 },
        },
      },
    });
    expect(() => new NetworkRoute(badLeft)).toThrow(/leftBarrier/i);

    const badRight = makeOval({
      profiles: {
        base: {
          ...streetProfile(6),
          rightBarrier: { offset: 5.0, height: 4, thickness: 3 },
        },
      },
    });
    expect(() => new NetworkRoute(badRight)).toThrow(/rightBarrier/i);
  });

  it('validates stacked deck surface clearance (5 m) and underside headroom (3 m)', () => {
    const ok = new NetworkRoute(makeOverpass(8, 1));
    expect(ok.validation.minSurfaceClearance).toBeCloseTo(8, 6);
    expect(ok.validation.minHeadroom).toBeCloseTo(7, 6);

    const exactMin = new NetworkRoute(makeOverpass(5, 2));
    expect(exactMin.validation.minSurfaceClearance).toBeCloseTo(5, 6);
    expect(exactMin.validation.minHeadroom).toBeCloseTo(3, 6);

    // 4.5 m surface-to-surface violates the 5 m minimum.
    expect(() => new NetworkRoute(makeOverpass(4.5, 1))).toThrow(/deck clearance/i);

    // 5.5 m surface-to-surface with 3.0 m slab leaves 2.5 m headroom (< 3 m).
    expect(() => new NetworkRoute(makeOverpass(5.5, 3.0))).toThrow(/deck headroom/i);

    // Flat self-crossing at y = 0 fails clearance check.
    expect(() => new NetworkRoute(makeOverpass(0, 0))).toThrow(/deck clearance/i);
  });

  it('rejects a seam ribbon width mismatch and stores edge jump ranges as route data', () => {
    const mismatch = makeOval({
      profiles: { base: streetProfile(6), wide: streetProfile(8) },
    });
    mismatch.edges = [
      { ...mismatch.edges[0], profile: 'wide' },
      ...mismatch.edges.slice(1),
    ];
    expect(() => new NetworkRoute(mismatch)).toThrow(/ribbon/i);

    const withJump = makeOval();
    withJump.edges = [
      { ...withJump.edges[0], jumps: [{ startU: 20, endU: 60 }] },
      ...withJump.edges.slice(1),
    ];
    const route = new NetworkRoute(withJump);
    expect(route.jumpRanges).toEqual([
      { occurrence: 0, edgeId: 'east', startS: 20, endS: 60, startU: 20, endU: 60 },
    ]);
    expect(route.isJumpAt(15)).toBe(false);
    expect(route.isJumpAt(40)).toBe(true);
    expect(route.isJumpAt(65)).toBe(false);
    expect(route.sampleAt(40, createSection()).jump).toBe(true);
  });
});
