# 0005: Systems plus an event bus; physics stays bus-unaware

- **Status:** accepted
- **Date:** 2026-12-05

## Context

`main.ts` held setup, spawning and the whole frame loop, and `src/config.ts` held every tunable. The next phases (audio, particles, traffic, race logic) each needed to touch both, so parallel agents would conflict. Gameplay moments such as wall hits were only polled flags on `CarPhysics`, with one hard-coded consumer (camera shake) inside the loop.

## Decision

- **`Game` owns a world and two ordered lists of systems.** A system is `{ step?(dt), frame?(dt, alpha, time) }`, a plain closure over the world and bus.
  - Fixed-step systems (120 Hz): driving → collisions → event detection.
  - Per-frame systems: visuals → camera → bloom kick → HUD → render.
  - New features add a system rather than editing the loop.
- **A hand-written typed event bus** (`game/events.ts`, about 30 lines). Events: `wallHit`, `nearMiss`, `driftStart/End`, `nitroStart/End`, `carHit`. Each fires once per transition.
- **`CarPhysics` stays unaware of the bus.** The `eventDetection` fixed-step system compares each car's flags (`wallImpact`, `nearMissWall`, `nearMissCar`, `drifting`, `boosting`) with the previous step and emits on changes. `collideCars` returns its contacts for `carHit`. The flags stay; the HUD and tests read them.
- **Config is split per area**, next to the code it tunes (`carConfig`, `nitroConfig`, `aiConfig`, `cameraConfig`, `renderConfig`, `trackConfig`), with no catch-all re-export.
- **No ECS framework and no new dependencies.**

## Why

- **Physics bus-unaware:** the phase 2 Rapier port replaces the physics internals. If events were emitted inside `CarPhysics`, they would have to be re-implemented on top of Rapier. As state-diffing in one system, the events survive the port unchanged. It also keeps `CarPhysics` Node-safe and its tests free of event plumbing, and keeps events deterministic, since they come from the fixed step.
- **No ECS:** the game has a handful of cars and about eight systems. An ECS would add a dependency and a data-layout style for no measurable gain, and would obscure the hand-tuned arcade model. Plain objects plus ordered functions give the same extension point (add a system) with nothing to learn. If traffic needs hundreds of entities, revisit with evidence.
- **Per-area config:** every task edited the one file, so parallel agents conflicted.

## Consequences

- Audio, particles and scoring subscribe to events instead of polling flags. New code should not read `CarPhysics` flags for gameplay reactions.
- Event semantics are defined in the detector, not in physics. A scrape along a wall is one `wallHit` (hits within 0.25 s of each other merge), so the camera shake on a long scrape now fires once rather than once per physics step.
- System order is part of the contract. Changing it needs a note in ARCHITECTURE.md.
- Phase 2 keeps `world.contacts` as the seam: Rapier contacts replace `collideCars`'s return value, and `eventDetection` is unchanged.
- `Game.ts` and the per-frame systems are browser-only and untested headlessly. Keep logic in Node-safe step systems and subscribers where it can be tested.
