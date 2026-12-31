import type { LookPresetId } from '../render/lookPresets';
import { at, black, dot, fill, group, ivory, line } from './printInk';

const palettes = {
  daylight: {
    sky: '#50afd6', horizon: '#e4f5d6', hills: '#85aeb5', water: '#217f8e', ripple: '#a1f0d5',
    plaster: '#ebd6a9', plasterShade: '#bc9989', timber: '#50353b', roof: '#34485b',
    stone: '#b9b29b', stoneShade: '#63636b', brick: '#a74848', railing: '#9b4145',
    window: '#ffdf9e', lantern: '#f87883', blossom: '#f7a9bc', petal: '#fff0dc', branch: '#58313e',
    road: '#576169', rim: '#fff2cc', car: '#f66e68', shade: '#9a3e54', glass: '#6ab1bd', grain: '#342b4a',
  },
  goldenHour: {
    sky: '#9d577d', horizon: '#ffd389', hills: '#b78180', water: '#626477', ripple: '#ffc780',
    plaster: '#edbb86', plasterShade: '#b4786a', timber: '#58363f', roof: '#49394d',
    stone: '#d0a381', stoneShade: '#775c62', brick: '#9a3e43', railing: '#a04748',
    window: '#ffe2a0', lantern: '#ff935f', blossom: '#f49c9e', petal: '#ffe3b7', branch: '#653845',
    road: '#544950', rim: '#ffe2a3', car: '#ffdf9c', shade: '#b47255', glass: '#a48fa4', grain: '#381e32',
  },
  dusk: {
    sky: '#403766', horizon: '#e6a0aa', hills: '#766990', water: '#3c557d', ripple: '#ec9acc',
    plaster: '#b998a3', plasterShade: '#765d83', timber: '#422b44', roof: '#3a3658',
    stone: '#9686a1', stoneShade: '#534b68', brick: '#823c54', railing: '#9b465b',
    window: '#ffd887', lantern: '#ff716e', blossom: '#d986b2', petal: '#ffcae2', branch: '#4a2c48',
    road: '#39394e', rim: '#ffc1b7', car: '#81e0cf', shade: '#3d8a88', glass: '#8e9fc9', grain: '#231633',
  },
  night: {
    sky: '#111f3b', horizon: '#4a6880', hills: '#364c66', water: '#173b54', ripple: '#71b6bc',
    plaster: '#76707b', plasterShade: '#4b4c66', timber: '#302938', roof: '#252e45',
    stone: '#68768a', stoneShade: '#354458', brick: '#733b4c', railing: '#7a394a',
    window: '#ffd88b', lantern: '#ff735f', blossom: '#a96b96', petal: '#ffc0cd', branch: '#322640',
    road: '#293549', rim: '#ffd19a', car: '#ed829d', shade: '#984359', glass: '#7db4cb', grain: '#0c152c',
  },
} as const;

type Palette = (typeof palettes)[LookPresetId];
const repeat = (count: number, draw: (i: number) => string) =>
  Array.from({ length: count }, (_, i) => draw(i)).join('');

