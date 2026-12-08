# Phase 6 planning

On 2026-12-07 Phase 6 was specified and ticketed on branch `claude/phase-6-planning` (code at `design4pro/studio.cimelia.pl@2c182c6`). On 2026-12-07 nothing had been built.

## Specs and tickets (2026-12-07)

- Spec #75, Phase 6a, palette tools (first): tickets #77-#83.
- Spec #76, Phase 6b, Stock import, Swatch made, bulk actions: tickets #84-#89.
- Ready to start on 2026-12-07: #77, #84, #85, #86.
- #86 (the `bead.swatch_made_at` column) is the only migration. It is on list L (`.github/list-l.txt`), so the user merges it; see [merge rules](2026-12-06-auto-push-and-merge-rules.md#recurring-problem-the-list-l-exception-is-missing-from-the-merge-rules).
- B5, #89 (all-or-nothing apply), needs `warden`.

## Confirmed by the user (2026-12-07)

- Colourways are deferred: Q3 of `docs/plans/beadbrush-parity.md` §7 answered with the recommended option.
- A nullable `bead.swatch_made_at` column.
- Stock import has Add and Set.
- A new route with a 256 KiB body cap.

## Sources (2026-12-07, uncommitted at `2c182c6`)

- ADR 0007, `docs/adr/0007-stock-import-in-the-browser-all-or-nothing.md`.
- `docs/research/2026-12-07-d1-limits-stock-import.md`.

## Open (2026-12-07)

- Whether the account is on Workers Free or Paid was unchecked. The research note records a 10 ms CPU limit per request on Free. Superseded on 2026-12-08, see below.

## Later (2026-12-08)

- Spec #76 was built: [Phase 6b build](2026-12-08-phase-6b-build.md) (`design4pro/studio.cimelia.pl@183e00a`).

- On 2026-12-07 the user confirmed that the Cloudflare account is on Workers Paid (recorded on 2026-12-08, code at `design4pro/studio.cimelia.pl@3c23fe1`). The Free limit above did not apply on that date.
- On 2026-12-08 `docs/research/2026-12-07-d1-limits-stock-import.md` (lines 28 and 75) still recorded the plan as unknown. The wiki pass did not edit it.
- On 2026-12-08 Phase 6a was built, not released: [Phase 6a build](2026-12-08-phase-6a-build.md).
- Superseded on 2026-12-08: "Colourways are deferred" above. The user chose to plan them: [Colourways planning](2026-12-08-colourways-planning.md).

See also [user preferences](user-preferences.md) and [stale worktree base](stale-worktree-base.md).
