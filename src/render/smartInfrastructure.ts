import * as THREE from 'three';
import type { NetworkRoute } from '../track/NetworkRoute';
import { createSection } from '../track/route';
import { GROUND_MAX_Y, type NetworkCityPlan, type PlanFrame } from './cityPlanning';
import { Harbour, harbourMesh } from './harbourArt';
import type { DecorProp, NetworkDecorPlan } from './networkDecor';

const darkSteel = 0x1e2836;
const midSteel = 0x3b4a5e;
const aluminium = 0xc8d2dc;
const white = 0xf2f6fa;
const solarBlue = 0x163864;
const cyanHex = 0x00ddff;
const warmWhiteHex = 0xffeed0;
const amberHex = 0xffb032;
/** HDR gain for vertex-coloured LEDs (see ledMat). */
const LED_HDR = 3;

export const TUNNEL_WAVE_K = 0.28;
export const TUNNEL_WAVE_OMEGA = 6.5;

export function tunnelSequencePhase(x: number, time: number, startX: number, dirX: number) {
  return (x - startX) * dirX * TUNNEL_WAVE_K - time * TUNNEL_WAVE_OMEGA;
}

export function tunnelSequenceIntensity(x: number, time: number, startX: number, dirX: number) {
  return 0.5 + 0.5 * Math.cos(tunnelSequencePhase(x, time, startX, dirX));
}

export function upgradedUtilityIndices(decorPlan: NetworkDecorPlan): Set<number> {
  const indices = new Set<number>();
  let seen = 0;
  for (let i = 0; i < decorPlan.props.length; i++) {
    if (decorPlan.props[i].kind !== 'utility') continue;
    if (seen % 3 === 0 && indices.size < 10) indices.add(i);
    seen++;
  }
  return indices;
}

function buildFanRotorsGeometry(centers: readonly [number, number, number][], low: boolean): THREE.BufferGeometry {
  const pos: number[] = [];
  const norm: number[] = [];
  const col: number[] = [];
  const acen: number[] = [];
  const aphs: number[] = [];
  const idx: number[] = [];

  const pushTri = (
    a: [number, number, number], b: [number, number, number], c: [number, number, number],
    rgb: [number, number, number], ctr: [number, number, number], phase: number,
  ) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const base = pos.length / 3;
    for (const p of [a, b, c]) {
      pos.push(p[0], p[1], p[2]);
      norm.push(nx, ny, nz);
      col.push(rgb[0], rgb[1], rgb[2]);
      acen.push(ctr[0], ctr[1], ctr[2]);
      aphs.push(phase);
    }
    idx.push(base, base + 1, base + 2);
  };

  const blades = low ? 4 : 6;
  centers.forEach((ctr, ci) => {
    const [cx, cy, cz] = ctr;
    const phase = (ci * 0.37) % 1;
    // Central hub cap + blades pitched along tunnel axis X.
    for (let b = 0; b < blades; b++) {
      const a0 = (b / blades) * Math.PI * 2;
      const a1 = a0 + 0.34;
      const rIn = 0.14;
      const rOut = 0.48;
      const p0: [number, number, number] = [cx - 0.08, cy + Math.cos(a0) * rIn, cz + Math.sin(a0) * rIn];
      const p1: [number, number, number] = [cx + 0.08, cy + Math.cos(a1) * rIn, cz + Math.sin(a1) * rIn];
      const p2: [number, number, number] = [cx + 0.06, cy + Math.cos(a1) * rOut, cz + Math.sin(a1) * rOut];
      const p3: [number, number, number] = [cx - 0.06, cy + Math.cos(a0) * rOut, cz + Math.sin(a0) * rOut];
      pushTri(p0, p1, p2, [0.85, 0.9, 0.96], ctr, phase);
      pushTri(p0, p2, p3, [0.85, 0.9, 0.96], ctr, phase);
    }
    const hubR = 0.16;
    for (let k = 0; k < 6; k++) {
      const a0 = (k / 6) * Math.PI * 2;
      const a1 = ((k + 1) / 6) * Math.PI * 2;
      const tip: [number, number, number] = [cx + 0.24, cy, cz];
      const v0: [number, number, number] = [cx - 0.12, cy + Math.cos(a0) * hubR, cz + Math.sin(a0) * hubR];
      const v1: [number, number, number] = [cx - 0.12, cy + Math.cos(a1) * hubR, cz + Math.sin(a1) * hubR];
      pushTri(tip, v0, v1, [0.15, 0.72, 0.85], ctr, phase);
    }
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('aCenter', new THREE.Float32BufferAttribute(acen, 3));
  geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(aphs, 1));
  geo.setIndex(idx);
  return geo;
}

export interface ExpresswayData {
  structGeo: THREE.BufferGeometry;
  fanRotorGeo: THREE.BufferGeometry;
  ledGeo: THREE.BufferGeometry;
  startX: number;
  dirX: number;
}

