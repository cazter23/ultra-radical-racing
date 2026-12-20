# Roster Expansion Specification (9 New Cars — 3 Per Class)

**Status:** Ready for implementation  
**Lane:** Lane 2 — Feature with simulation changes (`src/car/cars.ts` touched; default car & physics engine untouched)  
**Goal:** Expand the playable & rival car roster from **6 cars (2 per class)** to **15 cars (5 per class)** across `street`, `tuner`, and `super`, with varied naming formats, distinct chase-cam silhouettes, pre-verified handling niches, unique engine voices, marque badges, and a clean 5-card Garage picker layout.

Expanding to 5 cars per class also eliminates duplicate models on full 5-rival grids: [src/meta/catalog.ts](../src/meta/catalog.ts) cycles rivals via `classCars[i % classCars.length]`, so every class now fields **5 distinct rivals** (up to 6 unique cars on track).

---

## 1. Core Invariants (Must Not Break)

1. **Bit-exact default simulation & parity:** `DEFAULT_CAR` (`shinkai-rs`), `CarPhysics`, `PhysicsWorld`, and all existing 6 `CarDef` stat blocks remain **byte-for-byte unchanged**. `test/flatGolden.json` must not be modified; `node scripts/parity.mjs --base <main-checkout>` must pass identically.
2. **Class no-boost top-speed separation (`test/carStats.test.ts`):**
   - `max(Street equilibrium km/h) < min(Tuner equilibrium km/h) - 5`
   - `max(Tuner equilibrium km/h) < min(Super equilibrium km/h) - 5`
3. **Boosted speed ceiling & upgrade headroom (`test/carStats.test.ts`, `test/shinkaiRoster.test.ts`):**
   - Stock `maxSpeed * speedMult < UPGRADE_BOOST_CEILING` (`103` m/s).
   - Every car (stock and Radical build) stays grounded (`crestAirSteps === 0`) over `shutoRamp` on Shinkai Bay in both lanes (`-5`, `+5`).
   - Every car's stock `carRatings()` and all-Street build stay `< 10` on all four bars.
   - Each Engine tier (`stock -> street -> pro -> radical`) adds `>= +1` Speed bar; each Turbo tier adds `>= +1` Acceleration bar.
4. **Normal-turn calmness (`test/carStats.test.ts`):** At 120 and 200 km/h, every car in `ROSTER` has `0 < tapHeadingDeg <= 10`, `path90 <= 0.35`, `settle <= 0.30`, `steadySlipDeg <= 6`, `everDrifting === false`, and `nitroGained === 0`.
5. **Procedural model & LOD budgets (`test/carModels.test.ts`):**
   - Body mesh children `<= 10` across every `wing` (`stock | none | ducktail | gt`) and `bodyKit` (`stock | street | widebody | cyber`).
   - Near LOD total visible meshes `<= 26`; far LOD `<= 7`.
   - Required FX nodes: `fx_taillight_L/R`, `fx_spoiler_L/R`, `fx_wheel_RL/RR/FL/FR`, and at least one `fx_exhaust_*` with `dz === -1` and `z < -2.3` (even on electric `velune-45`, used for rear aero/nitro pulse emitter).
   - Wheel radii in `[0.34, 0.42]`; wheel contacts at `[axle.track, -axle.track]`, `y === 0`.
   - Every model passes crew livery checks (`userData.panel` tags on `shell`, `roof`, `brow`, `sill`, `bumper` as appropriate, and `userData.rearPlate = true` on the rear license plate mesh).
6. **File-size & Node-safety rules (`AGENTS.md`):** Keep each new shape file under ~550 lines (well below the 800-line limit) and functions under ~150 lines. No `window`/`document`/WebGL access at module import time in Node-safe modules (`car/`, `meta/`, `audio/roadSounds.ts`).

---

## 2. Full 15-Car Roster & Pre-Verified Stats

### 2.1 Roster Order & Economy

Keep existing cars in place and group `ROSTER` cleanly by class (Street × 5, Tuner × 5, Super × 5):

