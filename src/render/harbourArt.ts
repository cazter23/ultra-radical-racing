import * as THREE from 'three';
import { glow } from './glow';
import type { DocksArea, WaterfrontArea } from '../track/route';
import { FLOOR, shopName } from './districts';
import type { CityBatches } from './cityKit';
import { RENDER } from './renderConfig';
import { emitPalmTree } from './streetscape';
import { harbourBlankTileColorChunk, URR_NORMAL_BUMP_CHUNK, URR_SURFACE_GLSL_COMMON } from './surfaceShader';

const white = 0xfff9e9, steel = 0x354858, glass = 0x36728a, rust = 0xba4531;
const teal = 0x128585, yellow = 0xfbb738, zinc = 0xb4c2c9, coral = 0xe5634e;
const cargo = [rust, teal, yellow, zinc];
const pastel = [0xff5e7a, 0x00d4e8, 0xffb830, 0x2de090, 0x5c9eff];
export const HARBOUR_PASTELS = pastel;
const tau = 2*Math.PI;
/** Height of the open ground beyond roads and pavements (environment.ts floor). Dock structures stand on it. */
export const GROUND_Y = -0.15;
const apron = 0x8e9396;
type Point = [number,number,number];

/** Roughness and metalness per paint colour; anything unlisted is matte painted concrete or wood. */
const MATTE: readonly [number,number] = [0.86,0.02];
const FINISHES = new Map<number,readonly [number,number]>([
  [glass,[0.14,0.4]], [steel,[0.46,0.55]], [zinc,[0.52,0.45]],
]);

// One indexed mesh. Tile zero is white for painted steel, concrete and wood.
// Reuse the same geometry path in Node to check the actual triangles against roads.
export class Harbour {
  readonly tiles = [''];
  private positions: number[] = [];
  private normals: number[] = [];
  private colours: number[] = [];
  private uv: number[] = [];
  private pbr: number[] = [];
  private indices: number[] = [];
  /** Index ranges [start,count] of one-sided sheets (signs, fences, sails) that must read from behind. */
  private sheets: [number,number][] = [];
  private finishes = new Map(FINISHES);
  private cube = new THREE.BoxGeometry();
  private drum = new THREE.CylinderGeometry(0.5,0.5,1,16);
  private canopy = new THREE.CylinderGeometry(0.06,0.5,1,12);
  private sheet = new THREE.PlaneGeometry();
  private frame = new THREE.Matrix4();
  private matrix = new THREE.Matrix4();
  private rotation = new THREE.Matrix4();
  private colour = new THREE.Color();
  private point = new THREE.Vector3();
  private faceNormal = new THREE.Vector3();
  private faceEdge = new THREE.Vector3();

  /** Register a PBR finish for a paint colour used by this builder (e.g. a caller's glass or steel). */
  surface(hex:number,roughness:number,metalness:number) {
    this.finishes.set(hex,[roughness,metalness]);
    return this;
  }

  /** Mark a range for district-specific vertex attributes before finishing the batch. */
  get vertexCount() { return this.positions.length / 3; }

  /** Project the structures already in this batch before filling the remaining land. */
  visitFootprints(mark: (x0:number,z0:number,x1:number,z1:number) => void) {
    const p = this.positions;
    for (let i=0; i<this.indices.length; i+=3) {
      const a=this.indices[i]*3, b=this.indices[i+1]*3, c=this.indices[i+2]*3;
      mark(Math.min(p[a],p[b],p[c]), Math.min(p[a+2],p[b+2],p[c+2]),
           Math.max(p[a],p[b],p[c]), Math.max(p[a+2],p[b+2],p[c+2]));
    }
  }

  at(x:number,z:number,yaw=0,baseY=0) {
    this.frame.makeRotationY(yaw).setPosition(x,baseY,z);
  }

  private add(g:THREE.BufferGeometry,x:number,y:number,z:number,w:number,h:number,d:number,hex:number,label='',tilt=0,yaw=0) {
    const m = this.matrix.makeRotationY(yaw).multiply(this.rotation.makeRotationZ(tilt));
    m.setPosition(x,y,z).premultiply(this.frame);
    const {position,normal,uv} = g.attributes;
    const base = this.positions.length/3;
    const color = this.colour.setHex(hex);
    const [rough,metal] = this.finishes.get(hex) ?? MATTE;
    let tile = this.tiles.indexOf(label);
    if (tile<0) tile = this.tiles.push(label)-1;
    for (let i=0;i<position.count;i++) {
      const p = this.point.set(position.getX(i)*w,position.getY(i)*h,position.getZ(i)*d).applyMatrix4(m);
      this.positions.push(p.x,p.y,p.z);
      p.fromBufferAttribute(normal,i).transformDirection(m);
      this.normals.push(p.x,p.y,p.z);
      this.colours.push(color.r,color.g,color.b);
      this.pbr.push(rough,metal);
      this.uv.push((tile%4+0.01+0.98*uv.getX(i))/4,1-(Math.floor(tile/4)+0.98-0.96*uv.getY(i))/8);
    }
    for (const i of g.index!.array) this.indices.push(base+i);
  }

