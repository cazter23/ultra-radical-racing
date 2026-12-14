import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CAR_MODELS, getCarModel, type CarModelDef } from '../car/models';
import { gridCrew } from '../car/crews';
import { PAINTS, type WingStyle } from '../car/customization';
import type { StartArea } from '../track/route';

// Bake the rigid body and wheels once per model. Only the clones belong to the
// city. The registry keeps its source geometry and textures across rebuilds.
function bake(model: CarModelDef, workshop:boolean, wing?: WingStyle) {
  const mods = wing
    ? { stanceDrop: 0, camberAdd: 0, livery: 'clean' as const, wing, headlightColor: 0xf2f8ff, underglowColor: null, underglowBoost: 1 }
    : undefined;
  const car = model.build(PAINTS[0].spec, mods);
  car.root.updateMatrixWorld();
  const parts: THREE.BufferGeometry[] = [];
  const owned = new Set<THREE.Material>();
  car.root.traverse(obj => {
    if (!(obj instanceof THREE.Mesh)) return;
    owned.add(obj.material);
    if (!obj.visible || (obj.material.transparent && obj.name !== 'body_glass')) return;
    // The shop's shadowed interior hides fine brightwork and brake assemblies.
    if (workshop && (obj.name==='body_chrome' || (!obj.name && !obj.parent?.userData.wheelRadius))) return;
    const geo = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    geo.applyMatrix4(obj.matrixWorld);
    for (const key of Object.keys(geo.attributes)) if (key !== 'position' && key !== 'normal') geo.deleteAttribute(key);
    const count = geo.attributes.position.count;
    const colors = new THREE.BufferAttribute(new Float32Array(count*3),3);
    const { r,g,b } = obj.material.color;
    for (let j=0;j<count;j++) colors.setXYZ(j,r,g,b);
    geo.setAttribute('color',colors);
    const mask = obj.name === 'body_paint' || obj.name === 'body_strip' ? 1
      : obj.name === 'body_accent' || obj.name === 'body_blade' ? 2 : 0;
    geo.setAttribute('aPaint',new THREE.BufferAttribute(new Float32Array(count).fill(mask),1));
    parts.push(geo);
  });
  owned.forEach(m => m.dispose());
  const geometry = mergeGeometries(parts);
  parts.forEach(g=>g.dispose());
  return geometry;
}

export interface DisplayCar {
  x:number; y:number; z:number; yaw:number; crew:ReturnType<typeof gridCrew>;
  modelId?: string;
  wing?: WingStyle;
  groupKey?: string;
}
export function meetCars(area: StartArea | undefined, extra:DisplayCar[] = []) {
  const lineup = (area?.meet.cars ?? []).map(([x,z],i)=>({
    x,z,y:0.1,yaw:-Math.sign(x)*(i%2 ? 1.28 : 1.82),crew:gridCrew(i),
  }));
  const models = Object.values(CAR_MODELS);
  // Keep each workshop separate. One remote car in a downtown instance batch
  // would keep the whole meet in the camera and shadow frusta across the map.
  const groups: { model: CarModelDef; wing?: WingStyle; slots: DisplayCar[]; downtown: boolean }[] = models.map((model,index)=>({
    model, slots:lineup.filter((_,i)=>i%models.length===index), downtown:true,
  }));
  const extraBatches = new Map<string, { model: CarModelDef; wing?: WingStyle; slots: DisplayCar[] }>();
  extra.forEach((slot,i)=>{
    const model = slot.modelId ? getCarModel(slot.modelId) : models[i % models.length];
    const key = `${slot.groupKey ?? i}|${model.id}|${slot.wing ?? 'stock'}`;
    let batch = extraBatches.get(key);
    if (!batch) {
      batch = { model, wing: slot.wing, slots: [] };
      extraBatches.set(key, batch);
    }
    batch.slots.push(slot);
  });
  for (const batch of extraBatches.values()) groups.push({ ...batch, downtown: false });
  return groups.flatMap(({model,wing,slots,downtown}) => {
    if (!slots.length) return [];
    const geometry = bake(model,!downtown,wing);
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
    for (const [j,{x,y,z,yaw,crew}] of slots.entries()) {
      mesh.setMatrixAt(j,m.makeRotationY(yaw).setPosition(x,y,z));
      mesh.setColorAt(j,c.setHex(crew.primary));
      c.setHex(crew.accent);
      accents.setXYZ(j,c.r,c.g,c.b);
    }
    mesh.name = 'meet-'+model.id;
    mesh.userData.disposeMaterial = true;
    mesh.castShadow = downtown;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    return [mesh];
  });
}
