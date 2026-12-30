import { describe, expect, it } from 'vitest';
import { hasVoice } from '../src/audio/roadSounds';
import { landmarksForCircuit } from '../src/audio/landmarkAudioPlan';
import { CARS, ROSTER, getCar } from '../src/car/cars';
import { CAR_MODEL_META, isCarModelId } from '../src/car/models';
import { hasBodyKitSpec } from '../src/car/models/bodyKits';
import { hasDecalPanel, hasPlateCode } from '../src/car/models/crewDecals';
import { restoreRuntimeConfig, snapshotRuntimeConfig } from '../src/game/configGuard';
import {
  MODE_SIM_PLUGINS,
  createModeStepSystems,
  getModeSimPlugin,
  resolveModeRaceOptions,
  resolveRaceMode,
} from '../src/game/modeRuntime';
import { RACE } from '../src/game/raceConfig';
import { CAR_CLASSES, MODES } from '../src/meta/catalog';
import { CAR_PRICES } from '../src/meta/economy';
import { GARAGE_SCHEMA_VERSION, importGarage } from '../src/meta/garage';
import { NET_PROTOCOL_VERSION } from '../src/net/protocol';
import { hasCircuitArtLoader, loadCircuitArtPlugin } from '../src/render/circuitArtRegistry';
import { getCircuitPlanPlugin } from '../src/render/circuitPlanRegistry';
import { GANTRY_THEME_PALETTES } from '../src/render/cityProps';
import { groundBiomeSpecFor } from '../src/render/groundContinuityPlan';
import { LOOK_PRESETS } from '../src/render/lookPresets';
import { RENDER } from '../src/render/renderConfig';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { TRACKS, cityDecoratorFor } from '../src/tracks/registry';
import { hasAtlasConfig } from '../src/ui/atlas';
import { hasBattleCarPlate } from '../src/ui/battlePrint';
import { CAR_ROOF_PATHS, MARQUES, TIPS_BY_TRACK, circuitPrintSvg } from '../src/ui/circuit';
import { CIRCUIT_UI_META } from '../src/ui/circuitMeta';
import { hasCourseEdition } from '../src/ui/courseArt';
import { landscape } from '../src/ui/landscapes';

describe('extensibility contracts — car roster', () => {
  const validClasses = new Set(CAR_CLASSES.map(c => c.id));

  it('every ROSTER car has complete gameplay, economy, audio, model, and UI metadata', () => {
    expect(ROSTER.length).toBeGreaterThanOrEqual(6);

    for (const carId of ROSTER) {
      expect(Object.hasOwn(CARS, carId), `${carId} missing from CARS`).toBe(true);
      const car = getCar(carId);

      // Class & economy (sourced from CarDef)
      expect(validClasses.has(car.class), `${carId} has invalid class "${car.class}"`).toBe(true);
      expect(Object.hasOwn(CAR_PRICES, carId), `${carId} missing explicit CAR_PRICES entry`).toBe(true);
      expect(CAR_PRICES[carId]).toBe(car.price);
      expect(car.price).toBeGreaterThanOrEqual(0);

      // Audio voice (sourced from CarDef)
      expect(hasVoice(carId), `${carId} missing explicit audio voice`).toBe(true);
      expect(car.voice.harmonics.length, `${carId} missing voice harmonics`).toBeGreaterThan(0);

      // Visual model, body kit, and decal registries (compile-time exhaustive CAR_MODEL_META)
      expect(isCarModelId(car.model), `${carId} model "${car.model}" missing from CAR_MODELS`).toBe(true);
      if (isCarModelId(car.model)) {
        expect(CAR_MODEL_META[car.model].plateCode.length).toBeGreaterThan(0);
      }
      expect(hasBodyKitSpec(car.model), `${carId} model "${car.model}" missing bodyKit spec`).toBe(true);
      expect(hasDecalPanel(car.model), `${carId} model "${car.model}" missing decal panel`).toBe(true);
      expect(hasPlateCode(car.model), `${carId} model "${car.model}" missing plate code`).toBe(true);

      // UI metadata (MARQUES sourced from CarDef.marque)
      expect(Object.hasOwn(MARQUES, carId), `${carId} missing MARQUES entry`).toBe(true);
      expect(MARQUES[carId][0]).toBe(car.marque.name);
      expect(MARQUES[carId][1]).toBe(car.marque.crestPath);
      expect(car.marque.name.length).toBeGreaterThan(0);
      expect(car.marque.crestPath.length).toBeGreaterThan(0);
      expect(Object.hasOwn(CAR_ROOF_PATHS, carId), `${carId} missing side-profile roof path`).toBe(true);
      expect(hasBattleCarPlate(carId), `${carId} missing 3/4 battle print plate`).toBe(true);
      expect(car.ui.brand.length, `${carId} missing ui.brand`).toBeGreaterThan(0);
      expect(car.ui.angle.length, `${carId} missing ui.angle`).toBeGreaterThan(0);
      expect(car.ui.badgeStyle.length, `${carId} missing ui.badgeStyle`).toBeGreaterThan(0);
    }
  });
});

