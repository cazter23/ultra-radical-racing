// 4-look screen-printed SVG loading illustration for Course 8 ("Kazan Steelworks & Quarry", `c8-kazan-steelworks`).
// Twin blast furnaces + glowing ore-conveyor steel truss viaduct + stepped open-pit basalt quarry + racing GT.

const palettes = {
  dusk: {
    bgTop: '#160d30', bgBot: '#9e3b5c', glow: '#ff8a3d',
    furnaceA: '#131624', furnaceB: '#222638', quarryA: '#181c2b', quarryB: '#2a2e42',
    road: '#0e1320', roadHi: '#1d2538', curb: '#ff7a2b',
    accent: '#58e0ff', slag: '#ff6a18', car: '#ff8a3d', carDark: '#7a2b10',
  },
  night: {
    bgTop: '#060c1c', bgBot: '#122844', glow: '#ff7828',
    furnaceA: '#0b101c', furnaceB: '#151e30', quarryA: '#0d1322', quarryB: '#182236',
    road: '#090e1a', roadHi: '#152035', curb: '#ff6a24',
    accent: '#48f2ff', slag: '#ff6014', car: '#48f2ff', carDark: '#12647a',
  },
  goldenHour: {
    bgTop: '#4a182c', bgBot: '#e87638', glow: '#ffd468',
    furnaceA: '#24141e', furnaceB: '#3b212a', quarryA: '#2b1922', quarryB: '#472a2e',
    road: '#161522', roadHi: '#282438', curb: '#ff9c34',
    accent: '#ffcf58', slag: '#ff8224', car: '#f6efe0', carDark: '#9e8b74',
  },
  daylight: {
    bgTop: '#1062a8', bgBot: '#7bd6e8', glow: '#fff4c4',
    furnaceA: '#1c2b3d', furnaceB: '#2d4157', quarryA: '#243547', quarryB: '#384e63',
    road: '#162230', roadHi: '#24364a', curb: '#ff6a28',
    accent: '#ff8a3d', slag: '#ff7420', car: '#ffc82e', carDark: '#99640c',
  },
} as const;

type Look = keyof typeof palettes;
type Pal = (typeof palettes)[Look];

function blastFurnacesAndViaduct(p: Pal) {
  // Twin monumental blast-furnace stacks + hot-blast cowper stoves + diagonal skip hoist + glowing truss viaduct
  const furnace = (x: number, y: number, s: number) => `<g transform="translate(${x} ${y}) scale(${s})">
    <path fill="${p.furnaceA}" d="M-56 360V125L-38 25H38L56 125V360Z"/>
    <path fill="${p.furnaceB}" d="M-96 360V165A22 22 0 0 1 -52 165V360ZM54 360V178A20 20 0 0 1 94 178V360Z"/>
    <path fill="${p.furnaceA}" d="M-24 25V-18H24V25ZM-42 110H42V124H-42ZM-48 205H48V218H-48Z"/>
    <path stroke="${p.glow}" stroke-width="5" opacity=".88" d="M-36 122H36M-42 212H42"/>
    <path fill="${p.slag}" opacity=".9" d="M-28 290H28V316H-28Z"/>
    <circle cx="0" cy="-22" r="8" fill="${p.slag}"/>
    <path fill="${p.glow}" opacity=".26" d="M-12 -24Q0 -72 28 -118L56 -112Q20 -64 12 -24Z"/>
  </g>`;

  const trussBays = Array.from({ length: 13 }, (_, i) => {
    const x = 460 + i * 88;
    const y = 398 - i * 11;
    return `<path d="M${x} ${y}L${x + 44} ${y - 42}L${x + 88} ${y - 11}"/>`;
  }).join('');

  return `<g>
    <!-- Stepped basalt quarry rim silhouette in distance -->
    <path fill="${p.quarryA}" d="M0 445H260V395H430V350H640V310H880V345H1140V295H1380V260H1600V560H0Z"/>
    <path fill="${p.quarryB}" d="M0 495H340V452H580V418H890V448H1210V402H1600V590H0Z"/>
    <path fill="none" stroke="${p.accent}" stroke-width="2" opacity=".28" d="M0 445H260V395H430V350H640V310H880M1140 295H1380V260H1600"/>
    ${furnace(980, 128, 1.0)}
    ${furnace(1248, 152, 0.88)}
    <!-- Overhead ore-conveyor steel truss viaduct spanning across the foundry -->
    <g fill="none" stroke="${p.furnaceA}">
      <path stroke-width="14" d="M440 406L1600 264"/>
      <path stroke-width="8" d="M440 364L1600 222"/>
      <path stroke-width="4" d="${trussBays}"/>
      <path stroke-width="16" d="M680 385V535M960 350V535M1240 315V535M1495 282V535"/>
    </g>
    <path fill="none" stroke="${p.accent}" stroke-width="4" opacity=".82" d="M440 398L1600 256"/>
    <path fill="none" stroke="${p.slag}" stroke-width="5" opacity=".85" d="M440 412L1600 270"/>
    <!-- Molten slag canal ribbon glowing beneath the elevated viaduct -->
    <path fill="${p.slag}" opacity=".76" d="M740 538L1080 512L1165 538L795 572Z"/>
    <path fill="${p.glow}" opacity=".55" d="M800 544L1072 522L1105 532L825 556Z"/>
    <!-- Elevation contour stamp -->
    <g font-family="Barlow Condensed, sans-serif" font-weight="700" font-size="16" fill="${p.accent}" opacity=".42" letter-spacing="2">
      <text x="530" y="210">EL +20.0M VIADUCT</text>
      <text x="530" y="236">PIT FLOOR -8.0M // 28M RANGE</text>
    </g>
  </g>`;
}

