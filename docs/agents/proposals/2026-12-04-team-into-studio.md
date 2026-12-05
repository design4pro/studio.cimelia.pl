# Proposal 2026-12-04: move the team into `studio/` (step 1 of the move plan)

Status: proposed (rev 4). Source: `docs/plans/move-team-into-studio.md` rev 4 (header note; §3.7 with "Behaviours confirmed in rev 4" and "Improver changes (rev 4)"; §3.1, §3.2, §3.6, §3.10–§3.11; §5 MV10; §6 MU1–MU17, MH1–MH15), appendix `docs/plans/move-team-into-studio-rewrites.md` rev 4 (§A.5 docstring row, §A.8.1 line 29, §A.8.4, §A.9), `docs/plans/probes.md` T17–T27. Decided: Q1–Q3 and Q6–Q8 the defaults (Q1 PNGs out of git, Q2 redact the home path, Q3 the §3.3 active set, Q7 no `additionalDirectories`, Q8 commit agent memory); **Q4 = `develop`** (`BASE = "develop"` in the tool, the default of `--base`; the guard still allows only `develop` or `main`); Q5 follows (the README fix branches from `develop`, a plan step, not the tool). **Q9 is open**, so the Team checks stay inside `ci.yml`'s `check` job, as the step 1b diff has them (MH15 tests that wiring).

**Rev 4 changes** (plan §3.7 "Improver changes"; compared with the previous version of this file, built from plan rev 3):
1. `candidates` refuses any `<outdir>` but the tool's own folder (symlinks resolved), before it writes anything. Test MU17.
2. `verifier-gate.candidate.py`: docstring lines 5–7 become the "Origin: proposal …" lines of §A.5. `test_team_hooks.py` MH7 asserts the shipped hook holds no `Candidate for`.
3. Both command blocks set `BASE=develop` with the `case` guard.
4. The two beadbrush files are history (§A.9). The tool keeps no history list (history = every moved file that is not live), so only a comment names them; `ACTIVE_PLANS` was already right.
5. MV10: at step 4, `check` prints exactly 5 `missing:` findings. This needed a tool change: the repo already has its own app-only `CLAUDE.md` (on `origin/develop`), so the rev 3 tool printed only 4. `check` now also counts a `CLAUDE.md` with no `## Working rules (all agents)` heading as missing. MU7 tests the 5 and then 0 after `protected`.

