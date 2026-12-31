// Y0, Y1 & Y5 District Pass for Course 5 ("Yotsuba Metro Circuit"):
// - Y0: S0 Yotsuba Central Glass Concourse — vaulted arched steel-and-glass transit shed framing
//       the start/finish straight with flanking terminal platforms & warm hanging luminaires
// - Y1: S1 Arcade Grid Esses — dense sunlit market storefronts, overhanging canopies, illuminated
//       shop fascias & warm evening lanterns framing narrow alleys while opening at 17.5 m plaza corners
// - Y5: S5–S6 Civic Plaza curbing, olive-foliage planters, glazed plaza transit kiosks & bollards
// Pure Node-safe geometry batched into the shared Harbour mesh + CityBatches.
import { emitMarketShop, tenants } from './yotsubaShops';
import type { NetworkRoute } from '../../track/NetworkRoute';
import { CREWS } from '../../car/crews';
import { cityAccent } from '../buildingMaterials';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import type { DisplayCar } from '../meetCars';
import type { KuroganeFigure } from './kuroganePaddock';
import { RENDER } from '../renderConfig';
import {
  headingOf,
  isClearOfYotsubaRoads,
  YOTSUBA_CLOCK_TOWER_POS,
  YOTSUBA_CONCOURSE_ZS,
  YOTSUBA_PALETTE as P,
} from './yotsubaCommon';

/**
 * Y0: Vaulted arched brushed-steel and glass transit shed framing `s0Concourse` (`z = -168..-24`).
 * Columns sit at `x = +-13.8 m` (clear of start gantry & road barriers) and arches crest at `y = 14.4 m`.
 */
