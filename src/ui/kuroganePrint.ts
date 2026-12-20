// Original diagonal screen-printed motorsport posters for Kurogane Ridge (C2).
// Distinct from Shinkai Bay's flat-horizon rear chase: built around volcanic topographic
// elevation contours, a multi-tier mountain switchback, and a front-three-quarter oncoming GT.

const palettes = {
  night: {
    bgTop: '#050f22', bgBot: '#092d4a', contour: '#3cf2df',
    ridgeA: '#081e36', ridgeB: '#0c304f', sea: '#072238',
    road: '#0b192c', roadHi: '#152d49', curb: '#ff4b3a',
    car: '#ff5233', carDark: '#8c1d18', accent: '#3cf2df',
    beam: '#9ef9ff', rival: '#5eeeff', stripe: '#3cf2df',
  },
  goldenHour: {
    bgTop: '#4c1638', bgBot: '#e86832', contour: '#ffd984',
    ridgeA: '#2a1029', ridgeB: '#4a1b34', sea: '#3a1a36',
    road: '#141526', roadHi: '#24233b', curb: '#ff9a38',
    car: '#f6efe0', carDark: '#b8a993', accent: '#ffbe44',
    beam: '#fff0b8', rival: '#ff4838', stripe: '#ffb844',
  },
  dusk: {
    bgTop: '#160d38', bgBot: '#c93e74', contour: '#ff96c2',
    ridgeA: '#130e30', ridgeB: '#26174a', sea: '#19133d',
    road: '#0c1528', roadHi: '#1a2744', curb: '#ff5c7a',
    car: '#3eeed9', carDark: '#167a7e', accent: '#ff82b8',
    beam: '#ffe79e', rival: '#ff9438', stripe: '#ff86b2',
  },
  daylight: {
    bgTop: '#055da8', bgBot: '#6cdcf0', contour: '#e6fcff',
    ridgeA: '#0d3f66', ridgeB: '#165a85', sea: '#084f7d',
    road: '#132438', roadHi: '#1f3954', curb: '#ff4742',
    car: '#ffc428', carDark: '#b57b10', accent: '#fff6d4',
    beam: '#ffffff', rival: '#ff3855', stripe: '#8ef2ff',
  },
} as const;

type Look = keyof typeof palettes;
type Pal = (typeof palettes)[Look];

/** Sweeping volcanic topographic elevation rings + subtle altitude ticks in upper field. */
function topoContours(p: Pal) {
  const rings = [
    'M1620 42Q1320 68 1180 186T760 278',
    'M1620 92Q1340 116 1210 226T815 322',
    'M1620 144Q1365 166 1246 266T872 364',
    'M1620 198Q1395 218 1285 306T930 406',
    'M1620 256Q1425 272 1328 348T1005 442',
    'M560 -15Q730 90 915 74T1295 18',
    'M490 -15Q700 132 908 114T1345 48',
  ].map((d, i) => `<path d="${d}" opacity="${(0.24 - i * 0.02).toFixed(2)}"/>`).join('');

  return `<g fill="none" stroke="${p.contour}" stroke-width="1.8">
    ${rings}
    <g font-family="Barlow Condensed, sans-serif" font-weight="700" font-size="16" fill="${p.contour}" stroke="none" opacity=".36" letter-spacing="2">
      <text x="855" y="96">EL +16.0M</text>
      <text x="905" y="138">CALDERA RIM</text>
    </g>
  </g>`;
}

