// Original screen-printed motorsport loading posters for Courses 3, 4, and 5.
// Each course has its own camera angle, road geometry, and hero car silhouette:
//   - C3 Minato:  Low-angle side-profile airborne supercar launching off the Container Quay jump.
//   - C4 Arashi:  Elevated 3/4-overhead widebody rally coupe drifting a canyon hairpin below the Arch Dam.
//   - C5 Yotsuba: Low-angle front-3/4 boxy JDM hatch charging out of the sunken rail trench beside a commuter train.
import type { LookPresetId } from '../render/lookPresets';

type Look = LookPresetId;

const repeat = (count: number, draw: (i: number) => string) =>
  Array.from({ length: count }, (_, i) => draw(i)).join('');

// ===========================================================================
// COURSE 3 — MINATO FREIGHT & INTERCHANGE
// Low-angle side-profile airborne launch over the harbour barge slip
// ===========================================================================
const minatoPalettes = {
  daylight: {
    skyTop: '#056eb0', skyMid: '#3dc4df', skyLow: '#d9faff', beam: '#fffce0',
    sea: '#0c5e78', seaHi: '#7df4f8', concrete: '#1f344a', concreteHi: '#3d5d7a',
    crane: '#e04832', craneDark: '#7a221c', deck: '#142334', deckTop: '#263f59',
    accent: '#ffcf33', stripe: '#2ee2f2', car: '#ffbe28', carShade: '#b36b0e',
    flame: '#5ef6ff', spark: '#ffe97d',
  },
  goldenHour: {
    skyTop: '#4f1b3c', skyMid: '#d95b38', skyLow: '#ffd88a', beam: '#fff0b0',
    sea: '#272c47', seaHi: '#ffb966', concrete: '#241f36', concreteHi: '#4d3b54',
    crane: '#e84c36', craneDark: '#691b24', deck: '#141729', deckTop: '#2a2b45',
    accent: '#ffd04d', stripe: '#ff8744', car: '#fff0d2', carShade: '#9e8468',
    flame: '#ff8a3d', spark: '#fff2a6',
  },
  dusk: {
    skyTop: '#160f38', skyMid: '#9c366b', skyLow: '#ff8c7a', beam: '#ffd480',
    sea: '#122040', seaHi: '#ff96b8', concrete: '#171d3a', concreteHi: '#343e69',
    crane: '#e04842', craneDark: '#591a2e', deck: '#0e1629', deckTop: '#1f2d4d',
    accent: '#ffda48', stripe: '#54f0ff', car: '#3ef0dd', carShade: '#157278',
    flame: '#ff5298', spark: '#ffe078',
  },
  night: {
    skyTop: '#040d20', skyMid: '#0b2d4a', skyLow: '#174f6e', beam: '#48f5e6',
    sea: '#061c2e', seaHi: '#3cf2df', concrete: '#0b1b30', concreteHi: '#1c3b5c',
    crane: '#cc3b34', craneDark: '#4a1620', deck: '#081220', deckTop: '#142942',
    accent: '#ffcf3d', stripe: '#3cf2df', car: '#ff4e36', carShade: '#7d1a16',
    flame: '#48f5ff', spark: '#ffd25a',
  },
} as const;

type MinatoPal = (typeof minatoPalettes)[Look];

/** Sleek mid-engine supercar (Solstice LM) in crisp side-profile airborne launch. */
function airborneSupercar(p: MinatoPal) {
  return `<g stroke-linejoin="round">
    <!-- Nitro exhaust flame & aerodynamic launch slipstream -->
    <path fill="${p.flame}" opacity=".85" d="M-195 104L24 88L24 114L-155 126Z"/>
    <path fill="#ffffff" opacity=".92" d="M-112 103L24 94L24 108L-86 113Z"/>
    <path fill="none" stroke="${p.stripe}" stroke-width="4" opacity=".75" d="M-240 62L10 62M-185 138L42 138"/>
    <!-- Swan-neck GT rear wing -->
    <path fill="#071222" stroke="${p.accent}" stroke-width="2.5" d="M20 26L116 14L122 32L24 44Z"/>
    <path fill="#050e1c" d="M58 38L74 74H90L76 36Z"/>
    <!-- Main wedge supercar silhouette (nose right, tail left) -->
    <path fill="${p.car}" stroke="#071222" stroke-width="5.5"
      d="M28 118L36 74L124 62L218 28Q302 22 374 52L492 78L546 98L552 122L526 136L40 134Z"/>
    <!-- Sculpted lower shade & deep side air-intake scoop -->
    <path fill="${p.carShade}" d="M36 104L188 94L394 98L544 114L526 136L40 134Z"/>
    <path fill="#081526" d="M168 74L268 68L252 114L154 112Z"/>
    <path fill="${p.accent}" d="M164 78L206 76L196 108L158 107Z"/>
    <!-- Teardrop fighter-jet cockpit glass -->
    <path fill="#071526" d="M168 62L232 34Q298 30 364 56L348 70L174 68Z"/>
    <path fill="#58b8d6" opacity=".72" d="M214 58L248 39H304L332 56L280 58Z"/>
    <!-- Crisp specular shoulder crease -->
    <path fill="#ffffff" opacity=".78" d="M62 75L222 60L486 84L224 72Z"/>
    <!-- Carbon rear diffuser & front splitter -->
    <path fill="#050d1a" d="M26 116L88 114L82 136L32 134ZM468 122L558 124L548 138L462 136Z"/>
    <!-- Glowing taillight bar & nose DRL -->
    <path fill="#ff1e44" d="M28 82H46V98H28Z"/>
    <path fill="#eaffff" d="M496 86L538 98L532 108L490 96Z"/>
    <!-- Tucked airborne wheels (rear & front) -->
    ${[122, 438].map((x) => `<g transform="translate(${x} 126)">
      <circle r="44" fill="#040b16"/>
      <circle r="30" fill="#10253a" stroke="#a6d2e6" stroke-width="4.5"/>
      <path stroke="#6c96b2" stroke-width="5" d="M0-27V27M-27 0H27M-19-19L19 19M-19 19L19-19"/>
      <circle r="10" fill="#071322" stroke="${p.accent}" stroke-width="2.5"/>
    </g>`).join('')}
  </g>`;
}

