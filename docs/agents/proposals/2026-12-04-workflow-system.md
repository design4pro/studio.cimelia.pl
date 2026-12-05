# Proposal 2026-12-04: workflow system (patterns, context, integrations, docs)

Status: **proposed, nothing applied.** Phase `propose`. Source: the chief's brief (four areas A–D, with candidates from an industry pattern review), checked against R1–R12 (`docs/retro/`, oldest first; R12 = `2026-12-04-beadbrush-3a-minors.md`), `docs/agents/lessons.md` (57 rows), every earlier proposal in `docs/agents/proposals/`, the 12 agent prompts, `.claude/settings.json`, `.mcp.json` and both hooks. Every before-text was checked against today's files.

**Approve by label**, for example "apply A1–A3, B1–B3, D1–D4 of 2026-12-04-workflow-system". Labels are stable.
- **A1–A3, B1–B3, C1, D1–D4:** I apply these when the chief quotes your words. C1 waits for probe T13 (below).
- **H4, H5 (hook and settings):** you apply them. I never change `.claude/settings.json` or `.claude/hooks/*`.
- **U1, U2 (`CLAUDE.md`):** you paste them in, or tell me in your own message.

Not re-proposed (still open from earlier proposals): H1 (the `ask` list) and H3 of `2026-12-04-consolidated.md`; C1–C6 of the same file (`CLAUDE.md`); the auto-deploy bundle. H2 was replaced by after-3a item 8, which is in the hook today.

**Folder** `docs/agents/proposals/2026-12-04-workflow-system/` holds the long diffs and the candidates:
| File | What |
|---|---|
| `agents.diff` | unified diff of every agent-prompt change below (built by `apply_edits.py` plus `chief.candidate.md`; the two hand-written B2 lines are not in it) |
| `chief.candidate.md` | `chief.md` after A1, A2, A3, B1, B2, B3, D1 |
| `chief-playbook.candidate.md` | new `docs/agents/chief-playbook.md` (B3) |
| `lessons.candidate.md` | new `docs/agents/lessons.md` (B1) |
| `probes.candidate.md` | seed of `docs/plans/probes.md` (A3; the planner writes it) |
| `README.candidate.md` | new `docs/agents/README.md` (D3) |
| `coverage.py`, `team_map.py` | new `docs/agents/tools/` scripts (D2, D3) |
| `verifier-gate.candidate.py` | new `.claude/hooks/verifier-gate.py` (H4, you) |
| `apply_edits.py` | the small prompt edits as asserted replacements (used to build `agents.diff`) |

## Summary

| Label | Area | Pri | Change | File(s) | Risk |
|---|---|---|---|---|---|
| A1 | patterns | med | One tier table (risk area / data / local) replaces 4 restatements of the risk areas; fixes the verifier's shorter list | `chief.md`, `verifier.md` | low |
| A2 | patterns | high | Verifier gate: coverage check by script and probe-guard test before every verifier loop; tester runs the guard test after the last probe write | `chief.md`, `tester.md` (+ H4) | low |
| A3 | patterns | high | Tool claims ledger `docs/plans/probes.md`, kept by the planner; refuted rows fixed at every use | `planner.md`, `chief.md`, `deployer.md`, `browser-checks.md` | low |
| B1 | context | high | `lessons.md` from 57 rows to 32 topic rows with "Enforced by" and "Review by"; history to `lessons-log.md`; chief and planner read only rows newer than a plan | `lessons.md`, `chief.md`, `planner.md`, `improver.md` | low |
| B2 | context | low | Remove restatements of `CLAUDE.md`, `browser-checks.md` and enforced secrets rules | `chief.md`, `planner.md`, `tester.md`, `deployer.md`, `security-auditor.md` | low |
| B3 | context | med | Move five branch procedures out of `chief.md` into `docs/agents/chief-playbook.md`, pointed to from the step that needs each | `chief.md`, new playbook | med |
| C1 | integrations | high | Subagents may not call cimelia write tools; only the deployer may call `cloudflare` `execute` | 11 agent frontmatters | med (T13) |
| D1 | docs | med | Retro gets per-agent tokens, wall-clock, verifier returns and session id; Metrics table fixed | `chief.md`, `retro.md` | low |
| D2 | docs | high | `coverage.py`: skeleton and check of the coverage table from the plan's ids | new `docs/agents/tools/coverage.py`, `tester.md`, `chief.md` | low |
| D3 | docs | med | Generated team map; README fixes (false `ask` claim, `cimelia` server, playbook, tools) | new `docs/agents/tools/team_map.py`, `README.md`, `improver.md` | low |
| D4 | docs | low | Fix the stale status line of `2026-12-04-after-3a.md` | that file | none |
| H4 | patterns | high | PreToolUse hook on the subagent tool: block a verifier start without a current, complete coverage table or with a red probe-guard test | `.claude/hooks/verifier-gate.py`, `.claude/settings.json` (**you**) | med (T12, T15) |
| H5 | integrations | low | Add the 8 cimelia write tools to H1's `ask` list | `.claude/settings.json` (**you**) | low |
| U1 | patterns | med | Probe rule points to the ledger | `CLAUDE.md` L16 (**you directly**) | low |
| U2 | integrations | low | cimelia write tools count as production actions | `CLAUDE.md` L17 (**you directly**) | low |