/** Dramatic diagonal graphic backdrop tailored per time-of-day look (no centered circle sun). */
function lookBackdrop(look: Look, p: Pal) {
  if (look === 'night') {
    // Observatory Spire rising cleanly left of the minimap + twin sweeping volumetric searchlight fans + distant span cables
    return `<g>
      <path fill="${p.ridgeA}" d="M480 470L680 310L825 366L1010 218L1165 308L1350 245L1600 326V520H480Z"/>
      <path fill="${p.ridgeB}" d="M620 490L870 335L1060 398L1270 315L1600 388V540H620Z"/>
      <path fill="${p.accent}" opacity=".22" d="M1176 196L615 48L588 128L1176 208Z"/>
      <path fill="${p.accent}" opacity=".18" d="M1214 196L1610 112V196L1214 208Z"/>
      <path fill="#051324" d="M1164 448L1182 216H1208L1226 448Z"/>
      <path fill="#081f38" d="M1156 184Q1195 168 1234 184L1242 204Q1195 220 1148 204Z"/>
      <path fill="#051324" d="M1180 162H1210V182H1180ZM1191 124H1199V164H1191Z"/>
      <path stroke="${p.accent}" stroke-width="4" d="M1154 196Q1195 210 1236 196M1195 216V370"/>
      <path stroke="#ff48b0" stroke-width="3" d="M1162 184Q1195 174 1228 184"/>
      <circle cx="1195" cy="122" r="5" fill="#eaffff"/>
      <g stroke="#081c30" fill="none" opacity=".88">
        <path stroke-width="11" d="M770 435L812 196H838L880 435"/>
        <path stroke-width="3" d="M812 212L665 408M812 238L710 416M838 212L990 422M838 238L945 426"/>
        <path stroke="${p.accent}" stroke-width="3.5" d="M808 202V342M842 202V342"/>
      </g>
    </g>`;
  }

  if (look === 'goldenHour') {
    // Japanese woodblock-inspired layered volcanic peaks, sweeping graphic coastal waves & bold diagonal cable harp
    return `<g>
      <path fill="${p.accent}" opacity=".18" d="M780 0H1600V310L780 120Z"/>
      <path fill="${p.ridgeA}" d="M520 465L745 275L920 342L1125 182L1300 284L1475 224L1600 278V520H520Z"/>
      <path fill="none" stroke="${p.contour}" stroke-width="3" opacity=".55" d="M745 275L920 342L1125 182L1300 284"/>
      <path fill="${p.ridgeB}" d="M680 488L950 318L1140 385L1355 292L1600 356V540H680Z"/>
      <g stroke="#1b0d1f" fill="none">
        <path stroke-width="18" d="M1190 470L1255 88H1296L1362 470M1228 216H1324M1214 316H1338"/>
        <path stroke-width="4" d="M1255 112L780 398M1255 142L855 408M1255 174L935 418M1255 208L1020 428M1296 112L1610 340M1296 146L1580 382M1296 184L1515 412"/>
        <path stroke="${p.accent}" stroke-width="4" d="M1248 96V290M1302 96V290"/>
      </g>
      <path fill="${p.sea}" d="M1080 448Q1260 416 1420 446T1600 442V580H1080Z"/>
      <path fill="none" stroke="${p.contour}" stroke-width="3.5" opacity=".52" d="M1115 462Q1250 432 1395 462T1600 458M1165 488Q1290 462 1435 490T1600 486"/>
    </g>`;
  }

  if (look === 'dusk') {
    // Cascading terraced Japanese touge village stepping down the volcanic slope + glowing lantern diagonals + neon kanji blades
    const houses: [number, number, number, number][] = [
      [1365, 250, 92, 66], [1262, 286, 98, 72], [1156, 316, 102, 76],
      [1048, 344, 96, 74], [944, 372, 92, 68], [842, 396, 86, 62],
      [1465, 294, 108, 84], [1346, 340, 106, 86], [1228, 376, 104, 82],
    ];
    const village = houses.map(([x, y, w, h], i) => `
      <g>
        <path fill="${i % 2 === 0 ? '#121933' : '#182140'}" d="M${x} ${y}H${x + w}V${y + h}H${x}Z"/>
        <path fill="#090d20" d="M${x - 10} ${y + 3}L${x + w * 0.5} ${y - 24}L${x + w + 10} ${y + 3}Z"/>
        <rect x="${x + 12}" y="${y + 14}" width="18" height="14" fill="${i % 3 === 0 ? '#6ef4ff' : '#ffd26e'}"/>
        <rect x="${x + 38}" y="${y + 14}" width="18" height="14" fill="#ff9f58" opacity=".88"/>
        ${w > 94 ? `<rect x="${x + 64}" y="${y + 14}" width="18" height="14" fill="#ffd26e" opacity=".78"/>` : ''}
      </g>`).join('');
    const lanterns = Array.from({ length: 7 }, (_, i) => {
      const lx = 875 + i * 88;
      const ly = 342 - i * 24 + Math.sin(i * 1.1) * 8;
      return `<ellipse cx="${lx}" cy="${ly}" rx="7" ry="10" fill="#ff7340" stroke="#ffe79e" stroke-width="2"/>`;
    }).join('');
    return `<g>
      <path fill="${p.ridgeA}" d="M520 470L790 285L995 322L1230 165L1450 236L1600 188V520H520Z"/>
      ${village}
      <path fill="none" stroke="#080c1f" stroke-width="3" d="M845 344Q1155 292 1465 186"/>
      ${lanterns}
      <g transform="translate(1154 152)">
        <rect width="46" height="134" rx="4" fill="#0c152e" stroke="#4bf2e0" stroke-width="3"/>
        <text x="23" y="42" text-anchor="middle" font-family="Barlow Condensed, sans-serif" font-weight="800" font-size="30" fill="#4bf2e0">黒</text>
        <text x="23" y="80" text-anchor="middle" font-family="Barlow Condensed, sans-serif" font-weight="800" font-size="30" fill="#ffd966">鉄</text>
        <text x="23" y="118" text-anchor="middle" font-family="Barlow Condensed, sans-serif" font-weight="800" font-size="30" fill="#ff82b8">峠</text>
      </g>
    </g>`;
  }

  // daylight: bold Pacific alpine cliff + sweeping concrete double-deck viaduct arches + crisp cantilevered C2 route sign
  const piers = [710, 815, 920, 1030, 1145, 1265, 1390].map((x, i) =>
    `<path fill="#0a2d47" d="M${x} ${338 - i * 16}H${x + 26}V475H${x}Z"/>`).join('');
  return `<g>
    <path fill="${p.ridgeA}" d="M520 465L760 280L940 330L1170 155L1375 250L1600 175V520H520Z"/>
    <path fill="${p.ridgeB}" d="M680 485L945 318L1165 362L1410 258L1600 310V540H680Z"/>
    ${piers}
    <path fill="#103d5e" d="M650 344L1600 202V238L650 374Z"/>
    <path stroke="#e8fcff" stroke-width="4" opacity=".65" d="M650 344L1600 202"/>
    <g transform="translate(868 78)">
      <path fill="#09293f" d="M292 126H314V250H292Z"/>
      <rect width="346" height="126" fill="#015f4e" stroke="#edfff7" stroke-width="4"/>
      <path stroke="#edfff7" stroke-width="2" opacity=".42" d="M236 16V110"/>
      <g font-family="Barlow Condensed, sans-serif" font-weight="700" fill="#ffffff">
        <text x="20" y="56" font-size="36">黒鉄峠 ↘</text>
        <text x="22" y="98" font-size="26" letter-spacing="1">RIDGE SWITCHBACK</text>
        <circle cx="291" cy="63" r="30" fill="#062230" stroke="#ffffff" stroke-width="3"/>
        <text x="272" y="75" font-size="34" font-style="italic">C2</text>
      </g>
    </g>
  </g>`;
}

