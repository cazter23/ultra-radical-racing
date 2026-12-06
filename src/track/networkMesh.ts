// Functional elevation fixture renderer, independent of the flat track's styling.
import * as THREE from 'three';
import type { NetworkRoute } from './NetworkRoute';
import { buildRouteGroundMesh } from './routeGround';
import { buildNetworkWalls, buildNetworkStructures, type NetworkMeshData } from './networkGeometry';
import { createSection } from './route';

function mesh(data: NetworkMeshData, material: THREE.Material) {
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(data.vertices,3));
  geometry.setIndex(new THREE.BufferAttribute(data.indices,1));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry,material);
}

export function buildNetworkMesh(route: NetworkRoute): THREE.Group {
  const group=new THREE.Group();
  group.name='elevation-fixture';
  const asphalt=new THREE.MeshStandardMaterial({color:0x293340,roughness:0.95,side:THREE.DoubleSide});
  const concrete=new THREE.MeshStandardMaterial({color:0x8896a7,roughness:0.9});
  const white=new THREE.MeshBasicMaterial({color:0xd7e8ee,side:THREE.DoubleSide});
  const yellow=new THREE.MeshBasicMaterial({color:0xffc83f,side:THREE.DoubleSide});
  group.add(mesh(buildRouteGroundMesh(route),asphalt));
  for (const data of buildNetworkWalls(route)) group.add(mesh(data,concrete));
  for (const data of buildNetworkStructures(route)) group.add(mesh(data,concrete));

  // Surface-following edge lines and dashed centre line, built from the same section frames.
  const section=createSection();
  function stripe(s: number, end: number, offset: (p: typeof section)=>number, width: number, material: THREE.Material) {
    const vertices: number[]=[], indices: number[]=[];
    const steps=Math.max(1,Math.ceil((end-s)/0.5));
    for (let k=0;k<=steps;k++) {
      const p=route.sampleAt(s+(end-s)*k/steps,section), lateral=offset(p);
      for (const side of [-1,1]) {
        const d=lateral+side*width/2;
        vertices.push(p.x-p.tz*d,p.position.y+0.025,p.z+p.tx*d);
      }
      if (k<steps) {const a=k*2;indices.push(a,a+1,a+2,a+1,a+3,a+2);}
    }
    group.add(mesh({vertices:new Float32Array(vertices),indices:new Uint32Array(indices)},material));
  }
  stripe(0,route.length,p=>-p.leftWidth+0.2,0.13,white);
  stripe(0,route.length,p=>p.rightWidth-0.2,0.13,white);
  // Merge dashed strips to avoid hundreds of draw calls.
  const dashes: THREE.BufferGeometry[]=[];
  for (let s=0;s<route.length;s+=12) {
    const before=group.children.length;
    stripe(s,Math.min(s+5,route.length),()=>0,0.16,yellow);
    const dash=group.children[before] as THREE.Mesh;
    dashes.push(dash.geometry);
    group.remove(dash);
  }
  const positions: number[]=[], indices: number[]=[];
  for (const geometry of dashes) {
    const base=positions.length/3;
    positions.push(...geometry.getAttribute('position').array);
    for (const i of geometry.index!.array) indices.push(base+i);
    geometry.dispose();
  }
  group.add(mesh({vertices:new Float32Array(positions),indices:new Uint32Array(indices)},yellow));
  stripe(route.startS-0.4,route.startS+0.4,()=>0,13.5,white);
  return group;
}
