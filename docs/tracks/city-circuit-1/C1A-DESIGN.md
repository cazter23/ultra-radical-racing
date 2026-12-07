# C1a Engine Design — Junctions, 3D City Look & Authoring Tools

> **Status:** Revised design proposal (no game code; incorporates owner review decisions). Implements the engine prerequisites for [Shinkai Bay Circuit](CONCEPT.md) ([plan.svg](plan.svg)) while fitting [decision 0010](../../decisions/0010-city-track-format.md), [decision 0011](../../decisions/0011-elevation-and-ground-contact.md), and [decision 0012](../../decisions/0012-traffic-and-crashes.md) without reopening any settled choice.

---

## 1. Junctions on `NetworkRoute`

### 1.1 Data Model (Fitting Decision 0010)

Decision 0010 establishes that a city is a **road graph** (`edges[]` + `junctions[]`) and a race route is one closed traversal list (`route[]`) through it. Today `NetworkRouteDefinition` (`src/track/route.ts`) has `profiles`, `edges`, and `route`, where every edge in `edges[]` is assumed to belong only to `route[]` and consecutive route traversals meet at simple two-edge seams.

C1a extends `NetworkRouteDefinition` with two optional fields so existing 3D fixtures (`elevationTrackDef.ts`) remain 100% valid with zero edits:

```ts
// src/track/route.ts (C1a additions, all optional on NetworkRouteDefinition)

/** Physical edge endpoint attached to a junction mouth. */
export interface JunctionApproach {
  edgeId: string;
  /** 'end' = edge terminates at the junction (u = length); 'start' = edge begins at the junction (u = 0). */
  attach: 'start' | 'end';
  /** Optional explicit mouth setback (m) along the edge if the paved patch trims back before the endpoint. Default 0. */
  setback?: number;
}

/** One legal lane-to-lane path through a junction (0010 §Authoring, 0012 §2/T6). */
export interface LaneConnector {
  id: string;
  fromEdgeId: string;
  fromLaneId: string;
  toEdgeId: string;
  toLaneId: string;
  /** Connecting curve edge id (compiled in edges[], may be traversed by route[] or off-route traffic). */
  viaEdgeId?: string;
  /** Optional explicit plan curve when the connector lives purely inside the junction patch (no separate ribbon edge). */
  plan?: readonly PlanSegment[];
  /** True if this connector is part of an active off-route branch (non-race) so overlay/T6 can distinguish it. */
  offRoute?: boolean;
}

/** Visual-only recessed stub of a blocked side street behind a static barricade collider. */
export interface BlockedSideStreet {
  id: string;
  /** Explicit world origin + outward unit XZ direction. */
  origin: XYZ;
  dirXZ: XZ;
  width: number;
  /** Visible asphalt stub depth past the mouth (e.g. 40–85 m) for clean sightlines. */
  visualLength: number;
  /** Distance from the junction mouth to the static barricade collider face (recommended: 2.5 m). */
  barricadeSetback: number;
  /** Styling tag consumed by the city pack / C1a prop placer. */
  blockerStyle: 'roadworks' | 'bollards' | 'truck' | 'portGate';
}

/** One authored intersection: shared ground patch, open mouths, lane links, and optional blocked arms. */
export interface JunctionDefinition {
  id: string;
  /** Elevation plane of the junction patch (m). All incident edge endpoints must match within MAX_SEAM_GAP. */
  y: number;
  /** Incident physical edges in counter-clockwise angular order around the junction centre. */
  approaches: readonly JunctionApproach[];
  /** Legal directed lane transitions (read by T6 traffic & debug overlay; validated by routeValidator). */
  connectors: readonly LaneConnector[];
  /** Optional blocked cross-street arms radiating from this junction. */
  blockedArms?: readonly BlockedSideStreet[];
  /** Optional kerb-return fillet radius (m) connecting adjacent approach outer corners (default 4 m). */
  cornerRadius?: number;
}
```

And on `NetworkEdgeDefinition`, add optional metadata (all backwards-compatible):

```ts
export interface BarrierGap {
  side: 1 | -1;
  startU: number;
  endU: number;
  /** Junction id owning this gap (checked by routeValidator so unintentional gaps fail). */
  junctionId: string;
}

/**
 * Optional tag marking an off-route branch as a candidate shortcut (adaptable policy).
 * Default race progress stays strict (0010: progress never passes the next unpassed checkpoint).
 * C1a only stores and validates this tag; G5 (modes) wires `RaceSetup.allowShortcuts` to honour it.
 */
export interface ShortcutTag {
  /** Downstream route edge id (or occurrence checkpoint) where this branch rejoins the circuit. */
  rejoinsAt: string;
}

// Optional additions to NetworkEdgeDefinition:
barrierGaps?: readonly BarrierGap[];
/** Optional visual barrier style override; physics collider always stays 4 m tall (0011 §2). */
visualBarrierStyle?: 'jersey' | 'parapet' | 'soundwall' | 'tunnel';
/** Optional explicit district override for the 3D city placer. */
district?: 'downtown' | 'commercial' | 'industrial' | 'waterfront';
/** Optional covered tunnel interval(s) along the edge (metres u). */
tunnels?: readonly { startU: number; endU: number }[];
/** Optional traffic spawn suppression ranges (e.g. jump crest/landing apron on harbourJump). */
noTrafficSpawn?: readonly { startU: number; endU: number }[];
/** Optional shortcut tag for an off-route branch (e.g. midtownBranch: { rejoinsAt: 'rampApproach' }). */
shortcut?: ShortcutTag;
```

