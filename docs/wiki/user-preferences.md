# User preferences

## Auto-accept; hand-confirmed data-deleting rules (2026-12-06)

On 2026-12-06 (code at `design4pro/studio.cimelia.pl@146cf11`), during Phase 4 planning ([page](2026-12-06-phase-4-planning.md)), the user ran with auto-accept. They confirmed by hand only the rules that delete data, and each time picked the recommended option:

- deleting a design cascades to its deduction, with a warning (ADR 0001);
- a bought shopping-list item is deleted on add-to-stock (ADR 0002);
- deleting a bead cascades to its shopping-list row (ADR 0002).

Reading: surface data-deleting rules to the user explicitly; other decisions the user accepted without a manual confirm.

## Auto-fix switched on by the user (2026-12-06)

On 2026-12-06, on PR #56 (code at `design4pro/studio.cimelia.pl@ca4b1c0`), after the permission classifier denied turning Auto-fix on, the user chose to enable it themselves, and on 2026-12-07 asked for the merge. See [Phase 5](2026-12-07-phase-5.md).

## E2E as its own CI job (2026-12-07)

On 2026-12-07 (code at `design4pro/studio.cimelia.pl@417f259`), told that running E2E as its own CI job would save about 7 minutes, the user asked for that change. In progress on `chore/ci-parallel-e2e` when this was written.

## Target device for Bead Mode (2026-12-06)

On 2026-12-06 the user set tablet as the first target device for Bead Mode.

## Recommended option on every one-way door (2026-12-06)

On 2026-12-06 (code at `design4pro/studio.cimelia.pl@34ea027`), across the Phase 4 build ([page](2026-12-06-phase-4-build.md)), the user picked the recommended option on every one-way door asked of them (the three data-delete rules). For the one security question (the CSRF guard) they chose per-route `application/json`.

## Phase 3b one-way doors (2026-12-07)

On 2026-12-07 (code at `design4pro/studio.cimelia.pl@5ec93d4`), during [Phase 3b planning](2026-12-07-phase-3b-planning.md), the user confirmed all three one-way doors, each by picking the recommended option:

- the `design.reference_image` column;
- the new upload route with a browser re-encode;
- deleting the stored image with the design.

The remote migration was not covered by this: on 2026-12-07 it still needed its own yes.

## Fewer stops; picks recommended options; merged #38 themselves (2026-12-06)

On 2026-12-06 (code at `design4pro/studio.cimelia.pl@18b9c4b`) the user showed they prefer fewer stops:

- they said "option 1, option 2" to auto push, PR and develop merge on green ([decision](2026-12-06-auto-push-and-merge-rules.md));
- they pick the recommended options;
- they merged PR #38 themselves before being asked.

Reading: do not stop for a yes on a step the user has already allowed; keep asking for the ones listed in the decision page.

## Ticket issues close after the production release (2026-12-07)

On 2026-12-07 (code at `design4pro/studio.cimelia.pl@4f7874c`) the user's preference was: ticket issues are closed after the production release, not at the merge into `develop`. See [Phase 3b release](2026-12-07-phase-3b-production-release.md).

