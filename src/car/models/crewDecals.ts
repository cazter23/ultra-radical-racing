import * as THREE from 'three';
import type { CrewDefinition } from '../crews';
import type { Parts } from './kit';
import { CAR_MODEL_META, hasCarModelMeta, type DecalPanelRow } from './modelMeta';

// Original five-column signage alphabet. Each digit is one horizontal scanline
// in base 32. Rasterising here keeps the actual graphics identical in Node.
const glyph: Record<string,string> = {
  '0':'ehjlphe','1':'4c4444e','2':'eh1248v','3':'u11e11u','4':'26aiv22',
  '5':'vggu11u','6':'egguhhe','7':'v124888','8':'ehhehhe','9':'ehhf11e',
  A:'ehhvhhh', B:'uhhuhhu', C:'fgggggf', D:'uhhhhhu', E:'vgguggv',
  F:'vgguggg', G:'fggnhhf', H:'hhhvhhh', I:'e44444e', J:'7111hhe', K:'hikokih',
  L:'ggggggv', M:'hrllhhh', N:'hpljhhh', O:'ehhhhhe', P:'uhhuggg', Q:'ehhhlid',
  R:'uhhukih', S:'fgge11u', T:'v444444', U:'hhhhhhe', V:'hhhhha4',
  W:'hhhllla', X:'hha4ahh', Y:'hha4444', Z:'v1248gv', '/':'112448g', '-':'000v000',
};

const cache = new Map<string,THREE.DataTexture>();

export function hasDecalPanel(modelId: string): boolean {
  return hasCarModelMeta(modelId);
}
export function hasPlateCode(modelId: string): boolean {
  return hasCarModelMeta(modelId);
}
/** An unlisted model gets its initials (e.g. 'neo-coupe' -> 'NC') and the hero coupe's panel layout. */
function codeFor(id:string) {
  if (hasCarModelMeta(id)) return CAR_MODEL_META[id].plateCode;
  return id.split(/[^a-z0-9]+/i).map(w=>w[0]?.toUpperCase() ?? '').filter(c=>glyph[c]).join('').slice(0,3);
}
const panelsFor = (id:string): DecalPanelRow => {
  return hasCarModelMeta(id) ? CAR_MODEL_META[id].decalPanel : CAR_MODEL_META['arcade-coupe'].decalPanel;
};

// Raised lettering on the stock plate shares the carbon draw call. Merge
// horizontal runs so even the longest model code only needs a few bars.
export function plateCode(parts:Parts,id:string) {
  const code=codeFor(id);
  const plate=parts.chrome.find(g=>g.userData.rearPlate);
  if(!plate || !code) return;
  plate.computeBoundingBox();
  const center=plate.boundingBox!.getCenter(new THREE.Vector3());
  for(let i=0;i<code.length;i++) for(let j=0;j<7;j++) {
    const rows=glyph[code[i]];
    if(!rows) break;
    const row=parseInt(rows[j],32);
    for(let k=0;k<5;k++){
      if(!(row&(16>>k))) continue;
      const first=k;
      while(k<4 && row&(16>>(k+1))) k++;
      const x=((code.length-1)*3+2-i*6-(k+first)/2)*.014;
      parts.dark.push(new THREE.BoxGeometry(.014*(k-first+1),.012,.004)
        .translate(x,center.y+(3-j)*.012,center.z-.006));
    }
  }
}

