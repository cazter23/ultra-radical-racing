import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import fs from 'node:fs';
import path from 'node:path';
import { createWaterMaterial, type WaterPreset } from '../src/render/waterShader';
import { createCityBatches } from '../src/render/cityKit';
import { emitWaterfrontBay } from '../src/render/infrastructure';
import { addTatsumiBayWaterMesh } from '../src/render/districtPasses/tatsumiLandmarks';
import { addSakuragiCanalWaterMesh } from '../src/render/districtPasses/sakuragiCanal';
import { emitArashiWater } from '../src/render/districtPasses/arashiTerrain';
import { emitKazanSlagAndWater } from '../src/render/districtPasses/kazanTerrain';

describe('Visual Polish V2 Phase A — Building Anti-Flicker & Unified Animated Water Shader', () => {
  it('snaps vInstHash to an exact integer and uses a sine-free ntHash in buildingMaterials.ts', () => {
    const src = fs.readFileSync(path.resolve('src/render/buildingMaterials.ts'), 'utf8');
    // vInstHash must be an exact integer key, snapped in fragment shader so perspective interpolation
    // ULP drift never explodes into per-pixel noise/moire/flicker inside windows or walls.
    expect(src).toContain('vInstHash = mod(float(gl_InstanceID), 1024.0);');
    expect(src).toContain('float instKey = floor(vInstHash + 0.5);');
    // Fragment hash ntHash must be sine-free (no 43758.5453123 ULP amplification).
    expect(src).not.toContain('43758.5453123');
    // Downtown pane mask must separate dark blue glass from cool grey stone walls.
    expect(src).toContain('float blueRatio = paint.b / (paint.r + 0.01);');
  });

  it('builds, syncs uniforms, and cleanly disposes all 4 water presets', () => {
    const presets: WaterPreset[] = ['bay', 'canal', 'alpine', 'slag'];
    for (const preset of presets) {
      const { material, syncUniforms } = createWaterMaterial(preset, {
        flow: [0.1, 0.5],
        polygonOffset: { factor: 0.5, units: 0.5 },
      });
      expect(material.normalMap).toBeInstanceOf(THREE.DataTexture);
      expect(material.customProgramCacheKey()).toContain(`urr-water-v1-${preset}-`);
      expect(() => syncUniforms()).not.toThrow();
      expect(() => material.dispose()).not.toThrow();
    }
  });

  it('wires the unified animated water shader into all 5 circuit water emitters', () => {
    const batches = createCityBatches();
    emitWaterfrontBay(batches, { waterCenterX: 100, waterCenterZ: 0 });
    addTatsumiBayWaterMesh(batches);
    addSakuragiCanalWaterMesh(batches);
    emitArashiWater(batches);
    emitKazanSlagAndWater(batches);

    const expected = [
      'bay-water',
      'tatsumi-bay-water',
      'sakuragi-canal-water',
      'arashi-water',
      'kazan-slag-water',
    ];
    for (const name of expected) {
      const mesh = batches.customMeshes.find(m => m.name === name);
      expect(mesh, `missing water mesh ${name}`).toBeDefined();
      const mat = mesh!.material as THREE.MeshStandardMaterial;
      expect(mat.customProgramCacheKey(), `${name} uses unified shader`).toMatch(/^urr-water-v1-/);
      expect(mesh!.userData.disposeMaterial).toBe(true);
      if (name !== 'bay-water') expect(mesh!.userData.noShadowCast).toBe(true);
      expect(typeof mesh!.onBeforeRender).toBe('function');
      mesh!.geometry.dispose();
      mat.dispose();
    }
  });
});