export function minatoPrint(look: Look) {
  const p = minatoPalettes[look];
  const cranes = [0, 1, 2].map((i) => `
    <g transform="translate(${740 + i * 245} ${128 + i * 32}) scale(${(1.04 - i * 0.14).toFixed(2)})">
      <path fill="none" stroke="${p.craneDark}" stroke-width="20" d="M-74 420L-16 84H64L114 420M-42 246H92"/>
      <path fill="none" stroke="${p.crane}" stroke-width="14" d="M-196 96H244M-14 92L12 0H38L66 94"/>
      <path fill="none" stroke="${p.concrete}" stroke-width="3.5" d="M-186 90L12 0L218 90M-94 96V198H-62V96"/>
      <rect x="-120" y="192" width="88" height="34" fill="${p.accent}" stroke="#091524" stroke-width="2.5"/>
    </g>`).join('');

  const containers = repeat(12, (i) => {
    const x = 510 + i * 74;
    const h = 44 + (i % 3) * 22;
    const fill = ['#d94636', '#0c6882', '#f09a34', '#264f6e'][i % 4];
    return `<g transform="translate(${x} ${574 - h})">
      <rect width="68" height="${h}" fill="${fill}" stroke="#081422" stroke-width="2.5"/>
      <path stroke="#081422" stroke-dasharray="3 5" stroke-width="${h - 8}" opacity=".32" d="M4 ${h / 2}H64"/>
    </g>`;
  });

  const hazard = repeat(9, (i) =>
    `<path fill="${p.accent}" d="M${520 + i * 44} 668L${544 + i * 44} 662L${534 + i * 44} 686L${510 + i * 44} 692Z"/>`);

  return `<svg class="race-print" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="m-bg" x1="0" y1="0" x2=".15" y2="1">
        <stop stop-color="${p.skyTop}"/><stop offset=".48" stop-color="${p.skyMid}"/><stop offset=".72" stop-color="${p.skyLow}"/>
      </linearGradient>
      <pattern id="m-grain" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">
        <circle cx="2" cy="2" r="1.1" fill="#06101e" opacity=".28"/>
      </pattern>
    </defs>
    <path fill="url(#m-bg)" d="M0 0H1600V900H0Z"/>
    <!-- Diagonal harbour sunbeams / floodlight shafts (no centered circle sun) -->
    <path fill="${p.beam}" opacity="${look === 'night' ? '.14' : '.22'}" d="M720 0H1080L1480 560H960Z"/>
    <path fill="${p.beam}" opacity="${look === 'night' ? '.10' : '.16'}" d="M1180 0H1420L1600 320V540Z"/>
    <!-- Technical elevation blueprint ticks -->
    <g fill="none" stroke="${p.stripe}" stroke-width="1.5" opacity=".36">
      <path d="M560 98H1490M620 132H1490"/>
      <g font-family="Barlow Condensed, sans-serif" font-weight="700" font-size="16" fill="${p.stripe}" stroke="none" letter-spacing="2">
        <text x="580" y="90">QUAY 05 JUMP  //  +7.5M LAUNCH LIP</text>
        <text x="640" y="124">3-TIER PORT INTERCHANGE  /  EL +18.0M</text>
      </g>
    </g>
    <!-- Open harbour water & specular shimmer -->
    <path fill="${p.sea}" d="M0 548H1600V900H0Z"/>
    ${repeat(26, (i) => `<path stroke="${p.seaHi}" opacity=".36" stroke-width="${(i % 3) + 1.5}" d="M${(i * 229) % 1460} ${564 + i * 10}h${46 + (i % 5) * 32}"/>`)}
    <!-- 75m Port Control Tower rising cleanly on the right horizon -->
    <g transform="translate(1320 156)">
      <path fill="${p.concrete}" d="M-22 405L-13 72H13L22 405Z"/>
      <path fill="${p.concreteHi}" d="M-42 42H42L34 78H-34Z"/>
      <path fill="${p.accent}" d="M-36 52H36V64H-36Z"/>
      <path stroke="${p.concrete}" stroke-width="5" d="M0 42V-22M-24 8H24"/>
      <circle cx="0" cy="-24" r="5" fill="#ff384e"/>
    </g>
    ${cranes}
    <!-- Background 3-tier concrete interchange spanning across the harbour -->
    <g fill="none" stroke-linejoin="round">
      <path stroke="${p.concrete}" stroke-width="22" d="M140 332Q780 412 1620 318"/>
      <path stroke="${p.accent}" stroke-width="4" d="M140 322Q780 402 1620 308"/>
      <path stroke="${p.concreteHi}" stroke-width="26" d="M120 452Q840 492 1620 414"/>
      <path stroke="#fff5df" stroke-width="4" d="M120 440Q840 480 1620 402"/>
      <path stroke="${p.concrete}" stroke-width="18" d="M610 380V574M950 406V574M1270 374V574"/>
    </g>
    ${containers}
    <!-- Projected airborne car shadow far below on the harbour barge slip -->
    <ellipse cx="1175" cy="706" rx="220" ry="20" fill="#030b16" opacity=".58"/>
    <!-- Container Quay takeoff ramp (left-center) & far-right landing apron -->
    <path fill="${p.deck}" d="M0 738L935 554L910 900H0Z"/>
    <path fill="${p.deckTop}" d="M0 704L935 526L935 562L0 742Z"/>
    <path fill="${p.concrete}" d="M0 742L935 562L925 696L0 865Z"/>
    ${hazard}
    <path stroke="${p.stripe}" stroke-width="6" fill="none" d="M0 704L935 526"/>
    <!-- Far-right landing quay lip -->
    <path fill="${p.deck}" d="M1410 612L1620 584V900H1380Z"/>
    <path fill="${p.deckTop}" d="M1410 596L1620 568V594L1410 622Z"/>
    <path stroke="${p.accent}" stroke-width="6" fill="none" d="M1410 596L1620 568"/>
    <!-- Launch sparks & dust burst kicking off the ramp lip -->
    <g stroke="${p.spark}" stroke-linecap="round">
      <path stroke-width="4" d="M895 538L805 572M912 528L835 546M928 532L862 568"/>
      <circle cx="848" cy="542" r="4" fill="${p.spark}" stroke="none"/>
      <circle cx="818" cy="566" r="3" fill="#ffffff" stroke="none"/>
      <circle cx="878" cy="558" r="3.5" fill="${p.accent}" stroke="none"/>
    </g>
    <!-- Hero supercar soaring airborne nose-up across the harbour gap -->
    <g transform="translate(888 408) rotate(-13) scale(.98)">${airborneSupercar(p)}</g>
    <path fill="url(#m-grain)" d="M0 0H1600V900H0Z"/>
  </svg>`;
}

