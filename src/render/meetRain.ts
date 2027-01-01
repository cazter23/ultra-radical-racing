import * as T from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { cart } from './meetSupper';
import { seeded } from './city';
import type { LookPresetId } from './lookPresets';
import { canvasMap, type Kit } from './meetKit';
import { URR_SURFACE_GLSL_COMMON } from './surfaceShader';

function asphalt(low:boolean) {
  const rand=seeded(7014);
  const res=low ? 1024 : 2048;
  const s=res/1024;
  return canvasMap(res,res,c=>{
    // Smooth, solid charcoal-slate tarmac base (avoid high-contrast single-pixel noise that reads as sand in sun).
    const image=c.createImageData(res,res);
    for(let i=0;i<image.data.length;i+=4) {
      const n=(rand()-.5)*4.5;
      const a=Math.max(36,Math.min(58,46+n));
      image.data[i]=a; image.data[i+1]=a+2; image.data[i+2]=a+5; image.data[i+3]=255;
    }
    c.putImageData(image,0,0);
    c.translate(512*s,736*s); c.scale(20*s,20*s);

    // Broad organic resurfacing & weathering clouds (replaces hard rectangular boxes).
    for(let i=0;i<56;i++){
      const x=rand()*44-22, z=rand()*34-26, r=1.8+rand()*5.2;
      const g=c.createRadialGradient(x,z,0,x,z,r);
      const dark=i%3!==0;
      g.addColorStop(0,dark ? 'rgba(14,18,26,.22)' : 'rgba(92,98,108,.11)');
      g.addColorStop(.6,dark ? 'rgba(14,18,26,.08)' : 'rgba(92,98,108,.04)');
      g.addColorStop(1,'rgba(0,0,0,0)');
      c.fillStyle=g;
      c.beginPath(); c.arc(x,z,r,0,Math.PI*2); c.fill();
    }

    // Subtle worn driving-lane darkening & workshop apron oil patina.
    const lane=c.createLinearGradient(0,-7.5,0,4.5);
    lane.addColorStop(0,'rgba(12,15,22,0)');
    lane.addColorStop(.35,'rgba(12,15,22,.16)');
    lane.addColorStop(.7,'rgba(12,15,22,.14)');
    lane.addColorStop(1,'rgba(12,15,22,0)');
    c.fillStyle=lane;
    c.fillRect(-24,-7.5,48,12);

    // Soft oil-drip spots parked inside bays and outside the three workshop stalls.
    for(let j=0;j<13;j++){
      const bx=-19+j*3.07;
      for(let k=0;k<2;k++){
        const ox=bx+(rand()-.5)*.7, oz=-11.6+rand()*2.4, r=.35+rand()*.65;
        const g=c.createRadialGradient(ox,oz,0,ox,oz,r);
        g.addColorStop(0,'rgba(8,10,16,.28)');
        g.addColorStop(1,'rgba(8,10,16,0)');
        c.fillStyle=g; c.beginPath(); c.arc(ox,oz,r,0,Math.PI*2); c.fill();
      }
    }
    for(const wx of [-9,-2.6,3.8]){
      const g=c.createRadialGradient(wx,-13.8,.2,wx,-13.8,2.6);
      g.addColorStop(0,'rgba(10,12,18,.34)');
      g.addColorStop(1,'rgba(10,12,18,0)');
      c.fillStyle=g; c.beginPath(); c.arc(wx,-13.8,2.6,0,Math.PI*2); c.fill();
    }

    // Subtle concrete-apron expansion seam & asphalt paving joints.
    c.strokeStyle='rgba(12,15,22,.36)'; c.lineWidth=.045;
    for(const z of [-13.4,-6.8,3.6]){
      c.beginPath(); c.moveTo(-24,z); c.lineTo(24,z); c.stroke();
    }

    // Organic tar-sealed hairline cracks (smooth meandering curves, soft tar halo).
    for(let i=0;i<28;i++){
      let x=rand()*36-18, z=rand()*20-16;
      const len=1.2+rand()*3.2, steps=6;
      const dir=rand()*Math.PI*2;
      c.beginPath(); c.moveTo(x,z);
      for(let j=1;j<=steps;j++){
        const a=dir+(rand()-.5)*.75;
        const step=len/steps;
        const cx=x+Math.cos(a)*step*.5, cz=z+Math.sin(a)*step*.5;
        x+=Math.cos(a)*step; z+=Math.sin(a)*step;
        c.quadraticCurveTo(cx,cz,x,z);
      }
      c.strokeStyle='rgba(10,13,18,.26)'; c.lineWidth=.065; c.stroke();
      c.strokeStyle='rgba(18,22,29,.42)'; c.lineWidth=.018; c.stroke();
    }

    // Subtle dual-wheel rubber scrub arcs in the turn-in apron (low opacity, varied radii).
    for(let i=0;i<7;i++){
      const x=rand()*22-11, z=rand()*10-8;
      const r=3.8+rand()*3.6;
      const a0=rand()*1.4, a1=a0+.45+rand()*.65;
      c.strokeStyle='rgba(10,13,18,.18)'; c.lineWidth=.24;
      for(const dr of [0,1.58]) {
        c.beginPath(); c.arc(x,z,r+dr,a0,a1); c.stroke();
      }
    }

    // Parking bay markings (crisp painted thermoplastic with slight age-softened opacity).
    c.fillStyle='rgba(182,186,190,.88)';
    for(let j=0;j<13;j++){
      const x=-19+j*3.07;
      c.fillRect(x-1.54,-13.28,.105,5.54);
      c.font='bold .58px sans-serif'; c.textAlign='center';
      c.fillText('B '+(12+j),x,-8.11);
    }
    c.fillRect(-21,-13.33,42,.11);
    c.fillStyle='rgba(218,154,68,.9)';
    c.fillRect(-21,3.15,42,.085);
    c.fillRect(-21,3.39,42,.043);
    for(let i=0;i<8;i++) c.fillRect(-8.15+i*.36,-3.05,.21,6.1);
    c.save(); c.rotate(.57);
    for(const s of [-1,1]){
      c.fillRect(s*1.89,-2.52,.096,5.19);
      c.fillRect(s*1.89,2.6,-s*.52,.083);
    }
    c.restore();
    c.font='900 .9px sans-serif'; c.fillStyle='rgba(218,215,198,.88)'; c.fillText('徐 行',-4,1.45);

    // Subtle traffic wear scuffs across the painted markings so they sit naturally in the asphalt.
    for(let i=0;i<140;i++){
      const x=rand()*34-17, z=rand()*18-13.5;
      c.fillStyle='rgba(36,40,48,.16)';
      c.fillRect(x,z,.12+rand()*.32,.035+rand()*.06);
    }
    if(low) for(const [x,col] of [[-5,'#72dbff'],[-2,'#ff9e4f'],[4,'#fe644a']] as const){
      c.fillStyle=col; c.globalAlpha=.14;
      for(let i=0;i<540;i++) c.fillRect(x+rand()*1.5-1,rand()*12-9,rand()*.46,.037);
    }
  });
}

