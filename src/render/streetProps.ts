// M7: Dense Close-to-Road "Friction" Street Props & Kerbside Parked Cars.
// Track-agnostic & y0-elevation-aware so any flat or 3D city track can emit kiosks, utilities,
// canopies, floodlights, parked cars and split-gore attenuators cleanly.
import * as THREE from 'three';
import { cityAccent } from './buildingMaterials';
import { RENDER } from './renderConfig';
import { glow } from './glow';
import { getCircuitVisualTheme } from '../track/circuitVisualThemes';
import type { RoadSurfaceTheme } from '../track/route';
import type { CityBatches } from './cityKit';

const TITANIUM_LIGHT = new THREE.Color(0xdce4ef);
const HARBOUR_YELLOW = new THREE.Color(0xe6b422);
const UTILITY_GREY = new THREE.Color(0xbcc4d0);

const PARKED_CAR_PALETTE = [
  0xdce4ef, // pearl silver
  0x325a8c, // midnight steel blue
  0xc83e48, // crimson red
  0x2c3442, // graphite slate
  0xe48828, // tangerine
  0x3c7864, // muted teal
] as const;

/**
 * M7a: Neo-Tokyo vending kiosk / ticket totem (1.4 × 2.3 × 0.85 m) for downtown/commercial sidewalks.
 * 0 new draw calls.
 */
export function emitVendingKiosk(
  out: CityBatches,
  x: number,
  y0: number,
  z: number,
  yaw: number,
  accentHex = 0x00e8ff,
  theme: RoadSurfaceTheme = 'cyber',
) {
  const kSpec = getCircuitVisualTheme(theme).kiosk;
  if (kSpec.variant === 'lanternNotice') {
    // Traditional carved stone lantern / wooden Old-Town notice board (zero cyber vending machine)
    out.containers.push({ x, y: y0 + 0.55, z, yaw, sx: 0.72, sy: 1.1, sz: 0.72, color: new THREE.Color(kSpec.cabinetHex) });
    out.dark.push({ x, y: y0 + 1.45, z, yaw, sx: 1.25, sy: 0.85, sz: 0.22 });
    out.containers.push({ x, y: y0 + 2.05, z, yaw, sx: 1.55, sy: 0.24, sz: 0.65, color: new THREE.Color(0x4a3428) });
    out.glow.push({ x, y: y0 + 1.45, z, yaw, sx: 0.52, sy: 0.42, sz: 0.26, color: glow(0xffcf78, RENDER.lampBrightness * 0.95) });
    return;
  }
  if (kSpec.variant === 'industrialCabinet') {
    // Rugged steel fire-hose / hydro-telemetry / port control cabinet
    const cabCol = new THREE.Color(kSpec.cabinetHex);
    out.containers.push({ x, y: y0 + 0.95, z, yaw, sx: 1.25, sy: 1.9, sz: 0.78, color: cabCol });
    out.dark.push({ x, y: y0 + 1.95, z, yaw, sx: 1.34, sy: 0.12, sz: 0.86 });
    out.glow.push({ x, y: y0 + 2.15, z, yaw, sx: 0.28, sy: 0.24, sz: 0.28, color: glow(0xff9628, Math.max(1.0, RENDER.neonBrightness)) });
    return;
  }
  if (kSpec.variant === 'tougeSandBox') {
    // Japanese mountain emergency fire-sand box + tall curve-mirror reflector post
    out.containers.push({ x, y: y0 + 0.45, z, yaw, sx: 1.1, sy: 0.9, sz: 0.75, color: new THREE.Color(kSpec.cabinetHex) });
    out.dark.push({ x, y: y0 + 1.55, z, yaw, sx: 0.14, sy: 3.1, sz: 0.14 });
    out.containers.push({ x, y: y0 + 2.85, z, yaw, sx: 0.72, sy: 0.72, sz: 0.14, color: new THREE.Color(0xf4a828) });
    return;
  }

  const effectiveHex = kSpec.accentHexOverride ?? accentHex;
  out.containers.push({ x, y: y0 + 1.15, z, yaw, sx: 1.4, sy: 2.3, sz: 0.85, color: TITANIUM_LIGHT });
  // Front recessed bezel + backlit display band
  const fx = x + Math.sin(yaw) * 0.43;
  const fz = z + Math.cos(yaw) * 0.43;
  out.dark.push({ x: fx, y: y0 + 1.32, z: fz, yaw, sx: 1.12, sy: 1.35, sz: 0.06 });
  out.glow.push({
    x: x + Math.sin(yaw) * 0.46,
    y: y0 + 1.42,
    z: z + Math.cos(yaw) * 0.46,
    yaw,
    sx: 0.96,
    sy: 0.78,
    sz: 0.04,
    color: cityAccent(effectiveHex, RENDER.neonBrightness * 1.05, x, z),
  });
}

