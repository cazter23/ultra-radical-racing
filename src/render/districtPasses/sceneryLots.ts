import type { NetworkRoute } from '../../track/NetworkRoute';
import type { NetworkCityPlan } from '../cityPlan';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';

// A local 2 m occupancy map. Broad zoning exclusions are intentionally absent here.
// Protect actual structures, both branches of each road, and the authored view corridors.
const width = 1024;
const cell = (v: number) => Math.floor(v / 2) + width / 2;

export class SceneryLots {
  private occupied = new Uint8Array(width * width);
  private samples: {x:number; z:number}[] = [];

  constructor(route: NetworkRoute, h: Harbour, plan?: NetworkCityPlan) {
    h.visitFootprints((a,b,c,d) => this.block(a,b,c,d));
    if (plan) {
      for (const {footprint:f} of [...plan.buildings, ...plan.landmarks]) {
        const w = Math.abs(f.ax)*f.hu + Math.abs(f.az)*f.hv;
        const d = Math.abs(f.az)*f.hu + Math.abs(f.ax)*f.hv;
        this.block(f.cx-w,f.cz-d,f.cx+w,f.cz+d);
      }
      for (const p of [...plan.lamps,...plan.props]) this.block(p.x-1,p.z-1,p.x+1,p.z+1);
    }
    for (const j of route.definition.junctions ?? []) for (const a of j.blockedArms ?? []) {
      const r=a.width/2+2;
      for (let u=0; u<=a.visualLength; u+=3) {
        const x=a.origin[0]+u*a.dirXZ[0], z=a.origin[2]+u*a.dirXZ[1];
        this.block(x-r,z-r,x+r,z+r);
      }
    }
    for (const e of route.compiledEdges) {
      for (let i=0; i<=Math.ceil(e.length/4); i++) {
        const f = edgeFrame(e, Math.min(i*4,e.length), 0, 0);
        const r = Math.max(f.leftOuter,f.rightOuter)+4;
        this.block(f.x-r,f.z-r,f.x+r,f.z+r);
        if (i%3===0) this.samples.push({x:f.x,z:f.z});
      }
    }
  }

  block(x0:number,z0:number,x1:number,z1:number) {
    const left = Math.max(0,cell(x0)), right = Math.min(width,cell(x1)+1);
    if (left>=right) return;
    const end = Math.min(width,cell(z1)+1);
    for (let j=Math.max(0,cell(z0)); j<end; j++) this.occupied.fill(1,j*width+left,j*width+right);
  }

  // Clip a projected triangle to each 2 m strip. A long diagonal hillside
  // should reserve the slope itself without swallowing the adjacent yard.
  blockTriangle(x:number,z:number,u:number,v:number,a:number,c:number) {
    const first=Math.min(z,v,c), last=Math.max(z,v,c);
    let left:number, right:number;
    function segment(x0:number,z0:number,x1:number,z1:number,y:number) {
      if (y>Math.max(z0,z1) || y+2<Math.min(z0,z1)) return;
      if (z0===z1) {
        left=Math.min(left,x0,x1); right=Math.max(right,x0,x1);
        return;
      }
      const sample=(p:number)=>x0+(x1-x0)*Math.max(0,Math.min(1,(p-z0)/(z1-z0)));
      const lo=sample(y), hi=sample(y+2);
      left=Math.min(left,lo,hi); right=Math.max(right,lo,hi);
    }
    for (let y=Math.floor(first/2)*2;y<=last;y+=2) {
      left=Infinity; right=-Infinity;
      segment(x,z,u,v,y); segment(u,v,a,c,y); segment(a,c,x,z,y);
      if (left<=right) this.block(left,y,right,y);
    }
  }

  free(x:number,z:number,w:number,d:number) {
    const l=cell(x-w), r=cell(x+w), t=cell(z-d), b=cell(z+d);
    if (l<0 || r>=width || t<0 || b>=width) return false;
    for (let j=t;j<=b;j++) for (let i=l;i<=r;i++) if (this.occupied[j*width+i]) return false;
    return true;
  }