Superseded on 2026-12-08 by [Spec progress on the tracker; autonomous spec runs](#spec-progress-on-the-tracker-autonomous-spec-runs-2026-12-08).

## Phase 6 decisions (2026-12-07)

On 2026-12-07 (code at `design4pro/studio.cimelia.pl@2c182c6`), during [Phase 6 planning](2026-12-07-phase-6-planning.md), the user confirmed:

- colourways deferred (plan Q3, the recommended option);
- a nullable `bead.swatch_made_at` column;
- Stock import with Add and Set;
- a new route with a 256 KiB body cap.

The colourways deferral was superseded on 2026-12-08, see [Colourways decisions](#colourways-decisions-2026-12-08).

## Spec progress on the tracker; autonomous spec runs (2026-12-08)

On 2026-12-08 the user stated:

> "Spec issues should be marked as completed on an ongoing basis. Each checkbox should be marked as completed after it is done, and the issue should be closed once the whole task is finished. The implementation of the entire spec issue should be even more autonomous, without the need for me to confirm the launch of further sessions and sub‑agents."

The rules written from it, as of `design4pro/studio.cimelia.pl@e374899` (commits `df02dfe`, `e374899`), are in `.claude/agents/matt.md` and `docs/agents/issue-tracker.md` (**Progress**).

On 2026-12-08 the rules above were on `develop` as `design4pro/studio.cimelia.pl@910fcdd` (PR #93), and the [Phase 6b build](2026-12-08-phase-6b-build.md) (`183e00a`) merged that commit mid-run. The preference as relayed: spec checkboxes are ticked as work lands, tickets and spec are closed when finished, and spec implementation runs without confirming sub-agents.

## Reissue a refused call once, per run (2026-12-08)

On 2026-12-08 (code at `design4pro/studio.cimelia.pl@0d0d3f3`) the user allowed a "gave no verdict" refusal to be reissued once, for that run only, and added no rule to `CLAUDE.md`. They were asked again for the next run. See [applying the Phase 6b retro](2026-12-08-phase-6b-retro-apply.md).

## Colourways decisions (2026-12-08)

On 2026-12-08 (code at `design4pro/studio.cimelia.pl@df3b930`) the user chose "Plan colourways" and, during [Colourways planning](2026-12-08-colourways-planning.md), confirmed in chat, each time the recommended option:

- two nullable columns on `design`;
- the Design file stays v1 with the current colourway only;
- one save with a 256 KiB cap on the design save route;
- deleting a colourway has no confirm dialog, only Undo.

## Automatic follow-up after a release merge (2026-12-09)

On 2026-12-09 (code at `design4pro/studio.cimelia.pl@dfe6c6f`) the user was annoyed that Matt waited to be told "Deploy finished" and asked for automatic monitoring and follow-up after a release merge. Result: PR #131, see [automatic follow-up](2026-12-09-auto-release-followup.md).

## Design size cap decisions (2026-12-09)

On 2026-12-09, during planning of #119 ([page](2026-12-09-design-size-cap.md)), the user chose to strip control characters rather than refuse them, and a cap per Design with no per-user budget.

## No attribution lines (2026-12-09)



On 2026-12-09 (code at `design4pro/studio.cimelia.pl@eb71f90`, as relayed, [Bead 3D build](2026-12-09-bead-3d-build.md)) the user wanted no attribution lines in commits and PR bodies. Polish chat and English repo text were already in `CLAUDE.local.md`.

## Merge without being asked: auto-merge, or a CI watcher (2026-12-10)

On 2026-12-10 (PR #190, merged as `design4pro/studio.cimelia.pl@173607f`) the user stated:

> "sam powinieneś włączyć auto merge albo gdy się nie da auto merge, utworzyć skrypt nasłuchujący CI i mergować lub auto fix po zakończeniu CI. ZApamiętaj tą regułę"

The rule:

- Matt turns on auto-merge himself for a develop-flow PR.
- If it cannot be enabled, he starts a background script that waits for CI, then merges, or fixes on failure.
- He never asks the user to say "merge" when only CI is pending.
- PRs touching `.github/list-l.txt` paths, and merges into `main`, stay the user's.

On 2026-12-10 enabling auto-merge on #190 failed with "Pull request is in clean status". The session put that down to `develop` having no required checks and expected the watcher to be the normal path. That reason did not hold: the same day a ruleset on `develop` required the `check` status and the repo allowed auto-merge. All checks on #190 had already passed, so there was nothing for auto-merge to wait for. Whether auto-merge is accepted when enabled right after a PR opens had not been tried.

See [merge rules](2026-12-06-auto-push-and-merge-rules.md) and the [retro](../retro/2026-12-10-loom-warps-cone.md).

## Auto-merge without being asked, or watch CI (2026-12-10)

On 2026-12-10 (code at `design4pro/studio.cimelia.pl@173607f`) the user asked Matt to turn on auto-merge for a PR into `develop` himself, or, where it cannot be used, to run a script that waits for CI and then merges or gets the failure fixed. The user's words and the unchanged limits are in [auto-merge preference](2026-12-10-auto-merge-preference.md).

## Every PR has auto-merge ticked or a watcher script, said again (2026-12-10)

On 2026-12-10 (PR #215, merged as `design4pro/studio.cimelia.pl@c3eca95`) the user said again:

> "merge will not happen when there is no auto marge ticked. Pamiętaj aby powstające PR maiły auto merge zaznaczone, albo aby powstawał skrypt monitorujący PR"

On 2026-12-10 the running `merge-into-develop.sh` watcher covered the second option. See [auto-merge preference](2026-12-10-auto-merge-preference.md#said-again-2026-12-10-c3eca95).

## CI as the e2e gate, for one PR (2026-12-10)

On 2026-12-10, with local e2e failing under machine load, the user answered "Yes, use CI" for PR #221 (merged as `design4pro/studio.cimelia.pl@3f5dcc2`). It was a one-off, not a standing rule. See [Design 3D view](2026-12-10-design-3d-view.md#ci-as-the-e2e-gate-once).

Later on 2026-12-10 (recorded at `design4pro/studio.cimelia.pl@5bfe76e`) the count was two: the user had twice chosen CI as the test gate while the machine was overloaded, asked each time. Keep asking.