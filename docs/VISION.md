# Vision

**Ultra Radical Racing** is a bright, neon-accented browser street racer. Race rivals across handcrafted 3D Japanese street, harbour, alpine, and industrial circuits — chain drifts, legal splits, and big jumps to charge nitro.

## Pillars

1. **Speed you feel.** Speed comes from close scenery, sound and camera behaviour, not just the speedometer.
2. **A living circuit.** Distinct districts, landmarks, transit rigs, parked meets, street furniture and spatial landmark audio make each course feel inhabited.
3. **Arcade handling.** Fast, forgiving and readable, with deliberate drifts that are easy to hold and recover.
4. **Risk feeds reward.** Drifts, jumps, split routes and near-misses fill nitro; crashes are dramatic without ending a run.
5. **High-craft daylight-to-night art.** Bright concrete, reflective glass, grounded asphalt, glossy customizable cars, track-local atmospheres and restrained HDR bloom.

## Tracks and cars

The game ships 8 playable 3D circuits (`c1-shinkai-bay` through `c8-kazan-steelworks`) spanning all four time-of-day look presets (`daylight`, `goldenHour`, `dusk`, `night`), each with elevation changes, tunnels, legal split routes and signature jumps. Fifteen procedural cars across Street, Tuner and Super classes are paired with Bay 07 Garage visual customization, 4-tier performance upgrades and a cash economy. Rapier powers car contacts; authored 3D elevation supports ramps, bridges and jumps.

## Current scope

The Game Shell provides Title/Menu, Solo race setup, Local Splitscreen (2–4 players), Multi-PC Online rooms (2–4 players via room codes and a Cloudflare Workers relay), Bay 07 Garage, Settings, pause and results. Garage builds persist in `localStorage` (`urr.garage.v3`, migrating `v1`/`v2`), and settings persist in `urr.settings.v1`. Additional game modes (Time Trial, Challenges) and broader progression remain future work via `ModeSimPlugin` / `ModeUiPlugin`. Civilian traffic (retired in Phase 8) and police are out of scope.
