import type { Car } from '../car/Car';
import type { CarMods } from '../car/customization';
import { CREWS } from '../car/crews';
import type { World } from './world';

const names = ['REN', 'MIKA', 'YUZU', 'DAICHI', 'SORA'];
const liveries = new WeakMap<Car, Pick<CarMods, 'livery' | 'crewNumber'>>();

// Store only the resolved visual choice. The race simulation never reads this map.
export function rememberLivery(car: Car, mods?: CarMods) {
  if (mods) liveries.set(car, { livery: mods.livery, crewNumber: mods.crewNumber });
}

export function racerIdentity(index: number, mods?: Pick<CarMods, 'livery' | 'crewNumber'>) {
  const crew = CREWS.find(c => c.id === mods?.livery);
  return {
    name: index < 0 ? 'YOU' : names[index] ?? `RIVAL ${index + 1}`,
    crew,
    number: crew ? mods?.crewNumber ?? crew.numbers[0] : '',
  };
}

export function gridIdentities(world: World<Car>) {
  let index = 0;
  return new Map(world.cars.map(car =>
    [car, racerIdentity(car === world.player ? -1 : index++, liveries.get(car))] as const));
}

export function paintBadge(el: HTMLElement, car: Car, identity: ReturnType<typeof racerIdentity>) {
  const { crew, number } = identity;
  el.dataset.crew = crew?.id ?? '';
  el.style.setProperty('--badge', '#' + (crew?.primary ?? car.hex).toString(16).padStart(6, '0'));
  el.title = crew ? `${crew.name} #${number}` : car.definition.name;
  el.setAttribute('aria-label', el.title);
  el.textContent = number;
}