export function buildExpresswayData(frames: readonly PlanFrame[], low: boolean): ExpresswayData {
  const f0 = frames[0];
  const fEnd = frames[frames.length - 1];
  const dirX = Math.sign(fEnd.x - f0.x) || -1;
  const startX = f0.x;
  const minX = Math.min(f0.x, fEnd.x);
  const maxX = Math.max(f0.x, fEnd.x);
  const deckY = f0.y;
  const z0 = f0.z;
  const halfW = (f0.leftOuter + f0.rightOuter) * 0.5 + 0.75;

  const struct = new Harbour();
  const leds = new Harbour();
  const fanCenters: [number, number, number][] = [];

  // 1. Repeating structural arches, intermediate velocity ribs & continuous wall conduits.
  const archStep = low ? 24 : 12;
  for (let x = maxX - 6; x >= minX + 6; x -= archStep) {
    for (const s of [-1, 1]) {
      struct.box(x, deckY + 1.4, z0 + s * (halfW - 0.25), 0.45, 2.8, 0.48, midSteel);
    }
    const segs = 7;
    for (let k = 0; k < segs; k++) {
      const a0 = Math.PI * (0.08 + (k / segs) * 0.84);
      const a1 = Math.PI * (0.08 + ((k + 1) / segs) * 0.84);
      const p0: [number, number, number] = [x, deckY + 2.6 + Math.sin(a0) * 6.55, z0 + Math.cos(a0) * (halfW - 0.25)];
      const p1: [number, number, number] = [x, deckY + 2.6 + Math.sin(a1) * 6.55, z0 + Math.cos(a1) * (halfW - 0.25)];
      struct.beam(p0, p1, 0.34, darkSteel);
    }
  }
  const ribStep = archStep;
  for (let x = maxX - 6 - ribStep * 0.5; x >= minX + 6; x -= ribStep) {
    const segs = 5;
    for (let k = 0; k < segs; k++) {
      const a0 = Math.PI * (0.22 + (k / segs) * 0.56);
      const a1 = Math.PI * (0.22 + ((k + 1) / segs) * 0.56);
      const p0: [number, number, number] = [x, deckY + 2.6 + Math.sin(a0) * 6.55, z0 + Math.cos(a0) * (halfW - 0.25)];
      const p1: [number, number, number] = [x, deckY + 2.6 + Math.sin(a1) * 6.55, z0 + Math.cos(a1) * (halfW - 0.25)];
      struct.beam(p0, p1, 0.18, midSteel);
    }
  }

  // 2. Ventilation jet fans with overhead mounting struts (clearing deckY by > 7.0 m).
  const fanXs = low ? [146, 98] : [150, 126, 102, 78];
  for (const fx of fanXs) {
    for (const lat of [-2.8, 2.8]) {
      const fy = deckY + 7.65;
      const fz = z0 + lat;
      struct.box(fx, fy + 0.58, fz, 2.6, 0.14, 1.18, midSteel);
      struct.box(fx, fy - 0.58, fz, 2.6, 0.14, 1.18, midSteel);
      struct.box(fx, fy, fz - 0.58, 2.6, 1.16, 0.14, midSteel);
      struct.box(fx, fy, fz + 0.58, 2.6, 1.16, 0.14, midSteel);
      // Support struts anchored up into the arch ceiling
      for (const sx of [-0.9, 0.9]) {
        struct.beam([fx + sx, fy + 0.58, fz - 0.35], [fx + sx, deckY + 9.05, fz - 0.65], 0.12, aluminium);
        struct.beam([fx + sx, fy + 0.58, fz + 0.35], [fx + sx, deckY + 9.05, fz + 0.65], 0.12, aluminium);
      }
      fanCenters.push([fx, fy, fz]);
    }
  }

  // 3. Wall conduits, angled architectural wall fins, maintenance doors & 3 distinct lighting zones:
  //    - Entry zone (`x >= minX + 76`): dense angled cyan-lit architectural wall fins
  //    - Dark contrast interval (`minX + 42 <= x < minX + 76`): deep dark ribbed steel, low amber kerb guides
  //    - Luminous exit zone (`x < minX + 42`): warm-white + cyan fins building into a bright exit portal frame
  const darkStart = minX + 42;
  const darkEnd = minX + 76;
  for (const s of [-1, 1]) {
    const wallZ = z0 + s * (halfW - 0.22);
    for (const cy of [deckY + 3.25, deckY + 3.65]) {
      struct.box((minX + maxX) * 0.5, cy, wallZ - s * 0.12, maxX - minX, 0.11, 0.12, aluminium);
    }
    // Vertical architectural wall fins framing entry & exit zones (strictly flush against wallZ)
    const finStep = low ? 8 : 4;
    for (let x = maxX - 4; x >= minX + 4; x -= finStep) {
      const inDark = x >= darkStart && x <= darkEnd;
      struct.box(x, deckY + 3.4, wallZ - s * 0.14, 0.24, 4.4, 0.26, inDark ? darkSteel : midSteel);
    }
    for (let x = maxX - 12; x >= minX + 12; x -= 24) {
      // Service door recess & frame (interleaved with existing amber refuge bays)
      struct.box(x, deckY + 1.25, wallZ, 2.1, 2.35, 0.22, darkSteel);
      struct.box(x, deckY + 1.25, wallZ - s * 0.08, 1.75, 2.15, 0.08, aluminium);
      struct.box(x, deckY + 1.25, wallZ - s * 0.13, 0.06, 2.1, 0.06, darkSteel);
    }
    if (!low) {
      for (let x = maxX - 4; x >= minX + 4; x -= 8) {
        const inDark = x >= darkStart && x <= darkEnd;
        const panelCol = inDark ? 0x18212e : (x % 16 === 0 ? 0xdde5ee : 0x2a3545);
        struct.box(x, deckY + 1.75, wallZ, 6.8, 1.9, 0.08, panelCol);
      }
    }
  }

  // 4. Zone-progressed Electric Tunnel lighting: sweeping cyan bands -> dark interval -> luminous exit frame.
  for (const s of [-1, 1]) {
    const zGuide = z0 + s * ((s > 0 ? f0.leftOuter : f0.rightOuter) + 0.24);
    for (let x = minX + 2; x < maxX; x += 4) {
      const inDark = x >= darkStart && x <= darkEnd;
      const inExit = x < darkStart;
      // Continuous static low road guidance stays readable everywhere; upper cyan bands break for the dark interval
      if (!inDark) {
        leds.box(x, deckY + 1.45, zGuide, 3.4, 0.14, 0.14, cyanHex);
        if (!low) leds.box(x, deckY + 4.42, zGuide, 3.4, 0.12, 0.12, inExit ? 0x8ef8ff : 0x00f0ff);
        leds.box(x, deckY + 8.88, z0 + s * 1.65, 3.6, 0.11, 0.24, warmWhiteHex);
      } else {
        // Dark interval: quiet static amber safety kerbs only (no ceiling wash, creating crisp dark-to-light contrast)
        if ((x - minX) % 8 === 2) leds.box(x, deckY + 1.35, zGuide, 1.6, 0.14, 0.14, amberHex);
      }
      if ((x - minX) % 24 === 2) leds.box(x, deckY + 2.42, zGuide, 1.5, 0.34, 0.16, amberHex);
      // Strong entrance & luminous exit portal threshold frames (y >= deckY + 5.6 m)
      if (x >= maxX - 16 || x <= minX + 20) {
        leds.box(x, deckY + 5.6, zGuide, 3.5, 0.20, 0.16, 0xfff5de);
        if (x <= minX + 12) {
          leds.box(x, deckY + 8.75, z0 + s * 3.8, 3.6, 0.22, 0.34, 0xfff8e6);
        }
      }
    }
  }

  return {
    structGeo: struct.finish().geometry,
    fanRotorGeo: buildFanRotorsGeometry(fanCenters, low),
    ledGeo: leds.finish().geometry,
    startX,
    dirX,
  };
}