  /** Rasterizes an arbitrary 2D XZ polygon (water basin, canal, quarry pit) into the 2 m occupancy grid. */
  blockPolygon(poly: readonly (readonly [number, number])[], pad = 0): void {
    if (poly.length < 3) return;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of poly) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const i0 = Math.max(0, cell(minX - pad));
    const i1 = Math.min(width - 1, cell(maxX + pad));
    const j0 = Math.max(0, cell(minZ - pad));
    const j1 = Math.min(width - 1, cell(maxZ + pad));
    for (let j = j0; j <= j1; j++) {
      const z = (j - width / 2) * 2 + 1;
      for (let i = i0; i <= i1; i++) {
        const x = (i - width / 2) * 2 + 1;
        let inside = false;
        for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
          const [xa, za] = poly[a];
          const [xb, zb] = poly[b];
          if ((za > z) !== (zb > z) && x < ((xb - xa) * (z - za)) / (zb - za) + xa) inside = !inside;
        }
        if (inside) {
          if (pad <= 0) this.occupied[j * width + i] = 1;
          else this.block(x - pad, z - pad, x + pad, z + pad);
        }
      }
    }
  }

  /**
   * Atomically checks and reserves a whole cluster footprint plus an optional access path.
   * Rejects the entire cluster if any part does not fit (never shrinks objects to fit).
   */
  tryReserveCluster(
    cx: number,
    cz: number,
    halfW: number,
    halfD: number,
    accessDir?: readonly [number, number],
    accessLen = 0,
    accessHalfW = 1.5,
  ): boolean {
    if (!this.free(cx, cz, halfW, halfD)) return false;
    if (accessDir && accessLen > 0) {
      const dl = Math.hypot(accessDir[0], accessDir[1]) || 1;
      const dx = accessDir[0] / dl;
      const dz = accessDir[1] / dl;
      for (let u = 2; u <= accessLen; u += 2) {
        if (!this.free(cx + dx * u, cz + dz * u, accessHalfW, accessHalfW)) return false;
      }
    }
    this.block(cx - halfW, cz - halfD, cx + halfW, cz + halfD);
    if (accessDir && accessLen > 0) {
      const dl = Math.hypot(accessDir[0], accessDir[1]) || 1;
      const dx = accessDir[0] / dl;
      const dz = accessDir[1] / dl;
      for (let u = 2; u <= accessLen; u += 2) {
        this.block(cx + dx * u - accessHalfW, cz + dz * u - accessHalfW, cx + dx * u + accessHalfW, cz + dz * u + accessHalfW);
      }
    }
    return true;
  }

  distance(x:number,z:number) {
    let best = Infinity;
    for (const p of this.samples) best = Math.min(best,(x-p.x)**2+(z-p.z)**2);
    return Math.sqrt(best);
  }

  /**
   * Returns the vector from `(x, z)` toward the nearest compiled road sample plus the best-aligned
   * cardinal face (`0: +Z, 1: +X, 2: -Z, 3: -X`) so buildings never clone front doors onto alley sides.
   */
  nearestRoad(x: number, z: number): { dx: number; dz: number; dist: number; yaw: number; faceIndex: 0 | 1 | 2 | 3 } {
    let bestSq = Infinity;
    let bx = 0;
    let bz = 1;
    for (const p of this.samples) {
      const dx = p.x - x;
      const dz = p.z - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestSq) {
        bestSq = d2;
        bx = dx;
        bz = dz;
      }
    }
    const dist = Math.sqrt(bestSq) || 1;
    const dx = bx / dist;
    const dz = bz / dist;
    const faceIndex: 0 | 1 | 2 | 3 =
      Math.abs(dz) >= Math.abs(dx) ? (dz >= 0 ? 0 : 2) : (dx >= 0 ? 1 : 3);
    return { dx, dz, dist, yaw: Math.atan2(dx, dz), faceIndex };
  }

  /**
   * Returns which local cardinal faces (`[+Z, +X, -Z, -X]`, rotated by `yaw`) face a road within
   * `cornerRange` metres. Mid-block buildings get 1 front face; corner lots get 2; deep blocks get 1.
   */
  roadFacingMask(x: number, z: number, yaw = 0, cornerRange = 54): [boolean, boolean, boolean, boolean] {
    const mask: [boolean, boolean, boolean, boolean] = [false, false, false, false];
    const near = this.nearestRoad(x, z);
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    // Transform world vector toward road into building-local XZ (undoing rotationY(yaw)).
    const toLocal = (wx: number, wz: number) => ({
      lx: wx * cos - wz * sin,
      lz: wx * sin + wz * cos,
    });
    const primary = toLocal(near.dx, near.dz);
    const primaryFace = Math.abs(primary.lz) >= Math.abs(primary.lx)
      ? (primary.lz >= 0 ? 0 : 2)
      : (primary.lx >= 0 ? 1 : 3);
    mask[primaryFace] = true;

    // Check if a second perpendicular face also overlooks a road (corner lot).
    const r2 = cornerRange * cornerRange;
    const faceDirs: readonly [number, number][] = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    let bestSecond = -1;
    let bestSecondScore = 0.52;
    for (const p of this.samples) {
      const wx = p.x - x;
      const wz = p.z - z;
      const d2 = wx * wx + wz * wz;
      if (d2 > r2 || d2 < 1) continue;
      const inv = 1 / Math.sqrt(d2);
      const loc = toLocal(wx * inv, wz * inv);
      for (let f = 0; f < 4; f++) {
        if (f === primaryFace || f === ((primaryFace + 2) & 3)) continue;
        const dot = loc.lx * faceDirs[f][0] + loc.lz * faceDirs[f][1];
        if (dot > bestSecondScore) {
          bestSecondScore = dot;
          bestSecond = f;
        }
      }
    }
    if (bestSecond >= 0) mask[bestSecond] = true;
    return mask;
  }
}
