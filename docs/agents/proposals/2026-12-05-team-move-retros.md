# Proposal 2026-12-05: lessons from the team-move retros

Status: applied 2026-12-05 (H config parts by the implementer; U1 with the user). Approved by the user's "apply all". Phase `apply` (playbook §Team change).

Sources:
- **S6** = `docs/retro/2026-12-05-team-into-studio-step6.md` (§5 rework, §6 candidates 1–8, §7).
- **S79** = `docs/retro/2026-12-05-team-into-studio-steps7-9.md` (§5 rework, §6 candidates 1–8, §7 Recurring). Propose is due under the count rule's third clause: wrong path in a brief (third time) and the secrets-name verification grep (4 times).
- **Smoke** = `e2e/team-into-studio.smoke.md` §Findings F3, F5 (remaining gap), F6; MS15 (2).
- **M1** = security finding, `docs/deploy/2026-12-04-team-into-studio-pr-body.md` line 88. Treated as `unverified`.

**Approve by id**, for example "apply A1–A12 and T1–T3 of 2026-12-05-team-move-retros". Ids are stable.
- **A** (agent prompts, playbook) and **T** (team tools in `docs/agents/`): the improver applies them on your quoted words.
- **H** (settings, hooks, `.mcp.json`): you apply the config part. Each H item also has a test part in `docs/agents/tools/test_team_hooks.py` that the improver applies **in the same change**, because MH11 and MH12 compare the committed config exactly, and CI goes red if only one half lands.
- **P** (rows in `docs/plans/probes.md`): a record only. The planner added T28–T30 in probes.md rev 5. Nothing is left to approve.
- **U** (`CLAUDE.md`): under "Needs the user directly".

Checked against `lessons.md`: no row is past its "Review by" date (all are 2027-01-04 or "none"), so nothing is proposed for removal. A4 rewrites an existing `chief.md` sentence in place, and S6-7 is dropped as a duplicate.

---

## Recurring problems first

### A1. The chief copies the plan's "who writes where" row into the brief
- **Problem.** The step 7 brief sent the PR body to the worktree, but plan §3.9 puts that write in the brand folder. The path was inside the deployer's prefixes, so `restrict-paths.sh` let it through and L12 held on its letter. The result was 2 verifier loops (loop 2 and 3 majors), 2 files the user moved by hand and the 3-loop stop. This is the third time a brief named a wrong path (R6, R8, now this). Evidence: S79 §5.1, §5.2, §6.1, §6.8, §7 first bullet; S6 §5.1.
- **Target:** `.claude/agents/chief.md` line 61 (Briefs, Scope).
```diff
- ... Work outside its prefixes goes to an agent whose prefixes cover it, or to the user.
+ ... Work outside its prefixes goes to an agent whose prefixes cover it, or to the user. When the plan has a "who writes where" table (a migration with a source folder and a worktree), copy the step's row into the brief and check each path you name against it: a file that a later step copies in is written where that step copies from. Say when an output file gets committed, and write paths in it as `$SCRATCH`, `<brand folder>` or `$TMPDIR`, never the real ones.
```
- **Lessons:** amends L12 (adds "and in the right tree") and L1 (placeholders in committed outputs, see A5).
- **Expected effect:** the location error is caught at brief time, before any verifier loop.

### A2. Plans that write in two trees have a "who writes where" table with a row for every writer
- **Problem.** Plan §3.9 had no row for the retro, so the step 6 retro and the steps 7–9 retro were both written in the worktree, and someone had to decide where they go. Evidence: S79 §5.2, §6.1, §6.8, §8.
- **Target:** `.claude/agents/planner.md` line 36 (Steps, hand-off bullet).
```diff
-   - A step that hands work to another agent names the hand-off file, under the write prefixes of both agents (the `restrict-paths.sh` line in each frontmatter), for example `docs/design/<slug>-handoff.md` from designer to implementer.
+   - A step that hands work to another agent names the hand-off file, under the write prefixes of both agents (the `restrict-paths.sh` line in each frontmatter), for example `docs/design/<slug>-handoff.md` from designer to implementer.
+   - A plan whose steps write in more than one tree (a source folder and a worktree, the main checkout and a worktree) has a "who writes where" table: one row for every agent that writes during the plan, including the retro and any notes the verifier or tester leave behind, with the tree and the step that commits or copies the file.
```
- **Lessons:** L12.
- **Expected effect:** the chief has a row to copy into each brief (A1). The retro has a home before the first retro of a move.

### A3. The verifier checks the hand-off and reports every finding in loop 1
- **Problem.** The verifier judged the body's content and missed its location in loops 1 and 2. It found one new major per loop, and said itself that it should have caught the location in loop 1. Evidence: S79 §5.3, §6.2, §7 second bullet.
- **Target:** `.claude/agents/verifier.md`, a new bullet after line 26 (`sweep`), and one sentence after line 40.
```diff
    - sweep: when the brief quotes an old form, rerun its greps. A hit not marked kept is a major finding.
+   - hand-off: each file the step produces sits where the plan's "who writes where" row (or the brief) puts it, and the next step's gate accepts it there. Read that gate's code, or run it read-only if it has a read-only mode.
@@
  FAIL if any blocker or major finding exists, or any check or criterion fails. Do not pass work "with notes" when it has a major problem.
+ List every finding you can see in this loop, so that the next loop re-checks fixes instead of opening new ground.
```
- **Lessons:** L12 (hand-off), L18 (verifier loops).
- **Expected effect:** one loop fewer per hand-off error. Here it would have saved loop 3.