**Apply order:** D2, D3 (the scripts) → planner writes `docs/plans/probes.md` from the candidate (chief briefs it; my prefixes do not cover `docs/plans/`) → A3 → A1, A2, B1, B2, B3, D1 (all in `chief.candidate.md`, applied as one replace) → D4 → C1 only after T13 passes.

## Sizes (words count text the model reads; frontmatter excluded, see T14)

| What | Before | After | Note |
|---|---|---|---|
| `chief.md` (always loaded in every session) | 90 lines, 2,322 words | 95 lines, 1,969 words | −15% words; lines grow because the tier table is new |
| `chief-playbook.md` (read per branch) | — | 26 lines, 560 words | on demand only |
| 12 agent bodies | 335 lines, 7,486 words | 342 lines, ~7,311 words | planner +76, tester +35, retro +42, improver +32 (ledger, script, telemetry); chief −353; B2 −12 |
| 12 agent files with frontmatter | 488 lines, 8,246 words | 502 lines, ~8,176 words | C1 adds 7 frontmatter lines |
| `lessons.md` | 64 lines, 2,099 words, 57 rows | 49 lines, 1,357 words, 32 rows | −35% |
| `lessons.md` read per plan by chief + planner | 2 × 2,099 words | 2 × only the rows newer than the plan (0–5 rows) | B1 |
| `docs/agents/README.md` | 38 lines, 433 words | 46 lines, 592 words | human-facing; not loaded by agents |

---

## A. Patterns

### A1. One tier table for risk (medium)

**Problem.** The list of risk areas is written four times and has already drifted. `chief.md` L23 and L35 name auth, OAuth/MCP, the URL import, R2, user-data queries and secrets; `chief.md` L65 names a different set for the effort rule (schema, migrations, `workers/app.ts`, auth, user-data queries); `verifier.md` L28 names only "auth, OAuth, MCP, the URL import or R2", so a user-data query change does not trigger the auditor from the verifier's side. Two risk kinds that retros show needing more care are not grouped: migrations and schema (R4 §5.6, `db:generate` output hand-edited) and responses before the router (R2, R3 §5.1–5.2, `chief.md` L72).
**Candidate judged:** "risk-tiered triage table". Kept as a single definition with three tiers that add steps to the existing pipelines. A separate pipeline per tier was rejected (see Rejected).
**Diff.** `agents.diff`, `chief.md` hunks "Team" (auditor row), "Tier, then pick one pipeline" (new table; pipelines 3 and 4 say "risk area"), "Effort" (row 2 says "local-tier diff"), "Briefs → Inputs" (adds "the tier"); and the `verifier.md` hunk:
```diff
-7. If the change touches auth, OAuth, MCP, the URL import or R2, say that the `security-auditor` should also run.
+7. If the change is in a risk area (the tier table in `chief.md`: auth and OAuth, MCP, the URL import, R2, user-data queries, secrets), say that the `security-auditor` should also run.
```
**Lives in:** `chief.md` (source), `verifier.md` (pointer with the list, because the verifier does not load `chief.md`).
**Risk:** low. No pipeline loses a step; "data" adds only "no lowered effort".
**Effect:** one place to change the risk areas; the verifier asks for the auditor on user-data and secrets changes too.