export function expresswayInfrastructure(
  group: THREE.Group,
  frames: PlanFrame[],
  clock: THREE.IUniform<number>,
  low: boolean,
) {
  const data = buildExpresswayData(frames, low);

  const structMesh = new THREE.Mesh(
    data.structGeo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.35 }),
  );
  structMesh.name = 'Bay Tunnel engineered structure';
  structMesh.userData.disposeMaterial = true;

  const rotorMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.65, side: THREE.DoubleSide });
  rotorMat.customProgramCacheKey = () => (low ? 'tunnel-rotor-low' : 'tunnel-rotor-high');
  if (!low) {
    rotorMat.onBeforeCompile = shader => {
      shader.uniforms.uClock = clock;
      shader.vertexShader = 'attribute vec3 aCenter; attribute float aPhase; uniform float uClock;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', `
          #include <begin_vertex>
          vec3 rel = transformed - aCenter;
          float ang = uClock * (9.5 + aPhase * 1.4) + aPhase * 6.283185;
          float c = cos(ang);
          float s = sin(ang);
          transformed = aCenter + vec3(rel.x, rel.y * c - rel.z * s, rel.y * s + rel.z * c);
        `);
    };
  }
  const rotorMesh = new THREE.Mesh(data.fanRotorGeo, rotorMat);
  rotorMesh.name = 'Bay Tunnel jet fan rotors';
  rotorMesh.userData.disposeMaterial = true;

  const ledMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  ledMat.customProgramCacheKey = () => (low ? 'tunnel-led-low' : 'tunnel-led-high');
  if (!low) {
    ledMat.onBeforeCompile = shader => {
      shader.uniforms.uClock = clock;
      shader.uniforms.uStartX = { value: data.startX };
      shader.uniforms.uDirX = { value: data.dirX };
      shader.vertexShader = 'uniform float uClock, uStartX, uDirX;\n' + shader.vertexShader.replace('#include <color_vertex>', `
        #include <color_vertex>
        if (color.r < 0.1 && color.b > 0.5) {
          float s = (position.x - uStartX) * uDirX;
          float phase = s * ${TUNNEL_WAVE_K.toFixed(4)} - uClock * ${TUNNEL_WAVE_OMEGA.toFixed(4)};
          float wave = 0.5 + 0.5 * cos(phase);
          vColor.rgb *= 0.85 + 2.2 * pow(wave, 4.0);
        }
      `);
    };
  }
  const ledMesh = new THREE.Mesh(data.ledGeo, ledMat);
  ledMesh.name = 'Bay Tunnel sequential lights';
  ledMesh.userData.disposeMaterial = true;

  group.add(structMesh, rotorMesh, ledMesh);
}

