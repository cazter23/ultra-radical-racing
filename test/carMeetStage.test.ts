import * as T from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { resolveLoadout } from '../src/car/customization';
import { disposeScene } from '../src/render/disposeScene';
import { buildCarMeetStage } from '../src/render/carMeetStage';
import { buildGarageBay } from '../src/render/garageBay';
import { RENDER } from '../src/render/renderConfig';
import { LOOK_PRESETS, type LookPresetId } from '../src/render/lookPresets';
import { profile, silhouetteFor } from '../src/render/garageDisplays';
import { attendance } from '../src/render/meetGuests';
import { lineup } from '../src/render/meetLineup';
import { CREWS } from '../src/car/crews';
import { paintMeetMark } from '../src/render/meetLettering';
import { ROSTER } from '../src/car/cars';

afterEach(()=>vi.unstubAllGlobals());

it('paints six distinct crew wordmarks without requiring downloaded fonts',()=>{
  const artwork = CREWS.map(crew=>{
    const strokes: unknown[][] = [];
    const context = new Proxy({ measureText:()=>({width:230}) }, {
      get:(target,key:string)=>key==='measureText'?target.measureText:(...args:unknown[])=>{
        for(const n of args) if(typeof n==='number') expect(Number.isFinite(n)).toBe(true);
        strokes.push([key,...args]);
      },
      set:()=>true,
    }) as unknown as CanvasRenderingContext2D;
    paintMeetMark(context,crew.id);
    expect(strokes.some(([method])=>method==='fillRect')).toBe(true);
    return JSON.stringify(strokes);
  });
  expect(new Set(artwork).size).toBe(CREWS.length);
});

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
      const floor=bay.root.children.find(o=>o instanceof T.Mesh && o.material.roughnessMap) as T.Mesh<T.PlaneGeometry,T.MeshStandardMaterial>;
      const {map,roughnessMap,bumpMap}=floor.material;
      expect(!!bumpMap).toBe(!low);
      const floorDisposals=[map!,roughnessMap!,...(bumpMap ? [bumpMap] : [])].map(texture=>{
        expect((texture.image as HTMLCanvasElement).width).toBe(low ? 512 : 1024);
        expect(texture.colorSpace).toBe(texture===map ? T.SRGBColorSpace : T.NoColorSpace);
        const disposed=vi.fn();
        texture.addEventListener('dispose',disposed);
        return disposed;
      });
      const horizon=bay.root.getObjectByName('Shinkai horizon') as T.Mesh<T.PlaneGeometry,T.MeshBasicMaterial>;
      const nightSky=horizon.material.map!;
      const disposedSky=vi.fn();
      nightSky.addEventListener('dispose',disposedSky);
      const haze=bay.root.getObjectByName('Softbox haze') as T.InstancedMesh<T.PlaneGeometry,T.MeshBasicMaterial> | undefined;
      expect(!!haze).toBe(!low);
      if(haze){
        expect(haze.boundingSphere?.radius).toBeGreaterThan(5);
        const center=new T.Matrix4();
        haze.getMatrixAt(2,center);
        expect(center.elements[12]).toBeCloseTo(0);
      }
      const disposedHaze=vi.fn();
      haze?.material.map!.addEventListener('dispose',disposedHaze);
      const nightEnv=scene.environment;
      expect(nightEnv).not.toBe(base);
      RENDER.nightGlow=0;
      bay.refreshLook();
      const daySky=horizon.material.map!;
      expect(daySky).not.toBe(nightSky);
      const disposedDaySky=vi.fn();
      daySky.addEventListener('dispose',disposedDaySky);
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
      // Partial/missing tune slots must not throw when redrawing the diagnostics console.
      const partial=resolveLoadout({carId:'helios-9',slots:{engine:'engine:radical',turbo:'turbo:radical'}});
      expect(()=>bay.setCar({...partial,slots:{...partial.slots,drift:''}})).not.toThrow();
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
      for(const disposed of floorDisposals) expect(disposed).toHaveBeenCalledOnce();
      expect(disposedDisplay).toHaveBeenCalledOnce();
      expect(disposedSky).toHaveBeenCalledOnce();
      expect(disposedDaySky).toHaveBeenCalledOnce();
      expect(disposedHaze).toHaveBeenCalledTimes(low?0:1);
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