### A2. Verifier gate: coverage and probe guard (high, recurring)

**Problem.** "The verifier sees the gap first" is the longest-running recurrence: 8 times through R9 (R9 §7). A9 adopted the coverage gate as prose, and R11 §5.8 still ran a verifier loop without the table. R12 §5.1: a new probe without the `LOCAL` guard reached the verifier for the 2nd phase in a row, because `tester.md` L38 runs the guard test "before its first use", which was before the save, and no full suite runs between the smoke run and the verifier. R12 §7 says the improver threshold is reached.
**Candidate judged:** "turn recurring prose rules into hooks (the coverage-table gate before the verifier)". Kept: the gate is mechanical (file exists, newer than the plan, every id mapped, guard test green). The hook part is H4 (yours); A2 is the prompt part, which works without the hook.
**Diff.** `agents.diff`, `chief.md` hunk "Gates → Coverage gate":
```diff
-- **Coverage gate.** Before every verifier loop on planned work, open `studio/e2e/<slug>.coverage.md`. If it is missing, older than the plan's last revision, or has a "not written" row with no reason, re-brief `tester` first. Tests the implementer wrote must be mapped too. Name the table in the verifier's brief.
+- **Coverage gate.** Before every verifier loop on planned work, run `python3 -I docs/agents/tools/coverage.py check <plan> studio/e2e/<slug>.coverage.md`. If it fails, if the table is older than the plan's last revision, or if it is missing, re-brief `tester` first. Tests the implementer wrote must be mapped too. If anything under `studio/e2e/` changed since the sync run, run `pnpm --dir studio exec vitest run test/e2e-probe-guards.test.ts` too. Name the table in the verifier's brief.
```
`tester.md` L38 (R12 candidate 1):
```diff
-Start every new probe from `e2e/designer-login.js`, not from an older probe, and run `pnpm --dir studio exec vitest run test/e2e-probe-guards.test.ts` before its first use. A probe that needs its own install runs in the scratch folder the plan names, outside the project; you never run `pnpm install` under `studio/`.
+Start every new probe from `e2e/designer-login.js`, not from an older probe. Run `pnpm --dir studio exec vitest run test/e2e-probe-guards.test.ts` after you save a probe and before you run it, and again as the last step of any run that added or changed one; write the pass count in the run log. Installs run only in the scratch folder the plan names (`CLAUDE.md`).
```
**Lives in:** `chief.md`, `tester.md`; enforced by `coverage.py` (D2) and, once applied, H4.
**Risk:** low. The check is presence-based: an id named anywhere in the table counts, so it catches a missing id, not a wrong mapping (the verifier still judges that). Plans whose Tests section is prose (3a) give only criterion ids; the tester still maps prose bullets by hand.
**Effect:** the two recurring gaps (missing or stale table; unguarded probe) stop before the verifier, not in it. One verifier loop saved per phase where they occur (R11, R12 each had one).

### A3. Tool claims ledger (high, recurring)

