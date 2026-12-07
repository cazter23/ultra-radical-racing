// Shared network wall, barricade, and elevation structure geometry. Node-safe; ground remains outside Rapier.
import type { NetworkRoute } from './NetworkRoute';
import type { BarrierRun, Vec3 } from './route';

const BARRICADE_THICKNESS = 3.0; // m thick wall box along outward street direction
const BARRICADE_HEIGHT = 4.0; // m above road surface (matches 0011 §2 city barrier collider height)
const BARRICADE_UNDER = 2.0; // m below road surface
const BARRICADE_SIDE_OVERLAP = 0.5; // m overlap past each mouth side into flanking corner barriers

export interface NetworkMeshData {
  vertices: Float32Array;
  indices: Uint32Array;
  /** Underside-only collision: cars supported on top must not meet their own slab. */
  undersideY?: number;
}

/** Closed rectangular loft, with consistent outward winding and optional end caps. */
function loft(rows: Vec3[][], closed: boolean, omitFace = -1): NetworkMeshData {
  const vertices = new Float32Array(rows.flatMap(row => row.flatMap(p => [p.x, p.y, p.z])));
  const indices: number[] = [];
  const center = (row: Vec3[]) => ({
    x: row.reduce((n, p) => n + p.x, 0) / 4,
    y: row.reduce((n, p) => n + p.y, 0) / 4,
    z: row.reduce((n, p) => n + p.z, 0) / 4,
  });
  function face(a: number, b: number, c: number, d: number, inside: Vec3) {
    const point = (i: number) => ({ x: vertices[3*i], y: vertices[3*i+1], z: vertices[3*i+2] });
    const pa = point(a), pb = point(b), pc = point(c), pd = point(d);
    const u = { x: pb.x-pa.x, y: pb.y-pa.y, z: pb.z-pa.z };
    const v = { x: pc.x-pa.x, y: pc.y-pa.y, z: pc.z-pa.z };
    const ex = (pa.x+pb.x+pc.x+pd.x)/4 - inside.x;
    const ey = (pa.y+pb.y+pc.y+pd.y)/4 - inside.y;
    const ez = (pa.z+pb.z+pc.z+pd.z)/4 - inside.z;
    const dot = (u.y*v.z-u.z*v.y)*ex + (u.z*v.x-u.x*v.z)*ey + (u.x*v.y-u.y*v.x)*ez;
    if (dot >= 0) indices.push(a,b,c,a,c,d);
    else indices.push(a,c,b,a,d,c);
  }
  const count = closed ? rows.length : rows.length-1;
  for (let i=0; i<count; i++) {
    const j=(i+1)%rows.length, ci=center(rows[i]), cj=center(rows[j]);
    const inside={ x:(ci.x+cj.x)/2, y:(ci.y+cj.y)/2, z:(ci.z+cj.z)/2 };
    for (let k=0; k<4; k++) {
      if (k !== omitFace) face(i*4+k, i*4+(k+1)%4, j*4+(k+1)%4, j*4+k, inside);
    }
  }
  if (!closed) {
    face(0,1,2,3,center(rows[1]));
    const last=(rows.length-1)*4;
    face(last,last+1,last+2,last+3,center(rows[rows.length-2]));
  }
  return { vertices, indices: new Uint32Array(indices) };
}

function barrierMesh(run: BarrierRun): NetworkMeshData {
  return loft(run.points.map(p => {
    const ox=p.x+p.nx*p.thickness, oz=p.z+p.nz*p.thickness;
    return [
      {x:p.x,y:p.y-2,z:p.z}, {x:p.x,y:p.y+p.height,z:p.z},
      {x:ox,y:p.y+p.height,z:oz}, {x:ox,y:p.y-2,z:oz},
    ];
  }), run.closed);
}

/** Barrier-run wall colliders (open runs are capped cleanly at junction mouths). */
export function buildNetworkBarrierMeshes(route: NetworkRoute): NetworkMeshData[] {
  return route.barriers.map(barrierMesh);
}

