import { describe, expect, it } from 'vitest';
import { AI } from '../src/ai/aiConfig';
import { CAR_HALF_WIDTH } from '../src/car/carBody';
import { gridSlot } from '../src/game/grid';
import { GroundIndex, type GroundHit } from '../src/physics/groundIndex';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { ELEVATION_START_S, ELEVATION_TRACK } from '../src/track/elevationTrackDef';
import { buildRouteGroundMesh } from '../src/track/routeGround';
import { createProjection, createSection, type Hint, type NetworkRouteDefinition, type RoadProfile } from '../src/track/route';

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

describe('0011 §8 elevation acceptance fixture', () => {
  const route = new NetworkRoute(ELEVATION_TRACK);
  const sec = createSection();

  it('compiles a ~2.25 km figure-eight with exact seams and 8 m / 7 m overpass clearances', () => {
    expect(route.length).toBeGreaterThan(2240);
    expect(route.length).toBeLessThan(2265);
    expect(route.occurrences.map(o => o.edgeId)).toEqual([
      'street', 'northLoop', 'ramp', 'bridge', 'jump', 'southLoop',
    ]);
    expect(route.validation.maxSeamGap).toBeLessThan(1e-9);
    expect(route.validation.maxSeamVerticalStep).toBeLessThan(1e-9);
    expect(route.validation.minSurfaceClearance).toBeCloseTo(8, 6);
    expect(route.validation.minHeadroom).toBeCloseTo(7, 6);
    expect(route.startS).toBe(ELEVATION_START_S);
  });

  it('matches 0011 §8 vertical profile numbers on the ramp, bridge, jump crest and drop sag', () => {
    const rampOcc = route.occurrences.find(o => o.edgeId === 'ramp')!;
    const bridgeOcc = route.occurrences.find(o => o.edgeId === 'bridge')!;
    const jumpOcc = route.occurrences.find(o => o.edgeId === 'jump')!;
    const rampEdge = route.edgeById('ramp')!;
    const jumpEdge = route.edgeById('jump')!;

    // Street under bridge (z = 0, s = 250) is at y = 0; bridge over street (x = 0, bridge u = 100) is at y = 8.
    const under = route.sampleAt(250, sec);
    expect(under.position.x).toBeCloseTo(0, 6);
    expect(under.position.z).toBeCloseTo(0, 6);
    expect(under.position.y).toBe(0);

    const over = route.sampleAt(bridgeOcc.startS + 100, sec);
    expect(over.position.x).toBeCloseTo(0, 6);
    expect(over.position.z).toBeCloseTo(0, 6);
    expect(over.position.y).toBeCloseTo(8, 6);

    // Ramp: sag R = 300, constant +7 % grade, crest R = 500, reaches y = 8 at end.
    const rampSagS = rampOcc.startS + rampEdge.planToArc(18);
    expect(1 / -route.verticalCurvatureAt(rampSagS)).toBeCloseTo(300, 6);

    const rampMidS = rampOcc.startS + rampEdge.planToArc(70);
    const rampMid = route.sampleAt(rampMidS, sec);
    const rampGrade = rampMid.tangent.y / Math.hypot(rampMid.tangent.x, rampMid.tangent.z);
    expect(rampGrade).toBeCloseTo(0.07, 5);
    expect(route.verticalCurvatureAt(rampMidS)).toBeCloseTo(0, 9);

    const rampCrestS = rampOcc.startS + rampEdge.planToArc(130);
    expect(1 / route.verticalCurvatureAt(rampCrestS)).toBeCloseTo(500, 6);
    expect(route.isJumpAt(rampCrestS)).toBe(false);

    const rampEnd = route.sampleAt(rampOcc.endS, sec);
    expect(rampEnd.position.y).toBeCloseTo(8, 6);

    // Jump: 60–80 sag R=200 (y 8→9), 80–90 +10 % (→10), 90–94 crest R=20 (top 10.10),
    // 94–179 −10 % (→1.5), 179–209 sag R=300 → 0 % (y 0).
    const atJumpX = (x: number) => route.sampleAt(jumpOcc.startS + jumpEdge.planToArc(x - 60), createSection());
    const jumpSAtX = (x: number) => jumpOcc.startS + jumpEdge.planToArc(x - 60);

    expect(atJumpX(60).position.y).toBeCloseTo(8.0, 5);
    expect(1 / -route.verticalCurvatureAt(jumpSAtX(70))).toBeCloseTo(200, 6);
    expect(atJumpX(80).position.y).toBeCloseTo(9.0, 4);

    const climb = atJumpX(85);
    expect(climb.tangent.y / Math.hypot(climb.tangent.x, climb.tangent.z)).toBeCloseTo(0.10, 4);
    expect(atJumpX(90).position.y).toBeCloseTo(10.0, 4);

    // Crest top at x = 92: 10.10 ± 0.01, R = 20 m, flagged as jump.
    const crestTop = atJumpX(92);
    expect(crestTop.position.x).toBeCloseTo(92, 4);
    expect(Math.abs(crestTop.position.y - 10.10)).toBeLessThan(0.01);
    expect(crestTop.position.y).toBeCloseTo(10.10, 4);
    expect(1 / route.verticalCurvatureAt(jumpSAtX(92))).toBeCloseTo(20, 6);
    expect(route.isJumpAt(jumpSAtX(92))).toBe(true);
    expect(crestTop.jump).toBe(true);

    // Drop: −10 % from x = 94 to 179 (y: 10 → 1.5).
    expect(atJumpX(94).position.y).toBeCloseTo(10.0, 4);
    const dropMid = atJumpX(136);
    expect(dropMid.tangent.y / Math.hypot(dropMid.tangent.x, dropMid.tangent.z)).toBeCloseTo(-0.10, 4);
    expect(dropMid.position.y).toBeCloseTo(5.8, 3);
    expect(atJumpX(179).position.y).toBeCloseTo(1.5, 4);

    // Drop sag: R = 300 from x = 179 to 209, returns to y = 0.
    expect(1 / -route.verticalCurvatureAt(jumpSAtX(194))).toBeCloseTo(300, 6);
    expect(atJumpX(209).position.y).toBeCloseTo(0.0, 5);
    expect(route.isJumpAt(jumpSAtX(136))).toBe(false);
  });

  it('fits every starting grid capsule behind the start line with straight AI curvature', () => {
    for (let k = 0; k < 6; k++) {
      const slot = gridSlot(k, 6, route.startS);
      const p = route.sampleAt(slot.s, sec);
      expect(slot.s).toBeGreaterThan(0);
      expect(slot.s).toBeLessThan(route.startS);
      expect(p.position.y).toBe(0);
      expect(slot.lane - CAR_HALF_WIDTH).toBeGreaterThan(-p.leftWidth);
      expect(slot.lane + CAR_HALF_WIDTH).toBeLessThan(p.rightWidth);
    }

    const from = gridSlot(5, 6, route.startS).s;
    const to = route.startS + 50;
    const distances = [from, to, ...Array.from(route.sampleS).filter(s => s >= from && s <= to)];
    const maximum = Math.max(...distances.map(s => Math.abs(route.curvatureAt(s))));
    expect(maximum).toBeLessThan(AI.nitroMaxCurvature);
  });
});

