// Vitest setup (vite.config.ts → test.setupFiles): compile Rapier's WASM once per test file,
// before any test builds a PhysicsWorld.
import { initPhysics } from '../src/physics/rapier';

await initPhysics();
