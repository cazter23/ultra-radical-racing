import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { StartArea } from '../track/route';
import { CREWS } from '../car/crews';

// Curved silhouettes share one static mesh and one material, including the vinyl arch.
export function meetProps(area: StartArea) {
  const parts: THREE.BufferGeometry[] = [];
  const navy = 0x161834, pink = 0xff2263, cyan = 0x00deec;
  function add(shape: THREE.BufferGeometry, hex: number, x: number, y: number, z: number) {
    const g = shape.index ? shape.toNonIndexed() : shape;
    if (g !== shape) shape.dispose();
    g.translate(x,y,z);
    const c = new THREE.Color(hex), n = g.attributes.position.count;
    const attr = new THREE.BufferAttribute(new Float32Array(3*n),3);
    for (let i=0;i<n;i++) attr.setXYZ(i,c.r,c.g,c.b);
    g.setAttribute('color',attr);
    parts.push(g);
  }
  const [x,z] = area.portal;
  add(new THREE.TorusGeometry(3.36,0.8,10,28,Math.PI),pink,x,4.5,z);
  for (const side of [-1,1]) {
    const u = x+side*3.36;
    add(new THREE.CylinderGeometry(0.8,0.88,4.5,12),pink,u,2.25,z);
    add(new THREE.CylinderGeometry(0.97,1.1,1.4,12),navy,u,0.7,z);
    for (const y of [1.6,2,3.8]) add(new THREE.CylinderGeometry(0.9,0.91,0.21,12),cyan,u,y,z);
  }
  for (const [i,[u,v]] of area.meet.tents.entries()) {
    add(new THREE.CylinderGeometry(0.5,3.3,1.35,4).rotateY(Math.PI/4).scale(0.84,1,1),CREWS[i%3].accent,u,3.53,v);
    for (let i=0;i<4;i++) add(new THREE.TorusGeometry(0.37,0.155,6,14).rotateX(Math.PI/2),0x222331,u-1.45*Math.sign(u),0.26+i*0.31,v+1);
  }
  for (const [u,v] of area.meet.cars) {
    add(new THREE.CylinderGeometry(0.04,0.23,0.66,7),0xff4b12,u-2.1*Math.sign(u),0.42,v-1.85);
    add(new THREE.CylinderGeometry(0.11,0.15,0.12,7),0xffffec,u-2.1*Math.sign(u),0.47,v-1.85);
  }
  const [bx,bz] = area.meet.booth;
  for (const side of [-1,1]) for (const y of [0.8,1.98,3.16]) {
    add(new THREE.CylinderGeometry(0.51,0.51,0.15,14).rotateZ(Math.PI/2),0x38344b,bx+0.61,y,bz+side*2.7);
    add(new THREE.CylinderGeometry(0.18,0.18,0.2,12).rotateZ(Math.PI/2),navy,bx+0.65,y,bz+side*2.7);
  }
  const [tx,tz] = area.meet.truck;
  for (const side of [-1,1]) for (const axle of [-2.15,2.15])
    add(new THREE.CylinderGeometry(0.52,0.52,0.4,10).rotateZ(Math.PI/2),navy,tx+side*1.16,0.61,tz+axle);
  const mesh = new THREE.Mesh(mergeGeometries(parts),new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }));
  parts.forEach(g=>g.dispose());
  mesh.userData.disposeMaterial = true;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
