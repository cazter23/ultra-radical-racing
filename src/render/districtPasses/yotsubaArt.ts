import { isStreetTile, paintStreetTile } from './streetFacades';
// Procedural canvas texture atlas for Course 5 ("Yotsuba Metro Circuit", `c5-yotsuba-metro`):
// - Start/Finish Yotsuba Central Concourse board
// - 3D-stacked split J1 portal signage ('UPPER SKY-DECK' vs 'LOWER TRENCH')
// - Warm ivory & gilded Roman numeral Clock Tower dial
// - Central Station, Golden Skybridge, Metro Exit & early-evening storefront signs
// Node-safe: returns null when `document` is unavailable.
import { createAtlasCache } from '../circuitKitHelpers';
import { tenants } from './yotsubaShops';

type Pen = CanvasRenderingContext2D;

const STATION_LABELS: Readonly<Record<string, string>> = {
  STATION_CONCOURSE: 'M 01   四葉駅',
  STATION_TICKETS: '改札    TICKETS & GATES',
  STATION_EAST_EXIT: '東口    EAST EXIT',
  STATION_STAIRS: '地下連絡口    STATION UNDERPASS',
  STATION_ARCADE: '駅構内売店    PLATFORM KIOSK',
};

function drawStationDetail(c: Pen, label: string): boolean {
  const stationLabel = STATION_LABELS[label];
  if (stationLabel) {
    c.fillStyle = label === 'STATION_EAST_EXIT' ? '#a4bdc7' : '#c99b38';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#26343e';
    c.fillRect(0, 165, 512, 91);
    c.font = 'bold 52px sans-serif';
    c.fillText(stationLabel, 22, 115, 468);
    c.fillStyle = '#f9edd3';
    c.font = 'bold 32px sans-serif';
    c.fillText('YOTSUBA METRO', 22, 221, 465);
    return true;
  }
  if (label === 'FARE_LOBBY' || label === 'EAST_LOBBY') {
    const fare = label === 'FARE_LOBBY';
    c.fillStyle = '#26343e';
    c.fillRect(0, 0, 512, 256);
    for (const x of [13, 179, 345]) {
      c.fillStyle = fare ? '#9d8a6c' : '#587a8b';
      c.fillRect(x, 10, 154, 208);
      c.fillStyle = fare ? '#d5c29c' : '#a4c5c9';
      c.fillRect(x + 11, 19, 132, 14);
      c.fillStyle = fare ? '#51594f' : '#355363';
      c.fillRect(x + 13, 86, 128, 104);
      c.fillStyle = fare ? '#6c6456' : '#4f6775';
      c.fillRect(x + 19, 169, 118, 49);
      c.fillStyle = fare ? '#cab788' : '#8aaab7';
      c.fillRect(x + 29, 48, 98, 8);
      c.fillRect(x + 39, 65, 78, 5);
    }
    c.fillStyle = fare ? '#b6a587' : '#6e8993';
    c.fillRect(0, 218, 512, 12);
    return true;
  }
  if (label === 'METRO_MAP') {
    c.fillStyle = '#eee6d0';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#283844';
    c.fillRect(0, 0, 512, 38);
    c.fillStyle = '#f2cb6d';
    c.font = 'bold 23px sans-serif';
    c.fillText('四葉メトロ   YOTSUBA METRO', 24, 28, 462);
    for (const [color, y] of [['#bb8c30', 96], ['#25867f', 146], ['#b75540', 197]] as const) {
      c.fillStyle = color;
      c.fillRect(41, y, 433, 7);
      for (const x of [72, 160, 246, 329, 432]) c.fillRect(x, y - 6, 13, 19);
    }
    c.fillStyle = '#283844';
    c.fillRect(246, 85, 13, 131);
    c.font = 'bold 16px sans-serif';
    c.fillText('M 01   CENTRAL', 271, 229);
    return true;
  }
  if (label === 'VENDING_FRONT') {
    c.fillStyle = '#c8d2d6';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#26343e';
    c.fillRect(20, 26, 456, 166);
    for (let y = 42; y < 150; y += 33) {
      c.fillStyle = '#f2eee1';
      c.fillRect(40, y, 365, 29);
      for (let i = 0; i < 9; i++) {
        c.fillStyle = ['#278c9a', '#b6573e', '#408464', '#b79537'][(i + y) % 4];
        c.fillRect(48 + i * 39, y + 4, 22, 18);
        c.fillRect(54 + i * 39, y + 1, 10, 5);
      }
    }
    c.fillStyle = '#39a8ba';
    c.fillRect(434, 84, 21, 27);
    c.fillStyle = '#283844';
    c.fillRect(125, 211, 243, 25);
    return true;
  }
  if (label === 'METRO_SHUTTER') {
    c.fillStyle = '#778692';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#3d4b57';
    for (let y = 5; y < 256; y += 10) c.fillRect(0, y, 512, 2);
    c.fillStyle = '#d2ba78';
    c.fillRect(205, 84, 102, 58);
    c.fillStyle = '#283844';
    c.font = 'bold 16px sans-serif';
    c.fillText('準備中', 228, 118, 57);
    return true;
  }
  return false;
}

