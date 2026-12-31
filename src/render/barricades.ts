// M2: Blocked-Street Barricade Sets (roadworks, bollards, parked box truck, port security gate).
// Consumes `BlockedBarricadePlacement` from `getBlockedBarricadePlacements(route)` in `networkCityMesh.ts`.
// Front face of every barricade sits strictly on `(p.x, p.z)` (matching C1a's invisible static wall collider)
// and extends outward along `(p.dirX, p.dirZ)`. 0 new draw calls (composes into dark, glow, signs, containers).
import * as THREE from 'three';
import { cityAccent } from './buildingMaterials';
import { RENDER } from './renderConfig';
import { glow } from './glow';
import { getCircuitVisualTheme } from '../track/circuitVisualThemes';
import type { BlockedBarricadePlacement } from '../track/networkCityMesh';
import type { RoadSurfaceTheme } from '../track/route';
import type { CityBatches } from './cityKit';

const CONCRETE_LIGHT = new THREE.Color(0xc8ced8);
const CONCRETE_SHADE = new THREE.Color(0xb4bcc8);
const BARRIER_RED = new THREE.Color(0xd83434);
const BARRIER_WHITE = new THREE.Color(0xeef3f8);
const CONE_ORANGE = new THREE.Color(0xf06818);
const TRUCK_PEARL = new THREE.Color(0xeaf0f6);
const PORT_CYAN = new THREE.Color(0x1e88a8);
const PORT_OCHRE = new THREE.Color(0xdca424);

function localToWorld(p: BlockedBarricadePlacement, lat: number, ly: number, depth: number) {
  const latX = -p.dirZ;
  const latZ = p.dirX;
  return {
    x: p.x + latX * lat + p.dirX * depth,
    y: p.y + ly,
    z: p.z + latZ * lat + p.dirZ * depth,
  };
}

/**
 * High-contrast T-junction LED chevron board mounted on head-on barricades (`p.turnDir` = -1 left / +1 right).
 * Backing sits behind the collider plane (`depth >= 0.8`) so the board never crosses `depth = 0`.
 */
function emitDirectionalChevronBoard(
  out: CityBatches,
  p: BlockedBarricadePlacement,
  centerY: number,
  depth: number,
  boardW = 5.4,
  withPosts = false,
) {
  const boardH = 1.55;
  const dir = p.turnDir ?? 1;
  const amber = glow(0xff9a28, RENDER.neonBrightness * 1.65);

  if (withPosts) {
    const postH = centerY + boardH * 0.5 + 0.15;
    const postHalf = boardW * 0.48;
    for (const s of [-1, 1]) {
      const post = localToWorld(p, s * postHalf, postH * 0.5, depth + 0.12);
      out.dark.push({ x: post.x, y: post.y, z: post.z, yaw: p.yaw, sx: 0.2, sy: postH, sz: 0.2 });
    }
  }

  const board = localToWorld(p, 0, centerY, depth);
  out.dark.push({ x: board.x, y: board.y, z: board.z, yaw: p.yaw, sx: boardW, sy: boardH, sz: 0.22 });

  const spacing = boardW * 0.3;
  for (const cLat of [-spacing, 0, spacing]) {
    // 5-pixel bold '>' or '<' chevron pointed cleanly toward the turn direction
    const pts: readonly [number, number][] = [
      [cLat + dir * 0.42, centerY],
      [cLat + dir * 0.08, centerY + 0.28],
      [cLat + dir * 0.08, centerY - 0.28],
      [cLat - dir * 0.26, centerY + 0.54],
      [cLat - dir * 0.26, centerY - 0.54],
    ];
    for (const [lx, ly] of pts) {
      const led = localToWorld(p, lx, ly, depth - 0.14);
      out.glow.push({ x: led.x, y: led.y, z: led.z, yaw: p.yaw, sx: 0.34, sy: 0.26, sz: 0.08, color: amber });
    }
  }

  for (const s of [-boardW * 0.44, boardW * 0.44]) {
    const beacon = localToWorld(p, s, centerY + boardH * 0.5 + 0.2, depth);
    out.glow.push({ x: beacon.x, y: beacon.y, z: beacon.z, yaw: p.yaw, sx: 0.28, sy: 0.28, sz: 0.28, color: amber });
  }
}

