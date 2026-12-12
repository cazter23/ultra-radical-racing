# Ultra Radical Racing

A 3D arcade street racer that runs in the browser. Race five AI rivals through a sunlit city, weave through civilian traffic, drift, and chain near-misses to charge your nitro.

Built with **Three.js**, **TypeScript** and **Vite**, with **Rapier** physics underneath arcade handling.

> Work in progress. The core race loop, the first real city circuit and the game shell are in. Districts, more tracks and progression are still being built. See the [roadmap](docs/ROADMAP.md).

## Features

- **Arcade handling:** snappy turn-in, planted cornering, and handbrake drifts that are easy to hold and recover.
- **Risk feeds reward:** drifts and near-misses (walls, rivals, traffic) fill your nitro.
- **Shinkai Bay:** a 2.65 km city circuit with junctions and a shortcut, a 9 m elevated skyway, a bay tunnel and the Harbour Jump. It runs through hand-built districts, including the Akiba shopping canyon and the Shinkai Boulevard start.
- **Five AI rivals** that overtake, make mistakes and avoid traffic.
- **Civilian traffic** with lane following and crashes.
- **Three cars:** Shinkai RS, Breaker GT and Vector S, each with a choice of paints.
- **Game shell:** main menu, car and track select, race results.
- **Daylight look:** HDR bloom, sun shadows, and graphics presets that adapt to your GPU.
- **Deterministic simulation:** a fixed 120 Hz physics step, seeded races, and a parity gate that keeps the simulation bit-exact.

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
| Shift | B / Circle or RB / R1 | Drift (handbrake) |
| Space | A / Cross | Nitro |
| R | View / Select | Reset car |
| Enter | Start / Options | Restart race |
| M | | Mute |
| F | Y / Triangle | Speed effects on/off |

All keys, gamepad buttons and dev tools are listed in [docs/CONTROLS.md](docs/CONTROLS.md).

## URL flags

Add these to the address to skip the menu or test something specific:

| Flag | What it does |
|---|---|
| `?track=c1-shinkai-bay` | Pick a track. Others: `legacy`, `test`, `two-way`, `elevation`, `junction` |
| `?car=vector-s` | Pick a car: `shinkai-rs`, `breaker-gt`, `vector-s` |
| `?traffic` | Turn on civilian traffic, on tracks that allow it |
| `?autopilot` | The AI drives your car |
| `?laps=N`, `?seed=N` | Lap count, and a seed for a repeatable race |
| `?gfx=low` or `?gfx=high` | Force a graphics preset |
| `?mute` | Start with audio muted |
| `?showroom` | Orbit a car with no race |

For example: `http://localhost:5173/?track=c1-shinkai-bay&car=breaker-gt&traffic`

## Scripts

```bash
npm run dev        # dev server
npm run build      # type-check and production build
npm test           # fast test suite (~25 s)
npm run test:full  # everything, including long seeded race simulations (~80 s)
```

## Project layout

```
src/
  game/      game loop, systems, race rules, menus
  car/       car physics on Rapier, handling, nitro, near-misses
  ai/        AI drivers
  traffic/   civilian traffic
  track/     route format, track definitions, road meshes
  render/    city, buildings, districts, lighting, post-processing
  camera/, input/, audio/, debug/
test/        Vitest suites
docs/        vision, roadmap, architecture, tuning, decisions
```

## Docs

- [Vision](docs/VISION.md): what the game is going for
- [Roadmap](docs/ROADMAP.md): what's done and what's next
- [Architecture](docs/ARCHITECTURE.md): frame loop, modules and extension points
- [Tuning](docs/TUNING.md): handling targets and how they're measured
- [Agent guide](AGENTS.md): conventions for anyone (or any coding agent) contributing
