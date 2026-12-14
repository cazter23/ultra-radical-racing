# Multiplayer Technical Specification (Splitscreen & Multi-PC)

**Status:** Draft specification (design only — not yet implemented)  
**Target Environment:** Windows lab PCs, keyboard & mouse primary (gamepad retained), static client hosted on GitHub Pages + pluggable `wss://` relay over port 443.

---

## 1. Overview & Goals

Ultra Radical Racing already models races as an arbitrary `entrants[]` list in [src/game/raceSetup.ts](../src/game/raceSetup.ts) (`driver: 'player' | { ai: { skill } }`, `playerIndex`) and multi-player menu context (`ctx.players`, `Choices.players`), while [src/game/Game.ts](../src/game/Game.ts) currently rejects `> 1` human entrant (`local multiplayer not supported yet`).

This spec defines two multiplayer modes built on top of one shared multi-player simulation core:

1. **Local Splitscreen (Single PC):** 2–4 local players + 0–6 AI rivals on one Windows lab PC (works 100% offline).
2. **Multi-PC Room Code (Across Lab PCs):** 2–4 PCs + 0–6 AI rivals joined via a 4-letter room code over standard HTTPS WebSockets (`wss://` on port 443), giving each player their own full monitor, full keyboard, full framerate, and dedicated audio.

### Core Invariants & Non-Goals

- **Single-player parity:** Races with 1 human player (`world.players.length === 1`) must remain **bit-exact** against `test/flatGolden.json` and `node scripts/parity.mjs`.
- **Node-safe simulation boundary:** `car/`, `physics/`, `ai/`, `meta/`, `track/`, config modules, and fixed-step `game/` systems must never import `window`, `document`, `WebSocket`, or WebGL.
- **Shared physics pipeline:** Local humans, splitscreen players, remote humans, and AI all feed `DriveInput` into the same `CarPhysics.drive()` at 120 Hz. Never fork physics per driver or per network role.
- **No admin/install requirement:** Lab PCs run only Chrome/Edge loading static files from GitHub Pages (with `vite.config.ts` `base: './'`).
- **Non-goals for v1:** Mid-race join/drop-in after countdown starts, host migration if the host closes their tab mid-race, ranked matchmaking, or anti-cheat beyond host authority.

---

## 2. Phase 1 — Shared Multi-Player Simulation Core (Node-Safe)

Both splitscreen and multi-PC multiplayer depend on generalizing `World` and the fixed-step systems from a single `world.player` to an ordered list of human players.

### 2.1 Data Model & Setup

- **`src/game/world.ts`:**
  - Add `players: C[]` (ordered by `playerIndex` `0..N-1`) to `World<C>`.
  - Keep `player: C` aliased to `players[0]` so existing single-player call sites and headless tests continue working unchanged.
- **`src/game/raceSetup.ts`:**
  - Support `1..4` human entrants (`driver: 'player'`, `playerIndex: 0..3`) combined with `0..6` AI entrants (`driver: { ai: { skill } }`), capped at **8 total cars** on the starting grid (to stay well within track width and Rapier/GPU budget).
  - Add `mpCatchup?: boolean` (default `false` in multiplayer) so PvP lobbies can choose pure competition vs catch-up AI.
- **`src/game/grid.ts`:**
  - Update `gridSlot(k, total, startS)` (or add a companion helper while preserving exact single-player `(k, total, startS)` slot coordinates) so multiple human entrants start at the back of the grid (e.g. slots `total - humans .. total - 1`), or behind AI rivals in mixed grids, while `humans === 1` produces the exact existing slot numbers.
- **`src/game/Game.ts`:**
  - Remove the `local multiplayer not supported yet` throw (`Game.ts:193-195`).

### 2.2 Fixed-Step Systems

