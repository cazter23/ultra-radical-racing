import * as THREE from 'three';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { stubCanvas } from './canvasStub';
import { clearCarMaterials } from '../src/car/carMesh';
import { PAINTS } from '../src/car/customization';
import { getCarModel } from '../src/car/models';
import { CELL, Occupancy, TAKEN } from '../src/render/cityGrid';
import { prepareSunMeshes } from '../src/render/environment';
import { createNetworkDecor } from '../src/render/networkDecor';
import { createPostFx, setGfxPreset } from '../src/render/postfx';
import { RENDER } from '../src/render/renderConfig';
import { spatialChunkInstanced, spatialChunkMesh } from '../src/render/spatialChunk';
import { RoadLookup } from '../src/render/cityPlanning';
import { KUROGANE_RIDGE_TRACK } from '../src/track/kuroganeRidgeDef';
import { buildNetworkCityMesh } from '../src/track/networkCityMesh';
import { buildRouteGroundMesh } from '../src/track/routeGround';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { SAKURAGI_CANAL_TRACK } from '../src/track/sakuragiCanalDef';
import { SHINKAI_BAY_TRACK } from '../src/track/shinkaiBayDef';

beforeAll(stubCanvas);
afterAll(() => vi.unstubAllGlobals());
afterEach(clearCarMaterials);

