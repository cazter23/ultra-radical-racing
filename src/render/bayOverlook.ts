import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { groundTexture } from './environment';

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
  const steel = 0xfaf6ec, blue = 0x375273, red = 0xff4639;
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

export function parkingPier(scene: THREE.Scene) {
  bayBridge(scene);
  const lot = new THREE.Group();
  scene.add(lot);
  lot.position.copy(overlook);
  const slab = new THREE.BoxGeometry();
  const concrete = new THREE.MeshStandardMaterial({ color: 0xdce0dc });
  const stripe = new THREE.MeshStandardMaterial({ color: 0xfff8e9 });
  const rail = new THREE.MeshStandardMaterial({ color: 0x425672 });
  const paint = new THREE.MeshStandardMaterial({ color: 0xffb41c });
  function box(x: number, y: number, z: number, w: number, h: number, d: number, mat: THREE.Material) {
    const piece = new THREE.Mesh(slab, mat);
    piece.position.set(x, y, z);
    piece.scale.set(w, h, d);
    piece.receiveShadow = true;
    lot.add(piece);
    return piece;
  }
  const map = groundTexture();
  map.repeat.set(4, 2);
  box(0, -3, 6, 64, 6, 32, new THREE.MeshStandardMaterial({ map, roughness: .88 }));
  box(0, .12, -9.8, 64, .24, .4, concrete);
  for (let x = -32; x <= 32; x += 2) box(x, .61, -9.8, .09, .92, .09, rail);
  for (const h of [.53, .79, 1.07]) box(0, h, -9.8, 64, .06, .08, stripe);
  for (let x = -28; x <= 28; x += 4) {
    box(x + 2, .003, 0, .1, .006, 6, stripe).rotation.y = -.72;
    box(x + 1.96, .09, -2.38, 1.65, .18, .19, concrete).rotation.y = -.72;
    box(x, .15, -9.59, 1.3, .14, .025, paint);
  }
  box(0, .003, 2.65, 60, .006, .1, paint);
}
