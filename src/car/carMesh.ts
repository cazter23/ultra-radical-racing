import type * as THREE from 'three';
import { getCarModel } from './models';
// Compatibility exports for rendering/tuning callers. Models own construction.
export interface CarVisual {
  root: THREE.Group; // positioned/yawed each frame
  body: THREE.Group; // rolls / pitches
  frontPivots: THREE.Object3D[];
  spinners: THREE.Object3D[];
  underglowMat: THREE.MeshBasicMaterial;
  stripMat: THREE.MeshBasicMaterial;
  color: THREE.Color;
}

export { refreshCarMaterials, clearCarMaterials } from './models/kit';
export function buildCarMesh(hex: number): CarVisual {
  return getCarModel('arcade-coupe').build({ base: hex, finish: 'gloss' });
}