**Adaptable shortcut policy (C1a vs G5 boundary):**
- **Default stays strict (`0010`):** Progress never moves past the next unpassed checkpoint, so taking a tagged branch (`midtownBranch`) earns zero lap progress unless explicitly enabled by the race mode.
- **What C1a does:** Stores `edge.shortcut` (`{ rejoinsAt }`) on compiled off-route edges and validates it in `routeValidator.ts` (Rule 9 below) — **no changes to `src/game/systems/race.ts` progress logic in C1a**.
- **What G5 (Modes, `docs/EXTENSIBILITY.md §2.4`) does later:** Adds an optional per-race flag (`RaceSetup.allowShortcuts?: boolean`, defaulting to `false`) that a shortcut-enabled mode can switch on. When `true`, `raceSystem` allows a car that entered a tagged `shortcut` branch and rejoined cleanly (grounded) onto `shortcut.rejoinsAt` to advance its `nextCheckpoint` past the skipped occurrences in between; when `false` (default), `shortcut` is ignored and strict 0010 checkpoint ordering runs unchanged.
- On Shinkai Bay, `midtownBranch` carries `shortcut: { rejoinsAt: 'rampApproach' }` (skipping `akibaNorth`, `metroNorth`, and `stationSouth` — `311.1 m` shorter than the main circuit).

**How off-route edges live in `NetworkRoute`:**
- `definition.edges` holds **every physical road edge** (both main-circuit edges and off-route branch edges like `midtownBranch`).
- `compileEdge()` compiles every edge in `definition.edges` into `this.edgeMap` — **not only edges referenced by `route[]`**.
- `this.occurrences`, `this.sampleS`, `sampleAt(s)`, `curvatureAt(s)`, and `project(x, y, z, hint)` continue to serve `RaceRoute` on the closed circuit `route[]` unchanged.
- A new `NetworkRoute` accessor exposes all physical edges (`compiledEdges: readonly CompiledEdge[]`), all compiled junctions (`junctions: readonly CompiledJunction[]`), and a **network-level projection helper** `projectNetwork(x, y, z, edgeHint?)` for off-route driving & T6 civilians:
  - When a racer drives straight through J2 onto `midtownBranch`, their car remains supported by `GroundIndex` (which includes `midtownBranch`'s ribbon triangles and J2/J4's junction patches) and bounded by `midtownBranch`'s wall colliders.
  - Meanwhile, `route.project(...)` on the race route sees the racer leave `akibaNorth` (`latExcess > maxSpan`), retains their last confirmed race `s` and `occurrence` (0010 §Projection), and `race.ts` freezes progress behind unpassed checkpoint `C3` until they rejoin behind `C3` or press `R`.

### 1.2 Opening Road Mesh, Street Style & Wall Colliders at a Junction Mouth

Today `SampledRoute` and `NetworkRoute` build `barriers` by walking sample `0..n-1` and checking `sec.leftBarrier / sec.rightBarrier`. `NetworkRoute.buildBarriers()` already splits into open `BarrierRun`s (`closed: false`) whenever a barrier is `null`, and `networkGeometry.ts`'s `loft(rows, false)` already emits closed end-caps on open runs.

What C1a generalizes so **both physics and visuals** open cleanly at every junction mouth:

1. **Exact boundary vertices (`compileEdge`):**
   - Insert exact `arcToPlan(gap.startU)` and `arcToPlan(gap.endU)` values into `dList` during `compileEdge()` (just like `profileKeys` and `jumps`).
   - Guarantees barrier run ends, kerb ends, edge-line breaks, and junction patch seams all share the **exact same sample metre** (decision 0010 §Cross-section).
2. **Barrier runs across ALL physical edges (not just `route[]`):**
   - Build `BarrierRun`s per physical edge (`edgeMap.values()`), honouring `barrierGaps` and joining continuous endpoints across simple non-junction seams so Rapier's `TriMeshFlags.FIX_INTERNAL_EDGES` remains seamless on continuous walls while breaking cleanly at junction mouths.
   - At a junction mouth, each barrier run terminates cleanly at the mouth corner and receives a flat closed end-cap (`loft(..., false)`), preventing any capsule from snagging an unclosed trimesh edge.
   - **Wall near-miss sensing (`proximity.ts` / `trackWalls.ts`):** `wallLine(track, s, side)` already returns `Infinity` when `p.leftBarrier / p.rightBarrier` is `null`. C1a ensures `writeEdgeProfile()` writes `null` to `out.leftBarrier` / `out.rightBarrier` inside any authored `barrierGap`, so driving past an open junction mouth never awards phantom wall near-miss nitro.