function quarryRoadAndCars(p: Pal) {
  const chevrons = [
    [1310, 446, 0.72], [1408, 468, 0.84], [1512, 496, 0.96],
  ].map(([x, y, s]) => `<g transform="translate(${x} ${y}) scale(${s})">
    <path fill="#0a0e18" d="M-24-22H24V22H-24Z"/>
    <path fill="#ff8a3d" d="M-19-17H19V17H-19Z"/>
    <path fill="#0a0e18" d="M12-11L-4 0L12 11H2L-14 0L2-11Z"/>
    <path stroke="#0a0e18" stroke-width="5" d="M0 22V44"/>
  </g>`).join('');

  return `<g>
    <!-- Foreground plunging open-pit quarry hairpin road -->
    <path fill="#080c15" d="M0 600Q560 490 1160 472Q1385 466 1600 502V900H0Z"/>
    <path fill="${p.road}" d="M0 644Q600 516 1210 496Q1430 490 1600 526V900H0Z"/>
    <path fill="${p.roadHi}" d="M220 900Q770 676 1355 574Q1495 548 1600 546V900Z"/>
    <!-- Industrial hazard curb & glowing wet-asphalt reflection lines -->
    <path fill="none" stroke="#eef6ff" stroke-width="10" d="M0 640Q600 512 1210 492Q1430 486 1600 522"/>
    <path fill="none" stroke="${p.curb}" stroke-width="10" stroke-dasharray="36 26" d="M0 640Q600 512 1210 492Q1430 486 1600 522"/>
    <path fill="none" stroke="#fff0d4" stroke-width="5" opacity=".72" stroke-dasharray="56 42" d="M0 742Q645 586 1275 538Q1465 524 1600 542"/>
    <path fill="none" stroke="${p.accent}" stroke-width="5" opacity=".68" d="M260 900Q795 696 1365 598Q1495 576 1600 582"/>
    ${chevrons}
    <!-- Hero GT carving out of the quarry hairpin -->
    <g transform="translate(885 575) scale(1.18)" stroke-linejoin="round">
      <ellipse cx="185" cy="136" rx="180" ry="22" fill="#04070e" opacity=".84"/>
      <path fill="${p.car}" stroke="#080d18" stroke-width="4" d="M18 106L46 66L122 46L186 20H284L334 58L364 78L358 118L304 134H36Z"/>
      <path fill="${p.carDark}" d="M26 108L186 98H352L304 134H36Z"/>
      <path fill="#0a1624" d="M132 52L188 26H272L312 58H136Z"/>
      <path fill="#fff5cc" d="M26 84L76 78L72 94L22 96ZM136 82L188 80L184 94L132 96Z"/>
      <path fill="#fff3bd" opacity=".24" d="M22 92L-170 156L-82 174L72 94ZM132 94L-30 176L62 192L184 94Z"/>
      <path fill="${p.accent}" d="M76 112H270V118H76Z"/>
      <circle cx="96" cy="120" r="24" fill="#070c14" stroke="#b6c6d8" stroke-width="4"/>
      <circle cx="288" cy="112" r="21" fill="#070c14" stroke="#b6c6d8" stroke-width="4"/>
    </g>
  </g>`;
}

/** 4-look screen-printed SVG loading illustration for Kazan Steelworks & Quarry (C8). */
export function kazanPrint(look: Look): string {
  const p = palettes[look];
  return `<svg class="race-print" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="kz-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${p.bgTop}"/>
        <stop offset="68%" stop-color="${p.bgBot}"/>
        <stop offset="100%" stop-color="${p.quarryA}"/>
      </linearGradient>
    </defs>
    <rect width="1600" height="900" fill="url(#kz-sky)"/>
    <circle cx="1115" cy="245" r="145" fill="${p.glow}" opacity="${look === 'night' ? '.22' : '.52'}"/>
    ${blastFurnacesAndViaduct(p)}
    ${quarryRoadAndCars(p)}
  </svg>`;
}
