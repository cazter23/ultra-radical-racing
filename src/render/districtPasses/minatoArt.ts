// Procedural canvas sign & cargo texture atlas for Course 3 ("Minato Freight & Interchange").
// Daylight-crisp painted harbour signage, asymmetric split portal boards, shipping container
// stencils, customs bay shutters, drydock markings, and Port Control Tower signage.
// Safe to import in Node tests: returns null when `document` is unavailable.
import * as THREE from 'three';

type Pen = CanvasRenderingContext2D;

function drawPortalTile(c: Pen, label: string): boolean {
  if (label === 'MINATO_START') {
    c.fillStyle = '#12263a'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#e8b42c'; c.fillRect(0, 0, 512, 22); c.fillRect(0, 234, 512, 22);
    // Checkered coastal motorsport border blocks
    for (let i = 0; i < 6; i++) {
      c.fillStyle = i % 2 === 0 ? '#f4f8fc' : '#1b3550';
      c.fillRect(16 + i * 16, 36, 16, 16);
      c.fillRect(400 + i * 16, 36, 16, 16);
    }
    c.fillStyle = '#ffffff'; c.textAlign = 'center';
    c.font = 'italic 900 58px Arial';
    c.fillText('MINATO FREIGHT', 256, 134, 470);
    c.fillStyle = '#5ee8f5'; c.font = 'bold 26px monospace';
    c.fillText('C3 PORT INTERCHANGE  //  START', 256, 198, 470);
    c.textAlign = 'start';
    return true;
  }

  if (label === 'PORT_FLYOVER' || label === 'PORT_RAILYARD') {
    const isFlyover = label === 'PORT_FLYOVER';
    c.fillStyle = isFlyover ? '#124e66' : '#18543d';
    c.fillRect(0, 0, 512, 256);
    c.strokeStyle = '#f4f8fc'; c.lineWidth = 10;
    c.strokeRect(12, 12, 488, 232);
    // Route badge
    c.fillStyle = isFlyover ? '#f4c842' : '#ff8c3a';
    c.fillRect(28, 30, 86, 62);
    c.fillStyle = '#102030'; c.textAlign = 'center';
    c.font = '900 34px Arial';
    c.fillText(isFlyover ? 'S3-R' : 'S3-L', 71, 73, 76);

    c.fillStyle = '#ffffff'; c.textAlign = 'left';
    c.font = '900 44px Arial';
    c.fillText(isFlyover ? 'PORT FLYOVER' : 'RAIL YARD', 132, 74, 348);

    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.fillRect(28, 114, 456, 4);

    c.fillStyle = isFlyover ? '#ffeb99' : '#b8ffd8';
    c.font = 'bold 28px monospace';
    c.fillText(isFlyover ? 'UPPER 11M  //  SHORT' : 'LOWER 14M  //  WIDE', 34, 166, 352);
    c.fillStyle = '#f4f8fc';
    c.font = '900 34px Arial';
    c.fillText(isFlyover ? 'KEEP RIGHT  >>>' : '<<<  KEEP LEFT', 34, 218, 444);
    return true;
  }

  if (label === 'HAIRPIN_S6') {
    c.save();
    c.scale(0.32, 1);
    c.fillStyle = '#131d28'; c.fillRect(0, 0, 1600, 256);
    c.strokeStyle = '#f0a626'; c.lineWidth = 14; c.strokeRect(14, 14, 1572, 228);
    c.lineWidth = 40;
    for (let i = 0; i < 3; i++) {
      const x = 76 + i * 114;
      c.beginPath(); c.moveTo(x + 76, 52); c.lineTo(x, 128); c.lineTo(x + 76, 204); c.stroke();
    }
    c.fillStyle = '#ffffff'; c.font = '900 116px Arial';
    c.fillText('TERMINAL HAIRPIN', 460, 142, 1080);
    c.fillStyle = '#ffd068'; c.font = 'bold 56px monospace';
    c.fillText('HEAVY BRAKING  //  QUAY 06', 466, 212, 920);
    c.restore();
    return true;
  }

  return false;
}

