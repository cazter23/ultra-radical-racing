// Y2, Y3 & Y4 District Pass + Drift Rubber for Course 5 ("Yotsuba Metro Circuit"):
// - Y2a: J1_METRO_SPLIT overhead brushed-steel portal (`SPLIT_UPPER` / `SPLIT_LOWER`) + split prow
// - Y2b: S2 open-top sunken metro cutting along `trenchLower` (y = -6.0 m) with concrete retaining
//        cantilevers, dual-track crushed-stone rail bed, steel rails, and overhead catenary gantries
// - Y2c: Elevated glass-sided sky-deck along `arcadeUpper` (y = +4.5 m) with translucent-look glazing,
//        steel fascia ribs, and piers outside the stacked trench span
// - Y3:  Yotsuba Central Station canopy & fascia wrapping `s3StationHairpin` (R = 26 m)
// - Y4:  Golden Skybridge & viaduct piers along `s4OverpassJump` framing the 62 m Yotsuba Clock Tower
// - Multi-line dark drift rubber across S3 hairpin & S5 plaza double-apex chicane
// Pure Node-safe geometry batched into the shared Harbour mesh + CityBatches + 1 lightweight decal mesh.
import * as THREE from 'three';
import type { CompiledEdge, NetworkRoute } from '../../track/NetworkRoute';
import { glow } from '../glow';
import { cityAccent } from '../buildingMaterials';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import { RENDER } from '../renderConfig';
import {
  headingOf,
  isClearOfYotsubaRoads,
  YOTSUBA_CLOCK_TOWER_POS,
  YOTSUBA_PALETTE as P,
  YOTSUBA_SKYBRIDGE_U,
  YOTSUBA_TRENCH_TRACK_LATS,
  YOTSUBA_TRENCH_U_RANGE,
} from './yotsubaCommon';
import { emitYotsubaUrbanBackdrop } from './yotsubaHorizon';
import { emitOverpassFrontage, emitStationStair } from './yotsubaRoadside';

/**
 * Y2a: `J1_METRO_SPLIT` overhead brushed-steel fork portal along `s1ArcadeEsses` (`u = 446 m`,
 * >= 22 m clear of S4 Overpass) and illuminated split divider prow between split legs.
 */