/** Multi-tier elevated switchback road plunging diagonally from upper-right to lower-left. */
function switchbackDeck(p: Pal) {
  const chevrons = [
    [1365, 368, 0.72], [1448, 392, 0.82], [1534, 424, 0.94],
  ].map(([x, y, s]) => `<g transform="translate(${x} ${y}) scale(${s})">
    <path fill="#091524" d="M-24-22H24V22H-24Z"/>
    <path fill="#ff942e" d="M-19-17H19V17H-19Z"/>
    <path fill="#091524" d="M12-11L-4 0L12 11H2L-14 0L2-11Z"/>
    <path stroke="#091524" stroke-width="5" d="M0 22V44"/>
  </g>`).join('');

  return `<g>
    <!-- Upper switchback viaduct tier showing Kurogane elevation -->
    <path fill="#091a2e" d="M560 398Q980 344 1390 388L1600 426V470L1380 434Q960 392 560 442Z"/>
    <path fill="none" stroke="${p.stripe}" stroke-width="4" opacity=".75" d="M560 398Q980 344 1390 388L1600 426"/>
    <!-- Lower foreground plunging touge hairpin -->
    <path fill="#06101e" d="M0 578Q580 452 1140 420Q1380 406 1600 442V900H0Z"/>
    <path fill="${p.road}" d="M0 622Q620 478 1210 446Q1430 435 1600 468V900H0Z"/>
    <path fill="${p.roadHi}" d="M210 900Q760 660 1350 538Q1495 508 1600 502V900Z"/>
    <!-- Outer sweeping touge red/white apex curb & guardrail -->
    <path fill="none" stroke="#eef7ff" stroke-width="11" d="M0 618Q620 474 1210 442Q1430 431 1600 464"/>
    <path fill="none" stroke="${p.curb}" stroke-width="11" stroke-dasharray="38 28" d="M0 618Q620 474 1210 442Q1430 431 1600 464"/>
    <!-- Sweeping curved centreline dashes & inner neon apex line -->
    <path fill="none" stroke="#e9f6ff" stroke-width="5" opacity=".74" stroke-dasharray="56 44" d="M0 726Q650 554 1275 496Q1465 478 1600 492"/>
    <path fill="none" stroke="${p.accent}" stroke-width="6" opacity=".68" d="M245 900Q780 680 1365 568Q1495 542 1600 546"/>
    ${chevrons}
  </g>`;
}

