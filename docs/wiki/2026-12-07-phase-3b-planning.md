# Phase 3b planning

On 2026-12-07 (code at `design4pro/studio.cimelia.pl@5ec93d4`), Phase 3b was planned. On that date nothing was built.

## Decisions

- On 2026-12-07 the spec was published as issue https://github.com/design4pro/studio.cimelia.pl/issues/60, with tickets #61 to #69 as sub-issues with native blocking links. The decision list lives in #60; this page does not repeat it.
- On 2026-12-07 the order was: ready frontier #61, #62, #63 and #64; then #65 and #66; then #67, #68 and #69.
- On 2026-12-07 #69 was set as a human iPhone check, a gate before the merge into `main`.
- On 2026-12-07 two ADRs recorded the reasoning (as of `5ec93d4`, uncommitted on branch `docs/phase-3b-spec`):
  - `docs/adr/0005-reference-image-on-the-design.md`: reference image on the design.
  - `docs/adr/0006-photo-to-pattern-in-the-browser.md`: photo to pattern in the browser.
- On 2026-12-07 the research note was `docs/research/2026-12-07-phase-3b-browser-runtime.md` (uncommitted on the same branch).

## Not verified

- On 2026-12-07 no behaviour on a real iPhone had been verified.

## Integration note

- On 2026-12-07 #65 and #66 both touched the editor and the locales in their planned scope. They have no blocking edge, on purpose; expect to reconcile them at integration.

## Later

- On 2026-12-07 the ADRs and the research note were committed in `design4pro/studio.cimelia.pl@bca8c11` (PR #70), which supersedes "uncommitted" above.
- On 2026-12-07 #61-#68 were built, which supersedes "nothing was built": see [Phase 3b build](2026-12-07-phase-3b-build.md).
- On 2026-12-07 #69 passed as reported by the user, which supersedes "no behaviour on a real iPhone had been verified" as far as that check goes: see [the release](2026-12-07-phase-3b-production-release.md).

## Related

- [User preferences: Phase 3b one-way doors](user-preferences.md#phase-3b-one-way-doors-2026-12-07)
- [Recurring problem: stale worktree base](stale-worktree-base.md)
