import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BRANDS, CREWS, gridGraphics } from '../src/car/crews';
import { PAINTS, resolveLoadout } from '../src/car/customization';
import { CAR_MODELS } from '../src/car/models';
import { crewAtlas } from '../src/car/models/crewDecals';

function dispose(root:THREE.Object3D) {
  root.traverse(o=>{ if(o instanceof THREE.Mesh) o.material.dispose(); });
}

describe('2045 graphics',()=>{
  it('assigns five grid numbers and uses registered sponsors',()=>{
    expect([0,1,2,3,4].map(i=>gridGraphics(i).crewNumber)).toEqual(['01','13','404','86','07']);
    for(const crew of CREWS){
      expect(BRANDS.map(b=>b.name)).toEqual(expect.arrayContaining([...crew.sponsors]));
      const map=crewAtlas(crew);
      expect(map.generateMipmaps).toBe(true);
      expect(map.userData.appLifetime).toBe(true);
      const data=map.image.data!;
      let bare=0;
      for(let i=3;i<1024*512*4;i+=4) if(!data[i]) bare++;
      expect(bare).toBeGreaterThan(1024*512*.2);
    }
  });

  it.each(Object.values(CAR_MODELS))('$id prints in the viewing direction and shares stock geometry', model=>{
    const stock=model.build(PAINTS[0].spec);
    const paint=(root:THREE.Object3D)=>root.getObjectByName('body_paint') as THREE.Mesh<THREE.BufferGeometry,THREE.MeshPhysicalMaterial>;
    const shell=paint(stock.root);
    expect(shell.material.map).toBeNull();
    const {position,printCoord}=shell.geometry.attributes;
    for(const side of [-1,1]){
      let minZ=Infinity,maxZ=-Infinity,left=0,right=0;
      for(let i=0;i<position.count;i++){
        if(printCoord.getZ(i)!==1 || side*position.getX(i)<.8) continue;
        const z=position.getZ(i);
        if(z<minZ){ minZ=z; left=printCoord.getX(i); }
        if(z>maxZ){ maxZ=z; right=printCoord.getX(i); }
      }
      expect((left-right)*side).toBeGreaterThan(0);
    }
    for(const crew of CREWS) {
      const {mods,paint:spec}=resolveLoadout({carId:'shinkai-rs',slots:{livery:'livery:'+crew.id}});
      const vis=model.build(spec,mods);
      expect(paint(vis.root).geometry).toBe(shell.geometry);
      expect(paint(vis.root).material.map).toBe(crewAtlas(crew));
      expect(vis.body.children.filter(o=>o instanceof THREE.Mesh).length).toBeLessThanOrEqual(10);
      dispose(vis.root);
    }
    dispose(stock.root);
  });

  it.each(Object.values(CAR_MODELS))('$id clears tyre cylinders on the lowest stance at full lock',model=>{
    for(const kit of ['kit:stock','kit:street','kit:widebody','kit:cyber'] as const) {
      const {mods,paint}=resolveLoadout({carId:'shinkai-rs',slots:{stance:'stance:slammed',bodyKit:kit}});
      const car=model.build(paint,mods);
      const point=new THREE.Vector3(), transform=new THREE.Matrix4();
      const hits=new Set<string>();
      for(const spinner of car.spinners) {
        const pivot=spinner.parent!;
        const front=pivot.position.z>0;
        const axle=front?model.style.front:model.style.rear;
        for(const steer of front?[-.45,-.3,-.15,0,.15,.3,.45]:[0]){
          pivot.rotation.y=steer;
          car.root.updateMatrixWorld(true);
          car.body.traverse(o=>{
            if(!(o instanceof THREE.Mesh)) return;
            transform.copy(pivot.matrixWorld).invert().multiply(o.matrixWorld);
            const p=o.geometry.attributes.position;
            for(let i=0;i<p.count;i++){
              point.fromBufferAttribute(p,i).applyMatrix4(transform);
              if(Math.abs(point.x)<axle.width*.51 && point.y**2+point.z**2<axle.radius**2){
                hits.add(kit+' '+o.name+' '+(front?'front':'rear')+' '+steer);
              }
            }
          });
        }
      }
      dispose(car.root);
      expect([...hits]).toEqual([]);
    }
  });
});
