import * as T from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { seeded } from './city';
import { canvasMap } from './meetKit';

export function epoxyFloorTexture() {
  const rand = seeded(707);
  return canvasMap(512, 512, c => {
    const img = c.createImageData(512, 512);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = 22 + Math.floor(rand() * 14);
      img.data[i] = n;
      img.data[i + 1] = n + 4;
      img.data[i + 2] = n + 11;
      img.data[i + 3] = 255;
    }
    c.putImageData(img, 0, 0);
    c.save();
    c.scale(0.5, 0.5);

    // Subtle troweled epoxy patches.
    for (let i = 0; i < 95; i++) {
      const x = rand() * 1024, y = rand() * 1024, r = 24 + rand() * 72;
      const g = c.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, i % 2 ? 'rgba(52, 72, 92, 0.08)' : 'rgba(8, 12, 20, 0.14)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      c.fillStyle = g;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // Concrete slab expansion joints (4m pitch across 19.2m floor).
    c.strokeStyle = 'rgba(8, 12, 18, 0.55)';
    c.lineWidth = 2;
    c.beginPath();
    for (let p = 128; p < 1024; p += 128) {
      c.moveTo(p, 0); c.lineTo(p, 1024);
      c.moveTo(0, p); c.lineTo(1024, p);
    }
    c.stroke();

    // Repairs, scuffs and joint grime stay outside the inspection pad.
    for(let i=0;i<1160;i++){
      const x=rand()*1024,y=rand()*1024;
      if(Math.abs(x-512)<134 && Math.abs(y-512)<204)continue;
      c.save();c.translate(x,y);c.rotate(rand()*6.28);
      c.fillStyle=i%4?'#00030a44':'#c6bd9636';
      if(i%16===0){
        c.beginPath();c.ellipse(0,0,rand()*22,rand()*11,0,0,7);c.fill();
      }else c.fillRect(0,0,rand()*36,.6+rand());
      c.restore();
    }
    for(const x of [0,1024]){
      const edge=c.createLinearGradient(x,0,x?870:154,0);
      edge.addColorStop(0,'#02030ac0');edge.addColorStop(1,'#00000000');
      c.fillStyle=edge;c.fillRect(0,0,1024,1024);
    }
    for(const x of [292,389])for(let j=0;j<37;j++){
      c.fillStyle='rgba(77,111,133,'+(j*.009)+')';
      c.fillRect(x-j*2,710+j*8,15+rand()*9,6);
    }
    // Recessed center detail work pad around (0, 0).
    const px = 410, py = 342, pw = 204, ph = 340;
    c.fillStyle = 'rgba(13, 20, 30, 0.62)';
    c.fillRect(px, py, pw, ph);
    c.strokeStyle = 'rgba(0, 229, 255, 0.34)';
    c.lineWidth = 3;
    c.strokeRect(px, py, pw, ph);

    // Amber alignment corner ticks.
    c.strokeStyle = 'rgba(255, 176, 90, 0.52)';
    c.lineWidth = 4;
    const arm = 24;
    c.beginPath();
    c.moveTo(px + arm, py - 10); c.lineTo(px - 10, py - 10); c.lineTo(px - 10, py + arm);
    c.moveTo(px + pw - arm, py - 10); c.lineTo(px + pw + 10, py - 10); c.lineTo(px + pw + 10, py + arm);
    c.moveTo(px - 10, py + ph - arm); c.lineTo(px - 10, py + ph + 10); c.lineTo(px + arm, py + ph + 10);
    c.moveTo(px + pw - arm, py + ph + 10); c.lineTo(px + pw + 10, py + ph + 10); c.lineTo(px + pw + 10, py + ph - arm);
    c.stroke();

    // Subtle approach tyre tracks toward the center pad.
    c.fillStyle = 'rgba(7, 10, 14, 0.32)';
    for (const laneX of [462, 562]) {
      c.fillRect(laneX - 11, 690, 22, 260);
    }
    c.restore();
  });
}