/**
 * M7b: Sidewalk bollard 3-pack + concrete/steel utility transformer cabinet (1.5 × 1.6 × 1.0 m).
 * 0 new draw calls.
 */
export function emitUtilityCluster(
  out: CityBatches,
  x: number,
  y0: number,
  z: number,
  yaw: number,
  theme: RoadSurfaceTheme = 'cyber',
) {
  const uSpec = getCircuitVisualTheme(theme).utility;
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  const cabColor = new THREE.Color(uSpec.cabinetHex);
  out.containers.push({ x, y: y0 + 0.8, z, yaw, sx: 1.5, sy: 1.6, sz: 1.0, color: cabColor });
  out.dark.push({ x, y: y0 + 1.64, z, yaw, sx: 1.58, sy: 0.1, sz: 1.08 });

  const ringCol = cityAccent(uSpec.ringHex, RENDER.neonBrightness * 1.15);
  const capCol = new THREE.Color(uSpec.capHex);
  for (let i = 0; i < 3; i++) {
    const off = 1.25 + i * 0.85;
    const bx = x + rx * off;
    const bz = z + rz * off;
    out.dark.push({ x: bx, y: y0 + 0.5, z: bz, yaw, sx: 0.2, sy: 1.0, sz: 0.2 });
    if (uSpec.useGlowRing) {
      out.glow.push({ x: bx, y: y0 + 0.9, z: bz, yaw, sx: 0.22, sy: 0.08, sz: 0.22, color: ringCol });
    } else {
      out.containers.push({ x: bx, y: y0 + 0.94, z: bz, yaw, sx: 0.24, sy: 0.12, sz: 0.24, color: capCol });
    }
  }
}

/**
 * M7c: Commercial sidewalk cafe canopy / awning (4.2 × 2.8 × 2.2 m) for wide sidewalks (`setback >= 3 m`).
 * 0 new draw calls.
 */
export function emitSidewalkCanopy(
  out: CityBatches,
  x: number,
  y0: number,
  z: number,
  yaw: number,
  accentHex = 0x00e8ff,
  theme: RoadSurfaceTheme = 'cyber',
) {
  const caSpec = getCircuitVisualTheme(theme).canopy;
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  const roofHex = caSpec.roofAltHex !== null && Math.abs(Math.floor(x + z)) % 2 !== 0
    ? caSpec.roofAltHex
    : caSpec.roofHex;
  const roofCol = new THREE.Color(roofHex);
  out.containers.push({ x, y: y0 + 2.75, z, yaw, sx: 4.2, sy: 0.16, sz: 2.2, color: roofCol });

  if (caSpec.useGlowStrip) {
    const stripHex = caSpec.stripHexOverride ?? accentHex;
    out.glow.push({
      x,
      y: y0 + 2.64,
      z,
      yaw,
      sx: 3.8,
      sy: 0.06,
      sz: 0.12,
      color: cityAccent(stripHex, RENDER.neonBrightness * 1.05, x, z),
    });
  } else {
    // Warm traditional lantern / industrial ceiling light under canopy (zero neon cyan bar)
    out.glow.push({
      x,
      y: y0 + 2.52,
      z,
      yaw,
      sx: 0.42,
      sy: 0.24,
      sz: 0.42,
      color: glow(0xffcf78, Math.max(0.9, RENDER.lampBrightness * 0.9)),
    });
  }
  for (const sx of [-1.85, 1.85]) {
    for (const sz of [-0.85, 0.85]) {
      const px = x + rx * sx + Math.sin(yaw) * sz;
      const pz = z + rz * sx + Math.cos(yaw) * sz;
      out.dark.push({ x: px, y: y0 + 1.35, z: pz, yaw, sx: 0.1, sy: 2.7, sz: 0.1 });
    }
  }
}

/**
 * M7d: Dockside steel harbour floodlight mast (9 m, scaled to the street: the first 12 m mast with a 2.2 m
 * head dwarfed the kiosks beside it) + optional heavy yellow/grey mooring bollards. 0 new draw calls.
 */
