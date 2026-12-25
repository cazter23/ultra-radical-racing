import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { GFX_SETTINGS, gfxPixelRatio, type GfxPreset } from './gpuClass';
import { MOTION_BLUR, RENDER } from './renderConfig';
import type { ViewportRect } from './viewports';

export interface SplitCameraViewport {
  camera: THREE.Camera;
  rect: ViewportRect;
}

/**
 * Renders 2..4 cameras into one shared HDR composer target using Three.js scissor/viewport rects,
 * updating `readBuffer.viewport/scissor` before each `renderer.render` so shadow-map target swaps
 * restore the exact sub-rect, and running shadow updates only on the primary viewport (index 0).
 */
class SplitRenderPass extends Pass {
  private readonly clearColor = new THREE.Color(0x000000);
  private readonly oldClearColor = new THREE.Color();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly views: readonly SplitCameraViewport[],
  ) {
    super();
    this.needsSwap = false;
  }

  render(renderer: THREE.WebGLRenderer, _writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    const oldAutoClear = renderer.autoClear;
    const oldShadowAuto = renderer.shadowMap.autoUpdate;
    renderer.autoClear = false;
    renderer.getClearColor(this.oldClearColor);
    const oldClearAlpha = renderer.getClearAlpha();

    const target = this.renderToScreen ? null : readBuffer;
    const bw = target ? target.width : renderer.domElement.width / Math.max(renderer.getPixelRatio(), 1e-6);
    const bh = target ? target.height : renderer.domElement.height / Math.max(renderer.getPixelRatio(), 1e-6);

    if (target) {
      target.viewport.set(0, 0, bw, bh);
      target.scissor.set(0, 0, bw, bh);
      target.scissorTest = false;
    } else {
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, bw, bh);
    }
    renderer.setRenderTarget(target);
    renderer.setClearColor(this.clearColor, 1);
    renderer.clear(true, true, true);

    for (let i = 0; i < this.views.length; i++) {
      const { camera, rect } = this.views[i];
      const vx = Math.round(rect.x * bw);
      const vw = Math.round((rect.x + rect.w) * bw) - vx;
      const topY = Math.round(rect.y * bh);
      const botY = Math.round((rect.y + rect.h) * bh);
      const vh = botY - topY;
      const vy = Math.round(bh) - botY;

      renderer.shadowMap.autoUpdate = oldShadowAuto && i === 0;
      if (target) {
        target.viewport.set(vx, vy, vw, vh);
        target.scissor.set(vx, vy, vw, vh);
        target.scissorTest = true;
        renderer.setRenderTarget(target);
      } else {
        renderer.setScissorTest(true);
        renderer.setViewport(vx, vy, vw, vh);
        renderer.setScissor(vx, vy, vw, vh);
      }
      renderer.clearDepth();
      renderer.render(this.scene, camera);
    }

    renderer.shadowMap.autoUpdate = oldShadowAuto;
    renderer.setClearColor(this.oldClearColor, oldClearAlpha);
    renderer.autoClear = oldAutoClear;
    if (target) {
      target.viewport.set(0, 0, bw, bh);
      target.scissor.set(0, 0, bw, bh);
      target.scissorTest = false;
      renderer.setRenderTarget(target);
    } else {
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, bw, bh);
    }
  }
}

/** Up to this many flame bands distort the air at once (every boosting racer on screen). */
export const MAX_HAZE = 8;
const MAX_SAMPLES = 12;

/**
 * Computes the exact 5-mip Gaussian bloom buffer into `renderTargetsHorizontal[0]` without running
 * UnrealBloomPass's final additive blend back into `readBuffer` (avoiding a 4x MSAA full-screen
 * composite and a second 4x MSAA resolve on High). `GradeOutputPass` adds `bloomTexture` in-shader.
 */
const BLOOM_DIR_X = new THREE.Vector2(1.0, 0.0);
const BLOOM_DIR_Y = new THREE.Vector2(0.0, 1.0);

class DeferredBloomPass extends UnrealBloomPass {
  private readonly quad = new FullScreenQuad();
  private readonly savedClearColor = new THREE.Color();

  get bloomTexture(): THREE.Texture {
    return this.renderTargetsHorizontal[0].texture;
  }

