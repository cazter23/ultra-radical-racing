// GPU-instanced Japanese cherry trees, weeping willows, temple cedars, Japanese maples,
// bamboo groves & spring azalea/garden shrub scatter pass for C7 ("Sakuragi Old Town & Canal").
// Node-safe, deterministic (independent of race RNG), strictly enforces 3D road/underpass/overpass/jump
// clearances, canal/tram corridors, building keepouts, and hero Pagoda/Depot sightlines.
import type { CompiledEdge, NetworkRoute } from '../../track/NetworkRoute';
import type { XZ } from '../../track/route';
import type { CityBatches } from '../cityKit';
import { edgeFrame, type NetworkCityPlan } from '../cityPlanning';
import { groundHash, pointInPolygon2D } from '../groundContinuityPlan';
import {
  buildInstancedFoliageMesh,
  createBambooGroveGeometry,
  createCoastalCedarGeometry,
  createGardenShrubClusterGeometry,
  createJapaneseMapleGeometry,
  createSakuraArchTreeGeometry,
  createSakuraTreeGeometry,
  createWeepingWillowGeometry,
  type FoliageInstance,
} from '../instancedFoliage';
import {
  SAKURAGI_DEPOT_POS,
  SAKURAGI_FOOTBRIDGE_Z,
  SAKURAGI_MAIN_CANAL_X,
  SAKURAGI_MAIN_CANAL_Z_RANGE,
  SAKURAGI_PAGODA_POS,
  SAKURAGI_TRAM_X,
  SAKURAGI_TRAM_Z_RANGE,
  type SakuragiTreeAnchor,
} from './sakuragiCommon';
import {
  buildSakuragiBuildingKeepouts,
  pointInsideKeepouts,
  sakuragiGroundExclusions,
  type SakuragiBuildingKeepout,
  type SakuragiTerrainSurface,
} from './sakuragiTerrain';

// Per-instance multiplicative tint palettes around white (keeps vertex colors rich & varied)
const SAKURA_TINTS = [0xffffff, 0xffeff4, 0xf7dfe7, 0xfff5f8, 0xf2d8e2, 0xffeef2] as const;
const WILLOW_TINTS = [0xffffff, 0xeef7e4, 0xdfedd4, 0xf4fae8, 0xd8e8cc] as const;
const CEDAR_TINTS = [0x9eb898, 0x8aa88a, 0xa8c29e, 0x7d9984, 0xb2c9a4, 0x88a490] as const;
const MAPLE_TINTS = [
  0xffffff, // lush spring lime-emerald
  0xeef5d8, // sunlit chartreuse
  0xd8e8c8, // shaded moss maple
  0xf2b596, // subtle warm bronze-coral spring shoots
  0xe8947a, // ornamental red-leaf nomura-momiji accent
  0xe2f0cc, // fresh spring leaf
] as const;
const BAMBOO_TINTS = [0xffffff, 0xeef5de, 0xdbe8cc, 0xf4fae6] as const;
const SHRUB_TINTS = [0xffffff, 0xf8e8f0, 0xe8f0f8, 0xf2f6e4, 0xffeef6, 0xe2edd8] as const;

function h01(a: number, b: number, salt: number): number {
  return groundHash(a, b, salt);
}

interface EdgeBound {
  e: CompiledEdge;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Conservative 3D clearance & sightline oracle for all C7 instanced foliage. */
class SakuragiClearanceOracle {
  private readonly edgeBounds: EdgeBound[];
  private readonly exclusions: XZ[][];
  private readonly keepouts: SakuragiBuildingKeepout[];
  private readonly s5EndX: number;
  private readonly s5EndZ: number;

  constructor(route: NetworkRoute, plan?: NetworkCityPlan) {
    this.exclusions = sakuragiGroundExclusions(route);
    this.keepouts = buildSakuragiBuildingKeepouts(route, plan);
    this.edgeBounds = route.compiledEdges.map(e => {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxOff = 0;
      for (let i = 0; i < e.sampleCount; i++) {
        const x = e.px[i], z = e.pz[i];
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
        const off = Math.max(Math.abs(e.leftRibbonOffsets[i]), Math.abs(e.rightRibbonOffsets[i]));
        if (off > maxOff) maxOff = off;
      }
      const pad = maxOff + 14.0;
      return { e, minX: minX - pad, maxX: maxX + pad, minZ: minZ - pad, maxZ: maxZ + pad };
    });
    const s5 = route.edgeById('s5DrawbridgeJump');
    if (s5) {
      const fEnd = edgeFrame(s5, s5.length, 0, 0);
      this.s5EndX = fEnd.x;
      this.s5EndZ = fEnd.z;
    } else {
      this.s5EndX = -150;
      this.s5EndZ = 225;
    }
  }

