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
    const title = el('h2', '', 'Choose Mode');
    const desc = el('p', 'mp-note', '');
    info.append(title, desc);

    const setInfo = (heading: string, text: string) => {
      title.textContent = heading;
      desc.textContent = text;
    };

    const splitBtn = button('Local Splitscreen · Same PC (2–4 Players)', () => {
      ctx.nav.push(splitSetup());
    }, 'primary');
    splitBtn.onfocus = () => setInfo(
      'Local Splitscreen',
      'Play offline on one PC with 2–4 players + optional AI rivals. P1 uses WASD, P2 uses Arrow keys (or plug in gamepads).',
    );
    splitBtn.autofocus = true;

    const onlineBtn = button('Online / Lab Room · Multi-PC (2–4 PCs)', () => {
      if (registeredHandlers.onOpenOnline) {
        registeredHandlers.onOpenOnline();
      } else {
        ctx.nav.push(onlineRoomScreen());
      }
    });
    onlineBtn.onfocus = () => setInfo(
      'Multi-PC Room Code (School Lab Friendly)',
      'Create or join a 4-letter room code across separate lab PCs over port 443 WebSockets. Each player gets a full screen and keyboard.',
    );

    setInfo(
      'Local Splitscreen',
      'Play offline on one PC with 2–4 players + optional AI rivals. P1 uses WASD, P2 uses Arrow keys (or plug in gamepads).',
    );

    body.append(list(splitBtn, onlineBtn), info);
  });
}