it('updates Car Meet environment, lighting, and wet puddles across all 4 looks and disposes every cached panorama', () => {
  const paint = { addColorStop() {} };
  const context = new Proxy({
    createLinearGradient: () => paint, createRadialGradient: () => paint, measureText: () => ({ width: 240 }),
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  } as Record<string, unknown>, { get: (o, key: string) => o[key] ?? (() => {}) });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
  const prevRender = { ...RENDER };
  const scene = new T.Scene(), camera = new T.PerspectiveCamera();
  const base = (scene.environment = new T.Texture());
  try {
    RENDER.lookPreset = 'night';
    Object.assign(RENDER, LOOK_PRESETS.night);
    const stage = buildCarMeetStage(scene, false, camera);
    const mirror = scene.getObjectByProperty('isReflector', true) as T.Mesh;
    const pointLights: T.PointLight[] = [];
    stage.stage.traverse(o => { if (o instanceof T.PointLight) pointLights.push(o); });
    expect(pointLights.length).toBe(3);

    const seenEnvs = new Map<LookPresetId, T.Texture>();
    const disposals: ReturnType<typeof vi.fn>[] = [];
    const lightIntensities: Record<LookPresetId, number> = { daylight: 0, goldenHour: 0, dusk: 0, night: 0 };
    const envIntensities: Record<LookPresetId, number> = { daylight: 0, goldenHour: 0, dusk: 0, night: 0 };
    const drops = scene.getObjectByProperty('isInstancedMesh', true) as T.InstancedMesh;

    for (const look of ['night', 'dusk', 'goldenHour', 'daylight'] as const) {
      RENDER.lookPreset = look;
      Object.assign(RENDER, LOOK_PRESETS[look]);
      stage.refreshLook();
      const env = scene.environment!;
      expect(env).not.toBe(base);
      if (!seenEnvs.has(look)) {
        const spy = vi.fn();
        env.addEventListener('dispose', spy);
        disposals.push(spy);
        seenEnvs.set(look, env);
      }
      lightIntensities[look] = pointLights[0].intensity;
      envIntensities[look] = scene.environmentIntensity;
      if (look === 'daylight') expect(mirror.visible).toBe(false);
      if (look === 'night') expect(mirror.visible).toBe(true);
      expect(drops.visible).toBe(look === 'night');
    }

    expect(new Set(seenEnvs.values()).size).toBe(4);
    expect(lightIntensities.daylight).toBeLessThan(lightIntensities.goldenHour);
    expect(lightIntensities.goldenHour).toBeLessThan(lightIntensities.dusk);
    expect(lightIntensities.dusk).toBeLessThan(lightIntensities.night);
    expect(envIntensities.dusk).toBeGreaterThan(envIntensities.night);

    stage.dispose();
    disposeScene(stage.stage);
    for (const spy of disposals) expect(spy).toHaveBeenCalledOnce();
    expect(scene.environment).toBe(base);
  } finally {
    Object.assign(RENDER, prevRender);
    base.dispose();
  }
});

function expectAscendingSmoothsteps(glsl: string, label: string) {
  const re = /smoothstep\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,/g;
  let match: RegExpExecArray | null;
  let count = 0;
  while ((match = re.exec(glsl)) !== null) {
    count++;
    const edge0 = Number(match[1]), edge1 = Number(match[2]);
    expect(edge0, `${label}: ${match[0]}`).toBeLessThan(edge1);
  }
  expect(count, `${label} smoothstep count`).toBeGreaterThan(0);
}

