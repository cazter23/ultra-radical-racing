// Dev-only showcase scene for Shinkai Bay Tier 1 assets (M1–M8).
// Emits every new emitter in a clean row on a flat lot far from any track, reports exact
// per-asset triangle & draw-call counts, and disposes 100% cleanly via `disposeCityGroup` + `CityKitResources.dispose()`.
import * as THREE from 'three';
import {
  assembleCityGroup,
  createCityBatches,
  createCityKitResources,
  disposeCityGroup,
  type CityBatches,
  type CityKitResources,
} from './cityKit';
import { emitCrosswalk, emitLaneArrow } from './junctionMarkings';
import { emitBlockedStreetBarricade } from './barricades';
import {
  emitRetainingWall,
  emitViaductBoxGirder,
  emitViaductPier,
  emitViaductSoundWall,
  type RetainingWallSample,
  type SoundWallSample,
  type ViaductFrame,
} from './viaduct';
import {
  emitJumpDressing,
  emitNeonTunnel,
  emitWaterfrontBay,
  type RouteFrame,
  type SeawallPoint,
} from './infrastructure';
import {
  emitDoubleCornerChevron,
  emitForkOverheadGantry,
  emitHarbourFloodlight,
  emitJunctionCantileverSign,
  emitParkedCar,
  emitSidewalkCanopy,
  emitUtilityCluster,
  emitVendingKiosk,
} from './streetscape';

export interface ShowcaseAssetStats {
  id: string;
  label: string;
  newDrawCalls: number;
  triangles: number;
  instances: Record<string, number>;
}

export interface ShowcaseShot {
  id: string;
  filename: string;
  pos: [number, number, number];
  target: [number, number, number];
}

function geoTris(g: THREE.BufferGeometry): number {
  if (g.index) return g.index.count / 3;
  const p = g.getAttribute('position');
  return p ? p.count / 3 : 0;
}

function measureBatchesTris(b: CityBatches, res: CityKitResources): number {
  const boxT = geoTris(res.boxGeo); // 12
  let tris = 0;
  tris += b.dark.length * boxT;
  tris += b.glow.length * boxT;
  tris += b.containers.length * boxT;
  tris += b.gantrySigns.length * boxT;
  tris += b.signs.length * boxT;
  tris += b.trusses.length * geoTris(res.trussGeo);
  tris += b.fins.length * geoTris(res.finGeo);
  tris += b.roadDecals.length * 2;
  tris += b.parkedCars.length * geoTris(res.parkedCarGeo);
  for (const m of b.customMeshes) tris += geoTris(m.geometry);
  return Math.round(tris);
}

function makeStraightFrames(
  x0: number,
  y0: number,
  z0: number,
  len: number,
  count: number,
  halfW = 6.5,
  slope = 0,
): RouteFrame[] {
  const out: RouteFrame[] = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0 : i / (count - 1);
    const d = t * len;
    out.push({
      x: x0,
      y: y0 + d * slope,
      z: z0 + d,
      tx: 0,
      tz: 1,
      rx: -1,
      rz: 0,
      leftOuter: halfW + 0.4,
      rightOuter: halfW + 0.4,
    });
  }
  return out;
}

/**
 * Builds the complete Shinkai Bay M1–M8 showcase lot centred around `(originX, 0, originZ)`
 * and returns the render-ready `THREE.Group`, per-asset telemetry, camera shots, and `dispose()`.
 */
