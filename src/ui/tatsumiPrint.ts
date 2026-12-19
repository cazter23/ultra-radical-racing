// 4-look screen-printed SVG loading illustration for Course 6 ("Tatsumi Wangan Loop", `c6-tatsumi-wangan`).
// Sunset bay expressway viaduct silhouette, Twin Cable-Stayed Bay Pylons, LNG terminal spheres,
// and shimmering Tokyo Bay reflections across `goldenHour`, `daylight`, `dusk`, and `night`.
import type { LookPresetId } from '../render/lookPresets';

const PALETTES = {
  goldenHour: {
    skyTop: '#2e1638', skyMid: '#c84b36', skyBot: '#ffbe54',
    sun: '#fff1b8', waterTop: '#26324c', waterBot: '#12192c',
    shimmer: '#ffbe46', pylon: '#141928', viaduct: '#1b2234',
    accent: '#ffbe46', spot: '#32e8f4', lane: '#ffe9a8',
  },
  daylight: {
    skyTop: '#0d68b8', skyMid: '#48c4e4', skyBot: '#e8f8d6',
    sun: '#ffffe4', waterTop: '#166e92', waterBot: '#0c3e5e',
    shimmer: '#a8f4ff', pylon: '#1a2f44', viaduct: '#22384e',
    accent: '#ffbe46', spot: '#32e8f4', lane: '#ffffff',
  },
  dusk: {
    skyTop: '#161138', skyMid: '#8a346e', skyBot: '#f08652',
    sun: '#ffd48a', waterTop: '#1b1d3d', waterBot: '#0d1026',
    shimmer: '#ff8a5a', pylon: '#121226', viaduct: '#1a1b34',
    accent: '#ff9648', spot: '#42e8ff', lane: '#ffdfa0',
  },
  night: {
    skyTop: '#050c1d', skyMid: '#0d2648', skyBot: '#1c446c',
    sun: '#82d8ff', waterTop: '#071a30', waterBot: '#040d1c',
    shimmer: '#32e8f4', pylon: '#091220', viaduct: '#101d30',
    accent: '#ffbe46', spot: '#32e8f4', lane: '#98f6ff',
  },
} as const;

const repeat = (n: number, fn: (i: number) => string) => Array.from({ length: n }, (_, i) => fn(i)).join('');

export function tatsumiPrint(look: LookPresetId): string {
  const p = PALETTES[look] ?? PALETTES.goldenHour;
  const sunBands = repeat(9, i =>
    `<path stroke="${p.skyMid}" stroke-width="${2 + i}" d="M840 ${305 + i * 16}h340"/>`,
  );
  const waterRibbons = repeat(24, i =>
    `<path stroke="${p.shimmer}" stroke-width="${1.5 + (i % 3)}" opacity="${(0.55 - i * 0.015).toFixed(2)}" d="M${760 + ((i * 83) % 340) - i * 11} ${518 + i * 9}h${65 + (i % 5) * 34}"/>`,
  );
  const cables = repeat(12, i => {
    const t = i / 11;
    const x1 = 918 - 180 * t;
    const x2 = 1236 + 170 * t;
    return `<path stroke="${p.pylon}" stroke-width="2.4" opacity=".88" d="M918 ${168 + i * 15}L${x1.toFixed(0)} 465M942 ${168 + i * 15}L${(942 + 125 * t).toFixed(0)} 452M1218 ${205 + i * 13}L${(1218 - 125 * t).toFixed(0)} 440M1240 ${205 + i * 13}L${x2.toFixed(0)} 428"/>`;
  });

  return `<svg class="race-print" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="t6-sky" x1="0" y1="0" x2="0" y2="1">
        <stop stop-color="${p.skyTop}"/><stop offset=".54" stop-color="${p.skyMid}"/><stop offset="1" stop-color="${p.skyBot}"/>
      </linearGradient>
      <linearGradient id="t6-sea" x1="0" y1="0" x2="0" y2="1">
        <stop stop-color="${p.waterTop}"/><stop offset="1" stop-color="${p.waterBot}"/>
      </linearGradient>
      <pattern id="t6-grain" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
        <line x1="0" y1="0" x2="0" y2="6" stroke="#060c18" stroke-width="1.2" opacity=".22"/>
      </pattern>
    </defs>
    <path fill="url(#t6-sky)" d="M0 0H1600V520H0Z"/>
    <circle cx="1010" cy="318" r="158" fill="${p.sun}" opacity="${look === 'night' ? '.32' : '.92'}"/>
    ${sunBands}
    <path fill="url(#t6-sea)" d="M0 508H1600V900H0Z"/>
    ${waterRibbons}
    <!-- Distant reclaimed-island LNG spheres & downtown bay silhouette -->
    <g fill="${p.pylon}" opacity=".82">
      <circle cx="578" cy="480" r="36"/><circle cx="662" cy="484" r="30"/>
      <path d="M510 508V412H530V508ZM698 508V394H714V508ZM496 446H728V458H496Z"/>
      <path d="M1280 508V418H1324V442H1366V386H1418V450H1472V404H1520V508Z"/>
    </g>
    <!-- Twin Cable-Stayed Bay Gate Pylons & harp stay cables -->
    ${cables}
    <g fill="${p.pylon}">
      <path d="M896 516L912 132H948L964 516H944L934 252H926L916 516Z"/>
      <path d="M908 188H952V208H908ZM902 324H958V344H902Z"/>
      <path d="M1198 512L1214 176H1244L1258 512H1240L1232 284H1226L1216 512Z"/>
      <path d="M1210 226H1248V244H1210ZM1204 344H1254V362H1204Z"/>
    </g>
    <path stroke="${p.accent}" stroke-width="5" d="M912 146V320M948 146V320M1214 188V340M1244 188V340"/>
    <!-- Elevated sweeping Wangan Expressway Viaduct -->
    <path fill="${p.viaduct}" d="M0 572Q680 462 1600 398V446Q700 518 0 648Z"/>
    <path fill="none" stroke="${p.accent}" stroke-width="6" d="M0 572Q680 462 1600 398"/>
    <path fill="none" stroke="${p.spot}" stroke-width="4" stroke-dasharray="48 22" d="M0 604Q690 490 1600 422"/>
    <!-- Foreground bay expressway sweeping asphalt deck & speed streaks -->
    <path fill="#0b1322" d="M0 704Q740 618 1600 584V900H0Z"/>
    <path fill="none" stroke="${p.accent}" stroke-width="10" d="M0 718Q740 632 1600 598"/>
    <path fill="none" stroke="${p.lane}" stroke-width="5" stroke-dasharray="74 28" d="M0 778Q740 688 1600 656"/>
    <path fill="none" stroke="${p.spot}" stroke-width="7" opacity=".88" d="M0 834Q740 742 1600 708"/>
    <path fill="url(#t6-grain)" d="M0 0H1600V900H0Z"/>
  </svg>`;
}
