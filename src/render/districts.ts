// Data shared by the headless planner and the city emitters. Read live sliders at build time.
import type { DistrictPass, NetworkRouteDefinition } from '../track/route';
import { originalCityPasses, originalDistrictPasses } from '../tracks/registry';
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
    palette: [0xd8dde4, 0xbcc4cf, 0x8e99a8, 0x6c7788, 0xc8c2b8],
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
    palette: [0xcfd6df, 0xb2bcc8, 0x8e9aa8, 0x6b7788, 0xc4beb4, 0x9aa6b8],
    accents: [0xff246a, 0x00e5ff, 0xffb428, 0x38ff8c, 0x88d4ff],
    furniture: ['vending', 'bicycle', 'planter'],
    spacing: 27,
  },
} as const satisfies Record<DistrictKind, object>;

// The old plots still drive the layout and styling streams for the rest of the city.
export const originalRules = (district: DistrictKind) => district === 'commercial' ? legacyCommercial : DISTRICTS[district];

// Pass order also breaks ties where two passes share an edge.
const PASS_DISTRICT = {
  akiba: 'commercial',
  boulevard: 'downtown',
  docks: 'industrial',
  waterfront: 'waterfront',
  station: 'commercial',
  skyway: 'downtown',
} satisfies Record<DistrictPass, DistrictKind>;

export const DISTRICT_PASSES = Object.keys(PASS_DISTRICT) as DistrictPass[];
export { SHINKAI_DISTRICT_PASSES as REBUILT_EDGES } from '../tracks/registry';

let activePasses = originalDistrictPasses;

/** District pass helpers receive edge IDs. Bind them to the route during synchronous planning. */
export function withDistrictPasses<T>(definition: NetworkRouteDefinition, plan: () => T): T {
  const passes = new Map(originalCityPasses(definition));
  for (const edge of definition.edges) {
    const tags = edge.districtPass;
    if (tags) passes.set(edge.id, typeof tags === 'string' ? { [tags]: true } : tags);
  }
  const previous = activePasses;
  activePasses = passes;
  try {
    return plan();
  } finally {
    activePasses = previous;
  }
}

export function edgeHasPass(id: string, pass: DistrictPass, remaining = 0): boolean {
  const limit = activePasses.get(id)?.[pass];
  return limit === true || (limit !== undefined && remaining <= limit);
}

export function rebuiltPass(id: string, remaining = 0) {
  return DISTRICT_PASSES.find(pass => edgeHasPass(id, pass, remaining));
}

export function rebuiltDistrict(id: string, remaining = 0) {
  const pass = rebuiltPass(id, remaining);
  return pass && PASS_DISTRICT[pass];
}

export function isShoppingStreet(edgeId: string, district?: DistrictKind) {
  return (district === undefined || district === 'commercial') && edgeHasPass(edgeId, 'akiba');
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
