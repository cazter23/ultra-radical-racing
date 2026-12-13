# 0016: One renderer and a DOM screen stack

- **Status:** accepted
- **Date:** 2026-12-13

## Context

A menu-driven game needs to move between preview, setup, race, pause and results without creating a new renderer or leaking scene resources. Screen navigation also needs one place to handle keyboard and gamepad input.

## Decision

The application owns one renderer and routes boot through `main.ts` to either a standalone showroom or `ui/app.ts:runApp()`. The app owns the screen stack and transitions between showroom and `Game`. It prepares races with `Game.prepare()` and disposes the outgoing scene before building the next one because rendering and car material caches are shared.

Only the top screen mounts DOM and receives menu actions. The stack retains screen focus across Back. Setup expands the selected mode's steps once per player for car selection and builds a `RaceSetup` at completion. Node-safe registries, access checks and settings storage keep progression outside rendering and fixed-step simulation. The Game constructor guards single-player rendering until local multiplayer is supported.

## Consequences

One renderer and shared app lifetime reduce repeated GPU setup. Screens must dispose their own DOM/listeners when removed, and race transitions must release race-owned resources before constructing the next Game. Mode and access rules remain testable without WebGL.
