# Gameplay and nitro improvement plan

Status: priorities 1–2 implemented: fully funded boost steps and refill paused during boost by default, with a live comparison toggle. Remaining work in priorities 3–8 is planned; the earn-then-spend rule still needs human playtesting. The existing minimum AI finish-spread target also needs review under the new economy; its threshold remains unchanged.

Competitive-rival batches implemented for Shinkai: distance-aware braking, stronger sustained pace, deterministic yielding, braking-aware attack/defence nitro, and gradual pursuit through fewer mistakes and shorter boost cooldowns. Player nitro and layout remain unchanged. Human feedback on later-lap pressure is next; recharge changes, broader traffic recovery, racing-line changes, AI drifting, and passing feedback remain planned.

## Goal and scope

Make the existing race loop engaging: catch rivals, choose a passing gap, take a readable risk, earn nitro, and spend it on an attack. Preserve Shinkai Bay's layout, elevation, junctions, and Harbour Jump. Favor changes to traffic encounters, rival decisions, rewards, and tuning before considering geometry changes.

The first delivery covers priorities 1–4 plus lightweight reward feedback. Rival tuning follows once the fuel economy and traffic behavior are reliable. Section variety and replay modes are later work, not prerequisites for that first delivery.

## Evidence and limits

- Confirmed: tiny amounts of continuous refill can sustain full boost because activation checks for any positive fuel rather than enough fuel for the boost delivered.
- Confirmed: AI can queue on a physically passable traffic section; manual keyboard control escaped the reproduced Elevation bottleneck.
- Observed: traffic added encounters on wide roads but caused substantial disruption on constrained routes. Shinkai currently rejects traffic through the registry.
- Observed: rivals use the same nitro physics but have conservative activation rules, short bursts, an initial delay, and no intentional drift charging.
- Hypotheses to test: sparse encounters weaken Shinkai's pacing; clearer reward feedback and more purposeful rival attacks will improve engagement.

The assessment used scripted keyboard segments, rendered views, and seeded simulations. It was not a human real-time handling evaluation. Audio was muted. Reference player autopilot and rival AI differ, so autopilot wins do not establish player difficulty. Treat balance recommendations as experiments, not proven target values.

## Priority order

Rank balances expected benefit with effort; effort is relative, not a time estimate.

| Rank | Work | Likely impact | Effort | Lane |
|---|---|---|---|---|
| 1 | Correct nitro fuel consumption | Very high for competitive fairness | Small | 3 |
| 2 | Separate nitro earning and spending | High for meaningful decisions | Small–medium | 3 |
| 3 | Resolve traffic queues and passing hesitation | Very high with traffic | Medium–large | 3 |
| 4 | Introduce controlled Shinkai traffic encounters | Very high for pacing | Medium–large | 3 |
| 5 | Communicate driving rewards clearly | Medium–high for excitement | Small–medium | 2 |
| 6 | Improve rival nitro timing and race pressure | High for competition | Medium | 3 |
| 7 | Give existing sections distinct gameplay roles | High for variety | Medium | 2 or 3, depending on changes |
| 8 | Add time trial, ghosts, and short challenges | High for replayability | Medium–large | 2 or 3, depending on changes |

## 1. Correct nitro consumption

Start in `src/car/nitro.ts`, `src/car/CarPhysics.ts`, and the boost application in `src/car/handling.ts`.

- Ensure a physics step cannot deliver full boost for less than its required fuel. Choose either a fully funded step or proportional boost for the partially funded step; apply that choice consistently to thrust and boosted speed limits.
- Preserve current boost strength and ordinary full-tank duration initially. Keep player and AI on the same fuel and handling code.
- Reproduce empty-tank wall-refill cases before fixing them. Cover ordinary drain, partial final fuel, zero fuel, and refill while the boost button remains held.

Acceptance: delivered boost is funded; a trickle of refill cannot produce continuous full boost. A full tank still behaves as intended, and restarting restores the starting fuel exactly.

