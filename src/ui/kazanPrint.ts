import type { LookPresetId } from '../render/lookPresets';
import { at, black, dot, fill, group, ivory, line } from './printInk';

const palettes = {
  daylight: {
    sky: '#547f9d', haze: '#ced7cb', smoke: '#a29e9b', quarry: '#526170', strata: '#85918c',
    steel: '#1f283b', steelHi: '#536779', rim: '#ffba77', lamp: '#b2f4f3',
    road: '#252f3b', grit: '#5c6770', car: '#d85b38', shade: '#763c45', glass: '#7da7bc',
    metal: '#e5d0b7', grain: '#111d31',
  },
  goldenHour: {
    sky: '#76505f', haze: '#efa374', smoke: '#ba7f75', quarry: '#5a424e', strata: '#90665e',
    steel: '#1f283b', steelHi: '#596073', rim: '#ffb068', lamp: '#b7e6dd',
    road: '#2c2835', grit: '#6f5557', car: '#eee1bd', shade: '#96715e', glass: '#9e859e',
    metal: '#ffe1b2', grain: '#231527',
  },
  dusk: {
    sky: '#272341', haze: '#ac657f', smoke: '#977185', quarry: '#39344a', strata: '#696078',
    steel: '#1f283b', steelHi: '#48586c', rim: '#ff9b57', lamp: '#84edf0',
    road: '#1c2331', grit: '#494757', car: '#e35e4a', shade: '#8a3443', glass: '#7693ac',
    metal: '#f1c8a4', grain: '#151125',
  },
  night: {
    sky: '#0d1529', haze: '#303952', smoke: '#5c5067', quarry: '#212538', strata: '#414459',
    steel: '#121826', steelHi: '#35485b', rim: '#ff9145', lamp: '#64e5ec',
    road: '#121a2a', grit: '#353747', car: '#719da9', shade: '#344e62', glass: '#86bdcc',
    metal: '#f3c7a1', grain: '#090e1e',
  },
} as const;

type Palette = (typeof palettes)[LookPresetId];
const repeat = (count: number, draw: (i: number) => string) =>
  Array.from({ length: count }, (_, i) => draw(i)).join('');

function quarry(p: Palette) {
  return `
    <path fill="${p.smoke}" opacity=".51" d="M0 222L100 168 170 178 240 107 339 122 410 84 507 163 638 151 718 210 834 180 914 245 1049 187 1134 219 1229 159 1366 193 1493 119 1600 141V473H0Z"/>
    <path fill="${p.quarry}" d="M0 181L110 137 256 155 330 128 420 146 471 187 548 201 598 252 684 272 743 321 826 360V485H0Z"/>
    <path fill="${p.strata}" d="M0 220l114-34 138 10 85-37 81 15 48 40 85 16 37 34-67-10-93-40-93-19-84 32-137-10L0 259Z
      M0 305l135-38 153 9 87-35 74 12 66 40 83 6 33 36-111-14-65-29-83-17-77 31-159-4L0 349Z
      M0 392l142-32 174 1 98-35 85 11 67 40 114 6 67 38-175-12-81-36-76-7-90 30-181 4L0 438Z"/>
    <path fill="none" stroke="${p.rim}" opacity=".5" stroke-width="3" d="M0 220l114-34 138 10 85-37 81 15 48 40 85 16 37 34M0 305l135-38 153 9 87-35 74 12 66 40 83 6 33 36M0 392l142-32 174 1 98-35 85 11 67 40 114 6 67 38"/>
    <path fill="none" stroke="${p.steel}" stroke-width="3" opacity=".66" d="M92 197l14 24-21 12m75 38 7 31-29 22m110-128-12 28 15 15m44 69 25-13-14-21m26-90 18 21-8 16m98 47-12 21 20 19M190 364l-17 25 24 25m184-62 24 18-9 23m91-54-15 21 13 14m110 11-15 17 15 18"/>
    <path fill="${p.steel}" opacity=".8" d="M0 460l127-27 103 6 80-15 112 9 78-24 124 11 98-9 143 20 344-65 391 34v330H0Z"/>
    <path fill="none" stroke="${p.steelHi}" stroke-width="3" d="M0 443l139-28 94 8 71-15 133 13 71-24 130 13M34 465l202-25 111 7 73-17"/>
  `;
}

