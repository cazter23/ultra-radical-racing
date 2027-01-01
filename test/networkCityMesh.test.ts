import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubCanvas } from './canvasStub';
import { disposeScene } from '../src/render/disposeScene';
import { RENDER } from '../src/render/renderConfig';
import { ELEVATION_TRACK } from '../src/track/elevationTrackDef';
import { JUNCTION_TRACK } from '../src/track/junctionTrackDef';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { buildNetworkWalls } from '../src/track/networkGeometry';
import {
  buildNetworkCityMesh,
  buildNetworkMesh,
  getBlockedBarricadePlacements,
} from '../src/track/networkMesh';
import { buildRouteGroundMesh } from '../src/track/routeGround';
import type { NetworkRouteDefinition, RoadProfile } from '../src/track/route';
import { TRACK } from '../src/track/trackConfig';
import { refreshTrackMaterials } from '../src/track/trackMesh';

const STREET_LAYER_NAMES = new Set([
  'network-road',
  'network-kerbs',
  'network-yellow-markings',
  'network-white-markings',
  'network-barriers',
  'network-wall-accent',
  'network-delineator-housings',
  'network-delineator-reflectors',
  'network-soundwall-glass',
  'network-soundwall-posts',
]);

function countDrawCallsAndTris(root: THREE.Object3D) {
  let totalDraws = 0;
  let streetDraws = 0;
  let totalTris = 0;
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      totalDraws++;
      if (STREET_LAYER_NAMES.has(obj.name)) streetDraws++;
      const geo = obj.geometry;
      const baseTris = geo.index ? geo.index.count / 3 : geo.getAttribute('position').count / 3;
      totalTris += obj instanceof THREE.InstancedMesh ? baseTris * obj.count : baseTris;
    }
  });
  return { totalDraws, streetDraws, totalTris };
}

/** Builds a small city NetworkRoute with 2-way opposing lanes, a soundwall elevated bridge, piers, and a junction. */
function buildFeatureRichCityRoute(): NetworkRoute {
  const barrier = (offset: number) => ({ offset, height: 4, thickness: 3 });
  const twoWay: RoadProfile = {
    leftWidth: 7,
    rightWidth: 7,
    bank: 0,
    lanes: [
      { id: 'oncoming', centre: -3.5, direction: -1 },
      { id: 'forward', centre: 3.5, direction: 1 },
    ],
    leftBarrier: barrier(-7.4),
    rightBarrier: barrier(7.4),
  };
  const def: NetworkRouteDefinition = {
    startS: 40,
    presentation: 'city',
    visualOnlyStructures: true,
    profiles: { twoWay },
    edges: [
      {
        id: 'westStraight',
        profile: 'twoWay',
        visualBarrierStyle: 'soundwall',
        slabThickness: 1,
        piers: [{ x: 0, z: 50, radius: 1.1 }, { x: 0, z: 110, radius: 1.1 }],
        plan: [{ kind: 'line', from: [0, 0], to: [0, 160] }],
        vertical: { startY: 8, segments: [] },
      },
      {
        id: 'northArc',
        profile: 'twoWay',
        plan: [{ kind: 'arc', center: [-80, 160], radius: 80, startAngle: 0, sweep: Math.PI }],
        vertical: { startY: 8, segments: [] },
      },
      {
        id: 'eastStraight',
        profile: 'twoWay',
        plan: [{ kind: 'line', from: [-160, 160], to: [-160, 0] }],
        vertical: { startY: 8, segments: [] },
      },
      {
        id: 'southArc',
        profile: 'twoWay',
        plan: [{ kind: 'arc', center: [-80, 0], radius: 80, startAngle: Math.PI, sweep: Math.PI }],
        vertical: { startY: 8, segments: [] },
      },
    ],
    route: [
      { edgeId: 'westStraight', direction: 1 },
      { edgeId: 'northArc', direction: 1 },
      { edgeId: 'eastStraight', direction: 1 },
      { edgeId: 'southArc', direction: 1 },
    ],
  };
  return new NetworkRoute(def);
}

