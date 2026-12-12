import * as THREE from 'three';

/** How one pool draws: soft smoke puffs (normal blend, fogged) or hot sparks (additive, stretched). */
export interface ParticleLook {
  additive: boolean;
  /** Seconds of motion stretch along the screen-space velocity; 0 for round puffs. */
  stretch: number;
  /**
   * Hot-metal colour over each particle's life (white, yellow, orange, dim red). The spawn's `r` is
   * then the brightness multiplier and `g`, `b` are ignored.
   */
  heat?: boolean;
}

/** One particle's launch values. Reused by callers; the pool copies what it needs. */
export interface ParticleSpawn {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number;
  size0: number; size1: number;
  alpha: number;
  r: number; g: number; b: number;
  drag: number; // 1/s velocity damping
  gravity: number; // m/s² downward
  /** Optional road height: the particle bounces off it `bounce` times its fall speed once, then rests on it. */
  floorY?: number;
  bounce?: number;
  /** Optional rad/s the horizontal velocity turns at: wake debris curling behind a car. */
  swirl?: number;
}

const NO_FLOOR = -1e9;

/** Spark colour at life fraction t: white, yellow, orange, then dim red. */
function heatColour(t: number, out: Float32Array, o: number, k: number) {
  const stops = HEAT;
  let i = 0;
  while (i < stops.length - 2 && t > stops[i + 1][0]) i++;
  const a = stops[i], b = stops[i + 1];
  const f = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0])));
  out[o] = (a[1] + (b[1] - a[1]) * f) * k;
  out[o + 1] = (a[2] + (b[2] - a[2]) * f) * k;
  out[o + 2] = (a[3] + (b[3] - a[3]) * f) * k;
}
// [t, r, g, b]; the last stop is a dim ember red
const HEAT: readonly (readonly [number, number, number, number])[] = [
  [0, 1.0, 0.96, 0.85],
  [0.18, 1.0, 0.82, 0.32],
  [0.5, 1.0, 0.42, 0.07],
  [1, 0.42, 0.06, 0.02],
];

const VERT = /* glsl */ `
attribute vec3 iOffset;
attribute vec3 iVel;
attribute vec4 iColor; // rgb + alpha
attribute vec2 iSizeRot; // half-size (m), rotation (rad)
uniform float uStretch;
varying vec2 vUv;
varying vec4 vColor;
varying float vScreenY; // corner height on screen, -1..1, for top-lit shading
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vColor = iColor;
  vec4 mvPosition = modelViewMatrix * vec4(iOffset, 1.0);
  vec2 c = position.xy; // corner in [-1, 1]
  float size = iSizeRot.x;
  if (uStretch > 0.0) {
    vec2 v = (modelViewMatrix * vec4(iVel, 0.0)).xy;
    float len = length(v);
    vec2 dir = len > 1e-4 ? v / len : vec2(0.0, 1.0);
    vec2 perp = vec2(dir.y, -dir.x); // (perp, dir) keeps the quad's winding (x right, y up), so it isn't culled
    // Fast sparks draw as long thin lines, slow ones as short dots.
    float fast = smoothstep(4.0, 45.0, len);
    float streak = len * uStretch * (0.5 + 1.1 * fast);
    mvPosition.xy += perp * c.x * size * (1.0 - 0.25 * fast) + dir * c.y * (size + streak);
    vScreenY = c.y;
  } else {
    float s = sin(iSizeRot.y), co = cos(iSizeRot.y);
    vec2 r = vec2(c.x * co - c.y * s, c.x * s + c.y * co);
    mvPosition.xy += r * size;
    vScreenY = r.y;
  }
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
varying vec2 vUv;
varying vec4 vColor;
varying float vScreenY;
#include <fog_pars_fragment>
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float d = length(p);
  if (d > 1.0) discard;
  #ifdef SOFT
    // Cloud puff: three soft lobes inside a round envelope; each puff's rotation varies the shape.
    float l1 = smoothstep(0.62, 0.0, length(p - vec2(0.22, 0.12)));
    float l2 = smoothstep(0.58, 0.0, length(p - vec2(-0.26, 0.2)));
    float l3 = smoothstep(0.66, 0.0, length(p - vec2(0.02, -0.24)));
    float a = max(max(l1, l2), l3) * smoothstep(1.0, 0.55, d);
    a = a * a * (3.0 - 2.0 * a);
    // Lit from above: a touch brighter on the top of each puff, shaded below.
    float shade = 0.84 + 0.14 * vScreenY;
  #else
    float a = 1.0 - smoothstep(0.2, 1.0, d);
    float shade = 1.0;
  #endif
  gl_FragColor = vec4(vColor.rgb * shade, vColor.a * a);
  #ifdef SOFT
    #include <fog_fragment>
  #endif
}`;

