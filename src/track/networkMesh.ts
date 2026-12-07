// Functional network fixture renderer, independent of the flat track's styling.
import * as THREE from 'three';
import type { CompiledEdge, NetworkRoute } from './NetworkRoute';
import { buildRouteGroundMesh } from './routeGround';
import {
  buildNetworkBarrierMeshes, buildNetworkBarricades, buildNetworkStructures,
  type NetworkMeshData,
} from './networkGeometry';
import { buildNetworkCityMesh } from './networkCityMesh';
import { setTrackMaterialRefs } from './streetStyle';
import { createSection } from './route';

export { buildNetworkCityMesh, getBlockedBarricadePlacements, type BlockedBarricadePlacement, type NetworkCityMeshOptions } from './networkCityMesh';

function mesh(data: NetworkMeshData, material: THREE.Material) {
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(data.vertices,3));
  geometry.setIndex(new THREE.BufferAttribute(data.indices,1));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry,material);
}

function mergeGeometries(geos: THREE.BufferGeometry[]): NetworkMeshData | null {
  if (geos.length === 0) return null;
  const positions: number[] = [];
  const indices: number[] = [];
  for (const geometry of geos) {
    const base = positions.length / 3;
    positions.push(...geometry.getAttribute('position').array);
    for (const i of geometry.index!.array) indices.push(base + i);
    geometry.dispose();
  }
  return { vertices: new Float32Array(positions), indices: new Uint32Array(indices) };
}

/** Builds a visual asphalt extension behind the blocked-arm ground apron for clean sightlines. */
function buildBlockedVisualStubs(route: NetworkRoute): NetworkMeshData | null {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const junc of route.junctions) {
    for (const arm of junc.blockedArms) {
      const apronDepth = arm.barricadeSetback + 2.0;
      if (arm.visualLength <= apronDepth + 0.05) continue;
      const dl = Math.hypot(arm.dirXZ[0], arm.dirXZ[1]) || 1;
      const dx = arm.dirXZ[0] / dl;
      const dz = arm.dirXZ[1] / dl;
      const rx = -dz;
      const rz = dx;
      const hw = arm.width * 0.5;
      const ox = arm.origin[0];
      const oz = arm.origin[2];
      const d0 = apronDepth;
      const d1 = arm.visualLength;
      const base = positions.length / 3;
      positions.push(
        ox + dx * d0 - rx * hw, junc.y, oz + dz * d0 - rz * hw,
        ox + dx * d0 + rx * hw, junc.y, oz + dz * d0 + rz * hw,
        ox + dx * d1 - rx * hw, junc.y, oz + dz * d1 - rz * hw,
        ox + dx * d1 + rx * hw, junc.y, oz + dz * d1 + rz * hw,
      );
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }
  if (positions.length === 0) return null;
  return { vertices: new Float32Array(positions), indices: new Uint32Array(indices) };
}

/** Builds edge & dashed centre stripes along a single physical edge, honouring barrierGaps. */
function appendEdgeStripes(
  edge: CompiledEdge,
  whiteGeos: THREE.BufferGeometry[],
  yellowGeos: THREE.BufferGeometry[],
): void {
  const sampleEdgeAtU = (u: number) => {
    const cu = Math.min(edge.length, Math.max(0, u));
    let lo = 0, hi = edge.sampleCount - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1;
      if (edge.sampleU[mid] <= cu) lo = mid;
      else hi = mid;
    }
    const span = edge.sampleU[hi] - edge.sampleU[lo];
    const f = span > 1e-12 ? (cu - edge.sampleU[lo]) / span : 0;
    const x = edge.px[lo] + (edge.px[hi] - edge.px[lo]) * f;
    const y = edge.py[lo] + (edge.py[hi] - edge.py[lo]) * f;
    const z = edge.pz[lo] + (edge.pz[hi] - edge.pz[lo]) * f;
    let tx = edge.planTx[lo] + (edge.planTx[hi] - edge.planTx[lo]) * f;
    let tz = edge.planTz[lo] + (edge.planTz[hi] - edge.planTz[lo]) * f;
    const l = Math.hypot(tx, tz) || 1;
    tx /= l; tz /= l;
    const lw = edge.leftWidths[lo] + (edge.leftWidths[hi] - edge.leftWidths[lo]) * f;
    const rw = edge.rightWidths[lo] + (edge.rightWidths[hi] - edge.rightWidths[lo]) * f;
    return { x, y, z, tx, tz, lw, rw };
  };

  const makeStripeGeo = (u0: number, u1: number, offsetFn: (p: ReturnType<typeof sampleEdgeAtU>) => number, width: number) => {
    const vertices: number[] = [];
    const indices: number[] = [];
    const steps = Math.max(1, Math.ceil((u1 - u0) / 0.5));
    for (let k = 0; k <= steps; k++) {
      const p = sampleEdgeAtU(u0 + ((u1 - u0) * k) / steps);
      const lat = offsetFn(p);
      for (const side of [-1, 1]) {
        const d = lat + (side * width) / 2;
        vertices.push(p.x - p.tz * d, p.y + 0.025, p.z + p.tx * d);
      }
      if (k < steps) {
        const a = k * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vertices), 3));
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(indices), 1));
    return geo;
  };

  // Edge lines break cleanly across barrierGaps on each side.
  for (const side of [-1, 1] as const) {
    const gaps = edge.barrierGaps
      .filter(g => g.side === side)
      .sort((a, b) => a.startU - b.startU);
    let cursor = 0;
    for (const g of gaps) {
      if (g.startU > cursor + 0.05) {
        whiteGeos.push(makeStripeGeo(cursor, g.startU, p => (side === -1 ? -p.lw + 0.2 : p.rw - 0.2), 0.13));
      }
      cursor = Math.max(cursor, g.endU);
    }
    if (edge.length > cursor + 0.05) {
      whiteGeos.push(makeStripeGeo(cursor, edge.length, p => (side === -1 ? -p.lw + 0.2 : p.rw - 0.2), 0.13));
    }
  }

  for (let u = 0; u < edge.length; u += 12) {
    const endU = Math.min(u + 5, edge.length);
    if (endU - u > 0.2) yellowGeos.push(makeStripeGeo(u, endU, () => 0, 0.16));
  }
}

