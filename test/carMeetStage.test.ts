import * as T from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { resolveLoadout } from '../src/car/customization';
import { disposeScene } from '../src/render/disposeScene';
import { buildCarMeetStage } from '../src/render/carMeetStage';
import { buildGarageBay } from '../src/render/garageBay';
import { RENDER } from '../src/render/renderConfig';
import { profile, silhouetteFor } from '../src/render/garageDisplays';
import { attendance } from '../src/render/meetGuests';
import { lineup } from '../src/render/meetLineup';
import { ROSTER } from '../src/car/cars';

afterEach(()=>vi.unstubAllGlobals());

it('draws finite Bay 07 silhouette profiles for every roster car', () => {
  for (const id of ROSTER) {
    const calls: [string, ...unknown[]][] = [];
    const context = new Proxy({}, {
      get: (_target, key: string) => (...args: unknown[]) => { calls.push([key, ...args]); },
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    profile(context, id, 12, 34, 180, '#ffffff');
    expect(calls.length).toBeGreaterThan(0);
    for (const [method, ...args] of calls) {
      for (const value of args) {
        if (typeof value === 'number') {
          expect(Number.isFinite(value), `${id} ${method} ${value}`).toBe(true);
        } else {
          expect(String(value), `${id} ${method}`).not.toMatch(/NaN|undefined/);
        }
      }
    }
    const dims = silhouetteFor(id);
    expect(Number.isFinite(dims.roof), `${id} roof`).toBe(true);
    expect(Number.isFinite(dims.h), `${id} height`).toBe(true);
    expect(dims.h).toBeGreaterThan(0);
  }
  // Bespoke silhouettes are keyed by car ID (not class-sorted ROSTER index) and unknown IDs fall back cleanly.
  expect(silhouetteFor('kanjo-r')).toEqual({ roof: 11, h: 36 });
  expect(silhouetteFor('strada-evo')).toEqual({ roof: 17, h: 33 });
  expect(silhouetteFor('solstice-lm')).toEqual({ roof: 35, h: 25 });
  expect(silhouetteFor('sora-spyder')).toEqual({ roof: 19, h: 29 });
  expect(silhouetteFor('missing')).toEqual({ roof: 19, h: 29 });
});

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

it('keeps both meet stages finite and within mesh budgets, then restores the garage environment',()=>{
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
    let meshes=0;
    stage.stage.traverse(obj=>{
      if(!(obj instanceof T.Mesh)) return;
      meshes++;
      expect(obj.geometry.attributes.position.array.every(Number.isFinite)).toBe(true);
    });
    // Entire stage including parked cars, moving guests and the high-quality mirror.
    expect(meshes).toBeLessThanOrEqual(low ? 193 : 243);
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

it('builds, toggles day/night looks, and cleanly disposes Bay 07 interior',()=>{
  const paint={addColorStop(){}};
  const context=new Proxy({
    createLinearGradient:()=>paint,createRadialGradient:()=>paint,measureText:()=>({width:240}),
    createImageData:(w:number,h:number)=>({data:new Uint8ClampedArray(w*h*4)}),
  } as Record<string,unknown>,{get:(o,key:string)=>o[key]??(()=>{})});
  vi.stubGlobal('document',{createElement:()=>({getContext:()=>context})});
  const scene=new T.Scene(), camera=new T.PerspectiveCamera();
  const base=scene.environment=new T.Texture();
  const prevGlow=RENDER.nightGlow;
  try{
    for(const low of [false,true]){
      RENDER.nightGlow=1;
      const bay=buildGarageBay(scene,low,camera);
      expect(bay.root.visible).toBe(false);
      expect(scene.environment).toBe(base);
      const mirror=scene.getObjectByProperty('isReflector',true);
      expect(!!mirror).toBe(!low);
      bay.setVisible(true);
      const nightEnv=scene.environment;
      expect(nightEnv).not.toBe(base);
      RENDER.nightGlow=0;
      bay.refreshLook();
      const dayEnv=scene.environment;
      expect(dayEnv).not.toBe(base);
      expect(dayEnv).not.toBe(nightEnv);
      const disposedNight=vi.fn(), disposedDay=vi.fn();
      nightEnv!.addEventListener('dispose',disposedNight);
      dayEnv!.addEventListener('dispose',disposedDay);
      const display=bay.root.getObjectByName('Bay diagnostics') as T.Mesh<T.PlaneGeometry,T.MeshBasicMaterial>;
      const tex=display.material.map!;
      const spec=resolveLoadout({carId:'strada-evo',slots:{}});
      bay.setCar(spec);
      expect(bay.root.getObjectByName('Lift Strada')!.visible).toBe(false);
      expect(bay.root.getObjectByName('Lift Kanjo')!.visible).toBe(true);
      if(!low){
        const lifted=bay.root.getObjectByName('Lift Kanjo')!;
        const spare=lifted.children.find(o=>o.userData.wheelRadius);
        expect(spare).toBeDefined();
        expect(lifted.position.y+spare!.position.y).toBeCloseTo(spare!.userData.wheelRadius);
      }
      const version=tex.version;
      bay.setCar(spec);
      expect(tex.version).toBe(version);
      bay.setCar(resolveLoadout({carId:'strada-evo',slots:{engine:'engine:pro'}}));
      expect(tex.version).toBeGreaterThan(version);
      bay.setCar(resolveLoadout({carId:'kanjo-r',slots:{}}));
      expect(bay.root.getObjectByName('Lift Strada')!.visible).toBe(true);
      expect(bay.root.getObjectByName('Lift Kanjo')!.visible).toBe(false);
      const clock=(bay.root.getObjectByName('Night desk') as T.Mesh<T.PlaneGeometry,T.MeshBasicMaterial>).material.map!;
      bay.update(0);
      const start=clock.version;
      bay.update(0);
      expect(clock.version).toBe(start);
      bay.setVisible(false);
      bay.update(65);
      expect(clock.version).toBe(start);
      bay.setVisible(true);
      bay.update(65);
      expect(clock.version).toBeGreaterThan(start);
      const disposedDisplay=vi.fn();
      tex.addEventListener('dispose',disposedDisplay);
      bay.markReflectionDirty();
      bay.update(4);
      bay.setVisible(false);
      expect(scene.environment).toBe(base);
      bay.dispose();
      disposeScene(bay.root);
      expect(disposedDisplay).toHaveBeenCalledOnce();
      expect(disposedNight).toHaveBeenCalledOnce();
      expect(disposedDay).toHaveBeenCalledOnce();
      expect(scene.children).toHaveLength(0);
      expect(scene.environment).toBe(base);
    }
  } finally {
    RENDER.nightGlow=prevGlow;
    base.dispose();
  }
});
