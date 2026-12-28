// Hero architectural scenes & ground continuity surfaces for Course 5 ("Yotsuba Metro Circuit",
// `c5-yotsuba-metro`) per docs/CIRCUIT_ART_DIRECTION.md:
// 1. Central Station (`s0Concourse` analogue hanging brass clocks, platform edge strips, sunlit bands)
// 2. Race the Train (`trenchLower` cutout-lip service yards, signal boxes, ballast shoulders;
//    `arcadeUpper` cantilevered glazed pedestrian arcade rib portals)
// 3. Railway Cathedral (`s3StationHairpin` 3-tier stacked steel rail truss spans, signal gantries &
//    glazed footbridge + ballasted sidings beneath `s4OverpassJump` + S5/S6 limestone civic terraces)
// Pure Node-safe geometry batched into shared `Harbour`, `CityBatches` + 1 ground continuity mesh.
import * as THREE from 'three';
import type { NetworkRoute } from '../../track/NetworkRoute';
import { glow } from '../../track/trackMesh';
import { cityAccent } from '../buildingMaterials';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import {
  collectRouteExclusions,
  GroundMeshBuilder,
  pointInPolygon2D,
} from '../groundContinuityPlan';
import type { Harbour } from '../harbourArt';
import { RENDER } from '../renderConfig';
import {
  headingOf,
  isClearOfYotsubaRoads,
  YOTSUBA_PALETTE as P,
} from './yotsubaCommon';

/** Exported elevated Railway Cathedral truss span centerline for `yotsubaMotion.ts` express train! */
export interface YotsubaCathedralBridgeSpec {
  readonly cx: number;
  readonly cz: number;
  readonly y: number;
  readonly dx: number;
  readonly dz: number;
  readonly halfLen: number;
}

/** Computes the exact mid-tier traversing steel rail bridge span across `s3StationHairpin` (y = 12.8 m). */
export function computeCathedralBridgeSpec(route: NetworkRoute): YotsubaCathedralBridgeSpec | null {
  const s3 = route.edgeById('s3StationHairpin');
  if (!s3) return null;
  const f = edgeFrame(s3, s3.length * 0.44, 0.56, 0.56);
  // Span perpendicular to the hairpin tangent (along f.rx, f.rz) from inner yard to station side
  return {
    cx: f.x,
    cz: f.z,
    y: 12.8,
    dx: f.rx,
    dz: f.rz,
    halfLen: 56,
  };
}

/** Hero Scene 1: Analogue station clocks, tactile platform safety edges & sunlit bands on S0 Concourse. */
function addCentralStationDetails(h: Harbour, batches: CityBatches, low: boolean): void {
  // Tactile yellow platform edge strips + warm alternating sunlit stone bands along S0 platforms
  h.at(0, -96, 0);
  for (const side of [-1, 1]) {
    const edgeX = side * 13.7;
    h.box(edgeX, 0.80, 0, 0.34, 0.04, 150, P.clockGold);
    if (!low) {
      // Alternating sunlit golden stone strips cast through the glass concourse roof bays
      for (let z = -66; z <= 66; z += 18) {
        h.box(side * 15.8, 0.80, z, 3.8, 0.03, 7.5, P.limestoneLight);
      }
    }
  }

  // Hanging double-sided brass-rimmed analogue station clocks & platform number signs beneath S0 arches
  for (const [cz, platIdx] of [[-148, 1], [-108, 2], [-44, 3]] as const) {
    h.at(0, cz, 0);
    // Brass suspension hangers from arch crown (y = 14.2 -> 10.9 m, well above 6.0 m road clearance!)
    for (const sx of [-1.2, 1.2]) {
      h.box(sx, 12.6, 0, 0.14, 3.2, 0.14, P.steelDark);
    }
    h.box(0, 10.95, 0, 2.8, 2.4, 0.52, P.steelDark);
    h.box(0, 10.95, 0, 3.05, 2.65, 0.32, P.brassTrim);
    h.panel(0, 10.95, 0.29, 2.15, 2.15, 'CLOCK_DIAL', 0xffffff, 0);
    h.panel(0, 10.95, -0.29, 2.15, 2.15, 'CLOCK_DIAL', 0xffffff, Math.PI);

    // Side platform number boards hanging at x = +-11.6 m, y = 7.6 m (strictly outside ±8.4 m barriers!)
    for (const side of [-1, 1]) {
      h.box(side * 12.1, 8.15, 0, 0.12, 1.4, 0.12, P.steelDark);
      h.box(side * 12.1, 7.35, 0, 2.4, 1.05, 0.24, P.slateDeep);
      h.box(side * 12.1, 7.88, 0, 2.48, 0.14, 0.28, platIdx % 2 === 0 ? P.tealAccent : P.clockGold);
    }
    batches.glow.push({
      x: 0,
      y: 9.68,
      z: cz,
      yaw: 0,
      sx: 2.6,
      sy: 0.14,
      sz: 0.34,
      color: glow(P.amberGlow, Math.max(0.8, RENDER.neonBrightness * 1.15)),
    });
  }
}