function drawClockDial(c: Pen): void {
  c.fillStyle = '#2e241b';
  c.fillRect(0, 0, 512, 256);
  // The square dial uses a 2:1 atlas cell.
  c.translate(-256, 0);
  c.scale(2, 1);
  const cx = 256;
  const cy = 128;
  const r = 112;
  // Gilded brass outer bezel + warm ivory backlit dial face
  c.fillStyle = '#d99e32';
  c.beginPath();
  c.arc(cx, cy, r + 10, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#fff3d4';
  c.beginPath();
  c.arc(cx, cy, r, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = '#3d2a16';
  c.lineWidth = 4;
  c.beginPath();
  c.arc(cx, cy, r - 12, 0, Math.PI * 2);
  c.stroke();

  // Hour tick bars around the face
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const inner = i % 3 === 0 ? r - 30 : r - 22;
    c.lineWidth = i % 3 === 0 ? 7 : 4;
    c.beginPath();
    c.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    c.lineTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6));
    c.stroke();
  }
  // Hands are raised steel geometry on the four faces.
  c.fillStyle = '#d99e32';
  c.beginPath();
  c.arc(cx, cy, 10, 0, Math.PI * 2);
  c.fill();
}

function drawYotsubaTile(c: Pen, label: string): void {
  if (isStreetTile(label)) return paintStreetTile(c, label);
  if (!label) {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 512, 256);
    return;
  }

  if (label === 'CLOCK_DIAL') {
    drawClockDial(c);
    return;
  }

  if (label === 'YOTSUBA_START') {
    c.fillStyle = '#182433';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#f0b844';
    c.fillRect(0, 0, 512, 18);
    c.fillRect(0, 238, 512, 18);
    c.fillStyle = '#fff3d6';
    c.textAlign = 'center';
    c.font = 'italic 900 54px Arial';
    c.fillText('YOTSUBA METRO', 256, 118, 468);
    c.fillStyle = '#2ed8d8';
    c.font = 'bold 28px monospace';
    c.fillText('CENTRAL CONCOURSE  //  四葉メトロ', 256, 186, 468);
    c.textAlign = 'start';
    return;
  }

  if (label === 'SPLIT_UPPER') {
    c.fillStyle = '#0e2836';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#2ed8d8';
    c.fillRect(0, 0, 512, 20);
    c.fillRect(0, 236, 512, 20);
    c.strokeStyle = '#6cf4f0';
    c.lineWidth = 5;
    c.strokeRect(16, 30, 480, 196);
    c.fillStyle = '#8ef8f5';
    c.textAlign = 'center';
    c.font = '900 52px Arial';
    c.fillText('<<< UPPER SKY-DECK', 256, 116, 456);
    c.fillStyle = '#fff4da';
    c.font = 'bold 29px monospace';
    c.fillText('+4.5M ELEVATED  //  SHORTER ARC', 256, 182, 456);
    c.textAlign = 'start';
    return;
  }

  if (label === 'SPLIT_LOWER') {
    c.fillStyle = '#281d10';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#f0b844';
    c.fillRect(0, 0, 512, 20);
    c.fillRect(0, 236, 512, 20);
    c.strokeStyle = '#ffcb6b';
    c.lineWidth = 5;
    c.strokeRect(16, 30, 480, 196);
    c.fillStyle = '#ffcf6e';
    c.textAlign = 'center';
    c.font = '900 52px Arial';
    c.fillText('LOWER TRENCH >>>', 256, 116, 456);
    c.fillStyle = '#fff3dc';
    c.font = 'bold 29px monospace';
    c.fillText('-6.0M RAIL CUTTING  //  FAST SWEEP', 256, 182, 456);
    c.textAlign = 'start';
    return;
  }

  if (label === 'STATION_CENTRAL') {
    c.fillStyle = '#1d2734';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#d99e32';
    c.fillRect(14, 16, 484, 14);
    c.fillRect(14, 226, 484, 14);
    c.fillStyle = '#fff1d1';
    c.textAlign = 'center';
    c.font = '900 50px Arial';
    c.fillText('YOTSUBA CENTRAL', 256, 118, 456);
    c.fillStyle = '#f0b844';
    c.font = 'bold 28px monospace';
    c.fillText('STATION SQUARE  //  EXIT 03', 256, 180, 456);
    c.textAlign = 'start';
    return;
  }

  if (label === 'GOLDEN_SKYBRIDGE') {
    c.fillStyle = '#1b2638';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#f0b844';
    c.fillRect(0, 0, 512, 16);
    c.fillRect(0, 240, 512, 16);
    c.fillStyle = '#ffe59c';
    c.textAlign = 'center';
    c.font = 'italic 900 48px Arial';
    c.fillText('GOLDEN SKYBRIDGE', 256, 118, 456);
    c.fillStyle = '#8ef2ec';
    c.font = 'bold 26px monospace';
    c.fillText('CLOCK PLAZA OVERPASS  //  Y=+8M', 256, 180, 456);
    c.textAlign = 'start';
    return;
  }

  if (label === 'METRO_EXIT') {
    c.fillStyle = '#162825';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#2ed8d8';
    c.fillRect(0, 218, 512, 18);
    c.fillStyle = '#fff5dc';
    c.textAlign = 'center';
    c.font = '900 56px monospace';
    c.fillText('M  TRENCH CUT', 256, 134, 456);
    c.fillStyle = '#ffcf6e';
    c.font = 'bold 26px monospace';
    c.fillText('LINE 02 EASTBOUND  //  NO ENTRY', 256, 186, 456);
    c.textAlign = 'start';
    return;
  }

  if (drawStationDetail(c, label)) return;
  const blade = label.startsWith('BLADE_');
  const index = Number(label.slice(blade ? 'BLADE_'.length : 'MARKET_SHOP_'.length));
  paintShop(c, index, blade);
}