  override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
    deltaTime: number,
    maskActive: boolean,
  ) {
    if (this.renderToScreen) {
      super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
      return;
    }
    renderer.getClearColor(this.savedClearColor);
    const savedClearAlpha = renderer.getClearAlpha();
    const oldAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setClearColor(this.clearColor, 0);
    if (maskActive) renderer.state.buffers.stencil.setTest(false);

    // 1. Extract bright areas
    const hp = this.highPassUniforms as Record<string, THREE.IUniform>;
    hp.tDiffuse.value = readBuffer.texture;
    hp.luminosityThreshold.value = this.threshold;
    this.quad.material = this.materialHighPassFilter;
    renderer.setRenderTarget(this.renderTargetBright);
    renderer.clear();
    this.quad.render(renderer);

    // 2. Blur all mips progressively
    let input = this.renderTargetBright;
    for (let i = 0; i < this.nMips; i++) {
      const mat = this.separableBlurMaterials[i];
      this.quad.material = mat;

      mat.uniforms.colorTexture.value = input.texture;
      mat.uniforms.direction.value = BLOOM_DIR_X;
      renderer.setRenderTarget(this.renderTargetsHorizontal[i]);
      renderer.clear();
      this.quad.render(renderer);

      mat.uniforms.colorTexture.value = this.renderTargetsHorizontal[i].texture;
      mat.uniforms.direction.value = BLOOM_DIR_Y;
      renderer.setRenderTarget(this.renderTargetsVertical[i]);
      renderer.clear();
      this.quad.render(renderer);

      input = this.renderTargetsVertical[i];
    }

    // 3. Composite all mips into renderTargetsHorizontal[0] (non-MSAA HalfFloat); GradeOutputPass adds it.
    this.quad.material = this.compositeMaterial;
    this.compositeMaterial.uniforms.bloomStrength.value = this.strength;
    this.compositeMaterial.uniforms.bloomRadius.value = this.radius;
    this.compositeMaterial.uniforms.bloomTintColors.value = this.bloomTintColors;
    renderer.setRenderTarget(this.renderTargetsHorizontal[0]);
    renderer.clear();
    this.quad.render(renderer);

    if (maskActive) renderer.state.buffers.stencil.setTest(true);
    renderer.setClearColor(this.savedClearColor, savedClearAlpha);
    renderer.autoClear = oldAutoClear;
  }

  override dispose() {
    this.quad.dispose();
    super.dispose();
  }
}

/**
 * One fused output pass: optional bloom add + screen-edge motion blur / exhaust heat haze / nitro flash
 * in linear HDR, then ACES tone mapping, sRGB transfer, and the colour grade + vignette, in one
 * fragment shader. Replaces Bloom composite + MotionBlurPass + OutputPass + GradePass with one pass
 * and zero extra 4x MSAA resolves; output is mathematically identical.
 */
function gradeOutputUniforms() {
  return {
    tDiffuse: { value: null as THREE.Texture | null },
    tBloom: { value: null as THREE.Texture | null },
    uHasBloom: { value: 0 },
    uMotionActive: { value: 0 },
    uStrength: { value: 0 },
    uFlash: { value: 0 },
    uCentre: { value: new THREE.Vector2(0.5, 0.5) },
    uAspect: { value: 1.78 },
    uRadii: { value: new THREE.Vector4(0.2, 0.95, 8, 0) },
    uHazeCount: { value: 0 },
    uHazeStrength: { value: 0.0075 },
    uHazeSpeed: { value: 11 },
    uHaze: { value: Array.from({ length: MAX_HAZE }, () => new THREE.Vector4()) },
    uHazeK: { value: Array.from({ length: MAX_HAZE }, () => new THREE.Vector2()) },
    toneMappingExposure: { value: 1 },
    uSaturation: { value: RENDER.saturation },
    uContrast: { value: RENDER.contrast },
    uShadowCool: { value: RENDER.shadowCool },
    uHighlightWarm: { value: RENDER.highlightWarm },
    uShadowTint: { value: new THREE.Color(RENDER.shadowTint) },
    uVignette: { value: RENDER.vignetteStrength },
  };
}

