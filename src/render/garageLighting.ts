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
    c.fillStyle = '#222b3688';
    c.fillRect(-1.7, -.042, 3.4, .016);
    const wear = seeded(724);
    for (let j=0; j<48; j++) c.fillRect(wear()*3.4-1.7, wear()*.4-.2, .022+wear()*.02, .009);
    c.restore();
  }
}

// All three layers use metres, with +Z down the canvas after rotating the plane.
// Replay the same seed so slab pours, expansion joints and wear register across channels.
function floorLayer(low: boolean, layer: Layer) {
  const size = low ? 512 : 1024;
  const paint = layer==='paint', rough = layer==='roughness';
  const rand = seeded(707);
  const tex = canvasMap(size, size, c => {
    // Completely smooth base across paint, roughness and height (zero per-pixel salt/sandpaper noise).
    // Only real architectural slab seams, drains and broad trowel clouds introduce relief.
    c.fillStyle = paint ? 'rgb(44,49,56)' : rough ? 'rgb(138,138,138)' : 'rgb(128,128,128)';
    c.fillRect(0, 0, size, size);
    c.translate(size/2, size/2);
    c.scale(size/floorWidth, size/floorDepth);

    // Per-slab subtle concrete pour tonal variation between expansion joints.
    const xs = [-10, -7.2, -2.4, 2.4, 7.2, 10];
    const zs = [-10, -7.95, -3.95, 3.95, 7.95, 10];
    for (let xi=0; xi<xs.length-1; xi++) {
      for (let zi=0; zi<zs.length-1; zi++) {
        const tone = (rand()-.5);
        if (paint) {
          c.fillStyle = tone > 0 ? `rgba(110,126,144,${(tone*.14).toFixed(3)})` : `rgba(8,12,18,${(-tone*.18).toFixed(3)})`;
          c.fillRect(xs[xi], zs[zi], xs[xi+1]-xs[xi], zs[zi+1]-zs[zi]);
        } else if (rough) {
          c.fillStyle = tone > 0 ? `rgba(210,210,210,${(tone*.12).toFixed(3)})` : `rgba(70,70,70,${(-tone*.12).toFixed(3)})`;
          c.fillRect(xs[xi], zs[zi], xs[xi+1]-xs[xi], zs[zi+1]-zs[zi]);
        }
      }
    }

    // Sealed dark-slate inspection pad (smooth semi-gloss epoxy centre).
    c.fillStyle = paint ? '#141e2aa6' : rough ? '#585858e6' : '#7b7b7b30';
    c.fillRect(-padX, -padZ, 2*padX, 2*padZ);

    // Broad soft power-trowel concrete & epoxy sheen clouds (no blocky scratches).
    for (let i=0; i<120; i++) {
      c.save();
      c.translate(rand()*floorWidth-9.6, rand()*floorDepth-9.8);
      c.rotate(rand()*Math.PI);
      c.scale(.7+rand()*2.1, .35+rand()*1.1);
      const g = c.createRadialGradient(0,0,0,0,0,1);
      if (paint) {
        g.addColorStop(0, i%2 ? 'rgba(130,146,164,.055)' : 'rgba(8,12,18,.085)');
      } else if (rough) {
        g.addColorStop(0, i%2 ? 'rgba(220,220,220,.09)' : 'rgba(60,60,60,.09)');
      } else {
        g.addColorStop(0, i%2 ? 'rgba(136,136,136,.08)' : 'rgba(120,120,120,.08)');
      }
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.fillRect(-1,-1,2,2);
      c.restore();
    }

    // Subtle shop patina around workbench, lift bay & fluid rack (soft feathered gradients).
    for (const [wx,wz,wr,alpha] of [
      [-5.6,-4.5,2.4,.14], [-1.3,-8.2,1.6,.18], [-6.5,-4.4,1.9,.15], [5.8,-4.5,2.2,.12],
    ] as const) {
      const g = c.createRadialGradient(wx,wz,0,wx,wz,wr);
      g.addColorStop(0, paint ? `rgba(8,11,16,${alpha})` : rough ? 'rgba(198,198,198,.24)' : 'rgba(116,116,116,.15)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.beginPath(); c.arc(wx,wz,wr,0,Math.PI*2); c.fill();
    }

    // Joint sealant and crisp bevelled slab edges (real architectural floor relief).
    for (const s of [-1,1]) {
      for (const p of [2.4, 7.2]) {
        c.fillStyle = paint ? '#68758470' : rough ? '#b4b4b4' : '#949494';
        c.fillRect(s*p+.018,-10,.02,20);
        c.fillStyle = paint ? '#111720' : rough ? '#e2e2e2' : '#3a3a3a';
        c.fillRect(s*p-.018,-10,.036,20);
      }
      for (const p of [3.95, 7.95]) {
        c.fillStyle = paint ? '#68758470' : rough ? '#b4b4b4' : '#949494';
        c.fillRect(-10,s*p+.018,20,.02);
        c.fillStyle = paint ? '#111720' : rough ? '#e2e2e2' : '#3a3a3a';
        c.fillRect(-10,s*p-.018,20,.036);
      }
      // Trench drain & service grate dark recesses.
      c.fillStyle = paint ? '#0a0d1466' : rough ? '#dcdcdc' : '#424242';
      c.fillRect(s*5.6-.16,-8,.32,16);
      c.fillRect(s*3.89-.54,3.3,1.08,.74);

      // Smooth feathered rubber drive-in wheel tracks (replaces 76 stacked rectangles).
      const trackG = c.createLinearGradient(s*.89-.26, 0, s*.89+.26, 0);
      const midCol = paint ? 'rgba(9,12,17,.26)' : rough ? 'rgba(186,186,186,.32)' : 'rgba(122,122,122,.16)';
      trackG.addColorStop(0, 'rgba(0,0,0,0)');
      trackG.addColorStop(.28, midCol);
      trackG.addColorStop(.72, midCol);
      trackG.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = trackG;
      c.fillRect(s*.89-.26, 3.35, .52, 6.45);

      // Subtle anti-slip alignment guide strip flanking the wheel pads.
      c.fillStyle = paint ? 'rgba(116,130,148,.16)' : rough ? 'rgba(170,170,170,.35)' : 'rgba(138,138,138,.25)';
      c.fillRect(s*1.34-.055, -2.95, .11, 5.9);
    }
    if (paint) markings(c);
  });
  if (!paint) tex.colorSpace = T.NoColorSpace;
  tex.anisotropy = 8;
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
  mat.uniforms.uStrength = { value: 1 };
  mat.vertexShader = mat.vertexShader
    .replace('void main()', 'varying vec2 bayGround; varying vec3 toEye; void main()')
    .replace('vUv =', 'bayGround = position.xy; toEye = cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz; vUv =');
  mat.fragmentShader = `
    uniform sampler2D tDiffuse;
    uniform sampler2D surface;
    uniform float uStrength;
    varying vec4 vUv;
    varying vec2 bayGround;
    varying vec3 toEye;
    #include <logdepthbuf_pars_fragment>
    void main() {
      #include <logdepthbuf_fragment>
      float edge = 1.0 - smoothstep(3.8, 9.0, length(bayGround));
      vec2 floorUV = 0.5 + bayGround / vec2(${floorWidth}, ${floorDepth});
      float rough = texture2D(surface, floorUV).g;
      float gloss = 1.0 - smoothstep(0.36, 0.88, rough);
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
      gl_FragColor = vec4(min(col, vec3(1.3)), edge * gloss * uStrength * (0.06 + 0.42 * fresnel));
    }`;
  let dirty = true;
  const baseRender = mirror.onBeforeRender.bind(mirror);
  mirror.onBeforeRender = (renderer, scene, cam, geo, material, group) => {
    if (!dirty) return;
    dirty = false;
    baseRender(renderer, scene, cam, geo, material, group);
  };
  return Object.assign(mirror, {
    markDirty() { dirty = true; },
    setStrength(s: number) { mat.uniforms.uStrength.value = s; },
  });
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
