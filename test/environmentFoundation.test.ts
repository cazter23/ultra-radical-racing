import { describe, expect, it } from 'vitest';
import { TRACKS } from '../src/tracks/registry';
import { BLOCKLIST } from '../src/render/districts';
import { createCityBatches } from '../src/render/cityKit';
import { SHINKAI_ONLY_GANTRY_VARIANTS } from '../src/render/cityProps';
import { Harbour } from '../src/render/harbourArt';
import { createNetworkDecor } from '../src/render/networkDecor';
import { NetworkRoute } from '../src/track/NetworkRoute';
import {
  BRAND_POOLS,
  BrandAllocator,
  totalCuratedBrands,
  type BrandPoolId,
} from '../src/render/districtPasses/brandRoster';
import { SceneryLots } from '../src/render/districtPasses/sceneryLots';
import { isStreetTile, paintStreetTile } from '../src/render/districtPasses/streetFacades';
import {
  emitAuthoredBlock,
  emitBackAlleyFace,
  emitStorefrontBay,
  type BuildingMassingArchetype,
} from '../src/render/districtPasses/storefrontKit';
import { emitRoadsideStrip, isClearOfRouteEnvelope, type RoadsideTheme } from '../src/render/roadsideKit';
import { SAKURAGI_CANAL_TRACK } from '../src/track/sakuragiCanalDef';
import { ARASHI_DAM_TRACK } from '../src/track/arashiDamDef';

function makeMockCanvas2D(): CanvasRenderingContext2D {
  const grad = { addColorStop() {} };
  const returns: Record<string, (...args: unknown[]) => unknown> = {
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    measureText: () => ({ width: 20 }),
  };
  return new Proxy({} as Record<string, unknown>, {
    get: (target, key: string) => (key in target ? target[key] : (returns[key] ?? (() => {}))),
  }) as unknown as CanvasRenderingContext2D;
}

