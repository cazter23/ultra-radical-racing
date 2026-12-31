import * as THREE from 'three';
import type { WingStyle } from '../customization';
import { box, profile, type Anchor, type ModelStyle, type Part, type Parts } from './kit';

// z, half width at sill, shoulder height, centre height. Each car authors its own surfaces.
export type Section = [number, number, number, number];
export type Cabin = [number, number, number, number]; // z, half width, belt height, roof height

/** Computes tight per-axle wheel arch centre Y and cutout radius tuned for slammed + full-lock clearance. */
export function axleArch(style: ModelStyle | undefined, side: 'front' | 'rear') {
  if (!style) return { centerY: 0.42, radius: 0.475, innerX: 0.65 };
  const axle = side === 'front' ? style.front : style.rear;
  const ride = side === 'front' ? style.ride.front : style.ride.rear;
  const radius = axle.radius + (side === 'front' ? 0.068 : 0.048);
  const centerY = axle.radius - ride + 0.042;
  const innerX = Math.min(0.65, axle.track - axle.width * 0.5 - (side === 'front' ? axle.radius * 0.48 : 0.06));
  return { centerY, radius, innerX };
}

function catmullClamped(v0: number, v1: number, v2: number, v3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  const raw = 0.5 * (
    (2 * v1)
    + (-v0 + v2) * t
    + (2 * v0 - 5 * v1 + 4 * v2 - v3) * t2
    + (-v0 + 3 * v1 - 3 * v2 + v3) * t3
  );
  const lo = Math.min(v1, v2) - 0.015;
  const hi = Math.max(v1, v2) + 0.015;
  return THREE.MathUtils.clamp(raw, lo, hi);
}

/**
 * Closed automotive body shell with spline-smoothed sheet metal, tight per-axle wheel arches,
 * lower rocker tuck, door undercut, crisp shoulder crease, and crowned fenders.
 */
export function shell(sections: Section[], style?: ModelStyle) {
  const rearArch = axleArch(style, 'rear');
  const frontArch = axleArch(style, 'front');
  const zs: number[] = [];
  for (let i = 0; i < sections.length - 1; i++) {
    const z0 = sections[i][0], z1 = sections[i + 1][0];
    zs.push(z0);
    const steps = Math.max(1, Math.ceil((z1 - z0) / 0.36));
    for (let s = 1; s < steps; s++) zs.push(THREE.MathUtils.lerp(z0, z1, s / steps));
  }
  zs.push(sections[sections.length - 1][0]);
  for (const [wheel, arch] of [[-1.45, rearArch], [1.45, frontArch]] as const) {
    for (let i = 0; i <= 16; i++) zs.push(wheel + Math.cos((i * Math.PI) / 16) * arch.radius);
  }
  const rings = [...new Set(zs)].sort((a, b) => a - b).map(z => {
    const i = Math.min(sections.length - 2, Math.max(0, sections.findIndex(s => s[0] >= z) - 1));
    const s0 = sections[Math.max(0, i - 1)];
    const s1 = sections[i];
    const s2 = sections[i + 1];
    const s3 = sections[Math.min(sections.length - 1, i + 2)];
    const t = (z - s1[0]) / Math.max(1e-5, s2[0] - s1[0]);
    const w = catmullClamped(s0[1], s1[1], s2[1], s3[1], t);
    const shoulder = catmullClamped(s0[2], s1[2], s2[2], s3[2], t);
    const crown = catmullClamped(s0[3], s1[3], s2[3], s3[3], t);

    let bottom = 0.27;
    let wellX = 0.65;
    for (const [wheel, arch] of [[-1.45, rearArch], [1.45, frontArch]] as const) {
      const dz = Math.abs(z - wheel);
      if (dz <= arch.radius) {
        const yCut = arch.centerY + Math.sqrt(Math.max(0, arch.radius * arch.radius - dz * dz));
        if (yCut > bottom) {
          bottom = yCut;
          wellX = arch.innerX;
        }
      }
    }

    const cut = THREE.MathUtils.smoothstep(bottom, 0.33, 0.56);
    const flankLo = Math.max(bottom + 0.018, 0.37);
    const creaseY = Math.max(flankLo + 0.032, shoulder - 0.085);
    const topFenderY = Math.max(creaseY + 0.018, shoulder - 0.016);
    const beltY = Math.max(topFenderY + 0.014, shoulder + 0.014);

    const skirtW = THREE.MathUtils.lerp(w * 1.005, w * 0.99, cut);
    const hipW = THREE.MathUtils.lerp(w * 0.955, w * 0.992, cut);
    const side = [
      [wellX - 0.01, 0.28],
      [wellX, bottom],
      [w * 0.985, bottom],
      [skirtW, flankLo],
      [hipW, (flankLo + creaseY) * 0.52],
      [w * 1.015, creaseY],
      [w * 0.945, topFenderY],
      [w * 0.855, beltY],
      [w * 0.58, crown + 0.02],
    ];
    return [
      [0, 0.26, z],
      ...side.map(([x, y]) => [x, y, z]),
      [0, crown + 0.046, z],
      ...side.slice().reverse().map(([x, y]) => [-x, y, z]),
    ];
  });
  const body = loft(rings);
  body.userData.panel = 'shell';
  return body;
}

