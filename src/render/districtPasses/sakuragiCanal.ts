// S4, S5 & S6 District Pass + Canal Water + Drift Rubber for Course 7 ("Sakuragi Old Town & Canal"):
// - S4a: J6_CANAL_SPLIT overhead painted-truss portal (`CANAL_LEFT` / `CANAL_RIGHT`) + divider prow
// - S4b: Granite-walled sunken lock cutting along `canalUnderpass` (0 -> -4.5 -> 0 m) framing the 90 m tunnel
// - S4c: Painted sage-teal steel Warren-truss bridge along `canalOverpass` (0 -> +9.0 -> 0 m)
// - S5:  Twin Bascule Drawbridge Towers, overhead `DRAWBRIDGE` fascia, viaduct piers & Main Canal Basin seawalls
// - S6:  Red-Brick Tram Depot & Central Clock Archway hero landmark (no broadcastSpire!) + S6 sunken quay walls
// - Custom Mesh #2 (`sakuragi-canal-water`) + Custom Mesh #3 (`sakuragi-drift-rubber`)
// Pure Node-safe geometry batched into the shared Harbour mesh + CityBatches.
import * as THREE from 'three';
import type { CompiledEdge, NetworkRoute } from '../../track/NetworkRoute';
import { glow } from '../../track/trackMesh';
import { cityAccent } from '../buildingMaterials';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import { RENDER } from '../renderConfig';
import { createWaterMaterial } from '../waterShader';
import {
  headingOf,
  isClearOfSakuragiRoads,
  SAKURAGI_DEPOT_POS,
  SAKURAGI_DRAWBRIDGE_TOWER_US,
  SAKURAGI_MAIN_CANAL_X,
  SAKURAGI_MAIN_CANAL_Z_RANGE,
  SAKURAGI_PALETTE as P,
} from './sakuragiCommon';

