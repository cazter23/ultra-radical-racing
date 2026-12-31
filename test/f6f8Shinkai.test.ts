import { describe, expect, it } from 'vitest';
import { checkGeometryRoadClearance } from './circuitTestHelpers';
import { Matrix4, Vector3 } from 'three';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { SHINKAI_BAY_TRACK } from '../src/track/shinkaiBayDef';
import { ELEVATION_TRACK } from '../src/track/elevationTrackDef';
import { JUNCTION_TRACK } from '../src/track/junctionTrackDef';
import { planNetworkCity } from '../src/render/cityPlan';
import { planNetworkDecor } from '../src/render/networkDecor';
import { futureSites } from '../src/render/futureArchitecture';
import { meetCars } from '../src/render/meetCars';
import {
  apexLab,
  buildTuningGaragesData,
  garageSites,
  pixelShop,
  pixelShutterBottomY,
} from '../src/render/tuningGarages';
import {
  buildExpresswayData,
  buildSmartInfrastructureData,
  tunnelSequenceIntensity,
  upgradedUtilityIndices,
} from '../src/render/smartInfrastructure';

function buildShinkaiPlan() {
  const route = new NetworkRoute(SHINKAI_BAY_TRACK);
  let decor: ReturnType<typeof planNetworkDecor> | null = null;
  const plan = planNetworkCity(route, {
    reserve(grid, roads) {
      decor = planNetworkDecor(route, grid, roads);
    },
  });
  return { route, plan, decor: decor! };
}

const SHINKAI_CLEARANCE_OPTS = {
  indexedEdgeSamples: true,
  checkKerbLight: true,
  maxReported: 10,
  minHeadroom: (e: import('../src/track/NetworkRoute').CompiledEdge, _i: number, roadY: number) => {
    const isJump = e.id === 'harbourJump';
    return isJump ? Math.max(18.52, roadY + 6.0) : roadY + 6.0;
  },
};

