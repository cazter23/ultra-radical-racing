import * as THREE from 'three';

// Where a car's effects attach, in car-local space with the car facing +Z (x is the left flank,
// y is up, y = 0 is the road). Effects read these plus the car's world transform and never look at
// the car mesh itself, so a glTF model can replace today's procedural body: name empty nodes
// fx_exhaust_*, fx_taillight_*, fx_spoiler_* and fx_wheel_RL / RR / FL / FR in the model and `anchorsFromModel`
// picks them up. Node-safe: plain numbers, no DOM.

export interface FxPoint {
  x: number; y: number; z: number;
}

/** An exhaust tip: where the flame starts and the unit direction it points (backward, out of the pipe). */
export interface FxExhaust extends FxPoint {
  dx: number; dy: number; dz: number;
}

export interface CarFxAnchors {
  exhausts: FxExhaust[];
  taillights: FxPoint[];
  /** Spoiler end-plate tips, where wingtip vapour starts (left is +x). */
  spoilerTips: FxPoint[];
  /** Ground contact points, ordered [RL, RR] (left is +x). */
  rearWheels: FxPoint[];
  /** Ground contact points, ordered [FL, FR]. */
  frontWheels: FxPoint[];
  /** Half the body width: where the flank meets a wall. */
  halfWidth: number;
  /** Half the body length. */
  halfLength: number;
}

/** The anchors of today's procedural car (wheel layout and tail bar of carMesh.ts). */
export function defaultAnchors(): CarFxAnchors {
  return {
    exhausts: [
      { x: 0.5, y: 0.5, z: -2.25, dx: 0, dy: 0, dz: -1 },
      { x: -0.5, y: 0.5, z: -2.25, dx: 0, dy: 0, dz: -1 },
    ],
    taillights: [
      { x: 0.8, y: 0.66, z: -2.27 },
      { x: -0.8, y: 0.66, z: -2.27 },
    ],
    spoilerTips: [{ x: 1.0, y: 1.12, z: -2.2 }, { x: -1.0, y: 1.12, z: -2.2 }],
    rearWheels: [{ x: 0.98, y: 0, z: -1.45 }, { x: -0.98, y: 0, z: -1.45 }],
    frontWheels: [{ x: 0.98, y: 0, z: 1.45 }, { x: -0.98, y: 0, z: 1.45 }],
    halfWidth: 1.0,
    halfLength: 2.3,
  };
}

const WHEEL_NAMES = ['RL', 'RR', 'FL', 'FR'] as const;

/**
 * Anchors read from a model's empty nodes, falling back to `defaultAnchors()` for anything the
 * model does not name. Positions are taken relative to `model` (the car root), so the model can sit
 * anywhere in the hierarchy. An exhaust flame points along its node's local +Z axis (orient the
 * empty with its arrow out of the pipe). With no model or no fx_ nodes this returns the defaults.
 */
export function anchorsFromModel(model: THREE.Object3D | null): CarFxAnchors {
  const out = defaultAnchors();
  if (!model) return out;
  const exhausts: FxExhaust[] = [];
  const taillights: FxPoint[] = [];
  const tips: FxPoint[] = [];
  const wheels: (FxPoint | null)[] = [null, null, null, null];
  let any = false;
  model.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(model.matrixWorld).invert();
  const rel = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const d = new THREE.Vector3();
  model.traverse(node => {
    const name = node.name;
    if (!name.startsWith('fx_')) return;
    rel.multiplyMatrices(inv, node.matrixWorld);
    rel.decompose(p, q, sc);
    if (name.startsWith('fx_exhaust')) {
      d.set(0, 0, 1).applyQuaternion(q);
      exhausts.push({ x: p.x, y: p.y, z: p.z, dx: d.x, dy: d.y, dz: d.z });
    } else if (name.startsWith('fx_taillight')) {
      taillights.push({ x: p.x, y: p.y, z: p.z });
    } else if (name.startsWith('fx_spoiler')) {
      tips.push({ x: p.x, y: p.y, z: p.z });
    } else if (name.startsWith('fx_wheel_')) {
      const i = WHEEL_NAMES.indexOf(name.slice(9, 11) as (typeof WHEEL_NAMES)[number]);
      if (i >= 0) wheels[i] = { x: p.x, y: 0, z: p.z };
    } else {
      return;
    }
    any = true;
  });
  if (!any) return out;
  if (exhausts.length) out.exhausts = exhausts;
  if (taillights.length) out.taillights = taillights;
  if (tips.length) out.spoilerTips = tips;
  if (wheels[0] && wheels[1]) out.rearWheels = [wheels[0], wheels[1]];
  if (wheels[2] && wheels[3]) out.frontWheels = [wheels[2], wheels[3]];
  let hw = 0, hl = 0;
  for (const w of wheels) if (w) { hw = Math.max(hw, Math.abs(w.x)); hl = Math.max(hl, Math.abs(w.z)); }
  if (hw > 0) out.halfWidth = hw + 0.05;
  if (hl > 0) out.halfLength = Math.max(out.halfLength, hl + 0.8);
  return out;
}

/**
 * Car-local to world, from the car root's pose. Reusable and allocation-free: call `update(root)`
 * once per car per frame, then `point` / `dir` for each anchor.
 */
export class CarFrame {
  private readonly m = new THREE.Matrix4();
  private readonly e: number[] = this.m.elements;

  update(root: THREE.Object3D) {
    this.m.compose(root.position, root.quaternion, root.scale);
  }

  point(x: number, y: number, z: number, out: FxPoint): FxPoint {
    const e = this.e;
    out.x = e[0] * x + e[4] * y + e[8] * z + e[12];
    out.y = e[1] * x + e[5] * y + e[9] * z + e[13];
    out.z = e[2] * x + e[6] * y + e[10] * z + e[14];
    return out;
  }

  dir(x: number, y: number, z: number, out: FxPoint): FxPoint {
    const e = this.e;
    out.x = e[0] * x + e[4] * y + e[8] * z;
    out.y = e[1] * x + e[5] * y + e[9] * z;
    out.z = e[2] * x + e[6] * y + e[10] * z;
    return out;
  }
}

const cache = new WeakMap<object, CarFxAnchors>();

/** The anchors for a car root, read from the model once and cached. */
export function anchorsFor(root: THREE.Object3D): CarFxAnchors {
  let a = cache.get(root);
  if (!a) cache.set(root, (a = anchorsFromModel(root)));
  return a;
}