/** S4a: `J6_CANAL_SPLIT` overhead painted-truss split portal & split divider prow. */
function addCanalSplitPortal(h: Harbour, batches: CityBatches, route: NetworkRoute): void {
  const s3 = route.edgeById('s3WarehouseLink');
  if (s3) {
    const f = edgeFrame(s3, s3.length - 18, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const leftX = f.leftOuter + 1.1;
    const rightX = f.rightOuter + 1.1;
    const midX = (leftX - rightX) * 0.5;
    const span = leftX + rightX + 1.8;
    const clearY = 7.45;

    h.at(f.x, f.z, yaw);
    for (const px of [leftX, -rightX]) {
      h.box(px, 0.65, 0, 1.35, 1.3, 1.5, P.graniteMid);
      h.box(px, clearY * 0.5 + 0.6, 0, 0.78, clearY + 0.8, 0.88, P.trussTeal);
    }
    h.box(midX, clearY + 1.0, 0, span, 1.1, 0.95, P.ironDark);
    h.box(midX, clearY + 1.68, 0, span + 0.4, 0.28, 1.1, P.trussTealLight);

    const signW = Math.min(6.8, (span - 4.0) * 0.46);
    // In Harbour local coords: +X is road LEFT (Underpass main), -X is road RIGHT (Overpass branch)
    h.panel(midX + span * 0.23, clearY + 1.0, -0.54, signW, 2.05, 'CANAL_LEFT', 0xffffff, Math.PI);
    h.panel(midX - span * 0.23, clearY + 1.0, -0.54, signW, 2.05, 'CANAL_RIGHT', 0xffffff, Math.PI);

    batches.glow.push(
      {
        x: f.x - f.rx * (span * 0.23 - midX), y: clearY - 0.12, z: f.z - f.rz * (span * 0.23 - midX),
        yaw, sx: signW * 0.88, sy: 0.16, sz: 0.22, color: glow(P.tealSign, RENDER.neonBrightness * 1.25),
      },
      {
        x: f.x + f.rx * (span * 0.23 + midX), y: clearY - 0.12, z: f.z + f.rz * (span * 0.23 + midX),
        yaw, sx: signW * 0.88, sy: 0.16, sz: 0.22, color: glow(P.amberLamp, RENDER.neonBrightness * 1.25),
      },
    );
  }

  // Split divider prow cleanly tucked between `j6SplitMain` and `j6SplitBranch`
  const jm = route.edgeById('j6SplitMain');
  const jb = route.edgeById('j6SplitBranch');
  if (jm && jb) {
    const fm = edgeFrame(jm, 52, 0.56, 0.56);
    const fb = edgeFrame(jb, 52, 0.56, 0.56);
    const px = (fm.x + fb.x) * 0.5;
    const pz = (fm.z + fb.z) * 0.5;
    const yaw = headingOf((fm.tx + fb.tx) * 0.5, (fm.tz + fb.tz) * 0.5);
    if (isClearOfSakuragiRoads(route, px, 1.0, pz, 2.0, 5.0)) {
      h.at(px, pz, yaw);
      h.box(0, 1.25, 0, 2.2, 2.6, 5.2, P.graniteMid);
      h.box(0, 2.75, 0, 2.6, 0.36, 5.6, P.trussTeal);
    }
  }
}

/** S4b: Granite-lined sunken cutting retaining walls along `canalUnderpass` approach & exit ramps. */
function addSunkenCanalCuttings(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const step = low ? 12 : 8;

  // 1. S4 `canalUnderpass` sunken cutting ramps (`u = 22..100` & `u = 198..276`, framing the 90 m covered tunnel)
  const under = route.edgeById('canalUnderpass');
  if (under) {
    const spans: readonly [number, number][] = [[22, 100], [198, 276]];
    for (const [u0, u1] of spans) {
      for (let u = u0; u < u1 - 0.5; u += step) {
        const segLen = Math.min(step + 0.4, u1 - u + 0.3);
        const uMid = Math.min(u1, u + segLen * 0.5);
        const f = edgeFrame(under, uMid, 0.56, 0.56);
        if (f.y > -0.25) continue;
        const yaw = headingOf(f.tx, f.tz);
        const wallTopY = 0.52;
        const wallBotY = f.y - 0.7;
        const wallH = wallTopY - wallBotY;
        const wallCy = (wallTopY + wallBotY) * 0.5;
        h.at(f.x, f.z, yaw);
        for (const side of [-1, 1] as const) {
          const lx = -side * ((side < 0 ? f.leftOuter : f.rightOuter) + 1.55);
          // Cool damp lower canal masonry contrasting with the bright sunny streets above
          h.box(lx, wallCy, 0, 1.8, wallH, segLen, f.y < -1.5 ? P.dampMasonry : P.graniteMid);
          h.box(lx, wallTopY - 0.14, 0, 2.05, 0.36, segLen + 0.08, P.graniteLight);
          h.box(lx - -side * 0.75, wallTopY + 0.52, 0, 0.14, 0.72, segLen, P.ironDark);
          if (!low && f.y < -1.8) {
            // Damp masonry stone buttress ribs & mossy water-seepage channels
            h.box(lx + side * 0.85, wallCy, -segLen * 0.42, 0.34, wallH * 0.92, 0.55, P.graniteDark);
          }
        }
        if (f.y < -1.6) {
          // Reflected jade-water ripple light bands along both sunken underpass walls
          for (const side of [-1, 1] as const) {
            const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + 0.52);
            batches.glow.push({
              x: f.x + f.rx * lat, y: f.y + 2.15 + (Math.floor(u / step) % 2) * 0.45, z: f.z + f.rz * lat,
              yaw, sx: 0.12, sy: 0.22, sz: segLen * 0.68,
              color: cityAccent(P.canalShallow, RENDER.neonBrightness * 0.95, f.x, f.z),
            });
          }
        }
      }
    }
  }

  // 2. S6 `s6CanalReturn` sunken canal quay cutting beneath S5 Drawbridge (`y = 0 -> -4.0 -> 0 m`)
  const s6 = route.edgeById('s6CanalReturn');
  if (s6) {
    for (let u = 114; u < s6.length - 16; u += step) {
      const segLen = Math.min(step + 0.4, s6.length - 16 - u + 0.3);
      const uMid = Math.min(s6.length - 16, u + segLen * 0.5);
      const f = edgeFrame(s6, uMid, 0.56, 0.56);
      if (f.y > -0.25) continue;
      const yaw = headingOf(f.tx, f.tz);
      const wallTopY = 0.48;
      const wallBotY = f.y - 0.7;
      const wallH = wallTopY - wallBotY;
      const wallCy = (wallTopY + wallBotY) * 0.5;
      h.at(f.x, f.z, yaw);
      for (const side of [-1, 1] as const) {
        const lx = -side * ((side < 0 ? f.leftOuter : f.rightOuter) + 1.55);
        h.box(lx, wallCy, 0, 1.85, wallH, segLen, P.graniteMid);
        h.box(lx, wallTopY - 0.14, 0, 2.1, 0.36, segLen + 0.08, P.graniteLight);
        h.box(lx - -side * 0.78, wallTopY + 0.52, 0, 0.14, 0.72, segLen, P.ironDark);
      }
    }
  }
}