// ===========================================================================
// COURSE 4 — ARASHI DAM & CANYON
// Elevated 3/4-overhead widebody rally coupe drifting the gorge hairpin
// ===========================================================================
const arashiPalettes = {
  dusk: {
    skyTop: '#160d3a', skyMid: '#6b2566', skyLow: '#e85f78',
    rockA: '#1d1638', rockB: '#100e26', dam: '#6b63a3', damShade: '#2c2552',
    water: '#6df0ff', foam: '#ecfeff', road: '#0d1326', roadHi: '#1d2747',
    curb: '#ff4f6d', accent: '#cfff49', stripe: '#b69aff',
    car: '#3cf0db', carShade: '#146970', smoke: '#d8faff',
  },
  night: {
    skyTop: '#050b20', skyMid: '#13244f', skyLow: '#244075',
    rockA: '#0c152e', rockB: '#060c1c', dam: '#354b78', damShade: '#15213d',
    water: '#3ae3f5', foam: '#c8fcff', road: '#070d1a', roadHi: '#13203b',
    curb: '#ff4260', accent: '#cfff49', stripe: '#7c5cff',
    car: '#ff5244', carShade: '#7d191b', smoke: '#9ef2ff',
  },
  goldenHour: {
    skyTop: '#481634', skyMid: '#bf4b3a', skyLow: '#ffd27a',
    rockA: '#2e182b', rockB: '#1a0f21', dam: '#8f6c7a', damShade: '#422c3c',
    water: '#ffd485', foam: '#fff8db', road: '#141324', roadHi: '#29223b',
    curb: '#ff7038', accent: '#ffe04d', stripe: '#ff8a48',
    car: '#f8f0df', carShade: '#9e8b74', smoke: '#fff1d4',
  },
  daylight: {
    skyTop: '#0b64b0', skyMid: '#4bc2e3', skyLow: '#e0fbff',
    rockA: '#2b435c', rockB: '#192b3f', dam: '#7d92a8', damShade: '#3d5166',
    water: '#48d9f0', foam: '#f5ffff', road: '#132234', roadHi: '#243c57',
    curb: '#e83f48', accent: '#d8ff4a', stripe: '#36c9ff',
    car: '#ffbe2c', carShade: '#9c6812', smoke: '#ffffff',
  },
} as const;

