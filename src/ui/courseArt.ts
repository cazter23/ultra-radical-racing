import type { TrackDef } from '../tracks/registry';
import type { LookPresetId } from '../render/lookPresets';
import { el } from './widgets';

const prints = {
  'c1-shinkai-bay': {
    name: ['SHINKAI', 'BAY'], kana: '新海湾　高速環状線', ink: '#48ffdc', spot: '#ff396b',
    line: 'Six lanes. Three districts. One city after midnight.', type: 'Expressway',
  },
  'c2-kurogane-ridge': {
    name: ['KUROGANE', 'RIDGE'], kana: '黒鉄峠　湾岸高架線', ink: '#ff6937', spot: '#ffcf65',
    line: 'Above the clouds. Below the limit.', type: 'Switchbacks',
  },
  'c3-minato-interchange': {
    name: ['MINATO', 'FREIGHT & INTERCHANGE'], kana: '港貨物　立体交差', ink: '#ffda48', spot: '#25ddef',
    line: 'Take the flyover or run the rails.', type: 'Freight port',
  },
  'c4-arashi-dam': {
    name: ['ARASHI', 'DAM & CANYON'], kana: '嵐ダム　渓谷道路', ink: '#b69aff', spot: '#cfff49',
    line: 'Cross the crest. Drop into the spillway.', type: 'Canyon',
  },
  'c5-yotsuba-metro': {
    name: ['YOTSUBA', 'METRO CIRCUIT'], kana: '四葉メトロ　立体環状', ink: '#ffca45', spot: '#2ee2d8',
    line: 'Drop into the rail trench or hold the upper glass deck.', type: 'Metro circuit',
  },
  'c6-tatsumi-wangan': {
    name: ['TATSUMI', 'WANGAN LOOP'], kana: '辰巳湾岸　高速環状線', ink: '#ffbe46', spot: '#32e8f4',
    line: 'Flat out over Tokyo Bay. Choose ETC Express or Tatsumi PA at the finish.', type: 'Bay expressway',
  },
  'c7-sakuragi-canal': {
    name: ['SAKURAGI', 'OLD TOWN & CANAL'], kana: '桜木旧市街　運河通り', ink: '#ff785a', spot: '#22c9b8',
    line: 'Two splits, barricaded crossroads, and a sunlit leap across the canal.', type: 'Street & canal',
  },
  'c8-kazan-steelworks': {
    name: ['KAZAN', 'STEELWORKS & QUARRY'], kana: '火山製鉄所　採石場環状', ink: '#ff8a3d', spot: '#58e0ff',
    line: 'Leap the molten slag canal or carve the curved furnace bore.', type: 'Steelworks & quarry',
  },
};

export function edition(def: TrackDef) {
  return prints[def.id as keyof typeof prints] ?? {
    name: [def.name], kana: '', ink: '#ffdb67', spot: '#ff4770',
    line: def.description, type: def.poster?.subtitle ?? 'Circuit',
  };
}

export function tint(node: HTMLElement, def: TrackDef) {
  const { ink, spot } = edition(def);
  node.style.setProperty('--ink', ink);
  node.style.setProperty('--spot', spot);
  node.dataset.course = def.id;
}