**Approve by id**, for example "apply S1–S4, D1 and P1–P3 of 2026-12-04-team-into-studio". Ids are stable.
- **S1–S4** (tool stages): nothing for me to apply. Approval lets the implementer run the stage in `$SCRATCH` at step 4 or 8 (plan §4.1), after your yes to the git steps.
- **D1** (`deployer.md`): I apply it in the brand folder when the chief quotes your words. It should land before step 8 so `rewrite` carries it.
- **Needs the user directly:** P1–P3 (you run `apply protected` at step 5) and U1 (you paste a line into the brand folder's `CLAUDE.md`).

## Files (step 1 output)

All under `docs/agents/proposals/2026-12-04-team-into-studio/` unless noted.

| File | What |
|---|---|
| `move_team.py` | The tool: `apply copy\|rewrite\|merge\|protected <brand> <repo> [--base develop\|main]`, `check <repo> [--src <brand>] [--base …]`, `candidates <brand> <outdir>` (rebuilds the derived candidates after a source changes, risk K10; `<outdir>` must be the tool's own folder). One constant per Q answer at the top (`COMMIT_PNGS`, `REDACT_HOME_PATH`, `ACTIVE_PLANS`, `ADDITIONAL_DIRECTORIES`, `COMMIT_AGENT_MEMORY`, `BASES`, `BASE = "develop"`) |
| `test_move_team.py` | MU1–MU13 of plan §6.1, plus MU14 (`--base` guard, default `develop`, the read-only ancestor check, nothing written when it fails), MU15 (Q2 redaction), MU16 (the `CLAUDE.md` candidate, rev 3 line 29), MU17 (rev 4: `candidates` refuses other output folders). MU7 also checks MV10 (5 missing, then 0). `AppendixRows` runs when `MOVE_TEAM_BRAND` names a brand copy |
| `CLAUDE.candidate.md` | P1. Built by `candidates` from both `CLAUDE.md` files per §A.8.1 (rev 3) |
| `CLAUDE.brand.candidate.md` | The cutover stub, §A.8.2 verbatim (the user copies it at §4.2 step 6) |
| `settings.candidate.json` | P2. RW1 on the 7 allow rules, the rest byte for byte |
| `restrict-paths.candidate.sh` | P3. §A.8.3 verbatim |
| `verifier-gate.candidate.py` | P3. The 9 edits of §A.5 (rev 4 adds the docstring lines 5–7) |
| `sources.sha256` | sha256 of the 6 source files in the brand folder, 2026-12-04 |
| `docs/agents/tools/test_team_hooks.py` | MH1–MH15 of plan §6.2 (MH15 = rev 3 workflows; MH7 asserts no `Candidate for` in the shipped hook, rev 4). A live file, so its old-form strings are built by concatenation and `rewrite` leaves it unchanged |

## Test results (rev 4, 2026-12-04, Python 3.14.7, fake roots in `../cimelia-scratch/move-team-tool-r4/`, deleted afterwards)

- `candidates . <own folder>`: wrote the 3 candidates and `sources.sha256`. Against rev 3: `CLAUDE.candidate.md`, `settings.candidate.json` and `sources.sha256` are byte-identical (all 6 sources unchanged); `verifier-gate.candidate.py` changes only lines 5–7 (diff under P3). `candidates . <scratchpad folder>` → `refused`, exit 2.
- `python3 -I test_move_team.py`: **Ran 18, OK (skipped=1)**. With `MOVE_TEAM_BRAND=<brand copy>`: **Ran 18, OK** (`AppendixRows` included).
- `python3 -I docs/agents/tools/test_team_hooks.py` in the fake repo after all four stages: **Ran 15, OK** (exit 0); the same from another cwd with the root as an argument: **Ran 15, OK**. Against the old brand config: FAILED (failures=10, errors=1), MH7 now among them, so the tests still tell old from new.
- Fake brand = `rsync -a --exclude '.dev.vars*' --exclude '.env*'` of `.claude docs CLAUDE.md .mcp.json`, plus `studio/CLAUDE.md`. Fake repo = `.git/` folder; `package.json`, `.gitignore`, `.mcp.json`, `.claude/launch.json`, **`CLAUDE.md`**, the two `SKILL.md` files, the `shadcn` link and `ci.yml`/`deploy.yml` from `origin/develop` (read with `git show`), with `docs/deploy/2026-12-04-team-into-studio-ci.diff` applied (`patch`, clean). A `git` stand-in on `PATH` answered the `--base develop` ancestor check.
- `apply` with `--base develop`: copy wrote 132 files; rewrite 21; merge 3; protected 5. `check` after merge (step 4): **5 findings, exit 1**, all `missing:` (settings, the 3 hooks, `CLAUDE.md (the repo's own file, no team rules yet)`). After protected: **0 findings**; `check --src`: **0 findings**. The shipped `verifier-gate.py` holds no `Candidate for`.
- Rev 3 measurements still hold (122 appendix rows in 22 files, 20 keep; 102 lines changed in 21 files).

## Items

| Id | Stage / file | Files touched | Risk |
|---|---|---|---|
| S1 | `apply copy` (K1) | `$SCRATCH`: `.claude/agents/*.md`, `.claude/agent-memory/**`, `docs/**` minus `docs/design/**/*.png` | low |
| S2 | `apply rewrite` (K2) | `$SCRATCH`: 11 agents, `docs/agents/README.md`, `browser-checks.md`, `lessons.md`, `docs/plans/probes.md`, 6 active plans, the staging runbook | med (runbook commands change form, K9) |
| S3 | `apply merge` (K3) | `$SCRATCH`: `.mcp.json`, `.claude/skills/react-router`, `.gitignore` | low |
| S4 | `check` (MV10, MV11, step 8, cutover step 4) | none (read-only) | low |
| D1 | `.claude/agents/deployer.md` L43 (rev 3) | brand folder | low |
| P1 | protected: `CLAUDE.md` | `$SCRATCH/CLAUDE.md` | high |
| P2 | protected: settings | `$SCRATCH/.claude/settings.json` | high |
| P3 | protected: hooks | `$SCRATCH/.claude/hooks/{guard-secrets.py,restrict-paths.sh,verifier-gate.py}` | high |
| U1 | brand-folder `CLAUDE.md` L29 (rev 3, §A.8.4) | brand folder `CLAUDE.md` | low |

Commands, from the brand folder, with the base guard of plan §4.1 step 3 set in the same shell:

```bash
BASE=develop   # Q4, decided 2026-12-04; the guard stops on anything else
case "$BASE" in develop|main) ;; *) echo "BASE must be develop or main"; exit 1 ;; esac
T=docs/agents/proposals/2026-12-04-team-into-studio/move_team.py
python3 -I "$T" apply copy . "$SCRATCH" --base "$BASE"       # S1, then: git -C "$SCRATCH" status --short
python3 -I "$T" apply rewrite . "$SCRATCH" --base "$BASE"    # S2
python3 -I "$T" apply merge . "$SCRATCH" --base "$BASE"      # S3
python3 -I "$T" check "$SCRATCH" --src . --base "$BASE"      # S4
```
`--base` defaults to `develop` (so the flag above only makes it visible) and refuses any value but `develop` or `main`. Every `apply` and `check` then checks with `git merge-base --is-ancestor origin/$BASE HEAD` (read-only) that `$SCRATCH` was branched from that base. `apply` stops on a failed check.

### S1. `apply copy`

**Expected effect:** K1 holds the team and docs as they are in the brand folder. History is byte for byte (`shutil.copy2`), except Q2: in `docs/agents/proposals/2026-12-04-verifier-gate-fix.md`, the one line matching `^cd /Users/\S+$` becomes `cd <brand folder>` (the tool stops if it finds 0 or 2 such lines). A live file is written only when `$SCRATCH` has none, so a rerun at step 8 leaves the rewritten files to S2 and `git status` shows real drift only. Never writes the protected files, `.claude/launch.json`, `.claude/skills/` or `.mcp.json`.

### S2. `apply rewrite`

**Expected effect:** K2 is the diff of the appendix: W1–W10 (each "before" must occur once, or exit 1 naming file and W id), then RW1–RW3, then `team_map.py --write` (README table with the §3.4 prefixes). Rewrite builds every file in a temp tree first, so a failed W writes nothing. A rerun gives the same bytes (MU5). `studio-staging-security.md` and `chief-playbook.md` are live but unchanged; `researcher.md` holds only a keep row.

### S3. `apply merge`

**Expected effect:** `.mcp.json` = the brand folder's bytes (5 servers); `.claude/skills/react-router -> ../../.agents/skills/react-router` (stops if the target is missing or a different link is there); `.gitignore` gets one block, once:
```diff
+
+# Agent team: personal Claude Code files and local evidence (docs/plans/move-team-into-studio.md §3.6)
+.claude/settings.local.json
+CLAUDE.local.md
+/.claude/agent-memory-local/
+/.playwright-mcp/
+/docs/design/**/*.png
```
`.claude/launch.json` and the `shadcn` link stay as they are.

### S4. `check`

**Expected effect:** one `finding:` line each for an RW1–RW3 match in a live file (agents, settings, hooks, §3.3 docs); a missing live or protected file; an agent count other than 12 or a prefix line other than §3.4; with `--src`: a history file that differs (after Q2), a history file missing in the repo, a repo file under `docs/`, `.claude/agents/` or `.claude/agent-memory/` that the brand folder no longer has, a live file that differs from the rewrite of the brand folder, and a stale candidate source. A `CLAUDE.md` with no `## Working rules (all agents)` heading (the repo's own app-only file) counts as missing. **MV10:** at the end of step 4 (before `protected`), `check "$SCRATCH" --base develop` prints exactly 5 findings, all `missing:`: `.claude/settings.json`, the 3 hooks and `CLAUDE.md`; any other finding stops step 4. After step 5 it prints none. `CLAUDE.md` is not scanned for RW: its intro quotes the old forms on purpose (§A.8.1). Exit 1 on any finding.

### D1. `deployer.md` L43: CI now deploys (rev 3)

**Evidence:** `deploy.yml` (8d0a6cd, on `origin/develop` 82da757 and `origin/main` 82ccc24) calls `ci.yml` as job `check`, deploys staging on a push to `develop` and production on a push to `main` (plan §3.11). The line still says "No deploy from CI". The path text `studio/.github/workflows/` stays, so S2 rewrites it (§A.4 deployer.md 43). Before-text checked 2026-12-04.
```diff
-You own `studio/.github/workflows/`. Keep CI to: install with pnpm (frozen lockfile), typecheck, test. No deploy from CI unless the user asks for it.
+You own `studio/.github/workflows/`. `ci.yml` installs with pnpm (frozen lockfile), typechecks and tests; `deploy.yml` calls it as job `check`, then deploys on every push: `develop` to staging (and opens or updates the release PR), `main` to production (only a tree staging deployed). So a change to either file changes what deploys and what blocks a deploy: say so in your return, and change `deploy.yml` or the deploy jobs only when the user asks.
```
**Expected effect:** the deployer stops treating CI as deploy-free; a red `check` is read as a blocked deploy (risk K15).

## Needs the user directly

The `protected` stage writes P1–P3 together (plan §3.7). To approve only some of them, say so; the tool then needs a new propose round. You run it at step 5, from the brand folder:
```bash
BASE=develop   # Q4; set again in this shell
case "$BASE" in develop|main) ;; *) echo "BASE must be develop or main"; exit 1 ;; esac
python3 -I docs/agents/proposals/2026-12-04-team-into-studio/move_team.py apply protected . "$SCRATCH" --base "$BASE"
```
It refuses (exit 1) if any file in `sources.sha256` changed since 2026-12-04. Then ask the chief for a new improver propose round: only the improver runs `candidates`, into this proposal's folder (the tool refuses any other), and P1–P3 are approved again on the new candidates (risk K10).

### P1. protected: `CLAUDE.md`

The repo's `CLAUDE.md` becomes `CLAUDE.candidate.md` (whole file; it replaces both `CLAUDE.md` files). Built from the two current files as §A.8.1 says: a new title and 3-paragraph intro; `## App` = the 8 bullets of `studio/CLAUDE.md` with RW1 and ", linked from `.claude/skills/`"; `## Working rules (all agents)` = the 12 rules with the §A.8.1 edits, rules 4, 5, 7, 9, 10 and 11 byte for byte. The whole `- CI` line becomes the rev 3 text:
```diff
-- CI: `studio/.github/workflows/ci.yml` runs typecheck and tests on push/PR. There is no automatic deploy.
+- CI and deploys: `.github/workflows/ci.yml` runs typecheck, tests and the team checks on every PR, and as the `check` job of `.github/workflows/deploy.yml`, so a red check also blocks deploys. Deploys are automatic: a merge into `develop` deploys staging (https://preview-studio.cimelia.pl) and opens or updates the `develop` → `main` release PR; a merge into `main` deploys production (https://studio.cimelia.pl) at once, and only a tree that staging deployed. Only the user merges into `main`; that merge is the production yes.
```
**Expected effect:** sessions in the repo get one `CLAUDE.md` with repo-relative commands.

### P2. protected: settings

`.claude/settings.json` = `settings.candidate.json`:
```diff
-      "Bash(pnpm --dir studio typecheck)",
-      "Bash(pnpm --dir studio test*)",
-      "Bash(pnpm --dir studio build)",
-      "Bash(pnpm --dir studio dev)",
-      "Bash(pnpm --dir studio db:generate)",
-      "Bash(pnpm --dir studio db:migrate:local)",
-      "Bash(pnpm --dir studio exec vitest *)",
+      "Bash(pnpm typecheck)",
+      "Bash(pnpm test*)",
+      "Bash(pnpm build)",
+      "Bash(pnpm dev)",
+      "Bash(pnpm db:generate)",
+      "Bash(pnpm db:migrate:local)",
+      "Bash(pnpm exec vitest *)",
```
`agent`, `ask`, `deny`, `hooks` and `enabledMcpjsonServers` stay byte for byte. No `additionalDirectories` (Q7; `ADDITIONAL_DIRECTORIES` adds it if you answer otherwise). MH11 checks the result.

### P3. protected: hooks

- `guard-secrets.py`: copied byte for byte from the brand folder, mode 755.
- `restrict-paths.sh` = `restrict-paths.candidate.sh` (§A.8.3; mode 755): repo-relative prefixes, and `<parent of the repo>/.worktrees/<name>/X` is checked as `X`. MH1–MH6.
- `verifier-gate.py` = `verifier-gate.candidate.py` (mode 644):
```diff
-Candidate for .claude/hooks/verifier-gate.py (proposal
-docs/agents/proposals/2026-12-04-verifier-gate-fix.md, replacing H4 of
-2026-12-04-workflow-system). The user applies it.
+Origin: proposal docs/agents/proposals/2026-12-04-verifier-gate-fix.md
+(replacing H4 of 2026-12-04-workflow-system).
-  1. the prompt names no studio/e2e/<slug>.coverage.md, or the file is missing;
+  1. the prompt names no e2e/<slug>.coverage.md, or the file is missing;
-  4. a file under studio/e2e/ differs from git HEAD and
+  4. a file under e2e/ differs from git HEAD and
-              " studio/e2e/<slug>.coverage.md) or `Plan: none` when this pipeline has no plan file.",
+              " e2e/<slug>.coverage.md) or `Plan: none` when this pipeline has no plan file.",
-tables = re.findall(r"studio/e2e/[\w.-]+\.coverage\.md", prompt)
+tables = re.findall(r"(?<![\w/.-])e2e/[\w.-]+\.coverage\.md", prompt)
-    block("the brief names a plan but no studio/e2e/<slug>.coverage.md.")
+    block("the brief names a plan but no e2e/<slug>.coverage.md.")
-changed = subprocess.run(["git", "-C", os.path.join(root, "studio"), "status", "--porcelain", "--", "e2e"],
+changed = subprocess.run(["git", "-C", root, "status", "--porcelain", "--", "e2e"],
-    r = subprocess.run(["pnpm", "--dir", os.path.join(root, "studio"), "exec", "vitest", "run",
+    r = subprocess.run(["pnpm", "--dir", root, "exec", "vitest", "run",
-        block("e2e-probe-guards.test.ts failed after a change under studio/e2e/:\n" + r.stdout[-1500:])
+        block("e2e-probe-guards.test.ts failed after a change under e2e/:\n" + r.stdout[-1500:])
```
MH7–MH10 check it (MH7: no `Candidate for` left). MH10 uses `git` and `pnpm` shims on `PATH` instead of a temp git repo (this run allowed no git command that changes state); the shims record that both are called with the repo root.

### U1. brand-folder `CLAUDE.md` line 29 (rev 3, §A.8.4)

Paste in the brand folder now, before the move:
```diff
-- CI: `studio/.github/workflows/ci.yml` runs typecheck and tests on push/PR. There is no automatic deploy.
+- CI and deploys: `studio/.github/workflows/ci.yml` runs typecheck and tests on every PR, and as the `check` job of `studio/.github/workflows/deploy.yml`, so a red check also blocks deploys. Deploys are automatic: a merge into `develop` deploys staging (https://preview-studio.cimelia.pl) and opens or updates the `develop` → `main` release PR; a merge into `main` deploys production (https://studio.cimelia.pl) at once, and only a tree that staging deployed. Only the user merges into `main`; that merge is the production yes.
```
**Timing:** `sources.sha256` holds today's `CLAUDE.md`. After the paste, `check --src` and `apply protected` report the `CLAUDE.md` candidate as stale (plan K10, U1 forces a rebuild before step 2). The improver then reruns `candidates` into this folder as a new propose round; `CLAUDE.candidate.md` comes out the same, because P1 replaces the whole `- CI` line, and only `sources.sha256` changes.

## For the planner and the chief

Rev 3 points 1–6 are settled by plan rev 4 (§3.3, §A.9, §3.7 (a)–(f), §4.1, App. §A.5) and built here. One new point: rev 4 change 5 above is a tool behaviour the plan does not spell out. §3.7 `check` says "a missing live file"; the tool now also treats a `CLAUDE.md` without the team rules heading as missing, which is what makes MV10's "exactly 5" true against the real repo. Please confirm, or name the other wording you want.
