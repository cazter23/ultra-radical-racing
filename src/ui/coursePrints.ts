import type { LookPresetId } from '../render/lookPresets';
import { at, black, dot, fill, group, inks, ivory, label, line, printFrame, row as repeat } from './printInk';

type Look = LookPresetId;

// From the barge slip, looking up past the launch ramp.
function underbody(paint: string, rim: string) {
  const tread = fill(black,'M-52-67Q0-88 52-67V65Q0 86-52 65Z')+
    repeat(7,i=>line('#29364c',6,`M-48 ${i*18-60}l29 12M48 ${i*18-60}l-29 12`))+
    line('#566079',3,'M-12-71V72M11-71V72');
  const half = `
    ${fill('#1b2c45','M0-145H323L171 250H0Z')}
    ${line('#627795',9,'M49-145L38 187L122 232M217 0L125 155H45')}
    ${line(rim,7,'M19-132V161L58 235')}
    ${fill(black,'M72 0H190L115 130H68ZM40 181L112 176L104 202H51Z')}
    ${line('#abbdcd',10,'M145-58L290 12L166 13M72 190L165 215L114 162')}
    ${line('#ff5638',7,'M201-65l51 15-43 6 47 14-43 6 47 14')}
    ${at(288,4,tread,1.27)}${at(165,206,tread,.79)}
    ${fill(paint,'M331-48L201 216L179 195L303-103ZM0-254H128L236-210L379-186L363-74L0-98Z')}
    ${fill('#296180','M0-248H119L201-213L0-228Z')}
    ${fill(black,'M0-192L131-184L175-120H0ZM196-166L360-172L329-121H219Z')}
    ${fill(ivory,'M165-200L355-192L324-175L203-180Z')}
    ${line(rim,5,'M4-219L141-209L195-190M224-150H333')}
    ${fill(black,'M0-123L386-108L362-62L0-86ZM0 230H125L103 265H0Z')}
    ${line(paint,6,'M0-117L378-102M11 239L14 272M61 239L63 275')}
  `;
  return half+group('translate(1.5 0) scale(-1 1)',half);
}

export function minatoPrint(look: Look) {
  const p = inks(look);
  const crane = line(black,28,'M-214 940L0 0L215 940M-215 220H402')+
    line('#ec532b',12,'M-214 940L0 0L215 940M-215 210H402M-103 454H106')+
    line(black,5,'M-211 207L0 0L394 207M-92 207L0 0L220 207M322 224V401H342V224')+
    repeat(10,i=>line(black,5,`M${i*60-210} 205l30-36 30 36`))+
    fill('#e65327','M310 392H355L347 416H319Z');
  return printFrame(p, `
    ${dot(p.horizon,1110,372,259)}
    ${repeat(13,i=>group(`rotate(${i*29} 1060 400)`,fill(ivory,'M1050 400L955-650H1023Z',.18)))}
    ${group('translate(388 86) rotate(11) scale(1 1.26)',crane)}
    ${group('translate(1514 -16) scale(-.91 1.46) rotate(9)',crane)}
    ${fill(black,'M0 879L703 594L810 614L614 900H0ZM1600 481L1360 711L1420 900H1600Z')}
    ${line(p.rim,11,'M0 879L703 594L810 614M1600 481L1360 711L1420 900')}
    ${repeat(6,i=>line('#394b68',15,`M${780-i*98} ${657+i*39}l-112 214`))}
    ${group('translate(680 535) rotate(-21) scale(.19)',underbody('#ff4e27',ivory))}
    ${group('translate(1050 356) rotate(18)',underbody('#39e5dd',p.rim))}
    ${repeat(26,i=>at(625+i*33,570+i*i*37%253,group(`rotate(${i*77})`,fill(i%3?black:p.rim,'M0 0L13 2L7 12Z')), .35+i%5*.24))}
  `);
}