| Class | ID | Display Name | Model ID | Plate | Marque (`MARQUES`) | Price | Role |
|---|---|---|---|---|---|---|---|
| `street` | `shinkai-rs` *(existing)* | Shinkai RS | `arcade-coupe` | `RS` | Aomi | `$0` | Balanced starter coupe |
| `street` | `kanjo-r` *(existing)* | Kanjo R | `kanjo-hatch` | `R` | Kuroi | `$9,000` | Agile 90s hot-hatch |
| `street` | `kitsune` | **Kitsune** | `kitsune-fastback` | `KTS` | Kuroi | `$7,500` | Street touge drift fastback |
| `street` | `sora-spyder` | **Sora Spyder** | `sora-spyder` | `MR` | Aomi | `$11,000` | Pocket mid-engine targa & nitro chainer |
| `street` | `bayside-280` | **Bayside 280** | `bayside-gt` | `280` | Shuto Motors | `$13,500` | Classic highway fastback GT |
| `tuner` | `breaker-gt` *(existing)* | Breaker GT | `bay-muscle` | `GT` | Redline Works | `$18,000` | Muscle drift bruiser |
| `tuner` | `strada-evo` *(existing)* | Strada EVO | `rally-sedan` | `EVO` | Kazan | `$28,000` | AWD street-rally all-rounder |
| `tuner` | `ronin-rx` | **Ronin RX** | `ronin-coupe` | `RX` | Koru | `$24,000` | High-speed rotary grip scalpel |
| `tuner` | `kurogane-tourer` | **Kurogane Tourer** | `kurogane-wagon` | `GTW` | Kazan | `$31,000` | Heavyweight twin-turbo sport wagon |
| `tuner` | `koru-spec-v` | **Koru Spec-V** | `koru-gt` | `SV` | Koru | `$36,000` | Wangan twin-turbo highway missile |
| `super` | `vector-s` *(existing)* | Vector S | `vector-wedge` | `S` | Velora | `$45,000` | Planted retro-futuristic wedge |
| `super` | `solstice-lm` *(existing)* | Solstice LM | `solstice-gt` | `LM` | Velora | `$75,000` | Track hypercar apex predator |
| `super` | `sirocco` | **Sirocco** | `sirocco-gt` | `V12` | Scuderia Veloce | `$54,000` | Front-mid V12 drift supercar |
| `super` | `velune-45` | **Velune 45** | `velune-gt` | `45` | Velune | `$64,000` | Electric hyper-GT torque & nitro monster |
| `super` | `helios-9` | **Helios-9** | `helios-lt` | `H9` | Velora | `$85,000` | Le Mans longtail pure top-speed rocket |

> **Worldbuilding links:** `Koru` and `Velune` are existing in-world brands in [src/car/crews.ts](../src/car/crews.ts) (`KORU — FORGED PERFORMANCE`, `VELUNE — ELECTRIC GT / 45`). `Kurogane Tourer` pairs with `c2-kurogane-ridge` just as `Shinkai RS` pairs with `c1-shinkai-bay`.

### 2.2 Pre-Verified `CarStats` Deltas (from `DEFAULT_CAR.stats`)

All 9 stat blocks below have been mathematically verified against `test/carStats.test.ts`:
- Street max = `224.79 km/h` (`bayside-280`), Tuner min = `231.27 km/h` (`breaker-gt`) -> **gap = 6.47 km/h** (`> 5.0`).
- Tuner max = `244.91 km/h` (`koru-spec-v`), Super min = `250.11 km/h` (`velune-45`) -> **gap = 5.20 km/h** (`> 5.0`).
- Every car has stock ratings `< 10`, all-Street ratings `< 10`, monotonic `+1` Engine & Turbo rating steps across all 4 tiers, and stock boosted cap `< 103 m/s`.

#### Street New Cars

- **`kitsune`** (`Kitsune`, model: `'kitsune-fastback'`)
  - Tagline: `'Pop-up touge fastback built to hold long, effortless slides.'`
  - Stats overrides over `DEFAULT_CAR.stats`:
    ```ts
    maxSpeed: 68.4, accel: 36, brake: 57, drag: 0.12,
    grip: 20, steerRateLow: 2.68, steerRateHigh: 1.12,
    handbrakeGrip: 1.15, driftHoldGrip: 3.3, driftSteerBoost: 1.38,
    maxSlip: 0.65, slideScrub: 0.055, bodyRoll: 0.0014,
    speedMult: 1.35, extraAccel: 27, drainRate: 0.33,
    ```
  - Equilibrium: `219.74 km/h` | Boost cap: `92.3 m/s` | Stock bars: `SPD 3 · ACC 3 · HND 3 · DRF 6`

- **`sora-spyder`** (`Sora Spyder`, model: `'sora-spyder'`)
  - Tagline: `'Mid-engine pocket targa that snaps through traffic on endless boost.'`
  - Stats overrides:
    ```ts
    maxSpeed: 67.2, accel: 38.5, brake: 63, drag: 0.12,
    grip: 24.5, steerRateLow: 2.9, steerRateHigh: 1.2,
    steerResponse: 20, yawResponse: 34,
    handbrakeGrip: 1.75, driftHoldGrip: 4.2,
    maxSlip: 0.57, slideScrub: 0.095, bodyRoll: 0.0011,
    speedMult: 1.35, extraAccel: 27, drainRate: 0.28, startingNitro: 0.4,
    ```
  - Equilibrium: `217.88 km/h` | Boost cap: `90.7 m/s` | Stock bars: `SPD 2 · ACC 4 · HND 5 · DRF 4`

