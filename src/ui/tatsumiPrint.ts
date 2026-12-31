import type { LookPresetId } from '../render/lookPresets';
import { at, black, dot, fill, group, ivory, label, line } from './printInk';

const palettes = {
  daylight: {
    sky: '#197bbd', air: '#65cdda', horizon: '#d7f7dc', sun: '#fffbe1', city: '#547d94',
    bay: '#246b8c', shimmer: '#a1f8f0', tower: '#e9f0e7', steel: '#4b6a82', cable: '#e5fcf2',
    road: '#263e54', asphalt: '#586a7b', sign: '#076454', rim: '#fff4c9', lamp: '#fff7cf',
    car: '#f9cf50', shade: '#a66c29', glass: '#6da9c7', rival: '#396da8', rivalShade: '#243954', grain: '#13314e',
  },
  goldenHour: {
    sky: '#4b285a', air: '#c34d72', horizon: '#ffb65e', sun: '#fff1a6', city: '#663f65',
    bay: '#454265', shimmer: '#ffad78', tower: '#55516c', steel: '#23253e', cable: '#ffc37d',
    road: '#212237', asphalt: '#53455c', sign: '#075d51', rim: '#ffda95', lamp: '#fff0ad',
    car: '#eee8da', shade: '#8e778e', glass: '#ab789a', rival: '#ef6d4e', rivalShade: '#79323d', grain: '#27152c',
  },
  dusk: {
    sky: '#241c54', air: '#8c478c', horizon: '#ec95b5', sun: '#ffdec4', city: '#545580',
    bay: '#303964', shimmer: '#e7a4df', tower: '#7779a2', steel: '#242a50', cable: '#e6a9d4',
    road: '#1b213c', asphalt: '#46456b', sign: '#0e6c68', rim: '#f1c4ff', lamp: '#fedea8',
    car: '#b9a3f2', shade: '#69538b', glass: '#82a6d9', rival: '#ffd070', rivalShade: '#986342', grain: '#191332',
  },
  night: {
    sky: '#0a122f', air: '#122553', horizon: '#315d80', sun: '#cffbf3', city: '#294768',
    bay: '#112645', shimmer: '#5bcbd3', tower: '#31516f', steel: '#111d37', cable: '#7be1ea',
    road: '#0d192d', asphalt: '#2f3f62', sign: '#097f72', rim: '#75e4eb', lamp: '#ffd387',
    car: '#58d4e5', shade: '#246782', glass: '#638fc7', rival: '#fa705b', rivalShade: '#8f3c51', grain: '#080e25',
  },
} as const;

type Palette = (typeof palettes)[LookPresetId];
const repeat = (count: number, draw: (i: number) => string) =>
  Array.from({ length: count }, (_, i) => draw(i)).join('');

function tokyoBay(p: Palette, look: LookPresetId) {
  const skyline = repeat(42, (i) => {
    const x = i * 40 - 15;
    const width = 14 + i * 13 % 26;
    const height = 12 + i * 31 % 51;
    return `<path fill="${p.city}" d="M${x} ${416 - height}h${width}v${height}h-${width}Z"/>
      <path stroke="${p.rim}" stroke-width="1.5" stroke-dasharray="3 4" opacity=".54" d="M${x + 4} ${423 - height}h${width - 8}m-${width - 8} 7h${width - 8}"/>`;
  });
  return `
    <path fill="none" stroke="${p.horizon}" opacity=".25" stroke-width="3" d="M-70 175Q314 114 657 147T1218 101m-1317 133q385-51 657-34t450-20M0 340q221-39 432-35m119 12q336 11 572-32t492-8"/>
    <circle cx="520" cy="306" r="${look === 'night' ? 35 : 86}" fill="${p.sun}"/>
    <path fill="${p.air}" opacity=".5" d="M439 329H600v4H439Zm7 17h149v5H446Zm13 16h126v5H459Zm25 18h77v4h-77Z"/>
    ${skyline}
    <path fill="${p.city}" d="M65 417v-52l9-9h35l10 9v52Zm73 0v-41l10-11h54l9 11v41Zm98 0 5-94h10l4 94Zm18 0 3-73h9l4 73Zm1167 0v-64h8l6 64Zm21 0 5-110h11l5 110Zm23 0 4-84h8l3 84Zm39 0v-35l12-10h49l11 10v35Z"/>
    <path stroke="${p.rim}" opacity=".64" stroke-width="2" d="M242 324h9m7 20h8m1182-37h11m10 26h8"/>
    <path fill="url(#t-bay)" d="M-80 414H1680V950H-80Z"/>
    <path fill="none" stroke="${p.shimmer}" opacity=".68" stroke-width="2" d="M-20 420h181m14 4h76m25 1h122m17-6h165m18 14h95m144-9h202m56-1h67m38 3h321m31 6h73"/>
    ${repeat(27, (i) => `<path stroke="${p.shimmer}" stroke-width="${1 + (i % 4) * .65}" opacity="${.23 + (i % 3) * .13}" d="M${i * 161 % 1660 - 28} ${436 + i * 9}h${32 + i * 23 % 142}"/>`)}
    <path fill="${p.steel}" d="M112 541l22-5-12 198-27 11Zm285-58 18-5-8 120-20 4Zm916 46 33 4 14 190-38-12Zm154 19 42 7 29 246-51-20Z" opacity=".88"/>
  `;
}

