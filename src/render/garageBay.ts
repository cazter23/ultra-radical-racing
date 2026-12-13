import * as T from 'three';
import { carMeetOrigin, carMeetYaw } from './carMeetStage';
import { meetKit, canvasMap } from './meetKit';
import { RENDER } from './renderConfig';
import { epoxyFloorTexture, epoxyReflector, studioEnvironment } from './garageLighting';
import { shell, streaks } from './garageShell';
import { tread, bench } from './garageTools';
import { lift, electronics } from './garageService';
import { club } from './garageClub';
import { exit } from './garageExit';
import { displays } from './garageDisplays';
import { floor as clutter } from './garageFloor';
import type { resolveLoadout } from '../car/customization';

export function buildGarageBay(scene: T.Scene, low: boolean, camera: T.Camera) {
  const root = new T.Group();
  root.name = 'Bay 07 Interior';
  // Keep root at origin while meetKit bakes node transforms, then apply carMeetOrigin/carMeetYaw once.
  scene.add(root);

  const floorTex = epoxyFloorTexture();
  const surface = canvasMap(256,256,c=>{
    const g=c.createRadialGradient(128,128,35,128,128,128);
    g.addColorStop(0,'#b6b6b6');g.addColorStop(1,'#ffffff');
    c.fillStyle=g;c.fillRect(0,0,256,256);
  });
  surface.colorSpace = T.NoColorSpace;
  const floorMat = new T.MeshStandardMaterial({
    map: floorTex,
    roughness: .87,
    roughnessMap: surface,
    metalness: 0.08,
  });
  const floor = new T.Mesh(new T.PlaneGeometry(19.2, 19.6), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.userData.noShadowCast = true;
  floor.layers.set(1);
  root.add(floor);

  const mirror = low ? null : epoxyReflector(camera);
  if (mirror) root.add(mirror);

  const kit = meetKit(root, low, new Map([
    ['machined',new Set([0xc3ccd2,0xb58754,0xd1d7da,0xfaf8eb,0x535964,0x282a33])],
    ['matte',new Set([0x12141b,0x11141c,0x714334,0x835735,0x48515a,0xa57650])],
  ]), 16);
  shell(kit);
  tread(kit);
  bench(kit);
  electronics(kit);
  const project = lift(kit);
  const daylight = exit(kit);
  club(kit);
  clutter(kit);
  const redraw = displays(kit);
  kit.finish();

  root.position.copy(carMeetOrigin);
  root.rotation.y = carMeetYaw;

  // Clerestory frosted transom windows on Left & Right upper walls (shift tint with Night/Day toggle).
  const clerestoryMat = new T.MeshBasicMaterial({ color: 0x1d5d7a, map: streaks() });
  const winGeo = new T.PlaneGeometry(19.2, 0.72);
  for (const [wx, wy, wz, ry] of [
    [-9.34, 4.86, -2, Math.PI / 2],
    [9.34, 4.86, -2, -Math.PI / 2],
  ] as const) {
    const win = new T.Mesh(winGeo, clerestoryMat);
    win.position.set(wx, wy, wx > 0 ? wz : 0);
    if(wx>0)win.scale.x=23.2/19.2;
    win.rotation.y = ry;
    root.add(win);
  }

  function setCar(preview: ReturnType<typeof resolveLoadout>) {
    project(preview.car.id);
    redraw(preview);
    mirror?.markDirty();
  }

  // Dedicated studio-bay lights parented under root so hiding root disables them cleanly.
  const overhead = new T.DirectionalLight(0xf5f8ff, 1.55);
  overhead.position.set(2.5, 5.2, 3.2);
  const overheadTarget = new T.Object3D();
  root.add(overhead, overheadTarget);
  overhead.target = overheadTarget;

  const flankLight = new T.PointLight(0xe6f4ff, 12, 18, 1.4);
  flankLight.position.set(4.8, 2.4, 3.8);
  const benchLight = new T.PointLight(0xffb45a, 16, 18, 1.4);
  benchLight.position.set(-6.2, 2.8, -3.5);
  const cyanBounce = new T.PointLight(0x5ce4ff, 14, 18, 1.4);
  cyanBounce.position.set(6.7, 2.8, -2.6);
  const rearFill = new T.PointLight(0xd8eeff, 10, 16, 1.4);
  rearFill.position.set(-2.5, 2.4, 5.8);
  root.add(flankLight, benchLight, cyanBounce, rearFill);

  const outside = new T.PointLight(0xffc080, 13, 8, 1.7);
  outside.position.set(-4.5,3,10.8);
  const rack = new T.PointLight(0xe9f5ff, 4.5, 5, 1.65);
  rack.position.set(-6.9,3.65,.4);
  root.add(outside,rack);

  const nightEnv = studioEnvironment(false);
  const dayEnv = studioEnvironment(true);
  let baseEnv = scene.environment;

  function refreshLook() {
    const isDay = RENDER.nightGlow < 0.35;
    daylight(isDay);
    outside.color.setHex(isDay?0xe0f3ff:0xffb672);
    outside.intensity=isDay?32:13;
    overhead.intensity = isDay ? 2.15 : 1.55;
    flankLight.intensity = isDay ? 16 : 12;
    benchLight.intensity = isDay ? 8 : 16;
    cyanBounce.intensity = isDay ? 5 : 9;
    rearFill.intensity = isDay ? 14 : 10;
    clerestoryMat.color.setHex(isDay ? 0xd8eeff : 0x1d5d7a);
    if (scene.environment !== nightEnv && scene.environment !== dayEnv) {
      baseEnv = scene.environment;
    }
    if (root.visible) {
      scene.environment = isDay ? dayEnv : nightEnv;
      scene.environmentIntensity = isDay ? 1.05 : 0.95;
    } else {
      scene.environment = baseEnv;
      scene.environmentIntensity = RENDER.envIntensity;
    }
    if (root.visible) mirror?.markDirty();
  }

  function setVisible(active: boolean) {
    root.visible = active;
    refreshLook();
  }

  function update(time: number) {
    if (!root.visible) return;
    for (const tick of kit.ticks) tick(time);
  }

  setVisible(false);

  return {
    root,
    low,
    setCar,
    setVisible,
    refreshLook,
    markReflectionDirty() { mirror?.markDirty(); },
    update,
    dispose() {
      setVisible(false);
      kit.ticks.length = 0;
      if (mirror) {
        mirror.removeFromParent();
        mirror.dispose();
        mirror.geometry.dispose();
      }
      nightEnv.dispose();
      dayEnv.dispose();
      root.removeFromParent();
    },
  };
}