/**
 * Fixed-size pool of camera-facing particles drawn as one instanced mesh. Spawning past capacity
 * overwrites the oldest particle. Nothing is allocated after construction.
 */
export class ParticlePool {
  readonly mesh: THREE.Mesh;
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly mat: THREE.ShaderMaterial;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly size: Float32Array; // size0, size1
  private readonly alpha: Float32Array;
  private readonly rgb: Float32Array;
  private readonly phys: Float32Array; // drag, gravity
  private readonly rot: Float32Array;
  private readonly floor: Float32Array;
  private readonly bounce: Float32Array;
  private readonly swirl: Float32Array;
  private readonly heat: boolean;
  private readonly aOffset: THREE.InstancedBufferAttribute;
  private readonly aVel: THREE.InstancedBufferAttribute;
  private readonly aColor: THREE.InstancedBufferAttribute;
  private readonly aSizeRot: THREE.InstancedBufferAttribute;
  private next = 0;
  private live = 0;

  constructor(readonly capacity: number, look: ParticleLook) {
    const n = capacity;
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.age = new Float32Array(n);
    this.life = new Float32Array(n);
    this.size = new Float32Array(n * 2);
    this.alpha = new Float32Array(n);
    this.rgb = new Float32Array(n * 3);
    this.phys = new Float32Array(n * 2);
    this.rot = new Float32Array(n);
    this.floor = new Float32Array(n).fill(NO_FLOOR);
    this.bounce = new Float32Array(n);
    this.swirl = new Float32Array(n);
    this.heat = look.heat ?? false;

    const geo = (this.geo = new THREE.InstancedBufferGeometry());
    const quad = new THREE.PlaneGeometry(2, 2);
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    geo.setAttribute('uv', quad.getAttribute('uv'));
    const inst = (array: Float32Array, size: number) =>
      new THREE.InstancedBufferAttribute(array, size).setUsage(THREE.DynamicDrawUsage);
    this.aOffset = inst(new Float32Array(n * 3), 3);
    this.aVel = inst(new Float32Array(n * 3), 3);
    this.aColor = inst(new Float32Array(n * 4), 4);
    this.aSizeRot = inst(new Float32Array(n * 2), 2);
    geo.setAttribute('iOffset', this.aOffset);
    geo.setAttribute('iVel', this.aVel);
    geo.setAttribute('iColor', this.aColor);
    geo.setAttribute('iSizeRot', this.aSizeRot);
    geo.instanceCount = 0;

    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uStretch: { value: look.stretch } }]),
      defines: look.additive ? {} : { SOFT: '' },
      transparent: true,
      depthWrite: false,
      fog: !look.additive,
      blending: look.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false; // instances span the whole track
    this.mesh.renderOrder = look.additive ? 4 : 3;
    this.mesh.visible = false;
  }

  spawn(s: ParticleSpawn) {
    const i = this.next;
    this.next = (i + 1) % this.capacity;
    if (this.age[i] >= this.life[i]) this.live++;
    this.pos[i * 3] = s.x; this.pos[i * 3 + 1] = s.y; this.pos[i * 3 + 2] = s.z;
    this.vel[i * 3] = s.vx; this.vel[i * 3 + 1] = s.vy; this.vel[i * 3 + 2] = s.vz;
    this.age[i] = 0;
    this.life[i] = Math.max(0.01, s.life);
    this.size[i * 2] = s.size0; this.size[i * 2 + 1] = s.size1;
    this.alpha[i] = s.alpha;
    this.rgb[i * 3] = s.r; this.rgb[i * 3 + 1] = s.g; this.rgb[i * 3 + 2] = s.b;
    this.phys[i * 2] = s.drag; this.phys[i * 2 + 1] = s.gravity;
    this.rot[i] = Math.random() * Math.PI * 2;
    this.floor[i] = s.floorY ?? NO_FLOOR;
    this.bounce[i] = s.bounce ?? 0;
    this.swirl[i] = s.swirl ?? 0;
  }

  /** Ages, moves and uploads every live particle. */
  update(dt: number) {
    if (this.live === 0) {
      this.mesh.visible = false;
      return;
    }
    const off = this.aOffset.array as Float32Array;
    const vel = this.aVel.array as Float32Array;
    const col = this.aColor.array as Float32Array;
    const sr = this.aSizeRot.array as Float32Array;
    let live = 0;
    let top = 0; // highest live index + 1, so the draw covers only what's needed
    for (let i = 0; i < this.capacity; i++) {
      if (this.age[i] >= this.life[i]) {
        col[i * 4 + 3] = 0;
        sr[i * 2] = 0;
        continue;
      }
      this.age[i] += dt;
      const t = Math.min(1, this.age[i] / this.life[i]);
      const damp = Math.exp(-this.phys[i * 2] * dt);
      const j = i * 3;
      this.vel[j] *= damp;
      this.vel[j + 1] = this.vel[j + 1] * damp - this.phys[i * 2 + 1] * dt;
      this.vel[j + 2] *= damp;
      if (this.swirl[i] !== 0) {
        const a = this.swirl[i] * dt, ca = Math.cos(a), sa = Math.sin(a);
        const vx = this.vel[j], vz = this.vel[j + 2];
        this.vel[j] = vx * ca - vz * sa;
        this.vel[j + 2] = vx * sa + vz * ca;
      }
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      if (this.pos[j + 1] < this.floor[i]) {
        // Off the road: one bounce that loses most of its speed, then it slides to rest.
        this.pos[j + 1] = this.floor[i];
        if (this.bounce[i] > 0) {
          this.vel[j + 1] = Math.abs(this.vel[j + 1]) * this.bounce[i];
          this.vel[j] *= 0.7;
          this.vel[j + 2] *= 0.7;
          this.bounce[i] = 0;
        } else {
          this.vel[j + 1] = 0;
          this.vel[j] *= 0.85;
          this.vel[j + 2] *= 0.85;
        }
      }
      off[j] = this.pos[j]; off[j + 1] = this.pos[j + 1]; off[j + 2] = this.pos[j + 2];
      vel[j] = this.vel[j]; vel[j + 1] = this.vel[j + 1]; vel[j + 2] = this.vel[j + 2];
      const grow = 1 - (1 - t) * (1 - t);
      sr[i * 2] = this.size[i * 2] + (this.size[i * 2 + 1] - this.size[i * 2]) * grow;
      sr[i * 2 + 1] = this.rot[i] + t * 0.6;
      const fade = Math.min(1, t * 8) * Math.pow(1 - t, 1.4);
      if (this.heat) {
        heatColour(t, col, i * 4, this.rgb[j]);
      } else {
        col[i * 4] = this.rgb[j]; col[i * 4 + 1] = this.rgb[j + 1]; col[i * 4 + 2] = this.rgb[j + 2];
      }
      col[i * 4 + 3] = this.alpha[i] * fade;
      if (this.age[i] < this.life[i]) {
        live++;
        top = i + 1;
      }
    }
    this.live = live;
    this.geo.instanceCount = top;
    this.mesh.visible = top > 0;
    this.aOffset.needsUpdate = true;
    this.aVel.needsUpdate = true;
    this.aColor.needsUpdate = true;
    this.aSizeRot.needsUpdate = true;
  }

  /** Kills every particle (race restart). */
  clear() {
    this.age.fill(0);
    this.life.fill(0);
    this.live = 0;
    this.next = 0;
    this.geo.instanceCount = 0;
    this.mesh.visible = false;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
  }
}
