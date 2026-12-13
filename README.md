# Ultra Radical Racing

A 3D browser street racer built with **Three.js**, **TypeScript**, **Vite** and **Rapier**. Race five AI rivals around Shinkai Bay, drift through a detailed daytime city and chain near-misses to charge nitro.

## Features

- Arcade handling, civilian traffic, seeded races and a fixed 120 Hz simulation.
- Shinkai Bay: a 2.65 km circuit with junctions, a shortcut, elevated skyway, tunnel and Harbour Jump.
- Six cars across three classes: Street (`shinkai-rs`, `kanjo-r`), Tuner (`breaker-gt`, `strada-evo`) and Super (`vector-s`, `solstice-lm`), each with a procedural model and distinct handling.
- Garage customization with 13 loadout slots, upgrade tiers, saved builds and a cash economy with race payouts and style bonuses.
- Game shell with Title, race setup, Garage, Settings, pause and results screens.
- Daylight, golden hour, dusk and night looks; adaptive graphics presets.

## Getting started

You need [Node.js](https://nodejs.org/) 22 or newer.

```bash
git clone https://github.com/cazter23/ultra-radical-racing.git
cd ultra-radical-racing
npm install
npm run dev
```

Then open http://localhost:5173.

## Controls

| Keyboard | Gamepad | Action |
|---|---|---|
| WASD / arrows | Left stick, RT, LT | Drive |
| Shift | B / Circle or RB / R1 | Drift |
| Space | A / Cross | Nitro |
| R | View / Select | Reset car |
| Enter / Escape | Start / Options | Pause race; Escape also backs out of menus |
| M | | Mute (when race audio is enabled) |
| F | Y / Triangle | Speed effects on/off |

All controls and dev hooks are in [docs/CONTROLS.md](docs/CONTROLS.md).

## URL flags

| Flag | What it does |
|---|---|
| `?track=c1-shinkai-bay` | Pick a track: `legacy`, `test`, `two-way`, `elevation`, `junction`, `c1-shinkai-bay` |
| `?car=shinkai-rs` | Pick any roster car: `shinkai-rs`, `kanjo-r`, `breaker-gt`, `strada-evo`, `vector-s`, `solstice-lm` |
| `?difficulty=easy` | Select AI planning pace: `easy`, `normal`, `hard` |
| `?look=night` | Select look: `daylight`, `goldenHour`, `dusk`, `night` |
| `?traffic`, `?autopilot` | Enable civilian traffic or drive the player with AI |
| `?laps=N`, `?seed=N` | Set lap count or repeatable race seed |
| `?gfx=low` or `?gfx=high` | Force a graphics preset |
| `?menu` | Keep the Title/menu shell open even with race flags |
| `?dev`, `?unlockAll` | Enable developer tools or unlock all cars/parts |
| `?showroom` | Open a standalone car preview (unless `?menu` is also set) |

Race flags bypass Title by default. For example: `http://localhost:5173/?track=c1-shinkai-bay&car=breaker-gt&traffic&mute`.

## Scripts

```bash
npm run dev        # dev server
npm run build      # type-check and production build
npm test           # fast suite (~30 s)
npm run test:full  # all tests, including long race simulations (~120–135 s)
```

## Project layout

```
src/main.ts -> ui/app.ts   boot and app routing
src/ui/                    menus, screen stack, garage/setup screens
src/meta/                  saves, catalog, classes and cash economy
src/game/                  race lifecycle, systems and rules
src/car/                   physics, handling, customization and models
src/ai/, traffic/, track/  drivers, civilian traffic and route definitions
src/render/                city, fx/, districtPasses/, lighting and post-processing
test/                      Vitest suites
docs/                      vision, roadmap, architecture, tuning and decisions
```
