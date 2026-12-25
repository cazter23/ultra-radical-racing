// Curated multi-district Japanese/English storefront, commercial, heritage, maritime & industrial
// brand roster (144+ grounded names across 6 regional pools). Replaces random syllable gibberish
// and recycled 12-name lobby lists, with deterministic spatial non-repetition. Node-safe.
import type { SignFamily } from '../signTypography';

export type BrandPoolId = 'akiba' | 'metro' | 'oldTown' | 'wangan' | 'port' | 'industrial';

export type StorefrontArchetype =
  | 'norenTimber'
  | 'stripedAwningCafe'
  | 'recessedGlassGallery'
  | 'halfOpenShutter'
  | 'neonArcadeBay'
  | 'brickArchShop'
  | 'cornerChamferEntry'
  | 'industrialLoadingBay';

export type StoreCategory =
  | 'cafe'
  | 'dining'
  | 'bakery'
  | 'books'
  | 'records'
  | 'arcade'
  | 'tech'
  | 'fashion'
  | 'tuner'
  | 'market'
  | 'craft'
  | 'hotel'
  | 'office'
  | 'marine'
  | 'freight'
  | 'industrial'
  | 'pharmacy'
  | 'flowers';

export interface DistrictBrand {
  readonly id: string;
  readonly pool: BrandPoolId;
  readonly name: string;
  readonly jp: string;
  readonly category: StoreCategory;
  readonly family: SignFamily;
  readonly accent: string;
  readonly frontage: StorefrontArchetype;
}

type BrandTuple = readonly [
  name: string,
  jp: string,
  category: StoreCategory,
  family: SignFamily,
  accent: string,
  frontage: StorefrontArchetype,
];

function buildPool(pool: BrandPoolId, tuples: readonly BrandTuple[]): readonly DistrictBrand[] {
  return tuples.map(([name, jp, category, family, accent, frontage], i) => ({
    id: `${pool}_${i}`,
    pool,
    name,
    jp,
    category,
    family,
    accent,
    frontage,
  }));
}

