# Track Aces & Crew Turf Spec

## 1. Goal & Pillars

Give *Ultra Radical Racing* a cohesive, repeatable single-player progression loop built directly on its existing **8 circuits (C1–C8)**, **20 named rivals across 6 crews + 2 lone wolves**, **15 cars across 3 classes**, **Bay 07 Garage**, and **newspaper results prints**.

- **Cool & minimalist tone:** *Tokyo Xtreme Racer* / *Wangan Midnight* presentation—callsigns, titles, silhouettes, terse HUD callouts, and front-page newspaper headlines. No verbose dialogue or cheesy banter.
- **Lone outsider identity:** The player is the independent driver out of **Bay 07** taking down all 6 street crews on their own roads, earning the right to wear defeated crews' colors and exclusive finishes.
- **Open hunt with a real climax:** Hunt the **6 Crew Aces (C1–C6)** in any order, in any car class. Claiming **3 crowns** draws out **VEX** on C7; claiming **all 7 crowns** draws out **KURO** on C8 as the final showdown.
- **Zero-grind rematching:** Once an Ace's callout is active on a circuit, it stays open permanently. Losing offers an immediate **Rematch** button (or a trip to Bay 07 to tune and return).
- **Genuinely hard Aces:** Aces scale with `Easy / Normal / Hard`, match the player's car class and tune tier, and run an elevated Ace pace profile so they feel like real bosses rather than standard grid traffic.

---

## 2. Circuit Turf & 8 Track Aces

Each playable circuit is owned by one crew (C1–C6) or a gated Lone Wolf (C7–C8). All 8 Aces already exist in `src/game/rivals.ts` with custom builds across `street`, `tuner`, and `super`.

| Circuit | Turf / Crew | Track Ace | Style | Duel Rule (`Ace's Choice`) | Look | Unlock Gate | Exclusive Cosmetic Spoil |
|---|---|---|---|---|---|---|---|
| `c1-shinkai-bay` | `APEX//01` | **REN** (*Shuto Metronome*, `#01`) | `metronome` | **Pure Sprint** (1v1, 3 laps) | `night` | 3/3 Turf Rep | `livery:apex` + `rim:anodized-cyan` |
| `c2-kurogane-ridge` | `KUROGANE` | **TAKUMI** (*Ridge Ghost*, `#24`) | `surgeon` | **Gap Battle** (1v1, 75 m, 4-lap cap) | `night` | 3/3 Turf Rep | `livery:kurogane` + `rim:bronze` |
| `c3-minato-interchange` | `VOLT//09` | **TORA** (*Quay Brawler*, `#09`) | `showboat` | **Pure Sprint** (1v1, 3 laps, split bias) | `daylight` | 3/3 Turf Rep | `livery:voltage` + `glow:lime` |
| `c4-arashi-dam` | `REDSHIFT` | **MIKA** (*Redline Breaker*, `#13`) | `late-braker` | **Gap Battle** (1v1, 75 m, 4-lap cap) | `dusk` | 3/3 Turf Rep | `livery:redshift` + `rim:bronze-lip` |
| `c5-yotsuba-metro` | `PIXEL RIOT` | **YUZU** (*Akiba Glitch*, `#404`) | `showboat` | **Clean Line** (1v1, 3 laps, wall nitro drain) | `goldenHour` | 3/3 Turf Rep | `livery:pixel` + `glow:magenta` |
| `c6-tatsumi-wangan` | `WANGAN//X` | **AKIRA** (*Midnight Express*, `#300`) | `charger` | **Express Duel** (1v1, 3 laps, fast nitro) | `night` | 3/3 Turf Rep | `livery:wangan` + `glow:blue` |
| `c7-sakuragi-canal` | *Lone Wolf* | **VEX** (*Chrome Mirage*, `#91`) | `showboat` | **Clean Line** (1v1, 3 laps, wall nitro drain) | `daylight` | **3 Crowns** + 3/3 Rep | `paint:liquid-titanium` + `finish:chrome` |
| `c8-kazan-steelworks` | *Lone Wolf* | **KURO** (*Black Carbon Wolf*, `#00`) | `metronome` | **Final Gap Battle** (1v1, 100 m, 4-lap cap, no catch-up) | `dusk` | **7 Crowns** (auto-callout) | `livery:full-carbon` + `finish:matte` |

Notes:
- **Cosmetic gating:** Items designated as **Ace Spoils** are tagged as `aceOnly` in `src/meta/access.ts` (cannot be purchased with cash; unlocked exclusively by defeating their Ace, or bypassed under `?unlockAll`). Existing player saves that already own any of these parts keep them.
- **Re-challenging:** Claimed Aces remain selectable for 1v1 rematches anytime (e.g., to test a new car class or higher difficulty).

