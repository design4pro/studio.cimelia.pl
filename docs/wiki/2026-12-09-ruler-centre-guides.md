# Ruler and centre-guide toggles (issue 151)

Dated 2026-12-09. Sources: issue 151, PR 160 (merged into develop as `3817ccf`), build commit `9856558`, fix commit `feeb029`. Retro: [Ruler and centre guides retro](../retro/2026-12-09-ruler-centre-guides.md).

## What was built

On 2026-12-09 the Design editor got a Ruler toggle and a Grid-with-centre-guides toggle (`9856558`, `feeb029`). Paint is ignored under the Ruler (every cell of a drag, after the fix). The Grid shortcut is a plain letter, because `#` was unreachable on AltGr keyboards (the key handler returns on `altKey`; found in review, fixed in `feeb029`). The Polish UI says "Linijka", not "Miarka" (the translator's change). For peyote and brick the centre lines differ from the issue text; accepted and noted on the issue (2026-12-09).

## Route and cost (as relayed, 2026-12-09)

Small clear change: one builder (about 66k tokens, 76 min), standards-reviewer, spec-reviewer and translator in parallel, a fresh fix builder (136k, 30 min), then PR, green CI, merge, close. The stylist was not run, so the centre colour and ruler opacity were not checked in a browser. The perf-probe ran only in the fix pass. Matt closed the issue with a comment and did not tick the acceptance boxes.

## Open

- Full local `pnpm test` and `pnpm test:e2e` were not usable at a machine load average of 200-270 (see [CI and test failures](ci-and-test-failures.md)); CI was the first clean full run.
- Retro proposals (builder load check, AltGr and gesture rules in `CODING_STANDARDS.md`, stylist in route 6, tick boxes) were offers to the user, not applied at the time of writing.