function machiya(p: Palette, curtain: string, shop: boolean) {
  return `
    <path fill="${p.plasterShade}" stroke="${p.timber}" stroke-width="2.5" d="M1 42L45 20v179L1 220Z"/>
    <path fill="${p.plaster}" stroke="${p.timber}" stroke-width="3" d="M45 25h149v183l-149-9Z"/>
    <path fill="${p.roof}" stroke="${p.timber}" stroke-width="2" d="M-13 48L24 16 72 0l111 3 27 47-168-12Z"/>
    <path fill="${p.roof}" stroke="${p.timber}" stroke-width="2" d="M-10 125l27-16 28-19 147 10 18 31-170-8Z"/>
    <g fill="none" stroke="${p.stone}" stroke-width="1.6" opacity=".92">
      <path d="M-10 46l52-11 164 12M23 19l49-16 111 3M-7 124l47-6 164 9"/>
      ${repeat(9, (i) => `<path d="M${65 + i * 13} ${5 + i * .19}l${-17 + i * 3.8} ${31 + i * .9}m${5 - i * 3.6} ${61 - i * .6} 11 22"/>`)}
    </g>
    <path fill="none" stroke="${p.timber}" stroke-width="5" d="M48 40v160m138-151v158m-71-164v48m-17 39v72M45 85l143 9M2 202l43-17"/>
    <g fill="${p.window}" stroke="${p.timber}" stroke-width="2.5">
      <path d="M58 47l47 3v31l-47-3Zm66 4 52 4v30l-52-3ZM10 62l25-12v34L10 97Zm44 76 33 1v41l-33-2Zm54-1 67 4v54l-67-5Z"/>
      <path fill="none" d="M58 60l47 4m-47 7 47 4m-36-27v31m12-30v31m12-30v31m31-16 52 3m-52 6 52 4m-40-27v31m13-30v31m14-29v30M10 77l25-12M22 56v34M56 153l29 1m-29 12 29 1m-18-27v39m11-38v39m31-18 66 4m-66 9 66 5m-50-35v45m17-45v45m17-45v45"/>
    </g>
    ${shop ? `
      <path stroke="${p.timber}" stroke-width="4" d="M105 132l75 4"/>
      <path fill="${curtain}" d="M108 135l21 1v29l-21-4Zm23 1 21 1v29l-21-1Zm23 1 23 2v29l-23-2Z"/>
      <text x="141" y="155" text-anchor="middle" fill="#fff0d4" font-family="Noto Sans CJK JP, sans-serif" font-size="14">桜木</text>
      <path fill="${p.timber}" d="M181 105l15 1v49l-15-1Z"/>
      <text x="188" y="126" text-anchor="middle" fill="${p.window}" font-family="Noto Sans CJK JP, sans-serif" font-size="10">桜<tspan x="188" dy="12">木</tspan></text>` : ''}
    <path stroke="${p.timber}" stroke-width="2.6" d="M53 124v12"/>
    <ellipse cx="53" cy="143" rx="8" ry="10" fill="${p.lantern}" stroke="${p.timber}" stroke-width="1.5"/>
    <path fill="none" stroke="${p.window}" stroke-width="1" d="M50 135q-3 8 0 16m6-16q3 8 0 16"/>
  `;
}

function springBranches(p: Palette) {
  const clusters = [[-13, 76, 1.23], [76, 109, 1.2], [150, 40, 1.35], [191, 110, 1.04], [261, 68, .91],
    [323, 96, .65], [256, 159, .62], [91, 168, .82], [1357, 45, .9], [1426, 96, .97],
    [1495, 67, 1.18], [1578, 105, 1.28], [1548, 159, .86], [1614, 191, 1.29], [1378, 113, .59]];
  return `
    <path fill="${p.branch}" d="M-29-12L184 67l154 35-75-3-67-14 89 76-39-28-66-45-105-32 75 76-63-36-111-54Zm1661-8L1477 77l-122 25 77-3 31-8-91 37 70-15 71-31 41-19-35 48 112-48Z"/>
    ${clusters.map(([x, y, scale]) => `<g transform="translate(${x} ${y}) scale(${scale})">
      <path fill="${p.lantern}" d="M-54 3Q-55-18-32-20Q-35-43-6-33Q17-50 28-25Q55-28 55-4Q75 11 49 25Q37 48 13 33Q-9 51-21 29Q-50 37-54 3Z"/>
      <path fill="${p.blossom}" d="M-50-5Q-45-25-22-20Q-17-39 5-26Q20-44 35-20Q56-22 54 0Q41 14 22 6Q5 29-12 13Q-28 24-50-5Z"/>
      <path fill="${p.petal}" opacity=".64" d="M-35-11q8-12 19-6-3 10-19 6m40-11q12-9 21 0-11 10-21 0m12 24q11-13 23-8-4 14-23 8m-31 2q-5 9-16 2 6-10 16-2"/>
    </g>`).join('')}
  `;
}

