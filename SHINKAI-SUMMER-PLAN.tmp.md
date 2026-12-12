# Shinkai Summer — next menu passes

Temporary handoff after G7a on `feat/game-shell`. G7 game shell is `2385c29`, G7a menu identity is `1d291dd`. This is a proposal for discussion before implementation.

The owner likes the aesthetic but feels the presentation leans a little toward mobile games. They specifically want a loading screen going into a track and left its content open.

## Direction

Aim for the production confidence of a premium late-2000s console arcade racer with modern readability. Mood references include Ridge Racer 7 for presentation, OutRun 2 for summer atmosphere and older Gran Turismo menus for appreciation of cars. Keep the graphics, branding and layouts original.

**Design test — hide the buttons. Would the scene make a strong promotional screenshot?**

Keep bright afternoon coastal Japan, saturated blue skies, white concrete, colourful street machines and cheerful motorsport graphics. Retain the wordmark silhouette, segmented meters, local Barlow Condensed and Teko fonts, navy #101B38, cyan #00E5FF for focus, magenta #FF246A for records and branding, yellow #FFDA28 for special moments and warm white #FFF8E9.

The mobile feel comes from equal rectangular buttons, individually boxed controls, repeated labels, heavy italic type everywhere, the featureless white platform and large flat colour fills. Let the world, car, lighting and camera carry more of the presentation. Use deliberate cropping, negative space and asymmetry. Reserve oversized italic lettering for headlines and selection. Keep secondary information quieter. Avoid glass panels, rounded dashboard cards, generic gradients, excessive glow, repeated slashes and filler text. Keep copy in English.

## G7b — Shinkai location and menu composition

Do this first. The scene will inform how much interface we actually need.

- Replace the temporary raised white showroom deck with a believable parking spot overlooking Shinkai Bay. Frame the bridge and skyline across the water. Consider painted parking lines, guardrails, palms and distant moving traffic. Keep the area behind the car and lettering visually calm.
- Keep the low, close front three-quarter hero shot with sunlight catching the paint. Coordinate title, main, car select and Garage camera positions with subtle drift and short eased moves. Avoid a turntable. Leave the car's face unobstructed at both target sizes.
- Main menu — wordmark upper left, compact free-standing list below, car on the right, understated device prompts along the bottom. Remove the three equal button slabs. Enlarge the focused item slightly, shift it forward and add a sharp cyan underline or paint streak. Keep inactive choices legible over the scenery.

```text
 ULTRA
 RADICAL
 RACING

   RACE ━━━━━━━━━
   GARAGE                   [ CAR ]
   SETTINGS

 Esc  Back    Enter  Select                  URR
```

- Car select and Garage — compose an automotive magazine spread. Integrate the oversized model name, class tabs, selected car stats and horizontal carousel. Keep ten-segment meters. Show the selected colour and finish once, removing repeated labels from individual paint chips. Retain sheen, matte finishes, selected-chip lift and accessible labels.
- Carry the quieter hierarchy into pause and settings. Keep clear focus and consistent keyboard and gamepad prompts.

## G7c — circuit posters and track loading

Make each circuit feel like a destination. Use a full-screen motorsport travel poster to establish the location and build anticipation while the race prepares.

```text
 URR                                         CIRCUIT 01

 SHINKAI
 BAY                                      [ ROUTE MAP ]
 WATERFRONT CIRCUIT

 [ Full-bleed sunlit bay, bridge, skyline and highway ]

 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━─────────
 03 LAPS       06 DRIVERS       STREET        LOADING
```

### Poster content

- Capture a curated cinematic image from the actual circuit. For Shinkai Bay, look across the water from an elevated viewpoint toward the bridge, skyline and sweeping coastal highway. A pre-captured local asset can appear before scene construction. Add alternate shots later.
- Place the URR emblem in one corner, an optional circuit number opposite and enormous tightly tracked italic track lettering over the image. Use a short district or circuit descriptor where useful.
- Generate a clean outline from route geometry with a white line, cyan route trace and magenta start/finish marker. Let a marker trace the circuit during loading to help players learn the layout. Reuse the map on track select where useful.
- Source length, laps, competitor count, car class and selected car from track data and the actual RaceSetup. Keep the bottom line compact and prioritize readability.
- Use a thin racing stripe along the bottom. Show genuine progress only where measurable. Otherwise use indeterminate motion. Avoid fake percentages, generic spinners, oversized loading text, random gameplay tips, quotes, matchmaking fiction and grids of information boxes.

### Race entry sequence

1. Start triggers a quick racing-stripe wipe.
2. Mount the poster immediately. Give the browser a chance to paint it before synchronous construction begins.
3. Prepare the race while the route traces. Identify main-thread stalls in world and scene construction. Split expensive work into yielding stages where useful. Mounting a DOM element alone does not guarantee it paints before blocking work.
4. Once the starting grid is ready, wipe into the first rendered race view. Start the countdown after the reveal. Avoid blank frames or losing countdown time behind the poster.
5. Add no artificial minimum wait. Keep fast loads fast. Use instant transitions and a static map under reduced motion.

Keep presentation data registry-driven. Each future circuit supplies artwork, camera composition and metadata without new track-specific flow branches. Provide a fallback for dev tracks or unavailable images. Preserve one renderer and one active 3D scene, dispose outgoing resources and guard against duplicate starts. Check retry, restart, quit and direct dev URLs.

## G7d — cinematic results, branding and polish

- Use a finish freeze-frame or composed race imagery. Reduce the half-screen yellow wash to deliberate victory accents. Keep the huge Teko position, first-place celebration, readable standings and times, magenta fastest-lap stamp, single chequered accent and reward placeholder.
- Refine the wordmark into bespoke interlocking letterforms and a recognizable compact URR emblem. Consider fictional manufacturer badges, sponsor marks and subtle print texture only where they support the composition.
- Review transitions, focus states and consistency across the shell. Audio remains parked.

## Implementation handoff

Read AGENTS.md and docs/decisions/0016-game-shell.md before editing. Start with src/ui/, src/car/showroom.ts, src/render/environment.ts, src/tracks/registry.ts and the race lifecycle in src/game/Game.ts. Preserve the screen stack, registry-driven setup, settings, keyboard/mouse/gamepad navigation and future access/player seams. Keep physics outside the visual passes.

Always open the game with `?mute`. Check 1280×720 and 1920×1080, focus visibility, reduced motion, legibility and car framing. Follow the repository's lane checks for each approved pass. For loading, verify cold and warm loads, animation responsiveness, clean handoff to the countdown and resource disposal across repeated races.
