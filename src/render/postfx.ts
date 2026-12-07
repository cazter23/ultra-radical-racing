import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { GFX_SETTINGS, gfxPixelRatio, type GfxPreset } from './gpuClass';
import { RENDER } from './renderConfig';

/**
 * One output pass: three's tone mapping, then the sRGB transfer, then the daylight colour grade, in one
 * fragment shader. It replaces OutputPass + a separate grade ShaderPass (one full-screen pass and one
 * HalfFloat round trip fewer). The grade still runs after tone mapping and sRGB, so the look is unchanged.
 */
const GradeOutputShader = {
  name: 'GradeOutputShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    toneMappingExposure: { value: 1 },
    uSaturation: { value: RENDER.saturation },
    uContrast: { value: RENDER.contrast },
    uShadowCool: { value: RENDER.shadowCool },
    uHighlightWarm: { value: RENDER.highlightWarm },
  },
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
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uShadowCool;
    uniform float uHighlightWarm;
    #include <tonemapping_pars_fragment>
    #include <colorspace_pars_fragment>
    varying vec2 vUv;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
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
      // ...then a subtle cool-shadow / warm-highlight split tone.
      float sh = (1.0 - smoothstep(0.08, 0.55, luma)) * uShadowCool;
      float hi = smoothstep(0.45, 0.95, luma) * uHighlightWarm;
      c += vec3(-0.04, 0.02, 0.14) * sh;
      c += vec3(0.09, 0.04, -0.04) * hi;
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
  readonly uniforms = THREE.UniformsUtils.clone(GradeOutputShader.uniforms);
  private readonly material = new THREE.RawShaderMaterial({
    name: GradeOutputShader.name,
    uniforms: this.uniforms,
    vertexShader: GradeOutputShader.vertexShader,
    fragmentShader: GradeOutputShader.fragmentShader,
  });
  private readonly quad = new FullScreenQuad(this.material);
  private colorSpace: string | null = null;
  private toneMapping: THREE.ToneMapping | null = null;

  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    this.uniforms.tDiffuse.value = readBuffer.texture;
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

function makeTarget(w: number, h: number, samples: number) {
  return new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType, // keep HDR values > 1 so emissive colours bloom
    samples,
    // Nothing after RenderPass reads depth, so skip the MSAA depth/stencil resolve that three.js
    // otherwise blits after every pass into this target. On ANGLE/D3D11 that blit cost ~15 ms a frame
    // on an Intel UHD 770 at 1080p; output is pixel-identical. The composer's clone inherits these.
    resolveDepthBuffer: false,
    resolveStencilBuffer: false,
  });
}

interface ActivePostFx {
  grade: GradeOutputPass;
  applyPreset(): void;
}
let active: ActivePostFx | null = null;

/**
 * Post-fx chain: scene → bloom → grade output (tone map + sRGB + grade) → FXAA (Low only).
 * Owns the drawing-buffer pixel ratio too, since it depends on the graphics preset (RENDER.gfxPreset).
 */
export function createPostFx(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  const composer = new EffectComposer(renderer, makeTarget(1, 1, GFX_SETTINGS[RENDER.gfxPreset].samples));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), RENDER.bloomStrength, RENDER.bloomRadius, RENDER.bloomThreshold);
  composer.addPass(bloom);
  const grade = new GradeOutputPass();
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
    const pr = gfxPixelRatio(preset, window.devicePixelRatio, w, h);
    if (renderer.getPixelRatio() !== pr) renderer.setPixelRatio(pr);
    if (composer.renderTarget1.samples !== s.samples) {
      // New ping-pong pair at the preset's sample count; reset() disposes the old pair.
      composer.reset(makeTarget(1, 1, s.samples));
    }
    fxaa.enabled = s.fxaa;
    composer.setPixelRatio(pr);
    composer.setSize(w, h); // sizes both targets and every pass (bloom at the full composer size)
    if (s.halfBloom) bloom.setSize((w * pr) / 2, (h * pr) / 2);
  };
  const size = new THREE.Vector2();
  renderer.getSize(size);
  sync(size.x, size.y);

  const self: ActivePostFx = {
    grade,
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
    resize(w: number, h: number) {
      sync(w, h);
    },
    dispose() {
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
  const u = active.grade.uniforms;
  u.uSaturation.value = RENDER.saturation;
  u.uContrast.value = RENDER.contrast;
  u.uShadowCool.value = RENDER.shadowCool;
  u.uHighlightWarm.value = RENDER.highlightWarm;
}

/** Switches the graphics preset live (render scale, MSAA vs FXAA, bloom size): no reload, no new composer. */
export function setGfxPreset(preset: GfxPreset) {
  RENDER.gfxPreset = preset;
  active?.applyPreset();
}