---

## 3. Home Turf, Time/Rep & Persistence

### 3.1 Home Crew Grid Bias
In standard single-player races on C1–C6, `selectRivals()` in `src/game/rivals.ts` accepts an optional `trackId`:
- Reserves up to **2 grid slots** for non-Ace members of that circuit's Home Crew (e.g., `REI` and `GORO` on Kurogane Ridge), filling remaining slots from the wider roster with distinct cars.
- Keeps the Ace **off** the regular grid until claimed (or only lets them appear rarely once dethroned), preserving their mystique as the circuit's boss.
- Remains 100% deterministic under `seed`.

### 3.2 Drawing Out an Ace (Time / Rep)
Each circuit tracks a **3-pip Turf Rep** counter (`0..3`) plus a per-class **Benchmark Lap Time** (`street`, `tuner`, `super`).

After any finished single-player race on a circuit (C1–C6, or C7 once 3 crowns are claimed):
- **Win P1:** `+3` pips (instant Callout)
- **Beat the circuit's Benchmark Lap Time (for your car's class):** `+2` pips
- **Finish P2 / P3:** `+2` / `+1` pips
- **Clean Race (`wallHits === 0`):** `+1` pip

Once a circuit reaches `3/3`, its status becomes **`callout`** permanently until defeated (`claimed`).
- **C7 (VEX):** Normal races on C7 can always be run; once the player holds `>= 3` crowns, VEX's signal unlocks and C7's `3/3` Rep (including previously earned Rep) activates VEX's Callout.
- **C8 (KURO):** Once all 6 Crew Aces + VEX (`7` crowns) are claimed, KURO's Callout activates automatically on C8 (no extra Rep grind needed after beating all 7).

### 3.3 Persistence (`GarageState` v3)
Extend `src/meta/garage.ts` from `version: 2` (`urr.garage.v2`) to `version: 3` (`urr.garage.v3`, migrating cleanly from v2/v1):

```ts
export type TurfStatus = 'locked' | 'building' | 'callout' | 'claimed';

export interface CircuitTurfProgress {
  rep: number;                      // 0..3
  calloutUnlocked: boolean;
  claimed: boolean;
  claimedDifficulty?: RaceDifficulty;
  claimedCarClass?: CarClassId;
  duelAttempts: number;
  duelWins: number;
  bestDuelMarginSec?: number;
}

export interface RivalRecord {
  racesAgainst: number;
  wins: number;                     // player finished ahead of this rival
  losses: number;                   // rival finished ahead of player
}

// Added to GarageState v3:
turf: Record<string, CircuitTurfProgress>;   // keyed by trackId (c1..c8)
rivalRecords: Record<string, RivalRecord>;   // keyed by rivalId
```

All mutations stay pure and Node-safe in a new `src/meta/turf.ts` module with full unit tests (migration, rep math, crown gates, spoil unlocks, reset/export/import compatibility).

---

## 4. Ace's Choice Duel Rules & Simulation Architecture

No changes to shared `CarPhysics` or flat-route parity (`test/flatGolden.json` stays bit-exact). All Ace duel behaviour is driven by `RaceSetup` + a Node-safe fixed-step system.

### 4.1 `RaceSetup` Extension
Add an optional `aceDuel` block to `RaceSetup` (`src/game/raceSetup.ts`):

```ts
export type AceDuelRuleId = 'sprint' | 'gap' | 'clean-line' | 'express';

export interface AceDuelConfig {
  aceId: string;
  rule: AceDuelRuleId;
  /** Gap Battle: metres ahead/behind required for instant win/loss. */
  gapTargetM?: number;              // 75 for TAKUMI/MIKA, 100 for KURO
  /** Clean Line: nitro fraction (0..1) drained on each wallHit. */
  wallNitroPenalty?: number;        // e.g. 0.35
  /** Express: multiplier on nitro recharge rate for both cars. */
  nitroGainScale?: number;          // e.g. 1.35
  /** Disable bounded rubber-band catch-up (used for KURO). */
  disableCatchup?: boolean;
}
```

### 4.2 The 4 Reusable Duel Rules
1. **Pure Sprint (`sprint`):** Standard 1v1, 3 laps, rolling/standing 2-car front-row grid. First across the finish line wins.
2. **Gap Battle (`gap`):** 1v1, 4-lap cap. A dedicated Node-safe fixed-step system (`src/game/systems/aceDuel.ts`) computes signed along-route progress delta `gapM = playerProgressM - aceProgressM` (handling lap wraps cleanly):
   - Armed after the first 150 m off the line so launch jitter doesn't trigger early.
   - `gapM >= gapTargetM` → immediate **Player Win** (`duelFinish` bus event).
   - `gapM <= -gapTargetM` → immediate **Ace Win**.
   - If 4 laps complete without a breakout, whoever crosses the line first wins (tiebreaker).