// Cut vinyl capitals on a 40 × 60 grid. Counters are punched out with evenodd.
const letters: Record<string, string> = {
  C:'M0 9L9 0H40V14H16V46H40V60H9L0 51Z',
  J:'M23 0H39V50L29 60H0V46H23Z',
  L:'M0 0H16V46H40V60H0Z',
  V:'M0 0H16L20 44L25 0H40L31 60H10Z',
  '0':'M0 9L9 0H40V51L31 60H0ZM15 13V47H25V13Z',
  '1':'M0 10L19 0H32V60H13V17L0 22Z',
  '2':'M0 0H40V30L16 42V47H40V60H0V34L24 23V13H0Z',
  '3':'M0 0H40V23L33 29L40 34V51L31 60H0V47H24V36H7V23H24V13H0Z',
  '4':'M0 0H14V31H21V0H36V31H40V44H36V60H21V44H0Z',
  '5':'M0 0H40V13H15V23H40V51L31 60H0V47H24V36H0Z',
  '6':'M0 10L10 0H40V13H15V23H40V51L31 60H0ZM15 36V47H25V36Z',
  '7':'M0 0H40V14L21 60H4L24 14H0Z',
  '8':'M0 7L7 0H40V23L33 29L40 35V53L33 60H0V35L7 29L0 23ZM15 12V23H25V12ZM15 36V48H25V36Z',
  '9':'M0 9L9 0H40V51L31 60H0V47H25V37H0ZM15 13V24H25V13Z',
  A:'M0 60L10 0H32L40 60H25L24 48H16L14 60ZM17 36H23L21 10Z',
  B:'M0 0H32L39 7V24L33 29L40 34V52L32 60H0ZM15 11V24H24V11ZM15 35V49H25V35Z',
  D:'M0 0H30L40 10V50L30 60H0ZM15 12V48H24V12Z',
  E:'M0 0H40V12H16V23H36V35H16V48H40V60H0Z',
  G:'M0 9L9 0H34L40 6V19H25V12H15V48H25V36H20V25H40V53L33 60H7L0 53Z',
  H:'M0 0H15V23H25V0H40V60H25V36H15V60H0Z',
  I:'M0 0H16V60H0Z',
  K:'M0 0H15V24L25 0H42L28 28L42 60H25L15 34V60H0Z',
  M:'M0 0H15L20 26L25 0H40V60H27V29L22 50H18L13 29V60H0Z',
  T:'M0 0H40V13H28V60H12V13H0Z',
  N:'M0 0H16L27 32L25 0H40V60H24L13 29L15 60H0Z',
  O:'M0 9L9 0H32L40 8V52L32 60H8L0 52ZM15 12V48H25V12Z',
  R:'M0 0H33L40 7V30L33 36L41 60H25L19 39H15V60H0ZM15 12V27H25V12Z',
  S:'M0 7L7 0H34L40 6V18H25V12H15V22L34 26L40 32V53L33 60H6L0 54V41H15V48H25V38L6 34L0 28Z',
  U:'M0 0H15V48H25V0H40V52L32 60H8L0 52Z',
  Y:'M0 0H16L21 24L26 0H41L28 38V60H13V38Z',
  Z:'M0 0H40V14L17 46H40V60H0V46L23 14H0Z',
};

export function cut(text: string) {
  let x = 0;
  const paths = [...text].map(c => {
    const path = `<path transform="translate(${x})" d="${letters[c]}"/>`;
    x += c === 'I' ? 18 : 42;
    return path;
  });
  return `<svg viewBox="0 0 ${x} 60" fill="currentColor" fill-rule="evenodd" aria-hidden="true">${paths.join('')}</svg>`;
}

export function titleArt(def: TrackDef) {
  const n = el('div', 'course-title');
  n.setAttribute('role', 'img');
  n.setAttribute('aria-label', def.name);
  const [a,b] = edition(def).name;
  if (!b) n.textContent = a;
  else {
    n.innerHTML = cut(a);
    const tail = el('span');
    if (b.includes(' ')) tail.textContent = b;
    else tail.innerHTML = cut(b);
    n.append(tail);
  }
  return n;
}

const repeat = (count: number, draw: (i: number) => string) => Array.from({ length:count }, (_,i) => draw(i)).join('');

