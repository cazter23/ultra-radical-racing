import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getCarModel } from '../car/models';
import { resolveLoadout } from '../car/customization';
import { seeded } from './city';
import { RENDER } from './renderConfig';

// The southern breakwater looks north over the promenade. Batch the steelwork by finish.
export function bayBridge(scene: THREE.Scene) {
  const batches = new Map<number, THREE.BufferGeometry[]>();
  function beam(x: number, y: number, endX: number, endY: number, thickness: number, z: number, depth: number, colour: number) {
    const geo = new THREE.BoxGeometry(Math.hypot(endX - x, endY - y), thickness, depth);
    geo.rotateZ(Math.atan2(endY - y, endX - x));
    geo.translate((x + endX) / 2, (y + endY) / 2, z);
    if (!batches.has(colour)) batches.set(colour, []);
    batches.get(colour)!.push(geo);
  }
  const steel = 0xc8d2de, blue = 0x375273, red = 0xff4639;
  beam(-135, 10, 920, 10, 2, 394, 12, blue);
  beam(-135, 11.5, 920, 11.5, 1, 394, 13, steel);
  beam(-135, 12, 920, 12, .1, 394, 11, 0x47536a);
  for (const z of [388, 400]) beam(-135, 12.45, 920, 12.45, .9, z, .42, steel);
  for (let x = -135; x < 920; x += 8) beam(x, 12.06, x + 4, 12.06, .03, 394, .21, steel);
  for (let x = -120; x <= 920; x += 40) {
    if (x > 0 && x < 160) continue;
    beam(x, -3, x, 9, 3, 394, 8, steel);
  }
  for (const x of [0, 160]) {
    for (const z of [388, 400]) {
      beam(x, -3, x, 46, 2.6, z, 2.6, steel);
      beam(x, 46, x, 49, 2.6, z, 2.6, red);
      for (let i = 1; i <= 9; i++) {
        for (const side of [-1, 1]) beam(x, 30 + i * 1.7, x + side * i * 8.5, 12, .29, z, .29, steel);
      }
    }
    for (const h of [26, 44]) beam(x, h, x, h + 2, 2, 394, 12, steel);
  }
  for (const [color, shapes] of batches) {
    scene.add(new THREE.Mesh(mergeGeometries(shapes), new THREE.MeshStandardMaterial({ color })));
    shapes.forEach(g => g.dispose());
  }
}

export const overlook = new THREE.Vector3(107, 4, 599);