### A4. Absence of a secrets-file name is shown by reading and `leak_check.py`, never by a search for the names
- **Problem.** Briefs asked agents to quote a line that lists the secrets patterns (step 6) or to prove that an output "holds no secrets-file name" (step 7). Each agent searched for the names, and `guard-secrets.py` blocked it. That happened 4 times across the two retros (tester, deployer, verifier, and the retro's own check). Every agent stopped correctly, so the cost was one lost call each. The step 6 candidate was not adopted, and the exposure came back in another form. Evidence: S6 §5.2, §6.2; S79 §5.4, §6.4, §7 fourth bullet.
- **Target 1:** `.claude/agents/chief.md` line 66 (rewritten in place).
```diff
- Never ask an agent to check, show or confirm a secrets file by name, even to verify a cleanup. Ask for the outcome instead, shown with `python3 -I docs/agents/tools/leak_check.py` (`--gone <scratch dir>` for a deleted copy, `--repo <checkout>` for nothing secret in what git would commit).
+ Never ask an agent to check, show or confirm a secrets file by name, even to verify a cleanup, to quote a line that lists the secrets patterns, or to prove that an output names none. Ask for the outcome instead, shown with `python3 -I docs/agents/tools/leak_check.py` (`--gone <scratch dir>` for a deleted copy, `--repo <checkout>` for nothing secret in what git would commit). Write a hygiene criterion as "checked by reading the file and by `leak_check.py`". To point at a pattern list, give the file and describe it in plain words.
```
- **Target 2:** `.claude/agents/deployer.md` line 46.
```diff
- To show a run left nothing secret behind, use `python3 -I docs/agents/tools/leak_check.py --repo <checkout>` or `--gone <dir>`.
+ To show a run left nothing secret behind, use `python3 -I docs/agents/tools/leak_check.py --repo <checkout>` or `--gone <dir>`. To show that a body or record names no secrets file, read it and run the same check. The hook blocks any search for the names.
```
- **Target 3:** `.claude/agents/verifier.md` line 27 (the hygiene bullet; it also carries A9).
```diff
-    - repo hygiene: `git grep -n '/Users/'` finds nothing new, no cookies or tokens in committed files, and no images or other binary files in the diff unless the plan asks for them;
+    - repo hygiene: `git grep -n '/Users/'` finds nothing new, no cookies or tokens in committed files, and no images or other binary files in the diff unless the plan asks for them (`git diff --numstat <base>...HEAD` shows a binary file as `-	-`). To show that an output names no secrets file, read it and run `python3 -I docs/agents/tools/leak_check.py --repo .`; the hook blocks a search for the names;
```
- **Lessons:** amends L2: "…never asks agents to check secrets files by name, to quote the pattern list, or to prove absence by a search; absence is shown by reading and `leak_check.py`". Lives in: add `deployer.md` and `verifier.md`. Enforced by: `guard-secrets.py` (it blocks the search, so the rule saves the lost call). Review by: 2027-01-05.
- **Expected effect:** no blocked verification greps, and no hygiene criterion without a stated way to check it.

### A5. The tester scrubs the run log before it reports
- **Problem.** Verifier A loop 1 failed on real home, TMPDIR and session paths in the committed run log. The paths came from the chief's briefs, and the tester copied them. L1 is checked only at the gate, so each time a verifier loop is spent. This is the second time (phase 2a retro, step 6). Steps 7–9 held, but only because the brief used `$SCRATCH` by hand. Evidence: S6 §5.1, §6.1, §7 first bullet; S79 §7 fifth bullet.
- **Target:** `.claude/agents/tester.md` line 29 (Smoke mode), appended at the end of the bullet. The chief half is in A1.
```diff
- ... Return only when every row in the brief has an entry. Your return names the log section and lists failed rows, console errors and failed requests.
+ ... Return only when every row in the brief has an entry. Your return names the log section and lists failed rows, console errors and failed requests. The run log gets committed: write paths in it relative to the repo or as `$SCRATCH`, `<brand folder>`, `$TMPDIR`. Before you return, run `grep -nE '/Users/|/private/|/var/folders/' <log>` and replace every hit.
```
- **Lessons:** amends L1: add "committed outputs (run logs, tables, bodies) use `$SCRATCH`, `<brand folder>`, `$TMPDIR`; the tester greps its log before it returns". Review by: 2027-01-05.
- **Expected effect:** path findings are fixed by the agent that made them, and no verifier loop is spent on them.

### A10. Commands the user pastes are short, exact and checked
- **Problem.** Pasted lines wrapped and failed 3 times (MS1 at step 6, two `mv` lines at step 7). The chief's glob `docs/deploy/*pr-body.md` moved a second, tracked file, which cost one restore run. Evidence: S6 §5.7; S79 §5.5, §5.6, §6.3, §7 third bullet.
- **Target:** `.claude/agents/chief.md` line 97 (Reporting), appended.
```diff
  Keep the user updated in short lines (which step, which agent). End with: what changed (files), what was verified and how, what is not done, and the next decision for the user. Answer in the user's language.
+ A command you give the user to paste fits on one line of about 70 characters and names exact files. Give a `cd` line first, then paths relative to it. If a pattern is the only way, run `ls <pattern>` yourself first and show the matches and their count.
```
- **Lessons:** new row **L36** (Team process): "Commands for the user to paste: one short line, exact files, `cd` first; a pattern is shown with its `ls` matches first". Lives in `chief.md`. Enforced by: prompt. Review by: 2027-01-05.
- **Expected effect:** no wrapped pastes and no surprise matches.

---

## Other candidates

### A6. One owner for finding numbers in a run log
- **Problem.** The chief and the tester both numbered findings from F1 in the same log, so the numbers clashed and had to be renumbered. Evidence: S6 §5.3, §6.3.
- **Target 1:** `.claude/agents/tester.md` line 29 (Smoke mode), appended after A5's sentence.
```diff
+ You number the findings in the log F1, F2, …; findings the chief adds are C1, C2, …, and both series keep their numbers.
```
- **Target 2:** `docs/agents/chief-playbook.md` line 6 (§Smoke run), appended.
```diff
+ Findings you add to a run log are numbered C1, C2, …; F-numbers belong to the tester.
```
- **Lessons:** amends L19 ("…; the tester numbers findings F1…, the chief C1…").
- **Expected effect:** findings are never renumbered, so the numbers cited in other files stay valid.

### A7. Changes to the team's own guards are risk-area
- **Problem.** The move shipped the secrets hook, the path hook and the project `.mcp.json` at tier local. The audit was added only after verifier A asked for it, so M1 came late. Evidence: S6 §5.4, §6.4.
- **Target 1:** `.claude/agents/chief.md` line 37 (tier table).
```diff
- | **risk area** | auth and the OAuth provider, the MCP endpoint and tools, the URL import (SSRF), R2, user-data queries, secrets | a plan, also for a bug; `security-auditor` after the verifier; no lowered effort |
+ | **risk area** | auth and the OAuth provider, the MCP endpoint and tools, the URL import (SSRF), R2, user-data queries, secrets, the team's guards (`.claude/settings.json`, `.claude/hooks/*`, `.mcp.json`) | a plan, also for a bug; `security-auditor` after the verifier; no lowered effort |
```
- **Target 2:** `.claude/agents/verifier.md` line 29.
```diff
- 7. If the change is in a risk area (the tier table in `chief.md`: auth and OAuth, MCP, the URL import, R2, user-data queries, secrets), say that the `security-auditor` should also run.
+ 7. If the change is in a risk area (the tier table in `chief.md`: auth and OAuth, MCP, the URL import, R2, user-data queries, secrets, the team's guards), say that the `security-auditor` should also run.
```
- **Lessons:** amends L8 ("…; the team's guards are a risk area"). Lives in: add `verifier.md`.
- **Expected effect:** H1 to H3 below get an audit by tier, without anyone having to ask for one.

### A8. Harness behaviour counts as a tool claim, with examples
- **Problem.** The plan relied on three things without a probe: that `/agents` lists the agents (F2, refuted), that `git status` sees the main checkout fully (F1), and that the `deny` globs reach a sibling folder (M1). The rule exists (L9, `planner.md` line 40), but the plan did not treat these three as tool claims. Evidence: S6 §5.6, §6.5.
- **Target:** `.claude/agents/planner.md` line 40.
```diff
- ... A claim about a tool, CLI, client, MCP server or Claude Code cites its row in `docs/plans/probes.md`; add the row if it is missing.
+ ... A claim about a tool, CLI, client, MCP server or Claude Code (a slash command exists, `git status` shows a file, a permission glob reaches a folder) cites its row in `docs/plans/probes.md`; add the row if it is missing.
```
- **Lessons:** amends L9 (Lives in is unchanged). U1 widens the `CLAUDE.md` half.
- **Expected effect:** the planner sees harness behaviour as a claim that needs a probe.

### A9. A binary file in the diff is visible to the verifier by command
- **Problem.** K1 committed a `.pyc` that embeds a home path (F5), which forced a history rewrite. The verifier rule "no binary files" exists but names no command for it. Evidence: S6 §5.5, §6.6; Smoke F5.
- **Target:** the `numstat` part of A4 target 3 (the same line of `verifier.md`).
- **Implementer half of S6-6: dropped.** K3 added `__pycache__/` and `*.pyc` to `.gitignore`, which now prevents this case. A binary check in the verifier's hygiene line covers the rest.
- **Lessons:** amends L1 (repo hygiene: "no binaries, shown by `git diff --numstat`"). Enforced by: add `.gitignore` (`*.pyc`).
- **Expected effect:** the next binary file is a verifier finding before the push.

### A11. Bodies that go to GitHub cite a source for each result
- **Problem.** The PR body carried "F1 is not a blocker" with no decision behind it (loop 1 major), plus four minors of the same kind. Separately, `gh pr view --json files` returned exactly 100 entries, very likely a cap. Evidence: S79 §5.7, §5.8, §6.5, §6.7.
- **Target:** `.claude/agents/deployer.md` line 45 (Runbooks and records), appended.
```diff
  When a fact a runbook or record states is refuted, sweep for the old form (...) and list every hit as fixed or kept (reason).
+ In a PR body, or anything else that goes to GitHub, each result and each "not a blocker" cites its source: a run log row, a deploy record line, or the user's decision with its date and the file it is written in. Count a PR's files with `git diff --name-only <base>...<head>`, not `gh pr view --json files` (probes.md T29).
```
- **Chief half of S79-5: dropped.** `chief.md` line 60 already asks Inputs to list "decisions already made".
- **Lessons:** new row **L37** (Deploy): "GitHub-visible results cite their source; file counts come from `git diff`". Lives in `deployer.md`. Enforced by: prompt. Review by: 2027-01-05.
- **Expected effect:** a body has no uncited claims, so the verifier's first loop judges facts, not missing sources.

### A12. Subagents never call the `cimelia-preview` write tools (F3)
- **Problem.** No agent's `disallowedTools` lists the 8 `mcp__cimelia-preview__*` write tools, so every specialist can write staging data. Confirmed again on 2026-12-05: a researcher held all 8. L34 covers only the `cimelia` prefix. The user decided this is an improver task after the move. Evidence: Smoke F3, MS15 (2).
- **Target 1:** the 11 subagent files in `.claude/agents/` (all but `chief.md`). In each file, the text `mcp__cimelia__update_item` occurs once, on the `disallowedTools:` line. Replace it with:
```diff
- mcp__cimelia__update_item
+ mcp__cimelia__update_item, mcp__cimelia-preview__adjust_stock, mcp__cimelia-preview__archive_item, mcp__cimelia-preview__create_category, mcp__cimelia-preview__create_item, mcp__cimelia-preview__create_location, mcp__cimelia-preview__import_from_url, mcp__cimelia-preview__import_to_catalog, mcp__cimelia-preview__update_item
```
- **Target 2:** `docs/agents/tools/test_team_hooks.py` (MH13), so CI holds the rule.
```diff
  CIMELIA_WRITES = ["mcp__cimelia__" + t for t in (
      "adjust_stock", "archive_item", "create_category", "create_item", "create_location",
      "import_from_url", "import_to_catalog", "update_item")]
+ PREVIEW_WRITES = [w.replace("mcp__cimelia__", "mcp__cimelia-preview__") for w in CIMELIA_WRITES]
@@ test_mh13_agents
                  if name != "chief":
-                     self.assertLessEqual(set(CIMELIA_WRITES), denied)
+                     self.assertLessEqual(set(CIMELIA_WRITES + PREVIEW_WRITES), denied)
```
- Then `team_map.py --write` and `--check`.
- **Open risk:** T13 (does an unknown name in `disallowedTools` break agent loading, for example in a session where `cimelia-preview` is not enabled?) is still pending. The `cimelia` names already carry the same risk, so this adds no new kind of risk.
- **Lessons:** amends L34 ("…the 8 write tools of `cimelia` and `cimelia-preview` for all 11…"). Enforced by: add "MH13 in CI".
- **Expected effect:** staging data changes only from the main session, which H3 puts behind a prompt.

### T1. The `guard-secrets` cases run in CI (S6-8, second half)
- **Problem.** The secrets hook has 83 cases (`docs/agents/proposals/2026-12-04-after-3a/test_guard_secrets.py`), but CI does not run them, so the hook can regress silently. Evidence: S6 §6.8 (an auditor minor). Run today: `python3 -I docs/agents/proposals/2026-12-04-after-3a/test_guard_secrets.py .claude/hooks/guard-secrets.py` prints `83/83 as expected`, exit 0.
- **Target:** `docs/agents/tools/test_team_hooks.py`. CI already runs this file in "Team checks", so `ci.yml` does not change.
```diff
- docs/plans/move-team-into-studio.md §6.2, MH1-MH15).
+ docs/plans/move-team-into-studio.md §6.2, MH1-MH15; MH16 from proposal 2026-12-05-team-move-retros T1).
@@
  COVERAGE = os.path.join(ROOT, "docs", "agents", "tools", "coverage.py")
+ GUARD_CASES = os.path.join(ROOT, "docs", "agents", "proposals", "2026-12-04-after-3a", "test_guard_secrets.py")
@@ class ShippedConfig, after test_mh15_workflows
+     def test_mh16_guard_secrets_cases(self):
+         r = subprocess.run([sys.executable, "-I", GUARD_CASES, os.path.join(HOOKS, "guard-secrets.py")],
+                            cwd=ROOT, capture_output=True, text=True)
+         self.assertEqual(r.returncode, 0, r.stdout[-2000:] + r.stderr)
+         self.assertRegex(r.stdout.rstrip().splitlines()[-1], r"^(\d+)/\1 as expected$")
```
- **Lessons:** amends L33 ("…; the secrets hook's cases run in CI (MH16)"). Enforced by: CI Team checks.
- **Expected effect:** a change to `guard-secrets.py` that breaks a case turns CI red, and so blocks a deploy.

### T2. The move tool skips `__pycache__` and `*.pyc` (F5 remaining gap)
- **Problem.** `move_team.py` line 73 `SKIP` still copies `__pycache__/`. Git ignores it now, but the tool and its MU2 test do not know that. Evidence: Smoke F5 "Remaining gap".
- **Target 1:** `docs/agents/proposals/2026-12-04-team-into-studio/move_team.py` line 73. `skipped()` already applies to folder names in the walk (lines 327–331).
```diff
- SKIP = [".dev.vars*", ".env*", ".DS_Store"]  # the rsync excludes of CLAUDE.md, plus Finder files
+ SKIP = [".dev.vars*", ".env*", ".DS_Store", "__pycache__", "*.pyc"]  # the rsync excludes of CLAUDE.md, Finder files, Python caches (F5)
```
- **Target 2:** `test_move_team.py`, `test_mu2_skip_list`.
```diff
-         for p in (".dev.vars*", ".env*", ".DS_Store"):
+         for p in (".dev.vars*", ".env*", ".DS_Store", "__pycache__", "*.pyc"):
              self.assertIn(p, mt.SKIP)
          put(self.brand, "docs/agents/x.skipme", "skip me")
+         put(self.brand, "docs/agents/tools/__pycache__/x.cpython-314.pyc", "bytes")
+         put(self.brand, "docs/agents/tools/y.pyc", "bytes")
@@
          self.assertFalse(os.path.exists(os.path.join(self.repo, "docs/.DS_Store")))
+         self.assertFalse(os.path.exists(os.path.join(self.repo, "docs/agents/tools/__pycache__")))
+         self.assertFalse(os.path.exists(os.path.join(self.repo, "docs/agents/tools/y.pyc")))
```
- **Lessons:** folded into L1 (see A9). No new row.
- **Expected effect:** if step 10 or a rollback reruns `apply copy`, no cache file reaches the repo.

### T3. Red records for the team tool tests (F6)
- **Problem.** `test_team_hooks.py` is a CI gate, but no red run or mutation record exists for it, or for `test_move_team.py`. One partial record does exist: in `docs/agents/proposals/2026-12-04-team-into-studio.md` (Test results), `test_team_hooks.py` FAILED against the old brand config (failures=10, errors=1). That shows the config tests can tell old from new, but not that the hook tests catch a broken hook. Evidence: Smoke F6.
- **Change (mutation checks at apply, run by the `implementer` in place, in a step when no other agent is running; no copy of `studio/`, per `chief.md` line 68 and L16):**
  1. After T1, T2 and A12 are applied, the chief briefs the `implementer` for one mutation step.
  2. Make each mutation in turn with Edit. Run the named test, record that it fails, then restore the exact line with Edit and show `git diff -- <file>` matching what it was before:
     - (a) `move_team.py`: remove `"__pycache__"` from `SKIP`, then run `python3 -I docs/agents/proposals/2026-12-04-team-into-studio/test_move_team.py`. Expected: MU2 fails.
     - (b) `.claude/hooks/restrict-paths.sh`: add `exit 0` as the first command, then run `python3 -I docs/agents/tools/test_team_hooks.py`. Expected: the blocking cases of MH2–MH4 fail.
     - (c) `.claude/hooks/verifier-gate.py`: add `sys.exit(0)` as the first statement after the imports, then run the same test. Expected: MH8 and MH9 fail.
     - (d) `.claude/hooks/guard-secrets.py`: add `sys.exit(0)` in the same place, then run the same test. Expected: MH16 fails.
     The guard-secrets hook stays live in the session during (d), because Claude Code loads it from `settings.json` at each Bash call. So (d) is the last mutation, and it is restored before any other command.
  3. The implementer returns each mutation, the failing test names and the restore diffs. On apply, the improver writes them into this proposal under "Apply record" and adds a row in `lessons-log.md`.
  4. The hook mutations (b) to (d) touch `.claude/hooks/*`, so they need the user's own yes for that step, just like H1.
- **Lessons:** amends L33 ("team tool tests have a red record, kept in their proposal").
- **Expected effect:** the CI gate is known to fail when a hook breaks.

---

## For you to apply (settings, hooks, `.mcp.json`)

Apply the config part of each item. Then the improver applies the test part, before anything is committed. Each H item is a change to the team's guards, so A7 makes it risk-area, with a `security-auditor` run.

### H1. A path guard for file tools, whatever the folder (M1)
- **Problem (unverified).** The `deny` rules `Read(**/.dev.vars)` and the rest may be read relative to the session's folder, so they may not cover a sibling folder such as `../.worktrees/<wt>/` from a session started in `studio/` (M1, PR body line 88). `guard-secrets.py` checks only Bash. The fix below works whichever way T28 comes out, because it checks the absolute path the tool receives. The current `deny` rules stay as they are.
- **Config part.** New file `.claude/hooks/guard-secret-paths.py` (an **untested candidate**: my write prefixes do not reach `.claude/hooks/`, and the brief allowed one file):
```python
#!/usr/bin/env python3
"""Blocks file tools on secrets files in any folder (proposal 2026-12-05-team-move-retros H1).
The settings `deny` globs may not reach folders beside the project (probes.md T28)."""
import fnmatch
import json
import sys