function harbour() {
  return `<path fill="#238d9d" d="M0 491H1600V820H0Z"/>
  ${repeat(54,i=>`<path stroke="#aaffef" opacity=".42" stroke-width="${i%4+1}" d="M${(i*277)%1400} ${500+i*3}h${20+i%7*19}"/>`)}
  ${repeat(2,j=>`<g transform="translate(0 501) scale(1 ${j ? -.93 : -.51})" fill="${j ? '#11243e' : '#396185'}">
    ${repeat(49,i=>{
      const h = 36 + (i*97+j*55)%121 + (i%7 === 0 ? 65 : 0);
      return `<g transform="translate(${i*34+j*13})"><path d="M0 0V${h}h8v8h17v-8h7V0Z"/>
      <path stroke="#f4d984" stroke-width="3" stroke-dasharray="3 4" d="M3 ${h-8}h26m-26 -8h16m-16 -15h26"/>
      <path stroke="#5fdacd" stroke-width="2" d="M27 6V${h-5}"/><path stroke="#ff487a" d="M13 ${h}v25"/></g>`;
    })}</g>`)}
  <g stroke="#091930" fill="none"><path stroke-width="13" d="M310 478L1600 369"/>
  <path stroke-width="5" d="M470 470Q661 423 753 162Q864 523 1068 237Q1191 389 1600 357"/>
  ${repeat(18,i=>`<path stroke-width="2" d="M${753+17.5*i} ${162+722*i/18-647*(i/18)**2}V${440-i*1.47}"/>`)}
  </g>
  ${[[751,159,1],[1066,235,.72]].map(([x,y,s])=>`<g transform="translate(${x} ${y}) scale(${s})">
    <path fill="#0a182e" d="M-38 400L-16 0H-2L-12 400ZM40 400L15 0H1L13 400ZM-23 23H22V37H-23ZM-24 202H24V217H-24Z"/>
    <path fill="#ff4771" d="M-16 0H-2V8H-16ZM1 0H15V8H1Z"/><path stroke="#89fff0" stroke-width="3" d="M-16 9L-34 361M14 9L35 345"/></g>`).join('')}
  <path fill="#13233b" d="M0 540Q450 515 808 465L810 486Q380 562 0 590Z"/>`;
}

function ridge(dam: boolean) {
  return `<path fill="#a8505b" d="M0 460L315 216L451 293L664 123L754 229L822 205L973 349L1252 133L1600 360V700H0Z"/>
  <path fill="#ffdc9a" d="M454 292L664 123L752 229L673 177L695 224L639 182L594 239L611 193Z"/>
  <path fill="#4d395b" d="M0 174L512 427L650 324L804 403L1160 223L1225 270L1600 71V730H0Z"/>
  <path fill="#1c233b" d="M0 74L458 179L536 292L691 404L750 532L910 444L946 358L1203 175L1600 101V707H0Z"/>
  ${repeat(50,i=>`<path fill="#152137" transform="translate(${i*17+480} ${290+210*Math.sin(i/12)}) scale(${.6+i%5*.23})" d="M0 -57L-10 -31H-6L-17 -11H-9L-22 12H-3V61H3V12H20L10 -11H16L6 -31H10Z"/>`)}
  ${dam ? `<path fill="#9283c8" d="M501 298L1210 378V685L527 592Z"/>
    ${repeat(13,i=>`<g transform="translate(${516+53*i} ${300+i*6})"><path fill="#332953" d="M0 5L39 9L45 283H7Z"/><path fill="#caf9ff" d="M0 57L38 62Q33 176 78 268L11 270Z"/><path fill="#8cb3ee" d="M5 58L24 60L41 254L15 248Z"/><path stroke="#deff89" stroke-width="5" d="M-8 0L45 6"/></g>`)}
    <path fill="#23203f" d="M680 320V241H751V331ZM671 230H759V247H671Z"/><path stroke="#d4ff58" stroke-width="9" stroke-dasharray="8 3" d="M684 258H746"/>` :
    `<path stroke="#0d1629" stroke-width="16" d="M547 565V380M621 580V395M717 571V407M811 560V407M921 540V393"/>
    <path fill="#a64539" stroke="#ff9955" stroke-width="4" d="M420 342Q792 456 1110 338V368Q735 481 415 368Z"/>
    <path stroke="#141c35" stroke-width="15" fill="none" d="M573 386L621 446L717 407L811 463L920 393"/>
    <path fill="#080f21" d="M905 516V452A60 60 0 0 1 1025 452V516Z" stroke="#fa8150" stroke-width="9"/>
    <path stroke="#ffce70" stroke-width="6" d="M932 437h13m36 0h13m-52 16h8m22 0h8"/>`}
  `;
}