  /**
   * Checks 3D clearance of a vertical cylinder `[baseY, baseY + topHeight]` of radius `horizRad`
   * against every compiled road edge (respecting `canalUnderpass`, `canalOverpass`, and `s5DrawbridgeJump` crest).
   */
  isClearOfRoads3D(x: number, baseY: number, z: number, horizRad: number, topHeight: number): boolean {
    const topY = baseY + topHeight;
    for (let bi = 0; bi < this.edgeBounds.length; bi++) {
      const eb = this.edgeBounds[bi];
      if (x < eb.minX || x > eb.maxX || z < eb.minZ || z > eb.maxZ) continue;
      const e = eb.e;
      for (let i = 0; i < e.sampleCount - 1; i++) {
        const ax = e.px[i], az = e.pz[i], bx = e.px[i + 1], bz = e.pz[i + 1];
        const dx = bx - ax, dz = bz - az;
        const len = Math.hypot(dx, dz) || 1;
        const tx = dx / len, tz = dz / len;
        const px = x - ax, pz = z - az;
        const along = px * tx + pz * tz;
        if (along < -horizRad || along > len + horizRad) continue;
        const lat = -px * tz + pz * tx;
        const lo = Math.abs(e.leftRibbonOffsets[i]) + horizRad;
        const ro = Math.abs(e.rightRibbonOffsets[i]) + horizRad;
        if (lat > -lo && lat < ro) {
          const roadY = Math.max(e.py[i], e.py[i + 1]);
          const minRoadY = Math.min(e.py[i], e.py[i + 1]);
          const headroom =
            e.id === 's5DrawbridgeJump' && e.sampleU[i] >= 180 && e.sampleU[i] <= 240
              ? roadY + 9.6
              : e.id === 'canalUnderpass'
                ? roadY + 7.6
                : roadY + 6.5;
          if (topY >= minRoadY - 0.55 && baseY < headroom) return false;
        }
      }
    }
    return true;
  }

  /** Keeps trunks/bases out of both canal basins, sunken cuttings, and the S0 West tramway. */
  isClearOfCanalsAndTram(x: number, z: number, rad: number, allowCanalEdge = false): boolean {
    const canalPad = allowCanalEdge ? Math.max(0.2, rad * 0.35) : rad;
    const [cz0, cz1] = SAKURAGI_MAIN_CANAL_Z_RANGE;
    if (
      x > SAKURAGI_MAIN_CANAL_X - 14.5 - canalPad &&
      x < SAKURAGI_MAIN_CANAL_X + 14.5 + canalPad &&
      z > cz0 - 1.5 - canalPad &&
      z < cz1 + 1.5 + canalPad
    ) {
      return false;
    }
    if (x > 112.5 - canalPad && x < 139.5 + canalPad && z > -506 - canalPad && z < -358 + canalPad) {
      return false;
    }
    const [tz0, tz1] = SAKURAGI_TRAM_Z_RANGE;
    if (
      x > SAKURAGI_TRAM_X - 3.6 - rad &&
      x < SAKURAGI_TRAM_X + 3.6 + rad &&
      z > tz0 - 4 - rad &&
      z < tz1 + 4 + rad
    ) {
      return false;
    }
    for (let i = 0; i < this.exclusions.length; i++) {
      if (pointInPolygon2D(this.exclusions[i], x, z)) return false;
    }
    return true;
  }

  isClearOfBuildings(x: number, z: number, extraPad = 0): boolean {
    return !pointInsideKeepouts(this.keepouts, x, z, extraPad);
  }

