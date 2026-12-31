import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { AUDIO } from '../src/audio/audioConfig';
import { hasVoice } from '../src/audio/roadSounds';
import { computeEnclosure, landmarksForCircuit } from '../src/audio/landmarkAudioPlan';
import { CARS, ROSTER, getCar } from '../src/car/cars';
import { CUSTOM_SLOTS, TUNE_SLOTS } from '../src/car/customization';
import { CAR_MODEL_META, isCarModelId } from '../src/car/models';
import { hasBodyKitSpec } from '../src/car/models/bodyKits';
import { hasDecalPanel, hasPlateCode } from '../src/car/models/crewDecals';
import { restoreRuntimeConfig, snapshotRuntimeConfig } from '../src/game/configGuard';
import { FX } from '../src/game/fx';
import {
  MODE_SIM_PLUGINS,
  createModeStepSystems,
  getModeSimPlugin,
  resolveModeRaceOptions,
  resolveRaceMode,
} from '../src/game/modeRuntime';
import { RACE } from '../src/game/raceConfig';
import { RACE_UNLOCKS } from '../src/meta/access';
import { CAR_CLASSES, MODES, carsFor } from '../src/meta/catalog';
import { CAR_PRICES, STARTER_CARS, STARTER_PARTS, STARTER_TUNES } from '../src/meta/economy';
import { GARAGE_SCHEMA_VERSION, importGarage } from '../src/meta/garage';
import { NET_PROTOCOL_VERSION } from '../src/net/protocol';
import { hasCircuitArtLoader, loadCircuitArtPlugin } from '../src/render/circuitArtRegistry';
import { getCircuitPlanPlugin } from '../src/render/circuitPlanRegistry';
import { createCityKitResources, disposeCityGroup } from '../src/render/cityKit';
import { GANTRY_THEME_PALETTES } from '../src/render/cityProps';
import { groundBiomeSpecFor } from '../src/render/groundContinuityPlan';
import { LOOK_PRESETS, LOOK_PRESET_IDS } from '../src/render/lookPresets';
import { buildNetworkCityGroup, clearNetworkPlanCache } from '../src/render/networkCity';
import { RENDER } from '../src/render/renderConfig';
import { hasLampEmitter } from '../src/render/streetLamps';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { BARRIER_VISUAL_THEMES, CIRCUIT_VISUAL_THEMES } from '../src/track/circuitVisualThemes';
import { MARKING_THEME_SPECS, WET_SURFACE_SPECS } from '../src/track/roadSurfaceThemes';
import { CITY_DECORATORS, defaultBarrierThemeFor, defaultRoadThemeFor } from '../src/track/route';
import { SOUNDWALL_THEME_SPECS } from '../src/track/streetStyle';
import { TRACKS, cityDecoratorFor } from '../src/tracks/registry';
import { hasAtlasConfig } from '../src/ui/atlas';
import { hasBattleCarPlate } from '../src/ui/battlePrint';
import { CAR_ROOF_PATHS, MARQUES, TIPS_BY_TRACK, circuitPrintSvg, layout } from '../src/ui/circuit';
import { CIRCUIT_UI_META, landscape } from '../src/ui/circuitMeta';
import { hasCourseEdition } from '../src/ui/courseArt';
import { MODE_UI_PLUGINS } from '../src/ui/modeUi';
import { stubCanvas } from './canvasStub';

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

  it('populates every car class and resolves all starter and race-unlock IDs cleanly', () => {
    for (const cls of CAR_CLASSES) {
      expect(carsFor(cls.id).length, `class "${cls.id}" has no cars`).toBeGreaterThan(0);
    }

    const allSlotOptionIds = new Set<string>(
      Object.values(CUSTOM_SLOTS).flatMap(slot => slot.options.map(o => o.id)),
    );
    const tuneSlotOptionIds = new Set<string>(
      TUNE_SLOTS.flatMap(k => CUSTOM_SLOTS[k]?.options.map(o => o.id) ?? []),
    );

    for (const carId of STARTER_CARS) {
      expect(Object.hasOwn(CARS, carId), `starter car "${carId}" missing from CARS`).toBe(true);
    }
    for (const partId of STARTER_PARTS) {
      expect(allSlotOptionIds.has(partId), `starter part "${partId}" missing from CUSTOM_SLOTS`).toBe(true);
    }
    for (const tuneId of STARTER_TUNES) {
      expect(tuneSlotOptionIds.has(tuneId), `starter tune "${tuneId}" missing from tune slots`).toBe(true);
    }
    for (const reward of RACE_UNLOCKS as readonly { readonly kind: string; readonly id: string }[]) {
      if (reward.kind === 'car') {
        expect(Object.hasOwn(CARS, reward.id), `race unlock car "${reward.id}" missing from CARS`).toBe(true);
      } else if (reward.kind === 'tune') {
        expect(tuneSlotOptionIds.has(reward.id), `race unlock tune "${reward.id}" missing from tune slots`).toBe(true);
      } else if (reward.kind === 'paint' || reward.kind === 'part') {
        expect(allSlotOptionIds.has(reward.id), `race unlock ${reward.kind} "${reward.id}" missing from CUSTOM_SLOTS`).toBe(true);
      } else {
        expect.unreachable(`unrecognized RACE_UNLOCKS kind "${reward.kind}" for "${reward.id}"`);
      }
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
      expect(
        fs.existsSync(path.resolve('public', track.poster!.image)),
        `${track.id} missing poster asset public/${track.poster!.image}`,
      ).toBe(true);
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
        expect(hasLampEmitter(decorator), `${track.id} missing explicit LAMP_EMITTERS entry`).toBe(true);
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

      // Atlas cuts, pins, arrows, stops & dashed sections against real layout(track)
      expect(uiMeta.atlas.stops, `${track.id} atlas.stops must have 3 stops`).toHaveLength(3);
      const data = layout(track);
      const nPts = data.points.length;
      const cuts = uiMeta.atlas.cuts(data);
      expect(cuts, `${track.id} atlas.cuts must return 4 indices`).toHaveLength(4);
      expect(cuts[0], `${track.id} atlas.cuts[0] must start at 0`).toBe(0);
      expect(cuts[3], `${track.id} atlas.cuts[3] must end at nPts`).toBe(nPts);
      for (let ci = 0; ci < cuts.length; ci++) {
        const idx = cuts[ci];
        expect(Number.isInteger(idx), `${track.id} atlas.cuts[${ci}] not integer`).toBe(true);
        expect(idx, `${track.id} atlas.cuts[${ci}] out of bounds`).toBeGreaterThanOrEqual(0);
        expect(idx, `${track.id} atlas.cuts[${ci}] out of bounds`).toBeLessThanOrEqual(nPts);
        if (ci > 0) {
          expect(idx, `${track.id} atlas.cuts must be non-decreasing`).toBeGreaterThanOrEqual(cuts[ci - 1]);
        }
      }
      const pins = uiMeta.atlas.pins(data, cuts);
      expect(pins, `${track.id} atlas.pins must match stops length`).toHaveLength(uiMeta.atlas.stops.length);
      for (const idx of pins) {
        expect(Number.isInteger(idx), `${track.id} atlas.pins index not integer`).toBe(true);
        expect(idx, `${track.id} atlas.pins index out of bounds`).toBeGreaterThanOrEqual(0);
        expect(idx, `${track.id} atlas.pins index out of bounds`).toBeLessThan(nPts);
      }
      for (const idx of uiMeta.atlas.arrows) {
        expect(Number.isInteger(idx), `${track.id} atlas.arrows index not integer`).toBe(true);
        expect(idx, `${track.id} atlas.arrows index out of bounds`).toBeGreaterThanOrEqual(0);
        expect(idx, `${track.id} atlas.arrows index out of bounds`).toBeLessThan(nPts);
      }
      const dashed = uiMeta.atlas.dashed(data);
      for (const pair of dashed) {
        expect(pair, `${track.id} atlas.dashed entry must have 2 indices`).toHaveLength(2);
        for (const idx of pair) {
          expect(Number.isInteger(idx), `${track.id} atlas.dashed index not integer`).toBe(true);
          expect(idx, `${track.id} atlas.dashed index out of bounds`).toBeGreaterThanOrEqual(0);
          expect(idx, `${track.id} atlas.dashed index out of bounds`).toBeLessThanOrEqual(nPts);
        }
        expect(pair[0], `${track.id} atlas.dashed pair reversed`).toBeLessThanOrEqual(pair[1]);
      }

      // Print SVG and landscape SVG succeed for every look preset
      for (const look of LOOK_PRESET_IDS) {
        expect(circuitPrintSvg(track.id, look), `${track.id} missing printSvg for ${look}`).toBeTruthy();
        expect(landscape(track.id, look), `${track.id} missing landscape for ${look}`).toBeTruthy();
      }

      expect(Object.hasOwn(TIPS_BY_TRACK, track.id), `${track.id} missing TIPS_BY_TRACK`).toBe(true);
      expect(TIPS_BY_TRACK[track.id].length).toBeGreaterThan(0);
    }
  });

  it('dynamically resolves every selectable circuit art plugin chunk and smoke-builds/disposes its city group', async () => {
    const savedGfx = RENDER.gfxPreset;
    try {
      stubCanvas();
      RENDER.gfxPreset = 'low';
      for (const track of selectable) {
        expect(track.cityDecorator, `${track.id} missing TrackDef.cityDecorator`).toBeDefined();
        const plugin = await loadCircuitArtPlugin(track.cityDecorator);
        expect(plugin, `${track.id} art plugin failed to load`).toBeDefined();
        expect(plugin!.id).toBe(track.cityDecorator);

        const route = track.build();
        if (route instanceof NetworkRoute) {
          const resources = createCityKitResources(track.biome ?? 'neoTokyo');
          let group: ReturnType<typeof buildNetworkCityGroup> | null = null;
          try {
            group = buildNetworkCityGroup(route, resources);
            expect(group.children.length, `${track.id} built empty city group`).toBeGreaterThan(0);
          } finally {
            if (group) disposeCityGroup(group, resources);
            resources.dispose();
          }
        }
      }
    } finally {
      clearNetworkPlanCache();
      RENDER.gfxPreset = savedGfx;
      vi.unstubAllGlobals();
    }
  }, 60_000);
});