3. **Street-style visuals opening at mouths (`buildNetworkCityMesh`):**
   - **Precast concrete Jersey barriers** (inner face, top coping, sloped outer shell, thin cyan/magenta accent line) iterate over **`route.barriers`** (each `BarrierRun`), NOT `0..track.n`, and close the loop only when `run.closed === true`.
   - **10 m barrier reflector delineators** walk arc length along each `BarrierRun` independently (stopping `>= 2 m` before open run ends so no reflector floats in a junction mouth).
   - **Light-concrete kerb aprons** follow each `BarrierRun` (plus curved kerb-return fillets along junction corners where two approaches meet).
   - **Road markings:**
     - Amber-yellow left edge & white right edge lines break cleanly inside `[gap.startU, gap.endU]` and inside junction mouth polygons.
     - Dashed lane separators stop `4 m` before each junction mouth (leaving clean room for the stop bar and crosswalk).
     - Two-way divider lines: when adjacent lanes have opposite directions (`lanes[k-1].direction !== lanes[k].direction`), render a **double solid amber-yellow centreline** instead of white dashes so oncoming lanes read instantaneously in daylight.

### 1.3 What Happens at a Blocked Side Street

A blocked side street (`J1-N`, `J1-W`, `J3-N`, `J3-W`, `J4-S`, `J5-N`, `J6-E`) must read as a **real city street closed off for the race**, not a blank wall glued flush across the road edge.

**Recommended design — Recessed Barricade Collider (`barricadeSetback = 2.5 m`):**
- **Visual asphalt & sidewalk apron:** The blocked stub's road surface extends `40–85 m` past the junction mouth (`visualLength`), complete with faded lane dashes, street lamps, and flanking buildings (`city.ts` marks the stub footprint as `ROAD | CLEAR` so buildings frame the side street naturally).
- **Ground triangles (`GroundIndex`):** Ground support triangles extend only `barricadeSetback + 2.0 m` (`4.5 m`) into the stub (sharing exact seam vertices with the junction patch), so a car nudging up to the barricade stays firmly grounded.
- **Static barricade collider (`WALL_GROUPS`):** One `3 m` thick, `4 m` tall static trimesh wall box sits across the stub width at **`barricadeSetback = 2.5 m`** behind the junction kerb line, overlapping the flanking corner barrier end-caps by `0.5 m` on each side (zero diagonal leak gaps).
- **Why recessed `2.5 m` instead of flush with the kerb?**
  - Flush with the kerb creates an invisible "glass wall" right on the painted crosswalk/corner line that feels artificial when a player drifts wide into an intersection.
  - Recessed `2.5 m` places the physical wall right on the front face of the visible roadworks gantry, water-filled Jersey blocks, bollards, or parked box truck — so hitting the barricade matches what the player sees, and a wide drift around the 90° turn uses the natural intersection apron.
  - Because `barricadeSetback` is a `WALL_GROUPS` collider, hitting it emits a real `wallHit` with normal scrape/glance-off response (`car/collision.ts`), and `city.ts` never puts buildings inside the stub.

### 1.4 Shared Seam Vertices for Junction Patches (Decision 0011 No-Steps Rule)

Decision 0011 §3 & risk 12 forbid any vertical step `> 1 mm` or gap between ground triangles so the f64 `GroundIndex` ray probe never drops a car through a seam.

**Exact shared-vertex triangulation algorithm for `CompiledJunction`:**
1. Every junction `J` sits on a single elevation plane `y = J.y` (flat intersections only in C1a; sloped intersections are out of scope and rejected by the validator).
2. Collect the exact **mouth boundary vertices** from every incident compiled edge (`approaches[]` + any `blockedArms[]`):
   - At an approach's endpoint sample (`i = 0` for `'start'`, `i = sampleCount - 1` for `'end'`), take the exact edge ribbon seam points `P_left` and `P_right` (already computed in f64 from `px, py, pz, planTx, planTz, leftBarrierOffset, rightBarrierOffset` — the exact same coordinates used by `buildRouteGroundMesh`).
   - **Rule:** Do NOT recompute mouth points from angles or rounded offsets; reference the compiled edge's exact f64 endpoint coordinates.
3. Order all incident mouths counter-clockwise around the junction centroid `(cx, cz)`.
4. Between consecutive mouths `M_a` and `M_b`, connect `M_a.right` to `M_b.left` along a small kerb-return fillet arc (`4–6` vertices at `y = J.y`, radius `cornerRadius`, or a straight chord if mouths already touch).
5. Form the simple closed 2D polygon `V = [M_0.left, M_0.right, fillet_0..., M_1.left, M_1.right, ...]`.
   - Because `buildRouteGroundMesh` emits each ribbon segment as two triangles across `(L0, R0, L1, R1)` where the mouth edge is the single segment `(L, R)`, omitting `M_k.centre` on the boundary ensures each junction triangle shares the **exact two seam vertex indices** with the adjacent road ribbon quad — **zero T-junctions**!
