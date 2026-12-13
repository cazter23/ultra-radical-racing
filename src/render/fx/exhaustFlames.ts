import * as THREE from 'three';

// One instanced quad per exhaust. The quad is stretched along the flame's screen-space axis; seen
// from straight behind (the chase view) the axis foreshortens and the quad stays a round glow at
// the nozzle. The flame itself is drawn in the fragment shader: a white-blue core fading to an
// orange tip, shock diamonds near the nozzle, and flicker from time-based noise.

const VERT = /* glsl */ `
attribute vec3 iBase;   // nozzle, world space
attribute vec3 iDir;    // unit direction the flame points
attribute vec4 iParams; // length (m), half-width (m), intensity, seed
attribute vec3 iColor;  // vehicle boost accent in linear RGB
varying vec2 vFlame;    // x across (-1..1), y along (0..1)
varying vec4 vParams;
varying vec3 vColor;
void main() {
  // Work in screen space: the axis from nozzle to tip foreshortens with the view, and a quad
  // that is too short to read as a flame becomes a round glow of about its own width.
  mat4 pm = projectionMatrix * modelViewMatrix;
  vec4 cb = pm * vec4(iBase, 1.0);
  vec4 ct = pm * vec4(iBase + iDir * iParams.x, 1.0);
  float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
  vec2 nb = cb.xy / cb.w;
  vec2 nt = ct.xy / ct.w;
  vec2 axis = (nt - nb) * vec2(aspect, 1.0);
  float len2 = length(axis);
  vec2 dir = len2 > 1e-5 ? axis / len2 : vec2(0.0, -1.0);
  vec2 perp = vec2(-dir.y, dir.x);
  float wide = iParams.y * 1.5 * projectionMatrix[1][1] / max(cb.w, 0.1); // quad half-width, ndc-y units
  float L = max(len2, wide * 1.5);
  vec4 cz = mix(cb, ct, position.y * min(1.0, len2 / L)); // depth only
  vec2 off = (dir * (position.y * L) + perp * (position.x * wide)) / vec2(aspect, 1.0);
  vFlame = vec2(position.x * 1.5, position.y);
  vParams = iParams;
  vColor = iColor;
  gl_Position = vec4((nb + off) * cz.w, cz.z, cz.w);
}`;

const FRAG = /* glsl */ `
uniform float uTime;
uniform float uBrightness;
uniform float uFlicker;
varying vec2 vFlame;
varying vec4 vParams;
varying vec3 vColor;
float hash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float u = vFlame.x;
  float v = vFlame.y;
  float seed = vParams.w;
  float k = vParams.z;
  // Time-based flicker: noise scrolling down the flame, and a slow length wobble.
  float n = vnoise(vec2(u * 2.2 + seed * 7.0, v * 5.0 - uTime * 17.0));
  float wobble = vnoise(vec2(uTime * 23.0 + seed * 11.0, seed));
  float tip = 1.0 - uFlicker * (0.5 + 0.5 * wobble) - 0.1;
  // Body: narrow at the nozzle, fullest early, pointed at the tip.
  float w = (0.42 + 0.58 * smoothstep(0.0, 0.2, v)) * pow(max(1.0 - v / tip, 0.0), 0.65);
  float d = abs(u) / max(w, 0.03);
  d += (n - 0.5) * 0.45 * v; // ragged edge, more toward the tip
  float body = (1.0 - smoothstep(0.55, 1.0, d)) * step(v, tip);
  // Heat: hottest at the nozzle on the axis.
  float heat = clamp((1.0 - v / tip) * (1.0 - d * 0.7), 0.0, 1.0);
  // Blend vehicle-specific boost accent into the flame body and shock diamonds while keeping a hot core.
  vec3 outerTint = mix(vec3(1.0, 0.34, 0.05), vColor, 0.72);
  vec3 midTint = mix(vec3(1.0, 0.64, 0.2), mix(vColor, vec3(1.0), 0.35), 0.55);
  vec3 col = mix(outerTint, midTint, smoothstep(0.35, 0.78, heat));
  col = mix(col, vec3(0.88, 0.94, 1.15), smoothstep(0.86, 0.99, heat));
  // Shock diamonds: bright bands in the core that fade with distance from the nozzle.
  float bands = pow(0.5 + 0.5 * cos(v * 6.2831853 * 3.6 + 0.9), 5.0);
  float diamonds = bands * (1.0 - smoothstep(0.12, 0.55, v)) * (1.0 - smoothstep(0.0, 0.7, d));
  col += mix(vec3(0.5, 0.75, 1.0), vColor, 0.55) * diamonds * 0.72;
  // A soft round glow at the nozzle that survives foreshortening.
  float glow = exp(-dot(vec2(u * 0.9, v * 4.0), vec2(u * 0.9, v * 4.0)) * 1.4);
  float a = clamp(body * (0.55 + 0.45 * n) + glow * 0.3, 0.0, 1.0) * k;
  if (a < 0.003) discard;
  gl_FragColor = vec4(col * uBrightness * (0.85 + 0.3 * n), a);
}`;

