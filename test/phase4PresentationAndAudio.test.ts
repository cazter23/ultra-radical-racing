import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import {
  computeEnclosure,
  createLandmarkMixState,
  engineDuckingFactor,
  evaluateLandmarkMix,
  landmarkAttenuation,
  landmarkPan,
  landmarksForCircuit,
  requiredBedKinds,
  sampleLandmarkPosition,
  spaceCrossfadeGain,
} from '../src/audio/landmarkAudioPlan';
import { createArashiMotionRig } from '../src/render/arashiMotion';
import { buildShinkaiDynamicGroup } from '../src/render/districtPasses/shinkaiScenes';
import { minatoWaterClearance } from '../src/render/districtPasses/minatoCommon';
import { createKazanMotionRig } from '../src/render/kazanMotion';
import { createKuroganeMotionRig } from '../src/render/kuroganeMotion';
import { createMinatoMotionRig } from '../src/render/minatoMotion';
import {
  createRacePresentation,
  laterLapFactor,
  sampleRacePresentationInto,
} from '../src/render/racePresentation';
import { createSakuragiMotionRig } from '../src/render/sakuragiMotion';
import { createTatsumiMotionRig } from '../src/render/tatsumiMotion';
import { createYotsubaMotionRig } from '../src/render/yotsubaMotion';
import { ARASHI_DAM_TRACK } from '../src/track/arashiDamDef';
import { KAZAN_STEELWORKS_TRACK } from '../src/track/kazanSteelworksDef';
import { KUROGANE_RIDGE_TRACK } from '../src/track/kuroganeRidgeDef';
import { MINATO_INTERCHANGE_TRACK } from '../src/track/minatoInterchangeDef';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { SAKURAGI_CANAL_TRACK } from '../src/track/sakuragiCanalDef';
import { SHINKAI_BAY_TRACK } from '../src/track/shinkaiBayDef';
import { TATSUMI_WANGAN_TRACK } from '../src/track/tatsumiWanganDef';
import { YOTSUBA_METRO_TRACK } from '../src/track/yotsubaMetroDef';
import { resolvedCityDecorator, type CityDecorator } from '../src/track/route';
import { TRACKS } from '../src/tracks/registry';

const disposables: { dispose(): void }[] = [];
afterEach(() => {
  while (disposables.length) disposables.pop()!.dispose();
});

function collectGroupDisposables(group: THREE.Group) {
  group.traverse(obj => {
    if (obj instanceof THREE.Mesh) {
      disposables.push(obj.geometry);
      const mat = obj.material;
      if (mat instanceof THREE.Material && obj.userData.disposeMaterial) disposables.push(mat);
    }
  });
}

