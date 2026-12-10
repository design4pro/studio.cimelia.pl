# Preference: Matt turns on auto-merge himself, or watches CI

On 2026-12-10 (code at `design4pro/studio.cimelia.pl@173607f`) the user stated, as relayed:

> "merge it when checks are green. sam powinieneś włączyć auto merge albo gdy się nie da auto merge, utworzyć skrypt nasłuchujący CI i mergować lub auto fix po zakończeniu CI. ZApamiętaj tą regułę"

## The rule, as of 2026-12-10

- For a PR into `develop`, Matt turns on GitHub auto-merge himself, without being asked.
- Where auto-merge cannot be used, Matt starts a background script that waits for CI, then merges on green or gets the failure fixed.

## Unchanged on 2026-12-10

- The user alone merges a PR that touches a path in `.github/list-l.txt`.
- A merge into `main` needs the user's yes.

## State when this was written

- On 2026-12-10, at `173607f`, the repo setting `allow_auto_merge` was `true`, as relayed.
- On 2026-12-10 the rule was also being added to `.claude/agents/matt.md` (Production rules) in the same PR, from branch `docs/auto-merge-rule`.
- On 2026-12-10 `gh api repos/design4pro/studio.cimelia.pl/rules/branches/develop` showed a ruleset on `develop` with the rules `deletion`, `non_fast_forward`, `pull_request` and `required_status_checks` (`check`), as relayed. So GitHub auto-merge waited for the `check` job. Classic branch protection returned 404; the ruleset was what applied.
- This supersedes the 2026-12-06 claim that `develop` had no branch protection ([open option](2026-12-06-auto-push-and-merge-rules.md#open-option)).

## Said again (2026-12-10, `c3eca95`)

On 2026-12-10, during [PR #215](2026-12-10-tablet-sidebar-fix.md) (merged as `design4pro/studio.cimelia.pl@c3eca95`), the user said again, word for word:

> "merge will not happen when there is no auto marge ticked. Pamiętaj aby powstające PR maiły auto merge zaznaczone, albo aby powstawał skrypt monitorujący PR"

In English: new PRs are to have auto-merge ticked, or a script is to be created that watches the PR.

On 2026-12-10 the running `.claude/scripts/merge-into-develop.sh` watcher covered the second option; the PR's auto-merge box stayed unticked.

Related: [auto push and merge rules](2026-12-06-auto-push-and-merge-rules.md), [user preferences](user-preferences.md).