## 2. Establish an earn-then-spend rhythm

Start in `src/car/nitro.ts`, `src/car/nitroConfig.ts`, `src/game/systems/nitro.ts`, and traffic near-miss refill in `src/traffic/TrafficRuntime.ts`.

- First experiment: suppress drift, wall, rival, and civilian nitro refill during an active boost step. Continue detecting near-misses for their other uses.
- Use the current step's boost state when deciding refill eligibility. Do not accidentally allow recharge on the last funded boost step.
- Apply the same rule to rivals. Keep this behavior configurable in the existing nitro config, with an appropriate tuning-panel control.
- If playtesting finds this interrupts satisfying chains, compare reduced refill during boost with a combined refill cap below drain. Do not stack both approaches without evidence.
- Check continuous wall charging between boosts as well: a straight wall should not become the clearly dominant way to race.

Acceptance: charging and spending are legible, boosting consumes a finite reserve, and deliberate timing remains useful. Do not require a particular strategy to win every seed.

## 3. Resolve traffic queues

Start in `src/ai/AIDriver.ts`, `src/ai/aiConfig.ts`, and the traffic occupancy/avoidance data supplied by `src/traffic/TrafficRuntime.ts`.

- Turn the seed-7 Elevation bridge-approach queue into a focused regression scenario.
- Distinguish an unavailable gap from a gap that requires a slow, committed pass. Preserve passing-side commitment while the selected gap stays safe.
- After prolonged lack of progress, reassess available sides and blocking vehicles. Recovery must not repeatedly select the same failed line.
- Preserve oncoming clearance, barrier clearance, level separation, and safe braking. Do not fix a queue by allowing collisions or disabling avoidance.
- Address wreck persistence or placement only where evidence shows it creates an unreasonable obstruction. Keep any clearance deterministic and avoid visible disappearance as the default solution.
- Reset all new recovery timers and passing state on restart and reuse.

Acceptance: the reproduced passable queue clears promptly rather than waiting tens of seconds; manual driving and rivals retain escape options. Truly blocked roads still trigger safe behavior. Validate traffic-off behavior separately.

## 4. Introduce controlled traffic on Shinkai

Inspect `src/traffic/networkLanes.ts`, `src/traffic/spawn.ts`, `src/track/shinkaiBayDef.ts`, and `src/tracks/registry.ts`. Read the existing track/traffic decisions before choosing an approach.

- Audit lane-chain continuity, changing lane counts, oncoming sections, junction mouths, and spawning eligibility before changing `traffic.allowed`.
- First support a limited set of reliable traffic corridors. Use authored route data for encounter eligibility; do not add Shinkai branches to `main.ts` or `Game.ts`.
- Start with wide sections that offer visible gaps and room to pass. Exclude jump landings and unresolved junction transitions.
- If corridor boundaries need new spawning or retirement behavior, implement it explicitly. Keep appearances and disappearances outside visible space; never make traffic vanish simply because it reached an arbitrary boundary in view.
- Keep full junction turn-off/give-way/rejoin behavior as a separate follow-up unless it is necessary for safe initial corridors. If limited corridors cannot work with current lane chains, resolve that dependency before enabling traffic.
- Keep traffic opt-in until the comparison playtest supports making it the default.

Acceptance: Shinkai traffic creates readable passing encounters without persistent queues, sudden visible spawns, wrong-level interactions, or blocked landings. The circuit remains fully playable with traffic off.

## 5. Make rewards readable

Build a small presentation system using fixed-step bus events and the existing HUD conventions. Inspect `src/game/events.ts` and `src/game/systems/raceHud.ts` before deciding whether to extend an existing system or add one.