function freight() {
  return `<path fill="#347488" d="M0 425H1600V800H0Z"/>
    ${repeat(3,i=>`<g transform="translate(${674+i*164} ${161+i*49}) scale(${1-i*.13})">
      <path fill="none" stroke="#923448" stroke-width="19" d="M-70 390L-13 82H66L115 390M-39 232H89"/>
      <path stroke="#ea5936" stroke-width="13" fill="none" d="M-185 94H232M-10 91L12 0H37L64 92"/>
      <path stroke="#3e2940" stroke-width="3" fill="none" d="M-176 89L12 0L204 88M-93 94V191H-62V94"/>
      <path fill="#faba37" d="M-121 185H-35V220H-121Z"/>
    </g>`)}
    ${repeat(17,i=>`<g transform="translate(${460+i*62} ${402+i%3*21})"><path fill="${['#df4839','#005873','#fb963a'][i%3]}" d="M0 0H60V92H0Z"/>
    <path stroke="#1c2637" stroke-dasharray="2 4" stroke-width="78" opacity=".4" d="M0 44H60"/></g>`)}
    <path stroke="#192c43" fill="none" stroke-width="21" d="M75 224Q596 460 1318 310M525 335V600M749 352V549M973 361V542"/>
    <path stroke="#fff4df" stroke-width="7" fill="none" d="M75 211Q596 447 1318 297"/>
    <path stroke="#132135" stroke-width="36" fill="none" d="M530 498L1450 323"/>
    <path stroke="#ffc33a" stroke-width="7" fill="none" d="M530 480L1450 305"/>`;
}

function tarmac() {
  return `<path fill="#091529" d="M-50 672Q1255 530 801 480Q1150 480 1590 900H0Z"/>
    <path fill="#35415a" d="M-50 726Q1340 526 826 481Q1350 509 516 900H0Z"/>
    <path fill="var(--spot)" d="M0 666Q1243 540 836 482Q1295 532 0 711Z"/>
    <path stroke="#fff6cd" fill="none" stroke-width="7" stroke-dasharray="79 16" d="M0 682Q1271 536 821 482"/>
    <path fill="var(--ink)" d="M402 900Q1360 531 847 482Q1398 543 617 900Z"/>
    <path fill="#fff4cc" d="M0 828Q1251 553 857 485Q1299 556 0 867Z"/>
    <path fill="#ff3a61" d="M0 759Q1192 549 871 486Q1227 549 0 784Z"/>
    ${repeat(7,i=>`<g transform="translate(${960-i*i*14} ${515+i*i*4}) scale(${.15+i*i*.039})">
      <path stroke="#0a1429" stroke-width="6" fill="none" d="M0 0V-154L18 -175H65"/><path stroke="#fff6c7" stroke-width="6" d="M32 -172H65"/></g>`)}`;
}