function addGlassConcourse(h: Harbour, batches: CityBatches, low: boolean): void {
  const colX = 13.8;
  const colTopY = 8.4;
  const crownY = 14.4;
  const zMin = YOTSUBA_CONCOURSE_ZS[0];
  const zMax = YOTSUBA_CONCOURSE_ZS[YOTSUBA_CONCOURSE_ZS.length - 1];
  const spanLen = zMax - zMin;
  const zMid = (zMin + zMax) * 0.5;

  // Flanking concourse stone terminal platforms & steel cornice beams along both sides of S0
  h.at(0, zMid, 0);
  for (const side of [-1, 1]) {
    const px = side * (colX + 2.4);
    h.box(px, 0.32, 0, 5.4, 0.94, spanLen + 8, P.limestoneWarm);
    h.box(px - side * 2.2, colTopY + 0.15, 0, 1.1, 0.52, spanLen + 6, P.steelBrushed);
    for (let z = -70; z <= 70; z += 5) {
      h.box(side * 17.58, 3.8, z, 0.26, 6.1, 0.24, P.steelDark);
      if (z % 20 === 0) {
        h.box(side * 17.34, 2.42, z - 2.5, 0.48, 3.28, 4.76, P.slateDeep);
        for (const s of [-1, 1]) h.box(side * 17.05, 2.3, z - 2.5 + s, 0.14, 2.82, 1.9, P.warmWindow);
        h.box(side * 16.22, 4.26, z - 2.5, 3.18, 0.34, 5.1, P.brassTrim);
        if (!low) for (let j = -1; j <= 1; j++) {
          h.box(side * 15.55, 1.33, z - 2.5 + j * 1.48, 1.68, 1.12, 0.4, P.steelBrushed);
          h.box(side * 15.55, 1.91, z - 2.5 + j * 1.48, 1.7, 0.12, 0.44, P.emeraldShop);
        }
      }
    }
    // Warm golden side platform dado walls & glazed arcade screens
    h.box(px + side * 2.1, 3.6, 0, 0.85, 6.2, spanLen + 4, P.slateShadow);
    h.box(px + side * 1.55, 4.4, 0, 0.16, 3.6, spanLen, P.concourseGlass);
  }

  // Stepped longitudinal translucent glazed roof panels & steel ridge purlins clear above Start portal (y >= 11.4 m)
  const purlinXs = [-10.8, -6.4, 0, 6.4, 10.8] as const;
  const purlinYs = [11.3, 13.35, crownY, 13.35, 11.3] as const;
  for (let i = 0; i < purlinXs.length; i++) {
    h.box(purlinXs[i], purlinYs[i], 0, 0.36, 0.42, spanLen + 4, P.steelDark);
    if (i < purlinXs.length - 1) {
      const mx = (purlinXs[i] + purlinXs[i + 1]) * 0.5;
      const my = (purlinYs[i] + purlinYs[i + 1]) * 0.5;
      h.beam(
        [purlinXs[i], purlinYs[i] + 0.2, 0],
        [purlinXs[i + 1], purlinYs[i + 1] + 0.2, 0],
        0.14,
        P.concourseGlass,
        spanLen + 2,
      );
      void mx;
      void my;
    }
  }

  // Vaulted brushed-steel arched rib frames spaced along S0 (skipping z = -86 start portal band)
  for (const cz of YOTSUBA_CONCOURSE_ZS) {
    h.at(0, cz, 0);
    for (const side of [-1, 1]) {
      const cx = side * colX;
      h.box(cx, 0.65, 0, 1.45, 1.5, 1.65, P.limestoneMid);
      h.box(cx, colTopY * 0.5 + 0.6, 0, 0.88, colTopY + 0.4, 1.05, P.steelBrushed);
      h.box(cx - side * 0.7, colTopY, 0, 1.6, 0.55, 0.9, P.brassTrim);
      h.beam([cx, 6.3, 0], [side * 6.4, 13.3, 0], 0.22, P.steelDark);
      if (!low) for (let j = 1; j <= 4; j++) {
        const x = colX - j * 1.4;
        h.box(side * x, 7.4 + j * 1.25, 0, 0.12, 1.78, 0.16, P.steelLight);
      }
      // 3-segment vaulted arch haunch -> shoulder -> crown
      h.beam([cx, colTopY, 0], [side * 10.8, 11.3, 0], 0.58, P.steelBrushed, 0.68);
      h.beam([side * 10.8, 11.3, 0], [side * 6.4, 13.35, 0], 0.54, P.steelLight, 0.64);
      h.beam([side * 6.4, 13.35, 0], [0, crownY, 0], 0.50, P.steelLight, 0.60);
    }
    // Hang warm golden-hour station luminaire strip from each arch crown (well above race cars)
    batches.glow.push({
      x: 0,
      y: crownY - 0.55,
      z: cz,
      yaw: 0,
      sx: 7.2,
      sy: 0.16,
      sz: 0.28,
      color: cityAccent(P.amberGlow, RENDER.neonBrightness * 1.15, 0, cz),
    });
  }

  // North exit transit arch at z = -168 displaying the illuminated `YOTSUBA_START` header board (y = 9.5 m)
  h.at(0, -168, 0);
  h.box(0, 9.65, 0, 14.2, 2.35, 0.72, P.steelDark);
  h.box(0, 10.92, 0, 14.8, 0.26, 0.85, P.clockGold);
  h.panel(0, 9.65, 0.42, 13.4, 2.05, 'YOTSUBA_START', 0xffffff, 0);
}

/**
 * Y1: Dense sunlit market storefronts, overhanging canopies, early-evening illuminated fascias
 * and corner café terraces flanking `s1ArcadeEsses`, opening cleanly into every `17.5 m` flared apex.
 */
