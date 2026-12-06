import * as THREE from 'three';
import { RENDER } from './renderConfig';
import { Track } from '../track/Track';
import { createSection } from '../track/route';
import { glow } from '../track/trackMesh';

const SKY_TOP = new THREE.Color(0x020108);
const SKY_HORIZON = new THREE.Color(0x2a0a4a);
const FOG = 0x0c0420;

export function buildEnvironment(scene: THREE.Scene, track: Track) {
  scene.background = new THREE.Color(FOG);
  scene.fog = new THREE.FogExp2(FOG, RENDER.fogDensity);

  scene.add(new THREE.HemisphereLight(0x6a4cff, 0x12051f, 0.6));
  const moon = new THREE.DirectionalLight(0xa0c8ff, 0.8);
  moon.position.set(-200, 300, -100);
  scene.add(moon);

  // Centre of the track, so the sky and floor are positioned around it.
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < track.n; i++) {
    cx += track.px[i];
    cz += track.pz[i];
  }
  cx /= track.n;
  cz /= track.n;

  // Gradient sky dome (ignores fog so the horizon glows)
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(3000, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { top: { value: SKY_TOP }, horizon: { value: SKY_HORIZON } },
      vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 top; uniform vec3 horizon; varying vec3 vP;
        void main(){ float h = clamp(vP.y, 0.0, 1.0); gl_FragColor = vec4(mix(horizon, top, pow(h, 0.45)), 1.0); }`,
    }),
  );
  sky.position.set(cx, 0, cz);
  sky.renderOrder = -10;
  scene.add(sky);

  // Synth sun on the horizon (sits behind the front straight's direction)
  const sun = new THREE.Mesh(
    new THREE.CircleGeometry(260, 64),
    new THREE.ShaderMaterial({
      fog: false,
      transparent: true,
      depthWrite: false,
      uniforms: {},
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `varying vec2 vUv;
        void main(){
          float y = vUv.y;
          vec3 c = mix(vec3(0.9,0.05,0.4), vec3(1.0,0.55,0.08), y);
          float bands = step(0.5, fract(y * 14.0 + 0.2)) + step(0.55, y);
          if (bands < 0.5 && y < 0.55) discard;
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  sun.position.set(cx + 200, 140, cz + 2400);
  sun.lookAt(cx, 140, cz);
  scene.add(sun);

  // Stars
  const starGeo = new THREE.BufferGeometry();
  const starPos: number[] = [];
  for (let i = 0; i < 1500; i++) {
    const th = Math.random() * Math.PI * 2;
    const ph = Math.random() * Math.PI * 0.45;
    const r = 2800;
    starPos.push(cx + r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), cz + r * Math.sin(ph) * Math.sin(th));
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 2, fog: false, sizeAttenuation: false })));

  // Neon grid floor
  const grid = document.createElement('canvas');
  grid.width = grid.height = 128;
  const g = grid.getContext('2d')!;
  g.fillStyle = '#06020e';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#5a1fb0';
  g.lineWidth = 3;
  g.strokeRect(0, 0, 128, 128);
  const gridTex = new THREE.CanvasTexture(grid);
  gridTex.wrapS = gridTex.wrapT = THREE.RepeatWrapping;
  gridTex.repeat.set(300, 300);
  gridTex.anisotropy = 8;
  gridTex.colorSpace = THREE.SRGBColorSpace;
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(6000, 6000),
    new THREE.MeshBasicMaterial({ map: gridTex, color: new THREE.Color(1.3, 1.3, 1.3) }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(cx, -0.05, cz);
  scene.add(floor);

  // Glowing towers scattered off-track
  const towerCount = 160;
  const towers = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0x0d0718, metalness: 0.8, roughness: 0.35 }),
    towerCount,
  );
  const caps = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), towerCount);
  const capColors = [0x00e5ff, 0xff2bd6, 0x8a5cff, 0xffd400];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const section = createSection();
  let placed = 0;
  let tries = 0;
  while (placed < towerCount && tries++ < 5000) {
    const x = cx + (Math.random() - 0.5) * 2600;
    const z = cz + (Math.random() - 0.5) * 2600;
    const i = track.nearestIndex(x, z);
    const p = track.sectionAt(i, section);
    const lateral = (x - p.x) * -p.tz + (z - p.z) * p.tx;
    const width = lateral < 0 ? p.leftWidth : p.rightWidth;
    if (Math.hypot(track.px[i] - x, track.pz[i] - z) < width + 45) continue;
    const w = 8 + Math.random() * 22;
    const h = 20 + Math.random() * 140;
    m.compose(new THREE.Vector3(x, h / 2, z), q, new THREE.Vector3(w, h, w));
    towers.setMatrixAt(placed, m);
    m.compose(new THREE.Vector3(x, h + 0.6, z), q, new THREE.Vector3(w * 1.02, 1.2, w * 1.02));
    caps.setMatrixAt(placed, m);
    caps.setColorAt(placed, glow(capColors[placed % capColors.length], 2.5));
    placed++;
  }
  towers.count = caps.count = placed;
  scene.add(towers, caps);
}
