import { CAR } from './carConfig';

/** Cosmetic only. Exact damped-oscillator evolution avoids frame-rate-dependent landings. */
export class LandingSpring {
  offset = 0;
  velocity = 0;

  reset() {
    this.offset = this.velocity = 0;
  }

  land(impact: number) {
    if (!Number.isFinite(impact) || impact < CAR.landingImpactMin) return;
    this.velocity = Math.max(-CAR.landingImpulseMax,
      this.velocity - impact * CAR.landingImpulseScale);
  }

  step(dt: number) {
    if (dt <= 0 || (this.offset === 0 && this.velocity === 0)) return;
    const frequency = Math.max(1, CAR.landingSpringFrequency);
    const damping = Math.max(0, Math.min(0.99, CAR.landingSpringDamping));
    const decayRate = damping * frequency;
    const damped = frequency * Math.sqrt(1 - damping * damping);
    const decay = Math.exp(-decayRate * dt);
    const sin = Math.sin(damped * dt), cos = Math.cos(damped * dt);
    const x = this.offset, v = this.velocity;
    this.offset = decay * (x * cos + (v + decayRate * x) * sin / damped);
    this.velocity = decay * (v * cos - (decayRate * v + frequency * frequency * x) * sin / damped);
    const bounded = Math.max(-CAR.landingCompressionMax, Math.min(CAR.landingReboundMax, this.offset));
    if (bounded !== this.offset) {
      this.offset = bounded;
      this.velocity = 0;
    }
    if (Math.abs(this.offset) < 1e-6 && Math.abs(this.velocity) < 1e-5) this.reset();
  }
}