6. Triangulate once (star-fan from centroid `(cx, J.y, cz)` or ear-clipping; every 3-way/4-way urban intersection is star-shaped, verified by the validator).
7. Feed the exact same `{ vertices, indices }` to:
   - `PhysicsWorld` → `GroundIndex.addGround()` (zero probe gaps, `0.000 mm` vertical step, exact `(0, 1, 0)` normal).
   - `buildNetworkCityMesh()` → visible junction asphalt mesh (world-space XZ UVs tiled at `12 m` matching `roadTexture()` so asphalt grain flows seamlessly across the seam with zero UV jump).

---

## 2. City Look on Any Route (`Track` or `NetworkRoute`)

### 2.1 Moving the U2 Street Road Style to `NetworkRoute`

Currently, `Game.ts` line 147 branches:
```ts
scene.add(track instanceof NetworkRoute ? buildNetworkMesh(track) : buildTrackMesh(track));
```
where `buildTrackMesh` renders the full U2 daytime street-road look (`trackMesh.ts`), while `buildNetworkMesh` (`networkMesh.ts`) renders the bare untextured grey-box elevation fixture with `4 m` tall visible walls.

**C1a refactoring plan (preserving 100% flat parity & `testTrack.test.ts`):**
1. **Extract shared U2 street-road materials & helpers** into a small browser-only module `src/track/streetStyle.ts` (called by `trackMesh.ts` without changing a single vertex, material property, or child index on flat routes):
   - `createRoadTexture()`, `createBarrierTexture()`, `createKerbTexture()`, `createCheckerTexture()`, `createStartSignTexture()`
   - `buildStartGantry(section)` (takes a sampled `Section` at `track.startS`, works identically on flat and 3D routes)
   - `StreetStyleMaterials` + `refreshTrackMaterials()` updated to hold the active route's material refs (flat OR network).