/** Shared topology only: authored cross-sections decide the silhouette, with planar top-down UVs for liveries. */
export function loft(rings: number[][][]) {
  const vertices = rings.flat(2);
  const n = rings[0].length;
  const indices: number[] = [];
  const uvs: number[] = [];
  for (let r = 0; r < rings.length; r++) {
    for (let j = 0; j < n; j++) {
      const [x, , z] = rings[r][j];
      uvs.push(
        THREE.MathUtils.clamp(0.5 + x * 0.4, 0.02, 0.98),
        THREE.MathUtils.clamp((z + 2.35) / 4.7, 0.02, 0.98),
      );
    }
  }
  for (let r = 0; r < rings.length - 1; r++) {
    for (let j = 0; j < n; j++) {
      const a = r * n + j, b = r * n + (j + 1) % n, c = a + n, d = b + n;
      indices.push(a, b, c, b, d, c);
    }
  }
  for (let j = 1; j < n - 1; j++) {
    indices.push(0, j + 1, j);
    const end = (rings.length - 1) * n;
    indices.push(end, end + j, end + j + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/** Thin curved exterior windshield sun-strip offset cleanly outside the front glass to avoid z-fighting. */
function sunStrip(z0: number, w0: number, h0: number, z1: number, w1: number, h1: number) {
  const arc = (z: number, w: number, h: number) => [
    [w * 0.91, h - 0.078 + 0.012, z + 0.014],
    [w * 0.64, h + 0.014, z + 0.014],
    [0, h + 0.036, z + 0.014],
    [-w * 0.64, h + 0.014, z + 0.014],
    [-w * 0.91, h - 0.078 + 0.012, z + 0.014],
  ];
  const r0 = arc(z0, w0, h0);
  const r1 = arc(z1, w1, h1);
  const vertices = [...r0.flat(), ...r1.flat()];
  const uvs = [0, 0, 0.25, 0, 0.5, 0, 0.75, 0, 1, 0, 0, 1, 0.25, 1, 0.5, 1, 0.75, 1, 1, 1];
  const indices: number[] = [];
  for (let j = 0; j < 4; j++) {
    const a = j, b = j + 1, c = 5 + j, d = 6 + j;
    indices.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function rail(points: number[][], radius = 0.024) {
  return new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p[0], p[1], p[2]))),
    Math.max(4, points.length * 5),
    radius,
    6,
    false,
  );
}

export function canopy(p: Parts, stations: Cabin[], roof: Cabin[], pillar: number, trim: Part = 'dark') {
  p.glass.push(loft(stations.map(([z, w, base, h]) => [
    [-w, base, z], [w, base, z], [w * 0.93, h - 0.085, z], [w * 0.65, h, z],
    [0, h + 0.024, z], [-w * 0.65, h, z], [-w * 0.93, h - 0.085, z],
  ])));
  // Roof cap follows the glass crown; thin loft gives crisp shoulder highlights.
  p.paint.push(loft(roof.map(([z, w, , h]) => [
    [-w * 0.68, h + 0.012, z], [w * 0.68, h + 0.012, z], [w * 0.64, h + 0.042, z],
    [0, h + 0.056, z], [-w * 0.64, h + 0.042, z],
  ])));
  p.paint.at(-1)!.userData.panel='roof';
  // Windshield sun-strip brow strictly outside the glass and ahead of the roof cap.
  const [zTop, wTop, , hTop] = stations[stations.length - 2];
  const [zBase, wBase, bBase, hBase] = stations[stations.length - 1];
  const loH = Math.max(bBase + 0.06, hBase);
  const f0 = 0.03;
  const f1 = 0.22;
  p.dark.push(sunStrip(
    THREE.MathUtils.lerp(zTop, zBase, f0),
    THREE.MathUtils.lerp(wTop, wBase, f0),
    THREE.MathUtils.lerp(hTop, loH, f0),
    THREE.MathUtils.lerp(zTop, zBase, f1),
    THREE.MathUtils.lerp(wTop, wBase, f1),
    THREE.MathUtils.lerp(hTop, loH, f1),
  ));

  p.dark.at(-1)!.userData.panel = 'brow';
  for (const side of [-1, 1]) {
    p.dark.push(rail(stations.map(([z, w, , h]) => [side * w * 0.935, h - 0.072, z]), 0.028));
    p.dark.push(rail(stations.map(([z, w, base]) => [side * (w + 0.004), base + 0.006, z]), 0.018));
    if (trim === 'chrome') {
      p.chrome.push(rail(stations.map(([z, w, , h]) => [side * w * 0.935, h - 0.054, z]), 0.01));
      p.chrome.push(rail(stations.map(([z, w, base]) => [side * (w + 0.014), base + 0.01, z]), 0.01));
    }
    const [z, w, base, h] = stations[pillar];
    p.dark.push(rail([[side * (w + 0.004), base, z], [side * w * 0.935, h - 0.072, z]], 0.02));
  }

  // Interior cockpit silhouette visible through tinted glass: bucket seats, dash cowl, wheel & roll cage.
  const [, midW, midBase, midH] = roof[Math.floor(roof.length / 2)];
  const seatZ = roof[0][0] * 0.45 + roof[roof.length - 1][0] * 0.55 - 0.14;
  const dashZ = roof[roof.length - 1][0] + 0.12;
  const floorY = midBase - 0.14;
  const seatTopY = Math.min(midH - 0.13, midBase + 0.25);
  const cageTopY = midH - 0.05;
  const cageW = Math.min(0.46, midW * 0.66);
  for (const side of [-1, 1]) {
    // Racing bucket seat back & bolsters tucked inside cabin width.
    const seatH = Math.max(0.22, seatTopY - floorY);
    p.dark.push(box(0.24, seatH, 0.09, 0, 0, 0).rotateX(-0.18).translate(side * 0.24, floorY + seatH * 0.5, seatZ));
    p.dark.push(box(0.05, seatH * 0.68, 0.13, 0, 0, 0).rotateX(-0.18).translate(side * 0.35, floorY + seatH * 0.36, seatZ + 0.03));
  }
  // Dash cowl + RHD steering wheel + subtle 2045 glowing gauge bar inside cabin.
  p.dark.push(box(midW * 1.15, 0.11, 0.24, 0, midBase + 0.02, dashZ));
  p.dark.push(new THREE.TorusGeometry(0.115, 0.015, 8, 20).rotateX(0.24).translate(-0.26, midBase + 0.09, dashZ - 0.14));
  p.strip.push(box(0.28, 0.015, 0.014, -0.24, midBase + 0.088, dashZ - 0.01));
  // Roll-cage hoop behind front seats + diagonal brace.
  const hoopZ = roof[0][0] + 0.08;
  p.dark.push(rail([
    [-cageW, floorY, hoopZ],
    [-cageW * 0.92, cageTopY, hoopZ],
    [cageW * 0.92, cageTopY, hoopZ],
    [cageW, floorY, hoopZ],
  ], 0.017));
  p.dark.push(rail([[-cageW * 0.85, cageTopY - 0.02, hoopZ], [cageW * 0.78, floorY + 0.06, hoopZ]], 0.014));
}

export function neutralUv(g: THREE.BufferGeometry) {
  const uv = g.getAttribute('uv');
  if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.04, 0.5);
  return g;
}