const GradeOutputShader = {
  name: 'GradeOutputShader',
  vertexShader: /* glsl */ `
    precision highp float;
    uniform mat4 modelViewMatrix;
    uniform mat4 projectionMatrix;
    attribute vec3 position;
    attribute vec2 uv;
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform sampler2D tBloom;
    uniform float uHasBloom;
    uniform float uMotionActive;
    uniform float uStrength;
    uniform float uFlash;
    uniform vec2 uCentre;
    uniform float uAspect;
    uniform vec4 uRadii;
    uniform int uHazeCount;
    uniform float uHazeStrength;
    uniform float uHazeSpeed;
    uniform vec4 uHaze[${MAX_HAZE}];
    uniform vec2 uHazeK[${MAX_HAZE}];
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uShadowCool;
    uniform float uHighlightWarm;
    uniform vec3 uShadowTint;
    uniform float uVignette;
    #include <tonemapping_pars_fragment>
    #include <colorspace_pars_fragment>
    varying vec2 vUv;

    vec4 sampleHdr(vec2 uv) {
      vec4 c = texture2D(tDiffuse, uv);
      if (uHasBloom > 0.5) c.rgb += texture2D(tBloom, uv).rgb;
      return c;
    }

    void main() {
      vec4 tex;
      if (uMotionActive > 0.5) {
        vec2 asp = vec2(uAspect, 1.0);
        vec2 uv = vUv;
        // Heat haze: the air along each flame band wobbles with a tapered plume and upward shimmer.
        for (int k = 0; k < ${MAX_HAZE}; k++) {
          if (k >= uHazeCount) break;
          vec2 a = uHaze[k].xy * asp;
          vec2 b = uHaze[k].zw * asp;
          vec2 p = uv * asp;
          vec2 ab = b - a;
          float h = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
          float distToAxis = length(p - (a + ab * h));
          float radial = pow(1.0 - smoothstep(0.0, uHazeK[k].x * (1.0 + 0.35 * h), distToAxis), 1.6);
          float plume = smoothstep(0.0, 0.14, h) * (1.0 - 0.85 * h);
          float m = radial * (0.28 + 0.72 * plume) * uHazeK[k].y;
          if (m > 0.001) {
            float t = uRadii.w * uHazeSpeed;
            vec2 w1 = vec2(sin(p.y * 74.0 - t + p.x * 23.0), cos(p.y * 55.0 - t * 0.85 - p.x * 31.0));
            vec2 w2 = vec2(cos(p.y * 131.0 - t * 1.4 - p.x * 41.0), sin(p.y * 107.0 - t * 1.2 + p.x * 37.0)) * 0.45;
            uv += (w1 + w2) * m * uHazeStrength / asp;
          }
        }
        // Edge blur: smear toward the sharp centre, more toward the screen edge.
        vec2 toC = uCentre - uv;
        float halfDiag = 0.5 * length(asp);
        float dist = length(toC * asp) / halfDiag;
        float edge = smoothstep(uRadii.x, uRadii.y, dist);
        float amt = uStrength * edge;
        if (amt < 0.0004) {
          tex = sampleHdr(uv);
        } else {
          int n = int(uRadii.z);
          vec4 sum = vec4(0.0);
          for (int i = 0; i < ${MAX_SAMPLES}; i++) {
            if (i >= n) break;
            float t = (float(i) + 0.5) / float(n);
            sum += sampleHdr(uv + toC * amt * t);
          }
          tex = sum / float(n);
        }
        // Nitro punch: a warm flash at the edges (HDR, tone-mapped below).
        tex.rgb += vec3(1.0, 0.78, 0.45) * uFlash * smoothstep(0.3, 1.0, dist);
      } else {
        tex = sampleHdr(vUv);
      }

      // As three's OutputPass: tone mapping (ACES in this game), then the sRGB transfer.
      #if defined(ACES_FILMIC_TONE_MAPPING)
        tex.rgb = ACESFilmicToneMapping(tex.rgb);
      #elif defined(LINEAR_TONE_MAPPING)
        tex.rgb = LinearToneMapping(tex.rgb);
      #elif defined(NEUTRAL_TONE_MAPPING)
        tex.rgb = NeutralToneMapping(tex.rgb);
      #endif
      #ifdef SRGB_TRANSFER
        tex = sRGBTransferOETF(tex);
      #endif

      // Daylight grade on the display-referred colour: arcade vibrancy and crisp daylight contrast...
      vec3 c = tex.rgb;
      float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(luma), c, uSaturation);
      c = (c - 0.5) * uContrast + 0.5;
      // ...then a subtle cool-shadow / warm-highlight split tone + cinematic vignette.
      float sh = (1.0 - smoothstep(0.08, 0.55, luma)) * uShadowCool;
      float hi = smoothstep(0.45, 0.95, luma) * uHighlightWarm;
      vec3 shOffset = (uShadowTint - vec3(0.18)) * 0.62;
      c += shOffset * sh;
      c += vec3(0.08, 0.04, -0.03) * hi;
      vec2 vOff = vUv - 0.5;
      float vig = smoothstep(0.32, 0.92, dot(vOff, vOff) * 2.2);
      c *= 1.0 - vig * uVignette;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), tex.a);
    }
  `,
};