export function epoxyReflector(camera: T.Camera) {
  const mirror = new Reflector(new T.PlaneGeometry(18, 18), {
    textureWidth: 640,
    textureHeight: 360,
    multisample: 0,
  });
  mirror.getReflectionCamera(camera).layers.set(0);
  mirror.rotation.x = -Math.PI / 2;
  mirror.position.set(0, 0.004, 0);
  mirror.renderOrder = -3;
  const mat = mirror.material as T.ShaderMaterial;
  mat.transparent = true;
  mat.depthWrite = false;
  mat.vertexShader = mat.vertexShader
    .replace('void main()', 'varying vec2 bayGround; void main()')
    .replace('vUv =', 'bayGround = position.xy; vUv =');
  mat.fragmentShader = `
    uniform sampler2D tDiffuse;
    varying vec4 vUv;
    varying vec2 bayGround;
    #include <logdepthbuf_pars_fragment>
    float hash(vec2 p) {
      vec3 q = fract(vec3(p.xyx) * 0.1031);
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }
    void main() {
      #include <logdepthbuf_fragment>
      float d = length(bayGround) / 9.0;
      float edgeFade = 1.0 - smoothstep(0.42, 1.0, d);
      float grit = (hash(floor(bayGround * 72.0)) - 0.5) * 0.0035;
      vec2 uv = vUv.xy / vUv.w + vec2(grit, grit * 1.4);
      vec2 blur = vec2(0.0014, 0.0055);
      vec3 col = texture2D(tDiffuse, uv).rgb * 0.5
        + 0.25 * (texture2D(tDiffuse, uv + blur).rgb + texture2D(tDiffuse, uv - blur).rgb);
      gl_FragColor = vec4(min(col, vec3(1.45)), (0.12 + 0.09 * (1.0 - d)) * edgeFade);
    }`;
  let dirty = true;
  const baseRender = mirror.onBeforeRender.bind(mirror);
  mirror.onBeforeRender = (renderer, scene, cam, geo, material, group) => {
    if (!dirty) return;
    dirty = false;
    baseRender(renderer, scene, cam, geo, material, group);
  };
  return Object.assign(mirror, { markDirty() { dirty = true; } });
}

export function studioEnvironment(day: boolean) {
  const tex = canvasMap(1024, 512, c => {
    const grad = c.createLinearGradient(0, 0, 0, 512);
    if (day) {
      grad.addColorStop(0, '#42586e');
      grad.addColorStop(0.28, '#9ec2dc');
      grad.addColorStop(0.49, '#394657');
      grad.addColorStop(0.55, '#1d2430');
      grad.addColorStop(1, '#2f3845');
    } else {
      grad.addColorStop(0, '#0a1220');
      grad.addColorStop(0.32, '#17293c');
      grad.addColorStop(0.49, '#0f1c2b');
      grad.addColorStop(0.56, '#09101a');
      grad.addColorStop(1, '#1a2330');
    }
    c.fillStyle = grad;
    c.fillRect(0, 0, 1024, 512);

    // Overhead crisp softbox & twin studio LED lightbars for clean car clearcoat reflections.
    for (let i = 0; i < 4; i++) {
      const bx = i * 256 + 22;
      c.fillStyle = day ? '#f7fbff' : '#e6f6ff';
      c.fillRect(bx, 74, 210, 26);
      c.fillRect(bx, 114, 210, 12);
      c.fillStyle = day ? 'rgba(215, 238, 255, 0.6)' : 'rgba(92, 228, 255, 0.85)';
      c.fillRect(bx, 134, 210, 4);
    }

    for(const x of [0,512,1024]){
      c.fillStyle=day?'#d9f0ff':'#718da0';
      for(let j=-3;j<3;j++)c.fillRect(x+31*j,168,27,13);
    }
    c.fillStyle=day?'#f5f4de':'#df9861';
    c.fillRect(756,212,76,40);
    // Workbench warm amber & cyan shop bounce bands along the horizon.
    c.fillStyle = day ? 'rgba(220, 236, 250, 0.45)' : 'rgba(255, 176, 90, 0.42)';
    c.fillRect(80, 210, 220, 32);
    c.fillStyle = day ? 'rgba(200, 230, 245, 0.35)' : 'rgba(0, 229, 255, 0.35)';
    c.fillRect(680, 214, 240, 28);
  });
  tex.mapping = T.EquirectangularReflectionMapping;
  return tex;
}
