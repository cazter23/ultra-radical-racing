// Procedural canvas sign & cargo texture atlas for Course 3 ("Minato Freight & Interchange").
// Daylight-crisp painted harbour signage, asymmetric split portal boards, shipping container
// stencils, customs bay shutters, drydock markings, and Port Control Tower signage.
// Safe to import in Node tests: returns null when `document` is unavailable.
import * as THREE from 'three';
import { paintCircuitPortal } from '../signTypography';
import { isStreetTile, paintStreetTile } from './streetFacades';

type Pen = CanvasRenderingContext2D;

function drawPortalTile(c: Pen, label: string): boolean {
  if (label === 'MINATO_START') {
    paintCircuitPortal(c, { theme: 'maritimePort', title: 'MINATO FREIGHT', subtitle: 'TOKYO PORT INTERCHANGE  START GATE', badge: 'C3', accent: '#e2a424' });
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
  const banner = (_bg: string, stripe: string, title: string, sub: string) => {
    paintCircuitPortal(c, { theme: 'maritimePort', title, subtitle: sub, accent: stripe });
  };

  if (label === 'CUSTOMS_BAY') { banner('#1a3044', '#f2bd38', 'MINATO CUSTOMS', 'INSPECTION BAYS  01 — 04'); return true; }
  if (label === 'DRYDOCK_04') { banner('#2b2422', '#e8682c', 'DRYDOCK NO. 04', 'MINATO HEAVY SHIPYARD'); return true; }
  if (label === 'QUAY_05') { banner('#143542', '#3ad6e8', 'CONTAINER QUAY 05', 'BARGE SLIP  //  BERTH S5'); return true; }
  if (label === 'TOWER_VTS') { banner('#11283c', '#f4d35e', 'MINATO PORT CONTROL', 'VESSEL TRAFFIC SERVICE  //  75M'); return true; }
  if (label === 'INTERCHANGE_L2') { banner('#14384c', '#f2bd38', 'MINATO INTERCHANGE', 'TIER 2  +9M  //  HELIX CLIMB'); return true; }
  if (label === 'INTERCHANGE_L3') { banner('#12445c', '#3ad6e8', 'PORT FLYOVER +18M', 'EXPRESS DECK  //  UPPER SPAN'); return true; }
  if (label === 'COLD_CHAIN_02') { banner('#143850', '#48c8f0', 'COLD CHAIN DEPOT', 'REEFER LOGISTICS  //  BAY 02'); return true; }
  if (label === 'RAIL_TRANSFER_03') { banner('#282220', '#e8682c', 'RAIL TRANSFER 03', 'INTERMODAL FREIGHT SIDING'); return true; }
  if (label === 'STEVEDORE_HALL') { banner('#1a3444', '#e8b42c', 'STEVEDORE HALL', 'CARGO DISPATCH  //  TOKYO PORT'); return true; }
  if (label === 'BERTH_DISPATCH') { banner('#143c44', '#38d6c8', 'BERTH DISPATCH', 'TERMINAL GATE  //  CUSTOMS CLEAR'); return true; }
  if (label === 'MARITIME_SUPPLY') { banner('#1c3048', '#f0a832', 'MARITIME SUPPLY', 'SHIPS CHANDLERY  //  MARINE PARTS'); return true; }
  if (label === 'TRUCK_MARSHALLING') { banner('#22262e', '#f2bd38', 'TRUCK MARSHALLING', 'FREIGHT STAGING  //  LANES 01–12'); return true; }
  if (label === 'CRANE_OPS_CTRL') { banner('#182a3c', '#e85a32', 'CRANE OPS CONTROL', 'STS GANTRY SECTOR  //  NORTH QUAY'); return true; }
  if (label === 'PORT_CANTEEN') { banner('#2c1c18', '#e88238', 'DOCKSIDE CANTEEN', '埠頭食堂  //  OPEN 05:00 – 23:00'); return true; }
  if (label === 'HARBOR_DIESEL') { banner('#1e242c', '#f0a42c', 'HARBOR DIESEL WORKS', '港湾ディーゼル  //  HEAVY SERVICE'); return true; }
  if (label === 'QUAYSIDE_COFFEE') { banner('#241c18', '#d89a48', 'QUAYSIDE COFFEE', '岸壁珈琲  //  ROASTERY & BAKERY'); return true; }
  if (label === 'PORT_HQ_OFFICE') {
    c.fillStyle = '#33485c'; c.fillRect(0, 0, 512, 256);
    for (let j = 0; j < 4; j++) {
      const y = 8 + j * 61;
      c.fillStyle = '#203040'; c.fillRect(0, y, 512, 8);
      for (let i = 0; i < 8; i++) {
        const x = 8 + i * 62;
        const lit = (i * 5 + j * 3) % 7 === 0;
        const g = c.createLinearGradient(0, y + 8, 0, y + 54);
        g.addColorStop(0, lit ? '#f4d48c' : '#8cb2c8');
        g.addColorStop(1, lit ? '#8e683a' : '#2c4a62');
        c.fillStyle = g; c.fillRect(x, y + 10, 52, 44);
        c.fillStyle = 'rgba(20,30,42,0.36)'; c.fillRect(x, y + 10, 52, 10);
      }
    }
    return true;
  }
  if (label === 'FREIGHT_DEPOT_WALL') {
    c.fillStyle = '#8b96a0'; c.fillRect(0, 0, 512, 256);
    for (let x = 0; x < 512; x += 16) {
      c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(x, 0, 5, 256);
      c.fillStyle = 'rgba(24,32,42,0.16)'; c.fillRect(x + 8, 0, 5, 256);
    }
    c.fillStyle = '#1e3044'; c.fillRect(18, 24, 476, 54);
    for (let x = 26; x < 486; x += 58) {
      c.fillStyle = '#7ea6be'; c.fillRect(x, 32, 48, 38);
    }
    c.fillStyle = '#24568c'; c.fillRect(0, 198, 512, 24);
    c.fillStyle = '#f2bd38'; c.fillRect(0, 222, 512, 10);
    return true;
  }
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
    // Salt streaks below the top rail and chipped paint along the sill.
    for (let i=0;i<34;i++) {
      const x=14+(i*137)%482;
      c.fillStyle='rgba(91,44,24,0.42)';
      c.fillRect(x,10,2+i%5,10+(i*29)%52);
      c.fillRect(x,229+i%9,6+i%18,14);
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
  if (isStreetTile(label)) return paintStreetTile(c, label);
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
