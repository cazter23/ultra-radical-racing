import { describe, expect, it } from 'vitest';
import { buildRouteOverlayStatic, type RouteOverlayStaticBuild } from '../src/debug/routeOverlay';
import { getTrackDef } from '../src/tracks/registry';
import { NetworkRoute } from '../src/track/NetworkRoute';
import type { NetworkRouteDefinition } from '../src/track/route';

function disposeBuild(b: RouteOverlayStaticBuild) {
  b.lanes?.dispose();
  b.barriers?.dispose();
  b.junctionLines?.dispose();
  b.junctionPatches?.dispose();
  b.markers?.dispose();
}

describe('routeOverlay static geometry builder', () => {
  it('builds lanes, barriers and start checkpoint on flat routes (legacy, test) without junction layers', () => {
    for (const id of ['legacy', 'test'] as const) {
      const route = getTrackDef(id).build();
      const built = buildRouteOverlayStatic(route);
      expect(built.lanes).not.toBeNull();
      expect(built.barriers).not.toBeNull();
      expect(built.markers).not.toBeNull();
      expect(built.junctionLines).toBeNull();
      expect(built.junctionPatches).toBeNull();
      expect(built.counts.laneSegments).toBeGreaterThan(100);
      expect(built.counts.barrierSegments).toBeGreaterThan(100);
      expect(built.counts.junctionLineSegments).toBe(0);
      expect(built.counts.junctionPatchTriangles).toBe(0);
      // Flat routes have 1 checkpoint (start/finish: 4 segments).
      expect(built.counts.markerSegments).toBe(4);
      disposeBuild(built);
    }
  });

  it('builds lanes, barriers, checkpoints and jump markers on elevation without junction layers', () => {
    const route = getTrackDef('elevation').build();
    const built = buildRouteOverlayStatic(route);
    expect(built.lanes).not.toBeNull();
    expect(built.barriers).not.toBeNull();
    expect(built.markers).not.toBeNull();
    expect(built.junctionLines).toBeNull();
    expect(built.junctionPatches).toBeNull();
    expect(built.counts.laneSegments).toBeGreaterThan(500);
    expect(built.counts.barrierSegments).toBeGreaterThan(500);
    expect(built.counts.junctionLineSegments).toBe(0);
    expect(built.counts.junctionPatchTriangles).toBe(0);
    // 6 occurrence checkpoints + startS (7 × 4 = 28) plus jump-range rails/crossbars.
    expect(built.counts.markerSegments).toBeGreaterThan(28);
    disposeBuild(built);
  });

  it('builds all static layers including junction patches, connectors, barricades and shortcut marks on junction', () => {
    const route = getTrackDef('junction').build();
    const built = buildRouteOverlayStatic(route);
    expect(built.lanes).not.toBeNull();
    expect(built.barriers).not.toBeNull();
    expect(built.junctionLines).not.toBeNull();
    expect(built.junctionPatches).not.toBeNull();
    expect(built.markers).not.toBeNull();
    expect(built.counts.laneSegments).toBeGreaterThan(500);
    expect(built.counts.barrierSegments).toBeGreaterThan(500);
    expect(built.counts.junctionLineSegments).toBeGreaterThan(40);
    expect(built.counts.junctionPatchTriangles).toBeGreaterThan(10);
    // 8 occurrence seams + startS (9 × 4 = 36 segments).
    expect(built.counts.markerSegments).toBe(36);
    disposeBuild(built);
  });

  it('renders oncoming lanes and noTrafficSpawn ranges when authored on a NetworkRoute', () => {
    const barrier = (offset: number) => ({ offset, height: 4, thickness: 3 });
    const def: NetworkRouteDefinition = {
      startS: 20,
      profiles: {
        twoWay: {
          leftWidth: 7,
          rightWidth: 7,
          bank: 0,
          lanes: [
            { id: 'oncoming', centre: -3.5, direction: -1 },
            { id: 'forward', centre: 3.5, direction: 1 },
          ],
          leftBarrier: barrier(-7.4),
          rightBarrier: barrier(7.4),
        },
      },
      edges: [
        {
          id: 'e1',
          profile: 'twoWay',
          plan: [{ kind: 'line', from: [0, 0], to: [0, 100] }],
          noTrafficSpawn: [{ startU: 20, endU: 60 }],
        },
        {
          id: 'e2',
          profile: 'twoWay',
          plan: [{ kind: 'arc', center: [-50, 100], radius: 50, startAngle: 0, sweep: Math.PI }],
        },
        {
          id: 'e3',
          profile: 'twoWay',
          plan: [{ kind: 'line', from: [-100, 100], to: [-100, 0] }],
        },
        {
          id: 'e4',
          profile: 'twoWay',
          plan: [{ kind: 'arc', center: [-50, 0], radius: 50, startAngle: Math.PI, sweep: Math.PI }],
        },
      ],
      route: [
        { edgeId: 'e1', direction: 1 },
        { edgeId: 'e2', direction: 1 },
        { edgeId: 'e3', direction: 1 },
        { edgeId: 'e4', direction: 1 },
      ],
    };
    const route = new NetworkRoute(def);
    const built = buildRouteOverlayStatic(route);
    // 4 occurrence seams + startS (5 × 4 = 20) + noTrafficSpawn rails & ticks.
    expect(built.counts.markerSegments).toBeGreaterThan(20);
    // Verify both forward and oncoming lane colors appear in the lanes color attribute.
    const colAttr = built.lanes!.getAttribute('color');
    let hasCyan = false;
    let hasAmber = false;
    for (let i = 0; i < colAttr.count; i++) {
      const r = colAttr.getX(i);
      const b = colAttr.getZ(i);
      if (r < 0.05 && b > 0.7) hasCyan = true;
      if (r > 0.7 && b < 0.05) hasAmber = true;
    }
    expect(hasCyan).toBe(true);
    expect(hasAmber).toBe(true);
    disposeBuild(built);
  });
});