**Problem.** Tool behaviour taken on trust is the most frequent root cause: R1–R4, R7, R9, R10 (7 times; `2026-12-04-consolidated.md` C1). Plan-level probe tables work for the app's runtime (R9 §4.1, R11). Tool claims cross plans and prompts, and each lives in a different place: the wrangler `--file` behaviour (R9 §5.1, fixed in one file but not the other), R25(b) DELETE output still `unverified` after two deploys (R9 §5.5, R10 §4), Claude Code config scopes (R10 §5.2), Workers Logs retention and lag (R10 §5.3, §5.5, now hard-coded in `deployer.md` L39), the `page.screenshot` claim open since 12-03 (`browser-checks.md` L22–23), the login-in-context claim open in my memory since 12-03. A5 ("a refuted tool behaviour is fixed at every use") relies on the chief grepping for every use.
**Candidate judged:** "probe ledger, `docs/agents/probes.md`". Kept, but at `docs/plans/probes.md`: only the improver can write `docs/agents/`, and the planner (who already keeps the per-plan probes files) must own the rows. Scope is limited to claims used by more than one plan, script or prompt, so plan probes files stay as they are.
**Diff.** Seed file `probes.candidate.md` (T1–T15). `agents.diff`, hunks in `planner.md` (Risks cites ledger rows; new "Tool claims ledger" paragraph), `chief.md` ("Gates → Tool claims"), `deployer.md` (Logs cites T5, T6 instead of dated facts). `docs/agents/browser-checks.md`:
```diff
-- Save evidence with `await page.screenshot({ path: 'studio/e2e/evidence/<name>.png', scale: 'css' })` inside `browser_run_code_unsafe`. The file is written and no image comes back to you (`unverified` until the probe below passes). Saved files cost nothing, so save every viewport and theme the brief or the acceptance criteria name.
+- Save evidence with `await page.screenshot({ path: 'studio/e2e/evidence/<name>.png', scale: 'css' })` inside `browser_run_code_unsafe`. The file is written and no image comes back to you (`docs/plans/probes.md` T8). Saved files cost nothing, so save every viewport and theme the brief or the acceptance criteria name.
@@
-
-## Open probe
-`unverified`: that a `page.screenshot({ path })` call inside `browser_run_code_unsafe` returns no image in the tool result. The tester will probe it: one such call, then a check of the tool result. Until then, the limit of 8 viewed images per run applies either way.
+The limit of 8 viewed images per run applies whatever T8's status.
```
**Lives in:** `docs/plans/probes.md` (planner), pointers in `planner.md`, `chief.md`, `deployer.md`, `browser-checks.md`; `CLAUDE.md` via U1.
**Risk:** low. One more file the planner keeps; rows can go stale. The chief's existing rule (mid-run lessons, A5) covers the update path.
**Effect:** a refuted claim is one row with its "Used in" list, so the fix brief is mechanical. Three claims open for a day or more (T3, T8, T9) become visible in one place.

## B. Context

### B1. Consolidate `lessons.md` (high)

**Problem.** `lessons.md` grew to 57 rows in 3 days (64 lines, 2,099 words) and only grows. The chief (`chief.md` L86) and the planner (`planner.md` L21) read all of it before every plan, though its own header says every rule already lives in a prompt. Rows overlap and some supersede others: the 12-02 secrets row and the 12-03 "replaces the scratch-copy part" row; the 12-02 rename row and its 12-04 correction (L51); four token-use rows (L33–L36, L38, L63); three smoke-run rows (L20, L27, L55); three coverage rows (L15, L24, L48). No row says what enforces it, so nothing marks a prose rule as now redundant with a hook or test.
**Candidate judged:** "merge, retire or replace with a hook; review-by date or enforcement pointer". Kept.
**Diff.** Replace `docs/agents/lessons.md` with `lessons.candidate.md` (32 rows, L1–L32, grouped by topic; columns Adopted, Lesson, Lives in, Enforced by, Review by). Move today's file unchanged to `docs/agents/lessons-log.md`, with this first line added: `History of docs/agents/lessons.md up to 2026-12-04. Current rules: lessons.md.` Every current row maps to one new row (map: 8→L1, 9→L2, 10→L3, 11+51→L7, 12+37+50+58→L16, 13→L8, 14+44→L9, 15+24+48→L18, 16→L22, 17+42→L27, 18+49→L17, 19+26+60→L31, 20+27+55→L19, 21+22→L10, 23→L23, 25+33→L13, 28+57→L5, 29+53→L1, 30+56→L24, 31→L21, 32→L25, 34+36+38+39+63→L30, 35+54→L6, 40+59→L12, 41→L28, 43→L29, 45+46→L11, 47→L4, 52→L14, 61→L15, 62→L26, 64→L32; L20 is R12's new lesson, A2). Row 7 ("Team created") stays in the log only. `agents.diff` hunks: `chief.md` "Learning loop" item 3, `planner.md` L21, `improver.md` apply step and propose step 3.
**Lives in:** `lessons.md`, `lessons-log.md`, `chief.md`, `planner.md`, `improver.md`.
**Risk:** low. A merged row could hide a nuance; the log keeps every original row and its source.
**Effect:** −35% words; the per-plan read drops from the whole file to the few rows newer than the plan. "Review by 2027-01-04" gives the first retirement pass a date; rows marked "none: recurred" are exempt.

