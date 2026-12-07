# Phase 3b build

On 2026-12-07 Phase 3b (spec #60, tickets #61-#68) was built and opened as [PR #71](https://github.com/design4pro/studio.cimelia.pl/pull/71) into `develop`, head `design4pro/studio.cimelia.pl@8aaf86a`. On 2026-12-07 it was not merged. The claims below held at `8aaf86a`. It touched `migrations/**` and `vitest.config.ts`, so the merge was left to the user ([merge rules](2026-12-06-auto-push-and-merge-rules.md)). Retro: [Phase 3b retro](../retro/2026-12-07-phase-3b-photo-pattern.md).

## Decisions accepted automatically (2026-12-07, `8aaf86a`)

1. The editor crop keeps all ratios and is fitted into the fixed grid without stretching; the margin stays empty.
2. A Bead that lands on no cell is not added to the palette.
3. No Regenerate button: the pattern is remade automatically with a fixed seed.
4. A TOHO Treasure or Aiko Bead with an empty shape stays round, as the spec says. Follow-up: treat it as cylinder.
5. Placement from a stale tab: the last write wins.
6. No confirm before removing the Reference image.
7. Photo mode on `/designs/new` asks no wrist size.
8. The keep-photo offer appears in the editor after Create and keeps the framed photo. A transparent PNG is flattened to white, so reusing it gives white beads.
9. Below `lg`, New design's Create is a bottom bar, in the empty flow too.
10. Pattern speed: a 10 s cap in CI, and 500 ms checked with `STRICT_SPEED=1`.
11. The phone toast position was left as it was, app-wide.

## Not done or unverified (2026-12-07, `8aaf86a`)

- The iPhone and iPad check, #69, was not done. It gates the merge into `main`.
- The deployed Worker was not checked, nor the upload body cap behind Cloudflare.
- The `pagehide` keepalive save on iPad Safari was unverified.
- `Input` and `InputGroup` became 44 px on touch across the whole app.
- Older touch classes at call sites were not moved into `ui/`.
- `isWholeNumber` was not used in `selection-bar` and `resize-dialog`.
- A cap on local Playwright workers was proposed, not measured.
- No sweep existed for orphaned R2 objects.
- Tickets #61-#68 were still open.
- Production migration 0004 needed the user's own yes.

## Later

- On 2026-12-07 PR #71 was merged into `develop` (`design4pro/studio.cimelia.pl@8c1b897`), which supersedes "not merged" above.
- On 2026-12-07 Phase 3b was released to production (`4f7874c`): see [the release](2026-12-07-phase-3b-production-release.md). It supersedes the claims above that #69 was not done, the deployed Worker was not checked, tickets were open and migration 0004 awaited a yes. The release page says what was checked.

## Related

- [Phase 3b planning](2026-12-07-phase-3b-planning.md)
- [CI and test failures](ci-and-test-failures.md)
- [Agent tooling friction](agent-tooling-friction.md)
