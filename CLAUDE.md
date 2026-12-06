@AGENTS.md

## Claude Code specifics

- The dev server is defined in `.claude/launch.json` as `vite-dev`. Use the preview tools to open it. If 5173 is taken, it picks another port.
- A hidden Browser pane pauses `requestAnimationFrame`, so the game stops simulating. Use `npm test`, or step physics headlessly, to check behaviour. Use the pane only for visuals.
- `window.urr` exposes `{ cars, track, player, scene }` in the running game for console debugging.
