import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CUSTOM_SLOTS, PAINTS, resolveLoadout } from '../src/car/customization';
import { CAR_MODELS, getCarModel } from '../src/car/models';
import { clearCarMaterials, refreshCarMaterials } from '../src/car/carMesh';
import { anchorsFor } from '../src/render/fx/carAnchors';
import { defaultRaceSetup, entrantPaint, raceSetupFromSearch } from '../src/game/raceSetup';
import { Car } from '../src/car/Car';
import { DEFAULT_CAR } from '../src/car/cars';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { RENDER } from '../src/render/renderConfig';
import { getTrack } from './harness';

function disposeMaterials(root: THREE.Object3D) {
  const materials = new Set<THREE.Material>();
  root.traverse(o => { if (o instanceof THREE.Mesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) materials.add(m); });
  for (const m of materials) m.dispose();
}

afterEach(clearCarMaterials);
describe('G4 customization', () => {
  it('has unique, namespaced catalogue ids and all four finishes', () => {
    expect(new Set(PAINTS.map(p => p.id)).size).toBe(PAINTS.length);
    expect(PAINTS.every(p => p.id.startsWith('paint:'))).toBe(true);
    expect(new Set(PAINTS.map(p => p.spec.finish)).size).toBe(4);
  });
  it('resolves car and slot defaults, ignores future slots, and returns independent specs', () => {
    const a = resolveLoadout({ carId: 'future', slots: { paint: 'future', wheels: 'future' } });
    expect(a.car.id).toBe('shinkai-rs'); expect(a.slots).toEqual({ paint: CUSTOM_SLOTS.paint.default });
    expect(a.paint).toEqual(PAINTS[0].spec);
    a.paint.base = 0; expect(PAINTS[0].spec.base).not.toBe(0);
    expect(resolveLoadout({ carId: 'test-fast', slots: { paint: PAINTS[3].id } }).paint).toEqual(PAINTS[3].spec);
  });
  it('automatically resolves a newly registered slot', () => {
    CUSTOM_SLOTS.wheels = { options: [{ id: 'wheel:stock' }], default: 'wheel:stock' };
    try { expect(resolveLoadout({ carId: 'default', slots: {} }).slots.wheels).toBe('wheel:stock'); }
    finally { delete CUSTOM_SLOTS.wheels; }
  });
  it('preserves numeric paint and selects player URL loadout without changing rivals', () => {
    expect(entrantPaint({ driver: 'player', paint: 0x123456 }, 0)).toEqual({ base: 0x123456, finish: 'gloss' });
    const base = defaultRaceSetup(), setup = raceSetupFromSearch('?car=vector-s&paint=paint:pearl-white');
    const player = setup.entrants.find(e => e.driver === 'player')!;
    expect(player.loadout?.carId).toBe('vector-s');
    expect(entrantPaint(player, 0)).toEqual(PAINTS[2].spec);
    expect(setup.entrants.filter(e => e.driver !== 'player')).toEqual(base.entrants.filter(e => e.driver !== 'player'));
  });
});

