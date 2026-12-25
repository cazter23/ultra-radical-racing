// Node-safe spatial chunking helpers for static BufferGeometry meshes and InstancedMesh batches.
// Splits world-spanning geometry into localized XZ sectors so Three.js frustum culling and the
// 180 m sun shadow box skip off-screen and out-of-range triangles with 100% pixel-identical output.
import * as THREE from 'three';

const DEFAULT_CELL_SIZE = 240; // m: balances culling granularity against draw-call overhead
const DEFAULT_MIN_TRIS = 12_000;
const DEFAULT_MIN_RADIUS = 180; // m: matches the sun shadow camera's 90 m half-extent
const DEFAULT_MIN_INSTANCES = 48;
const DEFAULT_MIN_SPAN = 260; // m

function cellKey(cx: number, cz: number): number {
  return (cx + 32768) * 65536 + (cz + 32768);
}

function triangleCount(geo: THREE.BufferGeometry): number {
  if (geo.index) return Math.floor(geo.index.count / 3);
  const pos = geo.attributes.position;
  return pos ? Math.floor(pos.count / 3) : 0;
}

/**
 * Splits a large static `THREE.Mesh` into XZ spatial sector meshes sharing the original material.
 * Returns `mesh` unchanged when below triangle/radius thresholds or when all triangles land in one cell.
 * Preserves all vertex attributes, shadow/render flags, `onBeforeRender`, and single material disposal.
 */
export function spatialChunkMesh(
  mesh: THREE.Mesh,
  cellSize = DEFAULT_CELL_SIZE,
  minTris = DEFAULT_MIN_TRIS,
  minRadius = DEFAULT_MIN_RADIUS,
): THREE.Object3D {
  const geo = mesh.geometry;
  const pos = geo.attributes.position;
  if (!pos) return mesh;
  const tris = triangleCount(geo);
  if (tris < minTris) return mesh;

  if (!geo.boundingSphere) geo.computeBoundingSphere();
  if (!geo.boundingSphere || geo.boundingSphere.radius < minRadius) return mesh;

  // Multi-material geometry groups are rare here; keep them unsplit to avoid complex group remapping.
  if (Array.isArray(mesh.material) || geo.groups.length > 0) return mesh;

  const index = geo.index;
  const invCell = 1 / cellSize;
  const buckets = new Map<number, number[]>();

  for (let t = 0; t < tris; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    const cx = (pos.getX(i0) + pos.getX(i1) + pos.getX(i2)) / 3;
    const cz = (pos.getZ(i0) + pos.getZ(i1) + pos.getZ(i2)) / 3;
    const key = cellKey(Math.floor(cx * invCell), Math.floor(cz * invCell));
    let list = buckets.get(key);
    if (!list) buckets.set(key, (list = []));
    list.push(i0, i1, i2);
  }

  if (buckets.size <= 1) return mesh;

  const attrEntries = Object.entries(geo.attributes) as [string, THREE.BufferAttribute][];
  const vertCount = pos.count;
  const remap = new Int32Array(vertCount).fill(-1);
  const usedVerts: number[] = [];

  const group = new THREE.Group();
  group.name = mesh.name;
  group.position.copy(mesh.position);
  group.rotation.copy(mesh.rotation);
  group.scale.copy(mesh.scale);
  group.visible = mesh.visible;
  if (mesh.userData.noShadowCast) group.userData.noShadowCast = true;

  const hadDisposeMat = Boolean(mesh.userData.disposeMaterial);
  const hadDisposeMaps = Boolean(mesh.userData.disposeMaps);

  let chunkIdx = 0;
  for (const triIndices of buckets.values()) {
    usedVerts.length = 0;
    const outIdx = new Uint32Array(triIndices.length);
    for (let k = 0; k < triIndices.length; k++) {
      const oldV = triIndices[k];
      let newV = remap[oldV];
      if (newV < 0) {
        newV = usedVerts.length;
        remap[oldV] = newV;
        usedVerts.push(oldV);
      }
      outIdx[k] = newV;
    }

    const nVerts = usedVerts.length;
    const chunkGeo = new THREE.BufferGeometry();
    for (const [name, attr] of attrEntries) {
      const itemSize = attr.itemSize;
      const src = attr.array;
      const Ctor = src.constructor as new (len: number) => THREE.TypedArray;
      const dst = new Ctor(nVerts * itemSize);
      for (let v = 0; v < nVerts; v++) {
        const sOff = usedVerts[v] * itemSize;
        const dOff = v * itemSize;
        for (let c = 0; c < itemSize; c++) dst[dOff + c] = src[sOff + c];
      }
      chunkGeo.setAttribute(name, new THREE.BufferAttribute(dst, itemSize, attr.normalized));
    }

    if (nVerts <= 65535) {
      chunkGeo.setIndex(new THREE.BufferAttribute(new Uint16Array(outIdx), 1));
    } else {
      chunkGeo.setIndex(new THREE.BufferAttribute(outIdx, 1));
    }
    chunkGeo.computeBoundingSphere();

    // Reset only touched remap entries (O(nVerts) instead of O(vertCount)).
    for (let v = 0; v < nVerts; v++) remap[usedVerts[v]] = -1;

    const chunk = new THREE.Mesh(chunkGeo, mesh.material);
    chunk.name = mesh.name ? `${mesh.name}#${chunkIdx}` : `chunk#${chunkIdx}`;
    chunk.castShadow = mesh.castShadow;
    chunk.receiveShadow = mesh.receiveShadow;
    chunk.renderOrder = mesh.renderOrder;
    chunk.frustumCulled = mesh.frustumCulled;
    chunk.layers.mask = mesh.layers.mask;
    if (mesh.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) {
      chunk.onBeforeRender = mesh.onBeforeRender;
    }
    if (mesh.userData.noShadowCast) chunk.userData.noShadowCast = true;
    // Only chunk 0 owns material/map disposal so shared materials & reference-counted atlases release once.
    if (chunkIdx === 0) {
      if (hadDisposeMat) chunk.userData.disposeMaterial = true;
      if (hadDisposeMaps) chunk.userData.disposeMaps = true;
    }
    group.add(chunk);
    chunkIdx++;
  }

  if (!geo.userData?.appLifetime) geo.dispose();
  return group;
}

