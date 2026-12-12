import * as THREE from 'three';

// Light on the world without a real light: soft additive quads laid on the road, on a barrier face or
// over a car's rear panel. One instanced mesh for every car. A frame's steady glows (flame light,
// scraping sparks) are `add`ed each frame and forgotten at `update`; one-shot pulses (a hit flash)
// are `pulse`d once and fade out here. Nothing is allocated after construction.

const VERT = /* glsl */ `
attribute vec3 iCentre;
attribute vec3 iNormal;
attribute vec3 iAxis;
attribute vec2 iRad;
attribute vec3 iColor;
varying vec2 vP;
varying vec3 vColor;
void main() {
  vP = position.xy;
  vColor = iColor;
  vec3 b = cross(iNormal, iAxis);
  vec3 wp = iCentre + iAxis * (position.x * iRad.x) + b * (position.y * iRad.y) + iNormal * 0.03;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(wp, 1.0);
}`;

const FRAG = /* glsl */ `
varying vec2 vP;
varying vec3 vColor;
void main() {
  float d = length(vP);
  if (d >= 1.0) discard;
  float f = 1.0 - d;
  f *= f;
  gl_FragColor = vec4(vColor, f);
}`;

const PULSE_SLOTS = 16;
const PULSE_FLOATS = 14; // centre 3, normal 3, axis 3, radii 2, colour 3

export class GroundGlow {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly mat: THREE.ShaderMaterial;
  private readonly centre: THREE.InstancedBufferAttribute;
  private readonly normal: THREE.InstancedBufferAttribute;
  private readonly axis: THREE.InstancedBufferAttribute;
  private readonly rad: THREE.InstancedBufferAttribute;
  private readonly colour: THREE.InstancedBufferAttribute;
  private readonly pulses = new Float32Array(PULSE_SLOTS * PULSE_FLOATS);
  private readonly pulseAge = new Float32Array(PULSE_SLOTS);
  private readonly pulseLife = new Float32Array(PULSE_SLOTS);
  private nextPulse = 0;
  private count = 0;

  constructor(readonly capacity: number) {
    const quad = new THREE.PlaneGeometry(2, 2);
    const geo = this.geo;
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    const inst = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(THREE.DynamicDrawUsage);
    this.centre = inst(3);
    this.normal = inst(3);
    this.axis = inst(3);
    this.rad = inst(2);
    this.colour = inst(3);
    geo.setAttribute('iCentre', this.centre);
    geo.setAttribute('iNormal', this.normal);
    geo.setAttribute('iAxis', this.axis);
    geo.setAttribute('iRad', this.rad);
    geo.setAttribute('iColor', this.colour);
    geo.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2; // above skid marks, below smoke and flames
    this.mesh.visible = false;
  }

  /**
   * A glow for this frame only. It lies in the plane with unit normal `n`, stretched `rx` along the
   * unit `axis` (which must lie in that plane) and `ry` across it. The colour is linear HDR add.
   */
  add(cx: number, cy: number, cz: number, nx: number, ny: number, nz: number, ax: number, ay: number, az: number, rx: number, ry: number, r: number, g: number, b: number) {
    if (this.count >= this.capacity) return;
    this.write(this.count++, cx, cy, cz, nx, ny, nz, ax, ay, az, rx, ry, r, g, b);
  }

  /** A one-shot glow that fades over `life` seconds (overwrites the oldest when all slots are busy). */
  pulse(cx: number, cy: number, cz: number, nx: number, ny: number, nz: number, ax: number, ay: number, az: number, rx: number, ry: number, r: number, g: number, b: number, life: number) {
    const i = this.nextPulse;
    this.nextPulse = (i + 1) % PULSE_SLOTS;
    const p = this.pulses, o = i * PULSE_FLOATS;
    p[o] = cx; p[o + 1] = cy; p[o + 2] = cz;
    p[o + 3] = nx; p[o + 4] = ny; p[o + 5] = nz;
    p[o + 6] = ax; p[o + 7] = ay; p[o + 8] = az;
    p[o + 9] = rx; p[o + 10] = ry;
    p[o + 11] = r; p[o + 12] = g; p[o + 13] = b;
    this.pulseAge[i] = 0;
    this.pulseLife[i] = Math.max(0.02, life);
  }

  private write(i: number, cx: number, cy: number, cz: number, nx: number, ny: number, nz: number, ax: number, ay: number, az: number, rx: number, ry: number, r: number, g: number, b: number) {
    this.centre.setXYZ(i, cx, cy, cz);
    this.normal.setXYZ(i, nx, ny, nz);
    this.axis.setXYZ(i, ax, ay, az);
    this.rad.setXY(i, rx, ry);
    this.colour.setXYZ(i, r, g, b);
  }

  /** Ages the pulses, writes them after this frame's steady glows and uploads. */
  update(dt: number) {
    let n = this.count;
    const p = this.pulses;
    for (let i = 0; i < PULSE_SLOTS && n < this.capacity; i++) {
      if (this.pulseAge[i] >= this.pulseLife[i]) continue;
      this.pulseAge[i] += dt;
      const t = this.pulseAge[i] / this.pulseLife[i];
      if (t >= 1) continue;
      const k = (1 - t) * (1 - t);
      const o = i * PULSE_FLOATS;
      this.write(n++, p[o], p[o + 1], p[o + 2], p[o + 3], p[o + 4], p[o + 5], p[o + 6], p[o + 7], p[o + 8], p[o + 9], p[o + 10], p[o + 11] * k, p[o + 12] * k, p[o + 13] * k);
    }
    this.count = 0;
    this.geo.instanceCount = n;
    this.mesh.visible = n > 0;
    if (n === 0) return;
    this.centre.needsUpdate = this.normal.needsUpdate = this.axis.needsUpdate = this.rad.needsUpdate = this.colour.needsUpdate = true;
  }

  clear() {
    this.count = 0;
    this.pulseAge.fill(0);
    this.pulseLife.fill(0);
    this.nextPulse = 0;
    this.geo.instanceCount = 0;
    this.mesh.visible = false;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
  }
}