type ArashiPal = (typeof arashiPalettes)[Look];

/** Widebody rally/tuner coupe (Strada EVO) viewed from elevated 3/4 rear-top mid-drift. */
function driftingRallyCar(p: ArashiPal) {
  return `<g stroke-linejoin="round">
    <!-- Billowing stylized screen-print tire smoke curling behind the drifting rear axle -->
    <path fill="${p.smoke}" opacity=".34"
      d="M-190 120Q-140 65 -65 78Q-22 44 45 72Q22 140 -55 154Q-135 168 -190 120Z"/>
    <path fill="${p.smoke}" opacity=".52"
      d="M-120 124Q-80 86 -25 96Q12 72 62 94Q38 142 -20 148Q-82 156 -120 124Z"/>
    <!-- Tight grounded contact shadow directly beneath the chassis -->
    <path fill="#030812" opacity=".92"
      d="M44 134L176 42L432 58L478 134L352 224L84 206Z"/>
    <!-- Widebody chassis (angled top-down 3/4: front-right nose diving into apex, rear-left swung out) -->
    <path fill="${p.car}" stroke="#071222" stroke-width="5.5"
      d="M48 118L152 38L268 24L426 54L464 106L432 162L318 206L128 194L52 158Z"/>
    <!-- Shaded lower left flank & wide rear overfender -->
    <path fill="${p.carShade}" d="M52 158L128 194L318 206L432 162L426 138L308 176L124 166L58 134Z"/>
    <!-- Aggressive hood vents & front splitter -->
    <path fill="#0a1626" d="M312 66L374 76L364 96L302 86ZM336 102L398 112L388 130L326 120Z"/>
    <path fill="#060f1d" d="M426 54L474 96L448 158L432 162L454 104Z"/>
    <!-- Elevated 3/4 roof & wrap-around glass (windshield + side windows + rear glass) -->
    <path fill="#081628" d="M138 78L232 46L334 62L308 140L188 148L124 114Z"/>
    <!-- Painted roof panel centered inside glass -->
    <path fill="${p.car}" stroke="#081628" stroke-width="3" d="M174 72L244 56L294 68L268 124L194 128Z"/>
    <!-- Roof specular highlight & windshield glare -->
    <path fill="#ffffff" opacity=".68" d="M274 66L324 72L306 128L282 124Z"/>
    <path fill="#52b2cf" opacity=".7" d="M150 96L176 78L192 124L142 114Z"/>
    <!-- Rally roof scoop -->
    <path fill="#0a182b" d="M242 74L270 78L264 92L236 88Z"/>
    <!-- Tall rally box wing spanning the rear deck -->
    <path fill="#071222" stroke="${p.accent}" stroke-width="2.5" d="M40 82L134 26L154 40L64 102Z"/>
    <path fill="${p.car}" d="M48 84L134 32L144 40L60 94Z"/>
    <!-- Glowing full-width rear LED tailbar + twin exhaust pops -->
    <path stroke="#ff1d44" stroke-width="7" d="M62 128L126 164"/>
    <path stroke="#fff2b8" stroke-width="3" d="M70 133L118 160"/>
    <circle cx="88" cy="170" r="7" fill="${p.accent}"/>
    <!-- Visible counter-steered front wheel & rear wheel tucked in wide arches -->
    <ellipse cx="364" cy="186" rx="34" ry="18" transform="rotate(-18 364 186)" fill="#050c18" stroke="#9ecae0" stroke-width="3.5"/>
    <ellipse cx="174" cy="188" rx="32" ry="17" transform="rotate(8 174 188)" fill="#050c18" stroke="#9ecae0" stroke-width="3.5"/>
    <!-- Front plate / race number on roof -->
    <text x="208" y="106" font-family="Barlow Condensed, sans-serif" font-size="30" font-weight="800" fill="#081628" transform="rotate(10 208 106)">C4</text>
  </g>`;
}