/** Recessed static barricade collider boxes for every BlockedSideStreet (WALL_GROUPS). */
export function buildNetworkBarricades(route: NetworkRoute): NetworkMeshData[] {
  const result: NetworkMeshData[] = [];
  for (const junc of route.junctions) {
    for (const arm of junc.blockedArms) {
      const dl = Math.hypot(arm.dirXZ[0], arm.dirXZ[1]) || 1;
      const dx = arm.dirXZ[0] / dl;
      const dz = arm.dirXZ[1] / dl;
      const rx = -dz;
      const rz = dx;
      const ox = arm.origin[0];
      const oz = arm.origin[2];
      const d0 = arm.barricadeSetback;
      const d1 = d0 + BARRICADE_THICKNESS;
      const halfSpan = arm.width * 0.5 + BARRICADE_SIDE_OVERLAP;
      const y0 = junc.y - BARRICADE_UNDER;
      const y1 = junc.y + BARRICADE_HEIGHT;

      const row = (lat: number): Vec3[] => [
        { x: ox + dx * d0 + rx * lat, y: y0, z: oz + dz * d0 + rz * lat },
        { x: ox + dx * d0 + rx * lat, y: y1, z: oz + dz * d0 + rz * lat },
        { x: ox + dx * d1 + rx * lat, y: y1, z: oz + dz * d1 + rz * lat },
        { x: ox + dx * d1 + rx * lat, y: y0, z: oz + dz * d1 + rz * lat },
      ];
      result.push(loft([row(-halfSpan), row(halfSpan)], false));
    }
  }
  return result;
}

/** All static wall-group colliders for PhysicsWorld: barrier runs + recessed blocked-street barricades. */
export function buildNetworkWalls(route: NetworkRoute): NetworkMeshData[] {
  const walls = buildNetworkBarrierMeshes(route);
  if (route.junctions.length === 0) return walls;
  return [...walls, ...buildNetworkBarricades(route)];
}

/** Visible slabs and solid piers. The road surface itself is never a wall collider. */
export function buildNetworkStructures(route: NetworkRoute): NetworkMeshData[] {
  const result: NetworkMeshData[]=[];
  const emitted=new Set<string>();
  for (const occurrence of route.occurrences) {
    if (emitted.has(occurrence.edgeId)) continue;
    emitted.add(occurrence.edgeId);
    const edge=route.definition.edges.find(e => e.id===occurrence.edgeId)!;
    const thickness=edge.slabThickness ?? 0;
    if (thickness<=0) continue;
    const rows: Vec3[][]=[];
    for (let k=0; k<=occurrence.segmentCount; k++) {
      const i=(occurrence.firstSegment+k)%route.n;
      const rx=-route.planTz[i], rz=route.planTx[i];
      const l=route.leftBarrierOffsets[i], r=route.rightBarrierOffsets[i];
      const x=route.px[i], y=route.py[i], z=route.pz[i];
      rows.push([
        {x:x+rx*l,y,z:z+rz*l}, {x:x+rx*r,y,z:z+rz*r},
        {x:x+rx*r,y:y-thickness,z:z+rz*r}, {x:x+rx*l,y:y-thickness,z:z+rz*l},
      ]);
    }
    // The road ribbon supplies the top face; duplicating it causes depth fighting.
    result.push(loft(rows,false,0));
    for (const pier of edge.piers ?? []) {
      const radius=pier.radius ?? 1;
      const y=rows[0][0].y-thickness;
      const corners=[[-radius,-radius],[radius,-radius],[radius,radius],[-radius,radius]];
      result.push(loft([0,y].map(height => corners.map(([dx,dz]) =>
        ({x:pier.x+dx,y:height,z:pier.z+dz}))),false));
    }
  }
  return result;
}

/**
 * Slabs expose only their underside to bodies; the paved top belongs to the ground controller.
 * On city/junction routes (or when `visualOnlyStructures: true`), piers and undersides are visual-only
 * per C1A-DESIGN §2.1 & owner decision, eliminating per-step `undersideHooks` overhead.
 */
export function buildNetworkStructureColliders(route: NetworkRoute): NetworkMeshData[] {
  const visualOnly = route.definition.visualOnlyStructures ?? (route.junctions.length > 0);
  if (visualOnly) return [];

  const visible=buildNetworkStructures(route);
  const result: NetworkMeshData[]=[];
  let cursor=0;
  const emitted=new Set<string>();
  for (const occurrence of route.occurrences) {
    if (emitted.has(occurrence.edgeId)) continue;
    emitted.add(occurrence.edgeId);
    const edge=route.definition.edges.find(e => e.id===occurrence.edgeId)!;
    if (!(edge.slabThickness && edge.slabThickness>0)) continue;
    const slab=visible[cursor++];
    const indices: number[]=[];
    // Loft corner 2..3 is the downward-facing bottom of each slab row.
    for (let k=0;k<occurrence.segmentCount;k++) {
      const a=k*4+2,b=k*4+3,c=(k+1)*4+3,d=(k+1)*4+2;
      indices.push(a,b,c,a,c,d);
    }
    let undersideY = Infinity;
    for (let i = 7; i < slab.vertices.length; i += 12) undersideY = Math.min(undersideY, slab.vertices[i]);
    result.push({ vertices: slab.vertices, indices: new Uint32Array(indices), undersideY });
    for (const _pier of edge.piers ?? []) {
      const pier = visible[cursor++];
      result.push({ ...pier, undersideY });
    }
  }
  return result;
}