describe('Phase 4 shared race presentation timeline & lap variations', () => {
  it('holds Lap 1 during countdown/Lap 1, ramps cleanly on Lap 2+, and uses lead-car standings', () => {
    const out = createRacePresentation();
    sampleRacePresentationInto(5, null, 2000, 3, out);
    expect(out.lap).toBe(1);
    expect(out.laterLap).toBe(0);
    expect(laterLapFactor(out)).toBe(0);

    // Countdown always holds Lap 1 even if standings exist
    sampleRacePresentationInto(2, {
      phase: 'countdown',
      standings: [{ lap: 2, progress: 2400 } as never],
    }, 2000, 3, out);
    expect(out.lap).toBe(1);
    expect(laterLapFactor(out)).toBe(0);

    // 1-lap race stays at Lap 1 full landmark throughout
    sampleRacePresentationInto(30, {
      phase: 'racing',
      standings: [{ lap: 1, progress: 1200 } as never],
    }, 2000, 1, out);
    expect(out.lap).toBe(1);
    expect(out.finalLap).toBe(false);
    expect(laterLapFactor(out)).toBe(0);

    // Shared timeline reads leader (standings[0]) cleanly on Lap 2 & Lap 3
    sampleRacePresentationInto(68, {
      phase: 'racing',
      standings: [{ lap: 2, progress: 2600 } as never, { lap: 1, progress: 1900 } as never],
    }, 2000, 3, out);
    expect(out.lap).toBe(2);
    expect(out.laterLap).toBe(1);
    expect(out.finalLap).toBe(false);
    expect(laterLapFactor(out)).toBeCloseTo(0.72, 2);

    sampleRacePresentationInto(115, {
      phase: 'racing',
      standings: [{ lap: 3, progress: 4500 } as never],
    }, 2000, 3, out);
    expect(out.lap).toBe(3);
    expect(out.finalLap).toBe(true);
    expect(laterLapFactor(out)).toBe(1);
  });

  it('varies C7 Sakuragi petal gust & festival lantern glow on later laps and resets cleanly to Lap 1', () => {
    const route = new NetworkRoute(SAKURAGI_CANAL_TRACK);
    const lap1 = createRacePresentation(1, 3, 0.5);
    const lap2 = createRacePresentation(2, 3, 0.5);
    for (const low of [false, true]) {
      const group = new THREE.Group();
      const rig = createSakuragiMotionRig(group, route, low);
      const petals = group.children.find(c => c.name === 'Sakuragi Drifting Petals') as THREE.InstancedMesh;
      const lanterns = group.children.find(c => c.name === 'Sakuragi Festival Lantern Glows') as THREE.InstancedMesh;
      expect(petals).toBeDefined();
      expect(lanterns).toBeDefined();

      rig.update(18.5, lap1);
      const p1 = new THREE.Matrix4();
      const c1 = new THREE.Color();
      petals.getMatrixAt(0, p1);
      lanterns.getColorAt(0, c1);

      rig.update(18.5, lap2);
      const p2 = new THREE.Matrix4();
      const c2 = new THREE.Color();
      petals.getMatrixAt(0, p2);
      lanterns.getColorAt(0, c2);
      expect(p2.elements).not.toEqual(p1.elements);
      expect(c2.r).toBeGreaterThan(c1.r);

      rig.update(18.5, lap1);
      const pReset = new THREE.Matrix4();
      petals.getMatrixAt(0, pReset);
      expect(pReset.elements).toEqual(p1.elements);
      collectGroupDisposables(group);
    }
  });

  it('opens C8 Kazan furnace hearth door & intensifies core glow on later laps', () => {
    const route = new NetworkRoute(KAZAN_STEELWORKS_TRACK);
    const lap1 = createRacePresentation(1, 3, 0.5);
    const lap3 = createRacePresentation(3, 3, 0.5);
    for (const low of [false, true]) {
      const group = new THREE.Group();
      const rig = createKazanMotionRig(group, route, low);
      const door = group.children.find(c => c.name === 'Kazan Furnace Hearth Door') as THREE.Mesh;
      const core = group.children.find(c => c.name === 'Kazan Furnace Opening Glow') as THREE.Mesh;
      expect(door).toBeDefined();
      expect(core).toBeDefined();

      rig.update(12.0, lap1);
      const y1 = door.position.y;
      const sy1 = core.scale.y;

      rig.update(12.0, lap3);
      expect(door.position.y).toBeGreaterThan(y1 + 0.7);
      expect(core.scale.y).toBeGreaterThan(sy1);
      // Hearth door stays strictly inside East furnace bay well clear of s0FoundryStraight road
      expect(door.position.x).toBeGreaterThan(13.0);
      collectGroupDisposables(group);
    }
  });

  it('varies C2 Kurogane distant sea mist across laps on High without rising into roads and updates cleanly on Low', () => {
    const route = new NetworkRoute(KUROGANE_RIDGE_TRACK);
    const lap1 = createRacePresentation(1, 3, 0.5);
    const lap2 = createRacePresentation(2, 3, 0.5);
    for (const low of [false, true]) {
      const group = new THREE.Group();
      const rig = createKuroganeMotionRig(group, route, low);
      const mist = group.children.find(c => c.name === 'Kurogane Silver Sea Mist') as THREE.InstancedMesh | undefined;
      expect(Boolean(mist)).toBe(!low);
      rig.update(20, lap1);
      if (mist) {
        const mat = mist.material as THREE.MeshBasicMaterial;
        const op1 = mat.opacity;
        const m1 = new THREE.Matrix4();
        mist.getMatrixAt(0, m1);

        rig.update(20, lap2);
        const m2 = new THREE.Matrix4();
        mist.getMatrixAt(0, m2);
        expect(mat.opacity).toBeGreaterThan(op1);
        expect(m2.elements).not.toEqual(m1.elements);
        // Mist elevation remains strictly below ridge roads (y < 7 m)
        expect(m2.elements[13]).toBeLessThan(7.0);
      } else {
        rig.update(20, lap2);
      }
      collectGroupDisposables(group);
    }
  });

  it('raises C4 Arashi spillway discharge volume & spray plumes on later laps', () => {
    const route = new NetworkRoute(ARASHI_DAM_TRACK);
    const lap1 = createRacePresentation(1, 3, 0.5);
    const lap2 = createRacePresentation(2, 3, 0.5);
    const group = new THREE.Group();
    const rig = createArashiMotionRig(group, route, false);
    const foam = group.children.find(c => c.name === 'Arashi Dam Spillway Foam Ribbons') as THREE.Mesh;
    const plumes = group.children.find(c => c.name === 'Arashi Gorge Spray Plumes') as THREE.InstancedMesh;
    expect(foam).toBeDefined();
    expect(plumes).toBeDefined();

    rig.update(14, lap1);
    const op1 = (foam.material as THREE.MeshBasicMaterial).opacity;
    const p1 = new THREE.Matrix4();
    plumes.getMatrixAt(0, p1);

    rig.update(14, lap2);
    const op2 = (foam.material as THREE.MeshBasicMaterial).opacity;
    const p2 = new THREE.Matrix4();
    plumes.getMatrixAt(0, p2);
    expect(op2).toBeGreaterThan(op1);
    expect(p2.elements).not.toEqual(p1.elements);
    collectGroupDisposables(group);
  });

  it('varies C5 Yotsuba express train cadence & ticker speed on later laps', () => {
    const route = new NetworkRoute(YOTSUBA_METRO_TRACK);
    const lap1 = createRacePresentation(1, 3, 0.5);
    const lap2 = createRacePresentation(2, 3, 0.5);
    const group = new THREE.Group();
    const rig = createYotsubaMotionRig(group, route, false);
    const cat = group.children.find(c => c.name === 'Yotsuba Cathedral Express 1') as THREE.Mesh;
    const sb = group.children.find(c => c.name === 'Yotsuba Commuter SB 1') as THREE.Mesh;
    expect(cat).toBeDefined();
    expect(sb).toBeDefined();

    rig.update(6.5, lap1);
    const pos1 = cat.position.clone();
    rig.update(6.5, lap2);
    expect(cat.visible).toBe(true);
    expect(cat.position.distanceTo(pos1)).toBeGreaterThan(10.0);

    rig.update(16.0, lap1);
    const sb1 = sb.position.clone();
    rig.update(16.0, lap2);
    expect(sb.visible).toBe(true);
    expect(sb.position.distanceTo(sb1)).toBeGreaterThan(5.0);
    collectGroupDisposables(group);
  });

  it('departs C3 Minato feeder ship cleanly through open South Harbour water on later laps', () => {
    const route = new NetworkRoute(MINATO_INTERCHANGE_TRACK);
    const lap1 = createRacePresentation(1, 3, 0.25);
    const lap2 = createRacePresentation(2, 3, 0.55);
    const lap3 = createRacePresentation(3, 3, 0.75);
    for (const low of [false, true]) {
      const group = new THREE.Group();
      const rig = createMinatoMotionRig(group, route, low);
      const ship = group.children.find(c => c.name === 'Minato Departing Ship') as THREE.Mesh;
      expect(ship).toBeDefined();

      rig.update(15, lap1);
      const x1 = ship.position.x;
      expect(minatoWaterClearance(route, ship.position.x, ship.position.z)).toBeLessThan(-10);

      rig.update(15, lap2);
      const x2 = ship.position.x;
      expect(x2).toBeGreaterThan(x1 + 60);
      expect(minatoWaterClearance(route, ship.position.x, ship.position.z)).toBeLessThan(-10);

      rig.update(15, lap3);
      expect(ship.position.x).toBeGreaterThan(x2 + 20);
      expect(minatoWaterClearance(route, ship.position.x, ship.position.z)).toBeLessThan(-10);
      collectGroupDisposables(group);
    }
  });

  it('varies C6 Tatsumi landing aircraft sequence on later laps while preserving safe altitude', () => {
    const route = new NetworkRoute(TATSUMI_WANGAN_TRACK);
    const lap1 = createRacePresentation(1, 3, 0.5);
    const lap2 = createRacePresentation(2, 3, 0.5);
    const group = new THREE.Group();
    const rig = createTatsumiMotionRig(group, route, false);
    const airliner = group.children.find(c => c.name === 'Tatsumi Approach Airliner') as THREE.Group;
    expect(airliner).toBeDefined();

    rig.update(10, lap1);
    const pos1 = airliner.position.clone();
    rig.update(10, lap2);
    expect(airliner.position.distanceTo(pos1)).toBeGreaterThan(50);
    expect(airliner.position.y).toBeGreaterThanOrEqual(5.0);
    collectGroupDisposables(group);
  });

  it('wires C1 Shinkai Akiba ad sequence lapMode across High and Low', () => {
    const clock = { value: 0 };
    const lapMode = { value: 0 };
    for (const low of [false, true]) {
      const group = buildShinkaiDynamicGroup(clock, low, lapMode);
      const screen = group.children.find(c => c.name === 'Shinkai Akiba Corner Display') as THREE.Mesh;
      expect(screen).toBeDefined();
      expect(screen.userData.lapMode).toBe(lapMode);
      if (low) {
        const mat = screen.material as THREE.MeshBasicMaterial;
        const sync = mat.userData.syncLapMode as () => void;
        lapMode.value = 0;
        sync();
        const c0 = mat.color.getHex();
        lapMode.value = 1;
        sync();
        const c1 = mat.color.getHex();
        lapMode.value = 2;
        sync();
        const c2 = mat.color.getHex();
        expect(c1).not.toBe(c0);
        expect(c2).not.toBe(c1);
      }
      collectGroupDisposables(group);
    }
  });
});

