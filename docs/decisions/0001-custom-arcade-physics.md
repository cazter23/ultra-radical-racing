# 0001: Custom arcade physics for the prototype

- **Status:** accepted. It will be superseded by [0003](0003-rapier-for-crashes.md) when phase 2 lands.
- **Date:** 2026-12-05

## Context

The prototype needed a car that feels fast and arcadey on a flat track. Rapier was optional. Its raycast vehicle tends toward sim behaviour and is harder to tune for "forgiving".

## Decision

Use a hand-written kinematic car model (`CarPhysics`) on the flat XZ plane:
- Walls are resolved analytically against the track centreline: lateral offset versus half-width.
- Car-vs-car is circle separation plus an impulse.
- No physics engine dependency.

## Consequences

- Handling is easy to tune and fully deterministic, which makes it easy to test headlessly.
- There's no elevation, no real crash dynamics, and cars are crude circles. That's fine for a prototype, not for street racing with traffic.
- `CarPhysics` keeps a small public surface (`step`, `placeAt`, `proj`, `speed`, `fwdSpeed`, `nitro`), so it can become a controller over Rapier later without touching AI, camera or visuals.