describe('Phase 1 anti-slop environment foundation', () => {
  it('prevents Shinkai/Akiba route sign leaks on every non-Shinkai playable circuit (C2–C8)', () => {
    const nonShinkai = TRACKS.filter(t => t.selectable && t.id !== 'c1-shinkai-bay');
    expect(nonShinkai.length).toBe(7);

    for (const track of nonShinkai) {
      const route = track.build();
      if (!(route instanceof NetworkRoute)) continue;
      const decor = createNetworkDecor(route, 20261206);
      const leaks: string[] = [];
      for (const s of decor.plan?.signs ?? []) {
        if (SHINKAI_ONLY_GANTRY_VARIANTS.has(s.variant)) leaks.push(`${track.id}:sign:${s.junctionId}:${s.variant}`);
      }
      for (const f of decor.plan?.forks ?? []) {
        if (SHINKAI_ONLY_GANTRY_VARIANTS.has(f.leftVariant)) leaks.push(`${track.id}:forkL:${f.junctionId}:${f.leftVariant}`);
        if (SHINKAI_ONLY_GANTRY_VARIANTS.has(f.rightVariant)) leaks.push(`${track.id}:forkR:${f.junctionId}:${f.rightVariant}`);
      }
      expect(leaks).toEqual([]);
    }
  });

  it('curates 140+ grounded district brands across 6 pools with zero blocklist hits and non-repeating spatial allocation', () => {
    expect(totalCuratedBrands()).toBeGreaterThanOrEqual(140);
    const pools: BrandPoolId[] = ['akiba', 'metro', 'oldTown', 'wangan', 'port', 'industrial'];
    for (const poolId of pools) {
      const pool = BRAND_POOLS[poolId];
      expect(pool.length).toBeGreaterThanOrEqual(20);
      const names = new Set(pool.map(b => b.name));
      expect(names.size).toBe(pool.length);
      for (const b of pool) {
        const upper = b.name.toUpperCase();
        for (const bad of BLOCKLIST) {
          expect(upper.includes(bad), `brand "${b.name}" matched blocklist "${bad}"`).toBe(false);
        }
      }
    }

    // Placing 12 storefronts along a 120 m street produces zero adjacent duplicates
    const alloc = new BrandAllocator();
    const picked = [];
    for (let i = 0; i < 12; i++) {
      picked.push(alloc.pick('oldTown', 0, i * 10, 42 + i * 7, 90));
    }
    const uniqueIds = new Set(picked.map(b => b.id));
    expect(uniqueIds.size).toBe(12);
  });

  it('SceneryLots.roadFacingMask exposes 1-2 street faces and never clones front doors onto all 4 sides', () => {
    const route = new NetworkRoute(SAKURAGI_CANAL_TRACK);
    const h = new Harbour();
    const lots = new SceneryLots(route, h);

    // Mid-block east of S0 Tram Avenue (x = +25, z = -100): only the -X face points toward S0!
    const midMask = lots.roadFacingMask(25, -100);
    const midCount = midMask.filter(Boolean).length;
    expect(midCount).toBeGreaterThanOrEqual(1);
    expect(midCount).toBeLessThanOrEqual(2);
    expect(midMask[3]).toBe(true); // -X faces x = 0 road

    // Never all 4 faces
    for (const [x, z] of [[25, -100], [-30, -100], [90, -250], [-140, 120]]) {
      const m = lots.roadFacingMask(x, z);
      expect(m.filter(Boolean).length).toBeLessThanOrEqual(2);
      expect(m.some(Boolean)).toBe(true);
    }
  });

  it('emitAuthoredBlock produces multi-tenant storefronts on road faces, ALLEY tiles on non-front faces, and stays within protrusion bounds', () => {
    const archetypes: BuildingMassingArchetype[] = [
      'pencilTower', 'steppedSetback', 'lCornerBlock', 'chamferCorner', 'cantileverBrutalist',
      'machiyaRow', 'brickWarehouse', 'glassAtrium', 'residentialFlats', 'courtyardLowrise',
    ];
    const alloc = new BrandAllocator();
    const h = new Harbour();

    for (let i = 0; i < archetypes.length; i++) {
      const w = archetypes[i] === 'pencilTower' ? 9 : 22;
      const d = archetypes[i] === 'pencilTower' ? 9 : 16;
      const x = i * 40;
      emitAuthoredBlock(h, {
        x,
        z: 0,
        w,
        d,
        height: archetypes[i] === 'pencilTower' ? 24 : 15,
        seed: 100 + i * 13,
        detailed: true,
        pool: i % 2 === 0 ? 'wangan' : 'oldTown',
        allocator: alloc,
        frontMask: [true, false, false, false],
        archetype: archetypes[i],
      });
    }

    const { geometry, tiles } = h.finish();
    expect(geometry.attributes.position.count).toBeGreaterThan(2000);
    expect(tiles.some(t => t.startsWith('SHOP_'))).toBe(true);
    expect(tiles.some(t => t.startsWith('ALLEY_'))).toBe(true);
    expect(tiles.some(t => t.startsWith('FACADE_'))).toBe(true);

    // Every emitted tile is cleanly recognized & paintable by streetFacades.ts
    const ctx = makeMockCanvas2D();
    for (const tile of tiles) {
      if (!tile) continue;
      expect(isStreetTile(tile)).toBe(true);
      expect(() => paintStreetTile(ctx, tile)).not.toThrow();
    }
    geometry.dispose();
  });

  it('emitStorefrontBay & emitBackAlleyFace respect <= 1.5 m protrusion margin', () => {
    const h = new Harbour();
    for (let i = 0; i < 8; i++) {
      h.at(i * 15, 0, 0);
      const brand = BRAND_POOLS.akiba[i];
      emitStorefrontBay(h, { width: 8, brand, seed: i, detailed: true });
    }
    h.at(0, -20, 0);
    emitBackAlleyFace(h, 16, 18, 2, true, 'concrete');
    const { geometry } = h.finish();
    const pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i);
      if (z > -5) expect(z).toBeLessThanOrEqual(1.5);
    }
    geometry.dispose();
  });

  it('emitRoadsideStrip builds all 5 biome themes without intruding into any 3D road envelope', () => {
    const route = new NetworkRoute(ARASHI_DAM_TRACK);
    const s5 = route.edgeById('s5SpillwayJump')!;
    const themes: RoadsideTheme[] = ['canyon', 'industrial', 'expressway', 'urban', 'oldTown'];

    for (const theme of themes) {
      const h = new Harbour();
      const batches = createCityBatches();
      emitRoadsideStrip(h, batches, {
        route,
        edge: s5,
        fromU: 40,
        toU: 260,
        side: 1,
        theme,
        low: false,
        avalancheGallery: theme === 'canyon',
        acousticWall: theme === 'expressway',
        overheadPipes: theme === 'industrial',
        overheadGantries: theme === 'expressway',
      });
      const { geometry } = h.finish();
      expect(geometry.attributes.position.count, `theme ${theme} emitted empty geometry`).toBeGreaterThan(200);
      // Verify no ground-level vertex intrudes into the drivable ribbon
      const pos = geometry.attributes.position;
      let intruding = 0;
      for (let i = 0; i < pos.count; i += 3) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        if (!isClearOfRouteEnvelope(route, x, y, z, -0.3, 6.2)) intruding++;
      }
      expect(intruding, `theme ${theme} had vertices inside road envelope`).toBe(0);
      geometry.dispose();
    }
  });
});
