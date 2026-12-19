// Original 4-look screen-printed motorsport loading poster for Course 7 ("Sakuragi Old Town & Canal").
// Composition: Sunlit red-brick Tram Depot & Clock Archway, twin bascule Drawbridge towers spanning the
// shimmering turquoise Sakuragi Canal, vintage streetcar silhouette, and a low-angle street coupe charging
// across the drawbridge crest.
import type { LookPresetId } from '../render/lookPresets';

type Look = LookPresetId;

const repeat = (count: number, draw: (i: number) => string) =>
  Array.from({ length: count }, (_, i) => draw(i)).join('');

const sakuragiPalettes = {
  daylight: {
    skyTop: '#0d74b8', skyMid: '#4fc7de', skyLow: '#fff7d6', sun: '#fffbe0',
    canal: '#178c94', canalHi: '#7ef7f0', brick: '#b54936', brickDark: '#6b251c',
    stone: '#dfd3be', roof: '#344757', truss: '#268078', verdigris: '#4fa394',
    deck: '#192634', deckHi: '#2d4154', accent: '#ff785a', spot: '#22c9b8',
    car: '#ff704d', carShade: '#9e2e1d', window: '#fff1c2',
  },
  goldenHour: {
    skyTop: '#542042', skyMid: '#e06440', skyLow: '#ffe099', sun: '#fff0b8',
    canal: '#21546b', canalHi: '#ffc470', brick: '#a83c2d', brickDark: '#591b1a',
    stone: '#dec5a0', roof: '#2a2c42', truss: '#246e6b', verdigris: '#4d8c82',
    deck: '#171b2e', deckHi: '#2c304a', accent: '#ff9c4a', spot: '#32e0cf',
    car: '#fff1d4', carShade: '#9e8064', window: '#ffdf8c',
  },
  dusk: {
    skyTop: '#1d1240', skyMid: '#a33c6f', skyLow: '#ff9678', sun: '#ffd88a',
    canal: '#153954', canalHi: '#ff9db8', brick: '#8c3032', brickDark: '#421622',
    stone: '#b8a8b5', roof: '#1d223d', truss: '#1d666e', verdigris: '#418588',
    deck: '#10172b', deckHi: '#222f52', accent: '#ff785a', spot: '#3cf0df',
    car: '#3ae8d8', carShade: '#14666e', window: '#ffd87a',
  },
  night: {
    skyTop: '#050d21', skyMid: '#0e2d4d', skyLow: '#1c536e', sun: '#4cf0e0',
    canal: '#072433', canalHi: '#2ee6d6', brick: '#6e2829', brickDark: '#2e1018',
    stone: '#526578', roof: '#0e192b', truss: '#155459', verdigris: '#2a6e6b',
    deck: '#091221', deckHi: '#162842', accent: '#ff785a', spot: '#2ee6d6',
    car: '#ff5e42', carShade: '#7a1c17', window: '#ffd06b',
  },
} as const;

type SakuragiPal = (typeof sakuragiPalettes)[Look];