/** Renderer tone mappings the grade-output shader supports (the game uses ACES). */
const TONE_MAPPING_DEFINES: Partial<Record<THREE.ToneMapping, string>> = {
  [THREE.ACESFilmicToneMapping]: 'ACES_FILMIC_TONE_MAPPING',
  [THREE.LinearToneMapping]: 'LINEAR_TONE_MAPPING',
  [THREE.NeutralToneMapping]: 'NEUTRAL_TONE_MAPPING',
};

class GradeOutputPass extends Pass {
  readonly uniforms = gradeOutputUniforms();
  private readonly material = new THREE.RawShaderMaterial({
    name: GradeOutputShader.name,
    uniforms: this.uniforms,
    vertexShader: GradeOutputShader.vertexShader,
    fragmentShader: GradeOutputShader.fragmentShader,
  });
  private readonly quad = new FullScreenQuad(this.material);
  private colorSpace: string | null = null;
  private toneMapping: THREE.ToneMapping | null = null;
  private bloomSource: DeferredBloomPass | null = null;
  private motionSource: MotionBlurPass | null = null;

  attachBloom(bloom: DeferredBloomPass) {
    this.bloomSource = bloom;
  }

  attachMotion(motion: MotionBlurPass) {
    this.motionSource = motion;
  }

  override setSize(w: number, h: number) {
    this.motionSource?.setSize(w, h);
  }

  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    // Only swap when writing into writeBuffer (Low preset before FXAA); on High (renderToScreen = true)
    // keep readBuffer anchored on the 4x MSAA scene target across frames.
    this.needsSwap = !this.renderToScreen;
    this.uniforms.tDiffuse.value = readBuffer.texture;
    const hasBloom = Boolean(this.bloomSource?.enabled);
    this.uniforms.uHasBloom.value = hasBloom ? 1 : 0;
    this.uniforms.tBloom.value = hasBloom ? this.bloomSource!.bloomTexture : readBuffer.texture;

    const m = this.motionSource;
    const motionOn = Boolean(m?.enabled);
    this.uniforms.uMotionActive.value = motionOn ? 1 : 0;
    if (motionOn && m) {
      const mu = m.uniforms;
      this.uniforms.uStrength.value = mu.uStrength.value;
      this.uniforms.uFlash.value = mu.uFlash.value;
      this.uniforms.uCentre.value.copy(mu.uCentre.value as THREE.Vector2);
      this.uniforms.uAspect.value = mu.uAspect.value;
      this.uniforms.uRadii.value.copy(mu.uRadii.value as THREE.Vector4);
      this.uniforms.uHazeCount.value = mu.uHazeCount.value;
      this.uniforms.uHazeStrength.value = mu.uHazeStrength.value;
      this.uniforms.uHazeSpeed.value = mu.uHazeSpeed.value;
      const srcHaze = mu.uHaze.value as THREE.Vector4[];
      const srcHazeK = mu.uHazeK.value as THREE.Vector2[];
      const count = mu.uHazeCount.value as number;
      for (let i = 0; i < count; i++) {
        this.uniforms.uHaze.value[i].copy(srcHaze[i]);
        this.uniforms.uHazeK.value[i].copy(srcHazeK[i]);
      }
    }