/**
 * M2a: Roadworks barricade — alternating red/white interlocking water-filled barriers at front face,
 * steel A-frame sign gantry, flashing amber LED directional arrow board, and traffic cones.
 */
export function emitRoadworksBarricade(out: CityBatches, p: BlockedBarricadePlacement) {
  const w = Math.max(6, p.width);
  const segCount = Math.max(4, Math.round(w / 1.8));
  const segW = (w - 0.6) / segCount;
  const barD = 0.6;
  const barH = 1.05;

  // Front row of interlocking red/white water-filled barriers (front face flush with p.x/p.z)
  for (let i = 0; i < segCount; i++) {
    const lat = -((segCount - 1) * 0.5 - i) * segW;
    const pos = localToWorld(p, lat, barH * 0.5, barD * 0.5);
    out.containers.push({
      x: pos.x,
      y: pos.y,
      z: pos.z,
      yaw: p.yaw,
      sx: segW - 0.08,
      sy: barH,
      sz: barD,
      color: i % 2 === 0 ? BARRIER_RED : BARRIER_WHITE,
    });
  }

  // Steel A-frame sign gantry behind the barriers (depth = 1.6 m)
  const gantryW = Math.max(Math.min(w * 0.65, 7.2), p.turnDir ? 6.2 : 0);
  const gantryH = 3.8;
  for (const s of [-0.5, 0.5]) {
    const post = localToWorld(p, s * gantryW, gantryH * 0.5, 1.7);
    out.dark.push({ x: post.x, y: post.y, z: post.z, yaw: p.yaw, sx: 0.22, sy: gantryH, sz: 0.22 });
    const brace = localToWorld(p, s * gantryW, 0.9, 2.35);
    out.dark.push({ x: brace.x, y: brace.y, z: brace.z, yaw: p.yaw, sx: 0.16, sy: 1.8, sz: 0.16 });
  }
  const beam = localToWorld(p, 0, gantryH - 0.2, 1.7);
  out.dark.push({ x: beam.x, y: beam.y, z: beam.z, yaw: p.yaw, sx: gantryW + 0.6, sy: 0.24, sz: 0.24 });

  if (p.turnDir) {
    emitDirectionalChevronBoard(out, p, 2.75, 1.55, Math.min(gantryW - 0.8, 5.4));
  } else {
    // Dark arrow-board panel + flat amber LED strip for side-arm closures
    const board = localToWorld(p, 0, 2.65, 1.55);
    out.dark.push({ x: board.x, y: board.y, z: board.z, yaw: p.yaw, sx: 3.6, sy: 1.35, sz: 0.22 });
    const amber = glow(0xff9a28, RENDER.neonBrightness * 1.45);
    for (let k = -2; k <= 2; k++) {
      const led = localToWorld(p, k * 0.55, 2.65, 1.41);
      out.glow.push({ x: led.x, y: led.y, z: led.z, yaw: p.yaw, sx: 0.26, sy: 0.26, sz: 0.08, color: amber });
    }
    for (const s of [-1.6, 1.6]) {
      const beacon = localToWorld(p, s, 3.45, 1.55);
      out.glow.push({ x: beacon.x, y: beacon.y, z: beacon.z, yaw: p.yaw, sx: 0.26, sy: 0.26, sz: 0.26, color: amber });
    }
  }

  // Flanking orange traffic cones behind barriers
  for (const lat of [-w * 0.42, -w * 0.22, w * 0.22, w * 0.42]) {
    const c = localToWorld(p, lat, 0.38, 1.15);
    out.containers.push({ x: c.x, y: c.y, z: c.z, yaw: p.yaw, sx: 0.36, sy: 0.76, sz: 0.36, color: CONE_ORANGE });
  }
}

/**
 * M2b: Concrete + Bollard barricade — staggered precast concrete Jersey blocks at front face,
 * 6–8 illuminated brushed-steel bollards with amber/cyan ring caps, and floating magenta chevron sign.
 */