export function crewAtlas(c:CrewDefinition) {
  const cached=cache.get(c.id);
  if(cached) return cached;
  const size=1024, pixels=new Uint8Array(size*size*4);
  const {primary,accent,ink}=c;
  const apex=c.id==='apex', red=c.id==='redshift', kuro=c.id==='kurogane', wangan=c.id==='wangan', volt=c.id==='voltage';
  function rect(x:number,y:number,w:number,h:number,color:number) {
    const end=Math.min(size,Math.round(x+w)), bottom=Math.min(size,Math.round(y+h));
    for(let j=Math.max(0,Math.round(y));j<bottom;j++)
      for(let i=Math.max(0,Math.round(x));i<end;i++) {
        const k=(j*size+i)*4;
        pixels[k]=color>>16; pixels[k+1]=(color>>8)&255; pixels[k+2]=color&255; pixels[k+3]=255;
      }
  }
  function label(s:string,x:number,y:number,w:number,h:number,color:number) {
    const dx=w/(s.length*6-1), dy=h/7;
    const padX=Math.max(0.22,dx*0.14), padY=Math.max(0.22,dy*0.12);
    for(let i=0;i<s.length;i++) {
      const rows=glyph[s[i]];
      if(!rows) continue;
      for(let j=0;j<7;j++) {
        const offset=red?(6-j)*dx*0.21:apex?(6-j)*dx*0.12:j===3?dx*0.48:0;
        const rowBits=parseInt(rows[j],32);
        for(let k=0;k<5;k++){
          if(!(rowBits&(16>>k))) continue;
          let runEnd=k;
          while(runEnd<4 && (rowBits&(16>>(runEnd+1)))) runEnd++;
          rect(x+(i*6+k)*dx+offset,y+j*dy,dx*(runEnd-k+1)+padX,dy+padY,color);
          k=runEnd;
        }
      }
    }
  }
  function crest(x:number,y:number,w:number,h:number) {
    if(apex) {
      for(let i=0;i<h;i++) for(const side of [-1,1])
        rect(x+w*0.38+side*i/h*w*0.37,y+i,w*0.23,1,i<h*0.28?accent:primary);
    } else if(red) {
      for(let i=0;i<3;i++) for(let j=0;j<h*(0.58+i*0.2);j++)
        rect(x+w*(i*0.26+j/h*0.2),y+h-1-j,w*0.21,1,i===2?accent:primary);
    } else if(kuro) {
      for(let i=0;i<h;i++) {
        const half=Math.abs(i-h*0.5)/h;
        rect(x+w*(0.12+half*0.55),y+i,w*0.24,1,primary);
        rect(x+w*(0.52-half*0.35),y+i,w*0.18,1,accent);
      }
    } else if(wangan) {
      for(let i=0;i<3;i++) {
        rect(x+w*0.05,y+h*(0.14+i*0.3),w*(0.9-i*0.16),h*0.17,i===1?accent:primary);
      }
    } else if(volt) {
      for(let i=0;i<h;i++) {
        const zig=i<h*0.5?(0.55-i/h*0.65):(0.68-(i/h-0.5)*0.8);
        rect(x+w*zig,y+i,w*0.26,1,i<h*0.5?primary:accent);
      }
    } else {
      for(let i=0;i<16;i++) if(0xb7ed&(1<<i))
        rect(x+i%4*w/4,y+Math.floor(i/4)*h/4,w*0.22,h*0.22,i%3?primary:accent);
    }
  }
  // First half is the top-down wrap. DataTexture rows run rear to nose.
  if(apex) {
    rect(298,0,182,512,ink); rect(318,0,86,512,primary);
    rect(433,0,28,512,accent); rect(720,0,12,512,accent);
    for(let i=0;i<62;i++) rect(462,i*8,i%5?9:29,2,primary);
    for(let i=0;i<512;i++) for(const side of [-1,1]){
      const u=(i*2)%410;
      rect(465+side*(380+u),i,92,1,accent);
    }
  } else if(red) {
    for(let i=0;i<512;i++) for(const side of [-1,1]){
      const x=512+side*((i*2.7)%550)-112;
      rect(x,i,224,1,ink); rect(x+14,i,156,1,primary);
      rect(x+182,i,20,1,accent);
      for(let k=0;k<12;k++) rect(x+14+k*12,i,12,1,primary+k*0x0800-k*3);
    }
  } else if(kuro) {
    // Kurogane Touge Syndicate: asymmetric gold/amber ridge chevrons with dark ink border.
    for(let i=0;i<512;i++) {
      const band=Math.abs(((i*1.6)%320)-160);
      rect(180+band*1.2,i,108,1,ink);
      rect(194+band*1.2,i,64,1,primary);
      rect(264+band*1.2,i,16,1,accent);
    }
    rect(680,0,18,512,accent);
    rect(704,0,8,512,primary);
  } else if(wangan) {
    // Wangan//X Express Club: sleek twin highway speed rails down the centerline and flanks.
    rect(412,0,200,512,ink);
    rect(428,0,66,512,primary);
    rect(530,0,66,512,primary);
    rect(504,0,16,512,accent);
    for(let i=0;i<32;i++) {
      rect(140,i*16,28,8,accent);
      rect(856,i*16,28,8,accent);
    }
  } else if(volt) {
    // Volt//09 Dock Works: industrial hazard slashes and neon voltage bus bars.
    for(let i=0;i<512;i++) {
      const x=(i*2)%220;
      if(x<96) {
        rect(220+x,i,42,1,ink);
        rect(228+x,i,24,1,primary);
      }
      if(x>110 && x<180) {
        rect(640+x-110,i,28,1,accent);
      }
    }
    rect(496,0,32,512,ink);
    rect(504,0,16,512,primary);
  } else {
    for(let i=0;i<32;i++) for(let j=0;j<32;j++){
      if((i*7+j*3)%17<5) rect(i*32,j*16,32,16,(i+j)%3?primary:ink);
    }
    for(let i=0;i<6;i++){
      const x=160+i*113, y=65+i*56;
      rect(x,0,6,y,accent); rect(x,y,74,3,accent); rect(x+68,y-3,12,9,accent);
    }
  }
  rect(417,415,190,70,ink); crest(438,421,148,57);
  // Two door-number variants share the rest of the same atlas.
  for(let i=0;i<2;i++){
    const y=512+i*128;
    for(let j=0;j<116;j++) {
      const cut=apex?Math.max(0,j-93):red?(116-j)*.28:Math.floor(j/13)%3*7;
      rect(8+cut,y+6+j,1008-cut,1,ink);
    }
    rect(red?42:10,y+6,red?970:1004,5,accent);
    crest(28,y+21,122,88);
    label(c.name,173,y+21,490,54,red?0xfff3de:primary);
    label(c.sponsors.join(' / '),177,y+89,462,21,accent);
    rect(705,y+12,302,104,accent);
    label(c.numbers[i]??c.numbers[0],736,y+24,219,78,ink);
    if(red) {
      rect(160,y+45,532,4,ink);
      for(let j=0;j<100;j++) rect(690-j*.44,y+13+j,22,1,primary);
    } else if(!apex) {
      for(let j=0;j<6;j++) rect(675+j%2*15,y+16+j*11,25,7,j%2?primary:accent);
    }
    for(let j=0;j<9;j++) rect(646+j*6,y+90,3,18-j%3*4,primary);
  }
  for(const y of [768,832,896,960]) {
    rect(8,y+3,1008,58,ink);
    rect(8,y+3,12,58,accent); rect(1004,y+3,12,58,accent);
  }
  label(c.name,160,778,690,43,red?0xfff3de:primary);
  label(c.sponsors.join(' / '),132,846,732,35,accent);
  crest(44,905,180,45); label(c.name,265,906,680,43,red?0xfff3de:primary);
  label(c.sponsors[0],60,975,362,32,accent);
  label(c.name,626,975,326,32,red?0xfff3de:primary);
  const map=new THREE.DataTexture(pixels,size,size);
  map.colorSpace=THREE.SRGBColorSpace;
  map.magFilter=THREE.LinearFilter;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.generateMipmaps=true;
  map.anisotropy=4;
  map.userData.appLifetime=true;
  map.needsUpdate=true;
  cache.set(c.id,map);
  return map;
}