export function planarUv(g: THREE.BufferGeometry) {
  const pos = g.getAttribute('position');
  const uv = g.getAttribute('uv');
  if (pos && uv) {
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(
        i,
        THREE.MathUtils.clamp(0.5 + pos.getX(i) * 0.4, 0.02, 0.98),
        THREE.MathUtils.clamp((pos.getZ(i) + 2.35) / 4.7, 0.02, 0.98),
      );
    }
  }
  return g;
}

export function block(p: Parts, part: Part, w: number, h: number, d: number, x: number, y: number, z: number) {
  p[part].push(box(w, h, d, x, y, z));
}

/** Shared street-tuner skirts, aero mirrors, and tight flared wheel-arch lips. */
export function fittings(
  p: Parts,
  mirrorZ: number,
  mirrorY: number,
  frontFlare: number,
  rearFlare: number,
  squared = false,
  style?: ModelStyle,
) {
  const curve = (v: number) => (squared ? Math.sign(v) * Math.abs(v) ** 0.61 : v);
  const rearArch = axleArch(style, 'rear');
  const frontArch = axleArch(style, 'front');
  for (const side of [-1, 1]) {
    // Sculpted side-skirt aero blades with outer rear winglets.
    block(p, 'dark', 0.17, 0.098, 1.86, side * 0.988, 0.306, 0);
    p.dark.at(-1)!.userData.panel = 'sill';
    p.accent.push(profile([[-0.92, 0.219], [0.93, 0.226], [0.91, 0.253], [-0.68, 0.254], [-0.92, 0.34]], 0.15, side * 1.012, 0.004));
    block(p, 'dark', 0.018, 0.095, 0.21, side * 1.082, 0.295, -0.8);
    block(p, 'strip', 0.012, 0.008, 1.48, side * 1.075, 0.267, 0);

    // Aerodynamic swept wing mirror on dual-strut stalk.
    block(p, 'dark', 0.15, 0.026, 0.05, side * 0.85, mirrorY - 0.01, mirrorZ + 0.02);
    p.paint.push(
      neutralUv(
        profile([[-0.075, -0.03], [0.03, -0.04], [0.10, -0.005], [0.09, 0.028], [0.01, 0.045], [-0.075, 0.038]], 0.155, 0, 0.01)
          .rotateY(-side * 0.22)
          .translate(side * 0.96, mirrorY + 0.03, mirrorZ),
      ),
    );
    block(p, 'dark', 0.135, 0.06, 0.01, side * 0.96, mirrorY + 0.032, mirrorZ - 0.082);

    // Tight per-axle flared arch lip tucked cleanly into the fender shoulder.
    for (const [z, arch, flare] of [[-1.45, rearArch, rearFlare], [1.45, frontArch, frontFlare]] as const) {
      const lip: [number, number][] = [];
      const rIn = arch.radius - 0.001;
      const rOut = arch.radius + 0.032;
      for (const outer of [true, false]) {
        for (let i = 0; i <= 20; i++) {
          const a = ((outer ? i : 20 - i) * Math.PI) / 20;
          const r = outer ? rOut : rIn;
          lip.push([z + curve(Math.cos(a)) * r, arch.centerY + curve(Math.sin(a)) * r]);
        }
      }
      p.paint.push(neutralUv(profile(lip, 0.068, side * flare, 0.004)));
    }
  }
}