const arashiPalettes = {
  daylight: {
    sky: '#247cb9', horizon: '#c9f5f1', ridge: '#63799b', rock: '#374f64', strata: '#8aa4a3',
    concrete: '#e5d6b5', shade: '#597a88', water: '#147f91', foam: '#8ff6e9',
    road: '#243c4a', asphalt: '#637a7d', rim: '#fff0c2', lamp: '#fffde6',
    car: '#ff7050', carShade: '#9f2b2c', glass: '#6cb4c3', grain: '#162a45',
  },
  goldenHour: {
    sky: '#792b57', horizon: '#ffc478', ridge: '#ac5870', rock: '#502737', strata: '#ab5863',
    concrete: '#ffc584', shade: '#88506a', water: '#464d71', foam: '#e6d0d9',
    road: '#292035', asphalt: '#6e4a52', rim: '#ffb071', lamp: '#fff1bb',
    car: '#fff0bf', carShade: '#ae654b', glass: '#a477aa', grain: '#321126',
  },
  dusk: {
    sky: '#211944', horizon: '#e5869f', ridge: '#80557f', rock: '#292345', strata: '#605379',
    concrete: '#e7a28f', shade: '#555175', water: '#24425c', foam: '#8ae1da',
    road: '#1c2138', asphalt: '#4b4a64', rim: '#ff9e7a', lamp: '#ffe9a8',
    car: '#65ddcc', carShade: '#237b81', glass: '#6e9ab8', grain: '#160f2c',
  },
  night: {
    sky: '#081328', horizon: '#325c77', ridge: '#314b67', rock: '#142238', strata: '#39516b',
    concrete: '#92bbc1', shade: '#28405e', water: '#0c3b51', foam: '#62ecdf',
    road: '#121e30', asphalt: '#2c485d', rim: '#8be0e4', lamp: '#f9ffde',
    car: '#f8aa57', carShade: '#8f4943', glass: '#75b6cd', grain: '#060e20',
  },
} as const;

type ArashiPal = (typeof arashiPalettes)[Look];
const arashiCrest = 'M542 123Q829 245 1252 112';

