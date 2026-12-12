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
  /**
   * Road debris: hard-edged grit shards, paper flakes and leaves (the spawn's `shape`) that tumble,
   * flip between a lit and a shaded side, bounce a few times and settle. Normal blend, fogged.
   */
  debris?: boolean;
}

/** Debris shapes (`ParticleSpawn.shape`). */
export const DEBRIS_GRIT = 0;
export const DEBRIS_PAPER = 1;
export const DEBRIS_LEAF = 2;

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
  /** Debris pools only: DEBRIS_GRIT, DEBRIS_PAPER or DEBRIS_LEAF. */
  shape?: number;
  /** Debris pools only: rad/s the bit tumbles (flakes flip edge-on and back). */
  tumble?: number;
  /** Debris pools only: m/s² of side-to-side flutter while a flake is in the air. */
  flutter?: number;
}

const NO_FLOOR = -1e9;
const smoothstep01 = (x: number) => {
  const t = x < 0 ? 0 : x > 1 ? 1 : x;
  return t * t * (3 - 2 * t);
};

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
attribute vec4 iShape; // debris: shape, tumble angle, seed, unused
uniform float uStretch;
varying vec2 vUv;
varying vec4 vColor;
varying vec4 vShape; // debris: shape, cos(tumble) (which side faces the camera), seed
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
    vec2 cc = c;
    #ifdef DEBRIS
      // Tumbling: a flake narrows to a sliver when edge-on; a grit shard only rocks a little.
      float flip = cos(iShape.y);
      cc.x *= iShape.x > 0.5 ? max(abs(flip), 0.12) : 0.8 + 0.2 * abs(flip);
      vShape = vec4(iShape.x, flip, iShape.z, 0.0);
    #endif
    float s = sin(iSizeRot.y), co = cos(iSizeRot.y);
    vec2 r = vec2(cc.x * co - cc.y * s, cc.x * s + cc.y * co);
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
varying vec4 vShape;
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
  #elif defined(DEBRIS)
    float a;
    float shade;
    float seed = vShape.z;
    if (vShape.x < 0.5) {
      // Grit: an irregular convex shard with straight facets (a squashed polygon, 4 to 6 sides).
      float k = 4.0 + floor(seed * 3.0);
      vec2 q = p * vec2(0.75 + 0.5 * fract(seed * 7.13), 1.0);
      float ang = atan(q.y, q.x) + seed * 6.2831853;
      float sector = 6.2831853 / k;
      float edge = cos(0.5 * sector) / cos(mod(ang, sector) - 0.5 * sector) * 0.82;
      a = 1.0 - smoothstep(edge - 0.08, edge, length(q));
      // Facets catch the sun differently; the top face is the brightest.
      float facet = fract(sin(floor(ang / sector) * 12.9898 + seed * 78.233) * 43758.5453);
      shade = 0.7 + 0.3 * facet + 0.15 * vScreenY;
    } else if (vShape.x < 1.5) {
      // Paper: a small rectangle with softened corners.
      vec2 q = abs(p) - vec2(0.78, 0.56);
      float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
      a = 1.0 - smoothstep(-0.06, 0.02, sd);
      shade = 1.0;
    } else {
      // Leaf: a pointed oval with a darker midrib.
      float w = 0.62 * (1.0 - p.y * p.y);
      a = 1.0 - smoothstep(w - 0.08, w, abs(p.x));
      shade = 1.0 - 0.25 * (1.0 - smoothstep(0.0, 0.07, abs(p.x)));
    }
    if (vShape.x > 0.5) {
      // A flake shows its lit face, then its shaded back as it flips over.
      shade *= mix(0.55, 1.08, smoothstep(-0.4, 0.4, vShape.y));
    }
  #else
    float a = 1.0 - smoothstep(0.2, 1.0, d);
    float shade = 1.0;
  #endif
  gl_FragColor = vec4(vColor.rgb * shade, vColor.a * a);
  #if defined(SOFT) || defined(DEBRIS)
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
  private readonly debris: boolean;
  private readonly shape: Float32Array; // debris: shape, tumble angle, tumble rate, flutter
  private readonly aShape: THREE.InstancedBufferAttribute;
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
    this.debris = look.debris ?? false;
    this.shape = new Float32Array(n * 4);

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
    this.aShape = inst(new Float32Array(n * 4), 4);
    geo.setAttribute('iOffset', this.aOffset);
    geo.setAttribute('iVel', this.aVel);
    geo.setAttribute('iColor', this.aColor);
    geo.setAttribute('iSizeRot', this.aSizeRot);
    geo.setAttribute('iShape', this.aShape);
    geo.instanceCount = 0;

    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uStretch: { value: look.stretch } }]),
      defines: this.debris ? { DEBRIS: '' } : look.additive ? {} : { SOFT: '' },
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
    if (this.debris) {
      const sh = this.shape;
      sh[i * 4] = s.shape ?? 0;
      sh[i * 4 + 1] = Math.random() * Math.PI * 2;
      sh[i * 4 + 2] = (s.tumble ?? 0) * (Math.random() < 0.5 ? -1 : 1);
      sh[i * 4 + 3] = s.flutter ?? 0;
      (this.aShape.array as Float32Array)[i * 4 + 2] = Math.random(); // seed: fixed for the bit's life
    }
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
      const sh = this.shape;
      if (this.debris && sh[i * 4 + 3] > 0 && this.pos[j + 1] > this.floor[i] + 0.02) {
        // A flake flutters side to side as it falls, in step with its own tumble.
        const ph = sh[i * 4 + 1];
        this.vel[j] += Math.cos(ph * 0.5) * sh[i * 4 + 3] * dt;
        this.vel[j + 2] += Math.sin(ph * 0.37) * sh[i * 4 + 3] * dt;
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
          // Debris skips a few times, each lower; sparks bounce once.
          this.bounce[i] = this.debris && this.bounce[i] > 0.12 ? this.bounce[i] * 0.5 : 0;
          if (this.debris) sh[i * 4 + 2] *= 0.6; // the tumble slows with every hit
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
      if (this.debris) {
        const resting = this.pos[j + 1] <= this.floor[i] + 0.001 && Math.abs(this.vel[j + 1]) < 0.05;
        if (resting) sh[i * 4 + 2] *= Math.exp(-6 * dt); // settles flat on the road
        sh[i * 4 + 1] += sh[i * 4 + 2] * dt;
        const as = this.aShape.array as Float32Array;
        as[i * 4] = sh[i * 4];
        as[i * 4 + 1] = resting ? 0 : sh[i * 4 + 1]; // flat on the road: lit face up
        sr[i * 2 + 1] = this.rot[i] + sh[i * 4 + 1] * 0.3;
      } else {
        sr[i * 2 + 1] = this.rot[i] + t * 0.6;
      }
      // Debris stays solid in flight and fades once it has settled; puffs and sparks fade throughout.
      const fade = this.debris
        ? Math.min(1, t * 12) * (1 - smoothstep01((t - 0.6) / 0.4))
        : Math.min(1, t * 8) * Math.pow(1 - t, 1.4);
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
    if (this.debris) this.aShape.needsUpdate = true;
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