export function arashiPrint(look: Look) {
  const p = arashiPalettes[look];
  const spillways = [0, 1, 2, 3].map((i) => {
    const x = 660 + i * 112;
    const y = 178 + i * 16;
    return `<g transform="translate(${x} ${y})">
      <path fill="${p.damShade}" d="M0 0L74 10L88 275H10Z"/>
      <path fill="${p.water}" opacity=".88" d="M10 34L66 42Q60 165 104 268L16 270Z"/>
      <path fill="${p.foam}" opacity=".76" d="M22 36L50 40L72 260L30 258Z"/>
      <path stroke="${p.accent}" stroke-width="5" d="M-8 -4L82 7"/>
    </g>`;
  }).join('');

  // Hairpin chevron boards hugging the upper-right outer barrier
  const chevrons = [
    [1315, 456, 0.72], [1405, 476, 0.82], [1498, 508, 0.92],
  ].map(([x, y, s]) => `<g transform="translate(${x} ${y}) scale(${s})">
    <path fill="#091524" d="M-24-22H24V22H-24Z"/>
    <path fill="${p.accent}" d="M-19-17H19V17H-19Z"/>
    <path fill="#091524" d="M10-11L-6 0L10 11H0L-16 0L0-11Z"/>
    <path stroke="#091524" stroke-width="5" d="M0 22V44"/>
  </g>`).join('');

  return `<svg class="race-print" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="a-bg" x1="0" y1="0" x2=".25" y2="1">
        <stop stop-color="${p.skyTop}"/><stop offset=".42" stop-color="${p.skyMid}"/><stop offset=".68" stop-color="${p.skyLow}"/>
      </linearGradient>
      <pattern id="a-grain" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
        <line x1="0" y1="0" x2="0" y2="6" stroke="#050b16" stroke-width="1.3" opacity=".24"/>
      </pattern>
    </defs>
    <path fill="url(#a-bg)" d="M0 0H1600V900H0Z"/>
    <!-- Technical hydro-dam contour callout -->
    <g fill="none" stroke="${p.stripe}" stroke-width="1.5" opacity=".36">
      <path d="M560 92Q960 66 1540 124M610 126Q1000 100 1540 158"/>
      <g font-family="Barlow Condensed, sans-serif" font-weight="700" font-size="16" fill="${p.stripe}" stroke="none" letter-spacing="2">
        <text x="590" y="86">ARASHI HYDRO DAM  //  CREST +24.0M</text>
        <text x="645" y="120">S6 GORGE HAIRPIN  /  TWIN SPLIT TUNNELS</text>
      </g>
    </g>
    <!-- Steep basalt canyon ridges -->
    <path fill="${p.rockA}" d="M360 490L620 122L810 232L995 142L1185 218L1375 94L1600 202V580H360Z"/>
    <!-- 68m Relay Mast on the upper-right peak -->
    <g transform="translate(1375 94)" stroke="${p.rockB}" fill="none">
      <path stroke-width="6" d="M-24 138L0 -82L24 138M-16 66H16M-11 16H11M-6 -30H6"/>
      <path stroke="${p.accent}" stroke-width="2.5" d="M0 -82V-104"/>
      <circle cx="0" cy="-106" r="5" fill="#ff3c54" stroke="none"/>
    </g>
    <!-- Curved Concrete Arch Dam spanning the gorge -->
    <path fill="${p.dam}" d="M580 162Q940 218 1260 226L1215 510Q900 492 610 462Z"/>
    <path fill="none" stroke="${p.accent}" stroke-width="7" d="M580 162Q940 218 1260 226"/>
    <!-- Crest Intake Towers -->
    <path fill="${p.damShade}" d="M770 186V128H832V194ZM1015 208V150H1075V214Z"/>
    <path stroke="${p.accent}" stroke-width="5" stroke-dasharray="8 4" d="M776 142H826M1021 164H1069"/>
    ${spillways}
    <!-- Twin Split Tunnel Portals cut into the right cliff wall -->
    <g transform="translate(1205 288)">
      <path fill="${p.rockB}" d="M-40 -32H420V215H-40Z"/>
      <path fill="#070c1a" stroke="#ff9640" stroke-width="7" d="M18 158V62A52 52 0 0 1 122 62V158Z"/>
      <path fill="none" stroke="#ff9640" stroke-width="3.5" opacity=".55" d="M32 158V74A38 38 0 0 1 108 74V158"/>
      <path fill="none" stroke="#ffd478" stroke-width="2.5" opacity=".45" d="M46 158V86A24 24 0 0 1 94 86V158"/>
      <path fill="#0a1226" stroke="${p.stripe}" stroke-width="6" d="M164 158V54H310V158Z"/>
      <path stroke="${p.dam}" stroke-width="8" d="M214 54V158M262 54V158"/>
    </g>
    <!-- Elevated 3/4 sweeping Canyon Hairpin roadway -->
    <path fill="#070c1a" d="M0 618Q420 432 980 416Q1340 406 1620 492V900H0Z"/>
    <path fill="${p.road}" d="M0 662Q440 470 985 454Q1320 444 1620 530V900H0Z"/>
    <path fill="${p.roadHi}" d="M310 900Q760 665 1190 648Q1420 638 1620 688V900Z"/>
    <!-- Outer hairpin apex curb & inner canyon shoulder -->
    <path fill="none" stroke="#f0f7ff" stroke-width="12" d="M0 658Q440 466 985 450Q1320 440 1620 526"/>
    <path fill="none" stroke="${p.curb}" stroke-width="12" stroke-dasharray="42 30" d="M0 658Q440 466 985 450Q1320 440 1620 526"/>
    <path fill="none" stroke="${p.accent}" stroke-width="6" opacity=".82" d="M335 900Q770 688 1195 674Q1425 666 1620 714"/>
    <path fill="none" stroke="#e9f6ff" stroke-width="5" opacity=".56" stroke-dasharray="60 44" d="M90 792Q560 562 1040 548Q1340 540 1620 610"/>
    <!-- Twin curved rubber drift skidmarks leading straight into the car's rear tires -->
    <path fill="none" stroke="#04070f" stroke-width="16" opacity=".78" d="M510 618Q715 538 895 574"/>
    <path fill="none" stroke="#04070f" stroke-width="16" opacity=".78" d="M545 654Q745 576 922 612"/>
    ${chevrons}
    <!-- Hero widebody rally car planted mid-drift on the sweeping hairpin -->
    <g transform="translate(808 424) scale(1.06)">${driftingRallyCar(p)}</g>
    <path fill="url(#a-grain)" d="M0 0H1600V900H0Z"/>
  </svg>`;
}

