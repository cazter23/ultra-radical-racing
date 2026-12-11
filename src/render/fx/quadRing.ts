import * as THREE from 'three';

/**
 * A fixed-size ring of independent quads in one geometry. Each quad owns four vertices (0 prev-left,
 * 1 prev-right, 2 new-left, 3 new-right) so trails can start and stop anywhere, and the oldest quad is
 * overwritten first. `aEdge` (0, 1, 0, 1) is written once. Only the quads written since the last
 * `flush()` are re-uploaded. Nothing is allocated after construction. Used by skid marks, wall scuffs
 * and light trails.
 */
export class QuadRing {
  readonly geo = new THREE.BufferGeometry();
  readonly position: THREE.BufferAttribute;
  private readonly attrs = new Map<string, THREE.BufferAttribute>();
  private readonly dynamic: THREE.BufferAttribute[];
  private next = 0;
  private from = 0;
  private count = 0;

  /** `extra`: names and item sizes of the per-vertex attributes the caller writes (besides position). */
  constructor(readonly capacity: number, extra: readonly (readonly [string, number])[]) {
    const v = capacity * 4;
    this.position = new THREE.BufferAttribute(new Float32Array(v * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.position);
    this.dynamic = [this.position];
    for (const [name, size] of extra) {
      const a = new THREE.BufferAttribute(new Float32Array(v * size), size).setUsage(THREE.DynamicDrawUsage);
      this.attrs.set(name, a);
      this.dynamic.push(a);
      this.geo.setAttribute(name, a);
    }
    const edge = new Float32Array(v);
    const index = new Uint32Array(capacity * 6);
    for (let q = 0; q < capacity; q++) {
      const b = q * 4;
      edge[b] = 0; edge[b + 1] = 1; edge[b + 2] = 0; edge[b + 3] = 1;
      index.set([b, b + 2, b + 1, b + 1, b + 2, b + 3], q * 6);
    }
    this.geo.setAttribute('aEdge', new THREE.BufferAttribute(edge, 1));
    this.geo.setIndex(new THREE.BufferAttribute(index, 1));
  }

  attr(name: string): THREE.BufferAttribute {
    return this.attrs.get(name)!;
  }

  /** Claims the next quad (overwriting the oldest) and returns the index of its first vertex. */
  claim(): number {
    const q = this.next;
    this.next = (q + 1) % this.capacity;
    if (this.count === 0) this.from = q;
    if (this.count < this.capacity) this.count++;
    return q * 4;
  }

  /** Uploads what `claim()` handed out since the last flush. */
  flush() {
    if (this.count === 0) return;
    const wrap = this.from + this.count > this.capacity;
    for (const a of this.dynamic) {
      a.clearUpdateRanges();
      if (this.count >= this.capacity) {
        // whole buffer
      } else if (wrap) {
        const first = this.capacity - this.from;
        a.addUpdateRange(this.from * 4 * a.itemSize, first * 4 * a.itemSize);
        a.addUpdateRange(0, (this.count - first) * 4 * a.itemSize);
      } else {
        a.addUpdateRange(this.from * 4 * a.itemSize, this.count * 4 * a.itemSize);
      }
      a.needsUpdate = true;
    }
    this.count = 0;
  }

  /** Blanks every quad (race restart): all per-vertex values go to zero, so nothing draws. */
  clear() {
    for (const a of this.dynamic) {
      (a.array as Float32Array).fill(0);
      a.clearUpdateRanges();
      a.needsUpdate = true;
    }
    this.next = 0;
    this.count = 0;
  }

  dispose() {
    this.geo.dispose();
  }
}
