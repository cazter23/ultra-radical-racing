# 0016 — One renderer and a DOM screen stack

The shell owns one renderer and either a showroom or a Game. Transitions dispose the outgoing scene first because environment, post-processing and car material caches are shared. Pause and results suspend the current race. A finish event schedules the transition after the fixed step returns.

Only the top screen mounts DOM and receives device actions. The stack retains screen focus across Back. Setup expands the selected mode’s steps once per player for car selection and builds a RaceSetup at the end. Node-safe registries, access checks and settings storage keep progression and future modes independent of rendering. The Game constructor guards single-player rendering until local multiplayer is supported.
