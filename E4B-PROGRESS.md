# E4b progress

## Checkpoint 1: design

Use a `DrivingRoute = Track | NetworkRoute` union for the car/game boundary, rather than adapting NetworkRoute to an ambiguous 2D project overload or altering flat samplers. Shared section-only consumers accept RaceRoute. NetworkRoute already exposes route samples for its new mesh; no sampled-view conversion is needed. All flat branches retain their existing calls and insertion order.

Consumers to change:
- CarPhysics, Car and World accept DrivingRoute. CarPhysics retains its public TrackProjection for handling/race/AI and adds reusable 3D Projection state with an occurrence/edge/segment hint. Elevation afterStep probes support before committing a successful 3D projection; while airborne or if projection returns undefined, the last confirmed projection/s stay unchanged. Flat afterStep retains today's 2D project call and ordering.
- placeAt samples the section and on NetworkRoute sets y = section.position.y, prevY = y, vy = 0, grounded = true, airborne = false, airTime = 0; refreshes support and seeds the 3D hint at the selected deck. Flat placements retain their existing arithmetic and 2D projection. Reset clears the hint and restartRace uses the existing route start/grid/reset hooks.
- PhysicsWorld branches only for NetworkRoute: buildRouteGroundMesh into addGround, keep worldFloor; new barrier-run geometry uses each point's deck y, bottom y - 2 and top y + height (4 m). New bridge slab/underside and pier wall geometry is retained in the same reset snapshots. Flat wallMesh/groundMesh and collider ordering remain unchanged.
- trackWalls.wallLine, carBody.wallLimit and proximity.wallGap accept RaceRoute; their query bodies stay unchanged. AI already accepts RaceRoute and needs no algorithm change. Race uses the unchanged confirmed car projection, so crossing occurrences cannot swap; landing catch-up stays E5.
- speedLines keeps flat projection verbatim; elevation uses the player's confirmed 3D hint and height. No E6 styling/tilt work.
- main.ts/Game.ts select ?track=elevation, construct NetworkRoute(ELEVATION_TRACK), use startS for the existing grid, and select a new networkMesh.ts. Environment uses existing sky/plain ground while skipping city only for NetworkRoute. Do not edit city.ts, trackMesh.ts or the other excluded files.

Meshes: a new network geometry builder provides deck-height walls and the bridge slab/piers for physics and a new networkMesh.ts renders the ribbon following y, barriers, 1 m slab and piers. Keep it independent of U2's flat renderer.

Validation: acceptance tests for PhysicsWorld probe/projection agreement, both decks at speed and placement/reset, stale-hint recovery, a fall from y=4 with frozen progress, R=500 at nitro top speed, and a seeded 30 s six-AI smoke run. Build, full tests and 24-scenario exact parity at each checkpoint. Extend the manual ground-cost script for an elevation-vs-legacy measurement; capture muted browser ramp/crossing/jump screenshots. Update roadmap, architecture and AGENTS at completion; delete this progress file in the final checkpoint.

No handling values, golden hashes, dependencies or decision 0011 changes planned. E5 crest caps, air policy, landing catch-up and fall guard remain deferred.

Checkpoint 1 validation: 24/24 IDENTICAL, including both 90 s AI races. No source changes.

