import * as T from 'three';
import { carMeetOrigin, carMeetYaw } from './carMeetStage';
import { canvasMap, meetKit } from './meetKit';
import { RENDER } from './renderConfig';
import { epoxyFloorMaps, floorWidth, floorDepth, epoxyReflector, studioEnvironment } from './garageLighting';
import { URR_SURFACE_GLSL_COMMON } from './surfaceShader';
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

  const maps = epoxyFloorMaps(low);
  const floorMat = new T.MeshStandardMaterial({
    ...maps,
    roughness: 1,
    bumpScale: .006,
    metalness: 0.06,
  });
  floorMat.customProgramCacheKey = () => `urr-bay-epoxy-v2-${low ? 'l' : 'h'}`;
  floorMat.onBeforeCompile = shader => {
    shader.vertexShader =
      'varying vec3 vBayWorldPos;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvBayWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      );
    shader.fragmentShader =
      'varying vec3 vBayWorldPos;\n' +
      shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + URR_SURFACE_GLSL_COMMON)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float urrRoughDelta = 0.0;
          {
            vec3 wp = vBayWorldPos;
            // Broad smooth power-trowel sheen variation only (zero high-frequency sand/sparkle).
            float trowel = urrNoise3(vec3(wp.x * 0.42, 0.4, wp.z * 0.42));
            diffuseColor.rgb *= (0.96 + 0.08 * trowel);
            urrRoughDelta = (trowel - 0.5) * 0.08;
          }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + urrRoughDelta, 0.20, 0.90);',
        );
  };
  const floor = new T.Mesh(new T.PlaneGeometry(floorWidth, floorDepth), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.userData.noShadowCast = true;
  floor.layers.set(1);
  root.add(floor);

  const mirror = low ? null : epoxyReflector(camera, maps.roughnessMap);
  if (mirror) root.add(mirror);

  const kit = meetKit(root, low, new Map([
    ['machined',new Set([0xc3ccd2,0xb58754,0xd1d7da,0xfaf8eb,0x535964,0x282a33])],
    ['matte',new Set([0x12141b,0x11141c,0x714334,0x835735,0x48515a,0xa57650])],
  ]), 24);
  kit.frame().pool(0, 0, 2.55, 4.95, 0, .006);
  shell(kit);
  tread(kit);
  bench(kit);
  electronics(kit);
  const project = lift(kit);
  const exterior = exit(kit);
  const shafts = low ? null : lightSheets(root);
  club(kit);
  clutter(kit);
  const redraw = displays(kit);
  kit.finish();

  root.position.copy(carMeetOrigin);
  root.rotation.y = carMeetYaw;

  // Clerestory frosted transom windows on Left & Right upper walls (shift tint with Night/Day toggle).
  const clerestoryMat = new T.MeshBasicMaterial({ color: 0x425878, map: streaks() });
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
  const overhead = new T.DirectionalLight(0xfffdf8, 1.32);
  overhead.position.set(2.5, 5.2, 3.2);
  const overheadTarget = new T.Object3D();
  root.add(overhead, overheadTarget);
  overhead.target = overheadTarget;

  const flankLight = new T.PointLight(0xf2f7ff, 10, 18, 1.4);
  flankLight.position.set(4.8, 2.4, 3.8);
  const benchLight = new T.PointLight(0xffaa54, 18, 18, 1.4);
  benchLight.position.set(-6.2, 2.8, -3.5);
  const studioFill = new T.PointLight(0xbfe4ff, 12, 18, 1.4);
  studioFill.position.set(6.7, 2.8, -2.6);
  const rearFill = new T.PointLight(0xd8e5ff, 8, 16, 1.4);
  rearFill.position.set(-2.5, 2.4, 5.8);
  root.add(flankLight, benchLight, studioFill, rearFill);

  const nightEnv = studioEnvironment(false);
  const dayEnv = studioEnvironment(true);
  let baseEnv = scene.environment;

  function refreshLook() {
    const isDay = RENDER.nightGlow < 0.35;
    exterior.daylight(isDay);
    if (shafts) {
      shafts.color.setHex(isDay ? 0xbfe4ff : 0xfff6e6);
      shafts.opacity = isDay ? .064 : .047;
    }
    overhead.intensity = isDay ? 1.65 : 1.32;
    flankLight.intensity = isDay ? 11 : 10;
    benchLight.intensity = isDay ? 8 : 18;
    studioFill.intensity = isDay ? 7 : 12;
    rearFill.intensity = isDay ? 9 : 8;
    clerestoryMat.color.setHex(isDay ? 0xd8eeff : 0x425878);
    kit.setShadowOpacity(isDay ? 0.42 : 0.78);
    mirror?.setStrength(isDay ? 0.72 : 1.0);
    if (scene.environment !== nightEnv && scene.environment !== dayEnv) {
      baseEnv = scene.environment;
    }
    if (root.visible) {
      scene.environment = isDay ? dayEnv : nightEnv;
      scene.environmentIntensity = isDay ? 0.86 : 0.82;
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
      exterior.dispose();
      nightEnv.dispose();
      dayEnv.dispose();
      root.removeFromParent();
    },
  };
}

// The five banks share a single instanced draw, excluded from the floor mirror.
function lightSheets(root: T.Group) {
  const map = canvasMap(64, 128, c => {
    const fade = c.createLinearGradient(0, 0, 0, 128);
    fade.addColorStop(0, '#ffffff00');
    fade.addColorStop(.04, '#ffffff');
    fade.addColorStop(.48, '#ffffff45');
    fade.addColorStop(1, '#ffffff00');
    c.fillStyle = fade;
    c.fillRect(0, 0, 64, 128);
    c.globalCompositeOperation = 'destination-in';
    const edges = c.createLinearGradient(0, 0, 64, 0);
    edges.addColorStop(0, '#ffffff00');
    edges.addColorStop(.5, '#ffffff');
    edges.addColorStop(1, '#ffffff00');
    c.fillStyle = edges;
    c.fillRect(0, 0, 64, 128);
  });
  const material = new T.MeshBasicMaterial({
    map, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    side: T.DoubleSide, forceSinglePass: true,
  });
  const banks = [-5.8, -2.1, 0, 2.1, 5.8];
  const geometry = new T.PlaneGeometry(7, 3.9);
  const vertices = geometry.attributes.position;
  for (let i=0; i<vertices.count; i++) {
    if (vertices.getY(i)<0) vertices.setX(i, vertices.getX(i)*1.4);
  }
  const sheets = new T.InstancedMesh(geometry, material, banks.length);
  const pose = new T.Object3D();
  banks.forEach((x,i) => {
    const side = Math.sign(x);
    pose.rotation.set(0, Math.PI/2, 0);
    pose.rotateX(side * .22);
    pose.position.set(x - side * .425, 2.87, 0);
    pose.updateMatrix();
    sheets.setMatrixAt(i, pose.matrix);
  });
  sheets.computeBoundingSphere();
  sheets.name = 'Softbox haze';
  sheets.layers.set(1);
  root.add(sheets);
  return material;
}
