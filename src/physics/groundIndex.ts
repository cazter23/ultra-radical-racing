// Node-safe, setup-built XZ acceleration grid. Queries use only f64 arithmetic and allocate nothing.
const CELL_SIZE = 8; // metres
const MAX_GRID_CELLS = 16; // large triangles (notably the world floor) bypass the grid
const EDGE_EPS = 1e-10; // dimensionless barycentric edge inclusion, never a height/normal tolerance

/** Caller-owned result; misses leave every field untouched. */
export interface GroundHit { y: number; nx: number; ny: number; nz: number }

interface Triangle {
  index: number;
  ax: number; ay: number; az: number;
  ux: number; uz: number; vx: number; vz: number; invDet: number;
  nx: number; ny: number; nz: number;
}

export class GroundIndex {
  private readonly cells = new Map<number, Map<number, Triangle[]>>();
  private readonly always: Triangle[] = [];
  private nextTriangle = 0;
  private maxY = -Infinity;
  private minY = Infinity;

  /** Copies the f32 vertex values into owned triangle records; all grid allocation happens here. */
  addGround(vertices: Float32Array, indices: Uint32Array): void {
    for (let i = 0; i < indices.length; i += 3) {
      const index = this.nextTriangle++;
      const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
      const ax = vertices[a], ay = vertices[a + 1], az = vertices[a + 2];
      const ux = vertices[b] - ax, uy = vertices[b + 1] - ay, uz = vertices[b + 2] - az;
      const vx = vertices[c] - ax, vy = vertices[c + 1] - ay, vz = vertices[c + 2] - az;
      const det = ux * vz - uz * vx;
      if (det === 0) continue; // degenerate or vertical: no XZ area to support a downward probe
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const length = Math.hypot(nx, ny, nz) * (ny < 0 ? -1 : 1);
      nx = nx / length || 0;
      ny /= length;
      nz = nz / length || 0;
      // Conservative ceiling, including the barycentric fringe and f64 arithmetic rounding.
      // Exactly zero for an all-y=0 mesh, so the first hit in index order can end that query.
      const fringe = (Math.abs(uy) + Math.abs(vy)) * EDGE_EPS
        + (Math.abs(ay) + Math.abs(uy) + Math.abs(vy)) * Number.EPSILON * 8;
      const ceiling = Math.max(ay, vertices[b + 1], vertices[c + 1]) + fringe;
      const floorBound = Math.min(ay, vertices[b + 1], vertices[c + 1]) - fringe;
      this.maxY = Math.max(this.maxY, ceiling);
      this.minY = Math.min(this.minY, floorBound);
      const triangle: Triangle = { index, ax, ay, az, ux, uz, vx, vz, invDet: 1 / det, nx, ny, nz };
      // Include the tiny barycentric fringe even when an edge falls exactly on a cell boundary.
      const padX = (Math.abs(ux) + Math.abs(vx)) * EDGE_EPS;
      const padZ = (Math.abs(uz) + Math.abs(vz)) * EDGE_EPS;
      const x0 = Math.floor((Math.min(ax, vertices[b], vertices[c]) - padX) / CELL_SIZE);
      const x1 = Math.floor((Math.max(ax, vertices[b], vertices[c]) + padX) / CELL_SIZE);
      const z0 = Math.floor((Math.min(az, vertices[b + 2], vertices[c + 2]) - padZ) / CELL_SIZE);
      const z1 = Math.floor((Math.max(az, vertices[b + 2], vertices[c + 2]) + padZ) / CELL_SIZE);
      if ((x1 - x0 + 1) * (z1 - z0 + 1) > MAX_GRID_CELLS) {
        this.always.push(triangle);
        continue;
      }
      for (let x = x0; x <= x1; x++) {
        let column = this.cells.get(x);
        if (!column) this.cells.set(x, column = new Map());
        for (let z = z0; z <= z1; z++) {
          let cell = column.get(z);
          if (!cell) column.set(z, cell = []);
          cell.push(triangle);
        }
      }
    }
  }

  /** Highest containing surface in the closed vertical interval, ties by global triangle index. */
  groundBelow(x: number, yTop: number, z: number, maxDrop: number, out: GroundHit): boolean {
    const cell = this.cells.get(Math.floor(x / CELL_SIZE))?.get(Math.floor(z / CELL_SIZE));
    let best: Triangle | undefined;
    let bestY = -Infinity;
    const bottom = yTop - maxDrop;
    // Both lists were filled in global triangle order. Merge without a temporary array.
    let local = 0, large = 0;
    while ((cell && local < cell.length) || large < this.always.length) {
      const a = cell?.[local], b = this.always[large];
      const t = a && (!b || a.index < b.index) ? (local++, a) : (large++, b);
      const dx = x - t.ax, dz = z - t.az;
      const u = (dx * t.vz - dz * t.vx) * t.invDet;
      const v = (t.ux * dz - t.uz * dx) * t.invDet;
      if (u < -EDGE_EPS || v < -EDGE_EPS || u + v > 1 + EDGE_EPS) continue;
      const y = t.ay - (t.nx * dx + t.nz * dz) / t.ny;
      if (y < bottom || y > yTop) continue;
      if (!best || y > bestY || (y === bestY && t.index < best.index)) {
        best = t;
        bestY = y;
        // No later triangle can be higher or win the equal-height tie.
        if (y === yTop || y === this.maxY) break;
      }
    }
    if (!best) return false;
    out.y = bestY || 0;
    out.nx = best.nx;
    out.ny = best.ny;
    out.nz = best.nz;
    return true;
  }

  private containsBelow(list: readonly Triangle[] | undefined, x: number, maxY: number, z: number): boolean {
    if (!list) return false;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      const dx = x - t.ax, dz = z - t.az;
      const u = (dx * t.vz - dz * t.vx) * t.invDet;
      const v = (t.ux * dz - t.uz * dx) * t.invDet;
      if (u < -EDGE_EPS || v < -EDGE_EPS || u + v > 1 + EDGE_EPS) continue;
      if (t.ay - (t.nx * dx + t.nz * dz) / t.ny < maxY) return true;
    }
    return false;
  }

  /** True if any containing triangle at (x, z) lies strictly below `maxY`. */
  hasSurfaceBelow(x: number, maxY: number, z: number): boolean {
    if (this.minY >= maxY) return false;
    const cell = this.cells.get(Math.floor(x / CELL_SIZE))?.get(Math.floor(z / CELL_SIZE));
    return this.containsBelow(cell, x, maxY, z) || this.containsBelow(this.always, x, maxY, z);
  }
}
