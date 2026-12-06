import GUI from 'lil-gui';
import type { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import * as THREE from 'three';
import { AI } from '../ai/aiConfig';
import { AUDIO } from '../audio/audioConfig';
import { CAMERA } from '../camera/cameraConfig';
import { CAR } from '../car/carConfig';
import { DRIVETRAIN } from '../car/drivetrainConfig';
import { NITRO } from '../car/nitroConfig';
import { FX } from '../game/fx';
import { RENDER, SPEED_LINES } from '../render/renderConfig';
import type { Car } from '../car/Car';
import type { Keyboard } from '../input/Keyboard';

export function createDevTools(kb: Keyboard, renderer: THREE.WebGLRenderer, scene: THREE.Scene, bloom: UnrealBloomPass) {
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
  car.add(CAR, 'maxSpeed', 30, 120);
  car.add(CAR, 'accel', 10, 80);
  car.add(CAR, 'brake', 20, 120);
  car.add(CAR, 'steerRateLow', 0.5, 4);
  car.add(CAR, 'steerRateHigh', 0.3, 3);
  car.add(CAR, 'steerResponse', 1, 40);
  car.add(CAR, 'steerReturn', 1, 60);
  car.add(CAR, 'yawResponse', 2, 60);
  car.add(CAR, 'grip', 1, 40);
  car.add(CAR, 'handbrakeGrip', 0.2, 5);
  car.add(CAR, 'driftHoldGrip', 0.5, 15);
  car.add(CAR, 'driftSteerBoost', 1, 2.5);
  car.add(CAR, 'driftDrag', 0, 0.5);
  car.add(CAR, 'maxSlip', 0.2, 1.2);
  car.add(CAR, 'slideScrub', 0, 1);
  car.add(CAR, 'wallScrub', 0, 1);
  car.add(CAR, 'bodyRoll', 0, 0.006);
  car.add(CAR, 'bodyRollMax', 0, 0.15);
  const nitro = gui.addFolder('Nitro');
  nitro.add(NITRO, 'drainRate', 0.05, 1);
  nitro.add(NITRO, 'driftFill', 0, 1);
  nitro.add(NITRO, 'wallNearMissFill', 0, 1);
  nitro.add(NITRO, 'carNearMissFill', 0, 1.5);
  nitro.add(NITRO, 'speedMult', 1, 2);
  nitro.add(NITRO, 'extraAccel', 0, 60);
  const ai = gui.addFolder('AI');
  ai.add(AI, 'lateralGrip', 15, 80);
  ai.add(AI, 'steerGain', 0.5, 6);
  const cam = gui.addFolder('Camera');
  cam.add(CAMERA, 'distance', 3, 15);
  cam.add(CAMERA, 'height', 1, 8);
  cam.add(CAMERA, 'baseFov', 45, 100);
  cam.add(CAMERA, 'speedFov', 0, 30);
  cam.add(CAMERA, 'nitroFov', 0, 30);
  cam.add(CAMERA, 'velocityBlend', 0, 1);
  cam.add(CAMERA, 'posSharpness', 1, 30);
  cam.add(CAMERA, 'lookSharpness', 1, 40);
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
  au.add(AUDIO, 'engineCylinders', 2, 12, 1);
  au.add(AUDIO, 'engineFilterBase', 100, 1500);
  au.add(AUDIO, 'engineFilterThrottle', 0, 6000);
  au.add(AUDIO, 'engineDrive', 0.5, 8);
  au.add(AUDIO, 'rpmResponse', 4, 60);
  au.add(AUDIO, 'shiftDipDepth', 0, 1);
  au.add(AUDIO, 'shiftDipTime', 0.02, 0.5);
  au.add(AUDIO, 'downshiftBlipRpm', 0, 2500);
  au.add(AUDIO, 'windGain', 0, 1.5);
  au.add(AUDIO, 'screechGain', 0, 1.5);
  const gearsF = gui.addFolder('Gears (sound and camera only)');
  gearsF.add(DRIVETRAIN, 'shiftUpRpm', 4000, 8000);
  gearsF.add(DRIVETRAIN, 'shiftUpLiftRpm', 2500, 7000);
  gearsF.add(DRIVETRAIN, 'shiftDownRpm', 1500, 5500);
  gearsF.add(DRIVETRAIN, 'shiftDownLiftRpm', 1200, 4500);
  gearsF.add(DRIVETRAIN, 'minShiftTime', 0.05, 0.8);
  gearsF.add(DRIVETRAIN, 'launchRpm', 1500, 8000);
  const fx = gui.addFolder('Render');
  fx.add(RENDER, 'bloomStrength', 0, 3).onChange((v: number) => (bloom.strength = v));
  fx.add(RENDER, 'bloomRadius', 0, 1.5).onChange((v: number) => (bloom.radius = v));
  fx.add(RENDER, 'bloomThreshold', 0, 1).onChange((v: number) => (bloom.threshold = v));
  fx.add(RENDER, 'bloomNitroAdd', 0, 1.5);
  fx.add(RENDER, 'exposure', 0.3, 2).onChange((v: number) => (renderer.toneMappingExposure = v));
  fx.add(RENDER, 'fogDensity', 0, 0.01).onChange((v: number) => ((scene.fog as THREE.FogExp2).density = v));
  gui.folders.forEach((f) => f.close());
  gui.hide();
  let guiOn = false;
  kb.onPress('Backquote', () => gui.show((guiOn = !guiOn)));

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
      ].join(' ');
      text.innerHTML = `${Math.round(p.speed * 3.6)} km/h · ${fps.toFixed(0)} fps · FX ${FX.enabled ? 'ON' : 'OFF'}<br>${tags || '&nbsp;'}`;
    },
  };
}
