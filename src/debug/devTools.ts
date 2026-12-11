import type { CarStats } from '../car/carStats';
import GUI from 'lil-gui';
import type { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import * as THREE from 'three';
import { AI } from '../ai/aiConfig';
import { AUDIO, ENGINE_VOICES } from '../audio/audioConfig';
import { AUDIO_STATUS } from '../audio/audioStatus';
import { ENGINE_SAMPLE_STATE } from '../audio/engineSamples';
import { CAMERA } from '../camera/cameraConfig';
import { CAR } from '../car/carConfig';
import { DRIVETRAIN } from '../car/drivetrainConfig';
import { NITRO } from '../car/nitroConfig';
import { FX } from '../game/fx';
import { RACE } from '../game/raceConfig';
import { INPUT } from '../input/inputConfig';
import { TRAFFIC } from '../traffic/trafficConfig';
import { RENDER, SPEED_LINES } from '../render/renderConfig';
import { BIOME_THEME_IDS, LOOK_PRESET_IDS, type BiomeThemeId, type LookPresetId } from '../render/lookPresets';
import { buildShinkaiShowcase } from '../render/shinkaiShowcase';
import { rebuildCity, refreshCityMaterials } from '../render/city';
import { applyLookPreset, refreshEnvironment } from '../render/environment';
import { refreshPostFx, setGfxPreset } from '../render/postfx';
import { GFX_PRESETS, type GfxPreset } from '../render/gpuClass';
import { refreshTrackMaterials } from '../track/trackMesh';
import { refreshCarMaterials } from '../car/carMesh';
import type { Car } from '../car/Car';
import type { Keyboard } from '../input/Keyboard';
import type { RouteOverlayControl } from './routeOverlay';

export function createDevTools(
  kb: Keyboard,
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  bloom: UnrealBloomPass,
  stats: CarStats,
  routeOverlay?: RouteOverlayControl,
) {
  const hud = document.getElementById('hud')!;
  hud.innerHTML = `<div id="hud-text"></div><div class="bar"><div class="fill" id="hud-fill"></div></div>`;
  const text = document.getElementById('hud-text')!;
  const fill = document.getElementById('hud-fill')!;
  let hudOn = true;
  kb.onPress('KeyH', () => {
    hudOn = !hudOn;
    hud.style.display = hudOn ? '' : 'none';
  });

  const gui = new GUI({ title: 'Tuning (` to hide)' });
  const car = gui.addFolder('Car');
  car.add(stats, 'maxSpeed', 30, 120);
  car.add(stats, 'accel', 10, 80);
  car.add(stats, 'brake', 20, 120);
  car.add(CAR, 'gravity', 1, 40);
  car.add(CAR, 'crestStick', 0, 30);
  car.add(CAR, 'gradeFactor', 0, 2);
  car.add(CAR, 'airYawRate', 0, 3);
  car.add(CAR, 'coyoteTime', 0, 0.15);
  car.add(CAR, 'landingMinAir', 0, 0.5);
  car.add(stats, 'steerRateLow', 0.5, 4);
  car.add(stats, 'steerRateHigh', 0.3, 3);
  car.add(stats, 'steerResponse', 1, 40);
  car.add(stats, 'steerReturn', 1, 60);
  car.add(stats, 'yawResponse', 2, 60);
  car.add(stats, 'grip', 1, 40);
  car.add(stats, 'handbrakeGrip', 0.2, 5);
  car.add(stats, 'driftHoldGrip', 0.5, 15);
  car.add(stats, 'driftSteerBoost', 1, 2.5);
  car.add(stats, 'driftDrag', 0, 0.5);
  car.add(stats, 'maxSlip', 0.2, 1.2);
  car.add(stats, 'slideScrub', 0, 1);
  car.add(stats, 'wallScrub', 0, 1);
  car.add(stats, 'bodyRoll', 0, 0.006);
  car.add(stats, 'bodyRollMax', 0, 0.15);
  car.add(CAR, 'airPitchFollow', 0, 1);
  const nitro = gui.addFolder('Nitro');
  nitro.add(NITRO, 'refillWhileBoosting');
  nitro.add(stats, 'drainRate', 0.05, 1);
  nitro.add(NITRO, 'driftFill', 0, 1);
  nitro.add(NITRO, 'wallNearMissFill', 0, 1);
  nitro.add(NITRO, 'carNearMissFill', 0, 1.5);
  nitro.add(NITRO, 'carNearMissMaxDy', 0, 5);
  nitro.add(stats, 'speedMult', 1, 2);
  nitro.add(stats, 'extraAccel', 0, 60);
  nitro.add(stats, 'startingNitro', 0, 1);
  const ai = gui.addFolder('AI');
  ai.add(AI, 'lateralGrip', 15, 80);
  ai.add(AI, 'steerGain', 0.5, 6);
  ai.add(AI, 'wallMargin', 1.5, 5);
  ai.add(AI, 'tightCornerGain', 100, 500);
  ai.add(AI, 'tightCornerMarginMax', 1, 6);
  ai.add(AI, 'tightCornerChordComp', 0, 1);
  ai.add(AI, 'topSpeedBase', 0.8, 1);
  ai.add(AI, 'topSpeedSpread', 0, 2.5);
  ai.add(AI, 'speedJitter', 0, 0.1);
  ai.add(AI, 'cornerSkillSpread', 0, 3);
  ai.add(AI, 'brakePointSpread', 0, 4);
  ai.add(AI, 'traitJitter', 0, 0.2);
  ai.add(AI, 'passLookAhead', 15, 80);
  ai.add(AI, 'passRoomAhead', 30, 100);
  ai.add(AI, 'passClearance', 2.6, 6);
  ai.add(AI, 'sideClearance', 2.4, 5.5);
  ai.add(AI, 'sideHysteresis', 0.1, 2);
  ai.add(AI, 'passHysteresis', 0.5, 5);
  ai.add(AI, 'passHoldTime', 0.2, 3);
  ai.add(AI, 'passReopenDelay', 0, 2);
  ai.add(AI, 'passCrossGap', 0, 40);
  ai.add(AI, 'laneChangeRate', 1, 8);
  ai.add(AI, 'followGap', 3.5, 12);
  ai.add(AI, 'mistakeRate', 0, 10);
  ai.add(AI, 'mistakeStrength', 0, 2);
  ai.add(AI, 'nitroMinTank', 0.05, 0.8);
  ai.add(AI, 'nitroMinSpeed', 20, 65);
  ai.add(AI, 'nitroStraightAhead', 60, 300);
  ai.add(AI, 'nitroMaxCurvature', 0.001, 0.01);
  ai.add(AI, 'nitroClearAhead', 10, 60);
  ai.add(AI, 'nitroBurstMax', 0.3, 3);
  ai.add(AI, 'nitroCooldown', 0.5, 10);
  const cam = gui.addFolder('Camera');
  cam.add(CAMERA, 'distance', 3, 15);
  cam.add(CAMERA, 'height', 1, 8);
  cam.add(CAMERA, 'baseFov', 45, 100);
  cam.add(CAMERA, 'speedFov', 0, 30);
  cam.add(CAMERA, 'nitroFov', 0, 30);
  cam.add(CAMERA, 'velocityBlend', 0, 1);
  cam.add(CAMERA, 'posSharpness', 1, 30);
  cam.add(CAMERA, 'lookSharpness', 1, 40);
  cam.add(CAMERA, 'heightSharpness', 1, 20);
  cam.add(CAMERA, 'slopeLook', 0, 1.5);
  cam.add(CAMERA, 'groundClearance', 0.4, 3);
  const sf = gui.addFolder('Speed feel: camera');
  sf.add(CAMERA, 'shakeStartKmh', 50, 300);
  sf.add(CAMERA, 'shakeFullKmh', 100, 400);
  sf.add(CAMERA, 'shakeAmount', 0, 0.2);
  sf.add(CAMERA, 'shakeBoost', 0, 0.2);
  sf.add(CAMERA, 'shakeFreq', 2, 40);
  sf.add(CAMERA, 'shakeRoll', 0, 0.2);
  sf.add(CAMERA, 'lagDistance', 0, 3);
  sf.add(CAMERA, 'lagRefAccel', 5, 60);
  sf.add(CAMERA, 'lagSharpness', 0.5, 15);
  sf.add(CAMERA, 'gearKickFov', 0, 6);
  sf.add(CAMERA, 'gearKickShake', 0, 0.2);
  sf.add(CAMERA, 'gearKickBack', 0, 1.5);
  sf.add(CAMERA, 'nitroKickFov', 0, 20);
  sf.add(CAMERA, 'nitroKickShake', 0, 0.5);
  sf.add(CAMERA, 'nitroKickBack', 0, 3);
  sf.add(CAMERA, 'kickDecay', 1, 20);
  const sl = gui.addFolder('Speed feel: speed lines');
  sl.add(SPEED_LINES, 'startKmh', 80, 300);
  sl.add(SPEED_LINES, 'fullKmh', 150, 400);
  sl.add(SPEED_LINES, 'density', 0, 1);
  sl.add(SPEED_LINES, 'sideMin', 0, 8);
  sl.add(SPEED_LINES, 'sideMax', 4, 20);
  sl.add(SPEED_LINES, 'heightMin', 0, 2);
  sl.add(SPEED_LINES, 'heightMax', 1, 8);
  sl.add(SPEED_LINES, 'aheadMax', 30, 200);
  sl.add(SPEED_LINES, 'trailTime', 0.02, 0.3);
  sl.add(SPEED_LINES, 'width', 0.005, 0.08);
  sl.add(SPEED_LINES, 'brightness', 0.05, 1.5);
  sl.add(SPEED_LINES, 'nitroBoost', 0, 1.5);
  const au = gui.addFolder('Audio');
  au.add(AUDIO, 'master', 0, 1.5);
  au.add(AUDIO, 'engine', 0, 1.5);
  au.add(AUDIO, 'wind', 0, 1.5);
  au.add(AUDIO, 'screech', 0, 1.5);
  au.add(AUDIO, 'whoosh', 0, 1.5);
  au.add(AUDIO, 'crunch', 0, 1.5);
  au.add(AUDIO, 'nitro', 0, 1.5);
  au.add(AUDIO, 'engineVoice', ENGINE_VOICES).name('engine voice (E)').listen();
  au.add(AUDIO, 'evLevel', 0, 2).name('ev level');
  au.add(AUDIO, 'evWhineHzPerMps', 8, 60).name('ev whine Hz per m/s');
  au.add(AUDIO, 'evRegenLoad', 0, 1).name('ev whine when lifted');
  au.add(AUDIO, 'evSecondGain', 0, 1).name('ev whine octave');
  au.add(AUDIO, 'evGearGain', 0, 1.5).name('ev gear whine');
  au.add(AUDIO, 'evGearRipple', 0, 1).name('ev gear ripple');
  au.add(AUDIO, 'evInverterGain', 0, 0.6).name('ev inverter whistle');
  au.add(AUDIO, 'evBodyGain', 0, 1.5).name('ev sport sound');
  au.add(AUDIO, 'evRoadGain', 0, 1.5).name('ev tyre roar');
  au.add(AUDIO, 'evAvasGain', 0, 1).name('ev low-speed hum');
  au.add(AUDIO, 'sampleLevel', 0, 2);
  au.add(AUDIO, 'sampleCrossfade', 0, 1);
  au.add(AUDIO, 'sampleMaxPitchUp', 0, 1.5);
  au.add(AUDIO, 'sampleMaxPitchDown', 0, 0.8);
  au.add(AUDIO, 'sampleOffLoadGain', 0, 1.5);
  au.add(AUDIO, 'engineCylinders', 2, 12, 1).name('synth cylinders');
  au.add(AUDIO, 'synthFilterHz', 300, 6000).name('synth filter Hz');
  au.add(AUDIO, 'engineDrive', 0.5, 8).name('synth drive');
  au.add(AUDIO, 'rpmResponse', 4, 60);
  au.add(AUDIO, 'shiftDipDepth', 0, 1);
  au.add(AUDIO, 'shiftDipTime', 0.02, 0.5);
  au.add(AUDIO, 'downshiftBlipRpm', 0, 2500);
  au.add(AUDIO, 'windGain', 0, 1.5).name('wind rush');
  au.add(AUDIO, 'windFilterMax', 600, 6000).name('wind brightness Hz');
  au.add(AUDIO, 'windBuffetGain', 0, 1.5).name('wind buffet');
  au.add(AUDIO, 'windWhistleGain', 0, 0.6).name('wind whistle');
  au.add(AUDIO, 'windGust', 0, 2).name('wind gusts');
  au.add(AUDIO, 'screechGain', 0, 1.5);
  const gearsF = gui.addFolder('Gears (sound and camera only)');
  gearsF.add(DRIVETRAIN, 'shiftUpRpm', 4000, 8000);
  gearsF.add(DRIVETRAIN, 'shiftUpLiftRpm', 2500, 7000);
  gearsF.add(DRIVETRAIN, 'shiftDownRpm', 1500, 5500);
  gearsF.add(DRIVETRAIN, 'shiftDownLiftRpm', 1200, 4500);
  gearsF.add(DRIVETRAIN, 'minShiftTime', 0.05, 0.8);
  gearsF.add(DRIVETRAIN, 'launchRpm', 1500, 8000);
  const raceF = gui.addFolder('Race');
  raceF.add(RACE, 'laps', 1, 10, 1);
  raceF.add(RACE, 'gapMarkerSpacing', 1, 100, 1);
  raceF.add(RACE, 'wrongWaySeconds', 0.1, 5, 0.1);
  raceF.add(RACE, 'wrongWayMinSpeed', 1, 20, 0.5);
  raceF.add(RACE, 'wrongWayClearSeconds', 0.1, 2, 0.1);
  raceF.add(RACE, 'countdownSeconds', 0, 10, 1);
  raceF.add(RACE, 'finishGraceSeconds', 0, 30, 1);
  raceF.add(RACE, 'cooldownSpeedMul', 0.2, 1, 0.05);
  const trafficF = gui.addFolder('Traffic');
  trafficF.add(AI, 'oncomingReturnTime', 0.8, 3, 0.1).name('AI oncoming return s');
  trafficF.add(TRAFFIC, 'laneMetresPerCar', 20, 200, 1).name('m per car (density)');
  trafficF.add(TRAFFIC, 'maxActive', 0, 40, 1).name('cap (on restart)');
  trafficF.add(TRAFFIC, 'cruiseSpeedMin', 5, 35, 0.5).name('cruise min m/s');
  trafficF.add(TRAFFIC, 'cruiseSpeedMax', 10, 45, 0.5).name('cruise max m/s');
  trafficF.add(TRAFFIC, 'idmAccel', 0.5, 6, 0.1).name('IDM accel a');
  trafficF.add(TRAFFIC, 'idmComfortDecel', 1, 10, 0.1).name('IDM decel b');
  trafficF.add(TRAFFIC, 'wreckImpulseThreshold', 0.5, 10, 0.1).name('wreck threshold m/s');
  trafficF.add(TRAFFIC, 'wreckLinearDrag', 0, 5, 0.1).name('wreck drag 1/s');
  trafficF.add(TRAFFIC, 'wreckAngularDamping', 0, 10, 0.1).name('wreck ang damp 1/s');
  trafficF.add(TRAFFIC, 'wreckSleepLinearSpeed', 0.05, 1.5, 0.05).name('sleep lin m/s');
  trafficF.add(TRAFFIC, 'wreckSleepAngularSpeed', 0.02, 1.0, 0.02).name('sleep ang rad/s');
  trafficF.add(TRAFFIC, 'wreckSleepDelay', 0.1, 2.0, 0.05).name('sleep delay s');
  trafficF.add(TRAFFIC, 'racerYawInertia', 0.2, 5, 0.05).name('racer yaw inertia');
  trafficF.add(TRAFFIC, 'racerYawKickMax', 0.5, 8, 0.1).name('racer yaw kick max');
  const inputF = gui.addFolder('Input / Gamepad');
  inputF.add(INPUT, 'stickDeadzone', 0, 0.4, 0.01);
  inputF.add(INPUT, 'steerCurve', 1, 3, 0.05);
  inputF.add(INPUT, 'triggerDeadzone', 0, 0.3, 0.01);
  inputF.add(INPUT, 'rumbleEnabled');
  inputF.add(INPUT, 'rumbleStrength', 0, 1.5, 0.05);
  inputF.add(INPUT, 'rumbleWallHit', 0, 1, 0.05);
  inputF.add(INPUT, 'rumbleCarHit', 0, 1, 0.05);
  inputF.add(INPUT, 'rumbleLanding', 0, 1, 0.05);
  inputF.add(INPUT, 'rumbleNearMiss', 0, 1, 0.05);
  inputF.add(INPUT, 'rumbleNitroStart', 0, 1, 0.05);
  inputF.add(INPUT, 'rumbleNitroBoost', 0, 1, 0.05);
  inputF.add(INPUT, 'rumbleDrift', 0, 1, 0.05);
  inputF.add(INPUT, 'rumbleGearShift', 0, 1, 0.05);
  const fx = gui.addFolder('Render');
  fx.add(RENDER, 'gfxPreset', GFX_PRESETS).name('graphics preset').onChange((v: GfxPreset) => setGfxPreset(v));
  fx.add(RENDER, 'bloomStrength', 0, 2).onChange((v: number) => (bloom.strength = v));
  fx.add(RENDER, 'bloomRadius', 0, 1.5).onChange((v: number) => (bloom.radius = v));
  fx.add(RENDER, 'bloomThreshold', 0, 2).onChange((v: number) => (bloom.threshold = v));
  fx.add(RENDER, 'bloomNitroAdd', 0, 1.5);
  fx.add(RENDER, 'exposure', 0.3, 2).onChange((v: number) => (renderer.toneMappingExposure = v));
  fx.add(RENDER, 'saturation', 0.5, 1.8).onChange(refreshPostFx);
  fx.add(RENDER, 'contrast', 0.7, 1.5).onChange(refreshPostFx);
  fx.add(RENDER, 'shadowCool', 0, 0.5).onChange(refreshPostFx);
  fx.add(RENDER, 'highlightWarm', 0, 0.5).onChange(refreshPostFx);
  const skyF = gui.addFolder('Daylight: sky & sun');
  skyF.add(RENDER, 'lookPreset', LOOK_PRESET_IDS).name('time of day').onChange((v: LookPresetId) => {
    applyLookPreset(v, renderer, bloom);
    gui.controllersRecursive().forEach(c => c.updateDisplay());
  });
  skyF.addColor(RENDER, 'skyTop').onChange(refreshEnvironment);
  skyF.addColor(RENDER, 'skyMid').onChange(refreshEnvironment);
  skyF.addColor(RENDER, 'skyHorizon').onChange(refreshEnvironment);
  skyF.add(RENDER, 'cloudAmount', 0, 1).onChange(refreshEnvironment);
  skyF.addColor(RENDER, 'fogColor').onChange(refreshEnvironment);
  skyF.add(RENDER, 'fogDensity', 0, 0.008).onChange(() => {
    refreshEnvironment();
    if (scene.fog instanceof THREE.FogExp2) scene.fog.density = RENDER.fogDensity;
  });
  skyF.add(RENDER, 'sunAzimuth', 0, 360, 1).onChange(refreshEnvironment);
  skyF.add(RENDER, 'sunElevation', 5, 85, 1).onChange(refreshEnvironment);
  skyF.addColor(RENDER, 'sunColor').onChange(refreshEnvironment);
  skyF.add(RENDER, 'sunIntensity', 0, 5).onChange(refreshEnvironment);
  skyF.add(RENDER, 'sunGlow', 0, 1.5).onChange(refreshEnvironment);
  skyF.addColor(RENDER, 'hemiSkyColor').onChange(refreshEnvironment);
  skyF.addColor(RENDER, 'hemiGroundColor').onChange(refreshEnvironment);
  skyF.add(RENDER, 'hemiIntensity', 0, 3).onChange(refreshEnvironment);
  skyF.add(RENDER, 'envIntensity', 0, 2).onChange(refreshEnvironment);
  const cityF = gui.addFolder('City (look only, rebuilds on release)');
  cityF.add(RENDER, 'cityBiome', BIOME_THEME_IDS).name('biome theme').onChange((_v: BiomeThemeId) => {
    refreshCityMaterials();
    rebuildCity();
  });
  cityF.add(RENDER, 'cityDistricts').name('district zoning').onChange(rebuildCity);
  cityF.add(RENDER, 'landmarks').name('hero landmarks').onChange(rebuildCity);
  cityF.add(RENDER, 'streetscape').name('trees & streetscape').onChange(rebuildCity);
  cityF.add(RENDER, 'skytubes').onChange(rebuildCity);
  cityF.add(RENDER, 'monorail').name('monorail viaduct').onChange(rebuildCity);
  cityF.add(RENDER, 'tunnels').name('neon tunnel').onChange(rebuildCity);
  cityF.add(RENDER, 'cityDensity', 0, 1, 0.05).onFinishChange(rebuildCity);
  cityF.add(RENDER, 'cityLayers', 1, 3, 1).onFinishChange(rebuildCity);
  cityF.add(RENDER, 'citySetback', 0.5, 12, 0.5).onFinishChange(rebuildCity);
  cityF.add(RENDER, 'cityHeightMax', 15, 120, 1).onFinishChange(rebuildCity);
  cityF.add(RENDER, 'lampSpacing', 15, 80, 1).onFinishChange(rebuildCity);
  cityF.add(RENDER, 'buildingDetail', 0, 1, 1).onFinishChange(rebuildCity);
  cityF.add(RENDER, 'neonBrightness', 0, 3).onFinishChange(rebuildCity);
  cityF.add(RENDER, 'signBrightness', 0, 2.5).onChange(refreshCityMaterials);
  cityF.add(RENDER, 'gantrySignBrightness', 0, 2).onChange(() => {
    refreshCityMaterials();
    refreshTrackMaterials();
  });
  cityF.add(RENDER, 'lampBrightness', 0, 3).onFinishChange(rebuildCity);
  cityF.add(RENDER, 'lampPoolStrength', 0, 0.5).onFinishChange(() => {
    rebuildCity();
    refreshCityMaterials();
  });
  cityF.add(RENDER, 'windowBrightness', 0, 2.5).onChange(refreshCityMaterials);
  cityF.add(RENDER, 'nightGlow', 0, 1.5, 0.05).onChange(refreshCityMaterials);
  cityF.add(RENDER, 'facadeBrightness', 0.4, 1.8).onChange(refreshCityMaterials);
  cityF.add(RENDER, 'facadeShade', 0.15, 1).onChange(refreshCityMaterials);
  cityF.add(RENDER, 'interiorDepth', 0, 1.2).onChange(refreshCityMaterials);
  cityF.add(RENDER, 'facadeRelief', 0, 1.5).onChange(refreshCityMaterials);
  cityF.add(RENDER, 'facadeSpecular', 0, 1.5).onChange(refreshCityMaterials);
  const roadCarF = gui.addFolder('Road & cars (look only)');
  roadCarF.add(RENDER, 'roadBrightness', 0.4, 1.8).onChange(refreshTrackMaterials);
  roadCarF.add(RENDER, 'roadRoughness', 0.15, 0.95).onChange(refreshTrackMaterials);
  roadCarF.add(RENDER, 'markingBrightness', 0.2, 1.2, 0.02).onChange(refreshTrackMaterials);
  roadCarF.add(RENDER, 'barrierBrightness', 0.4, 1.6, 0.02).onChange(refreshTrackMaterials);
  roadCarF.add(RENDER, 'wallNeonGlow', 0, 2.5, 0.05).onChange(refreshTrackMaterials);
  roadCarF.add(RENDER, 'reflectorBrightness', 0, 2.5, 0.05).onChange(refreshTrackMaterials);
  roadCarF.add(RENDER, 'carPaintBoost', 0.4, 1.6).onChange(refreshCarMaterials);
  roadCarF.add(RENDER, 'carShadowOpacity', 0, 1).onChange(refreshCarMaterials);
  if (routeOverlay) {
    const debugF = gui.addFolder('Debug');
    const overlayCtrl = debugF.add(routeOverlay, 'enabled').name('Route overlay (O)');
    routeOverlay.onSync?.(() => overlayCtrl.updateDisplay());
  }
  gui.folders.forEach((f) => f.close());
  gui.hide();
  let guiOn = false;
  kb.onPress('Backquote', () => gui.show((guiOn = !guiOn)));

  let showcase: ReturnType<typeof buildShinkaiShowcase> | null = null;
  const disposeShowcase = () => {
    if (!showcase) return;
    scene.remove(showcase.group);
    showcase.dispose();
    showcase = null;
  };
  const showShinkaiShowcase = (originX = 1400, originZ = 0) => {
    disposeShowcase();
    showcase = buildShinkaiShowcase(originX, originZ);
    scene.add(showcase.group);
    return { stats: showcase.stats, shots: showcase.shots };
  };
  queueMicrotask(() => {
    const winUrr = (window as unknown as { urr?: Record<string, unknown> }).urr;
    if (winUrr) {
      winUrr.showShinkaiShowcase = showShinkaiShowcase;
      winUrr.hideShinkaiShowcase = disposeShowcase;
    }
  });

  let fps = 60;
  let acc = 0;
  return {
    update(player: Car, dt: number, autopilot: boolean) {
      fps += (1 / Math.max(dt, 1e-4) - fps) * 0.05;
      fill.style.width = `${(player.phys.nitro * 100).toFixed(1)}%`;
      acc += dt;
      if (acc < 0.1) return;
      acc = 0;
      const p = player.phys;
      const tags = [
        p.boosting ? '<b style="color:#f6f">NITRO</b>' : '',
        p.drifting ? '<b style="color:#ff0">DRIFT</b>' : '',
        p.nearMissWall || p.nearMissCar ? '<b style="color:#0f0">NEAR MISS</b>' : '',
        autopilot ? '<b style="color:#fa0">AUTOPILOT</b>' : '',
        AUDIO.muted ? '<b style="color:#f66">MUTED</b>' : '',
        !AUDIO.muted && AUDIO_STATUS.needsGesture ? '<b style="color:#fa0">CLICK OR PRESS A KEY FOR SOUND</b>' : '',
      ].join(' ');
      const st = ENGINE_SAMPLE_STATE.status;
      const v = AUDIO.engineVoice;
      const eng =
        v === 'electric' ? 'ELECTRIC' : v === 'synth' ? 'SYNTH' : st === 'ready' ? 'SAMPLES' : `SAMPLES→SYNTH (${st})`;
      text.innerHTML = `${Math.round(p.speed * 3.6)} km/h · ${fps.toFixed(0)} fps · GFX ${RENDER.gfxPreset.toUpperCase()} · FX ${FX.enabled ? 'ON' : 'OFF'} · ENG ${eng}<br>${tags || '&nbsp;'}`;
    },
    dispose() {
      disposeShowcase();
      gui.destroy();
      hud.innerHTML = '';
      hud.style.display = '';
    },
  };
}