// Project onto the actual panels before rake, suspension and body roll.
// Each print uses local XY in [0,1] and an atlas row in Z. Side text reads
// left to right from either side of the car, whose nose is local +Z.
export function mapPanels(parts:Parts,id:string) {
  const [door,width,lower,height,roof,length,quarter]=panelsFor(id);
  for(const group of [parts.paint,parts.dark]) for(const g of group) {
    const p=g.attributes.position, uv=g.attributes.uv;
    const coord=new THREE.BufferAttribute(new Float32Array(p.count*3),3);
    const kind=g.userData.panel;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
      const side=Math.sign(x);
      if(kind==='shell'){
        // Resolve boundaries in the fragment shader across long door triangles.
        coord.setXYZ(i,0.5-side*(z-door)/width,1-(y-lower)/height,1);
      } else if(kind==='roof'){
        coord.setXYZ(i,0.5-x/0.87,0.5-(z-roof)/Math.min(.22,length*.3),2);
      } else if(kind==='brow'){
        coord.setXYZ(i,1-uv.getX(i),uv.getY(i),3);
      } else if(kind==='sill'){
        coord.setXYZ(i,0.5-side*z/1.78,0.5-(y-0.306)/0.092,4);
      } else if(kind==='bumper'){
        coord.setXYZ(i,0.5-x/1.72,0.5-(y-0.543)/0.117,5);
      }
    }
    g.setAttribute('printCoord',coord);
  }
  return quarter;
}