function drawInfraTile(c: CanvasRenderingContext2D, label: string) {
  c.fillStyle = '#fff';
  c.fillRect(0, 0, 512, 256);
  if (!label) return;
  if (label.startsWith('STREET:')) {
    const [, en, jp] = label.split(':');
    c.fillStyle = '#092236'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#00ddff'; c.fillRect(0, 0, 512, 18); c.fillRect(0, 238, 512, 18);
    c.fillStyle = '#ffffff'; c.font = '900 54px Arial'; c.fillText(en, 24, 114, 464);
    c.fillStyle = '#9cf5ff'; c.font = 'bold 42px Arial'; c.fillText(jp, 24, 194, 464);
    return;
  }
  if (label === 'BUS SHELTER') {
    c.fillStyle = '#082032'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#00e8ff'; c.fillRect(0, 0, 512, 24);
    c.fillStyle = '#ffffff'; c.font = '900 48px Arial'; c.fillText('AORA  /  BUS 02', 24, 96, 464);
    c.fillStyle = '#6dffb8'; c.font = 'bold 34px monospace'; c.fillText('NEXT: 02 MIN   CIVIC - NARU', 24, 166, 464);
    c.fillStyle = '#ffd24a'; c.font = 'bold 26px monospace'; c.fillText('SMART TRANSIT  //  SOLAR', 24, 224, 464);
    return;
  }
  if (label === 'VOLTIDE EV') {
    c.fillStyle = '#0c2c33'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#ceff44'; c.fillRect(16, 16, 480, 12);
    c.fillStyle = '#ffffff'; c.font = '900 66px Arial'; c.fillText('VOLTIDE', 24, 118, 464);
    c.fillStyle = '#58fadb'; c.font = 'bold 34px monospace'; c.fillText('350 kW  FAST CHARGE', 24, 198, 464);
    return;
  }
  if (label === 'PED') {
    c.fillStyle = '#0d1926'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#44ffd4'; c.fillRect(24, 24, 464, 208);
    c.fillStyle = '#081b28'; c.textAlign = 'center'; c.font = '900 108px Arial';
    c.fillText('WALK', 256, 166, 420);
    c.textAlign = 'start';
    return;
  }
  if (label.startsWith('VMS:')) {
    const [, top, bot] = label.split(':');
    c.fillStyle = '#071b2d'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#00e8ff'; c.fillRect(0, 0, 512, 16); c.fillRect(0, 240, 512, 16);
    c.fillStyle = '#a8ffeb'; c.font = '900 54px monospace'; c.fillText(top, 24, 108, 464);
    c.fillStyle = '#ffe077'; c.font = 'bold 52px monospace'; c.fillText(bot, 24, 196, 464);
    return;
  }
  if (label.endsWith(' m')) {
    c.fillStyle = '#08263a'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#a8ffeb'; c.font = 'bold 50px monospace'; c.fillText('AORA   /   EXIT', 24, 82, 464);
    c.fillStyle = '#ffe077'; c.font = 'bold 88px monospace'; c.fillText(label, 24, 190, 464);
    return;
  }
  if (label === 'AORA TUNNEL') {
    c.fillStyle = '#004d5c'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#5bf8cc'; c.fillRect(0, 214, 512, 18);
    c.fillStyle = '#ffffff'; c.font = 'italic 900 84px Arial'; c.fillText('AORA', 24, 114, 464);
    c.fillStyle = '#d4fff4'; c.font = 'bold 36px Arial'; c.fillText('BAY TUNNEL  //  SECTOR 02', 24, 184, 464);
  }
}

