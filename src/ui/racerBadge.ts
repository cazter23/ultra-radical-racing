import type { Car } from '../car/Car';
import type { racerIdentity } from '../game/racerIdentity';

export function paintBadge(el: HTMLElement, car: Car, identity: ReturnType<typeof racerIdentity>) {
  const { crew, number, styleLabel } = identity;
  el.dataset.crew = crew?.id ?? '';
  el.style.setProperty('--badge', '#' + (crew?.primary ?? car.hex).toString(16).padStart(6, '0'));
  const baseTitle = crew ? `${crew.name} #${number}` : car.definition.name;
  el.title = styleLabel ? `${baseTitle} · ${styleLabel}` : baseTitle;
  el.setAttribute('aria-label', el.title);
  el.textContent = number;
}
