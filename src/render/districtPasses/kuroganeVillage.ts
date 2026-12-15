// K5: Terraced Switchback Village & Drift Terraces (S4a, S4b chute, S4c).
// High-detail coastal hillside residences, corner touge shops, and tuning workshops with painted
// interior display windows, striped awnings, illuminated blade & fascia signs, exposed roof rafters,
// wrap-around end walls, AC units, drainpipes, vending machines, stepped lantern stairs & drift rubber.
import * as THREE from 'three';
import type { CompiledEdge, NetworkRoute } from '../../track/NetworkRoute';
import { glow } from '../../track/trackMesh';
import { cityAccent } from '../buildingMaterials';
import type { CityBatches } from '../cityKit';
import { edgeFrame, type PlanFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import { RENDER } from '../renderConfig';
import {
  isClearOfAllEdges,
  kuroganeHash,
  kuroganeWaterClearance,
  KUROGANE_PALETTE as P,
} from './kuroganeCommon';

type VillageKind = 'residential' | 'shop' | 'workshop';
type WorldFn = (lx: number, ly: number, lz: number) => { x: number; y: number; z: number };

function headingOf(tx: number, tz: number): number {
  return Math.atan2(tx, tz);
}

function appendRubberTrack(
  pos: number[],
  norm: number[],
  idx: number[],
  edge: CompiledEdge,
  u0: number,
  u1: number,
  latBase: number,
  latSwing: number,
  width = 0.56,
): void {
  const step = 2.0;
  const pts: { x: number; y: number; z: number; rx: number; rz: number }[] = [];
  for (let u = u0; u <= u1 + 1e-6; u += step) {
    const cu = Math.min(u1, u);
    const t = (cu - u0) / Math.max(1, u1 - u0);
    const lat = latBase + Math.sin(t * Math.PI) * latSwing;
    const f = edgeFrame(edge, cu, 0, 0);
    pts.push({ x: f.x + f.rx * lat, y: f.y + 0.032, z: f.z + f.rz * lat, rx: f.rx, rz: f.rz });
  }
  if (pts.length < 2) return;
  const hw = width * 0.5;
  const base = pos.length / 3;
  for (const pt of pts) {
    pos.push(pt.x - pt.rx * hw, pt.y, pt.z - pt.rz * hw, pt.x + pt.rx * hw, pt.y, pt.z + pt.rz * hw);
    norm.push(0, 1, 0, 0, 1, 0);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = base + i * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
}

function addDriftHairpinRubberMesh(batches: CityBatches, route: NetworkRoute): void {
  const pos: number[] = [];
  const norm: number[] = [];
  const idx: number[] = [];

  const s4a = route.edgeById('s4aSwitchback1');
  if (s4a) {
    for (const [lat0, swing] of [[-2.4, -3.4], [-0.4, -3.8], [3.6, -5.2]] as const) {
      appendRubberTrack(pos, norm, idx, s4a, 42, Math.min(s4a.length - 8, 102), lat0, swing);
    }
  }
  const s4c = route.edgeById('s4cSwitchback2');
  if (s4c) {
    for (const [lat0, swing] of [[-3.6, 5.2], [0.4, 3.8], [2.4, 3.4]] as const) {
      appendRubberTrack(pos, norm, idx, s4c, 22, Math.min(s4c.length - 20, 92), lat0, swing);
    }
  }

  if (idx.length === 0) return;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x12151b,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'kurogane-drift-rubber';
  mesh.userData.disposeMaterial = true;
  batches.customMeshes.push(mesh);
}

/** Emits one framed mullioned window bay with sill, lintel drip hood, glass & selective night glow. */
function emitWindowBay(
  h: Harbour,
  batches: CityBatches,
  toWorld: WorldFn,
  yaw: number,
  faceX: number,
  roadDir: 1 | -1,
  cy: number,
  cz: number,
  winW: number,
  winH: number,
  lit: boolean,
  warm: boolean,
): void {
  const out = roadDir;
  h.box(faceX + out * 0.04, cy, cz, 0.18, winH + 0.2, winW + 0.2, P.windowFrame);
  // Projecting stone sill + slim upper drip lintel
  h.box(faceX + out * 0.14, cy - winH * 0.5 - 0.1, cz, 0.3, 0.12, winW + 0.3, P.concrete);
  h.box(faceX + out * 0.12, cy + winH * 0.5 + 0.1, cz, 0.24, 0.1, winW + 0.24, P.concreteMid);
  const nightMix = Math.min(1, RENDER.nightGlow);
  const paneHex = lit && nightMix > 0.15 ? (warm ? P.warmWindow : P.coolWindow) : P.smokedGlass;
  h.box(faceX + out * 0.09, cy, cz, 0.1, winH - 0.06, winW - 0.06, paneHex);
  // Central vertical mullion + upper transom bar
  h.box(faceX + out * 0.14, cy, cz, 0.08, winH, 0.08, P.windowFrame);
  h.box(faceX + out * 0.14, cy + winH * 0.18, cz, 0.08, 0.07, winW, P.windowFrame);

  if (lit && nightMix > 0.15) {
    const subW = winW * 0.39;
    const scale = (warm ? 0.58 : 0.42) * (0.35 + 0.65 * nightMix);
    const glowCol = glow(warm ? P.warmLobby : 0xd4eaf8, scale);
    for (const sgn of [-1, 1]) {
      const p = toWorld(faceX + out * 0.13, cy, cz + sgn * (winW * 0.24));
      batches.glow.push({ x: p.x, y: p.y, z: p.z, yaw, sx: 0.06, sy: winH * 0.76, sz: subW, color: glowCol });
    }
  }
}

/** Emits a projecting double-sided illuminated metal lightbox blade sign facing approaching drivers. */
function emitBladeSign(
  h: Harbour,
  faceX: number,
  roadDir: 1 | -1,
  cy: number,
  cz: number,
  reach: number,
  height: number,
  label: string,
): void {
  const cx = faceX + roadDir * (0.28 + reach * 0.5);
  h.box(cx, cy, cz, reach, height, 0.18, P.steelDark);
  // Bracket arms clamping lightbox to wall
  for (const dy of [-height * 0.32, height * 0.32]) {
    h.box(faceX + roadDir * 0.2, cy + dy, cz, 0.44, 0.09, 0.1, P.steelMid);
  }
  // Forward & rear un-mirrored painted faces (cars approach along +Z and see -Z face first)
  h.panel(cx, cy, cz - 0.1, reach - 0.08, height - 0.1, label, 0xffffff, Math.PI);
  h.panel(cx, cy, cz + 0.1, reach - 0.08, height - 0.1, label, 0xffffff, 0);
}

/** Emits a sloped striped coastal fabric awning with front scalloped valance & diagonal steel struts. */
function emitStripedAwning(
  h: Harbour,
  faceX: number,
  roadDir: 1 | -1,
  yTop: number,
  zCenter: number,
  width: number,
  reach: number,
  accentHex: number,
  low: boolean,
): void {
  const stripes = low ? 5 : 9;
  const stripeW = width / stripes;
  for (let i = 0; i < stripes; i++) {
    const sz = zCenter - width * 0.5 + (i + 0.5) * stripeW;
    const col = i % 2 === 0 ? accentHex : P.awningCream;
    h.beam([faceX, yTop, sz], [faceX + roadDir * reach, yTop - 0.42, sz], 0.11, col, stripeW * 0.99);
    // Crisp hanging scalloped valance edge facing the street
    h.box(faceX + roadDir * reach, yTop - 0.58, sz, 0.08, 0.34, stripeW * 0.99, col);
  }
  // Diagonal steel tie-rods & wall ledger bar
  h.box(faceX + roadDir * 0.06, yTop + 0.05, zCenter, 0.14, 0.14, width + 0.1, P.steelDark);
  for (const sgn of [-1, 1]) {
    const bz = zCenter + sgn * (width * 0.44);
    h.beam([faceX, yTop - 0.72, bz], [faceX + roadDir * (reach * 0.86), yTop - 0.4, bz], 0.07, P.steelMid);
  }
}

/** Emits a pitched gabled coastal roof with exposed cedar rafter tails, ridge cap & traditional finials. */
function emitGableRoof(
  h: Harbour,
  baseY: number,
  d: number,
  w: number,
  rise: number,
  roofHex: number,
  wallHex: number,
  low: boolean,
): void {
  const halfD = d * 0.5 + 0.62;
  const roofW = w + 1.0;
  h.beam([-halfD, baseY - 0.12, 0], [0, baseY + rise, 0], 0.28, roofHex, roofW);
  h.beam([halfD, baseY - 0.12, 0], [0, baseY + rise, 0], 0.28, roofHex, roofW);
  // Crisp ridge tile beam + upturned ridge end finials + gable bargeboards
  h.box(0, baseY + rise + 0.16, 0, 0.38, 0.26, roofW + 0.18, P.slateRoof);
  for (const end of [-1, 1]) {
    h.box(0, baseY + rise + 0.36, end * (roofW * 0.5 + 0.04), 0.36, 0.34, 0.28, P.concreteMid);
  }
  for (const sgn of [-1, 1]) {
    h.box(sgn * halfD, baseY - 0.16, 0, 0.16, 0.26, roofW + 0.06, P.cedarDark);
    if (!low) {
      // Exposed cedar rafter tails & fascia brackets under overhanging eaves
      for (let rz = -w * 0.44; rz <= w * 0.44 + 0.01; rz += 1.45) {
        h.box(sgn * (halfD - 0.26), baseY - 0.26, rz, 0.55, 0.14, 0.12, P.cedar);
      }
    }
  }
  // Stepped gable infill walls inset beneath roof slopes
  const steps = 10;
  for (let k = 0; k < steps; k++) {
    const frac = (k + 0.55) / steps;
    const spanX = Math.max(0.6, d * (1 - frac * 0.96) - 0.35);
    const sh = (rise * 0.88) / steps;
    h.box(0, baseY + k * sh + sh * 0.48, 0, spanX, sh, w - 0.12, wallHex);
  }
  // Small louvered gable attic vent on both triangular ends
  for (const end of [-1, 1]) {
    h.box(0, baseY + rise * 0.48, end * (w * 0.5 - 0.02), 0.95, 0.56, 0.16, P.cedarDark);
  }
}

/** Emits a crisp wall-mounted split AC condenser unit with louvered grille and vertical pipe chase. */
function emitAcUnit(h: Harbour, x: number, y: number, z: number, facingX: number, facingZ: number): void {
  const isX = Math.abs(facingX) > 0;
  const sx = isX ? 0.42 : 0.78;
  const sz = isX ? 0.78 : 0.42;
  h.box(x, y, z, sx, 0.58, sz, P.concrete);
  // Dark louvered circular-style fan recess on outward face
  h.box(x + facingX * 0.2, y, z + facingZ * 0.2, isX ? 0.08 : 0.42, 0.38, isX ? 0.42 : 0.08, P.windowFrame);
  // Steel mounting bracket & conduit pipe chase running up into wall
  h.box(x - facingX * 0.06, y - 0.32, z - facingZ * 0.06, sx * 0.85, 0.08, sz * 0.85, P.steelDark);
  h.box(x - facingX * 0.1, y + 0.48, z - facingZ * 0.1, 0.09, 0.55, 0.09, P.concreteMid);
}

function emitPaperLantern(
  h: Harbour, batches: CityBatches, toWorld: WorldFn, yaw: number,
  lx: number, ly: number, lz: number, warmHex: number, nightMix: number,
): void {
  h.box(lx, ly, lz, 0.28, 0.44, 0.28, warmHex);
  h.box(lx, ly + 0.24, lz, 0.22, 0.07, 0.22, P.windowFrame);
  h.box(lx, ly - 0.24, lz, 0.22, 0.07, 0.22, P.windowFrame);
  if (nightMix > 0.15) {
    const p = toWorld(lx, ly, lz);
    batches.glow.push({ x: p.x, y: p.y, z: p.z, yaw, sx: 0.34, sy: 0.42, sz: 0.34, color: glow(warmHex, 1.05 * nightMix) });
  }
}

interface VillageLot {
  f: PlanFrame;
  cx: number;
  cz: number;
  side: -1 | 1;
  terraceY: number;
  kind: VillageKind;
  stories: number;
  w: number;
  d: number;
  seed: number;
  backTier?: boolean;
}

/** Emits articulated side/end elevations (drainpipes, windows with rain hoods, AC units, side door). */
function emitWrapAroundEndWalls(
  h: Harbour,
  lot: VillageLot,
  groundH: number,
  floorH: number,
  upperFloors: number,
  totalH: number,
  faceX: number,
  roadDir: 1 | -1,
  baseHex: number,
  low: boolean,
): void {
  const { terraceY: tY, w, d, kind, seed } = lot;
  for (const end of [-1, 1]) {
    const endZ = end * (w * 0.5 + 0.02);
    // Stone/cedar lower dado wrapping the corner cleanly
    h.box(0, tY + 0.42, endZ, d, 0.78, 0.18, baseHex);
    // Vertical galvanized corner downspout / rainwater pipe with wall brackets
    const pipeX = faceX - roadDir * 0.24;
    h.box(pipeX, tY + totalH * 0.5, endZ + end * 0.1, 0.12, totalH + 0.2, 0.12, P.steelMid);
    // Ground-floor side detail: utility service door on one end, shuttered window + AC on the other
    if (end < 0) {
      h.box(-roadDir * 0.9, tY + 1.1, endZ, 1.05, 2.15, 0.18, P.windowFrame);
      h.box(-roadDir * 0.9, tY + 1.08, endZ + end * 0.06, 0.88, 2.02, 0.08, kind === 'workshop' ? P.steelMid : P.cedarDark);
      h.box(-roadDir * 0.9, tY + 2.26, endZ + end * 0.24, 1.35, 0.12, 0.55, P.steelDark);
      if (!low) {
        // Electric meter box + vertical metal conduit on side wall
        h.box(roadDir * 1.4, tY + 1.45, endZ + end * 0.12, 0.48, 0.62, 0.22, P.concrete);
        h.box(roadDir * 1.4, tY + 2.4, endZ + end * 0.08, 0.07, 1.8, 0.07, P.steelMid);
      }
    } else if (!low) {
      emitAcUnit(h, roadDir * 1.2, tY + 1.0, endZ + end * 0.22, 0, end);
      h.box(-roadDir * 1.1, tY + 1.6, endZ, 1.5, 1.25, 0.16, P.windowFrame);
      h.box(-roadDir * 1.1, tY + 1.6, endZ + end * 0.08, 1.3, 1.05, 0.08, P.smokedGlass);
      h.box(-roadDir * 1.1, tY + 2.28, endZ + end * 0.18, 1.7, 0.1, 0.4, P.concreteMid);
    }

    // Upper-floor wrap-around windows with concrete sills, rain hoods & mullions
    for (let floor = 0; floor < upperFloors; floor++) {
      const cy = tY + groundH + floor * floorH + 1.5;
      for (const dx of [-d * 0.22, d * 0.22]) {
        h.box(dx, cy, endZ, 1.35, 1.48, 0.16, P.windowFrame);
        h.box(dx, cy, endZ + end * 0.08, 1.12, 1.26, 0.08, P.smokedGlass);
        h.box(dx, cy - 0.8, endZ + end * 0.08, 1.56, 0.12, 0.36, P.concrete);
        h.box(dx, cy + 0.8, endZ + end * 0.14, 1.52, 0.1, 0.34, P.steelDark);
        h.box(dx, cy, endZ + end * 0.14, 0.08, 1.28, 0.08, P.windowFrame);
      }
      if (!low && floor === 0 && (seed + end) % 2 === 0) {
        emitAcUnit(h, 0, cy - 0.55, endZ + end * 0.22, 0, end);
      }
    }
  }
}

/** Emits ground-floor residential, corner-shop, or touge-workshop streetfront architecture & props. */
function emitGroundFloorFrontage(
  h: Harbour,
  batches: CityBatches,
  lot: VillageLot,
  groundH: number,
  faceX: number,
  roadDir: 1 | -1,
  toWorld: WorldFn,
  yaw: number,
  h1: number,
  h2: number,
  h3: number,
  low: boolean,
): void {
  const { terraceY: tY, w, kind } = lot;
  const nightMix = Math.min(1, RENDER.nightGlow);
  const facePanelYaw = roadDir * Math.PI * 0.5;

  if (kind === 'residential') {
    const doorZ = (h2 > 0.5 ? 1 : -1) * (w * 0.28);
    // Recessed timber engawa doorway (2.2 m tall) + pitched cedar porch hood + stone entry step
    h.box(faceX + roadDir * 0.04, tY + 1.12, doorZ, 0.24, 2.24, 1.38, P.windowFrame);
    h.box(faceX + roadDir * 0.09, tY + 1.1, doorZ, 0.12, 2.1, 1.14, P.cedar);
    h.box(faceX + roadDir * 0.15, tY + 1.48, doorZ, 0.06, 0.82, 0.52, nightMix > 0.15 ? P.warmWindow : P.smokedGlass);
    h.box(faceX + roadDir * 0.42, tY + 0.09, doorZ, 0.78, 0.18, 1.65, P.concrete);
    h.beam([faceX, tY + 2.52, doorZ], [faceX + roadDir * 1.15, tY + 2.24, doorZ], 0.14, P.tileRoof, 2.15);
    // Vertical cedar `koshi` privacy lattice beside entrance
    for (let s = 0; s < (low ? 4 : 6); s++) {
      h.box(faceX + roadDir * 0.24, tY + 1.25, doorZ + Math.sign(doorZ) * (0.85 + s * 0.14), 0.12, 2.15, 0.06, P.cedarDark);
    }
    emitPaperLantern(h, batches, toWorld, yaw, faceX + roadDir * 0.34, tY + 1.92, doorZ - Math.sign(doorZ) * 0.82, P.warmLobby, nightMix);
    emitWindowBay(h, batches, toWorld, yaw, faceX, roadDir, tY + 1.55, -doorZ * 0.28, 1.42, 1.38, h1 > 0.3, true);
    emitWindowBay(h, batches, toWorld, yaw, faceX, roadDir, tY + 1.55, -doorZ * 1.1, 1.42, 1.38, h3 > 0.4, h2 > 0.45);
    if (!low) {
      // Cedar planter trough with layered coastal greenery + slatted wooden bench
      h.box(faceX + roadDir * 0.52, tY + 0.34, -doorZ * 0.7, 0.68, 0.58, 1.85, P.cedar);
      h.box(faceX + roadDir * 0.52, tY + 0.76, -doorZ * 0.7, 0.54, 0.42, 1.65, P.mossRock);
      h.box(faceX + roadDir * 0.48, tY + 0.96, -doorZ * 0.58, 0.38, 0.28, 0.75, P.foliageLight);
    }
    return;
  }

  if (kind === 'shop') {
    const doorZ = -w * 0.31;
    const winZ = w * 0.12;
    const dispW = Math.min(4.6, w * 0.52);
    const shopTypes = [
      { interior: 'SHOP_CAFE', sign: 'SIGN_TOUGE', blade: 'BLADE_CAFE', awning: P.terracotta },
      { interior: 'SHOP_RAMEN', sign: 'SIGN_RAMEN', blade: 'BLADE_RAMEN', awning: P.crimson },
      { interior: 'SHOP_BAKERY', sign: 'SIGN_MART', blade: 'BLADE_CAFE', awning: P.coastalTeal },
      { interior: 'SHOP_PARTS', sign: 'SIGN_AUTO', blade: 'BLADE_AUTO', awning: P.coastalNavy },
    ] as const;
    const st = shopTypes[Math.floor(h1 * shopTypes.length)];

    // Glazed timber corner doorway + threshold + hanging warm lantern
    h.box(faceX + roadDir * 0.05, tY + 1.15, doorZ, 0.22, 2.3, 1.42, P.windowFrame);
    h.box(faceX + roadDir * 0.1, tY + 1.15, doorZ, 0.1, 2.14, 1.2, nightMix > 0.15 ? P.warmLobby : P.smokedGlass);
    h.box(faceX + roadDir * 0.15, tY + 1.1, doorZ, 0.06, 0.1, 1.18, P.brass);
    emitPaperLantern(h, batches, toWorld, yaw, faceX + roadDir * 0.82, tY + 2.15, doorZ + 0.76, st.interior === 'SHOP_RAMEN' ? P.crimson : P.amber, nightMix);

    // Rich painted shop display window above tiled/cedar knee wall!
    h.box(faceX + roadDir * 0.08, tY + 0.36, winZ, 0.26, 0.72, dispW + 0.28, P.cedarDark);
    h.box(faceX + roadDir * 0.04, tY + 1.66, winZ, 0.18, 1.9, dispW + 0.24, P.windowFrame);
    h.panel(faceX + roadDir * 0.14, tY + 1.66, winZ, dispW, 1.72, st.interior, 0xffffff, facePanelYaw);
    // Warm sidewalk light spill in front of lit shopfront at night
    if (nightMix > 0.15) {
      const lp = toWorld(faceX + roadDir * 1.4, tY + 0.06, winZ);
      batches.pools.push({ x: lp.x, y: lp.y, z: lp.z, yaw, sx: 5.2, sy: 1, sz: dispW + 1.4, color: new THREE.Color(P.warmLobby).multiplyScalar(0.16 * nightMix) });
    }

    // Striped coastal awning (y = 2.92) + illuminated fascia signboard cleanly BELOW 2nd-floor balcony slab!
    emitStripedAwning(h, faceX, roadDir, tY + 2.9, 0, w * 0.92, 1.48, st.awning, low);
    h.box(faceX + roadDir * 0.2, tY + 3.4, 0, 0.26, 0.88, Math.min(5.6, w * 0.68), P.steelDark);
    h.panel(faceX + roadDir * 0.35, tY + 3.4, 0, Math.min(5.4, w * 0.65), 0.76, st.sign, 0xffffff, facePanelYaw);
    emitBladeSign(h, faceX, roadDir, tY + 5.15, -w * 0.44, 1.15, 2.25, st.blade);

    // Street-level furniture: illuminated vending machine + A-frame menu board + crates
    if (!low) {
      const vendZ = w * 0.4;
      h.box(faceX + roadDir * 0.45, tY + 0.94, vendZ, 0.72, 1.88, 1.08, P.plasterLight);
      h.panel(faceX + roadDir * 0.83, tY + 1.02, vendZ, 0.96, 1.62, 'VENDING', 0xffffff, facePanelYaw);
      // A-frame menu stand beside entrance
      const boardZ = doorZ + 1.05;
      h.box(faceX + roadDir * 0.95, tY + 0.52, boardZ, 0.32, 0.98, 0.64, P.cedarDark);
      h.box(faceX + roadDir * 1.12, tY + 0.56, boardZ, 0.05, 0.72, 0.52, P.windowFrame);
      h.box(faceX + roadDir * 1.15, tY + 0.62, boardZ, 0.04, 0.08, 0.36, P.awningCream);
    }
    return;
  }

  // ---- TOUGE TUNING WORKSHOP ----
  const bayZ = w * 0.12;
  const bayW = Math.min(4.6, w * 0.52);
  const doorZ = -w * 0.35;
  // Concrete portal surround framing the open service bay
  h.box(faceX + roadDir * 0.16, tY + 1.85, bayZ - bayW * 0.52, 0.46, 3.7, 0.48, P.concrete);
  h.box(faceX + roadDir * 0.16, tY + 1.85, bayZ + bayW * 0.52, 0.46, 3.7, 0.48, P.concrete);
  h.box(faceX + roadDir * 0.16, tY + 3.55, bayZ, 0.52, 0.46, bayW + 0.94, P.concrete);
  // Partially raised corrugated painted roll-up shutter header (`SHUTTER_WORK`) + deep open bay (`WORKSHOP_INT`)
  h.box(faceX + roadDir * 0.05, tY + 2.86, bayZ, 0.16, 1.06, bayW - 0.12, P.shutterMetal);
  h.panel(faceX + roadDir * 0.15, tY + 2.86, bayZ, bayW - 0.18, 1.0, 'SHUTTER_WORK', 0xffffff, facePanelYaw);
  h.box(faceX - roadDir * 0.02, tY + 1.2, bayZ, 0.12, 2.34, bayW - 0.16, P.windowFrame);
  h.panel(faceX + roadDir * 0.06, tY + 1.2, bayZ, bayW - 0.24, 2.26, 'WORKSHOP_INT', 0xffffff, facePanelYaw);
  // Physical 3D red steel lift columns right inside bay threshold for real parallax depth
  for (const sgn of [-1, 1]) {
    h.box(faceX + roadDir * 0.14, tY + 1.12, bayZ + sgn * (bayW * 0.34), 0.16, 2.2, 0.18, P.crimson);
  }
  // Personnel steel door + bulkhead lamp
  h.box(faceX + roadDir * 0.04, tY + 1.08, doorZ, 0.2, 2.16, 1.12, P.windowFrame);
  h.box(faceX + roadDir * 0.09, tY + 1.08, doorZ, 0.1, 2.02, 0.96, P.steelMid);
  h.box(faceX + roadDir * 0.15, tY + 1.45, doorZ, 0.05, 0.48, 0.42, P.smokedGlass);
  // Cantilevered steel service canopy with diagonal suspension tie-rods & under-canopy work lights
  h.box(faceX + roadDir * 0.85, tY + 3.74, 0, 1.72, 0.22, w * 0.94, P.steelDark);
  for (const sgn of [-1, 1]) {
    h.beam([faceX, tY + 4.45, sgn * w * 0.4], [faceX + roadDir * 1.55, tY + 3.82, sgn * w * 0.4], 0.08, P.steelMid);
  }
  if (nightMix > 0.15) {
    for (const dz of [-bayW * 0.28, bayW * 0.28]) {
      const dl = toWorld(faceX + roadDir * 1.08, tY + 3.58, bayZ + dz);
      batches.glow.push({ x: dl.x, y: dl.y, z: dl.z, yaw, sx: 0.36, sy: 0.12, sz: 0.48, color: glow(0xffe4b4, 1.0 * nightMix) });
    }
    const lp = toWorld(faceX + roadDir * 1.6, tY + 0.06, bayZ);
    batches.pools.push({ x: lp.x, y: lp.y, z: lp.z, yaw, sx: 5.6, sy: 1, sz: bayW + 1.4, color: new THREE.Color(0xffe0a8).multiplyScalar(0.18 * nightMix) });
  }
  // Crisp workshop fascia signboard (`SIGN_AUTO`) + projecting blade (`BLADE_AUTO`)
  h.box(faceX + roadDir * 0.2, tY + groundH + 0.62, bayZ, 0.26, 1.15, Math.min(5.2, w * 0.56), P.steelDark);
  h.panel(faceX + roadDir * 0.35, tY + groundH + 0.62, bayZ, Math.min(5.0, w * 0.53), 1.02, 'SIGN_AUTO', 0xffffff, facePanelYaw);
  emitBladeSign(h, faceX, roadDir, tY + 5.1, -w * 0.44, 1.15, 2.25, 'BLADE_AUTO');

  if (!low) {
    // Stacked slick tyres + red rolling tool chest + blue/amber oil drum
    for (let ty = 0; ty < 3; ty++) {
      h.cylinder(faceX + roadDir * 0.86, tY + 0.18 + ty * 0.28, bayZ + bayW * 0.58, 0.72, 0.24, P.windowFrame);
    }
    h.box(faceX + roadDir * 0.62, tY + 0.56, doorZ + 1.15, 0.65, 1.1, 0.95, P.crimson);
    h.box(faceX + roadDir * 0.96, tY + 0.68, doorZ + 1.15, 0.06, 0.08, 0.78, P.spireSilver);
    h.cylinder(faceX + roadDir * 0.85, tY + 0.46, doorZ - 0.85, 0.58, 0.92, P.coastalTeal);
  }
}

function emitVillageRoof(
  h: Harbour,
  lot: VillageLot,
  roofY: number,
  roadDir: 1 | -1,
  wallHex: number,
  h1: number,
  h2: number,
  h3: number,
  low: boolean,
): void {
  const { w, d, kind } = lot;
  if (kind === 'residential') {
    emitGableRoof(h, roofY, d - 0.1, w - 0.1, 1.9 + h2 * 0.75, h1 > 0.45 ? P.slateRoof : P.tileRoof, wallHex, low);
    if (!low && h3 > 0.48) {
      // Rooftop solar panel array tilted neatly on the roof slope + slim TV antenna mast
      h.box(roadDir * d * 0.16, roofY + 1.2, -w * 0.16, 1.8, 0.12, 2.6, P.coastalNavy);
      h.box(-roadDir * d * 0.12, roofY + 3.1, w * 0.28, 0.07, 2.2, 0.07, P.spireSilver);
      h.box(-roadDir * d * 0.12, roofY + 3.9, w * 0.28, 1.1, 0.06, 0.06, P.spireSilver);
    }
  } else if (kind === 'workshop') {
    // Sloped corrugated shed roof with exposed end purlins + exhaust stack + roof HVAC box
    h.beam([-d * 0.54, roofY + 1.55, 0], [d * 0.54, roofY + 0.25, 0], 0.28, P.slateRoof, w + 0.78);
    h.box(0, roofY + 0.48, 0, d - 0.2, 0.92, w - 0.15, wallHex);
    h.cylinder(-roadDir * d * 0.18, roofY + 1.85, w * 0.22, 0.86, 1.6, P.spireSilver);
    h.cylinder(-roadDir * d * 0.18, roofY + 2.75, w * 0.22, 1.15, 0.22, P.steelMid);
    if (!low) {
      h.box(-roadDir * d * 0.22, roofY + 1.55, -w * 0.24, 1.8, 0.95, 1.6, P.steelMid);
    }
  } else if (h3 > 0.42) {
    emitGableRoof(h, roofY, d - 0.15, w - 0.1, 1.6, h2 > 0.5 ? P.terracottaDark : P.tileRoof, wallHex, low);
  } else {
    // Japanese townhouse parapet roof with coping, steel-legged water tank, railing & comms mast
    h.box(0, roofY + 0.38, 0, d + 0.2, 0.78, w + 0.2, P.slateRoof);
    h.box(0, roofY + 0.8, 0, d + 0.36, 0.16, w + 0.36, P.concrete);
    if (!low) {
      const tx = -roadDir * d * 0.2;
      const tz = -w * 0.2;
      h.cylinder(tx, roofY + 1.85, tz, 1.5, 1.5, P.concrete);
      h.cylinder(tx, roofY + 2.66, tz, 1.6, 0.14, P.steelMid);
      for (const ox of [-0.52, 0.52]) {
        for (const oz of [-0.52, 0.52]) {
          h.box(tx + ox, roofY + 1.02, tz + oz, 0.1, 0.65, 0.1, P.steelDark);
        }
      }
      // Rooftop terrace steel safety fence facing street
      h.box(roadDir * (d * 0.46), roofY + 1.15, w * 0.1, 0.08, 0.72, w * 0.58, P.steelMid);
      h.box(-roadDir * d * 0.16, roofY + 1.18, w * 0.24, 1.5, 0.82, 1.3, P.steelMid);
    }
  }
}

function emitVillageBuilding(h: Harbour, batches: CityBatches, lot: VillageLot, low: boolean): void {
  const { f, cx, cz, side, terraceY: tY, kind, stories, w, d, seed } = lot;
  const yaw = headingOf(f.tx, f.tz);
  const roadDir: 1 | -1 = side;
  const faceX = roadDir * (d * 0.5);
  const toWorld: WorldFn = (lx, ly, lz) => ({ x: cx - f.rx * lx + f.tx * lz, y: ly, z: cz - f.rz * lx + f.tz * lz });

  const h1 = kuroganeHash(cx, cz, seed + 1);
  const h2 = kuroganeHash(cx, cz, seed + 2);
  const h3 = kuroganeHash(cx, cz, seed + 3);

  h.at(cx, cz, yaw);

  // 1. Stone & concrete retaining terrace plinth (grounded cleanly below y = -1.8 m)
  const plinthH = Math.max(1.8, tY + 1.8);
  const apronExtra = 2.6;
  const plinthCenterX = roadDir * (apronExtra * 0.38);
  const plinthD = d + apronExtra;
  const plinthW = w + 1.8;
  h.box(plinthCenterX, tY - plinthH * 0.5, 0, plinthD, plinthH, plinthW, P.basaltMid);
  h.box(plinthCenterX, tY - 0.14, 0, plinthD + 0.4, 0.34, plinthW + 0.4, P.concreteMid);
  const apronEdgeX = faceX + roadDir * 1.95;
  if (tY > 2.5) {
    for (const dz of [-w * 0.36, 0, w * 0.36]) {
      h.box(apronEdgeX - roadDir * 0.25, tY - plinthH * 0.48, dz, 0.65, plinthH - 0.4, 0.82, P.concreteDark);
    }
  }
  // Low terrace parapet railing leaving entrance approach open
  h.box(apronEdgeX, tY + 0.5, -w * 0.28, 0.12, 0.86, w * 0.42, P.steelMid);
  h.box(apronEdgeX, tY + 0.96, -w * 0.28, 0.16, 0.1, w * 0.44, P.concrete);

  // 2. Multi-tone building massing, slab stringcourses, corner pilasters & optional upper bay volume
  const groundH = kind === 'workshop' ? 3.85 : kind === 'shop' ? 3.92 : 3.05;
  const floorH = 3.05;
  const upperFloors = Math.max(1, stories - 1);
  const totalH = groundH + upperFloors * floorH;

  const palettes = {
    residential: [P.plasterCream, P.plasterWarm, P.plasterSage, P.plasterLight] as const,
    shop: [P.plasterWarm, P.plasterSand, P.plasterCream] as const,
    workshop: [P.concreteMid, P.plasterSand, P.concrete] as const,
  };
  const pal = palettes[kind];
  const wallHex = pal[Math.floor(h1 * pal.length)];
  const baseHex = kind === 'workshop' ? P.concreteDark : kind === 'shop' ? P.cedarDark : P.concreteMid;

  h.box(0, tY + groundH * 0.5, 0, d, groundH, w, kind === 'residential' ? wallHex : baseHex);
  h.box(0, tY + groundH + upperFloors * floorH * 0.5, 0, d - 0.2, upperFloors * floorH, w - 0.1, wallHex);
  h.box(0, tY + groundH, 0, d + 0.26, 0.26, w + 0.26, P.concrete);
  for (let fl = 1; fl < upperFloors; fl++) {
    h.box(0, tY + groundH + fl * floorH, 0, d + 0.18, 0.2, w + 0.18, P.concreteMid);
  }
  for (const dz of [-w * 0.48, w * 0.48]) {
    h.box(faceX, tY + totalH * 0.5, dz, 0.34, totalH, 0.38, P.concrete);
  }
  // Front lower dado band & cedar architectural cladding accent panel
  h.box(faceX + roadDir * 0.03, tY + 0.36, 0, 0.18, 0.65, w, baseHex);
  if (kind !== 'workshop') {
    const screenZ = (h2 > 0.5 ? 1 : -1) * w * 0.37;
    for (let slat = 0; slat < (low ? 3 : 6); slat++) {
      h.box(faceX + roadDir * 0.24, tY + groundH + 1.25, screenZ + (slat - 2.5) * 0.16, 0.2, 2.2, 0.08, h3 > 0.5 ? P.cedar : P.cedarDark);
    }
  }

  emitWrapAroundEndWalls(h, lot, groundH, floorH, upperFloors, totalH, faceX, roadDir, baseHex, low);
  emitGroundFloorFrontage(h, batches, lot, groundH, faceX, roadDir, toWorld, yaw, h1, h2, h3, low);

  // 3. Upper-floor mullioned windows, projecting bay windows & multi-baluster balconies
  const cols = w >= 10.2 ? 3 : 2;
  const colSpan = w * 0.68;
  for (let fl = 0; fl < upperFloors; fl++) {
    const flBaseY = tY + groundH + fl * floorH;
    const winY = flBaseY + 1.52;
    for (let c = 0; c < cols; c++) {
      const zOff = cols === 2 ? (c === 0 ? -w * 0.22 : w * 0.22) : -colSpan * 0.5 + (c / (cols - 1)) * colSpan;
      const litHash = kuroganeHash(cx + c * 7, cz + fl * 13, seed + 19);
      emitWindowBay(
        h, batches, toWorld, yaw, faceX - roadDir * 0.08, roadDir, winY, zOff,
        kind === 'workshop' ? 1.8 : 1.38, kind === 'workshop' ? 1.2 : 1.4,
        litHash > 0.38, litHash > 0.52,
      );
    }
    if (kind !== 'workshop' && (fl === 0 || (fl === 1 && h2 > 0.42))) {
      const balW = w * 0.62;
      const balZ = (h1 > 0.5 ? 1 : -1) * w * 0.12;
      h.box(faceX + roadDir * 0.5, flBaseY + 0.12, balZ, 1.0, 0.22, balW, P.concrete);
      h.box(faceX + roadDir * 0.94, flBaseY + 0.28, balZ, 0.1, 0.12, balW, P.steelMid);
      const railCount = low ? 5 : 9;
      for (let bar = 0; bar < railCount; bar++) {
        h.box(faceX + roadDir * 0.94, flBaseY + 0.66, balZ - balW * 0.48 + (bar * balW * 0.96) / (railCount - 1), 0.08, 0.8, 0.08, P.steelMid);
      }
      h.box(faceX + roadDir * 0.94, flBaseY + 1.09, balZ, 0.14, 0.08, balW + 0.08, P.cedar);
      if (!low) {
        for (const sgn of [-1, 1]) {
          h.box(faceX + roadDir * 0.5, flBaseY + 0.62, balZ + sgn * (balW * 0.5 - 0.05), 0.94, 0.88, 0.1, P.steelMid);
        }
        // Balcony flower planter & wall-mounted AC condenser
        h.box(faceX + roadDir * 0.78, flBaseY + 0.48, balZ - balW * 0.24, 0.34, 0.36, 1.15, P.terracotta);
        h.box(faceX + roadDir * 0.78, flBaseY + 0.78, balZ - balW * 0.24, 0.3, 0.32, 1.05, P.foliageLight);
        emitAcUnit(h, faceX + roadDir * 0.28, flBaseY + 0.58, -balZ * 1.45, roadDir, 0);
      }
    } else if (!low && kind === 'residential' && fl === 1) {
      // Projecting upper-floor timber bay window box for silhouette depth
      h.box(faceX + roadDir * 0.34, winY, 0, 0.68, 1.85, 2.45, P.cedarDark);
      h.box(faceX + roadDir * 0.38, winY - 0.96, 0, 0.78, 0.16, 2.6, P.concrete);
      h.box(faceX + roadDir * 0.38, winY + 0.98, 0, 0.82, 0.16, 2.65, P.slateRoof);
      emitWindowBay(h, batches, toWorld, yaw, faceX + roadDir * 0.68, roadDir, winY, 0, 1.95, 1.38, h3 > 0.35, true);
    }
  }

  emitVillageRoof(h, lot, tY + totalH, roadDir, wallHex, h1, h2, h3, low);
}

/** Emits a grounded concrete hillside stairway with individual risers, handrails & lantern bollards. */
function emitTerraceStaircase(
  h: Harbour,
  batches: CityBatches,
  f: PlanFrame,
  side: -1 | 1,
  latInner: number,
  yBot: number,
  yTop: number,
  low: boolean,
): void {
  const yaw = headingOf(f.tx, f.tz);
  const cx = f.x + f.rx * (side * latInner);
  const cz = f.z + f.rz * (side * latInner);
  const roadDir: 1 | -1 = side;
  const run = 5.4;
  const steps = low ? 5 : 8;
  const dy = Math.max(2.0, yTop - yBot);

  h.at(cx, cz, yaw);
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const sx = -roadDir * (t * run);
    const syTop = yBot + ((i + 1) / steps) * dy;
    const blockH = Math.max(1.2, syTop + 1.6);
    h.box(sx, syTop - blockH * 0.5, 0, run / steps + 0.18, blockH, 2.3, i % 2 === 0 ? P.concrete : P.concreteMid);
  }
  h.box(-roadDir * (run + 0.9), yTop - 0.2, 0, 2.1, 0.45, 2.7, P.concrete);
  for (const dz of [-1.1, 1.1]) {
    h.beam([0, yBot + 1.0, dz], [-roadDir * run, yTop + 1.0, dz], 0.1, P.steelMid);
    h.box(0, yBot + 0.5, dz, 0.12, 1.0, 0.12, P.steelDark);
    h.box(-roadDir * run, yTop + 0.5, dz, 0.12, 1.0, 0.12, P.steelDark);
  }
  const lanternCol = cityAccent(P.amber, RENDER.neonBrightness * 1.0, cx, cz);
  for (const [lx, ly] of [[0.2 * roadDir, yBot + 1.12], [-roadDir * (run + 0.3), yTop + 1.12]] as const) {
    h.box(lx, ly - 0.52, 1.1, 0.26, 0.92, 0.26, P.steelDark);
    h.box(lx, ly + 0.22, 1.1, 0.34, 0.08, 0.34, P.cedarDark);
    batches.glow.push({
      x: cx - f.rx * lx + f.tx * 1.1,
      y: ly,
      z: cz - f.rz * lx + f.tz * 1.1,
      yaw,
      sx: 0.22,
      sy: 0.32,
      sz: 0.22,
      color: lanternCol,
    });
  }
}

/**
 * Emits K5 Terraced Switchback Village: articulated coastal residences, shops & tuning workshops,
 * connected retaining terraces, stepped lantern stairs, and drift rubber decals.
 */
export function emitKuroganeVillage(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const placed: [number, number][] = [];

  interface StripSpec {
    edgeId: string;
    us: readonly number[];
    side: -1 | 1;
    extraLat: number;
    yOffset: number;
    kinds: readonly VillageKind[];
    stories: readonly number[];
    backTier?: boolean;
  }

  const strips: readonly StripSpec[] = [
    { edgeId: 's4aSwitchback1', us: [16, 35, 54, 73, 92, 110], side: 1, extraLat: 8.6, yOffset: -0.15, kinds: ['shop', 'workshop', 'residential', 'shop', 'residential', 'workshop'], stories: [2, 2, 3, 3, 2, 2] },
    { edgeId: 's4aSwitchback1', us: [26, 52, 78, 102], side: 1, extraLat: 20.5, yOffset: 4.0, kinds: ['residential', 'residential', 'shop', 'residential'], stories: [3, 2, 3, 2], backTier: true },
    { edgeId: 's4aSwitchback1', us: [24, 54, 84], side: -1, extraLat: 8.8, yOffset: -0.15, kinds: ['residential', 'shop', 'residential'], stories: [2, 2, 3] },
    { edgeId: 's4bChute', us: [18, 38, 58, 78, 98, 118, 138], side: 1, extraLat: 8.6, yOffset: -0.2, kinds: ['shop', 'residential', 'workshop', 'residential', 'shop', 'residential', 'shop'], stories: [2, 3, 2, 2, 3, 2, 2] },
    { edgeId: 's4bChute', us: [26, 50, 74, 98, 124], side: -1, extraLat: 8.8, yOffset: 0.25, kinds: ['residential', 'workshop', 'shop', 'residential', 'shop'], stories: [3, 2, 2, 3, 2] },
    { edgeId: 's4cSwitchback2', us: [16, 34, 52, 70, 88], side: -1, extraLat: 8.6, yOffset: -0.1, kinds: ['workshop', 'shop', 'residential', 'shop', 'residential'], stories: [2, 3, 3, 2, 2] },
    { edgeId: 's4cSwitchback2', us: [26, 54, 80], side: -1, extraLat: 20.2, yOffset: 3.8, kinds: ['residential', 'residential', 'shop'], stories: [2, 3, 2], backTier: true },
    { edgeId: 's4cSwitchback2', us: [22, 46], side: 1, extraLat: 8.8, yOffset: -0.2, kinds: ['shop', 'residential'], stories: [2, 2] },
  ];

  let idx = 0;
  for (const sp of strips) {
    const edge = route.edgeById(sp.edgeId);
    if (!edge) continue;
    for (let k = 0; k < sp.us.length; k++) {
      if (low && sp.backTier) {
        idx++;
        continue;
      }
      const u = sp.us[k];
      const f = edgeFrame(edge, Math.min(edge.length - 4, u), 0.5, 0.5);
      const outer = sp.side < 0 ? f.leftOuter : f.rightOuter;
      const lat = sp.side * (outer + sp.extraLat);
      const cx = f.x + f.rx * lat;
      const cz = f.z + f.rz * lat;

      // Preserve S4c Bridge Reveal Gate (x in [-375, -285], z in [-55, 35])
      if (cx >= -375 && cx <= -285 && cz >= -55 && cz <= 35) {
        idx++;
        continue;
      }
      const d = sp.backTier ? 8.0 : 8.4;
      const w = 9.4 + (idx % 3) * 1.4;
      if (!isClearOfAllEdges(route, cx, cz, d * 0.5 + 2.2)) {
        idx++;
        continue;
      }
      if (kuroganeWaterClearance(route, cx, cz) < 6.0) {
        idx++;
        continue;
      }
      if (placed.some(([px, pz]) => Math.hypot(px - cx, pz - cz) < 11.2)) {
        idx++;
        continue;
      }
      placed.push([cx, cz]);

      emitVillageBuilding(h, batches, {
        f,
        cx,
        cz,
        side: sp.side,
        terraceY: Math.max(0.4, f.y + sp.yOffset),
        kind: sp.kinds[k % sp.kinds.length],
        stories: sp.stories[k % sp.stories.length],
        w,
        d,
        seed: idx * 13 + 7,
        backTier: sp.backTier,
      }, low);

      if (!sp.backTier && k % 2 === 0) {
        const stairU = Math.min(edge.length - 6, u + 9.5);
        const fs = edgeFrame(edge, stairU, 0.5, 0.5);
        const sOuter = sp.side < 0 ? fs.leftOuter : fs.rightOuter;
        const sx = fs.x + fs.rx * (sp.side * (sOuter + 5.8));
        const sz = fs.z + fs.rz * (sp.side * (sOuter + 5.8));
        if (
          !(sx >= -375 && sx <= -285 && sz >= -55 && sz <= 35)
          && isClearOfAllEdges(route, sx, sz, 3.2)
          && kuroganeWaterClearance(route, sx, sz) > 5.0
        ) {
          emitTerraceStaircase(h, batches, fs, sp.side, sOuter + 3.2, Math.max(0.2, fs.y - 0.15), fs.y + 3.8, low);
        }
      }
      idx++;
    }
  }

  addDriftHairpinRubberMesh(batches, route);
}