### B2. Remove restatements (low)

**Problem.** Rules restated from a file the agent already loads, or already enforced: the browser setup in `chief.md` L40 repeats `browser-checks.md` Setup; the scratch-install rule is in `CLAUDE.md` L13 and again in `chief.md` L44, `planner.md` L33, `tester.md` L38; the secrets-file ban is in `CLAUDE.md`, settings `deny` and `guard-secrets.py`, and again in `deployer.md` L45 and `security-auditor.md` L28. No retro since 12-02 needed the restated copies.
**Diff.** `agents.diff` (chief L40 and L44, planner L33, tester L38). By hand (not in `agents.diff`):
```diff
# .claude/agents/deployer.md L45
-Read `.dev.vars` or print secrets; run `wrangler secret put` without a yes; delete D1 databases, R2 buckets or DNS records; `git push --force`.
+Run `wrangler secret put` without a yes; delete D1 databases, R2 buckets or DNS records; `git push --force`.
# .claude/agents/security-auditor.md L28
-Use the `security-review` skill for the diff if one was given. Do not read `.dev.vars` or `.env`.
+Use the `security-review` skill for the diff if one was given.
```
Kept on purpose: every production-yes sentence (no `ask` list exists yet, H1), and `implementer.md` L25.
**Risk:** low. **Effect:** part of the chief's −353 words, plus −12 words in the deployer and auditor; one source per rule.

### B3. Chief playbook for branch procedures (medium)

**Problem.** `chief.md` is the only prompt loaded in every session (2,322 words). About a quarter of it applies only on some branches: the smoke run (UI only, L46), responses before the router (L72), splitting big runs (L68), the deploy steps and after-deploy offers (L37, L80, L90), the team-change steps (L38). Applying the writing-for-agents rule "inline what every branch needs, disclose what only some reach".
**Candidate judged:** "move procedures (briefs template, deploy pipeline, smoke-run rules) into skills that load on demand". Kept as a doc, not a skill. The briefs template stays inline: every pipeline uses it. A doc follows the precedent of `browser-checks.md` (`2026-12-03-token-usage.md` item 6: a model-invoked skill adds its description to every agent's context; a preloaded one costs the same as inline text).
**Diff.** `chief-playbook.candidate.md` (new, sections: Smoke run, Before the router, Big phases, Deploy, Team change; text moved unchanged in meaning). `agents.diff`, `chief.md`: a pointer paragraph after the intro; pipelines 6 and 7 and the smoke-run line point to their sections; L72, L80, L90 and the split sentences of L68 leave `chief.md`.
**Lives in:** `chief.md`, `docs/agents/chief-playbook.md`.
**Risk:** medium. A weak pointer means the chief skips a section. Each pointer sits at the step that needs it and names the section; the retro checks it (see Watch).
**Effect:** `chief.md` −353 words (−15%) on every turn of every session.

## C. Integrations

### C1. Per-role limits on state-changing MCP tools (high, gated on T13)

**Problem.** Subagents get every MCP tool by default (none sets `tools`). Two servers can change production state: `cimelia` is the production endpoint with the user's real inventory (`.mcp.json`; its tools include `adjust_stock`, `archive_item`, `create_*`, `update_item`, `import_*`), and `cloudflare` `execute` runs any Cloudflare API call. `.claude/settings.json` has no `ask` list (H1 open since 12-03), so `CLAUDE.md` L17 prose is the only guard. The `cimelia` tools are loaded in sessions here (they are in this session's tool list) even though `enabledMcpjsonServers` omits `cimelia`, so they come from a local or user entry (R10 §5.2 found such an entry). Retros show only reads in use: `list_locations` by the chief or user (R7 DA11, R9 AC13, R10 DB14), and Cloudflare log reads by the deployer (R9, R10).
**Candidate judged:** "per-role MCP allow-lists". Kept only for state-changing tools; a full server-by-role matrix has no retro evidence (see Rejected).
**Diff.** `agents.diff`, frontmatter of 11 agents (all but the chief): `disallowedTools` gains the 8 cimelia write tools, and `mcp__cloudflare__execute` for all but the deployer. Example:
```diff
 color: yellow
+disallowedTools: mcp__cimelia__adjust_stock, mcp__cimelia__archive_item, mcp__cimelia__create_category, mcp__cimelia__create_item, mcp__cimelia__create_location, mcp__cimelia__import_from_url, mcp__cimelia__import_to_catalog, mcp__cimelia__update_item, mcp__cloudflare__execute
```
README's MCP section states the rule (D3).
**Lives in:** agent frontmatter; README. **Risk:** medium: if `disallowedTools` rejects an unknown MCP name, an agent may fail to load (T13). Apply only after T13 passes. It never widens anything.
**Effect:** no subagent can change the user's inventory or Cloudflare state through MCP, whatever its brief says.

