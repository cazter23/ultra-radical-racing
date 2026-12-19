// Procedural canvas atlas for Arashi Dam & Canyon (`c4-arashi-dam`) hydro infrastructure signage:
// Arashi Dam Circuit gateway, Powerhouse Turbine Hall bay signs, West Bore / East Gallery split
// tunnel portal boards, Spillway caution plates, and Relay 04 substation plaques.
// Node-safe: returns null when `document` is unavailable.
import * as THREE from 'three';

type Pen = CanvasRenderingContext2D;

function drawArashiTile(c: Pen, label: string): void {
  if (!label) {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 512, 256);
    return;
  }

  if (label === 'ARASHI DAM') {
    c.fillStyle = '#111829';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#ffa63a';
    c.fillRect(0, 0, 512, 18);
    c.fillStyle = '#2ae8ff';
    c.fillRect(0, 238, 512, 18);
    // Hazard corner chevrons
    c.fillStyle = '#26344a';
    for (let i = 0; i < 4; i++) {
      c.fillRect(14 + i * 20, 32, 10, 14);
      c.fillRect(422 + i * 20, 32, 10, 14);
    }
    c.fillStyle = '#f6f8fc';
    c.textAlign = 'center';
    c.font = 'italic 900 62px Arial';
    c.fillText('ARASHI DAM', 256, 134, 468);
    c.fillStyle = '#ffc66e';
    c.font = 'bold 26px monospace';
    c.fillText('HYDRO CANYON CIRCUIT  //  +24M CREST', 256, 196, 468);
    c.textAlign = 'start';
    return;
  }

  if (label === 'POWERHOUSE') {
    c.fillStyle = '#17202e';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#ffa63a';
    c.fillRect(0, 0, 24, 256);
    c.fillRect(488, 0, 24, 256);
    c.strokeStyle = '#4e5d70';
    c.lineWidth = 4;
    c.strokeRect(32, 16, 448, 224);
    c.fillStyle = '#eef4fa';
    c.textAlign = 'center';
    c.font = '900 54px Arial';
    c.fillText('ARASHI HYDRO', 256, 108, 420);
    c.fillStyle = '#ffa63a';
    c.font = 'bold 34px monospace';
    c.fillText('POWERHOUSE  //  UNITS 01-04', 256, 168, 420);
    c.fillStyle = '#8fd8eb';
    c.font = 'bold 22px monospace';
    c.fillText('TAILRACE ELEV 0.0M  //  680 MW', 256, 214, 420);
    c.textAlign = 'start';
    return;
  }

  if (label === 'WEST BORE') {
    c.fillStyle = '#1b140c';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#ffa63a';
    c.fillRect(0, 0, 512, 20);
    c.fillRect(0, 236, 512, 20);
    c.strokeStyle = '#ffbe55';
    c.lineWidth = 6;
    c.strokeRect(16, 30, 480, 196);
    c.fillStyle = '#ffbc52';
    c.font = '900 56px Arial';
    c.textAlign = 'center';
    c.fillText('WEST BORE  >>>', 256, 118, 456);
    c.fillStyle = '#fff1d4';
    c.font = 'bold 30px monospace';
    c.fillText('10.5M ROCK TUNNEL  //  FAST LINE', 256, 184, 456);
    c.textAlign = 'start';
    return;
  }

  if (label === 'EAST GALLERY') {
    c.fillStyle = '#0d1d2a';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#2ae8ff';
    c.fillRect(0, 0, 512, 20);
    c.fillRect(0, 236, 512, 20);
    c.strokeStyle = '#6cf0ff';
    c.lineWidth = 6;
    c.strokeRect(16, 30, 480, 196);
    c.fillStyle = '#8ef5ff';
    c.font = '900 54px Arial';
    c.textAlign = 'center';
    c.fillText('<<<  EAST GALLERY', 256, 118, 456);
    c.fillStyle = '#e8f9ff';
    c.font = 'bold 30px monospace';
    c.fillText('13.0M CLIFF ARCH  //  WIDE LINE', 256, 184, 456);
    c.textAlign = 'start';
    return;
  }

  if (label === 'SPILLWAY') {
    c.fillStyle = '#241b10';
    c.fillRect(0, 0, 512, 256);
    for (let x = -64; x < 576; x += 64) {
      c.fillStyle = '#ffa63a';
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x + 32, 0);
      c.lineTo(x + 12, 34);
      c.lineTo(x - 20, 34);
      c.fill();
      c.beginPath();
      c.moveTo(x, 222);
      c.lineTo(x + 32, 222);
      c.lineTo(x + 12, 256);
      c.lineTo(x - 20, 256);
      c.fill();
    }
    c.fillStyle = '#fff3d6';
    c.textAlign = 'center';
    c.font = '900 54px Arial';
    c.fillText('SPILLWAY CHUTE', 256, 118, 464);
    c.fillStyle = '#ffa63a';
    c.font = 'bold 28px monospace';
    c.fillText('CAUTION  //  HIGH DROP  -14M', 256, 178, 464);
    c.textAlign = 'start';
    return;
  }

  if (label === 'RELAY 04') {
    c.fillStyle = '#101b29';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#2ae8ff';
    c.fillRect(0, 0, 512, 16);
    c.fillStyle = '#ffa63a';
    c.fillRect(0, 240, 512, 16);
    c.fillStyle = '#eef7ff';
    c.textAlign = 'center';
    c.font = '900 52px monospace';
    c.fillText('HYDRO RELAY 04', 256, 118, 456);
    c.fillStyle = '#8ceeff';
    c.font = 'bold 28px monospace';
    c.fillText('GORGE SUBSTATION  //  68M MAST', 256, 182, 456);
    c.textAlign = 'start';
    return;
  }

  // Fallback numbered hydro gate plaque (e.g. 'GATE 01'..'GATE 04')
  c.fillStyle = '#1a2330';
  c.fillRect(0, 0, 512, 256);
  c.fillStyle = '#ffa63a';
  c.fillRect(0, 212, 512, 20);
  c.fillStyle = '#eef4fa';
  c.textAlign = 'center';
  c.font = '900 76px monospace';
  c.fillText(label, 256, 146, 460);
  c.textAlign = 'start';
}

const atlasCache = new Map<string, { map: THREE.CanvasTexture; refs: number }>();

export function arashiAtlasRows(tileCount: number): number {
  return Math.max(8, Math.ceil(tileCount / 4));
}

/**
 * Acquires a reference-counted canvas texture atlas for Arashi Dam signage panels.
 * Safe in Node tests: returns null when `document` is unavailable.
 */
export function acquireArashiAtlas(tiles: readonly string[]): { map: THREE.CanvasTexture; release: () => void } | null {
  if (typeof document === 'undefined') return null;
  const key = tiles.join('\0');
  let entry = atlasCache.get(key);
  if (!entry) {
    const rows = arashiAtlasRows(tiles.length);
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
      drawArashiTile(ctx, label);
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