function streetCoupe(p: SakuragiPal) {
  return `<g stroke-linejoin="round">
    <!-- Speed lines & exhaust pop -->
    <path fill="${p.spot}" opacity=".85" d="M-145 96L18 82L18 106L-112 114Z"/>
    <path fill="#ffffff" opacity=".88" d="M-74 95L18 88L18 100L-58 104Z"/>
    <path fill="none" stroke="${p.accent}" stroke-width="4" opacity=".72" d="M-190 54L6 54M-150 124L28 124"/>
    <!-- Street tuner coupe body (front-right 3/4 charge) -->
    <path fill="${p.car}" stroke="#09131f" stroke-width="5"
      d="M22 108L34 62L134 54L214 20H328L406 54L504 72L526 98L512 122L32 122Z"/>
    <path fill="${p.carShade}" d="M30 92L188 86L398 90L518 104L512 122L32 122Z"/>
    <!-- Cabin greenhouse -->
    <path fill="#0b1a2a" d="M148 54L218 26H320L388 56L148 58Z"/>
    <path fill="#75c7de" opacity=".7" d="M224 30H292L318 52H172Z"/>
    <!-- Subtle rear lip spoiler & racing side stripe -->
    <path fill="#0a1522" d="M18 52L74 44L80 58L24 64Z"/>
    <path fill="${p.spot}" d="M56 76L466 86L462 94L52 84Z"/>
    <!-- Taillights & bright headlamps -->
    <path fill="#ff2a48" d="M24 72H44V86H24Z"/>
    <path fill="#fffbe0" d="M474 76L514 86L508 98L468 88Z"/>
    <!-- Alloy wheels -->
    ${[116, 424].map(x => `<g transform="translate(${x} 116)">
      <circle r="40" fill="#070e18"/>
      <circle r="27" fill="#182b3d" stroke="#d8e5ee" stroke-width="4"/>
      <path stroke="#89a8bd" stroke-width="4" d="M0-24V24M-24 0H24M-17-17L17 17M-17 17L17-17"/>
      <circle r="8" fill="#0a1522" stroke="${p.accent}" stroke-width="2.5"/>
    </g>`).join('')}
  </g>`;
}

