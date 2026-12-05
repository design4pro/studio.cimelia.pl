# CI lines for batch 2 (P1, X2, L1, M1)

For the `deployer` (writes `.github/`). Applied by the deployer to `.github/workflows/ci.yml`, job `check`, on `chore/team-move-lessons` (`ci.yml:24-29` and `:52-59`; the proposal's Apply record). Not yet run in CI. Two changes in `ci.yml`, plus one lockstep change in `docs/agents/tools/test_team_hooks.py` (improver prefix) that must land in the same PR, or MH15 goes red.

## 1. Checkout: full history

The checks compare against `origin/develop` (merge base, AC ids at the base, binaries in the diff). `actions/checkout` fetches one commit by default, so the ref may be missing, or present without the history to find a merge base (C8). Either way the scripts stop with exit 2 and a message that names `fetch-depth: 0` (`base 'origin/develop' not found ...` or `no merge base of 'origin/develop' and HEAD ...`); full history avoids both.

```diff
       - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
         with:
           persist-credentials: false
+          fetch-depth: 0
```

## 2. Team checks step: four lines

```diff
       - name: Team checks
         run: |
           python3 -I docs/agents/tools/team_map.py --check
           python3 -I docs/agents/tools/test_team_hooks.py
+          python3 -I docs/agents/tools/test_team_tools.py
+          python3 -I docs/agents/tools/lessons_lint.py
+          python3 -I docs/agents/tools/plan_lint.py --changed --base origin/develop
+          python3 -I docs/agents/tools/hygiene.py --base origin/develop
```

`metrics.py` has no CI line: it is a report for the retro and the improver, and always exits 0.

## 3. Lockstep: `TEAM_CHECKS` in `test_team_hooks.py` (MH15)

MH15 asserts that the step's commands equal `TEAM_CHECKS` exactly. Applied by the improver on 2026-12-05 (batch-2 fix round) on `chore/team-move-lessons`. Section 2 is now in `ci.yml` on the same branch, and MH15 is green (`test_team_hooks.py`: 55 tests, OK).

```diff
 TEAM_CHECKS = ["python3 -I docs/agents/tools/team_map.py --check",
-               "python3 -I docs/agents/tools/test_team_hooks.py"]
+               "python3 -I docs/agents/tools/test_team_hooks.py",
+               "python3 -I docs/agents/tools/test_team_tools.py",
+               "python3 -I docs/agents/tools/lessons_lint.py",
+               "python3 -I docs/agents/tools/plan_lint.py --changed --base origin/develop",
+               "python3 -I docs/agents/tools/hygiene.py --base origin/develop"]
```

## 4. Results on this tree (2026-12-05, local, working tree of `chore/team-move-lessons`)

Each command exits 0; last lines are in the proposal's Apply record (fix round 2). Locally, `--changed` and `hygiene.py` also read uncommitted and untracked files; if the CI tree is clean after checkout (C10), the same files are read there once committed.

## 5. Claims about CI

| Id | Claim | Status |
|---|---|---|
| C1 | With `fetch-depth: 0`, `origin/develop` exists as a remote-tracking ref in the `pull_request` run and in the `workflow_call` run from `deploy.yml` (push to `develop` and to `main`) | `unverified` (actions/checkout docs say depth 0 fetches all branches and tags; not run here) |
| C2 | In a `pull_request` run, HEAD is the test merge commit, and `git merge-base origin/develop HEAD` is the PR base's tip, so `--changed` sees exactly the PR's files | `unverified` |
| C3 | On a push to `develop` (deploy run), the diff against `origin/develop` is empty, so `plan_lint.py --changed` checks nothing and `hygiene.py` checks only whole-tree home paths and leaks | `unverified` |
| C4 | On a push to `main` (deploy run), the merge base with `origin/develop` makes the diff small (main only takes develop's tree); a plan changed on `main` alone would be linted | `unverified` |
| C5 | `ubuntu-latest` has git 2.28 or later (`git init -b`, used by `test_team_tools.py`) and Python 3.8 or later | `unverified` (T27 covers python3 and jq only) |
| C6 | The runner's checkout path (`/home/runner/work/...`) never appears inside committed files, and `hygiene.py` allows `/home/runner/` anyway | design: the regex excludes `/home/runner/`; the first part is `unverified` |
| C7 | `persist-credentials: false` does not affect the history fetch, which the checkout action does itself | `unverified` |
| C8 | At the default fetch depth 1, `origin/develop` is missing in a `pull_request` run; in a push run to `develop` the checkout fetches `+<sha>:refs/remotes/origin/develop`, so the ref exists but holds one commit, and `git merge-base` may still fail. The scripts handle both cases with exit 2 and a message | `unverified` (the verifier's reading of actions/checkout; not run here) |
| C9 | A CI checkout has no local `develop` branch, only `origin/develop` (why `plan_lint.py --changed` and the CI lines use `origin/develop`) | `unverified` (not run here; `origin/develop` works either way once C1 holds) |
| C10 | The working tree is clean after checkout in CI (no uncommitted or untracked files that `.gitignore` does not cover), so `hygiene.py`'s merge-base-to-working-tree diff equals `<base>...HEAD` | `unverified` (`pnpm install` and the test run come before Team checks and may write files; any such file would be scanned, not skipped) |

If C1 fails in a run, the step fails with exit 2 and the base message, not silently. The fallback is a step before Team checks: `git fetch --no-tags origin develop:refs/remotes/origin/develop` (also `unverified`; with `persist-credentials: false` this private repo may refuse the fetch, so prefer depth 0).
