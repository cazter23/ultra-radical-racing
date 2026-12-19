// Procedural canvas atlas for Kazan Steelworks & Quarry (`c8-kazan-steelworks`) signage:
// Kazan Steelworks start gantry, Blast Furnace bay plaques, Conveyor Jump / Slag Tunnel split
// portal boards, Ore Crusher House sign, and Open-Pit Quarry bench warnings.
// Node-safe: returns null when `document` is unavailable.
import * as THREE from 'three';

type Pen = CanvasRenderingContext2D;

function drawKazanTile(c: Pen, label: string): void {
  if (!label) {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 512, 256);
    return;
  }

  if (label === 'KAZAN STEEL') {
    c.fillStyle = '#121620';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#ff7b24';
    c.fillRect(0, 0, 512, 18);
    c.fillStyle = '#38e4ff';
    c.fillRect(0, 238, 512, 18);
    for (let i = 0; i < 4; i++) {
      c.fillStyle = '#ff9838';
      c.fillRect(16 + i * 20, 32, 10, 14);
      c.fillRect(420 + i * 20, 32, 10, 14);
    }
    c.fillStyle = '#f8f9fc';
    c.textAlign = 'center';
    c.font = 'italic 900 58px Arial';
    c.fillText('KAZAN STEEL', 256, 132, 468);
    c.fillStyle = '#ffbd66';
    c.font = 'bold 25px monospace';
    c.fillText('STEELWORKS & QUARRY  //  -8M TO +20M', 256, 196, 468);
    c.textAlign = 'start';
    return;
  }

  if (label === 'BLAST FURNACE') {
    c.fillStyle = '#191b22';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#ff6a1a';
    c.fillRect(0, 0, 24, 256);
    c.fillRect(488, 0, 24, 256);
    c.strokeStyle = '#5a6270';
    c.lineWidth = 4;
    c.strokeRect(32, 16, 448, 224);
    c.fillStyle = '#f2f4f8';
    c.textAlign = 'center';
    c.font = '900 50px Arial';
    c.fillText('KAZAN IRONWORKS', 256, 106, 420);
    c.fillStyle = '#ff8a3d';
    c.font = 'bold 34px monospace';
    c.fillText('BLAST FURNACE 01-02', 256, 166, 420);
    c.fillStyle = '#92e4f8';
    c.font = 'bold 22px monospace';
    c.fillText('FOUNDRY YARD  //  1650C TAP ZONE', 256, 214, 420);
    c.textAlign = 'start';
    return;
  }

  if (label === 'CONVEYOR JUMP') {
    c.fillStyle = '#0c1b26';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#38e4ff';
    c.fillRect(0, 0, 512, 20);
    c.fillRect(0, 236, 512, 20);
    c.strokeStyle = '#70eeff';
    c.lineWidth = 6;
    c.strokeRect(16, 30, 480, 196);
    c.fillStyle = '#8ef5ff';
    c.font = '900 48px Arial';
    c.textAlign = 'center';
    c.fillText('<<<  CONVEYOR JUMP', 256, 118, 456);
    c.fillStyle = '#e8faff';
    c.font = 'bold 28px monospace';
    c.fillText('11.5M LEAP  //  SLAG CANAL SHORTCUT', 256, 184, 456);
    c.textAlign = 'start';
    return;
  }

  if (label === 'SLAG TUNNEL') {
    c.fillStyle = '#1e130c';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#ff7b24';
    c.fillRect(0, 0, 512, 20);
    c.fillRect(0, 236, 512, 20);
    c.strokeStyle = '#ffb052';
    c.lineWidth = 6;
    c.strokeRect(16, 30, 480, 196);
    c.fillStyle = '#ffb558';
    c.font = '900 52px Arial';
    c.textAlign = 'center';
    c.fillText('SLAG TUNNEL  >>>', 256, 118, 456);
    c.fillStyle = '#fff0d6';
    c.font = 'bold 28px monospace';
    c.fillText('13.5M FURNACE BORE  //  WIDE LINE', 256, 184, 456);
    c.textAlign = 'start';
    return;
  }

  if (label === 'ORE CRUSHER') {
    c.fillStyle = '#201914';
    c.fillRect(0, 0, 512, 256);
    for (let x = -64; x < 576; x += 64) {
      c.fillStyle = '#ff9428';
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
    c.font = '900 52px Arial';
    c.fillText('ORE CRUSHER HOUSE', 256, 118, 464);
    c.fillStyle = '#ffa23c';
    c.font = 'bold 28px monospace';
    c.fillText('UPPER BENCH  //  EL +12.0M', 256, 178, 464);
    c.textAlign = 'start';
    return;
  }

  if (label === 'QUARRY PIT') {
    c.fillStyle = '#121822';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#ff7b24';
    c.fillRect(0, 0, 512, 16);
    c.fillStyle = '#38e4ff';
    c.fillRect(0, 240, 512, 16);
    c.fillStyle = '#eef4fa';
    c.textAlign = 'center';
    c.font = '900 52px monospace';
    c.fillText('BASALT QUARRY PIT', 256, 118, 456);
    c.fillStyle = '#ffbe68';
    c.font = 'bold 28px monospace';
    c.fillText('SUMP FLOOR -8.0M  //  HAIRPIN', 256, 182, 456);
    c.textAlign = 'start';
    return;
  }

  // Fallback industrial unit plaque
  c.fillStyle = '#1a202a';
  c.fillRect(0, 0, 512, 256);
  c.fillStyle = '#ff7b24';
  c.fillRect(0, 212, 512, 20);
  c.fillStyle = '#eef4fa';
  c.textAlign = 'center';
  c.font = '900 72px monospace';
  c.fillText(label, 256, 146, 460);
  c.textAlign = 'start';
}

export function kazanAtlasRows(tileCount: number): number {
  return Math.max(2, Math.ceil(tileCount / 4));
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