describe('extensibility contracts — runtime guards, modes, saves & protocol', () => {
  it('registers ModeSimPlugin and ModeUiPlugin for every catalog mode and defaults unspecified mode to race', () => {
    const modeIds = MODES.map(m => m.id).sort();
    expect(Object.keys(MODE_SIM_PLUGINS).sort()).toEqual(modeIds);
    expect(Object.keys(MODE_UI_PLUGINS).sort()).toEqual(modeIds);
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
      RENDER.bloomNitroAdd = 0.99;
      RENDER.carPaintBoost = 0.42;
      FX.enabled = !snap.fxEnabled;
      AUDIO.engineVoice = snap.engineVoice === 'synth' ? 'electric' : 'synth';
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
    expect(RENDER.bloomNitroAdd).toBe(snap.renderFields.bloomNitroAdd);
    expect(RENDER.carPaintBoost).toBe(snap.renderFields.carPaintBoost);
    expect(FX.enabled).toBe(snap.fxEnabled);
    expect(AUDIO.engineVoice).toBe(snap.engineVoice);
  });

  it('configGuard preserves user-persisted settings fields and supports renderOnly restore for showroom', () => {
    const savedSettings = {
      gfxPreset: RENDER.gfxPreset,
      bloomEnabled: RENDER.bloomEnabled,
      vignetteEnabled: RENDER.vignetteEnabled,
      shadowEnabled: RENDER.shadowEnabled,
      muted: AUDIO.muted,
      master: AUDIO.master,
      music: AUDIO.music,
      effects: AUDIO.effects,
    };
    const snap = snapshotRuntimeConfig();
    try {
      // Simulate mid-race Pause -> Settings changes by the user.
      RENDER.gfxPreset = savedSettings.gfxPreset === 'high' ? 'low' : 'high';
      RENDER.bloomEnabled = !savedSettings.bloomEnabled;
      RENDER.vignetteEnabled = !savedSettings.vignetteEnabled;
      RENDER.shadowEnabled = !savedSettings.shadowEnabled;
      AUDIO.muted = !savedSettings.muted;
      AUDIO.master = 0.25;
      AUDIO.music = 0.4;
      AUDIO.effects = 0.5;
      // Mutate race/look-owned fields too.
      RACE.laps = 7;
      RENDER.lookPreset = 'dusk';
      FX.enabled = !snap.fxEnabled;
      AUDIO.engineVoice = snap.engineVoice === 'electric' ? 'synth' : 'electric';

      // Showroom-style renderOnly restore must restore RENDER look fields without clobbering RACE/FX/voice or settings.
      restoreRuntimeConfig(snap, { renderOnly: true });
      expect(RENDER.lookPreset).toBe(snap.lookPreset);
      expect(RACE.laps).toBe(7);
      expect(FX.enabled).toBe(!snap.fxEnabled);
      expect(AUDIO.engineVoice).toBe(snap.engineVoice === 'electric' ? 'synth' : 'electric');

      // Full restore must restore RACE/FX/voice while still preserving all settings-owned fields.
      restoreRuntimeConfig(snap);
      expect(RACE.laps).toBe(snap.race.laps);
      expect(FX.enabled).toBe(snap.fxEnabled);
      expect(AUDIO.engineVoice).toBe(snap.engineVoice);
      expect(RENDER.gfxPreset).toBe(savedSettings.gfxPreset === 'high' ? 'low' : 'high');
      expect(RENDER.bloomEnabled).toBe(!savedSettings.bloomEnabled);
      expect(RENDER.vignetteEnabled).toBe(!savedSettings.vignetteEnabled);
      expect(RENDER.shadowEnabled).toBe(!savedSettings.shadowEnabled);
      expect(AUDIO.muted).toBe(!savedSettings.muted);
      expect(AUDIO.master).toBe(0.25);
      expect(AUDIO.music).toBe(0.4);
      expect(AUDIO.effects).toBe(0.5);
    } finally {
      RENDER.gfxPreset = savedSettings.gfxPreset;
      RENDER.bloomEnabled = savedSettings.bloomEnabled;
      RENDER.vignetteEnabled = savedSettings.vignetteEnabled;
      RENDER.shadowEnabled = savedSettings.shadowEnabled;
      AUDIO.muted = savedSettings.muted;
      AUDIO.master = savedSettings.master;
      AUDIO.music = savedSettings.music;
      AUDIO.effects = savedSettings.effects;
      restoreRuntimeConfig(snap);
    }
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

  it('keeps NET_PROTOCOL_VERSION synchronized across client, Cloudflare relay, and local relay script', () => {
    expect(Number.isInteger(NET_PROTOCOL_VERSION)).toBe(true);
    expect(NET_PROTOCOL_VERSION).toBeGreaterThanOrEqual(1);

    const parseProtocolVersion = (relPath: string): number => {
      const src = fs.readFileSync(path.resolve(relPath), 'utf8');
      const m = src.match(/^(?:export\s+)?const\s+NET_PROTOCOL_VERSION\s*=\s*(\d+)\s*;/m);
      expect(m, `${relPath} missing NET_PROTOCOL_VERSION constant`).not.toBeNull();
      return Number(m![1]);
    };

    expect(parseProtocolVersion('relay/src/index.ts')).toBe(NET_PROTOCOL_VERSION);
    expect(parseProtocolVersion('scripts/mp-relay.mjs')).toBe(NET_PROTOCOL_VERSION);
    // Both relays must default stockFairPlay to true (matching src/net/protocol.ts).
    expect(fs.readFileSync(path.resolve('relay/src/index.ts'), 'utf8')).toMatch(/stockFairPlay:\s*true\b/);
    expect(fs.readFileSync(path.resolve('scripts/mp-relay.mjs'), 'utf8')).toMatch(/stockFairPlay:\s*true\b/);
  });

  it('keeps CircuitVisualTheme, BarrierVisualTheme, and declarative EdgeDef.audioEnclosure tables complete', () => {
    for (const dec of CITY_DECORATORS) {
      const roadTheme = defaultRoadThemeFor(dec);
      const barrierTheme = defaultBarrierThemeFor(dec);
      expect(CIRCUIT_VISUAL_THEMES[roadTheme], `${dec} road theme "${roadTheme}" missing`).toBeDefined();
      expect(BARRIER_VISUAL_THEMES[barrierTheme], `${dec} barrier theme "${barrierTheme}" missing`).toBeDefined();
      expect(GANTRY_THEME_PALETTES[dec], `${dec} missing GANTRY_THEME_PALETTES entry`).toEqual(
        CIRCUIT_VISUAL_THEMES[roadTheme].gantry,
      );
      expect(MARKING_THEME_SPECS[roadTheme]).toBe(CIRCUIT_VISUAL_THEMES[roadTheme].marking);
      expect(WET_SURFACE_SPECS[roadTheme]).toBe(CIRCUIT_VISUAL_THEMES[roadTheme].wet);
      expect(SOUNDWALL_THEME_SPECS[barrierTheme]).toBe(BARRIER_VISUAL_THEMES[barrierTheme].soundwall);
    }

    // Declarative EdgeDef.audioEnclosure must resolve without passing a circuit decorator string.
    const kurogane = TRACKS.find(t => t.id === 'c2-kurogane-ridge')!.build();
    expect(computeEnclosure(kurogane, undefined, 0, 0, 0, 's2CliffGallery', 50)).toBeCloseTo(0.74, 5);
    const sakuragi = TRACKS.find(t => t.id === 'c7-sakuragi-canal')!.build();
    expect(computeEnclosure(sakuragi, undefined, 0, -2.5, 0, 'canalUnderpass', 250)).toBeCloseTo(0.92, 5);
    expect(computeEnclosure(sakuragi, undefined, 0, 0.5, 0, 'canalUnderpass', 250)).toBe(0);
    const arashi = TRACKS.find(t => t.id === 'c4-arashi-dam')!.build();
    expect(computeEnclosure(arashi, undefined, 0, 0, 0, 's1EastClimb', 235)).toBeCloseTo(0.48, 5);
  });
});
