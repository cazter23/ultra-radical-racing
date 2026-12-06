// Input and gamepad rumble tuning. Mutable so the lil-gui panel can edit values live;
// always read `INPUT.x` at the point of use. Node-safe.
export const INPUT = {
  /** Left-stick radial deadzone (0..0.5). Deflections inside this circle read as 0. */
  stickDeadzone: 0.12,
  /** Left-stick response curve exponent (>= 1; higher = gentler near centre, ±1 at full lock). */
  steerCurve: 1.6,
  /** Trigger deadzone for LT (brake/reverse) and RT (throttle). */
  triggerDeadzone: 0.05,

  /** Global gamepad vibration switch. */
  rumbleEnabled: true,
  /** Global multiplier applied to all rumble strengths. */
  rumbleStrength: 1.0,

  /** Wall-hit peak rumble strength (scaled by impact up to rumbleWallFullImpact m/s). */
  rumbleWallHit: 0.9,
  /** Wall impact speed (m/s) that produces full wall-hit rumble. */
  rumbleWallFullImpact: 18,
  /** Wall impact below this (m/s) produces no rumble. */
  rumbleWallMinImpact: 1.5,

  /** Car-bump peak rumble strength (scaled by impulse up to rumbleCarFullImpulse m/s). */
  rumbleCarHit: 0.85,
  /** Landing peak strength; impact reaches full strength at 18 m/s, independent of FX. */
  rumbleLanding: 0.9,
  /** Car-contact impulse (m/s) that produces full car-hit rumble. */
  rumbleCarFullImpulse: 12,
  /** Car-contact impulse below this (m/s) produces no rumble. */
  rumbleCarMinImpulse: 0.75,

  /** Short tick strength on nearMiss (honours FX.enabled). */
  rumbleNearMiss: 0.35,
  /** Light pulse strength on nitroStart (honours FX.enabled). */
  rumbleNitroStart: 0.45,
  /** Low continuous rumble strength while boosting (honours FX.enabled). */
  rumbleNitroBoost: 0.22,
  /** Texture-like buzz strength while drifting (honours FX.enabled). */
  rumbleDrift: 0.25,
  /** Tiny tap strength on gearShift (honours FX.enabled). */
  rumbleGearShift: 0.14,
};