    // RENDER is the source of truth, so preset switches and tuning edits always take effect.
    renderer.toneMappingExposure = RENDER.exposure;
    this.uniforms.toneMappingExposure.value = renderer.toneMappingExposure;
    if (this.colorSpace !== renderer.outputColorSpace || this.toneMapping !== renderer.toneMapping) {
      this.colorSpace = renderer.outputColorSpace;
      this.toneMapping = renderer.toneMapping;
      const defines: Record<string, string> = {};
      if (THREE.ColorManagement.getTransfer(this.colorSpace) === THREE.SRGBTransfer) defines.SRGB_TRANSFER = '';
      const tm = TONE_MAPPING_DEFINES[this.toneMapping];
      if (tm) defines[tm] = '';
      this.material.defines = defines;
      this.material.needsUpdate = true;
    }
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    if (!this.renderToScreen && this.clear) renderer.clear();
    this.quad.render(renderer);
  }

  dispose() {
    this.material.dispose();
    this.quad.dispose();
  }
}

/** FXAA on the final display-referred image (Low preset). Keeps its texel size in step with the composer. */
class FxaaPass extends ShaderPass {
  constructor() {
    super(FXAAShader);
  }
  setSize(w: number, h: number) {
    (this.uniforms.resolution.value as THREE.Vector2).set(1 / Math.max(w, 1), 1 / Math.max(h, 1));
  }
}

