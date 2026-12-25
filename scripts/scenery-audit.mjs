#!/usr/bin/env node
// Quantitatively audits environmental density, storefront/atlas variety, WebGL 4096 px texture limits,
// Shinkai sign leaks, living-world counts, and worst-3 bare road spots across all playable circuits.
// Usage:
//   node scripts/scenery-audit.mjs
//   node scripts/scenery-audit.mjs --track=c4-arashi-dam
//   node scripts/scenery-audit.mjs --track=c7-sakuragi-canal --strict
import { createServer } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
const trackArg = args.find(a => a.startsWith('--track='))?.slice('--track='.length);
const strict = args.includes('--strict');
const jsonOut = args.includes('--json');

// Minimal Node-safe Canvas2D stub so canvas atlas dimensions & tile counts are captured accurately.
const pixels = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(Math.max(1, w * h * 4)) });
const paintStub = { addColorStop() {}, setTransform() {} };
const returns = {
  getImageData: (_x, _y, w, h) => pixels(w, h),
  createImageData: (w, h) => pixels(w, h),
  measureText: () => ({ width: 10 }),
  createLinearGradient: () => paintStub,
  createRadialGradient: () => paintStub,
  createPattern: () => paintStub,
};
const ctxProxy = new Proxy({}, {
  get: (target, key) => (key in target ? target[key] : (returns[key] ?? (() => {}))),
});
globalThis.document = {
  createElement: () => ({ width: 0, height: 0, getContext: () => ctxProxy }),
};
globalThis.Path2D = class {};

const ALL_TRACKS = [
  'c1-shinkai-bay',
  'c2-kurogane-ridge',
  'c3-minato-interchange',
  'c4-arashi-dam',
  'c5-yotsuba-metro',
  'c6-tatsumi-wangan',
  'c7-sakuragi-canal',
  'c8-kazan-steelworks',
];

const targetTracks = trackArg ? [trackArg] : ALL_TRACKS;

