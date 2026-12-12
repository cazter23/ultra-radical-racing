import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CAR_MODELS, type CarModelDef } from '../car/models';
import { PAINTS } from '../car/customization';
import type { StartArea } from '../track/route';

// Bake the rigid body and wheels once per model. Only the clones belong to the
// city. The registry keeps its source geometry and textures across rebuilds.
function bake(model: CarModelDef) {
  const car = model.build(PAINTS[0].spec);
  car.root.updateMatrixWorld();
  const parts: THREE.BufferGeometry[] = [];
  const owned = new Set<THREE.Material>();
  car.root.traverse(obj => {
    if (!(obj instanceof THREE.Mesh)) return;
    owned.add(obj.material);
    if (!obj.visible || obj.material.transparent) return;
    const geo = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    geo.applyMatrix4(obj.matrixWorld);
    for (const key of Object.keys(geo.attributes)) if (key !== 'position' && key !== 'normal') geo.deleteAttribute(key);
    const count = geo.attributes.position.count;
    const colors = new THREE.BufferAttribute(new Float32Array(count*3),3);
    const { r,g,b } = obj.material.color;
    for (let j=0;j<count;j++) colors.setXYZ(j,r,g,b);
    geo.setAttribute('color',colors);
    const mask = obj.name === 'body_paint' || obj.name === 'body_strip' ? 1 : obj.name === 'body_accent' ? 2 : 0;
    geo.setAttribute('aPaint',new THREE.BufferAttribute(new Float32Array(count).fill(mask),1));
    parts.push(geo);
  });
  owned.forEach(m => m.dispose());
  const geometry = mergeGeometries(parts);
  parts.forEach(g=>g.dispose());
  return geometry;
}

export function meetCars(area: StartArea) {
  const models = Object.values(CAR_MODELS);
  return models.flatMap((model,index) => {
    const slots = area.meet.cars.filter((_,i)=>i%models.length===index);
    if (!slots.length) return [];
    const geometry = bake(model);
    const accents = new THREE.InstancedBufferAttribute(new Float32Array(slots.length*3),3);
    geometry.setAttribute('aAccent',accents);
    const material = new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.36,metalness:0.2});
    material.onBeforeCompile = shader => {
      shader.vertexShader = 'attribute float aPaint; attribute vec3 aAccent;\n'+shader.vertexShader.replace(
        '#include <color_vertex>',`
        #include <color_vertex>
        vColor.rgb = aPaint < 0.5 ? color.rgb : aPaint < 1.5 ? instanceColor.rgb : aAccent;`);
    };
    const mesh = new THREE.InstancedMesh(geometry,material,slots.length);
    const m = new THREE.Matrix4(), c = new THREE.Color();
    for (const [j,[x,z]] of slots.entries()) {
      const i = j*models.length+index;
      const paint = PAINTS[(i*5+1)%PAINTS.length].spec;
      mesh.setMatrixAt(j,m.makeRotationY(-Math.sign(x)*(i%2 ? 1.28 : 1.82)).setPosition(x,0.1,z));
      mesh.setColorAt(j,c.setHex(paint.base));
      c.setHex(paint.accent ?? paint.base);
      accents.setXYZ(j,c.r,c.g,c.b);
    }
    mesh.name = 'meet-'+model.id;
    mesh.userData.disposeMaterial = true;
    mesh.castShadow = mesh.receiveShadow = true;
    return [mesh];
  });
}
