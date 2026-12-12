// M1: Junction Pavement Markings Kit (zebra crosswalks & lane turn arrows).
// C1a-3 (networkCityMesh.ts) already renders edge lines, lane dashes, double-yellow dividers and stop bars.
// This module supplies the missing instanced crosswalk and turn-arrow decals in +1 draw call (`batches.roadDecals`),
// strictly sub-bloom via `RENDER.markingBrightness`.
import * as THREE from 'three';
import { RENDER } from './renderConfig';
import type { CityBatches } from './cityKit';

export type RoadDecalVariant = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;
export type LaneArrowKind = 'straight' | 'left' | 'right' | 'straightLeft' | 'straightRight';

/** Default vertical lift above road asphalt `y0` to prevent z-fighting. */
export const ROAD_DECAL_LIFT = 0.022;

const DECAL_QUADS: readonly (readonly [number, number])[] = [
  [0.0, 0.0],  // 0: Zebra crosswalk bars
  [0.25, 0.0], // 1: Straight arrow
  [0.5, 0.0],  // 2: Left turn arrow
  [0.75, 0.0], // 3: Right turn arrow
  [0.0, 0.5],  // 4: Straight + left split arrow (J2 fork)
  [0.25, 0.5], // 5: Straight + right split arrow (C1a-5)
  [0.5, 0.5], [0.75, 0.5], [0, 1], [0.25, 1], [0.5, 1], [0.75, 1],
] as const;

const ARROW_VARIANT: Record<LaneArrowKind, RoadDecalVariant> = {
  straight: 1,
  left: 2,
  right: 3,
  straightLeft: 4,
  straightRight: 5,
};

/** Creates a unit XZ plane geometry carrying per-instance `aVariant` (vec2 4×3 decal atlas tile). */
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

/** Fills a polygon given in tile units (0..1, canvas y down) inside the tile at (ox, oy) of size s. */
function fillTilePoly(g: CanvasRenderingContext2D, ox: number, oy: number, s: number, pts: readonly (readonly [number, number])[], mirror: boolean) {
  g.beginPath();
  pts.forEach(([x, y], i) => {
    const px = ox + (mirror ? 1 - x : x) * s;
    const py = oy + y * s;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  });
  g.closePath();
  g.fill();
}

// Arrow outlines in tile units, drawn as seen from above by a driver travelling up the tile (canvas y down).
// The decal maps tile-up to local +Z and tile-left to the driver's left (see emitLaneArrow).
const ARROW_STRAIGHT = [
  [0.5, 0.05], [0.71, 0.4], [0.56, 0.4], [0.56, 0.95], [0.44, 0.95], [0.44, 0.4], [0.29, 0.4],
] as const;
/** Turn arrow: stem from the bottom, elbow, head pointing left (mirrored for right). */
const ARROW_TURN = [
  [0.66, 0.95], [0.54, 0.95], [0.54, 0.5], [0.3, 0.5], [0.3, 0.62], [0.06, 0.44],
  [0.3, 0.26], [0.3, 0.38], [0.66, 0.38],
] as const;
/** Straight + turn: full stem with its head, and a branch leaving it to the left (mirrored for right). */
const ARROW_SPLIT_STEM = [
  [0.62, 0.05], [0.8, 0.36], [0.68, 0.36], [0.68, 0.95], [0.56, 0.95], [0.56, 0.36], [0.44, 0.36],
] as const;
const ARROW_SPLIT_BRANCH = [
  [0.58, 0.74], [0.3, 0.6], [0.3, 0.7], [0.07, 0.5], [0.3, 0.3], [0.3, 0.42], [0.58, 0.56],
] as const;

function paintDecalTile(g: CanvasRenderingContext2D, ox: number, oy: number, s: number, variant: RoadDecalVariant) {
  g.save();
  g.fillStyle = '#f2f6fb';
  g.strokeStyle = '#f2f6fb';
  g.lineCap = 'butt';
  g.lineJoin = 'miter';

  if (variant >= 6) {
    g.translate(ox,oy);
    g.lineWidth = 4;
    g.strokeRect(5,5,s-10,s-10);
    g.clearRect(13,s-12,s-26,12);
    g.font = 'italic 900 48px sans-serif';
    g.fillText(String(variant-5),13,49);
    for (let i=0;i<600;i++) g.clearRect((i*31)%s,(i*i*23+i*13)%s,1,1);
  } else if (variant === 0) {
    // Zebra crosswalk: 10 crisp parallel bars across X (0.5 m bar on 1.0 m pitch)
    const bars = 10;
    const step = s / bars;
    const barW = step * 0.52;
    const padY = s * 0.08;
    for (let i = 0; i < bars; i++) {
      g.fillRect(ox + i * step + (step - barW) * 0.5, oy + padY, barW, s - padY * 2);
    }
  } else if (variant === 1) {
    fillTilePoly(g, ox, oy, s, ARROW_STRAIGHT, false);
  } else if (variant === 2 || variant === 3) {
    fillTilePoly(g, ox, oy, s, ARROW_TURN, variant === 3);
  } else {
    const mirror = variant === 5;
    fillTilePoly(g, ox, oy, s, ARROW_SPLIT_STEM, mirror);
    fillTilePoly(g, ox, oy, s, ARROW_SPLIT_BRANCH, mirror);
  }
  g.restore();
}

function roadDecalAtlasTexture() {
  const tile = 128;
  const c = document.createElement('canvas');
  c.width = tile * 4;  // 512×384 (4×3 atlas)
  c.height = tile * 3;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, c.width, c.height);

  DECAL_QUADS.forEach(([u,v],i) => paintDecalTile(g,4*u*tile,(2-2*v)*tile,tile,i as RoadDecalVariant));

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
        vDecalUv = (aVariant + vec2(0.002, 0.004) + uv * vec2(0.246, 0.492)) * vec2(1., 2./3.);`,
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
 * Emits a painted white lane arrow (`straight`, `left`, `right`, `straightLeft` or `straightRight`).
 * Points along `(sin(yaw), cos(yaw))`, the lane's travel direction; `left` turns to the driver's left.
 * Sits flat at `y0 + 0.022 m`.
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
    // The atlas tile's "up" lands on local -Z of the unit decal plane (rotateX(-PI/2) maps uv v to -Z), so
    // turn the quad half a revolution to point the arrow along +Z. Before C1a-5 every arrow pointed backwards.
    yaw: yaw + Math.PI,
    sx: width,
    sy: 1,
    sz: length,
    variant: ARROW_VARIANT[kind],
  });
}
