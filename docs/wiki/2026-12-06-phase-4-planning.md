# Phase 4 planning: Bead Mode, Deduction, shopping list, MCP design tools

On 2026-12-06 (code at `design4pro/studio.cimelia.pl@146cf11` on `develop`), Matt grilled and specified Phase 4: Bead Mode, Deduction, the shopping list and the MCP design tools.

## Decisions

- On 2026-12-06 the spec was published as issue https://github.com/design4pro/studio.cimelia.pl/issues/26, with tickets #27 to #37. The frontier (tickets with nothing blocking them) is #27, #28 and #29.
- On 2026-12-06 three ADRs recorded the data rules. As of `146cf11` they were uncommitted in the working tree, together with a modified `GLOSSARY.md`:
  - `docs/adr/0001-one-deduction-per-design.md`: one deduction per design, undo, cascade on design delete.
  - `docs/adr/0002-shopping-list-of-catalog-beads.md`: shopping list of catalog beads, add-to-stock as one guarded batch, cascade on bead delete.
  - `docs/adr/0003-bead-mode-progress-on-the-server.md`: Bead Mode progress is kept on the server, last write wins.
- The ADRs hold the reasoning; read them, this page does not repeat it.

## Related

- [User preferences: confirmation and device](user-preferences.md)
- [Recurring problem: stale plan status lines](plan-status-lines-go-stale.md)