describe('extensibility contracts — selectable circuits', () => {
  const selectable = TRACKS.filter(t => t.selectable);

  it('every selectable circuit has TrackDef visual metadata and UI metadata', () => {
    expect(selectable.length).toBeGreaterThanOrEqual(8);

    for (const track of selectable) {
      expect(track.poster, `${track.id} missing poster`).toBeDefined();
      expect(track.poster!.image.length).toBeGreaterThan(0);
      expect(track.poster!.subtitle.length).toBeGreaterThan(0);
      expect(track.biome, `${track.id} missing biome`).toBeDefined();
      expect(track.defaultLook, `${track.id} missing defaultLook`).toBeDefined();
      expect(track.horizonProfile, `${track.id} missing horizonProfile`).toBeDefined();

      // Plan & art plugin registration
      const route = track.build();
      if (route instanceof NetworkRoute) {
        const decorator = cityDecoratorFor(route.definition);
        expect(decorator, `${track.id} missing cityDecorator`).toBeDefined();
        expect(track.cityDecorator, `${track.id} TrackDef.cityDecorator out of sync`).toBe(decorator);
        const planPlugin = getCircuitPlanPlugin(decorator);
        expect(planPlugin, `${track.id} missing CircuitPlanPlugin`).toBeDefined();
        expect(planPlugin!.id).toBe(decorator);
        expect(hasCircuitArtLoader(decorator), `${track.id} missing CircuitArtPlugin loader`).toBe(true);
        expect(groundBiomeSpecFor(decorator), `${track.id} missing GroundBiomeSpec`).not.toBeNull();
        expect(Object.hasOwn(GANTRY_THEME_PALETTES, decorator!), `${track.id} missing GANTRY_THEME_PALETTES entry`).toBe(true);
        expect(landmarksForCircuit(decorator).length, `${track.id} missing landmark audio sources`).toBeGreaterThan(0);
      }

      // Consolidated UI metadata
      expect(Object.hasOwn(CIRCUIT_UI_META, track.id), `${track.id} missing CIRCUIT_UI_META entry`).toBe(true);
      const uiMeta = CIRCUIT_UI_META[track.id];
      expect(uiMeta.wordmark.code.length, `${track.id} missing wordmark code`).toBeGreaterThan(0);
      expect(uiMeta.wordmark.iconPath.length, `${track.id} missing wordmark iconPath`).toBeGreaterThan(0);
      expect(uiMeta.resultHeadlines, `${track.id} missing 3 resultHeadlines`).toHaveLength(3);
      expect(hasCourseEdition(track.id), `${track.id} missing course edition`).toBe(true);
      expect(hasAtlasConfig(track.id), `${track.id} missing atlas config`).toBe(true);
      expect(circuitPrintSvg(track.id, track.defaultLook!), `${track.id} missing printSvg`).toBeTruthy();
      expect(landscape(track.id, track.defaultLook!), `${track.id} missing landscape`).toBeTruthy();
      expect(Object.hasOwn(TIPS_BY_TRACK, track.id), `${track.id} missing TIPS_BY_TRACK`).toBe(true);
      expect(TIPS_BY_TRACK[track.id].length).toBeGreaterThan(0);
    }
  });

  it('dynamically resolves every selectable circuit art plugin chunk with matching id', async () => {
    for (const track of selectable) {
      expect(track.cityDecorator, `${track.id} missing TrackDef.cityDecorator`).toBeDefined();
      const plugin = await loadCircuitArtPlugin(track.cityDecorator);
      expect(plugin, `${track.id} art plugin failed to load`).toBeDefined();
      expect(plugin!.id).toBe(track.cityDecorator);
    }
  });
});

