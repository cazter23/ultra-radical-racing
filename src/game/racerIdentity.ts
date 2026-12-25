import type { Car } from '../car/Car';
import type { CarMods } from '../car/customization';
import { CREWS } from '../car/crews';
import { DRIVING_STYLES } from '../ai/personality';
import { getRival } from './rivals';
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
    styleLabel: '',
  };
}

export function gridIdentities(world: World<Car>) {
  let rivalIndex = 0;
  let playerPos = 0;
  const isMp = world.players.length > 1;
  return new Map(world.cars.map(car => {
    if (car.role === 'player') {
      if (!isMp && car === world.player) {
        return [car, racerIdentity(-1, liveries.get(car))] as const;
      }
      const pIdx = car.playerIndex ?? playerPos++;
      const crewMods = liveries.get(car);
      const crew = CREWS.find(c => c.id === crewMods?.livery);
      return [car, {
        name: car.label ?? `P${pIdx + 1}`,
        crew,
        number: crew ? crewMods?.crewNumber ?? crew.numbers[0] : '',
        styleLabel: '',
      }] as const;
    }
    const idx = rivalIndex++;
    const rival = getRival(car.rivalId);
    if (rival || car.label) {
      const crewMods = liveries.get(car);
      const crew = CREWS.find(c => c.id === (rival?.crewId ?? crewMods?.livery));
      return [car, {
        name: car.label ?? rival?.name ?? names[idx] ?? `RIVAL ${idx + 1}`,
        crew,
        number: rival?.number ?? (crew ? crewMods?.crewNumber ?? crew.numbers[0] : ''),
        styleLabel: rival ? DRIVING_STYLES[rival.style].label : '',
      }] as const;
    }
    return [car, racerIdentity(idx, liveries.get(car))] as const;
  }));
}

export function paintBadge(el: HTMLElement, car: Car, identity: ReturnType<typeof racerIdentity>) {
  const { crew, number, styleLabel } = identity;
  el.dataset.crew = crew?.id ?? '';
  el.style.setProperty('--badge', '#' + (crew?.primary ?? car.hex).toString(16).padStart(6, '0'));
  const baseTitle = crew ? `${crew.name} #${number}` : car.definition.name;
  el.title = styleLabel ? `${baseTitle} · ${styleLabel}` : baseTitle;
  el.setAttribute('aria-label', el.title);
  el.textContent = number;
}
