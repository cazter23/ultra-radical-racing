// Rapier walls/bodies plus an independent f64 ground index; ground never enters the solver.
// Node-safe once `initPhysics()` has resolved. See docs/decisions/0009-rapier-car-bodies.md.
import { WALL_GROUPS } from './collisionGroups';
import { RAPIER } from './rapier';
import { wallMesh } from './trackWalls';
import { groundMesh, WORLD_FLOOR_EXTENT } from './trackGround';
import { GroundIndex, type GroundHit } from './groundIndex';
import type { DrivingRoute } from '../track/DrivingRoute';
import { NetworkRoute } from '../track/NetworkRoute';
import { buildRouteGroundMesh } from '../track/routeGround';
import { buildNetworkWalls, buildNetworkStructureColliders, type NetworkMeshData } from '../track/networkGeometry';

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

/** What one contact pair exchanged in the last step. The components sum the impulse-weighted normals from the first collider to the second. */
export interface PairImpulse {
  impulse: number;
  nx: number;
  ny: number;
  nz: number;
}

export class PhysicsWorld {
  world: RAPIER.World;
  private readonly walls: RAPIER.Collider[] = [];
  private readonly wallMeshes: NetworkMeshData[] = [];
  private readonly undersideLevels = new Map<number, number>();
  private hookEvents: RAPIER.EventQueue | null = null;
  private readonly colliderY = new Map<number, number>();

  private readonly groundMeshes: { vertices: Float32Array; indices: Uint32Array }[] = [];
  private readonly floorCutouts: {
    poly: readonly (readonly [number, number])[];
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  }[] = [];
  private ground = new GroundIndex();
  private allGroundAtFloor = true;
  lowestGroundY = 0;

  /**
   * `walls: false` leaves the track's walls out (open-ground handling tests). Otherwise each wall is
   * one static triangle-mesh collider with no friction and no restitution: Rapier only stops the
   * car at the wall, and the car's own wall response (`car/collision.ts`) sets how it leaves.
   */
  constructor(track: DrivingRoute | null, opts: { walls?: boolean } = {}) {
    if (track && opts.walls !== false) {
      if (track instanceof NetworkRoute) {
        this.wallMeshes.push(...buildNetworkWalls(track), ...buildNetworkStructureColliders(track));
      } else {
        for (const side of [1, -1] as const) {
          this.wallMeshes.push(wallMesh(track, side));
        }
      }
    }
    this.world = this.buildWorld();
    if (track) {
      const { vertices, indices } = track instanceof NetworkRoute ? buildRouteGroundMesh(track) : groundMesh(track);
      this.addGround(vertices, indices);
    }
    if (track instanceof NetworkRoute && track.definition.groundCutouts) {
      for (const poly of track.definition.groundCutouts) {
        if (poly.length < 3) continue;
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (let i = 0; i < poly.length; i++) {
          const px = poly[i][0], pz = poly[i][1];
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (pz < minZ) minZ = pz;
          if (pz > maxZ) maxZ = pz;
        }
        this.floorCutouts.push({ poly, minX, maxX, minZ, maxZ });
      }
    }
  }

