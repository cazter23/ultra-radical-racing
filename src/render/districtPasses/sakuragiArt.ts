// Procedural canvas texture atlas for Course 7 ("Sakuragi Old Town & Canal", `c7-sakuragi-canal`):
// - Start/Finish Tram Avenue arch board (`SAKURAGI_START`)
// - Dual legalSplit portals (`MARKET_LEFT`/`MARKET_RIGHT` & `CANAL_LEFT`/`CANAL_RIGHT`)
// - Red-Brick Tram Depot fascia (`TRAM_DEPOT`), heritage archway clock dial (`CLOCK_DIAL`)
// - Sakuragi Drawbridge fascia (`DRAWBRIDGE`), Old-Town market shops & brick warehouse signs
// Zero Shinkai copy. Node-safe: returns null when `document` is unavailable.
import * as THREE from 'three';

type Pen = CanvasRenderingContext2D;

function drawClockDial(c: Pen): void {
  c.fillStyle = '#3b241c';
  c.fillRect(0, 0, 512, 256);
  const cx = 256;
  const cy = 128;
  const r = 112;
  c.fillStyle = '#5ca194';
  c.beginPath();
  c.arc(cx, cy, r + 10, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#fbf4e2';
  c.beginPath();
  c.arc(cx, cy, r, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = '#2b241e';
  c.lineWidth = 4;
  c.beginPath();
  c.arc(cx, cy, r - 12, 0, Math.PI * 2);
  c.stroke();

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const inner = i % 3 === 0 ? r - 30 : r - 22;
    c.lineWidth = i % 3 === 0 ? 7 : 4;
    c.beginPath();
    c.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    c.lineTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6));
    c.stroke();
  }
  // Daylight clock hands set to ~10:12 AM
  c.strokeStyle = '#1f262c';
  c.lineCap = 'round';
  c.lineWidth = 9;
  c.beginPath();
  c.moveTo(cx, cy);
  c.lineTo(cx - 56, cy - 30);
  c.stroke();
  c.lineWidth = 6;
  c.beginPath();
  c.moveTo(cx, cy);
  c.lineTo(cx + 58, cy - 58);
  c.stroke();
  c.fillStyle = '#c96242';
  c.beginPath();
  c.arc(cx, cy, 10, 0, Math.PI * 2);
  c.fill();
}

function drawBanner(c: Pen, bg: string, bar: string, title: string, titleCol: string, sub: string, subCol: string): void {
  c.fillStyle = bg;
  c.fillRect(0, 0, 512, 256);
  c.fillStyle = bar;
  c.fillRect(0, 0, 512, 18);
  c.fillRect(0, 238, 512, 18);
  c.strokeStyle = bar;
  c.lineWidth = 4;
  c.strokeRect(14, 28, 484, 200);
  c.fillStyle = titleCol;
  c.textAlign = 'center';
  c.font = '900 48px Arial';
  c.fillText(title, 256, 118, 456);
  c.fillStyle = subCol;
  c.font = 'bold 27px monospace';
  c.fillText(sub, 256, 182, 456);
  c.textAlign = 'start';
}

function drawSakuragiTile(c: Pen, label: string): void {
  if (!label) {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 512, 256);
    return;
  }
  if (label === 'CLOCK_DIAL') {
    drawClockDial(c);
    return;
  }
  const tiles: Record<string, [string, string, string, string, string, string]> = {
    SAKURAGI_START: ['#1e2b33', '#ff785a', 'SAKURAGI OLD TOWN', '#fff6e3', 'TRAM AVENUE  //  桜木旧市街', '#3ce0cf'],
    MARKET_LEFT: ['#0f3033', '#22c9b8', '<<< CANAL BANK', '#7ef5e8', '14M WIDE SEAWALL  //  OPEN SWEEP', '#fff5e0'],
    MARKET_RIGHT: ['#361b17', '#ff785a', 'MARKET ARCADE >>>', '#ffad96', '11.5M COVERED SHOPS  //  SHORT ARC', '#fff5e0'],
    CANAL_LEFT: ['#132738', '#22c9b8', '<<< CANAL UNDERPASS', '#7ef5e8', '-4.5M LOCK TUNNEL  //  SMOOTH LINE', '#fff5e0'],
    CANAL_RIGHT: ['#2e2214', '#f0b844', 'TRUSS OVERPASS >>>', '#ffe08a', '+9.0M STEEL BRIDGE  //  SHORT ARC', '#fff5e0'],
    TRAM_DEPOT: ['#3b1c17', '#d9a03b', 'SAKURAGI TRAM DEPOT', '#fbf2df', 'EST. 1924  //  桜木市電庫', '#5ee0d0'],
    DRAWBRIDGE: ['#172e30', '#ff785a', 'SAKURAGI DRAWBRIDGE', '#fff4df', 'CANAL BASIN  //  BASCULE SPAN', '#69ebe0'],
    WAREHOUSE: ['#331915', '#e08b4f', 'BRICK WAREHOUSE 04', '#fff2dc', 'CANAL QUAY  //  赤煉瓦倉庫', '#ffd699'],
    SHOP_A: ['#2f1b18', '#ff785a', 'SAKURAGI TEA HOUSE', '#fff5e4', '甘味処 ・ 抹茶  OPEN 09:00', '#ffb39e'],
    SHOP_B: ['#122e30', '#22c9b8', 'CANAL COFFEE ROAST', '#fff5e4', '運河焙煎珈琲  TERRACE 2F', '#7cf2e6'],
    SHOP_C: ['#292218', '#e8aa42', 'OLD TOWN VINYL & ART', '#fff5e4', '昭和レコード ・ 古書店', '#ffd98a'],
  };
  const spec = tiles[label] ?? ['#202c36', '#ff785a', label, '#fff5e4', 'SAKURAGI WARD', '#22c9b8'];
  drawBanner(c, ...spec);
}

const atlasCache = new Map<string, { map: THREE.CanvasTexture; refs: number }>();

export function sakuragiAtlasRows(tileCount: number): number {
  return Math.max(8, Math.ceil(tileCount / 4));
}

/** Acquires a reference-counted canvas texture atlas for Sakuragi signage and clock dials. */
export function acquireSakuragiAtlas(tiles: readonly string[]): { map: THREE.CanvasTexture; release: () => void } | null {
  if (typeof document === 'undefined') return null;
  const key = tiles.join('\0');
  let entry = atlasCache.get(key);
  if (!entry) {
    const rows = sakuragiAtlasRows(tiles.length);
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
      drawSakuragiTile(ctx, label);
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