- **`bayside-280`** (`Bayside 280`, model: `'bayside-gt'`)
  - Tagline: `'Long-hood bay highway classic with clean top-end legs.'`
  - Stats overrides:
    ```ts
    maxSpeed: 70.1, accel: 34.5, brake: 54, drag: 0.114,
    grip: 21.5, steerRateLow: 2.25, steerRateHigh: 1.14,
    handbrakeGrip: 1.45, driftHoldGrip: 3.8,
    maxSlip: 0.61, slideScrub: 0.09, bodyRoll: 0.0013,
    speedMult: 1.34, extraAccel: 27, drainRate: 0.33,
    ```
  - Equilibrium: `224.79 km/h` | Boost cap: `93.9 m/s` | Stock bars: `SPD 3 · ACC 2 · HND 4 · DRF 5`

#### Tuner New Cars

- **`ronin-rx`** (`Ronin RX`, model: `'ronin-coupe'`)
  - Tagline: `'High-revving rotary scalpel engineered for flat-out sweepers.'`
  - Stats overrides:
    ```ts
    maxSpeed: 73.2, accel: 39.5, brake: 64, drag: 0.115,
    grip: 26, steerRateLow: 2.7, steerRateHigh: 1.22,
    steerResponse: 20, yawResponse: 34,
    handbrakeGrip: 1.7, driftHoldGrip: 4.1,
    maxSlip: 0.59, slideScrub: 0.085, bodyRoll: 0.001,
    speedMult: 1.35, extraAccel: 30, drainRate: 0.31,
    ```
  - Equilibrium: `236.91 km/h` | Boost cap: `98.8 m/s` | Stock bars: `SPD 5 · ACC 4 · HND 6 · DRF 4`

- **`kurogane-tourer`** (`Kurogane Tourer`, model: `'kurogane-wagon'`)
  - Tagline: `'Widebody twin-turbo sport wagon that shrugs off walls and holds big arcs.'`
  - Stats overrides:
    ```ts
    maxSpeed: 72.4, accel: 42.5, brake: 59, drag: 0.118,
    grip: 22.5, steerRateLow: 2.48, steerRateHigh: 1.13,
    handbrakeGrip: 1.25, driftHoldGrip: 3.4,
    maxSlip: 0.63, slideScrub: 0.065,
    wallBounce: 0.18, wallScrub: 0.16, bodyRoll: 0.0015,
    speedMult: 1.36, extraAccel: 32, drainRate: 0.31,
    ```
  - Equilibrium: `235.73 km/h` | Boost cap: `98.5 m/s` | Stock bars: `SPD 5 · ACC 5 · HND 4 · DRF 6`

- **`koru-spec-v`** (`Koru Spec-V`, model: `'koru-gt'`)
  - Tagline: `'Twin-turbo Wangan missile with forged punch on long straights.'`
  - Stats overrides:
    ```ts
    maxSpeed: 75.2, accel: 42, brake: 60, drag: 0.112,
    grip: 23, steerRateLow: 2.35, steerRateHigh: 1.16,
    handbrakeGrip: 1.55, driftHoldGrip: 3.9,
    maxSlip: 0.58, slideScrub: 0.1, bodyRoll: 0.0011,
    speedMult: 1.35, extraAccel: 34, drainRate: 0.31,
    ```
  - Equilibrium: `244.91 km/h` | Boost cap: `101.5 m/s` | Stock bars: `SPD 6 · ACC 6 · HND 4 · DRF 5`

#### Super New Cars

- **`sirocco`** (`Sirocco`, model: `'sirocco-gt'`)
  - Tagline: `'Long-hood V12 exotic that dances sideways at supercar speed.'`
  - Stats overrides:
    ```ts
    maxSpeed: 78.6, accel: 41, brake: 62, drag: 0.114,
    grip: 21.5, steerRateLow: 2.55, steerRateHigh: 1.15,
    handbrakeGrip: 1.2, driftHoldGrip: 3.2, driftSteerBoost: 1.36,
    maxSlip: 0.64, slideScrub: 0.05, bodyRoll: 0.0011,
    speedMult: 1.3, extraAccel: 32, drainRate: 0.31,
    ```
  - Equilibrium: `253.70 km/h` | Boost cap: `102.2 m/s` | Stock bars: `SPD 7 · ACC 5 · HND 4 · DRF 6`

- **`velune-45`** (`Velune 45`, model: `'velune-gt'`)
  - Tagline: `'All-electric hyper-GT with instant hairpin launch and deep boost reserves.'`
  - Stats overrides:
    ```ts
    maxSpeed: 76.4, accel: 45, brake: 65, drag: 0.112,
    grip: 25, steerRateLow: 2.45, steerRateHigh: 1.18,
    handbrakeGrip: 1.9, driftHoldGrip: 4.2,
    maxSlip: 0.55, slideScrub: 0.1, bodyRoll: 0.0009,
    speedMult: 1.33, extraAccel: 31, drainRate: 0.27, startingNitro: 0.42,
    ```
  - Equilibrium: `250.11 km/h` | Boost cap: `101.6 m/s` | Stock bars: `SPD 7 · ACC 7 · HND 5 · DRF 4`

