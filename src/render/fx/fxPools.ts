import type * as THREE from 'three';
import { RENDER } from '../renderConfig';
import { DRIVING_FX } from './drivingFxConfig';
import { GroundGlow } from './groundGlow';
import { ParticlePool } from './particlePool';

/** The particle pools shared by the driving, nitro and wind effect systems. */
export interface FxPools {
  /** Tyre smoke, landing dust, backfire and end-of-boost puffs (normal blend). */
  smoke: ParticlePool;
  /** Hot sparks: heat-coloured, stretched, bounce once off the road (additive). */
  sparks: ParticlePool;
  /** Short HDR glows for contact and backfire flashes (additive). */
  flash: ParticlePool;
  /** Matte grit and paper bits the wake drags along the road (normal blend). */
  debris: ParticlePool;
  /** Light on the road, barrier and car rear: nitro flame, scraping sparks, hit pulses (additive decals). */
  glow: GroundGlow;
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
  const debris = new ParticlePool(Math.round(DRIVING_FX.debrisPool * scale), { additive: false, stretch: 0, debris: true });
  const glow = new GroundGlow(Math.round(DRIVING_FX.glowPool * scale));
  scene.add(glow.mesh, smoke.mesh, debris.mesh, sparks.mesh, flash.mesh);
  return {
    smoke, sparks, flash, debris, glow,
    update(dt) { smoke.update(dt); debris.update(dt); sparks.update(dt); flash.update(dt); glow.update(dt); },
    clear() { smoke.clear(); debris.clear(); sparks.clear(); flash.clear(); glow.clear(); },
    dispose() { smoke.dispose(); debris.dispose(); sparks.dispose(); flash.dispose(); glow.dispose(); },
  };
}
