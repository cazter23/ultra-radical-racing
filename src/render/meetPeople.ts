import * as THREE from 'three';
import type { StartArea } from '../track/route';
import { hashUnit, type PlannedOverhead } from './cityPlanning';
import { RENDER } from './renderConfig';
import { FX } from '../game/fx';
import type { World } from '../game/world';

type Pose = 'stand' | 'cheer' | 'film' | 'sit' | 'lean' | 'point';
type Figure = { x: number; y: number; z: number; yaw: number; pose: Pose; flagger?: boolean };
export type SpectatorFigure = Figure;
const poses: Pose[] = ['stand', 'cheer', 'film', 'lean', 'point'];

export function spectators(area: StartArea, bridge: PlannedOverhead | undefined, low: boolean) {
  const people: Figure[] = [];
  const [fx, fz] = area.meet.flagger;
  people.push({ x: fx, z: fz, y: 0.92, yaw: -0.7, pose: 'cheer', flagger: true });
  for(const [x,z] of area.meet.tents) people.push({
    x:x-Math.sign(x)*1.4,z:z-2.65,y:0.75,yaw:-Math.sign(x)*Math.PI/2,pose:'film',
  });
  const [sx, sz] = area.stand;
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 54; i++) {
      if (i%9 === 0) continue;
      const x = sx+3.1-row*1.6, z = sz-32.4+i*1.2+hashUnit(x,i,3)*0.22;
      const pose = !row && i%4 === 1 ? 'sit' : poses[Math.floor(hashUnit(x,z,7)*5)];
      people.push({ x, z, y: 1.35+row*1.72, yaw: Math.PI/2, pose });
    }
  }
  const [djX,djZ] = area.meet.booth;
  people.push({ x:djX-1.1, y:0.6, z:djZ, yaw:Math.PI/2, pose:'point' });
  for (const [x,z] of area.meet.cars) {
    const n = 2+Math.floor(hashUnit(x,z,42)*3);
    for (let j = 0; j < n; j++) people.push({
      x: x+Math.sign(x)*(j%2 ? 0.65 : -1.05), y: 0.1, z: z+2.4+Math.floor(j/2)*0.75,
      yaw: -Math.sign(x)*1.9, pose: poses[(j+Math.round(z))%5],
    });
  }
  const roofs = RENDER.streetscape && RENDER.buildingDetail >= 1 ? area.street.shelters : [];
  for (const side of [-1,1]) for (const z of roofs) {
    for (let i = -2; i <= 2; i++) people.push({
      x: side*area.street.treeX, z: z+i, y: 2.83, yaw: -side*1.3, pose: poses[i+2],
    });
  }
  if (bridge) {
    const { span } = bridge;
    for (let i = -10; i <= 10; i++) {
      if (i%3 === 0) continue;
      people.push({ x: span.x+i, y: span.clearanceY+0.55, z: span.z+1.55, yaw: 0, pose: i%2 ? 'film' : 'lean' });
    }
  }
  return low ? people.filter((_, i) => i%3 === 0) : people;
}

const shirts = [0x20cdd7,0xf25450,0xffdc38,0x283660,0xfaf1db,0x9f6bf4,0x67db99,0xf62c79];
const skin = [0xffc594,0xcd8e64,0x8e5138,0x573529,0xf0b889];
const ink = 0x181a32;
type Point = [number, number, number];

