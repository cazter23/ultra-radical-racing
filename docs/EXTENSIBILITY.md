# Extensibility: tracks, cars, modes and progression

**Status: G1–G4, G6, G7, multiplayer, 8 circuits, 15 cars, and the plugin registries shipped; G5 additional modes (Time Trial) and G8 Challenges remain planned.** The game uses a registered `RaceSetup`, declarative circuit/car/mode registries, a DOM screen stack and versioned Garage/settings persistence. This note records the implemented boundaries and remaining extension work.

## Today

| Area | Shipped design |
|---|---|
| Tracks & circuit art | `src/tracks/registry.ts` registers all 8 playable circuits (`c1`–`c8`) plus test fixtures, their defaults, looks, poster images and `cityDecorator` keys. Circuit scenery splits into two registries: Node-safe `CircuitPlanPlugin` (`src/render/circuitPlanRegistry.ts`) for district zoning/pruning, and lazy-loaded `CircuitArtPlugin` (`src/render/circuitArtRegistry.ts`, `src/render/circuits/*Plugin.ts`) for per-circuit kits, motion rigs and prints. Circuit UI metadata (badges, maps, panoramas, SVG prints) consolidates in `src/ui/circuitMeta.ts`. |
| Cars | `src/car/cars.ts` (`ROSTER_DEFS`) is the single source of truth for all 15 cars across Street, Tuner and Super classes (stats, prices, marque crests, audio voice profiles, UI tags). Visual body-kit/decal/plate metadata lives in `src/car/models/modelMeta.ts` (`CAR_MODEL_META`, compile-time exhaustive over `CarModelId`). `CarPhysics` copies stats per instance. |
| Game modes | `src/game/modeRuntime.ts` (`ModeSimPlugin`, Node-safe fixed-step systems & race options) and `src/ui/modeUi.ts` (`ModeUiPlugin`, browser-side frame systems, finish persistence & results handling) decouple mode behaviour from `Game.ts` and `ui/app.ts`. Currently ships `'race'` (plus `'time-trial'` sim/persistence in progress); `?mode=<id>` selects registered modes. |
| Customization & saves | Garage loadouts use 13 catalogue slots for paint, wheels, body appearance and 4-tier performance tunes. Owned items, cash, builds and Time Trial records save in `urr.garage.v4` (with stepped `v1 → v2 → v3 → v4` migrations in `src/meta/garage.ts`); PB ghosts save in `urr.ghosts.v1`; settings save in `urr.settings.v1`. |
| Race shell & multiplayer | `ui/app.ts` owns showroom/race transitions and the screen stack. `Game.prepare()` preloads lazy circuit art and yields while building; `Game.dispose()` releases race resources and restores `configGuard` snapshots. Supports Solo, 2–4p Local Splitscreen and 2–4p Online rooms (`src/net/`, `relay/`). |
| AI and simulation | Fixed 120 Hz systems use shared `DriveInput`/`CarPhysics`; catch-up and race-local DDA are bounded and do not read persistent Garage state. `test/extensibilityContracts.test.ts` guards cross-registry completeness. |

The meta layer (`ui/`, `meta/`) stays outside the fixed-step simulation. New visual content belongs in rendering modules; race behaviour belongs in systems listening to the event bus. Keep seeds and reset state explicit.

## Remaining work

- **G5: Time Trial & extra modes.** Register new `ModeSimPlugin` + `ModeUiPlugin` entries (e.g., Time Trial with ghost/best-lap flow) without touching shared physics or `Game.ts` internals.
- **G8: Challenges.** Define objectives from race events and evaluate them in a Node-safe mode system.
- Expand progression and track content when scoped; keep persistence versioned and test migrations when the save schema changes.

## Related decisions

- [0013: Per-car stats](decisions/0013-per-car-stats.md)
- [0015: Bounded rival catch-up](decisions/0015-bounded-rival-catchup.md)
- [0016: Game Shell](decisions/0016-game-shell.md)
