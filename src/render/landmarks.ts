// Iconic track-agnostic Daytime Neo-Tokyo Hero Landmarks (`y0`-elevation-ready).
// Composes directly into existing CityBatches (plus shared `domes` batch) so 5 distinct skyline
// focal points add at most 1 instanced draw call across an entire city map.
import * as THREE from 'three';
import { cityAccent } from './buildingMaterials';
import { RENDER } from './renderConfig';
import type { CityBatches } from './cityKit';

export type LandmarkKind = 'broadcastSpire' | 'helixTower' | 'expoDome' | 'megaGate' | 'transitHub';

export interface LandmarkSpec {
  kind: LandmarkKind;
  x: number;
  y0: number;
  z: number;
  yaw: number;
  scale?: number;
  accentHex?: number;
  daylightSpire?: boolean;
}

const DEFAULT_ACCENTS: Record<LandmarkKind, number> = {
  broadcastSpire: 0x00e8ff,
  helixTower: 0xff36c6,
  expoDome: 0x00e8ff,
  megaGate: 0xff9a28,
  transitHub: 0x38b8ff,
};

/** Emits one iconic Neo-Tokyo skyline / plaza hero landmark into `out`. */
export function emitLandmark(out: CityBatches, spec: LandmarkSpec) {
  const { kind, x, y0, z, yaw } = spec;
  const s = spec.scale ?? 1;
  const accentHex = spec.accentHex ?? DEFAULT_ACCENTS[kind];
  const accentCol = cityAccent(accentHex, RENDER.neonBrightness * 1.28, x, z);
  const altHex = accentHex === 0x00e8ff ? 0xff36c6 : 0x00e8ff;
  const altCol = cityAccent(altHex, RENDER.neonBrightness * 1.18, x, z);
  const tx = Math.sin(yaw);
  const tz = Math.cos(yaw);
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  const tint = new THREE.Color(0xf4f8fc);

  if (kind === 'broadcastSpire') {
    // Daylight steelwork on the Shinkai landmark only.
    const white = new THREE.Color(0xfffaf1);
    const steel = spec.daylightSpire ? out.containers : out.glow;
    const rim = spec.daylightSpire ? white : accentCol;
    const baseH = 38 * s;
    const midH = 56 * s;
    const upperH = 32 * s;
    const mastH = 42 * s;

    // Wide tripod/quad steel exoskeleton truss plinth + recessed glazed atrium core
    if (spec.daylightSpire) {
      // White box-section columns and X braces use the existing painted batch.
      for (let i = 0; i < 4; i++) {
        const a = yaw+i*Math.PI/2;
        const dx = 12*s*Math.cos(a), dz = -12*s*Math.sin(a);
        const center = { x: x+dx, z: z+dz, yaw: a, color: white };
        out.containers.push({ ...center, x: x+dx-dz, z: z+dz+dx, y: y0+baseH/2, sx: 2*s, sy: baseH, sz: 2*s });
        for (const sign of [-1, 1]) {
          out.containers.push({ ...center, y: y0+baseH/2+sign*18*s, sx: 2*s, sy: 2*s, sz: 24*s });
          out.containers.push({ ...center, y: y0+baseH/2, pitch: sign*Math.atan2(36,24),
            sx: 1.2*s, sy: 1.2*s, sz: Math.hypot(36,24)*s });
        }
      }
    } else out.trusses.push({ x, y: y0 + baseH / 2, z, yaw, sx: 26 * s, sy: baseH, sz: 26 * s });
    out.tapered.push({ x, y: y0 + baseH / 2, z, yaw, sx: 20 * s, sy: baseH, sz: 20 * s, color: tint, style: 4 });
    // Four angled corner structural buttress fins anchoring the tower base
    for (let k = 0; k < 4; k++) {
      const a = yaw + (k * Math.PI) / 2 + Math.PI / 4;
      const dist = 12.5 * s;
      if (!spec.daylightSpire) out.fins.push({
        x: x + Math.sin(a) * dist,
        y: y0 + baseH * 0.42,
        z: z + Math.cos(a) * dist,
        yaw: a,
        sx: 3.4 * s,
        sy: baseH * 0.84,
        sz: 9 * s,
      });
    }

    // Slender tapered diagrid shaft climbing to lower observation deck
    const yMid = y0 + baseH;
    out.tapered.push({ x, y: yMid + midH / 2, z, yaw, sx: 14.5 * s, sy: midH, sz: 14.5 * s, color: tint, style: 4 });
    if (!spec.daylightSpire) out.trusses.push({ x, y: yMid + midH * 0.5, z, yaw, sx: 11.5 * s, sy: midH * 0.92, sz: 11.5 * s });

    // Lower circular cantilevered observation ring deck + glowing halo
    const yObs1 = yMid + midH;
    out.cylinders.push({ x, y: yObs1 + 3.8 * s, z, yaw, sx: 22 * s, sy: 7.6 * s, sz: 22 * s, color: tint, style: 0 });
    out.cylinders.push({ x, y: yObs1, z, yaw, sx: 23.2 * s, sy: 1.4 * s, sz: 23.2 * s, color: new THREE.Color(0xc8d4e4), style: 2 });
    out.cylinders.push({ x, y: yObs1 + 7.8 * s, z, yaw, sx: 23.2 * s, sy: 1.2 * s, sz: 23.2 * s, color: new THREE.Color(0xc8d4e4), style: 2 });
    for (let k = 0; k < 4; k++) {
      const a = yaw + (k * Math.PI) / 2;
      steel.push({
        x: x + Math.sin(a) * 11.5 * s,
        y: yObs1 + 0.2 * s,
        z: z + Math.cos(a) * 11.5 * s,
        yaw: a,
        sx: 12 * s,
        sy: 0.45 * s,
        sz: 0.45 * s,
        color: rim,
      });
    }

    // Upper slender drum + secondary sky-gallery pod
    const yUp = yObs1 + 8.4 * s;
    out.cylinders.push({ x, y: yUp + upperH / 2, z, yaw, sx: 8.6 * s, sy: upperH, sz: 8.6 * s, color: tint, style: 5 });
    const yObs2 = yUp + upperH;
    out.cylinders.push({ x, y: yObs2 + 2.8 * s, z, yaw, sx: 14.5 * s, sy: 5.6 * s, sz: 14.5 * s, color: tint, style: 4 });
    steel.push({ x, y: yObs2 + 5.8 * s, z, yaw, sx: 11 * s, sy: 0.55 * s, sz: 11 * s, color: spec.daylightSpire ? white : altCol });

    // Ultra-tall broadcast antenna needle + glowing aviation beacon tip
    const yMast = yObs2 + 6 * s;
    if (spec.daylightSpire) {
      out.containers.push({ x, y: yMast + mastH / 2, z, yaw, sx: 1.5*s, sy: mastH, sz: 1.5*s, color: white });
      for (let i = 0; i < 8; i++) {
        const a = yaw+i*Math.PI/4;
        out.containers.push({ x: x+Math.sin(a)*7*s, y: yMid+midH/2, z: z+Math.cos(a)*7*s,
          yaw: a, sx: 0.95*s, sy: midH, sz: 1.1*s, color: white });
      }
    } else out.dark.push({ x, y: yMast + mastH / 2, z, yaw, sx: 1.15 * s, sy: mastH, sz: 1.15 * s });
    if (!spec.daylightSpire) out.trusses.push({ x, y: yMast + mastH * 0.28, z, yaw, sx: 3.4 * s, sy: mastH * 0.56, sz: 3.4 * s });
    out.glow.push({ x, y: yMast + mastH * 0.96, z, yaw, sx: 1.8 * s, sy: 2.2 * s, sz: 1.8 * s, color: accentCol });
  } else if (kind === 'helixTower') {
    // 2. Sculptural Twisted Helix Skyscraper (~115 m * s) — 11 progressively rotated chamfered tiers!
    const tiers = 11;
    const tierH = 10.2 * s;
    const baseW = 24 * s;
    for (let t = 0; t < tiers; t++) {
      const frac = t / (tiers - 1);
      const scaleW = baseW * (1 - frac * 0.38);
      const scaleD = scaleW * 0.84;
      const ty = y0 + t * tierH + tierH / 2;
      const tierYaw = yaw + t * 0.135; // ~7.7° graceful twist per tier
      const st = t % 3 === 0 ? 5 : 4;
      out.chamfered.push({ x, y: ty, z, yaw: tierYaw, sx: scaleD, sy: tierH * 0.94, sz: scaleW, color: tint, style: st });
      // Projecting slab collar between rotated tiers
      out.dark.push({ x, y: ty + tierH * 0.48, z, yaw: tierYaw, sx: scaleD * 1.04, sy: 0.55 * s, sz: scaleW * 1.04 });
      // Illuminated accent strip tracing the twisting spine
      const rOff = scaleD * 0.52;
      out.glow.push({
        x: x + Math.cos(tierYaw) * rOff,
        y: ty,
        z: z - Math.sin(tierYaw) * rOff,
        yaw: tierYaw,
        sx: 0.35 * s,
        sy: tierH * 0.82,
        sz: 0.35 * s,
        color: t % 2 === 0 ? accentCol : altCol,
      });
    }
    const topY = y0 + tiers * tierH;
    const topYaw = yaw + tiers * 0.135;
    out.wedges.push({ x, y: topY + 5 * s, z, yaw: topYaw, sx: 12 * s, sy: 10 * s, sz: 13 * s, color: tint, style: 4 });
    out.dark.push({ x, y: topY + 18 * s, z, yaw: topYaw, sx: 0.6 * s, sy: 18 * s, sz: 0.6 * s });
  } else if (kind === 'expoDome') {
    // 3. Ribbed Cyber-Arena / Expo Stadium Dome (~42 m tall × 58 m wide)
    const diam = 54 * s;
    const podH = 10 * s;
    const domeH = 26 * s;
    // Broad circular sunlit concrete stadium drum podium
    out.cylinders.push({ x, y: y0 + podH / 2, z, yaw, sx: diam, sy: podH, sz: diam * 0.86, color: tint, style: 5 });
    out.cylinders.push({ x, y: y0 + podH + 0.7 * s, z, yaw, sx: diam * 1.04, sy: 1.4 * s, sz: diam * 0.9, color: new THREE.Color(0xc8d4e4), style: 2 });
    // Sculpted ribbed diagrid dome shell
    out.domes.push({ x, y: y0 + podH + domeH / 2, z, yaw, sx: diam * 0.94, sy: domeH, sz: diam * 0.8, color: tint, style: 4 });
    // 8 radial slanted structural fin buttresses hugging the stadium exterior
    for (let k = 0; k < 8; k++) {
      const a = yaw + (k * Math.PI) / 4;
      const rr = diam * 0.45;
      out.fins.push({
        x: x + Math.sin(a) * rr * 0.95,
        y: y0 + podH + domeH * 0.25,
        z: z + Math.cos(a) * rr * 0.86,
        yaw: a,
        sx: 1.8 * s,
        sy: (podH + domeH * 0.52),
        sz: 7.5 * s,
      });
    }
    // Floating HDR stadium halo ring bars crowning the dome rim
    for (let k = 0; k < 6; k++) {
      const a = yaw + (k * Math.PI) / 3;
      const rr = diam * 0.34;
      out.glow.push({
        x: x + Math.sin(a) * rr,
        y: y0 + podH + domeH * 0.72,
        z: z + Math.cos(a) * rr * 0.86,
        yaw: a,
        sx: 14 * s,
        sy: 0.45 * s,
        sz: 0.45 * s,
        color: accentCol,
      });
    }
  } else if (kind === 'megaGate') {
    // 4. Monumental Sky-Arch Portal Monolith (~105 m tall × 50 m wide)
    const totalH = 102 * s;
    const legW = 14 * s;
    const legD = 20 * s;
    const halfGap = 16 * s;
    for (const side of [-1, 1] as const) {
      const lx = x + tx * (side * halfGap);
      const lz = z + tz * (side * halfGap);
      out.tapered.push({ x: lx, y: y0 + totalH * 0.45, z: lz, yaw, sx: legD, sy: totalH * 0.9, sz: legW, color: tint, style: 2 });
      out.dark.push({ x: lx, y: y0 + totalH * 0.5, z: lz, yaw, sx: legD * 1.04, sy: 1.6 * s, sz: legW * 1.04 });
      out.glow.push({
        x: lx - tx * (side * legW * 0.48) + rx * (legD * 0.35),
        y: y0 + totalH * 0.44,
        z: lz - tz * (side * legW * 0.48) + rz * (legD * 0.35),
        yaw,
        sx: 0.4 * s,
        sy: totalH * 0.72,
        sz: 0.4 * s,
        color: side < 0 ? accentCol : altCol,
      });
    }
    // Colossal sky-bridge crown spanning both legs
    const crownY = y0 + totalH * 0.84;
    const spanW = halfGap * 2 + legW * 1.15;
    out.trusses.push({ x, y: crownY - 4.2 * s, z, yaw, sx: legD * 0.72, sy: 5.2 * s, sz: spanW * 0.86 });
    out.chamfered.push({ x, y: crownY + 5.5 * s, z, yaw, sx: legD * 0.95, sy: 13 * s, sz: spanW, color: tint, style: 5 });
    out.dark.push({ x, y: crownY + 12.6 * s, z, yaw, sx: legD * 1.02, sy: 1.4 * s, sz: spanW * 1.03 });
    out.glow.push({ x, y: crownY - 1.4 * s, z, yaw, sx: legD * 0.96, sy: 0.42 * s, sz: spanW * 0.94, color: accentCol });
  } else {
    // 5. Elevated Multi-Deck Cyber Transit Hub (~34 m tall × 46 m long)
    const hubW = 44 * s;
    const hubD = 22 * s;
    const baseH = 12 * s;
    const hallH = 15 * s;
    out.chamfered.push({ x, y: y0 + baseH / 2, z, yaw, sx: hubD, sy: baseH, sz: hubW, color: tint, style: 6 });
    out.trusses.push({ x, y: y0 + baseH + 2.2 * s, z, yaw, sx: hubD * 1.06, sy: 3.4 * s, sz: hubW * 0.96 });
    out.wedges.push({ x, y: y0 + baseH + 3.6 * s + hallH / 2, z, yaw, sx: hubD * 0.96, sy: hallH, sz: hubW * 0.92, color: tint, style: 4 });
    // Flanking curved holographic arrival screens on the concourse corners
    for (const side of [-1, 1] as const) {
      out.curvedSigns.push({
        x: x + tx * (side * hubW * 0.44) + rx * (hubD * 0.46),
        y: y0 + baseH * 0.72,
        z: z + tz * (side * hubW * 0.44) + rz * (hubD * 0.46),
        yaw: yaw + (side > 0 ? 0.55 : -0.55),
        sx: 5.5 * s,
        sy: 4.5 * s,
        sz: 5.5 * s,
        color: cityAccent(accentHex, 1, x, z),
        variant: 6,
      });
    }
    out.glow.push({ x, y: y0 + baseH + 0.4 * s, z, yaw, sx: hubD * 1.06, sy: 0.32 * s, sz: hubW * 0.96, color: accentCol });
  }
}
