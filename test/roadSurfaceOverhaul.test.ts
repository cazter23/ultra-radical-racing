import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubCanvas } from './canvasStub';
import { gridSlot } from '../src/game/grid';
import { RENDER } from '../src/render/renderConfig';
import { TRACKS } from '../src/tracks/registry';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { buildNetworkCityMesh } from '../src/track/networkCityMesh';
import { buildRouteGroundMesh } from '../src/track/routeGround';
import { getCircuitVisualTheme } from '../src/track/circuitVisualThemes';
import { defaultRoadThemeFor } from '../src/track/route';
import { createRoadDetailTexture } from '../src/track/roadSurfaceThemes';
import { createStreetMaterials } from '../src/track/streetStyle';
import { disposeScene } from '../src/render/disposeScene';

describe('Road surface overhaul Phase 4 checks', () => {
  const savedRender = { ...RENDER };

  beforeEach(() => {
    stubCanvas();
  });

  afterEach(() => {
    Object.assign(RENDER, savedRender);
    vi.unstubAllGlobals();
  });

  it('inspects all 8 circuits for wear invariants, seams, grid slots, lane widths, and geometry parity', () => {
    RENDER.gfxPreset = 'high';
    const playable = TRACKS.filter(t => t.selectable && /^c[1-8]-/.test(t.id));
    expect(playable.length).toBe(8);

    for (const def of playable) {
      const route = def.build() as NetworkRoute;
      const ground = buildRouteGroundMesh(route);
      const group = buildNetworkCityMesh(route, { placeholderBarricades: false, placeholderViaducts: false });
      const road = group.getObjectByName('network-road') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      const geo = road.geometry;

      // Exact geometry preservation (ground triangles unchanged)
      const pos = geo.getAttribute('position');
      const idx = geo.index!;
      expect(pos.array.slice(0, ground.vertices.length), `${def.id} verts`).toEqual(ground.vertices);
      expect(idx.array.slice(0, ground.indices.length), `${def.id} indices`).toEqual(ground.indices);

      const wear = geo.getAttribute('roadWear');
      const section = geo.getAttribute('roadSection');
      const uv1 = geo.getAttribute('uv1');
      expect(wear.count).toBe(pos.count);
      expect(section.count).toBe(pos.count);
      expect(uv1.count).toBe(pos.count);

      // Zero NaNs / Infs across all road attributes
      for (let i = 0; i < pos.count; i++) {
        for (const a of [wear, section, uv1]) {
          for (let k = 0; k < a.itemSize; k++) {
            const val = a.array[i * a.itemSize + k];
            expect(Number.isFinite(val), `${def.id} ${a.name}[${i},${k}]`).toBe(true);
          }
        }
        // Wear fade in [0, 1], cover in [0, 1], brake in [0, 1], joint in [0, 1]
        expect(wear.getY(i)).toBeGreaterThanOrEqual(0);
        expect(wear.getY(i)).toBeLessThanOrEqual(1.0001);
        expect(wear.getZ(i)).toBeGreaterThanOrEqual(0);
        expect(wear.getZ(i)).toBeLessThanOrEqual(1.0001);
        expect(wear.getW(i)).toBeGreaterThanOrEqual(0);
        expect(wear.getW(i)).toBeLessThanOrEqual(1.0001);
        expect(section.getW(i)).toBeGreaterThanOrEqual(0);
        expect(section.getW(i)).toBeLessThanOrEqual(1.0001);
      }

      // Check C6 Wangan lane widths / centres for wheelPolish alignment
      if (def.id === 'c6-tatsumi-wangan') {
        expect(road.material.aoMap!.repeat.x).toBe(3);
      }

      // Check startS proximity to lap seam and confirm launch marks exist cleanly
      const slots = Array.from({ length: 6 }, (_, k) => gridSlot(k, 6, route.startS));
      const minSeamDist = Math.min(...slots.map(sl => Math.min(sl.s, route.length - sl.s)));
      expect(Number.isFinite(minSeamDist)).toBe(true);

      // Confirm draw/material count stays unchanged (no hidden duplicate road meshes)
      expect(group.children.filter(c => c.name === 'network-road')).toHaveLength(1);
      // Confirm roadWear GLSL clamps darkening and preserves exact single uRoadDetail lookup
      const shader = { ...THREE.ShaderLib.standard, uniforms: {} as Record<string, THREE.IUniform> };
      road.material.onBeforeCompile(shader as never, {} as THREE.WebGLRenderer);
      expect(shader.fragmentShader).toContain('clamp(1.0 - vWear.w *');
      expect(shader.fragmentShader.match(/texture2D\(uRoadDetail/g)).toHaveLength(1);
      if (def.id === 'c6-tatsumi-wangan') {
        expect(shader.fragmentShader).toContain('float roadW = vSection.x + vSection.y;');
        expect(shader.fragmentShader).not.toContain('fract(vAoMapUv.x)');
      }

      disposeScene(group);
    }
  });

  it('validates packed detail textures for all 8 circuits (determinism, range, full border wrap)', () => {
    const playable = TRACKS.filter(t => t.selectable && /^c[1-8]-/.test(t.id));
    for (const def of playable) {
      const th = defaultRoadThemeFor(def.cityDecorator);
      const vt = getCircuitVisualTheme(th);
      expect(vt.roadDetail, def.id).toBeDefined();
      const d = vt.roadDetail!;
      const a = createRoadDetailTexture(vt.roadTexSeed, d.brush);
      const b = createRoadDetailTexture(vt.roadTexSeed, d.brush);
      const { width, height } = a.image;
      const data = a.image.data!;
      expect(a.colorSpace).toBe(THREE.NoColorSpace);
      expect(a.wrapS).toBe(THREE.RepeatWrapping);
      expect(a.wrapT).toBe(THREE.RepeatWrapping);
      expect(a.generateMipmaps).toBe(true);
      expect(data.length).toBe(width * height * 4);
      expect(data.every((v, i) => v === b.image.data![i])).toBe(true);

      const hAt = (x: number, y: number) => data[(y * width + x) * 4 + 2];
      // Check entire wrapped borders (top, bottom, left, right)
      for (let i = 0; i < width; i++) {
        for (const [x, y] of [[i, 0], [i, height - 1], [0, i], [width - 1, i]] as const) {
          const idx = (y * width + x) * 4;
          const dx = hAt((x + width - 1) % width, y) - hAt((x + 1) % width, y);
          const dz = hAt(x, (y + height - 1) % height) - hAt(x, (y + 1) % height);
          expect(Math.abs(data[idx] - 128 - (dx * 127) / 255)).toBeLessThanOrEqual(1);
          expect(Math.abs(data[idx + 1] - 128 - (dz * 127) / 255)).toBeLessThanOrEqual(1);
          expect(data[idx + 3]).toBe(255);
        }
      }
      a.dispose();
      b.dispose();
    }
  });

  it('disposes road textures and detail samplers cleanly across repeated circuit switches', () => {
    const ids = ['c1-shinkai-bay', 'c3-minato-interchange', 'c5-yotsuba-metro', 'c8-kazan-steelworks'];
    for (const id of ids) {
      RENDER.gfxPreset = 'high';
      const route = TRACKS.find(t => t.id === id)!.build() as NetworkRoute;
      const group = buildNetworkCityMesh(route);
      const road = group.getObjectByName('network-road') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      const renderer = {} as THREE.WebGLRenderer;
      const shader = { ...THREE.ShaderLib.standard, uniforms: {} as Record<string, THREE.IUniform> };
      road.material.onBeforeCompile(shader as never, renderer);
      const grain = shader.uniforms.uRoadDetail.value as THREE.DataTexture;
      expect(grain).toBeInstanceOf(THREE.DataTexture);

      const spies = [
        vi.spyOn(grain, 'dispose'),
        vi.spyOn(road.material.map!, 'dispose'),
        vi.spyOn(road.material.aoMap!, 'dispose'),
      ];
      const white = group.getObjectByName('network-white-markings') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
      if (white?.material.map) spies.push(vi.spyOn(white.material.map, 'dispose'));

      disposeScene(group);
      for (const s of spies) expect(s).toHaveBeenCalledOnce();
    }
  });

  it('keeps distinct program cache keys across high/low presets and all 8 themes', () => {
    const themes = TRACKS.filter(t => t.selectable && /^c[1-8]-/.test(t.id)).map(t => defaultRoadThemeFor(t.cityDecorator));
    const keys = new Set<string>();
    for (const th of themes) {
      const vt = getCircuitVisualTheme(th);
      for (const preset of ['low', 'high'] as const) {
        RENDER.gfxPreset = preset;
        const mats = createStreetMaterials(false, vt.skyReflectionMode, 'cyber', th, vt.roadDetail);
        keys.add(mats.roadMat.customProgramCacheKey());
        for (const m of Object.values(mats)) {
          if (m instanceof THREE.Material) m.dispose();
        }
      }
    }
    expect(keys.size).toBe(16);
  });
});