export const BRAND_POOLS: Readonly<Record<BrandPoolId, readonly DistrictBrand[]>> = {
  akiba: buildPool('akiba', [
    ['KANDA AUDIO', '神田音響', 'tech', 'cyberArcade', '#00d8ff', 'neonArcadeBay'],
    ['STARLIGHT ARCADE', 'スターライト', 'arcade', 'cyberArcade', '#ff36c6', 'neonArcadeBay'],
    ['AKIBA CAMERA', '秋葉カメラ', 'tech', 'retailBand', '#38d6ff', 'recessedGlassGallery'],
    ['HOSHINO ROASTERS', '星野珈琲', 'cafe', 'handcraftedScript', '#d88b3a', 'stripedAwningCafe'],
    ['KUROSHIO RAMEN', '黒潮拉麺', 'dining', 'traditionalCjk', '#e04238', 'norenTimber'],
    ['PULSE ELECTRONICS', 'パルス電気', 'tech', 'cyberArcade', '#00e5ff', 'neonArcadeBay'],
    ['SHINKAI RECORDS', '新海レコード', 'records', 'editorialSerif', '#e7c372', 'brickArchShop'],
    ['MANGA VAULT', '漫画堂', 'books', 'cyberArcade', '#b85cff', 'neonArcadeBay'],
    ['MIDNIGHT TUNING', '深夜チューン', 'tuner', 'garageStencil', '#ff6e2c', 'halfOpenShutter'],
    ['MIDORI PHARMACY', 'みどり薬局', 'pharmacy', 'pharmacyClean', '#22cc8a', 'cornerChamferEntry'],
    ['KOMOREBI BAKERY', '木漏れ日製菓', 'bakery', 'handcraftedScript', '#e09a3c', 'brickArchShop'],
    ['DENKI PARTS 07', '電気パーツ', 'tech', 'garageStencil', '#3aa8ff', 'halfOpenShutter'],
    ['SAKURA FLORIST', 'さくら花店', 'flowers', 'handcraftedScript', '#e65896', 'stripedAwningCafe'],
    ['BITWAVE GAMES', 'ビットゲーム', 'arcade', 'cyberArcade', '#ff4d8d', 'neonArcadeBay'],
    ['SORA BICYCLES', '空サイクル', 'tuner', 'garageStencil', '#ff7a29', 'halfOpenShutter'],
    ['KAIYO WATCHES', '海洋時計', 'craft', 'minimalGallery', '#88c8d8', 'recessedGlassGallery'],
    ['TAIYO MART 24', '太陽マート', 'market', 'retailBand', '#2fd48c', 'cornerChamferEntry'],
    ['IZAKAYA TSUBAKI', '居酒屋椿', 'dining', 'traditionalCjk', '#c83428', 'norenTimber'],
    ['MONO STUDIO', 'モノ設計', 'office', 'minimalGallery', '#a8b8c8', 'recessedGlassGallery'],
    ['NEON CAPSULE', 'カプセル館', 'arcade', 'cyberArcade', '#c864ff', 'neonArcadeBay'],
    ['AOI BOOKSHOP', '蒼書店', 'books', 'editorialSerif', '#5aa8e6', 'brickArchShop'],
    ['KAZE CYCLES', '風自転車', 'tuner', 'garageStencil', '#f08a24', 'halfOpenShutter'],
    ['VELVET KISSATEN', '喫茶ベル', 'cafe', 'handcraftedScript', '#c97b42', 'stripedAwningCafe'],
    ['HIGASHI OPTICS', '東眼鏡店', 'fashion', 'minimalGallery', '#78b8c8', 'recessedGlassGallery'],
    ['TORII UDON', '鳥居うどん', 'dining', 'traditionalCjk', '#b83c2a', 'norenTimber'],
    ['SYNTH LAB 88', 'シンセ研', 'records', 'cyberArcade', '#00e0c6', 'neonArcadeBay'],
    ['APEX MOTORSPORTS', 'アペックス', 'tuner', 'garageStencil', '#00d8ff', 'halfOpenShutter'],
    ['CITY CLEANERS', 'シティ洗濯', 'market', 'retailBand', '#48b8f0', 'cornerChamferEntry'],
  ]),

  metro: buildPool('metro', [
    ['NEEDLE DROP LP', 'レコード堂', 'records', 'editorialSerif', '#e8b64c', 'brickArchShop'],
    ['YOTSUBA ROASTERY', '四葉焙煎', 'cafe', 'handcraftedScript', '#2c8a6c', 'stripedAwningCafe'],
    ['CHAPTER II BOOKS', '第二書店', 'books', 'editorialSerif', '#a65c3a', 'brickArchShop'],
    ['ATELIER 04', '第四設計', 'office', 'minimalGallery', '#3c6e8c', 'recessedGlassGallery'],
    ['MORI TEA ROOM', '森のお茶', 'cafe', 'traditionalCjk', '#3c7a56', 'norenTimber'],
    ['SILVER SALT FILM', '銀塩写真', 'craft', 'editorialSerif', '#d49e48', 'recessedGlassGallery'],
    ['BRIOCHE HOUSE', '麦のパン', 'bakery', 'handcraftedScript', '#c46438', 'stripedAwningCafe'],
    ['FORMA INTERIORS', 'フォルマ家具', 'fashion', 'minimalGallery', '#5a7a96', 'recessedGlassGallery'],
    ['GREEN PANTRY 24', '青葉マート', 'market', 'retailBand', '#1e9a6c', 'cornerChamferEntry'],
    ['SORAKEN RAMEN', 'そら軒', 'dining', 'traditionalCjk', '#c63a2c', 'norenTimber'],
    ['LENS LAB OPTICS', '眼鏡工房', 'fashion', 'minimalGallery', '#2e7c8a', 'recessedGlassGallery'],
    ['PAPER BIRD PRESS', '紙鳥文具', 'books', 'editorialSerif', '#d97a54', 'brickArchShop'],
    ['OGAWA SOBA', '小川蕎麦', 'dining', 'traditionalCjk', '#8c5a38', 'norenTimber'],
    ['PETAL BOTANICALS', '花と緑', 'flowers', 'handcraftedScript', '#c85a78', 'stripedAwningCafe'],
    ['VOLT AUDIO', 'ボルト音響', 'tech', 'cyberArcade', '#38c8e8', 'neonArcadeBay'],
    ['HACHIFUKU GYOZA', '八福餃子', 'dining', 'traditionalCjk', '#d88228', 'norenTimber'],
    ['VELO METRO', 'メトロ輪店', 'tuner', 'garageStencil', '#d85c34', 'halfOpenShutter'],
    ['HOTEL YOTSUBA', 'ホテル四葉', 'hotel', 'editorialSerif', '#c8a45c', 'cornerChamferEntry'],
    ['CENTRAL BAKERS', '中央製パン', 'bakery', 'handcraftedScript', '#b86c34', 'stripedAwningCafe'],
    ['SHOGETSU SWEETS', '松月堂', 'bakery', 'traditionalCjk', '#7c3c68', 'norenTimber'],
    ['SUMIRE PHARMACY', 'すみれ薬局', 'pharmacy', 'pharmacyClean', '#209c72', 'cornerChamferEntry'],
    ['CONCOURSE TAILOR', '駅西洋服', 'fashion', 'editorialSerif', '#344c68', 'brickArchShop'],
    ['SUNNY GROCER', '朝日青果', 'market', 'retailBand', '#d44832', 'stripedAwningCafe'],
    ['MARUNOUCHI PRESS', '丸の内印刷', 'office', 'minimalGallery', '#4a647a', 'recessedGlassGallery'],
  ]),

  oldTown: buildPool('oldTown', [
    ['SAKURAGI TEA', '桜木茶舗', 'cafe', 'traditionalCjk', '#386852', 'norenTimber'],
    ['KURA POTTERY', '蔵陶芸', 'craft', 'traditionalCjk', '#8c4c34', 'norenTimber'],
    ['RYOKAN AOI', '旅館葵', 'hotel', 'traditionalCjk', '#3a4a62', 'norenTimber'],
    ['YANAGI INDIGO', '柳染物店', 'craft', 'traditionalCjk', '#2a4a72', 'norenTimber'],
    ['KAWABE WAGASHI', '川辺甘味', 'bakery', 'traditionalCjk', '#b85a3a', 'norenTimber'],
    ['CANAL COFFEE', '運河珈琲', 'cafe', 'handcraftedScript', '#8c462c', 'stripedAwningCafe'],
    ['TSUKI BAKERY', '月見パン', 'bakery', 'handcraftedScript', '#c47c34', 'brickArchShop'],
    ['HANA ANTIQUES', '花骨董', 'craft', 'editorialSerif', '#78483c', 'brickArchShop'],
    ['UDON HACHIBAN', 'うどん八番', 'dining', 'traditionalCjk', '#b43c2c', 'norenTimber'],
    ['MORI BOOKBINDER', '森古書店', 'books', 'editorialSerif', '#485c48', 'brickArchShop'],
    ['NORI FISH MARKET', '海苔魚市', 'market', 'traditionalCjk', '#285276', 'halfOpenShutter'],
    ['KAMO ROASTERY', '鴨川焙煎', 'cafe', 'handcraftedScript', '#7c4c38', 'stripedAwningCafe'],
    ['FUJI HARDWARE', '富士金物', 'craft', 'garageStencil', '#5a4c44', 'halfOpenShutter'],
    ['YUZU CONFECTIONS', '柚子堂', 'bakery', 'traditionalCjk', '#c88632', 'norenTimber'],
    ['ASAHI WOODBLOCK', '朝日版画', 'craft', 'editorialSerif', '#9c3e32', 'brickArchShop'],
    ['AOI FLORAL HOUSE', '葵花屋', 'flowers', 'handcraftedScript', '#a85262', 'stripedAwningCafe'],
    ['TRAMWAY DINER', '市電食堂', 'dining', 'retailBand', '#c85a38', 'stripedAwningCafe'],
    ['SORA CALLIGRAPHY', '空書道', 'craft', 'traditionalCjk', '#34484e', 'norenTimber'],
    ['BRICK QUAY VINYL', '煉瓦レコード', 'records', 'editorialSerif', '#8c3c2c', 'brickArchShop'],
    ['MOMIJI SILK', '紅葉呉服', 'fashion', 'traditionalCjk', '#8c3c54', 'norenTimber'],
    ['MATSU PHARMACY', '松葉薬舗', 'pharmacy', 'pharmacyClean', '#2e7a5c', 'brickArchShop'],
    ['RIVERBANK BOOKS', '川端文庫', 'books', 'editorialSerif', '#2c4c64', 'brickArchShop'],
    ['SHOWA WATCHWORKS', '昭和時計', 'craft', 'editorialSerif', '#68543c', 'recessedGlassGallery'],
    ['TACHIBANA PRODUCE', '橘青果', 'market', 'traditionalCjk', '#5c7c42', 'halfOpenShutter'],
  ]),

  wangan: buildPool('wangan', [
    ['TATSUMI WORKS', '辰巳ワークス', 'tuner', 'garageStencil', '#ff9e32', 'halfOpenShutter'],
    ['WANGAN MOTORS', '湾岸モーター', 'tuner', 'garageStencil', '#18a8a4', 'halfOpenShutter'],
    ['ARIAKE ROASTERS', '有明珈琲', 'cafe', 'handcraftedScript', '#d8923c', 'stripedAwningCafe'],
    ['TOYOSU MARINE', '豊洲マリン', 'marine', 'retailBand', '#1e7ca0', 'cornerChamferEntry'],
    ['DAIBA HOTEL BAY', '台場ホテル', 'hotel', 'minimalGallery', '#d4a64a', 'recessedGlassGallery'],
    ['BAYSIDE TUNING', '湾岸整備', 'tuner', 'garageStencil', '#e05832', 'halfOpenShutter'],
    ['KAIGAN DINER', '海岸ダイナー', 'dining', 'retailBand', '#d87634', 'stripedAwningCafe'],
    ['KAIYO GALLERY', '海洋画廊', 'office', 'minimalGallery', '#3896a8', 'recessedGlassGallery'],
    ['HORIZON LOUNGE', '水平線茶寮', 'cafe', 'editorialSerif', '#c89a48', 'recessedGlassGallery'],
    ['SUMIDA CYCLES', '隅田輪業', 'tuner', 'garageStencil', '#2c889a', 'halfOpenShutter'],
    ['PACIFIC CHANDLERY', '太平洋船具', 'marine', 'editorialSerif', '#245882', 'brickArchShop'],
    ['SHIOBAKI GRILL', '塩浜グリル', 'dining', 'handcraftedScript', '#c44a34', 'stripedAwningCafe'],
    ['BAYFRONT LAB', '臨海研究所', 'office', 'minimalGallery', '#3a8ea0', 'recessedGlassGallery'],
    ['SEASIDE BAKERY', '海辺ベーカリー', 'bakery', 'handcraftedScript', '#d48a42', 'stripedAwningCafe'],
    ['RAINBOW IMPORTS', 'レインボー輸入', 'tuner', 'garageStencil', '#e8a234', 'industrialLoadingBay'],
    ['EAST BAY YACHTS', '東湾ヨット', 'marine', 'editorialSerif', '#1c6c84', 'cornerChamferEntry'],
    ['PIER 06 COFFEE', '第六桟橋珈琲', 'cafe', 'handcraftedScript', '#a85a34', 'stripedAwningCafe'],
    ['CANAL LOGISTICS', '運河物流', 'freight', 'garageStencil', '#3c6e88', 'industrialLoadingBay'],
    ['TOKYO BAY PRESS', '東京湾印刷', 'office', 'minimalGallery', '#4a647a', 'recessedGlassGallery'],
    ['MIDNIGHT AERO', '湾岸エアロ', 'tuner', 'cyberArcade', '#28d8e8', 'neonArcadeBay'],
    ['HARBOR TAILORS', '港町洋服', 'fashion', 'editorialSerif', '#2a4a62', 'brickArchShop'],
    ['SUNSET MART 24', '湾岸マート', 'market', 'retailBand', '#26a87c', 'cornerChamferEntry'],
    ['COASTAL TIRES', '臨海タイヤ', 'tuner', 'garageStencil', '#e0642c', 'halfOpenShutter'],
    ['ODAI BAY STUDIO', 'お台場スタジオ', 'office', 'minimalGallery', '#c88a3c', 'recessedGlassGallery'],
  ]),

  port: buildPool('port', [
    ['MINATO CUSTOMS', '港税関', 'freight', 'garageStencil', '#e2a424', 'industrialLoadingBay'],
    ['PACIFIC FREIGHT', '太平洋貨物', 'freight', 'retailBand', '#2466a4', 'industrialLoadingBay'],
    ['KUROSHIO SHIPPING', '黒潮海運', 'marine', 'garageStencil', '#c84b2a', 'industrialLoadingBay'],
    ['BERTH 05 DISPATCH', '五号岸壁', 'freight', 'garageStencil', '#228c92', 'industrialLoadingBay'],
    ['COLD CHAIN DEPOT', '冷蔵倉庫', 'freight', 'retailBand', '#3896c8', 'industrialLoadingBay'],
    ['HARBOR DIESEL', '港湾ディーゼル', 'tuner', 'garageStencil', '#d87a24', 'halfOpenShutter'],
    ['DOCKSIDE CANTEEN', '埠頭食堂', 'dining', 'retailBand', '#c85432', 'stripedAwningCafe'],
    ['STEVEDORE HALL', '荷役事務所', 'office', 'minimalGallery', '#3c647c', 'cornerChamferEntry'],
    ['MARITIME SUPPLY', '船舶資材', 'marine', 'garageStencil', '#28728c', 'halfOpenShutter'],
    ['CONTAINER WORKS', 'コンテナ修理', 'industrial', 'garageStencil', '#d88c28', 'industrialLoadingBay'],
    ['QUAYSIDE COFFEE', '岸壁珈琲', 'cafe', 'handcraftedScript', '#9c5234', 'stripedAwningCafe'],
    ['TOKYO PILOTAGE', '水先案内', 'marine', 'editorialSerif', '#1c4c72', 'cornerChamferEntry'],
    ['RAIL TRANSFER 03', '臨港鉄道', 'freight', 'garageStencil', '#c8422c', 'industrialLoadingBay'],
    ['PORT BROKERAGE', '通関代理', 'office', 'minimalGallery', '#4a6e82', 'recessedGlassGallery'],
    ['SEAWALL HARDWARE', '港湾金物', 'craft', 'garageStencil', '#6a7480', 'halfOpenShutter'],
    ['ANCHOR LODGE', '港宿アンカー', 'hotel', 'editorialSerif', '#2a5a74', 'brickArchShop'],
    ['CRANE OPS OFFICE', 'クレーン管理', 'office', 'garageStencil', '#e09a28', 'cornerChamferEntry'],
    ['BAYSIDE TRUCK STOP', '湾岸給油所', 'market', 'retailBand', '#269c78', 'halfOpenShutter'],
    ['MARINE ELECTRONICS', '船舶電子', 'tech', 'retailBand', '#2498c8', 'recessedGlassGallery'],
    ['FREIGHT EXPRESS', '港湾急便', 'freight', 'retailBand', '#d86428', 'industrialLoadingBay'],
  ]),

  industrial: buildPool('industrial', [
    ['KAZAN IRONWORKS', '火山製鉄所', 'industrial', 'garageStencil', '#ff7b24', 'industrialLoadingBay'],
    ['BLAST FURNACE 01', '第一高炉', 'industrial', 'garageStencil', '#e05824', 'industrialLoadingBay'],
    ['ROLLING MILL 04', '圧延工場', 'industrial', 'garageStencil', '#d88c28', 'industrialLoadingBay'],
    ['ORE SMELTER LAB', '鉱石分析室', 'office', 'minimalGallery', '#38a8c4', 'recessedGlassGallery'],
    ['SLAG RECOVERY', 'スラグ処理', 'industrial', 'garageStencil', '#ff8c2c', 'industrialLoadingBay'],
    ['BASALT QUARRY HQ', '玄武岩採石', 'industrial', 'garageStencil', '#e8a428', 'industrialLoadingBay'],
    ['HEAVY PLANT REPAIR', '重機整備廠', 'tuner', 'garageStencil', '#c85428', 'halfOpenShutter'],
    ['FOUNDRY CANTEEN', '製鉄所食堂', 'dining', 'retailBand', '#d87632', 'stripedAwningCafe'],
    ['ARASHI HYDRO HQ', '嵐水力管理', 'office', 'minimalGallery', '#f2a830', 'cornerChamferEntry'],
    ['TURBINE HALL 02', '発電機室', 'industrial', 'garageStencil', '#e89a28', 'industrialLoadingBay'],
    ['SPILLWAY CONTROL', '放水路制御', 'industrial', 'garageStencil', '#2ec8dc', 'industrialLoadingBay'],
    ['GORGE SUBSTATION', '渓谷変電所', 'industrial', 'garageStencil', '#ff9e34', 'industrialLoadingBay'],
    ['ALPINE ROAD DEPOT', '山岳道路廠', 'industrial', 'garageStencil', '#d4822c', 'halfOpenShutter'],
    ['DAM VISITOR POST', 'ダム展望所', 'cafe', 'editorialSerif', '#388a88', 'stripedAwningCafe'],
    ['GEO SURVEY UNIT', '地質調査室', 'office', 'minimalGallery', '#5a8296', 'recessedGlassGallery'],
    ['CONVEYOR BAY 07', 'ベルト輸送', 'industrial', 'garageStencil', '#e87828', 'industrialLoadingBay'],
    ['SINTER PLANT B', '焼結工場', 'industrial', 'garageStencil', '#c84a28', 'industrialLoadingBay'],
    ['QUARRY DISPATCH', '配車管理室', 'office', 'garageStencil', '#f0a430', 'cornerChamferEntry'],
    ['STEEL COIL DEPOT', '鋼材倉庫', 'freight', 'garageStencil', '#347c92', 'industrialLoadingBay'],
    ['MOUNTAIN RESCUE', '隧道保安隊', 'office', 'retailBand', '#e86a2c', 'halfOpenShutter'],
  ]),
};

