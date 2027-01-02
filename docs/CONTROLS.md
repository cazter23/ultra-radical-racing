# Controls, URL flags and dev hooks

Reference for playing and testing. `AGENTS.md` has the short version.

## URL flags

- **`?track=<id>`**: registered route from `src/tracks/registry.ts`:
  - Playable circuits: `c1-shinkai-bay` (default), `c2-kurogane-ridge`, `c3-minato-interchange`, `c4-arashi-dam`, `c5-yotsuba-metro`, `c6-tatsumi-wangan`, `c7-sakuragi-canal`, `c8-kazan-steelworks`.
  - Dev/test fixtures: `test`, `elevation`, `junction`.
- **`?car=<id>`**: any of the 15 cars in `src/car/cars.ts`:
  - Street: `shinkai-rs`, `kanjo-r`, `kitsune`, `sora-spyder`, `bayside-280`.
  - Tuner: `breaker-gt`, `strada-evo`, `ronin-rx`, `kurogane-tourer`, `koru-spec-v`.
  - Super: `vector-s`, `solstice-lm`, `sirocco`, `velune-45`, `helios-9`.
  - Unknown ids use `shinkai-rs`. Legacy ids `default`, `test-quick` and `test-fast` remain aliases.
- **`?difficulty=easy|normal|hard`**: competitive AI planning pace; invalid or missing values use Normal.
- **`?look=daylight|goldenHour|dusk|night`**: race lighting and city look.
- **`?mode=<id>`**: game mode plugin id (`race` is default; `time-trial` engine preview is registered).
- **`?players=2..4`**, **`?split=horizontal|vertical`**, **`?rivals=0..5`**: launch local splitscreen directly and set AI rival count.
- **`?room=CODE`** (or **`?join=CODE`**) and **`?relay=<wss://...>`**: open Online Battle prefilled with a 4-character invite code / custom relay URL.
- **`?autopilot`**, **`?laps=N`**, **`?seed=N`**: AI-drive the player, set laps, or set a deterministic u32 seed.
- **`?paint=<id>`**: set the player's catalogue paint, e.g. `paint:bay-blue`. Unknown ids use Bay Blue (`paint:bay-blue`). A saved Garage loadout normally controls the race car's appearance.
- **`?showroom`**: standalone daytime car preview, e.g. `?showroom&car=vector-s&mute`.
- **`?menu`**: force the Title/menu shell even when race flags are present.
- **`?dev`**: enable developer tools and free Garage access. **`?unlockAll`**: free Garage access without developer tools.
- **`?mute`**: audio system is not created for the race; the M key will not toggle mute in that race. Use it for automated/browser checks.
- **`?gfx=low|high`**: force a graphics preset (`src/render/gpuClass.ts`). Without it, integrated and software GPUs use Low; other GPUs use High. Low applies:
  - 0.75 render scale, capped at a 1920×1080 drawing buffer before scaling.
  - FXAA instead of 4× MSAA; half-resolution bloom.
  - No sun shadows, motion blur or exhaust heat haze.
  - Half-sized shared FX pools and simplified city activity (reduced crowd/transit detail; no animated city activity rigs).

Race flags `track`, `car`, `paint`, `laps`, `seed`, `autopilot`, `difficulty`, `look`, `players`, and `mode` (`RACE_FLAGS` in `src/ui/app.ts`) skip Title and launch a race unless `?menu` is present. `dev`, `unlockAll`, `gfx`, and `mute` alone do not skip Title. `?showroom` without `?menu` takes the standalone preview route. The menu can also be opened directly with `?menu&mute`.

## Keyboard

| Key | Action |
|---|---|
| WASD / arrows | Drive; navigate menus |
| Shift | Drift |
| Space | Nitro; confirm in menus |
| R | Reset car (ignored during countdown; selects a clear spot) |
| Enter | Pause race; confirm in menus |
| Escape | Pause race; back out of menus/screens |
| H | Readout |
| `` ` `` | Developer console (Override Deck; requires `?dev`, race stays live) |
| F2 | Tuning panel (`lil-gui`; also available via `gui` console command) |
| O | Route authoring overlay (off by default; synced with Debug → Route overlay) |
| M | Toggle mute when race audio is enabled (not available with `?mute`) |
| F | Speed effects on/off; HUD shows FX ON/OFF |
| N | Next music track (menus and races, when audio is enabled) |

## Gamepad

Standard W3C layout (Xbox / PlayStation).

| Control | Action |
|---|---|
| Left stick | Steer; navigate menus |
| RT / R2 | Throttle |
| LT / L2 | Brake / reverse |
| A / Cross | Nitro; confirm |
| B / Circle or RB / R1 | Handbrake / drift |
| View / Select / Share | Reset car |
| Start / Options | Pause race; resume from pause; start from Title |
| Y / Triangle | Speed effects on/off |

## Dev console

- **In-game Override Deck (`` ` ``, requires `?dev`):** Drop-down command console available across Title, Menus, Garage, Solo Race, Time Trial, and Pause without pausing active races (`Escape` or `` ` `` closes; `Tab` completes; `↑`/`↓` navigates session history). Run `help` or `help <command>` for scene switching (`track`, `car`, `paint`, `look`, `mode`, `difficulty`, `rivals`, `laps`, `restart`, `menu`), spatial/driving shortcuts (`tp`, `speed`, `nitro`, `autopilot`, `lap`, `finish`, `timescale`), garage/trial tools (`cash`, `unlock all`, `ghost`, `reset save confirm`), and live config/visual toggles (`gfx`, `fps`, `overlay`, `fx`, `gui`, `mute`, `get`/`set`, `clear`).
- **During Title/Menu:** `window.urr` is `{ renderer, showroom, addCash }` while the showroom is active; after leaving it, `{ renderer, addCash }`.
- **During a race:** `window.urr` exposes `{ setup, cars, track, player, scene, camera, physics, renderer, game }`; `newRace(setupOverrides?)` is also attached by the app shell and starts a new race on the shared renderer. `addCash(amount)` edits the garage balance.
- **Stepping by hand:** `game.stepSystems` and `game.frameSystems` can be stepped by hand when the Browser pane is hidden. Call frame systems as `frame(dt, alpha, time)`; alpha is required.
- **Showcase:** `window.urr.showShinkaiShowcase()` / `hideShinkaiShowcase()` show the city-pack asset showcase when exposed by the active app.