2. **Add `buildNetworkCityMesh(route: NetworkRoute)`** (used for `NetworkRoute` tracks whose `TrackDef` selects `'city'` presentation; `elevation` keeps `'fixture'` by default so E4b/E5/E6 fixture tests/screenshots remain untouched):
   - **Asphalt surface:** World-space UV road ribbons for **every physical edge** in `route.compiledEdges` (including `midtownBranch` and `blockedArms` visual stubs) + all **junction patches** from §1.4, merged into **1 draw call** (`roadMat`).
   - **Visual barriers decoupled from physics colliders:**
     - Physics (`buildNetworkWalls`) keeps `p.height` (`4.0 m` on city/elevation routes so jumping cars can't hop walls).
     - Visuals render concrete Jersey barriers at **`TRACK.wallHeight` (`1.2 m`)** along every `BarrierRun` (inner face + top coping + sloped outer shell + thin cyan/magenta accent line + 10 m instanced amber/white reflector delineators) — eliminating the 4 m canyon trench seen in [ref-elevation-bridge.png](refs/ref-elevation-bridge.png).
     - **Highway sound walls (`visualBarrierStyle === 'soundwall'` on `shinkaiOverpass` & `skywaySweeper` — decided):** add brushed-steel H-posts + translucent tinted glass panels (`y = 1.2..2.5 m`) atop the 1.2 m concrete parapet, keeping downtown & bay vistas open while staying purely visual (covered by the invisible 4 m wall collider).
   - **Kerbs & markings:**
     - Kerb aprons follow every `BarrierRun` + junction corner fillets (**1 merged draw call**).
     - Markings: yellow left edge, white right edge, white dashed same-direction lane dividers, **double solid yellow centreline** wherever `lanes[k-1].direction !== lanes[k].direction`, broken cleanly at junction mouths (**2 merged draw calls**: yellow + white).
   - **Elevated structures (piers, deck undersides, retaining walls — visual only, decided):**
     - On city circuits like Shinkai Bay, **bridge piers and deck undersides are visual only** (no Rapier colliders): piers sit `3.84 m` behind the barriers and `4 m` wall colliders so no car can reach them, and deck undersides sit at `y = 7.8 m` (unreachable from `y = 0`).
     - `PhysicsWorld` skips `buildNetworkStructureColliders(route)` when a city route marks structures visual-only (or retains `buildNetworkStructureColliders` solely for open-ground / elevation fixture tests where `elevationTrackDef.ts` expects them), removing the per-step `undersideHooks` JS callback overhead on city circuits!
     - Visual slabs, coffered undersides, fluted hammerhead T-piers, and sloped retaining walls render through the city pack's viaduct kit ([ASSET-REQUESTS.md M3](ASSET-REQUESTS.md#m3-elevated-viaduct--on-ramp-architectural-kit-piers-undersides-retaining-walls--sound-walls)).
   - **Start/Finish gantry & checker strip:** Reuses `buildStartGantry` + checker strip at `route.startS` (placed at `sp.position.y`).

### 2.2 Moving the City Placer (`city.ts`) from Flat-Only to Any Route

Today `environment.ts` line 262 skips the entire city on `NetworkRoute`:
```ts
if (!(track instanceof NetworkRoute)) buildCity(scene, track);
```
Because `city.ts` assumes: (a) `track` has `px/pz/tx/tz` of length `n` on `y = 0`, (b) `track.barriers` has exactly 2 closed runs matching `0..n-1`, (c) `roadClearance` scans only `track.n` route samples in 2D, and (d) `pavement` builds two flat closed strips at `y = -0.04`.

**C1a generalization — `buildCity(scene, route: DrivingRoute)`:**
Keep the existing flat-route code path intact (preserving the exact PRNG call sequence on `Track`/`FlatRoute` so `legacy` and `test` stay visually identical), and add full `NetworkRoute` support:

1. **Occupancy grid over ALL physical road geometry:**
   - Compute XZ bounding box over all `compiledEdges` (main + off-route branches) + `blockedArms` + `junctions`.
   - **Rasterize `ROAD` and `CLEAR` into the 1.5 m `Occupancy` grid from:**
     - Every physical edge ribbon (`leftOuter` to `rightOuter`, including elevated viaducts at `y = 9 m`).
     - Every junction polygon (`junction.polygon`, dilated by `1.2 m` clear margin).
     - Every blocked side-street visual stub (`origin` to `visualLength`, width + sidewalk margin) so buildings line the blocked side street cleanly and never block the mouth sightline.
     - Every visual bridge pier footprint (`TAKEN`, dilated) so no street lamp or building intersects a viaduct column.
     - Bay water footprint (`z > +458` south of Pier 7 Hairpin) marked `TAKEN` so no skyline towers spawn in the water!
   - Replace the O(N) `roadClearance` linear loop with an O(1) mask/spatial query against the pre-rasterized occupancy grid.

2. **Open `BarrierRun` walking (`streetRow`, `pavement`, `lamps`, `placeStreetscape`):**
   - Walk each `BarrierRun` over `0 .. pts.length - 1` (wrapping `pts.length - 1 → 0` **only** when `run.closed === true`).
   - Stop placement `>= 2 m` before open run endpoints so no building, tree, lamp, or shelter clips into a junction mouth.
   - `pavement()` emits raised concrete sidewalk strips **only on ground-level edges (`y <= 0.3 m`)** and skips elevated viaducts (`y > 0.3 m`) where the bridge deck slab replaces sidewalks.

3. **Ground height (`y0`) under buildings near ramps and elevated decks:**
   - **All buildings sit on true ground (`y0 = 0`)** in C1a (Shinkai Bay sits on level coastal reclaimed land at `y = 0`, with only the highway viaduct and ramps elevated above it).
   - **Beside climbing ramps (`0 < y < 4.5 m`, e.g., `shutoRamp` and `harbourJump` landing):**
     - Buildings sit at `y0 = 0`, set back outside the ramp retaining wall (`outerEdge + 3.0 m`). Never set a building's `y0` to the ramp's road `y` — that would leave floating foundations.
     - Any future hillside/terraced track can supply an optional `terrainHeightAt(x, z): number` callback on `NetworkRouteDefinition` (defaulting to `0`), passing `y0 = terrainHeightAt(cx, cz)` to `emitNeoTokyoBuilding` and extending building foundation plinths `2 m` below `y0`.
   - **Beside elevated viaducts (`y >= 4.5 m`, `slabThickness > 0`):**
     - Street-row buildings sit at `y0 = 0`, outside the viaduct's rasterized `ROAD | CLEAR` drip-line (`outerEdge + 3.5 m`).
     - Because the elevated viaduct is rasterized into the 2D `Occupancy` grid as `ROAD | CLEAR`, **no building can ever be placed underneath a viaduct or poke up through a bridge deck**.

4. **Clearance under overpasses (overhead deck collision check):**
   - Build a tiny spatial lookup `overheadDeckAt(x, z, baseY): number` (returns the lowest `deckSurfaceY - slabThickness` strictly above `baseY + 1.0 m` at `(x, z)`, or `Infinity` if open sky).
   - Every vertical roadside or overhead prop placed on a lower street checks `overheadDeckAt(x, z, y0)`:
     - **Street lamps (`H = 8.5 m`), palms (`H = 7.4–9.5 m`), traffic signals (`H = 6.2 m`), sign gantries (`H = 9.0 m`), monorail (`12.2 m`), skybridges (`9.8 m`), skytubes (`15.6 m`):** skipped whenever `overheadY - y0 < propHeight + 1.0 m`.
     - On Shinkai Bay under **Shinkai Overpass** (`underside = 7.8 m`), 8.5 m street lamps and tall palms are suppressed across `z ∈ [-50, -30]` on `shinkaiBlvd`, while low sidewalk guardrails (`0.96 m`) and low planters stay.

5. **Keeping buildings out of junction mouths, off-route streets & bay water:**
   - Guaranteed by step 1 above: every off-route edge (`midtownBranch`), every junction polygon (`J1–J6`), every blocked side-street stub (`J1-N`..`J6-E`), and the south bay water zone is rasterized before any building, landmark, or prop is placed.
   - `placeLandmarks()` reads authored `landmarks[]` first (placing L1–L5 on their intended sightlines), falling back to fractional heuristic placement only when none are authored.
   - `infrastructure()` reads explicit `edge.tunnels` (calling `emitNeonTunnel` with true 3D `RouteFrame`s including `fr.y = py[i]`) and authored `overheads[]` (D1–D3).
   - District zoning reads `edge.district` directly when authored (falling back to `districtAtS` on flat routes).

---

## 3. Authoring Tools (Decision 0010 Migration Step 4)

### 3.1 Debug Overlay (`src/debug/routeOverlay.ts`)

- **Toggle:** Keyboard **`O`** (registered via `Keyboard.onPress('KeyO', ...)`) and a checkbox `Debug → Route Overlay` in `devTools.ts` (lil-gui). **Default: OFF.**
- **Zero cost when off:** Geometry built lazily on first enable; zero per-frame work when disabled; disposed cleanly in `Game.dispose()` (EXTENSIBILITY Rule #6).
- **Layers drawn (each a single merged `THREE.LineSegments` / `THREE.Mesh`, `+0.15 m` vertical lift above surface):**
  1. **Lanes & directions (1 `LineSegments` draw call):** Forward lanes (`+1`) in cyan `#00e8ff`, oncoming lanes (`-1`) in amber `#ff9a28`, with V-chevron direction ticks every `20 m` across all physical edges.
  2. **Barrier runs & gaps (1 `LineSegments` draw call):** Active barrier inner faces in green `#22c55e`; open junction mouths in dashed magenta-red `#f43f5e` + end-cap posts; recessed blocked-street barricade colliders in red `#ef4444`.
  3. **Junction patches, connectors & shortcut tags (1 `LineSegments` + 1 translucent `Mesh`):** Junction ground patch wireframe in yellow `#fde047`; race-route `LaneConnector`s in emerald `#10b981`; off-route / `shortcut`-tagged connectors in violet `#a855f7` with arrows.
  4. **Checkpoints, jump ranges & `noTrafficSpawn` (1 `LineSegments`):** Gold checkpoint bars (`C0..Ck`), bright pink jump-range rails, muted orange `noTrafficSpawn` ticks.
  5. **Live car hints & projections (1 dynamic `LineSegments` updated only while overlay is on):** Vertical pin from each car `(x, y, z)` to `(proj.x, proj.surfaceY, proj.z)`, active segment highlight, and player HUD readout `{ occurrence, edgeId, segment, u, lateral, surfaceY }`.

### 3.2 Extended Validator Rules (`src/track/routeValidator.ts`)

Once junctions and off-route edges exist, C1a adds **9 new validator checks** (run automatically by `new NetworkRoute(def)` and covered by `npm test`):

| # | New Validator Check | Failure / Warning Condition | Why It Matters |
|---|---|---|---|
| 1 | **Junction approach attachment** | Every `JunctionApproach` must reference an existing `edgeId`, match the junction plane `|edgeEndY - junction.y| <= 1 mm`, and have zero vertical grade (`|grade| <= 1e-4`) at the mouth | Enforces decision 0011's no-steps rule at intersections |
| 2 | **Junction patch seam sharing & geometry** | Every incident mouth's `(L, R)` vertices must match the compiled edge's exact f64 barrier/road seam within `1 mm`; polygon must be simple and star-shaped from centroid | Prevents probe misses and ground holes in `GroundIndex` |
| 3 | **Lane connector validity** | Every `LaneConnector` must reference existing `fromEdgeId`/`toEdgeId` attached to that junction, valid `fromLaneId`/`toLaneId`, consistent travel directions, endpoint gap `<= 1 mm`, tangent dot `>= 0.999`, and non-folding inner radius (`R_min > maxHalfWidth`) | Guarantees T6 civilians never teleport, flip heading, or turn illegally |
| 4 | **Barrier gap ownership & continuity** | Every `BarrierGap` must reference a valid `junctionId` and lie within `[0, edge.length]`; no barrier run `< 2` points; every `BlockedSideStreet` collider overlaps flanking corner barriers by `>= 0.25 m` | Prevents accidental holes where cars can escape into the void |
| 5 | **All-network deck clearance** | Extend `validateDeckClearances()` to include **off-route edges**, **junction patches**, and **blocked-street ground aprons** against all elevated ribbons (`>= 5.0 m` surface, `>= 3.0 m` headroom) | Ensures an off-route branch or junction never secretly clips an overpass |
| 6 | **Off-route branch reachability (no T6 dead-ends)** | Every off-route edge reachable via a legal `LaneConnector` must have at least one legal outgoing `LaneConnector` back toward the network (unless explicitly flagged `deadEnd: true`) | Prevents T6 traffic from getting trapped on an open branch |
| 7 | **Jump-vs-checkpoint overshoot check** | For every flagged `jump` crest, compute ballistic landing distance at default nitro (`94.5 m/s`, `g = 16`); **error** if landing distance overshoots the end of the current edge occurrence (the next checkpoint in `race.ts`) | Catches E5's airborne-checkpoint rule automatically during authoring |
| 8 | **Blind-crest braking warning (0011 §7)** | For any crest with `launchSpeed < 94.5 m/s`, **warn** in `ValidationReport.warnings[]` if a horizontal bend requiring braking (`v_corner < launchSpeed`) starts within `landingDist + brakingDist` after the crest | Prevents unfair blind-crest crashes into tight turns |
| 9 | **Shortcut tag validity** | For every edge carrying `shortcut: { rejoinsAt }`, verify: (a) the edge is off-route (not in `route[]`), (b) `rejoinsAt` matches an edge in `route[]`, and (c) the branch terminates at a junction with a legal `LaneConnector` entering `rejoinsAt` | Ensures tagged shortcuts (`midtownBranch`) are structurally sound ahead of G5 modes without touching race logic in C1a |

---

## 4. Constraints, Rendering Budget & Implementation Plan

### 4.1 Bit-Exact Parity Guarantee

- **Flat routes (`legacy`, `test`):** `buildTrackMesh()` keeps its exact geometry/child order, flat `city.ts` keeps its exact seeded PRNG sequence, and `PhysicsWorld` keeps the exact flat `wallMesh`/`groundMesh` insertion order. All 24 parity scenarios (`node scripts/parity.mjs`) and `test/flatGolden.json` remain **bit-identical and untouched**.
- **Elevation fixture (`elevation`):** Keeps `junctions: undefined`, `visualStyle: 'fixture'`, and its existing `buildNetworkStructureColliders` behaviour so E4a/E4b/E5/E6 headless tests and fixture visuals remain **100% unchanged**.

### 4.2 Rendering & CPU Budget (Integrated-GPU First)

Per decision 0012 §Q, the rendering gate targets the **integrated GPU** of the owner's desktop at **1080p** (verified via `WEBGL_debug_renderer_info`), with the discrete RTX 3060 as secondary check.

- **Current baseline (from ROADMAP T1/T2 & `cityKit.ts`):** `legacy` + full city pack + 20 active civilians = **`175` draw calls**.
- **C1a + C1b Budgets (Shinkai Bay `2.650 km`, 1080p, `buildingDetail = 1`, traffic on):**
  - **Total draw calls:** **≤ 195 draw calls** (allowing at most **+12 net new draw calls** for junctions, viaduct structures, bay water/seawall, and friction props; road + junctions + markings + kerbs stay ≤ 10 draw calls total).
  - **Total scene triangles:** **≤ 420,000 triangles** at `buildingDetail = 1`, dropping to **≤ 180,000 triangles** under `buildingDetail = 0` + `cityLayers = 2` (G7 "Low" graphics preset path).
  - **Physics fixed-step cost (6 entrants, 120 Hz):** Skipping unnecessary pier/underside Rapier colliders on city circuits (visual-only per owner decision) eliminates the per-step `undersideHooks` JS callback overhead; adding 6 junction ground patches (~60 tris) and 7 recessed barricade colliders adds **< 4 µs**, keeping 6-car physics well below `90 µs` p95 with wide headroom for T5/T6's `<= 1.0 ms` total gate.
  - **Zero GPU leaks:** Every per-race mesh, texture, and overlay resource disposed in `Game.dispose()` / `disposeCityBuild()`, passing the G3 20-race leak check (`0` net geometries, textures, programs, or window listeners).

### 4.3 Implementation Step Split (E-Step / T-Step Style)

| Step | Scope | Depends On | Acceptance Criteria |
|---|---|---|---|
| **C1a-1 · Network junctions, off-route edges & extended validator** | Extend `route.ts` with `JunctionDefinition`, `LaneConnector`, `BarrierGap`, `BlockedSideStreet`, `ShortcutTag`, edge metadata (`noTrafficSpawn`, `tunnels`, `district`, `visualBarrierStyle`). Compile all physical edges in `NetworkRoute`, emit exact gap boundary vertices, build shared-vertex junction ground patches in `routeGround.ts`, build open-run capped wall colliders + recessed blocked-street barricade colliders in `networkGeometry.ts` (keeping city piers/undersides visual-only), and add the 9 new checks to `routeValidator.ts`. | None (Node-safe) | Headless tests on a minimal 3-way fork + blocked-arm fixture verify: `0.000 mm` seam gap across junction patch, zero `GroundIndex` probe misses across mouth seams, `wallLine === Infinity` inside gaps, recessed barricade `wallHit`, off-route driving freezes race progress behind checkpoint (strict default unchanged), and all 9 validator failure cases throw clearly. `npm run build`, `npm test`, and 24/24 flat parity pass with unchanged `test/flatGolden.json`. |
| **C1a-2 · Authoring debug overlay** | Implement `src/debug/routeOverlay.ts` behind `KeyO` + lil-gui toggle (`Debug → Route Overlay`), drawing directed lanes, barrier runs/gaps, junction patches/connectors/shortcut tags, checkpoints/jumps/`noTrafficSpawn`, and live car hints/projections. Wire into `Game.ts` + `Game.dispose()`. | C1a-1 | Toggling `O` renders all 5 layers on `elevation` and the fork fixture with no console errors; off by default with zero per-frame allocations; 20-race `Game.dispose()` leak check shows `0` leaked geometries/materials/listeners; 24/24 parity unchanged. |
| **C1a-3 · Street road style on `NetworkRoute`** | Extract shared U2 textures & `buildStartGantry` into `src/track/streetStyle.ts`. Add `buildNetworkCityMesh(route)` supporting open `BarrierRun`s, decoupled `1.2 m` visual barriers (vs `4 m` colliders), translucent highway sound walls, junction asphalt patches, double-yellow two-way dividers, and visual-only viaduct slabs/piers/retaining walls. Keep `elevation` on `'fixture'`. | C1a-1 | Muted browser check on the fork fixture shows crisp daylight asphalt, 1.2 m precast concrete barriers opening cleanly at the fork mouth, zero z-fighting at junction seams, and `refreshTrackMaterials()` live sliders working. `testTrack.test.ts`, `npm test`, and 24/24 parity pass untouched. |
| **C1a-4 · Generalized 3D city placer (`city.ts`)** | Generalize `city.ts` to accept `DrivingRoute` (`Track \| NetworkRoute`): rasterize all physical edges, junction patches, off-route branches, blocked stubs, and bay water zone into `Occupancy`; walk open `BarrierRun`s; keep buildings at `y0 = 0` outside ramp retaining walls and viaduct drip-lines; add `overheadDeckAt()` clearance checks under overpasses; support authored `edge.district`, `edge.tunnels` (true 3D `y`), `overheads`, and `landmarks`. | C1a-3 | Muted browser check on an elevated overpass + fork fixture proves: zero buildings in junction mouths/off-route streets/blocked stubs/water, zero buildings piercing elevated decks, zero lamps/trees clipping deck undersides, 3D tunnel renders cleanly at `y = 9 m`, and `legacy`/`test` city screenshots remain visually unchanged (exact flat PRNG preserved). 20-race `Game.dispose()` leak check passes. |
| **C1a-5 · New city-pack art integration & iGPU budget check** | Wire the city pack agent's Must-Have assets ([ASSET-REQUESTS.md M1–M8](ASSET-REQUESTS.md)): junction markings, barricade props on `BlockedSideStreet`, visual viaduct piers/soffits/retaining walls/sound walls, upgraded tunnel portals, jump-kicker boards, directional junction signage, friction props, and bay water/seawall. Profile 1080p draw calls, triangles, and iGPU frame time. | C1a-4 + City Pack Must-Haves | Total draw calls ≤ 195, triangles ≤ 420k (`buildingDetail = 1`), zero leaks across 20 races, `WEBGL_debug_renderer_info` iGPU frame timings recorded in `ARCHITECTURE.md`. |
| **C1b · Author Shinkai Bay Circuit (`c1-shinkai-bay`)** | Port the validated `2.650 km` `SHINKAI_BAY_TRACK` from `scripts/plan-city-circuit.mjs` into `src/track/shinkaiBayDef.ts` and register `'c1-shinkai-bay'` in `src/tracks/registry.ts` (`tags: ['city']`, `traffic: { allowed: false }` until T5/T6). Add headless 6-AI 2-lap race test (`seeds 1234, 42, 991122`) and muted browser playthrough check. | C1a-5 | Validator passes with `0.000 mm` seams and `7.8 m` headroom; 6 seeded AI cars complete 2 laps (~50–54 s/lap) across all 3 seeds with 0 stuck resets, 0 unflagged launches, clean Harbour Jump landings, and ≤ 2 wall-touch steps; muted browser screenshots saved under `docs/screens/city-circuit-1/`. |

### 4.4 Decision Note Recommendation: Amend 0010 (Do Not Create a New Note)

**Recommendation:** **Amend [decision 0010](../../decisions/0010-city-track-format.md)** rather than opening a brand-new decision record.

**Reasons:**
1. Decision 0010 already settled the core architecture C1a implements: multi-edge road graph, junction curves with `LaneConnector` links, shared paved junction patches with matched endpoints, open barrier runs, checkpoint anti-shortcut rules, and migration step 4 (debug overlay + validator).
2. C1a introduces no new third-party dependencies, no new physics model (Rapier wall trimeshes + f64 `GroundIndex` from 0011 stay completely intact), and no reversal of any settled decision.
3. Recording the concrete C1a additions (shared `(L, R)` mouth vertices without T-junctions, `2.5 m` recessed barricade colliders, decoupled `1.2 m` visual vs `4.0 m` collider barrier height, visual-only city piers/undersides, `shortcut` tag schema, and the 9 new validator rules) as **`Amended (C1a)`** sections in 0010 keeps the track format specification in one canonical place — matching how E2–E5 amended 0011 and T1–T3 amended 0012.
4. *Exception:* If a later step introduces **banked elevated roads** or **destructible/collidable street furniture**, that would merit a new decision note.

---

## 5. Remaining Open Questions

1. **Blocked-street barricade recess (`2.5 m` vs flush):** Assumed `2.5 m` recess past the kerb line so the static barricade collider aligns with the visible barricade props rather than creating a flush invisible wall at the crosswalk. Confirm `2.5 m` recess feels right, or prefer flush barricades at the kerb?
2. **`elevation` fixture visual style:** Assumed `'elevation'` stays on the bare `'fixture'` mesh by default (`TrackDef.visualStyle = 'fixture'`) so E4b–E6 test baselines remain unchanged. Keep it bare, or add a `?style=city` toggle / switch `'elevation'` to city style later?
3. **Debug overlay hotkey:** Assumed `KeyO` (unused today). Any preference on another key?