function addStreetLevel(
  h: Harbour,
  leds: Harbour,
  plan: NetworkCityPlan,
  route: NetworkRoute,
  decorPlan: NetworkDecorPlan | null,
  upgradedUtilities: readonly DecorProp[],
  low: boolean,
) {
  // 1. Digital bus shelters (replacing Shinkai's 4 boulevard shelters cleanly at source).
  for (const p of plan.props) {
    if (p.kind !== 'shelter') continue;
    h.at(p.x, p.z, p.yaw);
    const side = Math.sign(p.x) || -1;
    h.box(0, 2.86, 0, 1.9, 0.16, 5.6, white);
    h.box(0, 2.97, 0, 1.6, 0.06, 5.2, solarBlue);
    h.box(side * 0.72, 1.45, 0, 0.08, 2.7, 4.9, 0x35586e);
    for (const u of [-2.4, 0, 2.4]) h.box(side * 0.72, 1.45, u, 0.14, 2.8, 0.14, aluminium);
    h.box(side * 0.35, 0.5, 0, 0.48, 0.1, 3.8, 0xc98a4b);
    h.box(0, 1.45, 2.58, 1.55, 2.15, 0.24, darkSteel);
    h.panel(0, 1.45, 2.71, 1.42, 1.95, 'BUS SHELTER');
    h.panel(0, 1.45, 2.45, 1.42, 1.95, 'BUS SHELTER', 0xffffff, Math.PI);
    leds.box(p.x, 2.77, p.z, 0.24, 0.06, 4.6, cyanHex);
  }

  // 2. EV chargers & modern smart utility cabinets (replacing selected decor utility slots).
  for (const u of upgradedUtilities) {
    h.at(u.x, u.z, u.yaw);
    h.box(0, 0.85, 0, 1.45, 1.7, 0.95, aluminium);
    h.box(0, 1.74, 0, 1.52, 0.1, 1.02, darkSteel);
    h.box(0, 0.95, 0.49, 1.2, 1.1, 0.05, midSteel);
    // Paired VOLTIDE EV fast-charger pedestal (within reserved utility footprint)
    h.box(1.35, 1.1, 0, 0.65, 2.2, 0.52, white);
    h.panel(1.35, 1.4, 0.28, 0.58, 1.05, 'VOLTIDE EV');
    for (let i = 0; i < 2; i++) {
      const bx = 2.15 + i * 0.6;
      h.box(bx, 0.48, 0, 0.18, 0.96, 0.18, aluminium);
      const bWorld = { x: u.x + Math.cos(u.yaw) * bx, z: u.z - Math.sin(u.yaw) * bx };
      leds.box(bWorld.x, 0.9, bWorld.z, 0.21, 0.07, 0.21, cyanHex);
    }
  }

  // 3. Modular intelligent lamp posts + electronic street-name panels on existing poles.
  const streetLabels = [
    ['SHINKAI BLVD', '新海大通'],
    ['AKIBA WEST', '秋葉西通'],
    ['NARU STATION', '鳴中央駅前'],
    ['KUROSHIO PORT', '黒潮埠頭'],
    ['BAY PROMENADE', '湾岸通'],
  ] as const;
  let streetIdx = 0;
  for (const p of plan.props) {
    if (p.kind !== 'signal') continue;
    const [en, jp] = streetLabels[streetIdx % streetLabels.length];
    streetIdx++;
    h.at(p.x - p.inX * 0.25, p.z - p.inZ * 0.25, p.yaw);
    h.box(0, 4.45, 0, 2.1, 0.58, 0.16, darkSteel);
    h.panel(0, 4.45, 0.1, 2.0, 0.48, `STREET:${en}:${jp}`);
    h.panel(0, 4.45, -0.1, 2.0, 0.48, `STREET:${en}:${jp}`, 0xffffff, Math.PI);
  }
  const lampDistricts: [string, string, (l: NetworkCityPlan['lamps'][number]) => boolean][] = [
    ['SHINKAI BLVD', '新海大通', l => l.banner === undefined && Math.abs(l.x) < 20 && l.z < -45 && l.z > -105],
    ['AKIBA WEST', '秋葉西通', l => l.banner === undefined && l.x > 40 && l.x < 180 && l.z < -130 && l.z > -165],
    ['BAY PROMENADE', '湾岸通', l => l.banner === undefined && l.z > 250 && l.x > -130 && l.x < 20],
  ];
  for (const [en, jp, match] of lampDistricts) {
    const l = plan.lamps.find(match);
    if (!l) continue;
    h.at(l.x + l.nx * 0.25, l.z + l.nz * 0.25, l.yaw);
    h.box(0, 4.6, 0, 2.0, 0.54, 0.16, darkSteel);
    h.panel(0, 4.6, 0.1, 1.9, 0.44, `STREET:${en}:${jp}`);
    h.panel(0, 4.6, -0.1, 1.9, 0.44, `STREET:${en}:${jp}`, 0xffffff, Math.PI);
  }
  if (!low) {
    plan.lamps.forEach((l, i) => {
      if (l.banner !== undefined || i % 2 === 1) return;
      h.at(l.x, l.z, l.yaw);
      h.cylinder(0, 6.8, 0, 0.36, 0.55, midSteel);
      h.box(0, 8.66, 0, 0.55, 0.08, 0.85, solarBlue);
      leds.box(l.x, 5.1, l.z, 0.25, 1.1, 0.25, cyanHex);
    });
  }

  // 4. Smart pedestrian crossing indicators near key ground crosswalks (strictly behind barriers).
  if (decorPlan) {
    for (let i = 0; i < decorPlan.crosswalks.length; i += 2) {
      const cw = decorPlan.crosswalks[i];
      const rx = Math.cos(cw.yaw), rz = -Math.sin(cw.yaw);
      for (const side of [-1, 1]) {
        const px = cw.x + rx * side * (cw.width * 0.5 + 3.4);
        const pz = cw.z + rz * side * (cw.width * 0.5 + 3.4);
        if (plan.roads.clearance(px, pz) < 0.7 || !plan.roads.fits(px, pz, 0, 3.2)) continue;
        h.at(px, pz, cw.yaw);
        h.box(0, 1.3, 0, 0.22, 2.6, 0.22, darkSteel);
        h.box(0, 2.3, 0, 0.54, 0.42, 0.28, darkSteel);
        h.panel(0, 2.3, 0.16, 0.48, 0.34, 'PED');
        h.panel(0, 2.3, -0.16, 0.48, 0.34, 'PED', 0xffffff, Math.PI);
      }
    }
  }

  // 5. Recessed road-edge lights & close barrier delineators on fast urban & waterfront corridors.
  for (const run of route.barriers) {
    const pts = run.points;
    for (let i = 6; i < pts.length - 6; i += low ? 6 : 3) {
      const p = pts[i];
      if (p.y > GROUND_MAX_Y) continue;
      // Preserve quiet dock/hairpin stretches; cluster along fast urban and waterfront straights.
      const inCluster = Math.abs(p.x) < 160 || p.x > 340 || (p.z > 240 && p.x >= -100);
      if (!inCluster) continue;
      const a = pts[i - 1], b = pts[i + 1];
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      const lx = p.x + p.nx * 0.14;
      const lz = p.z + p.nz * 0.14;
      leds.box(lx, p.y + 0.08, lz, 0.08, 0.04, 0.42, i % 15 === 0 ? amberHex : 0xeaf7ff, yaw);
    }
  }
}

