# MCP tool input bounds

On 2026-12-08 the MCP tool inputs were bounded on branch `fix/mcp-schema-bounds`, tip `design4pro/studio.cimelia.pl@98fbc3e`, not pushed then. See the [retro of this run](../retro/2026-12-08-mcp-schema-bounds.md).

## What held at `98fbc3e` (2026-12-08)

- The strings of the MCP tool inputs had limits, and `test/schema-bounds.test.ts` walked the input schema of every tool the server listed.
- The same test failed on any resource template or prompt. Rule from this run: resource templates and prompts stay empty, or the test is extended to cover them.

## Open (2026-12-08, `98fbc3e`)

Number inputs of the MCP and item schemas had no upper limit. The security review said `adjust_stock` `delta` could reach Infinity, in the caller's own rows only. It was not reproduced.

Superseded on 2026-12-08: it was reproduced and the numbers were bounded at `design4pro/studio.cimelia.pl@fe7904a`, see [number input bounds](2026-12-08-mcp-number-bounds.md).

## Merging PR #96 (2026-12-08)

PR #96 touched `vitest.config.ts`, a path in `.github/list-l.txt`, so the user merged it (`design4pro/studio.cimelia.pl@212d545`). The session could not be told of the merge: see [tooling friction](agent-tooling-friction.md).
