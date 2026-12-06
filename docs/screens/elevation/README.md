# E4b browser verification

2026-12-06, Chrome headless at 1440 x 900 with SwiftShader. Opened only with `?track=elevation&autopilot&mute`; seed 1234. No keyboard/pointer events were sent.

The actual `Game.frame` callback ran at 100 ms intervals (12 fixed steps each). Software rendering was limited to capture frames; physics, AI, race, visuals and camera systems still ran. Cameras were moved for clear fixture views. `browser-check.json` records positions, progress, deck occurrences, grounded state and browser exceptions.

- [Ramp](ramp.png): at 22.2 s, player climbing at x = -177.26, y = 3.817, grounded.
- [Bridge crossing](bridge-crossing.png): at 25.1 s, player crossing over the street at x = -2.26, y = 8.000006, grounded. The small height residual is the f32 ground controller's correction after the ramp; direct level-deck placements remain exactly y = 8.
- [Jump](jump.png): at 26.7 s, player airborne at x = 96.53, y = 10.502, approximately 61.82 m/s. Confirmed progress remains frozen during flight.

All six cars returned to the y = 0 south loop by 35.1 s. Rivals launched over the jump too; their airborne samples span roughly 1.0-1.6 s at this sampling interval. No browser exceptions were reported. The images were visually inspected; the slab top uses the road ribbon so overlapping top faces do not flicker.

E5 still owns AI air rules/crest caps, race progress catch-up on landing and the fall guard. E6 still owns car slope pitch/roll and camera slope presentation. Interactive keyboard/gamepad feel, audio, and hardware-GPU frame rate were not checked.

Final gates: `npm run build` passes; `npm test` passes all 286 tests in 28 files; `node scripts/parity.mjs --base C:\Users\User\Projects\ultra-radical-racing` reports 24/24 IDENTICAL, including both 90 s AI races. Golden hashes, handling values and excluded files are unchanged. A concurrent capture/test run hit 5 s test timeouts; the complete suite passed after the browser workload stopped, without changing test limits.