export function emitHarbourFloodlight(
  out: CityBatches,
  x: number,
  y0: number,
  z: number,
  yaw: number,
  includeMooringBollards = true,
) {
  const H = 9.0;
  // Slim steel lattice mast on a small concrete footing
  out.containers.push({ x, y: y0 + 0.2, z, yaw, sx: 0.8, sy: 0.4, sz: 0.8, color: UTILITY_GREY });
  out.trusses.push({ x, y: y0 + H * 0.5, z, yaw, sx: 0.38, sy: H, sz: 0.38 });
  // Floodlight head: short cross-arm with two lamp boxes facing the road
  out.dark.push({ x, y: y0 + H + 0.1, z, yaw, sx: 1.3, sy: 0.14, sz: 0.14 });
  for (const off of [-0.45, 0.45]) {
    const lx = x + Math.cos(yaw) * off;
    const lz = z - Math.sin(yaw) * off;
    out.dark.push({ x: lx, y: y0 + H + 0.22, z: lz, yaw, sx: 0.48, sy: 0.3, sz: 0.26 });
    out.glow.push({
      x: lx + Math.sin(yaw) * 0.14,
      y: y0 + H + 0.2,
      z: lz + Math.cos(yaw) * 0.14,
      yaw,
      sx: 0.4,
      sy: 0.22,
      sz: 0.04,
      color: cityAccent(0xfff4dc, RENDER.neonBrightness * 1.2),
    });
  }

  if (includeMooringBollards) {
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    for (const off of [-2.2, 2.2]) {
      const bx = x + rx * off;
      const bz = z + rz * off;
      out.containers.push({ x: bx, y: y0 + 0.35, z: bz, yaw, sx: 0.55, sy: 0.7, sz: 0.55, color: HARBOUR_YELLOW });
      out.dark.push({ x: bx, y: y0 + 0.72, z: bz, yaw, sx: 0.68, sy: 0.14, sz: 0.68 });
    }
  }
}

/**
 * M7e: One merged low-poly sedan (`4.2 m` along Z, front at +Z, `1.85 m` wide, `1.45 m` tall, base at `y = 0`)
 * for instanced kerbside parked cars (`batches.parkedCars`, +1 draw call). The body is an extruded side
 * profile (hood, cowl, rear deck), the greenhouse a narrower trapezoid with a raked windscreen, and the
 * wheels hexagonal discs. Vertex colours: white on painted panels (the instance colour shows), dark glass
 * and tyres everywhere else. Flat-shaded, non-indexed, 44 triangles.
 */
export function createParkedCarGeometry() {
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const PAINT = [1, 1, 1];
  const GLASS = [0.1, 0.13, 0.17];
  const TYRE = [0.05, 0.05, 0.06];
  /** One flat triangle, wound so its normal points away from `inside` (convex parts). */
  const tri = (a: number[], b: number[], c: number[], rgb: number[], inside: readonly number[]) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    let verts = [a, b, c];
    if (nx * (a[0] - inside[0]) + ny * (a[1] - inside[1]) + nz * (a[2] - inside[2]) < 0) {
      verts = [a, c, b];
      nx = -nx; ny = -ny; nz = -nz;
    }
    for (const p of verts) {
      pos.push(p[0], p[1], p[2]);
      nrm.push(nx, ny, nz);
      col.push(rgb[0], rgb[1], rgb[2]);
    }
  };
  /**
   * Extrudes a convex side profile (z, y) across x in [-w, w]. `colors[i]` paints the side quad from point i
   * to i + 1; null skips it (hidden underside). Caps take `capColor`.
   */
  const prism = (profile: readonly (readonly [number, number])[], w: number, colors: readonly (number[] | null)[], capColor: number[]) => {
    const n = profile.length;
    let cz = 0;
    let cy = 0;
    for (const [z, y] of profile) {
      cz += z / n;
      cy += y / n;
    }
    const inside = [0, cy, cz];
    const R = profile.map(([z, y]) => [w, y, z]);
    const L = profile.map(([z, y]) => [-w, y, z]);
    for (let i = 1; i < n - 1; i++) {
      tri(R[0], R[i], R[i + 1], capColor, inside);
      tri(L[0], L[i], L[i + 1], capColor, inside);
    }
    for (let i = 0; i < n; i++) {
      const c = colors[i];
      if (!c) continue;
      const j = (i + 1) % n;
      tri(R[i], L[i], L[j], c, inside);
      tri(R[i], L[j], R[j], c, inside);
    }
  };

  // Lower body, front at +Z: tail-bottom, nose-bottom, nose-top, cowl, rear deck, tail-top.
  const body = [[-2.1, 0.3], [2.1, 0.3], [2.1, 0.68], [0.95, 0.9], [-1.45, 0.92], [-2.1, 0.8]] as const;
  prism(body, 0.925, [null, PAINT, PAINT, PAINT, PAINT, PAINT], PAINT);
  // Greenhouse: windscreen, roof, rear window; narrower than the body. Base (last side) hidden.
  const cabin = [[0.95, 0.9], [0.25, 1.45], [-0.95, 1.43], [-1.3, 0.92]] as const;
  prism(cabin, 0.78, [GLASS, PAINT, GLASS, null], GLASS);

  // Wheels: hexagonal discs just proud of the body sides at both axles, facing outward.
  for (const zAxle of [1.3, -1.3]) {
    for (const side of [1, -1]) {
      const x = side * 0.94;
      const pts: number[][] = [];
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        pts.push([x, 0.34 + Math.sin(a) * 0.34, zAxle + Math.cos(a) * 0.34]);
      }
      const inside = [x - side, 0.34, zAxle];
      for (let k = 1; k < 5; k++) tri(pts[0], pts[k], pts[k + 1], TYRE, inside);
    }
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