describe('0011 test 3 (projection): 3D deck selection, hints and stale-hint recovery', () => {
  const route = new NetworkRoute(ELEVATION_TRACK);
  const out = createProjection();
  const sec = createSection();

  it('keeps hinted progress monotonic for a car flying high over the jump drop', () => {
    // Nitro-speed ballistic path (g = 16) launched level from the top of the R = 20 crest, along z = 0.
    // Over the -10 % drop the car rises more than HINT_ABOVE_TOL above the road; a hinted search must
    // not snap it to a road point behind it on the slope (that sent s back ~1 m with a wrong surfaceY).
    const p = createProjection();
    let x = 92;
    let y = route.project(x, 10.1, 0)!.surfaceY + 0.001;
    const start = route.project(x, y, 0)!;
    let hint: Hint = { ...start.hint };
    let lastS = start.s;
    let lastU = start.u;
    let vy = 0;
    let maxAbove = 0;
    for (let step = 0; step < 600; step++) {
      x += 94.5 / 120;
      vy -= 16 / 120;
      y += vy / 120;
      const q = route.project(x, y, 0, hint, p)!;
      expect(q).toBeDefined();
      if (q.hint.edgeId !== 'jump') break;
      expect(q.s).toBeGreaterThan(lastS);
      // Each step moves 0.79 m in plan; the projected point must keep pace, not lag behind on the slope.
      expect(q.u - lastU).toBeGreaterThan(0.7);
      maxAbove = Math.max(maxAbove, y - q.surfaceY);
      if (y < q.surfaceY) break;
      lastS = q.s;
      lastU = q.u;
      hint = { ...q.hint };
    }
    // The path must actually exceed the 2 m hint window over the jump edge, or the test proves nothing.
    expect(maxAbove).toBeGreaterThan(2.5);
  });

  it('resolves points on the street under the bridge to street with surfaceY = 0', () => {
    // Sweep z = -60 .. +60 across the overpass crossing at lateral -5, 0, +5 (including x = ±5 right on bridge centreline).
    for (const lateral of [-5, 0, 5]) {
      let currentHint: Hint | undefined;
      for (let z = -60; z <= 60; z += 2) {
        const x = -lateral; // street heads +Z, so right = (-1, 0, 0) => x = -lateral
        const unhinted = route.project(x, 0, z);
        expect(unhinted).toBeDefined();
        expect(unhinted!.hint.edgeId).toBe('street');
        expect(unhinted!.hint.occurrence).toBe(0);
        expect(unhinted!.surfaceY).toBe(0);
        expect(unhinted!.lateral).toBeCloseTo(lateral, 4);

        const hinted = route.project(x, 0, z, currentHint, out);
        expect(hinted).toBe(out);
        expect(hinted!.hint.edgeId).toBe('street');
        expect(hinted!.surfaceY).toBe(0);
        currentHint = { ...hinted!.hint };
      }
    }
  });

  it('resolves points on the bridge over the street to bridge with surfaceY = 8', () => {
    // Sweep x = -90 .. +50 across the overpass at lateral -4.5, 0, +4.5 (including z = ±4.5 right on street centreline).
    for (const lateral of [-4.5, 0, 4.5]) {
      let currentHint: Hint | undefined;
      for (let x = -90; x <= 50; x += 2) {
        const z = lateral; // bridge heads +X, so right = (0, 0, +1) => z = +lateral
        const unhinted = route.project(x, 8, z);
        expect(unhinted).toBeDefined();
        expect(unhinted!.hint.edgeId).toBe('bridge');
        expect(unhinted!.hint.occurrence).toBe(3);
        expect(unhinted!.surfaceY).toBeCloseTo(8, 6);
        expect(unhinted!.lateral).toBeCloseTo(lateral, 4);

        const hinted = route.project(x, 8, z, currentHint, out);
        expect(hinted).toBe(out);
        expect(hinted!.hint.edgeId).toBe('bridge');
        expect(hinted!.surfaceY).toBeCloseTo(8, 6);
        currentHint = { ...hinted!.hint };
      }
    }
  });

  it('recovers from stale hints in both directions within a single call', () => {
    const streetAtCross = route.project(0, 0, 0)!;
    const bridgeAtCross = route.project(0, 8, 0)!;
    expect(streetAtCross.hint.edgeId).toBe('street');
    expect(bridgeAtCross.hint.edgeId).toBe('bridge');

    // Street points handed the bridge hint -> recover to street in ONE call.
    for (const [x, z] of [[0, 0], [5, 0], [-5, 0], [0, 4], [4, -4]] as const) {
      const recovered = route.project(x, 0, z, bridgeAtCross.hint, out);
      expect(recovered).toBeDefined();
      expect(recovered!.hint.edgeId).toBe('street');
      expect(recovered!.hint.occurrence).toBe(0);
      expect(recovered!.surfaceY).toBe(0);
    }

    // Bridge points handed the street hint -> recover to bridge in ONE call.
    for (const [x, z] of [[0, 0], [0, 4.5], [0, -4.5], [4, 0], [-4, 3]] as const) {
      const recovered = route.project(x, 8, z, streetAtCross.hint, out);
      expect(recovered).toBeDefined();
      expect(recovered!.hint.edgeId).toBe('bridge');
      expect(recovered!.hint.occurrence).toBe(3);
      expect(recovered!.surfaceY).toBeCloseTo(8, 6);
    }

    // Teleported along the same straight past the local window -> recovers in ONE call.
    const farHint = route.project(0, 0, -240)!.hint;
    const teleported = route.project(0, 0, 120, farHint, out);
    expect(teleported).toBeDefined();
    expect(teleported!.hint.edgeId).toBe('street');
    expect(teleported!.s).toBeCloseTo(370, 2);
  });

  it('resolves a point at y = 4 under the bridge to the street, airborne above bridge to bridge, and underground to undefined', () => {
    const streetHint = route.project(0, 0, 0)!.hint;
    const bridgeHint = route.project(0, 8, 0)!.hint;

    for (const hint of [undefined, streetHint, bridgeHint]) {
      for (const [x, z] of [[0, 0], [4, 0], [-4, 2]] as const) {
        const p = route.project(x, 4, z, hint);
        expect(p).toBeDefined();
        expect(p!.hint.edgeId).toBe('street');
        expect(p!.hint.occurrence).toBe(0);
        expect(p!.surfaceY).toBe(0);
      }
    }

    // Airborne 4 m above the bridge resolves to bridge (y = 8), not street (y = 0).
    const aboveBridge = route.project(0, 12, 0);
    expect(aboveBridge).toBeDefined();
    expect(aboveBridge!.hint.edgeId).toBe('bridge');
    expect(aboveBridge!.surfaceY).toBeCloseTo(8, 6);

    // Deep underground returns undefined.
    expect(route.project(0, -5, 0)).toBeUndefined();
  });

  it('round-trips hinted projections continuously across every edge, seam, and the route wrap', () => {
    let hint: Hint | undefined;
    const seenEdges = new Set<string>();
    for (let s = 0; s < route.length + 5; s += 1.0) {
      const p = route.sampleAt(s, sec);
      const lat = 3.0;
      const x = p.position.x + p.right.x * lat;
      const y = p.position.y;
      const z = p.position.z + p.right.z * lat;
      const q = route.project(x, y, z, hint, out);
      expect(q).toBeDefined();
      seenEdges.add(q!.hint.edgeId);
      let ds = q!.s - route.wrapS(s);
      if (ds > route.length / 2) ds -= route.length;
      if (ds < -route.length / 2) ds += route.length;
      expect(Math.abs(ds)).toBeLessThan(0.1);
      expect(Math.abs(q!.lateral - lat)).toBeLessThan(0.05);
      expect(Math.abs(q!.surfaceY - y)).toBeLessThan(0.002);
      hint = { ...q!.hint };
    }
    expect([...seenEdges]).toEqual(['street', 'northLoop', 'ramp', 'bridge', 'jump', 'southLoop']);
  });
});