function addArcadeGridStorefronts(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const s1 = route.edgeById('s1ArcadeEsses');
  if (!s1) return;

  // Alley straight segments along s1ArcadeEsses: A1 [66..148], A2 [242..276], A3 [394..438]
  const intervals: readonly [number, number][] = [
    [68, 146],
    [244, 274],
    [396, 434],
  ];
  const step = 13;
  let idx = 0;

  for (const [u0, u1] of intervals) {
    for (let u = u0; u <= u1; u += step) {
      const f = edgeFrame(s1, u, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      for (const side of [-1, 1] as const) {
        const outer = side < 0 ? f.leftOuter : f.rightOuter;
        const depth = 6.2;
        const width = step - 1.2 - (idx % 4) * 0.44;
        const canopyOut = outer + 1.85;
        const facadeLat = outer + 2.7;
        const bodyLat = outer + 2.7 + depth * 0.5;
        const cx = f.x + f.rx * side * bodyLat;
        const cz = f.z + f.rz * side * bodyLat;

        // Verify building & overhanging canopy stay cleanly outside all road edges
        const canX = f.x + f.rx * side * canopyOut;
        const canZ = f.z + f.rz * side * canopyOut;
        if (!isClearOfYotsubaRoads(route, cx, 2.0, cz, depth * 0.5 + 1.2, 6.0)) continue;
        if (!isClearOfYotsubaRoads(route, canX, 2.0, canZ, 1.35, 6.0)) continue;

        h.at(f.x + f.rx * side * facadeLat, f.z + f.rz * side * facadeLat, yaw + (side < 0 ? Math.PI : 0));
        emitMarketShop(h, idx, width, low);
        const [kind] = tenants[idx];
        const glowHex = kind % 2 === 0 ? P.amberGlow : P.tealAccent;
        const lightLat = facadeLat - 0.83;
        batches.glow.push({
          x: f.x + f.rx * side * lightLat,
          y: kind === 1 || kind === 7 ? 3.56 : 3.79,
          z: f.z + f.rz * side * lightLat,
          yaw,
          sx: 0.16,
          sy: 0.14,
          sz: width - 1.2,
          color: cityAccent(glowHex, RENDER.neonBrightness * 1.1, f.x, f.z),
        });
        idx++;
      }
    }
  }
}

/**
 * Y5: Sunlit limestone plaza curbing, olive-foliage planters & warm bollards framing
 * `s5PlazaChicane` and `s6TwilightReturn`.
 */
function addPlazaChicaneDressing(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  // Paved tram stops around the park, with glazed windbreaks, timber seats and timetable panels.
  for (const [x, z, yaw] of [[176, 74, 0.3], [130, 106, -0.7], [120, 144, 0.7], [63, 156, 1.4]]) {
    if (!isClearOfYotsubaRoads(route, x, 2, z, 11, 6)) continue;
    h.at(x, z, yaw);
    h.box(0, -0.04, 0, 9, 0.42, 16, P.limestoneMid);
    for (let j = -3; j <= 3; j++) h.box(0, 0.18, j * 2, 8.94, 0.04, 1.93, P.copingStone);
    h.box(0, 3.82, 0, 6.3, 0.45, 12.6, P.slateDeep);
    h.box(0, 4.1, 0, 6.41, 0.18, 12.71, P.clockGold);
    h.box(-1.72, 1.96, 0, 0.13, 3.08, 10, P.skyDeckGlass);
    for (const dz of [-5, -2.5, 0, 2.5, 5]) h.box(-1.72, 1.96, dz, 0.36, 3.7, 0.2, P.steelDark);
    for (const side of [-1, 1]) {
      h.box(-0.75, 0.72, side * 2.8, 0.94, 0.22, 3.8, P.sleeperWood);
      h.box(-0.75, 0.39, side * 2.8, 0.59, 0.48, 3.1, P.steelDark);
    }
    h.box(1.7, 1.94, 0, 0.42, 3.47, 1.62, P.steelDark);
    h.panel(1.93, 2.16, 0, 1.48, 1.14, 'METRO_EXIT', 0xffffff, Math.PI / 2);
  }
  // Golden-hour Civic Plaza Park terraces, reflecting fountain basins, café pergolas & tree groves
  // turning the open apron around S5 Plaza Chicane and the Clock Tower into a lively metro square.
  const [clockX, , clockZ] = YOTSUBA_CLOCK_TOWER_POS;
  // 1. Broad radial limestone terrace & sunken reflecting pool right around the Clock Tower base
  const plazaTerraces: readonly [number, number, number, number, number][] = [
    [clockX, clockZ, 0, 34, 34],
    [152, 82, 0.25, 28, 22],
    [110, 122, -0.35, 30, 24],
    [146, 158, 0.15, 32, 22],
    [82, 162, 0.0, 26, 20],
    [32, 146, 0.2, 24, 24],
    [194, 48, 0.0, 24, 22],
  ];
  for (let pi = 0; pi < plazaTerraces.length; pi++) {
    const [px, pz, pyaw, pw, pd] = plazaTerraces[pi];
    const isTower = pi === 0;
    if (!isTower && !isClearOfYotsubaRoads(route, px, 1.0, pz, Math.max(pw, pd) * 0.5 + 2.0, 6.0)) continue;
    h.at(px, pz, pyaw);
    // Warm limestone civic terrace slab + coping border
    h.box(0, -0.02, 0, pw, 0.32, pd, P.limestoneWarm);
    h.box(0, 0.16, -pd * 0.48, pw, 0.16, 0.65, P.copingStone);
    h.box(0, 0.16, pd * 0.48, pw, 0.16, 0.65, P.copingStone);
    if (!isTower && pi % 2 === 1) {
      // Ornamental reflecting fountain basin with tiered brass spray column
      h.box(0, 0.34, 0, 10.6, 0.64, 7.6, P.copingStone);
      h.box(0, 0.46, 0, 9.4, 0.24, 6.4, P.skyDeckGlass);
      h.cylinder(0, 1.05, 0, 1.4, 1.2, P.limestoneMid);
      h.cylinder(0, 1.85, 0, 0.45, 0.8, P.brassTrim);
      batches.glow.push({
        x: px, y: 0.72, z: pz, yaw: pyaw,
        sx: 7.4, sy: 0.14, sz: 0.22,
        color: cityAccent(P.amberGlow, RENDER.neonBrightness * 1.05, px, pz),
      });
    } else if (!isTower && !low) {
      // Open-air golden-hour café pergola & shaded seating tables
      h.box(0, 3.35, 0, 11.4, 0.28, 7.8, P.slateDeep);
      h.box(0, 3.54, 0, 11.6, 0.14, 8.0, P.clockGold);
      for (const sx of [-5.2, 5.2]) {
        for (const sz of [-3.4, 3.4]) {
          h.box(sx, 1.68, sz, 0.32, 3.35, 0.32, P.steelDark);
        }
      }
      for (const tx of [-3.0, 0, 3.0]) {
        h.cylinder(tx, 0.65, 0, 0.95, 0.12, P.creamPlaster);
        h.cylinder(tx, 0.34, 0, 0.16, 0.62, P.steelDark);
      }
    }
    // Corner autumn ginkgos are emitted via GPU-instanced `yotsubaFoliage.ts` (replacing generic broccoli street trees).
  }

  // 2. Perimeter limestone planter plinths (trees grounded cleanly via GPU-instanced `yotsubaFoliage.ts`)
  const parkTrees: readonly [number, number][] = [
    [168, 108], [184, 96], [136, 72], [112, 86], [94, 104], [88, 134],
    [104, 152], [132, 174], [164, 178], [218, 164], [224, 118], [216, 82],
    [48, 128], [38, 102], [26, 74], [18, 42], [-22, 136], [-26, 98],
    [-28, 52], [-28, 12], [-34, -44], [-34, -108], [-34, -162],
    [256, 122], [272, 68], [284, 18],
  ];
  for (let i = 0; i < parkTrees.length; i++) {
    if (low && i % 2 === 1) continue;
    const [tx, tz] = parkTrees[i];
    if (!isClearOfYotsubaRoads(route, tx, 1.5, tz, 4.2, 6.0)) continue;
    h.at(tx, tz, 0);
    h.box(0, 0.24, 0, 2.8, 0.56, 2.8, P.limestoneMid);
  }

  const s5 = route.edgeById('s5PlazaChicane');
  if (s5) {
    const step = low ? 26 : 16;
    for (let u = 20; u < s5.length - 16; u += step) {
      const f = edgeFrame(s5, u, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      for (const side of [-1, 1] as const) {
        const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + 2.4);
        const px = f.x + f.rx * lat;
        const pz = f.z + f.rz * lat;
        if (!isClearOfYotsubaRoads(route, px, 0.5, pz, 2.2, 6.0)) continue;
        h.at(px, pz, yaw);
        // Stepped warm limestone civic planter bed + coping frame (trees emitted via GPU-instanced `yotsubaFoliage.ts`)
        h.box(0, 0.32, 0, 2.2, 0.85, 6.2, P.limestoneWarm);
        h.box(0, 0.78, 0, 2.4, 0.16, 6.4, P.copingStone);
        h.box(-side * 1.38, 0.46, 0, 0.25, 1.02, 0.25, P.steelDark);
        if (!low) {
          h.box(-side * 1.39, 0.51, 1.95, 0.56, 0.14, 2.05, P.sleeperWood);
          for (const dz of [1.15, 2.75]) h.box(-side * 1.39, 0.19, dz, 0.34, 0.56, 0.15, P.steelDark);
        }
        // Warm illuminated low civic plaza bollard lamp
        batches.glow.push({
          x: px - f.rx * side * 1.38,
          y: 1.05,
          z: pz - f.rz * side * 1.38,
          yaw,
          sx: 0.22,
          sy: 0.28,
          sz: 0.22,
          color: cityAccent(P.amberGlow, RENDER.neonBrightness * 1.15, px, pz),
        });
      }
    }
  }
}

/** Emits all Y0 (Glass Concourse), Y1 (Arcade Storefronts) & Y5 (Civic Plaza) assets. */
export function emitYotsubaConcourseAndPlaza(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
): void {
  addGlassConcourse(h, batches, low);
  addArcadeGridStorefronts(h, batches, route, low);
  addPlazaChicaneDressing(h, batches, route, low);
}

/** Crew display & street-parked cars around S5 Civic Plaza terraces, S4 Overpass apron & S6 Twilight Return (14+ cars). */
export function yotsubaPlazaCars(route: NetworkRoute): DisplayCar[] {
  const [apex, redshift, pixel] = CREWS;
  const crews = [apex, pixel, redshift] as const;
  const models = ['arcade-coupe', 'kanjo-hatch', 'rally-sedan', 'solstice-gt', 'vector-wedge', 'bay-muscle'] as const;
  const spots: DisplayCar[] = [
    { x: 146, y: 0.14, z: 76, yaw: -0.55, crew: apex, modelId: 'arcade-coupe', wing: 'gt', groupKey: 'y-plaza' },
    { x: 158, y: 0.14, z: 86, yaw: -0.48, crew: pixel, modelId: 'kanjo-hatch', wing: 'ducktail', groupKey: 'y-plaza' },
    { x: 108, y: 0.14, z: 116, yaw: 0.65, crew: redshift, modelId: 'rally-sedan', wing: 'gt', groupKey: 'y-plaza' },
    { x: 116, y: 0.14, z: 126, yaw: 0.58, crew: apex, modelId: 'solstice-gt', wing: 'gt', groupKey: 'y-plaza' },
    { x: 142, y: 0.14, z: 154, yaw: 2.35, crew: pixel, modelId: 'vector-wedge', wing: 'gt', groupKey: 'y-plaza' },
    { x: 154, y: 0.14, z: 162, yaw: 2.42, crew: redshift, modelId: 'bay-muscle', wing: 'ducktail', groupKey: 'y-plaza' },
    { x: 96, y: 0.14, z: 92, yaw: 0.42, crew: apex, modelId: 'sirocco-gt', wing: 'gt', groupKey: 'y-plaza-2' },
    { x: 104, y: 0.14, z: 102, yaw: 0.48, crew: pixel, modelId: 'helios-lt', wing: 'ducktail', groupKey: 'y-plaza-2' },
    { x: 124, y: 0.14, z: 86, yaw: -0.35, crew: redshift, modelId: 'arcade-coupe', wing: 'gt', groupKey: 'y-plaza-2' },
    { x: 134, y: 0.14, z: 138, yaw: 1.95, crew: apex, modelId: 'kanjo-hatch', wing: 'ducktail', groupKey: 'y-plaza-2' },
  ];
  const streetAnchors: readonly [string, number, -1 | 1][] = [
    ['s6TwilightReturn', 48, -1],
    ['s6TwilightReturn', 86, -1],
    ['s6TwilightReturn', 124, 1],
    ['s6TwilightReturn', 162, 1],
    ['s5PlazaChicane', 64, -1],
    ['s5PlazaChicane', 112, -1],
    ['s5PlazaChicane', 196, 1],
    ['s5PlazaChicane', 236, 1],
  ];
  streetAnchors.forEach(([edgeId, u, side], i) => {
    const e = route.edgeById(edgeId);
    if (!e) return;
    const f = edgeFrame(e, Math.min(e.length - 8, u), 0.56, 0.56);
    if (f.y > 1.2 || f.y < -1.0) return;
    const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + 3.4);
    const x = f.x + f.rx * lat;
    const z = f.z + f.rz * lat;
    if (!isClearOfYotsubaRoads(route, x, 1.0, z, 2.6, 5.5)) return;
    spots.push({
      x,
      y: 0.12,
      z,
      yaw: headingOf(f.tx, f.tz),
      crew: crews[i % crews.length],
      modelId: models[i % models.length],
      wing: i % 2 === 0 ? 'gt' : 'ducktail',
      groupKey: `y-street-${i % 2}`,
    });
  });
  return spots.filter(c => isClearOfYotsubaRoads(route, c.x, 1.0, c.z, 2.5, 5.5));
}

