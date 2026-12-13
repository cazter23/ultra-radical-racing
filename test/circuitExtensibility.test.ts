import * as THREE from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { createCityKitResources, disposeCityGroup } from '../src/render/cityKit';
import { planNetworkCity } from '../src/render/cityPlan';
import type { CityAnimationState } from '../src/render/cityMotion';
import { rebuiltPass } from '../src/render/districts';
import { Harbour } from '../src/render/harbourArt';
import { buildNetworkCityGroup } from '../src/render/networkCity';
import { festivalPose, startFestival } from '../src/render/startFestival';
import { NetworkRoute } from '../src/track/NetworkRoute';
import type { NetworkRouteDefinition } from '../src/track/route';

const quarter = Math.PI / 2;
const elevated = { startY: 4, segments: [] } as const;
const definition: NetworkRouteDefinition = {
  startS: 32,
  presentation: 'city',
  profiles: {
    twoLane: {
      leftWidth: 7, rightWidth: 7, bank: 0,
      leftBarrier: null, rightBarrier: null,
      lanes: [{ id: 'a', centre: -3.5, direction: 1 }, { id: 'b', centre: 3.5, direction: 1 }],
    },
  },
  edges: [{
    id: 'quay-road', district: 'commercial', districtPass: 'akiba', profile: 'twoLane',
    plan: [{ kind: 'line', from: [480, 300], to: [680, 300] }],
    tunnels: [{ startU: 88, endU: 144 }],
    vertical: elevated,
  }, {
    id: 'garden-loop', profile: 'twoLane',
    plan: [
      { kind: 'arc', center: [680, 328], radius: 28, startAngle: -quarter, sweep: quarter },
      { kind: 'line', from: [708, 328], to: [708, 450] },
      { kind: 'arc', center: [680, 450], radius: 28, startAngle: 0, sweep: quarter },
      { kind: 'line', from: [680, 478], to: [480, 478] },
      { kind: 'arc', center: [480, 450], radius: 28, startAngle: quarter, sweep: quarter },
      { kind: 'line', from: [452, 450], to: [452, 328] },
      { kind: 'arc', center: [480, 328], radius: 28, startAngle: Math.PI, sweep: quarter },
    ],
    tunnels: [{ startU: 64, endU: 120 }],
    vertical: elevated,
  }],
  route: [{ edgeId: 'quay-road', direction: 1 }, { edgeId: 'garden-loop', direction: 1 }],
};

function stubCanvas() {
  const pixels = (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
  const paint = { addColorStop() {}, setTransform() {} };
  const methods = {
    getImageData: (_x: number, _y: number, w: number, h: number) => pixels(w, h),
    createImageData: pixels,
    measureText: () => ({ width: 10 }),
    createLinearGradient: () => paint,
    createRadialGradient: () => paint,
    createPattern: () => paint,
  };
  const context = new Proxy(methods, {
    get: (object, key) => Reflect.get(object, key) ?? (() => {}),
  });
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => context }) });
  vi.stubGlobal('Path2D', class {});
}

afterEach(() => vi.unstubAllGlobals());

it('plans authored passes and emits both tunnels without the Shinkai decorator', () => {
  const route = new NetworkRoute(definition);
  const plan = planNetworkCity(route, {
    reserve() {
      expect(rebuiltPass('quay-road')).toBe('akiba');
      expect(rebuiltPass('shinkaiBlvd')).toBeUndefined();
    },
  });
  expect(plan.originalPlots).toBeDefined();
  expect(plan.warnings).toEqual([]);
  expect(plan.tunnels.map(t => [t.edgeId, t.authored])).toEqual([
    ['quay-road', true], ['garden-loop', true],
  ]);

  stubCanvas();
  const resources = createCityKitResources();
  const city = buildNetworkCityGroup(route, resources);
  try {
    const motion: CityAnimationState = city.userData.motion;
    expect(motion.activity).toBeUndefined();
    expect(motion.transit).toBeUndefined();
    expect(motion.lights.mesh.position.toArray()).toEqual([512, 4, 300]);
    expect(motion.lights.mesh.rotation.y).toBeCloseTo(quarter);
    expect(city.children.filter(object => object.name === 'Authored tunnel sequential lights')).toHaveLength(2);
    expect(city.getObjectByName('Shinkai street culture')).toBeUndefined();

    for (const [i, tunnel] of plan.tunnels.entries()) {
      const middle = tunnel.frames[Math.floor(tunnel.frames.length / 2)];
      const sample = { level: 0, portal: 0, wave: 0, rib: 0 };
      const wave = motion.tunnelWaves![i];
      wave.sample(middle.x, middle.y, middle.z, 0, sample);
      expect(sample.level).toBeCloseTo(1);
      const before = sample.wave;
      wave.sample(middle.x, middle.y, middle.z, 0.2, sample);
      expect(sample.wave).not.toBeCloseTo(before);
      wave.sample(middle.x, middle.y - 5, middle.z, 0, sample);
      expect(sample.level).toBe(0);
    }
  } finally {
    disposeCityGroup(city, resources);
    resources.materials.dispose();
    for (const geometry of resources.sharedGeos) geometry.dispose();
  }
});

it('places and rotates the festival portal at the selected timing line', () => {
  const pose = festivalPose(new NetworkRoute(definition));
  const local = new Harbour();
  const oriented = new Harbour();
  startFestival(local, undefined, { x: 0, y: 0, z: 0, yaw: 0 });
  startFestival(oriented, undefined, pose);
  const base = local.finish();
  const placed = oriented.finish();
  try {
    expect(placed.tiles).toContain('ULTRA RADICAL');
    const matrix = new THREE.Matrix4().makeRotationY(quarter).setPosition(512, 4, 300);
    const vertex = new THREE.Vector3().fromBufferAttribute(base.geometry.attributes.position, 0).applyMatrix4(matrix);
    const actual = new THREE.Vector3().fromBufferAttribute(placed.geometry.attributes.position, 0);
    expect(actual.distanceTo(vertex)).toBeLessThan(0.001);
  } finally {
    base.geometry.dispose();
    placed.geometry.dispose();
  }
});
