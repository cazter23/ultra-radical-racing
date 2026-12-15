import * as THREE from 'three';
import { createVariantBoxGeometry } from '../src/render/cityProps';
import { describe, expect, it } from 'vitest';
import { createCityBatches } from '../src/render/cityKit';
import { emitCrosswalk, emitLaneArrow, ROAD_DECAL_LIFT } from '../src/render/junctionMarkings';
import { emitBlockedStreetBarricade } from '../src/render/barricades';
import {
  emitRetainingWall,
  emitViaductBoxGirder,
  emitViaductPier,
  emitViaductSoundWall,
} from '../src/render/viaduct';
import { emitJumpDressing, emitNeonTunnel, emitWaterfrontBay, type RouteFrame } from '../src/render/infrastructure';
import {
  createParkedCarGeometry,
  emitCornerChevron,
  emitDoubleCornerChevron,
  emitForkOverheadGantry,
  emitHarbourFloodlight,
  emitJunctionCantileverSign,
  emitParkedCar,
  emitSidewalkCanopy,
  emitUtilityCluster,
  emitVendingKiosk,
} from '../src/render/streetscape';
import type { BlockedBarricadePlacement } from '../src/track/networkCityMesh';

function straightFrames(count: number, y = 0): RouteFrame[] {
  return Array.from({ length: count }, (_, i) => ({
    x: 0,
    y,
    z: i * 10,
    tx: 0,
    tz: 1,
    rx: -1,
    rz: 0,
    leftOuter: 6.9,
    rightOuter: 6.9,
  }));
}