  box(x:number,y:number,z:number,w:number,h:number,d:number,c:number,yaw=0) {
    this.add(this.cube,x,y,z,w,h,d,c,'',0,yaw);
  }
  cylinder(x:number,y:number,z:number,w:number,h:number,c:number) {
    this.add(this.drum,x,y,z,w,h,w,c);
  }
  cone(x:number,y:number,z:number,w:number,h:number,c:number) {
    this.add(this.canopy,x,y,z,w,h,w,c);
  }
  horizontalTank(x:number,y:number,z:number,diameter:number,length:number,c:number,yaw=0) {
    this.add(this.drum,x,y,z,diameter,length,diameter,c,'',Math.PI/2,yaw);
  }
  panel(x:number,y:number,z:number,w:number,h:number,label:string,c=0xffffff,yaw=0) {
    const start = this.indices.length;
    this.add(this.sheet,x,y,z,w,h,1,c,label,0,yaw);
    this.sheets.push([start,this.indices.length-start]);
  }
  beam([x,y,z]:Point,[u,v,t]:Point,width:number,c:number,depth=width) {
    const run = Math.hypot(u-x,t-z);
    this.add(this.cube,(x+u)/2,(y+v)/2,(z+t)/2,Math.hypot(run,v-y),width,depth,c,'',
      Math.atan2(v-y,run),Math.atan2(z-t,u-x));
  }

  /** A fitted face in the current frame, with the normal determined by its winding. */
  quad(a: Point, b: Point, c: Point, d: Point, hex: number) {
    const base = this.vertexCount;
    const color = this.colour.setHex(hex);
    const finish = this.finishes.get(hex) ?? MATTE;
    const ab = this.faceNormal.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const ac = this.faceEdge.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    ab.cross(ac).transformDirection(this.frame);
    for (const p of [a, b, c, d]) {
      this.point.set(...p).applyMatrix4(this.frame);
      this.positions.push(this.point.x, this.point.y, this.point.z);
      this.normals.push(ab.x, ab.y, ab.z);
      this.colours.push(color.r, color.g, color.b);
      this.pbr.push(...finish);
      this.uv.push(0.125, 0.9375);
    }
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  parasol(x:number,c:number) {
    this.add(this.canopy,x,3,0,4.2,0.7,4.2,c);
    this.cylinder(x,2.64,0,4.2,0.12,white);
  }

  sail(y:number) {
    // One triangular sail with a broad, painted stripe across its foot.
    const normal = this.point.set(1,0,0).transformDirection(this.frame);
    const {x,y:ny,z} = normal;
    const first = this.indices.length;
    for (const [lo,hi,c] of [[0,0.14,white],[0.14,0.24,coral],[0.24,1,white]]) {
      const start = this.positions.length/3;
      const color = this.colour.setHex(c);
      for (const t of [lo,hi]) for (const v of [0,-4.9*(1-t)]) {
        const p = this.point.set(0,y+3+t*10.6,v).applyMatrix4(this.frame);
        this.positions.push(p.x,p.y,p.z);
        this.normals.push(x,ny,z);
        this.colours.push(color.r,color.g,color.b);
        this.pbr.push(...MATTE);
        this.uv.push(0.125,0.9375);
      }
      this.indices.push(start,start+1,start+2);
      if (hi<1) this.indices.push(start+2,start+1,start+3);
    }
    this.sheets.push([first,this.indices.length-first]);
  }

  finish({ constantBlankUV = false } = {}) {
    // Plain painted faces can share one white texel. Keep full UVs for kits
    // which also use these coordinates for procedural surface details.
    if (constantBlankUV) {
      for (let i = 0; i < this.uv.length; i += 2) {
        if (this.uv[i] >= 0.25 || this.uv[i + 1] <= 0.875) continue;
        this.uv[i] = 0.125;
        this.uv[i + 1] = 0.9375;
      }
    }
    this.canopy.dispose();
    this.cube.dispose();
    this.drum.dispose();
    this.sheet.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.positions,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(this.normals,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.colours,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));
    g.setAttribute('pbr',new THREE.Float32BufferAttribute(this.pbr,2));
    g.setIndex(this.indices);
    return { geometry:g, tiles:this.tiles, sheets:this.sheets };
  }
}