  private buildWorld(): RAPIER.World {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    this.walls.length = 0;
    this.undersideLevels.clear();
    for (const { vertices, indices, undersideY } of this.wallMeshes) {
      const desc = RAPIER.ColliderDesc.trimesh(vertices, indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES)
        .setCollisionGroups(WALL_GROUPS)
        .setFriction(0)
        .setRestitution(0)
        // Min beats the cars' Average rule, so a car-wall contact never bounces inside Rapier.
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min);
      if (undersideY !== undefined) desc.setActiveHooks(RAPIER.ActiveHooks.FILTER_CONTACT_PAIRS);
      const collider = world.createCollider(desc);
      this.walls.push(collider);
      if (undersideY !== undefined) this.undersideLevels.set(collider.handle, undersideY);
    }
    // Rapier 0.21 dispatches JS hooks only through stepWithEvents, even without active events.
    if (this.undersideLevels.size && !this.hookEvents) this.hookEvents = new RAPIER.EventQueue(true);
    return world;
  }

  /** Own a mesh snapshot for queries and reset; ground never enters Rapier. */
  addGround(vertices: Float32Array, indices: Uint32Array): void {
    const mesh = { vertices: vertices.slice(), indices: indices.slice() };
    for (let i = 1; this.allGroundAtFloor && i < mesh.vertices.length; i += 3) {
      this.allGroundAtFloor = mesh.vertices[i] === 0;
    }
    for (let i = 1; i < mesh.vertices.length; i += 3) this.lowestGroundY = Math.min(this.lowestGroundY, mesh.vertices[i]);
    this.groundMeshes.push(mesh);
    this.ground.addGround(mesh.vertices, mesh.indices);
  }

  private inFloorCutout(x: number, z: number): boolean {
    for (let c = 0; c < this.floorCutouts.length; c++) {
      const fc = this.floorCutouts[c];
      if (x < fc.minX || x > fc.maxX || z < fc.minZ || z > fc.maxZ) continue;
      const poly = fc.poly;
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i][0], zi = poly[i][1];
        const xj = poly[j][0], zj = poly[j][1];
        if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) {
          inside = !inside;
        }
      }
      if (inside) return true;
    }
    return false;
  }

  /** Highest ground straight down. Caller owns out; no allocation or Rapier queries. */
  groundBelow(x: number, yTop: number, z: number, maxDrop: number, out: GroundHit): boolean {
    // Inside the permanent floor, every candidate has the same height and normal when
    // all mesh vertices are at zero and no cutout exists.
    if (this.allGroundAtFloor && this.floorCutouts.length === 0
      && Math.abs(x) <= WORLD_FLOOR_EXTENT && Math.abs(z) <= WORLD_FLOOR_EXTENT) {
      if (yTop < 0 || yTop - maxDrop > 0) return false;
      out.y = 0; out.nx = 0; out.ny = 1; out.nz = 0;
      return true;
    }
    if (this.ground.groundBelow(x, yTop, z, maxDrop, out)) return true;
    if (Math.abs(x) > WORLD_FLOOR_EXTENT || Math.abs(z) > WORLD_FLOOR_EXTENT) return false;
    if (yTop < 0 || yTop - maxDrop > 0) return false;
    // Suppress the y = 0 fallback floor over sunken roads or ground cutouts so cars/cameras never float at y = 0.
    if (this.lowestGroundY < 0 && this.ground.hasSurfaceBelow(x, 0, z)) return false;
    if (this.floorCutouts.length > 0 && this.inFloorCutout(x, z)) return false;
    out.y = 0; out.nx = 0; out.ny = 1; out.nz = 0;
    return true;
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

  // The capsule deliberately extends into the road. An underside stops cars approaching
  // from below, while a car whose support point is above it belongs to the deck ground.
  private readonly undersideHooks: RAPIER.PhysicsHooks = {
    filterContactPair: (a, b) => {
      const levelA = this.undersideLevels.get(a), levelB = this.undersideLevels.get(b);
      if (levelA !== undefined && (this.colliderY.get(b) ?? -Infinity) > levelA) return null;
      if (levelB !== undefined && (this.colliderY.get(a) ?? -Infinity) > levelB) return null;
      return RAPIER.SolverFlags.COMPUTE_IMPULSE;
    },
    filterIntersectionPair: () => true,
  };

  /** One Rapier step of `dt` seconds (the game's fixed step). */
  step(dt: number) {
    if (this.world.timestep !== dt) this.world.timestep = dt;
    if (this.undersideLevels.size) {
      // WASM collider/body sets are borrowed during hooks; cache support-point heights first.
      this.colliderY.clear();
      this.world.bodies.forEach(body => {
        const y = body.translation().y;
        for (let i = 0; i < body.numColliders(); i++) this.colliderY.set(body.collider(i).handle, y);
      });
      this.world.step(this.hookEvents!, this.undersideHooks);
    } else this.world.step();
  }

  private impulseTarget: PairImpulse | null = null;
  private readonly accumulateImpulse = (m: RAPIER.TempContactManifold, flipped: boolean) => {
    let imp = 0;
    for (let k = 0; k < m.numContacts(); k++) imp += m.contactImpulse(k);
    if (imp <= 0) return;
    const n = m.normal();
    const s = flipped ? -1 : 1;
    const out = this.impulseTarget!;
    out.impulse += imp;
    out.nx += n.x * s * imp;
    out.ny += n.y * s * imp;
    out.nz += n.z * s * imp;
  };

  /** Allocation-free wall contact query writing into caller-owned `out`. Returns true on contact. */
  wallContactInto(collider: RAPIER.Collider, out: WallContact, onVerticalContact?: () => void): boolean {
    let found = false;
    let bestDist = Infinity;
    for (const wall of this.walls) {
      const underside = this.undersideLevels.get(wall.handle);
      if (underside !== undefined && collider.translation().y > underside) continue;
      const c = collider.contactCollider(wall, TOUCH_DIST);
      if (!c || c.distance > TOUCH_DIST) continue;
      if (Math.abs(c.normal1.y) > 0.5) {
        onVerticalContact?.();
        continue;
      }
      if (found && c.distance >= bestDist) continue;
      const l = Math.hypot(c.normal1.x, c.normal1.z) || 1;
      out.nx = c.normal1.x / l;
      out.nz = c.normal1.z / l;
      out.distance = c.distance;
      bestDist = c.distance;
      found = true;
    }
    return found;
  }

  /** The nearest wall `collider` touches after the last step, or null. Uses the current poses, not last step's manifolds. */
  wallContact(collider: RAPIER.Collider, onVerticalContact?: () => void): WallContact | null {
    const out: WallContact = { nx: 0, nz: 0, distance: 0 };
    return this.wallContactInto(collider, out, onVerticalContact) ? out : null;
  }

  /** Colliders whose contact pair with `collider` is live (bounding boxes, padded by the CCD prediction, overlap). */
  forEachPair(collider: RAPIER.Collider, f: (other: RAPIER.Collider) => void) {
    this.world.contactPairsWith(collider, f);
  }

  /** Allocation-free version of `impulseBetween` writing into caller-owned `out`. */
  impulseBetweenInto(a: RAPIER.Collider, b: RAPIER.Collider, out: PairImpulse): PairImpulse {
    out.impulse = 0;
    out.nx = 0;
    out.ny = 0;
    out.nz = 0;
    this.impulseTarget = out;
    this.world.contactPair(a, b, this.accumulateImpulse);
    this.impulseTarget = null;
    return out;
  }

  /** The total normal impulse the solver applied between `a` and `b` in the last step (0 if none). */
  impulseBetween(a: RAPIER.Collider, b: RAPIER.Collider): PairImpulse {
    return this.impulseBetweenInto(a, b, { impulse: 0, nx: 0, ny: 0, nz: 0 });
  }

  /** True if `a` and `b` touch at their current poses. */
  touching(a: RAPIER.Collider, b: RAPIER.Collider) {
    const c = a.contactCollider(b, TOUCH_DIST);
    return !!c && c.distance <= TOUCH_DIST;
  }

  /** Releases the WASM memory. The world is unusable afterwards. */
  free() {
    this.hookEvents?.free();
    this.hookEvents = null;
    this.world.free();
  }
}