  /** Protects the Pagoda summit/stairs/bell pavilion, J1->Pagoda view beam, and S5->Depot clocktower cone. */
  isClearOfHeroSightlines(x: number, z: number, estTopY: number): boolean {
    const [px, , pz] = SAKURAGI_PAGODA_POS;
    const dx = x - px;
    const dz = z - pz;
    // Rotate into Pagoda local coordinates (`yaw = 0.22`)
    const ca = Math.cos(0.22), sa = Math.sin(0.22);
    const lx = dx * ca - dz * sa;
    const lz = dx * sa + dz * ca;
    // Keep summit terrace (`[-11.5..11.5]`), stairs (`lx in [-6.5..6.5], lz in [9..39]`), and Bell Pavilion clear
    if (Math.abs(lx) < 11.5 && Math.abs(lz) < 11.5) return false;
    if (Math.abs(lx) < 6.8 && lz >= 8.5 && lz <= 40.0) return false;
    if (Math.hypot(lx + 17.5, lz - 8.5) < 8.8) return false;

    // Preserve central J1/S1 -> Pagoda sightline beam for tall trees (`estTopY > 10.5 m`)
    if (estTopY > 10.5 && z > -356 && z < -262) {
      const t = (z - -262) / (-356 - -262);
      const beamX = 42 + t * (px - 42);
      if (Math.abs(x - beamX) < 11.5) return false;
    }

    // Preserve S5 landing -> Red-Brick Tram Depot clocktower cone
    const [depX, , depZ] = SAKURAGI_DEPOT_POS;
    const sx = depX - this.s5EndX;
    const sz = depZ - this.s5EndZ;
    const sLen = Math.hypot(sx, sz) || 1;
    const along = ((x - this.s5EndX) * sx + (z - this.s5EndZ) * sz) / sLen;
    if (along > -6 && along < sLen + 14) {
      const perp = Math.abs(-(x - this.s5EndX) * (sz / sLen) + (z - this.s5EndZ) * (sx / sLen));
      if (perp < (estTopY > 4.0 ? 15.0 : 10.0)) return false;
    }

    // Keep curved canal pedestrian footbridge landings clear
    if (Math.abs(z - SAKURAGI_FOOTBRIDGE_Z) < 4.5 && Math.abs(x - SAKURAGI_MAIN_CANAL_X) < 20.5) return false;
    return true;
  }
}

/**
 * Emits all 7 GPU-instanced Japanese foliage & garden craft layers for Course 7 ("Sakuragi Old Town & Canal").
 */
export function emitSakuragiForest(
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
  surface: SakuragiTerrainSurface,
  plan?: NetworkCityPlan,
  anchors: readonly SakuragiTreeAnchor[] = [],
): void {
  const oracle = new SakuragiClearanceOracle(route, plan);

  const sakuraArch: FoliageInstance[] = [];
  const sakura: FoliageInstance[] = [];
  const willows: FoliageInstance[] = [];
  const cedars: FoliageInstance[] = [];
  const maples: FoliageInstance[] = [];
  const bamboo: FoliageInstance[] = [];
  const shrubs: FoliageInstance[] = [];

  const groundYAt = (x: number, z: number): number => {
    const s = surface.sample(x, z);
    return s.onTerrain ? s.y - 0.14 : -0.16;
  };

  // ---- 1. Authored Anchors (Blossom Ave stone beds, Canal willows, Walled Pocket Gardens, Depot Garden) ----
  for (const a of anchors) {
    const s = surface.sample(a.x, a.z);
    const baseY = s.onTerrain ? Math.max(-0.08, s.y - 0.08) : 0.02;
    const sc = a.scale ?? 1.0;

    if (a.kind === 'sakuraArch') {
      // S0/J1/S1 overhanging cherry tree rooted dead-center in its raised granite root bed (`y = +0.25 m`)
      // Prototype's trunk sits at local `(0, 0..3.25, 0)` and overhanging limbs strictly at `y >= 6.95 m`.
      const sy = Math.max(0.92, sc);
      const sx = sc * (0.94 + h01(a.x, a.z, a.seed) * 0.12);
      const sz = sc * (0.94 + h01(a.x, a.z, a.seed + 7) * 0.12);
      // Verify trunk base (`rad = 1.05 m`) is strictly clear of ground roads!
      if (!oracle.isClearOfRoads3D(a.x, baseY, a.z, 1.05, 6.2)) continue;
      sakuraArch.push({
        x: a.x,
        y: baseY + 0.24,
        z: a.z,
        yaw: a.yaw,
        sx,
        sy,
        sz,
        color: SAKURA_TINTS[Math.abs(a.seed) % SAKURA_TINTS.length],
        priority: a.priority ?? true,
      });
      // Tuck delicate mossy spring azalea shrubs beside selected Blossom Ave beds (strictly outside road!)
      if (a.seed % 2 === 0) {
        const backX = a.x - Math.cos(a.yaw) * 1.6;
        const backZ = a.z + Math.sin(a.yaw) * 1.6;
        if (
          oracle.isClearOfRoads3D(backX, baseY, backZ, 1.5, 1.6) &&
          oracle.isClearOfCanalsAndTram(backX, backZ, 1.2)
        ) {
          shrubs.push({
            x: backX,
            y: groundYAt(backX, backZ),
            z: backZ,
            yaw: a.yaw + 0.6,
            sx: 0.72,
            sy: 0.68,
            sz: 0.72,
            color: SHRUB_TINTS[Math.abs(a.seed) % SHRUB_TINTS.length],
          });
        }
      }
      continue;
    }

    if (a.kind === 'willow') {
      const sx = sc * (0.92 + h01(a.x, a.z, a.seed) * 0.16);
      const sy = sc * (0.94 + h01(a.x, a.z, a.seed + 11) * 0.16);
      const sz = sx;
      // Willow leans +X toward canal water; check conservative 3D clearance from roads & bridges (esp. S5 deck!)
      const checkRad = 3.2 * Math.max(sx, sz) + 0.6;
      if (!oracle.isClearOfRoads3D(a.x, baseY, a.z, checkRad, 8.8 * sy)) continue;
      willows.push({
        x: a.x,
        y: baseY,
        z: a.z,
        yaw: a.yaw,
        sx,
        sy,
        sz,
        color: WILLOW_TINTS[Math.abs(a.seed) % WILLOW_TINTS.length],
        priority: a.priority ?? true,
      });
      continue;
    }

    if (a.kind === 'sakura') {
      const sx = sc * (0.86 + h01(a.x, a.z, a.seed) * 0.22);
      const sy = sc * (0.88 + h01(a.x, a.z, a.seed + 5) * 0.22);
      const rad = 3.7 * sx + 0.6;
      if (!oracle.isClearOfRoads3D(a.x, baseY, a.z, rad, 8.8 * sy)) continue;
      sakura.push({
        x: a.x,
        y: baseY,
        z: a.z,
        yaw: a.yaw,
        sx,
        sy,
        sz: sx,
        color: SAKURA_TINTS[Math.abs(a.seed) % SAKURA_TINTS.length],
        priority: a.priority ?? false,
      });
      continue;
    }

    if (a.kind === 'maple') {
      const sx = sc * (0.85 + h01(a.x, a.z, a.seed) * 0.26);
      const sy = sc * (0.85 + h01(a.x, a.z, a.seed + 9) * 0.26);
      const rad = 2.9 * sx + 0.5;
      if (!oracle.isClearOfRoads3D(a.x, baseY, a.z, rad, 6.6 * sy)) continue;
      maples.push({
        x: a.x,
        y: baseY,
        z: a.z,
        yaw: a.yaw,
        sx,
        sy,
        sz: sx,
        color: MAPLE_TINTS[Math.abs(a.seed) % MAPLE_TINTS.length],
        priority: a.priority ?? false,
      });
      continue;
    }

    if (a.kind === 'shrub') {
      const sx = sc * (0.85 + h01(a.x, a.z, a.seed) * 0.3);
      const sy = sc * (0.82 + h01(a.x, a.z, a.seed + 3) * 0.28);
      if (!oracle.isClearOfRoads3D(a.x, baseY, a.z, 2.1 * sx + 0.4, 1.8 * sy)) continue;
      shrubs.push({
        x: a.x,
        y: baseY,
        z: a.z,
        yaw: a.yaw,
        sx,
        sy,
        sz: sx,
        color: SHRUB_TINTS[Math.abs(a.seed) % SHRUB_TINTS.length],
        priority: a.priority ?? false,
      });
    }
  }

  // ---- 2. Wooded Pagoda Massif & Flanking Temple Sanctuary Ridges ----
  // Carpet the entire Pagoda mountain & foothills in dense dark cedars, flowering sakura,
  // Japanese maples, temple bamboo groves, and azalea understory!
  const [pagX, , pagZ] = SAKURAGI_PAGODA_POS;
  for (let gx = -76; gx <= 114; gx += 7.2) {
    for (let gz = -492; gz <= -278; gz += 7.2) {
      const jx = (h01(gx, gz, 101) - 0.5) * 5.8;
      const jz = (h01(gx, gz, 109) - 0.5) * 5.8;
      const x = gx + jx;
      const z = gz + jz;
      const s = surface.sample(x, z);
      const distPag = Math.hypot(x - pagX, z - pagZ);
      // Carpet the elevated temple hill (`onTerrain && y > 0.25`) AND lush wooded foothills around it
      if (!s.onTerrain && distPag > 88) continue;
      if (s.ny < 0.36) continue;
      const baseY = s.onTerrain ? s.y - 0.35 : -0.18;
      if (!oracle.isClearOfCanalsAndTram(x, z, 3.6)) continue;
      if (!oracle.isClearOfBuildings(x, z, 2.2)) continue;

      const pick = h01(gx, gz, 127);
      const yaw = h01(gx, gz, 131) * Math.PI * 2;
      if (pick < 0.56) {
        // Towering deep-green temple cedar (`sugi`)
        const sc = 0.72 + h01(gx, gz, 137) * 0.52;
        const sx = sc * (0.9 + h01(gx, gz, 139) * 0.2);
        const sy = sc * (0.95 + h01(gx, gz, 149) * 0.25);
        const estTop = baseY + 13.5 * sy;
        if (!oracle.isClearOfHeroSightlines(x, z, estTop)) continue;
        if (!oracle.isClearOfRoads3D(x, baseY, z, 3.6 * sx + 0.8, 13.8 * sy)) continue;
        cedars.push({
          x, y: baseY, z, yaw, sx, sy, sz: sx,
          color: CEDAR_TINTS[Math.floor(h01(gx, gz, 151) * CEDAR_TINTS.length)],
          priority: distPag < 46 && h01(gx, gz, 157) < 0.45,
        });
      } else if (pick < 0.78) {
        // Flowering mountain cherry tree accenting the Pagoda slopes!
        const sc = 0.82 + h01(gx, gz, 163) * 0.36;
        const estTop = baseY + 8.6 * sc;
        if (!oracle.isClearOfHeroSightlines(x, z, estTop)) continue;
        if (!oracle.isClearOfRoads3D(x, baseY, z, 3.8 * sc + 0.7, 8.8 * sc)) continue;
        sakura.push({
          x, y: baseY, z, yaw, sx: sc, sy: sc, sz: sc,
          color: SAKURA_TINTS[Math.floor(h01(gx, gz, 167) * SAKURA_TINTS.length)],
          priority: distPag < 52 && h01(gx, gz, 173) < 0.5,
        });
      } else if (pick < 0.91) {
        // Ornamental temple maple (`momiji`)
        const sc = 0.84 + h01(gx, gz, 179) * 0.38;
        const estTop = baseY + 6.4 * sc;
        if (!oracle.isClearOfHeroSightlines(x, z, estTop)) continue;
        if (!oracle.isClearOfRoads3D(x, baseY, z, 3.0 * sc + 0.6, 6.6 * sc)) continue;
        maples.push({
          x, y: baseY, z, yaw, sx: sc, sy: sc, sz: sc,
          color: MAPLE_TINTS[Math.floor(h01(gx, gz, 181) * MAPLE_TINTS.length)],
        });
      } else {
        // Temple bamboo grove (`takebayashi`, culms rise up to ~10.2 m)
        const sc = 0.85 + h01(gx, gz, 191) * 0.35;
        if (!oracle.isClearOfHeroSightlines(x, z, baseY + 10.6 * sc)) continue;
        if (!oracle.isClearOfRoads3D(x, baseY, z, 3.6 * sc + 0.8, 11.2 * sc)) continue;
        bamboo.push({
          x, y: baseY, z, yaw, sx: sc, sy: sc, sz: sc,
          color: BAMBOO_TINTS[Math.floor(h01(gx, gz, 193) * BAMBOO_TINTS.length)],
        });
      }

      // Lush azalea/moss understory scattered along lower Pagoda slopes & forecourt edges
      if (h01(gx, gz, 197) < 0.45 && distPag > 13 && distPag < 74) {
        const sx = 0.85 + h01(gx, gz, 199) * 0.55;
        const sy = 0.80 + h01(gx, gz, 211) * 0.45;
        const ux = x + (h01(gx, gz, 223) - 0.5) * 3.5;
        const uz = z + (h01(gx, gz, 227) - 0.5) * 3.5;
        const us = surface.sample(ux, uz);
        const uy = us.onTerrain ? us.y - 0.14 : -0.16;
        if (
          oracle.isClearOfHeroSightlines(ux, uz, uy + 1.8) &&
          oracle.isClearOfRoads3D(ux, uy, uz, 2.2 * sx + 0.4, 1.9 * sy) &&
          oracle.isClearOfCanalsAndTram(ux, uz, 1.8) &&
          oracle.isClearOfBuildings(ux, uz, 0.8)
        ) {
          shrubs.push({
            x: ux, y: uy, z: uz, yaw: yaw + 1.2, sx, sy, sz: sx,
            color: SHRUB_TINTS[Math.floor(h01(gx, gz, 229) * SHRUB_TINTS.length)],
          });
        }
      }
    }
  }

  // ---- 3. North Canal Spring Park (`x = 70..108, z = -498..-362`) ----
  for (let gx = 72; gx <= 106; gx += 8.2) {
    for (let gz = -494; gz <= -366; gz += 8.4) {
      const x = gx + (h01(gx, gz, 307) - 0.5) * 5.2;
      const z = gz + (h01(gx, gz, 311) - 0.5) * 5.2;
      if (x > 105.0 && x < 110.5) continue; // keep gravel walkway clear
      const s = surface.sample(x, z);
      const baseY = s.onTerrain ? s.y - 0.20 : -0.16;
      if (!oracle.isClearOfCanalsAndTram(x, z, 2.8)) continue;
      if (!oracle.isClearOfBuildings(x, z, 1.8)) continue;
      const yaw = h01(gx, gz, 313) * Math.PI * 2;
      const pick = h01(gx, gz, 317);
      if (pick < 0.38) {
        const sc = 0.84 + h01(gx, gz, 331) * 0.28;
        if (oracle.isClearOfRoads3D(x, baseY, z, 3.8 * sc + 0.7, 8.8 * sc)) {
          sakura.push({
            x, y: baseY, z, yaw, sx: sc, sy: sc, sz: sc,
            color: SAKURA_TINTS[Math.floor(h01(gx, gz, 337) * SAKURA_TINTS.length)],
            priority: pick < 0.16,
          });
        }
      } else if (pick < 0.64) {
        const sc = 0.82 + h01(gx, gz, 347) * 0.30;
        if (oracle.isClearOfRoads3D(x, baseY, z, 3.0 * sc + 0.6, 6.6 * sc)) {
          maples.push({
            x, y: baseY, z, yaw, sx: sc, sy: sc, sz: sc,
            color: MAPLE_TINTS[Math.floor(h01(gx, gz, 349) * MAPLE_TINTS.length)],
          });
        }
      } else {
        const sc = 0.82 + h01(gx, gz, 353) * 0.45;
        if (oracle.isClearOfRoads3D(x, baseY, z, 2.2 * sc + 0.4, 1.8 * sc)) {
          shrubs.push({
            x, y: baseY, z, yaw, sx: sc, sy: sc * 0.9, sz: sc,
            color: SHRUB_TINTS[Math.floor(h01(gx, gz, 359) * SHRUB_TINTS.length)],
          });
        }
      }
    }
  }

  // ---- 4. S4/S5/S6 Town Gardens, Cutting Lip Plantings & Canal Banks ----
  // Dress the sculpted cutting lips along `canalUnderpass` and `s6CanalReturn` + S5/S6 garden pockets
  for (const edgeId of ['canalUnderpass', 's6CanalReturn', 's5DrawbridgeJump', 's6DepotHairpin', 's6PreJ8'] as const) {
    const e = route.edgeById(edgeId);
    if (!e) continue;
    const step = edgeId === 's5DrawbridgeJump' ? 16 : 12;
    for (let u = 14; u <= e.length - 14; u += step) {
      const f = edgeFrame(e, u, 0.56, 0.56);
      // Never scatter ground shrubs onto high elevated decks; check actual sampled ground below!
      for (const side of [-1, 1] as const) {
        const outer = side < 0 ? f.leftOuter : f.rightOuter;
        const latOff = outer + 5.8 + h01(u, side, 401) * 4.5;
        const x = f.x + f.rx * side * latOff;
        const z = f.z + f.rz * side * latOff;
        if (!oracle.isClearOfCanalsAndTram(x, z, 2.4)) continue;
        if (!oracle.isClearOfBuildings(x, z, 1.4)) continue;
        const baseY = groundYAt(x, z);
        const yaw = h01(x, z, 409) * Math.PI * 2;
        const roll = h01(x, z, 419);

        if (roll < 0.52) {
          // Lush azalea / garden hedge cluster along embankments & walkways
          const sc = 0.78 + h01(x, z, 421) * 0.44;
          if (oracle.isClearOfRoads3D(x, baseY, z, 2.1 * sc + 0.5, 1.8 * sc)) {
            shrubs.push({
              x, y: baseY, z, yaw, sx: sc, sy: sc * 0.9, sz: sc,
              color: SHRUB_TINTS[Math.floor(h01(x, z, 431) * SHRUB_TINTS.length)],
            });
          }
        } else if (roll < 0.76) {
          // Ornamental Japanese maple or bamboo accent tucked cleanly back from road
          const sc = 0.78 + h01(x, z, 433) * 0.28;
          if (roll < 0.66) {
            if (
              oracle.isClearOfHeroSightlines(x, z, baseY + 6.4 * sc) &&
              oracle.isClearOfRoads3D(x, baseY, z, 3.1 * sc + 0.7, 6.6 * sc)
            ) {
              maples.push({
                x, y: baseY, z, yaw, sx: sc, sy: sc, sz: sc,
                color: MAPLE_TINTS[Math.floor(h01(x, z, 439) * MAPLE_TINTS.length)],
              });
            }
          } else if (
            oracle.isClearOfHeroSightlines(x, z, baseY + 10.6 * sc) &&
            oracle.isClearOfRoads3D(x, baseY, z, 3.6 * sc + 0.8, 11.2 * sc)
          ) {
            bamboo.push({
              x, y: baseY, z, yaw, sx: sc, sy: sc, sz: sc,
              color: BAMBOO_TINTS[Math.floor(h01(x, z, 443) * BAMBOO_TINTS.length)],
            });
          }
        } else {
          // Flowering cherry tree accenting quiet town corners (well clear of roads & sightlines!)
          const sc = 0.80 + h01(x, z, 449) * 0.25;
          if (
            oracle.isClearOfHeroSightlines(x, z, baseY + 8.6 * sc) &&
            oracle.isClearOfRoads3D(x, baseY, z, 3.8 * sc + 0.8, 8.8 * sc)
          ) {
            sakura.push({
              x, y: baseY, z, yaw, sx: sc, sy: sc, sz: sc,
              color: SAKURA_TINTS[Math.floor(h01(x, z, 457) * SAKURA_TINTS.length)],
            });
          }
        }
      }
    }
  }

  // ---- 5. Mid-Ground Town-Perimeter Wooded Groves & S3/S6 Park Berms ----
  // Softly frames Sakuragi's outer town edges with lush cedar, sakura & maple treelines
  // so elevated bridges (`canalOverpass`, `s5DrawbridgeJump`) look out over wooded Kyoto-style foothills!
  const outerZones: readonly { x0: number; x1: number; z0: number; z1: number; step: number; cedarBias: number }[] = [
    // North warehouse outer berms & distant northern woodland (`z = -740..-595`)
    { x0: 145, x1: 505, z0: -735, z1: -595, step: 13.5, cedarBias: 0.68 },
    // East outer wooded fringe behind S3 brick warehouses (`x = 415..520, z = -610..-230`)
    { x0: 418, x1: 518, z0: -600, z1: -230, step: 14.5, cedarBias: 0.64 },
    // West outer sanctuary woodland behind S0/Pagoda (`x = -170..-54, z = -475..-110`)
    { x0: -168, x1: -56, z0: -470, z1: -115, step: 14.0, cedarBias: 0.66 },
    // South/SW wooded park ridge behind Tram Depot & S6 return (`x = -290..110, z = 290..390`)
    { x0: -280, x1: 95, z0: 295, z1: 385, step: 14.5, cedarBias: 0.60 },
    // South-East wooded fringe beyond Main Canal & S4/S5 (`x = 180..410, z = 35..195`)
    { x0: 185, x1: 405, z0: 40, z1: 190, step: 15.0, cedarBias: 0.56 },
  ];
  for (let zi = 0; zi < outerZones.length; zi++) {
    const zDef = outerZones[zi];
    for (let gx = zDef.x0; gx <= zDef.x1; gx += zDef.step) {
      for (let gz = zDef.z0; gz <= zDef.z1; gz += zDef.step) {
        const x = gx + (h01(gx, gz, 601 + zi * 7) - 0.5) * (zDef.step * 0.72);
        const z = gz + (h01(gx, gz, 607 + zi * 7) - 0.5) * (zDef.step * 0.72);
        if (!oracle.isClearOfCanalsAndTram(x, z, 4.0)) continue;
        if (!oracle.isClearOfBuildings(x, z, 3.0)) continue;
        const s = surface.sample(x, z);
        const baseY = s.onTerrain ? s.y - 0.35 : -0.18;
        const yaw = h01(gx, gz, 613) * Math.PI * 2;
        const pick = h01(gx, gz, 617);

        if (pick < zDef.cedarBias) {
          const sc = 0.85 + h01(gx, gz, 619) * 0.62;
          const sx = sc * (0.9 + h01(gx, gz, 631) * 0.2);
          const sy = sc * (0.95 + h01(gx, gz, 641) * 0.25);
          if (!oracle.isClearOfHeroSightlines(x, z, baseY + 13.5 * sy)) continue;
          if (!oracle.isClearOfRoads3D(x, baseY, z, 3.8 * sx + 1.0, 14.0 * sy)) continue;
          cedars.push({
            x, y: baseY, z, yaw, sx, sy, sz: sx,
            color: CEDAR_TINTS[Math.floor(h01(gx, gz, 643) * CEDAR_TINTS.length)],
          });
        } else if (pick < zDef.cedarBias + 0.18) {
          const sc = 0.86 + h01(gx, gz, 647) * 0.36;
          if (!oracle.isClearOfHeroSightlines(x, z, baseY + 8.6 * sc)) continue;
          if (!oracle.isClearOfRoads3D(x, baseY, z, 3.8 * sc + 0.8, 8.8 * sc)) continue;
          sakura.push({
            x, y: baseY, z, yaw, sx: sc, sy: sc, sz: sc,
            color: SAKURA_TINTS[Math.floor(h01(gx, gz, 653) * SAKURA_TINTS.length)],
          });
        } else {
          const sc = 0.88 + h01(gx, gz, 659) * 0.38;
          if (!oracle.isClearOfHeroSightlines(x, z, baseY + 6.4 * sc)) continue;
          if (!oracle.isClearOfRoads3D(x, baseY, z, 3.1 * sc + 0.7, 6.6 * sc)) continue;
          maples.push({
            x, y: baseY, z, yaw, sx: sc, sy: sc, sz: sc,
            color: MAPLE_TINTS[Math.floor(h01(gx, gz, 661) * MAPLE_TINTS.length)],
          });
        }
      }
    }
  }

  // ---- 6. S4 Overpass Side Pocket, S5 Landing Right-Flank Gardens & Depot Service Garden ----
  // Dress the courtyard spaces seen from S4 Truss Overpass (`x = 160..325, z = -195..-5`) and
  // S5 Landing right flank (`x = -165..-30, z = 95..225`) with lush low shrubs, maples & sakura!
  const courtyardPockets: readonly { x0: number; x1: number; z0: number; z1: number; step: number }[] = [
    { x0: 165, x1: 325, z0: -190, z1: -10, step: 11.5 },
    { x0: -162, x1: -32, z0: 98, z1: 222, step: 11.0 },
  ];
  for (let pi = 0; pi < courtyardPockets.length; pi++) {
    const pk = courtyardPockets[pi];
    for (let gx = pk.x0; gx <= pk.x1; gx += pk.step) {
      for (let gz = pk.z0; gz <= pk.z1; gz += pk.step) {
        const x = gx + (h01(gx, gz, 701 + pi * 13) - 0.5) * 6.5;
        const z = gz + (h01(gx, gz, 709 + pi * 13) - 0.5) * 6.5;
        if (!oracle.isClearOfCanalsAndTram(x, z, 2.2)) continue;
        if (!oracle.isClearOfBuildings(x, z, 1.4)) continue;
        const by = groundYAt(x, z);
        const yaw = h01(gx, gz, 719) * Math.PI * 2;
        const r = h01(gx, gz, 727);
        if (r < 0.56) {
          const sc = 0.80 + h01(gx, gz, 733) * 0.42;
          if (oracle.isClearOfRoads3D(x, by, z, 2.1 * sc + 0.5, 1.8 * sc)) {
            shrubs.push({
              x, y: by, z, yaw, sx: sc, sy: sc * 0.9, sz: sc,
              color: SHRUB_TINTS[Math.floor(h01(gx, gz, 739) * SHRUB_TINTS.length)],
            });
          }
        } else if (r < 0.82) {
          const sc = 0.78 + h01(gx, gz, 743) * 0.26;
          if (
            oracle.isClearOfHeroSightlines(x, z, by + 6.4 * sc) &&
            oracle.isClearOfRoads3D(x, by, z, 3.1 * sc + 0.7, 6.6 * sc)
          ) {
            maples.push({
              x, y: by, z, yaw, sx: sc, sy: sc, sz: sc,
              color: MAPLE_TINTS[Math.floor(h01(gx, gz, 751) * MAPLE_TINTS.length)],
            });
          }
        } else {
          const sc = 0.80 + h01(gx, gz, 757) * 0.24;
          if (
            oracle.isClearOfHeroSightlines(x, z, by + 8.6 * sc) &&
            oracle.isClearOfRoads3D(x, by, z, 3.8 * sc + 0.8, 8.8 * sc)
          ) {
            sakura.push({
              x, y: by, z, yaw, sx: sc, sy: sc, sz: sc,
              color: SAKURA_TINTS[Math.floor(h01(gx, gz, 761) * SAKURA_TINTS.length)],
            });
          }
        }
      }
    }
  }

  // Depot Service Garden (`-142, 256`) lush manicured border
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const sx = -124 + Math.cos(a) * 7.2;
    const sz = 256 + Math.sin(a) * 5.6;
    const by = groundYAt(sx, sz);
    if (oracle.isClearOfRoads3D(sx, by, sz, 2.0, 1.8) && oracle.isClearOfBuildings(sx, sz, 0.6)) {
      shrubs.push({
        x: sx, y: by, z: sz, yaw: a, sx: 0.85, sy: 0.80, sz: 0.85,
        color: SHRUB_TINTS[i % SHRUB_TINTS.length],
        priority: i % 3 === 0,
      });
    }
  }