// ===========================================================================
// COURSE 5 — YOTSUBA METRO CIRCUIT
// Low-angle front-3/4 boxy JDM hot-hatch charging out of the sunken rail trench
// ===========================================================================
const yotsubaPalettes = {
  goldenHour: {
    skyTop: '#472245', skyMid: '#d95e48', skyLow: '#ffda88',
    cityA: '#3b2947', cityB: '#1b1f38', tower: '#261e30', clock: '#fff2c8',
    arch: '#ffca45', rail: '#2ee2d8', wall: '#161b2e', wallHi: '#29324f',
    road: '#101526', roadHi: '#1f2942', car: '#fff1d4', carShade: '#a68c6e',
    fog: '#ffca36', beam: '#ffe89e',
  },
  night: {
    skyTop: '#060f24', skyMid: '#122f54', skyLow: '#23597a',
    cityA: '#142b4a', cityB: '#0b182e', tower: '#0f1e38', clock: '#e6fffb',
    arch: '#ffca45', rail: '#2ee2d8', wall: '#0c1528', wallHi: '#192b4a',
    road: '#081020', roadHi: '#14233d', car: '#ff4f42', carShade: '#7d191b',
    fog: '#ffca36', beam: '#9ef9ff',
  },
  dusk: {
    skyTop: '#211242', skyMid: '#b5426e', skyLow: '#ffa478',
    cityA: '#2c2047', cityB: '#151934', tower: '#1e1a36', clock: '#fff0c4',
    arch: '#ffd058', rail: '#4cf0e6', wall: '#131730', wallHi: '#242d52',
    road: '#0d1428', roadHi: '#1c2847', car: '#3eeed9', carShade: '#167578',
    fog: '#ffcf40', beam: '#ffe69e',
  },
  daylight: {
    skyTop: '#0d70b8', skyMid: '#56c7e6', skyLow: '#e8fcff',
    cityA: '#3a6282', cityB: '#1c3650', tower: '#243a50', clock: '#fffff0',
    arch: '#f5b82e', rail: '#1cc8c0', wall: '#1f334a', wallHi: '#345170',
    road: '#132234', roadHi: '#243c57', car: '#ffc62e', carShade: '#9e6b12',
    fog: '#fff4a8', beam: '#ffffff',
  },
} as const;

type YotsubaPal = (typeof yotsubaPalettes)[Look];