describe('extensibility contracts — runtime guards, modes, saves & protocol', () => {
  it('registers ModeSimPlugin for race and defaults unspecified mode to race', () => {
    expect(MODE_SIM_PLUGINS.race.id).toBe('race');
    expect(resolveRaceMode({ mode: 'race' })).toBe('race');
    expect(resolveRaceMode({})).toBe('race');
    for (const m of MODES) {
      expect(getModeSimPlugin(m.id), `mode ${m.id} missing ModeSimPlugin`).toBeDefined();
      expect(getModeSimPlugin(m.id)?.id).toBe(m.id);
    }
    const opts = { mode: 'race' as const, laps: 4, countdown: false };
    expect(resolveModeRaceOptions(opts)).toBe(opts);
    expect(resolveModeRaceOptions(undefined)).toBeUndefined();
    expect(createModeStepSystems({} as never, {} as never, opts)).toEqual([]);
  });

  it('snapshots and restores RACE and RENDER look/biome fields cleanly via configGuard', () => {
    const snap = snapshotRuntimeConfig();
    try {
      RACE.laps = 99;
      RENDER.lookPreset = 'daylight';
      RENDER.cityBiome = 'harbour';
      Object.assign(RENDER, LOOK_PRESETS.daylight);
      expect(RACE.laps).toBe(99);
      expect(RENDER.lookPreset).toBe('daylight');
      expect(RENDER.cityBiome).toBe('harbour');
    } finally {
      restoreRuntimeConfig(snap);
    }
    expect(RACE.laps).toBe(snap.race.laps);
    expect(RENDER.lookPreset).toBe(snap.lookPreset);
    expect(RENDER.cityBiome).toBe(snap.cityBiome);
    expect(RENDER.fogColor).toBe(snap.lookFields.fogColor);
  });

  it('migrates v1/v2 saves cleanly through the stepped pipeline and rejects malformed imports', () => {
    const v1 = importGarage(JSON.stringify({ cash: 2500, ownedCars: ['shinkai-rs', 'kanjo-r'], ownedParts: ['wing:gt'] }));
    expect(v1).not.toBeNull();
    expect(v1!.version).toBe(GARAGE_SCHEMA_VERSION);
    expect(v1!.cash).toBe(2500);
    expect(v1!.ownedParts).toContain('livery:apex');
    expect(v1!.ownedParts).toContain('wing:gt');

    expect(importGarage(JSON.stringify({ cash: 0 }))).toBeNull();
    expect(importGarage(JSON.stringify({ version: 3, cash: 500, ownedCars: 'not-an-array' }))).toBeNull();
    expect(importGarage(JSON.stringify({ version: 3, cash: 500, builds: 123 }))).toBeNull();
    expect(importGarage(JSON.stringify({ version: 99, cash: 500 }))).toBeNull();
    expect(importGarage(JSON.stringify({ version: 3, cash: -10 }))).toBeNull();
    expect(importGarage(JSON.stringify({ version: 3 }))).toBeNull();
    expect(importGarage('not-json')).toBeNull();
  });

  it('exports a positive integer multiplayer protocol version', () => {
    expect(Number.isInteger(NET_PROTOCOL_VERSION)).toBe(true);
    expect(NET_PROTOCOL_VERSION).toBeGreaterThanOrEqual(1);
  });
});
