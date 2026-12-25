// Procedural canvas atlas for Arashi Dam & Canyon (`c4-arashi-dam`) hydro infrastructure signage:
// 22+ bespoke hydro/alpine plaques, spillway flow gauges, avalanche-gallery warnings, switchyard
// hazard plates, tunnel rescue boards, maintenance depot headers, and shared streetFacades tiles.
// Node-safe: returns null when `document` is unavailable.
import * as THREE from 'three';
import { paintCircuitPortal } from '../signTypography';
import { isStreetTile, paintStreetTile } from './streetFacades';

type Pen = CanvasRenderingContext2D;

function drawHazardPlaque(c: Pen, title: string, sub: string, stripe: string, bg = '#1c1914'): void {
  c.fillStyle = bg;
  c.fillRect(0, 0, 512, 256);
  for (let x = -64; x < 576; x += 64) {
    c.fillStyle = stripe;
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x + 32, 0);
    c.lineTo(x + 12, 30);
    c.lineTo(x - 20, 30);
    c.fill();
    c.beginPath();
    c.moveTo(x, 226);
    c.lineTo(x + 32, 226);
    c.lineTo(x + 12, 256);
    c.lineTo(x - 20, 256);
    c.fill();
  }
  c.fillStyle = '#fff5df';
  c.textAlign = 'center';
  c.font = '900 50px "Barlow Condensed", Arial, sans-serif';
  c.fillText(title, 256, 118, 464);
  c.fillStyle = stripe;
  c.font = 'bold 26px monospace';
  c.fillText(sub, 256, 178, 464);
  c.textAlign = 'start';
}

function drawTelemetryBoard(c: Pen, title: string, sub: string, barTop: string, barBot: string): void {
  c.fillStyle = '#101b29';
  c.fillRect(0, 0, 512, 256);
  c.fillStyle = barTop;
  c.fillRect(0, 0, 512, 16);
  c.fillStyle = barBot;
  c.fillRect(0, 240, 512, 16);
  c.strokeStyle = 'rgba(255,255,255,0.14)';
  c.lineWidth = 2;
  c.strokeRect(18, 28, 476, 200);
  c.fillStyle = '#eef7ff';
  c.textAlign = 'center';
  c.font = '900 48px "Barlow Condensed", monospace';
  c.fillText(title, 256, 116, 456);
  c.fillStyle = barTop;
  c.font = 'bold 26px monospace';
  c.fillText(sub, 256, 180, 456);
  c.textAlign = 'start';
}

function drawFlowGauge(c: Pen): void {
  c.fillStyle = '#0d1a24';
  c.fillRect(0, 0, 512, 256);
  c.fillStyle = '#2ae8ff';
  c.fillRect(0, 0, 512, 14);
  c.fillStyle = '#f2a830';
  c.fillRect(0, 242, 512, 14);
  // Water level gauge ticks on left
  for (let y = 36; y <= 216; y += 22) {
    c.fillStyle = y > 120 ? '#2ae8ff' : '#f2a830';
    c.fillRect(28, y, y % 44 === 0 ? 44 : 26, 6);
  }
  c.fillStyle = '#eef7ff';
  c.font = '900 44px monospace';
  c.fillText('SPILLWAY FLOW', 102, 92, 382);
  c.fillStyle = '#2ae8ff';
  c.font = '900 58px monospace';
  c.fillText('420 m3/s', 102, 162, 382);
  c.fillStyle = '#f2a830';
  c.font = 'bold 24px monospace';
  c.fillText('CREST EL +24.0M  //  NORMAL', 102, 212, 382);
}

