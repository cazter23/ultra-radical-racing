// Fast route and city invariants for C1b: keep Shinkai Bay's authored seams, crests and decor guarded in `npm test`.
import { describe, expect, it } from 'vitest';
import { planNetworkCity } from '../src/render/cityPlan';
import { createNetworkDecor } from '../src/render/networkDecor';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { SHINKAI_BAY_TRACK } from '../src/track/shinkaiBayDef';
import { getTrackDef } from '../src/tracks/registry';

const route = new NetworkRoute(SHINKAI_BAY_TRACK);

describe('C1b: Shinkai Bay route data', () => {
  it('is registered as a city track that allows traffic', () => {
    const def = getTrackDef('c1-shinkai-bay');
    expect(def).toMatchObject({ name: 'Shinkai Bay', defaultLaps: 3, traffic: { allowed: true }, tags: ['city'] });
    expect(def.build()).toBeInstanceOf(NetworkRoute);
  });

  it('validates cleanly: 0 mm seams, 7.8 m headroom over Shinkai Blvd, no warnings, every via inside its patch', () => {
    expect(route.length).toBeGreaterThan(2600);
    expect(route.length).toBeLessThan(2700);
    expect(route.validation.maxSeamGap).toBeLessThan(1e-6);
    expect(route.validation.maxSeamVerticalStep).toBeLessThan(1e-6);
    expect(route.validation.minHeadroom).toBeCloseTo(7.8, 6);
    expect(route.validation.minSurfaceClearance).toBeCloseTo(9, 6);
    expect(route.validation.warnings).toEqual([]);
    expect(route.junctions.map(j => j.id)).toEqual(['J1', 'J2', 'J3', 'J4', 'J5', 'J6']);
    for (const j of route.junctions) expect(j.internalViaEdgeIds).toHaveLength(1);
    const arms = route.junctions.flatMap(j => j.blockedArms.map(a => `${a.id}:${a.blockerStyle}`));
    expect(arms).toEqual(['J1-N:roadworks', 'J1-W:bollards', 'J3-N:truck', 'J3-W:bollards', 'J4-E:roadworks', 'J5-N:portGate', 'J6-E:bollards']);
    expect(route.validation.crests.map(c => [c.edgeId, c.flaggedJump])).toEqual([['shutoRamp', false], ['harbourJump', true]]);
    expect(route.validation.crests[0].launchSpeed).toBeGreaterThan(108);
    for (const e of route.compiledEdges) expect(e.definition.district).toBeDefined();
    const skipped = ['j2Turn', 'akibaNorth', 'j3Turn', 'metroNorth', 'stationSouth', 'j4Thru']
      .reduce((sum, id) => sum + route.edgeById(id)!.length, 0);
    expect(skipped - route.edgeById('midtownBranch')!.length).toBeGreaterThan(300);
  });

  it('places every authored landmark, overhead, tunnel, barricade and the bay without a skipped item', () => {
    const decor = createNetworkDecor(route);
    const city = planNetworkCity(route, { reserve: (g, r) => decor.reserve(g, r) });
    expect(city.warnings).toEqual([]);
    expect(decor.plan!.warnings).toEqual([]);
    expect(city.landmarks.filter(l => l.authored).map(l => l.kind))
      .toEqual(['broadcastSpire', 'helixTower', 'expoDome']);
    expect(city.overheads).toHaveLength(3);
    expect(city.tunnels.map(t => [t.edgeId, t.authored])).toEqual([['bayTunnel', true]]);
    expect(decor.plan!.forks.map(f => f.junctionId)).toEqual(['J2']);
    expect(decor.plan!.waterfront).toBeDefined();
  });

  it('gives J1..J6 honest junction signage, left-only J2 arrows, directional T-wall chevrons and 150m/75m braking boards', () => {
    const decor = createNetworkDecor(route);
    const city = planNetworkCity(route, { reserve: (g, r) => decor.reserve(g, r) });
    expect(city.warnings).toEqual([]);
    const plan = decor.plan!;

    const signs = Object.fromEntries(plan.signs.map(s => [s.junctionId, s.variant]));
    expect(signs).toEqual({ J1: 4, J2: 5, J3: 8, J4: 9, J5: 10, J6: 11 });
    expect(plan.forks.map(f => [f.junctionId, f.leftVariant, f.rightVariant])).toEqual([['J2', 5, 12]]);

    const j2Arrows = [...new Set(plan.arrows.filter(a => a.junctionId === 'J2').map(a => a.kind))];
    expect(j2Arrows).toEqual(['left']);

    const turnDirs = Object.fromEntries(plan.barricades.map(b => [b.armId, b.turnDir]));
    expect(turnDirs).toEqual({
      'J1-N': 1,
      'J1-W': undefined,
      'J3-N': 1,
      'J3-W': undefined,
      'J4-E': undefined,
      'J5-N': 1,
      'J6-E': -1,
    });

    expect(plan.brakingBoards.length).toBeGreaterThanOrEqual(6);
    expect(new Set(plan.brakingBoards.map(b => b.distance))).toEqual(new Set([75, 150]));
  });
});
