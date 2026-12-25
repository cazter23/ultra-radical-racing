// Reusable track-agnostic City Environment Resource Kit assembler & disposer.
// Decouples instanced mesh construction and GPU resource lifecycle from city.ts's flat-route placer
// so future 3D elevated circuits (NetworkRoute) can emit buildings, landmarks, foliage, streetscape
// and infrastructure into one shared CityBatches collector and assemble/dispose cleanly (EXTENSIBILITY Rule #6).
import * as THREE from 'three';
import {
  createBuildingBoxGeometry,
  createBuildingMaterials,
  updateBuildingMaterials,
  type BuildingMaterials,
  type BuildingStyle,
} from './buildingMaterials';
import {
  createChamferedBuildingGeometry,
  createCylinderBuildingGeometry,
  createDomeGeometry,
  createFinCrownGeometry,
  createTaperedBuildingGeometry,
  createTrussBayGeometry,
  createWedgeBuildingGeometry,
} from './buildingGeometry';
import {
  createCityPropMaterials,
  createCurvedBillboardGeometry,
  createGantryBoxGeometry,
  createVariantBoxGeometry,
  updateCityPropMaterials,
  type CityPropMaterials,
  type GantryVariant,
  type PropVariant,
} from './cityProps';
import { BIOME_PALETTES, type BiomeThemeId } from './lookPresets';
import { RENDER } from './renderConfig';
import {
  createPalmCrownGeometry,
  createPalmTrunkGeometry,
  createParkedCarGeometry,
  createStreetTreeCrownGeometry,
} from './streetscape';
import {
  createRoadDecalGeometry,
  createRoadDecalMaterial,
  updateRoadDecalMaterial,
  type RoadDecalMaterial,
  type RoadDecalVariant,
} from './junctionMarkings';
import { spatialChunkInstanced, spatialChunkMesh } from './spatialChunk';

export interface BoxInstance {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch?: number;
  sx: number;
  sy: number;
  sz: number;
  color?: THREE.Color;
}

export interface BuildingBoxInstance extends BoxInstance {
  style: BuildingStyle;
}

export interface GantryBoxInstance extends BoxInstance {
  variant: GantryVariant;
}

export interface VariantBoxInstance extends BoxInstance {
  variant: PropVariant;
}

export interface RoadDecalInstance extends BoxInstance {
  variant: RoadDecalVariant;
}

export interface CityBatches {
  buildings: BuildingBoxInstance[];
  chamfered: BuildingBoxInstance[];
  cylinders: BuildingBoxInstance[];
  tapered: BuildingBoxInstance[];
  wedges: BuildingBoxInstance[];
  domes: BuildingBoxInstance[];
  dark: BoxInstance[];
  trusses: BoxInstance[];
  fins: BoxInstance[];
  glow: BoxInstance[];
  pools: BoxInstance[];
  gantrySigns: GantryBoxInstance[];
  signs: VariantBoxInstance[];
  curvedSigns: VariantBoxInstance[];
  palmTrunks: BoxInstance[];
  palmCrowns: BoxInstance[];
  treeCrowns: BoxInstance[];
  containers: BoxInstance[];
  /** M1: Instanced sub-bloom junction crosswalk & lane turn-arrow decals (+1 draw call). */
  roadDecals: RoadDecalInstance[];
  /** M7: Instanced static kerbside parked cars (+1 draw call). */
  parkedCars: BoxInstance[];
  /** Optional custom merged meshes (e.g. curved road-aligned neon tunnel vaults) owned by the assembled group. */
  customMeshes: THREE.Mesh[];
}

export function createCityBatches(): CityBatches {
  return {
    buildings: [],
    chamfered: [],
    cylinders: [],
    tapered: [],
    wedges: [],
    domes: [],
    dark: [],
    trusses: [],
    fins: [],
    glow: [],
    pools: [],
    gantrySigns: [],
    signs: [],
    curvedSigns: [],
    palmTrunks: [],
    palmCrowns: [],
    treeCrowns: [],
    containers: [],
    roadDecals: [],
    parkedCars: [],
    customMeshes: [],
  };
}

export interface CityKitResources {
  materials: BuildingMaterials;
  propMaterials: CityPropMaterials;
  roadDecalMaterial: RoadDecalMaterial;
  trunkMat: THREE.MeshStandardMaterial;
  foliageMat: THREE.MeshStandardMaterial;
  containerMat: THREE.MeshStandardMaterial;
  parkedCarMat: THREE.MeshStandardMaterial;
  boxGeo: THREE.BufferGeometry;
  poolGeo: THREE.BufferGeometry;
  trussGeo: THREE.BufferGeometry;
  finGeo: THREE.BufferGeometry;
  palmTrunkGeo: THREE.BufferGeometry;
  palmCrownGeo: THREE.BufferGeometry;
  treeCrownGeo: THREE.BufferGeometry;
  parkedCarGeo: THREE.BufferGeometry;
  sharedGeos: Set<THREE.BufferGeometry>;
  dispose(): void;
}

