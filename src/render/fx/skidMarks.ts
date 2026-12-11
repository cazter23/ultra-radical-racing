import * as THREE from 'three';

const VERT = /* glsl */ `
attribute float aBirth;
attribute float aAlpha;
attribute float aEdge;
uniform float uTime;
uniform float uLife;
varying float vAlpha;
varying float vEdge;
#include <fog_pars_vertex>
void main() {
  float age = uTime - aBirth;
  vAlpha = aAlpha * (1.0 - smoothstep(uLife * 0.55, uLife, age));
  vEdge = aEdge;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vAlpha;
varying float vEdge;
#include <fog_pars_fragment>
void main() {
  float e = abs(vEdge * 2.0 - 1.0);
  float a = vAlpha * uOpacity * (1.0 - e * e * e * e);
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColor, a);
  #include <fog_fragment>
}`;

/** One wheel's open trail: the last edge pair written, so the next quad joins it. */
export interface SkidTrail {
  active: boolean;
  lx: number; ly: number; lz: number; // left edge
  rx: number; ry: number; rz: number; // right edge
  cx: number; cz: number; // centre, for the spacing check
  alpha: number;
}

export const newSkidTrail = (): SkidTrail => ({ active: false, lx: 0, ly: 0, lz: 0, rx: 0, ry: 0, rz: 0, cx: 0, cz: 0, alpha: 0 });

/**
 * Ring buffer of tyre-mark quads in one mesh. Each quad has its own four vertices so trails can
 * start and stop anywhere; a quad joins the previous edge pair of its trail. Marks fade with age in
 * the shader, so the CPU only writes new quads.
 */
export class SkidMarks {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.BufferGeometry();
  private readonly mat: THREE.ShaderMaterial;
  private readonly pos: THREE.BufferAttribute;
  private readonly birth: THREE.BufferAttribute;
  private readonly alphaAttr: THREE.BufferAttribute;
  private next = 0;
  private dirty = false;
  time = 0;

  constructor(readonly capacity: number) {
    const v = capacity * 4;
    this.pos = new THREE.BufferAttribute(new Float32Array(v * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.birth = new THREE.BufferAttribute(new Float32Array(v).fill(-1e6), 1).setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr = new THREE.BufferAttribute(new Float32Array(v), 1).setUsage(THREE.DynamicDrawUsage);
    const edge = new Float32Array(v);
    const index = new Uint32Array(capacity * 6);
    for (let q = 0; q < capacity; q++) {
      const b = q * 4; // 0 prev-left, 1 prev-right, 2 new-left, 3 new-right
      edge[b] = 0; edge[b + 1] = 1; edge[b + 2] = 0; edge[b + 3] = 1;
      index.set([b, b + 2, b + 1, b + 1, b + 2, b + 3], q * 6);
    }
    this.geo.setAttribute('position', this.pos);
    this.geo.setAttribute('aBirth', this.birth);
    this.geo.setAttribute('aAlpha', this.alphaAttr);
    this.geo.setAttribute('aEdge', new THREE.BufferAttribute(edge, 1));
    this.geo.setIndex(new THREE.BufferAttribute(index, 1));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uTime: { value: 0 }, uLife: { value: 20 }, uColor: { value: new THREE.Color(0.018, 0.019, 0.022) }, uOpacity: { value: 0.6 },
      }]),
      transparent: true,
      depthWrite: false,
      fog: true,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  /**
   * Extends `trail` to a new centre point. `px, pz` is the unit sideways direction; `y` the mark
   * height. The first point of a trail only records its edges.
   */
  extend(trail: SkidTrail, x: number, y: number, z: number, px: number, pz: number, halfWidth: number, alpha: number) {
    const lx = x - px * halfWidth, lz = z - pz * halfWidth;
    const rx = x + px * halfWidth, rz = z + pz * halfWidth;
    if (trail.active) {
      const b = this.next * 4;
      this.next = (this.next + 1) % this.capacity;
      const p = this.pos;
      p.setXYZ(b, trail.lx, trail.ly, trail.lz);
      p.setXYZ(b + 1, trail.rx, trail.ry, trail.rz);
      p.setXYZ(b + 2, lx, y, lz);
      p.setXYZ(b + 3, rx, y, rz);
      for (let k = 0; k < 4; k++) this.birth.setX(b + k, this.time);
      this.alphaAttr.setX(b, trail.alpha);
      this.alphaAttr.setX(b + 1, trail.alpha);
      this.alphaAttr.setX(b + 2, alpha);
      this.alphaAttr.setX(b + 3, alpha);
      this.dirty = true;
    }
    trail.active = true;
    trail.lx = lx; trail.ly = y; trail.lz = lz;
    trail.rx = rx; trail.ry = y; trail.rz = rz;
    trail.cx = x; trail.cz = z;
    trail.alpha = alpha;
  }

  update(dt: number, life: number, opacity: number) {
    this.time += dt;
    const u = this.mat.uniforms;
    u.uTime.value = this.time;
    u.uLife.value = life;
    u.uOpacity.value = opacity;
    if (this.dirty) {
      this.pos.needsUpdate = true;
      this.birth.needsUpdate = true;
      this.alphaAttr.needsUpdate = true;
      this.dirty = false;
    }
  }

  /** Removes every mark (race restart). */
  clear() {
    (this.birth.array as Float32Array).fill(-1e6);
    this.birth.needsUpdate = true;
    this.next = 0;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
  }
}
