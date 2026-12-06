// Rapier walls/bodies plus an independent f64 ground index; ground never enters the solver.
// Node-safe once `initPhysics()` has resolved. See docs/decisions/0009-rapier-car-bodies.md.
import { WALL_GROUPS } from './collisionGroups';
import { RAPIER } from './rapier';
import { wallMesh } from './trackWalls';
import { groundMesh, worldFloor } from './trackGround';
import { GroundIndex, type GroundHit } from './groundIndex';
import type { Track } from '../track/Track';

export type { GroundHit } from './groundIndex';

/**
 * Two colliders closer than this count as touching (m). Rapier leaves resting contacts within about
 * 1 mm (its allowed linear error); speculative contacts stop bodies at ~0.
 */
export const TOUCH_DIST = 0.005;

/** A wall the collider is touching: the contact normal (unit, in XZ) points from the collider into the wall. */
export interface WallContact {
  nx: number;
  nz: number;
  distance: number;
}

/** What one contact pair exchanged in the last step. The unit normal points from the first collider to the second. */
export interface PairImpulse {
  impulse: number;
  nx: number;
  ny: number;
  nz: number;
}

export class PhysicsWorld {
  world: RAPIER.World;
  private readonly walls: RAPIER.Collider[] = [];
  private readonly wallMeshes: { vertices: Float32Array; indices: Uint32Array }[] = [];

  private readonly groundMeshes: { vertices: Float32Array; indices: Uint32Array }[] = [];
  private ground = new GroundIndex();

  /**
   * `walls: false` leaves the track's walls out (open-ground handling tests). Otherwise each wall is
   * one static triangle-mesh collider with no friction and no restitution: Rapier only stops the
   * car at the wall, and the car's own wall response (`car/collision.ts`) sets how it leaves.
   */
  constructor(track: Track | null, opts: { walls?: boolean } = {}) {
    if (track && opts.walls !== false) {
      for (const side of [1, -1] as const) {
        this.wallMeshes.push(wallMesh(track, side));
      }
    }
    this.world = this.buildWorld();
    if (track) {
      const { vertices, indices } = groundMesh(track);
      this.addGround(vertices, indices);
    }
    const floor = worldFloor();
    this.addGround(floor.vertices, floor.indices);
  }

  private buildWorld(): RAPIER.World {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    this.walls.length = 0;
    for (const { vertices, indices } of this.wallMeshes) {
      const desc = RAPIER.ColliderDesc.trimesh(vertices, indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES)
        .setCollisionGroups(WALL_GROUPS)
        .setFriction(0)
        .setRestitution(0)
        // Min beats the cars' Average rule, so a car-wall contact never bounces inside Rapier.
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min);
      this.walls.push(world.createCollider(desc));
    }
    return world;
  }

  /** Own a mesh snapshot for queries and reset; ground never enters Rapier. */
  addGround(vertices: Float32Array, indices: Uint32Array): void {
    const mesh = { vertices: vertices.slice(), indices: indices.slice() };
    this.groundMeshes.push(mesh);
    this.ground.addGround(mesh.vertices, mesh.indices);
  }

  /** Highest ground straight down. Caller owns out; no allocation or Rapier queries. */
  groundBelow(x: number, yTop: number, z: number, maxDrop: number, out: GroundHit): boolean {
    return this.ground.groundBelow(x, yTop, z, maxDrop, out);
  }

  /**
   * Rebuilds the underlying Rapier world cleanly (same static walls, fresh broad-phase/solver state),
   * freeing the old WASM world. Every car body must be recreated afterwards via `CarPhysics.reset()`.
   */
  reset() {
    this.world.free();
    this.world = this.buildWorld();
    this.ground = new GroundIndex();
    for (const mesh of this.groundMeshes) this.ground.addGround(mesh.vertices, mesh.indices);
  }

  /** One Rapier step of `dt` seconds (the game's fixed step). */
  step(dt: number) {
    if (this.world.timestep !== dt) this.world.timestep = dt;
    this.world.step();
  }

  /** The nearest wall `collider` touches after the last step, or null. Uses the current poses, not last step's manifolds. */
  wallContact(collider: RAPIER.Collider): WallContact | null {
    let best: WallContact | null = null;
    for (const wall of this.walls) {
      const c = collider.contactCollider(wall, TOUCH_DIST);
      if (!c || Math.abs(c.normal1.y) > 0.5 || c.distance > TOUCH_DIST || (best && c.distance >= best.distance)) continue;
      const l = Math.hypot(c.normal1.x, c.normal1.z) || 1;
      best = { nx: c.normal1.x / l, nz: c.normal1.z / l, distance: c.distance };
    }
    return best;
  }

  /** Colliders whose contact pair with `collider` is live (bounding boxes, padded by the CCD prediction, overlap). */
  forEachPair(collider: RAPIER.Collider, f: (other: RAPIER.Collider) => void) {
    this.world.contactPairsWith(collider, f);
  }

  /** The total normal impulse the solver applied between `a` and `b` in the last step (0 if none). */
  impulseBetween(a: RAPIER.Collider, b: RAPIER.Collider): PairImpulse {
    const out: PairImpulse = { impulse: 0, nx: 0, ny: 0, nz: 0 };
    this.world.contactPair(a, b, (m, flipped) => {
      let imp = 0;
      for (let k = 0; k < m.numContacts(); k++) imp += m.contactImpulse(k);
      if (imp <= 0) return;
      const n = m.normal();
      const s = flipped ? -1 : 1;
      out.impulse += imp;
      out.nx += n.x * s * imp;
      out.ny += n.y * s * imp;
      out.nz += n.z * s * imp;
    });
    const l = out.ny === 0 ? Math.hypot(out.nx, out.nz) : Math.hypot(out.nx, out.ny, out.nz);
    if (l > 0) {
      out.nx /= l;
      out.ny /= l;
      out.nz /= l;
    }
    return out;
  }

  /** True if `a` and `b` touch at their current poses. */
  touching(a: RAPIER.Collider, b: RAPIER.Collider) {
    const c = a.contactCollider(b, TOUCH_DIST);
    return !!c && c.distance <= TOUCH_DIST;
  }

  /** Releases the WASM memory. The world is unusable afterwards. */
  free() {
    this.world.free();
  }
}
