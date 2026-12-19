import type { Harbour } from '../harbourArt';
import { YOTSUBA_PALETTE as P } from './yotsubaCommon';

// The local origin is the centre of the shop threshold, +X points out to the street.
// Keep the building and its signage identical on Low. Only fittings are optional.
const shops = [
  [P.creamPlaster, P.terracotta, 2, 4], // books and vinyl
  [P.terracotta, P.emeraldShop, 1, 3], // coffee
  [P.slateShadow, P.coralSign, 2, 5], // arcade
  [P.limestoneWarm, P.emeraldShop, 1, 5], // convenience
  [0x93583e, 0x81363a, 1, 3], // noodles
  [P.slateDeep, P.tealAccent, 3, 4], // electronics
  [P.limestoneLight, 0x335378, 3, 5], // offices
  [0xb78056, P.slateDeep, 1, 4], // tea
] as const;

// In placement order, alternating sides of the street. Mix the building types
// independently of the lettering so a block never repeats across the road.
export const tenants = [
  [0, 'Needle Drop', 'LP', '#342136', '#ffc764'],
  [1, 'Kurogane', 'COFFEE', '#104338', '#ffe5b1'],
  [2, 'PIXEL', '遊戯', '#321246', '#ff638f'],
  [3, 'Green Mart', '24', '#087451', '#ffce40'],
  [4, 'そら軒', 'RAMEN', '#a72924', '#fff4d2'],
  [5, 'VOLT', '電気', '#102e47', '#65eeff'],
  [6, 'Atelier 04', '設計', '#ece0c7', '#233755'],
  [7, '森のお茶', 'MORI', '#203b2e', '#edcf86'],
  [1, 'Petal', 'FLOWERS', '#ffddca', '#82364e'],
  [6, 'Forma', '家具', '#263a55', '#ffd475'],
  [3, 'Fruit Club', '青果', '#a53728', '#ffc749'],
  [0, 'Chapter II', '本屋', '#f3daaa', '#683328'],
  [5, 'APEX', '自転車', '#492432', '#ff9942'],
  [4, '八福', 'GYOZA', '#f9cf79', '#81211d'],
  [7, '松月堂', 'SWEETS', '#452540', '#ffdeb7'],
  [2, 'BONUS', 'ゲーム', '#172449', '#9ced62'],
  [0, 'Silver Salt', '写真', '#122d3c', '#ffd779'],
  [3, 'Sun Pantry', '食品', '#24548a', '#f6c358'],
  [4, '海の家', 'SUSHI', '#1c435e', '#fff2c7'],
  [1, 'Brioche', 'BAKERY', '#712a21', '#ffe199'],
  [6, 'Lens Lab', '眼鏡', '#cce9df', '#172556'],
  [5, 'WAVE', '音響', '#282141', '#ff83c8'],
  [2, 'TURBO', '玩具', '#502023', '#ffb53e'],
  [7, '小川', 'SOBA', '#f5ddb4', '#423331'],
  [1, 'Gelato', 'ICE CREAM', '#a6e2d8', '#632c43'],
  [0, 'Paper Bird', '文具', '#293952', '#f8b88b'],
] as const;

