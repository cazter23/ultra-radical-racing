import * as T from 'three';
import type { LookPresetId } from './lookPresets';
import { canvasMap, meetKit } from './meetKit';
import { gathering } from './meetGuests';
import { parkCars } from './meetLineup';
import { meetEnvironment, rain } from './meetRain';
import { venue } from './meetVenue';
import { workshop } from './meetWorkshop';
import { RENDER } from './renderConfig';

export const carMeetOrigin = new T.Vector3();
export const carMeetYaw = -.82;
type HeroCar = { root:T.Object3D, spinners:T.Object3D[] };

// Soft dark footprint under the hero so it sits on the wet floor instead of hovering over its reflection.
export function contactShadow(stage:T.Group, yaw = carMeetYaw) {
  const map=canvasMap(128,128,c=>{
    const grad=c.createRadialGradient(64,64,0,64,64,64);
    grad.addColorStop(0,'rgba(255,255,255,.92)'); grad.addColorStop(.55,'rgba(255,255,255,.7)');
    grad.addColorStop(1,'rgba(255,255,255,0)');
    c.fillStyle=grad; c.fillRect(0,0,128,128);
  });
  const mesh=new T.Mesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({color:0,map,transparent:true,depthWrite:false}));
  mesh.rotation.x=-Math.PI/2;
  mesh.renderOrder=-2;
  mesh.layers.set(1); // Main camera only: the puddle reflection should not see it.
  // Tight tyre contacts draw after the car's additive underglow, so the glow cannot lift the car off the floor.
  const tyreMat=new T.MeshBasicMaterial({color:0,map,transparent:true,depthWrite:false,opacity:.95});
  const tyres=Array.from({length:4},()=>{
    const m=new T.Mesh(mesh.geometry,tyreMat);
    m.rotation.x=-Math.PI/2; m.renderOrder=2; m.layers.set(1);
    return m;
  });
  const holder=new T.Group();
  holder.position.copy(carMeetOrigin).setY(carMeetOrigin.y+.016);
  holder.rotation.y=yaw;
  holder.add(mesh,...tyres);
  stage.add(holder);
  const box=new T.Box3(), hub=new T.Vector3(), size=new T.Vector3();
  // Sized from the wheels: whole-car bounds also hold underglow and light cards.
  return (car:HeroCar)=>{
    car.root.updateMatrixWorld(true);
    box.makeEmpty();
    car.spinners.forEach((wheel,i)=>{
      car.root.worldToLocal(wheel.getWorldPosition(hub));
      box.expandByPoint(hub);
      const tyre=tyres[i];
      if(!tyre) return;
      tyre.position.set(hub.x,.002,hub.z);
      tyre.scale.set(.62,.95,1);
    });
    tyres.forEach((tyre,i)=>tyre.visible=i<car.spinners.length);
    if(box.isEmpty()) box.set(hub.set(-.8,0,-1.3),size.set(.8,0,1.3));
    box.getCenter(hub); box.getSize(size);
    mesh.position.set(hub.x,0,hub.z);
    mesh.scale.set((size.x+.5)*1.35,(size.z+1.4)*1.2,1);
  };
}

export function buildCarMeetStage(scene:T.Scene,low:boolean,camera:T.Camera) {
  const meet=new T.Group();
  meet.name='Shinkai PA / Bay 07';
  const stage=new T.Group();
  stage.add(meet);
  scene.add(stage);
  camera.layers.enable(1);
  const kit=meetKit(meet,low);
  const rainCtrl=rain(kit,stage,camera);
  const heroShadow = new T.Group();
  stage.add(heroShadow);
  const fitShadow=contactShadow(heroShadow);
  venue(kit);
  workshop(kit);
  const refreshCars=parkCars(kit);
  gathering(kit);
  kit.finish();

  // Three key workshop/bay point lights (foreground hero/apron is lit by showroom key/rim/fill + ground light pools).
  const bayLights: { light: T.PointLight; base: number }[] = [];
  for(const [x,y,z,color,intensity,range] of [
    [-8,3,-16,0xffb567,35,13],[-1,3,-16,0xffddb0,38,14],[6,3,-14,0xb4f6ff,31,12],
  ]){
    const fill=new T.PointLight(color,intensity,range);
    fill.position.set(x,y,z); meet.add(fill);
    bayLights.push({ light: fill, base: intensity });
  }
  const panoramas = new Map<LookPresetId, T.CanvasTexture>();
  const getPanorama = (look: LookPresetId) => {
    let tex = panoramas.get(look);
    if (!tex) {
      tex = meetEnvironment(look);
      panoramas.set(look, tex);
    }
    return tex;
  };
  const isMeetEnv = (tex: T.Texture | null) => {
    if (!tex) return false;
    for (const p of panoramas.values()) if (p === tex) return true;
    return false;
  };
  let base=scene.environment;
  let heroId='', heroPaint=0;
  function setHero(id:string,paint:number,car:HeroCar) {
    heroId=id;
    heroPaint=paint;
    fitShadow(car);
    refreshCars(id,paint,Math.min(1,RENDER.nightGlow));
    rainCtrl.markDirty();
  }
  const envIntensityByLook: Record<LookPresetId, number> = {
    daylight: 0.90,
    goldenHour: 0.92,
    dusk: 0.84,
    night: 0.68,
  };
  function refreshLook(){
    const nightK = T.MathUtils.clamp(RENDER.nightGlow, 0, 1);
    const wetness = T.MathUtils.clamp(RENDER.roadWetness, 0, 1);
    refreshCars(heroId, heroPaint, nightK);
    kit.setNight(nightK);
    rainCtrl.setWeather(wetness, nightK);
    const bayGain = 0.14 + 0.86 * nightK;
    for (const b of bayLights) b.light.intensity = b.base * bayGain;
    if (!isMeetEnv(scene.environment)) base = scene.environment;
    if (meet.visible) {
      scene.environment = getPanorama(RENDER.lookPreset);
      scene.environmentIntensity = envIntensityByLook[RENDER.lookPreset] ?? 0.68;
    } else {
      scene.environment = base;
      scene.environmentIntensity = RENDER.envIntensity;
    }
    rainCtrl.markDirty();
  }
  function setVisible(active:boolean) {
    meet.visible=active;
    refreshLook();
  }
  function update(time:number) {
    if(meet.visible) for(const tick of kit.ticks) tick(time);
  }
  refreshLook();
  update(0);
  return {stage,heroShadow,low,setHero,update,setVisible,refreshLook,markReflectionDirty(){ rainCtrl.markDirty(); },dispose(){
    setVisible(false);
    kit.ticks.length=0;
    rainCtrl.dispose();
    for (const tex of panoramas.values()) tex.dispose();
    panoramas.clear();
    camera.layers.disable(1);
    stage.removeFromParent();
  }};
}
