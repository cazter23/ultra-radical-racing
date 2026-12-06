# 0004: AGENTS.md as the single agent guide

- **Status:** accepted
- **Date:** 2026-12-05

## Context

Work will be split across multiple agents and sessions, possibly using different tools. A fresh agent only knows what's in the repo.

## Decision

- **`AGENTS.md`** (the cross-tool convention read by Codex, Cursor, Copilot, Gemini and others) is the single source of truth for project rules, commands, conventions and what "done" means.
- **`CLAUDE.md`** only imports it (`@AGENTS.md`) and adds Claude Code specifics.
- Longer material lives in `docs/`. Critical rules stay directly in `AGENTS.md`, because some tools don't follow links.
- Feel and behaviour are guarded by **tests** (`npm test`), not prose, so agents can verify their own work headlessly.

## Consequences

- Rules are written once. Tool-specific files stay thin.
- `AGENTS.md` must stay short enough that agents actually read it. Move detail into `docs/` rather than growing it.
- Keeping docs current is part of the definition of done. Stale docs are worse than none.
