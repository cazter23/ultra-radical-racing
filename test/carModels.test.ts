import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  BODY_KITS, CALIPERS, CUSTOM_SLOTS, DRIFT_TIERS, ENGINE_TIERS, HEADLIGHTS, LIVERIES,
  LIVERY_ACCENTS, PAINT_FINISHES, PAINTS, RIM_FINISHES, STANCES, TURBO_TIERS,
  TYRE_TIERS, TYRE_WALLS, UNDERGLOWS, WHEELS, WINGS,
  defaultSlots, resolveCarStats, resolveLoadout,
} from '../src/car/customization';
import { CAR_MODELS, getCarModel } from '../src/car/models';
import { CAR_LOD, updateCarVisual } from '../src/car/models/kit';
import { SHAPES, buildGeometry } from '../src/car/models/shapes';
import { clearCarMaterials, refreshCarMaterials } from '../src/car/carMesh';
import { anchorsFor } from '../src/render/fx/carAnchors';
import { defaultRaceSetup, entrantPaint, raceSetupFromSearch } from '../src/game/raceSetup';
import { Car } from '../src/car/Car';
import { carRatings, DEFAULT_CAR } from '../src/car/cars';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { RENDER } from '../src/render/renderConfig';
import { CREWS, gridCrew } from '../src/car/crews';
import { isSlotOwned, loadGarage } from '../src/meta/garage';
import { SHINKAI_TRANSIT, sampleTransit } from '../src/render/transit';
import { FX } from '../src/game/fx';
import { getTrack } from './harness';

function disposeMaterials(root: THREE.Object3D) {
  const materials = new Set<THREE.Material>();
  root.traverse(o => { if (o instanceof THREE.Mesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) materials.add(m); });
  for (const m of materials) m.dispose();
}

