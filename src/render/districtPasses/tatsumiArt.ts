// Procedural canvas texture atlas for Course 6 ("Tatsumi Wangan Loop", `c6-tatsumi-wangan`):
// - Start/Finish Tatsumi Wangan Expressway portal
// - Late-lap J1 split portals (`TATSUMI PA 14M` vs `ETC TOLL EXPRESS 11.5M`)
// - Immersed Bay Tube ventilation portal (`TATSUMI BAY TUBE // -7.0M`)
// - Tatsumi PA car-meet fascia, ETC Toll Plaza canopy header, Bay Refinery Gate, J2 Rejoin arch
// Node-safe: returns null when `document` is unavailable.
import * as THREE from 'three';

type Pen = CanvasRenderingContext2D;

function drawTatsumiTile(c: Pen, label: string): void {
  if (!label) {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 512, 256);
    return;
  }

  if (label === 'TATSUMI_START') {
    c.fillStyle = '#0e2230';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#ffbe46';
    c.fillRect(0, 0, 512, 18);
    c.fillRect(0, 238, 512, 18);
    c.fillStyle = '#32e8f4';
    c.fillRect(18, 28, 12, 200);
    c.fillRect(482, 28, 12, 200);
    c.fillStyle = '#fff5dc';
    c.textAlign = 'center';
    c.font = 'italic 900 50px Arial';
    c.fillText('TATSUMI WANGAN', 256, 116, 444);
    c.fillStyle = '#32e8f4';
    c.font = 'bold 28px monospace';
    c.fillText('BAY EXPRESSWAY LOOP  //  辰巳湾岸線', 256, 184, 444);
    c.textAlign = 'start';
    return;
  }

  if (label === 'SPLIT_PA') {
    c.fillStyle = '#241a0d';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#ffbe46';
    c.fillRect(0, 0, 512, 20);
    c.fillRect(0, 236, 512, 20);
    c.strokeStyle = '#ffd57a';
    c.lineWidth = 5;
    c.strokeRect(16, 30, 480, 196);
    c.fillStyle = '#ffd57a';
    c.textAlign = 'center';
    c.font = '900 50px Arial';
    c.fillText('<<< TATSUMI PA', 256, 116, 456);
    c.fillStyle = '#fff4da';
    c.font = 'bold 28px monospace';
    c.fillText('14M WIDE SWEEP  //  SLIPSTREAM', 256, 182, 456);
    c.textAlign = 'start';
    return;
  }

  if (label === 'SPLIT_TOLL') {
    c.fillStyle = '#0c2330';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#32e8f4';
    c.fillRect(0, 0, 512, 20);
    c.fillRect(0, 236, 512, 20);
    c.strokeStyle = '#7cf5ff';
    c.lineWidth = 5;
    c.strokeRect(16, 30, 480, 196);
    c.fillStyle = '#7cf5ff';
    c.textAlign = 'center';
    c.font = '900 50px Arial';
    c.fillText('ETC EXPRESS >>>', 256, 116, 456);
    c.fillStyle = '#fff5dc';
    c.font = 'bold 28px monospace';
    c.fillText('11.5M TOLL LANE  //  DIRECT LINE', 256, 182, 456);
    c.textAlign = 'start';
    return;
  }

  if (label === 'ETC_PLAZA') {
    c.fillStyle = '#181432';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#7858ff';
    c.fillRect(0, 0, 512, 24);
    c.fillStyle = '#2ee89a';
    c.fillRect(0, 232, 512, 24);
    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    c.font = '900 54px Arial';
    c.fillText('ETC  TOLL  EXPRESS', 256, 120, 464);
    c.fillStyle = '#2ee89a';
    c.font = 'bold 28px monospace';
    c.fillText('OPEN NON-STOP  //  辰巳料金所', 256, 186, 464);
    c.textAlign = 'start';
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