function addSkywayUpgrades(
  h: Harbour,
  leds: Harbour,
  route: NetworkRoute,
  low: boolean,
) {
  h.at(0, 0, 0);
  // 1. Deck delineators along shinkaiOverpass (x = -126..+30). The road mesh already builds the
  // acoustic soundwalls here, so no second glass wall is layered behind them.
  const overpass = route.edgeById('shinkaiOverpass');
  if (overpass) {
    const z0 = -40;
    for (const side of [-1, 1]) {
      for (let x = -126; x < 30; x += 6) {
        leds.box(x, 9.72, z0 + side * 7.22, 0.34, 0.08, 0.08, 0xeaf7ff);
      }
      // Maintenance galleries outside barriers on shinkaiOverpass (outside +/-16 m boulevard crossing)
      if (!low) {
        for (const gx of [-108, -72, -36, 20]) {
          const wz = z0 + side * 8.1;
          h.box(gx, 9.12, wz, 22, 0.14, 1.05, midSteel);
          h.box(gx, 10.05, wz + side * 0.48, 22, 0.08, 0.08, aluminium);
        }
      }
    }
  }

  // Edge delineators on skywaySweeper (first 125 m of 157 m curve); its soundwalls come from the road mesh.
  const sweeper = route.edgeById('skywaySweeper');
  if (sweeper) {
    const sec = createSection();
    const occ = route.occurrences.find(o => o.edgeId === 'skywaySweeper');
    if (occ) {
      const span = Math.min(125, occ.endS - occ.startS - 20);
      for (let d = 6; d < span; d += low ? 16 : 8) {
        route.sampleAt(occ.startS + d, sec);
        const yaw = Math.atan2(sec.tx, sec.tz);
        for (const side of [-1, 1]) {
          const dLat = side * ((side > 0 ? sec.rightWidth : sec.leftWidth) + 0.65);
          leds.box(
            sec.position.x + sec.right.x * dLat,
            sec.position.y + 0.75,
            sec.position.z + sec.right.z * dLat,
            0.08, 0.08, 0.34, 0xeaf7ff, yaw,
          );
        }
      }
    }
  }

  // Solar barrier caps, roadside parallax stanchions & barrier delineators on shutoRamp.
  const ramp = route.edgeById('shutoRamp');
  if (ramp) {
    const occ = route.occurrences.find(o => o.edgeId === 'shutoRamp');
    if (occ) {
      const sec = createSection();
      for (let d = 36; d <= 165; d += low ? 12 : 6) {
        route.sampleAt(occ.startS + d, sec);
        const yaw = Math.atan2(sec.tx, sec.tz);
        for (const side of [-1, 1]) {
          const dLat = side * ((side > 0 ? sec.rightWidth : sec.leftWidth) + 0.65);
          leds.box(
            sec.position.x + sec.right.x * dLat,
            sec.position.y + 0.75,
            sec.position.z + sec.right.z * dLat,
            0.08, 0.08, 0.34, 0xeaf7ff, yaw,
          );
        }
      }
      if (!low) {
        for (let d = 45; d <= 165; d += 12) {
          route.sampleAt(occ.startS + d, sec);
          const yaw = Math.atan2(sec.tx, sec.tz);
          const lat = -(sec.leftWidth + 1.05);
          h.box(sec.position.x + sec.right.x * lat, sec.position.y + 1.32, sec.position.z + sec.right.z * lat, 0.86, 0.08, 10.5, solarBlue, yaw);
          for (const side of [-1, 1]) {
            const pLat = side * ((side > 0 ? sec.rightWidth : sec.leftWidth) + 0.95);
            h.box(
              sec.position.x + sec.right.x * pLat,
              sec.position.y + 1.45,
              sec.position.z + sec.right.z * pLat,
              0.14, 2.2, 0.16, aluminium, yaw,
            );
          }
        }
      }
    }
  }

  // 2. Suspended Skyway information boards (strictly > 6.4 m above deck surface).
  const rampOcc = route.occurrences.find(o => o.edgeId === 'shutoRamp');
  const sec = createSection();
  const rampYAt = (xTarget: number) => {
    if (!rampOcc) return 5.2;
    const s = rampOcc.startS + Math.max(0, Math.min(rampOcc.endS - rampOcc.startS, 358 - xTarget));
    return route.sampleAt(s, sec).position.y;
  };
  const vmsSpecs: [number, number, string, string][] = [
    [240, rampYAt(240), 'AORA BAY TUNNEL', 'KEEP SPEED  /  LANE 1-3'],
    [-76, 9.0, 'SHUTO SKYWAY', 'KUROSHIO PORT  400m'],
  ];
  for (const [vx, deckY, top, bot] of vmsSpecs) {
    h.at(vx, -40, Math.PI / 2);
    for (const s of [-1, 1]) h.box(s * 7.8, deckY + 3.9, 0, 0.28, 7.8, 0.34, aluminium);
    h.box(0, deckY + 7.75, 0, 15.8, 0.42, 0.5, darkSteel);
    h.box(0, deckY + 6.95, 0, 7.4, 1.65, 0.32, darkSteel);
    h.panel(0, deckY + 6.95, 0.18, 7.1, 1.48, `VMS:${top}:${bot}`);
  }

  // 2b. Slender overhead solar-louver portal frames on Skyway for structural rhythm & alternating sun/shade.
  const portalFrames: [number, number][] = [
    [310, rampYAt(310)],
    [276, rampYAt(276)],
    [206, rampYAt(206)],
    [18, 9.0],
    [-22, 9.0],
    [-50, 9.0],
    [-110, 9.0],
  ];
  for (const [px, deckY] of portalFrames) {
    h.at(px, -40, Math.PI / 2);
    for (const s of [-1, 1]) h.box(s * 7.8, deckY + 3.85, 0, 0.22, 7.7, 0.28, aluminium);
    h.box(0, deckY + 7.55, 0, 15.8, 0.34, 0.44, darkSteel);
    if (!low) {
      for (const lz of [-0.65, 0, 0.65]) {
        h.box(0, deckY + 7.82, lz, 14.2, 0.08, 0.3, solarBlue);
      }
    }
  }

  // 3. Illuminated Skyway distance markers & structured emergency access alcoves.
  const markers: [number, number, number, string][] = [
    [320, rampYAt(320), -7.9, '300 m'], [260, rampYAt(260), -7.9, '200 m'], [200, rampYAt(200), -7.9, '100 m'],
    [-15, 9.0, 8.2, '500 m'], [-65, 9.0, 8.2, '400 m'], [-115, 9.0, 8.2, '300 m'],
  ];
  for (const [mx, my, mlat, label] of markers) {
    h.at(mx, -40, Math.PI / 2);
    h.box(mlat, my + 2.0, 0, 0.16, 2.2, 0.16, aluminium);
    h.box(mlat, my + 2.7, 0, 1.6, 0.85, 0.18, darkSteel);
    h.panel(mlat, my + 2.7, 0.11, 1.5, 0.75, label);
  }
  for (const ex of [-40, -104]) {
    h.at(ex, -40, Math.PI / 2);
    h.box(7.85, 9.85, 0, 0.85, 1.7, 1.4, white);
    h.box(7.4, 10.6, 0, 0.2, 0.2, 0.6, amberHex);
  }

  // 4. Layered engineering beneath shinkaiOverpass deck (y = 7.35..7.95, >= 7.3 m above ground).
  if (!low) {
    h.at(0, 0, 0);
    const pierXs = [14, -14, -56, -98];
    for (let x = 26; x >= -122; x -= 8) {
      if (pierXs.some(px => Math.abs(px - x) < 3.2)) continue;
      for (const s of [-3.2, 3.2]) {
        h.box(x, 7.55, -40 + s, 7.4, 0.24, 0.45, midSteel);
      }
      h.box(x, 7.62, -40, 0.35, 0.28, 7.2, aluminium);
    }
  }
}

