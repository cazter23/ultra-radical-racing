import * as THREE from 'three';
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/** Blend the last presented car and lettering into the live preview, after grading.
 * A new selection during a glide starts from the composite already on screen. */
export function carTransition(composer: EffectComposer) {
  const pass = new ShaderPass({
    name: 'CarGlide',
    uniforms: {
      tDiffuse: { value: null }, previous: { value: null },
      progress: { value: 0 }, direction: { value: 1 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D tDiffuse, previous;
      uniform float progress, direction;
      void main() {
        float t = 1. - (1. - progress) * (1. - progress);
        float across = direction * clamp(vUv.x - .65, -.35, .35);
        float blend = smoothstep(0., 1., t + 1.5 * across * t * (1. - t));
        // Short horizontal drift with a soft leading edge. Keep the floor nearly still.
        float travel = .015 * direction * smoothstep(.17, .39, vUv.y);
        vec2 pan = vec2(travel, 0.);
        vec2 blur = pan * (.1 * 4. * blend * (1. - blend));
        vec3 color = vec3(0.);
        for (int i = -2; i <= 2; i++) {
          vec2 p = vUv + float(i) * blur;
          color += mix(texture2D(previous, p + pan * t).rgb,
                       texture2D(tDiffuse, p - pan * (1. - t)).rgb, blend);
        }
        gl_FragColor = vec4(color * .2, 1.);
      }`,
  });
  pass.enabled = false;
  composer.addPass(pass);
  let snapshot: THREE.FramebufferTexture | undefined;
  let started: number | undefined;
  let valid = false;
  function begin(direction: number, when: number) {
    if (!valid) return;
    pass.uniforms.direction.value = direction;
    pass.enabled = true;
    started = when;
  }
  function frame(now: number, active: boolean) {
    if (!active) valid = false;
    if (!pass.enabled) return;
    if (started === undefined) { pass.enabled = active; return; }
    // Start visibly on the first frame, even when its rAF timestamp predates the key event.
    const t = .14 + Math.max(0, now - started) / 230;
    pass.enabled = active && t < 1;
    pass.uniforms.progress.value = Math.min(t, 1);
  }
  function remember(interrupted: boolean) {
    // Keep the last preview on the GPU before input arrives. Freeze it during a blend,
    // unless another input needs the current composite as its starting point.
    if (started === undefined) pass.enabled = false;
    if (pass.enabled && !interrupted) return;
    const { renderer } = composer;
    const { width, height } = renderer.domElement;
    if (!snapshot || snapshot.image.width !== width || snapshot.image.height !== height) {
      snapshot?.dispose();
      snapshot = new THREE.FramebufferTexture(width, height);
      snapshot.minFilter = snapshot.magFilter = THREE.LinearFilter;
      pass.uniforms.previous.value = snapshot;
      // Warm the shader with an identity frame as the picker opens.
      pass.uniforms.progress.value = 1;
      pass.enabled = true;
      started = undefined;
    }
    renderer.copyFramebufferToTexture(snapshot);
    valid = true;
  }
  return { begin, frame, remember, get blending() { return pass.enabled && started !== undefined; },
    dispose() { snapshot?.dispose(); } };
}
