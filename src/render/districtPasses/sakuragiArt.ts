import { isStreetTile, paintStreetTile } from './streetFacades';
import { paintCircuitPortal } from '../signTypography';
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

function drawBanner(c: Pen, _bg: string, bar: string, title: string, _titleCol: string, sub: string, _subCol: string): void {
  paintCircuitPortal(c, { theme: 'heritageBronze', title, subtitle: sub, accent: bar });
}

// Painted timber, split noren, inset plaster lettering and framed paper signs.
// The window grid and sign belong to the same tenant on each elevation.
const merchants=[
  ['桜木茶舗','SAKURAGI TEA','#385749'],['珈琲','CANAL COFFEE','#763b28'],
  ['音楽堂','VINYL & ART','#274260'],['古書店','SAKURA BOOKS','#804737'],
  ['魚市','NORI FISH','#254462'],['青果','MORI FRUIT','#557449'],
  ['うどん','UDON 88','#a53626'],['柚子堂','YUZU BAKERY','#c07a32'],
  ['呉服店','SILK HOUSE','#7a465e'],['陶器','RIVER POTTERY','#326e76'],
  ['旅館','KURA INN','#4a3430'],['花屋','AOI FLOWERS','#97575a'],
] as const;

function heritage(c:Pen,label:string) {
  const [kind,id]=label.split('_');
  const n=Number(id), [jp,en,dye]=merchants[n%merchants.length];
  const timber=['#42291f','#693c2b','#292327','#56362d'][n%4];
  const paper='#f6e3b5';
  const rect=(x:number,y:number,w:number,h:number,col:string)=>{
    c.fillStyle=col; c.fillRect(x,y,w,h);
  };
  const text=(t:string,x:number,y:number,w:number,size:number,col:string,serif=true)=>{
    c.fillStyle=col;
    c.textAlign='center';
    c.font='bold '+size+'px '+(serif ? '"Yu Mincho",serif' : '"Yu Gothic",sans-serif');
    c.fillText(t,x,y,w);
  };
  rect(0,0,512,256,timber);
  if (kind==='UPPER' || kind==='FRONT') {
    const upper=kind==='UPPER', bays=upper ? 3+n%3 : 6;
    const w=492/bays;
    rect(4,8,504,239,upper ? ['#d8c5a8','#e8dbbf','#795746','#434149'][n%4] : timber);
    for (let j=0;j<bays;j++) {
      const x=10+j*w, gap=upper && n%2 ? w*0.15 : 3;
      const pane=upper ? 34 : 65;
      rect(x+gap,pane,w-gap*2,169,timber);
      rect(x+gap+5,pane+7,w-gap*2-10,146,(j+n)%3 ? '#61504a' : '#b68a5e');
      if (n%4===0 || (!upper && j===2)) rect(x+gap+6,pane+7,w-gap*2-12,144,paper);
      const count=n%3===1 ? 8 : 4;
      for (let k=1;k<count;k++) rect(x+gap+(w-2*gap)*k/count,pane,3,160,timber);
      for (const y of [43,104,145]) rect(x+gap,pane+y,w-2*gap,4,timber);
      if (!upper && n%3!==0) {
        rect(x+1,13,w-3,76+(j%2)*8,dye);
        text(jp[j%jp.length],x+w/2,70,w-14,42,paper);
      }
    }
    if (upper) {
      rect(0,201,512,8,timber);
      rect(0,235,512,12,timber);
      for (let j=10;j<510;j+=13) rect(j,198,5,43,timber);
    } else if (n%3===0) text(en,256,56,410,46,paper);
    return;
  }
  switch (n%4) {
    case 0:
      for (let y=8;y<250;y+=11) rect(5,y,502,3,'#784936');
      text(jp,256,180,431,166,paper);
      break;
    case 1:
      rect(0,0,512,256,paper);
      c.beginPath(); c.arc(99,126,78,0,Math.PI*2); c.fillStyle=dye; c.fill();
      text(jp[0],99,163,110,100,paper);
      text(en,337,150,288,77,timber,false);
      rect(193,172,277,10,dye);
      break;
    case 2:
      rect(0,0,512,256,dye);
      for (let j=0;j<jp.length;j++) {
        const width=500/jp.length;
        rect(6+j*width,29,5,227,timber);
        text(jp[j],6+(j+0.5)*width,177,width-15,136,paper,false);
      }
      break;
    default:
      rect(12,16,488,224,'#e0bf87');
      rect(21,26,470,204,dye);
      text(en,256,129,420,89,paper);
      text(jp,256,207,266,59,paper);
  }
}

function drawStallBoard(c: Pen, titleJp: string, titleEn: string, price: string, dye: string): void {
  c.fillStyle = '#3b241a';
  c.fillRect(0, 0, 512, 256);
  c.fillStyle = '#f6ebd2';
  c.fillRect(14, 14, 484, 228);
  c.strokeStyle = dye;
  c.lineWidth = 10;
  c.strokeRect(24, 24, 464, 208);
  c.fillStyle = dye;
  c.fillRect(32, 32, 118, 192);
  c.fillStyle = '#fff8e8';
  c.textAlign = 'center';
  c.font = 'bold 52px "Yu Mincho", serif';
  c.fillText(titleJp.slice(0, 2), 91, 118, 102);
  c.fillText(titleJp.slice(2), 91, 186, 102);
  c.fillStyle = '#241812';
  c.font = 'bold 58px "Yu Mincho", serif';
  c.fillText(titleEn, 318, 122, 300);
  c.fillStyle = dye;
  c.font = 'bold 34px "Yu Gothic", sans-serif';
  c.fillText(price, 318, 188, 300);
  c.textAlign = 'start';
}

function drawSakuragiTile(c: Pen, label: string): void {
  if (/^(FRONT|UPPER|BOARD)_/.test(label)) return heritage(c,label);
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
  if (label === 'STALL_YAKITORI') return drawStallBoard(c, '焼鳥屋台', 'YAKITORI', '炭火焼  ¥350', '#b83728');
  if (label === 'STALL_DANGO') return drawStallBoard(c, '花見団子', 'HANAMI DANGO', '三色団子  ¥280', '#c85a72');
  if (label === 'STALL_RAMEN') return drawStallBoard(c, '桜木麺', 'OLD TOWN RAMEN', '醤油拉麺  ¥700', '#2b4a68');
  if (label === 'STALL_TAIYAKI') return drawStallBoard(c, '鯛焼処', 'TAIYAKI', '十勝小豆  ¥250', '#b56e28');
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