- Show concise near-miss and completed-drift feedback, with clear indication of whether nitro was actually earned.
- If displaying an exact charge amount, derive it from the real awarded fuel, not an invented score or an assumed event value. Avoid emitting an event every physics tick; aggregate at meaningful moments.
- Bound and prioritize messages so they do not obscure corners, traffic, race position, or braking decisions.
- Honor `FX.enabled` for added speed-feel effects. Dispose listeners and UI, and reset queued messages on restart.
- Leave audio work parked; it needs a separate audible evaluation.

Acceptance: a player can understand how fuel was earned and why a maneuver was successful. Ordinary racing remains readable, and events do not celebrate fuel that was suppressed during boost.

## 6. Tune rival attacks after the foundations

- Reduce excessive initial nitro delays where rivals miss useful opening opportunities.
- Review straight-length, reserve, and clearance requirements against actual track opportunities. Retain safe braking and oncoming checks.
- Give rivals different spending tendencies: early attacker, exit accelerator, or reserve keeper. Share the same fuel economy; do not add hidden refill or grip advantages.
- Check whether rivals hoard fuel, waste boosts, or lose contact with the race. Tune against human-driven runs as well as seeded AI simulations.
- Keep blanket speed buffs and catch-up systems out of the first pass. Consider them only if competitive pacing remains weak after these changes.

Acceptance: rivals make visible, useful attacks and spend their fuel without becoming reckless. Player mistakes are recoverable, but winning still benefits from good driving.

## 7–8. Follow-up experiments

- Assign encounter roles through existing geometry: boulevard passing, tight-street positioning, skyway battles, a clear Harbour Jump landing, and a final overtaking opportunity.
- Add time trial and a personal-best ghost before a larger progression system. Confirm deterministic recording/replay requirements before choosing ghost storage.
- Try short optional sector goals such as clean passes or beating a previous split. Avoid incentives that reward crashing, camping near a wall, or ignoring the race.
- Defer new car rosters, career progression, major city reconstruction, and general audio polish until the core loop passes the playtest below.

## Delivery and verification

Implement in reviewable tasks: nitro correctness; fuel-economy experiment; traffic recovery; Shinkai corridors; reward feedback; rival tuning. Do not combine unrelated fixes into a handling rewrite.

- Run focused behavioral tests while developing. Extend the existing relevant suites; add a focused nitro suite if needed.
- For simulation changes, run `npm run test:full` and parity once on each final implementation task, following `AGENTS.md`. Run the build for changes that affect TypeScript/browser integration. Pure presentation work uses the lane-2 checks.
- Capture the pre-change baseline before simulation edits. Nitro changes may intentionally alter flat goldens and parity: inspect and explain every expected difference, preserve exact replay within each version, and update goldens deliberately only after verifying correctness. Never claim baseline parity passed when behavior intentionally differs.
- Keep handling thresholds intact. Use mutable area-specific configs, fixed-step systems, and event-driven presentation. Update ROADMAP with one line per delivered feature; update architecture only if a module is added or its job changes.
- Do not repeat a full suite already passed on the same code. Limit visual review to the lane allowance and inspect every captured image.

## Playtest gate

After the first delivery, compare Shinkai traffic off/on with identical cars, laps, and seeds. Use seeds 7 and 42 for comparison and retain the targeted Elevation queue reproduction. Always open browser sessions with `?mute`.

Use short warm-up runs followed by comparable human-driven races. Compare selective nitro use with holding the button; automated steering is a diagnostic aid, not the final judge of enjoyment. Collect the following once on the final candidate:

- Fuel earned/spent, actual boost duration, and remaining fuel for player and rivals.
- Lap completion, lengthy queues, crashes, resets, and opportunities to recover or overtake.
- Player judgment: were the gaps readable, did boost timing matter, were crashes understandable, and was another lap appealing?

Ship the traffic default only if it improves that experience. If racing still feels flat, revisit encounter spacing and competitive pressure before proposing track reconstruction. Keep detailed measurements and screenshots in the implementation summary, not in this plan.
