// Shared browser/Three.js helpers for per-circuit art kits (C2–C8).
// Consolidates atlas caches, Harbour structure material shader wiring, curve-sign sampling,
// and braking-board/chevron emission without changing placement, PRNG use, or shader output.
import * as THREE from 'three';
import type { CompiledEdge, NetworkRoute } from '../track/NetworkRoute';
import type { CityBatches } from './cityKit';
import { edgeFrame } from './cityPlanning';
import { headingOf } from './circuitClearance';
import type { Harbour } from './harbourArt';
import { RENDER } from './renderConfig';
import { emitBrakingBoard, emitCornerChevron, emitDoubleCornerChevron } from './streetscape';
import { harbourBlankTileColorChunk, URR_NORMAL_BUMP_CHUNK, URR_SURFACE_GLSL_COMMON } from './surfaceShader';

/** Signed turn direction at distance `u` along a compiled edge (centre-frame tangent cross product). */
export function edgeCurveSign(
  e: CompiledEdge,
  u: number,
  halfSpan = 2.5,
  crossThreshold = 0.008,
): 1 | -1 | 0 {
  const f0 = edgeFrame(e, Math.max(0, u - halfSpan), 0, 0);
  const f1 = edgeFrame(e, Math.min(e.length, u + halfSpan), 0, 0);
  const cross = f0.tx * f1.tz - f0.tz * f1.tx;
  if (Math.abs(cross) < crossThreshold) return 0;
  return cross > 0 ? 1 : -1;
}

export interface AtlasCacheOptions {
  /** Separator used to derive the atlas cache key from tile labels. */
  keySeparator?: string;
  /** Optional tile-count guard (with error label/limit). */
  maxTiles?: number;
  maxTilesLabel?: string;
  /** Texture anisotropy (default 8). */
  anisotropy?: number;
  /** Optional canvas pre-fill colour. */
  fillBackground?: string;
  /** Clip each tile to its 512x256 cell. */
  clipTiles?: boolean;
  /** Use ctx.setTransform per tile instead of translate (no save/restore). */
  useSetTransform?: boolean;
  /** Force `map.needsUpdate = true` after canvas upload. */
  needsUpdate?: boolean;
}

export interface AtlasLease {
  map: THREE.CanvasTexture;
  release: () => void;
}

/**
 * Builds a reference-counted canvas texture atlas cache (2048 px wide, 4 columns of 512x256 tiles).
 * Returns `null` in headless Node environments so tests stay DOM-free.
 */
export function createAtlasCache<T = CanvasRenderingContext2D>(
  build: (ctx: T, label: string) => void,
  rows: (tileCount: number) => number,
  options: AtlasCacheOptions = {},
): (tiles: readonly string[]) => AtlasLease | null {
  const {
    keySeparator = '\0',
    maxTiles,
    maxTilesLabel = 'Circuit',
    anisotropy = 8,
    fillBackground,
    clipTiles = false,
    useSetTransform = false,
    needsUpdate = false,
  } = options;

  interface Entry { map: THREE.CanvasTexture; refs: number }
  const cache = new Map<string, Entry>();

  function makeRelease(key: string): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const entry = cache.get(key);
      if (!entry) return;
      if (--entry.refs > 0) return;
      entry.map.dispose();
      cache.delete(key);
    };
  }

  return (tiles: readonly string[]): AtlasLease | null => {
    if (typeof document === 'undefined') return null;
    if (maxTiles !== undefined && tiles.length > maxTiles) {
      throw new Error(`${maxTilesLabel} art atlas exceeded ${maxTiles} tiles (${tiles.length})`);
    }
    const key = tiles.join(keySeparator);
    let entry = cache.get(key);
    if (!entry) {
      const canvas = document.createElement('canvas');
      canvas.width = 2048;
      canvas.height = rows(tiles.length) * 256;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      if (fillBackground) {
        ctx.fillStyle = fillBackground;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      tiles.forEach((label, i) => {
        if (useSetTransform) {
          if (clipTiles) {
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, (i % 4) * 512, Math.floor(i / 4) * 256);
            ctx.beginPath();
            ctx.rect(0, 0, 512, 256);
            ctx.clip();
            build(ctx as unknown as T, label);
            ctx.restore();
          } else {
            ctx.setTransform(1, 0, 0, 1, (i % 4) * 512, Math.floor(i / 4) * 256);
            build(ctx as unknown as T, label);
          }
        } else {
          ctx.save();
          ctx.translate((i % 4) * 512, Math.floor(i / 4) * 256);
          if (clipTiles) {
            ctx.beginPath();
            ctx.rect(0, 0, 512, 256);
            ctx.clip();
          }
          build(ctx as unknown as T, label);
          ctx.restore();
        }
      });
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = anisotropy;
      if (needsUpdate) map.needsUpdate = true;
      entry = { map, refs: 0 };
      cache.set(key, entry);
    }
    entry.refs++;
    return { map: entry.map, release: makeRelease(key) };
  };
}