function drawArashiTile(c: Pen, label: string): void {
  if (isStreetTile(label)) return paintStreetTile(c, label);
  if (!label) {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 512, 256);
    return;
  }

  switch (label) {
    case 'ARASHI DAM':
      paintCircuitPortal(c, { theme: 'hydroUtility', title: 'ARASHI DAM', subtitle: 'HYDRO CANYON CIRCUIT  ELEV +24M CREST', accent: '#f2a830' });
      return;
    case 'POWERHOUSE':
      paintCircuitPortal(c, { theme: 'hydroUtility', title: 'ARASHI HYDRO', subtitle: 'POWERHOUSE UNITS 01–04  680 MW', accent: '#f2a830' });
      return;
    case 'WEST BORE':
      paintCircuitPortal(c, { theme: 'hydroUtility', title: 'WEST BORE  >>>', subtitle: '10.5M ROCK TUNNEL  FAST LINE', accent: '#ffa63a' });
      return;
    case 'EAST GALLERY':
      paintCircuitPortal(c, { theme: 'hydroUtility', title: '<<<  EAST GALLERY', subtitle: '13.0M CLIFF ARCH  WIDE LINE', accent: '#3ad4e8' });
      return;
    case 'SPILLWAY':
      drawHazardPlaque(c, 'SPILLWAY CHUTE', 'CAUTION  //  HIGH DROP  -14M', '#ffa63a', '#241b10');
      return;
    case 'RELAY 04':
      drawTelemetryBoard(c, 'HYDRO RELAY 04', 'GORGE SUBSTATION  //  68M MAST', '#2ae8ff', '#ffa63a');
      return;
    case 'AVALANCHE_ZONE':
      drawHazardPlaque(c, 'ROCKFALL GALLERY', '嵐渓谷覆道  //  STAY ON LINE', '#f2a830', '#1e2028');
      return;
    case 'CREST_ELEV_24M':
      paintCircuitPortal(c, { theme: 'hydroUtility', title: 'DAM CREST +24M', subtitle: 'ARASHI RESERVOIR  //  SECTOR 03', accent: '#3ad4e8' });
      return;
    case 'SWITCHYARD_220KV':
      drawHazardPlaque(c, '220KV SWITCHYARD', 'HIGH VOLTAGE  //  AUTHORIZED ONLY', '#ffb830', '#1b1d24');
      return;
    case 'HYDRO_SECTOR_02':
      drawTelemetryBoard(c, 'INTAKE CONTROL 02', 'UPPER RESERVOIR GATEHOUSE', '#f2a830', '#2ae8ff');
      return;
    case 'TUNNEL_RESCUE':
      drawTelemetryBoard(c, 'TUNNEL EMERGENCY', 'SOS ALCOVE  //  EXIT 120M', '#32e896', '#f2a830');
      return;
    case 'SPILLWAY_MONITOR':
      paintCircuitPortal(c, { theme: 'hydroUtility', title: 'SPILLWAY MONITOR', subtitle: 'DISCHARGE DECK  //  JUMP AHEAD', accent: '#ffa63a' });
      return;
    case 'FLOW_GAUGE':
      drawFlowGauge(c);
      return;
    case 'TAILRACE_DEPOT':
      paintCircuitPortal(c, { theme: 'hydroUtility', title: 'TAILRACE DEPOT', subtitle: 'ARASHI MAINTENANCE & TURBINE WORKS', accent: '#f2a830' });
      return;
    case 'PENSTOCK_HIGH':
      drawHazardPlaque(c, 'PENSTOCK MANIFOLD', 'HIGH PRESSURE CONDUIT  //  680 MW', '#e8682c', '#1c1816');
      return;
    case 'OVERLOOK_PA':
      paintCircuitPortal(c, { theme: 'hydroUtility', title: 'ARASHI OVERLOOK', subtitle: '嵐展望台  //  CANYON VIEWPOINT', accent: '#3ad4e8' });
      return;
    case 'DAM_DISPATCH':
      drawTelemetryBoard(c, 'CANYON DISPATCH', 'ALPINE ROAD SERVICE  //  BAY 04', '#3ad4e8', '#f2a830');
      return;
    case 'TURBINE_BAY_HALL':
      drawTelemetryBoard(c, 'GENERATOR BAY', 'FRANCIS TURBINES  01 — 04', '#f2a830', '#3ad4e8');
      return;
    case 'HYDRO_WALL_CONCRETE':
      // Architectural hydro concrete wall with recessed clerestory & inspection ladder band
      c.fillStyle = '#5c6470';
      c.fillRect(0, 0, 512, 256);
      c.fillStyle = '#474f5a';
      for (let y = 0; y < 256; y += 64) c.fillRect(0, y, 512, 3);
      for (let x = 0; x < 512; x += 128) c.fillRect(x, 0, 3, 256);
      c.fillStyle = '#182430';
      c.fillRect(28, 36, 456, 62);
      for (let x = 36; x < 476; x += 56) {
        c.fillStyle = x % 112 === 36 ? '#f2c874' : '#3a566b';
        c.fillRect(x, 44, 46, 46);
      }
      c.fillStyle = '#f2a830';
      c.fillRect(0, 212, 512, 16);
      return;
    default:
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
      return;
  }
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