## D. Documentation automation

### D1. Retro inputs and per-pipeline telemetry (medium)

**Problem.** Retros reconstruct from the chief's notes and say so: R1–R4 "I did not see the agents' briefs"; R12 "Verifier reports are not saved to files; their findings come from the chief's brief." Token numbers drove two proposals (`2026-12-03-token-usage.md`; after-3a item 7 from R11 §3, "tester 186k to 201k, designer 157k to 218k, verifier 228k"), but only R11 recorded them. The chief has each agent's tokens and duration in its Agent results (R11 used them).
**Candidate judged:** "per-pipeline telemetry; a skill or template that writes the retro inputs". Kept as two prompt lines: the chief already holds the data, so a skill would only add a description to every context.
**Diff.** `agents.diff`: `chief.md` "Learning loop" item 1; `retro.md` Inputs and Metrics:
```diff
-3. **Metrics:** verifier loops, findings by severity, tests added, user corrections, unplanned work.
+3. **Metrics:** one table: tier; wall-clock from the first brief to the last gate; tokens per agent run and in total, runs over 150k marked; verifier loops; findings by severity; tests added; user corrections; unplanned work. Write "not given" for any number the brief lacks.
```
**Risk:** low (a longer retro brief, ≤ 40 lines per verifier return). **Effect:** token and time trends per pipeline become comparable across retros; future cost proposals cite data, not one session's memory.

### D2. Coverage table skeleton and check (high)

**Problem.** The coverage table is the core of the A9 gate and of the 8-time recurrence (A2), and it is written by hand from the plan. Probe run (this proposal, read-only): `coverage.py check docs/plans/oauth-revoke-tokens.md studio/e2e/oauth-revoke.coverage.md` → 21 criteria, 36 test ids, 0 missing (the first draft reported S2, S3, S6 missing; the table covers them as the range "S1–S6", so ranges are now expanded). Skeleton ids found: 3a plan 19 criteria; domain-switch 28 criteria and 32 test ids; 2b 20 criteria.
**Candidate judged:** "a skill or template that writes the coverage table skeleton". Kept as a script with a pointer in `tester.md` and `chief.md`, not a skill (same reason as D1).
**Diff.** New `docs/agents/tools/coverage.py` = `coverage.py` in the folder. `agents.diff` hunks in `tester.md` Return and `chief.md` Coverage gate (A2).
**Risk:** low; presence-based (A2 risk note). **Effect:** a missing id is caught by a command, by the tester before it returns and by the chief before the verifier.