function crossing(p: Palette) {
  const wheel = dot(black,0,0,24)+dot(p.rim,0,0,15)+dot(p.roof,0,0,11)+dot(p.rim,0,0,4);
  return `
    ${dot(p.window,1050,236,147)}
    ${repeat(4,i=>at(i*176-52,173-i%2*54,machiya(p,p.railing,true),1.12))}
    ${at(666,203,machiya(p,p.railing,false),.78)}
    ${at(1268,168,machiya(p,p.railing,true),1.05)}
    ${at(1459,110,machiya(p,p.railing,true),1.36)}
    ${fill(p.stoneShade,'M0 301H1600V430H1430C1320 303 780 303 670 430H0Z')}
    ${fill('url(#s-stone)','M0 311H1600V430H1480C1305 273 795 273 620 430H0Z')}
    ${line(p.stoneShade,3,'M0 358H739M1361 358H1600M0 402H653M1447 402H1600')}
    ${repeat(23,i=>line(p.stoneShade,3,`M${i*75} 318v${i>9&&i<19?16:48}`))}
    ${line(p.railing,12,'M0 301H1600')}
    ${line(p.rim,4,'M0 296H1600')}
    ${repeat(15,i=>at(i*110,295,line(p.timber,7,'M0 0V-42')+dot(p.lantern,0,-44,8)))}
    ${line(p.railing,5,'M0 262H1600')}
    ${at(902,274,`
      ${fill(black,'M-4 3L14-25L84-38L107-72H119L100-38H170L175-55H190L197-41L288-34L296 4Z')}
      ${fill(black,'M136-32L151-54H163L177-31Z')}
      ${dot(black,155,-58,14)}
      ${fill(p.car,'M0-4L17-23L99-30H193L242-39L290-31V-9Z')}
      ${line(ivory,4,'M14-23L96-33H192L242-41H285')}
      ${line(p.lantern,9,'M267-22H295')}
      ${dot(ivory,15,-17,7)}
      ${at(54,0,wheel)}${at(238,0,wheel)}
    `)}
    ${springBranches(p)}
  `;
}

// Offset strips of the same reflected bank so the wheel and lantern ripples align.
function reflection(p: Palette) {
  return `
    <defs>
      <g id="s-mirror" transform="translate(0 860) scale(1 -1)"><use xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="#s-bank"/></g>
      ${repeat(4,i=>`<clipPath id="s-wave-${i}">${repeat(10,j=>
        `<rect y="${430+48*j+i*12}" width="1600" height="${3+j*.42}"/>`)}</clipPath>`)}
    </defs>
    ${fill(p.water,'M0 430H1600V900H0Z')}
    <use xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="#s-mirror" opacity=".92"/>
    ${repeat(4,i=>`<g clip-path="url(#s-wave-${i})"><use xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="#s-mirror" x="${[7,-10,4,-6][i]}"/></g>`)}
    ${fill(p.water,'M0 430H1600V900H0Z',.09)}
    ${repeat(96,i=>line(i%4?p.ripple:p.petal,1+i%4,`M${i*593%1600} ${430+i*i*7%437}h${21+i*29%106}`,.58))}
    ${repeat(16,i=>at(i*371%1600,441+i*73%302,group('scale(1 .18)',dot(p.ripple,0,0,42,.55)+dot(p.water,0,0,36,.8))+
      fill(p.blossom,'M-17 1Q-7-12 2-4L6-7L14-3Q6 6-17 1Z')))}
  `;
}

export function sakuragiPrint(look: LookPresetId) {
  const p = palettes[look];
  const petals = [[426, 200, 27, 1], [528, 116, -44, .8], [615, 279, -10, 1.3], [730, 172, 34, .74],
    [833, 311, -57, .67], [902, 129, -14, .61], [1252, 195, -33, 1.24], [1353, 280, 20, 1.02],
    [1472, 355, 38, 1.11], [308, 420, 11, .94], [489, 544, -28, .9], [158, 708, 31, .74],
    [1348, 456, -23, .61], [1386, 480, 30, .8], [1415, 502, -31, .64], [1444, 465, -20, 1.16],
    [1483, 522, 24, .77], [1527, 486, -32, 1.09], [1411, 563, -51, .77]];
  return `<svg class="race-print" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="s-bg" x2="0" y2="1"><stop stop-color="${p.sky}"/><stop offset=".55" stop-color="${p.horizon}"/></linearGradient>
      <linearGradient id="s-stone" x2=".18" y2="1"><stop stop-color="${p.stone}"/><stop offset="1" stop-color="${p.stoneShade}"/></linearGradient>
      <pattern id="s-grain" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(34)">
        <circle cx="2" cy="2" r="1" fill="${p.grain}" opacity=".19"/>
      </pattern>
    </defs>
    <g id="s-bank"><path fill="url(#s-bg)" d="M0 0H1600V430H0Z"/>${crossing(p)}</g>
    ${reflection(p)}
    ${petals.map(([x, y, angle, size], i) => `
      <path transform="translate(${x} ${y}) rotate(${angle}) scale(${size})" fill="${i % 3 === 0 ? p.petal : p.blossom}"
        d="${i % 2 === 0 ? 'M-9 2Q-5-8 7-5L5-1Q10-4 11 0Q5 9-9 2Z' : 'M-11-2q7-6 12-3l3 4 5-2Q12 6 0 7Z'}"/>`).join('')}
    <path fill="url(#s-grain)" d="M0 0H1600V900H0Z"/>
  </svg>`;
}
