# 0015: Bounded rival catch-up on competitive circuits

- **Status:** accepted
- **Date:** 2026-12-11

Player testing found that Shinkai races lose pressure after a clean escape, even with stronger baseline AI and tactical nitro. Explicitly permit bounded catch-up for unfinished competitive rivals behind the player. This is a separate difficulty feature, not a correction for the traffic-window asymmetry in 0012; its traffic rules remain intact.

Confirmed unwrapped race progress drives a 60–240 m pressure ramp. Assistance rises over four seconds and is clamped to the current gap, disappearing inside 60 m. At normal strength, eligible rivals gain at most 8% speed allowance and 20% acceleration; live strength spans 0–2. Individual straight targets approach the car's own maximum, avoiding a lower personality cap swallowing the bonus.

Apply only on clear grounded straights, outside the braking envelope, jump approaches, collisions and nitro. Shared handling accepts optional per-step modifiers; player inputs, grip, braking and fuel accounting stay unchanged. Repositioning invalidates pressure before reuse. Leading rivals are never slowed, no race result is guaranteed, and there is no persistent adaptation (DDA).

Shinkai opts in through its competitive pace profile. Retain exact flat-route parity and seeded restarts. Monitor gap recovery, rival contacts, blocked time and jump safety; consider pack tapering only if comparisons demonstrate sustained bunching.

## Amendment: in-race DDA (2026-12-11)

Permit race-local adaptation for a manually driven stock default car on Shinkai. `node scripts/calibrate-dda.mjs` explicitly generates eight reference sector times from a solo skill-0.94 competitive driver, seeds 42/1234/991122, laps two and three, with ordinary nitro and assistance disabled. Sector timing uses confirmed progress and interpolated crossings; exclude standing starts, repositioned partials, wrong-way sectors and impacts above 3 m/s.

After three clean sectors, the median of the latest five reference/player time ratios drives a ±2% deadband and full request at ±8%. Per-rival adjustment rises at 0.05/s and falls at 0.025/s, permitting at most ±3% speed allowance and ±6% acceleration. Freeze increases within 60 m of the player and in the final quarter of the final lap. Combine additively with catch-up under its existing maximum bonus budget; retain every straight, braking, jump, collision and nitro veto. Learned pace survives isolated mistakes but never a full restart. Unsupported setups and disabled DDA contribute no adjustment; there is no persistence between races. Human A/B testing remains the acceptance check for perceived fairness.

## Amendment: competitive corner pace (2026-12-11)

Raise the normal competitive planning budget from 75 to 82; positive applied DDA adds up to 3, capped at 85. This changes corner-speed targets and nitro braking-runway planning together, never physical grip. Preserve character differences, the existing 1.53 catch-up strength, shared thrust budget and all safety thresholds. Regenerate the neutral DDA reference after baseline changes. Competitive avoidance uses road-level projections for airborne neighbours so frozen confirmed progress cannot hide a landing-slope collision; confirmed race progress stays unchanged. Validate both controlled full-assistance pace and a clearly labelled synthetic 40.8-second ghost, separately from human-input testing.