- **`helios-9`** (`Helios-9`, model: `'helios-lt'`)
  - Tagline: `'Endurance longtail prototype sculpted to dominate high-speed expressways.'`
  - Stats overrides:
    ```ts
    maxSpeed: 79.8, accel: 38, brake: 64, drag: 0.109,
    grip: 24.5, steerRateLow: 2.08, steerRateHigh: 1.22,
    handbrakeGrip: 2.2, driftHoldGrip: 4.6,
    maxSlip: 0.51, slideScrub: 0.13, bodyRoll: 0.0007,
    speedMult: 1.26, extraAccel: 31, drainRate: 0.31,
    ```
  - Equilibrium: `256.25 km/h` | Boost cap: `100.5 m/s` | Stock bars: `SPD 7 · ACC 4 · HND 6 · DRF 3`

---

## 3. Procedural 3D Model Blueprints

Each new class gets its own Node-safe shape module reusing the shared helpers exported from [src/car/models/shapes.ts](../src/car/models/shapes.ts) (`shell`, `canopy`, `fittings`, `details`, `diffuser`, `exhausts`, `rearAnchors`, `customWing`, `intercooler`, `roundLamp`, `block`, `planarUv`, `neutralUv`) and [src/car/models/kit.ts](../src/car/models/kit.ts) (`box`, `profile`).

All models sit on the standard wheelbase (`rear z = -1.45`, `front z = +1.45`, nose around `z = +2.22..+2.34`, tail around `z = -2.26..-2.42`) so collider dimensions, wheel pivots, body kits, and FX anchors align seamlessly.

### 3.1 Street Shapes — `src/car/models/streetShapes.ts`

1. **`kitsune-fastback` (`kitsuneFastback`) — 90s Touge Drift Fastback**
   - **Silhouette:** Low, pointy wedge nose with recessed pop-up headlamp panel seams + slim glowing slit amber/xenon parking lamps underneath; long sloped fastback glass running back to `-2.05`; subtle side skirts and rear quarter flares.
   - **Rear:** Smoked wide-bar tail cluster with dual inner red rectangles, center reverse strip, deep twin angled shotgun exhausts on left side (`x = -0.52, -0.68, z < -2.3`).
   - **Stock wing:** Low flush lip spoiler (`wing === 'stock'`), clean deck (`none`), tall kicked drift lip (`ducktail`), or `customWing` (`gt`).
   - **Style (`CAR_MODELS`):** `rim: 'five-spoke'`, `front: { r: 0.36, w: 0.30, track: 0.99 }`, `rear: { r: 0.37, w: 0.34, track: 1.03 }`, `ride: { front: -0.03, rear: -0.015 }`, `camber: { front: 0.03, rear: 0.048 }`, `caliper: 0xff3855`, `neon: false`, `boostHex: 0xff4d6d`.

2. **`sora-spyder` (`soraSpyder`) — Pocket Mid-Engine Targa Roadster**
   - **Silhouette:** Compact overhangs (`z: -2.20..+2.18`), cab-forward proportions, sculpted side engine-intake scoops ahead of rear arches, steep windshield into a **targa hoop arch** with recessed rear deck engine slats and twin sculpted speedster nacelles behind the seats. Keep a compact painted roof/targa arch tagged `userData.panel = 'roof'` (and `brow`) so crew decals & cyber vortex generators attach cleanly.
   - **Rear:** Dual round-in-bezel tail lamps, compact high-mount center twin exhaust tips (`x = ±0.16, z < -2.3`), small deck mesh grille.
   - **Stock wing:** Subtle integrated ducktail lip on rear deck (`stock`), or `customWing` for `ducktail`/`gt`.
   - **Style:** `rim: 'te37'`, `front: { r: 0.34, w: 0.28, track: 0.96 }`, `rear: { r: 0.36, w: 0.33, track: 1.01 }`, `ride: { front: -0.032, rear: -0.022 }`, `camber: { front: 0.026, rear: 0.042 }`, `caliper: 0x00e5ff`, `neon: false`, `boostHex: 0x26f7ff`.

