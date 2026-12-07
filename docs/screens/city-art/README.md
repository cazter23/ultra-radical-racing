# C1a-5 browser check: Shinkai Bay kit placed on 3D city routes

2026-12-07, headless Chrome at 1440 × 900 on the RTX 3060 (ANGLE D3D11), opened only with
`?track=<id>&autopilot&mute&seed=1234`. No keyboard or pointer events were sent. Each race was stepped
720 fixed steps (6 s) by hand with `stepWorld`, settled with the frame systems, then the camera was placed
by hand and only the render system drawn.

Junction fixture (`?track=junction`):

- [junction-j1-fork.png](junction-j1-fork.png): approaching the J1 fork. Straight-and-right arrows on both lanes
  (the lanes' legal connectors: straight on, or right onto the off-route branch), crosswalk past the stop bar,
  fork gantry (straight board left, TURN R board right).
- [junction-markings.png](junction-markings.png): J1 from above the approach. Arrows, stop bar, crosswalks on
  all three mouths, roadworks set on the blocked side street (left), utility clusters behind the barrier.
- [junction-blocked-street.png](junction-blocked-street.png): the J1-east roadworks set (water-filled barriers on
  the collider face, arrow-board gantry, cones) with the visual stub running on behind it.
- [junction-j1-cantilever.png](junction-j1-cantilever.png): the start straight; the J1 cantilever sign stands
  90 m before the mouth, clear of the start/finish gantry.
- [junction-j2-approach.png](junction-j2-approach.png): the off-route branch into J2 with right-turn arrows and a
  parked sedan on the left pavement.
- [junction-street-props.png](junction-street-props.png): vending kiosks and props behind the barriers.
- [junction-aerial.png](junction-aerial.png): J1 from above.
- [waterfront-seawall.png](waterfront-seawall.png), [waterfront-bay.png](waterfront-bay.png): an authored
  `waterfront` (the same polygon as the headless test, x 60..320, z -60..130) added to the junction route in the
  browser only. The fixtures themselves have none.

Elevation fixture (`?track=elevation`):

- [elevation-bridge-underside.png](elevation-bridge-underside.png): the street under the bridge. Hammerhead piers
  (cyan hero strip: they frame a street) under the box girder.
- [elevation-bridge-aerial.png](elevation-bridge-aerial.png): the bridge crossing the street from above.
- [elevation-ramp.png](elevation-ramp.png): the ramp climbing between retaining walls; kiosks and a parked car on
  the pavement beside it.
- [elevation-jump-approach.png](elevation-jump-approach.png): on the bridge approaching the jump: approach
  boards on the barriers, lip pylons at the crest.
- [elevation-jump-landing.png](elevation-jump-landing.png): looking back up the landing: landing markers on
  both barriers, retaining walls down the descent.
