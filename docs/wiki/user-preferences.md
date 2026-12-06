# User preferences

## Auto-accept; hand-confirmed data-deleting rules (2026-12-06)

On 2026-12-06 (code at `design4pro/studio.cimelia.pl@146cf11`), during Phase 4 planning ([page](2026-12-06-phase-4-planning.md)), the user ran with auto-accept. They confirmed by hand only the rules that delete data, and each time picked the recommended option:

- deleting a design cascades to its deduction, with a warning (ADR 0001);
- a bought shopping-list item is deleted on add-to-stock (ADR 0002);
- deleting a bead cascades to its shopping-list row (ADR 0002).

Reading: surface data-deleting rules to the user explicitly; other decisions the user accepted without a manual confirm.

## Target device for Bead Mode (2026-12-06)

On 2026-12-06 the user set tablet as the first target device for Bead Mode.

## Recommended option on every one-way door (2026-12-06)

On 2026-12-06 (code at `design4pro/studio.cimelia.pl@34ea027`), across the Phase 4 build ([page](2026-12-06-phase-4-build.md)), the user picked the recommended option on every one-way door asked of them (the three data-delete rules). For the one security question (the CSRF guard) they chose per-route `application/json`.

## Fewer stops; picks recommended options; merged #38 themselves (2026-12-06)

On 2026-12-06 (code at `design4pro/studio.cimelia.pl@18b9c4b`) the user showed they prefer fewer stops:

- they said "option 1, option 2" to auto push, PR and develop merge on green ([decision](2026-12-06-auto-push-and-merge-rules.md));
- they pick the recommended options;
- they merged PR #38 themselves before being asked.

Reading: do not stop for a yes on a step the user has already allowed; keep asking for the ones listed in the decision page.
