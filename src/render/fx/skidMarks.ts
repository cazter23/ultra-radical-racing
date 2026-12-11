import * as THREE from 'three';
import { QuadRing } from './quadRing';

const VERT = /* glsl */ `
attribute float aBirth;
attribute float aAlpha;
attribute float aEdge;
uniform float uTime;
uniform float uLife; // s until a mark has faded; 0 = marks never fade
varying float vAlpha;
varying float vEdge;
varying vec2 vWorld;
#include <fog_pars_vertex>
void main() {
  float age = uTime - aBirth;
  float fade = uLife > 0.0 ? 1.0 - smoothstep(uLife * 0.55, uLife, age) : 1.0;
  vAlpha = aAlpha * fade;
  vEdge = aEdge;
  vWorld = position.xz + position.yy * 0.37;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

// All the look is procedural: soft edges, a darker core, faint longitudinal tread grooves and a
// little grain from a world-space hash, so no texture is loaded.
const FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uTread; // 0 = plain smear (wall scuffs), 1 = full tread grooves
varying float vAlpha;
varying float vEdge;
varying vec2 vWorld;
#include <fog_pars_fragment>
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
void main() {
  float e = abs(vEdge * 2.0 - 1.0); // 0 on the centre line, 1 at the edge
  float soft = 1.0 - smoothstep(0.5, 1.0, e);
  float core = mix(0.62, 1.0, 1.0 - e * e);
  float groove = 0.5 + 0.5 * cos(vEdge * 6.2831853 * 3.0);
  float tread = 1.0 - uTread * 0.34 * groove * smoothstep(0.0, 0.25, 1.0 - e * 0.6);
  float grain = 0.88 + 0.12 * hash(floor(vWorld * 9.0));
  float a = vAlpha * uOpacity * soft * core * tread * grain;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColor, a);
  #include <fog_fragment>
}`;

/** One wheel's open trail: the last edge pair written, so the next quad joins it. */
export interface SkidTrail {
  active: boolean;
  lx: number; ly: number; lz: number; // left edge
  rx: number; ry: number; rz: number; // right edge
  cx: number; cy: number; cz: number; // centre, for the spacing check
  alpha: number;
}

export const newSkidTrail = (): SkidTrail => ({
  active: false, lx: 0, ly: 0, lz: 0, rx: 0, ry: 0, rz: 0, cx: 0, cy: 0, cz: 0, alpha: 0,
});

export interface SkidLook {
  color: THREE.ColorRepresentation;
  /** Tread groove strength, 0..1. */
  tread: number;
}

/**
 * Ring of mark quads in one mesh (tyre marks on the road, scuffs on a wall). A quad joins the
 * previous edge pair of its trail. The oldest quad is overwritten first. Marks fade with age in the
 * shader only when `life` is above zero; by default they last the whole race.
 */
export class SkidMarks {
  readonly mesh: THREE.Mesh;
  private readonly ring: QuadRing;
  private readonly mat: THREE.ShaderMaterial;
  private readonly birth: THREE.BufferAttribute;
  private readonly alphaAttr: THREE.BufferAttribute;
  time = 0;

  constructor(readonly capacity: number, look: SkidLook) {
    this.ring = new QuadRing(capacity, [['aBirth', 1], ['aAlpha', 1]]);
    this.birth = this.ring.attr('aBirth');
    this.alphaAttr = this.ring.attr('aAlpha');
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uTime: { value: 0 },
        uLife: { value: 0 },
        uColor: { value: new THREE.Color(look.color) },
        uOpacity: { value: 0.6 },
        uTread: { value: look.tread },
      }]),
      transparent: true,
      depthWrite: false,
      fog: true,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.mesh = new THREE.Mesh(this.ring.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  /**
   * Extends `trail` to a new centre point. `ax, ay, az` is the unit direction across the mark
   * (sideways on the road, vertical on a wall) and `halfWidth` half its width there; `y` is the
   * mark height. The first point of a trail only records its edges.
   */
  extend(
    trail: SkidTrail,
    x: number, y: number, z: number,
    ax: number, ay: number, az: number,
    halfWidth: number, alpha: number,
  ) {
    const lx = x - ax * halfWidth, ly = y - ay * halfWidth, lz = z - az * halfWidth;
    const rx = x + ax * halfWidth, ry = y + ay * halfWidth, rz = z + az * halfWidth;
    if (trail.active) {
      const b = this.ring.claim();
      const p = this.ring.position;
      p.setXYZ(b, trail.lx, trail.ly, trail.lz);
      p.setXYZ(b + 1, trail.rx, trail.ry, trail.rz);
      p.setXYZ(b + 2, lx, ly, lz);
      p.setXYZ(b + 3, rx, ry, rz);
      for (let k = 0; k < 4; k++) this.birth.setX(b + k, this.time);
      this.alphaAttr.setX(b, trail.alpha);
      this.alphaAttr.setX(b + 1, trail.alpha);
      this.alphaAttr.setX(b + 2, alpha);
      this.alphaAttr.setX(b + 3, alpha);
    }
    trail.active = true;
    trail.lx = lx; trail.ly = ly; trail.lz = lz;
    trail.rx = rx; trail.ry = ry; trail.rz = rz;
    trail.cx = x; trail.cy = y; trail.cz = z;
    trail.alpha = alpha;
  }

  /** `life` 0 keeps marks for good. */
  update(dt: number, life: number, opacity: number, tread?: number) {
    this.time += dt;
    const u = this.mat.uniforms;
    if (tread !== undefined) u.uTread.value = tread;
    u.uTime.value = this.time;
    u.uLife.value = life;
    u.uOpacity.value = opacity;
    this.ring.flush();
  }

  /** Removes every mark (race restart). */
  clear() {
    this.ring.clear();
  }

  dispose() {
    this.mesh.removeFromParent();
    this.ring.dispose();
    this.mat.dispose();
  }
}