function addSplitPortalAndProw(h: Harbour, batches: CityBatches, route: NetworkRoute): void {
  const s1 = route.edgeById('s1ArcadeEsses');
  if (s1) {
    const f = edgeFrame(s1, 446, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const leftX = f.leftOuter + 1.05;
    const rightX = f.rightOuter + 1.05;
    const midX = (leftX - rightX) * 0.5;
    const span = leftX + rightX + 1.6;
    const clearY = 7.4;

    h.at(f.x, f.z, yaw);
    for (const px of [leftX, -rightX]) {
      h.box(px, 0.65, 0, 1.25, 1.5, 1.5, P.limestoneMid);
      h.box(px, clearY * 0.5 + 0.7, 0, 0.78, clearY + 0.8, 0.88, P.steelBrushed);
    }
    h.box(midX, clearY + 0.95, 0, span, 0.95, 0.95, P.steelDark);
    h.box(midX, clearY + 1.55, 0, span + 0.4, 0.24, 1.1, P.clockGold);

    // Upper Sky-Deck (left, local +X) vs Lower Trench (right, local -X), facing approaching drivers (PI)
    const signW = Math.min(6.4, (span - 4.0) * 0.46);
    h.panel(midX + span * 0.23, clearY + 0.95, -0.54, signW, 2.05, 'SPLIT_UPPER', 0xffffff, Math.PI);
    h.panel(midX - span * 0.23, clearY + 0.95, -0.54, signW, 2.05, 'SPLIT_LOWER', 0xffffff, Math.PI);

    batches.glow.push(
      {
        x: f.x - f.rx * (span * 0.23 - midX),
        y: clearY - 0.12,
        z: f.z - f.rz * (span * 0.23 - midX),
        yaw,
        sx: signW * 0.88,
        sy: 0.16,
        sz: 0.22,
        color: glow(P.tealAccent, RENDER.neonBrightness * 1.3),
      },
      {
        x: f.x + f.rx * (span * 0.23 + midX),
        y: clearY - 0.12,
        z: f.z + f.rz * (span * 0.23 + midX),
        yaw,
        sx: signW * 0.88,
        sy: 0.16,
        sz: 0.22,
        color: glow(P.amberGlow, RENDER.neonBrightness * 1.3),
      },
    );
  }

  // Split divider prow cleanly tucked between `jSplitMain` and `jSplitBranch` near u = 52 m
  const jm = route.edgeById('jSplitMain');
  const jb = route.edgeById('jSplitBranch');
  if (jm && jb) {
    const fm = edgeFrame(jm, 52, 0.56, 0.56);
    const fb = edgeFrame(jb, 52, 0.56, 0.56);
    const px = (fm.x + fb.x) * 0.5;
    const pz = (fm.z + fb.z) * 0.5;
    const yaw = headingOf((fm.tx + fb.tx) * 0.5, (fm.tz + fb.tz) * 0.5);
    if (isClearOfYotsubaRoads(route, px, 1.0, pz, 2.0, 5.0)) {
      h.at(px, pz, yaw);
      h.box(0, 1.35, 0, 2.2, 2.9, 5.4, P.limestoneMid);
      h.box(0, 2.95, 0, 2.6, 0.36, 5.8, P.steelDark);
      batches.glow.push(
        {
          x: px + fm.rx * 1.05,
          y: 2.25,
          z: pz + fm.rz * 1.05,
          yaw: yaw + 0.18,
          sx: 0.18,
          sy: 0.22,
          sz: 3.4,
          color: glow(P.amberGlow, RENDER.neonBrightness * 1.35),
        },
        {
          x: px - fm.rx * 1.05,
          y: 2.25,
          z: pz - fm.rz * 1.05,
          yaw: yaw - 0.18,
          sx: 0.18,
          sy: 0.22,
          sz: 3.4,
          color: glow(P.tealAccent, RENDER.neonBrightness * 1.35),
        },
      );
    }
  }
}

/**
 * Y2b: S2 open-top sunken metro cutting along `trenchLower` (`0 -> -6.0 -> 0 m`):
 * concrete retaining walls with cantilevered top coping, parallel East dual commuter rail bed,
 * sleepers & steel rails (`lat = +9.6, +14.2`), north/south rail throat portals, and overhead
 * steel catenary gantries strictly clear of `arcadeUpper` (+4.5 m).
 */
function addSunkenMetroTrench(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const trench = route.edgeById('trenchLower');
  if (!trench) return;

  const [uStart, uEnd] = YOTSUBA_TRENCH_U_RANGE;
  const segStep = low ? 11 : 8;
  const sleeperStep = low ? 7 : 3.6;

  // 1. Concrete retaining walls, cantilevered coping, dual rail ballast, rails & catenary gantries
  for (let u = uStart; u < uEnd - 0.5; u += segStep) {
    const segLen = Math.min(segStep + 0.4, uEnd - u + 0.3);
    const uMid = Math.min(uEnd, u + segLen * 0.5);
    const f = edgeFrame(trench, uMid, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    h.at(f.x, f.z, yaw);

    // West concrete retaining wall (`lat = -9.1 m` -> local `x = +9.1`, inner coping `+7.85 m`, strictly outside `-6.96 m`!)
    const wallTopY = 0.52;
    const wallBotY = f.y - 0.8;
    const wallH = wallTopY - wallBotY;
    const wallCy = (wallTopY + wallBotY) * 0.5;
    h.box(9.1, wallCy, 0, 1.85, wallH, segLen, P.trenchConcrete);
    h.box(8.9, wallTopY - 0.18, 0, 2.1, 0.42, segLen + 0.08, P.copingStone); // West cantilever coping
    h.box(8.1, wallTopY + 0.55, 0, 0.14, 0.72, segLen, P.steelBrushed); // Top pedestrian railing

    // Divider jersey/rail curb (`lat = +7.7 m` -> local `x = -7.7`, inner face `+7.42 m`)
    h.box(-7.7, f.y + 0.06, 0, 0.55, 0.53, segLen, P.trenchDark);
    h.box(-7.7, f.y + 0.34, 0, 0.60, 0.12, segLen, P.railSteel);

    // East dual-track crushed-stone ballast bed (`lat = +7.9..+17.4` -> local `x = -12.65`, width `9.5 m`)
    h.box(-12.65, f.y - 0.25, 0, 9.5, 0.72, segLen, P.ballast);

    // 4 steel rails along Track 1 (`lat = +9.6` -> `-9.6`) & Track 2 (`lat = +14.2` -> `-14.2`)
    for (const trackLat of YOTSUBA_TRENCH_TRACK_LATS) {
      for (const gauge of [-0.72, 0.72]) {
        h.box(-(trackLat + gauge), f.y + 0.16, 0, 0.14, 0.18, segLen + 0.2, P.railSteel);
      }
    }

    // Outer East concrete retaining wall (`lat = +18.2 m` -> local `x = -18.2`)
    h.box(-18.2, wallCy, 0, 1.85, wallH, segLen, P.trenchConcrete);
    h.box(-17.8, wallTopY - 0.18, 0, 2.55, 0.42, segLen + 0.08, P.copingStone); // East cantilever coping
    h.box(-16.95, wallTopY + 0.55, 0, 0.14, 0.72, segLen, P.steelBrushed);

    // Concrete vertical buttress pilasters & warm golden LED cutting strips in deep sunken bays
    if (f.y < -1.5) {
      // Two exposed cable trays and boxed tap-offs replace the decorative wall stripes.
      for (const y of [0.77, 1.21]) {
        h.box(7.87, f.y + y, 0, 0.64, 0.22, segLen, P.steelDark);
        h.box(7.56, f.y + y + 0.035, 0, 0.085, 0.065, segLen, P.steelBrushed);
        h.box(7.54, f.y + y, -segLen * 0.38, 0.29, 0.29, 0.32, P.trenchDark);
      }
      h.box(7.60, f.y + 1.0, segLen * 0.16, 0.13, 0.7, 0.11, P.steelBrushed);
      h.box(7.83, f.y + 2.45, -segLen * 0.21, 0.73, 1.82, 1.25, P.steelDark);
      h.box(7.47, f.y + 2.62, -segLen * 0.21, 0.12, 0.24, 1, P.clockGold);
      h.box(8.2, wallCy, -segLen * 0.40, 0.45, wallH, 0.65, P.trenchDark);
      h.box(-17.4, wallCy, -segLen * 0.40, 0.55, wallH, 0.75, P.trenchDark);
      batches.glow.push({
        x: f.x - f.rx * 7.62,
        y: f.y + 1.85,
        z: f.z - f.rz * 7.62,
        yaw,
        sx: 0.14,
        sy: 0.14,
        sz: segLen * 0.62,
        color: cityAccent(P.amberGlow, RENDER.neonBrightness * 1.05, f.x, f.z),
      });
    }

    // Timber rail sleepers spaced cleanly across each segment
    const tieCount = Math.max(1, Math.floor(segLen / sleeperStep));
    for (let k = 0; k < tieCount; k++) {
      const dz = -segLen * 0.5 + ((k + 0.5) * segLen) / tieCount;
      for (const trackLat of YOTSUBA_TRENCH_TRACK_LATS) {
        h.box(-trackLat, f.y + 0.12, dz, 2.45, 0.12, 0.26, P.sleeperWood);
      }
    }
  }

  // 2. Overhead steel catenary portal gantries spanning ONLY the East rail zone (`lat = +7.4..+17.2`)
  const catStep = low ? 26 : 18;
  const catAnchors: { x1: number; z1: number; x2: number; z2: number; y: number }[] = [];
  for (let u = 56; u <= 174; u += catStep) {
    const f = edgeFrame(trench, u, 0.56, 0.56);
    const crossY = f.y + 5.1;
    // Check both mast posts against `arcadeUpper` (+4.5 m) so no post or beam ever intersects the sky-deck!
    const xInner = f.x + f.rx * 7.5;
    const zInner = f.z + f.rz * 7.5;
    const xOuter = f.x + f.rx * 17.2;
    const zOuter = f.z + f.rz * 17.2;
    if (
      !isClearOfYotsubaRoads(route, xInner, crossY, zInner, 1.5, 4.0) ||
      !isClearOfYotsubaRoads(route, xOuter, crossY, zOuter, 1.5, 4.0)
    ) {
      continue;
    }
    h.at(f.x, f.z, headingOf(f.tx, f.tz));
    h.box(-7.5, f.y + 2.65, 0, 0.34, 5.2, 0.34, P.steelBrushed);
    h.box(-17.2, f.y + 2.65, 0, 0.34, 5.2, 0.34, P.steelBrushed);
    h.box(-12.35, crossY, 0, 10.2, 0.36, 0.38, P.steelLight);
    catAnchors.push({
      x1: f.x + f.rx * YOTSUBA_TRENCH_TRACK_LATS[0],
      z1: f.z + f.rz * YOTSUBA_TRENCH_TRACK_LATS[0],
      x2: f.x + f.rx * YOTSUBA_TRENCH_TRACK_LATS[1],
      z2: f.z + f.rz * YOTSUBA_TRENCH_TRACK_LATS[1],
      y: crossY - 0.32,
    });
  }
  if (!low && catAnchors.length > 1) {
    h.at(0, 0, 0);
    for (let i = 0; i + 1 < catAnchors.length; i++) {
      const a = catAnchors[i];
      const b = catAnchors[i + 1];
      if (Math.hypot(b.x1 - a.x1, b.z1 - a.z1) > catStep * 1.4) continue;
      h.beam([a.x1, a.y, a.z1], [b.x1, b.y, b.z1], 0.06, P.steelLight);
      h.beam([a.x2, a.y, a.z2], [b.x2, b.y, b.z2], 0.06, P.steelLight);
    }
  }

  // 3. Recessed East commuter rail portal collars at south (`u = 25`) & north (`u = 207`) trench ends
  for (const [uPortal, faceYaw] of [[uStart + 1, Math.PI], [uEnd - 1, 0]] as const) {
    const f = edgeFrame(trench, uPortal, 0.56, 0.56);
    h.at(f.x, f.z, headingOf(f.tx, f.tz));
    h.box(-12.35, f.y + 4.85, 0, 10.4, 1.4, 2.8, P.trenchDark);
    h.box(-7.6, f.y + 2.4, 0, 0.85, 5.0, 2.8, P.trenchDark);
    h.box(-17.1, f.y + 2.4, 0, 0.85, 5.0, 2.8, P.trenchDark);
    h.panel(-12.35, f.y + 4.85, faceYaw === 0 ? 1.48 : -1.48, 6.2, 1.15, 'METRO_EXIT', 0xffffff, faceYaw);
  }
}

/**
 * Y2c: Elevated glass-sided sky-deck dressing along `arcadeUpper` (`0 -> +4.5 -> 0 m`),
 * keeping the stacked span over `trenchLower` completely pier-free while adding translucent-look
 * glazing screens, brushed steel edge fascia, and golden under-deck edge glow.
 */
function addArcadeUpperSkyDeck(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const arcade = route.edgeById('arcadeUpper');
  if (!arcade) return;

  const segStep = low ? 10 : 7;
  for (let u = 12; u < arcade.length - 12; u += segStep) {
    const segLen = Math.min(segStep + 0.35, arcade.length - 12 - u + 0.3);
    const uMid = u + segLen * 0.5;
    const f0 = edgeFrame(arcade, u, 0.56, 0.56);
    const f = edgeFrame(arcade, uMid, 0.56, 0.56);
    const f1 = edgeFrame(arcade, Math.min(arcade.length, u + segLen), 0.56, 0.56);
    const maxLeft = Math.max(f0.leftOuter, f.leftOuter, f1.leftOuter);
    const maxRight = Math.max(f0.rightOuter, f.rightOuter, f1.rightOuter);
    const yaw = headingOf(f.tx, f.tz);
    h.at(f.x, f.z, yaw);

    for (const side of [-1, 1] as const) {
      const outer = side < 0 ? maxLeft : maxRight;
      const lxSign = -side;
      // Brushed-steel structural edge fascia outside barriers (extra 0.72 m clears R = 52 m chord sag)
      h.box(lxSign * (outer + 0.72), f.y - 0.15, 0, 0.44, 0.92, segLen, P.steelBrushed);
      // A glazed plinth holds up each arcade flank. Clusters of closed shop bays
      // alternate with open views between the ribs.
      const x = lxSign * (outer + 0.92);
      h.box(x, f.y + 0.38, 0, 0.21, 1.13, segLen - 0.12, P.skyDeckGlass);
      h.box(x, f.y + 0.92, 0, 0.32, 0.16, segLen, P.steelBrushed);
      for (const z of [-segLen * 0.44, segLen * 0.44]) {
        h.box(x, f.y + 0.48, z, 0.27, 1.34, 0.16, P.steelDark);
      }
      const bay = Math.floor((uMid - 12) / 14);
      if (side === 1 && bay % 3 === 1) {
        const frontage = Math.min(5.4, segLen - 0.6);
        h.box(x - 0.21, f.y + 1.94, 0, 0.38, 2.22, frontage, P.slateDeep);
        h.panel(x + 0.003, f.y + 1.82, 0, frontage - 0.29, 1.64, 'METRO_SHUTTER', 0xffffff, Math.PI / 2);
        h.box(x, f.y + 2.94, 0, 0.49, 0.34, frontage + 0.07, P.transitEnamel);
        h.panel(x + 0.26, f.y + 2.94, 0, frontage - 0.38, 0.29, 'STATION_ARCADE', 0xffffff, Math.PI / 2);
      }
    }

    // Golden-hour under-deck edge glow & overhead light mullions on the upper sky-deck
    if (f.y > 1.8) {
      batches.glow.push({
        x: f.x + f.rx * (f.rightOuter + 0.58),
        y: f.y + 0.05,
        z: f.z + f.rz * (f.rightOuter + 0.58),
        yaw,
        sx: 0.14,
        sy: 0.14,
        sz: segLen * 0.72,
        color: cityAccent(P.amberGlow, RENDER.neonBrightness * 1.15, f.x, f.z),
      });
    }

    // Support columns ONLY clear of trenchLower and its sunken rail corridor (outside central overlap u = 68..168)
    if ((uMid < 68 || uMid > 168) && f.y > 2.2 && Math.floor(u / segStep) % 2 === 0) {
      if (isClearOfYotsubaRoads(route, f.x, f.y * 0.5 - 0.6, f.z, 3.8, 2.6)) {
        h.box(0, (f.y - 1.0) * 0.5, 0, 3.8, f.y - 1.0, 1.6, P.steelDark);
        h.box(0, f.y - 1.2, 0, (f.leftOuter + f.rightOuter) * 0.76, 0.55, 1.4, P.steelBrushed);
      }
    }
  }
}

/**
 * Y3: Yotsuba Central Station concourse building & curved roof wrapping the outer North flank
 * of `s3StationHairpin` (`R = 26 m` left hairpin).
 */
function addCentralStationHairpin(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const s3 = route.edgeById('s3StationHairpin');
  if (!s3) return;
  const fMid = edgeFrame(s3, s3.length * 0.5, 0.56, 0.56);
  const yaw = headingOf(fMid.tx, fMid.tz);
  // Outside of a LEFT turn (`dPsi < 0`) is `+right` (`local -X`). Center building safely 18 m past centerline!
  const lat = fMid.rightOuter + 10.5;
  const sx = fMid.x + fMid.rx * lat;
  const sz = fMid.z + fMid.rz * lat;
  if (!isClearOfYotsubaRoads(route, sx, 2.0, sz, 7.5, 6.0)) return;

  h.at(sx, sz, yaw);
  h.box(0, 5.2, 0, 12.0, 10.8, 34.0, P.limestoneWarm);
  h.box(0, 10.9, 0, 13.4, 0.65, 35.6, P.slateDeep);
  for (const side of [-1, 1]) {
    h.box(0, 5.36, side * 17, 10.8, 8.5, 0.23, P.skyDeckGlass);
    for (let x = -5; x <= 5; x += 2) h.box(x, 5.28, side * 17.16, 0.22, 9.6, 0.28, P.steelDark);
    h.box(0, 4.5, side * 17.3, 11.5, 0.47, 1.14, P.brassTrim);
    h.box(6, 7.56, side * 12, 0.38, 4.61, 7.9, P.concourseGlass);
  }
  for (let z = -15; z <= 15; z += 2.5) {
    if (Math.abs(z) === 10) continue;
    h.box(6.13, 1.96, z, 0.48, 4, 2.5, P.slateDeep);
    h.box(6.4, 1.86, z, 0.15, 3.48, 2.3, z % 5 ? P.warmWindow : P.skyDeckGlass);
    h.box(6.5, 2, z, 0.12, 3.88, 0.1, P.steelDark);
    if (Math.abs(z) > 8) h.box(6.28, 7.6, z, 0.31, 4.6, 0.24, P.steelDark);
  }
  for (const z of [-10, 10]) {
    emitStationStair(h, z, low);
    batches.glow.push({
      x: sx - fMid.rx * 7.67 + fMid.tx * z, y: 2.937,
      z: sz - fMid.rz * 7.67 + fMid.tz * z, yaw, sx: 1.47, sy: 0.095, sz: 2.93,
      color: glow(P.warmWindow, RENDER.neonBrightness * 1.30),
    });
  }
  h.box(6.72, 4.4, 0, 4.2, 0.38, 31.0, P.steelBrushed); // cantilevered passenger canopy facing track (+local X)
  h.box(8.76, 4.39, 0, 0.22, 0.56, 31.1, P.brassTrim);
  h.panel(6.15, 7.6, 0, 15.5, 2.6, 'STATION_CENTRAL', 0xffffff, Math.PI * 0.5);
  if (!low) {
    for (const dz of [-13, 0, 13]) {
      h.beam([8.2, 3, dz], [6.3, 4.28, dz], 0.17, P.steelDark);
      h.box(8.2, 2.2, dz, 0.45, 4.4, 0.45, P.steelDark);
    }
  }
  batches.glow.push({
    x: sx - fMid.rx * 6.5,
    y: 4.5,
    z: sz - fMid.rz * 6.5,
    yaw,
    sx: 0.22,
    sy: 0.18,
    sz: 26.0,
    color: cityAccent(P.amberGlow, RENDER.neonBrightness * 1.15, sx, sz),
  });
}

/**
 * Y4: Golden Skybridge spanning `s4OverpassJump` plateau (`u = 160 m`), elevated viaduct piers
 * (skipping the S4/S1 crossing), and the monumental 62 m Yotsuba Clock Tower dead ahead of S4 jump.
 */
function addOverpassSkybridgeAndClockTower(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const s4 = route.edgeById('s4OverpassJump');
  if (s4) {
    // 1. Golden Skybridge pedestrian overpass spanning plateau at u = 160 m (y = +7.24 m)
    const fBridge = edgeFrame(s4, YOTSUBA_SKYBRIDGE_U, 0.56, 0.56);
    const yaw = headingOf(fBridge.tx, fBridge.tz);
    const halfSpan = Math.max(fBridge.leftOuter, fBridge.rightOuter) + 2.4;
    const clearY = 8.4; // bottom at 7.24 + 8.4 = 15.64 m
    h.at(fBridge.x, fBridge.z, yaw);
    for (const side of [-1, 1]) {
      const px = side * halfSpan;
      h.box(px, fBridge.y + clearY * 0.5, 0, 1.4, clearY + 2.6, 2.4, P.steelDark);
      h.box(px, fBridge.y * 0.5, 0, 2.0, fBridge.y + 0.6, 2.8, P.limestoneMid);
    }
    // Glazed pedestrian gallery deck + gold trim + approaching `GOLDEN_SKYBRIDGE` sign
    h.box(0, fBridge.y + clearY + 1.4, 0, halfSpan * 2 + 2.4, 2.8, 3.6, P.steelBrushed);
    h.box(0, fBridge.y + clearY + 1.45, 0, halfSpan * 2 + 1.2, 1.65, 3.74, P.concourseGlass);
    h.box(0, fBridge.y + clearY + 2.95, 0, halfSpan * 2 + 2.8, 0.35, 3.9, P.clockGold);
    for (let x = -Math.floor(halfSpan); x <= halfSpan; x += 2) {
      h.box(x, fBridge.y + clearY + 1.46, 0, 0.14, 2.34, 3.81, P.steelDark);
    }
    h.panel(0, fBridge.y + clearY + 1.4, -1.94, 10.6, 2.0, 'GOLDEN_SKYBRIDGE', 0xffffff, Math.PI);
    batches.glow.push({
      x: fBridge.x,
      y: fBridge.y + clearY - 0.12,
      z: fBridge.z,
      yaw,
      sx: halfSpan * 1.4,
      sy: 0.18,
      sz: 0.3,
      color: glow(P.amberGlow, RENDER.neonBrightness * 1.25),
    });

    // 2. Sculpted S4 viaduct piers under elevated plateau & landing ramp (skipping S4/S1 crossing u = 285..355!)
    const pierStep = low ? 48 : 34;
    for (let u = 72; u <= 430; u += pierStep) {
      if (u >= 280 && u <= 358) continue;
      const f = edgeFrame(s4, u, 0.56, 0.56);
      if (f.y < 2.2) continue;
      if (!isClearOfYotsubaRoads(route, f.x, f.y * 0.5 - 0.6, f.z, 3.8, 2.5)) continue;
      h.at(f.x, f.z, headingOf(f.tx, f.tz));
      for (const s of [-1, 1]) {
        h.beam([s * 1.8, f.y - 3.8, 0], [s * 4.38, f.y - 1.42, 0], 0.64, P.limestoneWarm, 1.68);
        h.box(s * 3.6, f.y - 0.82, 0, 1.16, 0.31, 1.44, P.steelDark);
      }
      h.box(0, (f.y - 1.0) * 0.5, 0, 4.4, f.y - 1.0, 2.2, P.limestoneMid);
      h.box(0, f.y - 1.25, 0, 9.6, 0.65, 1.9, P.steelBrushed);
    }
  }

  emitOverpassFrontage(h, route);

  // 3. Monumental 62 m Yotsuba Clock Tower dead ahead of S4 Golden Overpass jump landing
  const [tx, , tz] = YOTSUBA_CLOCK_TOWER_POS;
  const s4End = s4 ? edgeFrame(s4, s4.length, 0, 0) : null;
  const backX = s4End ? s4End.x - tx : 0;
  const backZ = s4End ? s4End.z - tz : -1;
  const towerYaw = headingOf(backX, backZ); // local +Z stares straight back at S4 jumpers!
  h.at(tx, tz, towerYaw);

  // Stepped Civic Clock Plaza base plinth (18 x 18 m, 19.9 m clear of S5)
  h.box(0, 0.55, 0, 18.0, 1.4, 18.0, P.limestoneMid);
  h.box(0, 2.2, 0, 13.6, 2.2, 13.6, P.limestoneWarm);
  h.box(0, 3.45, 0, 14.4, 0.42, 14.4, P.brassTrim);

  // Lower campanile masonry shaft (y = 3.5..39 m) with stepped limestone tiers & brass corner pilasters
  h.box(0, 21.2, 0, 9.8, 35.5, 9.8, P.limestoneWarm);
  h.box(0, 20.5, 0, 10.3, 1.2, 10.3, P.limestoneLight);
  h.box(0, 39.2, 0, 10.6, 0.9, 10.6, P.brassTrim);
  for (const sx of [-4.75, 4.75]) {
    for (const sz of [-4.75, 4.75]) {
      h.box(sx, 21.5, sz, 0.85, 35.0, 0.85, P.limestoneMid);
    }
  }
  // Vertical lancet glass windows up each face
  for (const fy of [0, Math.PI * 0.5, Math.PI, -Math.PI * 0.5]) {
    const r = 4.95;
    h.box(Math.sin(fy) * r, 22.0, Math.cos(fy) * r, 1.9, 25.0, 0.18, P.slateDeep, fy);
    h.box(Math.sin(fy) * (r + 0.04), 22.0, Math.cos(fy) * (r + 0.04), 1.35, 24.0, 0.14, P.warmWindow, fy);
  }

  // Gold-lit Clock Belfry (y = 39.5..51.5 m) with 4 giant illuminated CLOCK_DIAL faces
  h.box(0, 45.5, 0, 9.2, 12.0, 9.2, P.limestoneLight);
  h.box(0, 51.6, 0, 10.2, 0.95, 10.2, P.brassTrim);
  for (const fy of [0, Math.PI * 0.5, Math.PI, -Math.PI * 0.5]) {
    const r = 4.66;
    const s = Math.sin(fy), c = Math.cos(fy);
    for (const side of [-1, 1]) {
      h.box(s * 4.7 + c * 3.67 * side, 45.6, c * 4.7 - s * 3.67 * side, 0.38, 7.8, 0.54, P.brassTrim, fy);
      h.box(s * 4.7, 45.6 + side * 3.67, c * 4.7, 7.7, 0.38, 0.54, P.brassTrim, fy);
    }
    for (const [dx, dy, width] of [[1.1, -1.16, 0.23], [-1.9, -1.2, 0.15]]) {
      h.beam([s * 4.82, 45.6, c * 4.82], [s * 4.82 + c * dx, 45.6 + dy, c * 4.82 - s * dx], width, P.charcoalTrim);
    }
    h.box(s * 4.94, 45.6, c * 4.94, 0.37, 0.37, 0.18, P.clockGold, fy);
    h.panel(Math.sin(fy) * r, 45.6, Math.cos(fy) * r, 6.8, 6.8, 'CLOCK_DIAL', 0xffffff, fy);
  }
  // Subtle golden glow band circling the belfry cornice
  for (const side of [-1, 1]) {
    batches.glow.push({
      x: tx + Math.cos(towerYaw) * (side * 4.8),
      y: 51.2,
      z: tz - Math.sin(towerYaw) * (side * 4.8),
      yaw: towerYaw,
      sx: 0.26,
      sy: 0.26,
      sz: 9.2,
      color: glow(P.clockGold, RENDER.neonBrightness * 1.25),
    });
  }

  // Stepped pyramidal copper-and-brass spire rising to y = 62.0 m
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    h.beam([sx * 4.52, 52.1, sz * 4.52], [sx * 1.52, 58.8, sz * 1.52], 0.58, P.clockGold);
  }
  h.box(0, 54.0, 0, 6.8, 4.2, 6.8, P.slateShadow);
  h.box(0, 57.4, 0, 3.6, 3.2, 3.6, P.brassTrim);
  h.cylinder(0, 60.4, 0, 0.55, 3.2, P.clockGold);
  batches.glow.push({
    x: tx,
    y: 62.0,
    z: tz,
    yaw: 0,
    sx: 0.72,
    sy: 0.72,
    sz: 0.72,
    color: glow(P.amberGlow, RENDER.neonBrightness * 1.5),
  });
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

/** Custom Mesh #2: Multi-line dark drift rubber across S3 Central Station hairpin and S5 Plaza chicane. */
export function addYotsubaDriftRubberMesh(batches: CityBatches, route: NetworkRoute): void {
  const pos: number[] = [];
  const norm: number[] = [];
  const idx: number[] = [];

  // S3 Central Station Hairpin (R = 26 m left hairpin)
  const s3 = route.edgeById('s3StationHairpin');
  if (s3) {
    for (const [lat0, swing] of [[3.8, -5.8], [0.6, -4.4], [-2.2, -3.5]] as const) {
      appendRubberTrack(pos, norm, idx, s3, 24, Math.min(s3.length - 10, 102), lat0, swing);
    }
  }

  // S5 Plaza Double-Apex Chicane (R = 32 R -> R = 28 L -> R = 34 R)
  const s5 = route.edgeById('s5PlazaChicane');
  if (s5) {
    for (const [lat0, swing] of [[-3.4, 4.8], [-0.4, 3.8]] as const) {
      appendRubberTrack(pos, norm, idx, s5, 16, 84, lat0, swing);
    }
    for (const [lat0, swing] of [[3.6, -5.6], [0.5, -4.4], [-2.1, -3.4]] as const) {
      appendRubberTrack(pos, norm, idx, s5, 122, 218, lat0, swing);
    }
    for (const [lat0, swing] of [[-3.2, 4.6], [0.0, 3.5]] as const) {
      appendRubberTrack(pos, norm, idx, s5, 244, Math.min(s5.length - 6, 300), lat0, swing);
    }
  }

  if (idx.length === 0) return;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x12141a,
    transparent: true,
    opacity: 0.30,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'yotsuba-drift-rubber';
  mesh.userData.disposeMaterial = true;
  batches.customMeshes.push(mesh);
}

// The metro exclusion zone also cleared the inland side of the skybridge.
// Step back from the bridge towards the lower retail district, leaving the tower axis open.
function addSkybridgeOffices(h: Harbour, route: NetworkRoute, low: boolean): void {
  const road = route.edgeById('s4OverpassJump');
  if (!road) return;
  for (const [u, floors, setback] of [[76, 3, 31], [107, 5, 34], [143, 4, 27], [179, 3, 30], [212, 2, 27]]) {
    const f = edgeFrame(road, u, 0.56, 0.56);
    const x = f.x + f.rx * setback, z = f.z + f.rz * setback;
    if (!isClearOfYotsubaRoads(route, x, 5, z, 15, 12)) continue;
    h.at(x, z, headingOf(f.tx, f.tz));
    const height = floors * 3.5;
    h.box(0, height / 2 - 0.16, 0, 14, height + 0.32, 22, P.slateDeep);
    for (let i = 0; i < floors; i++) {
      const y = 1.8 + i * 3.5;
      h.box(0, y, 0, 14.2, 2.51, 22.2, i % 3 ? P.skyDeckGlass : P.concourseGlass);
      h.box(0, y + 1.45, 0, 15, 0.4, 23, floors % 2 ? P.limestoneLight : P.terracotta);
    }
    for (let k = -10; k <= 10; k += low ? 5 : 2.5) h.box(7.19, height / 2, k, 0.38, height, 0.21, P.steelDark);
    for (let k = -6; k <= 6; k += 3) h.box(k, height / 2, -11.18, 0.27, height, 0.34, P.steelDark);
    h.box(-2, height + 1.32, -4, 6, 2.8, 7, P.limestoneMid);
    h.box(-2, height + 2.79, -4, 6.46, 0.18, 7.48, P.steelDark);
    for (const k of [2, 6]) {
      h.box(2, height + 0.74, k, 3, 1.65, 3, P.steelLight);
      h.cylinder(2, height + 1.61, k, 2.45, 0.14, P.steelDark);
    }
  }
}

/** Emits all Y2 (3D-stacked split), Y3 (Central Station) & Y4 (Skybridge + Clock Tower) assets. */
export function emitYotsubaTransitAndLandmarks(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
): void {
  addSplitPortalAndProw(h, batches, route);
  addSunkenMetroTrench(h, batches, route, low);
  addArcadeUpperSkyDeck(h, batches, route, low);
  addCentralStationHairpin(h, batches, route, low);
  addSkybridgeOffices(h, route, low);
  addOverpassSkybridgeAndClockTower(h, batches, route, low);
  emitYotsubaUrbanBackdrop(h, batches, route, low);
}