function arashiGorge(p: ArashiPal, look: Look) {
  const ribs = repeat(13, (i) => {
    const t = i / 12;
    const x = 556 + 687 * t;
    const y = 128 + 204 * t * (1 - t) - 14 * t;
    const foot = x + 76 * (1 - t);
    return `<path fill="${p.shade}" opacity=".52" d="M${x} ${y + 11}L${x + 9} ${y + 13}L${foot + 15} ${424 - 51 * t}L${foot} ${427 - 51 * t}Z"/>`;
  });
  const railing = repeat(30, (i) => {
    const t = i / 29;
    const x = 542 + 574 * t + 136 * t * t;
    const y = 123 + 244 * t - 255 * t * t;
    return `<path stroke="${p.rock}" stroke-width="2" d="M${x} ${y - 10}v12"/>
      ${i % 5 === 1 ? `<path stroke="${p.rock}" stroke-width="3" fill="none" d="M${x} ${y}v-31l10-4"/><circle cx="${x + 10}" cy="${y - 35}" r="3.7" fill="${p.lamp}"/>` : ''}`;
  });
  const spillways = [[699, 185, 0.79], [822, 196, .94], [961, 188, 1]].map(([x, y, scale]) => `
    <g transform="translate(${x} ${y}) scale(${scale} 1)">
      <path fill="${p.rock}" d="M-9-13Q26-9 59-13L58 9H-5Z"/>
      <path fill="url(#a-spill)" d="M0 0Q24 5 49 1C48 94 54 174 71 225Q79 249 111 255Q27 275-34 246C-1 219 11 145 0 0Z"/>
      <path fill="none" stroke="#fffbed" stroke-width="3" opacity=".72" d="M8 6C19 116 17 189 0 229M24 10Q38 185 24 228M41 5Q42 181 54 224"/>
      <path fill="none" stroke="#f2ffed" stroke-width="2" opacity=".54" d="M15 52L23 129M31 86L38 158M51 150L58 198"/>
    </g>`).join('');
  return `
    <path fill="${p.ridge}" d="M0 206L120 97 190 116 300 41 485 86 589 61 690 115 778 102 879 152 1002 90 1076 116 1204 72 1386 149 1600 90V450H0Z"/>
    <path fill="none" stroke="${p.rim}" opacity=".34" stroke-width="3" d="M115 99L190 116 300 41 484 86M544 72l45-11 101 54 88-13 101 50M930 128l72-38 74 26 128-44 182 77"/>
    ${look === 'goldenHour' ? `<path fill="${p.lamp}" opacity=".26" d="M648 0h103l586 392-208-45ZM774 0h45l510 294-82-20Z"/>` : ''}
    <path fill="url(#a-basin)" d="M330 341H1600V900H170Z"/>
    <path fill="url(#a-concrete)" d="${arashiCrest}L1187 371Q921 466 624 421Z"/>
    ${ribs}
    <g fill="none" stroke="${p.rim}" opacity=".38" stroke-width="2">
      <path d="M561 196Q857 306 1237 182M584 273Q869 355 1218 250M605 349Q874 402 1201 311"/>
    </g>
    <path d="${arashiCrest}" fill="none" stroke="${p.rock}" stroke-width="14"/>
    <path d="${arashiCrest}" fill="none" stroke="${p.rim}" stroke-width="5"/>
    <path d="M542 113Q829 235 1252 102" fill="none" stroke="${p.rock}" stroke-width="3"/>
    ${railing}
    ${look === 'night' ? `<path fill="${p.foam}" opacity=".20" d="M652 417L606 292 715 328 674 424ZM1071 400l-14-117 119-24-81 140Z"/>` : ''}
    ${spillways}
    <path fill="${p.rock}" d="M0 115L126 87 233 132 322 116 455 81 555 106 592 203 556 271 628 393 553 463 440 491 250 606 0 654ZM1600 69L1505 52 1378 121 1328 92 1233 103 1186 191 1223 281 1178 366 1206 407 1340 438 1600 572Z"/>
    <g fill="${p.strata}">
      <path d="M0 144L127 110 235 145 324 131 451 93 532 114 550 139 449 125 324 161 239 173 126 148 0 196Z"/>
      <path d="M0 274L130 213 247 223 339 203 455 154 552 168 579 200 462 190 344 236 251 255 145 252 0 326Z"/>
      <path d="M0 385L157 317 268 315 394 280 490 222 555 230 540 255 488 254 408 316 278 353 156 348 0 438Z"/>
      <path d="M0 512L153 428 317 414 445 343 559 289 578 319 456 381 337 456 147 480 0 573Z"/>
      <path d="M1600 89L1508 68 1388 144 1329 108 1247 126 1229 157 1325 137 1389 174 1513 102 1600 127ZM1600 202L1506 165 1412 208 1338 176 1211 193 1220 220 1340 205 1411 246 1517 206 1600 250Z"/>
      <path d="M1600 322L1524 267 1433 292 1343 246 1223 271 1207 301 1332 280 1431 331 1526 307 1600 369ZM1600 441L1495 359 1408 382 1324 339 1194 349 1184 373 1320 371 1409 420 1493 398 1600 485Z"/>
    </g>
    <path fill="none" stroke="${p.rim}" opacity=".4" stroke-width="2.5" d="M0 144L127 110 235 145 324 131 451 93 532 114M70 241l60-28 117 10 92-20 116-49M24 501l129-73 164-14 128-71 114-54M1247 126l82-18 59 36 120-76 92 21M1223 271l120-25 90 46 91-25 76 55"/>
    <path fill="none" stroke="${p.rock}" opacity=".85" stroke-width="3" d="M115 113l-11 43 16 51-21 62m171-130-16 35 10 48-18 59 14 32-19 53 17 52m183-322-14 35 4 36-22 41 16 38-28 54 7 33m108 4-18 31 6 30m874-257 9 30-11 35 13 54m102-153 13 37-14 47 11 53"/>
    <g transform="translate(1261 95)" fill="none" stroke="${p.rock}" stroke-width="3">
      <path d="M-14 12L0-78 14 10M-10-16L9-33-6-43 3-59M-12-10H11M-8-34H8M-21-53H18M0-77V-87"/>
      <circle cy="-87" r="4" stroke="none" fill="#ff5d63"/>
    </g>
    <!-- Rock-cut gallery and the higher approach shelf. -->
    <path fill="${p.shade}" stroke="${p.rock}" stroke-width="4" d="M1228 341L1245 265 1297 248 1380 264 1454 322 1459 359Z"/>
    <path fill="#111727" d="M1245 338L1255 300Q1269 266 1300 279Q1322 288 1319 344ZM1330 345L1335 308Q1350 279 1380 298Q1400 308 1401 353Z"/>
    <path fill="none" stroke="${p.rim}" opacity=".72" stroke-width="3" d="M1255 300Q1269 266 1300 279Q1322 288 1319 344M1335 308Q1350 279 1380 298Q1400 308 1401 353"/>
    <path fill="${p.rock}" d="M1214 330L1455 350 1600 434V463L1449 376 1214 349Z"/>
    <path fill="none" stroke="${p.rim}" stroke-width="3" d="M1214 330L1455 350 1600 434"/>
    <!-- Broken crests over low pillows of waterfall spray. -->
    <path fill="${p.foam}" opacity=".36" d="M610 449Q647 422 686 438Q666 405 717 413Q732 379 772 413Q809 401 826 436Q850 411 881 422Q891 391 930 412Q954 379 992 410Q1048 381 1080 410Q1131 401 1151 431Q1105 463 993 461L709 480Z"/>
    <path fill="#eefeea" opacity=".44" d="M654 451Q716 425 772 444Q816 424 876 445Q947 415 985 438Q1030 416 1093 435Q1049 454 1003 452Q940 474 870 459Q813 477 734 462Z"/>
    <path fill="none" stroke="${p.foam}" opacity=".68" stroke-width="3" d="M321 527q52-8 115-8m20-8q90-16 181-10m25-24q105-11 192 0m13-8q104-13 180-7m-437 47q94-14 192-13M930 473q94-15 163-15"/>
  `;
}

