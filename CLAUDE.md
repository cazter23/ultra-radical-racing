@AGENTS.md

## Claude Code specifics

- The dev server is defined in `.claude/launch.json` as `vite-dev`. Use the preview tools to open it. If 5173 is taken, it picks another port.
- `preview_start` opens the bare URL, so navigate to `?mute` (or `?autopilot&mute`) straight away, before any key, click or screenshot click. The game must never make sound while you test.
- A hidden Browser pane pauses `requestAnimationFrame`, so the game stops simulating. Use `npm test`, or step physics headlessly, to check behaviour. Use the pane only for visuals.
- To tweak a config live from the console, import the copy the game loaded. After a hot reload that URL carries a `?t=` stamp, so a plain `import('/src/...')` gets a separate copy that changes nothing. Find the URL with `performance.getEntriesByType('resource')`.
- `window.urr` exposes `{ cars, track, player, scene, game }` in the running game for console debugging. `game.stepSystems` and `game.frameSystems` can be stepped by hand when the pane is hidden.
