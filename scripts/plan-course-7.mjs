// Validator and plan generator for City Circuit 7 ("Sakuragi Old Town & Canal", `c7-sakuragi-canal`).
// Imports SAKURAGI_CANAL_TRACK from src/track/sakuragiCanalDef.ts through Vite's SSR loader, compiles
// NetworkRoute + routeValidator, verifies geometry/crests/ballistics/dual-splits/blockedArms/widths, and writes plan.svg.
//
// Usage: node scripts/plan-course-7.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const OUT_SVG = resolve(ROOT, 'docs/tracks/city-circuit-7/plan.svg');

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

function measureCrossingHeadroom(lowerEdge, upperEdge, radius = 12.6, trim = 12) {
  let minSurf = Infinity;
  let minHead = Infinity;
  let overlaps = 0;
  for (let i = 0; i < lowerEdge.sampleCount; i++) {
    if (lowerEdge.sampleU[i] < trim || lowerEdge.sampleU[i] > lowerEdge.length - trim) continue;
    for (let j = 0; j < upperEdge.sampleCount; j++) {
      if (upperEdge.sampleU[j] < trim || upperEdge.sampleU[j] > upperEdge.length - trim) continue;
      const dXZ = Math.hypot(lowerEdge.px[i] - upperEdge.px[j], lowerEdge.pz[i] - upperEdge.pz[j]);
      if (dXZ <= radius) {
        overlaps++;
        const surfGap = upperEdge.py[j] - lowerEdge.py[i];
        const headroom = surfGap - upperEdge.slabThickness;
        minSurf = Math.min(minSurf, surfGap);
        minHead = Math.min(minHead, headroom);
      }
    }
  }
  return { overlaps, minSurf, minHead };
}

