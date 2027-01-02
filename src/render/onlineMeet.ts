import * as T from 'three';
import { resolveLoadout, TUNE_SLOTS, type CarLoadout } from '../car/customization';
import { getCarModel } from '../car/models';
import { setMeetHeadlights, updateCarVisual } from '../car/models/kit';
import { contactShadow } from './carMeetStage';
import { disposeScene } from './disposeScene';

export interface OnlineMeetPlayer {
  peerId: number;
  loadout: CarLoadout;
  name: string;
  isHost: boolean;
  isLocal: boolean;
  ready: boolean;
  rttMs: number;
}
export type MeetProjection = (id: number, x: number, y: number) => void;

// Center bays first. The outer pair sit a little further back, clear of the crowd.
const bays = [-1.52, 1.52, -4.56, 4.56];
export function assignBays(previous: ReadonlyMap<number, number>, ids: number[]) {
  const next = new Map<number, number>();
  for (const id of ids) {
    const slot = previous.get(id);
    if (slot !== undefined) next.set(id, slot);
  }
  const occupied = new Set(next.values());
  for (const id of ids) {
    if (next.has(id)) continue;
    const slot = bays.findIndex((_, i) => !occupied.has(i));
    if (slot < 0) break;
    next.set(id, slot);
    occupied.add(slot);
  }
  return next;
}

function appearance(loadout: CarLoadout) {
  const { paint, ...parts } = loadout.slots;
  for (const slot of TUNE_SLOTS) delete parts[slot];
  return { paint, key: JSON.stringify([loadout.carId, parts]) };
}

function parkedCar(slot: number, loadout: CarLoadout, ready: boolean, now: number) {
  const group = new T.Group();
  const x = bays[slot];
  const z = slot < 2 ? 1.65 : 1;
  const yaw = -Math.sign(x) * .32;
  const resolved = resolveLoadout(loadout);
  const model = getCarModel(resolved.car.model);
  const visual = model.build(resolved.paint, resolved.mods);
  group.add(visual.root);
  contactShadow(group, 0)(visual);
  group.rotation.y = yaw;
  group.position.set(x, 0, z);
  return { group, visual, model, x, z, ready, ...appearance(loadout),
    arrival: now, departure: 0, flash: 0 };
}

export function createOnlineMeet(scene: T.Scene, camera: T.PerspectiveCamera, dirty: () => void) {
  type Parked = ReturnType<typeof parkedCar>;
  const cars = new Map<number, Parked>();
  let slots = new Map<number, number>();
  const anchor = new T.Vector3();
  const target = new T.Vector3();
  let project: MeetProjection | undefined;
  let launch = 0;
  function remove(id: number, car: Parked) {
    car.group.removeFromParent();
    disposeScene(car.group);
    cars.delete(id);
    dirty();
  }
  function sync(players: readonly OnlineMeetPlayer[], onProject: MeetProjection) {
    project = onProject;
    const now = performance.now();
    const next = assignBays(slots, players.map(p => p.peerId));
    const used = new Set(next.values());
    for (const [id, car] of cars) {
      if (next.has(id)) continue;
      if (used.has(bays.indexOf(car.x))) remove(id, car);
      else car.departure ||= now;
    }
    slots = next;
    for (const p of players) {
      const slot = slots.get(p.peerId);
      if (slot === undefined) continue;
      const car = cars.get(p.peerId);
      const { paint, key } = appearance(p.loadout);
      if (!car || car.key !== key) {
        if (car) remove(p.peerId, car);
        const fresh = parkedCar(slot, p.loadout, p.ready, now);
        if (car) fresh.arrival -= 240;
        scene.add(fresh.group);
        cars.set(p.peerId, fresh);
        dirty();
        continue;
      }
      if (car.paint !== paint) {
        const resolved = resolveLoadout(p.loadout);
        updateCarVisual(car.visual, resolved.paint, car.model.style, resolved.mods);
        car.paint = paint;
        dirty();
      }
      if (!car.ready && p.ready) car.flash = now;
      car.ready = p.ready;
    }
  }
  function frame(now: number, reduced: boolean, lightCar?: (root: T.Object3D, light: T.MeshBasicMaterial) => void) {
    let left = Infinity, right = -Infinity;
    for (const [id, car] of cars) {
      const exit = car.departure ? (reduced ? 1 : Math.max(0, (now - car.departure) / 320)) : 0;
      if (exit >= 1) { remove(id, car); continue; }
      const entry = reduced ? 0 : Math.max(0, 1 - Math.max(0, now - car.arrival) / 550);
      const offset = 1.1 * entry ** 3 + exit ** 2 * 2.4;
      const group = car.group;
      if (group.position.z !== car.z + offset) {
        group.position.z = car.z + offset;
        group.position.x = car.x + offset * Math.tan(group.rotation.y);
        for (const wheel of car.visual.spinners) wheel.rotation.x = offset / .34;
        dirty();
      }
      const light = car.visual.underglowMat;
      light.visible = !lightCar;
      light.opacity = Math.min(.34, .14 * light.userData.boost);
      lightCar?.(group, light);
      if (car.flash) {
        const gain = reduced ? 0 : Math.max(0, 1 - (now - car.flash) / 320);
        setMeetHeadlights(car.visual, 1 + gain * 4);
        if (!gain) car.flash = 0;
      }
      left = Math.min(left, car.x);
      right = Math.max(right, car.x);
    }
    if (!cars.size) return;
    const center = (left + right) / 2;
    const distance = Math.max(7.7, (right - left + 4) / (.47 * camera.aspect) + 1.5);
    const push = launch && !reduced ? T.MathUtils.clamp((now - launch) / 260, 0, 1) : 0;
    camera.position.set(center, 1.3 + distance * .175, 1.4 + distance - push * .9);
    camera.setViewOffset(innerWidth, innerHeight, innerWidth * .158, 0, innerWidth, innerHeight);
    camera.lookAt(target.set(center, .97, 1.4));
    camera.updateMatrixWorld();
    for (const [id, car] of cars) {
      if (car.departure) continue;
      anchor.set(car.group.position.x, 1.94, car.group.position.z).project(camera);
      project?.(id, (anchor.x + 1) * .5, (1 - anchor.y) * .5);
    }
  }
  function clear() {
    for (const [id, car] of cars) remove(id, car);
    slots.clear();
    project = undefined;
    launch = 0;
  }
  return { sync, frame, clear, launch() { launch = performance.now(); } };
}