afterEach(clearCarMaterials);
describe('G4 customization', () => {
  it('has unique, namespaced catalogue ids across all visual and performance slots', () => {
    const groups: [readonly { id: string }[], string][] = [
      [PAINTS, 'paint:'], [PAINT_FINISHES, 'finish:'], [WHEELS, 'wheel:'], [RIM_FINISHES, 'rim:'],
      [TYRE_WALLS, 'tyre:'], [CALIPERS, 'caliper:'], [STANCES, 'stance:'], [LIVERIES, 'livery:'],
      [LIVERY_ACCENTS, 'accent:'], [BODY_KITS, 'kit:'], [WINGS, 'wing:'], [HEADLIGHTS, 'head:'],
      [UNDERGLOWS, 'glow:'], [ENGINE_TIERS, 'engine:'], [TURBO_TIERS, 'turbo:'],
      [TYRE_TIERS, 'tyres:'], [DRIFT_TIERS, 'drift:'],
    ];
    for (const [opts, prefix] of groups) {
      expect(new Set(opts.map(o => o.id)).size).toBe(opts.length);
      expect(opts.every(o => o.id.startsWith(prefix))).toBe(true);
    }
    expect(new Set(PAINTS.map(p => p.spec.finish)).size).toBeGreaterThanOrEqual(4);
  });
  it('resolves car and slot defaults, ignores future slots, and returns independent specs', () => {
    const a = resolveLoadout({ carId: 'future', slots: { paint: 'future', horn: 'future' } });
    expect(a.car.id).toBe('shinkai-rs');
    expect(a.slots).toEqual(defaultSlots());
    expect(a.paint).toEqual(PAINTS[0].spec);
    a.paint.base = 0; expect(PAINTS[0].spec.base).not.toBe(0);
    expect(resolveLoadout({ carId: 'test-fast', slots: { paint: PAINTS[3].id } }).paint).toEqual(PAINTS[3].spec);
  });
  it('automatically resolves a newly registered slot', () => {
    CUSTOM_SLOTS.horn = { options: [{ id: 'horn:stock' }], default: 'horn:stock' };
    try { expect(resolveLoadout({ carId: 'default', slots: {} }).slots.horn).toBe('horn:stock'); }
    finally { delete CUSTOM_SLOTS.horn; }
  });
  it('builds custom wheels, stance, swappable wings, liveries, lights and underglow within mesh budget', () => {
    const custom = resolveLoadout({
      carId: 'shinkai-rs',
      slots: {
        paint: 'paint:bay-blue', wheels: 'wheel:dish', rimFinish: 'rim:gold',
        caliper: 'caliper:cyan', stance: 'stance:slammed', livery: 'livery:kanjo',
        wing: 'wing:gt', headlights: 'head:yellow', underglow: 'glow:cyan',
      },
    });
    const vis = getCarModel(custom.car.model).build(custom.paint, custom.mods);
    expect(vis.body.children.filter(o => o instanceof THREE.Mesh).length).toBeLessThanOrEqual(10);
    const paintMat = (vis.body.getObjectByName('body_paint') as THREE.Mesh).material as THREE.MeshPhysicalMaterial;
    expect(paintMat.map?.userData.appLifetime).toBe(true);
    expect(vis.body.position.y).toBeCloseTo(-0.055, 6);
    expect(vis.underglowMat.userData.customColor).toBe(0x00e5ff);
    expect(vis.underglowMat.userData.boost).toBeGreaterThan(1);
    disposeMaterials(vis.root);

    for (const model of Object.values(CAR_MODELS)) {
      for (const wing of WINGS) {
        const w = resolveLoadout({ carId: 'shinkai-rs', slots: { wing: wing.id } });
        const a = model.build(w.paint, w.mods);
        const b = model.build(w.paint, w.mods);
        expect(a.body.children.filter(o => o instanceof THREE.Mesh).length).toBeLessThanOrEqual(10);
        expect(a.root.getObjectByName('fx_spoiler_L')).toBeDefined();
        expect(a.root.getObjectByName('fx_spoiler_R')).toBeDefined();
        const pa = a.body.getObjectByName('body_paint') as THREE.Mesh;
        const pb = b.body.getObjectByName('body_paint') as THREE.Mesh;
        expect(pa.geometry).toBe(pb.geometry);
        expect(pa.geometry.userData.appLifetime).toBe(true);
        disposeMaterials(a.root); disposeMaterials(b.root);
      }
      for (const kit of BODY_KITS) {
        const k = resolveLoadout({ carId: 'shinkai-rs', slots: { bodyKit: kit.id } });
        const v = model.build(k.paint, k.mods);
        expect(v.body.children.filter(o => o instanceof THREE.Mesh).length).toBeLessThanOrEqual(10);
        disposeMaterials(v.root);
      }
    }
  });
  it('resolves performance upgrades with bit-exact stock identity and monotonic gains', () => {
    const stock = resolveCarStats(DEFAULT_CAR, defaultSlots());
    expect(stock).toEqual(DEFAULT_CAR.stats);
    expect(stock).not.toBe(DEFAULT_CAR.stats);
    const upgraded = resolveCarStats(DEFAULT_CAR, {
      ...defaultSlots(),
      engine: 'engine:radical', turbo: 'turbo:radical', tyres: 'tyres:radical', drift: 'drift:radical',
    });
    expect(upgraded.maxSpeed).toBeGreaterThan(stock.maxSpeed);
    expect(upgraded.accel).toBeGreaterThan(stock.accel);
    expect(upgraded.extraAccel).toBeGreaterThan(stock.extraAccel);
    expect(upgraded.drainRate).toBeLessThan(stock.drainRate);
    expect(upgraded.grip).toBeGreaterThan(stock.grip);
    expect(upgraded.maxSlip).toBeGreaterThan(stock.maxSlip);
    const baseR = carRatings(DEFAULT_CAR);
    const upR = carRatings({ ...DEFAULT_CAR, stats: upgraded });
    expect(upR.speed).toBeGreaterThan(baseR.speed);
    expect(upR.acceleration).toBeGreaterThan(baseR.acceleration);
    expect(upR.handling).toBeGreaterThan(baseR.handling);
    expect(upR.drift).toBeGreaterThan(baseR.drift);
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
    const exhaustNodes: THREE.Object3D[] = [];
    a.root.traverse(o => { if (o.name.startsWith('fx_exhaust_')) exhaustNodes.push(o); });
    expect(exhaustNodes.length).toBeGreaterThan(0);
    expect(fx.exhausts).toHaveLength(exhaustNodes.length);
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
  it('builds an unregistered seventh model id with fallback plate and panels', () => {
    const style = CAR_MODELS['bay-muscle'].style;
    const geo = buildGeometry('neo-coupe', SHAPES['bay-muscle'], style);
    expect(geo.parts.paint!.attributes.printCoord).toBeDefined();
    expect(geo.quarter).toBeGreaterThan(0);
  });
  it.each(Object.values(CAR_MODELS))('$id swaps to a low-draw shell beyond the LOD distance and back', model => {
    const vis = model.build(PAINTS[1].spec);
    const camera = new THREE.PerspectiveCamera();
    const lod = vis.root.getObjectByName('car_lod') as THREE.LOD;
    const drawn = () => {
      let n = 0;
      vis.root.traverseVisible(o => { if (o instanceof THREE.Mesh) n++; });
      return n;
    };
    const near = drawn();
    expect(near).toBeLessThanOrEqual(26);
    camera.position.set(0, 3, -(CAR_LOD.distance + 20)); camera.updateMatrixWorld(); vis.root.updateMatrixWorld();
    lod.update(camera);
    expect(drawn()).toBeLessThanOrEqual(7);
    expect(vis.root.getObjectByName('body_far')!.visible).toBe(true);
    expect(vis.root.getObjectByName('body_paint')!.visible).toBe(false);
    // Hysteresis: just inside the edge stays far, well inside returns to full detail.
    camera.position.set(0, 0, -CAR_LOD.distance * 0.97); camera.updateMatrixWorld(); lod.update(camera);
    expect(vis.root.getObjectByName('body_far')!.visible).toBe(true);
    camera.position.set(0, 3, -8); camera.updateMatrixWorld(); lod.update(camera);
    expect(drawn()).toBe(near);
    disposeMaterials(vis.root);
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

describe('Shinkai 2045',()=>{
  it('keeps cash and purchases while adding all crew designs to older garages',()=>{
    const state=loadGarage({getItem:()=>JSON.stringify({cash:712,ownedParts:['wing:gt']}),setItem:()=>{}});
    expect(state.cash).toBe(712);
    expect(state.ownedParts).toContain('wing:gt');
    for(const c of CREWS) {
      expect(isSlotOwned(state,DEFAULT_CAR.id,'livery','livery:'+c.id)).toBe(true);
      expect(state.ownedParts).toContain('livery:'+c.id);
    }
    expect([0,1,2,3,4].map(i=>gridCrew(i).id)).toEqual(['apex','redshift','pixel','redshift','apex']);
  });
  it('wraps the train only beyond both covered ends and repeats on restart',()=>{
    const naru=SHINKAI_TRANSIT.naru;
    const dwellMid=naru.leg1EndTime+naru.def.dwellDuration*0.5-naru.def.phaseOffset;
    const dwell=sampleTransit(naru,dwellMid);
    expect(dwell.phase).toBe('dwell');
    expect(dwell.centerS).toBe(naru.def.stopS);
    expect(dwell.doorOpen).toBeCloseTo(1,4);
    const wrapBefore=sampleTransit(naru,naru.period-naru.def.phaseOffset-0.01);
    const wrapAfter=sampleTransit(naru,-naru.def.phaseOffset);
    expect(wrapBefore.carriages.every(c=>!c.visible && c.inCover)).toBe(true);
    expect(wrapAfter.carriages.every(c=>!c.visible && c.inCover)).toBe(true);
    expect(sampleTransit(naru,naru.period)).toEqual(sampleTransit(naru,0));
  });
  it.each(Object.values(CAR_MODELS))('$id supports crew paint, braking and GT wing reset',model=>{
    const physics=new PhysicsWorld(null);
    const original=FX.enabled;
    try {
      FX.enabled=true;
      for(const c of CREWS) {
        const {paint,mods,stats}=resolveLoadout({carId:DEFAULT_CAR.id,slots:{livery:'livery:'+c.id,wing:'wing:gt'}});
        expect(stats).toEqual(DEFAULT_CAR.stats);
        const car=new Car(getTrack(),physics,paint.base,'player',null,{...DEFAULT_CAR,model:model.id},paint,mods);
        const {root,wingPivot,brakeMat}=car.vis;
        const mesh=root.getObjectByName('body_paint') as THREE.Mesh<THREE.BufferGeometry,THREE.MeshPhysicalMaterial>;
        expect((mesh.material.map as THREE.DataTexture).image.width).toBe(1024);
        car.phys.placeAt(30,0);
        car.phys.fwdSpeed=50;
        car.syncVisual(1,0.5,1,1);
        expect(wingPivot!.rotation.x).toBeGreaterThan(0.19);
        expect(brakeMat!.emissive.r).toBeGreaterThan(0);
        car.phys.placeAt(35,0);
        car.syncVisual(1,0,0);
        expect(wingPivot!.rotation.x).toBe(0);
        expect(brakeMat!.emissive.r).toBe(0);
        FX.enabled=false;
        car.phys.fwdSpeed=50;
        car.syncVisual(1,0.5,1,1);
        expect(wingPivot!.rotation.x).toBe(0);
        expect(brakeMat!.emissive.r).toBe(0);
        FX.enabled=true;
        disposeMaterials(root);
      }
    } finally { physics.free(); FX.enabled=original; }
  });
  it('builds new street paints, finishes, rims, tyre walls, body kits and 1024px dual-zone tuner liveries within mesh budget', () => {
    const tunerLiveries = [
      'livery:skyline-twin', 'livery:heat-split', 'livery:cyber-circuit',
      'livery:midnight-sweep', 'livery:akiba-drift', 'livery:two-tone', 'livery:full-carbon',
    ] as const;
    for (const livery of tunerLiveries) {
      const { paint, mods } = resolveLoadout({
        carId: 'shinkai-rs',
        slots: {
          paint: 'paint:skyline-silver',
          finish: 'finish:chameleon',
          livery,
          liveryAccent: 'accent:cyan',
          wheels: 'wheel:mesh',
          rimFinish: 'rim:bronze-lip',
          tyreWall: 'tyre:tread7',
          bodyKit: 'kit:widebody',
          underglow: 'glow:blue',
        },
      });
      expect(paint.finish).toBe('chameleon');
      expect(paint.flop).toBeDefined();
      expect(mods.liveryAccent).toBe(0x00e5ff);
      expect(mods.rimLipColor).toBe(0xe2e8f0);
      const vis = getCarModel('arcade-coupe').build(paint, mods);
      expect(vis.body.children.filter(o => o instanceof THREE.Mesh).length).toBeLessThanOrEqual(10);
      const paintMat = (vis.body.getObjectByName('body_paint') as THREE.Mesh).material as THREE.MeshPhysicalMaterial;
      expect(paintMat.map?.userData.appLifetime).toBe(true);
      expect((paintMat.map as THREE.DataTexture).image.width).toBe(1024);
      expect(vis.underglowMat.userData.customColor).toBe(0x1478ff);
      expect(vis.headlightHex).toBe(0xf2f8ff);
      disposeMaterials(vis.root);
    }
    for (const kit of BODY_KITS) {
      const { paint, mods } = resolveLoadout({
        carId: 'vector-s',
        slots: { bodyKit: kit.id, wheels: 'wheel:cyber', tyreWall: 'tyre:neon-cyan', finish: 'finish:chrome' },
      });
      const vis = getCarModel('vector-wedge').build(paint, mods);
      expect(vis.body.children.filter(o => o instanceof THREE.Mesh).length).toBeLessThanOrEqual(10);
      disposeMaterials(vis.root);
    }
    for (const paintId of ['paint:skyline-silver', 'paint:candy-red', 'paint:gold-rush', 'paint:midnight-teal', 'paint:obsidian', 'paint:midnight-purple']) {
      const { paint, mods } = resolveLoadout({ carId: 'vector-s', slots: { paint: paintId, underglow: 'glow:purple' } });
      const vis = getCarModel('vector-wedge').build(paint, mods);
      const mat = (vis.body.getObjectByName('body_paint') as THREE.Mesh).material as THREE.MeshPhysicalMaterial;
      expect(Math.max(mat.color.r, mat.color.g, mat.color.b)).toBeLessThanOrEqual(0.800000001);
      expect(vis.underglowMat.userData.customColor).toBe(0x9c28ff);
      disposeMaterials(vis.root);
    }
    const baseLoad = resolveLoadout({
      carId: 'shinkai-rs',
      slots: { paint: 'paint:sunset-orange', livery: 'livery:skyline-twin', finish: 'finish:gloss' },
    });
    const model = getCarModel(baseLoad.car.model);
    const patchVis = model.build(baseLoad.paint, baseLoad.mods);
    const origMat = patchVis.paintMat;
    const nextLoad = resolveLoadout({
      carId: 'shinkai-rs',
      slots: {
        paint: 'paint:midnight-purple', finish: 'finish:chameleon', livery: 'livery:akiba-drift',
        liveryAccent: 'accent:lime', rimFinish: 'rim:bronze-lip', stance: 'stance:slammed',
        headlights: 'head:cyan', underglow: 'glow:magenta',
      },
    });
    expect(updateCarVisual(patchVis, nextLoad.paint, model.style, nextLoad.mods)).toBe(true);
    expect(patchVis.paintMat).toBe(origMat);
    expect(patchVis.body.position.y).toBeCloseTo(-0.055, 6);
    expect(patchVis.headlightHex).toBe(0x00e5ff);
    expect(patchVis.underglowMat.userData.customColor).toBe(0xff246a);
    disposeMaterials(patchVis.root);
  });
});
