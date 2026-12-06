# 0003: Rapier for crash physics

- **Status:** accepted, implemented in phase 2 (how: [0009](0009-rapier-car-bodies.md))
- **Date:** 2026-12-05

## Context

The game is heading toward street racing with civilian traffic, city tracks with elevation (highways, overpasses) and dramatic crashes. The custom model ([0001](0001-custom-arcade-physics.md)) can't do any of these well:
- it has no Y axis
- cars are treated as circles
- it has no rigid-body crash response

## Decision

Adopt **Rapier** (`@dimforge/rapier3d-compat`, WASM) as the physics engine.
- **Keep arcade handling on top:** `CarPhysics` becomes a controller that applies the [0002](0002-arcade-grip-model.md) grip and steering model to a Rapier rigid body. It is *not* a simulation vehicle.
- Do the port on the **current track first**, so handling can be checked against the existing tests before tracks change.

## Consequences

- Crashes, elevation, ramps and traffic knock-around become possible.
- Physics becomes asynchronous to initialise (WASM), and determinism needs care. The headless tests must keep working, because the `-compat` build runs in Node.
- The car's collision shape becomes a box or capsule instead of a circle, so AI spacing and traffic avoidance may need retuning.
- Watch performance once traffic density goes up. Traffic cars may stay kinematic until they're hit.
