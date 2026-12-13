# 0015: Bounded rival catch-up on competitive circuits

- **Status:** accepted
- **Date:** 2026-12-11

## Context

Player testing found that Shinkai races lose pressure after a clean escape. Explicitly allow bounded assistance for unfinished competitive rivals behind the player. This is separate from traffic-window handling in 0012 and from tactical pursuit.

## Decision

Confirmed unwrapped race progress drives a pressure ramp from 60 to 240 m. Assistance rises over 4 s and falls over 2 s, and is removed inside 60 m. Only eligible unfinished rivals on clear grounded straights receive modifiers; braking, jump approaches, collisions and nitro veto them. Repositioning clears assistance. Leading rivals are not slowed.

`CATCHUP` has a strength of 0.35 (live range 0–2), with nominal caps of 8% speed and 20% acceleration before strength scaling; the shared assistance budget then clamps the combined modifiers to DDA's 3% speed and 6% acceleration caps. Hard difficulty scales catch-up strength by 2.2 before those shared caps. This feature does not guarantee results or persist adaptation.

Competitive planning presets are separate from physical car stats. Easy uses an 82 corner budget (85 maximum) and 76 in sustained turns. Normal uses the competitive baseline of 110 (113 maximum) and 82 sustained. Hard uses 126 (129 maximum), 82 sustained, `topSpeedBase = 1.0`, `topSpeedSpread = 0.16`, `cornerSkillSpread = 0.18`, no deliberate mistakes, a 0.55 s steering preview, 2.8 steering gain and 4 m wall margin. Positive DDA adds at most 3 planning points within each preset's cap.

## Consequences

Catch-up changes only AI planning modifiers and remains subject to shared safety gates; player input, handling, braking, fuel and race results are not directly changed. Retain flat-route parity and seeded restart behavior. Monitor gap recovery, rival contacts, blocked time and jump safety. Human fairness testing remains outstanding.