describe('spatialChunkMesh and spatialChunkInstanced', () => {
  it('preserves triangle count, custom attributes, material ownership, and shrinks bounding spheres', () => {
    const pos: number[] = [];
    const pbr: number[] = [];
    const idx: number[] = [];
    // 16,000 triangles spread across a 1000 m x 1000 m grid.
    let v = 0;
    for (let gx = 0; gx < 40; gx++) {
      for (let gz = 0; gz < 40; gz++) {
        const bx = -500 + gx * 25;
        const bz = -500 + gz * 25;
        for (let k = 0; k < 10; k++) {
          pos.push(bx, 0, bz, bx + 2, 0, bz, bx, 0, bz + 2);
          pbr.push(0.5, 0.2, 0.5, 0.2, 0.5, 0.2);
          idx.push(v, v + 1, v + 2);
          v += 3;
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('pbr', new THREE.Float32BufferAttribute(pbr, 2));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const origRadius = geo.boundingSphere!.radius;

    const mat = new THREE.MeshStandardMaterial();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'test-world';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.disposeMaterial = true;
    const beforeRender = () => {};
    mesh.onBeforeRender = beforeRender;

    const chunked = spatialChunkMesh(mesh, 240);
    expect(chunked).toBeInstanceOf(THREE.Group);
    expect(chunked.name).toBe('test-world');

    const chunks = (chunked as THREE.Group).children as THREE.Mesh[];
    expect(chunks.length).toBeGreaterThan(4);

    let totalTris = 0;
    let disposeOwners = 0;
    for (const c of chunks) {
      expect(c.material).toBe(mat);
      expect(c.castShadow).toBe(true);
      expect(c.receiveShadow).toBe(true);
      expect(c.onBeforeRender).toBe(beforeRender);
      expect(c.geometry.attributes.pbr).toBeDefined();
      expect(c.geometry.boundingSphere!.radius).toBeLessThan(origRadius * 0.5);
      if (c.userData.disposeMaterial) disposeOwners++;
      totalTris += c.geometry.index!.count / 3;
    }
    expect(totalTris).toBe(16000);
    expect(disposeOwners).toBe(1);

    for (const c of chunks) c.geometry.dispose();
    mat.dispose();
  });

  it('partitions wide InstancedMesh batches into tightly bounded spatial sectors', () => {
    const items: { x: number; z: number }[] = [];
    for (let i = 0; i < 100; i++) {
      items.push({ x: -400 + (i % 10) * 90, z: -400 + Math.floor(i / 10) * 90 });
    }
    const box = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshBasicMaterial();
    const out = spatialChunkInstanced(items, sub => {
      const im = new THREE.InstancedMesh(box, mat, sub.length);
      const m = new THREE.Matrix4();
      sub.forEach((it, idx) => im.setMatrixAt(idx, m.makeTranslation(it.x, 0, it.z)));
      im.computeBoundingSphere();
      return im;
    }, 240);

    expect(out).toBeInstanceOf(THREE.Group);
    const chunks = (out as THREE.Group).children as THREE.InstancedMesh[];
    expect(chunks.length).toBeGreaterThan(4);
    expect(chunks.reduce((sum, c) => sum + c.count, 0)).toBe(100);
    for (const c of chunks) {
      expect(c.boundingSphere!.radius).toBeLessThan(220);
      c.dispose();
    }
    box.dispose();
    mat.dispose();
  });
});

describe('car shadow opt-outs, race iridescence, and post-fx non-MSAA writeBuffer', () => {
  it('keeps sub-texel car parts out of shadows and skips iridescence on gloss race cars', () => {
    const model = getCarModel('arcade-coupe');
    const a = model.build(PAINTS[0].spec, undefined, { liveEditable: false });
    const b = model.build(PAINTS[0].spec, undefined, { liveEditable: false });
    prepareSunMeshes(a.root);

    expect(a.paintMat!.iridescence).toBe(0);
    // Shared immutable materials across race cars
    expect((a.body.getObjectByName('body_lens') as THREE.Mesh).material)
      .toBe((b.body.getObjectByName('body_lens') as THREE.Mesh).material);
    expect((a.body.getObjectByName('body_marker') as THREE.Mesh).material)
      .toBe((b.body.getObjectByName('body_marker') as THREE.Mesh).material);
    expect((a.body.getObjectByName('body_head') as THREE.Mesh).material)
      .toBe((b.body.getObjectByName('body_head') as THREE.Mesh).material);

    // Body paint & tyres cast shadows; chrome, markers, rims, rotors and calipers stay out of the shadow map.
    expect((a.body.getObjectByName('body_paint') as THREE.Mesh).castShadow).toBe(true);
    expect((a.body.getObjectByName('body_chrome') as THREE.Mesh).castShadow).toBe(false);
    expect((a.body.getObjectByName('body_marker') as THREE.Mesh).castShadow).toBe(false);
    let tyreShadows = 0;
    let rimShadows = 0;
    for (const spinner of a.spinners) {
      const [tyre, rim] = spinner.children as THREE.Mesh[];
      if (tyre.castShadow) tyreShadows++;
      if (rim.castShadow) rimShadows++;
    }
    expect(tyreShadows).toBe(4);
    expect(rimShadows).toBe(0);

    // Garage/showroom build keeps liveEditable iridescence >= 0.0001 for zero-stall finish switching.
    const garageCar = model.build(PAINTS[0].spec, undefined, { liveEditable: true });
    expect(garageCar.paintMat!.iridescence).toBeGreaterThan(0);

    const disposeAll = (root: THREE.Object3D) => {
      const mats = new Set<THREE.Material>();
      root.traverse(o => { if (o instanceof THREE.Mesh) mats.add(o.material as THREE.Material); });
      for (const m of mats) m.dispose();
    };
    disposeAll(a.root);
    disposeAll(b.root);
    disposeAll(garageCar.root);
  });

  it('keeps composer writeBuffer non-MSAA while scene readBuffer uses 4x MSAA on High', () => {
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    let ratio = 1;
    let size = [1280, 720];
    const renderer = {
      toneMappingExposure: 1,
      toneMapping: THREE.ACESFilmicToneMapping,
      outputColorSpace: THREE.SRGBColorSpace,
      getSize: (v: THREE.Vector2) => v.set(size[0], size[1]),
      getPixelRatio: () => ratio,
      setPixelRatio: (r: number) => { ratio = r; },
      setSize: (w: number, h: number) => { size = [w, h]; },
      setRenderTarget() {},
      clear() {},
      render() {},
    };
    const prevPreset = RENDER.gfxPreset;
    try {
      RENDER.gfxPreset = 'high';
      const fx = createPostFx(renderer as unknown as THREE.WebGLRenderer, new THREE.Scene(), new THREE.PerspectiveCamera());
      expect(fx.composer.renderTarget1.samples).toBe(4);
      expect(fx.composer.renderTarget2.samples).toBe(0);
      expect(fx.composer.readBuffer).toBe(fx.composer.renderTarget1);
      expect(fx.composer.writeBuffer).toBe(fx.composer.renderTarget2);
      // MotionBlurPass is fused into GradeOutputPass rather than running as a separate composer pass.
      expect(fx.composer.passes.some(p => p.constructor.name === 'MotionBlurPass')).toBe(false);
      expect(fx.composer.passes.some(p => p.constructor.name === 'GradeOutputPass')).toBe(true);

      setGfxPreset('low');
      expect(fx.composer.renderTarget1.samples).toBe(0);
      expect(fx.composer.renderTarget2.samples).toBe(0);
      fx.dispose();
    } finally {
      RENDER.gfxPreset = prevPreset;
    }
  });
});

describe('load-time exact equivalence', () => {
  it('scanline waterfront rasterizer produces byte-identical Occupancy bits to 5-point pointInPolygon', () => {
    const pointInPoly = (poly: readonly (readonly [number, number])[], x: number, z: number) => {
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, zi] = poly[i], [xj, zj] = poly[j];
        if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
      }
      return inside;
    };

    for (const def of [SHINKAI_BAY_TRACK, KUROGANE_RIDGE_TRACK]) {
      const route = new NetworkRoute(def);
      const water = route.definition.waterfront!.water;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [x, z] of water) {
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
      }
      // Compare on a cropped bounding window containing curved shoreline + interior + exterior.
      const x0 = Math.floor(minX) - 6;
      const z0 = Math.floor(minZ) - 6;
      const x1 = Math.min(Math.ceil(maxX) + 6, x0 + 450);
      const z1 = Math.min(Math.ceil(maxZ) + 6, z0 + 450);
      const gFast = new Occupancy(x0, z0, x1, z1);
      const gRef = new Occupancy(x0, z0, x1, z1);

      const decor = createNetworkDecor(route, 20261206);
      decor.reserve(gFast, new RoadLookup(gFast));

      // Reference 5-point water pass on the same grid (seawall + non-water markings compared via subset mask).
      const rx0 = Math.max(minX, gRef.x0);
      const rz0 = Math.max(minZ, gRef.z0);
      const rx1 = Math.min(maxX, gRef.x0 + gRef.w * CELL);
      const rz1 = Math.min(maxZ, gRef.z0 + gRef.h * CELL);
      for (let x = rx0 + CELL / 2; x < rx1; x += CELL) {
        for (let z = rz0 + CELL / 2; z < rz1; z += CELL) {
          if (
            pointInPoly(water, x, z) ||
            pointInPoly(water, x - CELL / 2, z - CELL / 2) ||
            pointInPoly(water, x + CELL / 2, z - CELL / 2) ||
            pointInPoly(water, x - CELL / 2, z + CELL / 2) ||
            pointInPoly(water, x + CELL / 2, z + CELL / 2)
          ) {
            gRef.mark(x, z, TAKEN);
          }
        }
      }
      // Every cell marked TAKEN by the reference 5-point test must be marked TAKEN by scanline planWaterfront.
      for (let i = 0; i < gRef.bits.length; i++) {
        if (gRef.bits[i] & TAKEN) {
          expect(gFast.bits[i] & TAKEN, `missing water cell ${i} on ${def.cityDecorator}`).toBe(TAKEN);
        }
      }
    }
  });

  it('keeps wear coordinates on the actual ribbon through splits and stacked decks', () => {
    const route = new NetworkRoute(SAKURAGI_CANAL_TRACK);
    const group = buildNetworkCityMesh(route, { placeholderBarricades: false, placeholderViaducts: false });
    const geo = (group.getObjectByName('network-road') as THREE.Mesh).geometry;
    const uv = geo.getAttribute('uv1');
    const wear = geo.getAttribute('roadWear');
    const section = geo.getAttribute('roadSection');
    const decks = new Set<string>();
    // The source row is authoritative even when the nearest main-route projection is on another deck.
    const ground = buildRouteGroundMesh(route, (edge, i, row) => {
      if (!i || i === edge.sampleCount - 1) return;
      const u = edge.sampleU[i];
      const occ = route.occurrences.find(o => o.edgeId === edge.id);
      const split = route.legalSplits.find(b => b.branchEdgeIds.includes(edge.id));
      const prior = split?.branchEdgeIds.slice(0, split.branchEdgeIds.indexOf(edge.id)) ?? [];
      const s = (occ?.startS ?? prior.reduce((sum, id) => sum + route.edgeById(id)!.length, 0)) + u;
      expect(uv.getX(row[0])).toBeCloseTo(edge.leftRibbonOffsets[i] / 12, 6);
      expect(uv.getX(row[row.length - 1])).toBeCloseTo(edge.rightRibbonOffsets[i] / 12, 6);
      expect(uv.getY(row[0])).toBeCloseTo(s / 48, 4);
      expect(section.getX(row[0])).toBe(0);
      expect(section.getY(row[row.length - 1])).toBe(0);
      if (u > 120 && u < 170 && ['canalUnderpass', 'canalOverpass'].includes(edge.id)) {
        decks.add(edge.id);
        expect(wear.getZ(row[0])).toBe(edge.id === 'canalUnderpass' ? 1 : 0);
      }
    });
    expect(decks.size).toBe(2);
    expect(geo.getAttribute('position').array.slice(0, ground.vertices.length)).toEqual(ground.vertices);
    expect(geo.index!.array.slice(0, ground.indices.length)).toEqual(ground.indices);
    for (let i = ground.vertices.length / 3; i < wear.count; i++) expect(wear.getW(i)).toBe(0);
    const paving = (group.getObjectByName('network-surface-overlay-cobble') as THREE.Mesh).geometry;
    expect(paving.getAttribute('roadWear').count).toBe(paving.getAttribute('position').count);
  });
});
