import * as T from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { seeded } from './city';
import { canvasMap } from './meetKit';

type Pen = CanvasRenderingContext2D;
type Layer = 'paint' | 'roughness' | 'height';
export const floorWidth = 19.2, floorDepth = 19.6;
export const padX = 2.05, padZ = 3.22;

function markings(c: Pen) {
  c.strokeStyle = '#ffb05ab0';
  c.lineWidth = .046;
  c.strokeRect(-padX-.09, -padZ-.09, 2*padX+.18, 2*padZ+.18);
  for (const s of [-1, 1]) {
    for (const end of [-1, 1]) {
      c.save();
      c.scale(s, end);
      c.lineWidth = .075;
      for (let j=0; j<4; j++) {
        const x = padX - .66 + j*.21;
        c.strokeStyle = j===3 ? '#ff7138' : '#ffc05a';
        c.beginPath();
        c.moveTo(x-.08, padZ+.4);
        c.lineTo(x, padZ+.21);
        c.lineTo(x+.08, padZ+.4);
        c.stroke();
      }
      c.fillStyle = '#fff1d5aa';
      c.fillRect(1.34, 1.435, .39, .03);
      c.fillRect(1.52, 1.31, .03, .28);
      c.restore();
    }
    c.fillStyle = '#fff1d58c';
    for (let i=-15; i<=15; i++) {
      const w = i%5 ? .055 : .15;
      c.fillRect(1.78*s-(s>0 ? w : 0), i*.2-.012, w, .024);
    }
    c.save();
    c.translate(s*2.62, 0);
    c.rotate(-s*Math.PI/2);
    c.fillStyle = '#fff1d5ce';
    c.save();
    c.scale(.01, .01);
    c.font = '900 55px sans-serif';
    c.fillText('BAY 07', -168, 19, 200);
    c.fillStyle = '#ffb05ad9';
    c.font = 'bold 34px sans-serif';
    c.fillText('検査床', 55, 13, 115);
    c.restore();
    c.fillStyle = '#212831aa';
    c.fillRect(-1.7, -.042, 3.4, .025);
    const wear = seeded(724);
    for (let j=0; j<190; j++) c.fillRect(wear()*3.4-1.7, wear()*.46-.24, .045, .02);
    c.restore();
  }
}