/**
 * M7e: Emits a static kerbside parked car behind road barriers (`batches.parkedCars`, +1 shared draw call).
 */
export function emitParkedCar(
  out: CityBatches,
  x: number,
  y0: number,
  z: number,
  yaw: number,
  colorHex?: number,
) {
  const hex =
    colorHex ??
    PARKED_CAR_PALETTE[Math.abs(Math.floor(x * 7 + z * 13)) % PARKED_CAR_PALETTE.length];
  out.parkedCars.push({
    x,
    y: y0,
    z,
    yaw,
    sx: 1,
    sy: 1,
    sz: 1,
    color: new THREE.Color(hex),
  });
}

/**
 * Split-fork V-gore crash attenuator nose placed cleanly between diverging legal-split lanes.
 * Local +Z faces downstream into the split; local -Z faces approaching drivers. 0 new draw calls.
 */
export function emitSplitGoreAttenuator(
  out: CityBatches,
  x: number,
  y0: number,
  z: number,
  yaw: number,
  theme: 'cyber' | 'touge' | 'harbour' | 'dam' | 'metro' | 'wangan' | 'heritage' | 'industrial' = 'cyber',
) {
  const tx = Math.sin(yaw);
  const tz = Math.cos(yaw);
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  const at = (lat: number, along: number, y: number) => ({
    x: x + rx * lat + tx * along,
    y: y0 + y,
    z: z + rz * lat + tz * along,
  });

  // Compact cantilevered base plinth grounding the gore cluster on both ground & elevated decks
  const gSpec = getCircuitVisualTheme(theme).splitGore;
  const baseCol = new THREE.Color(gSpec.baseHex);
  const pBase = at(0, 0.25, 0.14);
  out.containers.push({ x: pBase.x, y: pBase.y, z: pBase.z, yaw, sx: 2.1, sy: 0.28, sz: 2.6, color: baseCol });

  if (gSpec.variant === 'heritage') {
    // Dressed stone island + dark cast-iron bollards with brass caps + enamel split direction post
    const stone = new THREE.Color(0xc8c0b0);
    const brass = new THREE.Color(gSpec.altHex);
    const cream = new THREE.Color(0xf2ead8);
    const verm = new THREE.Color(gSpec.primaryHex);
    for (const [lat, along] of [[0, -0.75], [-0.62, 0.15], [0.62, 0.15]] as const) {
      const p = at(lat, along, 0.58);
      out.dark.push({ x: p.x, y: p.y, z: p.z, yaw, sx: 0.22, sy: 0.92, sz: 0.22 });
      const cap = at(lat, along, 1.08);
      out.containers.push({ x: cap.x, y: cap.y, z: cap.z, yaw, sx: 0.26, sy: 0.1, sz: 0.26, color: brass });
    }
    const post = at(0, 0.85, 1.55);
    out.dark.push({ x: post.x, y: post.y, z: post.z, yaw, sx: 0.18, sy: 2.8, sz: 0.18 });
    const board = at(0, 0.85, 2.35);
    out.containers.push({ x: board.x, y: board.y, z: board.z, yaw, sx: 1.85, sy: 0.95, sz: 0.14, color: cream });
    const trim = at(0, 0.85, 2.86);
    out.containers.push({ x: trim.x, y: trim.y, z: trim.z, yaw, sx: 1.95, sy: 0.12, sz: 0.18, color: verm });
    const curb = at(0, -0.75, 0.34);
    out.containers.push({ x: curb.x, y: curb.y, z: curb.z, yaw, sx: 0.8, sy: 0.36, sz: 0.8, color: stone });
    return;
  }

  if (gSpec.variant === 'cushion') {
    // Sleek expressway crash cushion nose + angled glowing LED split-chevron wedge
    const glowPrimary = glow(gSpec.primaryHex, Math.max(1.2, RENDER.neonBrightness * 1.35));
    const glowAlt = glow(gSpec.altHex, Math.max(1.15, RENDER.neonBrightness * 1.25));
    const bodyCol = new THREE.Color(0x2c3442);
    // Tapered 3-bay crash-cushion modules widening from nose (-1.0) to rear (+0.8)
    for (const [along, w, h] of [[-0.85, 0.72, 0.88], [-0.05, 1.24, 0.98], [0.75, 1.72, 1.08]] as const) {
      const p = at(0, along, 0.28 + h * 0.5);
      out.containers.push({ x: p.x, y: p.y, z: p.z, yaw, sx: w, sy: h, sz: 0.72, color: bodyCol });
      const strip = at(0, along - 0.37, 0.28 + h * 0.65);
      out.glow.push({ x: strip.x, y: strip.y, z: strip.z, yaw, sx: w * 0.86, sy: 0.18, sz: 0.06, color: along < 0 ? glowPrimary : glowAlt });
    }
    // High-visibility dual split-arrow mast behind cushion
    const mast = at(0, 1.15, 1.75);
    out.dark.push({ x: mast.x, y: mast.y, z: mast.z, yaw, sx: 0.22, sy: 3.1, sz: 0.22 });
    const sign = at(0, 1.12, 2.55);
    out.dark.push({ x: sign.x, y: sign.y, z: sign.z, yaw, sx: 2.1, sy: 1.1, sz: 0.18 });
    const barL = at(-0.48, 1.0, 2.55);
    const barR = at(0.48, 1.0, 2.55);
    out.glow.push({ x: barL.x, y: barL.y, z: barL.z, yaw, sx: 0.72, sy: 0.24, sz: 0.08, color: glowPrimary });
    out.glow.push({ x: barR.x, y: barR.y, z: barR.z, yaw, sx: 0.72, sy: 0.24, sz: 0.08, color: glowAlt });
    return;
  }

  // Barrel-wedge crash attenuator + bold split post
  const barrelA = new THREE.Color(gSpec.barrelAHex);
  const barrelB = new THREE.Color(gSpec.barrelBHex);
  const amber = glow(gSpec.primaryHex, Math.max(1.2, RENDER.neonBrightness * 1.4));
  const barrels: readonly [number, number][] = [
    [0, -0.95],
    [-0.44, -0.15], [0.44, -0.15],
    [-0.78, 0.65], [0, 0.65], [0.78, 0.65],
  ];
  for (let i = 0; i < barrels.length; i++) {
    const [lat, along] = barrels[i];
    const p = at(lat, along, 0.74);
    out.containers.push({ x: p.x, y: p.y, z: p.z, yaw, sx: 0.66, sy: 0.94, sz: 0.66, color: i % 2 === 0 ? barrelA : barrelB });
    const lid = at(lat, along, 1.24);
    out.dark.push({ x: lid.x, y: lid.y, z: lid.z, yaw, sx: 0.62, sy: 0.08, sz: 0.62 });
  }
  const mast = at(0, 1.15, 1.75);
  out.dark.push({ x: mast.x, y: mast.y, z: mast.z, yaw, sx: 0.2, sy: 3.1, sz: 0.2 });
  const sign = at(0, 1.1, 2.55);
  out.containers.push({ x: sign.x, y: sign.y, z: sign.z, yaw, sx: 2.0, sy: 0.96, sz: 0.16, color: barrelA });
  const stripe = at(0, 1.0, 2.55);
  out.dark.push({ x: stripe.x, y: stripe.y, z: stripe.z, yaw, sx: 1.72, sy: 0.26, sz: 0.08 });
  const beacon = at(0, 1.15, 3.22);
  out.glow.push({ x: beacon.x, y: beacon.y, z: beacon.z, yaw, sx: 0.36, sy: 0.32, sz: 0.36, color: amber });
}
