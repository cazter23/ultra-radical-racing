import * as T from 'three';
import { paintMeetMark, type MeetMark } from './meetLettering';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const ink = 0x101722, steel = 0x556274, silver = 0xc3ccd2, red = 0xc62d30;
export const ice = 0xbaf5ff, amber = 0xffb05a, warm = 0xffedca;
export type Point = [number, number, number];
export type Tick = (seconds: number) => void;
export type SignStyle = 'default' | 'brand' | 'serif' | 'stencil' | 'highway' | 'led' | 'store' | 'street' | 'plate';

export function canvasMap(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Build-time transforms only. Each rigid assembly becomes one shaded and one emissive batch.
export function meetKit(root: T.Group, low: boolean, finishes?:Map<'machined'|'matte',Set<number>>, atlasRows = 32) {
  const surfaces = new Map<number,T.BufferGeometry[]>();
  const batches = new Map<'machined'|'matte',T.BufferGeometry[]>();
  finishes?.forEach((colors,finish)=>{
    const list:T.BufferGeometry[]=[];
    batches.set(finish,list);
    colors.forEach(color=>surfaces.set(color,list));
  });
  const lit = new T.MeshStandardMaterial({ vertexColors: true, roughness: .63, metalness: .14 });
  const bright = new T.MeshBasicMaterial({ vertexColors: true });
  const glowWashMats: T.MeshBasicMaterial[] = [];
  const shadowWashMats: T.MeshBasicMaterial[] = [];
  const ticks: Tick[] = [];
  const shapes = {
    box: new T.BoxGeometry(),
    ball: new T.SphereGeometry(.5, 10, 7),
    tube: new T.CylinderGeometry(.5,.5,1,12),
    taper: new T.CylinderGeometry(1,1,1,16),
    head: new T.LatheGeometry([
      [0,-.5],[.21,-.49],[.37,-.35],[.47,-.13],[.5,.14],[.44,.33],[.28,.46],[0,.5],
    ].map(([r,y])=>new T.Vector2(r,y)),12),
    wedge: new T.BoxGeometry(),
    ring: new T.TorusGeometry(.4,.1,6,20),
  };
  // Slope the top down towards +Z, keeping a flat sole and a blunt tip.
  const vertices=shapes.wedge.attributes.position;
  for(let i=0;i<vertices.count;i++){
    if(vertices.getZ(i)>0 && vertices.getY(i)>0) vertices.setY(i,-.18);
  }
  shapes.wedge.computeVertexNormals();
  const parts = new Map<T.Group, [T.BufferGeometry[], T.BufferGeometry[]]>();
  const labels: T.BufferGeometry[] = [];
  const atlasH = atlasRows * 64;
  const maxSlots = atlasRows * 4;
  const atlas = canvasMap(2048, atlasH, ()=>{});
  const labelMat = new T.MeshBasicMaterial({ map: atlas, color: new T.Color(1.03, 1.03, 1.03) });
  const pen = (atlas.image as HTMLCanvasElement).getContext('2d')!;
  const slots = new Map<string,number>();
  const signDraws: (() => void)[] = [];
  let atlasDisposed = false;
  atlas.addEventListener('dispose', () => { atlasDisposed = true; });
  const place = new T.Object3D(), rgb = new T.Color();
  const up = new T.Vector3(0,1,0);
  const pools = canvasMap(64,64,c=>{
    const grad = c.createRadialGradient(32,32,0,32,32,32);
    grad.addColorStop(0,'white'); grad.addColorStop(.48,'rgba(255,255,255,.46)');
    grad.addColorStop(1,'rgba(255,255,255,0)');
    c.fillStyle = grad; c.fillRect(0,0,64,64);
  });
  const washes = new Map<number,T.BufferGeometry[]>();

  function frame(parent = root, x=0,y=0,z=0,yaw=0, moving=false) {
    const node = new T.Group();
    node.position.set(x,y,z); node.rotation.y = yaw;
    parent.add(node);
    const batch = moving ? node : root;
    function put(shape: keyof typeof shapes, color:number, gain:number, bottom=1, top=1) {
      place.updateMatrix();
      node.updateWorldMatrix(true,false);
      if (!moving) place.matrix.premultiply(node.matrixWorld);
      const geo = shapes[shape].toNonIndexed();
      if(shape==='taper'){
        // Adjust only the batch copy. Side normals follow the slope, caps stay flat.
        const {position,normal}=geo.attributes;
        for(let i=0;i<position.count;i++){
          const r=position.getY(i)>0 ? top : bottom;
          position.setX(i,position.getX(i)*r);
          position.setZ(i,position.getZ(i)*r);
          if(normal.getY(i)===0) normal.setY(i,bottom-top);
        }
      }
      geo.applyMatrix4(place.matrix);
      const n = geo.attributes.position.count;
      const colors = new Float32Array(n*3);
      rgb.setHex(color).multiplyScalar(gain || 1);
      for(let i=0;i<n;i++) rgb.toArray(colors,i*3);
      geo.setAttribute('color',new T.BufferAttribute(colors,3));
      const surface = !moving && !gain && surfaces.get(color);
      if(surface){surface.push(geo);return;}
      if (!parts.has(batch)) parts.set(batch,[[],[]]);
      parts.get(batch)![gain ? 1 : 0].push(geo);
    }
    function solid(shape:keyof typeof shapes) {
      return (x:number,y:number,z:number,w:number,h:number,d:number,color:number,gain=0,rx=0,ry=0,rz=0)=>{
        place.position.set(x,y,z); place.scale.set(w,h,d);
        place.rotation.set(rx,ry,rz); put(shape,color,gain);
      };
    }
    function rod(a:Point,b:Point,r:number,color:number,gain=0,square=false) {
      const dir = new T.Vector3(...b).sub(new T.Vector3(...a));
      place.position.set(...a).addScaledVector(dir,.5);
      place.scale.set(r,dir.length(),r);
      place.quaternion.setFromUnitVectors(up,dir.normalize());
      put(square?'box':'tube',color,gain);
    }
    function taper(a:Point,b:Point,rBottom:number,rTop:number,color:number,sx=1,sz=1,gain=0){
      const dir=new T.Vector3(...b).sub(new T.Vector3(...a));
      place.position.set(...a).addScaledVector(dir,.5);
      place.scale.set(sx,dir.length(),sz);
      place.quaternion.setFromUnitVectors(up,dir.normalize());
      put('taper',color,gain,rBottom,rTop);
    }
    function transformPlane(x:number,y:number,z:number,w:number,h:number,rx:number,ry:number) {
      node.updateWorldMatrix(true,false);
      place.position.set(x,y,z); place.rotation.set(rx,ry,0,'YXZ');
      place.scale.set(w,h,1); place.updateMatrix();
      return new T.PlaneGeometry().applyMatrix4(place.matrix.premultiply(node.matrixWorld));
    }
    // Fixed-cell sign atlas with a four-pixel gutter, true aspect-compensated typography, and distinct sign styles.
    function drawSignCell(u: number, v: number, text: string, bg: string, fg: string, style: SignStyle, planeAspect: number) {
      pen.save();
      pen.fillStyle = bg;
      pen.fillRect(u, v, 512, 64);

      if (style === 'brand') {
        const sheen = pen.createLinearGradient(u, v, u, v + 64);
        sheen.addColorStop(0, 'rgba(255,255,255,0.09)');
        sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
        sheen.addColorStop(1, 'rgba(0,0,0,0.22)');
        pen.fillStyle = sheen;
        pen.fillRect(u, v, 512, 64);
        pen.fillStyle = fg;
        pen.globalAlpha = 0.45;
        pen.fillRect(u + 10, v + 6, 492, 2);
        pen.fillRect(u + 10, v + 56, 492, 2);
        pen.globalAlpha = 1;
      } else if (style === 'serif') {
        pen.strokeStyle = fg;
        pen.globalAlpha = 0.55;
        pen.lineWidth = 2;
        pen.strokeRect(u + 8, v + 6, 496, 52);
        pen.globalAlpha = 1;
      } else if (style === 'stencil') {
        pen.fillStyle = fg;
        pen.globalAlpha = 0.85;
        pen.fillRect(u + 8, v + 8, 10, 48);
        pen.fillRect(u + 494, v + 8, 10, 48);
        pen.globalAlpha = 0.25;
        pen.fillRect(u + 24, v + 7, 464, 2);
        pen.fillRect(u + 24, v + 55, 464, 2);
        pen.globalAlpha = 1;
      } else if (style === 'highway') {
        pen.strokeStyle = 'rgba(255,255,255,0.85)';
        pen.lineWidth = 3;
        pen.strokeRect(u + 7, v + 6, 498, 52);
      } else if (style === 'led') {
        pen.fillStyle = 'rgba(0,0,0,0.34)';
        for (let y = v + 2; y < v + 64; y += 4) pen.fillRect(u, y, 512, 1.5);
        pen.strokeStyle = 'rgba(255,255,255,0.16)';
        pen.lineWidth = 2;
        pen.strokeRect(u + 6, v + 5, 500, 54);
      } else if (style === 'store') {
        pen.fillStyle = '#ff6b3d';
        pen.fillRect(u, v + 4, 512, 5);
        pen.fillStyle = '#5ee8c5';
        pen.fillRect(u, v + 55, 512, 5);
      } else if (style === 'street') {
        const stripe = pen.createLinearGradient(u, v, u + 512, v + 64);
        stripe.addColorStop(0, 'rgba(255,255,255,0.12)');
        stripe.addColorStop(0.5, 'rgba(255,255,255,0)');
        stripe.addColorStop(1, 'rgba(0,0,0,0.2)');
        pen.fillStyle = stripe;
        pen.fillRect(u, v, 512, 64);
      } else if (style === 'plate') {
        pen.strokeStyle = fg;
        pen.globalAlpha = 0.45;
        pen.lineWidth = 2;
        pen.strokeRect(u + 8, v + 6, 496, 52);
        pen.fillStyle = fg;
        pen.fillRect(u + 86, v + 10, 10, 6);
        pen.fillRect(u + 416, v + 10, 10, 6);
        pen.globalAlpha = 1;
      }

      const fontByStyle: Record<SignStyle, string> = {
        default: '900 44px "Yu Gothic", "Arial Black", sans-serif',
        brand: 'italic 800 44px "Barlow Condensed", "Impact", "Arial Narrow", sans-serif',
        serif: '700 38px "Noto Serif JP", "Yu Mincho", "Georgia", serif',
        stencil: '600 50px "Teko", "Impact", "Arial Narrow", sans-serif',
        highway: '700 36px "Noto Sans JP", "Yu Gothic", "Helvetica Neue", sans-serif',
        led: '700 40px "JetBrains Mono", "Consolas", ui-monospace, monospace',
        store: '600 38px "Barlow Condensed", "Noto Sans JP", "Yu Gothic", sans-serif',
        street: 'italic 900 44px "Impact", "Arial Black", sans-serif',
        plate: '800 38px "Consolas", "Noto Sans JP", "Yu Gothic", monospace',
      };
      const maxW = style === 'stencil' ? 430 : style === 'highway' || style === 'serif' || style === 'plate' ? 452 : 464;
      pen.font = fontByStyle[style];
      pen.textAlign = 'center';
      pen.textBaseline = 'middle';
      const measured = Math.max(1, pen.measureText(text).width);
      const naturalScaleX = (504 / 56) / Math.max(0.5, planeAspect);
      const scaleX = Math.min(naturalScaleX, maxW / measured);

      pen.translate(u + 256, v + (style === 'stencil' ? 35 : 33));
      pen.scale(scaleX, 1);
      if (style === 'led') {
        pen.shadowColor = fg;
        pen.shadowBlur = 10;
      }
      if (style === 'street') {
        pen.lineWidth = 4;
        pen.strokeStyle = 'rgba(8,10,16,0.75)';
        pen.strokeText(text, 0, 0);
      }
      pen.fillStyle = fg;
      pen.fillText(text, 0, 0);
      pen.restore();
    }
    function signPlane(key:string, paint:(u:number,v:number)=>void,
      x:number,y:number,z:number,w:number,h:number,rx:number,ry:number) {
      const index = slots.get(key) ?? slots.size;
      if (index >= maxSlots) throw new Error('Meet sign atlas full');
      const u = index%4 * 512, v = Math.floor(index/4)*64;
      if (!slots.has(key)) {
        slots.set(key,index);
        const draw = () => paint(u,v);
        draw();
        signDraws.push(draw);
      }
      const geo=transformPlane(x,y,z,w,h,rx,ry);
      const uv=geo.attributes.uv;
      for(let i=0;i<4;i++) uv.setXY(i,(u+4+504*uv.getX(i))/2048,1-(v+60-56*uv.getY(i))/atlasH);
      labels.push(geo);
    }
    function label(text:string,x:number,y:number,z:number,w:number,h:number,bg='#122134',fg='#ffffff',ry=0,rx=0,style:SignStyle='default') {
      const aspect = w / Math.max(0.01, h);
      const key = `${text}|${bg}|${fg}|${style}|${Math.round(aspect * 2)}`;
      signPlane(key,(u,v)=>drawSignCell(u,v,text,bg,fg,style,aspect),x,y,z,w,h,rx,ry);
    }
    function wordmark(id:MeetMark,x:number,y:number,z:number,w:number,h:number) {
      signPlane('mark:'+id,(u,v)=>{
        pen.save();
        pen.translate(u,v);
        paintMeetMark(pen,id);
        pen.restore();
      },x,y,z,w,h,0,0);
    }
    function pool(x:number,z:number,w:number,d:number,color=0,y=.014) {
      const g=transformPlane(x,y,z,w,d,-Math.PI/2,0);
      if (!washes.has(color)) washes.set(color,[]);
      washes.get(color)!.push(g);
    }
    return { node,taper,sculptedHead:solid('head'),wedge:solid('wedge'),box:solid('box'),tube:solid('tube'),ball:solid('ball'),ring:solid('ring'),rod,label,wordmark,pool };
  }
  function merge(parent:T.Group, list:T.BufferGeometry[], mat:T.Material) {
    if(!list.length) return;
    const mesh=new T.Mesh(mergeGeometries(list),mat);
    if (parent!==root && parent.position.y>5) mesh.layers.set(1);
    mesh.userData.noShadowCast=true;
    mesh.receiveShadow=mat instanceof T.MeshStandardMaterial;
    parent.add(mesh); list.forEach(g=>g.dispose());
  }
  function finish(){
    parts.forEach(([a,b],group)=>{ merge(group,a,lit); merge(group,b,bright); });
    parts.clear();
    batches.forEach((list,finish)=>{
      if(!list.length)return;
      const brushed=finish==='machined';
      merge(root,list,new T.MeshStandardMaterial({
        vertexColors:true,roughness:brushed ? .37 : .9,metalness:brushed ? .71 : .015,
      }));
      list.length=0;
    });
    merge(root,labels,labelMat);
    labels.length=0;
    if (signDraws.length && typeof document !== 'undefined' && document.fonts?.ready) {
      const redraws = [...signDraws];
      void document.fonts.ready.then(() => {
        if (atlasDisposed) return;
        for (const draw of redraws) draw();
        atlas.needsUpdate = true;
      });
    }
    washes.forEach((list,color)=>{
      const mat=new T.MeshBasicMaterial({
        map:pools,color,transparent:true,depthWrite:false,opacity:color ? .29 : .86,
        blending:color?T.AdditiveBlending:T.NormalBlending,
      });
      if(color) glowWashMats.push(mat);
      else shadowWashMats.push(mat);
      merge(root,list,mat);
    });
    washes.clear();
    Object.values(shapes).forEach(g=>g.dispose());
    // Only animated frames need a scene node after baking.
    const empty:T.Group[]=[];
    root.traverse(o=>{ if(o instanceof T.Group && o!==root) empty.push(o); });
    for(const g of empty.reverse()) if(!g.children.length) g.removeFromParent();
  }
  function setNight(nightK: number) {
    const k = T.MathUtils.clamp(nightK, 0, 1);
    bright.color.setScalar(0.3 + 0.7 * k);
    labelMat.color.setScalar(0.84 + 0.19 * k);
    const poolOpacity = 0.29 * k;
    for (const mat of glowWashMats) {
      mat.opacity = poolOpacity;
      mat.visible = poolOpacity > 0.005;
    }
  }
  function setShadowOpacity(opacity: number) {
    const a = T.MathUtils.clamp(opacity, 0, 1);
    for (const mat of shadowWashMats) mat.opacity = a;
  }
  return {frame,finish,setNight,setShadowOpacity,ticks,root,low};
}
export type Kit = ReturnType<typeof meetKit>;
export type Frame = ReturnType<Kit['frame']>;