export interface FinishHarbourMeshOptions {
  name: string;
  low: boolean;
  acquireAtlas: (tiles: readonly string[]) => AtlasLease | null;
  atlasRows: (tileCount: number) => number;
  /** Prefix for `customProgramCacheKey`; helper appends `-${atlasRows}-${low ? 'l' : 'h'}`. */
  cacheKeyPrefix: string;
  theme: 'kurogane' | 'minato' | 'arashi' | 'yotsuba' | 'tatsumi' | 'sakuragi' | 'kazan';
  uvVar: string;
  posVar: string;
  normVar: string;
  /** Optional extra vertex declarations prepended before `attribute vec2 pbr;`. */
  extraVertexDecl?: string;
  /** Optional extra vertex assignments inserted inside `begin_vertex`. */
  extraVertexAssign?: string;
  /** Optional extra fragment declarations prepended before `uniform float uNightGlow;`. */
  extraFragmentDecl?: string;
  roughLine: string;
  metalLine: string;
  /** Replacement body after `#include <emissivemap_fragment>`. */
  emissive: (atlasRows: number) => string;
  /** Optional replacement body after `#include <lights_fragment_end>`. */
  lights?: (atlasRows: number) => string;
  finishOptions?: { constantBlankUV?: boolean };
  /** Store tile list on `geometry.userData.tiles` (all kits except Kurogane). */
  storeTiles?: boolean;
  /** Optional geometry post-processing before material setup (e.g. Arashi bore baking). */
  prepareGeometry?: (geometry: THREE.BufferGeometry) => void;
  castShadow?: boolean;
  /** Attach `mesh.userData.lookUniforms = { uNightGlow }`. */
  exposeLookUniforms?: boolean;
  /** Keep `uNightGlow` synced in `onBeforeRender` (all kits except Tatsumi). */
  syncOnBeforeRender?: boolean;
}