const MEET_ENV_PALETTES: Record<LookPresetId, {
  sky: readonly [number, string][];
  building: string;
  winA: string;
  winB: string;
  winAlpha: number;
  stripA: string;
  stripB: string;
  stripAlpha: number;
  sun?: { x: number; y: number; r: number; inner: string; outer: string };
}> = {
  daylight: {
    sky: [[0, '#2b74ab'], [.28, '#6eb4d6'], [.47, '#e8e3d2'], [.51, '#8c94a3'], [.68, '#5b6373'], [1, '#444b59']],
    building: '#526074', winA: '#d4e9f7', winB: '#eef6fc', winAlpha: .45,
    stripA: '#fffdf5', stripB: '#e3f4ff', stripAlpha: .72,
    sun: { x: 240, y: 150, r: 150, inner: 'rgba(255,250,234,.95)', outer: 'rgba(255,236,195,0)' },
  },
  goldenHour: {
    sky: [[0, '#224f84'], [.28, '#6e90b8'], [.46, '#f6b87c'], [.51, '#685060'], [.68, '#3b3246'], [1, '#2a2638']],
    building: '#342c44', winA: '#ffd694', winB: '#ffac6b', winAlpha: .68,
    stripA: '#ffd89a', stripB: '#fff0d2', stripAlpha: .82,
    sun: { x: 740, y: 205, r: 190, inner: 'rgba(255,224,158,.95)', outer: 'rgba(255,160,92,0)' },
  },
  dusk: {
    sky: [[0, '#1d3264'], [.28, '#5c5994'], [.46, '#ec7c92'], [.52, '#41385e'], [.70, '#2c2946'], [1, '#26263d']],
    building: '#262948', winA: '#ffc68c', winB: '#8ee8ff', winAlpha: .76,
    stripA: '#ffa4b0', stripB: '#d6eaff', stripAlpha: .72,
    sun: { x: 640, y: 225, r: 210, inner: 'rgba(255,156,144,.72)', outer: 'rgba(220,96,136,0)' },
  },
  night: {
    sky: [[0, '#07111e'], [.30, '#122638'], [.48, '#173446'], [.53, '#0b1420'], [.72, '#09101a'], [1, '#121b28']],
    building: '#0c1522', winA: '#ffca7a', winB: '#6ce4ff', winAlpha: 1,
    stripA: '#ff9f48', stripB: '#8be8ff', stripAlpha: .92,
  },
};