function blastFurnace(p: Palette) {
  return `
    <path fill="${p.steel}" stroke="#121826" stroke-width="4" d="M-84 367l3-165 29-52 4-95L-22 19h69l23 45 1 75 40 58 13 170Z"/>
    <path fill="url(#kz-steel)" d="M-66 355l4-145 35-57 6-95 18-31h38l18 36 1 90 34 57 5 145Z"/>
    <path fill="${p.steel}" d="M-10 59l5-26H34l15 29 2 89 33 60 4 142H48l-3-141-24-59Z"/>
    <path fill="none" stroke="${p.steelHi}" stroke-width="2.7" d="M-52 205q62 13 145-1m-153 28q69 12 163-2m-169 53q82 11 174-4M-28 148q39 10 89-1M-34 92q49 9 99-3"/>
    <path fill="none" stroke="#121826" stroke-width="17" stroke-linejoin="round" d="M-42 67h-39q-28 0-31 22v68q0 25 29 28l33 13M47 43h55q26 0 27 25l-1 114q0 23-25 26"/>
    <path fill="none" stroke="${p.steelHi}" stroke-width="5" d="M-42 65h-35q-36 0-36 28v69q0 22 31 23M49 40h51q30 0 30 29l-1 111q0 21-20 26"/>
    <path fill="${p.steel}" stroke="#121826" stroke-width="3" d="M-39 30V-4h17v34ZM15 24l3-51h18l5 51Z"/>
    <path stroke="${p.steelHi}" stroke-width="3" d="M-40 3h20m-19 8h18m39-30h19m-20 12h21m-21 12h22"/>
    <path fill="#121826" d="M-94 245q102 18 220-7v14q-119 23-220 6Zm0 62q102 18 222-7v16q-118 23-222 7Z"/>
    <path fill="none" stroke="${p.rim}" stroke-width="3.5" d="M-93 244q103 17 219-7m-219 69q109 17 221-8"/>
    <path fill="none" stroke="${p.steelHi}" stroke-width="2" d="M-91 232q108 14 215-8m-211 11v17m26-13v16m31-13v16m32-15v15m29-16v16m31-21v16m29-23v17m30-24v17"/>
    <path fill="#121826" d="M-72 367v-16l42-17 83 3 46 15v15Z"/>
  `;
}