describe('G4 node-safe model builds', () => {
  it('falls back to the hero model', () => { expect(getCarModel('future')).toBe(CAR_MODELS['arcade-coupe']); });
  it.each(Object.values(CAR_MODELS))('$id shares cached geometry, has budgeted body and real FX nodes', model => {
    const a = model.build(PAINTS[0].spec), b = model.build(PAINTS[2].spec);
    expect(a.spinners).toHaveLength(4); expect(a.frontPivots).toHaveLength(2);
    expect(a.body.children.filter(o => o instanceof THREE.Mesh).length).toBeLessThanOrEqual(10);
    const meshes = (v: typeof a) => { const out: THREE.Mesh[] = []; v.root.traverse(o => { if (o instanceof THREE.Mesh) out.push(o); }); return out; };
    const am = meshes(a), bm = meshes(b);
    am.forEach((m, i) => { expect(m.geometry).toBe(bm[i].geometry); expect(m.geometry.userData.appLifetime).toBe(true); });
    expect(am[0].material).not.toBe(bm[0].material);
    for (const name of ['taillight_L', 'taillight_R', 'spoiler_L', 'spoiler_R', 'wheel_RL', 'wheel_RR', 'wheel_FL', 'wheel_FR']) {
      expect(a.root.getObjectByName(`fx_${name}`)).toBeDefined();
    }
    const fx = anchorsFor(a.root);
    expect(fx.exhausts).toHaveLength(model.id === 'bay-muscle' ? 4 : model.id === 'vector-wedge' ? 1 : 2);
    expect(fx.spoilerTips).toHaveLength(2);
    for (const [axle, contacts] of [[model.style.rear, fx.rearWheels], [model.style.front, fx.frontWheels]] as const) {
      expect(contacts.map(w => w.x)).toEqual([axle.track, -axle.track]);
      expect(contacts.every(w => w.y === 0)).toBe(true);
      expect(axle.radius).toBeGreaterThanOrEqual(0.34); expect(axle.radius).toBeLessThanOrEqual(0.42);
    }
    for (const spinner of a.spinners) {
      const pivot = spinner.parent!;
      const contacts = pivot.position.z > 0 ? fx.frontWheels : fx.rearWheels;
      expect(contacts).toContainEqual({ x: pivot.position.x, y: 0, z: pivot.position.z });
      expect(pivot.position.y).toBe(spinner.userData.wheelRadius);
    }
    fx.exhausts.forEach(e => { expect(e.dz).toBeCloseTo(-1); expect(e.z).toBeLessThan(-2.3); });
    const node = a.root.getObjectByName('fx_spoiler_L')!;
    expect(fx.spoilerTips).toContainEqual({ x: node.position.x, y: node.position.y, z: node.position.z });
    refreshCarMaterials();
    disposeMaterials(a.root); disposeMaterials(b.root);
  });
  it.each(Object.values(CAR_MODELS))('$id spins using each axle radius and resets travel on reuse', model => {
    const physics = new PhysicsWorld(null);
    const car = new Car(getTrack(), physics, 0x888888, 'player', null, { ...DEFAULT_CAR, model: model.id });
    try {
      car.phys.placeAt(30, 0);
      car.phys.fwdSpeed = 12;
      car.syncVisual(1, 0.05, 0);
      for (const spinner of car.vis.spinners) {
        const axle = spinner.parent!.position.z > 0 ? model.style.front : model.style.rear;
        expect(spinner.rotation.x).toBeCloseTo(0.6 / axle.radius, 12);
      }
      car.resetVisual(); car.syncVisual(1, 0, 0);
      expect(car.vis.spinners.every(s => s.rotation.x === 0)).toBe(true);
      car.phys.fwdSpeed = -12; car.syncVisual(1, 0.05, 0);
      expect(car.vis.spinners.every(s => s.rotation.x < 0)).toBe(true);
    } finally { disposeMaterials(car.vis.root); physics.free(); }
  });
  it('caps every catalogue paint and accent after live paint boost changes', () => {
    const boost = RENDER.carPaintBoost;
    try {
      for (const option of PAINTS) {
        const vis = getCarModel('arcade-coupe').build(option.spec);
        for (const value of [boost, 4]) {
          RENDER.carPaintBoost = value; refreshCarMaterials();
          for (const part of ['paint', 'accent']) {
            const mat = (vis.body.getObjectByName(`body_${part}`) as THREE.Mesh).material as THREE.MeshPhysicalMaterial;
            expect(Math.max(mat.color.r, mat.color.g, mat.color.b)).toBeLessThanOrEqual(0.800000001);
            if (part === 'paint' && option.id === 'paint:pearl-white') expect(mat.clearcoat).toBeLessThan(0.5);
          }
        }
        disposeMaterials(vis.root);
      }
    } finally { RENDER.carPaintBoost = boost; refreshCarMaterials(); }
  });
});