export function emitBollardsBarricade(out: CityBatches, p: BlockedBarricadePlacement) {
  const w = Math.max(6, p.width);
  const blockCount = Math.max(3, Math.round(w / 2.8));
  const spacing = (w - 0.8) / blockCount;

  // Staggered precast concrete Jersey blocks (front face flush with p.x/p.z)
  for (let i = 0; i < blockCount; i++) {
    const lat = -((blockCount - 1) * 0.5 - i) * spacing;
    const depth = (i % 2 === 0 ? 0.35 : 0.85);
    const pos = localToWorld(p, lat, 0.52, depth);
    out.containers.push({
      x: pos.x,
      y: pos.y,
      z: pos.z,
      yaw: p.yaw,
      sx: spacing * 0.84,
      sy: 1.04,
      sz: 0.68,
      color: i % 2 === 0 ? CONCRETE_LIGHT : CONCRETE_SHADE,
    });
  }

  // 7 illuminated brushed-steel bollards with glowing amber/cyan ring caps
  const bollardCount = Math.min(8, Math.max(6, Math.round(w / 1.8)));
  const bStep = (w - 1.2) / (bollardCount - 1);
  const cyan = cityAccent(0x00e8ff, RENDER.neonBrightness * 1.25);
  const amber = glow(0xff9a28, RENDER.neonBrightness * 1.3);
  for (let i = 0; i < bollardCount; i++) {
    const lat = -((bollardCount - 1) * 0.5 - i) * bStep;
    const post = localToWorld(p, lat, 0.52, 1.65);
    out.dark.push({ x: post.x, y: post.y, z: post.z, yaw: p.yaw, sx: 0.22, sy: 1.04, sz: 0.22 });
    const ring = localToWorld(p, lat, 0.94, 1.65);
    out.glow.push({
      x: ring.x,
      y: ring.y,
      z: ring.z,
      yaw: p.yaw,
      sx: 0.26,
      sy: 0.1,
      sz: 0.26,
      color: i % 2 === 0 ? amber : cyan,
    });
  }

  if (p.turnDir) {
    emitDirectionalChevronBoard(out, p, 2.65, 1.75, Math.min(w * 0.62, 5.2), true);
  } else {
    // Floating magenta holographic chevron sign centred above side-street bollards
    const sign = localToWorld(p, 0, 2.35, 1.75);
    out.signs.push({
      x: sign.x,
      y: sign.y,
      z: sign.z,
      yaw: p.yaw + Math.PI,
      sx: 3.4,
      sy: 1.15,
      sz: 0.14,
      color: cityAccent(0xff36c6),
      variant: 4,
    });
  }
}

/**
 * M2c: Parked Box Truck barricade — angled Neo-Tokyo cab-over delivery truck (6.2×2.3×3.0 m)
 * parked across the street flanked by cones and bollards.
 */
