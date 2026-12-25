import { describe, expect, it } from 'vitest';
import { createCityBatches } from '../src/render/cityKit';
import { emitJumpDressing, type RouteFrame } from '../src/render/infrastructure';
import {
  emitBrakingBoard,
  emitCornerChevron,
  emitSidewalkCanopy,
  emitUtilityCluster,
  emitVendingKiosk,
} from '../src/render/streetscape';
import { emitBlockedStreetBarricade } from '../src/render/barricades';
import type { BlockedBarricadePlacement } from '../src/track/networkCityMesh';
import type { RoadSurfaceTheme } from '../src/track/route';

function sampleFrame(z: number): RouteFrame {
  return { x: 0, y: 0, z, tx: 0, tz: 1, rx: -1, rz: 0, leftOuter: 8, rightOuter: 8 };
}

describe('Track Identity Phase 5: themed jumps, chevrons, barricades & kerbside props (zero cyber leaks)', () => {
  const nonCyberThemes: RoadSurfaceTheme[] = ['touge', 'harbour', 'dam', 'heritage', 'industrial'];

  it('emits zero Neo-Tokyo holo signs for jumps and corner chevrons on non-cyber circuits', () => {
    for (const theme of nonCyberThemes) {
      const batches = createCityBatches();
      emitJumpDressing(batches, {
        approachFrames: [sampleFrame(0), sampleFrame(50), sampleFrame(100)],
        launchFrame: sampleFrame(100),
        landingFrames: [sampleFrame(130), sampleFrame(150)],
        theme,
      });
      emitCornerChevron(batches, 10, 0, 20, 0, 1, 0xff36c6, theme);
      emitBrakingBoard(batches, 10, 0, 0, 0, 150, theme);

      expect(batches.signs.length, `${theme} should not leak cyber holo signs on jumps/chevrons`).toBe(0);
      expect(batches.fins.length, `${theme} should not leak cyber launch fins`).toBe(0);
      expect(batches.containers.length + batches.trusses.length, `${theme} should emit physical themed structures`).toBeGreaterThan(0);
    }

    // Cyber still emits its signature holo chevrons & launch fins
    const cyberBatches = createCityBatches();
    emitJumpDressing(cyberBatches, {
      approachFrames: [sampleFrame(0), sampleFrame(50)],
      launchFrame: sampleFrame(100),
      landingFrames: [sampleFrame(130)],
      theme: 'cyber',
    });
    emitCornerChevron(cyberBatches, 10, 0, 20, 0, 1, 0x00e8ff, 'cyber');
    expect(cyberBatches.signs.length).toBeGreaterThan(0);
    expect(cyberBatches.fins.length).toBeGreaterThan(0);
  });

  it('emits native barricades with zero magenta holo signs on heritage, industrial, touge, and dam circuits', () => {
    const placement: BlockedBarricadePlacement = {
      junctionId: 'J1',
      armId: 'arm-1',
      x: 10,
      y: 0,
      z: 20,
      dirX: 1,
      dirZ: 0,
      yaw: Math.PI / 2,
      width: 12,
      barricadeSetback: 2.5,
      visualLength: 40,
      blockerStyle: 'bollards',
    };

    for (const theme of ['heritage', 'industrial', 'touge', 'dam'] as const) {
      const batches = createCityBatches();
      emitBlockedStreetBarricade(batches, placement, theme);
      expect(batches.signs.length, `${theme} barricade should not leak holo signs`).toBe(0);
      expect(batches.containers.length + batches.dark.length).toBeGreaterThan(0);
    }
  });

  it('themes kerbside friction props (kiosk, canopy, utility) per circuit with +0 draw calls', () => {
    const allThemes: RoadSurfaceTheme[] = ['cyber', 'touge', 'harbour', 'dam', 'metro', 'wangan', 'heritage', 'industrial'];
    for (const theme of allThemes) {
      const batches = createCityBatches();
      emitVendingKiosk(batches, 5, 0, 10, 0, 0x00e8ff, theme);
      emitUtilityCluster(batches, 12, 0, 10, 0, theme);
      emitSidewalkCanopy(batches, 20, 0, 10, 0, 0x00e8ff, theme);
      expect(batches.customMeshes.length).toBe(0);
      expect(batches.containers.length).toBeGreaterThan(0);
    }
  });
});