const leftEdge = (x: number) => 430 + (680 - x) * .261;
const rightEdge = (x: number) => 430 + (x - 680) * .159;

function viaduct(p: Palette, look: LookPresetId) {
  const stays = (mastX: number, mastY: number, side: 'left' | 'right', anchors: number[], step: number) =>
    anchors.map((x, i) => {
      const deckY = side === 'left' ? leftEdge(x) : rightEdge(x);
      return `<path d="M${mastX} ${mastY + i * step}L${x} ${deckY}"/>`;
    }).join('');
  const nearRight = rightEdge(1223);
  const farRight = rightEdge(806);
  const railPosts = (xs: number[], side: 'left' | 'right') =>
    xs.map((x) => {
      const y = side === 'left' ? leftEdge(x) : rightEdge(x);
      const size = 4 + Math.abs(x - 680) / 41;
      return `<path stroke="${p.tower}" stroke-width="${size / 5}" d="M${x} ${y}v-${size}"/>`;
    }).join('');
  const lightPoles = [[709, 27], [755, 39], [830, 54], [944, 78], [1199, 116], [1474, 171]];
  return `
    <!-- Cable anchor endpoints are plotted on the two deck parapets. -->
    <g fill="none" stroke="${p.cable}" stroke-width="2.2" opacity=".74">
      ${stays(606, 240, 'left', [430, 472, 512, 548, 575, 596, 620, 642, 664], 10)}
      ${stays(785, 227, 'right', [1072, 1019, 970, 920, 873, 830, 777, 740, 705], 11)}
    </g>
    <path fill="${p.steel}" d="M580 458L601 215l17 3-15 241ZM788 ${farRight + 9}l-14-251 20 1 25 250ZM599 258l195-23 2 14-197 25Z"/>
    <path fill="${p.tower}" d="M588 456l17-240 9 2-14 238ZM796 ${farRight + 4}l-17-250 9 1 24 249ZM599 260l190-23 1 5-191 24Z"/>
    <g fill="none" stroke="${p.steel}" stroke-width="5" opacity=".85">
      ${stays(1173, 50, 'right', [1680, 1580, 1480, 1395, 1320, 1155, 1070, 996, 927, 868], 21)}
      ${stays(351, 47, 'left', [-110, -2, 93, 176, 247, 357, 408, 468, 526, 581], 21)}
    </g>
    <g fill="none" stroke="${p.cable}" stroke-width="2.3">
      ${stays(1172, 48, 'right', [1680, 1580, 1480, 1395, 1320, 1155, 1070, 996, 927, 868], 21)}
      ${stays(350, 45, 'left', [-110, -2, 93, 176, 247, 357, 408, 468, 526, 581], 21)}
    </g>
    <path fill="${p.steel}" d="M294 557L323-45h49l-34 603ZM1196 ${nearRight + 36}L1134-65l55-3 67 620ZM334 79l854-53 6 32-863 58Z"/>
    <path fill="${p.tower}" d="M304 548l32-591 22-2-30 593ZM1208 ${nearRight + 31}l-62-593 25-3 69 594ZM335 82l850-50 3 12-854 53Z"/>
    <path fill="none" stroke="${p.rim}" stroke-width="4" d="M347-12l-31 491M1164-61l62 573M358 89l808-49"/>
    <path fill="none" stroke="${p.lamp}" stroke-width="3.5" opacity="${look === 'night' ? '.92' : '.46'}" d="M352 185l-9 124m846-122 18 137m-759-227 240-15m116-7 258-17"/>
    <path fill="${p.steel}" d="M-95 625L680 430 1680 589 1680 652 680 449-95 677Z"/>
    <path fill="url(#t-road)" d="M-95 632L680 430 1680 592V950H-95Z"/>
    <path fill="${p.tower}" opacity=".1" d="M-80 760L680 430 262 950H-80ZM1082 950L680 430 1538 950Z"/>
    <g fill="none" stroke="${p.tower}">
      <path stroke-width="7" d="M-95 608L680 430 1680 558"/>
      <path stroke-width="3" d="M-95 623L680 430 1680 580"/>
      <path stroke-width="5" d="M-95 632L680 430 1680 592"/>
    </g>
    ${railPosts([-58, 30, 113, 193, 265, 330, 388, 439, 485, 527, 568, 605, 635], 'left')}
    ${railPosts([710, 752, 807, 874, 951, 1041, 1143, 1261, 1397, 1551, 1675], 'right')}
    <g fill="#fff1d6" opacity=".84">
      ${[[-271, 11], [171, 14], [641, 16]].map(([spread, width]) => {
        const segments = [[.035, .063], [.082, .122], [.151, .209], [.254, .337], [.395, .504], [.581, .72], [.823, 1.04]];
        return segments.map(([a, b]) => `<path d="M${680 + spread * a} ${430 + 500 * a}L${680 + (spread + width) * b} ${430 + 500 * b}L${680 + spread * b} ${430 + 500 * b}Z"/>`).join('');
      }).join('')}
    </g>
    <path fill="none" stroke="${p.shimmer}" opacity=".24" stroke-width="2" d="M680 430L-50 764M680 430L135 916M680 430L1041 950M680 430L1650 826"/>
    ${look === 'night' ? `<path fill="${p.shimmer}" opacity=".26" d="M728 446l702 235 87 55Zm-83 7L-40 715v42Z"/><path fill="${p.lamp}" opacity=".22" d="M833 473l825 277-77-57Z"/>` : ''}
    ${lightPoles.map(([x, height]) => {
      const y = rightEdge(x);
      return `<g transform="translate(${x} ${y}) scale(${height / 100})">
        <path d="M0 0V-86q-4-16-27-16h-6" fill="none" stroke="${p.steel}" stroke-width="5"/>
        <path d="M-40-102h15" stroke="${p.lamp}" stroke-width="6" stroke-linecap="round"/>
      </g>`;
    }).join('')}
    <g transform="translate(793 217)">
      <path fill="${p.steel}" d="M190 272l-4-261 13-1 5 264Z"/>
      <path fill="${p.steel}" stroke="${p.tower}" stroke-width="2" d="M-32 92L187 19l-1 18-216 64Zm0-22L190-3v9L-30 82Z"/>
      <path fill="none" stroke="${p.tower}" stroke-width="3" d="M-31 73l26 11 26-26 28 8 30-28 26 9 30-27 27 7 25-25"/>
      <path fill="${p.sign}" stroke="#e5fff0" stroke-width="3.5" d="M0 19L190 0v83L0 99Z"/>
      <g transform="translate(13 29) skewY(-5.5)" fill="#f0fff3" font-family="Noto Sans CJK JP, sans-serif" font-weight="700">
        <text y="23" font-size="27">辰巳 PA</text>
        <text y="55" font-size="18" letter-spacing="1">WANGAN</text>
        <path fill="none" stroke="#f0fff3" stroke-width="2.5" d="M122 6h38v23q-5 13-19 17-15-5-19-17Z"/>
        <text x="130" y="29" font-size="17">C6</text>
        <path fill="none" stroke="#f0fff3" stroke-width="3.5" d="M102 58V29m-8 9 8-9 8 9"/>
      </g>
    </g>
  `;
}

