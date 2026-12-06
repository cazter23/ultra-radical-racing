import { describe, expect, it } from 'vitest';
import { GroundIndex } from '../src/physics/groundIndex';
import { worldFloor } from '../src/physics/trackGround';

const flat = { y: 0, nx: 0, ny: 1, nz: 0 };
const hit = () => ({ y: 99, nx: 99, ny: 99, nz: 99 });
const indices = new Uint32Array([0, 1, 2]);
function triangle(y = 0) { return new Float32Array([0, y, 0, 4, y, 0, 0, y, 4]); }

describe('f64 ground index', () => {
  it('copies vertices and indices at setup and gives exact flat results in either winding', () => {
    for (const winding of [indices, new Uint32Array([2, 1, 0])]) {
      const index = new GroundIndex();
      const vertices = triangle();
      const ownedIndices = winding.slice();
      index.addGround(vertices, ownedIndices);
      vertices.fill(99); ownedIndices.fill(0);
      const out = hit();
      expect(index.groundBelow(1, 1.5, 1, 1.75, out)).toBe(true);
      expect(out).toEqual(flat);
    }
  });

  it('solves the actual sloped plane and upward unit normal in f64', () => {
    const index = new GroundIndex();
    // y = 2 + x/2 + z/4; deliberately downward winding.
    index.addGround(new Float32Array([0, 2, 0, 4, 4, 0, 0, 3, 4]), indices);
    const out = hit();
    expect(index.groundBelow(1, 9, 2, 9, out)).toBe(true);
    expect(out.y).toBe(3);
    const length = Math.hypot(0.5, 1, 0.25);
    expect(out.nx).toBeCloseTo(-0.5 / length, 14);
    expect(out.ny).toBeCloseTo(1 / length, 14);
    expect(out.nz).toBeCloseTo(-0.25 / length, 14);
  });

  it('selects the topmost deck below the origin, within the closed maxDrop interval', () => {
    const index = new GroundIndex();
    index.addGround(triangle(), indices);
    index.addGround(triangle(8), indices);
    const out = hit();
    expect(index.groundBelow(1, 9.5, 1, 10, out)).toBe(true);
    expect(out.y).toBe(8);
    expect(index.groundBelow(1, 4, 1, 4, out)).toBe(true);
    expect(out).toEqual(flat);
    expect(index.groundBelow(1, 0, 1, 0, out)).toBe(true);
    expect(out).toEqual(flat);
    expect(index.groundBelow(1, 4, 1, 3.99, out)).toBe(false);
    expect(out).toEqual(flat);
    expect(index.groundBelow(1, -1, 1, 9, out)).toBe(false);
  });

  it('breaks equal-height ties by insertion index across grid and always-check lists', () => {
    const index = new GroundIndex();
    // Large slope and small flat cross at (0, 2, 0). First triangle bypasses the grid.
    index.addGround(new Float32Array([0, 2, 0, 100, 102, -100, -100, -98, -100]), indices);
    index.addGround(new Float32Array([-1, 2, -1, 1, 2, -1, 0, 2, 1]), indices);
    const out = hit();
    expect(index.groundBelow(0, 3, 0, 2, out)).toBe(true);
    expect(out.y).toBe(2);
    expect(out.nx).toBeCloseTo(-Math.SQRT1_2, 14);
    expect(out.ny).toBeCloseTo(Math.SQRT1_2, 14);
  });

  it('includes shared edges, vertices and grid boundaries with both windings', () => {
    const index = new GroundIndex();
    index.addGround(new Float32Array([-8, 0, -8, -8, 0, 8, 8, 0, 8, 8, 0, -8]),
      new Uint32Array([0, 1, 2, 0, 3, 2]));
    const out = hit();
    for (const [x, z] of [[-8, -8], [-8, 8], [8, 8], [8, -8], [0, 0], [-8, 0], [8, 0], [0, -8], [0, 8]]) {
      expect(index.groundBelow(x, 1.5, z, 1.75, out)).toBe(true);
      expect(out).toEqual(flat);
    }
  });

  it('misses outside all triangles without writing out, then finds the 20 km floor exactly', () => {
    const index = new GroundIndex();
    index.addGround(triangle(), indices);
    const out = hit();
    expect(index.groundBelow(-999, 1.5, 1000, 1.75, out)).toBe(false);
    expect(out).toEqual(hit());
    const floor = worldFloor();
    index.addGround(floor.vertices, floor.indices);
    for (const [x, z] of [[-999, 1000], [-20000, -20000], [-20000, 20000], [20000, 20000],
      [20000, -20000], [19999.999, -19999.999], [0, 0]]) {
      expect(index.groundBelow(x, 1.5, z, 1.75, out)).toBe(true);
      expect(out).toEqual(flat);
    }
    expect(index.groundBelow(20001, 1.5, 0, 1.75, out)).toBe(false);
    expect(out).toEqual(flat);
  });

  it('ignores vertical and degenerate triangles', () => {
    const index = new GroundIndex();
    index.addGround(new Float32Array([0, 0, 0, 0, 1, 0, 0, 0, 1]), indices);
    index.addGround(new Float32Array([0, 0, 0, 0, 0, 0, 0, 0, 0]), indices);
    expect(index.groundBelow(0, 1, 0, 2, hit())).toBe(false);
  });
});