async function main() {
  const vite = await createServer({ root: ROOT, logLevel: 'error', server: { middlewareMode: true } });
  try {
    const { NetworkRoute } = await vite.ssrLoadModule('/src/track/NetworkRoute.ts');
    const { SAKURAGI_CANAL_TRACK } = await vite.ssrLoadModule('/src/track/sakuragiCanalDef.ts');
    const { gridSlot } = await vite.ssrLoadModule('/src/game/grid.ts');
    const { CAR_HALF_WIDTH } = await vite.ssrLoadModule('/src/car/carBody.ts');
    const { AI } = await vite.ssrLoadModule('/src/ai/aiConfig.ts');
    const { DEFAULT_CAR, CARS } = await vite.ssrLoadModule('/src/car/cars.ts');
    const { CAR } = await vite.ssrLoadModule('/src/car/carConfig.ts');
    const { createSection } = await vite.ssrLoadModule('/src/track/route.ts');
    const { getTrackDef } = await vite.ssrLoadModule('/src/tracks/registry.ts');

    const def = SAKURAGI_CANAL_TRACK;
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

    // Count sharp corners (R <= 85 m), L/R turn balance, and width shares on the main race route.
    let sharpCount = 0;
    let minSharpR = Infinity;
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
          minSharpR = Math.min(minSharpR, seg.radius);
          if (seg.sweep < 0) sharpL += deg; else sharpR += deg;
        }
      }
    }
    const sharpPctL = (100 * sharpL) / (sharpL + sharpR);
    const sharpPctR = (100 * sharpR) / (sharpL + sharpR);
    const allPctL = (100 * allL) / (allL + allR);

    let narrowLen = 0;
    let wideLen = 0;
    for (let s = 0; s < route.length; s += 2) {
      route.sampleAt(s, sec);
      const w = sec.leftWidth + sec.rightWidth;
      if (w <= 12.5 + 1e-6) narrowLen += 2;
      if (w >= 17.5 - 1e-6) wideLen += 2;
    }
    const narrowPct = (100 * narrowLen) / route.length;
    const widePct = (100 * wideLen) / route.length;

    const blockedArms = route.junctions.flatMap(j => j.blockedArms.map(a => `${a.id}:${a.blockerStyle}`));

    console.log('=== SAKURAGI OLD TOWN & CANAL (c7-sakuragi-canal) ===');
    console.log(`Lap length:   ${route.length.toFixed(2)} m over ${route.occurrences.length} race edges (${def.edges.length} physical edges)`);
    console.log(`Start line:   s = ${route.startS} m`);
    console.log(`Elevation:    ${minY.toFixed(2)} m .. +${maxY.toFixed(2)} m`);
    console.log(`Corners:      ${sharpCount} sharp (R <= 85 m, min R=${minSharpR} m) -> ${sharpPctL.toFixed(1)}% L / ${sharpPctR.toFixed(1)}% R (all arcs: ${allPctL.toFixed(1)}% L)`);
    console.log(`Width shares: wide (>=17.5 m) ${wideLen.toFixed(0)} m (${widePct.toFixed(1)}%), narrow (<=12.5 m) ${narrowLen.toFixed(0)} m (${narrowPct.toFixed(1)}%)`);
    console.log(`Blocked arms: ${blockedArms.length} (${blockedArms.join(', ')})`);
    console.log(`Crests:       ${JSON.stringify(v.crests.map(c => ({ edge: c.edgeId, R: c.radius, launch: +c.launchSpeed.toFixed(2), jump: c.flaggedJump })))}`);
    console.log(`Warnings:     ${v.warnings.length ? v.warnings.join(' | ') : 'none'}`);

    console.log('\n=== CHECKS ===');
    const reg = getTrackDef('c7-sakuragi-canal');
    check(reg.build().length === route.length, `registry builds the same route (${reg.name}, ${reg.defaultLook}/${reg.biome}, ${reg.defaultLaps} laps)`);
    check(reg.defaultLook === 'daylight' && reg.biome === 'neoTokyo' && reg.defaultLaps === 3
      && reg.rivalPace === 'competitive' && reg.crewLiveries === true,
      'registry metadata matches spec (daylight, neoTokyo, 3 laps, competitive, crewLiveries)');
    check(route.length >= 2510 && route.length <= 2590, `lap length ${route.length.toFixed(1)} m in 2510–2590 m`);
    check(Math.abs(minY - (-4.5)) < 0.05 && Math.abs(maxY - 9.0) < 0.05,
      `elevation range ${minY.toFixed(2)} -> +${maxY.toFixed(2)} m (-4.5 -> +9.0 m)`);
    check(sharpCount >= 8 && sharpCount <= 9 && minSharpR === 30,
      `sharp corners (R <= 85 m): ${sharpCount} in 8–9, min R = ${minSharpR} m`);
    check(sharpPctL >= 45 && sharpPctL <= 55, `sharp corner balance ${sharpPctL.toFixed(1)}% L / ${sharpPctR.toFixed(1)}% R within 45–55%`);
    check(allPctL >= 45 && allPctL <= 55, `overall turn balance ${allPctL.toFixed(1)}% L within 45–55%`);
    check(widePct <= 28.0, `wide road share (>= 17.5 m) ${widePct.toFixed(1)}% <= 28%`);
    check(blockedArms.length >= 6, `blockedArms count ${blockedArms.length} >= 6`);
    check(def.guessedGantries === false, 'guessedGantries is false');
    check(Object.values(def.profiles).every(p => p.bank === 0 && p.lanes.every(l => l.direction === 1)),
      'all profiles have bank = 0 and all lanes direction = 1');
    check(v.maxSeamGap < 1e-6, `max seam gap ${(v.maxSeamGap * 1000).toFixed(6)} mm < 0.001 mm`);
    check(v.maxSeamVerticalStep < 1e-6, `max seam vertical step ${(v.maxSeamVerticalStep * 1000).toFixed(6)} mm < 0.001 mm`);
    check(v.minSurfaceClearance >= 5, `min deck surface clearance ${v.minSurfaceClearance.toFixed(3)} m >= 5 m`);
    check(v.minHeadroom >= 3, `min deck headroom ${v.minHeadroom.toFixed(3)} m >= 3 m`);
    check(v.warnings.length === 0, 'no validator warnings');

    for (const j of route.junctions) {
      const expectedVia = j.id.includes('SPLIT') || j.id.includes('REJOIN') ? 2 : 1;
      check(j.internalViaEdgeIds.length === expectedVia,
        `${j.id}: ${j.internalViaEdgeIds.length} internal via edge(s) inside patch (${j.internalViaEdgeIds.join(', ')})`);
    }

    check(route.legalSplits.length === 2, `compiled 2 legalSplits (${route.legalSplits.map(s => s.id).join(', ')})`);
    for (const sp of route.legalSplits) {
      console.log(`Legal split "${sp.id}": main=${sp.mainLength.toFixed(2)} m vs branch=${sp.branchLength.toFixed(2)} m (delta ${(sp.branchLength - sp.mainLength).toFixed(2)} m)`);
    }

    // Measure stacked 3D crossings: S4 canalSplit (canalUnderpass vs canalOverpass) and S5 over S6 (s5DrawbridgeJump vs s6CanalReturn).
    const s4Cross = measureCrossingHeadroom(route.edgeById('canalUnderpass'), route.edgeById('canalOverpass'), 12.6, 12);
    check(s4Cross.overlaps > 0 && s4Cross.minHead >= 7.0,
      `S4 canalSplit braid (${s4Cross.overlaps} overlap pairs): surface gap ${s4Cross.minSurf.toFixed(2)} m, headroom ${s4Cross.minHead.toFixed(2)} m >= 7.0 m`);

    const s5s6Cross = measureCrossingHeadroom(route.edgeById('s6CanalReturn'), route.edgeById('s5DrawbridgeJump'), 12.6, 12);
    check(s5s6Cross.overlaps > 0 && s5s6Cross.minHead >= 7.0,
      `S5 Drawbridge over S6 Canal Quay (${s5s6Cross.overlaps} overlap pairs): surface gap ${s5s6Cross.minSurf.toFixed(2)} m, headroom ${s5s6Cross.minHead.toFixed(2)} m >= 7.0 m`);

    // Verify groundCutouts polygons are simple and non-self-intersecting.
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
    check(cutouts.length >= 2 && !cutoutSelfIntersect, `groundCutouts valid (${cutouts.length} polygons, simple/non-self-intersecting)`);

    // Starting grid straightness & barrier clearance.
    let minClear = Infinity;
    let maxCurv = 0;
    for (let k = 0; k < 6; k++) {
      const slot = gridSlot(k, 6, route.startS);
      const s = route.wrapS(slot.s);
      route.sampleAt(s, sec);
      const clear = (slot.lane > 0 ? sec.rightBarrier.offset - slot.lane : slot.lane - sec.leftBarrier.offset) - CAR_HALF_WIDTH;
      minClear = Math.min(minClear, clear);
      for (let d = -80; d <= 105; d += 2) maxCurv = Math.max(maxCurv, Math.abs(route.curvatureAt(s + d)));
    }
    check(minClear >= AI.wallMargin - 0.5, `grid: min barrier clearance ${minClear.toFixed(2)} m`);
    check(maxCurv === 0, `grid: straight across [-80, +105] m around startS (max curvature ${maxCurv})`);

    // Crests: only s5DrawbridgeJump launches; all normal crests have R >= 550 m and launch speed > fastest nitro.
    const nitro = Math.max(...Object.values(CARS).map(c => c.stats.maxSpeed * c.stats.speedMult));
    for (const c of v.crests) {
      if (c.flaggedJump) {
        check(c.edgeId === 's5DrawbridgeJump', `flagged jump crest on ${c.edgeId} (R = ${c.radius} m)`);
      } else {
        check(c.radius >= 550 && c.launchSpeed > Math.max(103, nitro),
          `unflagged crest ${c.edgeId} R=${c.radius} m, launch ${c.launchSpeed.toFixed(1)} m/s > ${Math.max(103, nitro).toFixed(1)} m/s`);
      }
    }

    // S5 Drawbridge jump ballistics into S6 Depot Hairpin (R = 30 m).
    console.log('\n=== S5 DRAWBRIDGE JUMP BALLISTICS (g = 16 m/s^2, S6 R = 30 m -> v_corner ~ 35.5 m/s) ===');
    const jumpEdge = route.edgeById('s5DrawbridgeJump');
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
    const cornerV = Math.sqrt(AI.lateralGrip * 30);
    for (const speed of [45, 65, 75, DEFAULT_CAR.stats.maxSpeed * DEFAULT_CAR.stats.speedMult, nitro]) {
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
      check(land.t < 3 && remaining >= 65 && remaining + 14 > brakeNeed * 0.85,
        `jump at ${speed.toFixed(1)} m/s lands inside s5DrawbridgeJump with S6 braking runout (${remaining.toFixed(1)} m)`);
      if (Math.abs(speed - 75) < 1) {
        check(land.t >= 0.95 && land.t <= 1.25, `jump at ${speed.toFixed(1)} m/s air time ${land.t.toFixed(2)} s in target band`);
      }
    }

    console.log('\n=== OCCURRENCES ===');
    for (const occ of route.occurrences) {
      console.log(`  C${String(occ.occurrence).padEnd(2)} ${occ.edgeId.padEnd(18)} s = [${occ.startS.toFixed(1).padStart(7)}, ${occ.endS.toFixed(1).padStart(7)}]  ${occ.length.toFixed(2).padStart(7)} m`);
    }

    const svg = buildSvg(route, def, sharpCount, sharpPctL, sharpPctR, widePct, blockedArms.length, s4Cross.minHead, s5s6Cross.minHead);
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

