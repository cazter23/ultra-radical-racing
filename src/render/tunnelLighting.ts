import type { PlanFrame } from './cityPlanning';

export const TUNNEL_WAVE_K = 0.28;
export const TUNNEL_WAVE_OMEGA = 6.5;

export function tunnelSequencePhase(x: number, time: number, startX: number, dirX: number) {
  return (x - startX) * dirX * TUNNEL_WAVE_K - time * TUNNEL_WAVE_OMEGA;
}

export function tunnelSequenceIntensity(x: number, time: number, startX: number, dirX: number) {
  return 0.5 + 0.5 * Math.cos(tunnelSequencePhase(x, time, startX, dirX));
}

export interface TunnelLightSample {
  level: number;
  portal: number;
  wave: number;
  rib: number;
}

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/**
 * Samples smooth authored Bay Tunnel illumination at world position `(x, y, z)` and race time `time`.
 * Enforces elevation and lateral locality so streets below or beside the elevated vault receive zero tint.
 */
export function sampleTunnelLight(
  x: number,
  y: number,
  z: number,
  time: number,
  frames: readonly PlanFrame[],
  out: TunnelLightSample = { level: 0, portal: 0, wave: 0, rib: 0 },
): TunnelLightSample {
  if (frames.length < 2) {
    out.level = out.portal = out.wave = out.rib = 0;
    return out;
  }
  const start = frames[0];
  const end = frames[frames.length - 1];
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) {
    out.level = out.portal = out.wave = out.rib = 0;
    return out;
  }
  const tx = dx / len;
  const tz = dz / len;
  const rx = -tz;
  const rz = tx;
  const px = x - start.x;
  const pz = z - start.z;
  const along = px * tx + pz * tz;
  const lat = Math.abs(px * rx + pz * rz);
  const dy = Math.abs(y - start.y);
  const halfW = (start.leftOuter + start.rightOuter) * 0.5 + 0.75;

  if (dy > 3.5 || lat > halfW + 1.5 || along < -14 || along > len + 14) {
    out.level = out.portal = out.wave = out.rib = 0;
    return out;
  }

  const enter = smoothstep(-10, 12, along);
  const exit = 1 - smoothstep(len - 12, len + 10, along);
  const latFade = 1 - smoothstep(halfW - 0.5, halfW + 1.5, lat);
  const yFade = 1 - smoothstep(1.8, 3.5, dy);
  const level = enter * exit * latFade * yFade;

  const enterPortal = Math.exp(-(((along - 1) / 8.5) ** 2));
  const exitPortal = Math.exp(-(((along - (len - 1)) / 8.5) ** 2));
  const portal = Math.min(1, Math.max(enterPortal, exitPortal));
  const dirX = Math.sign(end.x - start.x) || -1;
  const wave = tunnelSequenceIntensity(x, time, start.x, dirX);
  const rib = 0.5 + 0.5 * Math.cos((along * Math.PI * 2) / 12);

  out.level = level;
  out.portal = portal;
  out.wave = wave;
  out.rib = rib;
  return out;
}
