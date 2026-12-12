import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CUSTOM_SLOTS, PAINTS, resolveLoadout } from '../src/car/customization';
import { CAR_MODELS, getCarModel } from '../src/car/models';
import { clearCarMaterials, refreshCarMaterials } from '../src/car/carMesh';
import { anchorsFor } from '../src/render/fx/carAnchors';
import { defaultRaceSetup, entrantPaint, raceSetupFromSearch } from '../src/game/raceSetup';

afterEach(clearCarMaterials);
describe('G4 customization', () => {
  it('has unique, namespaced catalogue ids and all four finishes', () => {
    expect(new Set(PAINTS.map(p => p.id)).size).toBe(PAINTS.length);
    expect(PAINTS.every(p => p.id.startsWith('paint:'))).toBe(true);
    expect(new Set(PAINTS.map(p => p.spec.finish)).size).toBe(4);
  });
  it('resolves car and slot defaults, ignores future slots, and returns independent specs', () => {
    const a = resolveLoadout({ carId: 'future', slots: { paint: 'future', wheels: 'future' } });
    expect(a.car.id).toBe('default'); expect(a.slots).toEqual({ paint: CUSTOM_SLOTS.paint.default });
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
    const base = defaultRaceSetup(), setup = raceSetupFromSearch('?car=test-fast&paint=paint:pearl-white');
    const player = setup.entrants.find(e => e.driver === 'player')!;
    expect(player.loadout?.carId).toBe('test-fast');
    expect(entrantPaint(player, 0)).toEqual(PAINTS[2].spec);
    expect(setup.entrants.filter(e => e.driver !== 'player')).toEqual(base.entrants.filter(e => e.driver !== 'player'));
  });
});

describe('G4 node-safe model builds', () => {
  it('falls back to the hero model', () => { expect(getCarModel('future')).toBe(CAR_MODELS['arcade-coupe']); });
  it.each(Object.values(CAR_MODELS))('$id shares cached geometry, has budgeted body and real FX nodes', model => {
    const a = model.build(PAINTS[0].spec), b = model.build(PAINTS[2].spec);
    expect(a.spinners).toHaveLength(4); expect(a.frontPivots).toHaveLength(2);
    expect(a.body.children.filter(o => o instanceof THREE.Mesh).length).toBeLessThanOrEqual(8);
    const meshes = (v: typeof a) => { const out: THREE.Mesh[] = []; v.root.traverse(o => { if (o instanceof THREE.Mesh) out.push(o); }); return out; };
    const am = meshes(a), bm = meshes(b);
    am.forEach((m, i) => { expect(m.geometry).toBe(bm[i].geometry); expect(m.geometry.userData.appLifetime).toBe(true); });
    expect(am[0].material).not.toBe(bm[0].material);
    for (const name of ['exhaust_L', 'exhaust_R', 'taillight_L', 'taillight_R', 'spoiler_L', 'spoiler_R', 'wheel_RL', 'wheel_RR', 'wheel_FL', 'wheel_FR']) {
      expect(a.root.getObjectByName(`fx_${name}`)).toBeDefined();
    }
    const fx = anchorsFor(a.root);
    expect(fx.exhausts).toHaveLength(2); expect(fx.spoilerTips).toHaveLength(2);
    expect(fx.rearWheels.map(w => [w.x, w.z])).toEqual([[0.98, -1.45], [-0.98, -1.45]]);
    fx.exhausts.forEach(e => { expect(e.dz).toBeCloseTo(-1); expect(e.z).toBeLessThan(-2.3); });
    const node = a.root.getObjectByName('fx_spoiler_L')!;
    expect(fx.spoilerTips).toContainEqual({ x: node.position.x, y: node.position.y, z: node.position.z });
    refreshCarMaterials();
    for (const m of [...am, ...bm]) for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.dispose();
  });
});