describe('Shinkai Bay Tier 1 emitters (M1–M8)', () => {
  it('M1: emits crosswalks and all 4 turn-arrow variants at y0 + ROAD_DECAL_LIFT', () => {
    const b = createCityBatches();
    emitCrosswalk(b, 10, 0, 20, 0, 14, 3.2);
    emitLaneArrow(b, 10, 0, 25, 0, 'straight');
    emitLaneArrow(b, 12, 0, 25, 0, 'left');
    emitLaneArrow(b, 14, 0, 25, 0, 'right');
    emitLaneArrow(b, 16, 0, 25, 0, 'straightLeft');
    expect(b.roadDecals.length).toBe(5);
    expect(b.roadDecals.map(d => d.variant)).toEqual([0, 1, 2, 3, 4]);
    for (const d of b.roadDecals) {
      expect(d.y).toBeCloseTo(ROAD_DECAL_LIFT, 6);
    }
  });

  it('M2: emits all 4 blockerStyle barricades with front faces on or behind placement (x, z)', () => {
    const styles: BlockedBarricadePlacement['blockerStyle'][] = ['roadworks', 'bollards', 'truck', 'portGate'];
    for (const blockerStyle of styles) {
      const b = createCityBatches();
      const p: BlockedBarricadePlacement = {
        junctionId: 'J1',
        armId: `arm-${blockerStyle}`,
        x: 50,
        y: 0,
        z: 100,
        dirX: 0,
        dirZ: 1,
        yaw: 0,
        width: 13,
        barricadeSetback: 2.5,
        visualLength: 20,
        blockerStyle,
      };
      emitBlockedStreetBarricade(b, p);
      const total = b.containers.length + b.dark.length + b.glow.length + b.signs.length;
      expect(total).toBeGreaterThan(5);
      // Every emitted box centre must sit behind the front-face plane z >= p.z
      for (const box of [...b.containers, ...b.dark, ...b.glow, ...b.signs]) {
        expect(box.z).toBeGreaterThanOrEqual(p.z - 0.01);
      }
      expect(b.customMeshes.length).toBe(0);
    }
  });

  it('M3: emits viaduct piers, box-girder underside, retaining wall & sound wall with disposeMaterial', () => {
    const b = createCityBatches();
    emitViaductPier(b, 0, 0, 0, 0, 7.8, { heroAccentHex: 0x00e8ff });
    emitViaductBoxGirder(
      b,
      Array.from({ length: 4 }, (_, i) => ({
        x: 0,
        y: 9,
        z: i * 10,
        tx: 0,
        tz: 1,
        rx: -1,
        rz: 0,
        leftHalf: 6.5,
        rightHalf: 6.5,
      })),
    );
    emitRetainingWall(b, [
      { x: 10, y0: 0, topY: 1, z: 0, nx: 1, nz: 0 },
      { x: 10, y0: 0, topY: 5, z: 20, nx: 1, nz: 0 },
    ]);
    emitViaductSoundWall(b, [
      { x: -6.7, y0: 9, z: 0, tx: 0, tz: 1, nx: -1, nz: 0 },
      { x: -6.7, y0: 9, z: 20, tx: 0, tz: 1, nx: -1, nz: 0 },
    ]);
    expect(b.customMeshes.length).toBe(3);
    for (const m of b.customMeshes) {
      expect(m.userData.disposeMaterial).toBe(true);
      m.geometry.dispose();
      (m.material as { dispose(): void }).dispose();
    }
    expect(b.containers.length).toBeGreaterThan(5);
    expect(b.dark.length).toBeGreaterThan(5);
  });

  it('M4 & M5: architectural tunnel portals & jump dressing emit into existing batches with 0 extra draw calls', () => {
    const b = createCityBatches();
    const frames = straightFrames(8, 9);
    emitNeonTunnel(b, frames, 0x00e8ff, 0xff36c6, { portalStyle: 'architectural', laneCount: 3 });
    expect(b.customMeshes.length).toBe(1);
    expect(b.trusses.length).toBeGreaterThanOrEqual(2);
    expect(b.fins.length).toBeGreaterThanOrEqual(4);
    expect(b.glow.length).toBeGreaterThan(10);

    emitJumpDressing(b, {
      approachFrames: frames.slice(0, 3),
      launchFrame: frames[3],
      landingFrames: frames.slice(4, 7),
    });
    expect(b.customMeshes.length).toBe(1); // M5 adds 0 custom meshes
    expect(b.signs.length).toBeGreaterThanOrEqual(8);
    b.customMeshes[0].geometry.dispose();
    (b.customMeshes[0].material as { dispose(): void }).dispose();
  });

  it('corner chevrons show drivers >>> on right turns and <<< on left turns, with an opaque plate hiding the far face', () => {
    for (const emit of [emitCornerChevron, emitDoubleCornerChevron]) {
      for (const turnSign of [1, -1] as const) {
        for (const yaw of [0, 1.1, -2.4]) {
          const b = createCityBatches();
          emit(b, 3, 0, -7, yaw, turnSign, 0x00e8ff);
          const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
          const right = new THREE.Vector3(-Math.cos(yaw), 0, Math.sin(yaw));
          const geo = createVariantBoxGeometry(b.signs.map(s => s.variant));
          const { position, normal, uv } = geo.attributes;
          for (const s of b.signs) {
            const world = new THREE.Matrix4().compose(
              new THREE.Vector3(s.x, s.y, s.z),
              new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.yaw),
              new THREE.Vector3(s.sx, s.sy, s.sz),
            );
            // The atlas arrow points toward +U, so find which way U runs on the face nearest the driver.
            const at = (u: number, nz: number) => {
              for (let i = 0; i < position.count; i++) {
                if (Math.abs(normal.getZ(i) - nz) < 1e-6 && uv.getX(i) === u) return new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(world);
              }
              throw new Error('face vertex not found');
            };
            const faceDepth = (nz: number) => at(0, nz).add(at(1, nz)).multiplyScalar(0.5).dot(fwd);
            const near = faceDepth(-1) < faceDepth(1) ? -1 : 1;
            expect(Math.sign(at(1, near).sub(at(0, near)).dot(right))).toBe(turnSign);

            const plate = b.dark.find(d => d.y === s.y && d.sx > 3)!;
            const axis = new THREE.Vector3(Math.sin(s.yaw), 0, Math.cos(s.yaw));
            const offset = new THREE.Vector3(plate.x - s.x, 0, plate.z - s.z).dot(axis);
            expect(offset - plate.sz / 2).toBeGreaterThan(-s.sz / 2 + 0.05); // clear of the driver's face
            expect(offset - plate.sz / 2).toBeLessThan(s.sz / 2); // in front of the far face...
            expect(offset + plate.sz / 2).toBeGreaterThan(s.sz / 2); // ...and around it
          }
          geo.dispose();
        }
      }
    }
  });

  it('M6, M7 & M8: signage, friction props, parked cars & bay waterfront emit cleanly', () => {
    const b = createCityBatches();
    emitJunctionCantileverSign(b, 0, 0, 0, 0, 1, 0, 4);
    emitForkOverheadGantry(b, 0, 0, 20, 0, 1, 0, 8, 8, 5, 6);
    emitDoubleCornerChevron(b, 10, 0, 10, 0, 1);
    expect(b.gantrySigns.map(g => g.variant)).toEqual([4, 5, 6]);

    emitVendingKiosk(b, 0, 0, 0, 0);
    emitUtilityCluster(b, 4, 0, 0, 0);
    emitSidewalkCanopy(b, 10, 0, 0, 0);
    emitHarbourFloodlight(b, 18, 0, 0, 0, true);
    emitParkedCar(b, 0, 0, 8, 0);
    expect(b.parkedCars.length).toBe(1);

    const carGeo = createParkedCarGeometry();
    const tris = carGeo.getAttribute('position').count / 3;
    expect(tris).toBeLessThanOrEqual(64);
    carGeo.dispose();

    emitWaterfrontBay(b, {
      waterCenterX: 0,
      waterCenterZ: 100,
      seawallPoints: [
        { x: -20, z: 0, nx: 0, nz: 1 },
        { x: 0, z: 0, nx: 0, nz: 1 },
        { x: 20, z: 0, nx: 0, nz: 1 },
      ],
    });
    expect(b.customMeshes.length).toBe(2);
    for (const m of b.customMeshes) {
      expect(m.userData.disposeMaterial).toBe(true);
      m.geometry.dispose();
      (m.material as { dispose(): void }).dispose();
    }
  });
});
