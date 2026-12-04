# Tool claims ledger

One row per claim about how a tool, CLI, third-party client, MCP server, Claude Code or the team's own tooling behaves, when more than one plan, script or prompt relies on it. Claims about the app's own runtime for one plan stay in that plan's probes file (`docs/plans/<slug>-probes.md` or its §7). The `planner` keeps this file; other agents report results to the chief, who briefs the planner.

Status: `unverified` · `probed: <test name, run, or quoted doc>` · `refuted: <what is true>`. When a row is refuted, every place in "Used in" goes into one fix brief (`chief.md`, Gates, Tool claims).

| ID | Claim | Status | Used in |
|---|---|---|---|
| T1 | `wrangler d1 execute --remote --file` goes through D1's import API: it asks to confirm in a terminal, blocks other queries and prints only totals | probed: R9 §5.1, `oauth-revoke-tokens.md` rev 3.2 | `oauth-revoke-tokens.md` §3.10; any runbook with `--file` |
| T2 | `wrangler d1 execute --remote --json --command` never asks a question | probed: wrangler source (R25 in `oauth-revoke-tokens.md` §7.1) | `oauth-revoke-tokens.md` §3.10; deployer runbooks |
| T3 | A remote DELETE through T2's form reports a change count the stop rule can read | `unverified` (R25(b); R9 §5.5) | next production DELETE; `planner.md` runbook probe rows |
| T4 | `claude mcp remove <name>` without `-s` leaves entries in other scopes (local, project, user) | probed: R10 §5.2 (the user's run) | `planner.md` client steps; `studio/README.md` reconnect section |
| T5 | Workers Logs keeps about 38.5 h for this account; a longer query returns a partial result with no error | probed: R10 §5.5 | `deployer.md` Logs |
| T6 | Workers Logs events arrive minutes late; a 3-hour slice comes back whole | probed: R9, R10 §5.5 (2026-12-04) | `deployer.md` Logs; `planner.md` event rows |
| T7 | An MCP client refreshes its OAuth token only when it next calls a tool after expiry | `unverified` (R10 §5.3, DB18 still open) | `planner.md` event rows; Deploy B record |
| T8 | `page.screenshot({ path })` inside `browser_run_code_unsafe` returns no image to the agent | `unverified` since 2026-12-03 | `docs/agents/browser-checks.md` |
| T9 | Signing in with a browser context's `request` keeps the session in that context, and Better Auth accepts it on ports other than 5173 | `unverified` (improver memory 2026-12-03) | `tester.md` login helpers |
| T10 | workerd adds no Content-Length to a body built in JS; how a bodiless request arrives over HTTP/2 and HTTP/3 | first part probed (R1); second part `unverified` | `tester.md` framing rule; `deployer.md` after-deploy curl rows |
| T11 | `*` in a Claude Code permission rule matches like `fnmatch` | `unverified` (`2026-12-03-consolidated.md` item 13) | H1 `ask` list |
| T12 | PreToolUse hooks see the subagent tool under the matcher `Agent`, with `subagent_type` and `prompt` in `tool_input`; exit 2 blocks the call and shows stderr to the caller | `unverified` | `.claude/hooks/verifier-gate.py` (A2) |
| T13 | Agent frontmatter `disallowedTools` accepts MCP tool names such as `mcp__cimelia__adjust_stock`, and an unknown name does not stop the agent from loading | `unverified` | C1 frontmatter in 10 agents |
| T14 | Agent frontmatter is not sent to the model as prompt text | `unverified` | size figures in proposal 2026-12-04-workflow-system |
| T15 | A hook command may run for as long as the probe-guard test needs (one vitest file) | `unverified` | `.claude/hooks/verifier-gate.py` (A2) |