export function exhausts(p: Parts, anchors: Anchor[], tips: { name: string; x: number; y: number; radius: number }[]) {
  for (const { name, x, y, radius } of tips) {
    p.chrome.push(new THREE.CylinderGeometry(radius, radius, 0.13, 24, 1, true).rotateX(Math.PI / 2).translate(x, y, -2.295));
    p.chrome.push(new THREE.TorusGeometry(radius, 0.011, 8, 24).translate(x, y, -2.355));
    p.dark.push(new THREE.CircleGeometry(radius * 0.86, 24).rotateY(Math.PI).translate(x, y, -2.32));
    anchors.push({ name: `fx_exhaust_${name}`, x, y, z: -2.365 });
  }
}

function plate(p: Parts, x: number, y: number, z: number, out: number) {
  block(p, 'dark', 0.36, 0.15, 0.02, x, y, z);
  block(p, 'chrome', 0.32, 0.125, 0.01, x, y, z + out * 0.012);
  if(out<0) {
    p.chrome.at(-1)!.userData.rearPlate=true;
    return;
  }
  block(p, 'dark', 0.18, 0.015, 0.006, x, y + 0.034, z + out * 0.018);
  block(p, 'dark', 0.24, 0.026, 0.006, x, y - 0.015, z + out * 0.018);
}

/** Fine stamped panel seams, flush handles, side markers, and recessed JDM-style plates. */
export function details(
  p: Parts,
  door: number[][],
  hood: number[][],
  boot: number[][],
  handle: number[],
  plateY: number,
  markerY: number,
  frontPlate: { x: number; y: number; z: number } | null = { x: 0, y: plateY, z: 2.31 },
) {
  for (const side of [-1, 1]) {
    for (const points of [door, hood, boot]) {
      p.dark.push(rail(points.map(([x, y, z]) => [side * x, y, z]), 0.0022));
    }
    const [x, y, z] = handle;
    block(p, 'dark', 0.014, 0.028, 0.17, side * x, y, z);
    block(p, 'paint', 0.016, 0.012, 0.125, side * (x + 0.005), y + 0.004, z);
    block(p, 'marker', 0.018, 0.032, 0.085, side * 0.935, markerY, 1.94);
    block(p, 'tail', 0.016, 0.028, 0.08, side * 0.945, markerY, -2.02);
  }
  plate(p, 0, plateY, -2.31, -1);
  if (frontPlate) plate(p, frontPlate.x, frontPlate.y, frontPlate.z, 1);
}