function metro() {
  return `${repeat(2, j => `<g transform="translate(0 512) scale(1 ${j ? -1 : -0.62})" fill="${j ? '#1c2438' : '#4a3d52'}">
    ${repeat(36, i => {
      const h = 44 + (i * 73 + j * 41) % 108;
      return `<g transform="translate(${i * 45 + j * 18})"><path d="M0 0V${h}h38V0Z"/>
      <path stroke="#ffd478" stroke-width="2" stroke-dasharray="4 5" d="M5 ${h - 10}h28m-28 -10h18"/></g>`;
    })}</g>`)}
  <g transform="translate(1140 165)"><path fill="#29232c" d="M-36 350L-26 42H26L36 350Z"/>
    <path fill="#1b1822" d="M-20 42L0 -45L20 42Z"/><circle cx="0" cy="82" r="24" fill="#fff0c8" stroke="#f0b844" stroke-width="5"/>
    <path stroke="#29232c" stroke-width="4" d="M0 82L10 68M0 82L-14 88"/></g>
  <path fill="#232c3d" d="M120 510V405Q410 275 700 405V510Z"/>
  <path fill="none" stroke="#ffca45" stroke-width="7" d="M120 405Q410 275 700 405"/>
  <path stroke="#2ee2d8" stroke-width="5" fill="none" d="M180 445Q410 335 640 445"/>
  <path fill="#141a28" d="M0 495H1600V595H0Z"/>
  <path stroke="#f0b844" stroke-width="8" fill="none" d="M560 448L1420 385"/>
  <path stroke="#8ef2ec" stroke-width="4" fill="none" d="M560 436L1420 373"/>`;
}

function wangan() {
  return `<path fill="#1e4d68" d="M0 492H1600V820H0Z"/>
  ${repeat(42, i => `<path stroke="#ffcf74" opacity=".44" stroke-width="${(i % 3) + 1}" d="M${(i * 251) % 1420} ${504 + i * 4}h${28 + (i % 6) * 22}"/>`)}
  <g fill="#162238"><circle cx="430" cy="466" r="34"/><circle cx="512" cy="472" r="28"/><path d="M370 492V404H390V492ZM546 492V388H562V492ZM356 436H576V448H356Z"/></g>
  <g stroke="#0c172a" fill="none">
    <path stroke-width="14" d="M210 518Q790 422 1600 374"/>
    ${repeat(12, i => `<path stroke-width="2.2" d="M880 ${178 + i * 16}L${710 + i * 12} 458M912 ${178 + i * 16}L${1030 - i * 8} 444M1196 ${214 + i * 13}L${1080 + i * 8} 436M1222 ${214 + i * 13}L${1356 - i * 10} 422"/>`)}
  </g>
  <g fill="#0c172a">
    <path d="M862 496L878 148H914L930 496H910L900 256H892L882 496ZM872 204H920V220H872ZM868 334H924V350H868Z"/>
    <path d="M1180 496L1194 188H1224L1238 496H1220L1212 288H1206L1198 496ZM1188 236H1230V252H1188ZM1184 352H1234V368H1184Z"/>
  </g>
  <path stroke="#ffbe46" stroke-width="4" d="M878 160V326M914 160V326M1194 198V346M1224 198V346"/>
  <path stroke="#32e8f4" stroke-width="4" fill="none" d="M210 508Q790 412 1600 364"/>`;
}

function canal() {
  return `<path fill="#1b8e96" d="M0 486H1600V720H0Z"/>
  ${repeat(28, i => `<path stroke="#8af5eb" opacity=".45" stroke-width="${(i % 3) + 1}" d="M${(i * 233) % 1420} ${498 + i * 5}h${24 + (i % 6) * 20}"/>`)}
  ${repeat(20, i => {
    const h = 48 + (i * 61) % 76;
    const fill = i % 3 === 0 ? '#9c3e2e' : i % 3 === 1 ? '#d4c2a3' : '#5e2c26';
    return `<g transform="translate(${i * 82} ${486 - h})"><path fill="${fill}" d="M0 0H74V${h}H0Z"/>
    <path fill="#2d3b4a" d="M-4 2L37 -16L78 2Z"/><path stroke="#ffe9ad" stroke-width="3" stroke-dasharray="6 6" d="M8 16H64M8 32H64"/></g>`;
  })}
  <g transform="translate(360 225)"><path fill="#8c3428" d="M-95 262V122H95V262Z"/>
    <path fill="#d8ccb4" d="M-36 122V56H36V122Z"/><path fill="#4b998b" d="M-44 56L0 8L44 56Z"/>
    <circle cx="0" cy="88" r="18" fill="#fbf3de" stroke="#2d8780" stroke-width="4"/>
    <path fill="#141e2b" d="M-28 262V188A28 28 0 0 1 28 188V262Z"/></g>
  <path stroke="#268078" stroke-width="11" fill="none" d="M680 438L1480 372M680 384L1480 318"/>
  <path stroke="#268078" stroke-width="5" fill="none" d="M720 434L790 374L860 422L930 362L1000 410L1070 350L1140 398L1210 338L1280 386L1350 326"/>
  <path fill="#162230" d="M0 518L760 468L1600 508V590H0Z"/>
  <path stroke="#ff785a" stroke-width="7" fill="none" d="M0 518L760 468L1600 508"/>`;
}