| File | Current SP Assumption | Multi-Player Generalization |
|---|---|---|
| [src/game/stepSystems.ts](../src/game/stepSystems.ts) & [src/game/systems/driving.ts](../src/game/systems/driving.ts) | Single `readPlayerInput: () => DriveInput` and single `playerCooldownAI` | Accept `() => DriveInput` (SP legacy) or `(playerIndex: number) => DriveInput`. Track cooldown AI per car in `Map<CarEntity, AIDriver>` cleared in `world.resetHooks`. Reuse the same `AIDriver` handover when a remote guest disconnects mid-race. |
| [src/game/systems/race.ts](../src/game/systems/race.ts) | `race.wrongWay`, `race.gapAhead`, `race.gapBehind`, and finish check read `world.player` only | Track `wrongWay`, `wrongWayTimer`, `gapAhead`, and `gapBehind` per human `CarTracker` (accessible via `race.byPlayer.get(car)`), while keeping `race.wrongWay` / `gapAhead` / `gapBehind` mirrored from `world.player` for SP compatibility. `bus.emit('wrongWay', { car, on })` already carries `car`. |
| Finish & Grace Window ([src/game/raceConfig.ts](../src/game/raceConfig.ts)) | Ends once `world.player` finishes AND (`allFinished` or `RACE.finishGraceSeconds` elapses) | In MP (`players.length > 1`), transition `race.phase` to `'finished'` when **all human players** have `finishTime !== null`, **or** when `RACE.mpFinishGraceSeconds` (default `20` s, tunable) elapses after the **first** human finishes (ranking remaining cars by unwrapped `progress`). |
| [src/game/systems/rivalAssistance.ts](../src/game/systems/rivalAssistance.ts) | Anchors AI catch-up and DDA to `world.player` | Anchor AI catch-up to the **leading unfinished human** only if `catchupEnabled` is on; disable catch-up by default in MP. |
| [src/game/systems/dda.ts](../src/game/systems/dda.ts) | Tracks `world.player` clean sectors to scale AI pace | Whenever `world.players.length > 1`, force `diagnostics.eligible = false`, `diagnostics.requested = 0`, `diagnostics.reason = 'Multiplayer'` so no rival gets dynamically tuned against one player. |

### 2.3 Determinism & Reset Rules

- Every map or per-player state container (`cooldownAI` map, per-player `wrongWay` timers, finish timers, remote input hold buffers) must reset inside `world.resetHooks` so `restartRace(world)` and rematch transitions stay deterministic.
- `ai/AIDriver.ts`, `car/CarPhysics.ts`, and `physics/PhysicsWorld.ts` require **no** multiplayer forks.

---

## 3. Phase 2 — Splitscreen Mode (Single Windows Lab PC)

Splitscreen lets 2–4 players race on one school computer without any network dependency.

### 3.1 Input & Shared Keyboard Routing

Currently [src/input/Keyboard.ts](../src/input/Keyboard.ts) maps `SECONDARY_FALLBACK` (`ArrowUp/Down/Left/Right`, `ShiftRight`) into the single player's `DriveInput`, and `PlayerInput` merges Keyboard + one Gamepad (`padIndex`).

1. **Disable fallback collision in MP:** Pass a flag / binding mode so `SECONDARY_FALLBACK` is disabled whenever `localPlayerCount > 1` — Arrow keys must never drive Player 1 in splitscreen.
2. **Multi-player Keyboard Splitter (`Keyboard.readForBindings(bindings, out)`):**
   - `Keyboard` tracks one shared `down: Set<string>` of physical `KeyboardEvent.code` keys and exposes `read(bindings, out, allowSecondaryFallback)`.
   - Default non-overlapping KB bindings in [src/input/inputConfig.ts](../src/input/inputConfig.ts):

