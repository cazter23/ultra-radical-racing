// Shared Node-safe polyline compilation/sampling and tunnel-fan rotor geometry for motion rigs.
// Extracted verbatim from the per-circuit *Motion.ts copies. `samplePolylineInto` clamps distance
// to `[0, total]` (Arashi/Kurogane/Minato/Yotsuba); `samplePolylineWrappedInto` wraps modulo
// `total` (Kazan conveyor buckets loop forever) — both preserve their original semantics exactly.
import * as THREE from 'three';
import { Harbour } from './harbourArt';

export interface PolylineSeg {
  x0: number;
  y0: number;
  z0: number;
  dx: number;
  dy: number;
  dz: number;
  len: number;
  dStart: number;
  yaw: number;
  pitch: number;
}

export interface CompiledPolyline {
  segs: PolylineSeg[];
  total: number;
}

export function compilePolyline(pts: readonly (readonly [number, number, number])[]): CompiledPolyline {
  const segs: PolylineSeg[] = [];
  let total = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0, z0] = pts[i];
    const [x1, y1, z1] = pts[i + 1];
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const horiz = Math.hypot(dx, dz) || 1;
    const len = Math.hypot(dx, dy, dz) || 1;
    segs.push({
      x0,
      y0,
      z0,
      dx,
      dy,
      dz,
      len,
      dStart: total,
      yaw: Math.atan2(dx, dz),
      pitch: -Math.atan2(dy, horiz),
    });
    total += len;
  }
  return { segs, total };
}

export function samplePolylineInto(
  path: CompiledPolyline,
  dist: number,
  outPos: THREE.Vector3,
  outAngles?: { yaw: number; pitch: number },
): number {
  const d = Math.max(0, Math.min(path.total, dist));
  for (const s of path.segs) {
    if (d <= s.dStart + s.len || s === path.segs[path.segs.length - 1]) {
      const f = (d - s.dStart) / s.len;
      outPos.set(s.x0 + s.dx * f, s.y0 + s.dy * f, s.z0 + s.dz * f);
      if (outAngles) {
        outAngles.yaw = s.yaw;
        outAngles.pitch = s.pitch;
      }
      return s.yaw;
    }
  }
  return 0;
}

export function samplePolylineWrappedInto(
  path: CompiledPolyline,
  dist: number,
  outPos: THREE.Vector3,
): number {
  if (path.segs.length === 0) return 0;
  const d = ((dist % path.total) + path.total) % path.total;
  for (let i = 0; i < path.segs.length; i++) {
    const s = path.segs[i];
    if (d <= s.dStart + s.len || i === path.segs.length - 1) {
      const f = (d - s.dStart) / s.len;
      outPos.set(s.x0 + s.dx * f, s.y0 + s.dy * f, s.z0 + s.dz * f);
      return s.yaw;
    }
  }
  return 0;
}

/** Four-blade tunnel ceiling fan rotor (spins around local Y axis). */
export function buildTunnelFanRotorGeo(hubHex: number, bladeHex: number, bladeReach = 1.05): THREE.BufferGeometry {
  const h = new Harbour();
  h.cylinder(0, 0, 0, 0.52, 0.22, hubHex);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    h.beam([Math.sin(a) * 0.2, 0, Math.cos(a) * 0.2], [Math.sin(a) * bladeReach, 0, Math.cos(a) * bladeReach], 0.26, bladeHex, 0.06);
  }
  return h.finish().geometry;
}
