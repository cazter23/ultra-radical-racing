// Y0, Y1 & Y5 District Pass for Course 5 ("Yotsuba Metro Circuit"):
// - Y0: S0 Yotsuba Central Glass Concourse — vaulted arched steel-and-glass transit shed framing
//       the start/finish straight with flanking terminal platforms & warm hanging luminaires
// - Y1: S1 Arcade Grid Esses — dense sunlit market storefronts, overhanging canopies, illuminated
//       shop fascias & warm evening lanterns framing narrow alleys while opening at 17.5 m plaza corners
// - Y5: S5–S6 Civic Plaza curbing, olive-foliage planters, glazed plaza transit kiosks & bollards
// Pure Node-safe geometry batched into the shared Harbour mesh + CityBatches.
import type { NetworkRoute } from '../../track/NetworkRoute';
import { cityAccent } from '../buildingMaterials';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import { RENDER } from '../renderConfig';
import { emitStreetTree } from '../streetscape';
import {
  headingOf,
  isClearOfYotsubaRoads,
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
    // Warm golden side platform dado walls & glazed arcade screens
    if (!low) {
      h.box(px + side * 2.1, 3.6, 0, 0.85, 6.2, spanLen + 4, P.slateShadow);
      h.box(px + side * 1.55, 4.4, 0, 0.16, 3.6, spanLen, P.concourseGlass);
    }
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

  const shopSigns = ['MARKET_SHOP_A', 'MARKET_SHOP_B', 'MARKET_SHOP_C'] as const;
  const wallPalette = [P.creamPlaster, P.limestoneWarm, P.terracotta, P.slateShadow] as const;
  const canopyPalette = [P.terracotta, P.slateDeep, P.emeraldShop, P.amberGlow] as const;

  // Alley straight segments along s1ArcadeEsses: A1 [66..148], A2 [242..276], A3 [394..438]
  const intervals: readonly [number, number][] = [
    [68, 146],
    [244, 274],
    [396, 434],
  ];
  const step = low ? 18 : 13;
  let idx = 0;

  for (const [u0, u1] of intervals) {
    for (let u = u0; u <= u1; u += step) {
      const f = edgeFrame(s1, u, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      for (const side of [-1, 1] as const) {
        const outer = side < 0 ? f.leftOuter : f.rightOuter;
        const depth = 6.2;
        const width = step - 1.6;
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

        // Recall Harbour local +X is -right (`side = -1`), local -X is +right (`side = +1`)
        const lxSign = -side;
        const faceYaw = side < 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
        const hShop = 7.4 + (idx % 3) * 2.2;
        const wallHex = wallPalette[idx % wallPalette.length];
        const canHex = canopyPalette[idx % canopyPalette.length];
        const signLabel = shopSigns[idx % shopSigns.length];

        h.at(f.x, f.z, yaw);
        // Main upper market shophouse mass + roof cornice
        h.box(lxSign * bodyLat, hShop * 0.5, 0, depth, hShop, width, wallHex);
        h.box(lxSign * bodyLat, hShop + 0.25, 0, depth + 0.5, 0.5, width + 0.4, P.slateDeep);
        // Dark storefront ground arcade + warm illuminated lower shop window band
        h.box(lxSign * (facadeLat + 0.35), 1.9, 0, 0.65, 3.8, width - 0.8, P.charcoalTrim);
        h.box(lxSign * (facadeLat + 0.1), 1.85, 0, 0.2, 2.1, width - 2.2, P.warmWindow);
        // Projecting overhanging market street canopy (`outer + 1.85`, clear of barrier!)
        h.box(lxSign * canopyOut, 3.95, 0, 2.2, 0.28, width - 0.4, canHex);
        h.box(lxSign * (outer + 0.88), 3.92, 0, 0.18, 0.42, width - 0.4, P.brassTrim);
        // Crisp shopfront fascia panel & warm early-evening LED trim strip
        h.panel(lxSign * (facadeLat - 0.05), 5.25, 0, width - 2.0, 1.85, signLabel, 0xffffff, faceYaw);

        const glowHex = idx % 2 === 0 ? P.amberGlow : P.tealAccent;
        batches.glow.push({
          x: f.x + f.rx * side * (outer + 1.05),
          y: 3.75,
          z: f.z + f.rz * side * (outer + 1.05),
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
        // Stepped warm limestone civic planter bed + coping frame + sculpted street trees
        h.box(0, 0.32, 0, 2.2, 0.85, 6.2, P.limestoneWarm);
        h.box(0, 0.78, 0, 2.4, 0.16, 6.4, P.copingStone);
        emitStreetTree(batches, px - f.tx * 1.6, 0.75, pz - f.tz * 1.6, yaw, 0.78);
        if (!low) emitStreetTree(batches, px + f.tx * 1.6, 0.75, pz + f.tz * 1.6, yaw + 1.2, 0.72);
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