export function emitTruckBarricade(out: CityBatches, p: BlockedBarricadePlacement) {
  const w = Math.max(8, p.width);
  // Truck sits angled ~78° across the street so its side faces the junction; centre at depth = 1.9 m
  // ensures the nearest corner stays at or behind the front-face plane p.x/p.z.
  const truckYaw = p.yaw + Math.PI * 0.44;
  const cx = localToWorld(p, -0.4, 0, 2.05);

  // Cargo box (4.4 m long × 2.35 m tall × 2.25 m wide)
  out.containers.push({
    x: cx.x,
    y: p.y + 1.82,
    z: cx.z,
    yaw: truckYaw,
    sx: 2.25,
    sy: 2.35,
    sz: 4.4,
    color: TRUCK_PEARL,
  });
  // Dark chassis / wheels skirt
  out.dark.push({
    x: cx.x,
    y: p.y + 0.45,
    z: cx.z,
    yaw: truckYaw,
    sx: 2.15,
    sy: 0.65,
    sz: 5.9,
  });
  // Cab-over front cabin (+Z along truckYaw)
  const cabDx = Math.sin(truckYaw) * 2.95;
  const cabDz = Math.cos(truckYaw) * 2.95;
  out.containers.push({
    x: cx.x + cabDx,
    y: p.y + 1.48,
    z: cx.z + cabDz,
    yaw: truckYaw,
    sx: 2.18,
    sy: 1.85,
    sz: 1.55,
    color: TRUCK_PEARL,
  });
  // Dark windscreen
  out.dark.push({
    x: cx.x + Math.sin(truckYaw) * 3.62,
    y: p.y + 1.82,
    z: cx.z + Math.cos(truckYaw) * 3.62,
    yaw: truckYaw,
    sx: 2.02,
    sy: 0.72,
    sz: 0.28,
  });
  // Cyan logistics stripe + amber hazard lights
  const cyan = cityAccent(0x00e8ff, RENDER.neonBrightness * 1.15);
  const amber = glow(0xff9a28, RENDER.neonBrightness * 1.4);
  out.glow.push({
    x: cx.x,
    y: p.y + 1.35,
    z: cx.z,
    yaw: truckYaw,
    sx: 2.32,
    sy: 0.16,
    sz: 4.2,
    color: cyan,
  });
  for (const s of [-0.95, 0.95]) {
    const rx = -Math.cos(truckYaw) * s;
    const rz = Math.sin(truckYaw) * s;
    out.glow.push({
      x: cx.x + Math.sin(truckYaw) * 3.74 + rx,
      y: p.y + 0.95,
      z: cx.z + Math.cos(truckYaw) * 3.74 + rz,
      yaw: truckYaw,
      sx: 0.24,
      sy: 0.18,
      sz: 0.12,
      color: amber,
    });
  }

  // Flanking cones & bollards closing the sides flush at front face
  for (const side of [-1, 1]) {
    const edgeLat = side * (w * 0.42);
    const b1 = localToWorld(p, edgeLat, 0.5, 0.3);
    out.dark.push({ x: b1.x, y: b1.y, z: b1.z, yaw: p.yaw, sx: 0.24, sy: 1.0, sz: 0.24 });
    const c1 = localToWorld(p, edgeLat - side * 1.1, 0.38, 0.45);
    out.containers.push({ x: c1.x, y: c1.y, z: c1.z, yaw: p.yaw, sx: 0.36, sy: 0.76, sz: 0.36, color: CONE_ORANGE });
  }

  if (p.turnDir) {
    // Portal-mounted LED chevron board straddling clear above the box truck cargo roof (3.0 m)
    const spanW = Math.min(w * 0.72, 7.2);
    for (const s of [-0.5, 0.5]) {
      const post = localToWorld(p, s * spanW, 2.35, 1.65);
      out.dark.push({ x: post.x, y: post.y, z: post.z, yaw: p.yaw, sx: 0.22, sy: 4.7, sz: 0.22 });
    }
    const bar = localToWorld(p, 0, 3.85, 1.65);
    out.dark.push({ x: bar.x, y: bar.y, z: bar.z, yaw: p.yaw, sx: spanW + 0.4, sy: 0.24, sz: 0.24 });
    emitDirectionalChevronBoard(out, p, 3.85, 1.5, Math.min(spanW - 1.2, 5.2));
  }
}

/**
 * M2d: Port Security Gate barricade — industrial striped boom gate at front face,
 * guard booth, and stacked shipping containers behind.
 */