### D3. Generated team map (medium)

**Problem.** `docs/agents/README.md` is a hand copy of the frontmatter and has drifted: L22 says "Production commands always ask first (`ask` rules in `.claude/settings.json`)", but no `ask` list exists (found 12-03, still true); the MCP list omits `cimelia`; the table has no effort column and does not say that write paths cover only Edit and Write. The chief uses this table to choose brief paths, the root cause behind 4 path errors (R6, R8, R10, R11).
**Candidate judged:** "generated team map kept in sync with frontmatter". Kept.
**Diff.** New `docs/agents/tools/team_map.py` = `team_map.py` in the folder (prints, `--write`, `--check`; run today, its output is the table in `README.candidate.md`). Replace `docs/agents/README.md` with `README.candidate.md`. `agents.diff`, `improver.md` apply step runs `--write` then `--check`.
**Risk:** low. **Effect:** the table cannot drift from the frontmatter; the false `ask` claim is gone.

### D4. Stale proposal status (low)

**Evidence:** R12 §8: `2026-12-04-after-3a.md` still says "proposed, nothing applied", though its rows were applied at 13:20.
```diff
-Status: **proposed, nothing applied.** Source: R11 ...
+Status: **items 1–7 and the `retro.md` part of 9 applied 2026-12-04** ("Apply all from the improver proposal"). Open: 8 is in the hook; 10 is in `CLAUDE.md`. Source: R11 ...
```
(Only the status words change; the rest of the line stays.) Before writing it, I re-check item 8 and 10 against the hook and `CLAUDE.md`.

---

## For you: hook and settings

### H4. Verifier-gate hook (high)
Copy `verifier-gate.candidate.py` to `.claude/hooks/verifier-gate.py`, and add a second entry to `hooks.PreToolUse` in `.claude/settings.json`:
```diff
       {
         "matcher": "Bash",
         "hooks": [ { "type": "command", "command": "python3 -I \"$CLAUDE_PROJECT_DIR\"/.claude/hooks/guard-secrets.py" } ]
-      }
+      },
+      {
+        "matcher": "Agent",
+        "hooks": [ { "type": "command", "command": "python3 -I \"$CLAUDE_PROJECT_DIR\"/.claude/hooks/verifier-gate.py", "timeout": 180 } ]
+      }
```
It acts only when the call starts `verifier` with a `docs/plans/` path in the prompt. Tested here with sample inputs against a scratch copy (no hook installed): non-verifier and plan-less briefs pass; a brief without a table, and a table older than the plan, are blocked with exit 2. Needs D2 first. `unverified`: T12 (matcher name and fields), T15 (timeout). Check after applying: brief a verifier with a plan path and no table; the call must be blocked.

### H5. `ask` for cimelia write tools (low)
Add to the `ask` list of H1 (`2026-12-03-consolidated.md` item 13): `"mcp__cimelia__adjust_stock"`, `"mcp__cimelia__archive_item"`, `"mcp__cimelia__create_category"`, `"mcp__cimelia__create_item"`, `"mcp__cimelia__create_location"`, `"mcp__cimelia__import_from_url"`, `"mcp__cimelia__import_to_catalog"`, `"mcp__cimelia__update_item"`. This covers the main session, which C1 does not. `unverified`: the rule form for single MCP tools (T11 family).

## Needs the user directly (`CLAUDE.md`)

### U1. Probe rule points to the ledger (L16)
```diff
-... The chief gets each `unverified` claim probed (usually by `tester`) before code that depends on it is written.
+... The chief gets each `unverified` claim probed (usually by `tester`) before code that depends on it is written. A claim about a tool, CLI, client or MCP server that more than one plan or prompt relies on has a row in `docs/plans/probes.md`.
```
If you apply C1 of `2026-12-04-consolidated.md` (the wider probe rule) first, I rebase this sentence onto it in a new round.

