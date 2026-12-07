import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { RENDER } from './renderConfig';

const DaylightGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSaturation: { value: RENDER.saturation },
    uContrast: { value: RENDER.contrast },
    uShadowCool: { value: RENDER.shadowCool },
    uHighlightWarm: { value: RENDER.highlightWarm },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uShadowCool;
    uniform float uHighlightWarm;
    varying vec2 vUv;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 c = tex.rgb;
      float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
      // Selective arcade vibrancy & crisp daylight contrast
      c = mix(vec3(luma), c, uSaturation);
      c = (c - 0.5) * uContrast + 0.5;
      // Subtle cool-shadow / warm-highlight arcade split tone
      float sh = (1.0 - smoothstep(0.08, 0.55, luma)) * uShadowCool;
      float hi = smoothstep(0.45, 0.95, luma) * uHighlightWarm;
      c += vec3(-0.04, 0.02, 0.14) * sh;
      c += vec3(0.09, 0.04, -0.04) * hi;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), tex.a);
    }
  `,
};

let activeGrade: ShaderPass | null = null;

export function createPostFx(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  const size = renderer.getSize(new THREE.Vector2());
  const target = new THREE.WebGLRenderTarget(size.x, size.y, {
    type: THREE.HalfFloatType, // keep HDR values > 1 so emissive colours bloom
    samples: 4,
    // Nothing after RenderPass reads depth, so skip the MSAA depth/stencil resolve that three.js
    // otherwise blits after every pass into this target. On ANGLE/D3D11 that blit cost ~15 ms a frame
    // on an Intel UHD 770 at 1080p; output is pixel-identical. The composer's clone inherits these.
    resolveDepthBuffer: false,
    resolveStencilBuffer: false,
  });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(size.x / 2, size.y / 2),
    RENDER.bloomStrength,
    RENDER.bloomRadius,
    RENDER.bloomThreshold,
  );
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(DaylightGradeShader);
  composer.addPass(grade);
  activeGrade = grade;
  refreshPostFx();

  return {
    composer,
    bloom,
    resize(w: number, h: number) {
      composer.setSize(w, h);
      bloom.setSize(w / 2, h / 2);
    },
    dispose() {
      for (const pass of composer.passes) {
        (pass as { dispose?: () => void }).dispose?.();
      }
      composer.dispose();
      if (activeGrade === grade) activeGrade = null;
    },
  };
}

/** Pushes live colour-grade uniforms from RENDER without recreating the composer. */
export function refreshPostFx() {
  if (!activeGrade) return;
  activeGrade.uniforms.uSaturation.value = RENDER.saturation;
  activeGrade.uniforms.uContrast.value = RENDER.contrast;
  activeGrade.uniforms.uShadowCool.value = RENDER.shadowCool;
  activeGrade.uniforms.uHighlightWarm.value = RENDER.highlightWarm;
}