// Studio strips and lit bays in the clearcoat. Cached per time-of-day preset so idle movement stays inexpensive.
export function meetEnvironment(look: LookPresetId = 'night') {
  const pal = MEET_ENV_PALETTES[look] ?? MEET_ENV_PALETTES.night;
  const tex=canvasMap(1024,512,c=>{
    const sky=c.createLinearGradient(0,0,0,512);
    for(const [p,color] of pal.sky) sky.addColorStop(p,color);
    c.fillStyle=sky;c.fillRect(0,0,1024,512);
    if (pal.sun) {
      const g = c.createRadialGradient(pal.sun.x, pal.sun.y, 8, pal.sun.x, pal.sun.y, pal.sun.r);
      g.addColorStop(0, pal.sun.inner);
      g.addColorStop(1, pal.sun.outer);
      c.fillStyle = g;
      c.fillRect(0, 0, 1024, 512);
    }
    const rand=seeded(701);
    for(let i=0;i<75;i++) {
      const h=rand()*78;
      c.fillStyle=pal.building;c.fillRect(i*14,264-h,14,h);
      c.globalAlpha=pal.winAlpha;
      c.fillStyle=i%3?pal.winA:pal.winB;
      c.fillRect(i*14,253-h*.44,8,5);
      c.globalAlpha=1;
    }
    c.globalAlpha=pal.stripAlpha;
    for(let i=0;i<4;i++){
      c.fillStyle=i===1?pal.stripA:pal.stripB;
      c.fillRect(i*256+18,121+i*18,181,19);
      c.fillRect(i*256+18,146+i*18,181,4);
      c.fillRect(i*256+87,184,9,79);
    }
    c.globalAlpha=1;
  });
  tex.mapping=T.EquirectangularReflectionMapping;
  return tex;
}