function instrument(reading: number, unit: string, angle: number) {
  return dot(black,0,0,120)+dot('#273851',0,0,111)+dot('#0b1727',0,0,106)+
    repeat(46,i=>group(`rotate(${i*6-135})`,line(i>=35?'#ff4233':ivory,i%5?2:6,
      i%5?'M0-101v9':'M0-101v19')))+
    repeat(10,i=>label(String(i),Math.sin((i*30-135)*Math.PI/180)*69-8,
      9-Math.cos((i*30-135)*Math.PI/180)*69,24,ivory))+
    group(`rotate(${angle})`,fill('#ff3c28','M-20 6L106 13L-19-10Z'))+dot('#bf322a',0,0,15)+dot(black,0,0,9)+
    label(String(reading),-13*String(reading).length,83,42,'#65ffda')+label(unit,-19,41,13,ivory);
}

function drivingSeat(p: Palette) {
  const glove = `
    ${fill(black,'M-171 430L-108 15L-80-78L-15-101L43-70L32-8L70 15L50 87L0 116L-8 430Z')}
    ${fill('#d42236','M-151 419L-97 16L-72-68L-22-88L30-66L21-9L60 13L42 80L-27 101L-24 416Z')}
    ${fill('#ff653c','M-94 15L-71-65L-24-87L11-65L-36-57ZM-29 72L28-12L60 13L41 18Z')}
    ${fill(ivory,'M-119 116L-23 129V151L-124 139ZM-67-2L-34 15L-9-32L-24 40Z')}
    ${line(black,7,'M-35-64L27-48M-43-46L25-28M-39-24L19-8M-91 67L-14 85')}
  `;
  return `
    ${fill(black,'M0 0H1600V87L1435 481L1600 444V900H0ZM177 69L369 461L698 453Q857 399 1033 433L1378 462L1535 80Z')}
    ${line(p.steel,12,'M175 76L372 468M1380 462L1536 80M513 484L1330 481')}
    ${fill('#213349','M0 435L584 512L648 664L0 724ZM1291 518L1600 459V707L1241 657Z')}
    ${line(p.shimmer,5,'M45 464L545 529M1320 548L1600 486')}
    <g transform="translate(0 -37)">
    ${at(756,561,instrument(96,'TEMP',-84),.68)}${at(1146,561,instrument(6,'GEAR',-33),.68)}
    ${at(949,546,instrument(298,'KM/H',7))}
    ${repeat(10,i=>dot(i<6?'#5df6d4':'#ff4426',868+i*18,419,6))}
    <circle cx="950" cy="644" r="313" stroke="${black}" stroke-width="78" fill="none"/>
    ${line('#445573',11,'M621 561A340 340 0 0 1 1278 553')}
    ${fill('#ff5936','M931 293H969V371H931Z')}
    ${fill('#182239','M610 587L847 639H1055L1290 587V681L1056 747L1020 950H880L842 747L610 681Z')}
    ${line('#748093',7,'M701 623L856 664M1200 623L1042 664')}
    ${dot(black,950,726,95)}${dot('#ec4c32',950,726,52)}
    ${at(650,534,glove)}${group('translate(1250 534) scale(-1 1)',glove)}
    </g>
    <g transform="translate(537 102) rotate(3)">
      ${fill(black,'M-24-18H149V-125H200V-18H382L362 97H0Z')}
      ${fill('#274665','M-7-5H365L351 81H12Z')}
      ${fill(black,'M93 81L108 37L136 28L159 7H251L275 29L308 41L321 81Z')}
      ${fill(p.rival,'M110 45L299 40L305 61H103Z')}
      ${fill('#9bdcf6','M148 29L163 13H242L261 28Z')}
      ${line(ivory,11,'M120 50H164M247 50H291')}
      ${line(ivory,2,'M26 52H344')}
      ${dot(ivory,136,51,30,.32)}${dot(ivory,270,51,30,.32)}
    </g>
    ${fill(ivory,'M279 106L575 408L336 226ZM1350 90L1131 296L1412 91Z',.12)}
  `;
}

export function tatsumiPrint(look: LookPresetId) {
  const p = palettes[look];
  return `<svg class="race-print" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="t-bg" x2="0" y2="1"><stop stop-color="${p.sky}"/><stop offset=".32" stop-color="${p.air}"/><stop offset=".52" stop-color="${p.horizon}"/></linearGradient>
      <linearGradient id="t-bay" x2="0" y2="1"><stop stop-color="${p.shimmer}"/><stop offset=".32" stop-color="${p.bay}"/></linearGradient>
      <linearGradient id="t-road" x2="0" y2="1"><stop stop-color="${p.asphalt}"/><stop offset="1" stop-color="${p.road}"/></linearGradient>
      <pattern id="t-grain" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(24)">
        <circle cx="2" cy="2" r="1" fill="${p.grain}" opacity=".22"/>
      </pattern>
    </defs>
    <path fill="url(#t-bg)" d="M0 0H1600V900H0Z"/>
    <g transform="rotate(-3 680 430)">
      ${tokyoBay(p, look)}
      ${viaduct(p, look)}
    </g>
    ${drivingSeat(p)}
    <path fill="url(#t-grain)" d="M0 0H1600V900H0Z"/>
  </svg>`;
}