export function createCityKitResources(biome: BiomeThemeId = RENDER.cityBiome): CityKitResources {
  const materials = createBuildingMaterials(biome);
  const propMaterials = createCityPropMaterials();
  const roadDecalMaterial = createRoadDecalMaterial();
  const pal = BIOME_PALETTES[biome];

  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x7d6b59,
    roughness: 0.9,
    metalness: 0.02,
  });
  const foliageMat = new THREE.MeshStandardMaterial({
    color: pal.foliageBase,
    vertexColors: true,
    roughness: 0.80,
    metalness: 0.03,
    side: THREE.DoubleSide,
  });
  const containerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.52,
    metalness: 0.35,
  });
  // Vertex colours carry glass and tyres; the instance colour paints the body (C1a-5).
  const parkedCarMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.3,
    metalness: 0.55,
  });

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const poolGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const trussGeo = createTrussBayGeometry();
  const finGeo = createFinCrownGeometry();
  const palmTrunkGeo = createPalmTrunkGeometry();
  const palmCrownGeo = createPalmCrownGeometry();
  const treeCrownGeo = createStreetTreeCrownGeometry();
  const parkedCarGeo = createParkedCarGeometry();

  const sharedGeos = new Set<THREE.BufferGeometry>([
    boxGeo,
    poolGeo,
    trussGeo,
    finGeo,
    palmTrunkGeo,
    palmCrownGeo,
    treeCrownGeo,
    parkedCarGeo,
  ]);

  return {
    materials,
    propMaterials,
    roadDecalMaterial,
    trunkMat,
    foliageMat,
    containerMat,
    parkedCarMat,
    boxGeo,
    poolGeo,
    trussGeo,
    finGeo,
    palmTrunkGeo,
    palmCrownGeo,
    treeCrownGeo,
    parkedCarGeo,
    sharedGeos,
    dispose() {
      materials.dispose();
      propMaterials.dispose();
      roadDecalMaterial.dispose();
      trunkMat.dispose();
      foliageMat.dispose();
      containerMat.dispose();
      parkedCarMat.dispose();
      for (const g of sharedGeos) g.dispose();
    },
  };
}

export function updateCityKitMaterials(res: CityKitResources) {
  updateBuildingMaterials(res.materials);
  updateCityPropMaterials(res.propMaterials);
  updateRoadDecalMaterial(res.roadDecalMaterial);
  const pal = BIOME_PALETTES[RENDER.cityBiome];
  res.foliageMat.color.setHex(pal.foliageBase);
}

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, boxes: BoxInstance[]) {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, boxes.length));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pitch = new THREE.Quaternion();
  const right = new THREE.Vector3(1, 0, 0);
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  boxes.forEach((b, i) => {
    q.setFromAxisAngle(up, b.yaw);
    if (b.pitch) q.multiply(pitch.setFromAxisAngle(right, b.pitch));
    mesh.setMatrixAt(i, m.compose(p.set(b.x, b.y, b.z), q, s.set(b.sx, b.sy, b.sz)));
    if (b.color) mesh.setColorAt(i, b.color);
  });
  mesh.count = boxes.length;
  mesh.computeBoundingSphere();
  return mesh;
}

