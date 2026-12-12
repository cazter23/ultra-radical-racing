# Shinkai Bay — District Plan (Shinkai Summer)

The plan for making Shinkai look deliberately built rather than procedurally filled. It replaces the
neon "Neo-Tokyo" wording of the district chapters in [CONCEPT.md §1](CONCEPT.md#1-identity); the
layout, junctions and pacing in CONCEPT.md stay as they are. Edge names and checkpoints (C0–C20)
follow the CONCEPT walkthrough table.

## Why it looks copy-pasted today

- Almost every building comes from one recipe (`emitNeoTokyoBuilding`): 8 styles over one shared
  facade atlas, scattered by a seeded planner along every street.
- Each edge has a `district` tag, but the tag barely changes what gets built, so the shopping
  streets, the downtown core and the harbour get the same tower mix.
- Hand-placed content (`LANDMARKS`, `OVERHEADS`) is limited to 5 sci-fi landmarks and 3 overheads.

## Principles

1. **Hero spots plus district fill.** Hand-place the handful of places players remember (corners,
   gateways, vistas, the jump, the hairpin). Everything else is procedural, but each district has its
   own rules: building types, heights, setbacks, colours and street furniture.
2. **Street level first.** At 200 km/h you mostly see the bottom two storeys and the skyline.
   Ground floors, signs, poles and pavement life matter more than the tops of towers.
3. **Modular buildings.** Build facades from base, middle and top sections (shopfront or lobby, a
   repeating storey, a roof or crown), so a few parts combine into many buildings.
4. **The promo-shot test.** Pause anywhere on the lap: the frame should look like a sunny promo
   shot of a real coastal Japanese city.
5. **Rules carried over from S1:** painted colour, not neon. No Japanese text, only fictional
   brands as pictograms or English wordmarks. Visual only: no track, collider or physics changes, and
   parity is unaffected.
6. **Budget.** Measure fps once on High before each district pass and once after. Everything is
   instanced or merged per material. No district pass may drop High by more than about 2 fps.

## Skyline composition

- **One hero cluster downtown**, north-west of the start (around the Broadcast Spire, L1): the
  tallest towers, visible from most of the lap, so you always know where "home" is.
- **A secondary mark** at the Helix Tower (L3) in the north-east, at the end of Metro North Ave.
- **Heights fall away toward the water.** The docks and waterfront stay low (2–6 storeys), so the
  bay, the bridge and the downtown cluster read clearly across the water.
- Shopping streets: a consistent 4–8 storeys tight to the pavement. Height comes from signs, not
  towers.

## Districts in driving order

### 1. Shinkai Boulevard and Civic Plaza — C0–C1, end of C20 (`downtown`)

*The grand start: wide, clean, important.*

- **Buildings:** stone-and-glass office towers on 2–4 storey podiums, set back behind wide
  pavements; hotel and bank frontages with canopies. Light stone, white and pale glass.
- **Street level:** wide paved plazas, rows of trees, bollards, bus stops, race banners on the
  lamp posts.
- **Set pieces:**
  - **Start/finish plaza** (ASSET-REQUESTS N1): a grandstand along the grid side, the start gantry,
    flags, and a sponsor arch made of fictional brands.
  - **The overpass crossing** (z = −40): treat it as a frame, with piers clad in tile and a painted
    soffit, so driving under it is a moment.
  - **Skytube at z = +18:** restyle as a glazed pedestrian bridge with people silhouettes.
  - **C20 Bayview Return:** the skyline cluster dead ahead as you come home.

### 2. Akiba shopping streets — C2–C6 (`commercial`)

*The busy, colourful character street. The district that changes the most.*

- **Buildings:** narrow 4–8 storey shop buildings with no gaps between them. Mixed facades in tile,
  painted render and small balconies, plus rooftop water tanks and AC units. The most colourful
  district, in pastels with a strong accent per building.
- **Street level:** continuous shopfronts with awnings, projecting vertical signs, vending machines,
  bicycles, low planters, narrow cross-street openings, and utility poles with sagging overhead wires
  along the pavement edge.
- **Set pieces:**
  - **Monorail crossing at x = 112 (C2):** the gateway into the district. Restyle as a commuter
    rail viaduct with a train.
  - **J2 corner (C3):** a curved corner building with a big wraparound billboard, facing the
    approach.
  - **Skybridge at z = −232 (C4):** a shopping-arcade bridge with signs, framing the straight.
  - **J3 corner (C5):** a corner building plus a small plaza with a covered arcade entrance.
  - **Metro North vista (C6):** the Helix Tower framed at the end of the street.

### 3. Station quarter — C7–C9 (`commercial` → `downtown`)

*Transport hub: rail, buses, taxis.*

- **Buildings:** mid-rise offices and a department store. The Transit Hub (L2) becomes a real
  station building with elevated platforms and a train.
- **Street level:** a bus terminal and taxi rank around J4, pedestrian crossings, station signs
  (pictograms only), covered walkways.
- **Set pieces:**
  - **The station frontage along C7:** the long right-hander wraps around it.
  - **Skyway Plaza at the start of C9:** an open plaza with an on-ramp sign gantry.

### 4. Shuto Skyway and the tunnel — C10–C13 (`downtown` → `industrial`)

*Elevated: here you see rooftops and skyline, not shopfronts.*

- **Rooftop detail on everything below deck height:** water tanks, AC units, rooftop billboards
  facing the highway (a classic elevated-expressway look), helipads on the towers.
- **Set pieces:**
  - **Bay Tunnel portal (C11):** the Mega Gate (L4) restyled as a clean concrete-and-tile portal
    with lane signs, not neon rings.
  - **The overpass (C12):** look down onto the start boulevard and grandstand.
  - **The bay reveal (C13 exit):** the sweeper opens onto the first view of the harbour, cranes,
    bridge and water. Keep this sightline clear of tall buildings: it's the best view on the lap.

### 5. Kuroshio Docks — C14–C16 (`industrial`)

*Working harbour: big, low, rusty, loud.*

- **Buildings:** warehouses with big painted bay numbers, a port office, sheds with roller doors.
  Rust red, teal, safety yellow and galvanised grey.
- **Street level:** container stacks in fixed authored blocks (not scattered), gantry cranes along
  the quay, chain-link fencing, a port gate, bollards, light towers.
- **Set pieces:**
  - **The Harbour Jump landing (C14):** you fly over the container yard and land between stacks
    with cranes overhead. The air time should have something to look at.
  - **Pier 7 Hairpin (C15):** the Expo Dome (L5) behind the apex; the bay and bridge across the
    water on exit.

### 6. Waterfront Promenade — C17–C20 (`waterfront`)

*The relaxed coastal finish: sea air on the way home.*

- **Buildings:** low hotels, cafés and apartment blocks (3–6 storeys) with balconies, in white,
  sand and soft colours.
- **Street level:** a promenade with railings and palms, benches, parasols, bike racks, a small
  marina with boats.
- **Set pieces:**
  - **A Ferris wheel** (new landmark) on the waterfront, visible from the hairpin, the promenade
    and the menu overlook.
  - **The seawall S-bend (C18):** open bay on the right, sailboats on the water.

## Landmarks review

| Landmark | Today | Plan |
|---|---|---|
| L1 Broadcast Spire | sci-fi spire | Keep as the top of the downtown hero cluster; restyle as a TV tower |
| L2 Transit Hub | sci-fi hub | Becomes the real station building with platforms and a train |
| L3 Helix Tower | twisted tower | Keep as the north-east marker; daylight materials |
| L4 Mega Gate | neon-ringed portal | Clean concrete-and-tile tunnel portal |
| L5 Expo Dome | dome | Keep behind the hairpin; white roof, glass sides |
| New: Ferris wheel | — | On the waterfront, seen from the hairpin, the promenade and the menu |
| New: gantry cranes | some in the harbour yard | A fixed authored row along the quay |
| New: lighthouse | — | At the end of the Pier 7 peninsula, seen from the hairpin and the menu |

## Build order (one brief each)

1. **K1 Building kit:** modular base, middle and top buildings; shopfronts, awnings, projecting
   signs; utility poles with wires; warehouses. District rules wired to `edge.district`, so a district
   tag finally changes what gets built. Akiba shopping streets as the first test.
2. **D1 Akiba shopping streets:** full district pass with its set pieces. The biggest visible change.
3. **D2 Boulevard and Civic Plaza:** start plaza, grandstand, overpass frame, skyline cluster.
4. **D3 Docks and Waterfront:** authored container blocks, crane row, warehouses, promenade,
   Ferris wheel.
5. **D4 Station quarter and Skyway:** station building, rooftop detail, tunnel portal, the bay
   reveal.

Each is lane 2: visual only, `npm test` once at the end, 3 screenshots of the district's set
pieces, fps measured before and after. City plan tests may need updating when placement rules
change; say so in the summary.

## Decisions (owner, 2026-12-12: "use your defaults")

1. **Akiba is dense but sunny:** a big-city shopping street in daylight, packed shopfronts, signs
   and wires, but bright pastel and painted colour, not neon.
2. **Present-day city with a light near-future touch.** The Helix Tower and Broadcast Spire keep
   their distinctive silhouettes as landmarks, in daylight materials (glass, steel, white). Nothing
   else is sci-fi.
3. **Race-day dressing at the start/finish only:** grandstand, banners, flags and the sponsor
   arch on Shinkai Boulevard. Crowds are cheap static silhouettes at most. The rest of the city stays
   everyday.
4. **Ferris wheel: yes,** on the waterfront. **Plus a lighthouse** at the end of the Pier 7
   peninsula, seen from the hairpin and the menu overlook. No other new landmarks for now.