export function applyGraphics(mat:THREE.MeshStandardMaterial,map:THREE.DataTexture,
  alt:boolean,quarter:number,carbon:boolean) {
  const bound=mat.onBeforeCompile;
  mat.onBeforeCompile=(shader,renderer)=>{
    bound.call(mat,shader,renderer);
    shader.uniforms.crewMap={value:map};
    shader.uniforms.numberRow={value:alt?640:512};
    shader.uniforms.quarterY={value:quarter};
    shader.vertexShader='attribute vec3 printCoord; varying vec3 vPrint,vPanel;\n'+
      shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vPrint=printCoord;
        vPanel=position;
      `);
    shader.fragmentShader='uniform sampler2D crewMap; uniform float numberRow,quarterY; varying vec3 vPrint,vPanel;\n'+
      shader.fragmentShader.replace('#include <map_fragment>',`
        ${carbon?'':`vec4 wrapInk=texture2D(crewMap,vec2(vMapUv.x,vMapUv.y*.5));
          diffuseColor.rgb=mix(diffuseColor.rgb,wrapInk.rgb,wrapInk.a);`}
        vec2 panel=vPrint.xy;
        float kind=floor(vPrint.z+.5);
        float row=0.;
        float span=64.;
        if(kind==1. && abs(vPanel.x)>.79){
          row=numberRow;
          span=128.;
          if(vPanel.z < -1.89){
            panel=vec2(.5-sign(vPanel.x)*(vPanel.z+2.075)/.32,.5-(vPanel.y-quarterY)/.116);
            row=896.;
            span=64.;
          }
        }else if(kind==2.) row=896.;
        else if(kind==3.) row=768.;
        else if(kind==4.) row=832.;
        else if(kind==5.) row=960.;
        if(row>0. && all(greaterThanEqual(panel,vec2(0.))) && all(lessThanEqual(panel,vec2(1.)))){
          vec4 ink=texture2D(crewMap,vec2(panel.x,(row+panel.y*span)/1024.));
          diffuseColor.rgb=mix(diffuseColor.rgb,ink.rgb,ink.a);
          totalEmissiveRadiance+=ink.rgb*ink.a*.14;
        }
      `);
  };
  mat.customProgramCacheKey=()=>carbon?'crew-carbon-v2':'crew-paint-v2';
}
