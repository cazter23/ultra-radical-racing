import * as THREE from 'three';
import { RENDER } from './renderConfig';
import { Track } from '../track/Track';
import { buildCity, seeded } from './city';

// Night-city sky: near-black overhead, a light-polluted haze at the horizon. The fog colour is the
// horizon colour, so distant buildings dissolve into the glow instead of into a hard edge.
const SKY_TOP = new THREE.Color(0x030208);
const FOG = 0x130a1e;
const CITY_GLOW = new THREE.Color(0.11, 0.035, 0.05); // warm sodium/magenta band just above the horizon

function asphaltTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256; // 16 m
  const g = c.getContext('2d')!;
  const rnd = seeded(5);
  g.fillStyle = '#0a0910';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3000; i++) {
    const v = 10 + rnd() * 12;
    g.fillStyle = `rgb(${v},${v - 2},${v + 5})`;
    g.fillRect(rnd() * 256, rnd() * 256, 1.5, 1.5);
  }
  // a few darker patches and seams, like old resurfacing
  for (let i = 0; i < 5; i++) {
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(rnd() * 256, rnd() * 256, 30 + rnd() * 80, 20 + rnd() * 60);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function buildEnvironment(scene: THREE.Scene, track: Track) {
  const fog = new THREE.Color(FOG);
  scene.background = fog.clone();
  scene.fog = new THREE.FogExp2(FOG, RENDER.fogDensity);

  scene.add(new THREE.HemisphereLight(0x6a4cff, 0x12051f, 0.6));
  const moon = new THREE.DirectionalLight(0xa0c8ff, 0.8);
  moon.position.set(-200, 300, -100);
  scene.add(moon);

  // Centre of the track, so the sky and ground are positioned around it.
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < track.n; i++) {
    cx += track.px[i];
    cz += track.pz[i];
  }
  cx /= track.n;
  cz /= track.n;

  // Sky dome (ignores fog; its horizon is the fog colour)
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(3000, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { top: { value: SKY_TOP }, horizon: { value: fog }, cityGlow: { value: CITY_GLOW } },
      vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 cityGlow; varying vec3 vP;
        void main(){
          float h = clamp(vP.y, 0.0, 1.0);
          vec3 c = mix(horizon, top, pow(h, 0.4));
          c += cityGlow * exp(-h * 12.0) * step(0.0, vP.y);
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  sky.position.set(cx, 0, cz);
  sky.renderOrder = -10;
  scene.add(sky);

  // A few faint stars: the city washes most of them out.
  const rnd = seeded(3);
  const starPos: number[] = [];
  for (let i = 0; i < 350; i++) {
    const th = rnd() * Math.PI * 2;
    const ph = rnd() * Math.PI * 0.32;
    const r = 2800;
    starPos.push(cx + r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), cz + r * Math.sin(ph) * Math.sin(th));
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0x6e6a8c, size: 1.5, fog: false, sizeAttenuation: false })));

  // Dark asphalt ground everywhere beyond the road and pavements.
  const ground = asphaltTexture();
  ground.repeat.set(6000 / 16, 6000 / 16);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(6000, 6000),
    new THREE.MeshBasicMaterial({ map: ground, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(cx, -0.15, cz);
  scene.add(floor);

  buildCity(scene, track);
}
