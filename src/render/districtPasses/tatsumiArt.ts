import { isStreetTile, paintStreetTile } from './streetFacades';
import { paintCircuitPortal } from '../signTypography';
// Procedural canvas texture atlas for Course 6 ("Tatsumi Wangan Loop", `c6-tatsumi-wangan`):
// - Start/Finish Tatsumi Wangan Expressway portal
// - Late-lap J1 split portals (`TATSUMI PA 14M` vs `ETC TOLL EXPRESS 11.5M`)
// - Immersed Bay Tube ventilation portal (`TATSUMI BAY TUBE // -7.0M`)
// - Tatsumi PA car-meet fascia, ETC Toll Plaza canopy header, Bay Refinery Gate, J2 Rejoin arch
// Node-safe: returns null when `document` is unavailable.
import * as THREE from 'three';

type Pen = CanvasRenderingContext2D;

function drawTatsumiTile(c: Pen, label: string): void {
  if (isStreetTile(label)) return paintStreetTile(c, label);
  if (!label) {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 512, 256);
    return;
  }

  if (label === 'TATSUMI_START') {
    paintCircuitPortal(c, { theme: 'shutoExpress', title: 'TATSUMI WANGAN', subtitle: '辰巳湾岸線  BAY EXPRESSWAY LOOP', badge: 'B', accent: '#0c5e40' });
    return;
  }

  if (label === 'SPLIT_PA') {
    paintCircuitPortal(c, { theme: 'shutoExpress', title: '<<< TATSUMI PA', subtitle: '14M WIDE SWEEP  SLIPSTREAM', badge: 'PA', accent: '#12505c' });
    return;
  }

  if (label === 'SPLIT_TOLL') {
    paintCircuitPortal(c, { theme: 'shutoExpress', title: 'ETC EXPRESS >>>', subtitle: '11.5M TOLL LANE  DIRECT LINE', badge: 'C1', accent: '#173e6a' });
    return;
  }

  if (label === 'ETC_PLAZA') {
    paintCircuitPortal(c, { theme: 'shutoExpress', title: 'ETC TOLL EXPRESS', subtitle: '辰巳料金所  OPEN NON-STOP', badge: 'ETC', accent: '#2c2262' });
    return;
  }

  if (label === 'TATSUMI_PA') {
    c.fillStyle = '#142432';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#ffbe46';
    c.fillRect(14, 16, 484, 16);
    c.fillRect(14, 224, 484, 16);
    c.fillStyle = '#fff3d6';
    c.textAlign = 'center';
    c.font = '900 52px Arial';
    c.fillText('TATSUMI PA  辰巳', 256, 120, 464);
    c.fillStyle = '#ffbe46';
    c.font = 'bold 28px monospace';
    c.fillText('BAYSIDE DECK  //  MEET POINT 06', 256, 186, 464);
    c.textAlign = 'start';
    return;
  }

  if (label === 'BAY_TUBE') {
    c.fillStyle = '#0e282e';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#32e8f4';
    c.fillRect(0, 0, 512, 18);
    c.fillStyle = '#ffbe46';
    c.fillRect(0, 238, 512, 18);
    c.fillStyle = '#eafcff';
    c.textAlign = 'center';
    c.font = '900 48px Arial';
    c.fillText('IMMERSED BAY TUBE', 256, 118, 464);
    c.fillStyle = '#ffcf74';
    c.font = 'bold 28px monospace';
    c.fillText('SUBMERGED -7.0M  //  300M BORE', 256, 184, 464);
    c.textAlign = 'start';
    return;
  }

  if (label === 'REFINERY_GATE') {
    c.fillStyle = '#241812';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#e88b2e';
    c.fillRect(0, 0, 512, 22);
    c.fillRect(0, 234, 512, 22);
    c.fillStyle = '#fff0d2';
    c.textAlign = 'center';
    c.font = '900 48px Arial';
    c.fillText('BAY LNG TERMINAL', 256, 118, 464);
    c.fillStyle = '#ffbe46';
    c.font = 'bold 28px monospace';
    c.fillText('SECTOR 02  //  REFINERY GATE', 256, 184, 464);
    c.textAlign = 'start';
    return;
  }

  if (label === 'WANGAN_EAST') {
    paintCircuitPortal(c, { theme: 'shutoExpress', title: 'RAINBOW VIADUCT', subtitle: '湾岸東行  BAY LOOP  >>>', badge: 'B', accent: '#0e5c45' });
    return;
  }

  if (label === 'RAINBOW_LOOP') {
    paintCircuitPortal(c, { theme: 'shutoExpress', title: 'BAY CROSSING 13M', subtitle: '羽田・大井方面  LNG JUMP AHEAD', badge: 'B1', accent: '#124b6b' });
    return;
  }

  if (label === 'BAY_EXPRESS') {
    paintCircuitPortal(c, { theme: 'shutoExpress', title: 'IMMERSED TUBE', subtitle: '海底トンネル  -7.0M  KEEP SPEED', badge: 'B2', accent: '#1a4258' });
    return;
  }

  // Fallback / WANGAN_REJOIN
  c.fillStyle = '#112232';
  c.fillRect(0, 0, 512, 256);
  c.fillStyle = '#32e8f4';
  c.fillRect(0, 0, 512, 16);
  c.fillStyle = '#ffbe46';
  c.fillRect(0, 240, 512, 16);
  c.fillStyle = '#fff5dc';
  c.textAlign = 'center';
  c.font = 'italic 900 48px Arial';
  c.fillText('WANGAN RETURN', 256, 118, 464);
  c.fillStyle = '#ffbe46';
  c.font = 'bold 28px monospace';
  c.fillText('FINAL BAY SPRINT  //  B-LINE', 256, 184, 464);
  c.textAlign = 'start';
}

const atlasCache = new Map<string, { map: THREE.CanvasTexture; refs: number }>();

export function tatsumiAtlasRows(tileCount: number): number {
  return Math.max(8, Math.ceil(tileCount / 4));
}

/** Acquires a reference-counted canvas texture atlas for Tatsumi Wangan signage & portals. */
export function acquireTatsumiAtlas(tiles: readonly string[]): { map: THREE.CanvasTexture; release: () => void } | null {
  if (typeof document === 'undefined') return null;
  const key = tiles.join('\0');
  let entry = atlasCache.get(key);
  if (!entry) {
    const rows = tatsumiAtlasRows(tiles.length);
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
      drawTatsumiTile(ctx, label);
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
