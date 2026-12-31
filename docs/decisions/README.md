# Decision records

Short notes on significant or hard-to-reverse choices, so nobody has to rediscover *why*. One file per decision, numbered in order. Never edit an accepted decision's substance. To change course, add a new note that **supersedes** it and mark the old one as superseded.

Write one for any of these:
- a new structural dependency
- a physics or track model change
- a data format change
- a convention every module must follow

## Template

```markdown
# NNNN: Title

- **Status:** proposed | accepted | superseded by NNNN
- **Date:** YYYY-MM-DD

## Context
What problem or pressure led here.

## Decision
What we chose.

## Consequences
What gets easier, what gets harder, what to watch for.
```

## Index

- [0001: Custom arcade physics for the prototype](0001-custom-arcade-physics.md) (superseded by 0003)
- [0002: Arcade grip model](0002-arcade-grip-model.md) (accepted)
- [0003: Rapier for crash physics](0003-rapier-for-crashes.md) (accepted, implemented by 0009)
- [0004: AGENTS.md as the single agent guide](0004-agents-md.md) (accepted)
- [0005: Systems plus an event bus; physics stays bus-unaware](0005-systems-and-events.md) (accepted)
- [0006: Procedural Web Audio instead of samples](0006-procedural-audio.md) (accepted; engine layer superseded by 0007)
- [0007: Recorded engine loops, crossfaded by rpm](0007-engine-samples.md) (accepted; sole engine voice)
- [0008: Synthesised electric motor as the default engine voice](0008-electric-motor-voice.md) (retired — EV and synth voices removed; recorded loops are the sole engine voice)
- [0009: Cars as Rapier bodies, handling on top](0009-rapier-car-bodies.md) (accepted, implemented)
- [0010: City track format](0010-city-track-format.md) (accepted)
- [0011: Elevation and ground contact](0011-elevation-and-ground-contact.md) (accepted; airborne-checkpoint and air-nitro rules superseded by 0014)
- [0012: Traffic and crashes](0012-traffic-and-crashes.md) (retired — civilian traffic purged in Phase 8 pure-racing refactor)
- [0013: Per-car stats](0013-per-car-stats.md) (accepted)
- [0014: Flights confirm the checkpoints they cross; air nitro stops at top speed](0014-airborne-checkpoints-and-air-nitro.md) (accepted; supersedes two E5 rules in 0011)
- [0015: Bounded rival catch-up on competitive circuits](0015-bounded-rival-catchup.md) (accepted)
- [0016: One renderer and a DOM screen stack](0016-game-shell.md) (accepted)