/** S4c: Painted sage-teal steel Warren-truss bridge along `canalOverpass` (`0 -> +9.0 -> 0 m`). */
function addCanalTrussOverpass(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const over = route.edgeById('canalOverpass');
  if (!over) return;

  const segStep = low ? 12 : 8;
  const trussH = 6.2;
  for (let u = 16; u < over.length - 16; u += segStep) {
    const segLen = Math.min(segStep + 0.35, over.length - 16 - u + 0.3);
    const uMid = u + segLen * 0.5;
    const f0 = edgeFrame(over, u, 0.56, 0.56);
    const f = edgeFrame(over, uMid, 0.56, 0.56);
    const f1 = edgeFrame(over, Math.min(over.length, u + segLen), 0.56, 0.56);
    const maxLeft = Math.max(f0.leftOuter, f.leftOuter, f1.leftOuter);
    const maxRight = Math.max(f0.rightOuter, f.rightOuter, f1.rightOuter);
    const yaw = headingOf(f.tx, f.tz);
    const highSpan = f.y >= 4.2;

    h.at(f.x, f.z, yaw);
    for (const side of [-1, 1] as const) {
      const outer = side < 0 ? maxLeft : maxRight;
      const lx = -side * (outer + 0.85);
      // Lower steel girder chord flanking the bridge deck (extra 0.85 m clears curve chord sag)
      h.box(lx, f.y - 0.2, 0, 0.48, 0.96, segLen, P.trussTeal);
      if (highSpan) {
        // Painted Warren truss upper chord, vertical posts & diagonal bracing
        h.box(lx, f.y + trussH, 0, 0.42, 0.42, segLen + 0.1, P.trussTealLight);
        h.box(lx, f.y + trussH * 0.5, -segLen * 0.46, 0.38, trussH, 0.38, P.trussTeal);
        if (!low) {
          h.beam([lx, f.y + 0.3, -segLen * 0.46], [lx, f.y + trussH - 0.2, segLen * 0.46], 0.24, P.trussTealLight);
          h.beam([lx, f.y + trussH - 0.2, -segLen * 0.46], [lx, f.y + 0.3, segLen * 0.46], 0.22, P.trussTeal);
        }
      } else {
        // Painted truss side railing along approach/exit ramps
        h.box(lx, f.y + 1.05, 0, 0.22, 0.22, segLen, P.trussTealLight);
        h.box(lx, f.y + 0.55, -segLen * 0.42, 0.24, 1.0, 0.24, P.trussTeal);
      }
    }

    // Overhead lateral truss portal cross-bracing (`y = f.y + trussH + 0.35`, >= 6.5 m headroom above deck!)
    if (highSpan && Math.floor(u / segStep) % 2 === 0) {
      const span = maxLeft + maxRight + 2.1;
      const midX = (maxLeft - maxRight) * 0.5;
      h.box(midX, f.y + trussH + 0.32, 0, span, 0.42, 0.44, P.trussTealLight);
      batches.glow.push({
        x: f.x, y: f.y + trussH + 0.05, z: f.z, yaw, sx: span * 0.45, sy: 0.14, sz: 0.18,
        color: cityAccent(P.amberLamp, RENDER.neonBrightness * 1.0, f.x, f.z),
      });
    }

    // Granite & steel bridge piers ONLY strictly clear of `canalUnderpass` below (full column check!)
    if (f.y > 2.8 && Math.floor(u / segStep) % 3 === 0) {
      const under = route.edgeById('canalUnderpass');
      let clearUnder = true;
      if (under) {
        for (let i = 0; i < under.sampleCount; i++) {
          if (Math.hypot(under.px[i] - f.x, under.pz[i] - f.z) < 13.5) {
            clearUnder = false;
            break;
          }
        }
      }
      if (clearUnder && isClearOfSakuragiRoads(route, f.x, 0.0, f.z, 5.0, f.y - 1.5)) {
        h.box(0, (f.y - 1.0) * 0.5, 0, 4.0, f.y - 1.0, 1.8, P.graniteMid);
        h.box(0, f.y - 1.25, 0, (maxLeft + maxRight) * 0.72, 0.62, 1.6, P.trussTeal);
      }
    }
  }
}

