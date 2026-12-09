# What fills a subagent's starting context (2026-12-08)

Source, outside the repo: `subagent-starting-context.md` in the desktop app's side-session notes under `local_bcf6c2cb-0c25-40c1-9eb8-cc8731235310`, written by a separate session (`local_80ad307e-93a3-4711-aa92-343759f0b978`) that was still running probes on 2026-12-08. It may have changed since it was read for this page.

## That session's estimates (2026-12-08, untested)

It converted characters in subagent transcripts to tokens by ratio. It had tried none of the changes on a team agent.

- Team (role) agents started at about 73-89k tokens: 57-74k in the first request, then about 15k more (agent list, MCP server instructions) on the second turn that stayed.
- For a builder run of about 78.5k, the largest parts it named: tool schemas (built-in browser 8.7k, artifacts 6.9k, core tools 6.9k, iOS Simulator 3k, other servers 6.3k), the skill listing 11.1k, the agent listing 8.9k, MCP server instructions 5.8-7.2k, the user's `argent.md` rule 5.2k and preloaded skills 4.5k. The project `CLAUDE.md` was 2.8k.
- A `tools:` allowlist per team agent would take a builder from about 78k to about 28k. This includes about 11k that it attributed to agent files already carrying an `Agent` ban that had not applied.
- Smaller changes it ranked after that: exclude `argent.md` in this project (about 5.2k), drop the translator's preloaded skills (about 11.8k per translator run), turn off unused servers and plugins (up to about 4k).

## Measured by that session (2026-12-08, later)

- A current `integrator` agent as the control: 62,008 tokens in the first request, 77,375 in the second, with 54 tools.
- The allowlist probe had not run when the source was read. (Superseded later on 2026-12-08, below.)

## Allowlist probe (2026-12-08, later still)

That session's measurement from one probe, after it had finished. This supersedes, for `integrator` only, "It had tried none of the changes on a team agent" above.

- A probe `integrator` with the allowlist `Bash, Read, ToolSearch` used 14,148 tokens in the first request and 19,224 in the second, after one `git status`, against 62,008 and 77,375 for the control.
- Of the listed tools it received Bash and Read, not ToolSearch; the source counts 4 tools in all. It got no skill listing and no agent list; MCP server instructions still arrived.
- One `git status` does not show that the trimmed agent can do a full merge. Whether an allowlisted deferred tool still loads was untested.
- Later on 2026-12-08, as the lead reported, the probe agent `zz-probe-integrator` was no longer offered as an agent type, and no agent file in the repo had changed.

## Main checkout (2026-12-08)

- On 2026-12-08 the main checkout was 181 commits behind `develop` (confirmed by the lead). The user then updated it to `design4pro/studio.cimelia.pl@5c848d6`.
- That session's claim, unverified: agent files load from the main checkout, not from the session's worktree, so agent-file edits made on `develop` had not reached recent runs. See [stale worktree base](stale-worktree-base.md).

## Update (2026-12-09)

Allowlists for all 18 agents merged (`2583c0d`) and measured at 20.5k (bug-hunter) and 30.8k (stylist) in a fresh session; the claim that agent files load from the main checkout held. See [trimming subagent starting context](2026-12-09-context-trim.md).

## Related

- On 2026-12-08 [the Bash-only comparison](2026-12-08-bash-only-comparison.md) measured general-purpose agents starting at about 58.5k tokens in their first request.
- Earlier starting-context figures, about 81k and 63k, are in [agent tooling friction](agent-tooling-friction.md).
