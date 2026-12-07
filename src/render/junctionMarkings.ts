// M1: Junction Pavement Markings Kit (zebra crosswalks & lane turn arrows).
// C1a-3 (networkCityMesh.ts) already renders edge lines, lane dashes, double-yellow dividers and stop bars.
// This module supplies the missing instanced crosswalk and turn-arrow decals in +1 draw call (`batches.roadDecals`),
// strictly sub-bloom via `RENDER.markingBrightness`.
import * as THREE from 'three';
import { RENDER } from './renderConfig';
import type { CityBatches } from './cityKit';

export type RoadDecalVariant = 0 | 1 | 2 | 3 | 4;
export type LaneArrowKind = 'straight' | 'left' | 'right' | 'straightLeft';

/** Default vertical lift above road asphalt `y0` to prevent z-fighting. */
export const ROAD_DECAL_LIFT = 0.022;

const DECAL_QUADS: readonly (readonly [number, number])[] = [
  [0.0, 0.0],  // 0: Zebra crosswalk bars
  [0.25, 0.0], // 1: Straight arrow
  [0.5, 0.0],  // 2: Left turn arrow
  [0.75, 0.0], // 3: Right turn arrow
  [0.0, 0.5],  // 4: Straight + left split arrow (J2 fork)
] as const;

const ARROW_VARIANT: Record<LaneArrowKind, RoadDecalVariant> = {
  straight: 1,
  left: 2,
  right: 3,
  straightLeft: 4,
};

/** Creates a unit XZ plane geometry carrying per-instance `aVariant` (vec2 4×2 decal atlas tile). */
export function createRoadDecalGeometry(variants: RoadDecalVariant[]) {
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const data = new Float32Array(Math.max(1, variants.length) * 2);
  for (let i = 0; i < variants.length; i++) {
    const q = DECAL_QUADS[variants[i]];
    data[i * 2] = q[0];
    data[i * 2 + 1] = q[1];
  }
  geo.setAttribute('aVariant', new THREE.InstancedBufferAttribute(data, 2));
  return geo;
}

function drawHead(g: CanvasRenderingContext2D, tipX: number, tipY: number, dirX: number, dirY: number, size: number) {
  const px = -dirY;
  const py = dirX;
  const baseX = tipX - dirX * size;
  const baseY = tipY - dirY * size;
  g.beginPath();
  g.moveTo(tipX, tipY);
  g.lineTo(baseX + px * size * 0.72, baseY + py * size * 0.72);
  g.lineTo(baseX - px * size * 0.72, baseY - py * size * 0.72);
  g.closePath();
  g.fill();
}

function paintDecalTile(g: CanvasRenderingContext2D, ox: number, oy: number, s: number, variant: RoadDecalVariant) {
  g.save();
  g.fillStyle = '#f2f6fb';
  g.strokeStyle = '#f2f6fb';
  g.lineCap = 'butt';
  g.lineJoin = 'miter';

  if (variant === 0) {
    // Zebra crosswalk: 10 crisp parallel bars across X (0.5 m bar on 1.0 m pitch)
    const bars = 10;
    const step = s / bars;
    const barW = step * 0.52;
    const padY = s * 0.08;
    for (let i = 0; i < bars; i++) {
      g.fillRect(ox + i * step + (step - barW) * 0.5, oy + padY, barW, s - padY * 2);
    }
  } else if (variant === 1) {
    // Straight arrow pointing toward local +Z (top of canvas in UV orientation)
    const cx = ox + s * 0.5;
    g.fillRect(cx - s * 0.08, oy + s * 0.34, s * 0.16, s * 0.56);
    drawHead(g, cx, oy + s * 0.12, 0, -1, s * 0.28);
  } else if (variant === 2) {
    // Left turn arrow
    const cx = ox + s * 0.62;
    g.fillRect(cx - s * 0.08, oy + s * 0.42, s * 0.16, s * 0.48);
    g.fillRect(ox + s * 0.32, oy + s * 0.42, cx - (ox + s * 0.32) + s * 0.08, s * 0.16);
    drawHead(g, ox + s * 0.12, oy + s * 0.5, -1, 0, s * 0.26);
  } else if (variant === 3) {
    // Right turn arrow
    const cx = ox + s * 0.38;
    g.fillRect(cx - s * 0.08, oy + s * 0.42, s * 0.16, s * 0.48);
    g.fillRect(cx - s * 0.08, oy + s * 0.42, ox + s * 0.68 - (cx - s * 0.08), s * 0.16);
    drawHead(g, ox + s * 0.88, oy + s * 0.5, 1, 0, s * 0.26);
  } else {
    // Straight + Left split arrow (for J2 open fork)
    const cx = ox + s * 0.62;
    g.fillRect(cx - s * 0.07, oy + s * 0.32, s * 0.14, s * 0.58);
    drawHead(g, cx, oy + s * 0.12, 0, -1, s * 0.24);
    g.fillRect(ox + s * 0.3, oy + s * 0.52, cx - (ox + s * 0.3), s * 0.13);
    drawHead(g, ox + s * 0.12, oy + s * 0.585, -1, 0, s * 0.22);
  }
  g.restore();
}