3. **`bayside-gt` (`baysideFastback`) — Classic 70s/80s Highway Fastback GT**
   - **Silhouette:** Long, sculpted hood (`cabin` pushed aft, windshield base near `z = +0.52`), subtle fender-top vintage bullet mirrors (or sleek dark wing mirrors), squared-off flared arches, chrome window trim (`canopy(..., 'chrome')`), classic fastback roofline.
   - **Front/Rear:** Deep recessed twin round headlamps (`roundLamp`) inside dark headlamp buckets + chrome front bumper bar + small chin spoiler; classic horizontal slatted tail bar with chrome trim, twin wide-spaced round exhausts (`x = ±0.58, z < -2.3`).
   - **Stock wing:** Vintage flush lip spoiler (`stock`).
   - **Style:** `rim: 'deep-dish'`, `front: { r: 0.37, w: 0.30, track: 0.99 }`, `rear: { r: 0.39, w: 0.35, track: 1.03 }`, `ride: { front: -0.02, rear: -0.005 }`, `camber: { front: 0.018, rear: 0.032 }`, `caliper: 0xd99b26`, `neon: false`, `boostHex: 0xffb338`.

### 3.2 Tuner Shapes — `src/car/models/tunerShapes.ts`

4. **`ronin-coupe` (`roninCoupe`) — Wide-Hipped Rotary Time-Attack Coupe**
   - **Silhouette:** Low, sinuous double-bubble coupe shell with pinched waist (`w = 0.96` mid-door, flaring to `1.07` at rear haunches), recessed side fender extractor vents behind front arches, curved wraparound rear hatch glass, sleek low-slung nose (`z = +2.28`).
   - **Front/Rear:** Slim jewel-projector front lamps + wide smiling lower intercooler mouth; full-width smoked blackout tail panel with triple oval glow pods per side; twin center-exit titanium pipes (`x = ±0.14, z < -2.3`).
   - **Stock wing:** Swept curved time-attack wing spanning rear deck (`stock`), plus `ducktail`/`gt`.
   - **Style:** `rim: 'te37'`, `front: { r: 0.36, w: 0.32, track: 1.01 }`, `rear: { r: 0.38, w: 0.37, track: 1.06 }`, `ride: { front: -0.036, rear: -0.026 }`, `camber: { front: 0.026, rear: 0.044 }`, `caliper: 0xff6a1a`, `neon: false`, `boostHex: 0xff8c24`.

5. **`kurogane-wagon` (`kuroganeTourer`) — Twin-Turbo Widebody Sport Wagon**
   - **Silhouette:** Unmistakable long flat roofline extending all the way back to `z = -2.02` with upright rear D-pillar glass (clearly longer and lower-slung than `kanjo-hatch`), muscular squared box-flare arches (`squared: true` in `bodyKits.ts`), twin sleek longitudinal roof rails, bold boxy front grille with exposed FMIC.
   - **Rear:** Tall vertical-corner L-shaped LED tail clusters flanking the wide tailgate, chunky rear diffuser, quad outboard exhaust tips (`x = ±0.56, ±0.72, z < -2.3`).
   - **Stock wing:** Extended roof-edge touring spoiler (`stock`, anchored at rear roof `y ~ 1.40, z ~ -2.18`).
   - **Style:** `rim: 'mesh'`, `front: { r: 0.38, w: 0.33, track: 1.02 }`, `rear: { r: 0.39, w: 0.36, track: 1.05 }`, `ride: { front: -0.018, rear: -0.006 }`, `camber: { front: 0.018, rear: 0.03 }`, `caliper: 0xd92638`, `neon: false`, `boostHex: 0xff3b3b`.

6. **`koru-gt` (`koruSpecV`) — Wangan Midnight Twin-Turbo GT**
   - **Silhouette:** Broad-shouldered, angular 90s flagship JDM coupe: tall muscular beltline, boxy blistered fenders, sculpted twin NACA/vented hood bulge, oversized front bumper opening with prominent silver intercooler core (`intercooler`).
   - **Front/Rear:** Sharp rectangular dual-projector headlamps + slim center grille slit with accent badge bar; **iconic quad round afterburner taillights** (`roundLamp` on tail, 2 per side — instantly legible from the chase cam!); chunky dual-exit left/right cannon exhausts (`x = ±0.62, z < -2.3`).
   - **Stock wing:** Signature chunky twin-blade pedestal GT-R style wing (`stock`).
   - **Style:** `rim: 'mesh'`, `front: { r: 0.38, w: 0.33, track: 1.02 }`, `rear: { r: 0.39, w: 0.37, track: 1.06 }`, `ride: { front: -0.028, rear: -0.018 }`, `camber: { front: 0.022, rear: 0.036 }`, `caliper: 0xd99b26`, `neon: false`, `boostHex: 0x3b82ff`.

### 3.3 Super Shapes — `src/car/models/superShapes.ts`

