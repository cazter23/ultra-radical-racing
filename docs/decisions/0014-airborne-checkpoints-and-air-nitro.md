# 0014: Flights confirm the checkpoints they cross; air nitro stops at top speed

- **Status:** accepted
- **Date:** 2026-12-06
- **Supersedes:** two E5 rules in [0011](0011-elevation-and-ground-contact.md): "crossing a checkpoint in the air does not confirm it, and the car must rejoin behind it" (race progress), and nitro adding air thrust "without a speed cap" (air handling). The rest of 0011 stands.

## Context

A bug audit found that a human player can soft-lock a race on `?track=elevation`. Network checkpoints sit at every edge join (0010), and the `jump → southLoop` join (x = 209) is inside the landing zone. Under 0011, a landing past an unconfirmed checkpoint held progress at that checkpoint. Progress then waited for a grounded crossing within one step's teleport bound (1.42 m), which never comes while driving on.

Measured with full throttle and no crest cap:
- Throttle only: takeoff 61.4 m/s, lands at x = 178.
- Ground nitro only: takeoff 74.3 m/s, lands at x = 211.4. Progress then froze for the rest of a 120 s run (still lap 1, no lap times).
- Heavier nitro: lands at x = 249-289, with the same freeze.

One overshoot cost a whole lap (lap 1: 83.7 s against about 42 s). Repeating it every lap meant the lap never counted. The AI never hits this, because its crest cap keeps it slow. R did not help.

The same audit found that `steerInAir` applied full nitro thrust with no top-speed check: 94.4 → 115.7 m/s and 76.1 → 118.4 m/s in a single flight. On the ground the same boost stops at `maxSpeed × speedMult` (94.5 m/s).

## Decision

1. **A landing inside the flight bound confirms every checkpoint the flight carried the car over.** The existing bound still applies: landing-step distance up to `landedAirTime × speed × 1.2 + 5 m`. A landing beyond the bound earns nothing, exactly as before. Progress stays frozen in the air. A flight's straight-line distance is at most its route distance on a curved route, so a landing inside the bound cannot skip route that wasn't flown along. Off-route driving (0010's anti-shortcut rule) is unchanged, because it is grounded.
2. **Air nitro pushes along the nose only up to this step's boosted top speed** (`drainNitro`'s `vmax`, the same value the ground uses). The tank still drains in the air. The air still has no drag, grip, brake or throttle, so a car that leaves the ground above `vmax` (downhill, say) keeps its speed.

## Consequences

- A track no longer has to keep landings short of the next edge join. The C1 design's "jump-vs-checkpoint overshoot" validator check becomes advice instead of a soft-lock guard.
- Fast jumps now land shorter. With nitro held from the bridge, the measured landing moves from x = 289 to about x = 257, at 92.8 m/s instead of 115.7.
- Flat races are unaffected: no flight, so the 24 parity scenarios and the golden hashes are unchanged.
- To watch: a future route where a flight could land on a later, unrelated part of the route within the 1.2× bound, such as a hairpin under a jump. If that appears, add a per-jump expected landing occurrence and check it on touchdown.