it('injects realistic tarmac/puddle shaders, keeps ripples off when dry, and disposes the aggregate DataTexture', () => {
  const paint = { addColorStop() {} };
  const context = new Proxy({
    createLinearGradient: () => paint, createRadialGradient: () => paint, measureText: () => ({ width: 240 }),
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  } as Record<string, unknown>, { get: (o, key: string) => o[key] ?? (() => {}) });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
  const prevRender = { ...RENDER };
  const scene = new T.Scene(), camera = new T.PerspectiveCamera();
  const base = (scene.environment = new T.Texture());
  try {
    for (const low of [false, true]) {
      RENDER.lookPreset = 'night';
      Object.assign(RENDER, LOOK_PRESETS.night);
      const stage = buildCarMeetStage(scene, low, camera);
      let groundMat: T.MeshStandardMaterial | undefined;
      stage.stage.traverse(o => {
        if (o instanceof T.Mesh && o.material instanceof T.MeshStandardMaterial && o.material.userData.aggregateMap) {
          groundMat = o.material;
        }
      });
      expect(groundMat).toBeDefined();
      const agg = groundMat!.userData.aggregateMap as T.DataTexture;
      expect(agg).toBeInstanceOf(T.DataTexture);
      expect(agg.image.width).toBe(low ? 256 : 512);
      expect(agg.image.height).toBe(low ? 256 : 512);
      expect(agg.colorSpace).toBe(T.NoColorSpace);
      expect(agg.wrapS).toBe(T.RepeatWrapping);
      expect(agg.wrapT).toBe(T.RepeatWrapping);
      expect(agg.generateMipmaps).toBe(true);
      expect(agg.minFilter).toBe(T.LinearMipmapLinearFilter);
      expect(agg.anisotropy).toBe(low ? 4 : 16);
      const aggDisposed = vi.fn();
      agg.addEventListener('dispose', aggDisposed);

      const shader = {
        uniforms: {} as Record<string, { value: unknown }>,
        vertexShader: T.ShaderLib.physical.vertexShader,
        fragmentShader: T.ShaderLib.physical.fragmentShader,
      };
      groundMat!.onBeforeCompile(shader as unknown as T.WebGLProgramParametersWithUniforms, {} as T.WebGLRenderer);
      expect(shader.uniforms.uMeetWetness).toBeDefined();
      expect(shader.uniforms.uTime).toBeDefined();
      expect(shader.uniforms.uMeetAggregate?.value).toBe(agg);
      expect(shader.vertexShader).toContain('vMeetWorldPos');
      for (const token of ['meetHollow', 'meetDamp', 'meetWater', 'meetRainRipples', 'meetPatchAndSeam', 'meetStripe', 'uMeetAggregate', 'meetTargetRough', 'meetNormalSlope']) {
        expect(shader.fragmentShader).toContain(token);
      }
      expect(shader.fragmentShader).not.toContain('0.039');
      expectAscendingSmoothsteps(shader.fragmentShader, `tarmac(low=${low})`);

      const mirror = scene.getObjectByProperty('isReflector', true) as T.Mesh | undefined;
      if (!low) {
        expect(mirror).toBeDefined();
        const mirrorMat = mirror!.material as T.ShaderMaterial;
        expect(mirrorMat.uniforms.uWetness).toBeDefined();
        expect(mirrorMat.uniforms.uTime).toBe(shader.uniforms.uTime);
        expect(mirrorMat.fragmentShader).toContain('meetWater');
        expect(mirrorMat.fragmentShader).toContain('meetRainRipples');
        expect(mirrorMat.fragmentShader).toContain('fresnel');
        expect(mirrorMat.fragmentShader).toContain('discard');
        expect(mirrorMat.fragmentShader).toContain('vec2(0.0007, 0.0014)');
        expectAscendingSmoothsteps(mirrorMat.fragmentShader, 'puddles');
      }

      // Rain ripples tick in wet night, and reset/freeze at 0 in dry/damp looks (daylight, goldenHour, dusk).
      stage.update(4.2);
      expect(shader.uniforms.uMeetWetness.value as number).toBeGreaterThan(0.55);
      expect(shader.uniforms.uTime.value).toBeCloseTo(4.2);
      for (const dryLook of ['daylight', 'goldenHour', 'dusk'] as const) {
        RENDER.lookPreset = dryLook;
        Object.assign(RENDER, LOOK_PRESETS[dryLook]);
        stage.refreshLook();
        stage.update(9.5);
        expect(shader.uniforms.uTime.value, dryLook).toBe(0);
        if (dryLook === 'daylight') {
          expect(shader.uniforms.uMeetWetness.value).toBe(0);
          if (mirror) expect(mirror.visible).toBe(false);
        }
      }

      stage.dispose();
      disposeScene(stage.stage);
      expect(aggDisposed).toHaveBeenCalledOnce();
      expect(scene.children).toHaveLength(0);
    }
  } finally {
    Object.assign(RENDER, prevRender);
    base.dispose();
  }
});