7. **`sirocco-gt` (`siroccoGt`) — Front-Mid V12 Exotic GT**
   - **Silhouette:** Dramatic **long-hood, cab-back** GT proportions (cabin shifted rearward, front hood extending from `z = +0.30` to `+2.32` with sculpted twin dark hood extraction louvres), sweeping curvy rear haunches (`w = 1.11` over rear axle), fast Kammback tail.
   - **Front/Rear:** Slanted razor-blade headlamps over a wide aggressive shark-mouth intake; sculpted quad-slashed/dual-ring exotic tail cluster + bold carbon diffuser + quad exhaust tips (`x = ±0.48, ±0.64, z < -2.3`).
   - **Stock wing:** Sculpted integrated active-style deck lip (`stock`).
   - **Style:** `rim: 'five-spoke'`, `front: { r: 0.37, w: 0.32, track: 1.02 }`, `rear: { r: 0.40, w: 0.39, track: 1.09 }`, `ride: { front: -0.035, rear: -0.025 }`, `camber: { front: 0.022, rear: 0.038 }`, `caliper: 0xf2d129`, `neon: false`, `boostHex: 0xff5226`.

8. **`velune-gt` (`veluneGt`) — Futuristic Electric Hyper-GT**
   - **Silhouette:** Cab-forward teardrop hyper-GT, smooth sealed aero nose (no front radiator grille — instead sleek horizontal aero channels and glowing cyan/magenta `strip` accent blades), full-length glass-dominant teardrop canopy, sculpted rear aero buttresses.
   - **Front/Rear:** Full-width razor-thin continuous LED light blade across the nose and across the rear deck; clean deep full-width aero venturi diffuser with twin central aero-thruster ports providing the required `fx_exhaust_L` / `fx_exhaust_R` anchors (`x = ±0.26, z < -2.3`).
   - **Stock wing:** Low floating split active aero blade (`stock`).
   - **Style:** `rim: 'cyber-disc'`, `front: { r: 0.37, w: 0.32, track: 1.03 }`, `rear: { r: 0.39, w: 0.38, track: 1.08 }`, `ride: { front: -0.04, rear: -0.032 }`, `camber: { front: 0.024, rear: 0.038 }`, `caliper: 0x00e5ff`, `neon: true`, `boostHex: 0x00f0ff`.

9. **`helios-lt` (`heliosLongtail`) — Le Mans Longtail Aero Prototype**
   - **Silhouette:** Ultra-low, sleek endurance prototype: bubble fighter-jet teardrop canopy centered forward, **central dorsal shark fin** running from rear roof spine down to the tail wing, extended sculpted longtail rear overhang (`z` down to `-2.40` with tapered rear flanks), front fender louvers.
   - **Front/Rear:** Vertical endurance-prototype LED blade headlamps along front fender crests; razor-thin wide tail light strip recessed under the longtail deck + massive multi-strake LMP diffuser + twin high-mounted center exhausts (`x = ±0.15, z < -2.35`).
   - **Stock wing:** Wide low-drag Le Mans swan-neck wing integrated with the dorsal fin (`stock`).
   - **Style:** `rim: 'turbine'`, `front: { r: 0.36, w: 0.32, track: 1.03 }`, `rear: { r: 0.39, w: 0.40, track: 1.10 }`, `ride: { front: -0.044, rear: -0.034 }`, `camber: { front: 0.025, rear: 0.04 }`, `caliper: 0xff246a`, `neon: true`, `boostHex: 0x9c66ff`.

---

## 4. Audio Voices (`src/audio/roadSounds.ts` & `src/audio/raceStage.ts`)

`test/roadSounds.test.ts` asserts that every car has a **distinct `pitch`**. Keep the 6 existing pitches (`1`, `1.14`, `.8`, `.93`, `1.08`, `1.16`) untouched and add 9 distinct voices:

| Car ID | Pitch | Cyl | Cutoff | Turbo | Hybrid | Character |
|---|---:|---:|---:|---:|---:|---|
| `kitsune` | `0.97` | `4` | `4100` | `0.85` | `0` | Crisp turbo I4 drift flutter |
| `sora-spyder` | `1.19` | `4` | `5100` | `0.25` | `0` | Zesty high-revving mid-engine pocket screamer |
| `bayside-280` | `0.88` | `6` | `3200` | `0` | `0` | Classic NA straight-6 growl |
| `ronin-rx` | `1.24` | `6` | `5800` | `0.7` | `0` | High-pitched buzzing rotary scream (`harmonics` bright upper orders) |
| `kurogane-tourer` | `0.84` | `6` | `2900` | `0.9` | `0` | Deep twin-turbo sport-wagon rumble |
| `koru-spec-v` | `1.03` | `6` | `4600` | `1.0` | `0` | Iconic twin-turbo RB/JZ inline-6 howl + strong BOV release |
| `sirocco` | `1.11` | `12` | `5500` | `0` | `0` | Raw naturally aspirated V12 shriek |
| `velune-45` | `1.28` | `2` | `6000` | `0` | `1.6` | Pure futuristic electric motor whine (minimal combustion harmonics, strong `hybrid` spool) |
| `helios-9` | `1.06` | `8` | `5300` | `0.45` | `0.7` | Flat-plane Le Mans hybrid V8 prototype |