3. **Clean Line (`clean-line`):** 1v1, 3 laps. Listens to `wallHit` on the event bus: each wall contact above a minimum impact threshold drains `wallNitroPenalty` (e.g. `35%`) of the offending car's nitro tank and emits a terse `cleanPenalty` HUD cue. Applies symmetrically to both player and Ace.
4. **Express Duel (`express`):** 1v1, 3 laps at Night. Boosts nitro refill gain (`nitroGainScale`) symmetrically for both cars so high-speed boost timing and split selection decide the race.

All state inside `aceDuel.ts` resets cleanly on `restart` and `Game.dispose()`.

---

## 5. Making Aces Genuinely Hard (Difficulty Scaling & Tune Parity)

Because the current game can feel too easy—especially once the player buys Bay 07 tune upgrades—Ace duels enforce two strict fairness-and-challenge rules:

1. **Class & Tune-Tier Parity:**
   - The Ace drives their authored car for the player's current class (`rival.cars[playerClass]`).
   - The Ace's hidden `CarMods` tune slots automatically **match or exceed** the player's current tune tier (e.g., if the player runs Stage 3 Engine/Nitro/Handling/Tires, the Ace runs Stage 3 too; minimum Stage 1 for Crew Aces, minimum Stage 2 for VEX, Stage 3 for KURO). You can't trivially out-upgrade an Ace—you have to out-drive them.
2. **Difficulty-Scaled Ace Pace Profile:**
   - Aces scale with the player's selected `difficulty` (`easy` / `normal` / `hard`), **shifted up one full notch** compared to standard grid rivals on that difficulty:
     - **Easy:** Competitive, beatable by a casual driver who uses nitro and avoids big crashes, ~0.4× normal mistake rate.
     - **Normal:** Genuinely tough—clean lines, smart split choice, near-zero unforced mistakes, strong corner exits.
     - **Hard:** Relentless—0 mistakes, peak braking/exit pace, aggressive tactical nitro, tight gap defense.
   - **KURO (`#00`):** Always disables catch-up (`disableCatchup: true`) and runs at the top of the Ace pace band for the chosen difficulty.
3. **Broader AI Difficulty Calibration (Follow-up Hook):**
   - Keep Ace pace multipliers in `src/ai/aiConfig.ts` (`AI.ace` block) so when we do a broader pass to raise overall Easy/Normal/Hard challenge across normal races, Aces automatically stay a distinct step above the pack.

---

## 6. Minimalist UI & Presentation

Every touchpoint uses existing *Ultra Radical Racing* visual language (circuit tickets, screen-printed posters, newspaper results, panel-less floating HUD, Bay 07):

- **Circuit Select (`src/ui/circuit.ts`):**
  - Each circuit ticket displays a compact turf strip:
    - `TURF: REN · REP ■■□` (building)
    - `CALLOUT ACTIVE · VS REN` (pulsing accent badge + direct **`VS ACE`** launch button)
    - `CROWN CLAIMED` (stamped badge + `REMATCH ACE` option)
    - `SIGNAL LOCKED · 3 CROWNS` / `7 CROWNS` for C7/C8 until unlocked
- **Pre-Race VS Card:**
  - When launching an Ace Duel, replace the 6-car grid list with a stark, minimalist **1v1 VS Card**: Ace callsign, `#number`, title, crew tag, driving style label, and 1-line Duel Rule (`GAP BATTLE · 75M` / `CLEAN LINE · WALLS DRAIN NITRO`).
- **In-Race HUD (`src/debug/` / HUD):**
  - Highlighted Ace chevron/blip on the minimap and timing tower.
  - **Gap Battle bar:** A sleek center-top tug-of-war meter (`-75M ◄── +24M ──► +75M`) only visible during `gap` duels.
  - Terse event-driven callouts (`GAP +50M`, `WALL PENALTY`, `ACE CLOSING`, `CROWN CLAIMED`).
- **Newspaper Results Print (`src/ui/racePrint.ts`):**
  - Dynamic front-page headlines for Ace outcomes:
    - Win: `"TAKUMI DETHRONED ON KUROGANE RIDGE"` / `"BAY 07 CLAIMS SHINKAI BAY"`
    - Loss: `"REN HOLDS SHINKAI BAY"` / `"KURO REMAINS UNTOUCHED"`
  - Action buttons right on Results:
    - If a regular race just triggered `3/3` Rep → **`[ ACCEPT CALLOUT: VS REN ]`**
    - If you lost an Ace Duel → **`[ REMATCH ]`** (instant reload, zero menus) + **`[ BAY 07 GARAGE ]`**
