import * as T from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { resolveLoadout } from '../src/car/customization';
import { disposeScene } from '../src/game/Game';
import { buildCarMeetStage } from '../src/render/carMeetStage';
import { attendance } from '../src/render/meetGuests';
import { lineup } from '../src/render/meetLineup';

afterEach(()=>vi.unstubAllGlobals());

it.each([false,true])('keeps the hero clear and guests outside parked cars (low=%s)',low=>{
  const cars=lineup(low), people=attendance(low);
  expect(cars).toHaveLength(low ? 10 : 16);
  expect(people).toHaveLength(low ? 20 : 36);
  expect(new Set(cars.map(c=>c.carId)).size).toBe(6);
  for(const car of cars){
    const {x,z,yaw,carId,slots}=car;
    const spec=resolveLoadout(car);
    expect(spec.car.id).toBe(carId);
    expect(spec.slots).toMatchObject(slots);
    expect(Math.hypot(x,z)).toBeGreaterThan(5);
    for(const [px,pz] of people){
      const lateral=(px-x)*Math.cos(yaw)-(pz-z)*Math.sin(yaw);
      const forward=(px-x)*Math.sin(yaw)+(pz-z)*Math.cos(yaw);
      expect(Math.abs(lateral)>=1.3 || Math.abs(forward)>=2.57,carId+' at '+[px,pz]).toBe(true);
    }
  }
});

it('releases the mirror and restores the garage environment between quality changes',()=>{
  const paint={addColorStop(){}};
  const context=new Proxy({
    createLinearGradient:()=>paint,createRadialGradient:()=>paint,measureText:()=>({width:240}),
    createImageData:(w:number,h:number)=>({data:new Uint8ClampedArray(w*h*4)}),
  } as Record<string,unknown>,{get:(o,key:string)=>o[key]??(()=>{})});
  vi.stubGlobal('document',{createElement:()=>({getContext:()=>context})});
  const scene=new T.Scene(), camera=new T.PerspectiveCamera();
  const base=scene.environment=new T.Texture();
  for(const low of [false,true]){
    const stage=buildCarMeetStage(scene,low,camera);
    const mirror=scene.getObjectByProperty('isReflector',true);
    expect(!!mirror).toBe(!low);
    const panorama=scene.environment;
    expect(panorama).not.toBe(base);
    const disposed=vi.fn();
    panorama.addEventListener('dispose',disposed);
    stage.update(7);
    stage.setVisible(false);
    expect(scene.environment).toBe(base);
    stage.setVisible(true);
    expect(scene.environment).toBe(panorama);
    stage.update(0);
    stage.dispose();
    disposeScene(stage.stage);
    expect(disposed).toHaveBeenCalledOnce();
    expect(scene.children).toHaveLength(0);
    expect(scene.environment).toBe(base);
    expect(camera.layers.mask).toBe(1);
  }
  base.dispose();
});
