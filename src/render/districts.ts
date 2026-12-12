// Data shared by the headless planner and the city emitters. Read live sliders at build time.
import type { DistrictKind } from './buildingPrefabs';
import { RENDER } from './renderConfig';

export type ShopType = 'balcony' | 'bay' | 'corner';
export type Furniture = 'vending' | 'bicycle' | 'planter';

function standard(district: DistrictKind) {
  const furniture = ['tree', 'palm', 'signal'];
  if (district !== 'industrial') furniture.push('shelter');
  if (district === 'downtown' || district === 'commercial') furniture.push('guardrail');
  return {
    get height() { return [RENDER.cityHeightMin, RENDER.cityHeightMax] as const; },
    setback: (offset: number) => RENDER.citySetback + RENDER.citySetbackPerWidth * Math.max(0, Math.abs(offset) - 0.4 - 7),
    gap: [0.8, 4.8],
    get density() { return RENDER.cityDensity; },
    types: district === 'industrial' ? { neoTokyo: 0.68, yard: 0.32 } : { neoTokyo: 1, yard: 0 },
    palette: [0xfff5e5, 0xefe0ca, 0xfffbf1, 0xeec3ab, 0xbcebd8],
    furniture,
    spacing: 26,
  } as const;
}

const legacyCommercial = standard('commercial');
export const FLOOR = 3.3;
export const DISTRICTS = {
  mixed: standard('mixed'),
  downtown: standard('downtown'),
  industrial: standard('industrial'),
  waterfront: standard('waterfront'),
  commercial: {
    height: [4 * FLOOR, 8 * FLOOR],
    setback: () => 3.6,
    frontage: [6, 12],
    gap: [0, 0],
    block: [40, 60],
    alley: 5,
    density: 1,
    types: { balcony: 0.55, bay: 0.45 },
    palette: [0xfff5e5, 0xffdfce, 0xbae2f6, 0xbcebd8, 0xffedbb, 0xdcd8f6],
    accents: [0xff503e, 0x318ce8, 0xffc526, 0x56d9aa, 0xfffaf0],
    furniture: ['vending', 'bicycle', 'planter'],
    spacing: 27,
  },
} as const satisfies Record<DistrictKind, object>;

// The old plots still drive the layout and styling streams for the rest of the city.
export const originalRules = (district: DistrictKind) => district === 'commercial' ? legacyCommercial : DISTRICTS[district];

// Pass order also breaks ties where two passes share an edge.
// Optional lengths are measured back from the edge end, including its profile taper.
export const REBUILT_EDGES = {
  akiba: { district: 'commercial', edges: { akibaWest: Infinity, j2Turn: Infinity, akibaNorth: Infinity, j3Turn: Infinity, metroNorth: Infinity } },
  boulevard: { district: 'downtown', edges: { shinkaiBlvd: Infinity, civicTurn: Infinity, bayviewReturn: 40 } },
  docks: { district: 'industrial', edges: { skywaySweeper: Infinity, harbourJump: Infinity, pierHairpin: Infinity, dockExit: Infinity } },
  waterfront: { district: 'waterfront', edges: { j5Turn: Infinity, waterfrontS: Infinity, j6Turn: Infinity, bayviewReturn: Infinity } },
  station: { district: 'commercial', edges: { stationSouth: Infinity, j4Thru: Infinity, rampApproach: Infinity } },
  skyway: { district: 'downtown', edges: { shutoRamp: Infinity, bayTunnel: Infinity, shinkaiOverpass: Infinity } },
} as const;

export function rebuiltPass(id: string, remaining = 0) {
  for (const pass of Object.keys(REBUILT_EDGES) as (keyof typeof REBUILT_EDGES)[]) {
    const edges: Record<string, number> = REBUILT_EDGES[pass].edges;
    if (remaining <= edges[id]) return pass;
  }
}

export function rebuiltDistrict(id: string, remaining = 0) {
  const pass = rebuiltPass(id, remaining);
  return pass && REBUILT_EDGES[pass].district;
}