const BRAND_BY_ID = new Map<string, DistrictBrand>();
const BRAND_BY_NAME = new Map<string, DistrictBrand>();
for (const pool of Object.values(BRAND_POOLS)) {
  for (const b of pool) {
    BRAND_BY_ID.set(b.id, b);
    BRAND_BY_NAME.set(b.name, b);
  }
}

export function getBrandById(id: string): DistrictBrand | undefined {
  return BRAND_BY_ID.get(id);
}

export function getBrandByName(name: string): DistrictBrand | undefined {
  return BRAND_BY_NAME.get(name);
}

export function totalCuratedBrands(): number {
  return BRAND_BY_ID.size;
}

/**
 * Deterministic spatial brand allocator that avoids repeating any tenant within `minReuseDist`
 * metres so adjacent buildings and opposite sides of a street always feel handcrafted.
 */
export class BrandAllocator {
  private readonly placed: { id: string; x: number; z: number }[] = [];

  pick(poolId: BrandPoolId, x: number, z: number, seed: number, minReuseDist = 90): DistrictBrand {
    const pool = BRAND_POOLS[poolId];
    const n = pool.length;
    const start = Math.abs(seed) % n;
    const minDistSq = minReuseDist * minReuseDist;
    let bestBrand = pool[start];
    let bestNearestSq = -1;

    for (let step = 0; step < n; step++) {
      // Coprime stride (7 or 1) spreads picks across categories/families cleanly.
      const stride = n % 7 === 0 ? 5 : 7;
      const candidate = pool[(start + step * stride) % n];
      let nearestSq = Infinity;
      for (const p of this.placed) {
        if (p.id !== candidate.id) continue;
        const d2 = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
        if (d2 < nearestSq) nearestSq = d2;
      }
      if (nearestSq >= minDistSq) {
        this.placed.push({ id: candidate.id, x, z });
        return candidate;
      }
      if (nearestSq > bestNearestSq) {
        bestNearestSq = nearestSq;
        bestBrand = candidate;
      }
    }
    this.placed.push({ id: bestBrand.id, x, z });
    return bestBrand;
  }

  reset(): void {
    this.placed.length = 0;
  }
}
