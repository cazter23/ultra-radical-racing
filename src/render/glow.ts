import { Color } from 'three';

/** HDR colour (values > 1) so bloom picks it up. */
export function glow(hex: number, intensity: number) {
  return new Color(hex).multiplyScalar(intensity);
}