/** The pose of one exhaust flame, written each frame. */
export interface FlameSpawn {
  x: number; y: number; z: number;
  dx: number; dy: number; dz: number;
  length: number;
  halfWidth: number;
  intensity: number; // 0 hides the flame
  seed: number;
  r?: number;
  g?: number;
  b?: number;
}

export class ExhaustFlames {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly mat: THREE.ShaderMaterial;
  private readonly aBase: THREE.InstancedBufferAttribute;
  private readonly aDir: THREE.InstancedBufferAttribute;
  private readonly aParams: THREE.InstancedBufferAttribute;
  private readonly aColor: THREE.InstancedBufferAttribute;
  private used = 0;

  constructor(readonly capacity: number) {
    const quad = new THREE.PlaneGeometry(2, 1).translate(0, 0.5, 0); // x -1..1, y 0..1
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.getAttribute('position'));
    this.geo.setAttribute('uv', quad.getAttribute('uv'));
    const inst = (size: number) =>
      new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(THREE.DynamicDrawUsage);
    this.aBase = inst(3);
    this.aDir = inst(3);
    this.aParams = inst(4);
    this.aColor = inst(3);
    this.geo.setAttribute('iBase', this.aBase);
    this.geo.setAttribute('iDir', this.aDir);
    this.geo.setAttribute('iParams', this.aParams);
    this.geo.setAttribute('iColor', this.aColor);
    this.geo.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uTime: { value: 0 }, uBrightness: { value: 3 }, uFlicker: { value: 0.2 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
  }

  /** Starts a frame's batch of flames. */
  begin(time: number, brightness: number, flicker: number) {
    this.used = 0;
    const u = this.mat.uniforms;
    u.uTime.value = time;
    u.uBrightness.value = brightness;
    u.uFlicker.value = flicker;
  }

  add(f: FlameSpawn) {
    if (f.intensity <= 0.01 || this.used >= this.capacity) return;
    const i = this.used++;
    this.aBase.setXYZ(i, f.x, f.y, f.z);
    this.aDir.setXYZ(i, f.dx, f.dy, f.dz);
    this.aParams.setXYZW(i, f.length, f.halfWidth, f.intensity, f.seed);
    this.aColor.setXYZ(i, f.r ?? 1.0, f.g ?? 0.35, f.b ?? 0.06);
  }

  /** Uploads the batch; hides the mesh when no flame is lit. */
  end() {
    this.geo.instanceCount = this.used;
    this.mesh.visible = this.used > 0;
    if (this.used === 0) return;
    this.aBase.needsUpdate = true;
    this.aDir.needsUpdate = true;
    this.aParams.needsUpdate = true;
    this.aColor.needsUpdate = true;
  }

  clear() {
    this.used = 0;
    this.geo.instanceCount = 0;
    this.mesh.visible = false;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
  }
}
