# Colourways build

On 2026-12-08 spec #105 (tickets #106-#114) was built on `feat/colourways`, code head `design4pro/studio.cimelia.pl@0cb26a5`, base `develop` at `5b7c88e`. PR #117 into `develop` was open on 2026-12-08, for the user to merge because of migration 0006. No release was part of the task. See [planning](2026-12-08-colourways-planning.md) and the [retro](../retro/2026-12-08-colourways-build.md).

On 2026-12-08 the checks at `0cb26a5`, as reported: typecheck exit 0, 4197 unit tests passed (2 skipped), 146 e2e tests passed, lint 0 errors and 132 warnings. CI on the PR was still running when this was written.

## Decisions accepted automatically (2026-12-08, `0cb26a5`)

Source: the [comment on #105](https://github.com/design4pro/studio.cimelia.pl/issues/105#issuecomment-7526653827), which gives the reasons. The user can overrule any of them to reopen it.

- Print page: an empty `?colorway=` picks the unnamed Colourway; an absent or unknown one picks the current one.
- The default labels "Original" and "Oryginalna" are refused by the editor only.
- Deleting a Colourway shows an Undo toast.
- Polish term "kolorystyka", unnamed default "Oryginalna".
- List order: unnamed first, then by name.
- A save without the Colourway fields, on a Design that has others, is refused as `conflict` (409).
- Palette row labels end with the symbol; Replace and Match have their own text with several Colourways.
- The Colourway name prints on the cover only.
- Security fix: control characters stripped, a 413 is not retried, no storage quota.
- Name uniqueness: the save schema plus the revision-checked update (ADR 0008).

## Left open for the user (2026-12-08, `0cb26a5`)

Source: the body of PR #117. Each had a recommendation and no answer when this was written.

1. Security, low: one account could store about 550 MB against about 75 MB before; D1 holds 10 GB and signup was open. Not fixed. Recommended: a follow-up issue for a cap per Design or per user.
2. #112 asks for the Colourway name beside "Subtracted on" in the editor, which had no such line; the bead list had it. Recommended: drop "the editor" from the ticket and spec.
3. A stored colour label made only of control characters failed to save. Recommended: leave it. The warden's re-check added that autosave retried that failure, which the PR body did not say.

On 2026-12-08 two boxes stayed open for these: the warden box on #105 and box 2 of #112.

## Also not done (2026-12-08, `0cb26a5`)

- The PR body asks for one save over 64 KiB on staging after the merge; the production D1 size limit for one value was unverified.
- `designs.save.tooLarge` and the changed `designs.colourways.count` strings were added after the translator's last check.

## Closed (2026-12-08, `58273e6`)

This section updates the open state above.

- [PR #117](https://github.com/design4pro/studio.cimelia.pl/pull/117) was merged as `58273e6` and the staging deploy succeeded. It was not released to `main`.
- The user said "Yes, close them" to dropping the editor "Subtracted on" line from the requirement (bead list only) and to deferring the storage cap to [#119](https://github.com/design4pro/studio.cimelia.pl/issues/119). #105 and #106-#114 are closed.
- A save over 64 KiB was not yet tried on staging.
- The CI e2e job hit its 20-minute limit on PR #117; the limit was raised to 35, and a session was working on sharding.
- Retro suggestions 3-8 were applied in PR #118. Suggestions 1, 2 and 9 were not; for 9, the worktrees are removed.
