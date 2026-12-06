// Rapier (WASM, inlined as base64 by the -compat build, so it also runs in Node for the tests).
// Node-safe: importing does nothing; the WASM is only compiled by `initPhysics()`.
import RAPIER from '@dimforge/rapier3d-compat';

let ready: Promise<void> | null = null;

/**
 * Compiles Rapier's WASM. Await it once before creating a `PhysicsWorld`: `main.ts` does before
 * building the `Game`, and the tests do in `test/setup.ts`. Safe to call more than once.
 */
export function initPhysics(): Promise<void> {
  return (ready ??= RAPIER.init());
}

export { RAPIER };
