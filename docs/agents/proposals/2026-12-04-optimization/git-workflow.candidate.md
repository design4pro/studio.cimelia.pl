# Git workflow (studio repo)

Only `studio/` is a git repo (`design4pro/studio.cimelia.pl`). Team config at the root is not versioned; `CLAUDE.md` says who changes it. The chief names the tree, branch and port in every brief that writes code.

## Base branch
- Until the staging pipeline is live (plan `docs/plans/studio-staging.md` step 14 done): branches start from `origin/main`, PRs go into `main`.
- After that: branches start from `origin/develop`, PRs go into `develop`; the user merges the release PR into `main`.

## One task, one branch, one tree
- Branch name: `<type>/<slug>`. `<type>` is `feat`, `fix`, `refactor`, `chore`, `docs`, `test` or `ci`; `<slug>` is the plan slug (`docs/plans/<slug>.md`), or a short kebab-case name for work without a plan.
- `studio/` is the default tree, for one pipeline at a time. A pipeline that runs while another session works in `studio/`, or two pipelines in parallel, each get their own tree:
  `git -C studio fetch origin && git -C studio worktree add ../.worktrees/<slug> -b <type>/<slug> origin/<base>`
  then `pnpm --dir .worktrees/<slug> install --frozen-lockfile`. The implementer runs both at the start of its first step.
- In a tree, every path is the `studio/` path with `.worktrees/<slug>/` in front; the write-path hooks treat them alike. Use your own port (5180 up).
- Never create a `.worktreeinclude`, and never copy `.dev.vars*` into a tree. A tree that needs local secrets gets them from the user.
- When the PR is merged, the user (or the implementer on the chief's brief) removes the tree: `git -C studio worktree remove ../.worktrees/<slug>` (without `--force`; the hook blocks it). A tree with uncommitted work stays until the user decides.
- The built-in `claude -w` and `isolation: worktree` need the session folder to be a git repo; this root is not, so they are not used here (`unverified`, probe O5).

## Commits
- Format: `<type>(<scope>): <summary>` in the imperative, at most 72 characters; the scope is the area (`designer`, `staging`, `auth`, `mcp`, `config`). The body says why and names the plan section (`Plan: docs/plans/<slug>.md §3.2`).
- One logical change per commit. Commit only after the chief's sync run is green, and only files of this task: never `git add -A` or `git add .`; name the files. Work from another task stays out (for example an untracked folder of another plan).
- The implementer commits only when the brief says the user allowed commits for this task.

## Pull requests
- Pushing and opening the PR are the deployer's, after verifier PASS, each push with the user's yes (the `ask` prompt). The PR body is written first to `docs/deploy/<date>-<slug>-pr-body.md`: goal, plan link, what changed, verifier verdict, smoke-run log path, open `after deploy` rows, list-L paths touched.
- CI's `check` must be green before a merge (the `develop` ruleset requires it; `main` gets it at staging row Y10b). Agents never merge (`guard-git.py`); the user does.
- A red CI run goes back to the owner of the failing file, like a red sync run, and counts as a loop for the 3-loop limit.

## Hand-off between agents
Plans and hand-off files carry state, not chat. A step that produces something for a later step writes it to the file the brief names, inside its write prefixes (`docs/agents/README.md` table); the next brief cites that file by path and section.