function puddles(camera:T.Camera) {
  const mirror=new Reflector(new T.PlaneGeometry(40,31),{textureWidth:640,textureHeight:360,multisample:0});
  mirror.getReflectionCamera(camera).layers.set(0);
  mirror.rotation.x=-Math.PI/2; mirror.position.set(0,.005,-5);
  mirror.renderOrder=-3;
  const mat=mirror.material as T.ShaderMaterial;
  mat.transparent=true; mat.depthWrite=false;
  mat.uniforms.uWetness={value:1};
  mat.vertexShader=mat.vertexShader.replace('void main()', 'varying vec2 ground; void main()')
    .replace('vUv =','ground = position.xy; vUv =');
  mat.fragmentShader=`
    uniform sampler2D tDiffuse;
    uniform float uWetness;
    varying vec4 vUv;
    varying vec2 ground;
    #include <logdepthbuf_pars_fragment>
    float hash(vec2 p) {
      vec3 q=fract(vec3(p.xyx)*.1031);
      q+=dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    float grain(vec2 p) {
      vec2 i=floor(p), a=fract(p);
      a=a*a*(3.-2.*a);
      return mix(mix(hash(i),hash(i+vec2(1,0)),a.x),mix(hash(i+vec2(0,1)),hash(i+1.),a.x),a.y);
    }
    void main() {
      #include <logdepthbuf_fragment>
      vec2 p=ground*vec2(.81,1.44);
      float grit=hash(floor(p*89.))-.5;
      float wet=smoothstep(.29,.69,grain(p)*.52+grain(p*3.)*.28+grain(p*14.)*.2+.18*grit);
      vec2 uv=vUv.xy/vUv.w;
      uv.y+=(grit*.047+.022*(grain(p*42.)-.5))*(1.-.82*wet);
      vec2 d=vec2(.001,.008)*(1.-.84*wet);
      vec3 col=texture2D(tDiffuse,uv).rgb*.4+.3*(texture2D(tDiffuse,uv+d).rgb+texture2D(tDiffuse,uv-d).rgb);
      gl_FragColor=vec4(col, (.12+.38*wet)*uWetness*smoothstep(-13.,-8.,ground.y));
    }`;
  let dirty = true;
  let frameTick = 0;
  const baseRender = mirror.onBeforeRender.bind(mirror);
  mirror.onBeforeRender = (renderer, scene, cam, geo, material, group) => {
    // Slow-drifting camera + gritty blurred puddle shader: 20 Hz updates look identical at 1/3 the GPU cost.
    if (!dirty && (frameTick++ % 3) !== 0) return;
    dirty = false;
    baseRender(renderer, scene, cam, geo, material, group);
  };
  return Object.assign(mirror, {
    markDirty() { dirty = true; frameTick = 0; },
    setWetness(wetness: number) {
      const w = T.MathUtils.clamp(wetness, 0, 1);
      mat.uniforms.uWetness.value = w;
      mirror.visible = w > 0.02;
      if (mirror.visible) { dirty = true; frameTick = 0; }
    },
  });
}

