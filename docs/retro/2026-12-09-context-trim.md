# Retro: trimming subagent starting context, 2026-12-09

Scope: session `69906446`, PR 123 (`2583c0d`) and PR 126 (`bab79fa`). Sources: the brief's facts as relayed by the lead, the side-session notes (`context-trim-spec.md`), and the repo at `bab79fa`. The session transcript was not read line by line for this retro; token figures are as relayed.

## What happened

The user asked what fills a subagent's starting context, then approved an integrator probe, `tools:` allowlists for all 18 team agents (PR 123) and a trim of the argent rule and the translator's preloaded skills (PR 126). Both went by route 6 (small clear change): builder, standards-reviewer, spec-reviewer, warden, then a builder fix. Starting context fell from about 77k (builder) and 67-76k (stylist, bug-hunter) to 20.5k (bug-hunter) and 30.8k (stylist), verified in a fresh session. Runs in the session: builder x3 (about 84k, 84k, 76k), standards-reviewer 87k, spec-reviewer 82k, warden 84k, and the pre-change stylist (84k) and bug-hunter (86k) probes. The auto-mode classifier denied `set_auto_merge` once and a `start_session` once (a read-only check); the user then started it through an offer card. GitHub Actions failed for about 15 minutes on a billing block, not on code.

## Candidates, most severe first

### 1. Agents with write-capable Cloudflare tools are still reachable
Category: safety rule (a tool allowlist, which is a deterministic check).
Evidence: as reported, `releaser` can call the Cloudflare `execute` tool with writes, and `matt` reaches the unnamed Cloudflare server with delete tools. `CLAUDE.md` says any Cloudflare change needs the user's yes, but nothing in the allowlists enforces it.
Proposed change: in `.claude/agents/releaser.md`, replace any `mcp__cloudflare__execute` entry in `tools:` with the read-only `mcp__cloudflare__search` and `mcp__cloudflare__docs` (check the real tool names first), and put the write calls behind an offer to the user. For `matt`, offer a `permissions.deny` entry for the Cloudflare delete tools in `.claude/settings.json`. Both are offers for the user; a fresh `builder` applies the agent edit.

### 2. The README still calls a verified setting unverified
Category: navigation (stale doc).
Evidence: `docs/agents/README.md` line 40 says `claudeMdExcludes` for `argent.md` is `unverified` for user-level rule files and tells the reader to remove the setting if the rule still loads. A check from the repo with fresh `claude -p` showed that it does not load there; outside the repo it does (as reported).
Proposed change, replacing line 40: "- `claudeMdExcludes` for `argent.md` in `.claude/settings.json` works on a user-level rules file: on 2026-12-09 a fresh `claude -p` in the repo did not load `~/.claude/rules/argent.md`, and one outside the repo did (`bab79fa`)."

### 3. Agent edits reach a session only after a merge, a pull and a restart
Category: navigation.
Evidence: agent definitions load from the main checkout and freeze at session start (a new agent file mid-session is picked up). Matt assumed it could not `git pull` the main checkout and so did not ask for one; the user updated it by hand on 2026-12-08 (`5c848d6`). The same cause is behind [the stale worktree base](../wiki/stale-worktree-base.md).
Proposed change, one line in `docs/agents/README.md`: "Agent files load from the main checkout and freeze at session start: after an agent edit merges, `git pull` the main checkout and start a new session before you measure it. Matt may run the pull."

### 4. Unused servers and plugins, and skillOverrides, are not trimmed
Category: tool economy.
Evidence: the starting context still held about 20-31k after the allowlists, partly MCP server instructions that arrive whatever the allowlist says. Savings #4 (unused servers and plugins, up to about 4k) and #5 (`skillOverrides`) were not applied.
Proposed change: offer both to the user as a measured follow-up: turn off the servers the repo never uses, then re-measure one `bug-hunter` start and record it in the wiki.

### 5. Classifier denials and rtk rewrites cost turns again
Category: safety rule (open since earlier retros).
Evidence: this session had one denied `set_auto_merge`, one denied read-only `start_session`, and two "gave no verdict" refusals on `git` calls rewritten by `rtk` in this run.
Proposed change: none new. The `CLAUDE.md` exception proposed in the [CI e2e shards retro](2026-12-08-ci-e2e-shards.md) candidate 2 covers the second; the user decides on it.

## Smaller notes

- The `mcp__` wildcards in `tools:` work (playwright, shadcn, no `file_upload`), and preloaded skills load without the `Skill` tool, so neither needs a workaround.
- The translator now reads the copy skills by path for marketing or shop copy only; UI strings skip them. Not measured on a translator run.