function steelworks() {
  return `<path fill="#1b1f2e" d="M0 445H250V395H470V345H760V380H1080V320H1360V275H1600V590H0Z"/>
  <path fill="#292d40" d="M0 495H360V452H680V418H1050V448H1390V395H1600V620H0Z"/>
  ${[[640, 170, 1], [940, 195, 0.88]].map(([x, y, s]) => `<g transform="translate(${x} ${y}) scale(${s})">
    <path fill="#121622" d="M-48 340V110L-32 22H32L48 110V340Z"/>
    <path fill="#1e2436" d="M-84 340V152A18 18 0 0 1 -48 152V340ZM48 340V162A18 18 0 0 1 84 162V340Z"/>
    <path stroke="#ff8a3d" stroke-width="5" d="M-34 115H34M-40 205H40"/>
    <path fill="#ff6a18" d="M-24 275H24V298H-24Z"/></g>`).join('')}
  <path stroke="#101522" stroke-width="18" fill="none" d="M220 426L1540 296M520 398V560M820 368V560M1140 338V560"/>
  <path stroke="#58e0ff" stroke-width="5" fill="none" d="M220 416L1540 286"/>
  <path stroke="#ff8a3d" stroke-width="5" fill="none" d="M220 436L1540 306"/>`;
}

// One inline print per screen. The landscape is independent of the loading-grid car artwork.
export function panorama(def: TrackDef, look: LookPresetId = def.defaultLook ?? 'night') {
  const sky = {
    night: ['#101739','#31568b','#fe7495'], dusk:['#281949','#c65e84','#ffc566'],
    goldenHour:['#583353','#ff7351','#ffe099'], daylight:['#136bb1','#52c7e0','#fffbc7'],
  }[look];
  const city = def.id === 'c1-shinkai-bay';
  const dam = def.id === 'c4-arashi-dam';
  const port = def.id === 'c3-minato-interchange';
  const rail = def.id === 'c5-yotsuba-metro';
  const bay = def.id === 'c6-tatsumi-wangan';
  const sakuragi = def.id === 'c7-sakuragi-canal';
  const foundry = def.id === 'c8-kazan-steelworks';
  if (!(def.id in prints)) return '';
  return `<svg class="landscape" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs><linearGradient id="sky-ink" x2="0" y2="1">
      <stop stop-color="${sky[0]}"/><stop offset=".57" stop-color="${sky[1]}"/><stop offset="1" stop-color="${sky[2]}"/>
    </linearGradient></defs>
    <path fill="url(#sky-ink)" d="M0 0H1600V550H0Z"/>
    <circle cx="890" cy="280" r="${city?139:195}" fill="${look==='daylight'?'#ffffdb':city?'#ff6485':dam||rail||bay?'#ffd983':foundry?'#ff8a3d':'#ff733b'}"/>
    ${repeat(12,i=>`<path stroke="${sky[1]}" stroke-width="${i+1}" d="M685 ${300+i*14}h410"/>`)}
    <path fill="#ffead2" opacity=".62" d="M425 184L711 163L633 178L809 184ZM826 232L1132 190L1045 214L1355 222ZM99 322L674 230L540 277Z"/>
    ${city ? harbour() : port ? freight() : rail ? metro() : bay ? wangan() : sakuragi ? canal() : foundry ? steelworks() : ridge(dam)}
    ${tarmac()}
  </svg>`;
}