// One draw for all bodies, including phones and the flag. Each part shares the
// figure's foot position and phase, so limbs stay together during the bounce.
export function crowdMesh(people: Figure[], low: boolean) {
  const geo = new THREE.BoxGeometry();
  const mat = new THREE.MeshLambertMaterial();
  const mesh = new THREE.InstancedMesh(geo,mat,people.length*18);
  mesh.name = 'street-meet';
  mesh.userData.disposeMaterial = true;
  const anchors = new Float32Array(people.length*18*4);
  const color = new THREE.Color(), axis = new THREE.Vector3(0,1,0);
  const scale = new THREE.Vector3(), pos = new THREE.Vector3(), dir = new THREE.Vector3();
  const q = new THREE.Quaternion(), base = new THREE.Matrix4(), local = new THREE.Matrix4();
  let count = 0;
  for (const p of people) {
    const { x,y,z,pose } = p;
    const unit = 0.94+hashUnit(x,z,31)*0.15;
    base.makeRotationY(p.yaw).scale(scale.setScalar(unit)).setPosition(x,y,z);
    const pick = (palette: number[], salt: number) => palette[Math.floor(hashUnit(x,z,salt)*palette.length)];
    const face = pick(skin,1), shirt = p.flagger ? 0xff316d : pick(shirts,2);
    const jeans = pick([ink,0x325686,0xb19072,0x314244],5);
    function part(a: Point, b: Point, w: number, d: number, hex: number) {
      pos.set(...a); dir.set(...b).sub(pos);
      pos.addScaledVector(dir,0.5);
      scale.set(w,dir.length(),d);
      q.setFromUnitVectors(axis,dir.normalize());
      mesh.setMatrixAt(count,local.compose(pos,q,scale).premultiply(base));
      mesh.setColorAt(count,color.setHex(hex));
      anchors.set([x,y,z,pose === 'cheer' ? 1 : 0],4*count++);
    }
    const sit = pose === 'sit', lean = pose === 'lean';
    const h = sit ? 0.11 : 0.88, f = lean ? 0.29 : 0;
    part([0,h-0.1,0],[0,h+0.1,0],0.38,0.26,jeans);
    part([0,h,0],[0,h+0.57,f],0.43,0.27,shirt);
    part([0,h+0.56,f],[0,h+0.88,f],0.27,0.26,face);
    part([0,h+0.81,f],[0,h+0.93,f],0.3,0.3,ink);
    if (hashUnit(x,z,4)<0.42) part([0,h+0.86,f+0.08],[0,h+0.95,f+0.08],0.33,0.43,shirt);
    for (const side of [-1,1]) {
      const u = side*0.115;
      const knee: Point = [u, sit ? h : 0.45, sit ? 0.46 : 0.04];
      const foot: Point = [u*1.3, sit ? h-0.45 : 0.08, sit ? 0.44 : 0];
      part([u,h,0],knee,0.155,0.19,jeans);
      part(knee,foot,0.14,0.15,jeans);
      part(foot,[foot[0],foot[1],foot[2]+0.22],0.16,0.13,0xfaf7ef);
      const up = pose === 'cheer', film = pose === 'film', point = pose === 'point' && side > 0;
      const elbow: Point = [side*(up ? 0.39 : 0.28),h+(up ? 0.73 : point ? 0.5 : 0.26),f+(film||lean||point ? 0.28 : 0.04)];
      const hand: Point = up ? [side*0.48,h+1.07,0.08] : film ? [side*0.09,h+0.7,0.36] :
        point ? [0.22,h+0.57,0.67] : [side*0.25,h+(lean||sit ? 0.15 : -0.04),f+(lean||sit ? 0.38 : 0.12)];
      part([side*0.2,h+0.49,f],elbow,0.145,0.15,shirt);
      part(elbow,hand,0.11,0.12,face);
    }
    if (pose === 'film') part([0,h+0.63,0.37],[0,h+0.83,0.37],0.2,0.045,ink);
    if (p.flagger) {
      part([0.48,1.63,0.08],[0.48,3.38,0.08],0.055,0.055,ink);
      part([1.16,2.56,0.08],[1.16,3.36,0.08],1.39,0.055,0xff315b);
      part([1.16,2.71,0.08],[1.16,2.83,0.08],1.4,0.065,0xffdd22);
    }
  }
  mesh.count = count;
  mesh.computeBoundingSphere();
  mesh.userData.noShadowCast = true;
  if (!low) {
    geo.setAttribute('aFoot',new THREE.InstancedBufferAttribute(anchors,4));
    const state = new THREE.Vector4();
    mesh.userData.crowdState = state;
    mat.onBeforeCompile = shader => {
      shader.uniforms.uMeet = { value: state };
      shader.vertexShader = 'uniform vec4 uMeet; attribute vec4 aFoot;\n'+shader.vertexShader.replace(
        '#include <project_vertex>', `
        vec4 mvPosition = instanceMatrix * vec4(transformed,1.);
        if (uMeet.w > 0.) {
          float t = uMeet.x + dot(aFoot.xz,vec2(1.7,3.1));
          float energy = max(uMeet.w-1.,1.-smoothstep(10.,20.,distance(aFoot.xz,uMeet.yz)));
          mvPosition.x += 0.033*sin(t*2.)*clamp(mvPosition.y-aFoot.y,0.,1.6);
          mvPosition.y += aFoot.w*(0.035+0.17*energy)*abs(sin(t*5.));
        }
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`);
    };
  }
  return mesh;
}

export function crowdSystem(world: Pick<World, 'race'>, player: THREE.Object3D, getState: () => THREE.Vector4 | undefined) {
  return { frame(_dt: number, _alpha: number, time: number) {
    const state = getState();
    const p = player.position;
    state?.set(time,p.x,p.z,FX.enabled ? world.race?.phase === 'countdown' ? 2 : 1 : 0);
  }};
}
