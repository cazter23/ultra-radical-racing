import * as T from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { seeded } from './city';
import { canvasMap, type Kit } from './meetKit';

function asphalt(low:boolean) {
  const rand=seeded(7014);
  return canvasMap(1024,1024,c=>{
    const image=c.createImageData(1024,1024);
    for(let i=0;i<image.data.length;i+=4) {
      const grit=rand()<.043 ? 11 : 0;
      const a=Math.max(16,32+rand()*31-grit);
      image.data[i]=a; image.data[i+1]=a+4; image.data[i+2]=a+12; image.data[i+3]=255;
    }
    c.putImageData(image,0,0);
    c.translate(512,736); c.scale(20,20);
    for(let i=0;i<115;i++){
      const x=rand()*38-19,z=rand()*20-16;
      c.fillStyle='rgba(6,12,25,.24)';
      c.fillRect(x,z,.3+rand()*2,.5+rand());
      c.strokeStyle='#171f29'; c.lineWidth=.016+rand()*.022;
      c.beginPath(); c.moveTo(x,z);
      for(let j=1;j<10;j++) c.lineTo(x+j*.13,z+rand()*.22+j*.11);
      c.stroke();
    }
    for(let i=0;i<18;i++){
      c.strokeStyle='rgba(12,17,23,.31)'; c.lineWidth=.22;
      const x=rand()*28-14,z=rand()*14-12;
      for(const r of [3.4,5.2]) {
        c.beginPath(); c.arc(x,z,r,.22,1.42); c.stroke();
      }
    }
    c.fillStyle='#adb1b3';
    for(let j=0;j<13;j++){
      const x=-19+j*3.07;
      c.fillRect(x-1.54,-13.28,.105,5.54);
      c.font='bold .58px sans-serif'; c.textAlign='center';
      c.fillText('B '+(12+j),x,-8.11);
    }
    c.fillRect(-21,-13.33,42,.11);
    c.fillStyle='#d69340';
    c.fillRect(-21,3.15,42,.085);
    c.fillRect(-21,3.39,42,.043);
    for(let i=0;i<8;i++) c.fillRect(-8.15+i*.36,-3.05,.21,6.1);
    c.save(); c.rotate(.57);
    for(const s of [-1,1]){
      c.fillRect(s*1.89,-2.52,.096,5.19);
      c.fillRect(s*1.89,2.6,-s*.52,.083);
    }
    c.restore();
    c.font='900 .9px sans-serif'; c.fillStyle='#d7d4bf'; c.fillText('徐 行',-4,1.45);
    if(low) for(const [x,col] of [[-5,'#72dbff'],[-2,'#ff9e4f'],[4,'#fe644a']] as const){
      c.fillStyle=col; c.globalAlpha=.14;
      for(let i=0;i<540;i++) c.fillRect(x+rand()*1.5-1,rand()*12-9,rand()*.46,.037);
    }
  });
}

// Studio strips and lit bays in the clearcoat. A static panorama keeps idle movement inexpensive.
export function meetEnvironment() {
  const tex=canvasMap(1024,512,c=>{
    const sky=c.createLinearGradient(0,0,0,512);
    for(const [p,color] of [[0,'#1c2840'],[.34,'#617d9d'],[.49,'#27374a'],[.54,'#171f31'],[1,'#384257']] as const)
      sky.addColorStop(p,color);
    c.fillStyle=sky;c.fillRect(0,0,1024,512);
    const rand=seeded(701);
    for(let i=0;i<75;i++) {
      const h=rand()*78;
      c.fillStyle='#131e2e';c.fillRect(i*14,264-h,14,h);
      c.fillStyle=i%3?'#ffce89':'#90ebff';
      c.fillRect(i*14,253-h*.44,8,5);
    }
    for(let i=0;i<4;i++){
      c.fillStyle=i===1?'#ffb25f':'#f4fcff';
      c.fillRect(i*256+18,121+i*18,181,19);
      c.fillRect(i*256+18,146+i*18,181,4);
      c.fillRect(i*256+87,184,9,79);
    }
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
  mat.vertexShader=mat.vertexShader.replace('void main()', 'varying vec2 ground; void main()')
    .replace('vUv =','ground = position.xy; vUv =');
  mat.fragmentShader=`
    uniform sampler2D tDiffuse;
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
      gl_FragColor=vec4(col, (.12+.38*wet)*smoothstep(-13.,-8.,ground.y));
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
  return Object.assign(mirror, { markDirty() { dirty = true; frameTick = 0; } });
}

export function rain(kit:Kit,_scene:T.Group,camera:T.Camera) {
  const tex=asphalt(kit.low);
  const ground=new T.Mesh(new T.PlaneGeometry(51.2,51.2),new T.MeshStandardMaterial({
    map:tex,roughness:.56,metalness:.21,roughnessMap:tex,
  }));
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
  const mist=new T.PlaneGeometry(1,1);
  for(let i=0;i<(kit.low?4:16);i++){
    const m=new T.Mesh(mist,new T.MeshBasicMaterial({color:0xd7ebff,map:vapor,transparent:true,depthWrite:false}));
    m.layers.set(1);
    kit.root.add(m);
    kit.ticks.push(t=>{
      const a=(i*.37+t*.32)%1;
      m.material.opacity=.094*Math.sin(a*Math.PI);
      m.scale.setScalar(.25+a*1.32);
      if (i < 8) m.position.set((i%2?-6.7:5.9)+a*.34,.08+a*1.29,-3+Math.sin(i)*.14);
      else {
        m.position.set((i%2?-7.42:6.86)+a*.14,.21+a*.49,-5.73-.66*a);
        m.scale.setScalar(.16+a*.67);
      }
    });
  }
  if (!kit.low) {
    const drops=new T.InstancedMesh(new T.BoxGeometry(.014,.116,.014),new T.MeshBasicMaterial({color:0xabcfea}),20);
    const m=new T.Matrix4();
    drops.frustumCulled=false;
    drops.layers.set(1);
    kit.root.add(drops);
    kit.ticks.push(t=>{
      for(let j=0;j<drops.count;j++){
        const a=(j*.419+t*.48)%1;
        drops.setMatrixAt(j,m.makeTranslation(j%2?6.97:-12.3,4.62-18*a*a,-14.41+j*.002));
      }
      drops.instanceMatrix.needsUpdate=true;
    });
  }
  return {
    markDirty() { mirror?.markDirty(); },
    dispose() {
      if(mirror) {
        mirror.removeFromParent();
        mirror.dispose(); mirror.geometry.dispose();
      }
    },
  };
}