/** Visible front-mount intercooler assembly with core fins, end-tanks, and coupler pipes. */
export function intercooler(p: Parts, w: number, h: number, y: number, z: number) {
  block(p, 'chrome', w, h, 0.016, 0, y, z);
  for (const side of [-1, 1]) {
    block(p, 'chrome', 0.06, h + 0.012, 0.024, side * (w * 0.5 + 0.024), y, z);
    block(p, 'dark', 0.035, h * 0.56, 0.028, side * (w * 0.5 + 0.062), y, z - 0.008);
  }
  const rows = 5;
  for (let i = 0; i < rows; i++) {
    const fy = y - h * 0.36 + (i * h * 0.72) / (rows - 1);
    block(p, 'dark', w * 0.95, 0.009, 0.01, 0, fy, z + 0.011);
  }
}

export function roundLamp(p: Parts, x: number, y: number, z = 2.295) {
  p.dark.push(new THREE.CylinderGeometry(0.095, 0.095, 0.036, 24).rotateX(Math.PI / 2).translate(x, y, z));
  p.chrome.push(new THREE.TorusGeometry(0.082, 0.008, 8, 24).translate(x, y, z + 0.02));
  p.head.push(new THREE.TorusGeometry(0.062, 0.009, 6, 24).translate(x, y, z + 0.024));
  p.lens.push(new THREE.SphereGeometry(0.078, 20, 10).scale(1, 1, 0.24).translate(x, y, z + 0.028));
}

export function rearAnchors(anchors: Anchor[], lampX: number, lampY: number, lampZ: number, wingX: number, wingY: number, wingZ: number) {
  for (const side of [-1, 1]) {
    for (const [kind, x, y, z] of [
      ['taillight', side * lampX, lampY, lampZ],
      ['spoiler', side * wingX, wingY, wingZ],
    ] as const) {
      anchors.push({ name: `fx_${kind}_${side > 0 ? 'L' : 'R'}`, x, y, z });
    }
  }
}

export function diffuser(p: Parts, width: number, y = 0.33, z = -2.18) {
  block(p, 'dark', width, 0.14, 0.24, 0, y + 0.03, z);
  for (const x of [-0.62, -0.31, 0, 0.31, 0.62]) {
    block(p, 'dark', 0.022, 0.115, 0.34, x, y - 0.035, z + 0.03);
  }
}

// Fixed pivot shaft and ram end on the airfoil's rotation axis.
export function hinges(p:Parts,strutX:number,deck:number,axis:number) {
  for(const side of [-1,1]) {
    const x=side*strutX;
    block(p,'dark',.135,.067,.35,x,deck,-2.01);
    p.chrome.push(new THREE.CylinderGeometry(.046,.046,.142,12)
      .rotateZ(Math.PI/2).translate(x,axis,-2.01));
    p.chrome.push(rail([[x+side*.052,deck,-1.87],[x+side*.052,axis,-2.01]],.015));
    p.dark.push(rail([[x+side*.052,deck,-1.87],[x+side*.052,deck+(axis-deck)*.53,-1.944]],.027));
  }
}

/** Shared swappable rear wing helper; returns [wingX, wingY, wingZ] for fx_spoiler anchors. */
export function customWing(p: Parts, style: Exclude<WingStyle, 'stock'>, deckY: number, width: number): [number, number, number] {
  const half = width / 2;
  if (style === 'none') return [half * 0.92, deckY + 0.02, -2.26];
  if (style === 'ducktail') {
    p.accent.push(profile([[-2.25, deckY], [-1.96, deckY + 0.04], [-2.12, deckY + 0.14], [-2.30, deckY + 0.16]], width));
    return [half, deckY + 0.16, -2.30];
  }
  // Swan-neck GT wing with carbon uprights, sculpted endplates, and cambered accent airfoil.
  const topY = deckY + 0.48;
  const strutX = half * 0.64;
  hinges(p,strutX,deckY,topY-.015);
  for (const side of [-1, 1]) {
    p.dark.push(profile([[-2.10, deckY + 0.01], [-1.86, deckY + 0.01], [-1.96, topY + 0.04], [-2.12, topY + 0.04]], 0.038, side * strutX, 0.004));
    p.dark.push(profile([[-2.24, topY - 0.10], [-1.80, topY - 0.10], [-1.86, topY + 0.14], [-2.18, topY + 0.11]], 0.036, side * half, 0.005));
  }
  p.blade.push(profile([[-2.22, topY - 0.06], [-1.80, topY - 0.06], [-1.87, topY + 0.03], [-2.20, topY - 0.01]], width));
  return [half, topY + 0.02, -2.20];
}