describe('0011 test 2: GroundIndex triangles match projection surfaceY (< 5 mm)', () => {
  const route = new NetworkRoute(ELEVATION_TRACK);
  const mesh = buildRouteGroundMesh(route);
  const index = new GroundIndex();
  index.addGround(mesh.vertices, mesh.indices);

  it('shares seam vertices across every edge join and closes cleanly with upward normals', () => {
    expect(mesh.vertices.length).toBe(route.n * 6);
    expect(mesh.indices.length).toBe(route.n * 6);
    // Every consecutive segment (including the closing wrap) shares its two seam vertex indices.
    for (let i = 0; i < route.n; i++) {
      const next = (i + 1) % route.n;
      const segEndLeft = mesh.indices[i * 6 + 2];
      const segEndRight = mesh.indices[i * 6 + 4];
      const nextStartLeft = mesh.indices[next * 6];
      const nextStartRight = mesh.indices[next * 6 + 1];
      expect(segEndLeft).toBe(nextStartLeft);
      expect(segEndRight).toBe(nextStartRight);
    }
  });

  it('matches GroundIndex height against proj.surfaceY within 5 mm every 0.5 m at lateral 0 and ±(width - 1.2)', () => {
    const sec = createSection();
    const proj = createProjection();
    const hit: GroundHit = { y: 0, nx: 0, ny: 1, nz: 0 };
    const PROBE_LIFT = 1.5;
    const MAX_DROP = PROBE_LIFT + 0.25;

    let maxErr = 0;
    let maxErrS = 0;
    let samples = 0;
    let hint: Hint | undefined;

    for (let s = 0; s < route.length; s += 0.5) {
      const p = route.sampleAt(s, sec);
      const laterals = [0, -(p.leftWidth - 1.2), p.rightWidth - 1.2];
      for (const lat of laterals) {
        const x = p.position.x + p.right.x * lat;
        const y = p.position.y;
        const z = p.position.z + p.right.z * lat;

        const q = route.project(x, y, z, hint, proj);
        expect(q).toBeDefined();
        if (lat === 0) hint = { ...q!.hint };

        const ok = index.groundBelow(x, y + PROBE_LIFT, z, MAX_DROP, hit);
        expect(ok).toBe(true);
        const err = Math.abs(hit.y - q!.surfaceY);
        if (err > maxErr) {
          maxErr = err;
          maxErrS = s;
        }
        expect(err).toBeLessThan(0.005); // < 5 mm (0011 test 2)
        expect(hit.ny).toBeGreaterThan(0.99);
        samples++;
      }
    }

    // Flat sections return exact height and exact upward normal (0, 1, 0).
    expect(index.groundBelow(0, 1.5, 0, 1.75, hit)).toBe(true);
    expect(hit.y).toBe(0);
    expect(hit.ny).toBe(1);
    expect(index.groundBelow(0, 9.5, 0, 1.75, hit)).toBe(true);
    expect(hit.y).toBe(8);
    expect(hit.ny).toBe(1);

    expect(samples).toBeGreaterThan(13_000);
    expect(maxErr).toBeLessThan(0.005);
    void maxErrS;
  });
});
