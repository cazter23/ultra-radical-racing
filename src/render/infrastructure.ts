// Multi-level Neo-Tokyo infrastructure & harbour/industrial resource pack:
//  1) Curved / elevation-ready arched neon-ringed highway tunnel (Reference 2.png)
//  2) Elevated monorail viaduct with streamlined multi-car futuristic train (Reference 1.webp)
//  3) Glazed commercial pedestrian skybridges (Reference 1.webp)
//  4) Harbour / industrial yards: colourful shipping container stacks + tall steel gantry cranes
// Track-agnostic & elevation-ready (`y0` / per-sample 3D route frames) for flat and 3D tracks alike.
import * as THREE from 'three';
import { RENDER } from './renderConfig';
import { glow } from '../track/trackMesh';
import type { CityBatches } from './cityKit';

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
) {
  if (frames.length < 3) return;
  const archSegs = 12;
  const wallRise = 2.6; // vertical side wall height before arch springs
  const archHeadroom = 9.4; // apex height above road surface

  const pos: number[] = [];
  const idx: number[] = [];
  const ringVerts = archSegs + 1;

  for (let f = 0; f < frames.length; f++) {
    const fr = frames[f];
    const spanL = fr.leftOuter + 0.85;
    const spanR = fr.rightOuter + 0.85;
    const mid = (spanR - spanL) * 0.5;
    const halfW = (spanL + spanR) * 0.5;
    const archRise = archHeadroom - wallRise;

    for (let s = 0; s <= archSegs; s++) {
      // Walk from left base (a = PI) over apex (a = PI/2) to right base (a = 0)
      const a = Math.PI * (1 - s / archSegs);
      const lat = mid + Math.cos(a) * halfW;
      const y = fr.y + (s === 0 || s === archSegs ? 0 : wallRise + Math.sin(a) * archRise);
      pos.push(fr.x + fr.rx * lat, y, fr.z + fr.rz * lat);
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
      idx.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    color: 0x58667a,
    roughness: 0.72,
    metalness: 0.28,
    side: THREE.DoubleSide,
  });
  const vaultMesh = new THREE.Mesh(geo, mat);
  vaultMesh.userData.disposeMaterial = true;
  out.customMeshes.push(vaultMesh);

  // Heavy entrance & exit architectural portal collars + repeating arched HDR neon ceiling rings
  const ringStep = Math.max(1, Math.floor(frames.length / 8));
  for (let f = 0; f < frames.length; f++) {
    const isPortal = f === 0 || f === frames.length - 1;
    const isRing = isPortal || f % ringStep === 0;
    if (!isRing) continue;
    const fr = frames[f];
    const yaw = Math.atan2(fr.tx, fr.tz);
    const spanL = fr.leftOuter + 0.85;
    const spanR = fr.rightOuter + 0.85;
    const mid = (spanR - spanL) * 0.5;
    const halfW = (spanL + spanR) * 0.5;
    const archRise = archHeadroom - wallRise;
    const hex = (Math.floor(f / ringStep) % 2 === 0) ? accentHex : altHex;
    const ringCol = glow(hex, RENDER.neonBrightness * (isPortal ? 1.45 : 1.25));

    // Segmented glowing light arch tucked just inside the concrete vault roof
    const lightSegs = 7;
    for (let k = 0; k < lightSegs; k++) {
      const t = (k + 0.5) / lightSegs;
      const a = Math.PI * (0.14 + t * 0.72);
      const lat = mid + Math.cos(a) * (halfW - 0.35);
      const ly = fr.y + wallRise + Math.sin(a) * (archRise - 0.35);
      const segW = (halfW * Math.PI * 0.72) / lightSegs * 0.72;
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

    // Thick sunlit architectural concrete/steel portal frame pillars at entrance & exit
    if (isPortal) {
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
    }
  }
}

/**
 * Emits a Reference-1 elevated monorail concrete guideway viaduct + T-piers spanning high across a
 * street canyon, complete with a sleek articulated 3-car futuristic monorail train!
 */
export function emitMonorailViaduct(out: CityBatches, span: SkybridgeSpan) {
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
    color: glow(accentHex, RENDER.neonBrightness * 1.15),
  });

  // Streamlined 3-car futuristic monorail train cruising above the street (pearl-white + cyan stripe!)
  const carLen = 11.2;
  const carGap = 0.6;
  const carH = 2.95;
  const carW = 2.65;
  const trainY = beamY + 1.35 + carH / 2;
  const trainShift = -3.0; // slightly off-centre for dynamic motion feel
  const trainYaw = yaw + Math.PI / 2; // wedges slope cleanly along the viaduct axis!
  const pearl = new THREE.Color(0xf4f8fc);
  const stripeCol = glow(accentHex, RENDER.neonBrightness * 1.35);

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
    color: glow(accentHex, RENDER.neonBrightness * 1.05),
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
