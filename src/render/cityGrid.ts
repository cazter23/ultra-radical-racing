// Occupancy grid shared by the flat city placer (city.ts) and the network city planner (cityPlan.ts).
// Node-safe: plain typed arrays, no Three.js or DOM. Moved verbatim from city.ts (C1a-4) so the
// flat path keeps the exact same cell maths and test-point order.

export const CELL = 1.5; // m
export const STEP = 0.6; // m between test points; under half a cell so no cell is skipped
export const ROAD = 1; // road and wall collider bands, out to the walls' outer faces
export const CLEAR = 2; // a margin beyond the outer faces that buildings keep clear of
export const TAKEN = 4; // a building, pole or pillar (marked one cell wider so neighbours never touch)
/** Plan-view shadow of a raised deck with open space underneath (network routes only; never set on flat routes). */
export const DECK = 8;

export class Occupancy {
  readonly bits: Uint8Array;
  readonly w: number;
  readonly h: number;
  constructor(readonly x0: number, readonly z0: number, x1: number, z1: number) {
    this.w = Math.ceil((x1 - x0) / CELL);
    this.h = Math.ceil((z1 - z0) / CELL);
    this.bits = new Uint8Array(this.w * this.h);
  }
  cell(x: number, z: number) {
    const i = Math.floor((x - this.x0) / CELL);
    const j = Math.floor((z - this.z0) / CELL);
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i;
  }
  has(x: number, z: number, mask: number) {
    const c = this.cell(x, z);
    return c >= 0 && (this.bits[c] & mask) !== 0;
  }
  mark(x: number, z: number, bit: number, dilate = false) {
    if (!dilate) {
      const c = this.cell(x, z);
      if (c >= 0) this.bits[c] |= bit;
      return;
    }
    for (let dz = -CELL; dz <= CELL; dz += CELL) for (let dx = -CELL; dx <= CELL; dx += CELL) this.mark(x + dx, z + dz, bit);
  }
}

/**
 * Visits test points on a rectangle centred at (cx, cz): `u` in [-hw, hw] along (ax, az) and `v` in
 * [-hd, hd] along (-az, ax). Stops and returns false as soon as `fn` returns false.
 */
export function rectPoints(cx: number, cz: number, ax: number, az: number, hw: number, hd: number, fn: (x: number, z: number) => boolean | void) {
  const nu = Math.max(1, Math.ceil((2 * hw) / STEP));
  const nv = Math.max(1, Math.ceil((2 * hd) / STEP));
  for (let iu = 0; iu <= nu; iu++) {
    const u = -hw + (2 * hw * iu) / nu;
    for (let iv = 0; iv <= nv; iv++) {
      const v = -hd + (2 * hd * iv) / nv;
      if (fn(cx + ax * u - az * v, cz + az * u + ax * v) === false) return false;
    }
  }
  return true;
}