// All three layers use metres, with +Z down the canvas after rotating the plane.
// Replay the same seed so pores, trowel marks and rubber register across channels.
function floorLayer(low: boolean, layer: Layer) {
  const size = low ? 512 : 1024;
  const paint = layer==='paint', rough = layer==='roughness';
  const rand = seeded(707);
  const tex = canvasMap(size, size, c => {
    const img = c.createImageData(size, size);
    for (let i=0; i<img.data.length; i+=4) {
      const grain = rand()-.5;
      const n = paint ? 40+grain*13+(grain>.48 ? 21 : 0) : rough ? 157+grain*16 : 128+grain*10;
      img.data[i] = n;
      img.data[i+1] = n+(paint ? 5 : 0);
      img.data[i+2] = n+(paint ? 12 : 0);
      img.data[i+3] = 255;
    }
    c.putImageData(img, 0, 0);
    c.translate(size/2, size/2);
    c.scale(size/floorWidth, size/floorDepth);
    c.fillStyle = paint ? '#101b2780' : rough ? '#606060ed' : '#77777744';
    c.fillRect(-padX, -padZ, 2*padX, 2*padZ);
    for (let i=0; i<230; i++) {
      c.save();
      c.translate(rand()*floorWidth-9.6, rand()*floorDepth-9.8);
      c.rotate(rand()*Math.PI);
      c.scale(.4+rand()*1.5, .15+rand()*.7);
      const g = c.createRadialGradient(0,0,0,0,0,1);
      g.addColorStop(0, i%2 ? '#ffffff0a' : '#00000014');
      g.addColorStop(1, '#00000000');
      c.fillStyle = g;
      c.fillRect(-1,-1,2,2);
      c.restore();
    }
    for (let i=0; i<1100; i++) {
      const x=rand()*19-9.5, z=rand()*19.6-9.8;
      if (Math.abs(x)<padX+.6 && Math.abs(z)<padZ+.6) continue;
      c.save();
      c.translate(x,z);
      c.rotate(rand()*Math.PI);
      c.fillStyle = paint ? (i%5 ? '#09090855' : '#d8cdab29') : rough ? '#ebebeb88' : '#55555525';
      if (i%18) c.fillRect(0,0,rand()*.55,.015);
      else {
        c.beginPath();
        c.ellipse(0,0,.12+rand()*.33,rand()*.18,0,0,Math.PI*2);
        c.fill();
      }
      c.restore();
    }
    // Joint sealant and narrow raised lips stop at the lift surround.
    for (const s of [-1,1]) {
      for (const p of [2.4, 7.2]) {
        c.fillStyle = paint ? '#68727d88' : rough ? '#bdbdbd' : '#969696';
        c.fillRect(s*p+.02,-10,.022,20);
        c.fillStyle = paint ? '#0f141b' : rough ? '#ededed' : '#303030';
        c.fillRect(s*p-.02,-10,.04,20);
      }
      for (const p of [3.95, 7.95]) {
        c.fillStyle = paint ? '#68727d88' : rough ? '#bdbdbd' : '#969696';
        c.fillRect(-10,s*p+.02,20,.022);
        c.fillStyle = paint ? '#0f141b' : rough ? '#ededed' : '#303030';
        c.fillRect(-10,s*p-.02,20,.04);
      }
      c.fillStyle = paint ? '#0a0d1470' : rough ? '#eaeaea' : '#393939';
      c.fillRect(s*5.6-.16,-8,.32,16);
      c.fillRect(s*3.89-.54,3.3,1.08,.74);
      c.fillStyle = paint ? '#07090c61' : rough ? '#dddddd' : '#737373';
      c.fillRect(s*.89-.15,3.4,.3,6.4);
      for (let j=0; j<76; j++) {
        c.fillStyle = paint ? '#07090c49' : rough ? '#ededed' : '#6a6a6a';
        c.fillRect(s*.89-.14+rand()*.03,3.4+j*.084,.26,.04);
      }
      for (let j=-28; j<=28; j++) {
        c.save();
        c.translate(s*1.34,j*.105);
        c.rotate(j%2 ? .65 : -.65);
        c.fillStyle = paint ? '#71809244' : rough ? '#acacac' : '#bcbcbc';
        c.fillRect(-.052,-.016,.104,.032);
        c.restore();
      }
    }
    if (paint) markings(c);
  });
  if (!paint) tex.colorSpace = T.NoColorSpace;
  return tex;
}

export function epoxyFloorTexture(low=false) {
  return floorLayer(low,'paint');
}

export function epoxyFloorMaps(low: boolean) {
  return {
    map: epoxyFloorTexture(low),
    roughnessMap: floorLayer(low,'roughness'),
    bumpMap: low ? null : floorLayer(false,'height'),
  };
}