export function arashiPrint(look: Look) {
  const p = arashiPalettes[look];
  return `<svg class="race-print" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="a-bg" x2="0" y2="1"><stop stop-color="${p.sky}"/><stop offset=".56" stop-color="${p.horizon}"/></linearGradient>
      <linearGradient id="a-concrete" x2=".15" y2="1"><stop stop-color="${p.concrete}"/><stop offset="1" stop-color="${p.shade}"/></linearGradient>
      <linearGradient id="a-basin" x2="0" y2="1"><stop stop-color="${p.foam}"/><stop offset=".54" stop-color="${p.water}"/></linearGradient>
      <linearGradient id="a-spill" x2=".15" y2="1"><stop stop-color="#fff8df"/><stop offset=".73" stop-color="${p.foam}"/><stop offset="1" stop-color="#edfef3"/></linearGradient>
      <pattern id="a-grain" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
        <circle cx="2" cy="2" r="1" fill="${p.grain}" opacity=".23"/>
      </pattern>
    </defs>
    <path fill="url(#a-bg)" d="M0 0H1600V900H0Z"/>
    ${group('translate(-610 -118) scale(1.71 1.78)',arashiGorge(p,look))}
    ${repeat(9,i=>at(735+i*47,228+(i*i*37)%116,line(black,3,'M-18-8Q-4-9 0 0Q8-8 17-5'),.42+i%3*.31))}
    ${repeat(6,i=>at(48+i*293,552,fill(p.rock,'M-60 0H60L18 62L28 371H-28L-18 62Z')+
      line(p.strata,6,'M-51 4L-9 59L-17 368')))}
    ${fill(black,'M0 525H1600V556H0Z')}
    ${line(p.rim,4,'M0 525H1600M0 551H1600')}
    ${repeat(40,i=>line(p.strata,3,`M${i*40} 550l20-22 20 22`))}
    ${repeat(15,i=>at(i*111,524,line(black,3,'M0 0V-57l14-6')+dot(p.lamp,15,-62,4)))}
    ${[900,1170].map((x,i)=>at(x,525,
      fill(i?'#ff391a':'#35faff','M-350-7L0-16V-4Z',.94)+
      fill(black,'M-32-5L-31-15L-15-17L-8-25H11L21-15L34-12V-5Z')+
      line(i?'#ff522e':'#35faff',6,'M-32-12H32')+dot(black,-20,-6,6)+dot(black,21,-6,6)+
      dot(ivory,32,-11,4)+dot('#ff342b',-30,-11,4))).join('')}
    ${repeat(42,i=>dot(p.foam,437+i*27,673+i*i*7%100,29+i%6*8,.13))}
    <path fill="url(#a-grain)" d="M0 0H1600V900H0Z"/>
  </svg>`;
}

