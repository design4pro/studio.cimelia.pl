# Trimming subagent starting context (2026-12-09)

Sources: PR 123 (`2583c0d`), PR 126 (`bab79fa`), the session `69906446` as relayed by the lead, and the side-session notes `allowlist-spec.md` and `context-trim-spec.md` (outside the repo, not copied). Follows [subagent starting context](2026-12-08-subagent-starting-context.md), whose estimates this page tests.

## Decisions

- On 2026-12-08 and 2026-12-09 the user approved, in order: an `integrator` probe; a `tools:` allowlist for all 18 team agents (PR 123, merged `2583c0d`); then `claudeMdExcludes` for `**/.claude/rules/argent.md` in `.claude/settings.json` and dropping the translator's preloaded `copywriting` and `copy-editing` skills (PR 126, merged `bab79fa`). The translator now reads them by path for marketing or shop copy, not UI strings.
- Route 6 (small clear change) for both: builder, standards-reviewer, spec-reviewer, warden, then a builder fix.

## Measured (2026-12-09, `2583c0d`, verified in a fresh session)

- Before: a builder started at about 77k tokens, stylist and bug-hunter at 67-76k.
- After the allowlists: bug-hunter 20.5k, stylist 30.8k.
- Not measured: the effect of PR 126 on a translator run (about 11.8k estimated, 2026-12-08) or on any agent (about 5.2k for the argent rule).
- Agents run in the session: builder x3 (about 84k, 84k, 76k), standards-reviewer 87k, spec-reviewer 82k, warden 84k, and pre-change stylist (84k) and bug-hunter (86k) probes.

## Findings

- Agent definitions load from the main checkout and freeze at session start, so an edit needs a merge, a pull and a new session; a new agent file added mid-session is picked up. This settles, for 2026-12-09, the 2026-12-08 claim marked unverified.
- `claudeMdExcludes` works on a user-level rules file: a fresh `claude -p` in the repo did not load `argent.md`, one outside the repo did.
- `mcp__` wildcards in `tools:` work (playwright, shadcn, without `file_upload`). Preloaded skills load without the `Skill` tool.
- The auto-mode classifier denied `set_auto_merge` once and a read-only `start_session` once; the user then started the session through an offer card.
- GitHub Actions failed for about 15 minutes on a billing block, not on code.
- Lesson: Matt wrongly assumed it could not `git pull` the main checkout. It can; see [stale worktree base](stale-worktree-base.md).

## Open at `bab79fa`

- `releaser` can call the Cloudflare `execute` tool with writes; `matt` reaches the unnamed Cloudflare server with delete tools.
- Savings #4 (unused servers and plugins) and #5 (`skillOverrides`) were not applied.
- `docs/agents/README.md` still called the argent exclusion unverified.

Retro: [2026-12-09 context trim](../retro/2026-12-09-context-trim.md).
