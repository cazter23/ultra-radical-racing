import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const ink = 0x101722, steel = 0x556274, silver = 0xc3ccd2, red = 0xc62d30;
export const ice = 0xbaf5ff, amber = 0xffb05a, warm = 0xffedca;
export type Point = [number, number, number];
export type Tick = (seconds: number) => void;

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
  const ticks: Tick[] = [];
  const shapes = {
    box: new T.BoxGeometry(),
    ball: new T.SphereGeometry(.5, 10, 7),
    tube: new T.CylinderGeometry(.5,.5,1,12),
    taper: new T.CylinderGeometry(1,1,1,10),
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
  const pen = (atlas.image as HTMLCanvasElement).getContext('2d')!;
  const slots = new Map<string,number>();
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
    // Fixed-cell sign atlas with a four-pixel gutter.
    function label(text:string,x:number,y:number,z:number,w:number,h:number,bg='#122134',fg='#ffffff',ry=0,rx=0) {
      const key = text+bg+fg;
      const index = slots.get(key) ?? slots.size;
      if (index >= maxSlots) throw new Error('Meet sign atlas full');
      const u = index%4 * 512, v = Math.floor(index/4)*64;
      if (!slots.has(key)) {
        slots.set(key,index);
        pen.fillStyle=bg; pen.fillRect(u,v,512,64);
        pen.fillStyle=fg; pen.textAlign='center'; pen.textBaseline='middle';
        pen.font='900 48px "Yu Gothic", "Arial Black", sans-serif';
        pen.save(); pen.translate(u+256,v+34);
        pen.scale(468/Math.max(1,pen.measureText(text).width),1);
        pen.fillText(text,0,0); pen.restore();
      }
      const geo=transformPlane(x,y,z,w,h,rx,ry);
      const uv=geo.attributes.uv;
      for(let i=0;i<4;i++) uv.setXY(i,(u+4+504*uv.getX(i))/2048,1-(v+60-56*uv.getY(i))/atlasH);
      labels.push(geo);
    }
    function pool(x:number,z:number,w:number,d:number,color=0,y=.014) {
      const g=transformPlane(x,y,z,w,d,-Math.PI/2,0);
      if (!washes.has(color)) washes.set(color,[]);
      washes.get(color)!.push(g);
    }
    return { node,taper,sculptedHead:solid('head'),wedge:solid('wedge'),box:solid('box'),tube:solid('tube'),ball:solid('ball'),ring:solid('ring'),rod,label,pool };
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
    merge(root,labels,new T.MeshBasicMaterial({map:atlas,color:new T.Color(1.03,1.03,1.03)}));
    labels.length=0;
    washes.forEach((list,color)=>merge(root,list,new T.MeshBasicMaterial({
      map:pools,color,transparent:true,depthWrite:false,opacity:color ? .29 : .86,
      blending:color?T.AdditiveBlending:T.NormalBlending,
    })));
    washes.clear();
    Object.values(shapes).forEach(g=>g.dispose());
    // Only animated frames need a scene node after baking.
    const empty:T.Group[]=[];
    root.traverse(o=>{ if(o instanceof T.Group && o!==root) empty.push(o); });
    for(const g of empty.reverse()) if(!g.children.length) g.removeFromParent();
  }
  return {frame,finish,ticks,root,low};
}
export type Kit = ReturnType<typeof meetKit>;
export type Frame = ReturnType<Kit['frame']>;
