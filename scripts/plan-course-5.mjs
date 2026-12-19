// Validator and plan generator for City Circuit 5 ("Yotsuba Metro Circuit", `c5-yotsuba-metro`).
// Imports YOTSUBA_METRO_TRACK from src/track/yotsubaMetroDef.ts through Vite's SSR loader, compiles
// NetworkRoute + routeValidator, verifies geometry/crests/ballistics/stacked-splits/corners, and writes plan.svg.
//
// Usage: node scripts/plan-course-5.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const OUT_SVG = resolve(ROOT, 'docs/tracks/city-circuit-5/plan.svg');

const failures = [];
function check(ok, message) {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${message}`);
  if (!ok) failures.push(message);
}

function segsProperlyIntersect2D(a, b, c, d) {
  const cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = cross(a, b, c), d2 = cross(a, b, d);
  const d3 = cross(c, d, a), d4 = cross(c, d, b);
  return ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9))
    && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9));
}

async function main() {
  const vite = await createServer({ root: ROOT, logLevel: 'error', server: { middlewareMode: true } });
  try {
    const { NetworkRoute } = await vite.ssrLoadModule('/src/track/NetworkRoute.ts');
    const { YOTSUBA_METRO_TRACK } = await vite.ssrLoadModule('/src/track/yotsubaMetroDef.ts');
    const { gridSlot } = await vite.ssrLoadModule('/src/game/grid.ts');
    const { CAR_HALF_WIDTH } = await vite.ssrLoadModule('/src/car/carBody.ts');
    const { AI } = await vite.ssrLoadModule('/src/ai/aiConfig.ts');
    const { DEFAULT_CAR, CARS } = await vite.ssrLoadModule('/src/car/cars.ts');
    const { CAR } = await vite.ssrLoadModule('/src/car/carConfig.ts');
    const { createSection } = await vite.ssrLoadModule('/src/track/route.ts');
    const { getTrackDef } = await vite.ssrLoadModule('/src/tracks/registry.ts');

    const def = YOTSUBA_METRO_TRACK;
    const route = new NetworkRoute(def);
    const v = route.validation;
    const sec = createSection();

    let minY = Infinity, maxY = -Infinity;
    for (const e of route.compiledEdges) {
      for (let i = 0; i < e.sampleCount; i++) {
        minY = Math.min(minY, e.py[i]);
        maxY = Math.max(maxY, e.py[i]);
      }
    }

    // Count sharp corners (R <= 85 m), L/R turn balance, and narrow-road share on the main race route.
    let sharpCount = 0;
    let sharpL = 0, sharpR = 0;
    let allL = 0, allR = 0;
    for (const occ of route.occurrences) {
      const e = route.edgeById(occ.edgeId);
      for (const seg of e.definition.plan) {
        if (seg.kind !== 'arc') continue;
        const deg = (Math.abs(seg.sweep) * 180) / Math.PI;
        if (seg.sweep < 0) allL += deg; else allR += deg;
        if (seg.radius <= 85) {
          sharpCount++;
          if (seg.sweep < 0) sharpL += deg; else sharpR += deg;
        }
      }
    }
    const sharpPctL = (100 * sharpL) / (sharpL + sharpR);
    const sharpPctR = (100 * sharpR) / (sharpL + sharpR);
    const allPctL = (100 * allL) / (allL + allR);

    let narrowLen = 0;
    for (let s = 0; s < route.length; s += 2) {
      route.sampleAt(s, sec);
      if (sec.leftWidth + sec.rightWidth <= 12.5 + 1e-6) narrowLen += 2;
    }
    const narrowPct = (100 * narrowLen) / route.length;

    console.log('=== YOTSUBA METRO CIRCUIT (c5-yotsuba-metro) ===');
    console.log(`Lap length:   ${route.length.toFixed(2)} m over ${route.occurrences.length} race edges (${def.edges.length} physical edges)`);
    console.log(`Start line:   s = ${route.startS} m`);
    console.log(`Elevation:    ${minY.toFixed(2)} m .. +${maxY.toFixed(2)} m`);
    console.log(`Corners:      ${sharpCount} sharp (R <= 85 m) -> ${sharpPctL.toFixed(1)}% L / ${sharpPctR.toFixed(1)}% R (all arcs: ${allPctL.toFixed(1)}% L)`);
    console.log(`Narrow share: ${narrowLen.toFixed(0)} m (${narrowPct.toFixed(1)}% of lap at <= 12.5 m)`);
    console.log(`Crests:       ${JSON.stringify(v.crests.map(c => ({ edge: c.edgeId, R: c.radius, launch: +c.launchSpeed.toFixed(2), jump: c.flaggedJump })))}`);
    console.log(`Warnings:     ${v.warnings.length ? v.warnings.join(' | ') : 'none'}`);

    console.log('\n=== CHECKS ===');
    const reg = getTrackDef('c5-yotsuba-metro');
    check(reg.build().length === route.length, `registry builds the same route (${reg.name}, ${reg.defaultLook}/${reg.biome}, ${reg.defaultLaps} laps)`);
    check(reg.defaultLook === 'goldenHour' && reg.biome === 'neoTokyo' && reg.defaultLaps === 4
      && reg.rivalPace === 'competitive' && reg.crewLiveries === true,
      'registry metadata matches spec (goldenHour, neoTokyo, 4 laps, competitive, crewLiveries)');
    check(route.length >= 2210 && route.length <= 2290, `lap length ${route.length.toFixed(1)} m in 2210–2290 m`);
    check(Math.abs(minY - (-6.0)) < 0.05 && Math.abs(maxY - 8.0) < 0.05,
      `elevation range ${minY.toFixed(2)} -> +${maxY.toFixed(2)} m (-6.0 -> +8.0 m)`);
    check(sharpCount === 10, `sharp corners (R <= 85 m): ${sharpCount} === 10`);
    check(sharpPctL >= 45 && sharpPctL <= 55, `sharp corner balance ${sharpPctL.toFixed(1)}% L / ${sharpPctR.toFixed(1)}% R within 45–55%`);
    check(allPctL >= 45 && allPctL <= 55, `overall turn balance ${allPctL.toFixed(1)}% L within 45–55%`);
    check(narrowPct >= 25 && narrowPct <= 35, `narrow road share ${narrowPct.toFixed(1)}% within 25–35%`);
    check(def.guessedGantries === false, 'guessedGantries is false');
    check(Object.values(def.profiles).every(p => p.bank === 0 && p.lanes.every(l => l.direction === 1)),
      'all profiles have bank = 0 and all lanes direction = 1');
    check(v.maxSeamGap <= 0.001, `max seam gap ${(v.maxSeamGap * 1000).toFixed(4)} mm <= 1 mm`);
    check(v.maxSeamVerticalStep <= 0.001, `max seam vertical step ${(v.maxSeamVerticalStep * 1000).toFixed(4)} mm <= 1 mm`);
    check(v.minSurfaceClearance >= 5, `min deck surface clearance ${v.minSurfaceClearance.toFixed(3)} m >= 5 m`);
    check(v.minHeadroom >= 3, `min deck headroom ${v.minHeadroom.toFixed(3)} m >= 3 m`);
    check(v.warnings.length === 0, 'no validator warnings');

    for (const j of route.junctions) {
      check(j.internalViaEdgeIds.length === 2,
        `${j.id}: both fork via edges inside patch (${j.internalViaEdgeIds.join(', ')})`);
    }
    check(route.legalSplits.length === 1, `compiled 1 legalSplit (${route.legalSplits.map(s => s.id).join(', ')})`);
    const split = route.legalSplits[0];
    console.log(`Legal split "${split.id}": main=${split.mainLength.toFixed(2)} m vs branch=${split.branchLength.toFixed(2)} m (delta ${(split.branchLength - split.mainLength).toFixed(2)} m)`);

    // Measure exact stacked-split overlap headroom (trenchLower vs arcadeUpper).
    const trenchEdge = route.edgeById('trenchLower');
    const arcadeEdge = route.edgeById('arcadeUpper');
    let stackedMinSurf = Infinity;
    let stackedMinHead = Infinity;
    let stackedOverlaps = 0;
    for (let i = 0; i < trenchEdge.sampleCount; i++) {
      if (trenchEdge.sampleU[i] < 12 || trenchEdge.sampleU[i] > trenchEdge.length - 12) continue;
      for (let j = 0; j < arcadeEdge.sampleCount; j++) {
        if (arcadeEdge.sampleU[j] < 12 || arcadeEdge.sampleU[j] > arcadeEdge.length - 12) continue;
        const dXZ = Math.hypot(trenchEdge.px[i] - arcadeEdge.px[j], trenchEdge.pz[i] - arcadeEdge.pz[j]);
        if (dXZ <= 12.6) {
          stackedOverlaps++;
          const surfGap = arcadeEdge.py[j] - trenchEdge.py[i];
          const headroom = surfGap - arcadeEdge.slabThickness;
          stackedMinSurf = Math.min(stackedMinSurf, surfGap);
          stackedMinHead = Math.min(stackedMinHead, headroom);
        }
      }
    }
    check(stackedOverlaps > 20 && stackedMinHead >= 7.5,
      `stacked split XZ overlap (${stackedOverlaps} sample pairs): surface gap ${stackedMinSurf.toFixed(2)} m, headroom ${stackedMinHead.toFixed(2)} m >= 7.5 m`);

    // Verify groundCutouts polygon is simple and non-self-intersecting.
    const cutouts = def.groundCutouts ?? [];
    let cutoutSelfIntersect = false;
    for (const poly of cutouts) {
      for (let i = 0; i < poly.length; i++) {
        for (let j = i + 2; j < poly.length; j++) {
          if (i === 0 && j === poly.length - 1) continue;
          if (segsProperlyIntersect2D(poly[i], poly[(i + 1) % poly.length], poly[j], poly[(j + 1) % poly.length])) {
            cutoutSelfIntersect = true;
          }
        }
      }
    }
    check(cutouts.length >= 1 && !cutoutSelfIntersect, `groundCutouts valid (${cutouts.length} polygon, simple/non-self-intersecting)`);

    // Starting grid straightness & barrier clearance.
    let minClear = Infinity;
    let maxCurv = 0;
    for (let k = 0; k < 6; k++) {
      const slot = gridSlot(k, 6, route.startS);
      const s = route.wrapS(slot.s);
      route.sampleAt(s, sec);
      const clear = (slot.lane > 0 ? sec.rightBarrier.offset - slot.lane : slot.lane - sec.leftBarrier.offset) - CAR_HALF_WIDTH;
      minClear = Math.min(minClear, clear);
      for (let d = -80; d <= 115; d += 2) maxCurv = Math.max(maxCurv, Math.abs(route.curvatureAt(s + d)));
    }
    check(minClear >= AI.wallMargin - 0.5, `grid: min barrier clearance ${minClear.toFixed(2)} m`);
    check(maxCurv === 0, `grid: straight across [-80, +115] m around startS (max curvature ${maxCurv})`);

    // Crests: only s4OverpassJump launches; all normal crests have R >= 550 m and launch speed > fastest nitro.
    const nitro = Math.max(...Object.values(CARS).map(c => c.stats.maxSpeed * c.stats.speedMult));
    for (const c of v.crests) {
      if (c.flaggedJump) {
        check(c.edgeId === 's4OverpassJump', `flagged jump crest on ${c.edgeId} (R = ${c.radius} m)`);
      } else {
        check(c.radius >= 550 && c.launchSpeed > Math.max(103, nitro),
          `unflagged crest ${c.edgeId} R=${c.radius} m, launch ${c.launchSpeed.toFixed(1)} m/s > ${Math.max(103, nitro).toFixed(1)} m/s`);
      }
    }

    // Golden Overpass jump ballistics into S5 (R = 34 m).
    console.log('\n=== GOLDEN OVERPASS JUMP BALLISTICS (g = 16 m/s^2, S5 R = 34 m -> v_corner ~ 37.8 m/s) ===');
    const jumpEdge = route.edgeById('s4OverpassJump');
    const jv = jumpEdge.definition.vertical;
    let crestD = 0;
    for (const seg of jv.segments) {
      if (seg.kind === 'curve' && seg.toGrade < seg.fromGrade && seg.radius < 100) break;
      crestD += seg.kind === 'grade' ? seg.length : seg.radius * Math.abs(seg.toGrade - seg.fromGrade);
    }
    const ev = { y: 0, grade: 0, verticalCurvature: 0 };
    jumpEdge.evalVerticalAtPlan(crestD, ev);
    const y0 = ev.y;
    const g0 = ev.grade;
    const brake = DEFAULT_CAR.stats.brake;
    const cornerV = Math.sqrt(AI.lateralGrip * 34);
    for (const speed of [45, 65, 80, DEFAULT_CAR.stats.maxSpeed * DEFAULT_CAR.stats.speedMult, nitro]) {
      let land = null;
      for (let step = 1; step <= 480 && !land; step++) {
        const t = step / 120;
        const d = crestD + speed * t;
        const y = y0 + g0 * speed * t - 0.5 * CAR.gravity * t * t;
        jumpEdge.evalVerticalAtPlan(Math.min(jumpEdge.planLength, d), ev);
        if (y <= ev.y && step > 5) land = { t, d };
      }
      const remaining = jumpEdge.planLength - land.d;
      const brakeNeed = Math.max(0, (speed * speed - cornerV * cornerV) / (2 * brake));
      console.log(`  v = ${speed.toFixed(1).padStart(5)} m/s: air ${land.t.toFixed(2)} s, lands d = ${land.d.toFixed(1)} m, runout ${remaining.toFixed(1)} m (brake need ~${brakeNeed.toFixed(1)} m)`);
      check(land.t < 3 && remaining + 16 > brakeNeed * 0.9, `jump at ${speed.toFixed(1)} m/s lands inside s4OverpassJump with S5 braking runout`);
      if (speed >= 65) check(land.t >= 1.0, `jump at ${speed.toFixed(1)} m/s achieves >= 1.0 s air (${land.t.toFixed(2)} s)`);
    }

    console.log('\n=== OCCURRENCES ===');
    for (const occ of route.occurrences) {
      console.log(`  C${String(occ.occurrence).padEnd(2)} ${occ.edgeId.padEnd(18)} s = [${occ.startS.toFixed(1).padStart(7)}, ${occ.endS.toFixed(1).padStart(7)}]  ${occ.length.toFixed(2).padStart(7)} m`);
    }

    const svg = buildSvg(route, def, split, sharpCount, sharpPctL, sharpPctR, stackedMinHead);
    mkdirSync(dirname(OUT_SVG), { recursive: true });
    writeFileSync(OUT_SVG, svg, 'utf8');
    console.log(`\nWrote ${OUT_SVG} (${svg.length} bytes)`);
  } finally {
    await vite.close();
  }
  if (failures.length) {
    console.error(`\n${failures.length} check(s) failed:\n- ${failures.join('\n- ')}`);
    process.exit(1);
  }
  console.log('\nAll checks passed.');
}

function buildSvg(route, def, split, sharpCount, sharpPctL, sharpPctR, stackedMinHead) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const e of route.compiledEdges) {
    for (let i = 0; i < e.sampleCount; i++) {
      minX = Math.min(minX, e.px[i]);
      maxX = Math.max(maxX, e.px[i]);
      minZ = Math.min(minZ, e.pz[i]);
      maxZ = Math.max(maxZ, e.pz[i]);
    }
  }
  for (const lm of def.landmarks ?? []) {
    minX = Math.min(minX, lm.x);
    maxX = Math.max(maxX, lm.x);
    minZ = Math.min(minZ, lm.z);
    maxZ = Math.max(maxZ, lm.z);
  }
  minX -= 65; maxX += 65; minZ -= 65; maxZ += 65;
  const targetSpan = 960;
  const scale = targetSpan / Math.max(maxX - minX, maxZ - minZ);
  const padL = 36, padT = 68;
  const mapW = Math.ceil((maxX - minX) * scale);
  const mapH = Math.ceil((maxZ - minZ) * scale);
  const W = padL + mapW + 310;
  const H = padT + mapH + 36;
  const sx = x => (padL + (x - minX) * scale).toFixed(1);
  const sy = z => (padT + (z - minZ) * scale).toFixed(1);
  const pts = list => list.map(([x, z]) => `${sx(x)},${sy(z)}`).join(' ');

  function edgeRibbon(e) {
    const left = [], right = [];
    for (let i = 0; i < e.sampleCount; i++) {
      if (i !== e.sampleCount - 1 && i % 2) continue;
      const rx = -e.planTz[i], rz = e.planTx[i];
      left.push([e.px[i] + rx * e.leftRibbonOffsets[i], e.pz[i] + rz * e.leftRibbonOffsets[i]]);
      right.push([e.px[i] + rx * e.rightRibbonOffsets[i], e.pz[i] + rz * e.rightRibbonOffsets[i]]);
    }
    return pts([...left, ...right.reverse()]);
  }

  const branchSet = new Set(split.branchEdgeIds);
  // Draw ground & sunken trench edges first, then elevated overpass/upper deck on top so 3D stacking reads clearly.
  const orderedEdges = [
    ...route.compiledEdges.filter(e => !branchSet.has(e.id) && !e.jumps.length),
    ...route.compiledEdges.filter(e => branchSet.has(e.id) || e.jumps.length),
  ];
  const edgePolys = orderedEdges.map(e => {
    const isBranch = branchSet.has(e.id);
    const isTrench = e.id === 'trenchLower';
    const fill = isBranch ? '#f59e0b' : e.jumps.length ? '#e11d48' : isTrench ? '#0284c7' : '#334155';
    return `<polygon points="${edgeRibbon(e)}" fill="${fill}" fill-opacity="${isBranch ? '0.78' : '0.92'}" stroke="#0f172a" stroke-width="1"/>`;
  }).join('\n');

  const juncPolys = route.junctions.map(j =>
    `<polygon points="${pts(j.boundary.map(b => [b.x, b.z]))}" fill="#64748b" stroke="#0f172a" stroke-width="1"/>
     <circle cx="${sx(j.cx)}" cy="${sy(j.cz)}" r="8" fill="#fef3c7" stroke="#d97706" stroke-width="2"/>
     <text x="${(Number(sx(j.cx)) + 12).toFixed(1)}" y="${(Number(sy(j.cz)) + 4).toFixed(1)}" font-size="10" font-weight="700" fill="#92400e">${j.id}</text>`
  ).join('\n');

  const lmSvgs = (def.landmarks ?? []).map(lm =>
    `<circle cx="${sx(lm.x)}" cy="${sy(lm.z)}" r="8" fill="#fbbf24" stroke="#b45309" stroke-width="2"/>
     <text x="${(Number(sx(lm.x)) + 12).toFixed(1)}" y="${(Number(sy(lm.z)) + 4).toFixed(1)}" font-size="10" font-weight="700" fill="#92400e">Clock Tower (62 m)</text>`
  ).join('\n');

  const sec = { x: 0, z: 0, tx: 0, tz: 1 };
  route.sampleAt(route.startS, sec);

  const legendX = padL + mapW + 24;
  const legend = `
  <g transform="translate(${legendX}, ${padT})">
    <text x="0" y="14" font-size="13" font-weight="800" fill="#0f172a">Legend &amp; Key Metrics</text>
    <rect x="0" y="28" width="14" height="10" fill="#334155"/><text x="20" y="37" font-size="11" fill="#334155">Main Street Grid (y = 0 m)</text>
    <rect x="0" y="46" width="14" height="10" fill="#0284c7"/><text x="20" y="55" font-size="11" fill="#0369a1">trenchLower (12.0 m, y = -6.0 m)</text>
    <rect x="0" y="64" width="14" height="10" fill="#f59e0b"/><text x="20" y="73" font-size="11" fill="#b45309">arcadeUpper (11.5 m, y = +4.5 m)</text>
    <rect x="0" y="82" width="14" height="10" fill="#e11d48"/><text x="20" y="91" font-size="11" fill="#be123c">S4 Golden Overpass (+8.0 m Hop)</text>
    <text x="0" y="120" font-size="11" fill="#475569">Sharp turns: ${sharpCount} (${sharpPctL.toFixed(1)}% L / ${sharpPctR.toFixed(1)}% R)</text>
    <text x="0" y="138" font-size="11" fill="#475569">Elevation: -6.0 m → +8.0 m (14 m)</text>
    <text x="0" y="156" font-size="11" fill="#475569">Stacked headroom: ${stackedMinHead.toFixed(2)} m</text>
    <text x="0" y="174" font-size="11" fill="#475569">S3 Hairpin: R=26 m (-170° L, 19 m)</text>
    <text x="0" y="192" font-size="11" fill="#475569">S5 Chicane: R=34 / R=28 / R=38 m</text>
    <text x="0" y="210" font-size="11" fill="#475569">Split main: ${split.mainLength.toFixed(1)} m</text>
    <text x="0" y="228" font-size="11" fill="#475569">Split branch: ${split.branchLength.toFixed(1)} m</text>
  </g>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="background:#f8fafc;font-family:system-ui,sans-serif">
  <text x="${padL}" y="30" font-size="20" font-weight="800" fill="#0f172a">Yotsuba Metro Circuit (c5-yotsuba-metro) — Greybox Plan</text>
  <text x="${padL}" y="48" font-size="12" fill="#475569">Main lap: ${route.length.toFixed(1)} m · 3D stacked split (${split.id}): trench ${split.mainLength.toFixed(1)} m vs arcade ${split.branchLength.toFixed(1)} m · -6.0 to +8.0 m</text>
  ${edgePolys}
  ${juncPolys}
  ${lmSvgs}
  <circle cx="${sx(sec.x)}" cy="${sy(sec.z)}" r="7" fill="#facc15" stroke="#0f172a" stroke-width="2"/>
  <text x="${(Number(sx(sec.x)) + 11).toFixed(1)}" y="${(Number(sy(sec.z)) + 4).toFixed(1)}" font-size="10" font-weight="800" fill="#0f172a">START s=${route.startS}</text>
  ${legend}
</svg>`;
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