function paint(ctx:CanvasRenderingContext2D, label:string) {
  ctx.fillStyle = '#fff';
  ctx.fillRect(0,0,512,256);
  if (!label) return;
  if (label==='mesh') {
    ctx.clearRect(0,0,512,256);
    ctx.strokeStyle='#526067';
    ctx.lineWidth=3;
    ctx.beginPath();
    for (let i=-256;i<768;i+=21) {
      ctx.moveTo(i,0); ctx.lineTo(i+190,256);
      ctx.moveTo(i,0); ctx.lineTo(i-190,256);
    }
    ctx.stroke();
    return;
  }
  if (label==='cargo' || label==='shutter') {
    for (let i=12;i<505;i+=14) {
      ctx.fillStyle='#b2b4b8';
      if (label==='cargo') ctx.fillRect(i,13,5,230);
      else ctx.fillRect(0,i/2,512,2);
    }
    ctx.strokeStyle='#92999f'; ctx.lineWidth=12;
    ctx.strokeRect(7,7,498,242);
    if (label==='cargo') {
      ctx.fillStyle='#fff'; ctx.fillRect(32,38,135,65);
      ctx.fillStyle='#364353'; ctx.font='900 47px Arial'; ctx.fillText('K  /  7',40,87);
    }
    return;
  }
  const bay = /^\d/.test(label);
  ctx.fillStyle=bay?'#a53d28':'#125c62';
  ctx.fillRect(0,0,512,256);
  ctx.fillStyle='#ffc245'; ctx.fillRect(0,218,512,15);
  ctx.fillStyle='#fffbea'; ctx.textAlign='center';
  ctx.font='900 '+(bay?195:100)+'px Arial';
  ctx.fillText(label,256,bay?193:158,460);
}

/** Give sheets real back faces (flipped normals) so the atlas material can cull back faces everywhere else. */
function backFaces(g:THREE.BufferGeometry,sheets:[number,number][]) {
  if (!sheets.length) return;
  const index=Array.from(g.index!.array);
  const attrs=Object.entries(g.attributes) as [string,THREE.BufferAttribute][];
  const data=attrs.map(([,a])=>Array.from(a.array as Float32Array));
  let next=g.attributes.position.count;
  const copy=new Map<number,number>();
  for (const [start,count] of sheets) {
    copy.clear();
    const dup=(v:number)=>{
      let c=copy.get(v);
      if (c!==undefined) return c;
      c=next++; copy.set(v,c);
      attrs.forEach(([name,a],k)=>{
        for (let j=0;j<a.itemSize;j++) data[k].push((name==='normal'?-1:1)*(a.array[v*a.itemSize+j] as number));
      });
      return c;
    };
    for (let i=start;i<start+count;i+=3) index.push(dup(index[i]),dup(index[i+2]),dup(index[i+1]));
  }
  attrs.forEach(([name,a],k)=>g.setAttribute(name,new THREE.Float32BufferAttribute(data[k],a.itemSize)));
  g.setIndex(index);
}

type TileDrawer=(ctx:CanvasRenderingContext2D,label:string)=>void;
interface Atlas { map:THREE.CanvasTexture; users:number }
const atlases=new WeakMap<TileDrawer,Map<string,Atlas>>();
/**
 * One atlas texture per drawer and tile list, shared by every mesh that paints the same tiles and
 * released when its last material is disposed. `compact` sizes the canvas to the rows in use (only
 * for materials whose shaders never assume the full 4x8 grid).
 */
function atlasFor(tiles:readonly string[],drawTile:TileDrawer,compact:boolean) {
  let byTiles=atlases.get(drawTile);
  if (!byTiles) atlases.set(drawTile,byTiles=new Map());
  const key=(compact?'c|':'f|')+tiles.join('\u0001');
  const cached=byTiles.get(key);
  if (cached) { cached.users++; return {map:cached.map,release:release(byTiles,key)}; }
  const rows=compact?Math.max(1,Math.ceil(tiles.length/4)):8;
  const canvas=document.createElement('canvas');
  canvas.width=2048; canvas.height=rows*256;
  const ctx=canvas.getContext('2d')!;
  tiles.forEach((label,i)=>{
    ctx.setTransform(1,0,0,1,i%4*512,Math.floor(i/4)*256);
    drawTile(ctx,label);
  });
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  // Geometry UVs address a 4x8 grid; squeeze that grid onto the rows actually painted.
  if (rows<8) { map.repeat.set(1,8/rows); map.offset.set(0,1-8/rows); }
  byTiles.set(key,{map,users:1});
  return {map,release:release(byTiles,key)};
}
function release(byTiles:Map<string,Atlas>,key:string) {
  let done=false;
  return ()=>{
    const entry=byTiles.get(key);
    if (done || !entry) return;
    done=true;
    if (--entry.users>0) return;
    entry.map.dispose();
    byTiles.delete(key);
  };
}