export function emitPortGateBarricade(out: CityBatches, p: BlockedBarricadePlacement) {
  const w = Math.max(8, p.width);

  // Guard booth on the left side behind front face
  const boothLat = -w * 0.36;
  const booth = localToWorld(p, boothLat, 1.45, 1.4);
  out.dark.push({ x: booth.x, y: booth.y, z: booth.z, yaw: p.yaw, sx: 2.2, sy: 2.9, sz: 2.4 });
  const boothWin = localToWorld(p, boothLat, 1.95, 0.18);
  out.glow.push({
    x: boothWin.x,
    y: boothWin.y,
    z: boothWin.z,
    yaw: p.yaw,
    sx: 1.65,
    sy: 0.85,
    sz: 0.08,
    color: glow(0xd8f4ff, 1.05),
  });
  // Amber roof beacon on guard booth
  const beacon = localToWorld(p, boothLat, 3.05, 1.4);
  out.glow.push({
    x: beacon.x,
    y: beacon.y,
    z: beacon.z,
    yaw: p.yaw,
    sx: 0.28,
    sy: 0.28,
    sz: 0.28,
    color: glow(0xff9a28, RENDER.neonBrightness * 1.45),
  });

  // Striped boom-gate arm spanning the street at front face (depth = 0.25 m)
  const armStart = boothLat + 1.2;
  const armEnd = w * 0.46;
  const armLen = Math.max(4, armEnd - armStart);
  const segs = 6;
  const segW = armLen / segs;
  for (let i = 0; i < segs; i++) {
    const lat = armStart + (i + 0.5) * segW;
    const seg = localToWorld(p, lat, 1.08, 0.25);
    out.containers.push({
      x: seg.x,
      y: seg.y,
      z: seg.z,
      yaw: p.yaw,
      sx: segW,
      sy: 0.16,
      sz: 0.12,
      color: i % 2 === 0 ? BARRIER_RED : BARRIER_WHITE,
    });
  }
  // Boom catch post on the right side
  const catchPost = localToWorld(p, armEnd, 0.65, 0.25);
  out.dark.push({ x: catchPost.x, y: catchPost.y, z: catchPost.z, yaw: p.yaw, sx: 0.28, sy: 1.3, sz: 0.28 });

  // Stacked shipping containers behind the boom gate (depth = 3.2 m)
  const c1 = localToWorld(p, 1.2, 1.3, 3.2);
  out.containers.push({ x: c1.x, y: c1.y, z: c1.z, yaw: p.yaw, sx: Math.min(w * 0.55, 6.2), sy: 2.6, sz: 2.45, color: PORT_CYAN });
  const c2 = localToWorld(p, 1.5, 3.9, 3.25);
  out.containers.push({ x: c2.x, y: c2.y, z: c2.z, yaw: p.yaw, sx: Math.min(w * 0.48, 5.6), sy: 2.6, sz: 2.45, color: PORT_OCHRE });

  if (p.turnDir) {
    emitDirectionalChevronBoard(out, p, 3.05, 1.2, Math.min(w * 0.44, 5.0), true);
  }
}

/** Heritage Old-Town barricade: dressed-stone bollards, cedar festival sawhorses & warm lantern posts (no cyber holos). */
function emitHeritageBarricade(out: CityBatches, p: BlockedBarricadePlacement) {
  const w = Math.max(6, p.width);
  const stone = new THREE.Color(0xbdb6a6);
  const cedar = new THREE.Color(0x4a3428);
  const verm = new THREE.Color(0xb84232);
  const brass = new THREE.Color(0xcfa14e);
  const warm = glow(0xffcf78, Math.max(1.0, RENDER.lampBrightness));

  const count = Math.max(3, Math.round(w / 2.2));
  const spacing = (w - 0.8) / count;
  for (let i = 0; i < count; i++) {
    const lat = -((count - 1) * 0.5 - i) * spacing;
    const base = localToWorld(p, lat, 0.5, 0.35);
    out.containers.push({ x: base.x, y: base.y, z: base.z, yaw: p.yaw, sx: 0.44, sy: 1.0, sz: 0.44, color: stone });
    const cap = localToWorld(p, lat, 1.04, 0.35);
    out.containers.push({ x: cap.x, y: cap.y, z: cap.z, yaw: p.yaw, sx: 0.32, sy: 0.12, sz: 0.32, color: brass });
  }
  // Cedar cross-rail sawhorse bar + vermilion cloth warning banner
  const rail = localToWorld(p, 0, 0.88, 0.95);
  out.containers.push({ x: rail.x, y: rail.y, z: rail.z, yaw: p.yaw, sx: w - 0.8, sy: 0.22, sz: 0.16, color: cedar });
  const banner = localToWorld(p, 0, 0.62, 0.92);
  out.containers.push({ x: banner.x, y: banner.y, z: banner.z, yaw: p.yaw, sx: Math.min(w - 1.4, 5.2), sy: 0.34, sz: 0.08, color: verm });
  for (const s of [-w * 0.38, w * 0.38]) {
    const post = localToWorld(p, s, 1.3, 1.25);
    out.dark.push({ x: post.x, y: post.y, z: post.z, yaw: p.yaw, sx: 0.16, sy: 2.6, sz: 0.16 });
    const lantern = localToWorld(p, s, 2.7, 1.25);
    out.glow.push({ x: lantern.x, y: lantern.y, z: lantern.z, yaw: p.yaw, sx: 0.38, sy: 0.48, sz: 0.38, color: warm });
  }
  if (p.turnDir) emitDirectionalChevronBoard(out, p, 2.55, 1.55, Math.min(w * 0.6, 5.0), true);
}