/** Small chasing rival carving across the elevated upper switchback tier (shows 3D verticality). */
const upperRival = `<g stroke-linejoin="round">
  <ellipse cx="105" cy="68" rx="96" ry="12" fill="#030b15" opacity=".82"/>
  <path fill="currentColor" stroke="#081525" stroke-width="3.5" d="M12 52L26 30L72 20L110 8H166L196 28L212 38L210 58L178 68H24Z"/>
  <path fill="#071729" d="M78 24L112 12H158L182 28H80Z"/>
  <path fill="#fff8d6" d="M16 40L48 36L45 45L14 47ZM84 39L114 38L111 46L82 47Z"/>
  <path fill="#fff8d6" opacity=".24" d="M14 45L-115 86L-58 98L45 45ZM82 46L-24 102L36 112L111 46Z"/>
  <circle cx="136" cy="61" r="13" fill="#050e1c" stroke="#9ecae0" stroke-width="2.5"/>
  <circle cx="188" cy="56" r="11" fill="#050e1c" stroke="#9ecae0" stroke-width="2.5"/>
</g>`;

/**
 * Hero widebody supercar in aggressive FRONT-THREE-QUARTER oncoming attack,
 * plunging down the banked touge hairpin toward the lower-left viewer.
 */
function oncomingHeroCar(p: Pal) {
  return `<g stroke-linejoin="round">
    <!-- Sweeping headlight light cones flooding the dark hairpin asphalt -->
    <path fill="${p.beam}" opacity=".22" d="M112 204L-385 372L-240 448L206 232Z"/>
    <path fill="${p.beam}" opacity=".26" d="M276 234L-185 458L18 518L364 252Z"/>
    <!-- Tyre smoke & speed streaks whipping off the rear outer fender -->
    <path fill="#ffffff" opacity=".28" d="M525 186Q655 152 785 178Q735 224 620 228Q550 230 525 186Z"/>
    <path fill="none" stroke="${p.accent}" stroke-width="5" opacity=".75" d="M565 132Q725 110 860 124"/>
    <path fill="none" stroke="${p.curb}" stroke-width="4" opacity=".72" d="M598 162Q745 144 885 164"/>

    <!-- Ground shadow -->
    <ellipse cx="328" cy="274" rx="340" ry="38" fill="#030a14" opacity=".9"/>

    <!-- High-mount GT wing rising behind the fastback cabin -->
    <path fill="#071324" stroke="${p.accent}" stroke-width="2.5" d="M402 42L688 54L672 78L422 64Z"/>
    <path fill="#040c18" d="M484 62L472 108H490L502 64ZM616 70L602 114H618L632 72Z"/>

    <!-- Main sculpted widebody chassis (front-left nose angled toward lower-left) -->
    <path fill="currentColor" stroke="#071324" stroke-width="6"
      d="M52 214L72 162L178 122L314 54Q418 42 528 66L632 116L664 152L654 206L424 278L192 276L62 246Z"/>

    <!-- Deep sculpted hood aero crease & shaded side-flank body -->
    <path fill="${p.carDark}" opacity=".42" d="M188 128L318 68L416 144L276 206Z"/>
    <path fill="#0b1f33" d="M398 166L656 144L652 204L424 274L394 216Z"/>
    <path fill="currentColor" d="M412 184L644 164L638 194L424 248Z"/>
    <!-- Highlight body shoulder slash -->
    <path fill="#ffffff" opacity=".76" d="M84 164L348 134L626 122L356 154Z"/>

    <!-- Raked panoramic windshield & side cockpit glass -->
    <path fill="#071628" d="M214 128L326 62Q410 54 476 66L406 138Z"/>
    <path fill="#2d88ad" opacity=".82" d="M242 120L334 68H378L298 122Z"/>
    <path fill="#071628" d="M430 138L494 70L578 96L540 136Z"/>
    <path fill="#236f91" opacity=".72" d="M452 126L500 78L546 92L494 124Z"/>
    <!-- Subtle roll-cage bar glint inside cabin -->
    <path stroke="${p.accent}" stroke-width="3" opacity=".55" d="M362 64L388 128M340 82H438"/>

    <!-- Aggressive front grille, intercooler intake & carbon splitter + canards -->
    <path fill="#050e1c" d="M62 214L278 232L376 226L392 268L192 276L62 246Z"/>
    <path fill="#0f2338" d="M108 228L252 238L244 264L104 252Z"/>
    <path stroke="#355873" stroke-width="2.5" d="M114 238L246 248M112 248L242 258"/>
    <path fill="#040b16" stroke="${p.accent}" stroke-width="2" d="M48 242L190 278L428 278L418 266L194 266L60 234Z"/>
    <!-- Front plate -->
    <path fill="#f4efdc" d="M164 236L222 240V262L164 258Z"/>
    <text x="169" y="255" font-family="Barlow Condensed, sans-serif" font-size="18" font-weight="800" fill="#102639">C2-08</text>

    <!-- Piercing razor-sharp LED headlights (angled JDM blades + inner DRL glow) -->
    <path fill="#071322" d="M76 176L164 190L154 212L70 198Z"/>
    <path fill="#eaffff" d="M80 182L158 194L150 206L76 194Z"/>
    <path stroke="${p.beam}" stroke-width="4" d="M82 188L154 199"/>
    <path fill="#071322" d="M254 202L368 200L358 224L250 226Z"/>
    <path fill="#eaffff" d="M260 208L360 206L352 218L256 220Z"/>
    <path stroke="${p.beam}" stroke-width="4" d="M262 213L356 211"/>

    <path fill="#08162c" d="M188 147L284 141L252 175L171 172ZM403 136L423 111H458L453 126L413 142Z"/>
    <path stroke="${p.accent}" stroke-width="4" d="M182 164L249 165M192 155H258"/>
    <g transform="translate(532 174) skewY(-14)">
      <circle r="32" fill="#fff1ce"/>
      <text x="-20" y="14" font-weight="900" font-size="39" fill="#101629">02</text>
    </g>
    <path fill="#11172a" d="M135 226L151 202L225 208L247 235Z"/>
    ${[158,188,218].map(x=>`<circle cx="${x}" cy="220" r="12" fill="#fff9bd" stroke="#091828" stroke-width="3"/>`).join('')}
    <!-- Turned front wheel (showing glowing-hot amber brake rotor inside!) -->
    <g transform="translate(462 236) rotate(8)">
      <ellipse rx="44" ry="66" fill="#040c18"/>
      <ellipse rx="29" ry="50" stroke="#9ecae0" stroke-width="5" fill="#102538"/>
      <path stroke="#ff6633" stroke-width="5" d="M-24 16A26 42 0 0 1 -24 -16"/>
      <path stroke="#6c96b2" stroke-width="6" d="M0-46V46M-22-24L22 24M-22 24L22-24"/>
    </g>
    <!-- Rear wheel -->
    <g transform="translate(612 192) scale(.78)">
      <ellipse rx="38" ry="58" fill="#040c18"/>
      <ellipse rx="24" ry="44" stroke="#9ecae0" stroke-width="5" fill="#102538"/>
      <path stroke="#6c96b2" stroke-width="6" d="M0-40V40M-18-20L18 20M-18 20L18-20"/>
    </g>
  </g>`;
}

