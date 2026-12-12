# Controls, URL flags and dev hooks

Reference for playing and testing. AGENTS.md has the short version.

## URL flags

- **`?track=<id>`**: a registered route from `src/tracks/registry.ts`.
  - `legacy` (default loop)
  - `test` (flat 1.505 km variable-width fixture)
  - `two-way` (1.903 km flat oncoming-traffic fixture)
  - `elevation` (2.252 km figure-eight with ramp, y = 8 bridge and jump)
  - `junction` (fork, off-route branch and blocked-street fixture)
  - `c1-shinkai-bay` (Shinkai Bay: 2.650 km city circuit, junctions J1–J6, strict shortcut, y = 9 m skyway, Harbour Jump; traffic off until T6)
- **`?traffic`**: civilian traffic on routes with `traffic.allowed`, for example `?track=elevation&traffic&autopilot&mute`.
- **`?laps=N`**: race lap count.
- **`?seed=N`**: deterministic u32 master seed. AI driver seeds and phases, and the traffic seed, are derived from it.
- **`?car=<id>`** selects `shinkai-rs`, `breaker-gt`, or `vector-s`. Missing and unknown ids use Shinkai RS. The legacy ids `default`, `test-quick`, and `test-fast` still resolve in the same order.
- **`?paint=<id>`**: player catalogue paint, e.g. `paint:bay-blue` (unknown ids use Sunset Orange). Loadout paint takes precedence over numeric entrant paint, which remains gloss.
- **`?showroom`**: daytime orbit preview with no race, e.g. `?showroom&car=vector-s&paint=paint:pearl-white&mute`.
- **`?autopilot`**: the AI drives the player car, for hands-off checks.
- **`?mute`**: start with all audio muted (M still toggles). Agents always use it: any key or pointer event, even a synthetic one, starts the audio.
- **`?gfx=low|high`**: forces the graphics preset (`src/render/gpuClass.ts`).
  - Without it, integrated GPUs (Intel except Arc; AMD Radeon(TM) Graphics, Vega and nnnM APUs) and software renderers (SwiftShader, llvmpipe) get Low. Low means:
    - 0.75 render scale with a ~1080p buffer cap
    - FXAA instead of 4× MSAA
    - half-res bloom
  - Everything else gets High.
  - The tuning panel (Render → graphics preset) switches it live, and the H readout shows `GFX`.
  - GPU timing and picture tools: `scripts/gpu-profile.mjs`, `scripts/pixcheck.mjs`, `scripts/pixdiff.mjs`.

## Keyboard

| Key | Action |
|---|---|
| WASD / arrows | Drive |
| Shift | Drift |
| Space | Nitro |
| R | Reset car (ignored in the countdown; picks a spot clear of other cars) |
| Enter | Restart race |
| H | Readout |
| `` ` `` | Tuning panel |
| O | Route authoring overlay (off by default; synced with Debug → Route overlay) |
| M | Mute |
| F | Phase 1 effects on/off (HUD shows FX ON/OFF) |
| E | Engine voice: electric (default), recorded petrol loops, synth placeholder (HUD shows ENG) |

## Gamepad

Standard layout, used together with the keyboard.

| Control | Action |
|---|---|
| Left stick | Steer |
| RT / R2 | Throttle |
| LT / L2 | Brake / reverse |
| A / Cross | Nitro |
| B / Circle or RB / R1 | Handbrake / drift |
| View / Select / Share | Reset car |
| Start / Options | Restart race |
| Y / Triangle | FX on/off |

## Dev console

- **`window.urr`** exposes `{ cars, track, player, scene, game }`.
- **`window.urr.newRace(setupOverrides?)`** disposes the current `Game` and starts a new one on the same renderer, for example `window.urr.newRace({ trackId: 'elevation' })`.
- **Stepping by hand:** `game.stepSystems` and `game.frameSystems` can be stepped by hand when the Browser pane is hidden. Call frame systems as `frame(dt, alpha, time)`; **alpha is required**, or the camera goes NaN.
- **Showcase:** `window.urr.showShinkaiShowcase()` / `hideShinkaiShowcase()` show the city-pack asset showcase.
