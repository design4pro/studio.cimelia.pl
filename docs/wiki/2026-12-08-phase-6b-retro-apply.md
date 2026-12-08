# Applying the Phase 6b retro

On 2026-12-08 the approved items of the [Phase 6b retro](../retro/2026-12-08-phase-6b-stock-bulk.md) were applied on branch `chore/retro-6b-checks`, tip `design4pro/studio.cimelia.pl@0d0d3f3`. On 2026-12-08 PR #96 into `develop` was open, for the user to merge. See the [retro of this run](../retro/2026-12-08-phase-6b-retro-apply.md).

## Refused calls (2026-12-08, `0d0d3f3`)

The user allowed a call refused as "gave no verdict" (a hook changed its input) to be reissued once, for that run only. No rule was added to `CLAUDE.md`. The user was asked again for the retrospector run, and allowed it. See [user preferences](user-preferences.md) and [tooling friction](agent-tooling-friction.md).

## Route gap: approved `CLAUDE.md` changes (2026-12-08, `0d0d3f3`)

The user approved a one-line CI fix in `CLAUDE.md`. Both builders declined to edit `CLAUDE.md` on an approval relayed in a brief, and `matt` had no `Edit` tool, so the user ran the command. At that commit `.claude/agents/matt.md` said a fresh `builder` applies approved `CLAUDE.md` changes.

## Open (2026-12-08, `0d0d3f3`)

MCP tool schemas in `app/server/mcp/` had unbounded strings that the bounds test did not cover. A separate session was handling it.

Superseded on 2026-12-08: PR #96 was merged by the user (`212d545`), and the MCP strings were bounded at `98fbc3e`, on a branch not pushed then. See [MCP tool input bounds](2026-12-08-mcp-schema-bounds.md).