export function isShoppingStreet(edgeId: string, district?: DistrictKind) {
  return district === 'commercial' && rebuiltPass(edgeId) === 'akiba';
}

// Board width as a fraction of the frontage, height and projection in metres.
export const BUSINESSES = [
  { word: 'CAFE', icon: 'cup', display: 'tables', prop: 'seats', board: [0.76, 1.24, 0.52], layout: 'cream', color: 0x16796c },
  { word: 'MART', icon: 'bag', display: 'goods', prop: 'crates', board: [1, 1.45, 1.26], layout: 'band', color: 0x00868a },
  { word: 'NOODLES', icon: 'bowl', display: 'counter', prop: 'board', board: [0.92, 1.62, 0.94], layout: 'solid', color: 0xd53631 },
  { word: 'BAKERY', icon: 'loaf', display: 'bread', prop: 'board', board: [0.86, 1.34, 0.62], layout: 'cream', color: 0xb45521 },
  { word: 'BLOOMS', icon: 'flower', display: 'flowers', prop: 'buckets', board: [0.8, 1.45, 0.86], layout: 'solid', color: 0xd73874 },
  { word: 'BOOKS', icon: 'book', display: 'books', prop: 'board', board: [0.62, 1.06, 0.33], layout: 'hanging', color: 0x284768 },
  { word: 'PHARMACY', icon: 'cross', display: 'medicine', prop: 'board', board: [1, 1.34, 0.73], layout: 'cream', color: 0x008751 },
  { word: 'TECH', icon: 'plug', display: 'screens', prop: 'crates', board: [0.98, 1.49, 1.12], layout: 'band', color: 0x1857c8 },
  { word: 'GAMES', icon: 'pad', display: 'games', prop: 'capsules', board: [1, 1.68, 1.38], layout: 'solid', color: 0x783bb7 },
  { word: 'WEAR', icon: 'shirt', display: 'racks', prop: 'board', board: [0.7, 1.16, 0.43], layout: 'hanging', color: 0x25304a },
  { word: 'BIKES', icon: 'bike', display: 'bikes', prop: 'bicycle', board: [0.88, 1.39, 0.92], layout: 'solid', color: 0xe45022 },
  { word: 'WASH', icon: 'washer', display: 'washers', prop: 'vending', board: [1, 1.22, 0.83], layout: 'band', color: 0x1579b4 },
] as const;

export interface Business { type: number; name: string; slot: number }
export const SIGN_CAPACITY = 128;
export const BLOCKLIST = ['SONY', 'NIKE', 'SEGA', 'VISA', 'PUMA', 'ASUS', 'ZARA', 'LEGO', 'PEPSI',
  'ROLO', 'TAKI', 'KONI', 'MIFI', 'PONZU', 'DATA', 'PITA', 'PIZA', 'KUM', 'VIVO', 'KIA', 'MILO', 'NIKO', 'MUJI', 'TESLA', 'DICK', 'FUCK', 'SHIT', 'ASS', 'PISS', 'TIT', 'CUNT', 'DONG', 'POO'];

const starts = ['KUN', 'PI', 'ZAN', 'VA', 'MI', 'NE', 'SEN', 'LU', 'TE', 'NO', 'RIN', 'SA', 'YUN', 'DA', 'FE', 'KO', 'TA', 'RO', 'KE', 'PON'];
const ends = ['BO', 'VA', 'LU', 'ZA', 'KI', 'MO', 'RU', 'TA', 'FI', 'KO', 'RA', 'BE', 'NI', 'SO', 'YU', 'LO', 'DA', 'ZU', 'BI', 'VO'];

export function shopName(hash: number, used: Set<string>) {
  const count = starts.length * ends.length;
  // A coprime stride visits every pair even on repeated hash collisions.
  for (let i = 0; i < count; i++) {
    const n = (Math.floor(hash * count) + 73*i) % count;
    const name = starts[Math.floor(n / ends.length)] + ends[n % ends.length];
    if (!used.has(name) && !BLOCKLIST.some(word => name.includes(word))) return name;
  }
  throw new Error('Akiba shop names exhausted');
}
