import * as THREE from 'three';

/**
 * Disposes all race-lifetime GPU resources left in `scene` after the city has removed itself
 * (`disposeCityBuild()`). Resources tagged `userData.appLifetime` are kept for future races.
 */
export function disposeScene(scene: THREE.Scene | THREE.Group) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const instancedMeshes: THREE.InstancedMesh[] = [];

  const collectMaterial = (mat: THREE.Material) => {
    if (materials.has(mat)) return;
    materials.add(mat);
    for (const val of Object.values(mat)) {
      if (val instanceof THREE.Texture && !val.userData?.appLifetime) {
        textures.add(val);
      }
    }
    if (mat instanceof THREE.ShaderMaterial && mat.uniforms) {
      for (const u of Object.values(mat.uniforms)) {
        if (u?.value instanceof THREE.Texture && !u.value.userData?.appLifetime) {
          textures.add(u.value);
        }
      }
    }
  };

  scene.traverse((obj) => {
    if (obj instanceof THREE.InstancedMesh) instancedMeshes.push(obj);
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
      geometries.add(obj.geometry);
    }
    if ('material' in obj) {
      const m = (obj as THREE.Mesh).material;
      if (Array.isArray(m)) {
        for (const item of m) collectMaterial(item);
      } else if (m) {
        collectMaterial(m);
      }
    }
  });

  if (scene instanceof THREE.Scene && scene.environment instanceof THREE.Texture && !scene.environment.userData?.appLifetime) {
    textures.add(scene.environment);
  }
  if (scene instanceof THREE.Scene && scene.background instanceof THREE.Texture && !scene.background.userData?.appLifetime) {
    textures.add(scene.background);
  }

  for (const im of instancedMeshes) im.dispose();
  for (const g of geometries) if (!g.userData.appLifetime) g.dispose();
  for (const t of textures) t.dispose();
  for (const m of materials) if (!m.userData.appLifetime) m.dispose();

  if (scene instanceof THREE.Scene) {
    scene.environment = null;
    scene.background = null;
    scene.fog = null;
  }
  scene.clear();
}