- **Rival Board / Dossier (New Screen):**
  - Accessible from Home / Solo menu: 6 crew rows (3 drivers each, Ace highlighted) + 2 Lone Wolf cards (`VEX`, `KURO`).
  - Unmet rivals appear silhouetted; racing them reveals their car, driving style, and W–L record. Claimed Aces show a stamped crown and unlocked spoil.

---

## 7. Buildable Milestone Plan

Each milestone ends with something playable, testable, and verifiable.

### Milestone 1 — Core Data, Turf Rep & Persistence (Node-Safe)
- **Lane:** 2 (Feature)
- **Files:** `src/game/turf.ts` (new: 8 circuit turf defs, Ace configs, benchmark lap times per class, spoil IDs), `src/meta/turf.ts` (new: rep math, crown gates, spoil unlocks), `src/meta/garage.ts` (v3 migration), `src/meta/access.ts` (`aceOnly` cosmetic gating), `src/game/rivals.ts` (`selectRivals` Home Crew bias).
- **Tests:** `test/turf.test.ts` (v2→v3 migration, rep awards, VEX 3-crown & KURO 7-crown gates, Home Crew deterministic selection, spoil unlocks).
- **Done when:** Finishing normal races awards Turf Rep, records rival W–L, and unlocks Callouts & Spoils cleanly in unit tests and `localStorage`.

### Milestone 2 — Ace Duel Simulation & Hard Ace AI
- **Lane:** 3 (Risky — touches fixed-step simulation & AI)
- **Files:** `src/game/raceSetup.ts` (`AceDuelConfig` + `buildAceDuelSetup()` with class & tune-tier parity), `src/game/systems/aceDuel.ts` (new: `gap`, `clean-line`, `express` fixed-step logic + reset), `src/ai/aiConfig.ts` & `src/ai/AIDriver.ts` (difficulty-scaled `AI.ace` pace profile, zero-mistake Hard tier, `disableCatchup`).
- **Tests:** `test/aceDuel.test.ts` (Gap Battle win/loss/tiebreaker/restart determinism, Clean Line wall penalty, Express nitro scaling, Ace tune parity, Ace lap-time competitiveness vs normal rivals) + `npm run test:full` + parity gate (`flatGolden.json` unchanged).
- **Done when:** You can launch any of the 8 Ace duels via URL dev flag (e.g., `?track=c2-kurogane-ridge&ace&mute`) and get a genuinely hard, deterministic 1v1 showdown.

### Milestone 3 — Circuit Select, Pre-Race VS Card, HUD & Results Loop
- **Lane:** 2 (Feature)
- **Files:** `src/ui/circuit.ts` (Turf Rep pips, `CALLOUT ACTIVE`, `CROWN CLAIMED`, `VS ACE` CTA), `src/ui/setup.ts` / `src/ui/app.ts` (1v1 VS Card + Ace duel routing + instant Rematch), `src/ui/racePrint.ts` (Ace headlines, Callout slip, Rematch button, spoil unlock callout), HUD (Gap Battle tug-of-war bar, Ace minimap/tower highlight, terse callouts).
- **Verification:** `npm test`, `npm run build`, and visual review (<= 3 screenshots: Circuit Select turf badges, Gap Battle HUD, Newspaper Ace victory print).
- **Done when:** Full playable loop works end-to-end without touching dev flags: race → earn Rep → accept Callout → lose & instant Rematch → win → Claim Turf & equip unlocked cosmetic in Bay 07.

### Milestone 4 — Rival Board / Dossier & Bay 07 Spoil Polish
- **Lane:** 2 (Feature)
- **Files:** `src/ui/screens/rivalsScreen.ts` (new: minimalist 6-crew + 2-lone-wolf dossier with silhouettes, W–L records, crown progress, quick jump to active Callouts), `src/ui/app.ts` (Home/Solo nav entry), Bay 07 Garage badges showing `"UNLOCKED BY DEFEATING REN"` on locked/claimed Ace spoils.
- **Verification:** `npm test`, `npm run build`, visual review of the Rival Board.

### Milestone 5 — Balance & Difficulty Tuning Pass
- **Lane:** 1–2 (Playtest & tuning)
- **Focus:** Human playtest across C1–C8 on Street/Tuner/Super and Easy/Normal/Hard; calibrate per-circuit Benchmark Lap Times, Gap Battle distances (`75 m` / `100 m`), and overall Easy/Normal/Hard AI pace so normal races aren't a walkover and Aces feel legitimately earned.
