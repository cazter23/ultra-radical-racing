import { button, el, list, screen } from '../widgets';
import { onlineRoomScreen } from './mpLobby';
import { splitSetup } from './splitSetup';

export interface MpMenuHandlers {
  onOpenOnline?: () => void;
}

let registeredHandlers: MpMenuHandlers = {};
export function setMpMenuHandlers(handlers: MpMenuHandlers) {
  registeredHandlers = handlers;
}

export function mpMenu() {
  return screen('board mp-hub', 'Multiplayer', (body, ctx) => {
    const info = el('aside', 'mp-card');
    const tag = el('span', 'mp-pill', 'Free Play · All Cars Unlocked');
    const title = el('h2', '', '');
    const desc = el('p', 'mp-note', '');
    const detail = el('p', 'mp-note mp-subnote', '');
    info.append(tag, title, desc, detail);

    const setInfo = (heading: string, text: string, extra: string) => {
      title.textContent = heading;
      desc.textContent = text;
      detail.textContent = extra;
    };

    const modeButton = (heading: string, meta: string, onClick: () => void, cls = '') => {
      const btn = button('', onClick, cls ? `${cls} mp-mode-btn` : 'mp-mode-btn');
      btn.append(el('strong', '', heading), el('small', '', meta));
      return btn;
    };

    const splitBtn = modeButton('Local Splitscreen', '2–4 Players · Same PC · Offline', () => {
      ctx.nav.push(splitSetup());
    });
    splitBtn.onfocus = () => setInfo(
      'Local Splitscreen',
      'Race offline on one PC with 2–4 players and optional AI rivals. All 6 cars and paints are unlocked.',
      'Controls: P1 uses WASD + L-Shift + Space, P2 uses Arrows + R-Shift + Enter, or plug in USB gamepads.',
    );
    splitBtn.autofocus = true;

    const onlineBtn = modeButton('Online Room', '2–4 Players · Multi-PC · Room Code', () => {
      if (registeredHandlers.onOpenOnline) {
        registeredHandlers.onOpenOnline();
      } else {
        ctx.nav.push(onlineRoomScreen());
      }
    });
    onlineBtn.onfocus = () => setInfo(
      'Online / Lab Room',
      'Create a 4-letter room code or share a one-click invite link across separate PCs over standard port-443 WebSockets.',
      'Each player gets a full screen, full framerate, and their own keyboard or controller.',
    );

    setInfo(
      'Local Splitscreen',
      'Race offline on one PC with 2–4 players and optional AI rivals. All 6 cars and paints are unlocked.',
      'Controls: P1 uses WASD + L-Shift + Space, P2 uses Arrows + R-Shift + Enter, or plug in USB gamepads.',
    );

    const menu = list(splitBtn, onlineBtn);
    menu.addEventListener('pointermove', e => {
      if (!e.movementX && !e.movementY) return;
      const target = e.target instanceof Element ? e.target.closest<HTMLButtonElement>('button:enabled') : null;
      if (target && document.activeElement !== target) target.focus({ preventScroll: true });
    });

    body.append(menu, info);
  });
}