function cowperStove(p: Palette, x: number, y: number, scale: number) {
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    <path fill="url(#kz-steel)" stroke="#121826" stroke-width="4" d="M-37 222V55q0-43 37-51 38 9 38 51v167Z"/>
    <path fill="none" stroke="${p.steelHi}" stroke-width="3.7" d="M-36 56q35 10 74 0m-74 20q34 8 73 0m-73 53q38 8 73 0m-73 53q38 7 73 0m-62-120v158M20 65v157"/>
    <path fill="none" stroke="#121826" stroke-width="12" d="M-8 7v-25H7V6"/>
    <path fill="none" stroke="${p.rim}" stroke-width="2.5" d="M-36 132q38 9 74 0"/>
  </g>`;
}

function smoke(p: Palette) {
  return `
    <path fill="${p.smoke}" opacity=".63" d="M714 113q-36-35-46-55-32-10-64 2-29-34-82-16Q485 47 454 16q-29 7-69-16h267q43 13 49 46 42 12 28 67Z"/>
    <path fill="${p.haze}" opacity=".55" d="M715 91q-37-36-75-38-25-17-56-12-43-18-82-15-26-2-54-26h106q50 9 63 27 70 2 98 64Z"/>
    <path fill="${p.smoke}" opacity=".75" d="M989 88q-39-28-85-30-40 2-61-29-46-9-86 1-42-15-70-30h215q41 17 51 37 49 12 51 51Z"/>
    <path fill="${p.haze}" opacity=".49" d="M993 86q-53-37-94-43-49-4-66-25-34-4-73-18h113q28 17 56 23 50 25 64 63Z"/>
    <path fill="${p.smoke}" opacity=".64" d="M1276 117q-5-39-51-43-45-3-63-30-45-8-77-44h121q24 12 32 43 47 12 55 70Z"/>
    <path fill="none" stroke="${p.rim}" stroke-width="2.5" opacity=".6" d="M693 69q19 12 25 31m210-39q31 3 55 22m259 4q22 4 32 22"/>
  `;
}

function furnaceYard(p: Palette) {
  const crane = repeat(10, (i) => {
    const x = 442 + i * 111;
    const y = 149 - i * 8.8;
    return `<g transform="translate(${x} ${y})">
      <path fill="none" stroke="#1f283b" stroke-width="7" d="M0 0l111 39M0 48l111-57"/>
      <path fill="none" stroke="${p.steelHi}" stroke-width="1.8" d="M7 3l97 34M7 44l97-49"/>
      <path fill="#283043" stroke="#121826" stroke-width="2" d="M-12-5l23-2 4 15-24 2ZM-11 37l24 2-3 15-24 2Z"/>
      <path stroke="${p.rim}" stroke-width="3.2" stroke-linecap="round" d="M-5 2h.1m9-1h.1m-11 45h.1m10-1h.1"/>
    </g>`;
  });
  return `
    ${smoke(p)}
    <path fill="${p.steel}" stroke="#121826" stroke-width="4" d="M943 418v-76l269-105 52 22 336 8v194Z"/>
    <path fill="${p.steelHi}" d="M946 337l266-106 388 26v15l-385-13-269 99Z"/>
    <path fill="#131725" d="M1061 425v-67l200-80v127Zm253-33v-97l111 4v91Zm155-2v-89l102 4v88Z"/>
    <path fill="none" stroke="${p.lamp}" stroke-width="4" opacity=".8" d="M1263 287l39 2m99 3 34 1m92 4 33 2"/>
    ${cowperStove(p, 646, 192, .98)}
    ${cowperStove(p, 1082, 176, 1.16)}
    ${cowperStove(p, 1190, 159, 1.09)}
    <path fill="url(#kz-steel)" stroke="#121826" stroke-width="4" d="M1259 279l3-169 27-2 13 167Z"/>
    <path fill="none" stroke="${p.steelHi}" stroke-width="3.4" d="M1263 115l25-2m-25 15 27-2m-28 16 30-3m-31 21 32-3m-33 24 34-4m-34 27 35-3"/>
    <g transform="translate(748 116) scale(.86)">${blastFurnace(p)}</g>
    <g transform="translate(967 112) scale(.97)">${blastFurnace(p)}</g>
    <!-- Skip hoists run from the charging floor to the two furnace crowns. -->
    <path fill="#121826" stroke="${p.steelHi}" stroke-width="3" d="M520 410l197-268 35 11-191 274Zm301-11 119-250 34 2-112 262Z"/>
    <path fill="none" stroke="${p.steelHi}" stroke-width="3.1" d="M526 407l58-42-18-12 54-31-17-13 55-31-22-13 57-34-21-11 56-45-20-10m117 232 43-25-22-16 47-30-23-13 41-36-16-13 39-38-16-13 38-44"/>
    <path fill="none" stroke="${p.rim}" stroke-width="2.5" d="M549 416l195-265m106 253 116-251"/>
    <!-- Main crane has continuous top and bottom chords plus paired built-up columns. -->
    <path fill="#121826" d="M463 186l43-5 12 239-47 2Zm878-70 47-3 40 320-55-15Z"/>
    <path fill="none" stroke="${p.steelHi}" stroke-width="4.5" d="M475 192l13 229m872-305 38 308M481 235l26 19-24 37 29 30-25 31 26 25m854-219 29 32-19 45 29 32-17 52 25 27"/>
    ${crane}
    <path fill="#121826" d="M428 141L1600 48v12L428 156ZM428 191l1172-93v15L428 207Z"/>
    <path fill="none" stroke="#39475a" stroke-width="3" d="M428 142L1600 49m-1172 143 1172-93"/>
    <path fill="none" stroke="${p.rim}" stroke-width="2.5" opacity=".9" d="M428 207l1172-94"/>
    <path fill="#121826" stroke="${p.steelHi}" stroke-width="3" d="M1000 154l74-6-3 29-71 5Z"/>
    <path fill="none" stroke="#161b28" stroke-width="4.5" d="M1022 180v107l-36 31m64-141v106l27 31"/>
    <path fill="none" stroke="${p.rim}" stroke-width="1.3" d="M1026 183v105m28-108v105"/>
  `;
}

function slagChannel(p: Palette) {
  return `
    <path fill="url(#kz-heat)" d="M701 178H1340V581H701Z"/>
    <g transform="translate(-102 -13)">
    <path fill="${p.steel}" stroke="#121826" stroke-width="4.5" d="M1085 321q29-18 83-3l21 14-17 56q-39 27-75 3l-18-59Z"/>
    <path fill="#914039" stroke="${p.rim}" stroke-width="3" d="M1083 329q44-23 100 0-25 18-63 18-27-5-37-18Z"/>
    <path fill="#ffd276" d="M1091 331q40-17 82 0-33 13-63 10Z"/>
    <path fill="none" stroke="#62616a" stroke-width="6" d="M1091 349q51 25 90-1m-85 22q36 22 77-2"/>
    <path fill="${p.rim}" d="M1101 337l16 6 45-9-18 13-41 6Z"/>
    <!-- The tilted lip feeds a curving stream with a hot core and darker crust. -->
    <path fill="#ff5b36" d="M1101 339q12 4 24 3-2 38-38 61-21 18-14 45l-48 12q9-18 20-39 19-30 44-51Z"/>
    <path fill="url(#kz-slag)" d="M1107 340q5 4 12 3-7 33-38 58-22 24-14 46l-32 8q15-34 35-55 33-25 37-60Z"/>
    <path fill="none" stroke="#fff3b7" stroke-width="4" d="M1112 349q-8 28-38 50-14 16-21 42"/>
    </g>
    <path fill="#181e2a" stroke="${p.rim}" stroke-width="3.5" d="M1047 425q68-5 108 27-71 29-254 31-88 12-176 60l-136 14q70-66 178-88 78-12 145-13 60-3 135-31Z"/>
    <path fill="#c23f39" d="M1043 435q75-8 97 16-87 26-253 27-96 18-162 51l-110 17q72-65 179-72 134-5 249-39Z"/>
    <path fill="url(#kz-slag)" d="M1052 437q55-7 70 9-68 22-223 27-109 19-179 48l-53 8q79-46 154-49 133-10 231-43Z"/>
    <path fill="none" stroke="#fff0ba" stroke-width="3.5" d="M1066 445q-57 18-141 23m-63 9q-79 12-121 33"/>
    <path fill="#ef9460" opacity=".48" d="M851 445q27-20 51-13-7-15 11-28 18-8 38 10 21-25 41-15 18 5 23 23 27-10 42 2-22 17-57 23-58 15-149-2Z"/>
  `;
}

function rotor(p: Palette) {
  const radial = (count: number, part: string) =>
    repeat(count,i=>group(`rotate(${i*360/count})`,part));
  return `
    ${dot(black,0,0,338)}
    ${radial(52,line('#343849',5,'M-20-334L6-321H23'))}
    ${line(p.rim,7,'M-309 106A326 326 0 0 1 107-308')}
    ${dot('url(#kz-steel)',0,0,261)}
    ${dot('#ff853e',0,0,245)}
    ${dot(black,0,0,230)}
    ${dot('#ae3528',0,0,199)}
    ${dot('#ff7035',0,0,175)}
    ${radial(36,dot('#742735',0,-180,6)+dot('#752838',9,-158,4))}
    ${dot('#462637',0,0,136)}
    ${fill('#e61c29','M-206-79L-152-125L-111-92L-132 79L-169 113L-211 69Z')}
    ${radial(7,fill(black,'M-44-17L-92-209L-32-235L26-42Z')+
      fill(p.steelHi,'M-38-44L-84-213L-60-219L7-52Z')+
      fill(p.metal,'M-47-83L-85-214L-73-216Z'))}
    ${dot(black,0,0,79)}
    ${radial(6,dot(p.metal,0,-56,12)+dot('#4a3540',0,-56,7))}
    ${dot(p.car,0,0,35)}${dot(black,0,0,23)}
    ${radial(3,line(ivory,4,'M-209 39A213 213 0 0 1-120-176M-252 80A263 263 0 0 1-244-98',.75))}
  `;
}

function contact(p: Palette) {
  return `
    ${fill(black,'M-422 0L-120-297L22-367L650-402V332H345Q359-351 0-348Q-342-324-352 118L-424 74Z')}
    ${fill('url(#kz-car)','M-423-4L-113-285L25-348L670-383V279H372Q388-340 23-330Q-330-338-366 93L-415 61Z')}
    ${fill(black,'M-411-6L-324-89L-362 29L-410 25ZM252-282L689-330V-244L310-179ZM375 201L645 157V243L367 253Z')}
    ${line(ivory,10,'M-412-10L-303-111M256-277L689-326')}
    ${line(p.rim,7,'M-351-54Q-197-399 125-308M343-98L653-155M400 187L645 145')}
    ${at(0,35,rotor(p))}
    ${fill('#235579','M-1200-164L-772-131L-474-28L-418 46L-491 249L-1200 251Z')}
    ${fill(black,'M-1200-136L-788-111L-498-12L-481 25L-1200-16ZM-1200 68L-431 81L-456 148L-1200 178Z')}
    ${line('#ff3149',21,'M-814-73L-513-10')}
    ${line(ivory,5,'M-814-74L-513-11M-465 55L-1200 11')}
    ${dot('#ffbb46',-418,49,99,.22)}
    ${repeat(74,i=>group(`translate(-418 49) rotate(${i*71%158-67})`,
      fill(i%3?'#ff9131':ivory,`M-${i*13%161} 0L-${167+i*139%614} -${i%7}l${48+i*17%165} 7Z`)))}
    ${dot(ivory,-418,49,18)}
  `;
}

export function kazanPrint(look: LookPresetId) {
  const p = palettes[look];
  return `<svg class="race-print" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="kz-bg" x2="0" y2="1"><stop stop-color="${p.sky}"/><stop offset=".48" stop-color="${p.haze}"/><stop offset=".67" stop-color="#cf694e"/></linearGradient>
      <linearGradient id="kz-steel" x2="1" y2=".22"><stop stop-color="#121826"/><stop offset=".49" stop-color="${p.steelHi}"/><stop offset="1" stop-color="${p.steel}"/></linearGradient>
      <linearGradient id="kz-slag" x2=".25" y2="1"><stop stop-color="#fff2b6"/><stop offset=".56" stop-color="#ffc265"/><stop offset="1" stop-color="#ff6739"/></linearGradient>
      <radialGradient id="kz-heat" cy=".66"><stop stop-color="#ffb862" stop-opacity=".56"/><stop offset=".58" stop-color="#f77b42" stop-opacity=".21"/><stop offset="1" stop-color="#ff634a" stop-opacity="0"/></radialGradient>
      <linearGradient id="kz-reflection" x2=".14" y2="1"><stop stop-color="#ff9658" stop-opacity=".54"/><stop offset="1" stop-color="#f66e46" stop-opacity="0"/></linearGradient>
      <linearGradient id="kz-car" x2=".14" y2="1"><stop stop-color="${p.rim}"/><stop offset=".31" stop-color="${p.car}"/><stop offset="1" stop-color="${p.shade}"/></linearGradient>
      <pattern id="kz-grain" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(30)">
        <circle cx="2" cy="2" r="1" fill="${p.grain}" opacity=".23"/>
      </pattern>
    </defs>
    <path fill="url(#kz-bg)" d="M0 0H1600V900H0Z"/>
    <path fill="${p.road}" d="M0 380H1600V900H0Z"/>
    ${group('translate(-405 92)',quarry(p)+furnaceYard(p)+slagChannel(p))}
    ${fill(black,'M0 746L850 622L1600 737V900H0Z')}
    ${line(p.rim,9,'M0 746L850 622')}
    ${group("translate(1165 477) rotate(24)",contact(p))}
    <path fill="url(#kz-grain)" d="M0 0H1600V900H0Z"/>
  </svg>`;
}