function isClearOfParkedCars(
  x: number,
  z: number,
  cars: readonly DisplayCar[],
  halfW = 1.65,
  halfL = 2.95,
): boolean {
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    const dx = x - c.x;
    const dz = z - c.z;
    const fx = Math.sin(c.yaw);
    const fz = Math.cos(c.yaw);
    const along = Math.abs(dx * fx + dz * fz);
    const across = Math.abs(-dx * fz + dz * fx);
    if (along < halfL && across < halfW) return false;
  }
  return true;
}

/** Concourse platform, Civic Plaza & S6 Twilight Return spectators for gfx=high (empty on gfx=low). */
export function yotsubaSpectators(route: NetworkRoute, low: boolean): KuroganeFigure[] {
  if (low) return [];
  const cars = yotsubaPlazaCars(route);
  const poses: KuroganeFigure['pose'][] = ['stand', 'cheer', 'film', 'lean', 'point'];
  const list: KuroganeFigure[] = [];

  // 1. Cheering race fans lining both raised S0 Glass Concourse station platforms (y = 0.79 m)
  for (const side of [-1, 1] as const) {
    const px = side * 15.1;
    for (let i = 0; i < 16; i++) {
      const pz = -156 + i * 8.2;
      if (Math.abs(pz + 86) < 12) continue;
      if (!isClearOfYotsubaRoads(route, px, 1.2, pz, 2.2, 5.5)) continue;
      if (!isClearOfParkedCars(px, pz, cars)) continue;
      list.push({
        x: px,
        y: 0.79,
        z: pz,
        yaw: -side * Math.PI * 0.5 + ((i % 3) - 1) * 0.15,
        pose: i === 7 && side === -1 ? 'cheer' : poses[(i + (side > 0 ? 2 : 0)) % poses.length],
        flagger: i === 7 && side === -1,
      });
    }
  }

  // 2. Golden-hour commuters & race fans gathered on S5 Civic Plaza terraces & S6 Twilight Return
  const plazaGroups: readonly [number, number, number][] = [
    [174, 72, -1.2], [130, 102, 0.8], [122, 146, -0.4],
    [152, 82, -0.6], [110, 122, 0.9], [146, 158, 2.2],
    [98, 98, 0.5], [132, 134, 1.8], [164, 118, -1.5],
  ];
  for (let gi = 0; gi < plazaGroups.length; gi++) {
    const [gx, gz, gyaw] = plazaGroups[gi];
    for (let k = 0; k < 4; k++) {
      const fx = gx + ((k % 2) * 2 - 1) * 1.4;
      const fz = gz + (Math.floor(k / 2) * 2 - 1) * 1.6;
      if (!isClearOfYotsubaRoads(route, fx, 1.0, fz, 2.4, 5.5)) continue;
      if (!isClearOfParkedCars(fx, fz, cars)) continue;
      list.push({
        x: fx,
        y: 0.15,
        z: fz,
        yaw: gyaw + (k - 1.5) * 0.25,
        pose: poses[(gi * 3 + k) % poses.length],
      });
    }
  }
  const s6 = route.edgeById('s6TwilightReturn');
  if (s6) {
    for (let i = 0; i < 14; i++) {
      const f = edgeFrame(s6, Math.min(s6.length - 10, 32 + i * 16), 0.56, 0.56);
      if (f.y > 1.2 || f.y < -1.0) continue;
      const side = i % 2 === 0 ? -1 : 1;
      const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + 2.2);
      const fx = f.x + f.rx * lat;
      const fz = f.z + f.rz * lat;
      if (!isClearOfYotsubaRoads(route, fx, 1.0, fz, 1.8, 4.5)) continue;
      if (!isClearOfParkedCars(fx, fz, cars)) continue;
      list.push({
        x: fx,
        y: 0.15,
        z: fz,
        yaw: headingOf(f.tx, f.tz) + (side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5),
        pose: poses[i % poses.length],
      });
    }
  }
  return list;
}
