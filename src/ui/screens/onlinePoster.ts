import { resolveLoadout, type CarLoadout } from '../../car/customization';
import { battleCar } from '../battlePrint';

function car(id: string, color: string, x: number, y: number, scale: number) {
  const art = battleCar(id).replace('<svg ', '<svg width="590" height="268" ');
  return `<g transform="translate(${x} ${y}) scale(${scale})" style="--paint:${color}">
    <g opacity=".18" transform="translate(0 486) scale(1 -.94)">${art}</g>
    <ellipse cx="300" cy="219" rx="250" ry="32" fill="#040a21"/>
    ${art}
    <path class="night-beam" d="M549 142l180 -36v61Z" fill="#9dfaff" opacity=".35"/>
  </g>`;
}

export function nightPoster(loadout?: CarLoadout) {
  const hero = resolveLoadout(loadout ?? { carId: 'shinkai-rs', slots: {} });
  const repeat = (n: number, draw: (i: number) => string) => Array.from({ length: n }, (_, i) => draw(i)).join('');
  return `<svg viewBox="${loadout ? '0 0 1200 680' : '490 96 710 444'}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="night-sky" x2="0" y2="1">
        <stop stop-color="#101334"/><stop offset=".42" stop-color="#185c9c"/><stop offset=".67" stop-color="#eb688b"/><stop offset="1" stop-color="#202047"/>
      </linearGradient>
      <linearGradient id="night-road" x2=".3" y2="1">
        <stop stop-color="#131837"/><stop offset=".5" stop-color="#333268"/><stop offset="1" stop-color="#090e25"/>
      </linearGradient>
      <pattern id="night-glass" width="16" height="23" patternUnits="userSpaceOnUse">
        <path fill="#286298" d="M0 0h11v4H0zM0 10h4v5H0z"/><path fill="#ffd890" d="M7 10h4v5H7z"/>
      </pattern>
      <pattern id="night-ink" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".9" fill="#00052b"/></pattern>
    </defs>
    <path fill="url(#night-sky)" d="M0 0H1200V680H0z"/>
    <circle cx="885" cy="190" r="119" fill="#59edff" opacity=".13"/>
    <circle cx="885" cy="190" r="99" fill="#c3f7f2"/>
    ${repeat(10, i => `<path d="M780 ${185+i*10}h210" stroke="#3089b3" stroke-width="${1+i*.6}"/>`)}
    ${repeat(27, i => {
      const x = 43*i+75, y = 85+(i*91%175);
      return `<g transform="translate(${x} ${y})"><path fill="#101738" d="M0 320V0h12v-12h16V0h19v320Z"/>
        <path fill="url(#night-glass)" d="M5 6h36v265H5Z"/><path stroke="#60dedc" d="M45 0v240"/>
        <path stroke="#101738" stroke-width="3" d="M20 0v-33"/><circle class="night-led" cx="20" cy="-33" r="3" fill="#ff4671"/></g>`;
    })}
    <path fill="url(#night-ink)" d="M0 0H1200V390H0z"/>
    <g transform="rotate(-9 850 260)">
      <path d="M0 290h1300v61H0zM600 340h68v155h-68zM1010 340h84v156h-84z" fill="#080d28"/>
      <path d="M0 299h1300M0 339h1300" stroke="#5474ae" stroke-width="5"/>
      <path d="M0 306h1300" stroke="#36edff" stroke-width="3"/>
      <path d="M0 322h1300" stroke="#485486" stroke-width="12" stroke-dasharray="6 27"/>
      ${repeat(8, i => `<path d="M${i*180} 290v-94l-20 -10h-26" fill="none" stroke="#091736" stroke-width="5"/>
      <path d="M${i*180-46} 191h26" stroke="#fff5c7" stroke-width="5"/>`)}
      <g class="night-traffic" stroke-width="5"><path d="M0 285h125" stroke="#ff5378"/><path d="M180 282h70" stroke="#dcffff"/></g>
    </g>
    <g transform="translate(978 98) skewY(-9)" fill="#10244b" stroke="#45f4f9" stroke-width="4">
      <path d="M0 0h175v84H0Z"/><path d="M18 58l32 -32m-25 0h25v25" fill="none" stroke="#fff3cf" stroke-width="7"/>
      <text x="67" y="44" font-family="Barlow Condensed,sans-serif" font-size="35" font-style="italic" font-weight="800" stroke="none" fill="#fff3cf">BAY 07</text>
      <path class="night-led" d="M68 61h88" stroke="#ff527d" stroke-width="8" stroke-dasharray="14 4"/>
    </g>
    <path fill="url(#night-road)" d="M0 411L1200 322V680H0Z"/>
    <path d="M0 408L1200 320M0 426L1200 338" stroke="#60e6fe" stroke-width="4"/>
    <path d="M630 405L19 680h82l564 -275M1012 380l186 300h-40L990 380Z" fill="#909bcd"/>
    ${repeat(90, i => `<path d="M${(i*181)%1200} ${381+(i*97)%300}l${8+i%62} -2" stroke="${['#ff4e91','#34ecff','#6b7dec'][i%3]}" stroke-width="${i%4+1}" opacity=".46"/>`)}
    <g transform="translate(1690 0) scale(-1 1)">${car('vector-s','#fc4464',538,302,.43)}</g>
    ${car(hero.car.id, '#' + hero.paint.base.toString(16).padStart(6,'0'), 493, 253, 1.02)}
    <g class="night-rain" stroke="#b7f9ff" opacity=".25">${repeat(100, i => `<path d="M${i*173%1340} ${i*79%810-120}l-9 22"/>`)}</g>
  </svg>`;
}
