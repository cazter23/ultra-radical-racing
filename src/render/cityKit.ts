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
  createStreetTreeCrownGeometry,
} from './streetscape';

export interface BoxInstance {
  x: number;
  y: number;
  z: number;
  yaw: number;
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
    customMeshes: [],
  };
}

export interface CityKitResources {
  materials: BuildingMaterials;
  propMaterials: CityPropMaterials;
  trunkMat: THREE.MeshStandardMaterial;
  foliageMat: THREE.MeshStandardMaterial;
  containerMat: THREE.MeshStandardMaterial;
  boxGeo: THREE.BufferGeometry;
  poolGeo: THREE.BufferGeometry;
  trussGeo: THREE.BufferGeometry;
  finGeo: THREE.BufferGeometry;
  palmTrunkGeo: THREE.BufferGeometry;
  palmCrownGeo: THREE.BufferGeometry;
  treeCrownGeo: THREE.BufferGeometry;
  sharedGeos: Set<THREE.BufferGeometry>;
  dispose(): void;
}

export function createCityKitResources(biome: BiomeThemeId = RENDER.cityBiome): CityKitResources {
  const materials = createBuildingMaterials(biome);
  const propMaterials = createCityPropMaterials();
  const pal = BIOME_PALETTES[biome];

  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x7d6b59,
    roughness: 0.9,
    metalness: 0.02,
  });
  const foliageMat = new THREE.MeshStandardMaterial({
    color: pal.foliageBase,
    roughness: 0.78,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const containerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.52,
    metalness: 0.35,
  });

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const poolGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const trussGeo = createTrussBayGeometry();
  const finGeo = createFinCrownGeometry();
  const palmTrunkGeo = createPalmTrunkGeometry();
  const palmCrownGeo = createPalmCrownGeometry();
  const treeCrownGeo = createStreetTreeCrownGeometry();

  const sharedGeos = new Set<THREE.BufferGeometry>([
    boxGeo,
    poolGeo,
    trussGeo,
    finGeo,
    palmTrunkGeo,
    palmCrownGeo,
    treeCrownGeo,
  ]);

  return {
    materials,
    propMaterials,
    trunkMat,
    foliageMat,
    containerMat,
    boxGeo,
    poolGeo,
    trussGeo,
    finGeo,
    palmTrunkGeo,
    palmCrownGeo,
    treeCrownGeo,
    sharedGeos,
    dispose() {
      materials.dispose();
      propMaterials.dispose();
      trunkMat.dispose();
      foliageMat.dispose();
      containerMat.dispose();
      for (const g of sharedGeos) g.dispose();
    },
  };
}

export function updateCityKitMaterials(res: CityKitResources) {
  updateBuildingMaterials(res.materials);
  updateCityPropMaterials(res.propMaterials);
  const pal = BIOME_PALETTES[RENDER.cityBiome];
  res.foliageMat.color.setHex(pal.foliageBase);
}

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, boxes: BoxInstance[]) {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, boxes.length));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  boxes.forEach((b, i) => {
    q.setFromAxisAngle(up, b.yaw);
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
    group.add(instanced(createBuildingBoxGeometry(batches.buildings.map(b => b.style)), res.materials.facade, batches.buildings));
  }
  if (batches.chamfered.length) {
    group.add(instanced(createChamferedBuildingGeometry(batches.chamfered.map(b => b.style)), res.materials.facade, batches.chamfered));
  }
  if (batches.cylinders.length) {
    group.add(instanced(createCylinderBuildingGeometry(batches.cylinders.map(b => b.style)), res.materials.facade, batches.cylinders));
  }
  if (batches.tapered.length) {
    group.add(instanced(createTaperedBuildingGeometry(batches.tapered.map(b => b.style)), res.materials.facade, batches.tapered));
  }
  if (batches.wedges.length) {
    group.add(instanced(createWedgeBuildingGeometry(batches.wedges.map(b => b.style)), res.materials.facade, batches.wedges));
  }
  if (batches.domes.length) {
    group.add(instanced(createDomeGeometry(batches.domes.map(b => b.style)), res.materials.facade, batches.domes));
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
  ] as const) {
    if (boxes.length) group.add(instanced(geo, mat, boxes));
  }

  if (batches.gantrySigns.length) {
    group.add(instanced(createGantryBoxGeometry(batches.gantrySigns.map(b => b.variant)), res.propMaterials.gantrySign, batches.gantrySigns));
  }
  if (batches.signs.length) {
    const sMesh = instanced(createVariantBoxGeometry(batches.signs.map(b => b.variant)), res.propMaterials.streetSign, batches.signs);
    sMesh.renderOrder = 3;
    group.add(sMesh);
  }
  if (batches.curvedSigns.length) {
    const cMesh = instanced(createCurvedBillboardGeometry(batches.curvedSigns.map(b => b.variant)), res.propMaterials.streetSign, batches.curvedSigns);
    cMesh.renderOrder = 3;
    group.add(cMesh);
  }

  for (const m of batches.customMeshes) group.add(m);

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
    customMeshes: batches.customMeshes.length,
    ...extraCounts,
  };

  return group;
}

/** Disposes all per-build geometries and instanced meshes inside a city group while preserving shared kit resources. */
export function disposeCityGroup(group: THREE.Group, res: CityKitResources) {
  group.traverse(o => {
    if (o instanceof THREE.InstancedMesh) {
      if (!res.sharedGeos.has(o.geometry)) o.geometry.dispose();
      o.dispose();
    } else if (o instanceof THREE.Mesh) {
      if (!res.sharedGeos.has(o.geometry)) o.geometry.dispose();
      if (o.userData.disposeMaterial && o.material instanceof THREE.Material) {
        o.material.dispose();
      }
    }
  });
}
