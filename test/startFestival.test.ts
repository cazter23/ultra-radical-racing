import { describe, expect, it } from 'vitest';
import { Color } from 'three';
import { gridLights, gridSignal, startFestival } from '../src/render/startFestival';
import { Harbour } from '../src/render/harbourArt';
import { SHINKAI_BAY_TRACK } from '../src/track/shinkaiBayDef';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { createSection } from '../src/track/route';

describe('Shinkai start festival',()=>{
  it('keeps the complete race envelope open below six metres',()=>{
    const route=new NetworkRoute(SHINKAI_BAY_TRACK);
    const start=route.sampleAt(route.startS,createSection());
    const edge=SHINKAI_BAY_TRACK.profiles.boulevard4.rightBarrier!;
    const h=new Harbour();
    startFestival(h,SHINKAI_BAY_TRACK.startArea!,start.z);
    const {geometry,tiles}=h.finish();
    const p=geometry.attributes.position;
    let clearance=Infinity;
    for(let i=0;i<p.count;i++){
      if(Math.abs(p.getX(i))<=edge.offset+edge.thickness) clearance=Math.min(clearance,p.getY(i));
    }
    expect(clearance).toBeGreaterThanOrEqual(6);
    expect(clearance).toBeLessThan(7);
    expect(tiles).toEqual(expect.arrayContaining(['START','FINISH','ULTRA RADICAL','GT45','BAY CUP']));
    geometry.dispose();
  });

  it('mirrors the HUD ticks on both banks and clears green on restart',()=>{
    const lights=gridLights(80);
    const color=new Color();
    const check=(tick:number,red:number,green:number)=>{
      lights.set(tick);
      for(let i=0;i<6;i++){
        lights.mesh.getColorAt(i,color);
        expect(color.r>1).toBe(i%3<red);
        expect(color.g>1).toBe(i%3<green);
      }
    };
    const held={phase:'countdown',elapsed:0} as const;
    for(const n of [5,3,2,1]) check(gridSignal(held,n),Math.min(n,3),0);
    check(gridSignal({phase:'racing',elapsed:0},1),0,3);
    check(gridSignal({phase:'racing',elapsed:2},1),0,0);
    check(gridSignal(held,-1),0,0);
    check(gridSignal(held,3),3,0);
    lights.mesh.geometry.dispose();
    lights.mesh.material.dispose();
    lights.mesh.dispose();
  });
});
