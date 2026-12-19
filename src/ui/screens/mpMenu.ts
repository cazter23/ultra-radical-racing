import { button, el, printMenu, screen } from '../widgets';
import { onlineRoomScreen } from './mpLobby';
import { splitSetup } from './splitSetup';

export interface MpMenuHandlers {
  onOpenOnline?: () => void;
}

let registeredHandlers: MpMenuHandlers = {};
export function setMpMenuHandlers(handlers: MpMenuHandlers) {
  registeredHandlers = handlers;
}


function arcadeCabinet(player: number, ink: string) {
  return `<g stroke="#161428" stroke-width="5" stroke-linejoin="round">
    <path fill="${ink}" d="M0 5H126L144 27L133 52V104L151 134V228L124 244H-9V138L7 107V54L-6 34Z"/>
    <path fill="#272139" d="M126 5L144 27L133 52V104L151 134V228L124 244V144L107 112V53L122 32Z"/>
    <path fill="#fff2bd" d="M-6 5H126L119 37H-2Z"/>
    <path d="M8 42H109V115H9Z" fill="#17182c"/>
    <path d="M17 50H102V105H17Z" fill="#68ded5" stroke-width="2"/>
    <path fill="#ffedbe" stroke="none" d="M17 84L41 63L59 76L79 55L102 81V105H17Z"/>
    <path d="M18 104L57 76H69L97 104" fill="#27213a" stroke="none"/>
    <path stroke="#fff3ce" stroke-width="3" d="M62 81L61 88M60 94L59 102"/>
    <path fill="#fff1cb" d="M7 114H110L125 145H-9Z"/>
    <path d="M17 158H96V224H17Z" fill="#19162b"/>
    <path stroke="${ink}" d="M29 205L76 166M40 213L87 174M60 213L87 190"/>
    <circle cx="54" cy="129" r="21" fill="#151327"/>
    <circle cx="54" cy="129" r="15" fill="none" stroke="#fff2d3" stroke-width="3"/>
    <path stroke="#fff2d3" stroke-width="3" d="M39 128H69M54 128V144"/>
    <path d="M98 135V115"/><circle cx="98" cy="114" r="6" fill="#ff4045" stroke-width="3"/>
    <path d="M7 16H31M7 24H23M87 16H111M95 24H111" stroke-width="4"/>
    <text x="58" y="31" text-anchor="middle" font-family="Teko,sans-serif" font-weight="800" font-style="italic" font-size="28" fill="#171323" stroke="none">${player}P</text>
  </g>`;
}

function poster(local: boolean) {
  if (local) return `<svg viewBox="0 0 480 300">
    <path fill="#ffbf50" d="M0 20L480 0V32L0 69ZM0 208L480 128V156L0 230Z"/>
    <path fill="#1c162f" d="M0 249L480 193V300H0Z"/>
    <path stroke="#fff1bf" stroke-width="7" d="M0 281L480 216M40 300L480 240"/>
    <path fill="none" stroke="#1c162f" stroke-width="9" d="M166 76C198 -30 275 129 316 40"/>
    <g transform="translate(243 18) skewX(-6) scale(.93)">${arcadeCabinet(2,'#ff425a')}</g>
    <g transform="translate(78 28) skewX(-6) scale(1.02)">${arcadeCabinet(1,'#ff872b')}</g>
    <path fill="none" stroke="#0c0e22" stroke-width="7" d="M155 249C190 302 356 217 325 272S182 230 420 262"/>
    <g transform="translate(385 220) rotate(10)" fill="#fff0be" stroke="#11152a" stroke-width="4">
      <rect width="32" height="49" rx="6"/><ellipse cx="16" cy="4" rx="15" ry="4"/>
      <path fill="#da3526" d="M0 21L32 14V31L0 39Z"/>
    </g></svg>`;

  const skyline = Array.from({ length: 33 }, (_, i) => {
    const y = 110 + (i * 59 % 98);
    return `<path d="M${i*15} 255V${y}h14V255Z"/>
      <path stroke="#ffe197" stroke-dasharray="3 4" stroke-width="4" d="M${i*15+2} ${y+9}h11m-11 10h11m-11 10h11"/>`;
  }).join('');
  return `<svg viewBox="0 0 480 300" fill="#101632">
    <path fill="#85dfee" d="M0 130L480 58V221H0Z"/>
    <path fill="#ffc5a6" d="M0 187L480 99V209H0Z"/>
    <g fill="none" stroke="#e5ffff" stroke-width="3">
      ${[28,52,87,132,189].map(r => `<circle cx="294" cy="47" r="${r}"/>`).join('')}
    </g>
    ${skyline}
    <path d="M0 247L480 190V300H0Z"/>
    <g stroke="#101632" stroke-width="7" fill="none">
      <path d="M213 262L294 48L364 240M294 46V12M254 143H330L228 218H356L255 143M272 105H316M241 179H345M199 258L380 252"/>
      <path d="M0 90Q181 192 294 53Q385 171 485 60M0 76Q148 176 294 53" stroke-width="3"/>
    </g>
    <path fill="#fff3dc" d="M231 181L244 148H337L348 177Z"/>
    <path fill="#fa463d" d="M239 160H342L346 171L235 174Z"/>
    <path d="M87 252L119 184L130 193L111 252ZM51 176Q44 251 157 188Z"/>
    <path stroke="#101632" stroke-width="5" d="M89 196L115 151"/><circle cx="115" cy="151" r="7"/>
    <circle cx="294" cy="47" r="11" fill="#ff374c" stroke="#fff1db" stroke-width="4"/>
    <path stroke="#3a73ff" stroke-width="5" d="M0 277L172 258M111 300L476 251M380 290L480 277"/>
  </svg>`;
}

export function mpMenu() {
  return screen('board mp-hub', 'Multiplayer', (body, ctx) => {
    const modeButton = (local: boolean, onClick: () => void) => {
      const btn = button('', onClick, 'mp-mode-btn');
      const print = el('span', 'duel-print');
      print.setAttribute('aria-hidden', 'true');
      print.innerHTML = poster(local);
      btn.append(print, el('strong', '', local ? 'Local Battle' : 'Online Battle'),
        el('small', '', local ? 'Splitscreen  /  Same PC' : 'Room code  /  Separate PCs'));
      return btn;
    };
    const splitBtn = modeButton(true, () => ctx.nav.push(splitSetup()));
    splitBtn.autofocus = true;
    const onlineBtn = modeButton(false, () => {
      if (registeredHandlers.onOpenOnline) registeredHandlers.onOpenOnline();
      else ctx.nav.push(onlineRoomScreen());
    });

    const menu = printMenu(splitBtn, onlineBtn);

    body.append(menu, el('p', 'battle-entry', '2–4 players   /   Free play   /   All cars unlocked'));
  });
}