// Draw in the proportions of the physical sign, then fit the 512 x 256 atlas cell.
function paintShop(c: Pen, index: number, blade: boolean): void {
  const [kind, name, mark, paper, ink] = tenants[index];
  c.fillStyle = paper;
  c.fillRect(0, 0, 512, 256);
  const width = blade ? 58 : [560, 400, 510, 800, 300, 540, 560, 280][kind];
  c.scale(512 / width, 2.56);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = c.strokeStyle = ink;
  const mid = width / 2;
  const serif = 'Georgia, "Yu Mincho", serif';
  const heavy = '"Arial Black", Impact, sans-serif';
  if (blade) {
    c.lineWidth = 1.5;
    c.strokeRect(4, 5, 50, 90);
    if (kind === 2) {
      c.fillStyle = '#ffefd1';
      c.font = '900 22px monospace';
      c.fillText(name === 'PIXEL' ? '1UP' : name === 'BONUS' ? 'x2' : 'TOY', 29, 29, 45);
      c.fillStyle = ink;
      const pixels = name === 'PIXEL' ? ['0110110','1111111','1111111','0111110','0011100','0001000']
        : name === 'BONUS' ? ['0011100','0101010','1001001','1001001','0101010','0011100']
        : ['0001000','0111110','1101011','1111111','0101010','0111110'];
      for (const [i, row] of pixels.entries()) {
        for (let j = 0; j < row.length; j++) if (row[j] === '1') c.fillRect(8 + j * 6, 47 + i * 6, 6, 6);
      }
    } else {
      c.font = 'bold 35px ' + (kind === 0 ? serif : heavy);
      for (let i = 0; i < mark.length; i++) c.fillText(mark[i], 29, 13 + (i + 0.5) * 76 / mark.length, 43);
    }
    return;
  }
  switch (kind) {
    case 0:
      c.lineWidth = 2;
      c.strokeRect(11, 8, 538, 84);
      c.strokeRect(16, 13, 528, 74);
      c.font = 'bold 65px ' + serif;
      c.fillText(name, mid, 53, 490);
      break;
    case 1:
      c.font = 'italic bold 68px "Brush Script MT", Georgia, cursive';
      c.fillText(name, mid, 41, 360);
      c.font = 'bold 19px sans-serif';
      c.fillText(mark.split('').join('  '), mid, 80, 320);
      break;
    case 2:
      if (name === 'TURBO') {
        for (const y of [14, 76]) for (let x = 16; x < 496; x += 20) {
          c.fillRect(x, y, 10, 10);
          c.fillRect(x + 10, y + 10, 10, 10);
        }
        c.fillStyle = '#fff3bc';
        c.font = 'italic 900 66px ' + heavy;
        c.fillText(name, mid, 56, 332);
        break;
      }
      for (const x of [24, 426]) for (let i = 0; i < 4; i++) {
        c.fillRect(x + 15 * i, 24 + 12 * i, 15, 28);
      }
      c.font = name === 'BONUS' ? 'bold 91px Georgia, serif' : '900 94px monospace';
      c.fillText(name, mid + 5, 58, 320);
      c.fillStyle = '#fff5bb';
      c.fillText(name, mid, 51, 320);
      break;
    case 3:
      for (const y of [6, 84]) c.fillRect(0, y, width, 10);
      c.beginPath();
      c.arc(104, 50, 31, 0, 2 * Math.PI);
      c.fill();
      c.fillStyle = paper;
      c.font = 'bold 36px sans-serif';
      c.fillText(mark, 104, 52, 52);
      c.fillStyle = '#fffcef';
      c.font = '900 76px ' + heavy;
      c.fillText(name, 447, 54, 560);
      break;
    case 4:
    case 7:
      c.font = 'bold 72px "Yu Mincho", "Noto Serif CJK JP", serif';
      c.fillText(name, mid - 24, 54, width - 94);
      c.fillStyle = kind === 4 ? '#31171c' : '#bc4032';
      c.fillRect(width - 64, 18, 54, 64);
      c.fillStyle = '#ffe4b2';
      c.font = 'bold 21px sans-serif';
      c.fillText(mark, width - 37, 51, 49);
      break;
    case 5:
      if (name === 'WAVE') {
        c.font = 'italic 900 83px ' + heavy;
        c.fillText('W A V E', mid, 42, 450);
        c.lineWidth = 6;
        c.beginPath();
        for (let x = 27; x <= 513; x++) c.lineTo(x, 84 + 6 * Math.sin(x / 15));
        c.stroke();
        break;
      }
      c.fill(new Path2D('M75 9 L32 57 H62 L46 95 L114 37 H80 L99 9 Z'));
      c.font = 'italic 900 94px ' + heavy;
      c.fillText(name.split('').join(' '), 320, 55, 380);
      c.fillRect(121, 87, 372, 5);
      break;
    case 6:
      c.lineWidth = 5;
      c.strokeRect(27, 18, 58, 58);
      c.strokeRect(42, 29, 58, 58);
      c.font = '300 61px "Segoe UI", sans-serif';
      c.fillText(name, 329, 51, 412);
      break;
  }
}

export function yotsubaAtlasRows(tileCount: number): number {
  return Math.max(8, Math.ceil(tileCount / 4));
}

/** Acquires a reference-counted canvas texture atlas for Yotsuba Metro signage and clock dials. */
export const acquireYotsubaAtlas = createAtlasCache(
  drawYotsubaTile,
  yotsubaAtlasRows,
  {
    keySeparator: '\0',
    anisotropy: 8,
    fillBackground: '#ffffff',
    clipTiles: true,
  },
);
