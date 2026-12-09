# Design size cap: planning, build and release (2026-12-09)

Facts as relayed to the wiki on 2026-12-09. Sources: issue #119, PR #129, release PR #124, ADR 0009, and the deploy record `docs/deploy/2026-12-09-design-size-cap-production.md` (uncommitted when this was written). None is copied in.

## Planning (issue #119)

On 2026-12-09 ADR 0009 set: 256 KiB per Design, no per-user budget, no migration; control characters stripped from Bead name, brand and code; a grandfathering allowance that counts only the columns a save writes; old Bead rows not backfilled; Items not stripped.

User decisions on 2026-12-09:

- strip control characters, not refuse them;
- cap per Design, no per-user budget.

Accepted automatically on 2026-12-09: the term "Design size" (see `GLOSSARY.md`), enforcement in the service layer, `too_large` mapped to HTTP 413, and grandfathering. The open-signup abuse concern was filed as follow-up #130.

## Build (PR #129)

On 2026-12-09 PR #129 (head `design4pro/studio.cimelia.pl@fb1e6f0`) was merged into `develop` at 08:28Z. Reviews found three problems, all fixed before the merge:

- a ratchet: Progress bytes became Palette room;
- old Beads with control characters no longer matched;
- a catalog rename failed with a duplicate.

## Release (PR #124)

On 2026-12-09 PR #124 released it: `main` at `design4pro/studio.cimelia.pl@e700077`, Worker version `176b6539`, no migration. Signed-out checks were healthy; signed-in flows were not verified.

The release before it, colourways: PR #116, `main` at `0bca856`, Worker `dc36f617`, as relayed on 2026-12-09. No wiki page holds those facts as of this write; the nearest is [Colourways planning](2026-12-08-colourways-planning.md).

## Stale status line

On 2026-12-09 the roadmap status line in `docs/plans/beadbrush-parity.md` on `develop` still said colourways were "built, not released". See [plan status lines go stale](plan-status-lines-go-stale.md).