function addTunnelSigns(h: Harbour, plan: NetworkCityPlan) {
  const frames = plan.tunnels.find(t => t.edgeId === 'bayTunnel')?.frames;
  if (!frames?.length) return;
  const start = frames[0];
  const end = frames[frames.length - 1];
  const yaw = Math.PI / 2;

  // Overhead exit distance boards (100 m & 50 m outside exit, matching streetCulture's removed boards)
  h.at(end.x, end.z, yaw);
  for (const distance of [100, 50]) {
    h.box(0, end.y + 8.25, distance, 0.16, 2.2, 0.18, aluminium);
    h.box(0, end.y + 7.22, distance, 4.7, 1.22, 0.25, darkSteel);
    h.panel(0, end.y + 7.22, distance + 0.14, 4.6, 1.18, `${distance} m`);
  }

  // AORA BAY TUNNEL wall identification plates inside the vault
  for (const fx of [138, 102, 66]) {
    h.at(fx, start.z, yaw);
    for (const s of [-1, 1]) {
      const u = s * (start.leftOuter + 0.45);
      h.panel(u, start.y + 4.5, 0, 5.4, 1.25, 'AORA TUNNEL', 0xffffff, -s * Math.PI / 2);
    }
  }
}

export interface SmartInfrastructureData {
  atlas: ReturnType<Harbour['finish']>;
  glassGeo: THREE.BufferGeometry;
  ledGeo: THREE.BufferGeometry;
}