describe('Phase 4 localized landmark audio & indoor/outdoor crossfade', () => {
  const ALL_DECORATORS: readonly CityDecorator[] = [
    'shinkai-bay',
    'kurogane-ridge',
    'minato-interchange',
    'arashi-dam',
    'yotsuba-metro',
    'tatsumi-wangan',
    'sakuragi-canal',
    'kazan-steelworks',
  ];

  it('covers every circuit with its spec-mandated quiet localized sources and keeps test tracks empty', () => {
    expect(landmarksForCircuit(undefined)).toEqual([]);
    for (const dec of ALL_DECORATORS) {
      const sources = landmarksForCircuit(dec);
      expect(sources.length).toBeGreaterThanOrEqual(4);
      expect(requiredBedKinds(sources).length).toBeGreaterThanOrEqual(1);
      for (const s of sources) {
        expect(s.gain).toBeLessThanOrEqual(0.16);
        if (s.accentGain !== undefined) expect(s.accentGain).toBeLessThanOrEqual(0.15);
      }
    }

    const hasBed = (d: CityDecorator, bed: string) => landmarksForCircuit(d).some(s => s.bed === bed);
    const hasAccent = (d: CityDecorator, a: string) => landmarksForCircuit(d).some(s => s.accent === a);

    expect(hasBed('shinkai-bay', 'rain') && hasBed('shinkai-bay', 'crowd')).toBe(true);
    expect(hasBed('kurogane-ridge', 'wind') && hasAccent('kurogane-ridge', 'railHorn')).toBe(true);
    expect(hasAccent('minato-interchange', 'shipHorn') && hasAccent('minato-interchange', 'loaderClang')).toBe(true);
    expect(hasBed('arashi-dam', 'water')).toBe(true);
    expect(hasAccent('yotsuba-metro', 'stationChime') && hasBed('yotsuba-metro', 'railBed')).toBe(true);
    expect(hasBed('tatsumi-wangan', 'wind') && hasBed('tatsumi-wangan', 'aircraft')).toBe(true);
    expect(hasAccent('sakuragi-canal', 'tramBell') && hasBed('sakuragi-canal', 'crowd')).toBe(true);
    expect(hasAccent('kazan-steelworks', 'steamHiss') && hasBed('kazan-steelworks', 'machinery')).toBe(true);
  });

  it('resolves a cityDecorator and landmark sources for every selectable track', () => {
    for (const track of TRACKS.filter(t => t.selectable)) {
      const route = track.build();
      expect(route).toBeInstanceOf(NetworkRoute);
      const decorator = resolvedCityDecorator((route as NetworkRoute).definition);
      expect(decorator, `${track.id} missing cityDecorator`).toBeDefined();
      expect(landmarksForCircuit(decorator).length, `${track.id} has no landmark audio`).toBeGreaterThan(0);
    }
  });

  it('follows AGENTS.md right-hand stereo pan convention and smooth attenuation/ducking', () => {
    // Heading = 0 -> forward +Z, right = (-cos 0, sin 0) = (-1, 0) = -X!
    expect(landmarkPan(0, 0, 0, -40, 0)).toBeGreaterThan(0.7);
    expect(landmarkPan(0, 0, 0, 40, 0)).toBeLessThan(-0.7);
    expect(landmarkPan(0, 0, 0, 0, 40)).toBeCloseTo(0, 4);

    expect(landmarkAttenuation(0, 100)).toBe(1);
    expect(landmarkAttenuation(25, 100)).toBeGreaterThan(landmarkAttenuation(60, 100));
    expect(landmarkAttenuation(100, 100)).toBe(0);
    expect(landmarkAttenuation(180, 100)).toBe(0);

    expect(engineDuckingFactor(0)).toBe(1);
    expect(engineDuckingFactor(65)).toBeLessThan(engineDuckingFactor(20));
    expect(engineDuckingFactor(65)).toBeGreaterThan(0.5);
  });

  it('detects indoor/outdoor enclosures and crossfades outdoor rain/wind down while keeping indoor halls clear', () => {
    const shinkai = new NetworkRoute(SHINKAI_BAY_TRACK);
    const kazan = new NetworkRoute(KAZAN_STEELWORKS_TRACK);
    const yotsuba = new NetworkRoute(YOTSUBA_METRO_TRACK);
    const tatsumi = new NetworkRoute(TATSUMI_WANGAN_TRACK);

    const bayTun = shinkai.edgeById('bayTunnel')!;
    const tunMidU = bayTun.definition.tunnels![0].startU + 40;
    expect(computeEnclosure(shinkai, 'shinkai-bay', 0, 0, 80, 'shinkaiBlvd', 40)).toBeLessThan(0.2);
    expect(computeEnclosure(shinkai, 'shinkai-bay', 100, 0, -40, 'bayTunnel', tunMidU)).toBeGreaterThan(0.95);

    expect(computeEnclosure(kazan, 'kazan-steelworks', 0, 0, -162, 's0FoundryStraight', 80)).toBeGreaterThan(0.7);
    expect(computeEnclosure(yotsuba, 'yotsuba-metro', 0, 0, -110, 's0Concourse', 80)).toBeGreaterThan(0.65);

    const tube = tatsumi.edgeById('s3ImmersedTube')!;
    const tubeMid = tube.definition.tunnels![0].startU + 40;
    expect(computeEnclosure(tatsumi, 'tatsumi-wangan', -260, -7, 40, 's3ImmersedTube', tubeMid)).toBeGreaterThan(0.95);

    // Outdoor rain in Shinkai drops sharply inside bayTunnel and lowpass closes
    const outOpen = evaluateLandmarkMix(
      { x: 0, y: 0, z: 60, heading: 0, speed: 20 },
      landmarksForCircuit('shinkai-bay'),
      0,
      10,
      1,
      1.0,
      createLandmarkMixState(),
    );
    const outTunnel = evaluateLandmarkMix(
      { x: 0, y: 0, z: 60, heading: 0, speed: 20 },
      landmarksForCircuit('shinkai-bay'),
      1.0,
      10,
      1,
      1.0,
      createLandmarkMixState(),
    );
    expect(outOpen.beds.rain.gain).toBeGreaterThan(outTunnel.beds.rain.gain * 5);
    expect(outTunnel.outdoorCutoffHz).toBeLessThan(650);
    expect(outTunnel.tunnelAirGain).toBeGreaterThan(0.02);

    // Indoor machinery/chimes strengthen inside Furnace Hall / Concourse
    expect(spaceCrossfadeGain('indoor', 0.8)).toBeGreaterThan(spaceCrossfadeGain('indoor', 0));
    expect(spaceCrossfadeGain('outdoor', 0.8)).toBeLessThan(spaceCrossfadeGain('outdoor', 0));
  });

  it('tracks moving landmark positions cleanly and triggers proximity accents on all accent circuits', () => {
    const posA: [number, number, number] = [0, 0, 0];
    const posB: [number, number, number] = [0, 0, 0];
    const airliner = landmarksForCircuit('tatsumi-wangan').find(s => s.moving === 'tatsumiAirliner')!;
    sampleLandmarkPosition(airliner, 0, 1, posA);
    sampleLandmarkPosition(airliner, 6, 1, posB);
    expect(Math.hypot(posB[0] - posA[0], posB[2] - posA[2])).toBeGreaterThan(100);

    // Yotsuba concourse proximity produces stationChime accent
    const yMix = evaluateLandmarkMix(
      { x: 0, y: 0, z: -118, heading: 0, speed: 25 },
      landmarksForCircuit('yotsuba-metro'),
      0.72,
      10,
      1,
      0.2,
      createLandmarkMixState(),
    );
    expect(yMix.accent?.kind).toBe('stationChime');

    // Arashi spillway rushing water scales gently up on Lap 2
    const a1 = evaluateLandmarkMix(
      { x: 0, y: 12, z: -435, heading: 0, speed: 30 },
      landmarksForCircuit('arashi-dam'),
      0,
      15,
      1,
      0.3,
      createLandmarkMixState(),
    );
    const a2 = evaluateLandmarkMix(
      { x: 0, y: 12, z: -435, heading: 0, speed: 30 },
      landmarksForCircuit('arashi-dam'),
      0,
      15,
      2,
      0.3,
      createLandmarkMixState(),
    );
    expect(a2.beds.water.gain).toBeGreaterThan(a1.beds.water.gain);
  });
});
