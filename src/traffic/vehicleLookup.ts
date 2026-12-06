import type { CarPhysics } from '../car/CarPhysics';
import type { CarEntity, CarRole } from '../game/world';

/** Role of any simulated vehicle in the shared Rapier world (decision 0012 §4). */
export type VehicleRole = CarRole | 'traffic';

/**
 * Stable participant record shared across avoidance, contact and proximity consumers without
 * adding civilians to `world.cars`. Allocated once at setup; `generation` and `active` update in
 * place on activation/retirement.
 */
export interface VehicleRecord {
  /** Stable logical participant ID: `0..entrantCount-1` for entrants, then traffic slots in slot order. */
  readonly id: number;
  /** Traffic pool slot ID (`>= 0`), or `-1` for race entrants. */
  readonly slotId: number;
  readonly role: VehicleRole;
  /** Entrant entity when `role !== 'traffic'`, else `null`. */
  readonly entrant: CarEntity | null;
  /** Live Rapier body, collider, pose and velocity. */
  readonly phys: CarPhysics;
  /** Monotonic generation (`1` for entrants; mirrors `TrafficSlot.generation` for civilians). */
  generation: number;
  /** Always `true` for entrants; mirrors `TrafficSlot.active` for civilians. */
  active: boolean;
}

/**
 * Preallocated, allocation-free lookup between logical participant IDs, traffic slots and
 * Rapier collider handles (decision 0012 §4).
 */
export class VehicleLookup {
  readonly records: readonly VehicleRecord[];
  readonly entrantCount: number;
  private readonly byHandle = new Map<number, VehicleRecord>();

  constructor(entrants: readonly CarEntity[], trafficVehicles: readonly CarPhysics[]) {
    this.entrantCount = entrants.length;
    const total = entrants.length + trafficVehicles.length;
    const records: VehicleRecord[] = new Array(total);

    for (let i = 0; i < entrants.length; i++) {
      const entrant = entrants[i];
      records[i] = {
        id: i,
        slotId: -1,
        role: entrant.role,
        entrant,
        phys: entrant.phys,
        generation: 1,
        active: true,
      };
    }

    for (let s = 0; s < trafficVehicles.length; s++) {
      records[entrants.length + s] = {
        id: entrants.length + s,
        slotId: s,
        role: 'traffic',
        entrant: null,
        phys: trafficVehicles[s],
        generation: 0,
        active: false,
      };
    }

    this.records = records;
    this.rebuildHandles();
  }

  /** Rebuilds collider-handle index once at setup and after `PhysicsWorld.reset()`. */
  rebuildHandles(): void {
    this.byHandle.clear();
    for (let i = 0; i < this.records.length; i++) {
      const rec = this.records[i];
      this.byHandle.set(rec.phys.collider.handle, rec);
    }
  }

  getById(id: number): VehicleRecord | undefined {
    return id >= 0 && id < this.records.length ? this.records[id] : undefined;
  }

  getByColliderHandle(handle: number): VehicleRecord | undefined {
    return this.byHandle.get(handle);
  }

  getTrafficSlot(slotId: number): VehicleRecord | undefined {
    const idx = this.entrantCount + slotId;
    return slotId >= 0 && idx < this.records.length ? this.records[idx] : undefined;
  }
}