### U2. cimelia write tools are production actions (L17)
```diff
-- Production actions (`pnpm run deploy`, `db:migrate:remote`, `wrangler secret`, `git push`, anything in Cloudflare that changes state) need the user's explicit yes in chat, every time.
+- Production actions (`pnpm run deploy`, `db:migrate:remote`, `wrangler secret`, `git push`, anything in Cloudflare that changes state, a cimelia MCP tool that changes data) need the user's explicit yes in chat, every time.
```

## Needs probing

Each is `unverified`; none was checked against the Claude Code docs in this round. Rows T12–T15 seed the ledger.
| ID | Claim | Who probes, how | Blocks |
|---|---|---|---|
| T12 | A PreToolUse hook sees the subagent tool under matcher `Agent` (not `Task`), with `subagent_type` and `prompt` in `tool_input`; exit 2 blocks the call and returns stderr to the chief | researcher: quote the hooks docs; then the user runs H4's check | H4 |
| T13 | Frontmatter `disallowedTools` accepts MCP tool names; an unknown name does not stop the agent from loading; the subagent then cannot call the tool | researcher (docs), then a one-off probe agent in a session where the user allows it | C1 |
| T14 | Agent frontmatter is not sent to the model as prompt text | researcher (docs) | the size table only |
| T15 | A hook may run for ~1 vitest file; the `timeout` field (seconds) applies | researcher (docs) | H4 |
| T11 | Permission rules match `*` like `fnmatch`, and a single MCP tool can be named as `mcp__server__tool` | researcher (docs) | H1, H5 |
| — | `coverage.py` reads every live plan's ids: probed on 4 plans here; prose Tests sections give no test ids by design | tester on the next plan | none |

## Rejected candidates

- **A pipeline per risk tier.** No retro shows a wrong pipeline choice except the bug-without-plan case, already adopted (12-02). Kept as one tier table (A1).
- **A hook for writes outside path prefixes, Bash included.** `restrict-paths.sh` already blocks Edit and Write; Bash writes cannot be parsed reliably (the secrets hook needed 83 cases for one word). The one Bash breach (R7 §5.4b) came from scratch copies, now banned, and R12 held. Revisit if a Bash write outside prefixes recurs.
- **A hook that checks brief paths.** Rejected in `2026-12-04-consolidated.md`; nothing new. The generated table (D3) addresses the cause.
- **Chief procedures as skills.** A doc behind a pointer (B3), per the token-usage precedent; the briefs template stays inline because every pipeline uses it.
- **Workers observability feeding the bug pipeline.** None of the 12 retros' bugs came from production; the deployer already reads logs (`deployer.md` Logs). Revisit at the first user-reported production bug.
- **The cimelia MCP server in smoke runs.** It points at production with the user's data; local smoke runs use the dev server, and MCP tools are tested through the service layer. Reads in after-deploy rows are already the rule (L27).
- **A rule to treat MCP output as untrusted data.** No incident; the harness already treats tool output as data, so the line would be a no-op. Imported shop text is already in `security-auditor.md` item 5.
- **A full MCP server-by-role matrix.** Only state-changing tools carry risk (C1); restricting read-only servers adds frontmatter with no evidence.
- **A plan index.** No retro names finding a plan as a cost; the planner already archives finished parts.
- **R12 candidate 2 (a fix brief names the whole class).** Seen once; watch it.

## Watch next retro
- Did the chief read the playbook section at each branch (B3)? Did any verifier loop start without `coverage.py check` passing (A2)?
- Do retros now carry tokens and wall-clock (D1)? Is a ledger row's "Used in" list complete when a claim is refuted (A3)?

## `lessons.md` rows on apply
B1 replaces the file, and its candidate already holds L20 (A2). After apply I add: `A3 | Tool claims cross plans in docs/plans/probes.md` into L9 (already worded), `C1 | Subagents never call state-changing MCP tools | agent frontmatter | disallowedTools | none`, `D1–D3 | Retro telemetry; coverage.py; generated team map | retro.md, chief.md, tester.md, improver.md | scripts | 2027-01-04`.