function drawHarbourBuildingTile(c: Pen, label: string): boolean {
  const banner = (bg: string, stripe: string, title: string, sub: string) => {
    c.fillStyle = bg; c.fillRect(0, 0, 512, 256);
    c.fillStyle = stripe; c.fillRect(0, 0, 512, 20); c.fillRect(0, 236, 512, 20);
    c.fillStyle = '#ffffff'; c.textAlign = 'center';
    c.font = '900 54px Arial';
    c.fillText(title, 256, 126, 468);
    c.fillStyle = stripe; c.font = 'bold 26px monospace';
    c.fillText(sub, 256, 192, 468);
    c.textAlign = 'start';
  };

  if (label === 'CUSTOMS_BAY') { banner('#1a3044', '#f2bd38', 'MINATO CUSTOMS', 'INSPECTION BAYS  01 — 04'); return true; }
  if (label === 'DRYDOCK_04') { banner('#2b2422', '#e8682c', 'DRYDOCK NO. 04', 'MINATO HEAVY SHIPYARD'); return true; }
  if (label === 'QUAY_05') { banner('#143542', '#3ad6e8', 'CONTAINER QUAY 05', 'BARGE SLIP  //  BERTH S5'); return true; }
  if (label === 'TOWER_VTS') { banner('#11283c', '#f4d35e', 'MINATO PORT CONTROL', 'VESSEL TRAFFIC SERVICE  //  75M'); return true; }
  if (label === 'SHIP_NAME') {
    c.fillStyle = '#182838'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#e8b42c'; c.fillRect(0, 216, 512, 18);
    c.fillStyle = '#f4f8fc'; c.textAlign = 'center';
    c.font = '900 62px Arial'; c.fillText('MINATO MARU', 256, 124, 470);
    c.fillStyle = '#b4d6e8'; c.font = 'bold 30px monospace'; c.fillText('TOKYO  //  IMO 984210', 256, 184, 460);
    c.textAlign = 'start';
    return true;
  }

  if (label === 'SHUTTER_PORT') {
    c.fillStyle = '#73808c'; c.fillRect(0, 0, 512, 256);
    for (let y = 0; y < 224; y += 16) {
      c.fillStyle = y % 32 === 0 ? '#8a96a2' : '#65727e';
      c.fillRect(0, y, 512, 11);
      c.fillStyle = '#485460';
      c.fillRect(0, y + 11, 512, 5);
    }
    // Diagonal harbour safety stripe along bottom
    c.fillStyle = '#1c242c'; c.fillRect(0, 224, 512, 32);
    for (let x = -32; x < 544; x += 48) {
      c.fillStyle = '#e8b42c';
      c.beginPath(); c.moveTo(x, 256); c.lineTo(x + 22, 224); c.lineTo(x + 44, 224); c.lineTo(x + 22, 256); c.fill();
    }
    return true;
  }

  if (label === 'HAZARD_BAND') {
    c.fillStyle = '#1c242c'; c.fillRect(0, 0, 512, 256);
    for (let x = -256; x < 768; x += 96) {
      c.fillStyle = '#f0ba2c';
      c.beginPath(); c.moveTo(x, 256); c.lineTo(x + 112, 0); c.lineTo(x + 160, 0); c.lineTo(x + 48, 256); c.fill();
    }
    return true;
  }

  if (label.startsWith('CARGO_')) {
    const cfg = label === 'CARGO_RUST'
      ? { bg: '#b84330', dark: '#8d2e20', hi: '#d45c46', brand: 'MINATO LINE', code: 'MNU 4082' }
      : label === 'CARGO_COBALT'
        ? { bg: '#24568c', dark: '#183d66', hi: '#3a72ad', brand: 'PACIFIC FREIGHT', code: 'PFC 7710' }
        : label === 'CARGO_OCHRE'
          ? { bg: '#d69628', dark: '#a87018', hi: '#ebb044', brand: 'K-CARGO', code: 'KCG 2904' }
          : { bg: '#1b7a7e', dark: '#12595c', hi: '#2c9ca0', brand: 'BAY LOGISTICS', code: 'BLG 6155' };
    c.fillStyle = cfg.bg; c.fillRect(0, 0, 512, 256);
    for (let x = 14; x < 498; x += 18) {
      c.fillStyle = cfg.dark; c.fillRect(x, 12, 6, 232);
      c.fillStyle = cfg.hi; c.fillRect(x + 6, 12, 3, 232);
    }
    c.strokeStyle = cfg.dark; c.lineWidth = 14; c.strokeRect(7, 7, 498, 242);
    c.fillStyle = 'rgba(255,255,255,0.92)';
    c.fillRect(28, 74, 304, 72);
    c.fillStyle = '#182430';
    c.font = '900 38px Arial';
    c.fillText(cfg.brand, 42, 124, 278);
    c.fillStyle = '#f8fbff';
    c.font = 'bold 24px monospace';
    c.fillText(cfg.code, 354, 62, 134);
    return true;
  }

  return false;
}

function drawMinatoTile(c: Pen, label: string): void {
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, 512, 256);
  if (!label) return;
  if (drawPortalTile(c, label)) return;
  if (drawHarbourBuildingTile(c, label)) return;
}

interface CachedAtlas {
  map: THREE.CanvasTexture;
  users: number;
}
const atlasCache = new Map<string, CachedAtlas>();

/** Atlas rows for a tile list. `Harbour` writes V for 8 rows; beyond that the caller rescales V by `8 / rows`. */
export function minatoAtlasRows(tileCount: number): number {
  return Math.max(8, Math.ceil(tileCount / 4));
}

/**
 * Builds or shares a reference-counted 2048 px wide, 4-column CanvasTexture (256 px per row).
 * Returns `null` in headless Node environments so unit tests stay DOM-free.
 */
export function acquireMinatoAtlas(tiles: readonly string[]): { map: THREE.CanvasTexture; release: () => void } | null {
  if (typeof document === 'undefined') return null;
  if (tiles.length > 32) {
    throw new Error(`Minato art atlas exceeded 32 tiles (${tiles.length})`);
  }
  const key = tiles.join('\u0001');
  const existing = atlasCache.get(key);
  if (existing) {
    existing.users++;
    return { map: existing.map, release: makeRelease(key) };
  }

  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = minatoAtlasRows(tiles.length) * 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  tiles.forEach((label, i) => {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, (i % 4) * 512, Math.floor(i / 4) * 256);
    ctx.beginPath();
    ctx.rect(0, 0, 512, 256);
    ctx.clip();
    drawMinatoTile(ctx, label);
    ctx.restore();
  });

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  atlasCache.set(key, { map, users: 1 });
  return { map, release: makeRelease(key) };
}

function makeRelease(key: string): () => void {
  let done = false;
  return () => {
    if (done) return;
    done = true;
    const entry = atlasCache.get(key);
    if (!entry) return;
    if (--entry.users > 0) return;
    entry.map.dispose();
    atlasCache.delete(key);
  };
}
