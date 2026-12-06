# Decision: auto push, PR and develop merge; what still needs a yes

On 2026-12-06 (code at `design4pro/studio.cimelia.pl@18b9c4b`) the user answered "option 1, option 2" to Matt's two offers. Merged as PR #40 (`ce88892`).

## Matt does without asking

- On 2026-12-06 Matt pushes a finished branch with green local checks, opens its PR into `develop`, turns on Auto-fix, and merges on green without asking.
- The staging deploy and staging migrations that the merge into `develop` triggers run with it.
- On 2026-12-06 the user said yes to turning on the repo setting "Allow auto-merge"; it was done with `gh api`.

## Still needs the user's yes, every time

- Merges into `main` (the merge of the release PR is the production yes).
- Production deploy and production migrations.
- A manual staging migration.
- Secrets, Cloudflare changes.
- Force-pushes, and direct pushes to `develop` or `main`.
- Deleting data.

## Open option

- On 2026-12-06 `develop` has no branch protection, so GitHub auto-merge does not wait for checks when none are pending. Adding a required `check` rule is an open option and needs the user's yes. Not decided.

Related: [user preferences](user-preferences.md), [Phase 4 build](2026-12-06-phase-4-build.md).
