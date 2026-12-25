// Multi-level Neo-Tokyo infrastructure & harbour/industrial resource pack:
//  1) Curved / elevation-ready arched neon-ringed highway tunnel (Reference 2.png)
//  2) Elevated monorail viaduct with streamlined multi-car futuristic train (Reference 1.webp)
//  3) Glazed commercial pedestrian skybridges (Reference 1.webp)
//  4) Harbour / industrial yards: colourful shipping container stacks + tall steel gantry cranes
// Track-agnostic & elevation-ready (`y0` / per-sample 3D route frames) for flat and 3D tracks alike.
import * as THREE from 'three';
import { cityAccent } from './buildingMaterials';
import { RENDER } from './renderConfig';
import { glow } from '../track/trackMesh';
import type { CityBatches } from './cityKit';
import { applyTunnelVaultShader } from './surfaceShader';
import { createWaterMaterial } from './waterShader';
import type { RoadSurfaceTheme, TunnelTheme } from '../track/route';

export interface RouteFrame {
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  rx: number; // unit right-hand normal (-tz, tx)
  rz: number;
  leftOuter: number;  // positive distance from centreline to left outer barrier clearance
  rightOuter: number; // positive distance from centreline to right outer barrier clearance
}

export interface SkybridgeSpan {
  x: number;
  y0: number;
  z: number;
  yaw: number;
  rx: number;
  rz: number;
  leftPier: number;
  rightPier: number;
  clearanceY: number;
  accentHex: number;
}

export interface HarbourYardPlot {
  cx: number;
  y0: number;
  cz: number;
  yaw: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  w: number;
  d: number;
  seed: number;
}

const CONTAINER_COLORS = [
  0x1e88a8, // marine cyan-blue
  0xe26228, // industrial safety tangerine
  0x2c6e49, // cargo emerald
  0xc83848, // harbour crimson
  0x3f5e8c, // steel navy
  0xdca424, // freight ochre
] as const;

export interface NeonTunnelOptions {
  /** 'architectural' adds M4 sunlit concrete portal headwalls, wing fins, overhead LED lane-status boards & refuge bays. */
  portalStyle?: 'default' | 'architectural' | 'external';
  /** Number of green downward lane-status indicators on each overhead board (default 3). */
  laneCount?: number;
  /** Optional vault apex headroom above road surface in metres (default 9.4; use ~6.6 for shallow cut-and-cover underpasses). */
  archHeadroom?: number;
  /** Architectural tunnel archetype ('cyber' | 'immersed' | 'masonry'). Defaults to 'cyber'. */
  tunnelTheme?: TunnelTheme;
}

export interface JumpDressingSpec {
  /** Paired approach distance marker frames (e.g. 100 m, 50 m, 0 m lip). */
  approachFrames: readonly RouteFrame[];
  /** Launch-lip crest frame where angled chevron pylons sit. */
  launchFrame: RouteFrame;
  /** Paired landing-zone runway edge strobe frames along the descent ramp. */
  landingFrames: readonly RouteFrame[];
  /** Primary accent colour (default electric cyan 0x00e8ff). */
  accentHex?: number;
  /** Secondary accent colour (default hot magenta 0xff36c6). */
  altHex?: number;
  /** Per-circuit visual architecture theme (defaults to 'cyber'). */
  theme?: RoadSurfaceTheme;
}

export interface SeawallPoint {
  x: number;
  z: number;
  /** Outward unit normal pointing from the promenade/land toward the bay water. */
  nx: number;
  nz: number;
}

export interface WaterfrontBaySpec {
  /** Centre X of the open-water horizon plane. */
  waterCenterX: number;
  /** Centre Z of the open-water horizon plane. */
  waterCenterZ: number;
  /** Water plane width along X (default 2400 m). */
  waterWidth?: number;
  /** Water plane depth along Z (default 1200 m). */
  waterDepth?: number;
  /** Water surface elevation (default -1.8 m). */
  waterY?: number;
  /** Promenade top elevation (default 0.0 m). */
  promenadeY?: number;
  /** Continuous seawall embankment polyline points (optional). */
  seawallPoints?: readonly SeawallPoint[];
  /** Optional plan polygon (x, z) of the water; replaces the centre/width/depth rectangle (C1a-5). */
  waterPolygon?: readonly (readonly [number, number])[];
}

/**
 * Tileable ripple normal map (Node-safe DataTexture, no canvas): a few crossing sine swells whose slopes
 * break the sky reflection into glints, so the bay reads as water close up. Owned by the water material.
 */
