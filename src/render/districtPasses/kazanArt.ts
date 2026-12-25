// Procedural canvas atlas for Kazan Steelworks & Quarry (`c8-kazan-steelworks`):
// 22+ bespoke foundry, molten-slag, rolling-mill, conveyor & open-pit basalt quarry plaques
// plus shared streetFacades cladding tiles. Node-safe: returns null when `document` is unavailable.
import * as THREE from 'three';
import { paintCircuitPortal } from '../signTypography';
import { isStreetTile, paintStreetTile } from './streetFacades';

type Pen = CanvasRenderingContext2D;

function drawFoundryHazard(c: Pen, title: string, sub: string, stripe: string, bg = '#1e1612'): void {
  c.fillStyle = bg;
  c.fillRect(0, 0, 512, 256);
  for (let x = -64; x < 576; x += 64) {
    c.fillStyle = stripe;
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x + 32, 0);
    c.lineTo(x + 12, 32);
    c.lineTo(x - 20, 32);
    c.fill();
    c.beginPath();
    c.moveTo(x, 224);
    c.lineTo(x + 32, 224);
    c.lineTo(x + 12, 256);
    c.lineTo(x - 20, 256);
    c.fill();
  }
  c.fillStyle = '#fff4da';
  c.textAlign = 'center';
  c.font = '900 48px "Barlow Condensed", Arial, sans-serif';
  c.fillText(title, 256, 118, 464);
  c.fillStyle = stripe;
  c.font = 'bold 26px monospace';
  c.fillText(sub, 256, 178, 464);
  c.textAlign = 'start';
}

function drawFoundryStatus(c: Pen, title: string, sub: string, topBar: string, botBar: string): void {
  c.fillStyle = '#121822';
  c.fillRect(0, 0, 512, 256);
  c.fillStyle = topBar;
  c.fillRect(0, 0, 512, 16);
  c.fillStyle = botBar;
  c.fillRect(0, 240, 512, 16);
  c.strokeStyle = 'rgba(255,180,96,0.22)';
  c.lineWidth = 2;
  c.strokeRect(18, 28, 476, 200);
  c.fillStyle = '#eef4fa';
  c.textAlign = 'center';
  c.font = '900 48px "Barlow Condensed", monospace';
  c.fillText(title, 256, 116, 456);
  c.fillStyle = '#ffbe68';
  c.font = 'bold 26px monospace';
  c.fillText(sub, 256, 180, 456);
  c.textAlign = 'start';
}

function drawFoundrySteelWall(c: Pen): void {
  c.fillStyle = '#3b434e';
  c.fillRect(0, 0, 512, 256);
  for (let x = 0; x < 512; x += 16) {
    c.fillStyle = 'rgba(255,255,255,0.06)';
    c.fillRect(x, 0, 5, 256);
    c.fillStyle = 'rgba(10,14,20,0.20)';
    c.fillRect(x + 8, 0, 6, 256);
  }
  // Glowing molten-amber foundry clerestory ribbon across upper bay
  c.fillStyle = '#181c24';
  c.fillRect(16, 30, 480, 58);
  for (let x = 24; x < 488; x += 48) {
    c.fillStyle = x % 96 === 24 ? '#ffae4c' : '#d86e28';
    c.fillRect(x, 38, 38, 42);
  }
  // Industrial orange/black safety stripe along lower dado
  c.fillStyle = '#1c2028';
  c.fillRect(0, 214, 512, 42);
  c.fillStyle = '#ff7b24';
  c.fillRect(0, 214, 512, 10);
}