export function buildSmartInfrastructureData(
  plan: NetworkCityPlan,
  route: NetworkRoute,
  decorPlan: NetworkDecorPlan | null,
  upgradedUtilities: readonly DecorProp[],
  low: boolean,
): SmartInfrastructureData {
  const h = new Harbour()
    .surface(darkSteel, 0.42, 0.6).surface(midSteel, 0.4, 0.6)
    .surface(aluminium, 0.3, 0.75).surface(solarBlue, 0.18, 0.45);
  const glassH = new Harbour();
  const leds = new Harbour();

  addStreetLevel(h, leds, plan, route, decorPlan, upgradedUtilities, low);
  addSkywayUpgrades(h, leds, route, low);
  addTunnelSigns(h, plan);

  const atlas = h.finish();
  if (atlas.tiles.length > 32) throw new Error('Smart infrastructure atlas is full');

  return {
    atlas,
    glassGeo: glassH.finish().geometry,
    ledGeo: leds.finish().geometry,
  };
}

export function smartInfrastructure(
  plan: NetworkCityPlan,
  route: NetworkRoute,
  decorPlan: NetworkDecorPlan | null,
  upgradedUtilities: readonly DecorProp[],
  clock: THREE.IUniform<number>,
  low: boolean,
) {
  const data = buildSmartInfrastructureData(plan, route, decorPlan, upgradedUtilities, low);
  const group = new THREE.Group();
  group.name = 'Shinkai intelligent infrastructure';

  const structMesh = harbourMesh(data.atlas, drawInfraTile, { compact: true });
  structMesh.name = 'Smart infrastructure fixtures';
  structMesh.castShadow = !low;
  structMesh.receiveShadow = true;
  group.add(structMesh);

  if (data.glassGeo.attributes.position.count > 0) {
    const glassMat = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0.21, depthWrite: false, side: THREE.DoubleSide,
    });
    const glassMesh = new THREE.Mesh(data.glassGeo, glassMat);
    glassMesh.name = 'Skyway acoustic glass';
    glassMesh.userData.disposeMaterial = true;
    group.add(glassMesh);
  } else {
    data.glassGeo.dispose();
  }

  if (data.ledGeo.attributes.position.count > 0) {
    // Vertex colours stop at 1.0, so scale them into HDR: cyan (Rec.709 Y 0.59) and amber (0.52)
    // clear the 1.3 bloom threshold even at the pulse's 0.88 trough.
    const ledMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    ledMat.color.setScalar(LED_HDR);
    ledMat.customProgramCacheKey = () => (low ? 'smart-led-low' : 'smart-led-high');
    if (!low) {
      ledMat.onBeforeCompile = shader => {
        shader.uniforms.uClock = clock;
        shader.vertexShader = 'uniform float uClock;\n' + shader.vertexShader.replace('#include <color_vertex>', `
          #include <color_vertex>
          float pulse = 0.88 + 0.28 * sin(uClock * 2.4 + position.x * 0.08 + position.z * 0.08);
          vColor.rgb *= pulse;
        `);
      };
    }
    const ledMesh = new THREE.Mesh(data.ledGeo, ledMat);
    ledMesh.name = 'Smart infrastructure beacons';
    ledMesh.userData.disposeMaterial = true;
    group.add(ledMesh);
  } else {
    data.ledGeo.dispose();
  }

  return group;
}
