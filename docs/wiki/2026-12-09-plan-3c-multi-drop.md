# Plan 3c multi-drop: planning and build (2026-12-09)

Facts as relayed to the wiki on 2026-12-09. Sources: spec #137, tickets #138-#148, PR #162, ADRs 0010 and 0011, the retro [Plan 3c retro](../retro/2026-12-09-plan-3c-multi-drop.md). None is copied in. Branch `claude/plan-3c-multi-drop-de4bc5`, tip `design4pro/studio.cimelia.pl@25c907e`; PR #162 open, not merged as of this write.

## Decisions

- On 2026-12-09 ADR 0010 (Drop count and Fringe in the grid) and ADR 0011 (Design file v2, replaces ADR 0004's format) were written; code `6cd1264` writes version 2 with `drop` and `fringeRows` and reads versions 1 and 2.
- The user approved the migration, the design file v2 and the MCP fields, and decisions D10-D14, on 2026-12-09.
- Brick keeps all four Start corners at every Drop count (a builder call under D10, 2026-12-09).
- The two-row start of a 2- or 3-drop brick zips by Stitch group (D13, 2026-12-09).
- Polish terms (2026-12-09): "grupa koralików" for Stitch group (user-reviewed); "frędzle"/"frędzel" for Fringe/strand, replacing "nitka" (translator, `c9a95ee`, awaiting the user's confirmation); "Technika"; "nabieranie po N".

## Recurring problems seen

- Machine load of 150-290 (Spotlight indexing worktrees, not our processes) made builders skip full suites and e2e. With builders done, the full suite takes about 60 s and e2e about 6 min (`--workers=2`); run them at close-out.
- A local test helper named `after` or `before` trips Biome `noDuplicateTestHooks` (9 errors, #148).
- Two tickets that both add `drop` (#143 and #147) left duplicate object keys after merge; integrators now typecheck after each merge.
- A real bug found only by e2e under load: `fringeOpen` and `fringeRows` missing from the `overlays` `useMemo` deps (`25c907e`); Biome had only warned (`useExhaustiveDependencies` is `warn` in `biome.json`).
- Develop's `editor-ruler-grid.spec.ts` phone test failed on develop alone (menu closing race); one wait fixed it in this PR (`648e93f`).
- The standards review found a stale `saveTracker` guard (cols and rows only, now plus fringeRows).
- The classifier twice refused an Agent call mixed with other calls in one message.

## Open

Retro candidates await the user's approval (see the retro). The Polish "frędzel" choice is unconfirmed.