Optional touch in [src/audio/raceStage.ts](../src/audio/raceStage.ts): include `koru-spec-v` alongside `strada-evo` for upshift anti-lag pop if desired, and `ronin-rx` for high-RPM cam/rotary induction lift.

---

## 5. UI, Vinyl Lettering, Marques & 5-Card Picker Layout

Inspection of `src/ui/` found **four concrete UI updates** required for mixed-format names and 5 cars per class:

1. **Vinyl cut-letter alphabet ([src/ui/courseArt.ts](../src/ui/courseArt.ts#L56-L98)):**
   - `letters` is currently missing `F`, `P`, `Q`, `W`, `X`, and `-` (hyphen).
   - Add all 6 glyphs on the same `40 × 60` `evenodd` grid (with narrower advance width for `-`, e.g. `26`), and guard `cut(text)` so spaces or unknown characters advance cleanly instead of emitting `d="undefined"`.
2. **Mixed-format car names in Garage cards ([src/ui/setup.ts](../src/ui/setup.ts#L427-L440)):**
   - Currently: `const [model, series] = car.name.toUpperCase().split(' ');` unconditionally appends `el('em', 'model-series', series)`.
   - Update to:
     ```ts
     const parts = car.name.toUpperCase().split(/\s+/);
     const model = parts[0];
     const series = parts.slice(1).join(' ');
     ```
   - Only append `el('em', 'model-series', series)` when `series.length > 0` (so single-word `Kitsune` and `Sirocco` render cleanly with their bold wordmark and no stray underline).
3. **Marque crests & side-profile SVGs ([src/ui/circuit.ts](../src/ui/circuit.ts#L19-L26), [L248-L252](../src/ui/circuit.ts#L248-L252)):**
   - Add `MARQUES` entries for all 9 new car IDs (reusing `Aomi`, `Kuroi`, `Kazan`, `Velora` crests where shared, plus 4 crisp new geometric SVG paths on `viewBox="0 0 66 34"` for **Shuto Motors**, **Koru**, **Scuderia Veloce**, and **Velune**).
   - Add `roofs` side-profile path entries for all 9 new car IDs so loading-screen grids and splitscreen bays render accurate silhouettes (targa notch for `sora-spyder`, long roof for `kurogane-tourer`, longtail fin for `helios-9`, etc.).
4. **5-card tray fitment ([src/ui/editions.css](../src/ui/editions.css#L46-L76), [src/ui/shell.css](../src/ui/shell.css#L750-L800)):**
   - With `--count: 5`, each button in `.cards` (`width: 76vw`) is `15.2vw` wide. Current widths (`.make-badge: min(5vw, 9vh)` + `.model-name: min(10.5vw, 18vh)` + `.model-series` + `.price`) will overflow horizontally at 5 cards.
   - Add per-car `--brand` and `--angle` rules for the 9 new IDs in `editions.css`.
   - Compact card typography/padding cleanly for 5-card trays (e.g., tighter `padding-inline: 0.55vw`, `gap: 0.35vw`, `.make-badge` `width: min(2.6vw, 4.8vh)`, `.model-name` `width: auto; max-width: 7.4vw` with `svg { width: auto; height: 2.5vh }`, `.model-series` `font-size: 2.4vh`, and compact `.price` badge positioned cleanly in top-right or right edge without clipping the name) — verify at both `1280×720` and `1920×1080`!

---

## 6. Subagent Orchestration Plan

This work decomposes cleanly into **3 phases** with **strictly disjoint file ownership** in Phase 1 so 4 subagents can run in parallel without merge conflicts.

### Phase 1 — Parallel Workers (4 subagents, disjoint files)

| Subagent Role | Owned Files (Exclusive) | Deliverable |
|---|---|---|
| **`street-models`** | `src/car/models/streetShapes.ts` *(new)* | Implement `kitsuneFastback`, `soraSpyder`, `baysideFastback` + export `STREET_MODEL_STYLES`, `STREET_KIT_SPECS`, `STREET_DECAL_PANELS`, `STREET_PLATE_CODES` constants for zero-guesswork Phase 2 wiring. |
| **`tuner-models`** | `src/car/models/tunerShapes.ts` *(new)* | Implement `roninCoupe`, `kuroganeTourer`, `koruSpecV` + export `TUNER_MODEL_STYLES`, `TUNER_KIT_SPECS`, `TUNER_DECAL_PANELS`, `TUNER_PLATE_CODES`. |
| **`super-models`** | `src/car/models/superShapes.ts` *(new)* | Implement `siroccoGt`, `veluneGt`, `heliosLongtail` + export `SUPER_MODEL_STYLES`, `SUPER_KIT_SPECS`, `SUPER_DECAL_PANELS`, `SUPER_PLATE_CODES`. |
| **`data-audio-ui`** | `src/car/cars.ts`, `src/meta/economy.ts`, `src/audio/roadSounds.ts`, `src/audio/raceStage.ts`, `src/ui/courseArt.ts`, `src/ui/circuit.ts`, `src/ui/setup.ts`, `src/ui/editions.css`, `src/ui/shell.css` | Add the 9 `CarDef` entries (exact stats from §2.2), `CAR_PRICES`, 9 audio voices (§4), vinyl glyphs, `MARQUES`, `roofs`, single/multi-word name handling, and 5-card Garage CSS fitment (§5). |

> **Important for Phase 1 model workers:** Export the exact `ModelStyle`, `KitSpec`, `PanelRow`, and `plateCode` metadata alongside the shape functions so the Phase 2 integrator doesn't have to guess coordinates like `frontFlare`, `noseZ`, `chinY`, `hoodZ0/Z1/Y0/Y1`, `roofZ/Y`, or door panel bounds.

### Phase 2 — Sequential Integration & Test Updates (Coordinator)

1. **Wire shared model registries:**
   - `src/car/models/shapes.ts`: Import and register all 9 builders in `SHAPES`.
   - `src/car/models/index.ts`: Register all 9 `CAR_MODELS` entries using the exported styles.
   - `src/car/models/bodyKits.ts`: Spread/register all 9 `KIT_SPECS`.
   - `src/car/models/crewDecals.ts`: Spread/register all 9 `panels` and `plateCodes` entries.
2. **Update test suites:**
   - `test/carStats.test.ts`:
     - Update the `ROSTER`, `class`, and `model` order expectations (lines 199–206) to all 15 cars.
     - Add the 9 new cars to `variants` with their measured `[topKmh, zero100, radius]` bounds.
     - Keep the mixed-field AI race test (lines 270–303) running cleanly on 6-car grids (e.g. a 6-car mixed-class slice or 3 class heats, since `gridSlot` and track start spacing are authored for 6 cars).
   - `test/gameShell.test.ts`:
     - Update `carsFor('street'|'tuner'|'super')` assertions (lines 111–125) to the 5 cars per class.
     - Add an assertion that a 5-rival race in any class assigns **5 distinct rival car IDs**.
   - `test/roadSounds.test.ts`:
     - Update the voice uniqueness test (line 12) to iterate over all 15 `ROSTER` IDs and assert 15 distinct pitches.
   - `test/shinkaiRoster.test.ts`:
     - Keep `crestAirSteps` running `it.each(ROSTER)` for all 15 cars (both stock and Radical).
     - Update `runRoster` (lines 66–123) so all 15 cars are raced across three 5-car/6-car class heats (Street, Tuner, Super) rather than silently truncating `ROSTER` to the first 6 entries.
   - `test/carModels.test.ts`:
     - Verify `Object.values(CAR_MODELS)` (now 15 models) passes all mesh-budget, LOD, wing, wheel-contact, exhaust-anchor, and crew-livery checks, plus assert every new model builds cleanly with all 4 `BODY_KITS`.
3. **Run fast verification:** `npm run build` + `npx vitest run test/carModels.test.ts test/carStats.test.ts test/roadSounds.test.ts test/gameShell.test.ts test/uiShell.test.ts`. Fix any geometry, fitment, or stat-test issues before Phase 3.

### Phase 3 — Final Gate, Visual Inspection & Docs (Coordinator + Browser Subagent)

1. **Full test suite & parity (run ONCE on final code):**
   - `npm run test:full`
   - `node scripts/parity.mjs --base <main-checkout>` *(if a base checkout is available; otherwise report clearly)*
2. **Visual audit (Browser subagent, ALWAYS with `?mute`, up to 3 screenshots per Lane 2):**
   - Start Vite (`npm run dev`), open `?menu&unlockAll&mute` in the browser subagent, inspect Garage Street / Tuner / Super 5-card trays (verifying zero clipping/overflow, legible marque crests, single-word and multi-word wordmarks, and price badges).
   - Inspect new cars in `?showroom&car=<id>&mute` (checking proportions against car scale ~4.5 m × 2.0 m, slammed stance wheel clearance, widebody/cyber body-kit alignment, no floating lamps/wings or z-fighting).
   - Give each screenshot a one-line verdict in the final summary.
3. **Docs (Lane 2):**
   - Add one line to [docs/ROADMAP.md](ROADMAP.md).
   - Add a brief mention of the per-class shape modules in [docs/ARCHITECTURE.md](ARCHITECTURE.md) only if it lists `extraShapes.ts`.
   - Read `git diff --stat` / key diffs once before finishing.
