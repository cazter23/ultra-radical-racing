import { landscape } from './landscapes';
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
  F:'M0 0H40V13H16V24H35V36H16V60H0Z',
  G:'M0 9L9 0H34L40 6V19H25V12H15V48H25V36H20V25H40V53L33 60H7L0 53Z',
  H:'M0 0H15V23H25V0H40V60H25V36H15V60H0Z',
  I:'M0 0H16V60H0Z',
  K:'M0 0H15V24L25 0H42L28 28L42 60H25L15 34V60H0Z',
  M:'M0 0H15L20 26L25 0H40V60H27V29L22 50H18L13 29V60H0Z',
  T:'M0 0H40V13H28V60H12V13H0Z',
  N:'M0 0H16L27 32L25 0H40V60H24L13 29L15 60H0Z',
  O:'M0 9L9 0H32L40 8V52L32 60H8L0 52ZM15 12V48H25V12Z',
  P:'M0 0H32L40 8V30L32 38H15V60H0ZM15 12V26H25V12Z',
  Q:'M0 9L9 0H32L40 8V48L35 53L41 60H27L23 56L18 60H8L0 52ZM15 12V48H25V12Z',
  R:'M0 0H33L40 7V30L33 36L41 60H25L19 39H15V60H0ZM15 12V27H25V12Z',
  S:'M0 7L7 0H34L40 6V18H25V12H15V22L34 26L40 32V53L33 60H6L0 54V41H15V48H25V38L6 34L0 28Z',
  U:'M0 0H15V48H25V0H40V52L32 60H8L0 52Z',
  W:'M0 0H12L15 36L18 16H22L25 36L28 0H40L33 60H22L20 42L18 60H7Z',
  X:'M0 0H15L20 18L25 0H40L29 30L40 60H25L20 42L15 60H0L11 30Z',
  Y:'M0 0H16L21 24L26 0H41L28 38V60H13V38Z',
  Z:'M0 0H40V14L17 46H40V60H0V46L23 14H0Z',
  '-':'M2 24H22V36H2Z',
};

export function cut(text: string) {
  let x = 0;
  const paths: string[] = [];
  for (const c of text) {
    if (c === ' ') {
      x += 22;
      continue;
    }
    const d = letters[c];
    if (!d) {
      x += 22;
      continue;
    }
    paths.push(`<path transform="translate(${x})" d="${d}"/>`);
    x += c === 'I' ? 18 : c === '-' ? 26 : 42;
  }
  return `<svg viewBox="0 0 ${Math.max(1, x)} 60" fill="currentColor" fill-rule="evenodd" aria-hidden="true">${paths.join('')}</svg>`;
}

// Reserve the left end of each subtitle for a spot-colour silhouette.
// The type and mark share one coordinate system even on narrow menus.
const titleMarks = {
  'c3-minato-interchange': {
    width: 90, height: 46,
    // Loaded container ship, with a notched bow and wake.
    art: '<path d="M0 24H64L89 17L76 36H13Z M7 21V10H4V5H21V10H18V21Z M22 21V13H39V21Z M42 21V13H59V21Z M62 21V13H78V17L64 21Z M32 10V2H49V10Z M52 10V2H69V10Z M2 40H81L59 45H20Z"/>',
  },
  'c4-arashi-dam': {
    width: 114, height: 62,
    // Spillway gates between the canyon walls.
    art: '<path d="M0 0L26 11H88L114 0L96 32L88 27V18H26V27L18 32Z M30 22H43L35 48L4 56L21 43Z M50 22H64L69 52L57 61L45 52Z M71 22H84L93 43L110 56L79 48Z"/>',
  },
  'c5-yotsuba-metro': {
    width: 111, height: 60,
    // Express train with a swept windscreen and twin rails.
    art: '<path d="M0 4H72Q87 4 106 32L110 41H8L2 32H77L95 29L79 14H67V26H56V14H49V26H38V14H31V26H20V14H7Z M1 46H109L96 51H18Z M22 55H91L78 60H37Z"/>',
  },
  'c6-tatsumi-wangan': {
    width: 124, height: 62,
    // Twin cable-stayed pylons on the bay crossing.
    art: '<path d="M0 43H124L113 50H11Z M25 60V3H34V60Z M90 60V3H99V60Z M1 39L22 10V21L10 39Z M37 10L60 39H51L37 21Z M64 39L87 10V21L73 39Z M102 10L123 39H114L102 21Z M17 39L22 29V39Z M37 29L43 39H37Z M81 39L87 29V39Z M102 29L107 39H102Z"/>',
  },
  'c7-sakuragi-canal': {
    width: 90, height: 52,
    // Five notched cherry petals and canal reflections.
    art: Array.from({ length: 5 }, (_, i) =>
      `<path transform="rotate(${72 * i} 44 22)" d="M44 19Q31 10 38 0L44 5L50 0Q57 10 44 19Z"/>`
    ).join('') + '<path d="M0 34H20L27 40H12Z M63 38L68 32H90L78 38Z M13 45H77L57 51H30Z"/>',
  },
  'c8-kazan-steelworks': {
    width: 77, height: 46,
    // Furnace flame rising from a steel ladle.
    art: '<path d="M0 19H14L23 33H54L63 19H77L60 45H17Z M27 29L19 16L31 21L40 0L44 14L58 6L50 29H42L40 21L35 29Z"/>',
  },
};

function markedSubtitle(id: keyof typeof titleMarks) {
  const { width, height, art } = titleMarks[id];
  const start = width + 16;
  return `<svg viewBox="0 0 480 ${height}" aria-hidden="true">
    <g fill="var(--spot)">${art}</g>
    <text x="${start}" y="${height * .94}" font-size="${height * 1.25}" fill="var(--ink)"
      textLength="${478 - start}" lengthAdjust="spacingAndGlyphs"></text>
  </svg>`;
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
    if (def.id in titleMarks) {
      tail.className = 'marked-subtitle';
      tail.innerHTML = markedSubtitle(def.id as keyof typeof titleMarks);
      tail.querySelector('text')!.textContent = b;
    } else if (b.includes(' ')) tail.textContent = b;
    else tail.innerHTML = cut(b);
    n.append(tail);
  }
  return n;
}

export function panorama(def: TrackDef, look: LookPresetId = def.defaultLook ?? 'night') {
  return landscape(def.id, look);
}