function drawKazanTile(c: Pen, label: string): void {
  if (isStreetTile(label)) return paintStreetTile(c, label);
  if (!label) {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 512, 256);
    return;
  }

  switch (label) {
    case 'KAZAN STEEL':
      paintCircuitPortal(c, { theme: 'foundryIron', title: 'KAZAN STEEL', subtitle: 'STEELWORKS & BASALT QUARRY  -8M TO +20M', accent: '#ff7b24' });
      return;
    case 'BLAST FURNACE':
      paintCircuitPortal(c, { theme: 'foundryIron', title: 'KAZAN IRONWORKS', subtitle: 'BLAST FURNACE 01–02  1650C TAP ZONE', accent: '#ff6a1a' });
      return;
    case 'CONVEYOR JUMP':
      paintCircuitPortal(c, { theme: 'foundryIron', title: '<<<  CONVEYOR JUMP', subtitle: '11.5M LEAP  SLAG CANAL SHORTCUT', accent: '#38e4ff' });
      return;
    case 'SLAG TUNNEL':
      paintCircuitPortal(c, { theme: 'foundryIron', title: 'SLAG TUNNEL  >>>', subtitle: '13.5M FURNACE BORE  WIDE LINE', accent: '#ff8a3d' });
      return;
    case 'ORE CRUSHER':
      drawFoundryHazard(c, 'ORE CRUSHER HOUSE', 'UPPER BENCH  //  EL +12.0M', '#ff9428', '#201914');
      return;
    case 'QUARRY PIT':
      drawFoundryStatus(c, 'BASALT QUARRY PIT', 'SUMP FLOOR -8.0M  //  HAIRPIN', '#ff7b24', '#38e4ff');
      return;
    case 'SUMP_PUMP_STATION':
      paintCircuitPortal(c, { theme: 'foundryIron', title: 'QUARRY SUMP -8M', subtitle: 'DEWATERING STATION  //  HAIRPIN APEX', accent: '#ff9428' });
      return;
    case 'QUARRY_BENCH_M8':
      drawFoundryStatus(c, 'BASALT BENCH -8M', 'HEAVY HAUL STAGING  //  FLOODLIT', '#ffaa38', '#ff5a1f');
      return;
    case 'HAUL_YIELD':
      drawFoundryHazard(c, 'HAUL TRUCK CROSSING', 'CAUTION  //  180T DUMP LINE', '#ffba32', '#1c1812');
      return;
    case 'SAFETY_HARDHAT':
      drawFoundryHazard(c, 'SMELTER DANGER ZONE', 'HIGH HEAT  //  1600C SLAG PIT', '#ff5a22', '#221410');
      return;
    case 'ROLLING_MILL_04':
      paintCircuitPortal(c, { theme: 'foundryIron', title: 'ROLLING MILL 04', subtitle: 'HOT STRIP BAY  //  VIADUCT CLIMB', accent: '#ff7b24' });
      return;
    case 'SINTER_BAY':
      drawFoundryStatus(c, 'SINTER PLANT B2', 'ORE CONVEYOR FEED  //  EL +16M', '#ff8a3d', '#38e4ff');
      return;
    case 'FOUNDRY_GATE_S2':
      paintCircuitPortal(c, { theme: 'foundryIron', title: 'FOUNDRY GATE S2', subtitle: 'FURNACE SPLIT AHEAD  //  220M', accent: '#38e4ff' });
      return;
    case 'SMELTER_CTRL':
      drawFoundryStatus(c, 'SMELTER CONTROL', 'TAP FLOOR DISPATCH  //  SECTOR 03', '#ff7b24', '#ffbe44');
      return;
    case 'TAP_FLOOR_01':
      drawFoundryHazard(c, 'TAP FLOOR NO. 01', 'MOLTEN IRON TRANSFER  //  CLEAR', '#ff6a1a', '#241410');
      return;
    case 'MOLTEN_CAUTION':
      drawFoundryHazard(c, 'MOLTEN SLAG CANAL', 'EXTREME HEAT  //  JUMP CLEAR', '#ff8024', '#26140e');
      return;
    case 'SLAG_CANAL_HEAT':
      drawFoundryStatus(c, 'SLAG CANAL 03', 'TROUGH TEMP 1420C  //  BRIDGE', '#ff5a1f', '#ffba38');
      return;
    case 'CRANE_MAX_80T':
      drawFoundryHazard(c, 'OVERHEAD CRANE 80T', 'LADLE TRANSFER BAY  //  KEEP MOVING', '#f2b830', '#1c1a16');
      return;
    case 'CONVEYOR_07':
      drawFoundryStatus(c, 'ORE CONVEYOR 07', 'CRUSHER TO FURNACE  //  ACTIVE', '#38e4ff', '#ff7b24');
      return;
    case 'REFRACTORY_ZONE':
      drawFoundryStatus(c, 'REFRACTORY BORE', 'THERMAL SHIELD  //  WIDE LINE', '#ff8a3d', '#38e4ff');
      return;
    case 'STEEL_COIL_YARD':
      paintCircuitPortal(c, { theme: 'foundryIron', title: 'STEEL COIL YARD', subtitle: 'KAZAN EXPORT BERTH  //  S6 RETURN', accent: '#ff9a38' });
      return;
    case 'FOUNDRY_WALL_STEEL':
      drawFoundrySteelWall(c);
      return;
    default:
      c.fillStyle = '#1a202a';
      c.fillRect(0, 0, 512, 256);
      c.fillStyle = '#ff7b24';
      c.fillRect(0, 212, 512, 20);
      c.fillStyle = '#eef4fa';
      c.textAlign = 'center';
      c.font = '900 72px monospace';
      c.fillText(label, 256, 146, 460);
      c.textAlign = 'start';
      return;
  }
}

export function kazanAtlasRows(tileCount: number): number {
  return Math.max(8, Math.ceil(tileCount / 4));
}

const atlasCache = new Map<string, { map: THREE.CanvasTexture; refs: number }>();

export function acquireKazanAtlas(tiles: readonly string[]): { map: THREE.CanvasTexture; release: () => void } | null {
  if (typeof document === 'undefined') return null;
  const key = tiles.join('\0');
  let entry = atlasCache.get(key);
  if (!entry) {
    const rows = kazanAtlasRows(tiles.length);
    const canvas = document.createElement('canvas');
    canvas.width = 4 * 512;
    canvas.height = rows * 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    tiles.forEach((label, i) => {
      ctx.save();
      ctx.translate((i % 4) * 512, Math.floor(i / 4) * 256);
      drawKazanTile(ctx, label);
      ctx.restore();
    });
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    map.needsUpdate = true;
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
