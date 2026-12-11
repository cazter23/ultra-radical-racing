import type * as THREE from 'three';
import { RENDER } from '../renderConfig';
import { DRIVING_FX } from './drivingFxConfig';
import { ParticlePool } from './particlePool';

/** The particle pools shared by the driving and nitro effect systems. */
export interface FxPools {
  /** Tyre smoke, landing dust, backfire and end-of-boost puffs (normal blend). */
  smoke: ParticlePool;
  /** Hot sparks: heat-coloured, stretched, bounce once off the road (additive). */
  sparks: ParticlePool;
  /** Short HDR glows for contact and backfire flashes (additive). */
  flash: ParticlePool;
  update(dt: number): void;
  clear(): void;
  dispose(): void;
}

/** Builds the pools and adds them to `scene`. ?gfx=low halves every count. */
export function createFxPools(scene: THREE.Scene): FxPools {
  const scale = RENDER.gfxPreset === 'low' ? 0.5 : 1;
  const smoke = new ParticlePool(Math.round(DRIVING_FX.smokePool * scale), { additive: false, stretch: 0 });
  const sparks = new ParticlePool(Math.round(DRIVING_FX.sparkPool * scale), { additive: true, stretch: DRIVING_FX.sparkStretch, heat: true });
  const flash = new ParticlePool(Math.round(64 * scale), { additive: true, stretch: 0 });
  scene.add(smoke.mesh, sparks.mesh, flash.mesh);
  return {
    smoke, sparks, flash,
    update(dt) { smoke.update(dt); sparks.update(dt); flash.update(dt); },
    clear() { smoke.clear(); sparks.clear(); flash.clear(); },
    dispose() { smoke.dispose(); sparks.dispose(); flash.dispose(); },
  };
}