export function rain(kit:Kit,_scene:T.Group,camera:T.Camera) {
  const tex=asphalt(kit.low);
  tex.anisotropy=8;
  const wetUniform={value:1};
  const groundMat=new T.MeshStandardMaterial({
    map:tex,roughness:.58,metalness:.1,
  });
  groundMat.customProgramCacheKey=()=>`urr-meet-asphalt-v2-${kit.low?'l':'h'}`;
  groundMat.onBeforeCompile=shader=>{
    shader.uniforms.uMeetWetness=wetUniform;
    shader.vertexShader=
      'varying vec3 vMeetWorldPos;\n'+
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvMeetWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      );
    shader.fragmentShader=
      'uniform float uMeetWetness;\nvarying vec3 vMeetWorldPos;\n'+
      shader.fragmentShader
        .replace('#include <common>','#include <common>\n'+URR_SURFACE_GLSL_COMMON)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float urrRoughDelta = 0.0;
          {
            vec3 wp = vMeetWorldPos;
            // Smooth, low-frequency paving & moisture variation only (no un-mipmapped high-freq noise or bump sparkle).
            float macro = urrNoise3(vec3(wp.x * 0.14, 0.3, wp.z * 0.14));
            float mid = urrNoise3(vec3(wp.x * 0.65, 1.1, wp.z * 0.65));
            float luma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
            float paintMask = smoothstep(0.14, 0.30, luma);
            float damp = smoothstep(0.32, 0.72, macro * 0.65 + mid * 0.35) * uMeetWetness;
            diffuseColor.rgb *= (0.94 + 0.12 * macro + (mid - 0.5) * 0.05 * (1.0 - 0.7 * paintMask)) * (1.0 - 0.18 * damp);
            urrRoughDelta = (mid - 0.5) * 0.06 - 0.06 * paintMask - 0.38 * damp;
          }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + urrRoughDelta, 0.22, 0.96);',
        );
  };
  const ground=new T.Mesh(new T.PlaneGeometry(51.2,51.2),groundMat);
  ground.position.z=-11.2;
  ground.rotation.x=-Math.PI/2;
  ground.receiveShadow=true;
  ground.userData.noShadowCast=true;
  ground.layers.set(1);
  kit.root.add(ground);
  const mirror=kit.low?null:puddles(camera);
  if(mirror) kit.root.add(mirror);
  const vapor=canvasMap(64,64,c=>{
    const g=c.createRadialGradient(32,32,0,32,32,32);
    g.addColorStop(0,'white');g.addColorStop(1,'rgba(255,255,255,0)');
    c.fillStyle=g;c.fillRect(0,0,64,64);
  });
  let mistScale = 1;
  const mist=new T.PlaneGeometry(1,1);
  for(let i=0;i<(kit.low?4:16);i++){
    const m=new T.Mesh(mist,new T.MeshBasicMaterial({color:0xd7ebff,map:vapor,transparent:true,depthWrite:false}));
    m.layers.set(1);
    kit.root.add(m);
    // Reserve part of the existing vapor pool for steam, even in clear weather.
    if (i >= (kit.low ? 3 : 12)) {
      m.material.color.setHex(0xffdfbb);
      kit.ticks.push(t=>{
        const a=(i*.25+t*.58)%1;
        m.position.set(cart.x+cart.potX+.18*a*Math.sin(t*1.7+i),cart.rim+a*.87,cart.z+cart.potZ);
        m.scale.setScalar(.24+a*.62);
        m.material.opacity=.32*Math.sin(a*Math.PI);
      });
      continue;
    }
    kit.ticks.push(t=>{
      m.visible = mistScale > 0.01;
      if (!m.visible) return;
      const a=(i*.37+t*.32)%1;
      m.material.opacity=.094*mistScale*Math.sin(a*Math.PI);
      m.scale.setScalar(.25+a*1.32);
      if (i < 8) m.position.set((i%2?-6.7:5.9)+a*.34,.08+a*1.29,-3+Math.sin(i)*.14);
      else {
        m.position.set((i%2?-7.42:6.86)+a*.14,.21+a*.49,-5.73-.66*a);
        m.scale.setScalar(.16+a*.67);
      }
    });
  }
  let drops: T.InstancedMesh | null = null;
  if (!kit.low) {
    drops=new T.InstancedMesh(new T.BoxGeometry(.014,.116,.014),new T.MeshBasicMaterial({color:0xabcfea}),20);
    const m=new T.Matrix4();
    drops.frustumCulled=false;
    drops.layers.set(1);
    kit.root.add(drops);
    kit.ticks.push(t=>{
      if (!drops || !drops.visible) return;
      for(let j=0;j<drops.count;j++){
        const a=(j*.419+t*.48)%1;
        drops.setMatrixAt(j,m.makeTranslation(j%2?6.97:-12.3,4.62-18*a*a,-14.41+j*.002));
      }
      drops.instanceMatrix.needsUpdate=true;
    });
  }
  return {
    markDirty() { mirror?.markDirty(); },
    setWeather(wetness: number, nightK: number) {
      const w = T.MathUtils.clamp(wetness, 0, 1);
      const n = T.MathUtils.clamp(nightK, 0, 1);
      wetUniform.value = w;
      groundMat.color.setRGB(
        T.MathUtils.lerp(1.06, 0.94, w),
        T.MathUtils.lerp(1.07, 0.97, w),
        T.MathUtils.lerp(1.09, 1.02, w),
      );
      groundMat.roughness = 0.92 - 0.34 * w;
      groundMat.metalness = 0.01 + 0.11 * w;
      mistScale = n > 0.2 ? 0.2 + 0.8 * n : 0;
      if (drops) drops.visible = w > 0.55;
      mirror?.setWetness(w);
    },
    dispose() {
      if(mirror) {
        mirror.removeFromParent();
        mirror.dispose(); mirror.geometry.dispose();
      }
    },
  };
}
