import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildCity, disposeCityBuild } from '../src/render/city';
import { prepareSunMeshes } from '../src/render/environment';
import { LOOK_PRESETS, type LookPresetId } from '../src/render/lookPresets';
import { crowdMesh } from '../src/render/meetPeople';
import { createPostFx, setGfxPreset } from '../src/render/postfx';
import { RENDER } from '../src/render/renderConfig';
import { gridLights } from '../src/render/startFestival';
import { getTrackDef } from '../src/tracks/registry';
import { buildNetworkCityMesh } from '../src/track/networkMesh';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { SHINKAI_BAY_TRACK } from '../src/track/shinkaiBayDef';
import { Track } from '../src/track/Track';
import { buildTrackMesh } from '../src/track/trackMesh';

/** A 2D context that accepts any call, enough for the procedural textures. */
function stubCanvas() {
  const pixels = (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
  const paint = { addColorStop() {}, setTransform() {} };
  const returns: Record<string, (...a: number[]) => unknown> = {
    getImageData: (_x, _y, w, h) => pixels(w, h),
    createImageData: (w, h) => pixels(w, h),
    measureText: () => ({ width: 10 }),
    createLinearGradient: () => paint,
    createRadialGradient: () => paint,
    createPattern: () => paint,
  };
  const context = new Proxy({} as Record<string, unknown>, {
    get: (target, key: string) => (key in target ? target[key] : (returns[key] ?? (() => {}))),
  });
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => context }) });
  vi.stubGlobal('Path2D', class {});
}

const meshes = (root: THREE.Object3D) => {
  const out: THREE.Mesh[] = [];
  root.traverse(o => { if (o instanceof THREE.Mesh) out.push(o); });
  return out;
};

/** The sphere must exist at build time and hold every instance, so nothing is culled while on screen. */
function expectBounded(mesh: THREE.InstancedMesh) {
  const sphere = mesh.boundingSphere;
  expect(sphere, mesh.name).not.toBeNull();
  const m = new THREE.Matrix4(), p = new THREE.Vector3();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m);
    expect(sphere!.distanceToPoint(p.setFromMatrixPosition(m))).toBeLessThanOrEqual(1e-3);
  }
}

function setLook(id: LookPresetId) {
  Object.assign(RENDER, LOOK_PRESETS[id], { lookPreset: id });
}

beforeAll(stubCanvas);
afterAll(() => vi.unstubAllGlobals());

describe('instanced mesh bounds', () => {
  it('are computed for delineators, the crowd and the grid lights', () => {
    for (const [root, expectedCount] of [
      [buildTrackMesh(new Track()), 2],
      [buildNetworkCityMesh(new NetworkRoute(SHINKAI_BAY_TRACK)), 3], // delineator housings, reflectors, and cat's-eye studs
    ] as const) {
      const instanced = meshes(root).filter(o => o instanceof THREE.InstancedMesh);
      expect(instanced).toHaveLength(expectedCount);
      instanced.forEach(expectBounded);
    }
    expectBounded(crowdMesh([{ x: -40, y: 0, z: 5, yaw: 0, pose: 'cheer' }, { x: 60, y: 3, z: 90, yaw: 1, pose: 'sit' }], false));
    expectBounded(gridLights(80).mesh);
  });
});

