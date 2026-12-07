/**
 * A unit of per-tick work. `Game` keeps two ordered lists:
 *  - fixed-step systems run `step(dt)` at 120 Hz (dt is always 1/120);
 *  - per-frame systems run `frame(dt, alpha, time)` once per rendered frame,
 *    where `alpha` is the leftover fraction of a step (for interpolation) and
 *    `time` is wall-clock seconds.
 */
export interface System {
  step?(dt: number): void;
  frame?(dt: number, alpha: number, time: number): void;
  dispose?(): void;
}
