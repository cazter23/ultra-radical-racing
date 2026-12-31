// Curved / elevation-ready arched neon-ringed highway tunnel emitter (Reference 2.png).
// Track-agnostic & elevation-ready (`y0` / per-sample 3D route frames) for flat and 3D tracks alike.
import * as THREE from 'three';
import { cityAccent } from './buildingMaterials';
import { RENDER } from './renderConfig';
import { glow } from './glow';
import type { CityBatches } from './cityKit';
import { applyTunnelVaultShader } from './surfaceShader';
import type { TunnelTheme } from '../track/route';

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