describe('prepareSunMeshes', () => {
  it('honours opt-outs and leaves unlit, transparent and shader meshes alone', () => {
    const box = new THREE.BoxGeometry();
    const mesh = (material: THREE.Material) => new THREE.Mesh(box, material);
    const solid = mesh(new THREE.MeshStandardMaterial());
    const flat = mesh(new THREE.MeshStandardMaterial());
    flat.userData.noShadowCast = true;
    flat.castShadow = true;
    const led = mesh(new THREE.MeshBasicMaterial());
    const sign = mesh(new THREE.MeshBasicMaterial());
    sign.castShadow = true;
    const glass = mesh(new THREE.MeshStandardMaterial({ transparent: true }));
    const sky = mesh(new THREE.ShaderMaterial());
    prepareSunMeshes(new THREE.Group().add(solid, flat, led, sign, glass, sky));
    const flags = [solid, flat, led, sign, glass, sky].map(o => [o.castShadow, o.receiveShadow]);
    expect(flags).toEqual([[true, true], [false, true], [false, true], [true, true], [false, false], [false, false]]);
  });

  it('keeps road surfaces and the crowd out of the shadow map', () => {
    const track = buildTrackMesh(new Track());
    const network = buildNetworkCityMesh(new NetworkRoute(SHINKAI_BAY_TRACK));
    const crowd = crowdMesh([{ x: 0, y: 0, z: 0, yaw: 0, pose: 'stand' }], false);
    prepareSunMeshes(new THREE.Group().add(track, network, crowd));
    const [road, kerbs] = track.children as THREE.Mesh[];
    const flat = [road, kerbs, network.getObjectByName('network-road'), network.getObjectByName('network-kerbs'), crowd] as THREE.Mesh[];
    for (const o of flat) expect([o.castShadow, o.receiveShadow]).toEqual([false, true]);
    expect((network.getObjectByName('network-barriers') as THREE.Mesh).castShadow).toBe(true);
  });

  it('keeps city pavement and workshop display cars non-casting', () => {
    const scene = new THREE.Scene();
    const group = buildCity(scene, new NetworkRoute(SHINKAI_BAY_TRACK));
    const parked = group.userData.motion.parked as THREE.InstancedMesh[];
    const built = parked.map(o => o.castShadow);
    expect(built).toContain(false);
    prepareSunMeshes(scene);
    expect(parked.map(o => o.castShadow)).toEqual(built);
    const paving = meshes(group).filter(o => o.userData.noShadowCast && !parked.includes(o as THREE.InstancedMesh) && o.name !== 'street-meet');
    expect(paving).toHaveLength(1);
    expect([paving[0].castShadow, paving[0].receiveShadow]).toEqual([false, true]);
    disposeCityBuild();
  });
});

describe('look preset sync', () => {
  it('refreshes the shared city kit across daylight, night and daylight', () => {
    const scene = new THREE.Scene();
    const track = getTrackDef('test').build();
    try {
      for (const id of ['daylight', 'night', 'daylight'] as const) {
        setLook(id);
        const all = meshes(buildCity(scene, track));
        const facade = all.map(o => o.material as THREE.Material).find(m => m.defines && 'SUMMER_DAY' in m.defines)!;
        expect(facade.defines!.SUMMER_DAY).toBe(id === 'daylight');
        const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: '', fragmentShader: '' };
        facade.onBeforeCompile(shader as never, null as never);
        expect(shader.uniforms.uNightGlow.value).toBe(LOOK_PRESETS[id].nightGlow);
        const pools = all.map(o => o.material as THREE.Material).find(m => m.blending === THREE.AdditiveBlending)!;
        expect(pools.visible).toBe(LOOK_PRESETS[id].lampPoolStrength > 0.001);
      }
    } finally {
      setLook('night');
      disposeCityBuild();
    }
  });

  it('takes exposure from RENDER and resizes the canvas when the preset lowers the pixel ratio', () => {
    vi.stubGlobal('window', { devicePixelRatio: 2 });
    const canvas = { width: 0, height: 0 };
    let ratio = 1;
    let size = [800, 600];
    const renderer = {
      toneMappingExposure: 0,
      toneMapping: THREE.ACESFilmicToneMapping,
      outputColorSpace: THREE.SRGBColorSpace,
      getSize: (v: THREE.Vector2) => v.set(size[0], size[1]),
      getPixelRatio: () => ratio,
      setPixelRatio: (r: number) => { ratio = r; },
      setSize: (w: number, h: number) => {
        size = [w, h];
        canvas.width = w * ratio;
        canvas.height = h * ratio;
      },
      setRenderTarget() {},
      clear() {},
      render() {},
    };
    const preset = RENDER.gfxPreset;
    const exposure = RENDER.exposure;
    try {
      RENDER.gfxPreset = 'high';
      const fx = createPostFx(renderer as unknown as THREE.WebGLRenderer, new THREE.Scene(), new THREE.PerspectiveCamera());
      expect(canvas).toEqual({ width: 1600, height: 1200 });
      setGfxPreset('low');
      expect(canvas).toEqual({ width: 1200, height: 900 });
      RENDER.exposure = 0.7;
      const grade = fx.composer.passes.find(p => p.constructor.name === 'GradeOutputPass')!;
      grade.render(renderer as unknown as THREE.WebGLRenderer, fx.composer.writeBuffer, fx.composer.readBuffer, 0, false);
      expect(renderer.toneMappingExposure).toBe(0.7);
      fx.dispose();
    } finally {
      RENDER.gfxPreset = preset;
      RENDER.exposure = exposure;
    }
  });
});