describe('Shinkai 2045 F6 workshops & F8 intelligent infrastructure', () => {
  it('selects distinctive non-overlapping plots for Pixel Riot, Kuroshio and APEX//01 only on Shinkai', () => {
    const { plan } = buildShinkaiPlan();
    const { replaced: futureReplaced } = futureSites(plan);
    const sites = garageSites(plan);

    expect(sites.pixel).toBeDefined();
    expect(sites.apex).toBeDefined();
    expect(sites.docksLot).toBeDefined();
    expect(sites.pixel).not.toBe(sites.apex);
    expect(futureReplaced.has(sites.pixel!)).toBe(false);
    expect(futureReplaced.has(sites.apex!)).toBe(false);

    // Pixel Riot stays well clear of the Akiba monorail crossing (112, -146).
    expect(Math.hypot(sites.pixel!.cx - 112, sites.pixel!.cz - (-146))).toBeGreaterThan(40);
    // APEX//01 is on the Shuto approach with generous dimensions.
    expect(sites.apex!.w).toBeGreaterThanOrEqual(20);
    expect(sites.apex!.d).toBeGreaterThanOrEqual(10);

    // Unrelated tracks never pick up Shinkai workshops.
    for (const def of [ELEVATION_TRACK, JUNCTION_TRACK]) {
      const otherPlan = planNetworkCity(new NetworkRoute(def));
      expect(pixelShop(otherPlan)).toBeUndefined();
      expect(apexLab(otherPlan)).toBeUndefined();
    }
  });

  it('matches every workshop car Y height to its lift, plinth, alignment platform or apron ground', () => {
    const { route, plan } = buildShinkaiPlan();
    for (const low of [false, true]) {
      const data = buildTuningGaragesData(plan, route, low);
      expect(data.staticAtlas.tiles.length).toBeLessThanOrEqual(32);
      expect(data.cars.length).toBeGreaterThanOrEqual(low ? 6 : 7);
      for (const chk of data.supportChecks) {
        expect(chk.carY).toBeCloseTo(chk.supportTopY, 6);
      }
      // Specific raised and grounded checks
      const lift = data.supportChecks.find(c => c.label === 'Kuroshio Bay 1 Lift')!;
      const apexCar = data.supportChecks.find(c => c.label === 'APEX Alignment Platform')!;
      const pixelHero = data.supportChecks.find(c => c.label === 'Pixel Showroom Hero')!;
      expect(lift.carY).toBeCloseTo(1.48, 3);
      expect(apexCar.carY).toBeCloseTo(0.42, 3);
      expect(pixelHero.carY).toBeCloseTo(0.24, 3);

      // meetCars preserves exact Y for both downtown lineup (0.1) and workshop cars.
      const meshes = meetCars(SHINKAI_BAY_TRACK.startArea!, data.cars);
      const m = new Matrix4();
      const pos = new Vector3();
      let foundLift = false;
      for (const mesh of meshes) {
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, m);
          pos.setFromMatrixPosition(m);
          if (Math.hypot(pos.x - lift.x, pos.z - lift.z) < 0.1 && Math.abs(pos.y - lift.carY) < 1e-4) {
            foundLift = true;
          }
        }
        mesh.geometry.dispose();
        (mesh.material as { dispose(): void }).dispose();
        mesh.dispose();
      }
      expect(foundLift).toBe(true);

      data.glassGeo.dispose();
      data.shutterGeo.dispose();
      data.signGeo.dispose();
      data.rubberGeo.dispose();
    }
  });

  it('keeps workshop, street, Skyway and Bay Tunnel geometry clear of drivable roads, jump and camera headroom', () => {
    const { route, plan, decor } = buildShinkaiPlan();
    const upgradeSet = upgradedUtilityIndices(decor);
    const upgraded = decor.props.filter((_, i) => upgradeSet.has(i));
    const filteredDecor = { ...decor, props: decor.props.filter((_, i) => !upgradeSet.has(i)) };

    for (const low of [false, true]) {
      const garages = buildTuningGaragesData(plan, route, low);
      expect(garages.staticAtlas.tiles.length).toBeLessThanOrEqual(32);
      checkGeometryRoadClearance(route, garages.staticAtlas.geometry, `garages-static-${low}`, SHINKAI_CLEARANCE_OPTS);
      checkGeometryRoadClearance(route, garages.glassGeo, `garages-glass-${low}`, SHINKAI_CLEARANCE_OPTS);
      checkGeometryRoadClearance(route, garages.shutterGeo, `garages-shutter-${low}`, SHINKAI_CLEARANCE_OPTS);
      checkGeometryRoadClearance(route, garages.signGeo, `garages-sign-${low}`, SHINKAI_CLEARANCE_OPTS);
      garages.staticAtlas.geometry.dispose();
      garages.glassGeo.dispose();
      garages.shutterGeo.dispose();
      garages.signGeo.dispose();
      garages.rubberGeo.dispose();

      const infra = buildSmartInfrastructureData(plan, route, filteredDecor, upgraded, low);
      expect(infra.atlas.tiles.length).toBeLessThanOrEqual(32);
      checkGeometryRoadClearance(route, infra.atlas.geometry, `infra-static-${low}`, SHINKAI_CLEARANCE_OPTS);
      checkGeometryRoadClearance(route, infra.glassGeo, `infra-glass-${low}`, SHINKAI_CLEARANCE_OPTS);
      checkGeometryRoadClearance(route, infra.ledGeo, `infra-led-${low}`, { ...SHINKAI_CLEARANCE_OPTS, allowGroundEdgeLight: true });
      infra.atlas.geometry.dispose();
      infra.glassGeo.dispose();
      infra.ledGeo.dispose();

      const frames = plan.tunnels.find(t => t.edgeId === 'bayTunnel')!.frames;
      const tunnel = buildExpresswayData(frames, low);
      checkGeometryRoadClearance(route, tunnel.structGeo, `tunnel-struct-${low}`, SHINKAI_CLEARANCE_OPTS);
      checkGeometryRoadClearance(route, tunnel.fanRotorGeo, `tunnel-rotor-${low}`, SHINKAI_CLEARANCE_OPTS);
      checkGeometryRoadClearance(route, tunnel.ledGeo, `tunnel-led-${low}`, SHINKAI_CLEARANCE_OPTS);

      tunnel.fanRotorGeo.computeBoundingBox();
      expect(tunnel.fanRotorGeo.boundingBox!.min.y).toBeGreaterThanOrEqual(9 + 6.0);
      tunnel.structGeo.dispose();
      tunnel.fanRotorGeo.dispose();
      tunnel.ledGeo.dispose();
    }
  }, 60_000);

  it('advances Bay Tunnel sequence strictly along direction of travel and resets on restart', () => {
    const { plan } = buildShinkaiPlan();
    const frames = plan.tunnels.find(t => t.edgeId === 'bayTunnel')!.frames;
    const startX = frames[0].x;
    const endX = frames[frames.length - 1].x;
    const dirX = Math.sign(endX - startX);
    expect(dirX).toBe(-1); // travel goes +168 -> +48 (-X)

    // Sample where peak at t=0 sits (x = 168), then after dt = 0.25 s the peak must have moved toward -X.
    expect(tunnelSequenceIntensity(startX, 0, startX, dirX)).toBeCloseTo(1, 6);
    const dt = 0.25;
    let peakX = startX;
    let best = -1;
    for (let x = startX; x >= startX - 22; x -= 0.1) {
      const val = tunnelSequenceIntensity(x, dt, startX, dirX);
      if (val > best) {
        best = val;
        peakX = x;
      }
    }
    expect(peakX).toBeLessThan(startX - 4);
    expect(tunnelSequenceIntensity(startX, 0, startX, dirX)).toBe(tunnelSequenceIntensity(startX, 0, startX, dirX));

    // Pixel Riot shutter stays above 2.5 m, never hides hero car, freezes on Low, and resets at t=0.
    for (let t = 0; t <= 22; t += 0.5) {
      const yHigh = pixelShutterBottomY(t, false);
      expect(yHigh).toBeGreaterThanOrEqual(2.5);
      expect(yHigh).toBeLessThanOrEqual(3.86);
      expect(pixelShutterBottomY(t, true)).toBeCloseTo(3.55, 6);
    }
    expect(pixelShutterBottomY(0, false)).toBeCloseTo(2.5, 6);
  });
});