export function sakuragiPrint(look: Look): string {
  const p = sakuragiPalettes[look];
  const oldTown = repeat(16, i => {
    const x = i * 102 - 20;
    const h = 76 + ((i * 53) % 72);
    const fill = i % 3 === 0 ? p.brick : i % 3 === 1 ? p.stone : p.brickDark;
    return `<g transform="translate(${x} ${522 - h})">
      <rect width="92" height="${h}" fill="${fill}" stroke="#0b1521" stroke-width="2"/>
      <path fill="${p.roof}" d="M-6 2L46 -18L98 2Z"/>
      <path stroke="${p.window}" stroke-width="5" stroke-dasharray="10 8" d="M14 22H78M14 44H78"/>
    </g>`;
  });

  const waterGlint = repeat(22, i =>
    `<path stroke="${p.canalHi}" opacity=".52" stroke-width="${(i % 3) + 2}" d="M${60 + ((i * 193) % 1380)} ${556 + i * 7}h${38 + (i % 5) * 24}"/>`,
  );

  return `<svg class="race-print" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="s7-sky" x1="0" y1="0" x2=".1" y2="1">
        <stop stop-color="${p.skyTop}"/><stop offset=".52" stop-color="${p.skyMid}"/><stop offset=".85" stop-color="${p.skyLow}"/>
      </linearGradient>
      <pattern id="s7-grain" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
        <circle cx="2" cy="2" r="1.05" fill="#07111c" opacity=".24"/>
      </pattern>
    </defs>
    <path fill="url(#s7-sky)" d="M0 0H1600V900H0Z"/>
    <!-- Sunlit atmospheric rays -->
    <path fill="${p.sun}" opacity=".16" d="M1140 0L1480 0L1060 560L840 560Z"/>
    <circle cx="1220" cy="175" r="96" fill="${p.sun}" opacity=".85"/>

    <!-- Background sunlit Sakuragi Old Town gable skyline -->
    ${oldTown}

    <!-- Hero Landmark: Red-Brick Tram Depot & Central Clock Archway (left-center vista) -->
    <g transform="translate(260 198)">
      <!-- Flanking red-brick tram shed wings -->
      <rect x="-155" y="168" width="128" height="160" fill="${p.brick}" stroke="#0a131f" stroke-width="3"/>
      <rect x="115" y="168" width="128" height="160" fill="${p.brick}" stroke="#0a131f" stroke-width="3"/>
      <path fill="${p.roof}" d="M-165 168L-91 124L-17 168ZM105 168L179 124L253 168Z"/>
      <!-- Arched shed bays -->
      <path fill="#111d2b" d="M-132 328V252A41 41 0 0 1 -50 252V328ZM138 328V252A41 41 0 0 1 220 252V328Z"/>
      <path fill="${p.window}" opacity=".75" d="M-124 320V256A33 33 0 0 1 -58 256V320ZM146 320V256A33 33 0 0 1 212 256V320Z"/>
      <!-- Central Red-Brick Clock Archway & Verdigris Belfry -->
      <rect x="-32" y="88" width="152" height="240" fill="${p.brickDark}" stroke="#0a131f" stroke-width="3"/>
      <rect x="-18" y="22" width="124" height="72" fill="${p.stone}" stroke="#0a131f" stroke-width="3"/>
      <path fill="${p.verdigris}" d="M-28 22L44 -44L116 22Z" stroke="#0a131f" stroke-width="3"/>
      <path fill="${p.accent}" d="M38 -44H50V-74H38Z"/>
      <!-- Giant heritage clock dial -->
      <circle cx="44" cy="58" r="28" fill="#fbf4e2" stroke="${p.verdigris}" stroke-width="5"/>
      <path stroke="#1d242b" stroke-width="4" stroke-linecap="round" d="M44 58L28 46M44 58L60 38"/>
      <!-- Central grand depot arch -->
      <path fill="#0b1521" d="M-4 328V208A48 48 0 0 1 92 208V328Z"/>
      <path fill="${p.window}" opacity=".85" d="M6 320V214A38 38 0 0 1 82 214V320Z"/>
    </g>

    <!-- Painted Sage-Teal Steel Warren-Truss Canal Overpass (midground right) -->
    <g stroke="${p.truss}" fill="none">
      <path stroke-width="14" d="M760 408L1600 350M760 326L1600 268"/>
      <path stroke-width="8" d="M810 404L880 318L950 394L1020 308L1090 384L1160 298L1230 374L1300 288L1370 364L1440 278L1510 354"/>
    </g>

    <!-- Turquoise Sakuragi Canal Water & Seawall Reflection -->
    <path fill="${p.canal}" d="M0 522H1600V740H0Z"/>
    <path fill="${p.stone}" d="M0 512H1600V532H0Z"/>
    ${waterGlint}

    <!-- Twin Bascule Drawbridge Towers flanking the elevated span -->
    ${[640, 1080].map(tx => `<g transform="translate(${tx} 270)">
      <rect x="-26" y="138" width="52" height="175" fill="${p.stone}" stroke="#0a131f" stroke-width="3"/>
      <rect x="-22" y="42" width="44" height="98" fill="${p.brick}" stroke="#0a131f" stroke-width="3"/>
      <rect x="-26" y="10" width="52" height="34" fill="${p.stone}" stroke="#0a131f" stroke-width="2.5"/>
      <rect x="-18" y="18" width="36" height="16" fill="${p.window}"/>
      <path fill="${p.verdigris}" d="M-32 10L0 -24L32 10Z"/>
      <circle cx="0" cy="-30" r="6" fill="${p.accent}"/>
    </g>`).join('')}

    <!-- Elevated Sakuragi Drawbridge Deck & Hop Silhouette -->
    <path fill="${p.deck}" d="M-20 690L620 564L1120 538L1620 640V900H-20Z"/>
    <path fill="${p.deckHi}" d="M-20 704L624 580L1116 554L1620 656V712L1116 610L624 636L-20 760Z"/>
    <path stroke="${p.accent}" stroke-width="7" fill="none" d="M-20 694L620 568L1120 542L1620 644"/>
    <path stroke="${p.spot}" stroke-width="5" stroke-dasharray="48 24" fill="none" d="M-20 732L624 606L1116 580L1620 682"/>

    <!-- Hero Street Coupe launching across the Sakuragi Drawbridge crest -->
    <g transform="translate(610 472) rotate(-7.5) scale(.92)">
      ${streetCoupe(p)}
    </g>

    <!-- Screen-print halftone grain -->
    <rect width="1600" height="900" fill="url(#s7-grain)"/>
  </svg>`;
}