/** S5 & S6: Twin Bascule Drawbridge Towers, Main Canal seawalls, and bespoke Red-Brick Tram Depot & Clock Archway. */
function addDrawbridgeAndTramDepot(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const s5 = route.edgeById('s5DrawbridgeJump');
  if (s5) {
    // 1. Twin Bascule Drawbridge Towers flanking S5 across the Main Canal Basin (`u = 142` & `u = 174`)
    for (let ti = 0; ti < SAKURAGI_DRAWBRIDGE_TOWER_US.length; ti++) {
      const tu = SAKURAGI_DRAWBRIDGE_TOWER_US[ti];
      const f = edgeFrame(s5, tu, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      const halfSpan = Math.max(f.leftOuter, f.rightOuter) + 2.6;
      const towerH = 16.5;

      h.at(f.x, f.z, yaw);
      for (const side of [-1, 1]) {
        const px = side * halfSpan;
        // Stepped rusticated granite pier plinth + moulded coping stone
        h.box(px, 2.7, 0, 3.8, 5.4, 4.2, P.graniteDark);
        h.box(px, 5.55, 0, 4.1, 0.45, 4.5, P.graniteLight);
        // Red-brick shaft with corner granite quoins & inset arched tall windows
        h.box(px, 8.9, 0, 2.9, 6.2, 3.3, P.redBrick);
        for (const qx of [-1.42, 1.42]) {
          for (const qz of [-1.62, 1.62]) {
            h.box(px + qx, 8.9, qz, 0.36, 6.1, 0.36, P.graniteLight);
          }
        }
        h.box(px, 8.8, 0, 3.04, 3.1, 1.4, P.ironDark);
        h.box(px, 8.8, 0, 3.08, 2.7, 1.08, P.warmWindow);
        h.box(px, 8.8, 0, 1.35, 3.1, 3.44, P.ironDark);
        h.box(px, 8.8, 0, 1.05, 2.7, 3.48, P.warmWindow);
        // Bracketed cantilevered observation balcony & cast-iron handrail
        h.box(px, 12.15, 0, 4.2, 0.32, 4.6, P.graniteLight);
        for (const bs of [-1, 1]) {
          h.box(px, 12.75, bs * 2.15, 4.1, 0.14, 0.14, P.ironDark);
          h.box(px + bs * 1.95, 12.75, 0, 0.14, 0.14, 4.4, P.ironDark);
          for (const bz of [-2.0, -0.7, 0.7, 2.0]) h.box(px + bs * 1.95, 12.5, bz, 0.10, 0.65, 0.10, P.ironDark);
        }
        // Glazed bridge-keeper control cabin with mullioned corner posts & cornice
        h.box(px, 13.55, 0, 3.05, 2.45, 3.45, P.creamPlaster);
        h.box(px, 13.55, 0, 3.18, 1.55, 2.75, P.glassSky);
        h.box(px, 13.55, 0, 2.45, 1.55, 3.58, P.glassSky);
        for (const mx of [-1.52, 0, 1.52]) {
          h.box(px + mx, 13.55, 0, 0.14, 1.75, 3.62, P.ironDark);
        }
        h.box(px, 14.88, 0, 3.75, 0.34, 4.15, P.trussTeal);
        // Sloped pyramidal verdigris copper hip roof & brass lightning finial
        h.cone(px, 16.05, 0, 4.2, 2.2, P.verdigris);
        h.cylinder(px, 17.6, 0, 0.16, 1.6, P.brassTrim);

        // Glowing amber marine navigation beacon atop each tower
        batches.glow.push({
          x: f.x - f.rx * px, y: 18.4, z: f.z - f.rz * px, yaw, sx: 0.45, sy: 0.45, sz: 0.45,
          color: glow(P.amberLamp, RENDER.neonBrightness * 1.35),
        });
      }

      // First tower pair (`u = 142`, well before the `u = 205` jump crest!) carries the high `DRAWBRIDGE` span
      if (ti === 0) {
        const clearY = f.y + 7.4; // >= 11.95 m above ground, >= 7.4 m above deck
        h.box(0, clearY + 1.1, 0, halfSpan * 2 + 2.2, 2.1, 1.1, P.trussTeal);
        h.box(0, clearY + 2.3, 0, halfSpan * 2 + 2.6, 0.34, 1.3, P.brassTrim);
        h.panel(0, clearY + 1.1, -0.62, 11.2, 1.85, 'DRAWBRIDGE', 0xffffff, Math.PI);
        batches.glow.push({
          x: f.x, y: clearY - 0.05, z: f.z, yaw, sx: 10.6, sy: 0.16, sz: 0.24,
          color: glow(P.coralSign, RENDER.neonBrightness * 1.2),
        });
      }
      void towerH;
    }

    // 2. Sculpted granite piers supporting S5 elevated approach/landing (skipping Main Canal & S6 crossing!)
    const pierStep = low ? 48 : 34;
    for (let u = 76; u <= 275; u += pierStep) {
      if (u >= 134 && u <= 236) continue;
      const f = edgeFrame(s5, u, 0.56, 0.56);
      if (f.y < 1.8) continue;
      if (!isClearOfSakuragiRoads(route, f.x, f.y * 0.5 - 0.6, f.z, 4.0, 3.0)) continue;
      h.at(f.x, f.z, headingOf(f.tx, f.tz));
      h.box(0, (f.y - 1.0) * 0.5, 0, 4.2, f.y - 1.0, 2.0, P.graniteMid);
      h.box(0, f.y - 1.2, 0, 9.2, 0.6, 1.8, P.trussTeal);
    }
  }

  // 3. Main Sakuragi Canal stone quay walls flanking `x = SAKURAGI_MAIN_CANAL_X ± 14.5 m` (y = 0..1.1 m, clear under S5!)
  const [cz0, cz1] = SAKURAGI_MAIN_CANAL_Z_RANGE;
  const canalLen = cz1 - cz0;
  const canalMidZ = (cz0 + cz1) * 0.5;
  h.at(SAKURAGI_MAIN_CANAL_X, canalMidZ, 0);
  for (const side of [-1, 1]) {
    const wx = side * 14.5;
    h.box(wx, 0.55, 0, 1.6, 1.1, canalLen, P.graniteMid);
    h.box(wx, 1.15, 0, 1.9, 0.22, canalLen + 0.4, P.graniteLight);
    if (!low) {
      for (let dz = -canalLen * 0.45; dz <= canalLen * 0.45; dz += 18) {
        // Keep away from S5 deck shadow band (`z ~ 65`)
        if (Math.abs(canalMidZ + dz - 65) < 16) continue;
        h.box(wx, 1.8, dz, 0.26, 1.1, 0.26, P.ironDark);
      }
    }
  }

  // 4. Bespoke Hero Landmark: Red-Brick Tram Depot & Clock Archway dead ahead of S5 jump landing (NO broadcastSpire!)
  const [dx, , dz] = SAKURAGI_DEPOT_POS;
  const s5End = s5 ? edgeFrame(s5, s5.length, 0, 0) : null;
  const faceX = s5End ? s5End.x - dx : 0.766;
  const faceZ = s5End ? s5End.z - dz : -0.643;
  const depotYaw = headingOf(faceX, faceZ); // local +Z stares straight back up S5 Drawbridge!
  h.at(dx, dz, depotYaw);

  // Granite plaza plinth (32 m wide x 16 m deep, strictly clear of S6 hairpin 19 m away)
  h.box(0, 0.5, 0, 32.0, 1.0, 16.0, P.graniteLight);

  // Twin flanking historic red-brick tram-shed wings (left & right of central archway)
  for (const side of [-1, 1]) {
    const wx = side * 10.2;
    h.box(wx, 6.2, 0, 10.8, 11.4, 13.0, P.redBrick);
    h.box(wx, 1.6, 0, 11.2, 2.2, 13.4, P.graniteMid);
    // Warm sunlit pitched terracotta roof & dark iron cornice
    h.box(wx, 12.2, 0, 11.6, 0.8, 13.8, P.slateRoof);
    h.box(wx, 13.4, 0, 8.2, 1.8, 12.6, P.terracotta);
    // Recessed arched tram bay doors facing S5 (`+Z`)
    h.box(wx, 3.8, 6.52, 5.4, 5.8, 0.3, P.ironDark);
    h.box(wx, 4.2, 6.62, 4.4, 4.4, 0.16, P.warmWindow);
    h.box(wx, 9.2, 6.56, 6.8, 2.2, 0.22, P.glassSky);
  }

  // Monumental Central Red-Brick Clock Archway & Belfry rising to y = 31.5 m
  h.box(0, 10.5, 0.4, 10.6, 20.0, 11.2, P.redBrickDark);
  h.box(0, 20.8, 0.4, 11.4, 0.9, 12.0, P.graniteLight);
  // Grand central recessed brick portal arch (`+Z` face)
  h.box(0, 4.8, 6.06, 6.4, 8.6, 0.42, P.ironDark);
  h.box(0, 5.2, 6.18, 5.2, 7.2, 0.2, P.warmWindow);
  h.panel(0, 12.2, 6.12, 9.8, 2.1, 'TRAM_DEPOT', 0xffffff, 0);

  // Cream-stone Clock Belfry (`y = 21..29 m`) with giant `CLOCK_DIAL` facing S5 Drawbridge jumpers!
  h.box(0, 25.0, 0.4, 8.6, 7.8, 8.6, P.creamPlaster);
  h.box(0, 29.1, 0.4, 9.4, 0.7, 9.4, P.verdigris);
  h.panel(0, 25.0, 4.78, 6.2, 6.2, 'CLOCK_DIAL', 0xffffff, 0);
  h.panel(0, 25.0, -3.98, 6.2, 6.2, 'CLOCK_DIAL', 0xffffff, Math.PI);
  // Verdigris copper cupola & brass finial (`y = 29.5..35.5 m`)
  h.box(0, 30.8, 0.4, 6.2, 2.8, 6.2, P.verdigris);
  h.box(0, 33.0, 0.4, 3.2, 2.0, 3.2, P.brassTrim);
  h.cylinder(0, 35.0, 0.4, 0.25, 2.4, P.brassTrim);

  batches.glow.push({
    x: dx + Math.sin(depotYaw) * 4.8, y: 28.8, z: dz + Math.cos(depotYaw) * 4.8,
    yaw: depotYaw, sx: 8.4, sy: 0.24, sz: 0.24,
    color: glow(P.amberLamp, RENDER.neonBrightness * 1.25),
  });
}

/** Custom Mesh #2: Sunlit turquoise Sakuragi Canal water basins (flush y = +0.08 m, framed by stone seawalls). */
export function addSakuragiCanalWaterMesh(batches: CityBatches): void {
  const pos: number[] = [];
  const norm: number[] = [];
  const idx: number[] = [];

  const addWaterRect = (cx: number, cz: number, w: number, len: number, y = 0.08) => {
    const hw = w * 0.5;
    const hl = len * 0.5;
    const base = pos.length / 3;
    pos.push(
      cx - hw, y, cz - hl,
      cx + hw, y, cz - hl,
      cx + hw, y, cz + hl,
      cx - hw, y, cz + hl,
    );
    norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  };

  // 1. Main Sakuragi Canal passing beneath the S5 Drawbridge (`x = 38`, `z = -22..148`, width 27.6 m)
  const [cz0, cz1] = SAKURAGI_MAIN_CANAL_Z_RANGE;
  addWaterRect(SAKURAGI_MAIN_CANAL_X, (cz0 + cz1) * 0.5, 27.6, cz1 - cz0, 0.08);

  // 2. North Canal Embankment basin gleaming alongside the West seawall of S2 `canalEmbankment`
  addWaterRect(126, -432, 26.0, 146.0, 0.08);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setIndex(idx);

  const { material: mat, syncUniforms } = createWaterMaterial('canal', {
    flow: [0, 0.75],
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sakuragi-canal-water';
  mesh.userData.disposeMaterial = true;
  mesh.userData.noShadowCast = true;
  mesh.receiveShadow = true;
  mesh.onBeforeRender = syncUniforms;
  batches.customMeshes.push(mesh);
}

function appendColoredTrack(
  pos: number[],
  norm: number[],
  col: number[],
  idx: number[],
  edge: CompiledEdge,
  u0: number,
  u1: number,
  latBase: number,
  latSwing: number,
  colorHex: number,
  width = 0.56,
  yOff = 0.032,
): void {
  const step = 2.0;
  const pts: { x: number; y: number; z: number; rx: number; rz: number }[] = [];
  for (let u = u0; u <= u1 + 1e-6; u += step) {
    const cu = Math.min(u1, u);
    const t = (cu - u0) / Math.max(1, u1 - u0);
    const lat = latBase + Math.sin(t * Math.PI) * latSwing;
    const f = edgeFrame(edge, cu, 0, 0);
    pts.push({ x: f.x + f.rx * lat, y: f.y + yOff, z: f.z + f.rz * lat, rx: f.rx, rz: f.rz });
  }
  if (pts.length < 2) return;
  const hw = width * 0.5;
  const c = new THREE.Color(colorHex);
  const base = pos.length / 3;
  for (const pt of pts) {
    pos.push(pt.x - pt.rx * hw, pt.y, pt.z - pt.rz * hw, pt.x + pt.rx * hw, pt.y, pt.z + pt.rz * hw);
    norm.push(0, 1, 0, 0, 1, 0);
    col.push(c.r, c.g, c.b, c.r, c.g, c.b);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = base + i * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
}

/**
 * Custom Mesh #4 (`sakuragi-drift-rubber`):
 * - Dark drift rubber across S3 Warehouse & S6 Tram Depot hairpins
 * - Dappled cherry-tree shade patches & pale pink blossom petal drifts along `s0TramAve` & `s1OldTownEast` gutters!
 */
export function addSakuragiDriftRubberMesh(batches: CityBatches, route: NetworkRoute): void {
  const pos: number[] = [];
  const norm: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];

  // 1. S0 Tram Avenue & S1 Old Town East: pale blossom petal drifts hugging gutters + dappled canopy shade
  const s0 = route.edgeById('s0TramAve');
  if (s0) {
    // Pale pink petal drifts along left & right gutters
    for (const uStart of [20, 62, 108, 152]) {
      appendColoredTrack(pos, norm, col, idx, s0, uStart, uStart + 28, -7.25, 0.32, 0xf8d4de, 1.35, 0.026);
      appendColoredTrack(pos, norm, col, idx, s0, uStart + 8, uStart + 34, 7.25, -0.35, 0xf6c9d6, 1.45, 0.026);
    }
    // Dappled spring canopy shade bands cast beneath the cherry tree clusters
    for (const uShade of [28, 76, 128, 178]) {
      appendColoredTrack(pos, norm, col, idx, s0, uShade, uShade + 14, 3.4, -1.2, 0x1a2634, 6.2, 0.022);
      appendColoredTrack(pos, norm, col, idx, s0, uShade + 6, uShade + 20, -3.6, 1.0, 0x1a2634, 5.8, 0.022);
    }
  }
  const s1 = route.edgeById('s1OldTownEast');
  if (s1) {
    appendColoredTrack(pos, norm, col, idx, s1, 10, 82, -5.3, 0.25, 0xf8d4de, 1.25, 0.026);
    appendColoredTrack(pos, norm, col, idx, s1, 12, 84, 5.3, -0.25, 0xf6c9d6, 1.25, 0.026);
    for (const uShade of [16, 62]) {
      appendColoredTrack(pos, norm, col, idx, s1, uShade, uShade + 14, 0.0, 0.8, 0x1a2634, 7.4, 0.022);
    }
  }

  // 2. S3 Brick Warehouse 172° R hairpin (`u = 54..192 m`)
  const s3 = route.edgeById('s3WarehouseLink');
  if (s3) {
    for (const [lat0, swing] of [[-3.4, 5.4], [-0.4, 4.2], [2.4, 3.2]] as const) {
      appendColoredTrack(pos, norm, col, idx, s3, 56, 188, lat0, swing, 0x12141a);
    }
  }

  // 3. S6 Tram Depot Hairpin (R = 30 m, 160° L)
  const s6 = route.edgeById('s6DepotHairpin');
  if (s6) {
    for (const [lat0, swing] of [[3.8, -5.8], [0.6, -4.4], [-2.2, -3.5]] as const) {
      appendColoredTrack(pos, norm, col, idx, s6, 14, Math.min(s6.length - 10, 96), lat0, swing, 0x12141a);
    }
  }

  if (idx.length === 0) return;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sakuragi-drift-rubber';
  mesh.userData.disposeMaterial = true;
  batches.customMeshes.push(mesh);
}

/** Emits all S4 (3D Canal Split), S5 (Drawbridge & Canal Basin) & S6 (Red-Brick Tram Depot) assets. */
export function emitSakuragiCanalAndLandmarks(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
): void {
  addCanalSplitPortal(h, batches, route);
  addSunkenCanalCuttings(h, batches, route, low);
  addCanalTrussOverpass(h, batches, route, low);
  addDrawbridgeAndTramDepot(h, batches, route, low);
}