/** Assembles a complete `CityBatches` into a render-ready `THREE.Group` with telemetry counts. */
export function assembleCityGroup(
  batches: CityBatches,
  res: CityKitResources,
  extraMeshes: THREE.Object3D[] = [],
  extraCounts: Record<string, number> = {},
) {
  const group = new THREE.Group();
  group.name = 'city';

  for (const obj of extraMeshes) group.add(obj);

  if (batches.buildings.length) {
    group.add(spatialChunkInstanced(batches.buildings, sub =>
      instanced(createBuildingBoxGeometry(sub.map(b => b.style)), res.materials.facade, sub)));
  }
  if (batches.chamfered.length) {
    group.add(spatialChunkInstanced(batches.chamfered, sub =>
      instanced(createChamferedBuildingGeometry(sub.map(b => b.style)), res.materials.facade, sub)));
  }
  if (batches.cylinders.length) {
    group.add(spatialChunkInstanced(batches.cylinders, sub =>
      instanced(createCylinderBuildingGeometry(sub.map(b => b.style)), res.materials.facade, sub)));
  }
  if (batches.tapered.length) {
    group.add(spatialChunkInstanced(batches.tapered, sub =>
      instanced(createTaperedBuildingGeometry(sub.map(b => b.style)), res.materials.facade, sub)));
  }
  if (batches.wedges.length) {
    group.add(spatialChunkInstanced(batches.wedges, sub =>
      instanced(createWedgeBuildingGeometry(sub.map(b => b.style)), res.materials.facade, sub)));
  }
  if (batches.domes.length) {
    group.add(spatialChunkInstanced(batches.domes, sub =>
      instanced(createDomeGeometry(sub.map(b => b.style)), res.materials.facade, sub)));
  }

  for (const [boxes, geo, mat] of [
    [batches.dark, res.boxGeo, res.materials.dark],
    [batches.trusses, res.trussGeo, res.materials.dark],
    [batches.fins, res.finGeo, res.materials.dark],
    [batches.glow, res.boxGeo, res.materials.glow],
    [batches.pools, res.poolGeo, res.materials.pool],
    [batches.palmTrunks, res.palmTrunkGeo, res.trunkMat],
    [batches.palmCrowns, res.palmCrownGeo, res.foliageMat],
    [batches.treeCrowns, res.treeCrownGeo, res.foliageMat],
    [batches.containers, res.boxGeo, res.containerMat],
    [batches.parkedCars, res.parkedCarGeo, res.parkedCarMat],
  ] as const) {
    if (boxes.length) group.add(spatialChunkInstanced(boxes, sub => instanced(geo, mat, sub)));
  }

  if (batches.roadDecals.length) {
    group.add(spatialChunkInstanced(batches.roadDecals, sub => {
      const dMesh = instanced(
        createRoadDecalGeometry(sub.map(b => b.variant)),
        res.roadDecalMaterial.material,
        sub,
      );
      dMesh.renderOrder = 1;
      return dMesh;
    }));
  }

  if (batches.gantrySigns.length) {
    group.add(spatialChunkInstanced(batches.gantrySigns, sub =>
      instanced(createGantryBoxGeometry(sub.map(b => b.variant)), res.propMaterials.gantrySign, sub)));
  }
  if (batches.signs.length) {
    group.add(spatialChunkInstanced(batches.signs, sub => {
      const sMesh = instanced(createVariantBoxGeometry(sub.map(b => b.variant)), res.propMaterials.streetSign, sub);
      sMesh.renderOrder = 3;
      return sMesh;
    }));
  }
  if (batches.curvedSigns.length) {
    group.add(spatialChunkInstanced(batches.curvedSigns, sub => {
      const cMesh = instanced(createCurvedBillboardGeometry(sub.map(b => b.variant)), res.propMaterials.streetSign, sub);
      cMesh.renderOrder = 3;
      return cMesh;
    }));
  }

  for (const m of batches.customMeshes) group.add(spatialChunkMesh(m));

  group.userData.counts = {
    buildings: batches.buildings.length,
    chamfered: batches.chamfered.length,
    cylinders: batches.cylinders.length,
    tapered: batches.tapered.length,
    wedges: batches.wedges.length,
    domes: batches.domes.length,
    dark: batches.dark.length,
    trusses: batches.trusses.length,
    fins: batches.fins.length,
    glow: batches.glow.length,
    lamps: batches.pools.length,
    gantrySigns: batches.gantrySigns.length,
    signs: batches.signs.length,
    curvedSigns: batches.curvedSigns.length,
    palms: batches.palmCrowns.length,
    trees: batches.treeCrowns.length,
    containers: batches.containers.length,
    roadDecals: batches.roadDecals.length,
    parkedCars: batches.parkedCars.length,
    customMeshes: batches.customMeshes.length,
    ...extraCounts,
  };

  group.traverse(o => {
    if (o instanceof THREE.Mesh) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const opaque = mats.every(m => !m.transparent);
      // Facade shading leaves vertex positions intact for the standard depth pass.
      o.castShadow = o.material === res.materials.facade || opaque;
      o.receiveShadow = opaque;
    }
  });
  return group;
}

/** Disposes all per-build geometries and instanced meshes inside a city group while preserving shared kit resources. */
export function disposeCityGroup(group: THREE.Group, res: CityKitResources) {
  group.traverse(o => {
    if (o instanceof THREE.InstancedMesh) {
      if (!res.sharedGeos.has(o.geometry)) o.geometry.dispose();
      if (o.userData.disposeMaterial && o.material instanceof THREE.Material) o.material.dispose();
      o.dispose();
    } else if (o instanceof THREE.Mesh) {
      if (!res.sharedGeos.has(o.geometry)) o.geometry.dispose();
      if (o.userData.disposeMaterial && o.material instanceof THREE.Material) {
        // Per-build textures owned by the material (e.g. the bay water's ripple normal map).
        if (o.userData.disposeMaps && o.material instanceof THREE.MeshStandardMaterial) {
          o.material.map?.dispose();
          o.material.normalMap?.dispose();
          o.material.roughnessMap?.dispose();
        }
        o.material.dispose();
      }
    }
  });
}