export function epoxyReflector(camera: T.Camera, surface: T.Texture) {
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
  mat.uniforms.surface = { value: surface };
  mat.vertexShader = mat.vertexShader
    .replace('void main()', 'varying vec2 bayGround; varying vec3 toEye; void main()')
    .replace('vUv =', 'bayGround = position.xy; toEye = cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz; vUv =');
  mat.fragmentShader = `
    uniform sampler2D tDiffuse;
    uniform sampler2D surface;
    varying vec4 vUv;
    varying vec2 bayGround;
    varying vec3 toEye;
    #include <logdepthbuf_pars_fragment>
    void main() {
      #include <logdepthbuf_fragment>
      float edge = 1.0 - smoothstep(3.8, 9.0, length(bayGround));
      vec2 floorUV = 0.5 + bayGround / vec2(${floorWidth}, ${floorDepth});
      float rough = texture2D(surface, floorUV).g;
      float gloss = 1.0 - smoothstep(0.38, 0.92, rough);
      float distanceToEye = max(length(toEye), 0.001);
      float cosine = clamp(abs(toEye.y) / distanceToEye, 0.0, 1.0);
      float fresnel = 0.045 + 0.955 * pow(1.0 - cosine, 5.0);
      float radius = (0.55 + 1.45 * rough) * (0.57 + cosine + 0.035 * distanceToEye);
      vec2 dx = vec2(radius / 640.0, 0.0);
      vec2 dy = vec2(0.0, radius / 360.0);
      vec2 uv = vUv.xy / vUv.w;
      vec3 col = texture2D(tDiffuse, uv).rgb * 0.4
        + 0.15 * (texture2D(tDiffuse, uv+dx).rgb + texture2D(tDiffuse, uv-dx).rgb
                + texture2D(tDiffuse, uv+dy).rgb + texture2D(tDiffuse, uv-dy).rgb);
      gl_FragColor = vec4(min(col, vec3(1.5)), edge * gloss * (0.07 + 0.47 * fresnel));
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
    const grad = c.createLinearGradient(0,0,0,512);
    grad.addColorStop(0, day ? '#515d6b' : '#0b121c');
    grad.addColorStop(.31, day ? '#91afca' : '#233447');
    grad.addColorStop(.49, day ? '#465363' : '#101928');
    grad.addColorStop(.54, day ? '#191d24' : '#090b10');
    grad.addColorStop(1, day ? '#30353a' : '#181b20');
    c.fillStyle = grad;
    c.fillRect(0,0,1024,512);
    for (let x=0; x<=1024; x+=256) {
      c.fillStyle = '#03091469';
      c.fillRect(x-8,20,16,132);
      c.fillRect(x+11,20,3,132);
      if (x===1024) break;
      c.save();
      c.shadowBlur = 24;
      c.shadowColor = '#e3f2ff';
      c.fillStyle = '#deebff';
      c.fillRect(x+29,66,198,62);
      c.restore();
      c.fillStyle = '#1c2531';
      c.fillRect(x+25,62,206,70);
      const diffuser = c.createLinearGradient(0,66,0,128);
      diffuser.addColorStop(0,'#a3bed8');
      diffuser.addColorStop(.21,'#ffffff');
      diffuser.addColorStop(.8,day ? '#fffef9' : '#edf6ff');
      diffuser.addColorStop(1,'#a3bed8');
      c.fillStyle = diffuser;
      c.fillRect(x+29,66,198,62);
      c.fillStyle = '#232d39';
      c.fillRect(x+29,105,198,4);
      for (let j=1; j<4; j++) c.fillRect(x+28+j*50,66,3,62);
    }
    for (const x of [128,640]) {
      c.fillStyle = '#111b26';
      c.fillRect(x-113,157,226,40);
      for (let j=-4; j<4; j++) {
        c.fillStyle = day ? '#def1ff' : '#536d90';
        c.fillRect(x+28*j+2,160,24,33);
        c.fillStyle = day ? '#ffffff' : '#8297af';
        c.fillRect(x+28*j+2,160,24,4);
      }
    }
    for (const x of [216,728]) {
      const bench = x===216;
      const bounce = c.createLinearGradient(x-158,0,x+158,0);
      bounce.addColorStop(0,'#00000000');
      bounce.addColorStop(.5,bench ? '#ff713895' : '#bfe4ff88');
      bounce.addColorStop(1,'#00000000');
      c.fillStyle = bounce;
      c.fillRect(x-158,207,316,44);
      c.fillStyle = bench ? '#ffb05a' : '#e2eeff';
      c.fillRect(x-69,215,138,8);
    }
  });
  tex.mapping = T.EquirectangularReflectionMapping;
  return tex;
}