/** Industrial / Foundry barricade: yellow/black steel drums, rusted swing-gate beam & amber hazard flashers. */
function emitIndustrialBarricade(out: CityBatches, p: BlockedBarricadePlacement) {
  const w = Math.max(6, p.width);
  const drumA = new THREE.Color(0xe6a622);
  const drumB = new THREE.Color(0x262a32);
  const rust = new THREE.Color(0x7c442c);
  const amber = glow(0xff781c, Math.max(1.15, RENDER.neonBrightness * 1.35));

  const count = Math.max(4, Math.round(w / 1.9));
  const step = (w - 0.8) / count;
  for (let i = 0; i < count; i++) {
    const lat = -((count - 1) * 0.5 - i) * step;
    const drum = localToWorld(p, lat, 0.48, 0.4);
    out.containers.push({ x: drum.x, y: drum.y, z: drum.z, yaw: p.yaw, sx: 0.68, sy: 0.96, sz: 0.68, color: i % 2 === 0 ? drumA : drumB });
  }
  const gateBeam = localToWorld(p, 0, 1.15, 1.2);
  out.containers.push({ x: gateBeam.x, y: gateBeam.y, z: gateBeam.z, yaw: p.yaw, sx: w - 0.6, sy: 0.28, sz: 0.22, color: rust });
  for (const s of [-w * 0.44, w * 0.44]) {
    const post = localToWorld(p, s, 1.1, 1.2);
    out.dark.push({ x: post.x, y: post.y, z: post.z, yaw: p.yaw, sx: 0.28, sy: 2.2, sz: 0.28 });
    const beacon = localToWorld(p, s, 2.35, 1.2);
    out.glow.push({ x: beacon.x, y: beacon.y, z: beacon.z, yaw: p.yaw, sx: 0.34, sy: 0.3, sz: 0.34, color: amber });
  }
  if (p.turnDir) emitDirectionalChevronBoard(out, p, 2.65, 1.55, Math.min(w * 0.62, 5.2), true);
}

/** Dispatches a `BlockedBarricadePlacement` to the matching themed M2 barricade emitter. */
export function emitBlockedStreetBarricade(
  out: CityBatches,
  p: BlockedBarricadePlacement,
  theme: RoadSurfaceTheme = 'cyber',
) {
  const variant = getCircuitVisualTheme(theme).barricadeVariant;
  if (variant === 'heritage') {
    emitHeritageBarricade(out, p);
    return;
  }
  if (variant === 'industrial') {
    emitIndustrialBarricade(out, p);
    return;
  }
  if (variant === 'noHoloBollards' && p.blockerStyle === 'bollards') {
    // Avoid floating Neo-Tokyo magenta holo sign on mountain/dam roads
    emitRoadworksBarricade(out, p);
    return;
  }
  switch (p.blockerStyle) {
    case 'roadworks':
      emitRoadworksBarricade(out, p);
      break;
    case 'bollards':
      emitBollardsBarricade(out, p);
      break;
    case 'truck':
      emitTruckBarricade(out, p);
      break;
    case 'portGate':
      emitPortGateBarricade(out, p);
      break;
  }
}
