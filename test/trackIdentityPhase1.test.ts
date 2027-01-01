import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubCanvas } from './canvasStub';
import { gridSlot } from '../src/game/grid';
import { RENDER } from '../src/render/renderConfig';
import { TRACKS } from '../src/tracks/registry';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { buildNetworkCityMesh } from '../src/track/networkCityMesh';
import { defaultRoadThemeFor, type RoadSurfaceTheme } from '../src/track/route';
import { createRoadDetailTexture, WET_SURFACE_SPECS } from '../src/track/roadSurfaceThemes';
import { createKerbTexture, createRoadTexture, createStreetMaterials, refreshTrackMaterials } from '../src/track/streetStyle';

describe('Track Identity Phase 1: per-circuit road surfaces, wet palettes, kerbs & edge overlays', () => {
  const savedRender = { ...RENDER };
  let fills: string[] = [];

  beforeEach(() => {
    fills = stubCanvas();
  });

  afterEach(() => {
    Object.assign(RENDER, savedRender);
    vi.unstubAllGlobals();
  });

  it('maps every playable circuit to a valid RoadSurfaceTheme with distinct themes across C1–C8', () => {
    const playable = TRACKS.filter(t => t.selectable);
    expect(playable.length).toBeGreaterThanOrEqual(8);
    const core = playable.filter(t => /^c[1-8]-/.test(t.id));
    expect(core.length).toBe(8);
    expect(new Set(core.map(t => defaultRoadThemeFor(t.cityDecorator))).size).toBe(8);
    for (const t of playable) {
      expect(WET_SURFACE_SPECS[defaultRoadThemeFor(t.cityDecorator)]).toBeDefined();
    }
  });

  it('generates distinct stub-safe road & kerb textures and unique shader cache keys for all 8 themes', () => {
    const themes: RoadSurfaceTheme[] = ['cyber', 'touge', 'harbour', 'dam', 'metro', 'wangan', 'heritage', 'industrial'];
    const cacheKeys = new Set<string>();
    const roadBaseFills = new Set<string>();
    const kerbBaseFills = new Set<string>();

    for (const th of themes) {
      const i0 = fills.length;
      const roadTex = createRoadTexture(th);
      roadBaseFills.add(fills[i0]);
      roadTex.dispose();

      const k0 = fills.length;
      const kerbTex = createKerbTexture(th);
      kerbBaseFills.add(fills[k0]);
      kerbTex.dispose();

      const mats = createStreetMaterials(false, th === 'touge' ? 'coastal' : 'standard', 'cyber', th);
      cacheKeys.add(mats.roadMat.customProgramCacheKey());
      for (const m of Object.values(mats)) {
        if (m instanceof THREE.Material) m.dispose();
      }
    }

    expect(cacheKeys.size).toBe(8);
    expect(roadBaseFills.size).toBe(8);
    expect(kerbBaseFills.size).toBeGreaterThanOrEqual(7);
  });

  it('packs repeatable linear grain with wrapped slopes at both seam axes', () => {
    const map = createRoadDetailTexture(101, 0.72);
    const copy = createRoadDetailTexture(101, 0.72);
    const { width, height } = map.image;
    const data = map.image.data!;
    expect(data.every((v, i) => v === copy.image.data![i])).toBe(true);
    expect(map.colorSpace).toBe(THREE.NoColorSpace);
    expect(map.wrapS).toBe(THREE.RepeatWrapping);
    expect(map.wrapT).toBe(THREE.RepeatWrapping);
    expect(map.generateMipmaps).toBe(true);
    const z = (x: number, y: number) => data[(y * width + x) * 4 + 2];
    // The blue height channel and central differences are independently rounded.
    for (const y of [0, 73, height - 1]) {
      for (const x of [0, 97, width - 1]) {
        const dx = z((x + width - 1) % width, y) - z((x + 1) % width, y);
        const dz = z(x, (y + height - 1) % height) - z(x, (y + 1) % height);
        const i = (y * width + x) * 4;
        expect(Math.abs(data[i] - 128 - dx * 127 / 255)).toBeLessThanOrEqual(1);
        expect(Math.abs(data[i + 1] - 128 - dz * 127 / 255)).toBeLessThanOrEqual(1);
      }
    }
    map.dispose();
    copy.dispose();
  });

  it('switches pilot road shaders live and releases the shared detail sampler on disposal', () => {
    RENDER.gfxPreset = 'low';
    const route = TRACKS.find(t => t.id === 'c1-shinkai-bay')!.build() as NetworkRoute;
    const group = buildNetworkCityMesh(route);
    const mesh = group.getObjectByName('network-road') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    const mat = mesh.material;
    const scene = new THREE.Scene();
    const renderer = {} as THREE.WebGLRenderer;
    const compile = (preset: 'low' | 'high') => {
      RENDER.gfxPreset = preset;
      mat.onBeforeRender(renderer, scene, new THREE.Camera(), mesh.geometry, mesh, group);
      const shader = { ...THREE.ShaderLib.standard, uniforms: {} as Record<string, THREE.IUniform> };
      mat.onBeforeCompile(shader as never, renderer);
      return shader;
    };
    const baseKey = mat.customProgramCacheKey();
    const low = compile('low');
    expect(low.fragmentShader).not.toContain('uRoadDetail');
    expect(low.uniforms.uRoadDetail.value).toBeUndefined();
    const high = compile('high');
    expect(mat.customProgramCacheKey()).not.toBe(baseKey);
    expect(high.fragmentShader.match(/texture2D\(uRoadDetail/g)).toHaveLength(1);
    expect(high.fragmentShader).toContain('normal + gradient');
    const texture = high.uniforms.uRoadDetail.value as THREE.DataTexture;
    const dispose = vi.spyOn(texture, 'dispose');
    const cached = compile('low');
    expect(cached.fragmentShader).not.toContain('uRoadDetail');
    expect(cached.uniforms.uRoadDetail.value).toBe(texture);
    expect(mat.customProgramCacheKey()).toBe(baseKey);
    expect(compile('high').uniforms.uRoadDetail.value).toBe(texture);
    mat.dispose();
    expect(dispose).toHaveBeenCalledOnce();
  });

  it('emits expected per-edge surface inlays and bridge expansion joints across the 8 circuits cleanly', () => {
    const expectedOverlays: Record<string, string[]> = {
      'c1-shinkai-bay': [],
      'c2-kurogane-ridge': ['network-surface-overlay-expansionJoints'],
      'c3-minato-interchange': ['network-surface-overlay-freightRails', 'network-surface-overlay-expansionJoints'],
      'c4-arashi-dam': ['network-surface-overlay-concreteDeck', 'network-surface-overlay-expansionJoints'],
      'c5-yotsuba-metro': ['network-surface-overlay-steelGrate'],
      'c6-tatsumi-wangan': ['network-surface-overlay-expansionJoints'],
      'c7-sakuragi-canal': ['network-surface-overlay-tramRails', 'network-surface-overlay-cobble'],
      'c8-kazan-steelworks': ['network-surface-overlay-freightRails', 'network-surface-overlay-steelGrate', 'network-surface-overlay-expansionJoints'],
    };

    RENDER.gfxPreset = 'high';
    for (const trackDef of TRACKS.filter(t => t.selectable)) {
      const route = trackDef.build() as NetworkRoute;
      const group = buildNetworkCityMesh(route, { placeholderBarricades: false, placeholderViaducts: false });

      for (const meshName of expectedOverlays[trackDef.id] ?? []) {
        const mesh = group.getObjectByName(meshName) as THREE.Mesh | undefined;
        expect(mesh, `${trackDef.id} should contain ${meshName}`).toBeDefined();
        expect(mesh!.geometry.getAttribute('position').count).toBeGreaterThan(0);
        expect(mesh!.userData.noShadowCast).toBe(true);
      }

      // Live RENDER sync updates overlay materials without throwing
      RENDER.roadBrightness = 0.85;
      refreshTrackMaterials();
      const road = group.getObjectByName('network-road') as THREE.Mesh;
      const mask = road.geometry.getAttribute('roadWear');
      const section = road.geometry.getAttribute('roadSection');
      const uv = road.geometry.getAttribute('uv1');
      const launches = new Set<number>();
      let maxBrake = 0, maxJoint = 0, inside = 0;
      for (let v = 0; v < mask.count; v++) {
        const s = uv.getY(v) * 48;
        maxJoint = Math.max(maxJoint, section.getW(v));
        if (mask.getW(v) > 0.9) {
          maxBrake = Math.max(maxBrake, mask.getY(v));
          if (Math.sign(mask.getX(v)) === Math.sign(route.curvatureAt(s))) {
            inside = Math.max(inside, Math.abs(mask.getX(v)));
          }
        }
        const launch = section.getZ(v);
        if (Math.abs(launch) > 0.6) {
          for (let k = 0; k < 6; k++) {
            const slot = gridSlot(k, 6, route.startS);
            if (slot.lane * launch > 0 && Math.abs(route.wrapS(s - slot.s + 5) - 5) < 3) launches.add(k);
          }
        }
      }
      expect(launches.size, trackDef.id).toBe(6);
      expect(maxBrake, trackDef.id).toBeGreaterThan(0.1);
      expect(inside, trackDef.id).toBeGreaterThan(0.1);
      expect(maxJoint > 0).toBe(Boolean(group.getObjectByName('network-surface-overlay-expansionJoints')));
      const wear = (road.material as THREE.MeshStandardMaterial).aoMap!;
      expect(wear.channel).toBe(1);
      const metro = trackDef.id === 'c5-yotsuba-metro';
      const wangan = trackDef.id === 'c6-tatsumi-wangan';
      const wide = metro || trackDef.id === 'c8-kazan-steelworks';
      expect(wear.image).toHaveProperty('width', wide ? 512 : 256);
      expect(wear.image).toHaveProperty('height', wide || trackDef.id === 'c4-arashi-dam' ? 1024 : 256);
      expect(wear.repeat.x).toBe(wide ? 0.5 : wangan ? 3 : 1);
      expect(wear.offset.x).toBe(wide ? 0.5 : 0);
      const white = group.getObjectByName('network-white-markings') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
      expect(Boolean(white.material.map)).toBe(metro || wangan);
      expect((road.material as THREE.Material).customProgramCacheKey()).toMatch(/-grain$/);
      expect((road.material as THREE.MeshStandardMaterial).color.r).toBeCloseTo(0.85, 2);
    }
  });
});