export function emitMarketShop(h: Harbour, index: number, width: number, low: boolean): void {
  const [kind, name] = tenants[index];
  const block = Math.floor(index / 8);
  const [base, paint, levels, bays] = shops[kind];
  const wall = block ? [base, 0xb46b53, P.limestoneLight, 0x608387][(block + kind) % 4] : base;
  const accent = block ? parseInt(tenants[index][block === 1 ? 3 : 4].slice(1), 16) : paint;
  const floors = block === 1 && kind !== 4 && kind !== 7 ? levels + 1 : levels;
  const height = 5.9 + floors * 3.1;
  const trim = kind === 4 || kind === 7 ? 0x532f27 : P.charcoalTrim;
  const half = width / 2;
  const pitch = (width - 0.6) / bays;
  const door = (kind + Math.floor(index / 8)) % bays;
  h.box(-3.1, height / 2 + 1.9, 0, 6.2, height - 3.8, width, wall);
  h.box(-3.6, 1.8, 0, 5.2, 4.1, width, trim);
  h.box(-2.6, 0, 0, 7.3, 0.34, width + 0.15, P.trenchConcrete);
  for (let j = 0; j < bays; j++) {
    const z = (j - (bays - 1) / 2) * pitch;
    const entry = j === door;
    const glass = entry ? P.skyDeckGlass : (kind === 6 ? P.concourseGlass : P.warmWindow);
    h.box(entry ? -0.95 : -0.52, 1.97, z, entry ? 0.32 : 1.05, 3.72, pitch - 0.12, trim);
    h.box(entry ? -0.76 : -0.16, 1.85, z, entry ? 0.16 : 0.4, entry ? 3.3 : 2.38, pitch - 0.3, glass);
    if (entry) {
      // Recess the entire door bay and return its two side jambs.
      for (const s of [-1, 1]) h.box(-0.36, 1.94, z + s * (pitch / 2 - 0.08), 0.8, 3.65, 0.16, trim);
      h.box(-0.64, 1.95, z, 0.14, 3.6, 0.1, trim);
      h.box(-0.57, 1.47, z + 0.19, 0.09, 0.6, 0.06, P.brassTrim);
    } else if (kind === 7 || kind === 4) {
      // Timber screens and an open serving counter.
      const count = kind === 7 ? 5 : 2;
      for (let k = 1; k <= count; k++) h.box(0.1, 1.86, z + pitch * (k / (count + 1) - 0.5), 0.12, 2.48, 0.08, trim);
      h.box(0.26, 1.08, z, 0.62, 0.15, pitch, P.brassTrim);
    } else if (kind === 1) {
      h.box(0.28, 0.89, z, 0.58, 0.42, pitch * 0.87, accent);
      for (let k = -2; k <= 2; k++) {
        h.cylinder(0.31, 1.15, z + k * pitch * 0.15, 0.55, 0.34 + (k % 2 ? 0.22 : 0), P.emeraldShop);
      }
    } else if (!low && kind === 6) {
      h.box(0.08, 2.35, z, 0.1, 0.16, pitch - 0.15, P.steelBrushed);
    } else if (name === 'WAVE') {
      // Equalizer bars of varying heights behind a black display panel.
      h.box(0.1, 1.8, z, 0.18, 1.82, pitch - 0.4, trim);
      for (let k = -3; k <= 3; k++) {
        const size = 0.32 + ((k * k + j * 2) % 7) * 0.18;
        h.box(0.2, 1.08 + size / 2, z + k * pitch * 0.1, 0.06, size, pitch * 0.063, accent);
      }
    } else if (name === 'TURBO') {
      // Toy robots in the windows.
      const enamel = j % 2 ? P.coralSign : P.tealAccent;
      h.box(0.11, 1.52, z, 0.26, 0.63, 0.64, enamel);
      h.box(0.12, 2.1, z, 0.25, 0.48, 0.86, trim);
      for (const s of [-1, 1]) {
        h.box(0.25, 2.14, z + 0.2 * s, 0.06, 0.14, 0.18, P.bannerCream);
        h.box(0.1, 1.51, z + 0.46 * s, 0.2, 0.44, 0.18, trim);
        h.box(0.1, 1, z + 0.18 * s, 0.2, 0.42, 0.21, trim);
      }
    } else if (!low && (kind === 2 || kind === 5)) {
      h.box(0.1, 1.72, z, 0.18, 1.36, pitch - 0.5, trim);
      h.box(0.21, 1.72, z, 0.07, 1.12, pitch - 0.67, accent);
      h.box(0.26, 1.81, z, 0.06, 0.76, pitch - 0.84, P.skyDeckGlass);
    } else if (!low) {
      for (const y of [1.1, 2.64]) h.box(0.08, y, z, 0.12, 0.09, pitch - 0.15, trim);
      for (let i = -2; i <= 2; i++) {
        const size = 0.24 + ((index + i + j + 2) % 4) * 0.1;
        h.box(0.08, 1.14 + size / 2, z + i * pitch * 0.14, 0.09, size, pitch * 0.11, i % 2 ? accent : trim);
      }
    }
    for (let level = 0; level < floors; level++) {
      const y = 7.25 + level * 3.1;
      h.box(0.03, y, z, 0.18, 2.22, pitch * 0.82, trim);
      h.box(0.13, y, z, 0.08, 1.89, pitch * 0.72, (index + j + level) % 7 ? P.concourseGlass : P.warmWindow);
      if (kind === 6 || kind === 5) {
        h.box(0.19, y + 0.36, z, 0.14, 0.12, pitch, P.steelBrushed);
      } else if (kind === 1 || kind === 7) {
        for (const s of [-1, 1]) h.box(0.19, y, z + s * pitch * 0.34, 0.2, 2.2, pitch * 0.19, accent);
      } else h.box(0.18, y, z, 0.11, 2.02, 0.09, trim);
      h.box(0.21, y - 1.12, z, 0.52, 0.14, pitch * 0.9, P.copingStone);
    }
  }
  for (const s of [-1, 1]) {
    h.box(-0.43, 2, s * (half - 0.17), 1.2, 4, 0.34, wall);
    h.box(-3, 7.3, s * half, 3.9, 1.8, 0.14, trim);
    h.box(-3, 7.3, s * (half + 0.08), 3.55, 1.55, 0.09, P.skyDeckGlass);
    if (!low) h.cylinder(0.16, height / 2, s * (half - 0.12), 0.13, height, P.steelBrushed);
  }
  if (!low && floors > 1) {
    const z = half - 1.88;
    h.box(0.44, 9.16, z, 0.98, 0.96, 1.6, P.steelLight);
    for (let j = 0; j < 4; j++) h.box(0.96, 8.89 + 0.17 * j, z, 0.1, 0.08, 1.33, P.steelDark);
    if (kind === 0 || kind === 5) {
      h.box(0.63, 6.09, 0, 1.48, 0.18, width - 2, P.trenchDark);
      h.box(1.3, 7.08, 0, 0.1, 0.12, width - 2, trim);
      for (let j = -6; j <= 6; j++) h.box(1.3, 6.58, j * (width - 2) / 12, 0.07, 1.02, 0.08, trim);
    }
  }
  h.box(-3.1, height, 0, 6.72, 0.27, width + 0.42, trim);
  if (kind === 7 || kind === 4) {
    for (const s of [-1, 1]) h.beam([-3, height + 1.6, 0], [-3 + s * 3.58, height, 0], 0.28, trim, width + 0.55);
    h.box(-3, height + 1.6, 0, 0.38, 0.36, width + 0.7, P.steelBrushed);
  } else {
    h.box(-3.6, height + 0.81, 1, 2.4, 1.6, 3.1, P.steelLight);
    if (!low) for (let i = 0; i < 4; i++) h.box(-2.38, height + 0.46 + i * 0.26, 1, 0.12, 0.13, 2.7, trim);
  }
  const label = 'MARKET_SHOP_' + index;
  const span = width * [0.8, 0.62, 0.93, 0.98, 0.51, 0.76, 0.68, 0.44][kind];
  const rise = [1.55, 1.72, 2.02, 1.33, 1.86, 1.54, 1.28, 1.73][kind];
  const offset = (kind === 6 || kind === 5) ? (width - span) * 0.34 : 0;
  const depth = kind === 2 ? 0.83 : 0.34;
  h.box(depth / 2 - 0.04, 5.02, offset, depth, rise + 0.16, span + 0.18, trim);
  h.panel(depth - 0.02, 5.02, offset, span, rise, label, 0xffffff, Math.PI / 2);
  if (kind === 2) {
    for (let j = -8; j <= 8; j++) h.box(0.78, 4.02, j * span / 17, 0.12, 0.13, 0.26, j % 2 ? P.bannerCream : accent);
  } else if (kind === 7 || kind === 4) {
    for (const s of [-1, 1]) for (let j = 0; j < 6; j++) {
      h.box(0.1, 5, s * (span / 2 + 0.33 + j * 0.32), 0.23, 1.8, 0.15, trim);
    }
  }
  const slope = kind === 1 || kind === 7;
  const reach = [1.45, 1.9, 1.5, 1.7, 1.6, 1.2, 1, 1.85][kind];
  const strips = kind === 1 ? [15, 9, 19, 11][block] : kind === 6 ? bays : 1;
  for (let i = 0; i < strips; i++) {
    const z = width * ((i + 0.5) / strips - 0.5);
    h.beam([0, 4.06, z], [reach, slope ? 3.43 : 3.89, z], 0.19, kind === 6 ? P.skyDeckGlass : i % 2 ? P.bannerCream : accent, width / strips - (kind === 6 ? 0.08 : 0));
  }
  h.box(reach, slope ? 3.3 : 3.75, 0, 0.14, 0.28, width, accent);
  if (kind === 4 || kind === 7) {
    for (let i = -4; i <= 4; i++) {
      h.box(0.56, 3.12, i * width / 10, 0.07, 1.05, width * 0.092, accent);
      if (!low) h.box(0.61, 3.13, i * width / 10, 0.05, 0.42, 0.1, P.bannerCream);
    }
    for (const s of [-1, 1]) {
      h.cylinder(1, 3.12, s * (half - 0.48), 0.57, 0.92, P.coralSign);
      h.cylinder(1, 3.7, s * (half - 0.48), 0.16, 0.4, trim);
    }
  } else if (kind % 2 === 0 || kind === 5) {
    const z = (block % 2 ? 1 : -1) * (half - 0.52);
    h.box(0.95, 6.83, z, 1.94, 3.28, 0.42, trim);
    h.panel(0.96, 6.83, z - 0.23, 1.72, 3.06, 'BLADE_' + index, 0xffffff, Math.PI);
    h.panel(0.96, 6.83, z + 0.23, 1.72, 3.06, 'BLADE_' + index);
  }
  if (!low && (kind === 3 || kind === 5)) {
    h.box(0.51, 1.16, half - 1, 0.9, 2, 1.3, P.coralSign);
    h.box(0.98, 1.55, half - 1, 0.08, 0.88, 1.1, P.bannerCream);
    h.box(0.98, 0.53, half - 1, 0.08, 0.24, 0.85, trim);
    for (let j = -2; j <= 2; j++) h.box(1.04, 1.57, half - 1 + j * 0.2, 0.08, 0.46, 0.13, j % 2 ? accent : P.coralSign);
  }
}