/** Hero Scene 2: Trench cutout-lip rail service yards & `arcadeUpper` glazed pedestrian roof frames. */
function addTrenchYardsAndSkyArcade(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
): void {
  // 1. Dress the ground apron immediately bordering the `trenchLower` cutting lips (closes the bare
  //    right-side concrete slab visible approaching the trench!) with fenced railway signal relay huts,
  //    transformer bays, stacked sleeper depots & trackside cable ducts.
  const trench = route.edgeById('trenchLower');
  if (trench) {
    const yardUs = low ? [36, 110, 184] : [30, 74, 118, 162, 198];
    for (let i = 0; i < yardUs.length; i++) {
      const f = edgeFrame(trench, yardUs[i], 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      // Place railway utility huts outside the East retaining coping (lat = +22.5 m) at ground level y = 0
      const lat = 22.8;
      const ux = f.x + f.rx * lat;
      const uz = f.z + f.rz * lat;
      if (!isClearOfYotsubaRoads(route, ux, 1.5, uz, 4.5, 6.2)) continue;
      h.at(ux, uz, yaw);
      // Concrete utility apron slab + brick/steel railway signal relay cabinet
      h.box(0, 0.08, 0, 6.4, 0.32, 11.2, P.trenchConcrete);
      if (i % 2 === 0) {
        h.box(0, 1.65, 0, 3.8, 3.1, 6.2, P.terracotta);
        h.box(0, 3.35, 0, 4.3, 0.38, 6.7, P.slateDeep);
        h.box(-1.95, 2.2, 0, 0.14, 0.85, 3.4, P.warmWindow);
        h.box(0, 0.8, -4.4, 2.8, 1.4, 1.8, P.steelDark); // electrical switchgear box
      } else {
        // Stacked timber sleeper rack + yellow track-maintenance rail-cart bay
        h.box(0, 0.72, -1.6, 3.2, 1.1, 4.2, P.sleeperWood);
        h.box(0, 0.88, 2.4, 2.2, 1.35, 3.4, P.clockGold);
        h.box(0, 1.62, 2.4, 2.0, 0.45, 2.6, P.steelDark);
      }
      // Low perimeter security rail along the trench rim
      h.box(-3.0, 0.82, 0, 0.14, 1.15, 11.0, P.steelBrushed);
    }
  }

  // 2. Glazed pedestrian arcade overhead portal arches along `arcadeUpper` (`u = 66..164 m`)
  //    giving the upper split branch an airy overhead railway-arcade canopy (`headroom = 7.4 m >= 6.0 m`!).
  const arcade = route.edgeById('arcadeUpper');
  if (arcade) {
    const step = low ? 26 : 16;
    for (let u = 66; u <= 162; u += step) {
      const f = edgeFrame(arcade, u, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      const lOff = f.leftOuter + 0.85;
      const rOff = f.rightOuter + 0.85;
      const span = lOff + rOff + 1.2;
      const midX = (lOff - rOff) * 0.5;
      const clearH = 7.4;
      h.at(f.x, f.z, yaw);

      // Tapered brushed-steel ribs curving into an open skylight spine overhead
      h.box(lOff, f.y + clearH * 0.5, 0, 0.48, clearH + 0.6, 0.58, P.steelBrushed);
      h.box(-rOff, f.y + clearH * 0.5, 0, 0.48, clearH + 0.6, 0.58, P.steelBrushed);
      h.beam([lOff, f.y + clearH - 0.6, 0], [midX + 2.2, f.y + clearH + 1.4, 0], 0.42, P.steelLight);
      h.beam([-rOff, f.y + clearH - 0.6, 0], [midX - 2.2, f.y + clearH + 1.4, 0], 0.42, P.steelLight);
      h.box(midX, f.y + clearH + 1.45, 0, 4.8, 0.36, 0.58, P.brassTrim);
      // Translucent glazed arcade side-skylight strips leaving center sky gap for golden light
      if (!low) {
        h.box(midX + span * 0.28, f.y + clearH + 0.65, 0, span * 0.32, 0.14, step * 0.86, P.concourseGlass);
        h.box(midX - span * 0.28, f.y + clearH + 0.65, 0, span * 0.32, 0.14, step * 0.86, P.concourseGlass);
      }
      batches.glow.push({
        x: f.x,
        y: f.y + clearH + 1.12,
        z: f.z,
        yaw,
        sx: 3.4,
        sy: 0.14,
        sz: 0.22,
        color: cityAccent(P.amberGlow, RENDER.neonBrightness * 1.1, f.x, f.z),
      });
    }
  }
}

/**
 * Hero Scene 3: "Railway Cathedral" — 3 stacked traversing steel railway truss bridges, signal
 * gantries & a glazed commuter footbridge spanning high across `s3StationHairpin` (`y = 8.4 / 12.8 / 17.6 m`),
 * anchored into brick-and-limestone abutment piers on both sides of the corner!
 */
function addRailwayCathedralSpans(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
): void {
  const s3 = route.edgeById('s3StationHairpin');
  if (!s3) return;

  // Three traversing overhead spans stacked at distinct heights and angles across the hairpin:
  //   Span 0 (u = 28%): Steel signal gantry & glazed commuter footbridge (`y = 8.4 m`)
  //   Span 1 (u = 44%): Main heavy riveted steel railway truss bridge (`y = 12.8 m`, carries live express train!)
  //   Span 2 (u = 66%): High upper-tier through-truss viaduct span (`y = 17.6 m`, frames exit toward Clock Tower!)
  const spans: readonly { uFrac: number; deckY: number; trussH: number; deckW: number; kind: 'footbridge' | 'rail' }[] = [
    { uFrac: 0.26, deckY: 8.4, trussH: 3.2, deckW: 4.2, kind: 'footbridge' },
    { uFrac: 0.44, deckY: 12.8, trussH: 4.4, deckW: 6.4, kind: 'rail' },
    { uFrac: 0.68, deckY: 17.6, trussH: 4.0, deckW: 5.4, kind: 'rail' },
  ];

  for (let si = 0; si < spans.length; si++) {
    const sp = spans[si];
    const f = edgeFrame(s3, s3.length * sp.uFrac, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    // Find safe pier offsets strictly clear of all road ribbons on both sides of the hairpin
    const leftPier = f.leftOuter + 6.5;
    const rightPier = f.rightOuter + 6.5;
    const lpX = f.x - f.rx * leftPier;
    const lpZ = f.z - f.rz * leftPier;
    const rpX = f.x + f.rx * rightPier;
    const rpZ = f.z + f.rz * rightPier;

    const spanLen = leftPier + rightPier + 18.0;
    const midX = (leftPier - rightPier) * 0.5;
    h.at(f.x, f.z, yaw);

    // Brick-and-limestone bridge abutment piers grounded solidly to y = -0.5 m (only if clear of roads!)
    if (isClearOfYotsubaRoads(route, lpX, 2.0, lpZ, 2.2, 6.0)) {
      h.box(leftPier, sp.deckY * 0.5 - 0.3, 0, 3.2, sp.deckY + 0.6, sp.deckW + 1.4, P.terracotta);
      h.box(leftPier, sp.deckY - 0.4, 0, 3.8, 0.85, sp.deckW + 2.0, P.limestoneLight);
    }
    if (isClearOfYotsubaRoads(route, rpX, 2.0, rpZ, 2.2, 6.0)) {
      h.box(-rightPier, sp.deckY * 0.5 - 0.3, 0, 3.2, sp.deckY + 0.6, sp.deckW + 1.4, P.terracotta);
      h.box(-rightPier, sp.deckY - 0.4, 0, 3.8, 0.85, sp.deckW + 2.0, P.limestoneLight);
    }

    // Main horizontal bridge deck girder (bottom >= sp.deckY - 0.55 >= 7.85 m, well clear of 6.0 m road!)
    h.box(midX, sp.deckY, 0, spanLen, 0.95, sp.deckW, P.steelDark);
    if (sp.kind === 'footbridge') {
      // Glazed pedestrian concourse footbridge with brass cornice & vertical mullions
      h.box(midX, sp.deckY + sp.trussH * 0.5, 0, spanLen, sp.trussH - 0.4, sp.deckW - 0.4, P.concourseGlass);
      h.box(midX, sp.deckY + sp.trussH, 0, spanLen + 0.8, 0.48, sp.deckW + 0.5, P.slateDeep);
      h.box(midX, sp.deckY + sp.trussH + 0.32, 0, spanLen + 1.0, 0.22, sp.deckW + 0.6, P.clockGold);
      const stepX = low ? 6 : 3.5;
      for (let x = midX - spanLen * 0.46; x <= midX + spanLen * 0.46; x += stepX) {
        h.box(x, sp.deckY + sp.trussH * 0.5, 0, 0.22, sp.trussH, sp.deckW + 0.1, P.steelDark);
      }
    } else {
      // Heavy riveted steel Warren railway truss bridge with top chord, rails & diagonal bracing
      const halfW = sp.deckW * 0.48;
      for (const sz of [-halfW, halfW]) {
        h.box(midX, sp.deckY + sp.trussH, sz, spanLen, 0.52, 0.48, P.steelBrushed);
        h.box(midX, sp.deckY + 0.55, sz, spanLen, 0.46, 0.48, P.steelBrushed);
        const bays = low ? 6 : 10;
        const bayW = spanLen / bays;
        for (let b = 0; b < bays; b++) {
          const x0 = midX - spanLen * 0.5 + b * bayW;
          const x1 = x0 + bayW;
          h.box(x0, sp.deckY + sp.trussH * 0.5, sz, 0.34, sp.trussH, 0.34, P.steelDark);
          if (b % 2 === 0) {
            h.beam([x0, sp.deckY + 0.5, sz], [x1, sp.deckY + sp.trussH, sz], 0.26, P.steelBrushed);
          } else {
            h.beam([x0, sp.deckY + sp.trussH, sz], [x1, sp.deckY + 0.5, sz], 0.26, P.steelBrushed);
          }
        }
      }
      // Overhead cross-portal braces linking both truss chords
      if (!low) {
        for (let k = -2; k <= 2; k++) {
          h.box(midX + k * (spanLen * 0.18), sp.deckY + sp.trussH, 0, 0.36, 0.38, sp.deckW, P.steelDark);
        }
      }
      // Steel railway tracks resting atop the bridge deck
      for (const rz of [-1.45, -0.35, 0.35, 1.45]) {
        h.box(midX, sp.deckY + 0.55, rz, spanLen, 0.14, 0.14, P.railSteel);
      }
    }

    // Warm railway signal/underside architectural lighting along each stacked span
    batches.glow.push({
      x: f.x,
      y: sp.deckY - 0.52,
      z: f.z,
      yaw,
      sx: spanLen * 0.34,
      sy: 0.16,
      sz: 0.28,
      color: glow(si === 1 ? P.amberGlow : P.tealAccent, Math.max(0.85, RENDER.neonBrightness * 1.15)),
    });
  }
}

/**
 * Ground continuity mesh (`yotsuba-grounds`) built with `GroundMeshBuilder`:
 * warm limestone civic plaza paving, curbed railway ballast sidings around S3/S4, brick back-alley
 * aprons along S1/S6, and curbed road shoulders — strictly excluding the `trenchLower` ground cutout!
 */
export function emitYotsubaGroundContinuity(
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
): void {
  const exclusions = collectRouteExclusions(route);
  const gb = new GroundMeshBuilder(exclusions);

  const isGroundClear = (x: number, _y: number, z: number) => {
    for (let i = 0; i < exclusions.length; i++) {
      if (pointInPolygon2D(exclusions[i], x, z)) return false;
    }
    return isClearOfYotsubaRoads(route, x, 0.4, z, 0.8, 3.0);
  };

  // 1. Warm civic limestone & dark service-lane verges framing ground-level stretches
  const vergeSpecs: readonly { id: string; side: -1 | 1; width: number; innerCol: number; outerCol: number }[] = [
    { id: 's0Concourse', side: -1, width: 10, innerCol: 0xb7a78e, outerCol: 0x7b7267 },
    { id: 's0Concourse', side: 1, width: 10, innerCol: 0xb7a78e, outerCol: 0x7b7267 },
    { id: 's1ArcadeEsses', side: -1, width: 11, innerCol: 0xaa9c86, outerCol: 0x6f685f },
    { id: 's1ArcadeEsses', side: 1, width: 11, innerCol: 0xaa9c86, outerCol: 0x6f685f },
    { id: 's3StationHairpin', side: -1, width: 14, innerCol: 0x5c5751, outerCol: 0x4b4642 }, // rail ballast interior
    { id: 's3StationHairpin', side: 1, width: 14, innerCol: 0xb5a58d, outerCol: 0x82786c },
    { id: 's5PlazaChicane', side: -1, width: 14, innerCol: 0xc4b59c, outerCol: 0x9b8e7a },
    { id: 's5PlazaChicane', side: 1, width: 14, innerCol: 0xc4b59c, outerCol: 0x9b8e7a },
    { id: 's6TwilightReturn', side: -1, width: 12, innerCol: 0xb1a28c, outerCol: 0x726a60 },
    { id: 's6TwilightReturn', side: 1, width: 12, innerCol: 0xb1a28c, outerCol: 0x726a60 },
  ];
  for (const vs of vergeSpecs) {
    const e = route.edgeById(vs.id);
    if (!e) continue;
    gb.addVergeRibbon(e, {
      fromU: 6,
      toU: e.length - 6,
      side: vs.side,
      innerPad: 0.35,
      width: vs.width,
      step: low ? 14 : 9,
      yOffset: -0.05,
      outerDrop: 0.12,
      innerColor: vs.innerCol,
      outerColor: vs.outerCol,
      minRoadY: -0.4,
      maxRoadY: 0.6,
      isPointClear: isGroundClear,
    });
  }

  // 2. Deliberate curbed civic plaza stone courts (S5) & crushed-ballast railway yard pads (S3/S4 under-spans)
  //    Every polygon is guarded by `GroundMeshBuilder`'s full triangle-vs-cutout exclusion!
  const plazaPads: readonly { poly: readonly (readonly [number, number])[]; color: number; curb: number }[] = [
    // S5 Civic Square warm limestone plaza court surrounding the Clock Tower & reflecting fountains
    { poly: [[70, 68], [182, 68], [182, 174], [70, 174]], color: 0xbfb097, curb: 0x9c8f7a },
    // S3 Central Station interior rail-yard ballast apron (visible under Railway Cathedral spans!)
    { poly: [[248, -365], [326, -365], [326, -245], [248, -245]], color: 0x4d4843, curb: 0x7a756e },
    // S4 Overpass under-viaduct transit service court (visible looking down from S4 overpass!)
    { poly: [[195, -240], [278, -240], [278, -95], [195, -95]], color: 0x5c5751, curb: 0x878077 },
    // S2 East trench-lip rail maintenance yard apron (closes the bare concrete expanse right of trench entry!)
    { poly: [[396, -335], [456, -335], [456, -125], [396, -125]], color: 0x57524c, curb: 0x8a8278 },
  ];
  for (const pad of plazaPads) {
    gb.addSurfacePolygon(pad.poly, -0.06, pad.color, {
      curbWidth: 0.55,
      curbHeight: 0.12,
      curbColorHex: pad.curb,
      skirtY: -0.22,
      jitter: 0.04,
      isPointClear: isGroundClear,
    });
  }

  const geo = gb.finish();
  if (geo.attributes.position.count === 0) {
    geo.dispose();
    return;
  }
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.03,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'yotsuba-grounds';
  mesh.userData.disposeMaterial = true;
  mesh.userData.noShadowCast = true;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  batches.customMeshes.push(mesh);
}

/** Emits all C5 Yotsuba Hero Scenes into `Harbour` + `CityBatches`. */
export function emitYotsubaScenes(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
): void {
  addCentralStationDetails(h, batches, low);
  addTrenchYardsAndSkyArcade(h, batches, route, low);
  addRailwayCathedralSpans(h, batches, route, low);
}
