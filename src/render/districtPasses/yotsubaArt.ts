// Procedural canvas texture atlas for Course 5 ("Yotsuba Metro Circuit", `c5-yotsuba-metro`):
// - Start/Finish Yotsuba Central Concourse board
// - 3D-stacked split J1 portal signage ('UPPER SKY-DECK' vs 'LOWER TRENCH')
// - Warm ivory & gilded Roman numeral Clock Tower dial
// - Central Station, Golden Skybridge, Metro Exit & early-evening storefront signs
// Node-safe: returns null when `document` is unavailable.
import * as THREE from 'three';

type Pen = CanvasRenderingContext2D;

function drawClockDial(c: Pen): void {
  c.fillStyle = '#2e241b';
  c.fillRect(0, 0, 512, 256);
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
  // Golden-hour clock hands set to ~4:42 PM
  c.strokeStyle = '#201812';
  c.lineCap = 'round';
  c.lineWidth = 9;
  c.beginPath();
  c.moveTo(cx, cy);
  c.lineTo(cx + 42, cy + 44);
  c.stroke();
  c.lineWidth = 6;
  c.beginPath();
  c.moveTo(cx, cy);
  c.lineTo(cx - 72, cy + 46);
  c.stroke();
  c.fillStyle = '#d99e32';
  c.beginPath();
  c.arc(cx, cy, 10, 0, Math.PI * 2);
  c.fill();
}

function drawYotsubaTile(c: Pen, label: string): void {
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

  // Market shop fascias (`MARKET_SHOP_A`, `MARKET_SHOP_B`, `MARKET_SHOP_C`)
  const shopStyles: Record<string, [string, string, string, string]> = {
    MARKET_SHOP_A: ['#2a1d17', '#ffb347', 'YOTSUBA BOOKS & VINYL', 'レコード ・ 書店  2F'],
    MARKET_SHOP_B: ['#142833', '#2ed8d8', 'KUROGANE ESPRESSO', '焙煎珈琲  OPEN 23:00'],
    MARKET_SHOP_C: ['#2e161d', '#ff7b6b', 'ARCADE MOTO PARTS', '純正チューニング工房'],
  };
  const [bg, fg, title, sub] = shopStyles[label] ?? ['#1d2633', '#f0b844', label, 'YOTSUBA WARD'];
  c.fillStyle = bg;
  c.fillRect(0, 0, 512, 256);
  c.fillStyle = fg;
  c.fillRect(0, 0, 512, 14);
  c.fillRect(0, 242, 512, 14);
  c.fillStyle = '#fff4de';
  c.textAlign = 'center';
  c.font = '900 42px Arial';
  c.fillText(title, 256, 118, 464);
  c.fillStyle = fg;
  c.font = 'bold 28px monospace';
  c.fillText(sub, 256, 184, 464);
  c.textAlign = 'start';
}

const atlasCache = new Map<string, { map: THREE.CanvasTexture; refs: number }>();

export function yotsubaAtlasRows(tileCount: number): number {
  return Math.max(8, Math.ceil(tileCount / 4));
}

/** Acquires a reference-counted canvas texture atlas for Yotsuba Metro signage and clock dials. */
export function acquireYotsubaAtlas(tiles: readonly string[]): { map: THREE.CanvasTexture; release: () => void } | null {
  if (typeof document === 'undefined') return null;
  const key = tiles.join('\0');
  let entry = atlasCache.get(key);
  if (!entry) {
    const rows = yotsubaAtlasRows(tiles.length);
    const canvas = document.createElement('canvas');
    canvas.width = 2048;
    canvas.height = rows * 256;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    tiles.forEach((label, i) => {
      ctx.save();
      ctx.translate((i % 4) * 512, Math.floor(i / 4) * 256);
      drawYotsubaTile(ctx, label);
      ctx.restore();
    });
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    entry = { map, refs: 0 };
    atlasCache.set(key, entry);
  }
  entry.refs++;
  let released = false;
  return {
    map: entry.map,
    release: () => {
      if (released) return;
      released = true;
      entry!.refs--;
      if (entry!.refs <= 0) {
        entry!.map.dispose();
        atlasCache.delete(key);
      }
    },
  };
}
