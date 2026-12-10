# Single-bead 3D view: spec #170 build (2026-12-09)

State: branch `spec-170-bead-3d` at `design4pro/studio.cimelia.pl@eb71f90` (integration merge `4e29871`). PR #192 was open on 2026-12-09, touches a List L path, so the user merges it. Tickets #173-#184. Sources: spec #170, PR #192, [retro](../retro/2026-12-09-bead-3d-build.md); not copied in.

## Route

On 2026-12-09 the user said "implement #150", which was a prototype question. Matt ran a prototype, then stylist, glossarist, spec-writer and slicer (spec #170, tickets #173-#184), then on "implement #170" 12 builders in worktrees (#173-#181), integrator merges, stylist #182, translator #183, standards-reviewer, spec-reviewer and one fix builder. Tokens per run, approx, as relayed: builders 64-207k (b177 119k, b178 207k, b179 83k, b180 95k, b181 64k), stylist 258k, translator 29k, fix builder 159k, integrator 18-23k each, reviewers 64k and 97k.

## Decisions (2026-12-09, `eb71f90`)

- OGL pinned at 1.0.11, with our own shader.
- The 3D code is a lazy `*.client` chunk of at most 30 kB gzip, checked by `scripts/check-bead-3d-budget.mjs` in CI (`ci.yml` line 63), with ADR 0013.
- A fallback sprite shows when 3D cannot run.
- Lined Finishes are drawn opaque: the stylist's decision, an accepted deviation from story 9.
- The failure message is "Press 3D to try again."
- Two modules: `bead-3d.ts` (static) and `bead-3d-render.ts` (lazy only). The spec reviewer found mesh and turning code leaking into the editor's up-front chunk; the budget check did not, until a third marker (`RENDER_MARKER`) was added to `scripts/bead-3d-budget.mjs`.

## Problems (as relayed, not checked in the log)

1. Builders sent "waiting on background work" interim notices and the same hand-back arrived three times (b179): wasted turns. See [agent tooling friction](agent-tooling-friction.md).
2. Each builder's worktree started from `main`'s tip, not the integration branch; every brief needed a reset. See [stale worktree base](stale-worktree-base.md).
3. On a throwaway CI PR `gh pr checks` returned nothing until checks registered, and the first wait loop exited early. See [CI and test failures](ci-and-test-failures.md).
4. The first throwaway PR (#188) went red on lint from the probe spec, not the probe.
5. The static-chunk budget had only text markers, so code with no OGL or GLSL text leaked until review.
6. A ticket body with a List L paragraph shifts line numbers, so `sed` by line number ticked nothing on #181; tick by text.

## Open

PR #192 not merged on 2026-12-09; acceptance boxes and staging checks not reported.