export function buildNetworkMesh(route: NetworkRoute): THREE.Group {
  if (route.definition.presentation === 'city') {
    // C1a-5: every 'city' route gets the city pack (render/networkDecor.ts) through the city build, which
    // places real barricade sets on each blocked-street collider face and the viaduct kit (box girders,
    // hammerhead piers, abutments, retaining walls), so the placeholders are off.
    return buildNetworkCityMesh(route, { placeholderBarricades: false, placeholderViaducts: false });
  }
  setTrackMaterialRefs(null);
  const group=new THREE.Group();
  const uniqueRouteEdges = new Set(route.occurrences.map(o => o.edgeId));
  const isSimpleFixture = route.junctions.length === 0 && route.compiledEdges.length === uniqueRouteEdges.size;

  group.name = isSimpleFixture ? 'elevation-fixture' : 'network-fixture';
  const asphalt=new THREE.MeshStandardMaterial({color:0x293340,roughness:0.95,side:THREE.DoubleSide});
  const concrete=new THREE.MeshStandardMaterial({color:0x8896a7,roughness:0.9});
  const white=new THREE.MeshBasicMaterial({color:0xd7e8ee,side:THREE.DoubleSide});
  const yellow=new THREE.MeshBasicMaterial({color:0xffc83f,side:THREE.DoubleSide});

  group.add(mesh(buildRouteGroundMesh(route),asphalt));
  for (const data of buildNetworkBarrierMeshes(route)) group.add(mesh(data,concrete));
  for (const data of buildNetworkStructures(route)) group.add(mesh(data,concrete));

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

  if (isSimpleFixture) {
    // Preserve exact elevation fixture mesh geometry and child order.
    stripe(0,route.length,p=>-p.leftWidth+0.2,0.13,white);
    stripe(0,route.length,p=>p.rightWidth-0.2,0.13,white);
    const dashes: THREE.BufferGeometry[]=[];
    for (let s=0;s<route.length;s+=12) {
      const before=group.children.length;
      stripe(s,Math.min(s+5,route.length),()=>0,0.16,yellow);
      const dash=group.children[before] as THREE.Mesh;
      dashes.push(dash.geometry);
      group.remove(dash);
    }
    const mergedDashes = mergeGeometries(dashes);
    if (mergedDashes) group.add(mesh(mergedDashes, yellow));
    stripe(route.startS-0.4,route.startS+0.4,()=>0,13.5,white);
    return group;
  }

  // Extended fixture view: barricade boxes, visual blocked-street stubs, and per-edge stripes (including off-route).
  const barricadeMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.85 });
  for (const data of buildNetworkBarricades(route)) group.add(mesh(data, barricadeMat));
  const stubs = buildBlockedVisualStubs(route);
  if (stubs) group.add(mesh(stubs, asphalt));

  const internalVia = new Set(route.junctions.flatMap(j => j.internalViaEdgeIds));
  const whiteGeos: THREE.BufferGeometry[] = [];
  const yellowGeos: THREE.BufferGeometry[] = [];
  for (const edge of route.compiledEdges) {
    if (internalVia.has(edge.id)) continue;
    appendEdgeStripes(edge, whiteGeos, yellowGeos);
  }
  const mergedWhite = mergeGeometries(whiteGeos);
  if (mergedWhite) group.add(mesh(mergedWhite, white));
  const mergedYellow = mergeGeometries(yellowGeos);
  if (mergedYellow) group.add(mesh(mergedYellow, yellow));
  stripe(route.startS - 0.4, route.startS + 0.4, () => 0, 13.5, white);
  return group;
}