export function buildShinkaiShowcase(originX = 1400, originZ = 0) {
  const res = createCityKitResources();
  const batches = createCityBatches();
  const stats: ShowcaseAssetStats[] = [];

  // Flat dark-asphalt showcase pad (stops before M8 so the seawall drops cleanly into the bay water)
  const padGeo = new THREE.PlaneGeometry(345, 120);
  padGeo.rotateX(-Math.PI / 2);
  padGeo.translate(originX + 150, -0.02, originZ + 20);
  const padMat = new THREE.MeshStandardMaterial({ color: 0x5c6472, roughness: 0.72, metalness: 0.12 });
  const padMesh = new THREE.Mesh(padGeo, padMat);
  padMesh.userData.disposeMaterial = true;
  batches.customMeshes.push(padMesh);

  const measure = (id: string, label: string, newDrawCalls: number, fn: (b: CityBatches) => void) => {
    const tmp = createCityBatches();
    fn(tmp);
    const triangles = measureBatchesTris(tmp, res);
    // Dispose temporary custom meshes from measurement
    for (const m of tmp.customMeshes) {
      m.geometry.dispose();
      if (m.userData.disposeMaps && m.material instanceof THREE.MeshStandardMaterial) m.material.normalMap?.dispose();
      if (m.userData.disposeMaterial && m.material instanceof THREE.Material) m.material.dispose();
    }
    stats.push({
      id,
      label,
      newDrawCalls,
      triangles,
      instances: {
        roadDecals: tmp.roadDecals.length,
        dark: tmp.dark.length,
        containers: tmp.containers.length,
        glow: tmp.glow.length,
        signs: tmp.signs.length,
        gantrySigns: tmp.gantrySigns.length,
        trusses: tmp.trusses.length,
        fins: tmp.fins.length,
        parkedCars: tmp.parkedCars.length,
        customMeshes: tmp.customMeshes.length,
      },
    });
    // Now emit into the real showcase batches
    fn(batches);
  };

  // --- M1: Junction Pavement Markings (x = originX + 0) ---
  const xM1 = originX;
  measure('M1', 'Junction Pavement Markings (crosswalk + 4 turn arrows)', 1, b => {
    emitCrosswalk(b, xM1, 0, originZ, 0, 14, 3.2);
    emitLaneArrow(b, xM1 - 4.5, 0, originZ + 6, 0, 'straight');
    emitLaneArrow(b, xM1 - 1.5, 0, originZ + 6, 0, 'left');
    emitLaneArrow(b, xM1 + 1.5, 0, originZ + 6, 0, 'right');
    emitLaneArrow(b, xM1 + 4.5, 0, originZ + 6, 0, 'straightLeft');
  });

  // --- M2: Blocked-Street Barricades (4 styles at x = originX + 36..102) ---
  const xM2 = originX + 40;
  measure('M2', 'Blocked-Street Barricades (4 styles)', 0, b => {
    const styles = ['roadworks', 'bollards', 'truck', 'portGate'] as const;
    styles.forEach((style, idx) => {
      emitBlockedStreetBarricade(b, {
        junctionId: 'J_SHOW',
        armId: `arm_${style}`,
        x: xM2 + idx * 18,
        y: 0,
        z: originZ,
        dirX: 0,
        dirZ: 1,
        yaw: 0,
        width: 13,
        barricadeSetback: 2.5,
        visualLength: 20,
        blockerStyle: style,
      });
    });
  });

  // --- M3: Elevated Viaduct Kit (pier, box girder, retaining wall, sound wall at x = originX + 135) ---
  const xM3 = originX + 135;
  measure('M3', 'Elevated Viaduct Kit (2 piers, 36 m girder, retaining & sound wall)', 3, b => {
    emitViaductPier(b, xM3, 0, originZ + 6, 0, 7.8, { heroAccentHex: 0x00e8ff });
    emitViaductPier(b, xM3, 0, originZ + 28, 0, 7.8);
    const vFrames: ViaductFrame[] = [];
    for (let i = 0; i <= 6; i++) {
      vFrames.push({
        x: xM3,
        y: 9.0,
        z: originZ + i * 6,
        tx: 0,
        tz: 1,
        rx: -1,
        rz: 0,
        leftHalf: 6.5,
        rightHalf: 6.5,
      });
    }
    emitViaductBoxGirder(b, vFrames, 1.2);
    const retSamples: RetainingWallSample[] = [];
    for (let i = 0; i <= 6; i++) {
      retSamples.push({
        x: xM3 + 12,
        y0: 0,
        topY: 0.6 + (i / 6) * 5.0,
        z: originZ + i * 6,
        nx: 1,
        nz: 0,
      });
    }
    emitRetainingWall(b, retSamples);
    const swSamples: SoundWallSample[] = [];
    for (let i = 0; i <= 6; i++) {
      swSamples.push({
        x: xM3 - 6.7,
        y0: 9.0,
        z: originZ + i * 6,
        tx: 0,
        tz: 1,
        nx: -1,
        nz: 0,
      });
    }
    emitViaductSoundWall(b, swSamples);
  });

  // --- M4: Upgraded Architectural Tunnel Portal & Lane-Status Boards (x = originX + 180) ---
  const xM4 = originX + 180;
  measure('M4', 'Architectural Tunnel Portals & LED Lane Boards (40 m span)', 0, b => {
    const tFrames = makeStraightFrames(xM4, 0, originZ, 40, 9, 6.9);
    emitNeonTunnel(b, tFrames, 0x00e8ff, 0xff36c6, { portalStyle: 'architectural', laneCount: 3 });
  });

  // --- M5: Jump Kicker Framing & Landing-Zone Dressing (x = originX + 220) ---
  const xM5 = originX + 220;
  measure('M5', 'Jump Kicker Framing & Landing Pylons', 0, b => {
    const approach = makeStraightFrames(xM5, 0, originZ - 8, 16, 3, 6.9, 0.08);
    const launch = makeStraightFrames(xM5, 1.4, originZ + 12, 1, 1, 6.9)[0];
    const landing = makeStraightFrames(xM5, 0.4, originZ + 22, 24, 3, 6.9, -0.02);
    emitJumpDressing(b, { approachFrames: approach, launchFrame: launch, landingFrames: landing });
  });

  // --- M6: Junction Route-Guidance Signage (x = originX + 258) ---
  const xM6 = originX + 258;
  measure('M6', 'Junction Route-Guidance Signage (4×2 gantry atlas, cantilever, fork, double chevron)', 0, b => {
    emitJunctionCantileverSign(b, xM6 - 7, 0, originZ, 0, 1, 0, 4, 6.4);
    emitForkOverheadGantry(b, xM6, 0, originZ + 14, 0, 1, 0, 8.5, 8.5, 5, 6, 6.2);
    emitJunctionCantileverSign(b, xM6 + 9, 0, originZ + 26, 0, -1, 0, 7, 6.4);
    emitDoubleCornerChevron(b, xM6 + 8, 0, originZ + 6, 0, 1, 0xff36c6);
  });

  // --- M7: Dense Close-to-Road Friction Street Props & Parked Cars (x = originX + 296) ---
  const xM7 = originX + 296;
  measure('M7', 'Close-to-Road Friction Props & Parked Cars', 1, b => {
    emitVendingKiosk(b, xM7 - 8, 0, originZ, 0, 0x00e8ff);
    emitUtilityCluster(b, xM7 - 4, 0, originZ, 0);
    emitSidewalkCanopy(b, xM7 + 3, 0, originZ, 0, 0xff36c6);
    emitHarbourFloodlight(b, xM7 + 10, 0, originZ, 0, true);
    emitParkedCar(b, xM7 - 6, 0, originZ + 8, 0, 0xdce4ef);
    emitParkedCar(b, xM7 - 1, 0, originZ + 8, 0, 0xc83e48);
    emitParkedCar(b, xM7 + 4, 0, originZ + 8, 0, 0x325a8c);
  });

  // --- M8: Shinkai Bay Waterfront Seawall & Open-Water Plane (x = originX + 345) ---
  const xM8 = originX + 345;
  measure('M8', 'Shinkai Bay Water Plane & Stepped Seawall', 2, b => {
    const pts: SeawallPoint[] = [];
    for (let i = 0; i <= 8; i++) {
      pts.push({ x: xM8 - 20 + i * 5, z: originZ + 6, nx: 0, nz: 1 });
    }
    emitWaterfrontBay(b, {
      waterCenterX: xM8,
      waterCenterZ: originZ + 38,
      waterWidth: 70,
      waterDepth: 64,
      waterY: -1.8,
      promenadeY: 0,
      seawallPoints: pts,
    });
  });

  const group = assembleCityGroup(batches, res);
  group.name = 'shinkai-showcase';

  const shots: ShowcaseShot[] = [
    { id: 'M1', filename: 'm1-junction-markings.jpg', pos: [xM1, 13, originZ - 9], target: [xM1, 0, originZ + 3] },
    { id: 'M2', filename: 'm2-barricades.jpg', pos: [xM2 + 27, 9, originZ - 26], target: [xM2 + 27, 1.8, originZ + 2] },
    { id: 'M3', filename: 'm3-viaduct.jpg', pos: [xM3 + 28, 12, originZ - 16], target: [xM3 + 2, 5.5, originZ + 16] },
    { id: 'M4', filename: 'm4-tunnel-portal.jpg', pos: [xM4, 8, originZ - 20], target: [xM4, 5.5, originZ + 6] },
    { id: 'M5', filename: 'm5-jump-dressing.jpg', pos: [xM5 + 16, 10, originZ - 22], target: [xM5, 2.5, originZ + 12] },
    { id: 'M6', filename: 'm6-junction-signage.jpg', pos: [xM6, 9, originZ - 18], target: [xM6, 5.5, originZ + 14] },
    { id: 'M7', filename: 'm7-street-props.jpg', pos: [xM7 + 1, 7, originZ - 16], target: [xM7 + 1, 2.2, originZ + 4] },
    { id: 'M8', filename: 'm8-waterfront-bay.jpg', pos: [xM8 - 22, 8, originZ - 10], target: [xM8 + 4, -0.5, originZ + 18] },
  ];

  return {
    group,
    stats,
    shots,
    dispose() {
      disposeCityGroup(group, res);
      res.dispose();
    },
  };
}