export function createWaterNormalTexture(size = 256) {
  const data = new Uint8Array(size * size * 4);
  // Integer wave numbers keep the tile seamless; many directions hide its period.
  const waves = [
    [3, 1, 0.9, 0.0],
    [-2, 5, 0.7, 1.3],
    [5, -3, 0.5, 2.1],
    [1, 7, 0.36, 0.7],
    [-7, -4, 0.3, 3.3],
    [-9, 6, 0.2, 4.2],
    [11, 4, 0.16, 5.1],
    [4, -13, 0.12, 1.9],
  ] as const;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = i / size;
      const v = j / size;
      let dx = 0;
      let dy = 0;
      for (const [kx, ky, a, ph] of waves) {
        const c = Math.cos(2 * Math.PI * (kx * u + ky * v) + ph) * a;
        dx += c * kx;
        dy += c * ky;
      }
      const nx = -dx * 0.045;
      const ny = -dy * 0.045;
      const l = Math.hypot(nx, ny, 1);
      const k = (j * size + i) * 4;
      data[k] = Math.round((nx / l * 0.5 + 0.5) * 255);
      data[k + 1] = Math.round((ny / l * 0.5 + 0.5) * 255);
      data[k + 2] = Math.round((1 / l * 0.5 + 0.5) * 255);
      data[k + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** World-space UVs (one tile per `tile` metres, turned off the world axes) for a flat XZ geometry. */
function planUVs(geo: THREE.BufferGeometry, tile: number, angle = 0.37) {
  const p = geo.getAttribute('position');
  const uv = new Float32Array(p.count * 2);
  const c = Math.cos(angle) / tile;
  const s = Math.sin(angle) / tile;
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = p.getX(i) * c - p.getZ(i) * s;
    uv[i * 2 + 1] = p.getX(i) * s + p.getZ(i) * c;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/**
 * Emits a Reference-2-inspired curved neon-ringed arched highway tunnel over a sequence of route frames.
 * - Outer vault shell is merged into ONE custom mesh (double-sided sunlit precast concrete & steel ribs,
 *   100% clear of wall colliders).
 * - Repeating glowing cyan/magenta arched ceiling light rings & portal accents emit into `out.glow`
 *   (+0 draw calls!).
 */
export function emitNeonTunnel(
  out: CityBatches,
  frames: readonly RouteFrame[],
  accentHex = 0x00e8ff,
  altHex = 0xff36c6,
  options?: NeonTunnelOptions,
) {
  if (frames.length < 3) return;
  const theme: TunnelTheme = options?.tunnelTheme ?? 'cyber';
  const isImmersed = theme === 'immersed';
  const isMasonry = theme === 'masonry';
  const archSegs = isImmersed ? 10 : 12;
  const archHeadroom = options?.archHeadroom ?? 9.4; // apex height above road surface
  const wallRise = isImmersed ? Math.max(4.6, archHeadroom - 1.15) : Math.min(2.6, archHeadroom * 0.32);

  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const ringVerts = archSegs + 1;
  let accumS = 0;
  const ringS: number[] = [0];
  for (let f = 1; f < frames.length; f++) {
    accumS += Math.hypot(
      frames[f].x - frames[f - 1].x,
      frames[f].y - frames[f - 1].y,
      frames[f].z - frames[f - 1].z,
    );
    ringS.push(accumS);
  }

  for (let f = 0; f < frames.length; f++) {
    const fr = frames[f];
    const spanL = fr.leftOuter + 0.85;
    const spanR = fr.rightOuter + 0.85;
    const mid = (spanR - spanL) * 0.5;
    const halfW = (spanL + spanR) * 0.5;
    const archRise = archHeadroom - wallRise;

    if (isImmersed) {
      // Rectangular Tokyo Port Tunnel box cross-section: kerbed side walkway, vertical ceramic wall,
      // 45-degree upper corner haunch chamfer, and wide flat acoustic-baffle ceiling.
      const chamfer = Math.min(1.25, archRise);
      const profile: readonly [number, number][] = [
        [-halfW, 0],
        [-halfW, 0.9],
        [-halfW, wallRise * 0.52],
        [-halfW, wallRise],
        [-halfW + chamfer, archHeadroom],
        [0, archHeadroom],
        [halfW - chamfer, archHeadroom],
        [halfW, wallRise],
        [halfW, wallRise * 0.52],
        [halfW, 0.9],
        [halfW, 0],
      ];
      for (let s = 0; s <= archSegs; s++) {
        const [dLat, dY] = profile[s];
        const lat = mid + dLat;
        pos.push(fr.x + fr.rx * lat, fr.y + dY, fr.z + fr.rz * lat);
        uv.push(ringS[f], s / archSegs);
      }
    } else {
      for (let s = 0; s <= archSegs; s++) {
        // Walk from left base (a = PI) over apex (a = PI/2) to right base (a = 0)
        const a = Math.PI * (1 - s / archSegs);
        const lat = mid + Math.cos(a) * halfW;
        const y = fr.y + (s === 0 || s === archSegs ? 0 : wallRise + Math.sin(a) * archRise);
        pos.push(fr.x + fr.rx * lat, y, fr.z + fr.rz * lat);
        uv.push(ringS[f], s / archSegs);
      }
    }
  }

  for (let f = 0; f < frames.length - 1; f++) {
    const r0 = f * ringVerts;
    const r1 = (f + 1) * ringVerts;
    for (let s = 0; s < archSegs; s++) {
      const a = r0 + s;
      const b = r0 + s + 1;
      const c = r1 + s;
      const d = r1 + s + 1;
      // Inward-facing winding so interior normals point toward the roadway for clean tunnel shading
      idx.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const ringStep = Math.max(1, Math.floor(frames.length / 8));
  const avgFrameSpacing = frames.length > 1 ? accumS / (frames.length - 1) : 6;
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: isMasonry ? 0.86 : isImmersed ? 0.56 : 0.74,
    metalness: isMasonry ? 0.06 : isImmersed ? 0.14 : 0.16,
    side: THREE.DoubleSide,
  });
  applyTunnelVaultShader(mat, {
    ringSpacingM: Math.max(8, ringStep * avgFrameSpacing),
    accentHex,
    altHex,
    low: RENDER.gfxPreset === 'low',
    tunnelTheme: theme,
  });
  const vaultMesh = new THREE.Mesh(geo, mat);
  vaultMesh.name = `tunnel-vault-${theme}`;
  vaultMesh.userData.disposeMaterial = true;
  out.customMeshes.push(vaultMesh);

  // Theme-specific interior lighting, ceiling ribs/baffles/jet-fans, and portal headwalls
  for (let f = 0; f < frames.length; f++) {
    const isPortal = f === 0 || f === frames.length - 1;
    if (isPortal && options?.portalStyle === 'external') continue;
    const isRing = isPortal || f % ringStep === 0;
    const fr = frames[f];
    const yaw = Math.atan2(fr.tx, fr.tz);
    const spanL = fr.leftOuter + 0.85;
    const spanR = fr.rightOuter + 0.85;
    const mid = (spanR - spanL) * 0.5;
    const halfW = (spanL + spanR) * 0.5;
    const archRise = archHeadroom - wallRise;

    if (isImmersed && !isPortal && f % 2 === 0 && f + 1 < frames.length) {
      // Continuous twin linear ceiling light troffers along the rectangular bay tube
      const segLen = Math.max(3.2, (ringS[Math.min(frames.length - 1, f + 2)] - ringS[f]) * 0.72);
      const warmTroffer = glow(0xffe7b8, RENDER.neonBrightness * 1.18);
      const coolTroffer = glow(0xd8f0ff, RENDER.neonBrightness * 1.12);
      for (const side of [-1, 1] as const) {
        const lat = mid + side * (halfW * 0.52);
        out.glow.push({
          x: fr.x + fr.rx * lat,
          y: fr.y + archHeadroom - 0.24,
          z: fr.z + fr.rz * lat,
          yaw,
          sx: 0.42,
          sy: 0.14,
          sz: segLen,
          color: side < 0 ? warmTroffer : coolTroffer,
        });
      }
    }

    if (!isRing) continue;
    const hex = Math.floor(f / ringStep) % 2 === 0 ? accentHex : altHex;
    const ringCol = cityAccent(hex, RENDER.neonBrightness * (isPortal ? 1.45 : 1.25), fr.x, fr.z);

    if (isImmersed) {
      // Dark-steel overhead acoustic ventilation baffle & suspended jet-fan housing on flat ceiling
      if (!isPortal) {
        out.dark.push({
          x: fr.x + fr.rx * mid,
          y: fr.y + archHeadroom - 0.32,
          z: fr.z + fr.rz * mid,
          yaw,
          sx: halfW * 1.68,
          sy: 0.44,
          sz: 0.55,
        });
        out.dark.push({
          x: fr.x + fr.rx * mid,
          y: fr.y + archHeadroom - 0.82,
          z: fr.z + fr.rz * mid,
          yaw,
          sx: 1.4,
          sy: 0.65,
          sz: 2.2,
        });
      }
    } else if (isMasonry) {
      // Riveted dark-iron overhead cross-girder + warm antique amber wall sconces along granite piers (NO neon arch!)
      const sconceCol = glow(0xffb85c, RENDER.neonBrightness * 1.22);
      if (!isPortal) {
        out.dark.push({
          x: fr.x + fr.rx * mid,
          y: fr.y + archHeadroom - 0.36,
          z: fr.z + fr.rz * mid,
          yaw,
          sx: halfW * 1.38,
          sy: 0.38,
          sz: 0.48,
        });
      }
      for (const side of [-1, 1] as const) {
        const lat = mid + side * (halfW - 0.34);
        out.dark.push({
          x: fr.x + fr.rx * lat,
          y: fr.y + wallRise + 0.55,
          z: fr.z + fr.rz * lat,
          yaw,
          sx: 0.32,
          sy: 0.58,
          sz: 0.42,
        });
        out.glow.push({
          x: fr.x + fr.rx * (lat - side * 0.16),
          y: fr.y + wallRise + 0.58,
          z: fr.z + fr.rz * (lat - side * 0.16),
          yaw,
          sx: 0.16,
          sy: 0.36,
          sz: 0.32,
          color: sconceCol,
        });
      }
    } else {
      // 'cyber': Segmented glowing light arch tucked just inside the concrete vault roof + ceiling jet-fan pod
      const lightSegs = 7;
      for (let k = 0; k < lightSegs; k++) {
        const t = (k + 0.5) / lightSegs;
        const a = Math.PI * (0.14 + t * 0.72);
        const lat = mid + Math.cos(a) * (halfW - 0.35);
        const ly = fr.y + wallRise + Math.sin(a) * (archRise - 0.35);
        const segW = ((halfW * Math.PI * 0.72) / lightSegs) * 0.72;
        out.glow.push({
          x: fr.x + fr.rx * lat,
          y: ly,
          z: fr.z + fr.rz * lat,
          yaw,
          sx: segW,
          sy: isPortal ? 0.32 : 0.2,
          sz: isPortal ? 0.55 : 0.24,
          color: ringCol,
        });
      }
      if (!isPortal) {
        for (const side of [-1, 1] as const) {
          out.dark.push({
            x: fr.x + fr.rx * (mid + side * 2.4),
            y: fr.y + archHeadroom - 0.88,
            z: fr.z + fr.rz * (mid + side * 2.4),
            yaw,
            sx: 0.95,
            sy: 0.72,
            sz: 2.1,
          });
        }
      }
    }

    // Thick sunlit architectural concrete/stone/steel portal frame pillars at entrance & exit
    if (isPortal) {
      if (isMasonry) {
        // Warm dressed-granite & red-brick canal underpass portal headwall (no modern concrete truss!)
        const granite = new THREE.Color(0xc6bfb0);
        const brick = new THREE.Color(0x964a38);
        const headW = Math.max(17.5, halfW * 2 + 4.0);
        for (const side of [-1, 1] as const) {
          const lat = side < 0 ? -spanL - 0.9 : spanR + 0.9;
          out.containers.push({
            x: fr.x + fr.rx * lat,
            y: fr.y + archHeadroom * 0.55,
            z: fr.z + fr.rz * lat,
            yaw,
            sx: 1.9,
            sy: archHeadroom * 1.12,
            sz: 3.8,
            color: granite,
          });
        }
        out.containers.push({
          x: fr.x + fr.rx * mid,
          y: fr.y + archHeadroom + 0.85,
          z: fr.z + fr.rz * mid,
          yaw,
          sx: headW,
          sy: 1.75,
          sz: 3.9,
          color: brick,
        });
        out.containers.push({
          x: fr.x + fr.rx * mid,
          y: fr.y + archHeadroom + 1.85,
          z: fr.z + fr.rz * mid,
          yaw,
          sx: headW + 0.8,
          sy: 0.42,
          sz: 4.3,
          color: granite,
        });
      } else {
        for (const lat of [-spanL - 0.4, spanR + 0.4]) {
          out.dark.push({
            x: fr.x + fr.rx * lat,
            y: fr.y + archHeadroom * 0.48,
            z: fr.z + fr.rz * lat,
            yaw,
            sx: 1.5,
            sy: archHeadroom * 0.96,
            sz: 2.2,
          });
        }
        out.dark.push({
          x: fr.x + fr.rx * mid,
          y: fr.y + archHeadroom + 0.65,
          z: fr.z + fr.rz * mid,
          yaw,
          sx: halfW * 2 + 2.4,
          sy: 1.5,
          sz: 2.4,
        });

        // M4: Upgraded architectural portal headwalls, angled wing fins, and overhead LED lane-status boards
        if (options?.portalStyle === 'architectural') {
          const concrete = new THREE.Color(isImmersed ? 0xd0d6dc : 0xc8ced8);
          const headW = Math.max(18.5, halfW * 2 + 4.4);
          // Sunlit precast concrete headwall crown
          out.containers.push({
            x: fr.x + fr.rx * mid,
            y: fr.y + archHeadroom + 1.05,
            z: fr.z + fr.rz * mid,
            yaw,
            sx: headW,
            sy: 1.85,
            sz: 4.5,
            color: concrete,
          });
          // Flanking sunlit buttress piers + angled wing-wall fins strictly outside barriers
          for (const side of [-1, 1] as const) {
            const lat = side < 0 ? -spanL - 1.15 : spanR + 1.15;
            out.containers.push({
              x: fr.x + fr.rx * lat,
              y: fr.y + 5.6,
              z: fr.z + fr.rz * lat,
              yaw,
              sx: 1.8,
              sy: 11.2,
              sz: 4.4,
              color: concrete,
            });
            out.fins.push({
              x: fr.x + fr.rx * (lat + side * 1.15),
              y: fr.y + 5.2,
              z: fr.z + fr.rz * (lat + side * 1.15),
              yaw: yaw + (side < 0 ? Math.PI : 0),
              sx: 1.4,
              sy: 9.8,
              sz: 3.8,
            });
          }
          // Steel truss fascia beam across portal brow
          out.trusses.push({
            x: fr.x + fr.rx * mid,
            y: fr.y + archHeadroom + 0.2,
            z: fr.z + fr.rz * mid,
            yaw,
            sx: headW * 0.9,
            sy: 0.95,
            sz: 1.2,
          });
          // Overhead LED lane-status board hung at y0 + 6.4 m (clear of cars and chase camera)
          const boardW = 7.5;
          const boardY = fr.y + 6.4;
          out.dark.push({
            x: fr.x + fr.rx * mid,
            y: boardY,
            z: fr.z + fr.rz * mid,
            yaw,
            sx: boardW,
            sy: 1.1,
            sz: 0.34,
          });
          const lanes = Math.max(1, options.laneCount ?? 3);
          const greenLed = glow(0x28ff88, RENDER.neonBrightness * 1.35);
          for (let l = 0; l < lanes; l++) {
            const lLat = mid + ((l - (lanes - 1) * 0.5) * (boardW * 0.72)) / Math.max(1, lanes - 1 || 1);
            out.glow.push({
              x: fr.x + fr.rx * lLat,
              y: boardY,
              z: fr.z + fr.rz * lLat,
              yaw,
              sx: 0.55,
              sy: 0.55,
              sz: 0.42,
              color: greenLed,
            });
          }
        }
      }
    }
  }

  // M4: 4 recessed interior emergency-refuge light bays along the tunnel walls
  if ((options?.portalStyle === 'architectural' || options?.portalStyle === 'external') && frames.length >= 6) {
    const amber = glow(0xff9a28, RENDER.neonBrightness * 1.25);
    for (let k = 1; k <= 4; k++) {
      const fi = Math.min(frames.length - 2, Math.max(1, Math.round((k / 5) * (frames.length - 1))));
      const fr = frames[fi];
      const yaw = Math.atan2(fr.tx, fr.tz);
      const side = k % 2 === 0 ? 1 : -1;
      const lat = side < 0 ? -(fr.leftOuter + 0.55) : fr.rightOuter + 0.55;
      out.dark.push({
        x: fr.x + fr.rx * lat,
        y: fr.y + 1.85,
        z: fr.z + fr.rz * lat,
        yaw,
        sx: 0.35,
        sy: 2.2,
        sz: 2.6,
      });
      out.glow.push({
        x: fr.x + fr.rx * (lat - side * 0.16),
        y: fr.y + 2.45,
        z: fr.z + fr.rz * (lat - side * 0.16),
        yaw,
        sx: 0.12,
        sy: 0.35,
        sz: 1.8,
        color: amber,
      });
    }
  }
}

/**
 * Emits a Reference-1 elevated monorail concrete guideway viaduct + T-piers spanning high across a
 * street canyon, complete with a sleek articulated 3-car futuristic monorail train!
 */
export function emitMonorailViaduct(out: CityBatches, span: SkybridgeSpan, options?: { includeTrain?: boolean }) {
  const { x, y0, z, yaw, rx, rz, leftPier, rightPier, clearanceY, accentHex } = span;
  const totalSpan = leftPier + rightPier + 34; // extends nicely into flanking city blocks!
  const midOff = (rightPier - leftPier) * 0.5;
  const mx = x + rx * midOff;
  const mz = z + rz * midOff;
  const beamY = y0 + clearanceY;

  // Heavy T-shaped elevated concrete/steel viaduct piers outside both road barriers + outer blocks
  for (const lat of [-leftPier - 14, -leftPier, rightPier, rightPier + 14]) {
    const px = x + rx * lat;
    const pz = z + rz * lat;
    out.dark.push({ x: px, y: y0 + clearanceY / 2, z: pz, yaw, sx: 1.5, sy: clearanceY, sz: 1.9 });
    // Hammerhead T-cap supporting the guideway girder
    out.dark.push({ x: px, y: beamY - 0.65, z: pz, yaw, sx: 3.4, sy: 1.1, sz: 2.8 });
  }

  // Continuous sleek elevated monorail box-girder guideway beam + subtle glowing transit rail strip
  out.dark.push({ x: mx, y: beamY + 0.65, z: mz, yaw, sx: totalSpan, sy: 1.35, sz: 2.1 });
  out.glow.push({
    x: mx,
    y: beamY + 0.05,
    z: mz,
    yaw,
    sx: totalSpan,
    sy: 0.14,
    sz: 2.22,
    color: cityAccent(accentHex, RENDER.neonBrightness * 1.15, x, z),
  });

  if (options?.includeTrain === false) return;

  // Streamlined 3-car futuristic monorail train cruising above the street (pearl-white + cyan stripe!)
  const carLen = 11.2;
  const carGap = 0.6;
  const carH = 2.95;
  const carW = 2.65;
  const trainY = beamY + 1.35 + carH / 2;
  const trainShift = -3.0; // slightly off-centre for dynamic motion feel
  const trainYaw = yaw + Math.PI / 2; // wedges slope cleanly along the viaduct axis!
  const pearl = new THREE.Color(0xf4f8fc);
  const stripeCol = cityAccent(accentHex, RENDER.neonBrightness * 1.35, x, z);

  for (let c = -1; c <= 1; c++) {
    const lat = midOff + trainShift + c * (carLen + carGap);
    const cx = x + rx * lat;
    const cz = z + rz * lat;
    if (c === 0) {
      out.chamfered.push({ x: cx, y: trainY, z: cz, yaw, sx: carLen, sy: carH, sz: carW, color: pearl, style: 5 });
    } else {
      // Aerodynamic slanted nose/tail wedge car at each end of the 3-car consist
      out.wedges.push({
        x: cx,
        y: trainY,
        z: cz,
        yaw: c > 0 ? trainYaw + Math.PI / 2 : trainYaw - Math.PI / 2,
        sx: carLen,
        sy: carH,
        sz: carW,
        color: pearl,
        style: 5,
      });
    }
    // Sleek neon transit livery stripe along both sides of each railcar
    out.glow.push({ x: cx, y: trainY - 0.55, z: cz, yaw, sx: carLen * 0.92, sy: 0.22, sz: carW + 0.08, color: stripeCol });
  }
}

/** Emits a Reference-1 sleek glazed commercial pedestrian skybridge (`clearanceY ~ 9–11 m`). */
export function emitPedestrianSkybridge(out: CityBatches, span: SkybridgeSpan) {
  const { x, y0, z, yaw, rx, rz, leftPier, rightPier, clearanceY, accentHex } = span;
  const totalSpan = leftPier + rightPier + 2.4;
  const midOff = (rightPier - leftPier) * 0.5;
  const mx = x + rx * midOff;
  const mz = z + rz * midOff;
  const deckY = y0 + clearanceY;
  const bridgeH = 3.1;
  const bridgeW = 3.0;

  // Slender architectural piers tucked cleanly outside the barriers
  for (const lat of [-leftPier, rightPier]) {
    const px = x + rx * lat;
    const pz = z + rz * lat;
    out.dark.push({ x: px, y: y0 + (clearanceY + bridgeH) / 2, z: pz, yaw, sx: 0.9, sy: clearanceY + bridgeH, sz: 1.4 });
  }

  // Slim floor deck, roof overhang, and panoramic glass walkway cabin
  out.dark.push({ x: mx, y: deckY, z: mz, yaw, sx: totalSpan, sy: 0.45, sz: bridgeW + 0.4 });
  out.dark.push({ x: mx, y: deckY + bridgeH + 0.2, z: mz, yaw, sx: totalSpan, sy: 0.35, sz: bridgeW + 0.5 });
  out.buildings.push({
    x: mx,
    y: deckY + bridgeH / 2 + 0.15,
    z: mz,
    yaw,
    sx: totalSpan - 1.2,
    sy: bridgeH - 0.3,
    sz: bridgeW,
    color: new THREE.Color(0xeaf5ff),
    style: 0,
  });
  out.glow.push({
    x: mx,
    y: deckY - 0.22,
    z: mz,
    yaw,
    sx: totalSpan - 1.6,
    sy: 0.12,
    sz: bridgeW + 0.18,
    color: cityAccent(accentHex, RENDER.neonBrightness * 1.05, x, z),
  });
}

/**
 * Emits a harbour / industrial freight yard plot: colourful stacked shipping containers + an optional
 * tall steel harbour gantry crane (zero extra draw calls beyond the instanced `containers` & `trusses` batches).
 */
export function emitHarbourIndustrialYard(out: CityBatches, plot: HarbourYardPlot) {
  const { cx, y0, cz, yaw, tx, tz, nx, nz, w, d, seed } = plot;
  const cols = Math.max(1, Math.min(3, Math.floor(w / 6.8)));
  const rows = Math.max(1, Math.min(2, Math.floor(d / 3.4)));
  const contLen = 6.0;
  const contW = 2.45;
  const contH = 2.6;

  for (let c = 0; c < cols; c++) {
    const u = cols === 1 ? 0 : (-0.5 + c / (cols - 1)) * (w - contLen - 1.0);
    for (let r = 0; r < rows; r++) {
      const v = rows === 1 ? 0 : (-0.5 + r / (rows - 1)) * (d - contW - 1.2);
      const hHash = Math.abs(Math.sin(seed * 91.7 + c * 17.3 + r * 31.1));
      const stack = 1 + Math.floor(hHash * 3); // 1 to 3 containers high
      const bx = cx + tx * u + nx * v;
      const bz = cz + tz * u + nz * v;
      for (let st = 0; st < stack; st++) {
        const colorHex = CONTAINER_COLORS[Math.floor((hHash * 13 + st * 2 + c) % CONTAINER_COLORS.length)];
        out.containers.push({
          x: bx,
          y: y0 + st * (contH + 0.04) + contH / 2,
          z: bz,
          yaw,
          sx: contW,
          sy: contH,
          sz: contLen,
          color: new THREE.Color(colorHex),
        });
      }
    }
  }

  // Tall steel harbour gantry crane straddling select wider yards
  if (w >= 14 && d >= 10 && seed > 0.45) {
    const craneH = 22 + seed * 10;
    const legSpan = Math.min(w * 0.4, 7.5);
    for (const s of [-1, 1] as const) {
      const lx = cx + tx * (s * legSpan);
      const lz = cz + tz * (s * legSpan);
      out.trusses.push({ x: lx, y: y0 + craneH / 2, z: lz, yaw, sx: 2.2, sy: craneH, sz: 2.2 });
    }
    // High horizontal crane boom projecting cleanly over the yard (strictly away from road barriers)
    out.trusses.push({ x: cx, y: y0 + craneH + 1.2, z: cz, yaw, sx: d * 1.1, sy: 2.4, sz: legSpan * 2.3 });
    out.glow.push({
      x: cx,
      y: y0 + craneH + 2.6,
      z: cz,
      yaw,
      sx: 0.7,
      sy: 0.7,
      sz: 0.7,
      color: glow(0xff9a28, RENDER.neonBrightness * 1.3),
    });
  }
}

/**
 * M5: Jump Kicker Framing & Landing-Zone Dressing.
 * Emits paired approach distance marker boards, angled launch-lip chevron pylons, and
 * landing-zone runway edge strobes/pylons strictly outside C1a barrier lines. 0 new draw calls.
 */
export function emitJumpDressing(out: CityBatches, spec: JumpDressingSpec) {
  const theme: RoadSurfaceTheme = spec.theme ?? 'cyber';
  const isCyberHolo = theme === 'cyber' || theme === 'metro';
  const accentHex =
    theme === 'touge' ? 0xff4c3b
    : theme === 'harbour' ? 0xf5a623
    : theme === 'dam' ? 0xffa638
    : theme === 'metro' ? 0xeab308
    : theme === 'wangan' ? 0xffbe46
    : theme === 'heritage' ? 0xffcf78
    : theme === 'industrial' ? 0xff6e1f
    : (spec.accentHex ?? 0x00e8ff);
  const altHex =
    theme === 'touge' ? 0xf4f7fb
    : theme === 'harbour' ? 0x1b3452
    : theme === 'dam' ? 0xffe090
    : theme === 'metro' ? 0xf4f8fc
    : theme === 'wangan' ? 0xe2f2ff
    : theme === 'heritage' ? 0xb84232
    : theme === 'industrial' ? 0xffbe2e
    : (spec.altHex ?? 0xff36c6);

  const primaryCol = isCyberHolo
    ? cityAccent(accentHex, RENDER.neonBrightness * 1.35)
    : glow(accentHex, Math.max(1.1, RENDER.neonBrightness * 1.25));
  const secondaryCol = isCyberHolo
    ? cityAccent(altHex, RENDER.neonBrightness * 1.35)
    : glow(altHex, Math.max(1.05, RENDER.neonBrightness * 1.15));
  const amberCol = glow(0xff9a28, Math.max(1.1, RENDER.neonBrightness * 1.25));
  const panelA = new THREE.Color(
    theme === 'heritage' ? 0xeee5d3
    : theme === 'touge' ? 0xd83636
    : theme === 'industrial' || theme === 'harbour' || theme === 'dam' ? 0xe8a820
    : theme === 'wangan' ? 0xd8e2ec
    : 0xc8ced8,
  );
  const panelB = new THREE.Color(
    theme === 'heritage' ? 0xb84232
    : theme === 'touge' ? 0xf2f6fa
    : theme === 'industrial' ? 0x5c3a2c
    : theme === 'harbour' ? 0x1e3854
    : theme === 'dam' ? 0x626b76
    : 0x384250,
  );

  // 1. Paired approach distance marker boards (e.g. 100 m, 50 m, JUMP lip)
  for (let i = 0; i < spec.approachFrames.length; i++) {
    const fr = spec.approachFrames[i];
    const yaw = Math.atan2(fr.tx, fr.tz);
    const isLip = i === spec.approachFrames.length - 1;
    for (const side of [-1, 1] as const) {
      const lat = side < 0 ? -(fr.leftOuter + 0.95) : fr.rightOuter + 0.95;
      const bx = fr.x + fr.rx * lat;
      const bz = fr.z + fr.rz * lat;
      out.dark.push({ x: bx, y: fr.y + 1.55, z: bz, yaw, sx: 0.18, sy: 3.1, sz: 0.18 });
      if (isCyberHolo) {
        out.dark.push({ x: bx, y: fr.y + 2.6, z: bz, yaw, sx: 1.6, sy: 2.4, sz: 0.16 });
        out.signs.push({
          x: bx - fr.tx * 0.12,
          y: fr.y + 2.6,
          z: bz - fr.tz * 0.12,
          yaw: yaw + Math.PI,
          sx: 1.48,
          sy: 2.24,
          sz: 0.08,
          color: cityAccent(isLip ? altHex : accentHex, 1, bx, bz),
          variant: 2,
        });
        out.glow.push({
          x: bx,
          y: fr.y + 3.9,
          z: bz,
          yaw,
          sx: 1.6,
          sy: 0.16,
          sz: 0.22,
          color: isLip ? secondaryCol : amberCol,
        });
      } else {
        // Non-cyber physical striped metal / timber / enamel approach board (zero holo leaks)
        out.containers.push({ x: bx, y: fr.y + 2.45, z: bz, yaw, sx: 1.45, sy: 2.1, sz: 0.16, color: panelA });
        for (const barY of [1.85, 2.45, 3.05]) {
          out.containers.push({ x: bx - fr.tx * 0.09, y: fr.y + barY, z: bz - fr.tz * 0.09, yaw, sx: 1.24, sy: 0.24, sz: 0.06, color: panelB });
        }
        out.glow.push({
          x: bx,
          y: fr.y + 3.68,
          z: bz,
          yaw,
          sx: theme === 'heritage' ? 0.42 : 0.9,
          sy: theme === 'heritage' ? 0.48 : 0.2,
          sz: theme === 'heritage' ? 0.42 : 0.24,
          color: isLip ? primaryCol : amberCol,
        });
      }
    }
  }

  // 2. Launch-lip framing towers / pylons tailored per circuit architecture
  const lf = spec.launchFrame;
  const lyaw = Math.atan2(lf.tx, lf.tz);
  for (const side of [-1, 1] as const) {
    const lat = side < 0 ? -(lf.leftOuter + 1.05) : lf.rightOuter + 1.05;
    const px = lf.x + lf.rx * lat;
    const pz = lf.z + lf.rz * lat;
    if (isCyberHolo) {
      out.fins.push({
        x: px,
        y: lf.y + 2.6,
        z: pz,
        yaw: lyaw + (side < 0 ? Math.PI : 0),
        sx: 1.0,
        sy: 5.2,
        sz: 2.2,
      });
      out.signs.push({
        x: px - lf.tx * 0.2,
        y: lf.y + 3.1,
        z: pz - lf.tz * 0.2,
        yaw: lyaw + Math.PI,
        sx: 1.25,
        sy: 3.4,
        sz: 0.12,
        color: cityAccent(side < 0 ? accentHex : altHex, 1, px, pz),
        variant: 2,
      });
      out.glow.push({
        x: px,
        y: lf.y + 2.8,
        z: pz,
        yaw: lyaw,
        sx: 0.22,
        sy: 4.6,
        sz: 0.28,
        color: side < 0 ? primaryCol : secondaryCol,
      });
    } else if (theme === 'heritage') {
      // Historic canal drawbridge bascule stone-and-iron towers with brass lantern crowns
      out.containers.push({ x: px, y: lf.y + 1.5, z: pz, yaw: lyaw, sx: 1.25, sy: 3.0, sz: 1.45, color: new THREE.Color(0xbcb5a6) });
      out.dark.push({ x: px, y: lf.y + 4.1, z: pz, yaw: lyaw, sx: 0.85, sy: 2.4, sz: 0.85 });
      out.containers.push({ x: px, y: lf.y + 5.4, z: pz, yaw: lyaw, sx: 1.05, sy: 0.24, sz: 1.05, color: new THREE.Color(0xcfa14e) });
      out.glow.push({ x: px, y: lf.y + 5.85, z: pz, yaw: lyaw, sx: 0.56, sy: 0.68, sz: 0.56, color: primaryCol });
    } else if (theme === 'industrial' || theme === 'harbour') {
      // Riveted steel conveyor / port-crane truss launch towers with hazard beacons
      out.trusses.push({ x: px, y: lf.y + 3.0, z: pz, yaw: lyaw, sx: 1.15, sy: 6.0, sz: 1.15 });
      out.containers.push({ x: px, y: lf.y + 0.6, z: pz, yaw: lyaw, sx: 1.5, sy: 1.2, sz: 1.5, color: panelB });
      out.containers.push({ x: px, y: lf.y + 4.8, z: pz, yaw: lyaw, sx: 1.28, sy: 0.9, sz: 1.28, color: panelA });
      out.glow.push({ x: px, y: lf.y + 6.25, z: pz, yaw: lyaw, sx: 0.48, sy: 0.44, sz: 0.48, color: primaryCol });
    } else if (theme === 'dam') {
      // Heavy chamfered hydro-concrete sluice piers + sodium spillway beacon bars
      out.containers.push({ x: px, y: lf.y + 2.6, z: pz, yaw: lyaw, sx: 1.4, sy: 5.2, sz: 1.8, color: new THREE.Color(0x929aa4) });
      out.dark.push({ x: px, y: lf.y + 5.35, z: pz, yaw: lyaw, sx: 1.55, sy: 0.35, sz: 1.95 });
      out.glow.push({ x: px, y: lf.y + 4.4, z: pz, yaw: lyaw, sx: 1.48, sy: 0.32, sz: 0.5, color: primaryCol });
    } else {
      // 'touge' & 'wangan': clean bridge/expressway twin steel pylons + high-vis chevron beacons
      out.containers.push({ x: px, y: lf.y + 2.8, z: pz, yaw: lyaw, sx: 0.85, sy: 5.6, sz: 0.95, color: theme === 'touge' ? new THREE.Color(0xc83228) : new THREE.Color(0xc8d2de) });
      out.dark.push({ x: px, y: lf.y + 0.45, z: pz, yaw: lyaw, sx: 1.2, sy: 0.9, sz: 1.2 });
      out.glow.push({ x: px, y: lf.y + 5.4, z: pz, yaw: lyaw, sx: 0.96, sy: 0.42, sz: 0.96, color: primaryCol });
    }
  }

  // 3. Landing-zone runway edge markers along the descent ramp
  const postCol =
    theme === 'heritage' ? new THREE.Color(0xbcb5a6)
    : theme === 'industrial' ? new THREE.Color(0x52565e)
    : theme === 'dam' ? new THREE.Color(0x8e96a0)
    : new THREE.Color(0xc8ced8);
  for (let i = 0; i < spec.landingFrames.length; i++) {
    const fr = spec.landingFrames[i];
    const yaw = Math.atan2(fr.tx, fr.tz);
    const col = i % 2 === 0 ? primaryCol : (theme === 'heritage' ? primaryCol : secondaryCol);
    for (const side of [-1, 1] as const) {
      const lat = side < 0 ? -(fr.leftOuter + 0.65) : fr.rightOuter + 0.65;
      const px = fr.x + fr.rx * lat;
      const pz = fr.z + fr.rz * lat;
      out.containers.push({ x: px, y: fr.y + 1.1, z: pz, yaw, sx: 0.56, sy: 2.2, sz: 0.56, color: postCol });
      out.glow.push({ x: px, y: fr.y + 2.15, z: pz, yaw, sx: 0.62, sy: 0.3, sz: 0.62, color: col });
    }
  }
}

/**
 * M8: Shinkai Bay Waterfront Seawall & Open-Water Horizon Plane.
 * Emits 1 static sunlit azure water plane (+1 draw call) and 1 merged stepped concrete seawall
 * embankment (+1 draw call) into `out.customMeshes` (both with `disposeMaterial = true`), plus
 * tubular promenade railings into `out.dark`. Visual only.
 */
export function emitWaterfrontBay(out: CityBatches, spec: WaterfrontBaySpec) {
  const waterW = spec.waterWidth ?? 2400;
  const waterD = spec.waterDepth ?? 1200;
  const waterY = spec.waterY ?? -1.8;
  const promY = spec.promenadeY ?? 0.0;

  // 1. Open bay water: animated multi-octave wave normals, Fresnel sky reflections & sun/neon glint path.
  let waterGeo: THREE.BufferGeometry;
  if (spec.waterPolygon && spec.waterPolygon.length >= 3) {
    // Shape in local XY with y = -z, so rotateX(-PI/2) lands it back on (x, z) facing up.
    const shape = new THREE.Shape(spec.waterPolygon.map(([x, z]) => new THREE.Vector2(x, -z)));
    waterGeo = new THREE.ShapeGeometry(shape);
    waterGeo.rotateX(-Math.PI / 2);
    waterGeo.translate(0, waterY, 0);
  } else {
    waterGeo = new THREE.PlaneGeometry(waterW, waterD);
    waterGeo.rotateX(-Math.PI / 2);
    waterGeo.translate(spec.waterCenterX, waterY, spec.waterCenterZ);
  }
  planUVs(waterGeo, 26);
  const daylight = RENDER.lookPreset === 'daylight';
  const { material: waterMat, syncUniforms } = createWaterMaterial('bay');
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.name = 'bay-water';
  waterMesh.userData.disposeMaterial = true;
  waterMesh.userData.disposeMaps = true;
  waterMesh.receiveShadow = true;
  waterMesh.onBeforeRender = syncUniforms;
  out.customMeshes.push(waterMesh);

  // 2. Stepped concrete seawall embankment along the waterfront polyline
  const pts = spec.seawallPoints;
  if (!pts || pts.length < 2) return;

  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const ringVerts = 7;
  const midY = waterY + (promY - waterY) * 0.45;
  // Concrete above the waterline, darker wet concrete at it, then a pale foam lip on the water.
  const dry = [0.78, 0.81, 0.85];
  const wet = [0.42, 0.47, 0.52];
  const foam = [0.86, 0.92, 0.96];
  const sea = daylight ? [0.11, 0.35, 0.46] : [0.03, 0.14, 0.22];

  for (const p of pts) {
    // Profile walking from land-side coping -> seawall outer lip -> mid-step -> wet toe -> foam lip on the water
    const profile: [number, number, number[]][] = [
      [-1.4, promY, dry],
      [0.0, promY, dry],
      [0.35, midY, dry],
      [1.1, midY, wet],
      [1.5, waterY + 0.05, wet],
      [1.6, waterY + 0.05, foam],
      [3.2, waterY + 0.05, sea],
    ];
    for (const [d, y, c] of profile) {
      pos.push(p.x + p.nx * d, y, p.z + p.nz * d);
      col.push(c[0], c[1], c[2]);
    }
  }

  for (let i = 0; i < pts.length - 1; i++) {
    const r0 = i * ringVerts;
    const r1 = (i + 1) * ringVerts;
    for (let k = 0; k < ringVerts - 1; k++) {
      const a = r0 + k;
      const b = r0 + k + 1;
      const c = r1 + k;
      const d = r1 + k + 1;
      idx.push(a, c, b, b, c, d);
    }
  }

  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  wallGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  wallGeo.setIndex(idx);
  wallGeo.computeVertexNormals();

  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const wallMesh = new THREE.Mesh(wallGeo, wallMat);
  wallMesh.name = 'bay-seawall';
  wallMesh.userData.disposeMaterial = true;
  out.customMeshes.push(wallMesh);

  // Tubular promenade railing along the seawall coping (batched into out.dark, 0 extra draw calls)
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 0.5) continue;
    const mx = (a.x + b.x) * 0.5;
    const mz = (a.z + b.z) * 0.5;
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    out.dark.push({ x: mx, y: promY + 0.95, z: mz, yaw, sx: 0.08, sy: 0.08, sz: segLen });
    out.dark.push({ x: a.x, y: promY + 0.48, z: a.z, yaw, sx: 0.09, sy: 0.96, sz: 0.09 });
  }
}