function buildSvg(route, def, sharpCount, sharpPctL, sharpPctR, widePct, blockedCount, s4Head, s5s6Head) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const e of route.compiledEdges) {
    for (let i = 0; i < e.sampleCount; i++) {
      minX = Math.min(minX, e.px[i]);
      maxX = Math.max(maxX, e.px[i]);
      minZ = Math.min(minZ, e.pz[i]);
      maxZ = Math.max(maxZ, e.pz[i]);
    }
  }
  for (const j of route.junctions) {
    for (const a of j.blockedArms) {
      const ex = a.origin[0] + a.dirXZ[0] * a.visualLength;
      const ez = a.origin[2] + a.dirXZ[1] * a.visualLength;
      minX = Math.min(minX, ex); maxX = Math.max(maxX, ex);
      minZ = Math.min(minZ, ez); maxZ = Math.max(maxZ, ez);
    }
  }
  minX -= 65; maxX += 65; minZ -= 65; maxZ += 65;
  const targetSpan = 960;
  const scale = targetSpan / Math.max(maxX - minX, maxZ - minZ);
  const padL = 36, padT = 68;
  const mapW = Math.ceil((maxX - minX) * scale);
  const mapH = Math.ceil((maxZ - minZ) * scale);
  const W = padL + mapW + 330;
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

  const sp1 = route.legalSplits[0];
  const sp2 = route.legalSplits[1];
  const sp1Branch = new Set(sp1?.branchEdgeIds ?? []);
  const sp2Branch = new Set(sp2?.branchEdgeIds ?? []);

  // Draw ground cutouts first, then sunken/ground edges, then elevated overpass & drawbridge on top.
  const cutoutPolys = (def.groundCutouts ?? []).map(poly =>
    `<polygon points="${pts(poly)}" fill="#bae6fd" fill-opacity="0.45" stroke="#0284c7" stroke-width="1" stroke-dasharray="4 3"/>`
  ).join('\n');

  const blockedPolys = route.junctions.flatMap(j => j.blockedArms.map(a => {
    const dx = a.dirXZ[0], dz = a.dirXZ[1];
    const rx = -dz, rz = dx;
    const hw = a.width * 0.5;
    const ox = a.origin[0], oz = a.origin[2];
    const ex = ox + dx * a.visualLength, ez = oz + dz * a.visualLength;
    const poly = [
      [ox - rx * hw, oz - rz * hw],
      [ex - rx * hw, ez - rz * hw],
      [ex + rx * hw, ez + rz * hw],
      [ox + rx * hw, oz + rz * hw],
    ];
    return `<polygon points="${pts(poly)}" fill="#cbd5e1" fill-opacity="0.7" stroke="#64748b" stroke-width="1" stroke-dasharray="3 2"/>`;
  })).join('\n');

  const elevatedIds = new Set([...sp2Branch, 's5DrawbridgeJump']);
  const orderedEdges = [
    ...route.compiledEdges.filter(e => !elevatedIds.has(e.id)),
    ...route.compiledEdges.filter(e => elevatedIds.has(e.id)),
  ];

  const edgePolys = orderedEdges.map(e => {
    let fill = '#334155';
    let opacity = '0.92';
    if (e.id === 's5DrawbridgeJump') fill = '#e11d48';
    else if (e.id === 'canalUnderpass' || e.id === 's6CanalReturn') fill = '#0284c7';
    else if (sp2Branch.has(e.id)) { fill = '#f59e0b'; opacity = '0.80'; }
    else if (sp1Branch.has(e.id)) { fill = '#14b8a6'; opacity = '0.85'; }
    else if (e.id === 'marketArcade') fill = '#ea580c';
    return `<polygon points="${edgeRibbon(e)}" fill="${fill}" fill-opacity="${opacity}" stroke="#0f172a" stroke-width="1"/>`;
  }).join('\n');

  const juncPolys = route.junctions.map(j =>
    `<polygon points="${pts(j.boundary.map(b => [b.x, b.z]))}" fill="#64748b" stroke="#0f172a" stroke-width="1"/>
     <circle cx="${sx(j.cx)}" cy="${sy(j.cz)}" r="7" fill="#fef3c7" stroke="#d97706" stroke-width="2"/>
     <text x="${(Number(sx(j.cx)) + 11).toFixed(1)}" y="${(Number(sy(j.cz)) + 4).toFixed(1)}" font-size="9.5" font-weight="700" fill="#92400e">${j.id}</text>`
  ).join('\n');

  const sec = { x: 0, z: 0, tx: 0, tz: 1 };
  route.sampleAt(route.startS, sec);

  const legendX = padL + mapW + 24;
  const legend = `
  <g transform="translate(${legendX}, ${padT})">
    <text x="0" y="14" font-size="13" font-weight="800" fill="#0f172a">Legend &amp; Key Metrics</text>
    <rect x="0" y="28" width="14" height="10" fill="#334155"/><text x="20" y="37" font-size="11" fill="#334155">Old-Town Street Grid (y = 0 m)</text>
    <rect x="0" y="46" width="14" height="10" fill="#ea580c"/><text x="20" y="55" font-size="11" fill="#c2410c">S2 marketArcade (11.5 m, main)</text>
    <rect x="0" y="64" width="14" height="10" fill="#14b8a6"/><text x="20" y="73" font-size="11" fill="#0f766e">S2 canalEmbankment (14.0 m, branch)</text>
    <rect x="0" y="82" width="14" height="10" fill="#0284c7"/><text x="20" y="91" font-size="11" fill="#0369a1">S4 Underpass (-4.5 m) &amp; S6 Quay (-3.5 m)</text>
    <rect x="0" y="100" width="14" height="10" fill="#f59e0b"/><text x="20" y="109" font-size="11" fill="#b45309">S4 canalOverpass (11.5 m, +9.0 m)</text>
    <rect x="0" y="118" width="14" height="10" fill="#e11d48"/><text x="20" y="127" font-size="11" fill="#be123c">S5 Drawbridge Hop (+5.2 m over S6)</text>
    <rect x="0" y="136" width="14" height="10" fill="#cbd5e1" stroke="#64748b"/><text x="20" y="145" font-size="11" fill="#475569">Blocked Side Streets (${blockedCount} arms)</text>
    <text x="0" y="174" font-size="11" fill="#475569">Sharp turns: ${sharpCount} (${sharpPctL.toFixed(1)}% L / ${sharpPctR.toFixed(1)}% R)</text>
    <text x="0" y="192" font-size="11" fill="#475569">Wide share (&gt;=17.5 m): ${widePct.toFixed(1)}% (&lt;= 28%)</text>
    <text x="0" y="210" font-size="11" fill="#475569">Elevation: -4.5 m → +9.0 m (13.5 m)</text>
    <text x="0" y="228" font-size="11" fill="#475569">S4 Braid headroom: ${s4Head.toFixed(2)} m</text>
    <text x="0" y="246" font-size="11" fill="#475569">S5/S6 Quay headroom: ${s5s6Head.toFixed(2)} m</text>
    <text x="0" y="264" font-size="11" fill="#475569">marketSplit: ${sp1.mainLength.toFixed(1)} vs ${sp1.branchLength.toFixed(1)} m</text>
    <text x="0" y="282" font-size="11" fill="#475569">canalSplit: ${sp2.mainLength.toFixed(1)} vs ${sp2.branchLength.toFixed(1)} m</text>
  </g>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="background:#f8fafc;font-family:system-ui,sans-serif">
  <text x="${padL}" y="30" font-size="20" font-weight="800" fill="#0f172a">Sakuragi Old Town &amp; Canal (c7-sakuragi-canal) — Greybox Plan</text>
  <text x="${padL}" y="48" font-size="12" fill="#475569">Main lap: ${route.length.toFixed(1)} m · 2 legalSplits (marketSplit &amp; 3D canalSplit) · ${blockedCount} blockedArms · -4.5 to +9.0 m</text>
  ${cutoutPolys}
  ${blockedPolys}
  ${edgePolys}
  ${juncPolys}
  <circle cx="${sx(sec.x)}" cy="${sy(sec.z)}" r="7" fill="#facc15" stroke="#0f172a" stroke-width="2"/>
  <text x="${(Number(sx(sec.x)) + 11).toFixed(1)}" y="${(Number(sy(sec.z)) + 4).toFixed(1)}" font-size="10" font-weight="800" fill="#0f172a">START s=${route.startS}</text>
  ${legend}
</svg>`;
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