/** Weathered urban parking-lot asphalt with rubber burnout rings, expansion joints, and oil stains. */
function overlookLotTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const rnd = seeded(7711);

  g.fillStyle = '#3d4554';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 6500; i++) {
    const v = 54 + Math.floor(rnd() * 28);
    g.fillStyle = `rgb(${v - 3},${v},${v + 7})`;
    g.fillRect(rnd() * size, rnd() * size, 1.5, 1.5);
  }
  // Expansion joints, cool damp puddle patches and tyre-stain patches.
  for (let i = 0; i < 10; i++) {
    g.fillStyle = rnd() < 0.6 ? 'rgba(14, 34, 48, 0.24)' : 'rgba(20, 26, 36, 0.16)';
    g.fillRect(rnd() * size, rnd() * size, 32 + rnd() * 90, 20 + rnd() * 70);
  }
  g.strokeStyle = 'rgba(18, 24, 34, 0.36)';
  g.lineWidth = 2;
  for (const pos of [128, 256, 384]) {
    g.beginPath(); g.moveTo(0, pos); g.lineTo(size, pos); g.stroke();
    g.beginPath(); g.moveTo(pos, 0); g.lineTo(pos, size); g.stroke();
  }

  // Curved dual-tyre burnout / donut skidmarks across the meet deck.
  for (const [cx, cy, radius, a0, a1] of [
    [160, 290, 92, -0.8, 2.3],
    [355, 220, 118, 1.2, 4.1],
    [260, 390, 74, 0.2, 2.6],
  ]) {
    for (const dr of [-13, 13]) {
      g.strokeStyle = 'rgba(10, 14, 20, 0.42)';
      g.lineWidth = 7;
      g.beginPath();
      g.arc(cx, cy, radius + dr, a0, a1);
      g.stroke();
    }
  }

  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function parkingPier(scene: THREE.Scene): { meet: THREE.Group; refreshLook(): void } {
  bayBridge(scene);
  const lot = new THREE.Group();
  scene.add(lot);
  lot.position.copy(overlook);
  const concrete = new THREE.MeshStandardMaterial({ color: 0x6c7582 });
  const stripe = new THREE.MeshStandardMaterial({ color: 0xcad4e2 });
  const rail = new THREE.MeshStandardMaterial({ color: 0x263448 });
  // Painted lines sit millimetres above the deck: pull them forward in depth so they never shimmer.
  const decal = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
  const lines = new THREE.MeshStandardMaterial({ color: 0xd6e0ec, ...decal });
  const paintLines = new THREE.MeshStandardMaterial({ color: 0xffb41c, ...decal });
  const paint = new THREE.MeshStandardMaterial({ color: 0xffb41c });
  const nightScale = RENDER.nightGlow > 0.2 ? 1.28 : 0.72;
  const railCyan = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x00e5ff).multiplyScalar(nightScale) });
  const railAmber = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb454).multiplyScalar(nightScale) });
  const tentSodium = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffbe5c).multiplyScalar(RENDER.nightGlow > 0.2 ? 1.22 : 0.8) });
  // Static pieces are baked per material: ~84 deck boxes become a handful of draws.
  const batches = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const place = new THREE.Object3D();
  function add(geometry: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, yaw = 0) {
    place.position.set(x, y, z); place.rotation.set(0, yaw, 0); place.updateMatrix();
    const g = (geometry.index ? geometry.toNonIndexed() : geometry.clone()).applyMatrix4(place.matrix);
    if (!batches.has(mat)) batches.set(mat, []);
    batches.get(mat)!.push(g);
  }
  function box(x: number, y: number, z: number, w: number, h: number, d: number, mat: THREE.Material, yaw = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    add(g, mat, x, y, z, yaw);
    g.dispose();
  }
  function flush(parent: THREE.Object3D, shadows: boolean) {
    for (const [mat, parts] of batches) {
      const mesh = new THREE.Mesh(mergeGeometries(parts), mat);
      parts.forEach(g => g.dispose());
      mesh.receiveShadow = true;
      mesh.castShadow = shadows && mat !== lines && mat !== paintLines;
      parent.add(mesh);
    }
    batches.clear();
  }
  const map = overlookLotTexture();
  map.repeat.set(3, 1.5);
  const deckMat = new THREE.MeshStandardMaterial({
    map,
    roughness: 0.86 - 0.62 * RENDER.roadWetness,
    metalness: 0.16 * RENDER.roadWetness,
    envMapIntensity: 0.75 + 0.65 * RENDER.roadWetness,
  });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(64, 6, 32), deckMat);
  deck.position.set(0, -3, 6);
  deck.receiveShadow = true;
  lot.add(deck);
  box(0, .12, -9.8, 64, .24, .4, concrete);
  for (let x = -32; x <= 32; x += 2) box(x, .61, -9.8, .09, .92, .09, rail);
  for (const h of [.53, .79, 1.07]) box(0, h, -9.8, 64, .06, .08, stripe);
  for (let x = -28; x <= 28; x += 4) {
    box(x + 2, .003, 0, .1, .006, 6, lines, -.72);
    box(x + 1.96, .09, -2.38, 1.65, .18, .19, concrete, -.72);
    box(x, .15, -9.59, 1.3, .14, .025, paint);
    box(x, .28, -9.75, 1.4, .07, .07, (Math.abs(x) / 4) % 2 === 0 ? railCyan : railAmber);
  }
  box(0, .003, 2.65, 60, .006, .1, paintLines);
  flush(lot, false);

  // Car-meet background dressing (toggled off during Garage/Picker backdrop view).
  const meet = new THREE.Group();
  lot.add(meet);

  const crewCars: { model: string; slots: Record<string, string>; x: number; z: number; yaw: number }[] = [
    {
      model: 'bay-muscle',
      slots: {
        paint: 'paint:skyline-silver', wheels: 'wheel:dish', rimFinish: 'rim:gold',
        caliper: 'caliper:cyan', stance: 'stance:lowered', livery: 'livery:skyline-twin', underglow: 'glow:blue',
      },
      x: -7.8, z: -3.5, yaw: -0.74,
    },
    {
      model: 'vector-wedge',
      slots: {
        paint: 'paint:candy-red', wheels: 'wheel:turbine', rimFinish: 'rim:gunmetal',
        caliper: 'caliper:magenta', stance: 'stance:track', livery: 'livery:heat-split', headlights: 'head:yellow', underglow: 'glow:magenta',
      },
      x: 3.6, z: -6.8, yaw: -0.70,
    },
  ];
  for (const spec of crewCars) {
    const resolved = resolveLoadout({ carId: 'shinkai-rs', slots: spec.slots });
    const vis = getCarModel(spec.model).build(resolved.paint, resolved.mods);
    vis.root.position.set(spec.x, 0, spec.z);
    vis.root.rotation.y = spec.yaw;
    meet.add(vis.root);
  }

  // Stacked spare tyres, street cones, and a crew canopy tent tucked into the background lot.
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x1a1e26, roughness: 0.9 });
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.5 });
  const tentMat = new THREE.MeshStandardMaterial({ color: 0xff246a, roughness: 0.72 });
  const tentFrameMat = new THREE.MeshStandardMaterial({ color: 0x162235, roughness: 0.45, metalness: 0.5 });
  const tyreGeo = new THREE.TorusGeometry(0.32, 0.13, 8, 18).rotateX(Math.PI / 2);
  const coneGeo = new THREE.ConeGeometry(0.18, 0.58, 12);
  const coneBaseGeo = new THREE.BoxGeometry(0.42, 0.04, 0.42);
  const coneCollarGeo = new THREE.CylinderGeometry(0.08, 0.12, 0.12, 12);
  const roofGeo = new THREE.CylinderGeometry(0.4, 2.5, 1.0, 4).rotateY(Math.PI / 4);
  const legGeo = new THREE.CylinderGeometry(0.04, 0.04, 2.5, 8);

  for (const [sx, sz, count] of [[-5.1, -6.2, 3], [-4.3, -6.5, 2], [6.4, -5.6, 4]] as const) {
    for (let i = 0; i < count; i++) add(tyreGeo, tyreMat, sx, 0.13 + i * 0.25, sz);
  }
  for (const [cx, cz] of [[-4.7, -4.4], [-3.8, -5.0], [5.8, -4.4], [6.8, -4.9]] as const) {
    add(coneGeo, coneMat, cx, 0.29, cz);
    add(coneBaseGeo, tyreMat, cx, 0.02, cz);
    add(coneCollarGeo, stripe, cx, 0.34, cz);
  }
  // Background crew canopy off to the upper-left bay.
  add(roofGeo, tentMat, -12.2, 2.95, -5.6);
  for (const dx of [-1.6, 1.6]) for (const dz of [-1.6, 1.6]) add(legGeo, tentFrameMat, -12.2 + dx, 1.25, -5.6 + dz);
  box(-12.2, 2.42, -5.6, 2.6, 0.08, 0.14, tentSodium);
  for (const g of [tyreGeo, coneGeo, coneBaseGeo, coneCollarGeo, roofGeo, legGeo]) g.dispose();
  flush(meet, true);

  function refreshLook() {
    deckMat.roughness = 0.86 - 0.62 * RENDER.roadWetness;
    deckMat.metalness = 0.16 * RENDER.roadWetness;
    deckMat.envMapIntensity = 0.75 + 0.65 * RENDER.roadWetness;
    const ns = RENDER.nightGlow > 0.2 ? 1.28 : 0.72;
    railCyan.color.setHex(0x00e5ff).multiplyScalar(ns);
    railAmber.color.setHex(0xffb454).multiplyScalar(ns);
    tentSodium.color.setHex(0xffbe5c).multiplyScalar(RENDER.nightGlow > 0.2 ? 1.22 : 0.8);
  }

  return { meet, refreshLook };
}
