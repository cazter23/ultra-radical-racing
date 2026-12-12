import * as THREE from 'three';
import { QuadRing } from './quadRing';

const VERT = /* glsl */ `
attribute float aBirth;
attribute float aAlpha;
attribute float aWidth;
attribute float aEdge;
attribute vec3 aTan;
attribute vec3 aColor;
uniform float uTime;
uniform float uLife;
uniform float uVapour; // 1: a pale wingtip wisp that spreads as it ages, not a taillight glow
varying float vFade;
varying float vSide;
varying vec3 vColor;
void main() {
  float f = clamp(1.0 - (uTime - aBirth) / max(uLife, 0.01), 0.0, 1.0);
  // Fade out near the camera: from the chase view a ribbon runs straight back into the lens and
  // would sweep across the bottom of the screen.
  vFade = aAlpha * f * f * 0.85 * smoothstep(3.0, 8.0, distance(cameraPosition, position));
  vSide = aEdge * 2.0 - 1.0;
  // Taillight red: hot red-orange at the lights, deepening to a dark red with a hint of the car's
  // colour as the ribbon ages. Reads as tail-light streaks, not as lane paint.
  vec3 hot = vec3(1.0, 0.16, 0.06);
  vec3 cool = mix(vec3(0.55, 0.02, 0.03), aColor, 0.15);
  vColor = uVapour > 0.5 ? vec3(0.93, 0.96, 1.0) : mix(cool, hot, f);
  // Camera-facing ribbon; where the view runs along the ribbon, fall back to a horizontal one.
  vec3 toCam = normalize(cameraPosition - position);
  vec3 perp = cross(aTan, toCam);
  float l = length(perp);
  vec3 horiz = normalize(cross(aTan, vec3(0.0, 1.0, 0.0)) + vec3(1e-5));
  if (dot(horiz, perp) < 0.0) horiz = -horiz;
  vec3 side = normalize(mix(horiz, perp / max(l, 1e-4), smoothstep(0.05, 0.3, l)));
  float spread = uVapour > 0.5 ? 1.0 + (1.0 - f) * 1.6 : 0.3 + 0.7 * f;
  vec3 p = position + side * vSide * aWidth * spread;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const FRAG = /* glsl */ `
uniform float uBrightness;
uniform float uVapour;
varying float vFade;
varying float vSide;
varying vec3 vColor;
void main() {
  float core = 1.0 - smoothstep(0.15, 1.0, abs(vSide));
  float a = vFade * core;
  if (a < 0.003) discard;
  vec3 col = uVapour > 0.5 ? vColor : mix(vColor, vec3(1.0, 0.92, 0.85), core * core * 0.22) * uBrightness;
  gl_FragColor = vec4(col, a);
}`;

/** A taillight's open ribbon: the last point written. */
export interface LightTrail {
  active: boolean;
  x: number; y: number; z: number;
  birth: number;
  alpha: number;
  width: number;
}

export const newLightTrail = (): LightTrail => ({ active: false, x: 0, y: 0, z: 0, birth: 0, alpha: 0, width: 0 });

/**
 * Glowing ribbons behind the taillights while boosting (or faint wingtip vapour). A ring of independent quads (oldest
 * overwritten first) that fade by age in the shader, so the CPU only writes new segments.
 */
export class LightTrails {
  readonly mesh: THREE.Mesh;
  private readonly ring: QuadRing;
  private readonly mat: THREE.ShaderMaterial;
  private readonly birth: THREE.BufferAttribute;
  private readonly alphaAttr: THREE.BufferAttribute;
  private readonly width: THREE.BufferAttribute;
  private readonly tan: THREE.BufferAttribute;
  private readonly colour: THREE.BufferAttribute;
  time = 0;

  /** `style` 'vapour' draws pale normal-blended wisps (wingtips); 'light' the glowing taillight ribbon. */
  constructor(readonly capacity: number, style: 'light' | 'vapour' = 'light') {
    this.ring = new QuadRing(capacity, [['aBirth', 1], ['aAlpha', 1], ['aWidth', 1], ['aTan', 3], ['aColor', 3]]);
    this.birth = this.ring.attr('aBirth');
    this.alphaAttr = this.ring.attr('aAlpha');
    this.width = this.ring.attr('aWidth');
    this.tan = this.ring.attr('aTan');
    this.colour = this.ring.attr('aColor');
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uTime: { value: 0 }, uLife: { value: 0.7 }, uBrightness: { value: 3 }, uVapour: { value: style === 'vapour' ? 1 : 0 } },
      transparent: true,
      depthWrite: false,
      blending: style === 'vapour' ? THREE.NormalBlending : THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(this.ring.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = style === 'vapour' ? 3 : 5;
    this.mesh.visible = false;
  }

  /** Extends `trail` to a new point and writes the segment from the previous one. */
  extend(trail: LightTrail, x: number, y: number, z: number, r: number, g: number, b: number, width: number, alpha: number) {
    if (trail.active) {
      const dx = x - trail.x, dy = y - trail.y, dz = z - trail.z;
      const len = Math.hypot(dx, dy, dz);
      if (len < 1e-4) return;
      const tx = dx / len, ty = dy / len, tz = dz / len;
      const q = this.ring.claim();
      const p = this.ring.position;
      for (let k = 0; k < 4; k++) {
        const prev = k < 2;
        if (prev) p.setXYZ(q + k, trail.x, trail.y, trail.z); else p.setXYZ(q + k, x, y, z);
        this.birth.setX(q + k, prev ? trail.birth : this.time);
        this.alphaAttr.setX(q + k, prev ? trail.alpha : alpha);
        this.width.setX(q + k, prev ? trail.width : width);
        this.tan.setXYZ(q + k, tx, ty, tz);
        this.colour.setXYZ(q + k, r, g, b);
      }
      this.mesh.visible = true;
    }
    trail.active = true;
    trail.x = x; trail.y = y; trail.z = z;
    trail.birth = this.time;
    trail.alpha = alpha;
    trail.width = width;
  }

  update(dt: number, life: number, brightness: number) {
    this.time += dt;
    const u = this.mat.uniforms;
    u.uTime.value = this.time;
    u.uLife.value = life;
    u.uBrightness.value = brightness;
    this.ring.flush();
  }

  /** Removes every ribbon (race restart). */
  clear() {
    this.ring.clear();
    this.mesh.visible = false;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.ring.dispose();
    this.mat.dispose();
  }
}