export function kuroganePrint(look: Look) {
  const p = palettes[look];
  return `<svg class="race-print" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="k-bg" x1="0" y1="0" x2=".3" y2="1">
        <stop stop-color="${p.bgTop}"/>
        <stop offset=".58" stop-color="${p.bgBot}"/>
      </linearGradient>
      <pattern id="k-grain" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
        <line x1="0" y1="0" x2="0" y2="6" stroke="#050d18" stroke-width="1.4" opacity=".24"/>
      </pattern>
    </defs>
    <path fill="url(#k-bg)" d="M0 0H1600V900H0Z"/>
    ${topoContours(p)}
    ${lookBackdrop(look, p)}
    ${Array.from({length:28},(_,i)=>`<path transform="translate(${342+i*49} ${422-i*3}) scale(${.5+i%5*.13})" fill="#081322" d="M-57 6L-25-56H-41L-12-123H-26L0-197L26-123H12L41-56H25L57 6Z"/>`).join('')}
    ${switchbackDeck(p)}
    <g transform="translate(888 334) scale(.62) rotate(-5)" color="${p.rival}">${upperRival}</g>
    <g transform="translate(717 302) scale(1.09) rotate(-6)" color="${p.car}">${oncomingHeroCar(p)}</g>
    <path fill="url(#k-grain)" d="M0 0H1600V900H0Z"/>
  </svg>`;
}