| Player | Throttle | Brake/Rev | Steer L / R | Drift / Handbrake | Nitro | Reset | Primary Device in Lab |
|---|---|---|---|---|---|---|---|
| **P1** | `W` | `S` | `A` / `D` | `ShiftLeft` | `Space` | `R` | Shared KB (left zone) or Pad 0 |
| **P2** | `ArrowUp` | `ArrowDown` | `ArrowLeft` / `ArrowRight` | `ShiftRight` (or `ControlRight`) | `Enter` (or `Numpad0`) | `Backspace` | Shared KB (right zone) or Pad 1 |
| **P3** *(optional)* | `I` | `K` | `J` / `L` | `U` | `O` | `P` | Pad 2 (or optional KB zone) |
| **P4** *(optional)* | `Numpad8` | `Numpad5` | `Numpad4` / `Numpad6` | `NumpadAdd` | `NumpadEnter` | `NumpadDivide` | Pad 3 (or optional numpad zone) |

3. **Explicit KB/M Hardware Caveats (Shown in Lobby UI):**
   - **2 players on one keyboard** works reliably on standard Windows lab keyboards.
   - **3–4 players on one keyboard** has hardware limits: browsers cannot distinguish two physical USB keyboards plugged into the same PC (both emit identical `KeyboardEvent.code` values), and typical school membrane keyboards drop inputs past ~4–6 simultaneous keys (2KRO/ghosting).
   - For **3–4 players on KB/M**, the UI explicitly recommends **Multi-PC Room Code mode** (or USB controllers for 3–4p splitscreen).
4. **Action keys:**
   - Each player's `Reset` key (`R`, `Backspace`, etc.) triggers `resetLateral` only for **their own** car (`carIndex`).
   - `Escape` (pause), `M` (mute), and `F` (speed FX toggle) remain global.
   - Prevent browser default actions (scroll/submit) for `Arrow*`, `Space`, `Enter` (during active race only), and `Numpad*` when `Keyboard` is active.

### 3.2 Viewports, Cameras & Lab GPU Performance

