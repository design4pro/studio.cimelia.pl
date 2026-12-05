# Tool specs (items P1, X2, L1, M1, Q1)

Scripts in `docs/agents/tools/` (the improver's prefix). Python 3 standard library only, run with `python3 -I`, read-only except where stated, each with a `--self-test` or a test file and a red record (L33). An apply of these items writes the script to this spec and its tests first; the CI wiring (one line each in the `Team checks` step of `.github/workflows/ci.yml`) is a `deployer` or user change, listed per item.

## P1. `plan_lint.py`
```
plan_lint.py <plan>...            check plans; exit 1 on an error
plan_lint.py --changed [--base develop]   only plans changed since the base (CI form)
plan_lint.py --brief <plan> -     read a brief on stdin; check its Writes: line against the plan's table (used by brief-gate.py)
```
Skips `docs/plans/archive/`, `probes.md`, `*-probes*.md`, `*-research*.md`, `*-appendix*.md`.
Errors:
1. More than 500 lines (L13). For `--changed` only, so old plans are grandfathered until touched.
2. Missing a numbered section of the template (Goal, Scope, Design, Steps, Acceptance criteria, Tests, Risks).
3. More than 5 lines between the title and the first `## ` (status and changelog belong in Revision notes and the run record).
4. An acceptance id (`AC-n` or the plan's own prefix, `MV12`, `B9`) defined twice; an id present at the base revision and missing now (renumbered or dropped without a note in §8).
5. A step names `.worktrees/`, "worktree", "brand folder" or a source folder and the plan has no "Who writes where" table, or the table has no row for a writer that a step names.
6. `unverified` with no claim id (`T\d+` from `probes.md` or the plan's own `U\d+`/`S\d+`) on the same line (L9).
Warnings: a `T`-id whose `probes.md` row is `unverified` while a step that cites it is owned by `implementer` (the chief's gate for L9).
Tests: one fixture plan per error plus a clean one; the 845-line plan passes without `--changed` and fails with it on a fake diff.

## X2. `hygiene.py`
```
hygiene.py --base <ref> [--repo .]
```
Runs, read-only: `git grep -n` for the home prefix (`/Users/`, `/home/<user>/` other than CI's own) in tracked and untracked-not-ignored files; `git diff --numstat <base>...HEAD` for binaries; `leak_check.py --repo <repo>`. Known pre-existing hits sit in `docs/agents/tools/hygiene-baseline.txt` (today: the 5 hits in `e2e/staging/` from the improver's memory, 2026-12-05), each with its reason; a new hit fails. Output: one line per hit, last line `hygiene: ok` or `hygiene: <n> new`.
CI: add `python3 -I docs/agents/tools/hygiene.py --base origin/develop` to `Team checks` (deployer or user).
Tests: a fake repo with a home path, a binary, a clean tree, a baseline hit.

## L1. `lessons_lint.py`
```
lessons_lint.py                 check lessons.md shape; exit 1 on an error
lessons_lint.py --due [date]    rows whose Review-by is on or before the date
lessons_lint.py --stale [N]     prompt-only rows no retro among the N newest (default 8) cites by L-id
lessons_lint.py --enforce       prompt-only rows marked "recurred <n>" with n >= 3
```
Errors: a row without 6 cells; an L-id twice; "Enforced by" empty; "Review by" neither a date nor `none: <reason>`; a "Lives in" file that does not exist.
The improver runs `--due --stale --enforce` in propose step 3 and puts each hit in the proposal as removal or enforcement. CI runs the plain form.
Tests: fixture tables for each error and each listing.

## M1. `metrics.py` (merges OPTIMIZATION P5)
```
metrics.py [--since <date>] [--format md|json]
```
Reads `docs/runs/*/run.md` (after R1) and, for older work, the Metrics table of each `docs/retro/*.md` (rows "Verifier loops", "Total tokens", "Tokens per run"). Prints one row per pipeline and these totals, each with its breach rule:

| Metric | Breach (goes to the improver) |
|---|---|
| Verifier loops per pipeline | median > 2, or any cap hit (3 loops, or an override) |
| Findings first seen in loop 2 or later | any major |
| Brief-caused rework rows (retro §5 root cause "brief") | the same class in 2 retros |
| Tokens per pipeline, runs over 150k | any run over 150k; total "not given" |
| Brief-gate blocks (B2) | the same reason twice |
| User wait (from the run record's `Waiting on user`) | trend only |

The retro pastes its output under Metrics; `docs/retro/metrics.md` is not needed (the script is the source of truth).
Tests: fixture retros with "not given", ranges and both table shapes.

## Q1. `status.py`
```
status.py
```
Lists, read-only: every `docs/runs/*/run.md` not at Stage `done` (slug, stage, loop n/3, last verdict, last agent, age); every proposal in `docs/agents/proposals/*.md` without an `Apply record` section; every "Needs the user directly" item without an applied note; the `Waiting on user` line of each open run. Warns when more than 2 runs are open (the WIP cap, `chief.md`). Last line: `open: <n>, waiting on you: <m>`.
Tests: fixture run folders and proposals.