  // ---- Emit all 7 GPU-instanced disposable meshes into `batches.customMeshes` ----
  const sakuragiNightFill = [0.14, 0.17, 0.24] as const;
  const emitLayer = (
    name: string,
    geometry: ReturnType<typeof createSakuraTreeGeometry>,
    instances: readonly FoliageInstance[],
    lowKeepRatio: number,
    opts?: { doubleSide?: boolean; dapple?: number; roughness?: number },
  ) => {
    const mesh = buildInstancedFoliageMesh({
      name,
      geometry,
      instances,
      low,
      lowKeepRatio,
      materialOptions: {
        cacheTag: name,
        roughness: opts?.roughness ?? 0.86,
        doubleSide: opts?.doubleSide ?? false,
        dapple: opts?.dapple ?? 0.13,
        nightFillRgb: sakuragiNightFill,
      },
    });
    if (mesh) batches.customMeshes.push(mesh);
  };

  emitLayer('sakuragi-inst-sakura-arch', createSakuraArchTreeGeometry(), sakuraArch, 0.60, { dapple: 0.10, roughness: 0.84 });
  emitLayer('sakuragi-inst-sakura', createSakuraTreeGeometry(), sakura, 0.45, { dapple: 0.11, roughness: 0.84 });
  emitLayer('sakuragi-inst-willows', createWeepingWillowGeometry(), willows, 0.55, { doubleSide: true, dapple: 0.13 });
  emitLayer('sakuragi-inst-cedars', createCoastalCedarGeometry(), cedars, 0.42, { dapple: 0.15, roughness: 0.90 });
  emitLayer('sakuragi-inst-maples', createJapaneseMapleGeometry(), maples, 0.42, { dapple: 0.14 });
  emitLayer('sakuragi-inst-bamboo', createBambooGroveGeometry(), bamboo, 0.38, { doubleSide: true, dapple: 0.12 });
  emitLayer('sakuragi-inst-shrubs', createGardenShrubClusterGeometry(), shrubs, 0.35, { doubleSide: true, dapple: 0.12 });
}