/** Shared `Harbour.finish()` → atlas UV remap → PBR `MeshStandardMaterial` + shader injection wiring. */
export function finishHarbourMesh(h: Harbour, opts: FinishHarbourMeshOptions): THREE.Mesh {
  const data = h.finish(opts.finishOptions);
  if (opts.storeTiles !== false) data.geometry.userData.tiles = data.tiles;
  if (opts.prepareGeometry) opts.prepareGeometry(data.geometry);

  const atlas = opts.acquireAtlas(data.tiles);
  const atlasRows = opts.atlasRows(data.tiles.length);
  if (atlasRows !== 8) {
    const uv = data.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - ((1 - uv.getY(i)) * 8) / atlasRows);
  }

  const lookUniforms = { uNightGlow: { value: RENDER.nightGlow } };
  const structMat = new THREE.MeshStandardMaterial({
    ...(atlas ? { map: atlas.map } : {}),
    vertexColors: true,
    roughness: 1.0,
    metalness: 1.0,
  });
  if (atlas) structMat.addEventListener('dispose', atlas.release);

  const { uvVar, posVar, normVar, low } = opts;
  structMat.customProgramCacheKey = () => `${opts.cacheKeyPrefix}-${atlasRows}-${low ? 'l' : 'h'}`;
  structMat.onBeforeCompile = shader => {
    shader.uniforms.uNightGlow = lookUniforms.uNightGlow;
    shader.vertexShader =
      (opts.extraVertexDecl ?? '') +
      'attribute vec2 pbr;\nvarying vec2 vPbr;\n' +
      `varying vec2 ${uvVar};\nvarying vec3 ${posVar};\nvarying vec3 ${normVar};\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\n        ${opts.extraVertexAssign ?? ''}vPbr = pbr;\n        ${uvVar} = uv;\n        ${posVar} = (modelMatrix * vec4(transformed, 1.0)).xyz;\n        ${normVar} = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader =
      (opts.extraFragmentDecl ?? '') +
      'uniform float uNightGlow;\nvarying vec2 vPbr;\n' +
      `varying vec2 ${uvVar};\nvarying vec3 ${posVar};\nvarying vec3 ${normVar};\n` +
      shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + URR_SURFACE_GLSL_COMMON)
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\n' +
            harbourBlankTileColorChunk({
              uvVar,
              posVar,
              normVar,
              blankVMin: 1 - 1 / atlasRows,
              theme: opts.theme,
              low,
            }),
        )
        .replace('#include <normal_fragment_maps>', URR_NORMAL_BUMP_CHUNK)
        .replace('#include <emissivemap_fragment>', opts.emissive(atlasRows))
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + opts.roughLine)
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + opts.metalLine);
    if (opts.lights) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        opts.lights(atlasRows),
      );
    }
  };

  const mesh = new THREE.Mesh(data.geometry, structMat);
  mesh.name = opts.name;
  mesh.userData.disposeMaterial = true;
  if (opts.exposeLookUniforms) mesh.userData.lookUniforms = lookUniforms;
  mesh.castShadow = opts.castShadow ?? !low;
  mesh.receiveShadow = true;
  if (opts.syncOnBeforeRender !== false) {
    mesh.onBeforeRender = () => {
      lookUniforms.uNightGlow.value = RENDER.nightGlow;
    };
  }
  return mesh;
}

export interface CircuitBoardSpec {
  edgeId: string;
  /** Explicit distance or solver from the edge (e.g. `e => e.length - 122`). */
  u: number | ((edge: CompiledEdge) => number);
  side: -1 | 1;
  distance: 150 | 75;
}

export interface CircuitChevronSpec {
  edgeId: string;
  startU: number;
  endU: (edge: CompiledEdge) => number;
  /** Inclusive end bound (default false). */
  includeEnd?: boolean;
  framePad?: number;
  skip?: (edge: CompiledEdge, u: number, f: ReturnType<typeof edgeFrame>) => boolean;
  /** Returns lateral offset/y placement, or null to skip this station. */
  place: (f: ReturnType<typeof edgeFrame>, edgeId: string, u: number) => { extra: number; y: number } | null;
  double?: (edgeId: string, u: number) => boolean;
  color: (sign: 1 | -1) => number;
}

export interface CircuitBrakingAndChevronOptions {
  boards: readonly CircuitBoardSpec[];
  /** Clamp board `u` into `[2, edge.length - 2]` before sampling. */
  clampBoardU?: boolean;
  boardPlace: (f: ReturnType<typeof edgeFrame>) => { extra: number; y: number };
  chevrons: readonly CircuitChevronSpec[];
  step: (low: boolean) => number;
  edgeHalfSpan?: number;
  edgeCrossThreshold?: number;
}

/** Emits authored braking countdown boards followed by directional corner chevrons. */
export function emitElevatedBrakingBoardsAndChevrons(
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
  opts: CircuitBrakingAndChevronOptions,
): void {
  for (const spec of opts.boards) {
    const edge = route.edgeById(spec.edgeId);
    if (!edge) continue;
    const rawU = typeof spec.u === 'function' ? spec.u(edge) : spec.u;
    const cu = opts.clampBoardU ? Math.max(2, Math.min(edge.length - 2, rawU)) : rawU;
    const f = edgeFrame(edge, cu, 0, 0);
    const placement = opts.boardPlace(f);
    const lat = spec.side * ((spec.side < 0 ? f.leftOuter : f.rightOuter) + placement.extra);
    emitBrakingBoard(
      batches,
      f.x + f.rx * lat,
      placement.y,
      f.z + f.rz * lat,
      headingOf(f.tx, f.tz),
      spec.distance,
    );
  }

  const step = opts.step(low);
  for (const spec of opts.chevrons) {
    const e = route.edgeById(spec.edgeId);
    if (!e) continue;
    const endU = spec.endU(e);
    const pad = spec.framePad ?? 0.25;
    for (let u = spec.startU; spec.includeEnd ? u <= endU : u < endU; u += step) {
      const sign = edgeCurveSign(e, u, opts.edgeHalfSpan, opts.edgeCrossThreshold);
      if (sign === 0) continue;
      const f = edgeFrame(e, u, pad, pad);
      if (spec.skip && spec.skip(e, u, f)) continue;
      const placement = spec.place(f, spec.edgeId, u);
      if (!placement) continue;
      const outside: -1 | 1 = sign > 0 ? -1 : 1;
      const lat = outside * ((outside < 0 ? f.leftOuter : f.rightOuter) + placement.extra);
      const emit = spec.double?.(spec.edgeId, u) ? emitDoubleCornerChevron : emitCornerChevron;
      emit(
        batches,
        f.x + f.rx * lat,
        placement.y,
        f.z + f.rz * lat,
        headingOf(f.tx, f.tz),
        sign,
        spec.color(sign),
      );
    }
  }
}
