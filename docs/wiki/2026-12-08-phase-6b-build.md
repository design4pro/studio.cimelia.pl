# Phase 6b build (Stock import, Swatch made, Bulk actions)

On 2026-12-08 Phase 6b (spec #76, tickets #84-#89) was built on branch `feat/phase-6b-stock-bulk`, tip `design4pro/studio.cimelia.pl@183e00a`, from `develop` at `2117d5e`. On 2026-12-08 PR #95 into `develop` was open. It holds a migration (list L), so the user merges it; #84-#89 and #76 were to be closed after that merge. Nothing was released. See [Phase 6 planning](2026-12-07-phase-6-planning.md), [Phase 6a build](2026-12-08-phase-6a-build.md) and the [retro](../retro/2026-12-08-phase-6b-stock-bulk.md).

Update, 2026-12-08: PR #95 was merged, which supersedes "was open" above. See [applying the Phase 6b retro](2026-12-08-phase-6b-retro-apply.md).

## Checks (2026-12-08, `d7ab16d`)

- Typecheck exit 0; `pnpm test` 3916 passed, 2 skipped; lint 0 errors, 132 warnings; `pnpm test:e2e` 134 passed (fix builder's report).
- Warden's one medium finding (no length limit on imported brand and code) was closed, and warden passed the route on `d7ab16d`.

## Decisions accepted automatically (2026-12-08, `183e00a`)

Stock import:

- "One package" travels as quantity `"pack"`; no package size gives `bad_quantity` with its own copy.
- A Bead linked to an Item under another code, or no code, resolves to that Item.
- An archived Bead with no Item imports as a new Item.
- "Set 0" on a new Bead creates the Item with no stock movement.
- The pasted list clears after a successful apply.
- Apply uses LEFT JOIN plus unary `+`; `conflict` also covers a taken brand and code, a deleted Category or Bead, and an archived Item.
- Import limits: code 64 characters, brand 200.

Bulk actions and Swatch made:

- Bulk archive has no confirm dialog.
- Top-up includes selected archived Items, which stay archived.
- Items already at the target Location or Category count as skipped.
- Already-marked Beads keep their date (`swatch_already_made`); the Beads of selected archived Items are marked too.

## Open follow-ups (2026-12-08, `183e00a`)

- Unit display does not follow plurals ("5 szpula", "3 spool").
- At 375 px in Polish the inventory filter selects truncate; this was older than Phase 6b.
- A Windows-1250 CSV and an "Ilość" header were not handled.
- The translator had not seen three Polish strings from the fix pass.
- The focus check was not run on the phone sheet.
- The too-long messages did not name the line.
- Quantities had no upper limit.
- After the staging deploy, still to check: `/stock-import` request framing, a maximal 5 000-row preview and apply (time, `rows_read`), and the production query plan.