/** Aggressive boxy JDM widebody hot-hatch (Kanjo R) in low front-3/4 charge toward viewer. */
function oncomingHotHatch(p: YotsubaPal) {
  return `<g stroke-linejoin="round">
    <!-- Low amber/white headlight cones skimming the dark trench asphalt -->
    <path fill="${p.beam}" opacity=".24" d="M126 218L-260 390L-110 445L210 238Z"/>
    <path fill="${p.beam}" opacity=".28" d="M318 228L-60 452L115 486L398 242Z"/>
    <!-- Tight grounded contact shadow under all tires -->
    <ellipse cx="322" cy="276" rx="305" ry="30" fill="#030812" opacity=".92"/>
    <!-- Boxy widebody hot-hatch silhouette (front-left nose angled toward lower-left) -->
    <path fill="${p.car}" stroke="#071222" stroke-width="5.5"
      d="M66 226L74 164L168 126L236 46H438L522 108L572 138L566 214L396 274L164 272L72 252Z"/>
    <!-- Boxy shaded right side-flank & wide JDM fender flares -->
    <path fill="${p.carShade}" d="M388 158L568 138L566 214L396 274L378 214Z"/>
    <path fill="${p.car}" d="M398 182L558 164L554 196L404 246Z"/>
    <!-- Crisp upright greenhouse & side windows (iconic boxy hatch silhouette) -->
    <path fill="#071526" d="M188 124L248 56H396L376 132Z"/>
    <path fill="#3892b5" opacity=".78" d="M212 118L260 64H306L268 120Z"/>
    <path fill="#071526" d="M402 134L426 60L496 106L478 134Z"/>
    <path fill="#277394" opacity=".72" d="M418 124L436 74L478 104L464 124Z"/>
    <!-- Roof spoiler lip & hood intake vent -->
    <path fill="#081424" stroke="${p.arch}" stroke-width="2.5" d="M406 42L464 38L474 52L414 54Z"/>
    <path fill="#091628" d="M156 146L242 138L232 158L146 164Z"/>
    <!-- Deep front bumper, intercooler grille & carbon lip splitter -->
    <path fill="#060f1d" d="M74 226L368 232L382 268L164 272L72 252Z"/>
    <path fill="#102438" d="M126 234L296 238L290 262L122 258Z"/>
    <path stroke="#3c607a" stroke-width="2.5" d="M132 246H290M132 254H288"/>
    <path fill="#040a14" stroke="${p.rail}" stroke-width="2.5" d="M62 248L166 274L392 276L386 264L168 264L68 240Z"/>
    <!-- Front plate -->
    <path fill="#f5efdc" d="M188 238L244 240V260L188 258Z"/>
    <text x="193" y="255" font-family="Barlow Condensed, sans-serif" font-size="18" font-weight="800" fill="#102438">C5-11</text>
    <!-- Rectangular JDM headlights + glowing yellow fog lamps -->
    <path fill="#081526" d="M84 176L164 184L158 210L80 202Z"/>
    <path fill="#eaffff" d="M90 182L158 189L154 202L86 196Z"/>
    <path fill="${p.fog}" d="M92 206L138 210L135 224L90 220Z"/>
    <path fill="#081526" d="M276 192L370 188L364 216L272 220Z"/>
    <path fill="#eaffff" d="M282 198L364 195L360 208L278 212Z"/>
    <path fill="${p.fog}" d="M306 218L354 216L350 230L302 232Z"/>
    <!-- Turned front wheel & rear wheel seated firmly on trench asphalt -->
    <g transform="translate(432 242) rotate(7)">
      <ellipse rx="42" ry="62" fill="#040b16"/>
      <ellipse rx="28" ry="46" fill="#102538" stroke="#9ecae0" stroke-width="4.5"/>
      <path stroke="#ff6030" stroke-width="5" d="M-22 15A24 38 0 0 1 -22 -15"/>
      <path stroke="#6c96b2" stroke-width="5.5" d="M0-42V42M-20-22L20 22M-20 22L20-22"/>
    </g>
    <g transform="translate(534 202) scale(.76)">
      <ellipse rx="36" ry="54" fill="#040b16"/>
      <ellipse rx="23" ry="40" fill="#102538" stroke="#9ecae0" stroke-width="4.5"/>
      <path stroke="#6c96b2" stroke-width="5.5" d="M0-36V36M-16-18L16 18M-16 18L16-18"/>
    </g>
  </g>`;
}