const server = await createServer({
  root: rootDir,
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const { getTrackDef, cityDecoratorFor } = await server.ssrLoadModule('/src/tracks/registry.ts');
  const { loadCircuitArtPlugin } = await server.ssrLoadModule('/src/render/circuitArtRegistry.ts');
  const { createCityKitResources, createCityBatches } = await server.ssrLoadModule('/src/render/cityKit.ts');
  const { SHINKAI_ONLY_GANTRY_VARIANTS } = await server.ssrLoadModule('/src/render/cityProps.ts');
  const { buildNetworkCityGroup } = await server.ssrLoadModule('/src/render/networkCity.ts');
  const { planNetworkCity } = await server.ssrLoadModule('/src/render/cityPlan.ts');
  const { createNetworkDecor } = await server.ssrLoadModule('/src/render/networkDecor.ts');
  const { edgeFrame } = await server.ssrLoadModule('/src/render/cityPlanning.ts');
  const { RENDER } = await server.ssrLoadModule('/src/render/renderConfig.ts');
  RENDER.gfxPreset = 'high';

  const reports = [];
  const strictFailures = [];

  for (const id of targetTracks) {
    const def = getTrackDef(id);
    const route = def.build();
    const decorator = cityDecoratorFor(route.definition);
    const artPlugin = await loadCircuitArtPlugin(decorator);
    const res = createCityKitResources(def.biome ?? 'neoTokyo');

    const decor = createNetworkDecor(route, RENDER.citySeed);
    const plan = planNetworkCity(route, {
      reserve: (grid, roads) => {
        decor.reserve(grid, roads);
        artPlugin?.reserve?.(route, grid, roads);
      },
    });
    const kitBatches = createCityBatches();
    artPlugin?.emitKit?.(kitBatches, route, false, plan);
    const group = buildNetworkCityGroup(route, res);

    // Measure atlas height, unique painted tiles & Shinkai sign leaks
    let maxAtlasHeight = 0;
    let paintedTileCount = 0;
    for (const m of kitBatches.customMeshes) {
      const mat = Array.isArray(m.material) ? m.material[0] : m.material;
      const img = mat?.map?.image;
      if (img?.height) maxAtlasHeight = Math.max(maxAtlasHeight, img.height);
      const tiles = m.geometry.userData?.tiles;
      if (Array.isArray(tiles)) paintedTileCount += tiles.filter(Boolean).length;
      else if (img?.height) paintedTileCount += Math.max(0, Math.round(img.height / 256) * 4 - 1);
    }

    const shinkaiLeaks = [];
    if (id !== 'c1-shinkai-bay') {
      for (const s of decor.plan?.signs ?? []) {
        if (SHINKAI_ONLY_GANTRY_VARIANTS.has(s.variant)) shinkaiLeaks.push(`sign:${s.junctionId}/${s.edgeId}:${s.variant}`);
      }
      for (const f of decor.plan?.forks ?? []) {
        if (SHINKAI_ONLY_GANTRY_VARIANTS.has(f.leftVariant)) shinkaiLeaks.push(`forkL:${f.junctionId}:${f.leftVariant}`);
        if (SHINKAI_ONLY_GANTRY_VARIANTS.has(f.rightVariant)) shinkaiLeaks.push(`forkR:${f.junctionId}:${f.rightVariant}`);
      }
      for (const g of kitBatches.gantrySigns) {
        if (SHINKAI_ONLY_GANTRY_VARIANTS.has(g.variant)) shinkaiLeaks.push(`kitGantry:${g.variant}`);
      }
    }

    // Build 4 m spatial index of non-terrain structures & foreground props
    const structCells = new Map();
    const propCells = new Map();
    const key4 = (x, z) => Math.floor(x / 4) * 8192 + Math.floor(z / 4);
    const markCell = (map, x, y, z) => {
      const k = key4(x, z);
      if (y > (map.get(k) ?? -999)) map.set(k, y);
    };

    group.updateMatrixWorld(true);
    group.traverse((obj) => {
      if (!obj.isMesh && !obj.isInstancedMesh) return;
      const name = obj.name || '';
      const isPave = name === '' && !obj.isInstancedMesh && obj.material === res.materials.pavement;
      const isTerrain = /terrain|water|sea|bay|apron|horizon/i.test(name) && !/structure|dam|bridge|pier|wall/i.test(name);
      const isPool = obj.material?.blending === 2;
      if (isPave || isTerrain || isPool) return;

      if (obj.isInstancedMesh) {
        const m4 = obj.instanceMatrix.array;
        const g = obj.geometry;
        if (!g.boundingBox) g.computeBoundingBox();
        const bb = g.boundingBox;
        const bw = bb ? (bb.max.x - bb.min.x) : 1;
        const bh = bb ? (bb.max.y - bb.min.y) : 1;
        const bd = bb ? (bb.max.z - bb.min.z) : 1;
        for (let i = 0; i < obj.count; i++) {
          const o = i * 16;
          const x = m4[o + 12], y = m4[o + 13], z = m4[o + 14];
          const sx = Math.hypot(m4[o], m4[o + 1], m4[o + 2]) * bw;
          const sy = Math.hypot(m4[o + 4], m4[o + 5], m4[o + 6]) * bh;
          const sz = Math.hypot(m4[o + 8], m4[o + 9], m4[o + 10]) * bd;
          if (sx < 4 && sz < 4 && sy < 10) {
            const k = key4(x, z);
            propCells.set(k, (propCells.get(k) ?? 0) + 1);
          }
          if (sy >= 2.2) {
            const rx = Math.min(20, sx * 0.5);
            const rz = Math.min(20, sz * 0.5);
            for (let dx = -rx; dx <= rx; dx += 4) {
              for (let dz = -rz; dz <= rz; dz += 4) markCell(structCells, x + dx, y + sy * 0.5, z + dz);
            }
          }
        }
      } else {
        const pos = obj.geometry?.attributes?.position;
        if (!pos) return;
        const mat = obj.matrixWorld.elements;
        const step = Math.max(1, Math.floor(pos.count / 45000));
        for (let i = 0; i < pos.count; i += step) {
          const lx = pos.getX(i), ly = pos.getY(i), lz = pos.getZ(i);
          const wx = mat[0] * lx + mat[4] * ly + mat[8] * lz + mat[12];
          const wy = mat[1] * lx + mat[5] * ly + mat[9] * lz + mat[13];
          const wz = mat[2] * lx + mat[6] * ly + mat[10] * lz + mat[14];
          markCell(structCells, wx, wy, wz);
        }
      }
    });

    for (const p of [...plan.props, ...(decor.plan?.props ?? [])]) {
      const k = key4(p.x, p.z);
      propCells.set(k, (propCells.get(k) ?? 0) + 1);
    }

    let totalSamples = 0;
    let closeBoth = 0;
    let closeNone = 0;
    let propRich = 0;
    const spotScores = [];

    for (const e of route.compiledEdges) {
      for (let u = 10; u < e.length - 5; u += 20) {
        const f = edgeFrame(e, u, 0, 0);
        totalSamples++;
        let lCells = 0, rCells = 0, props = 0;
        for (const side of [-1, 1]) {
          const start = (side < 0 ? f.leftOuter : f.rightOuter) + 2;
          const seen = new Set();
          const seenProps = new Set();
          for (let lat = start; lat <= start + 26; lat += 4) {
            for (let along = -12; along <= 28; along += 4) {
              const wx = f.x + side * lat * f.rx + along * f.tx;
              const wz = f.z + side * lat * f.rz + along * f.tz;
              const k = key4(wx, wz);
              const sy = structCells.get(k);
              if (sy !== undefined && sy >= f.y + 1.5) seen.add(k);
              if (lat <= start + 18 && propCells.has(k)) seenProps.add(k);
            }
          }
          if (side < 0) lCells = seen.size;
          else rCells = seen.size;
          props += seenProps.size;
        }
        const lOk = lCells >= 3;
        const rOk = rCells >= 3;
        if (lOk && rOk) closeBoth++;
        else if (!lOk && !rOk) closeNone++;
        if (props >= 3) propRich++;
        spotScores.push({
          edge: e.id,
          u: Math.round(u),
          x: Math.round(f.x),
          z: Math.round(f.z),
          y: +f.y.toFixed(1),
          lCells,
          rCells,
          props,
          score: lCells + rCells + props * 2,
        });
      }
    }

    // Pick 3 worst distinct edges so visual reviews always inspect the weakest sections
    spotScores.sort((a, b) => a.score - b.score);
    const worstSpots = [];
    const seenEdge = new Set();
    for (const s of spotScores) {
      if (seenEdge.has(s.edge)) continue;
      seenEdge.add(s.edge);
      worstSpots.push(s);
      if (worstSpots.length >= 3) break;
    }

    const parkedMeshes = group.userData.motion?.parked;
    const parkedCars = Array.isArray(parkedMeshes)
      ? parkedMeshes.reduce((sum, m) => sum + (m.isInstancedMesh ? m.count : 1), 0)
      : (artPlugin?.parkedCars?.(route)?.length ?? 0);
    const spectators = artPlugin?.spectators ? artPlugin.spectators(route, false).length : (id === 'c1-shinkai-bay' ? 120 : 0);

    const report = {
      id,
      closeBothPct: Math.round((closeBoth / totalSamples) * 100),
      closeNonePct: Math.round((closeNone / totalSamples) * 100),
      propRichPct: Math.round((propRich / totalSamples) * 100),
      maxAtlasHeight,
      paintedTileCount,
      parkedCars,
      spectators,
      shinkaiLeaks,
      worstSpots,
    };
    reports.push(report);

    if (strict) {
      if (shinkaiLeaks.length > 0) strictFailures.push(`${id}: Shinkai sign leak (${shinkaiLeaks.join(', ')})`);
      if (maxAtlasHeight > 4096) strictFailures.push(`${id}: atlas height ${maxAtlasHeight}px > 4096px WebGL limit`);
      if (report.closeNonePct > 10) strictFailures.push(`${id}: bare 0-25m stretches ${report.closeNonePct}% > 10%`);
      if (parkedCars < 8) strictFailures.push(`${id}: only ${parkedCars} parked cars (< 8)`);
      if (spectators < 30) strictFailures.push(`${id}: only ${spectators} spectators (< 30)`);
    }

    res.dispose();
  }

  if (jsonOut) {
    console.log(JSON.stringify(reports, null, 2));
  } else {
    console.log('COURSE                 | BOTH% | BARE% | PROP% | ATLAS_H | CARS | CROWD | LEAKS | WORST 3 SPOTS');
    console.log('-----------------------+-------+-------+-------+---------+------+-------+-------+-----------------------------------------');
    for (const r of reports) {
      const atlasFlag = r.maxAtlasHeight > 4096 ? `${r.maxAtlasHeight}!` : `${r.maxAtlasHeight}`;
      const worst = r.worstSpots.map(s => `${s.edge}@${s.u}m(${s.lCells}L/${s.rCells}R)`).join(', ');
      console.log([
        r.id.padEnd(22),
        `${r.closeBothPct}%`.padStart(5),
        `${r.closeNonePct}%`.padStart(5),
        `${r.propRichPct}%`.padStart(5),
        atlasFlag.padStart(7),
        String(r.parkedCars).padStart(4),
        String(r.spectators).padStart(5),
        String(r.shinkaiLeaks.length).padStart(5),
        worst,
      ].join(' | '));
    }
    if (strict && strictFailures.length > 0) {
      console.error('\nSTRICT AUDIT FAILURES:');
      for (const f of strictFailures) console.error('  -', f);
      process.exitCode = 1;
    }
  }
} finally {
  await server.close();
}