export interface HarbourMeshOptions {
  /** Size the atlas to the rows in use. Leave off when a shader addresses tiles on the full 4x8 grid. */
  compact?: boolean;
}
export function harbourMesh(data:ReturnType<Harbour['finish']>, drawTile:TileDrawer=paint, options:HarbourMeshOptions={}) {
  const {map,release:releaseAtlas}=atlasFor(data.tiles,drawTile,!!options.compact);
  backFaces(data.geometry,data.sheets);
  // Only the chain-link fence tile has see-through pixels; everything else stays depth-friendly.
  const cutout=data.tiles.includes('mesh');
  const material=new THREE.MeshStandardMaterial({
    map,vertexColors:true,alphaTest:cutout?0.45:0,
  });
  const low = RENDER.gfxPreset === 'low';
  const rows = options.compact ? Math.max(1, Math.ceil(data.tiles.length / 4)) : 8;
  material.customProgramCacheKey = () => `harbour-surf-v1-${rows}-${low ? 'l' : 'h'}`;
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec2 pbr;\nvarying vec2 vPbr;\nvarying vec2 vHarbUv;\nvarying vec3 vHarbWorldPos;\nvarying vec3 vHarbWorldNorm;\n'+
      shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      vPbr = pbr;
      vHarbUv = uv;
      vHarbWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vHarbWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`);
    shader.fragmentShader='varying vec2 vPbr;\nvarying vec2 vHarbUv;\nvarying vec3 vHarbWorldPos;\nvarying vec3 vHarbWorldNorm;\n'+shader.fragmentShader
      .replace('#include <common>','#include <common>\n'+URR_SURFACE_GLSL_COMMON)
      .replace('#include <color_fragment>','#include <color_fragment>\n'+harbourBlankTileColorChunk({
        uvVar:'vHarbUv', posVar:'vHarbWorldPos', normVar:'vHarbWorldNorm',
        blankVMin:1 - 1 / rows, theme:'harbour', low,
      }))
      .replace('#include <normal_fragment_maps>',URR_NORMAL_BUMP_CHUNK)
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor = clamp(vPbr.x + urrRoughDelta, 0.06, 0.98);')
      .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor = vPbr.y;');
  };
  material.addEventListener('dispose',releaseAtlas);
  const mesh=new THREE.Mesh(data.geometry,material);
  // The shared atlas is released by the material, never disposed directly by group cleanup.
  mesh.userData.disposeMaterial=true;
  mesh.name='harbour';
  return mesh;
}

function crane(h:Harbour,raised:boolean,omitTrolley=false) {
  const orange=0xd94a27, tip=raised?32:55, lift=raised?37:0;
  for (const side of [-1,1]) {
    const x=side*6;
    for (const z of [-8,8]) {
      h.box(x,(2+GROUND_Y)/2,z,3,2-GROUND_Y,5,steel);
      h.beam([x,2,z],[x,26,z*0.6],1.55,orange);
      h.beam([x,11,z*0.8],[x,24,0],0.58,orange);
      h.beam([x,26,z*0.6],[x,45,3],1,orange);
    }
    h.box(x,11,0,1,1,15,orange);
    h.box(x,26,-8,1.4,2,34,orange);
    h.beam([x,26,8],[x,26+lift,tip],1.25,orange);
    h.beam([x,45,3],[x,27,-23],0.32,steel);
    h.beam([x,45,3],[x,27+lift,tip],0.28,steel);
    h.beam([x,45,3],[x,27+lift*0.55,8+(tip-8)*0.55],0.22,steel);
    h.box(0,11,side*6.4,13,1.3,1.3,orange);
  }
  h.box(0,45,3,14,1.8,2,orange);
  h.box(0,28,-18,14,5,10,white);
  h.box(0,26+lift,tip,14,1.6,1.5,orange);
  h.box(0,26,7,14,2,3,orange);
  h.box(0,23.8,7,4,2.5,3.5,glass);
  if (!omitTrolley || raised) {
    h.box(0,25,-2,13,2,4,yellow);
    for (const x of [-4,4]) h.box(x,21,-2,0.14,7,0.14,steel);
    h.box(0,17.5,-2,11,0.8,2.6,yellow);
  }
}

export function craneTrolleyGeometry() {
  const h=new Harbour();
  h.box(0,0,0,13,2,4,yellow);
  for (const x of [-4,4]) h.box(x,-4,0,0.14,7,0.14,steel);
  h.box(0,-7.5,0,11,0.8,2.6,yellow);
  // Suspended ISO shipping container load locked beneath the spreader
  h.box(0,-9.2,0,11.6,2.58,2.48,teal);
  for (const x of [-5.2,5.2]) h.box(x,-9.2,0,0.2,2.62,2.52,steel);
  return h.finish().geometry;
}

function freight(h:Harbour,a:DocksArea,splitDynamic=false) {
  for (const [x,z,rows,heights] of a.blocks) {
    h.at(x,z);
    // Concrete stacking pad: containers rest on its top (y = 0.01) instead of hovering over open ground.
    const padW=2.8*(rows-1)+3.3, padD=12.4*(heights.length-1)+12.8;
    h.box(1.4*(rows-1),(0.01+GROUND_Y)/2,6.2*(heights.length-1),padW,0.01-GROUND_Y,padD,apron);
    for (let r=0;r<rows;r++) heights.forEach((height,i)=>{
      const u=2.8*r,v=12.4*i;
      for (let j=0;j<height;j++) {
        const y=1.3+j*2.6,c=cargo[Math.abs(x+3*i+j+2*r)%4];
        h.box(u,y,v,2.48,2.58,12,c);
        if (r===0 || r===rows-1) {
          const side=r===0?-1:1;
          h.panel(u+side*1.25,y,v,11.96,2.56,'cargo',c,side*Math.PI/2);
        }
        if (i===0 || j>=heights[i-1]) {
          for (const dx of [-0.85,-0.16,0.16,0.85]) h.box(u+dx,y,v-6.04,0.065,2.4,0.07,zinc);
          h.box(u,y+1.13,v-6.04,2.45,0.13,0.1,steel);
        }
      }
    });
  }
  for (const [x,z,yaw,raised] of a.cranes) {
    h.at(x,z,yaw);
    crane(h,raised,splitDynamic);
  }
  for (const [x,z,w,d,yaw,floors,use] of a.lots) {
    // The second warehouse is the open workshop emitted by streetCulture.
    if (x===a.lots[1]?.[0] && z===a.lots[1]?.[1]) continue;
    const height=floors*FLOOR, front=d/2;
    h.at(x,z,yaw);
    h.box(0,(height+GROUND_Y)/2,0,w,height-GROUND_Y,d,use==='office'?white:zinc);
    h.box(0,height,0,w+1,0.55,d+1,steel);
    h.box(0,height-0.8,front,w,1,0.4,teal);
    if (use==='office') {
      for (let i=0;i<floors;i++) h.box(0,2+i*FLOOR,0,w+0.1,1.55,d+0.1,glass);
      h.panel(0,5,front+0.1,15,2,'PORT OFFICE');
      continue;
    }
    const bays=Math.floor(w/10);
    for (let i=0;i<bays;i++) {
      const u=w*((i+0.5)/bays-0.5);
      if(use==='warehouse' && floors>=3 && i%2===0) {
        // Retractable cargo handlers on an overhead rail, inside the loading apron.
        h.box(u,6.7,front+.36,9,.48,.8,rust);
        h.box(u-1,6.4,front+.81,1.2,.62,.72,steel);
        h.beam([u-1,6.3,front+1],[u+1.3,5.93,front+1.12],.46,0xff741c);
        h.beam([u+1.3,5.93,front+1.12],[u+.5,4.44,front+1.24],.34,0xff741c);
        h.cylinder(u+.5,4.36,front+1.24,.62,.41,steel);
        h.box(u+.5,4.05,front+1.24,2.7,.23,.52,rust);
        for(const side of [-1,1]) h.box(u+.5+side*1.26,3.81,front+1.24,.18,.52,.48,yellow);
      }
      h.panel(u,2.5,front+0.05,6,5,'shutter',0x8a969e);
      h.panel(u+4,3.6,front+0.06,2,2,String(i+1).padStart(2,'0'));
      h.box(u,5.1,front+0.45,6.5,0.22,1,steel);
      if (floors>2) h.box(u,height-2.4,front,8,1.4,0.2,glass);
      for (const side of [-1,1]) h.cylinder(u+side*3.4,0.6,front+0.7,0.3,1.2,yellow);
    }
  }
  h.at(...a.gate);
  for (const x of [-8,8]) h.box(x,(8+GROUND_Y)/2,0,1,8-GROUND_Y,1,steel);
  h.box(0,7.7,0,17,2.7,1,zinc);
  h.panel(0,7.7,0.55,16,2.55,'KUROSHIO   /   07');
  h.box(-6,1,0,1,2,1,yellow);
  for (let i=0;i<14;i++) h.box(-5.5+i,1.5,0.6,1,0.3,0.2,i%2?white:rust);
  for (const [x,z,len,yaw] of a.fences) {
    h.at(x,z,yaw);
    const n=Math.ceil(len/5);
    for (let i=0;i<=n;i++) {
      const u=len*(i/n-0.5);
      h.box(u,(2.9+GROUND_Y)/2,0,0.1,2.9-GROUND_Y,0.1,steel);
      if (i<n) h.panel(u+len/(2*n),1.36,0,len/n,2.7,'mesh');
    }
    h.box(0,2.7,0,len,0.1,0.1,steel);
  }
  for (const [x,z] of a.towers) {
    h.at(x,z);
    h.cylinder(0,(20+GROUND_Y)/2,0,0.42,20-GROUND_Y,steel);
    h.box(0,20,0,5.3,2.6,0.4,steel);
    for (const u of [-1.8,-0.6,0.6,1.8]) for (const y of [19.4,20.6]) h.box(u,y,0,1,1,0.6,white);
  }
}

function pier(h:Harbour,out:CityBatches,a:DocksArea) {
  const [x,z]=a.lighthouse;
  h.at(x,z);
  h.cylinder(0,2,0,9,4,steel);
  for (let i=0;i<5;i++) h.cylinder(0,7+i*6,0,7-i*0.6,6,i===3?rust:white);
  h.cylinder(0,34.4,0,7,0.8,steel);
  for (const u of [-1.55,1.55]) for (const v of [-1.55,1.55]) h.box(u,36.4,v,0.2,3.2,0.2,steel);
  h.cylinder(0,35.25,0,4,0.9,glass);
  h.cylinder(0,38.4,0,5.8,0.8,rust);
  h.cylinder(0,39.4,0,4,1.2,rust);
  h.cylinder(0,41,0,0.26,3,steel);
  out.glow.push({x,y:36.6,z,yaw:0,sx:3.5,sy:1.6,sz:3.5,color:glow(0xffdf94,4)});
  for (let i=0;i<16;i++) {
    const p=tau*i/16,u=3.35*Math.cos(p),v=3.35*Math.sin(p);
    h.box(u,35.4,v,0.09,1.2,0.09,steel);
    h.beam([u,36,v],[3.35*Math.cos(p+tau/16),36,3.35*Math.sin(p+tau/16)],0.09,steel);
  }
  for (const [qx,qz,count,yaw] of a.quay) {
    h.at(qx,qz,yaw);
    for(let i=0;i<count;i++) {
      const u=11*i;
      h.cylinder(u,0.45,0,0.65,0.9,yellow);
      h.cylinder(u,0.9,0,0.95,0.2,steel);
      for(let k=0;k<8;k++) {
        const p=k*tau/8,q=p+tau/8;
        h.beam([u+1+0.36*Math.cos(p),0.4+0.36*Math.sin(p),0],
          [u+1+0.36*Math.cos(q),0.4+0.36*Math.sin(q),0],0.1,steel);
      }
      if(i%4===1) for(let j=0;j<5;j++) {
        for(const dx of [3,4]) h.box(u+dx,j*0.25+0.09,0,0.2,0.18,1.5,0x926b4b);
        for(let k=0;k<5;k++) h.box(u+3.5,j*0.25+0.21,k*0.32-0.64,1.6,0.08,0.26,0xc79967);
      }
    }
  }
}

function wheel(h:Harbour,[x,z,yaw,r]:WaterfrontArea['wheel'],omitRotor=false) {
  const y=r+7;
  h.at(x,z);
  h.box(0,-0.5,-14,44,1.3,38,zinc);
  for (const u of [-19,0,19]) for(const v of [-28,0]) h.cylinder(u,-2,v,1.5,3,steel);
  h.at(x,z,yaw);
  h.box(0,0.4,0,36,0.7,18,white);
  for (const side of [-1,1]) {
    for (const u of [-16,16]) h.beam([u,0,side*7],[0,y,side*3],2.1,coral);
    h.box(0,y,side*3,6,6,2,teal);
  }
  h.box(0,y,0,4,4,10,white);
  if (omitRotor) return;
  const point=(i:number,radius:number,v:number):Point=>[radius*Math.cos(i*tau/40),y+radius*Math.sin(i*tau/40),v];
  for (let i=0;i<40;i++) {
    for (const v of [-1.6,1.6]) {
      h.beam(point(i,r,v),point(i+1,r,v),0.85,white);
      h.beam(point(i,r-3,v),point(i+1,r-3,v),0.46,coral);
      h.beam(point(i,r,v),point(i+1,r-3,v),0.38,white);
      if (i%2===0) h.beam([0,y,v],point(i,r,v),0.3,white);
    }
    if (i%2) continue;
    const [u,b]=point(i,r,0), c=pastel[(i/2)%5];
    h.box(u,b,0,0.7,0.7,4.8,steel);
    h.box(u,b-0.8,0,0.5,1.6,0.5,steel);
    h.box(u,b-1.6,0,4.1,0.7,4.3,c);
    h.box(u,b-2.8,0,3.7,1.8,4,glass);
    h.box(u,b-4,0,4,1.3,4.2,c);
    for(const dx of [-1.6,1.6]) h.box(u+dx,b-2.8,0,0.22,2,4.1,white);
  }
}

export function wheelDynamicGeometries(r:number) {
  const rotorH=new Harbour();
  const pt=(i:number,radius:number,v:number):Point=>[radius*Math.cos(i*tau/40),radius*Math.sin(i*tau/40),v];
  for (let i=0;i<40;i++) {
    for (const v of [-1.6,1.6]) {
      rotorH.beam(pt(i,r,v),pt(i+1,r,v),0.85,white);
      rotorH.beam(pt(i,r-3,v),pt(i+1,r-3,v),0.46,coral);
      rotorH.beam(pt(i,r,v),pt(i+1,r-3,v),0.38,white);
      if (i%2===0) rotorH.beam([0,0,v],pt(i,r,v),0.3,white);
    }
    if (i%2===0) {
      const [u,b]=pt(i,r,0);
      rotorH.box(u,b,0,0.7,0.7,4.8,steel);
    }
  }
  const frameH=new Harbour();
  frameH.box(0,-0.8,0,0.5,1.6,0.5,steel);
  frameH.box(0,-2.8,0,3.7,1.8,4,glass);
  for(const dx of [-1.6,1.6]) frameH.box(dx,-2.8,0,0.22,2,4.1,white);
  const shellH=new Harbour();
  shellH.box(0,-1.6,0,4.1,0.7,4.3,0xffffff);
  shellH.box(0,-4,0,4,1.3,4.2,0xffffff);
  return {
    rotor: rotorH.finish().geometry,
    gondolaFrame: frameH.finish().geometry,
    gondolaShell: shellH.finish().geometry,
  };
}

function marinaHotel(h:Harbour,w:number,d:number,floors:number) {
  const gold=0xeab453;
  for(let i=0;i<floors;i++) {
    const y=i*FLOOR, width=w-1-i*1.7, depth=d-1.6-i*.92;
    h.box(0,y+FLOOR/2,-.6,width,FLOOR,depth,0x197e88);
    for(const side of [-1,1]){
      const x=side*(width/2-.5);
      h.cylinder(x,y+FLOOR/2,depth/2-1,1.84,FLOOR,0x51bac4);
      for(let j=0;j<4;j++) h.box(x,y+1.54,-depth*.35+j*2.6,1.16,3,.12,gold);
    }
    h.box(0,y+FLOOR-.21,-.54,width+.79,.41,depth+.9,white);
    h.box(0,y+FLOOR-.14,depth/2-.05,width+.8,.13,.14,gold);
    for(let j=-3;j<=3;j++) h.box(j*width/8,y+1.51,depth/2-.57,.14,3,.12,gold);
  }
  h.box(0,2.96,d/2-.9,w-.21,.29,1.54,gold);
}

function seaside(h:Harbour,a:WaterfrontArea) {
  const used=new Set<string>();
  a.lots.forEach(([x,z,w,d,yaw,floors,use],i)=>{
    const height=floors*FLOOR, front=d/2, accent=[teal,coral,0x32739a,0xeaaa3c][i%4];
    h.at(x,z,yaw);
    if(x===-50 && use==='hotel') {
      marinaHotel(h,w,d,floors);
      used.add(shopName((i*.317)%1,used));
      return;
    }
    h.box(0,height/2,0,w,height,d,[0xdce2ea,0xc9c4ba,0xa8b4c2,0xb8c0ca][i%4]);
    h.box(0,height,0,w+1,0.48,d+1,white);
    h.box(0,1.48,front,w-1,2.94,0.18,glass);
    const bays=Math.floor(w/4);
    for(let j=0;j<bays;j++) {
      const u=w*((j+0.5)/bays-0.5);
      h.box(u-w/(2*bays),1.55,front+0.18,0.3,3.1,0.45,white);
      for(let k=1;k<floors;k++) {
        const y=k*FLOOR;
        h.box(u,y+1.3,front,2.9,2.45,0.22,glass);
        h.box(u,y+1.3,front+0.14,0.12,2.5,0.1,white);
        const width=use==='hotel'?w/bays:3.55;
        h.box(u,y,front+0.72,width,0.26,1.64,white);
        h.box(u,y+0.58,front+1.45,width,0.85,0.12,0x9dc6c9);
        h.box(u,y+1,front+1.45,width,0.1,0.14,accent);
      }
    }
    for(const side of [-1,1]) for(let k=1;k<floors;k++) {
      h.box(side*w/2,k*FLOOR+1.55,0,0.12,1.45,d-3,glass);
    }
    for(let j=0;j<25;j++) {
      const u=w*((j+0.5)/25-0.5),c=j%2?white:accent;
      h.box(u,2.87,front+1.2,w/25,0.16,2.4,c);
      h.box(u,2.65,front+2.35,w/25,0.39,0.12,c);
    }
    if (use!=='apartments') {
      const name=shopName((i*0.317)%1,used);
      used.add(name);
      h.box(0,3.7,front+1.73,10,1.55,0.2,white);
      h.panel(0,3.7,front+1.85,9.8,1.45,name+' '+use.toUpperCase());
    }
  });
}

function walk(h:Harbour,out:CityBatches,a:WaterfrontArea) {
  for(const [x,z,count,yaw] of a.runs) {
    h.at(x,z,yaw);
    h.box(count*6,0,0,count*12,0.4,7,0x9e8264);
    h.box(count*6,0.75,3.3,count*12,0.1,0.1,steel);
    h.box(count*6,1.36,3.3,count*12,0.1,0.1,white);
    for(let i=0;i<count;i++) {
      const u=12*i+2;
      h.cylinder(u,-1.5,2.7,0.6,3,steel);
      for(let k=0;k<4;k++) h.box(u-2+3*k,0.8,3.3,0.1,1.2,0.1,steel);
      // Shinkai's near-road promenade has larger fan shelters and planted seats.
      // On the first boardwalk keep the marina sightline open between the two palms.
      if (count <= 2 || i === 1 || i === 7) {
        emitPalmTree(out,x+u*Math.cos(yaw),0.2,z-u*Math.sin(yaw),yaw,1.15+i%3*0.1);
      }
      if (count > 2 && i < 6) continue;
      h.box(u+3,0.72,1,2.6,0.15,0.65,0x995737);
      h.box(u+3,1.12,0.7,2.6,0.48,0.12,0x995737);
      for(const dx of [2,4]) h.box(u+dx,0.55,0.84,0.13,0.7,0.58,steel);
      if(i%3!==2) {
        h.cylinder(u+7,1.65,0,0.1,2.9,white);
        h.cylinder(u+7,1,0,1.7,0.13,white);
        h.parasol(u+7,i%2?coral:teal);
      } else for(let k=0;k<5;k++) {
        const b=u+6+k*0.55;
        for(const v of [-0.5,0.5]) h.box(b,0.65,v,0.07,0.9,0.07,steel);
        h.box(b,1.1,0,0.07,0.07,1.07,steel);
      }
    }
  }
}

function addBoat(h:Harbour,x:number,z:number,yaw:number,y:number,sail:boolean) {
  h.at(x,z,yaw);
  h.box(0,y+0.15,0,3.1,1.25,8,white);
  h.box(0,y+0.15,4.05,2.2,1.24,2.2,white,Math.PI/4);
  h.box(0,y+0.26,0,3.15,0.26,7.98,teal);
  h.box(0,y+1.06,0,2.6,0.68,4.2,white);
  h.box(0,y+1.76,0,2.4,0.75,3.5,glass);
  h.box(0,y+2.2,0,2.7,0.18,3.9,white);
  if(!sail) return;
  h.cylinder(0,y+8,0,0.14,12,steel);
  h.sail(y);
}

export function boatGeometries() {
  const motorH=new Harbour();
  addBoat(motorH,0,0,0,0,false);
  const sailH=new Harbour();
  addBoat(sailH,0,0,0,0,true);
  return { motor: motorH.finish().geometry, sail: sailH.finish().geometry };
}

function marina(h:Harbour,a:WaterfrontArea,y:number,omitBoats=false) {
  const [x,z,n]=a.marina;
  h.at(x,z);
  h.box(0,y+0.6,0,16*n,0.55,2,0xb78e69);
  h.box(0,y+0.6,-8,2,0.55,14,0xb78e69);
  for(let i=0;i<n;i++) {
    const u=x+16*(i-(n-1)/2);
    h.at(u,z);
    h.box(0,y+0.6,6,1.6,0.55,11,0xb78e69);
    if (!omitBoats) {
      for(const side of [-1,1]) addBoat(h,u+side*3,z+6,Math.PI,y,i%2===0 && side===1);
    }
  }
  if (!omitBoats) for(const [u,v,yaw] of a.sails) addBoat(h,u,v,yaw,y,true);
}

export function harbourGeometry(out:CityBatches,docks?:DocksArea,waterfront?:WaterfrontArea,waterY=-1.8,splitDynamic=false) {
  const h=new Harbour();
  if (docks) {
    freight(h,docks,splitDynamic);
    pier(h,out,docks);
  }
  if (waterfront) {
    wheel(h,waterfront.wheel,splitDynamic);
    seaside(h,waterfront);
    walk(h,out,waterfront);
    marina(h,waterfront,waterY,splitDynamic);
  }
  return h.finish();
}