export function yotsubaPrint(look: Look) {
  const p = yotsubaPalettes[look];
  const skyline = repeat(24, (i) => {
    const x = 480 + i * 48;
    const h = 76 + ((i * 89) % 156);
    return `<g transform="translate(${x} ${470 - h})">
      <path fill="${i % 2 === 0 ? p.cityB : p.cityA}" d="M0 0H42V${h}H0Z"/>
      <path stroke="${p.arch}" stroke-width="2.5" stroke-dasharray="4 5" opacity=".72" d="M6 12h30m-30 12h20m-20 12h30"/>
    </g>`;
  });

  // Commuter express train streaking forward along the parallel sunken rail track (left-center)
  const train = `<g transform="translate(670 426)">
    <path fill="#e2eff4" stroke="#0b1628" stroke-width="4.5" d="M8 58L66 10H330L215 118H8Z"/>
    <path fill="#0a1628" d="M24 44L68 18H132L102 48Z"/>
    <path fill="${p.rail}" d="M8 62L286 38V50L8 78Z"/>
    <path fill="${p.arch}" d="M8 78L274 54V64L8 92Z"/>
    <path fill="#0b1a2e" d="M148 28L190 24L174 44L134 46ZM204 22L246 18L230 38L190 40Z"/>
    <circle cx="34" cy="100" r="7" fill="#fff6c4"/>
    <circle cx="88" cy="96" r="7" fill="#fff6c4"/>
    <path fill="${p.beam}" opacity=".24" d="M34 108L-105 178L-38 188L88 104Z"/>
  </g>`;

  return `<svg class="race-print" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="y-bg" x1="0" y1="0" x2=".2" y2="1">
        <stop stop-color="${p.skyTop}"/><stop offset=".44" stop-color="${p.skyMid}"/><stop offset=".7" stop-color="${p.skyLow}"/>
      </linearGradient>
      <pattern id="y-grain" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(30)">
        <circle cx="2" cy="2" r="1.1" fill="#070e1c" opacity=".28"/>
      </pattern>
    </defs>
    <path fill="url(#y-bg)" d="M0 0H1600V900H0Z"/>
    <!-- Warm diagonal urban sun shaft -->
    <path fill="${p.beam}" opacity="${look === 'night' ? '.12' : '.2'}" d="M880 0H1260L960 540H560Z"/>
    <!-- Transit elevation callout -->
    <g fill="none" stroke="${p.rail}" stroke-width="1.5" opacity=".38">
      <path d="M560 98H1490M620 132H1490"/>
      <g font-family="Barlow Condensed, sans-serif" font-weight="700" font-size="16" fill="${p.rail}" stroke="none" letter-spacing="2">
        <text x="580" y="90">SUNKEN RAIL TRENCH -6.0M  //  ARCADE DECK +8.0M</text>
        <text x="640" y="124">YOTSUBA CENTRAL  /  3D STACKED SPLIT</text>
      </g>
    </g>
    ${skyline}
    <!-- 62m Yotsuba Clock Tower standing tall above the concourse -->
    <g transform="translate(1245 142)">
      <path fill="${p.tower}" d="M-38 355L-28 42H28L38 355Z"/>
      <path fill="#141826" d="M-24 42L0 -48L24 42Z"/>
      <circle cx="0" cy="86" r="26" fill="${p.clock}" stroke="${p.arch}" stroke-width="6"/>
      <path stroke="#141826" stroke-width="4.5" stroke-linecap="round" d="M0 86L11 71M0 86L-15 92"/>
      <path stroke="${p.arch}" stroke-width="4" d="M-30 140H30M-32 220H32"/>
    </g>
    <!-- Vaulted Glass Concourse steel ribs arching high overhead -->
    <g fill="none">
      <path fill="${p.cityB}" opacity=".72" d="M490 474V346Q845 190 1200 346V474Z"/>
      <path stroke="${p.arch}" stroke-width="10" d="M490 346Q845 190 1200 346"/>
      <path stroke="${p.rail}" stroke-width="5" d="M560 392Q845 262 1130 392"/>
      <path stroke="${p.arch}" stroke-width="3" opacity=".62" d="M675 282V474M845 248V474M1015 282V474"/>
    </g>
    <!-- Upper Golden Skybridge / Arcade Deck spanning above the sunken trench -->
    <path fill="${p.wall}" d="M420 388L1620 318V364L420 426Z"/>
    <path fill="none" stroke="${p.arch}" stroke-width="6" d="M420 388L1620 318"/>
    <path fill="none" stroke="${p.rail}" stroke-width="4" d="M420 426L1620 364"/>
    <!-- Sunken concrete trench retaining walls & converging rail corridor -->
    <path fill="${p.wall}" d="M0 546L870 434L1620 478V900H0Z"/>
    <!-- Left parallel rail trench bed + overhead catenary wires -->
    <path fill="#090e1c" d="M0 730L870 448L985 456L260 900H0Z"/>
    <path stroke="${p.rail}" stroke-width="3" opacity=".55" d="M0 778L888 452M95 858L924 454"/>
    ${train}
    <!-- Concrete divider wall separating the rail tracks from the race deck -->
    <path fill="${p.wallHi}" d="M260 900L960 456L1008 460L420 900Z"/>
    <path stroke="${p.arch}" stroke-width="5" fill="none" d="M260 900L960 456"/>
    <!-- Right sunken race asphalt plunging toward the viewer -->
    <path fill="${p.road}" d="M420 900L1008 460L1620 492V900Z"/>
    <path fill="${p.roadHi}" d="M740 900L1055 466L1620 538V900Z"/>
    <path stroke="#fff5d4" stroke-width="7" stroke-dasharray="64 26" fill="none" d="M760 900L1045 466"/>
    <path stroke="${p.rail}" stroke-width="6" fill="none" d="M460 900L1014 462"/>
    <!-- Hero boxy JDM widebody hot-hatch charging aggressively out of the trench -->
    <g transform="translate(836 392) scale(.98) rotate(-3)">${oncomingHotHatch(p)}</g>
    <path fill="url(#y-grain)" d="M0 0H1600V900H0Z"/>
  </svg>`;
}