function motionBlurShader() {
  return {
    name: 'MotionBlurShader',
    uniforms: {
      tDiffuse: { value: null as THREE.Texture | null },
      uStrength: { value: 0 },
      uFlash: { value: 0 },
      uCentre: { value: new THREE.Vector2(0.5, 0.5) },
      uAspect: { value: 1.78 },
      uRadii: { value: new THREE.Vector4(0.2, 0.95, 8, 0) }, // inner, outer, samples, time
      uHazeCount: { value: 0 },
      uHazeStrength: { value: 0.0075 },
      uHazeSpeed: { value: 11 },
      uHaze: { value: Array.from({ length: MAX_HAZE }, () => new THREE.Vector4()) }, // flame band a.xy, b.xy (uv)
      uHazeK: { value: Array.from({ length: MAX_HAZE }, () => new THREE.Vector2()) }, // radius (uv-y), intensity
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform float uStrength;
      uniform float uFlash;
      uniform vec2 uCentre;
      uniform float uAspect;
      uniform vec4 uRadii;
      uniform int uHazeCount;
      uniform float uHazeStrength;
      uniform float uHazeSpeed;
      uniform vec4 uHaze[${MAX_HAZE}];
      uniform vec2 uHazeK[${MAX_HAZE}];
      varying vec2 vUv;
      void main() {
        vec2 asp = vec2(uAspect, 1.0);
        vec2 uv = vUv;
        // Heat haze: the air along each flame band wobbles with a tapered plume and upward shimmer.
        for (int k = 0; k < ${MAX_HAZE}; k++) {
          if (k >= uHazeCount) break;
          vec2 a = uHaze[k].xy * asp;
          vec2 b = uHaze[k].zw * asp;
          vec2 p = uv * asp;
          vec2 ab = b - a;
          float h = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
          float distToAxis = length(p - (a + ab * h));
          float radial = pow(1.0 - smoothstep(0.0, uHazeK[k].x * (1.0 + 0.35 * h), distToAxis), 1.6);
          float plume = smoothstep(0.0, 0.14, h) * (1.0 - 0.85 * h);
          float m = radial * (0.28 + 0.72 * plume) * uHazeK[k].y;
          if (m > 0.001) {
            float t = uRadii.w * uHazeSpeed;
            vec2 w1 = vec2(sin(p.y * 74.0 - t + p.x * 23.0), cos(p.y * 55.0 - t * 0.85 - p.x * 31.0));
            vec2 w2 = vec2(cos(p.y * 131.0 - t * 1.4 - p.x * 41.0), sin(p.y * 107.0 - t * 1.2 + p.x * 37.0)) * 0.45;
            uv += (w1 + w2) * m * uHazeStrength / asp;
          }
        }
        // Edge blur: smear toward the sharp centre, more toward the screen edge.
        vec2 toC = uCentre - uv;
        float halfDiag = 0.5 * length(asp);
        float dist = length(toC * asp) / halfDiag;
        float edge = smoothstep(uRadii.x, uRadii.y, dist);
        float amt = uStrength * edge;
        vec4 tex;
        if (amt < 0.0004) {
          tex = texture2D(tDiffuse, uv);
        } else {
          int n = int(uRadii.z);
          vec4 sum = vec4(0.0);
          for (int i = 0; i < ${MAX_SAMPLES}; i++) {
            if (i >= n) break;
            float t = (float(i) + 0.5) / float(n);
            sum += texture2D(tDiffuse, uv + toC * amt * t);
          }
          tex = sum / float(n);
        }
        // Nitro punch: a warm flash at the edges (HDR, so it blooms nowhere; the grade tone-maps it).
        tex.rgb += vec3(1.0, 0.78, 0.45) * uFlash * smoothstep(0.3, 1.0, dist);
        gl_FragColor = tex;
      }
    `,
  };
}

/**
 * Screen-edge motion blur, nitro flash and exhaust heat haze in one cheap pass between bloom and
 * grade. It disables itself (the composer then skips it) when there is nothing to draw, and always on
 * the Low preset. `screenFx.ts` feeds it each frame.
 */
export class MotionBlurPass extends ShaderPass {
  /** Set by the preset: false on Low. */
  allowed = true;
  strength = 0;
  flash = 0;
  private hazeCount = 0;

  constructor() {
    super(motionBlurShader());
    this.enabled = false;
  }

  clearHaze() {
    this.hazeCount = 0;
  }

  /** One flame band in screen UV (a to b), `radius` in screen-height units. False when full. */
  addHaze(ax: number, ay: number, bx: number, by: number, radius: number, intensity: number): boolean {
    if (this.hazeCount >= MAX_HAZE) return false;
    (this.uniforms.uHaze.value as THREE.Vector4[])[this.hazeCount].set(ax, ay, bx, by);
    (this.uniforms.uHazeK.value as THREE.Vector2[])[this.hazeCount].set(radius, intensity);
    this.hazeCount++;
    return true;
  }

  /** Pushes this frame's values; the pass is skipped when it would change nothing. */
  commit(time: number) {
    const u = this.uniforms;
    u.uStrength.value = this.strength;
    u.uFlash.value = this.flash;
    u.uHazeCount.value = this.hazeCount;
    u.uHazeStrength.value = MOTION_BLUR.hazeStrength;
    u.uHazeSpeed.value = MOTION_BLUR.hazeSpeed;
    (u.uCentre.value as THREE.Vector2).set(0.5, MOTION_BLUR.centreY);
    (u.uRadii.value as THREE.Vector4).set(
      MOTION_BLUR.innerRadius, MOTION_BLUR.outerRadius, Math.min(MAX_SAMPLES, Math.max(2, Math.round(MOTION_BLUR.samples))), time,
    );
    this.enabled = this.allowed && (this.strength > 0.0004 || this.flash > 0.002 || this.hazeCount > 0);
  }

  setSize(w: number, h: number) {
    this.uniforms.uAspect.value = w / Math.max(h, 1);
  }
}

function makeTarget(w: number, h: number, samples: number, depthBuffer = true) {
  return new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType, // keep HDR values > 1 so emissive colours bloom
    samples,
    depthBuffer,
    // Nothing after RenderPass reads depth, so skip the MSAA depth/stencil resolve that three.js
    // otherwise blits after every pass into this target. On ANGLE/D3D11 that blit cost ~15 ms a frame
    // on an Intel UHD 770 at 1080p; output is pixel-identical.
    resolveDepthBuffer: false,
    resolveStencilBuffer: false,
  });
}

/**
 * Assigns an asymmetric pair to `composer`: `renderTarget1` (`readBuffer`) holds the 3D scene with
 * optional MSAA + depth, while `renderTarget2` (`writeBuffer`) is a lightweight non-MSAA, depthless
 * target used only by post-FX swaps (e.g. GradeOutputPass → FxaaPass on Low).
 */
function assignComposerTargets(composer: EffectComposer, samples: number) {
  composer.renderTarget1.dispose();
  composer.renderTarget2.dispose();
  const sceneTarget = makeTarget(1, 1, samples, true);
  const postTarget = makeTarget(1, 1, 0, false);
  composer.renderTarget1 = sceneTarget;
  composer.renderTarget2 = postTarget;
  composer.readBuffer = sceneTarget;
  composer.writeBuffer = postTarget;
}

interface ActivePostFx {
  bloom: UnrealBloomPass;
  grade: GradeOutputPass;
  splitCount: number;
  applyPreset(): void;
}
let active: ActivePostFx | null = null;

/**
 * Post-fx chain: scene (4x MSAA on High) → deferred bloom mips → fused output (bloom add + motion
 * blur / haze + tone map + sRGB + grade) → FXAA (Low only).
 * When `splitViews` (>1 viewport) is passed, renders all split viewports into one shared composer
 * and scales heavy passes down for lab/integrated GPU budgets.
 */
export function createPostFx(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  splitViews?: readonly SplitCameraViewport[],
) {
  const splitCount = splitViews && splitViews.length > 1 ? splitViews.length : 1;
  const composer = new EffectComposer(renderer, makeTarget(1, 1, GFX_SETTINGS[RENDER.gfxPreset].samples, true));
  assignComposerTargets(composer, GFX_SETTINGS[RENDER.gfxPreset].samples);
  composer.addPass(splitCount > 1 ? new SplitRenderPass(scene, splitViews!) : new RenderPass(scene, camera));
  const bloom = new DeferredBloomPass(new THREE.Vector2(1, 1), RENDER.bloomStrength, RENDER.bloomRadius, RENDER.bloomThreshold);
  composer.addPass(bloom);
  const motion = new MotionBlurPass();
  const grade = new GradeOutputPass();
  grade.attachBloom(bloom);
  grade.attachMotion(motion);
  composer.addPass(grade);
  const fxaa = new FxaaPass();
  composer.addPass(fxaa);

  let preset: GfxPreset = RENDER.gfxPreset;
  /**
   * Sizes everything for the preset and the CSS canvas size. Bloom: High always uses the full composer
   * size (EffectComposer's own sizing), so it looks the same before and after a window resize; Low halves it.
   */
  const sync = (w: number, h: number) => {
    const s = GFX_SETTINGS[preset];
    const effectivePreset: GfxPreset = splitCount >= 3 && preset === 'high' ? 'low' : preset;
    const pr = gfxPixelRatio(effectivePreset, window.devicePixelRatio, w, h);
    if (renderer.getPixelRatio() !== pr) {
      renderer.setPixelRatio(pr);
      // setPixelRatio resizes the buffer to the renderer's stored size; this applies the size passed in.
      renderer.setSize(w, h, false);
    }
    if (composer.renderTarget1.samples !== s.samples) {
      assignComposerTargets(composer, s.samples);
    }
    fxaa.enabled = s.fxaa;
    motion.allowed = splitCount === 1 && preset !== 'low';
    if (!motion.allowed) motion.enabled = false;
    composer.setPixelRatio(pr);
    composer.setSize(w, h); // sizes both targets and every pass (bloom at the full composer size)
    if (s.halfBloom || splitCount > 1) bloom.setSize((w * pr) / 2, (h * pr) / 2);
  };
  const size = new THREE.Vector2();
  renderer.getSize(size);
  sync(size.x, size.y);

  const self: ActivePostFx = {
    bloom,
    grade,
    splitCount,
    applyPreset() {
      preset = RENDER.gfxPreset;
      renderer.getSize(size);
      sync(size.x, size.y);
    },
  };
  active = self;
  refreshPostFx();

  return {
    composer,
    bloom,
    motion,
    resize(w: number, h: number) {
      sync(w, h);
    },
    dispose() {
      motion.dispose();
      for (const pass of composer.passes) {
        (pass as { dispose?: () => void }).dispose?.();
      }
      composer.dispose();
      if (active === self) active = null;
    },
  };
}

/** Pushes live colour-grade uniforms from RENDER without recreating the composer. */
export function refreshPostFx() {
  if (!active) return;
  const allowSplitBloom = active.splitCount <= 2 && !(active.splitCount === 2 && RENDER.gfxPreset === 'low');
  active.bloom.enabled = RENDER.bloomEnabled && allowSplitBloom;
  const u = active.grade.uniforms;
  u.uSaturation.value = RENDER.saturation;
  u.uContrast.value = RENDER.contrast;
  u.uShadowCool.value = RENDER.shadowCool;
  u.uHighlightWarm.value = RENDER.highlightWarm;
  (u.uShadowTint.value as THREE.Color).set(RENDER.shadowTint);
  u.uVignette.value = RENDER.vignetteEnabled ? RENDER.vignetteStrength : 0;
}

/** Switches the graphics preset live (render scale, MSAA vs FXAA, bloom size): no reload, no new composer. */
export function setGfxPreset(preset: GfxPreset) {
  RENDER.gfxPreset = preset;
  active?.applyPreset();
}
