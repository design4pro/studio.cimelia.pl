# Design 3D view (2026-12-10)

On 2026-12-10 the user asked for a 3D view of the whole bracelet like beadbrush.app. Spec #201, tickets #202-#213, [ADR 0014](../adr/0014-design-3d-view-instanced-ogl.md) (committed as `design4pro/studio.cimelia.pl@1a743b7`). PR #221 was merged into `develop` the same day as `design4pro/studio.cimelia.pl@3f5dcc2`, with CI green. Not released to `main` then.

## Released to production (2026-12-10, `3320e32`)

On 2026-12-10 the Design 3D view went live with release PR #218 (merge `design4pro/studio.cimelia.pl@3320e32`, Worker version `0455a566-621c-454c-a8b4-4a5a08cdcc65`). Checks and rollback: [deploy record](../deploy/2026-12-10-design-3d-view-production.md).

- Before the release the user checked the view on a real tablet: "checked, works on a tablet". No frame-rate figure was given.
- Not checked on production (`3320e32`): the signed-in 3D view and the tablet sidebar.
- Retro fixes landed in #223 and #224 (`5bfe76e`): CI fails above the lint baseline of 132 warnings, and local e2e is refused above load 30.

## Release blocker (cleared 2026-12-10)

At `3f5dcc2`, #213 (`ready-for-human`: frame rate on a real tablet at 30,000 cells, Flat and Worn, with see-through Finishes) was open and blocked the release to `main`, with #201 open for that one box. By the release (`3320e32`) the deploy record shows #201 to #213 closed with no unticked box.

## Decisions accepted automatically (2026-12-10, the user may overrule)

The full list with reasons is in ADR 0014 and in #201 under "Decisions accepted automatically". In short, as of `3f5dcc2`:

- The roadmap's "3D preview: never by default" was reversed because the user asked.
- Name "Design 3D view", modes Flat and Worn (Płasko, Na ręce).
- Both modes for loom, peyote and brick; Flat only for brick with Fringe; stringing is a closed strand in Worn.
- Worn: the ends meet, no clasp. Warps and the Cone ending not drawn.
- One instanced mesh per Palette entry; see-through Finishes in a second blended pass without per-bead sorting.
- A coarser bead mesh above 5,000 cells.
- Drag, arrows, wheel, pinch, + and -, Reset view; no automatic turning.
- "3D view" in the editor's menu, full-screen dialog, Current colourway, no schema change.
- A second lazy chunk `design-3d.client`, at most 35 kB gzip; without WebGL2 a message only.
- The spec writer's choices: the dialog opens in Flat every time; a failed chunk load shows a message and reopening retries.

## Deviations from the spec (2026-12-10, `3f5dcc2`, from the #201 comment)

- Peyote in Worn: the circumference is rows times bead height, not the beadwork length, so the staggered ends interlock (fixed in `4874f8f` after the spec review).
- The failure message also has a Close button.
- Retry by reopening was proven only in Chromium on the dev server.

## CI as the e2e gate, once

On 2026-12-10 local e2e could not pass under load from other projects' test runs. Asked whether CI could run the browser tests although they were not green locally, the user answered "Yes, use CI". The answer covered PR #221 only. All four CI e2e shards passed (`3f5dcc2`). See [CI and test failures](ci-and-test-failures.md).

## What the run left open (2026-12-10)

- #207 (`e7e60c0`, merged as `dbc0f21`) landed after both reviews and was not reviewed.
- `pnpm lint:count` showed 133 warnings at `3f5dcc2` against the 132 in `CLAUDE.md`; the extra one was traced to `app/components/sidebar-default.tsx:20`.

Process problems and proposed changes: [retro](../retro/2026-12-10-design-3d-view.md).
