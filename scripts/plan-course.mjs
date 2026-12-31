// Unified validator / plan generator for any registered NetworkRoute circuit.
// Imports the track definition through Vite's SSR loader from src/tracks/registry.ts, compiles
// NetworkRoute + routeValidator, prints clearance/elevation/corner/crest metrics, and optionally
// writes a generic plan.svg.
//
// Usage:
//   node scripts/plan-course.mjs --track=c1-shinkai-bay
//   node scripts/plan-course.mjs --track=c8-kazan-steelworks --svg=docs/tracks/city-circuit-8/plan.svg
//   node scripts/plan-course.mjs --track=c9-next-circuit --svg
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

const failures = [];
function check(ok, message) {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${message}`);
  if (!ok) failures.push(message);
}

function parseArgs(argv) {
  const args = { track: undefined, svg: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--track') args.track = argv[++i];
    else if (a.startsWith('--track=')) args.track = a.slice('--track='.length);
    else if (a === '--svg') args.svg = 'plan.svg';
    else if (a.startsWith('--svg=')) args.svg = a.slice('--svg='.length);
    else if (a === '--out') args.svg = argv[++i];
    else if (a.startsWith('--out=')) args.svg = a.slice('--out='.length);
    else if (a === '--help' || a === '-h') args.help = true;
  }
  return args;
}

function pointInPolyXZ(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1];
    const xj = poly[j][0], zj = poly[j][1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function segsProperlyIntersect2D(a, b, c, d) {
  const cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = cross(a, b, c), d2 = cross(a, b, d);
  const d3 = cross(c, d, a), d4 = cross(c, d, b);
  return ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9))
    && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9));
}

function polygonArea2D(poly) {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum) * 0.5;
}

function validateCutouts(route, def) {
  const cutouts = def.groundCutouts ?? [];
  let selfIntersect = false;
  let degenerate = false;
  for (const poly of cutouts) {
    if (poly.length < 3 || polygonArea2D(poly) <= 1e-3) {
      degenerate = true;
      continue;
    }
    for (let i = 0; i < poly.length; i++) {
      for (let j = i + 2; j < poly.length; j++) {
        if (i === 0 && j === poly.length - 1) continue;
        if (segsProperlyIntersect2D(poly[i], poly[(i + 1) % poly.length], poly[j], poly[(j + 1) % poly.length])) {
          selfIntersect = true;
        }
      }
    }
  }
  let coveredSunken = 0;
  let uncoveredSunken = 0;
  let overpassCrossings = 0;
  for (const e of route.compiledEdges) {
    for (let i = 0; i < e.sampleCount; i++) {
      const y = e.py[i];
      const inAny = cutouts.some(poly => pointInPolyXZ(e.px[i], e.pz[i], poly));
      if (y < -0.15) {
        if (inAny) coveredSunken++;
        else uncoveredSunken++;
      }
      if (y > 0.5 && inAny) overpassCrossings++;
    }
  }
  return { cutouts, selfIntersect, degenerate, coveredSunken, uncoveredSunken, overpassCrossings };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('Usage: node scripts/plan-course.mjs --track=<id> [--svg[=<path>]]');
    return;
  }

  const vite = await createServer({ root: ROOT, logLevel: 'error', server: { middlewareMode: true } });
  try {
    const { NetworkRoute, } = await vite.ssrLoadModule('/src/track/NetworkRoute.ts');
    const { createSection } = await vite.ssrLoadModule('/src/track/route.ts');
    const { TRACKS, getTrackDef } = await vite.ssrLoadModule('/src/tracks/registry.ts');

    const trackId = args.track;
    if (!trackId) {
      const networkIds = TRACKS.filter(t => t.build() instanceof NetworkRoute).map(t => t.id);
      console.error('Missing --track=<id>.');
      console.error(`Network track ids: ${networkIds.join(', ')}`);
      process.exitCode = 1;
      return;
    }
    const reg = getTrackDef(trackId);
    const built = reg.build();
    if (!(built instanceof NetworkRoute)) {
      console.error(`Track "${trackId}" is not a NetworkRoute (got ${built.constructor?.name ?? typeof built}).`);
      process.exitCode = 1;
      return;
    }
    const route = built;
    const def = route.definition;
    const v = route.validation;
    const sec = createSection();

    let minY = Infinity, maxY = -Infinity;
    for (const e of route.compiledEdges) {
      for (let i = 0; i < e.sampleCount; i++) {
        minY = Math.min(minY, e.py[i]);
        maxY = Math.max(maxY, e.py[i]);
      }
    }

    let sharpCount = 0;
    let minRadius = Infinity;
    let sharpL = 0, sharpR = 0;
    let allL = 0, allR = 0;
    for (const occ of route.occurrences) {
      const e = route.edgeById(occ.edgeId);
      for (const seg of e.definition.plan) {
        if (seg.kind !== 'arc') continue;
        minRadius = Math.min(minRadius, seg.radius);
        const deg = (Math.abs(seg.sweep) * 180) / Math.PI;
        if (seg.sweep < 0) allL += deg; else allR += deg;
        if (seg.radius <= 85) {
          sharpCount++;
          if (seg.sweep < 0) sharpL += deg; else sharpR += deg;
        }
      }
    }
    const sharpTotal = sharpL + sharpR;
    const allTotal = allL + allR;
    const sharpPctL = sharpTotal ? (100 * sharpL) / sharpTotal : 0;
    const sharpPctR = sharpTotal ? (100 * sharpR) / sharpTotal : 0;
    const allPctL = allTotal ? (100 * allL) / allTotal : 0;

    let wideLen = 0;
    let narrowLen = 0;
    const stepS = 2;
    for (let s = 0; s < route.length; s += stepS) {
      route.sampleAt(s, sec);
      const w = sec.leftWidth + sec.rightWidth;
      if (w >= 17.5 - 1e-6) wideLen += stepS;
      if (w <= 12.5 + 1e-6) narrowLen += stepS;
    }
    const widePct = (100 * wideLen) / route.length;
    const narrowPct = (100 * narrowLen) / route.length;
    const cut = validateCutouts(route, def);

    console.log(`=== ${reg.name.toUpperCase()} (${trackId}) ===`);
    console.log(`Lap length:   ${route.length.toFixed(2)} m over ${route.occurrences.length} race edges (${def.edges.length} physical edges)`);
    console.log(`Start line:   s = ${route.startS} m`);
    console.log(`Elevation:    ${minY.toFixed(2)} m .. +${maxY.toFixed(2)} m (${(maxY - minY).toFixed(2)} m range)`);
    console.log(`Corners:      ${sharpCount} sharp (R <= 85 m, min R = ${Number.isFinite(minRadius) ? minRadius : 'n/a'} m) -> ${sharpPctL.toFixed(1)}% L / ${sharpPctR.toFixed(1)}% R (all arcs: ${allPctL.toFixed(1)}% L)`);
    console.log(`Width share:  wide (>= 17.5 m) ${wideLen.toFixed(0)} m (${widePct.toFixed(1)}%), narrow (<= 12.5 m) ${narrowLen.toFixed(0)} m (${narrowPct.toFixed(1)}%)`);
    console.log(`Clearance:    min surface ${v.minSurfaceClearance.toFixed(3)} m, min headroom ${v.minHeadroom.toFixed(3)} m`);
    console.log(`Seams:        max gap ${(v.maxSeamGap * 1000).toFixed(4)} mm, max vertical step ${(v.maxSeamVerticalStep * 1000).toFixed(4)} mm`);
    console.log(`Crests:       ${JSON.stringify(v.crests.map(c => ({ edge: c.edgeId, R: c.radius, launch: +c.launchSpeed.toFixed(2), jump: c.flaggedJump })))}`);
    console.log(`Warnings:     ${v.warnings.length ? v.warnings.join(' | ') : 'none'}`);

    console.log('\n=== CHECKS ===');
    check(reg.build().length === route.length, `registry builds the same route (${reg.name}, ${reg.defaultLook ?? 'default'} / ${reg.biome ?? 'biome'}, ${reg.defaultLaps} laps)`);
    check(v.maxSeamGap <= 0.001, `max seam gap ${(v.maxSeamGap * 1000).toFixed(4)} mm <= 1 mm`);
    check(v.maxSeamVerticalStep <= 0.001, `max seam vertical step ${(v.maxSeamVerticalStep * 1000).toFixed(4)} mm <= 1 mm`);
    check(v.warnings.length === 0, 'no validator warnings');
    check(route.startS >= 0 && route.startS < route.length, `startS ${route.startS} in [0, ${route.length.toFixed(1)})`);

    for (const j of route.junctions) {
      console.log(`  Junction ${j.id}: ${j.internalViaEdgeIds.length} internal via edge(s)`);
    }
    for (const split of route.legalSplits) {
      console.log(`  Legal split "${split.id}": main=${split.mainLength.toFixed(2)} m vs branch=${split.branchLength.toFixed(2)} m (delta ${(split.branchLength - split.mainLength).toFixed(2)} m)`);
    }
    if (route.junctions.length === 0 && route.legalSplits.length === 0) {
      console.log('  Junctions/splits: none');
    }
    if (def.groundCutouts?.length) {
      check(!cut.selfIntersect && !cut.degenerate,
        `groundCutouts geometry valid (${cut.cutouts.length} simple non-degenerate polygon(s); sunken covered=${cut.coveredSunken}, ramp/lip outside=${cut.uncoveredSunken}, overpass crossings=${cut.overpassCrossings})`);
    }

    console.log('\n=== OCCURRENCES ===');
    for (const occ of route.occurrences) {
      console.log(`  C${String(occ.occurrence).padEnd(2)} ${occ.edgeId.padEnd(18)} s = [${occ.startS.toFixed(1).padStart(7)}, ${occ.endS.toFixed(1).padStart(7)}]  ${occ.length.toFixed(2).padStart(7)} m`);
    }

    if (args.svg) {
      const outSvg = resolve(ROOT, args.svg);
      const svg = buildSvg(route, def, createSection, {
        title: reg.name,
        trackId,
        minY,
        maxY,
        sharpCount,
        sharpPctL,
        sharpPctR,
        widePct,
      });
      mkdirSync(dirname(outSvg), { recursive: true });
      writeFileSync(outSvg, svg, 'utf8');
      console.log(`\nWrote ${outSvg} (${svg.length} bytes)`);
    }
  } finally {
    await vite.close();
  }
  if (failures.length) {
    console.error(`\n${failures.length} check(s) failed:\n- ${failures.join('\n- ')}`);
    process.exit(1);
  }
  console.log('\nAll checks passed.');
}

function buildSvg(route, def, createSection, stats) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const e of route.compiledEdges) {
    for (let i = 0; i < e.sampleCount; i++) {
      minX = Math.min(minX, e.px[i]);
      maxX = Math.max(maxX, e.px[i]);
      minZ = Math.min(minZ, e.pz[i]);
      maxZ = Math.max(maxZ, e.pz[i]);
    }
  }
  for (const poly of def.groundCutouts ?? []) {
    for (const [x, z] of poly) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    }
  }
  minX -= 65; maxX += 65; minZ -= 65; maxZ += 65;
  const targetSpan = 960;
  const scale = targetSpan / Math.max(maxX - minX, maxZ - minZ);
  const padL = 36, padT = 68;
  const mapW = Math.ceil((maxX - minX) * scale);
  const mapH = Math.ceil((maxZ - minZ) * scale);
  const W = padL + mapW + 320;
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

  const cutoutPolys = (def.groundCutouts ?? []).map(poly =>
    `<polygon points="${pts(poly)}" fill="#cbd5e1" fill-opacity="0.55" stroke="#475569" stroke-width="1.5" stroke-dasharray="6,4"/>`
  ).join('\n');
  const branchSet = new Set(route.legalSplits.flatMap(s => s.branchEdgeIds));
  const orderedEdges = [
    ...route.compiledEdges.filter(e => !e.jumps.length),
    ...route.compiledEdges.filter(e => e.jumps.length),
  ];
  const edgePolys = orderedEdges.map(e => {
    const isBranch = branchSet.has(e.id);
    const isTunnel = (e.definition.tunnels?.length ?? 0) > 0;
    const fill = isTunnel ? '#ea580c' : isBranch ? '#f97316' : e.jumps.length ? '#e11d48' : '#334155';
    return `<polygon points="${edgeRibbon(e)}" fill="${fill}" fill-opacity="${isBranch ? '0.82' : '0.92'}" stroke="#0f172a" stroke-width="1"/>`;
  }).join('\n');
  const juncPolys = route.junctions.map(j =>
    `<polygon points="${pts(j.boundary.map(b => [b.x, b.z]))}" fill="#64748b" stroke="#0f172a" stroke-width="1"/>
     <circle cx="${sx(j.cx)}" cy="${sy(j.cz)}" r="8" fill="#ffedd5" stroke="#c2410c" stroke-width="2"/>
     <text x="${(Number(sx(j.cx)) + 12).toFixed(1)}" y="${(Number(sy(j.cz)) + 4).toFixed(1)}" font-size="10" font-weight="700" fill="#9a3412">${j.id}</text>`
  ).join('\n');

  const sec = createSection();
  route.sampleAt(route.startS, sec);
  const legendX = padL + mapW + 24;
  const legend = `
  <g transform="translate(${legendX}, ${padT})">
    <text x="0" y="14" font-size="13" font-weight="800" fill="#0f172a">Legend &amp; Key Metrics</text>
    <rect x="0" y="28" width="14" height="10" fill="#334155"/><text x="20" y="37" font-size="11" fill="#334155">Main road</text>
    <rect x="0" y="46" width="14" height="10" fill="#f97316"/><text x="20" y="55" font-size="11" fill="#9a3412">Legal split branch</text>
    <rect x="0" y="64" width="14" height="10" fill="#e11d48"/><text x="20" y="73" font-size="11" fill="#be123c">Jump edge</text>
    <rect x="0" y="82" width="14" height="10" fill="#ea580c"/><text x="20" y="91" font-size="11" fill="#c2410c">Tunnel edge</text>
    <rect x="0" y="100" width="14" height="10" fill="#cbd5e1" stroke="#475569" stroke-dasharray="3,2"/><text x="20" y="109" font-size="11" fill="#475569">groundCutout</text>
    <text x="0" y="138" font-size="11" fill="#475569">Lap: ${route.length.toFixed(1)} m</text>
    <text x="0" y="156" font-size="11" fill="#475569">Sharp turns: ${stats.sharpCount} (${stats.sharpPctL.toFixed(1)}% L / ${stats.sharpPctR.toFixed(1)}% R)</text>
    <text x="0" y="174" font-size="11" fill="#475569">Elevation: ${stats.minY.toFixed(1)} m → +${stats.maxY.toFixed(1)} m (${(stats.maxY - stats.minY).toFixed(1)} m)</text>
    <text x="0" y="192" font-size="11" fill="#475569">Wide share (&gt;=17.5 m): ${stats.widePct.toFixed(1)}%</text>
    <text x="0" y="210" font-size="11" fill="#475569">Min clearance: ${route.validation.minSurfaceClearance.toFixed(2)} m</text>
    <text x="0" y="228" font-size="11" fill="#475569">Min headroom: ${route.validation.minHeadroom.toFixed(2)} m</text>
  </g>`;

  const escapeXml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="background:#f8fafc;font-family:system-ui,sans-serif">
  <text x="${padL}" y="30" font-size="20" font-weight="800" fill="#0f172a">${escapeXml(stats.title)} (${escapeXml(stats.trackId)}) — Plan</text>
  <text x="${padL}" y="48" font-size="12" fill="#475569">Main lap: ${route.length.toFixed(1)} m · ${route.occurrences.length} race edges · Elevation ${stats.minY.toFixed(1)} to +${stats.maxY.toFixed(1)} m</text>
  ${cutoutPolys}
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