PATTERNS = (".dev.vars*", ".env*")


def bad(path):
    return any(fnmatch.fnmatch(part, p) for part in path.replace("\\", "/").split("/") for p in PATTERNS)


data = json.load(sys.stdin) or {}
ti = data.get("tool_input") or {}
keys = ["file_path", "notebook_path", "path", "glob"]
if data.get("tool_name") == "Glob":
    keys.append("pattern")  # a file glob; Grep's `pattern` is a content regex (`process.env`) and is not checked
if any(isinstance(ti.get(k), str) and bad(ti[k]) for k in keys):
    print("Blocked: secrets files are off limits (CLAUDE.md). Stop and report what you needed.", file=sys.stderr)
    sys.exit(2)
```
  `unverified`: the hook relies on PreToolUse input carrying `tool_name` and on exit 2 blocking the call. The other team hooks rely on the same input shape, but this claim has no probe row of its own. MH17 and one live blocked Read close it. Closed 2026-12-05: see Apply record.
- `.claude/settings.json`, `hooks.PreToolUse`, a new entry after the `Bash` entry:
```diff
        {
          "matcher": "Bash",
          ...
        },
+       {
+         "matcher": "Read|Edit|Write|MultiEdit|NotebookEdit|Grep|Glob",
+         "hooks": [
+           {
+             "type": "command",
+             "command": "python3 -I \"$CLAUDE_PROJECT_DIR\"/.claude/hooks/guard-secret-paths.py"
+           }
+         ]
+       },
        {
          "matcher": "Agent",
```
- **Test part (improver):** `test_team_hooks.py` MH11 adds the expected entry. A new MH17 pipes `{"tool_name": ..., "tool_input": ...}` to the hook and checks the results. Blocked: `{"file_path": "/x/.worktrees/w/.dev.vars"}`, `{"file_path": "../a/.env.local"}`, Glob `{"pattern": "**/.env*"}`, Grep `{"pattern": "x", "path": "../w/.dev.vars"}`. Allowed (near misses): `{"file_path": "app/env.ts"}`, `{"file_path": "docs/dev.vars.md"}`, Grep `{"pattern": "process.env"}`, Glob `{"pattern": "**/*.ts"}`. The test strings are built by concatenation, as in the hook tests.
- **Departures in the shipped fix (verifier loop 1 on the apply):** the hook differs from the candidate above in three ways (findings 1–3). Each has MH17 regression cases, written before the fix: 5 subtests failed against the old hook (2 template, 2 upper-case, 1 bad JSON).
  - Finding 1: any path part ending in `.example` is skipped. This is looser than `guard-secrets.py`, which skips only the two exact template names. The tracked secrets template is one that agents edit.
  - Finding 2: the match ignores case, because macOS disks are case-insensitive.
  - Finding 3: malformed JSON on stdin is blocked (exit 2, fail closed).
  - Finding 5 (a test change, not a hook change): MH17 also has blocked cases for Edit and Write (`file_path`), NotebookEdit (`notebook_path`) and Grep's `glob`.
- **Limits (finding 3), for the `security-auditor` to judge next:**
  - The hook checks only the argument strings, never the results. A wide Glob can still list secrets-file names.
  - Grep over hidden files is `unverified`.
  - MCP tools that read local files are not in the matcher: `mcp__playwright__browser_file_upload`, `mcp__claude-artifacts__publish_files`, and claude-in-chrome `file_upload` and `upload_image`.
- **Security fixes after the `security-auditor` run (no blocker, 3 majors).** As before, the MH17 regression cases came first and were red against the hook (9 subtests), and the implementer fixes the hook after them:
  - Audit finding 2 (major): Grep's `glob` is reverse-matched. Sample secrets names are tested against the glob's last part, so `*`, `*.vars` and `.e?v*` are blocked, and any glob with `{` is blocked. `*.ts` is still allowed. Glob's own `pattern` stays forward-only, because the auditor accepts that it can list names.
  - Audit finding 3 (major): names are case-folded, so `ſ` (U+017F) counts as `s`.
  - Audit finding 4 (minor): the path is resolved with `os.path.realpath`, so a harmless-named symlink to a secrets file is blocked.
  - Audit finding 5 (minor): input of the wrong shape is blocked (fail closed): a top-level `[]`, and a path key that is not a string.
  - Audit finding 1 (major) is H4.
- **Later (not in this apply):**
  - Audit finding 6: the pins in H2 do not pin their transitive deps. Re-review by 2027-01-05.
  - `mcp__claude-artifacts__publish_files` and claude-in-chrome `file_upload` and `upload_image` stay outside the matcher. None of them is auto-allowed, so each call is still asked.
  - (c) The `.example` skip is looser than `guard-secrets.py`'s. Align the two hooks in a later item.
- **Lessons:** L1, Enforced by: add `guard-secret-paths.py` (MH17).

### H2. Pin the `@latest` MCP servers (S6-8, first half)
- **Problem.** `.mcp.json` runs `shadcn@latest` and `@playwright/mcp@latest` through `npx`, so every session runs whatever version is newest. An auditor minor. Evidence: S6 §6.8.
- **Config part:** `.mcp.json`. `4.23.1` is the version in `pnpm-lock.yaml` line 3921. `0.0.86` is the version in the local npx cache on 2026-12-05. You may choose a newer version: the point is to name one.
```diff
-      "args": ["shadcn@latest", "mcp"]
+      "args": ["shadcn@4.23.1", "mcp"]
@@
-      "args": ["-y", "@playwright/mcp@latest", "--headless", "--isolated"]
+      "args": ["-y", "@playwright/mcp@0.0.86", "--headless", "--isolated"]
```
- `unverified`: whether a changed `args` asks for project MCP approval again. After the change, run `claude mcp list` in `studio/` and check that both servers show Connected.
- **Checked 2026-12-05 18:33:** the chief ran `claude mcp list` in `studio/`. `shadcn@4.23.1` and `@playwright/mcp@0.0.86` both showed Connected, and the chief saw no re-approval prompt.
- **Test part (improver):** MH12 adds:
```diff
+         for name, s in servers.items():
+             self.assertFalse(any(str(a).endswith("@latest") for a in s.get("args", [])), name)
```
- **Lessons:** amends L14 ("…; MCP servers in `.mcp.json` name a version (MH12)").

### H3. A prompt before the main session writes staging data (F3, the main-session half)
- **Problem.** A12 covers the subagents, but the chief runs as the main session and has no `ask` rule for the `cimelia-preview` write tools. Evidence: Smoke F3.
- **Config part:** `.claude/settings.json` `permissions.ask`: add the 8 `mcp__cimelia-preview__*` write tools (the names in A12) after the 8 `mcp__cimelia__*` ones.
- **Test part (improver):** MH11 `self.assertEqual(p["ask"], CIMELIA_WRITES + PREVIEW_WRITES)`.
- **Lessons:** L34 (Enforced by: add "settings `ask`").
- **Optional.** If staging writes from the main session should stay prompt-free, skip H3. A12 still holds for subagents.

---

### H4. Playwright's risky tools are asked in the main session and denied to subagents (audit finding 1)
- **Problem.** `mcp__playwright__browser_run_code_unsafe` runs code, and `mcp__playwright__browser_file_upload` reads local files. Both sit under the `allow` rule `mcp__playwright__*`, so any agent can call them without a prompt.
- **Decision.** The user chose "Ask instead of deny" in chat on 2026-12-05.
- **Config part (implementer):** add both tools to `.claude/settings.json` `permissions.ask`, after the 16 `cimelia` and `cimelia-preview` write tools. `allow` keeps `mcp__playwright__*`. `unverified`: whether an `ask` rule overrides a wider `allow` rule in Claude Code. The planner adds a probe row for it.
- **Revised 2026-12-05.** The user first chose "Ask instead of deny", before seeing that the browser checks depend on `browser_run_code_unsafe` (`docs/agents/browser-checks.md`, `e2e/designer-login.js`). After seeing that cost, the user chose "Split by need (Recommended)".
- **Agent part (improver, applied):**
  - `browser_file_upload` is in `disallowedTools` of all 11 subagents.
  - `browser_run_code_unsafe` is in `disallowedTools` of 8 subagents. The 3 browser workers (tester, designer, verifier) keep it.
  - Main-session `ask` keeps both tools. (Superseded by the third revision below.)
- **Revised again 2026-12-05.** `permissions.ask` may apply to subagents too (`unverified`, `docs/plans/probes.md` T36). If it does, then with run-code in `ask`, every browser call by the tester, designer and verifier would prompt, and a background run's prompt may never reach the user (T36 b, `unverified`). The user chose "Drop run-code from ask (Recommended)". The state now:
  - `browser_run_code_unsafe` is not in `ask`. It is allowed through `mcp__playwright__*` for the tester, designer and verifier, and it stays in `disallowedTools` of the other 8.
  - `browser_file_upload` stays in `ask` and in the `disallowedTools` of all 11.
- **Test part (improver, applied):** a `PLAYWRIGHT_RISKY` list. MH11 checks that `ask` equals `CIMELIA_WRITES + PREVIEW_WRITES + [FILE_UPLOAD]`, and MH13 checks that every subagent denies `browser_file_upload`, and that `browser_run_code_unsafe` is denied exactly to the subagents outside `BROWSER_WORKERS`.
- **Later:** in the 3 browser workers, run-code can reach local files through the Playwright server process. This risk remains, and a later item should judge it.
- **Lessons:** L34.

---

## Probe rows (a record: these rows now exist in `docs/plans/probes.md` rev 5)

The planner added T28–T30 in probes.md rev 5. The table below summarises them, and `probes.md` is the source: if the two differ, `probes.md` is right. The decoy-name probe for T28 is this proposal's suggestion for closing M1.

| ID | Claim | Status | Evidence | Used in | Owner |
|---|---|---|---|---|---|
| T28 | A project `deny` rule `Read(**/<name>)` blocks a Read of `<name>` in a sibling folder of the project root (`../<dir>/<name>`) from a session started in the project root | unverified | M1, `docs/deploy/2026-12-04-team-into-studio-pr-body.md` line 88. Probe with a decoy name, never a secrets file: the user adds `Read(**/zz-deny-probe.txt)` to `.claude/settings.local.json`, makes `../zz-deny-probe/zz-deny-probe.txt`, asks Read on it from a `studio/` session, quotes the answer, and removes both | `.claude/settings.json` `deny`; `CLAUDE.md` secrets rule; this proposal H1 | user (live), planner |
| T29 | `gh pr view --json files` returns at most 100 files | probed (live, one observation: exactly 100 entries on PR #10, which has more than 140 changed files) | S79 §5.8. Probe: compare with `git diff --name-only <base>...<head> \| wc -l` and `gh api --paginate repos/design4pro/studio.cimelia.pl/pulls/10/files --jq length` | `deployer.md` (A11) | deployer |
| T30 | `https://preview-studio.cimelia.pl/` answers an unauthenticated GET with a 302 to Cloudflare Access, so a staging smoke check that a page loads needs sign-in | probed (live, MS19) | S79 §5.8, §6.7 | `deployer.md` record smoke checks; future staging smoke rows | deployer |

The `gh` flags at plan line 387 are marked probed by MS18 and MS19 (S79 §4) in plan rev 5 (T32).

---

## Needs the user directly (`CLAUDE.md`)

### U1. The probe rule names Claude Code, git and `gh`
- **Problem.** The `CLAUDE.md` rule lists workerd, the URL parser and libraries. F1, F2 and M1 were claims about the harness and git, and nobody probed them. This also closes the open item 7 from the 2026-12-03 phase 1 proposal (widen the probe rule beyond workerd). Evidence: S6 §5.6, §6.5.
- **Target:** `CLAUDE.md`, Working rules, the "Probe runtime behaviour" bullet.
```diff
- - **Probe runtime behaviour before you rely on it.** A spec, plan, brief or test that depends on how workerd, the URL parser or a library behaves (URL normalisation, request framing such as Content-Length, header handling, error types) cites a probe: ...
+ - **Probe runtime behaviour before you rely on it.** A spec, plan, brief or test that depends on how workerd, the URL parser, a library, Claude Code, git or `gh` behaves (URL normalisation, request framing such as Content-Length, header handling, error types, a slash command, a permission glob, what `git status` shows) cites a probe: ...
```
- **Lessons:** L9 (Lives in already names `CLAUDE.md`).
- **Diff for the user:** `docs/agents/proposals/2026-12-05-team-move-retros/U1-claude-md.diff` (`git apply` checks clean on 2026-12-05). It also names `guard-secret-paths.py` in the secrets bullet, for the file tools (verifier loop 3, minor 9). At the chief's request it also drops the intro's mention of `dns-cimelia-pl.md` and of `.worktrees/` holding the git worktrees: the user removed both from the brand folder.

---

## Coverage of the inputs

| Source | Item |
|---|---|
| S6-1 home paths in committed files | A5 (tester), A1 (chief) |
| S6-2 quoting secrets-pattern lines | merged into A4 |
| S6-3 finding numbers | A6 |
| S6-4 risk-area tier | A7 |
| S6-5 harness probes | A8, U1, P T28 |
| S6-6 `.pyc` check | A9 (verifier), T2 (tool). The implementer half is dropped: `.gitignore` (K3) now prevents the case |
| S6-7 coverage-table line in the verifier brief template | **dropped**: `chief.md` line 83 already requires the `Plan:` line with the table, and the verifier-gate hook enforced it at 0 tokens (L18) |
| S6-8 pin `@latest`; `guard-secrets` test in CI | H2; T1 |
| S79-1 "who writes where" in briefs and plans | A1, A2 |
| S79-2 the verifier checks the hand-off, all findings in loop 1 | A3 |
| S79-3 pasted commands and globs | A10 |
| S79-4 verification grep for secrets names | A4 |
| S79-5 GitHub bodies cite sources | A11. The chief half is dropped: `chief.md` line 60 already lists "decisions already made" |
| S79-6 PR body lacks K6's SHA | **dropped**: a one-off of this plan's step 7, for plan rev 5 (out of scope) |
| S79-7 `gh` 100-file cap; Access 302 on staging | A11; P T29, T30 |
| S79-8 where the retro goes in a migration | merged into A2 (the table has a retro row) and A1 |
| Smoke F3 | A12, H3 |
| Smoke F5 remaining gap | T2 |
| Smoke F6 | T3 (plus MH16 from T1 and MH17 from H1, which land with their own red cases) |
| M1 | H1 (works whichever way T28 comes out), P T28 |

## Lessons rows touched on apply

Amended: L1 (A1, A5, A9, T2, H1), L2 (A4), L4 (H3: "Enforced by" names settings `ask`), L8 (A7), L9 (A8, U1), L12 (A1, A2, A3), L14 (H2), L18 (A3), L19 (A6), L33 (T1, T3), L34 (A12, H3). New: L36 (A10, Team process), L37 (A11, Deploy). Each amended prompt-only row gets "Review by" 2027-01-05. Sources go to `lessons-log.md` as S6 and S79 with their section numbers.

## Apply record

T3 mutation runs, 2026-12-05: the `implementer`, in place, alone, after the user's yes in chat ("Yes, run T3 (a)–(d)"). One mutation at a time. Each was restored, and the restored file's `shasum -a 256` matched its baseline (all four match).

- (a) `move_team.py`: `"__pycache__"` removed from `SKIP`. `test_move_team.py`: `test_mu2_skip_list` FAIL (18 ran, failures=1, skipped=1). As expected.
- (b) `restrict-paths.sh`: `exit 0` after `set -euo pipefail`. `test_team_hooks.py`: `test_mh2_blocked_with_message`, `test_mh4_near_misses_blocked` (5 subcases), `test_mh5_relative_path`, `test_mh6_no_path_and_notebook_path` FAIL (failures=8).
- (c) `verifier-gate.py`: `sys.exit(0)` after `import sys`. `test_mh8_no_table_blocks` and `test_mh9_table_age_and_check` FAIL, `test_mh10_probe_guard_runs_in_root` ERROR (failures=2, errors=1).
- (d) `guard-secrets.py`: `sys.exit(0)` after `import sys`. `test_mh16_guard_secrets_cases` FAIL (failures=1). As expected.
- After restore: `test_team_hooks.py` 18 OK; `test_move_team.py` 18 OK (skipped=1).
- Later, `test_team_hooks.py` grew from 18 to 22 tests, with the MH17 cases from verifier loop 1 on the apply (see H1).

Differences from T3's expectation:
- MH5 and MH6 in (b), and MH10 in (c), also went red. That is extra coverage, not a problem.
- **Open gap:** MH3 (`test_mh3_worktree_checked_as_repo_path`) did not go red in (b). It asserts only an allow (exit 0), so no assertion in it depends on the hook blocking. The test is not changed now; a later item should give it a blocking near miss.

H1 live check, 2026-12-05: the chief's Read of a decoy, non-existent file with a secrets-style name in the session scratchpad (outside the project folder) was blocked by `guard-secret-paths.py` with its own message. That closes H1's `unverified` note on `tool_name` and exit 2. T28 (the scope of the `deny` globs) stays `unverified`, because the hook answered first.
