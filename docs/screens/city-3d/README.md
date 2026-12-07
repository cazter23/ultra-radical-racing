# C1a-4 browser check: 3D city placement

2026-12-07, Chrome headless at 1440 × 900 with SwiftShader, opened only with `?track=<id>&autopilot&mute&seed=1234`.
No keyboard or pointer events were sent. Each race was restarted with `window.urr.newRace()`, stepped 720 fixed
steps (6 s) with `stepWorld`, settled with the frame systems, then the camera was placed by hand for each view.

- [junction-overview.png](junction-overview.png): the whole loop, both junctions and the off-route branch inside a full city.
- [junction-j1-fork.png](junction-j1-fork.png): buildings framing the J1 fork and the branch street.
- [junction-blocked-street.png](junction-blocked-street.png): the blocked side street J1-east lined with buildings on both sides; the stub and the corridor past it stay open.
- [elevation-overview.png](elevation-overview.png): the figure-eight with the y = 8 bridge, ramp and jump.
- [elevation-bridge-underside.png](elevation-bridge-underside.png): the street passing under the bridge; clear space and piers underneath, no buildings poking through, lamps under the deck dropped.
- [elevation-bridge-aerial.png](elevation-bridge-aerial.png): the bridge crossing the street from above, buildings set back from the deck drip-line.
- [elevation-ramp-street-level.png](elevation-ramp-street-level.png): on the ramp, buildings stand at ground level beside it.
- [elevation-ramp-aerial.png](elevation-ramp-aerial.png): the ramp from above with buildings outside its retaining-wall clearance.

Flat routes (`legacy`, `test`, `two-way`) were captured the same way on main and on this branch at t = 6 s with
`Math.random` seeded in-page: byte-identical PNGs (0 differing pixels).