Lab PCs typically run Intel UHD / Iris integrated graphics, which already required skipping depth/stencil MSAA resolves in [src/render/postfx.ts](../src/render/postfx.ts#L280-L289). Running 2–4 independent `EffectComposer` pipelines with full bloom passes would halve FPS on integrated GPUs.

1. **Per-player Chase Cameras (`src/game/systems/camera.ts`):**
   - Create one `THREE.PerspectiveCamera` + `ChaseCamera` instance per **local** player.
   - Filter bus events (`wallHit`, `landing`, `carHit`, `gearShift`, `nitroStart`) by matching the viewport's `CarEntity` (`car === viewportCar`) so a wall hit only shakes that player's screen.
   - Update each camera's `aspect = viewportWidth / viewportHeight` on resize (horizontal FOV naturally widens on stacked 2p top/bottom viewports; clamp vertical FOV carefully so corners stay readable).
2. **Viewport Geometries (`w`, `h` normalized `[0..1]`):**
   - **2 Players (Default — Top / Bottom):**
     - P1: `y: 0.5..1.0` (top half), P2: `y: 0.0..0.5` (bottom half). Top/bottom preserves horizontal FOV for reading high-speed corners.
     - Optional toggle in Settings/Setup: **Vertical Split (Left / Right)**.
   - **3 Players:**
     - **Option A (Default 2×2 + Telemetry Tile):** P1 top-left, P2 top-right, P3 bottom-left, bottom-right renders a live **Standings & Track Minimap** overlay (dark slate panel, zero extra 3D render cost — keeps GPU cost at 3 renders instead of stretching P1).
     - **Option B:** P1 full-width top (`1.0 × 0.5`), P2 bottom-left, P3 bottom-right.
   - **4 Players (2×2 Grid):**
     - P1 top-left, P2 top-right, P3 bottom-left, P4 bottom-right.
3. **Single-Pass Splitscreen Renderer (`src/render/postfx.ts` & `src/game/systems/render.ts`):**
   - Instead of `N` `EffectComposer` instances, reuse **one** shared composer / offscreen target:
     - Loop over local viewports: call `renderer.setScissorTest(true)`, `renderer.setViewport(vx, vy, vw, vh)`, `renderer.setScissor(vx, vy, vw, vh)`, `renderer.clear()` (depth + color inside scissor), and `renderer.render(scene, cam)` into the shared HDR target.
     - Reset viewport/scissor to full canvas and run **one** full-screen `GradeOutputPass` (+ `FxaaPass` on Low preset) across the whole composite.
     - **Automatic Splitscreen Post-FX Scaling:**
       - `2p` on `high` preset: keep `halfBloom` enabled, disable `MotionBlurPass` (radial center UV assumes one center screen).
       - `3p` / `4p`, or `low` preset: automatically disable bloom and motion blur (`bloom.enabled = false`, `motion.allowed = false`), and enforce `Low` render scale (`0.75×`) when `gpuClass !== 'discrete'`.
     - **Shadow Map Budget:** Call `updateSunShadow` **once** per frame (anchored to P1 or centroid when cars are within shadow radius, or disabled automatically in 3–4p on integrated GPUs) rather than re-rendering the shadow map per viewport.
   - Draw crisp `2px` divider lines via a lightweight CSS grid overlay (`#split-grid`) behind the HUD layer.

### 3.3 Per-Viewport HUD & Audio

- **HUD (`src/game/systems/raceHud.ts`):**
  - Refactor `raceHudSystem` to instantiate one compact `ViewportHud` per local camera, absolutely positioned to match its CSS grid cell:
    - Corner badge (`P1`..`P4` tinted with player accent color), Position (`1st / 6`), Lap (`2 / 3`), Speed + Gear, Nitro bar, compact Drift/Near-Miss callout, and `WRONG WAY` flash.
    - Omit per-viewport round minimap in 2–4p (for 3p option A, show one shared minimap + tower in the 4th tile; for 2p/4p show compact center/corner timing).
  - **Shared Overlays:** Full-screen `3 · 2 · 1 · GO` countdown, shared Pause screen (shows who paused or lets anyone hit Resume), and unified Post-Race Standings modal highlighting all human rows (`P1`..`P4`) with Rematch / Back to Lobby buttons.
- **Audio (`src/game/systems/audio.ts`):**
  - **Music:** One shared `RaceMusic` instance.
  - **Engine & FX:** Drive the engine audio bed primarily from P1 (or a blended mix of local players at capped total gain `1 / sqrt(N)` so 4 engines never clip), and trigger discrete collision/lap/countdown one-shots cleanly without duplicating global events (`countdown`, `raceStart`). On 2p splitscreen, optionally pan P1 slightly left (`-0.35`) and P2 slightly right (`+0.35`) via Web Audio `StereoPannerNode`.

### 3.4 Splitscreen UI Flow

- Main Menu adds **Multiplayer** → **Local Splitscreen** (or mode selector in Setup):
  - Step 1: **Match Setup** — Players (`2 / 3 / 4`), AI Rivals (`0..6`, slider/stepper), Track, Laps, Time of Day, Difficulty, Catch-Up (`Off / On`).
  - Step 2: **Garage / Quick Pick Strip** — Each player chooses Car + Paint (plus quick Input Test strip showing live keyboard/pad detection). Unlock all cars in local MP (`Free Play` default for MP so friends aren't limited to P1's career progression).

---

## 4. Phase 3 — Multi-PC Multiplayer (Across Windows Lab PCs)

Multi-PC mode lets 2–4 students sit at separate lab PCs, each with full monitor, full `WASD` + `Space` + `Shift` controls, full framerate, and individual headphones/audio.

### 4.1 Hosting & School-Network Architecture

- **Game Client (Static):** Hosted on **GitHub Pages** (`vite build` with `base: './'` for clean subpath deployment). Zero backend needed for the game itself.
- **Relay Server (Pluggable `wss://` on port 443):**
  - School networks commonly block inbound Windows Firewall ports, enable Wi-Fi/VLAN client isolation, and drop UDP/WebRTC STUN packets — breaking direct P2P and local Node hosts on student PCs.
  - Standard HTTPS WebSockets (`wss://` port 443) look like normal web traffic and traverse almost all school proxies/firewalls.
  - **Primary Relay (`relay/`):** Minimal (~120 LOC TypeScript) **Cloudflare Worker + Durable Object** acting purely as a lightweight packet forwarder keyed by 4-letter room code (`K9TX`, alphabet `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` omitting `0/O/1/I`). Free tier includes instant wakeup (no 50 s cold start) and negligible cost.
  - **Local Dev Relay (`scripts/mp-relay.mjs`):** Equivalent ~80-line `ws` Node script for local multi-tab testing during development (`ws://localhost:8787`).
  - **Filter Resilience (Crucial for School Networks):**
    - Because some school filters block `*.workers.dev`, keep the relay endpoint in `src/net/netConfig.ts` and allow runtime override via:
      1. URL parameter `?relay=wss://your-relay.example.com`
      2. Settings screen ("Multiplayer Relay URL" field saved in `urr.settings.v1`)
    - This lets you re-point the GitHub Pages build to any alternative host (custom domain on Cloudflare, Fly.io, Render, PartyKit) with **zero code rebuild**.
    - Show a **Relay Status Pill** on the Multiplayer screen (e.g. `Relay Ready · 22 ms` vs `Relay Blocked / Offline — check ?relay= or use Splitscreen`).
  - *(Future Phase 3.5 note: if an entire lab blocks all external WebSocket domains while allowing Ethernet LAN peer-to-peer, a serverless manual copy-paste WebRTC `RTCDataChannel` transport can swap underneath `IRelayTransport` without changing any race netcode.)*

### 4.2 Netcode Model: Host-Authoritative + Client Prediction & Snapshot Interpolation

Why **Host-Authoritative** instead of Deterministic Lockstep:
- Rapier WASM (`rapier3d-compat`) across heterogeneous school CPUs/browsers (or host vs client timing) is not guaranteed bit-identical over multi-minute 3D races with collisions.
- In lockstep, one student Alt-Tabbing or hitting a GPU spike stalls **every** PC in the room.
- With Host-Authoritative state sync:
  - Only **one** PC (the Host) runs the real 120 Hz `World`, Rapier collisions, `AIDriver` cars, and `raceSystem`.
  - Guests never stall the simulation, AI stays synchronized automatically, and if a guest closes their tab, the host hands their car to `AIDriver` smoothly.

#### Roles

1. **Host PC:**
   - Runs full 120 Hz `stepSystems` on `World`.
   - Local host player reads local `PlayerInput` directly (`0 ms` lag).
   - Remote guest cars read their latest buffered `DriveInput` from `HostSession` (with short input-hold on packet jitter, decaying throttle/steer to neutral after `250 ms` silent timeout so a lagged guest doesn't drive off a cliff forever).
   - Broadcasts `WORLD_SNAPSHOT` at **25 Hz** (configurable `20–30 Hz` in `NET_CONFIG`) and immediate reliable `RACE_EVENT` messages.
2. **Client (Guest) PC:**
   - Captures local `PlayerInput`, sends `CLIENT_INPUT` at **60 Hz** (every 2 sim steps) tagged with monotonically increasing `seq` (`u32`).
   - **Local Car Prediction:** Steps a local lightweight `CarPhysics` instance (`predictionPhysics`) for the guest's **own** car using immediate local `DriveInput`, giving crisp `0 ms` steering feel. On receiving each `WORLD_SNAPSHOT`:
     - Compares predicted pose vs host-authoritative pose (accounting for RTT/2 or matching `lastAckedInputSeq` if using rewind/input history; simple exponential convergence + threshold snap works well for arcade handling):
       - Error `< 0.15 m`: do nothing (imperceptible).
       - Error `0.15 m .. 3.5 m`: exponentially blend predicted `(x, y, z, heading, vx, vy, vz)` toward the host snapshot (`alpha ≈ 0.18` per frame) so wall bumps and car-to-car shunts settle smoothly without rubber-band pops.
       - Error `> 3.5 m` or `placementRevision` changed (track reset / fall recovery): hard `placeAt` snap to host state.
   - **Remote Players & AI Interpolation:** Guest PCs do **not** run physics or `AIDriver` for other cars; they store the last 4 snapshots per car and render remote cars `~90 ms` behind latest host time via Hermite/linear position interpolation + shortest-angle heading interpolation (with velocity extrapolation capped at `150 ms` if a snapshot arrives late).
   - **Events & HUD on Client:** Authoritative `CarRaceState` (`progress`, `lap`, `position`, `finishTime`, `wrongWay`, `gapAhead`, `gapBehind`) and discrete `RACE_EVENT` packets drive the client's `raceHudSystem`, `cameraSystem` kicks/shakes, `audioSystem`, and `Results` screen.

### 4.3 Wire Protocol Specification

All messages travel over the room WebSocket (`wss://relay/room/<CODE>`). The relay checks room membership, enforces max 4 players per room, stamps sender `peerId`, and forwards frames (`Relay -> Host` for guest inputs; `Host -> Guests` for snapshots/events; JSON control messages in lobby).

#### A. Lobby & Control Messages (JSON Text Frames)

| Type | Direction | Payload | Purpose |
|---|---|---|---|
| `room:create` | Host → Relay | `{ name, carLoadout }` | Allocates 4-char code (`K9TX`), assigns `peerId = 0`, marks host |
| `room:join` | Guest → Relay | `{ code, name, carLoadout }` | Joins room if phase is `'lobby'` and `players.length < 4` |
| `room:state` | Relay / Host → All | `{ code, hostId, phase, config: { trackId, laps, difficulty, look, aiCount, catchup }, peers: [{ peerId, name, loadout, ready, rttMs }] }` | Authoritative lobby snapshot whenever anyone joins, edits options, changes car, or toggles ready |
| `lobby:config` | Host → Relay → All | Partial `{ trackId, laps, difficulty, look, aiCount, catchup }` | Host updates race settings |
| `lobby:car` | Any → Host → All | `{ loadout }` | Player picks car/paint |
| `lobby:ready` | Any → Host → All | `{ ready: boolean }` | Toggle ready check |
| `race:load` | Host → All | `{ setup: RaceSetup, seed: number, carMap: Array<{ entrantIndex, peerId | 'ai' }> }` | Everyone exits lobby and starts `Game.prepare()` with identical `seed` and grid |
| `race:loaded` | Guest → Host | `{}` | Sent once WebGL scene + Rapier grid build finishes |
| `race:go` | Host → All | `{ hostTime: number }` | Synchronizes start of `countdown` once all connected peers finish loading (or after `10 s` load timeout) |
| `race:rematch` | Host → All | `{ action: 'rematch' | 'lobby' }` | Restart same race or return room to lobby |
| `net:ping` / `net:pong` | Bidirectional | `{ t0: number }` | Measures RTT & clock offset every `1 s` |
| `room:error` | Relay → Peer | `{ code: 'NOT_FOUND' | 'FULL' | 'IN_PROGRESS', message }` | Clean UI error feedback |

#### B. In-Race Binary Frames (`ArrayBuffer` for Bandwidth Efficiency)

Using compact binary `DataView` frames keeps bandwidth under **~60 kbps per guest** (well inside crowded school Wi-Fi/lab links):

1. **`0x01 CLIENT_INPUT` (Guest → Host, 60 Hz, 14 bytes):**
   - `u8 type` (`0x01`), `u8 playerIndex`, `u32 seq`, `f32 throttle` (or `i16` quantized), `i16 steerQ` (`-32767..32767`), `i16 brakeQ` (`0..32767`), `u8 flags` (`bit0: nitro`, `bit1: handbrake`, `bit2: resetPressed`, `bit3: horn/unused`) → can pack cleanly into 12–16 bytes.
2. **`0x02 WORLD_SNAPSHOT` (Host → Guests, 25 Hz, 12 + N × 36 bytes):**
   - Header (12 bytes): `u8 type` (`0x02`), `u32 hostTick`, `f32 raceElapsed`, `u8 racePhase` (`0=countdown,1=racing,2=finished`), `u8 countdownLeftCeil`, `u8 carCount`.
   - Per Car (`carCount` ≤ 8 → max `300 bytes` total):
     - `u8 entrantIndex`
     - `f32 x`, `f32 y`, `f32 z` (12 bytes)
     - `f32 heading`, `f32 vx`, `f32 vy`, `f32 vz` (16 bytes)
     - `i8 steerQ` (`-127..127`), `u8 nitroQ` (`0..255`), `u8 gear` (`0..8`), `u8 flags` (`bit0: boosting, bit1: drifting, bit2: grounded, bit3: wrongWay, bit4: aiTakeover`), `u8 placementRev`, `u8 position`, `u8 lap`, `u8 reserved` (8 bytes)
     - Total per car: **36 bytes** (+ optionally `f32 progress` = 40 bytes; total ≤ **332 bytes/packet**, ~8.3 KB/s at 25 Hz).
   - Also include `lastInputSeq[peerId]` in snapshot header or a compact `4 × u32` ack block if needed for reconciliation.
3. **`0x03 RACE_EVENT` (Host → Guests, event-driven, 12–24 bytes JSON or binary):**
   - Reliable discrete triggers: `countdown`, `raceStart`, `lapComplete (car, lap, lapTime)`, `carFinished (car, pos, time)`, `raceFinish (results)`, `wallHit (car, impact)`, `carHit (a, b, impulse)` — ensures HUD callouts, camera shakes, and audio cues fire cleanly without duplicate triggers.

### 4.4 Fault Tolerance & Edge Cases

- **Guest disconnects mid-race:** Host marks `peer.connected = false`, stops reading remote input for that entrant, and instantiates an `AIDriver` on that `CarEntity` (the exact cooldown/takeover AI pattern), flipping `flags.aiTakeover = 1` in snapshots so remaining players finish uninterrupted.
- **Guest loads slower on an older PC:** Host holds at `countdownLeft = 3` (`paused` pre-countdown) up to `10 s` waiting for `race:loaded` from all guests, then begins countdown.
- **Host disconnects mid-race:** Relay broadcasts `peer:left (isHost: true)`; guests cleanly exit to an alert overlay ("Host left the room") returning them to the Multiplayer menu.
- **Tab backgrounding / pause:** Unlike single-player, pressing `Escape` in an online race opens a **non-blocking Pause Drawer** (Settings / Leave Room) — the race keeps running live on the host while the paused guest's car slows or coasts.
- **Reset (`R`):** Guest sets `flags.resetPressed` on `CLIENT_INPUT`; host executes `resetLateral(world.track, car.phys)` and increments `car.phys.placementRevision`, causing the guest to hard-snap cleanly to the recovered track spot.

### 4.5 New Module & File Layout

```text
src/
  net/
    netConfig.ts         # Default relay URL, snapshot Hz, interp delay (90ms), reconcile thresholds
    protocol.ts          # Node-safe binary/JSON codecs + Lobby/Race message types
    RelayClient.ts       # WebSocket wrapper, ?relay= override, RTT ping, room join/create
    HostSession.ts       # Bridges authoritative 120 Hz World <-> RelayClient (inputs in, snapshots/events out)
    ClientSession.ts     # Bridges RelayClient <-> local predicted CarPhysics + interpolated remote Cars
    interp.ts            # Pure snapshot ring buffer & Hermite/linear pose interpolation (Node-safe)
  input/
    splitBindings.ts     # Splitscreen P1..P4 key maps & conflict-free Keyboard reading helpers (Node-safe)
  ui/
    screens/
      mpMenu.ts          # Splitscreen vs Online Room (Create / Join 4-letter code) + Relay status pill
      mpLobby.ts         # Shared room lobby: roster, car/paint pickers, AI count slider, Ready/Start
relay/                   # Standalone Cloudflare Worker + Durable Object (deployable on $0 free tier)
  wrangler.toml
  src/index.ts           # ~120 LOC WebSocket room forwarder
scripts/
  mp-relay.mjs           # ~80 LOC local Node WebSocket relay for dev & two-tab testing
```

---

## 5. Garage & Economy Policy in Multiplayer

- **Lab-friendly vehicle access:** Both Splitscreen and Multi-PC lobbies allow selecting any car in the roster (like `freeAll` in Quick Pick) or clearly mark unlocked vs locked presets, defaulting to **all roster cars unlocked in Multiplayer** so students jumping onto a shared lab PC for the first time aren't stuck in one starter car while friends race Super-class cars.
- **Save safety:**
  - Single-player `urr.garage.v1` cash and career unlocks are never corrupted by guest slots or disconnects.
  - Optional flat cash payout for completed MP races (host/local P1 only, scaled cleanly with human+AI count), or cash disabled in MP if preferred.

---

## 6. Verification, Testing & Rollout Plan

Because Phase 1 touches fixed-step `game/` systems, Phase 1 follows **Lane 3 (Risky)** checks; Phases 2 and 3 add isolated input/render/net tests.

### 6.1 Automated Test Suite

1. **Existing Single-Player & Parity Gates (Mandatory after Phase 1):**
   - `npm run build` (`tsc` + Vite bundle clean)
   - `npm run test:full` (all existing unit + long seeded race suites pass)
   - `node scripts/parity.mjs --base <commit>` → **24/24 IDENTICAL** across both flat routes (proves zero unintended drift in SP simulation).
2. **New Node-Safe Tests (`test/`):**
   - `test/multiplayerSim.test.ts`:
     - 2–4 humans + 0 AI and 2 humans + 4 AI races run deterministically to completion.
     - Per-player `wrongWay`, `lapComplete`, `carFinished`, cooldown AI handover on early finishers, and `mpFinishGraceSeconds` DNF cut-off.
     - `dda.eligible === false` when `players.length > 1`.
     - `restartRace(world)` produces identical state hashes on rerun.
   - `test/splitKeyboard.test.ts`:
     - Verifies P1 `WASD` and P2 `Arrows` remain isolated when `SECONDARY_FALLBACK` is disabled, and `mergeDriveInputs` merges KB + Pad per `playerIndex`.
   - `test/netProtocol.test.ts`:
     - Binary `CLIENT_INPUT`, `WORLD_SNAPSHOT`, and `RACE_EVENT` round-trip encode/decode fuzz checks.
     - `interp.ts` snapshot interpolation & capped extrapolation behavior + prediction error convergence / snap threshold checks.

### 6.2 Browser & Live Verification (`?mute`)

- **Splitscreen checks:**
  - Launch 2p, 3p, and 4p splitscreen with `?mute` on `Shinkai Bay` and `Kurogane Ridge` under `?gfx=low`; inspect screenshot layout, viewport dividers, per-viewport HUD legibility, and frame time.
  - Verify P1 (`WASD`+`LShift`+`Space`) and P2 (`Arrows`+`RShift`+`Enter`) control independently without leaking inputs across cars.
- **Multi-PC checks:**
  - Run `node scripts/mp-relay.mjs` locally; open 2–3 browser tabs (`?mute&relay=ws://localhost:8787`), Host creates room + adds 2 AI, Guests join via 4-letter code, race 1 full lap including car-to-car bump, wall hit, `R` reset, finish screen, rematch, and mid-race guest tab close (AI takeover).
  - Deploy `relay/` to Cloudflare Workers free tier + client to GitHub Pages, and verify live `wss://` handshake from a standard browser session.
