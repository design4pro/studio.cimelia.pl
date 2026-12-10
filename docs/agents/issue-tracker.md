# Issue tracker: GitHub

Issues and specs for this repo live as GitHub issues on `design4pro/studio.cimelia.pl`. Use the `gh` CLI for all operations. It needs `gh` 2.94 or newer for the sub-issue and blocking flags (the repo's `gh` is 2.106).

Creating issues and labels follows the approved breakdown (the to-tickets quiz or the wayfinder chart). While Matt runs in auto-accept, the accepted quiz or chart is that approval and the issues are published without a separate "go"; Matt shows the accepted list and the issue links afterwards. When the user has switched auto-accept off ("ask me"), Matt shows the breakdown and publishes after the user says go. Matt marks **Progress** (below) and runs the develop flow without a yes; deploys, merges into `main` and other remote writes still need one (`CLAUDE.md`).

## Conventions

- **Create an issue**: `gh issue create --repo design4pro/studio.cimelia.pl --title "..." --body "..."`. Use a heredoc for multi-line bodies.
- **Read an issue**: `gh issue view <number> --json number,title,body,labels,comments`.
- **List issues**: `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` with appropriate `--label` and `--state` filters.
- **Make an issue a sub-issue of a parent**: `gh issue create --parent <parent> ...`, or `gh issue edit <parent> --add-sub-issue <child>` afterwards. Fallback: `gh api --method POST repos/design4pro/studio.cimelia.pl/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>` (database id, as in **Blocking**). Without sub-issues, put `Part of #<parent>` at the top of the child body.
- **Blocking**: GitHub's native issue dependencies, the canonical, UI-visible representation. Add an edge with `gh issue create --blocked-by <n>,<n> ...` or `gh issue edit <child> --add-blocked-by <blocker>`. Fallback: `gh api --method POST repos/design4pro/studio.cimelia.pl/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`, where `<blocker-db-id>` is the blocker's numeric database id (`gh api repos/design4pro/studio.cimelia.pl/issues/<n> --jq .id`, not the `#number` or `node_id`). Where dependencies aren't available, put a `Blocked by: #<n>, #<n>` line at the top of the child body. A ticket is unblocked when every blocker is closed or, during a spec build, has landed green on the integration branch.
- **Count open blockers**: `gh api repos/design4pro/studio.cimelia.pl/issues/<n> --jq .issue_dependencies_summary.blocked_by` (open blockers only; 0 means startable). `gh issue view <n> --json blockedBy` also lists closed blockers, so filter it: `--jq '[.blockedBy.nodes[] | select(.state == "OPEN")] | length'`.
- **Comment on an issue**: `gh issue comment <number> --body "..."`.
- **Apply / remove labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`. Label strings are in `docs/agents/triage-labels.md`.
- **Close**: post the explanation with `gh issue comment <number> --body "..."`, then `gh issue close <number>`. On an already-closed issue, `gh issue close --comment` drops the comment and still exits 0.
- **Waiting for a merge**: `gh event listen` answers 403 for this account, whatever the `gh` hint says. For a release PR into `main`, run `.claude/scripts/watch-release.sh <pr>` in the background: it waits for the merge and the production Deploy run and exits with one result line. For a PR into `develop`, follow `.claude/agents/matt.md` **Production rules** (run `.claude/scripts/merge-into-develop.sh <pr>` in the background); the PR monitor wakes a session on failures only. For a PR another session owns, ask that session.

**Progress** (Matt, as the work goes, no yes needed):

1. Tick each acceptance box as soon as it is done, by whoever finished it (Matt for a `builder`'s work, once the diff and checks prove it, as the ticket lands green on the spec's integration branch, or on its feature branch when there is no spec), on the ticket and on the spec. Re-read the body just before writing it back (`gh issue view <n> --json body --jq .body`), turn only those `- [ ]` into `- [x]`, change nothing else, and write the whole body back (`gh issue edit <n> --body-file <file>`). A box still unproven (a real-device pass) stays open, with a comment saying so.
2. Close a ticket when all its boxes are ticked and its PR is merged into `develop` (after the user's merge, where the merge is theirs) or, in a spec build, its work is integrated green on the integration branch. The comment names the PR or merge commit. Close the spec issue when all its tickets are closed and its own boxes are ticked. A spec build is autonomous from the accepted ticket quiz on; only the stops in `.claude/agents/matt.md` **Asked to implement a spec** stop it.

Closing keywords (`Closes #n`) fire only for PRs into the default branch, so these closes are by hand. Leftover check after a release to `main`: close any issue the release PRs list (`gh pr view <pr> --json closingIssuesReferences,body`) that is still open with every box ticked.

`gh` infers the repo from `git remote -v` inside a clone; pass `--repo design4pro/studio.cimelia.pl` anyway when a command runs from another folder or a worktree.

File issues only into `design4pro/studio.cimelia.pl`. Never file into `mattpocock/skills` (the repo the skills come from). In a fork, `gh` can default to the upstream parent, so before the first `gh issue create` of a session, check the target with `gh repo view --json nameWithOwner`.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs as feature requests; `/triage` reads this flag.)_

When set to `yes`, PRs run through the same labels and states as issues, using the `gh pr` equivalents:

- **Read a PR**: `gh pr view <number>`, then `gh pr view <number> --comments` (off a TTY, `--comments` prints only the comments, not the body), and `gh pr diff <number>` for the diff.
- **List external PRs for triage**: `gh api --paginate 'repos/{owner}/{repo}/pulls?state=open' --jq '.[] | select(.author_association | IN("OWNER","MEMBER","COLLABORATOR") | not) | {number, title, author: .user.login, author_association, labels: [.labels[].name]}'`.
- **Comment / label / close**: `gh pr comment`, `gh pr edit --add-label`/`--remove-label`, `gh pr close`.

GitHub shares one number space across issues and PRs, so a bare `#42` may be either: resolve with `gh pr view 42` and fall back to `gh issue view 42`.

## When a skill says "publish to the issue tracker"

Create a GitHub issue.

## When a skill says "fetch the relevant ticket"

Read it as in **Read an issue** above.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a single issue with **child** issues as tickets.

- **Map**: a single issue labelled `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body. `gh issue create --label wayfinder:map`.
- **Child ticket**: an issue linked to the map as a GitHub sub-issue (see **Make an issue a sub-issue of a parent**). Where sub-issues aren't enabled, add the child to a task list in the map body and put `Part of #<map>` at the top of the child body. Labels: `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`). Once claimed, the ticket is assigned to the driving dev.
- **Blocking**: see **Blocking** under Conventions.
- **Frontier query**: list the map's open sub-issues with no assignee and no open blocker, in map order; the first wins. `gh api --paginate repos/design4pro/studio.cimelia.pl/issues/<map>/sub_issues --jq '.[] | select(.state == "open" and (.assignees | length) == 0 and .issue_dependencies_summary.blocked_by == 0) | "#\(.number) \(.title)"'`. Without sub-issues, read the children from the map's task list instead, and drop any with an assignee or an open issue in its `Blocked by` line.
- **Claim**: `gh issue edit <n> --add-assignee @me`, the session's first write.
- **Resolve**: `gh issue comment <n> --body "<answer>"`, then `gh issue close <n>`, then append a context pointer (gist + link) to the map's Decisions-so-far.