function roadDecalAtlasTexture() {
  const tile = 128;
  const c = document.createElement('canvas');
  c.width = tile * 4;  // 512×256 (4×2 atlas)
  c.height = tile * 2;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, c.width, c.height);

  // Canvas Y=0 is top; WebGL flipY=true maps bottom row (oy=tile) to UV v=0..0.5, top row (oy=0) to v=0.5..1.0
  paintDecalTile(g, 0, tile, tile, 0);
  paintDecalTile(g, tile, tile, tile, 1);
  paintDecalTile(g, tile * 2, tile, tile, 2);
  paintDecalTile(g, tile * 3, tile, tile, 3);
  paintDecalTile(g, 0, 0, tile, 4);

  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function createRoadDecalMaterial() {
  const tex = roadDecalAtlasTexture();
  const uniforms = {
    uMarkingBright: { value: RENDER.markingBrightness },
  };
  const material = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aVariant;
        varying vec2 vDecalUv;`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vDecalUv = aVariant + vec2(0.002, 0.004) + uv * vec2(0.246, 0.492);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uMarkingBright;
        varying vec2 vDecalUv;`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          diffuseColor *= texture2D(map, vDecalUv);
        #endif`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb *= uMarkingBright;`,
      );
  };

  return {
    material,
    uniforms,
    dispose() {
      tex.dispose();
      material.dispose();
    },
  };
}

export type RoadDecalMaterial = ReturnType<typeof createRoadDecalMaterial>;

export function updateRoadDecalMaterial(decal: RoadDecalMaterial) {
  decal.uniforms.uMarkingBright.value = RENDER.markingBrightness;
}

/**
 * Emits a zebra crosswalk strip across a street mouth (`width` along local X, `depth` along local Z).
 * Sits flat at `y0 + 0.022 m` above the road asphalt.
 */
export function emitCrosswalk(
  out: CityBatches,
  x: number,
  y0: number,
  z: number,
  yaw: number,
  width: number,
  depth = 3.2,
) {
  out.roadDecals.push({
    x,
    y: y0 + ROAD_DECAL_LIFT,
    z,
    yaw,
    sx: width,
    sy: 1,
    sz: depth,
    variant: 0,
  });
}

/**
 * Emits a painted white lane turn arrow (`straight`, `left`, `right`, or `straightLeft`).
 * Points along local +Z (`(sin(yaw), cos(yaw))`). Sits flat at `y0 + 0.022 m`.
 */
export function emitLaneArrow(
  out: CityBatches,
  x: number,
  y0: number,
  z: number,
  yaw: number,
  kind: LaneArrowKind,
  width = 1.8,
  length = 3.8,
) {
  out.roadDecals.push({
    x,
    y: y0 + ROAD_DECAL_LIFT,
    z,
    yaw,
    sx: width,
    sy: 1,
    sz: length,
    variant: ARROW_VARIANT[kind],
  });
}
