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

// Station South and the off-route branch share the tag but retain their old fill until D4.
const shoppingEdges = new Set(['akibaWest', 'j2Turn', 'akibaNorth', 'j3Turn', 'metroNorth']);
export function isShoppingStreet(edgeId: string, district?: DistrictKind) {
  return district === 'commercial' && shoppingEdges.has(edgeId);
}