/**
 * Partitions an array of positioned instances into XZ spatial sectors so each sector gets its own
 * tightly bounded `InstancedMesh` for frustum and sun-shadow culling.
 */
export function spatialChunkInstanced<T extends { x: number; z: number }>(
  items: readonly T[],
  buildChunk: (subset: T[]) => THREE.InstancedMesh,
  cellSize = DEFAULT_CELL_SIZE,
  minCount = DEFAULT_MIN_INSTANCES,
  minSpan = DEFAULT_MIN_SPAN,
): THREE.Object3D {
  if (items.length < minCount) return buildChunk(items as T[]);

  let minX = Infinity, maxX = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < items.length; i++) {
    const { x, z } = items[i];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  if (Math.max(maxX - minX, maxZ - minZ) < minSpan) return buildChunk(items as T[]);

  const invCell = 1 / cellSize;
  const buckets = new Map<number, T[]>();
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const key = cellKey(Math.floor(item.x * invCell), Math.floor(item.z * invCell));
    let list = buckets.get(key);
    if (!list) buckets.set(key, (list = []));
    list.push(item);
  }
  if (buckets.size <= 1) return buildChunk(items as T[]);

  const group = new THREE.Group();
  for (const subset of buckets.values()) {
    group.add(buildChunk(subset));
  }
  return group;
}

/** Spatially chunks heavy static road/barrier children inside a road group in place. */
export function spatialChunkRoadGroup(group: THREE.Group, cellSize = DEFAULT_CELL_SIZE): void {
  const children = [...group.children];
  for (const child of children) {
    if (!(child instanceof THREE.Mesh) || child instanceof THREE.InstancedMesh) continue;
    const chunked = spatialChunkMesh(child, cellSize);
    if (chunked !== child) {
      group.remove(child);
      group.add(chunked);
    }
  }
}