describe('C1a-3: buildNetworkCityMesh and presentation dispatch', () => {
  const savedRender = { ...RENDER };

  beforeEach(() => {
    stubCanvas();
  });

  afterEach(() => {
    Object.assign(RENDER, savedRender);
    vi.unstubAllGlobals();
  });

  it('dispatches on NetworkRouteDefinition.presentation (fixture stays bare; elevation and junction are city)', () => {
    // C1a-4 moved `elevation` onto the city look; an unflagged copy still gets the bare fixture mesh.
    const bare = new NetworkRoute({ ...ELEVATION_TRACK, presentation: undefined });
    expect(bare.definition.presentation).toBeUndefined();
    expect(buildNetworkMesh(bare).name).toBe('elevation-fixture');

    const elev = new NetworkRoute(ELEVATION_TRACK);
    expect(elev.definition.presentation).toBe('city');
    expect(buildNetworkMesh(elev).name).toBe('network-city');

    const junc = new NetworkRoute(JUNCTION_TRACK);
    expect(junc.definition.presentation).toBe('city');
    expect(buildNetworkMesh(junc).name).toBe('network-city');
  });

  it('keeps the street layer <= 10 draw calls on junction and feature-rich city routes', () => {
    const juncGroup = buildNetworkCityMesh(new NetworkRoute(JUNCTION_TRACK));
    const juncStats = countDrawCallsAndTris(juncGroup);
    expect(juncStats.streetDraws).toBeLessThanOrEqual(10);
    expect(juncStats.streetDraws).toBe(8);
    expect(juncStats.totalTris).toBeGreaterThan(1000);

    const richGroup = buildNetworkCityMesh(buildFeatureRichCityRoute());
    const richStats = countDrawCallsAndTris(richGroup);
    expect(richStats.streetDraws).toBeLessThanOrEqual(10);
    expect(richStats.streetDraws).toBe(10); // +2 for soundwall glass + H-posts
  });

  it('shares exact routeGround asphalt vertices with world-space 12 m UVs', () => {
    const route = new NetworkRoute(JUNCTION_TRACK);
    const ground = buildRouteGroundMesh(route);
    const group = buildNetworkCityMesh(route);
    const road = group.getObjectByName('network-road') as THREE.Mesh;
    const pos = road.geometry.getAttribute('position');
    const uv = road.geometry.getAttribute('uv');

    expect(pos.count).toBeGreaterThanOrEqual(ground.vertices.length / 3);
    for (let i = 0; i < ground.vertices.length / 3; i++) {
      expect(pos.getX(i)).toBe(ground.vertices[i * 3]);
      expect(pos.getY(i)).toBe(ground.vertices[i * 3 + 1]);
      expect(pos.getZ(i)).toBe(ground.vertices[i * 3 + 2]);
    }
    for (let i = 0; i < pos.count; i++) {
      expect(uv.getX(i)).toBeCloseTo(pos.getX(i) / 12, 5);
      expect(uv.getY(i)).toBeCloseTo(pos.getZ(i) / 12, 5);
    }
  });

  it('renders 1.2 m visual Jersey barriers (leaving 4 m physics colliders unchanged) with corner fillets and >= 2 m reflector margin at open ends', () => {
    const route = new NetworkRoute(JUNCTION_TRACK);
    // Physics colliders remain 4 m tall.
    const physMaxY = Math.max(...buildNetworkWalls(route).flatMap(m => {
      let max = -Infinity;
      for (let i = 1; i < m.vertices.length; i += 3) if (m.vertices[i] > max) max = m.vertices[i];
      return [max];
    }));
    expect(physMaxY).toBeCloseTo(4.0, 5);

    // Visual barriers are TRACK.wallHeight (1.2 m) tall.
    const group = buildNetworkCityMesh(route, { placeholderBarricades: false });
    const barriers = group.getObjectByName('network-barriers') as THREE.Mesh;
    const bPos = barriers.geometry.getAttribute('position');
    let visMaxY = -Infinity;
    for (let i = 0; i < bPos.count; i++) visMaxY = Math.max(visMaxY, bPos.getY(i));
    expect(visMaxY).toBeCloseTo(TRACK.wallHeight, 5);

    // Corner fillet midpoints are matched by both barrier and kerb geometry.
    const kerbs = group.getObjectByName('network-kerbs') as THREE.Mesh;
    const kPos = kerbs.geometry.getAttribute('position');
    for (const junc of route.junctions) {
      for (const corner of junc.corners) {
        const mid = corner.points[Math.floor(corner.points.length / 2)];
        let minBarrierDist = Infinity;
        let minKerbDist = Infinity;
        for (let i = 0; i < bPos.count; i++) {
          const d = Math.hypot(bPos.getX(i) - mid.x, bPos.getZ(i) - mid.z);
          if (d < minBarrierDist) minBarrierDist = d;
        }
        for (let i = 0; i < kPos.count; i++) {
          const d = Math.hypot(kPos.getX(i) - mid.x, kPos.getZ(i) - mid.z);
          if (d < minKerbDist) minKerbDist = d;
        }
        expect(minBarrierDist).toBeLessThan(0.05);
        expect(minKerbDist).toBeLessThan(0.05);
      }
    }

    // Reflector delineators stay >= 2 m clear of every open BarrierRun endpoint.
    const reflectors = group.getObjectByName('network-delineator-reflectors') as THREE.InstancedMesh;
    const openEnds = route.barriers
      .filter(r => !r.closed)
      .flatMap(r => [r.points[0], r.points[r.points.length - 1]]);
    expect(openEnds.length).toBeGreaterThan(0);
    const mat = new THREE.Matrix4();
    const p = new THREE.Vector3();
    for (let i = 0; i < reflectors.count; i++) {
      reflectors.getMatrixAt(i, mat);
      p.setFromMatrixPosition(mat);
      for (const end of openEnds) {
        expect(Math.hypot(p.x - end.x, p.z - end.z)).toBeGreaterThanOrEqual(2.0 - 1e-3);
      }
    }
  });

  it.each([
    ['arashi-dam', 'dam'],
    ['yotsuba-metro', 'metro'],
  ] as const)('scopes the %s roadside railing to its circuit', (cityDecorator, barrierTheme) => {
    const themed = new NetworkRoute({ ...ELEVATION_TRACK, cityDecorator, barrierTheme });
    const generic = new NetworkRoute({ ...ELEVATION_TRACK, cityDecorator: undefined, barrierTheme });
    const a = buildNetworkCityMesh(themed);
    const b = buildNetworkCityMesh(generic);
    const positions = (g: THREE.Group, name: string) =>
      (g.getObjectByName(name) as THREE.Mesh).geometry.getAttribute('position').array;
    try {
      expect(themed.barriers).toEqual(generic.barriers);
      expect(positions(a, 'network-kerbs')).toEqual(positions(b, 'network-kerbs'));
      expect(positions(a, 'network-barriers')).not.toEqual(positions(b, 'network-barriers'));
      expect(positions(a, 'network-barrier-trim')).not.toEqual(positions(b, 'network-barrier-trim'));
      const barrierMeshes = (group: THREE.Group) => group.children.filter(m => m.name.startsWith('network-barrier')).map(m => m.name);
      expect(barrierMeshes(a)).toEqual(barrierMeshes(b));
    } finally {
      disposeScene(a);
      disposeScene(b);
    }
  });

  it('places blocked-street placeholder barricades with a clean opt-out hook and placement metadata', () => {
    const route = new NetworkRoute(JUNCTION_TRACK);
    const placements = getBlockedBarricadePlacements(route);
    expect(placements.length).toBe(1);
    expect(placements[0]).toMatchObject({
      junctionId: 'J1',
      armId: 'J1-east',
      x: 17.5,
      y: 0,
      z: 175,
      blockerStyle: 'roadworks',
    });

    const withPlaceholders = buildNetworkCityMesh(route);
    expect(withPlaceholders.getObjectByName('blocked-barricades')).toBeDefined();

    const withoutPlaceholders = buildNetworkCityMesh(route, { placeholderBarricades: false });
    expect(withoutPlaceholders.getObjectByName('blocked-barricades')).toBeUndefined();
  });

  it('breaks markings cleanly at junction mouths, adds stop bars, emits double-yellow on opposing lanes, and stays sub-bloom', () => {
    const route = new NetworkRoute(JUNCTION_TRACK);
    const group = buildNetworkCityMesh(route);
    const yellow = group.getObjectByName('network-yellow-markings') as THREE.Mesh;
    const white = group.getObjectByName('network-white-markings') as THREE.Mesh;

    // Sub-bloom guarantee: RGB channels remain strictly below RENDER.bloomThreshold.
    for (const mat of [yellow.material, white.material] as THREE.MeshBasicMaterial[]) {
      expect(Math.max(mat.color.r, mat.color.g, mat.color.b)).toBeLessThan(RENDER.bloomThreshold);
    }

    // No yellow or white marking vertices inside J1 interior (z in (160.2, 189.8), x in (-7.5, 7.5)).
    for (const m of [yellow, white]) {
      const pos = m.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i);
        const insideJ1 = Math.abs(x) < 7.5 && z > 160.2 && z < 189.8;
        expect(insideJ1).toBe(false);
      }
    }

    // Stop bar present on startStraight approaching J1 at z ≈ 158 (full width across [-6.35, +6.35]).
    const wPos = white.geometry.getAttribute('position');
    let stopBarVerts = 0;
    for (let i = 0; i < wPos.count; i++) {
      const x = wPos.getX(i), z = wPos.getZ(i);
      if (z >= 157.5 && z <= 158.5 && Math.abs(x) <= 6.4) stopBarVerts++;
    }
    expect(stopBarVerts).toBeGreaterThanOrEqual(4);

    // Two-way opposing lanes emit double solid yellow divider along centreline (x ≈ ±0.14) and no white centre dashes.
    const twoWayGroup = buildNetworkCityMesh(buildFeatureRichCityRoute());
    const y2 = (twoWayGroup.getObjectByName('network-yellow-markings') as THREE.Mesh).geometry.getAttribute('position');
    const w2 = (twoWayGroup.getObjectByName('network-white-markings') as THREE.Mesh).geometry.getAttribute('position');
    let centerYellow = 0;
    let centerWhite = 0;
    for (let i = 0; i < y2.count; i++) {
      const x = y2.getX(i), z = y2.getZ(i);
      if (z > 10 && z < 150 && Math.abs(x) < 0.3) centerYellow++;
    }
    for (let i = 0; i < w2.count; i++) {
      const x = w2.getX(i), z = w2.getZ(i);
      if (z > 10 && z < 150 && Math.abs(x) < 0.3) centerWhite++;
    }
    expect(centerYellow).toBeGreaterThan(20);
    expect(centerWhite).toBe(0);
  });

  it('paintOneWay swaps the double yellow for white dashes without touching route lane metadata', () => {
    const def = buildFeatureRichCityRoute().definition;
    const route = new NetworkRoute({ ...def, paintOneWay: true });
    const lanesBefore = JSON.stringify(route.compiledEdges.map(e => e.profileAt(0).lanes));
    const group = buildNetworkCityMesh(route);
    const centreVerts = (name: string) => {
      const pos = (group.getObjectByName(name) as THREE.Mesh).geometry.getAttribute('position');
      let n = 0;
      for (let i = 0; i < pos.count; i++) if (pos.getZ(i) > 10 && pos.getZ(i) < 150 && Math.abs(pos.getX(i)) < 0.3) n++;
      return n;
    };
    expect(centreVerts('network-yellow-markings')).toBe(0);
    expect(centreVerts('network-white-markings')).toBeGreaterThan(20);
    expect(JSON.stringify(route.compiledEdges.map(e => e.profileAt(0).lanes))).toBe(lanesBefore);
    expect(route.compiledEdges.some(e => e.profileAt(0).lanes.some(l => l.direction === -1))).toBe(true);
  });

  it('builds translucent soundwall glass, sunlit concrete viaducts, and elevated start gantry, and updates live via refreshTrackMaterials()', () => {
    const richRoute = buildFeatureRichCityRoute();
    const group = buildNetworkCityMesh(richRoute);

    const glass = group.getObjectByName('network-soundwall-glass') as THREE.Mesh;
    const posts = group.getObjectByName('network-soundwall-posts') as THREE.Mesh;
    const viaduct = group.getObjectByName('elevated-structures') as THREE.Mesh;
    const gantry = group.getObjectByName('start-gantry') as THREE.Group;
    const checker = group.getObjectByName('start-checker') as THREE.Mesh;

    expect(glass).toBeDefined();
    expect((glass.material as THREE.MeshStandardMaterial).transparent).toBe(true);
    expect(posts).toBeDefined();
    expect(viaduct).toBeDefined();
    // Elevated route sits at y = 8 m -> gantry at y = 8, checker at y = 8.025, glass spans 9.2..10.5.
    expect(gantry.position.y).toBeCloseTo(8, 5);
    expect(checker.position.y).toBeCloseTo(8.025, 5);
    const gPos = glass.geometry.getAttribute('position');
    let gMinY = Infinity, gMaxY = -Infinity;
    for (let i = 0; i < gPos.count; i++) {
      gMinY = Math.min(gMinY, gPos.getY(i));
      gMaxY = Math.max(gMaxY, gPos.getY(i));
    }
    expect(gMinY).toBeCloseTo(8 + TRACK.wallHeight, 4);
    expect(gMaxY).toBeCloseTo(8 + TRACK.wallHeight + 1.3, 4);

    // Live sliders update all city track materials in place.
    const roadMat = (group.getObjectByName('network-road') as THREE.Mesh).material as THREE.MeshStandardMaterial;
    const accentMat = (group.getObjectByName('network-wall-accent') as THREE.Mesh).material as THREE.MeshBasicMaterial;
    const reflMat = (group.getObjectByName('network-delineator-reflectors') as THREE.InstancedMesh).material as THREE.MeshBasicMaterial;
    const viaductMat = viaduct.material as THREE.MeshStandardMaterial;

    RENDER.roadBrightness = 0.55;
    RENDER.roadRoughness = 0.77;
    RENDER.barrierBrightness = 0.6;
    RENDER.wallNeonGlow = 0;
    RENDER.reflectorBrightness = 0;
    refreshTrackMaterials();

    expect(roadMat.color.r).toBeCloseTo(0.55, 5);
    expect(roadMat.roughness).toBeCloseTo(0.77, 5);
    expect(accentMat.visible).toBe(false);
    expect(reflMat.visible).toBe(false);
    expect(viaductMat.color.r).toBeCloseTo(new THREE.Color(0xc8ced8).r * 0.6, 4);

    // Viaduct opt-out hook works cleanly.
    const noViaduct = buildNetworkCityMesh(richRoute, { placeholderViaducts: false });
    expect(noViaduct.getObjectByName('elevated-structures')).toBeUndefined();
  });
});
