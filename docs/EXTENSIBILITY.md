# Extensibility: tracks, cars and progression

**Status: G1–G4, G6 and G7 shipped; G5 modes/time trial and G8 challenges remain planned.** The game uses a registered `RaceSetup`, six procedural cars in three classes, a DOM screen stack and persistent Garage/settings data. This note records the implemented boundaries and remaining extension work.

## Today

| Area | Shipped design |
|---|---|
| Tracks | `src/tracks/registry.ts` registers selectable routes and their defaults, looks and traffic rules. `RaceSetup` is the input to `Game`; URL flags are a test shortcut. Shinkai Bay is the first authored 3D city circuit. |
| Cars | `src/car/cars.ts` defines six cars across Street, Tuner and Super classes. Each has a stats template and procedural model. `CarPhysics` copies stats per instance. |
| Customization | Garage loadouts use 13 catalogue slots for paint, wheels, body appearance and tune tiers. Garage access, owned items, cash and builds save in `urr.garage.v1`; settings save in `urr.settings.v1`. |
| Race shell | `ui/app.ts` owns showroom/race transitions and the screen stack. `Game.prepare()` builds a race; `Game.dispose()` releases race resources. G7 includes Title, setup, Garage, Settings, pause and results. |
| AI and simulation | Fixed 120 Hz systems use shared `DriveInput`/`CarPhysics`; catch-up and race-local DDA are bounded and do not read persistent Garage state. |

The meta layer (`ui/`, `meta/`) stays outside the fixed-step simulation. New visual content belongs in rendering modules; race behaviour belongs in systems listening to the event bus. Keep seeds and reset state explicit.

## Remaining work

- **G5: modes and time trial.** Add a mode-specific set of systems and a display ghost/best-lap flow without changing shared physics.
- **G8: challenges.** Define objectives from race events and evaluate them in a Node-safe system.
- Expand progression and track content when scoped; keep persistence versioned and test migrations when the save schema changes.

## Related decisions

- [0013: Per-car stats](decisions/0013-per-car-stats.md)
- [0015: Bounded rival catch-up](decisions/0015-bounded-rival-catchup.md)
- [0016: Game Shell](decisions/0016-game-shell.md)