// A tracking pan locks the wheels to the same baseline as the passing train.
function hatch(paint: string, rim: string) {
  const wheel = dot(black,0,0,77)+dot('#515c78',0,0,60)+dot(black,0,0,52)+
    repeat(8,i=>group(`rotate(${i*45})`,fill(ivory,'M-8 0L-17-52H-3L8 0Z')))+
    dot('#d84926',0,0,15)+dot(black,0,0,7);
  return `
    ${fill(black,'M-9-12L6-134L68-153L32-232H337L518-146L703-112L748-60V0H0Z')}
    ${fill(paint,'M1-18L13-127L73-148L51-222H335L515-139L695-104L734-63V-17Z')}
    ${fill(black,'M83-211H329L478-138H98ZM0-78H730V-56H0ZM14-200L-18-237H132L107-211Z')}
    ${fill('#497690','M96-204H210V-148H108ZM235-204H326L446-148H235Z')}
    ${fill(rim,'M115-204H173L125-148H107ZM268-204H308L258-148H239Z',.56)}
    ${line(black,4,'M221-213V-24H457L473-124M240-109h48')}
    ${fill(ivory,'M23-132L509-137L699-105L502-118ZM198-20L370-110H427L257-20ZM655-101L696-98L722-69H670Z')}
    ${fill('#fc3b39','M10-126L69-122L63-80H7ZM271-19L446-110H465L320-19Z')}
    ${fill(black,'M434-130L411-157H447L459-135ZM678-21H760V0H678Z')}
    ${label('05',354,-46,74,black)}
    ${at(128,0,wheel)}${at(590,0,wheel)}
  `;
}

export function yotsubaPrint(look: Look) {
  const p = inks(look);
  const passenger = dot(black,0,0,17)+fill(black,'M-34 70L-24 28L-8 19V6H8V19L24 28L37 70Z');
  return printFrame(p, `
    ${repeat(22,i=>at(i*78,172,fill(p.mid,`M0 0V-${30+i*59%98}H75V0Z`)))}
    ${line(black,5,'M0 72H1600M0 117H1600M0 149H1600M967 151L844 90L983 74')}
    ${fill(ivory,'M0 163H1600V481H0Z')}
    ${fill(p.mid,'M0 365H1600V462H0ZM0 170H1600V192H0Z')}
    ${line('#ff592c',19,'M0 390H1600')}
    ${repeat(8,i=>at(i*215-72,209,`
      <rect width="195" height="130" rx="14" fill="${black}"/>
      <rect x="8" y="8" width="179" height="116" rx="9" fill="${p.lamp}"/>
      ${line(p.mid,5,'M15 23H178M94 24V124')}
      ${i%3?at(44,54,passenger):at(69,75,passenger,.7)}${i%4===0?"":at(137,70-i%3*7,passenger,.77+i%3*.1)}
      ${fill(p.sky,'M75 8H109L52 124H18ZM133 8H151L94 124H76Z',.4)}
      ${i%3===1?line(black,5,'M-8 260V-13H203V260M94-13V260'):''}
    `))}
    ${fill(black,'M0 481H1600V900H0Z')}
    ${fill(p.mid,'M0 553H1600V788H0Z')}
    ${repeat(60,i=>line(i%3?p.haze:ivory,1+i%5,`M${i*337%1850-400} ${114+i*73%578}h${105+i%7*61}`,.45))}
    ${fill(black,'M500 638L1428 626L1477 643L592 655Z')}
    ${at(647,565,hatch('#30dfd1',p.horizon))}
    ${line(ivory,15,'M0 678H900M1180 678H1600')}
    ${fill(black,'M330 0H472L390 900H204ZM1582 0H1660V900H1491ZM0 710H1600V765H0Z')}
    ${line(p.rim,7,'M472 0L390 900M0 710H1600')}
  `);
}
