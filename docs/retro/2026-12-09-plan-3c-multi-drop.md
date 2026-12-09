# Retro: Plan 3c multi-drop build, 2026-12-09

Scope: session `6a8ab8dc`, branch `claude/plan-3c-multi-drop-de4bc5`, PR #162, spec #137, tickets #138-#148, tip `25c907e`. Sources: the brief's facts as relayed by the lead, the repo at `25c907e` (`package.json`, `biome.json`, ADRs 0010 and 0011). The transcript was not read line by line; token figures and counts are as relayed.

## What happened

The user approved the migration/design file v2/MCP fields and decisions D10-D14, then asked to implement spec #137. Route: glossarist prep, grill-with-docs (auto-accept), spec-writer, slicer (11 tickets), implement-spec with builders in worktrees, an integrator per ticket, then close-out: standards-reviewer, spec-reviewer, a fixer builder, translator, three bug-hunters, full e2e, PR. Machine load of 150-290 (Spotlight indexing worktrees) made builders skip the full suite and e2e. e2e under load found a real bug the lint already warned about (missing `overlays` memo deps, fixed in `25c907e`).

## Candidates, most severe first

### 1. A missing hook dependency is only a warning
Category: automated check (mechanical).
Evidence: `biome.json` line 43 sets `useExhaustiveDependencies` to `warn`; the missing `fringeOpen`/`fringeRows` in the `overlays` `useMemo` deps (fixed in `25c907e`) sat among the 132 baseline warnings and cost a late e2e find. `pnpm lint` passes with warnings.
Proposed change: fix the existing warnings of this rule (including a stable `onDelete` in `routes/design.tsx`), then set `"useExhaustiveDependencies": "error"` in `biome.json`. A fresh `builder` applies it; the user approves first.

### 2. Full suite and e2e skipped under load
Category: tool economy / process.
Evidence: builders skipped full runs at load 150-290; with builders finished the suite takes about 60 s and e2e about 6 min with `--workers=2`.
Proposed change, in `docs/agents/spec-implementation.md` (builder step): "A builder runs lint, typecheck and the tests of the files it touched. The full `pnpm test` and `pnpm test:e2e --workers=2` run once, at close-out, when no builder is running." Offer to the user; a fresh `builder` applies it.

### 3. Merge of two tickets that touch the same field breaks the build
Category: automated check.
Evidence: #143 and #147 both added `drop` (print-sheet, `designStats`) and left duplicate object keys after merge. The integrator now typechecks after each merge.
Proposed change: in `.claude/agents/integrator.md`, add the completion criterion: "After each merge, `pnpm typecheck` is green before the next merge." Offer to the user.

### 4. Local test helper named `after`/`before` trips a lint rule
Category: automated check (already caught: Biome `noDuplicateTestHooks`, 9 errors, #148).
Evidence: the check exists and fired; the finding is that the builder ran lint late. Proposed change: none to the rule; add to `.claude/agents/builder.md` "Name test helpers by what they do (`afterReset`), never `before` or `after`." Low value alone; fold into candidate 2's edit.

### 5. A new field that changes reading order leaves old optimistic-lock guards stale
Category: coding standard (judgement).
Evidence: the standards review found the `saveTracker` guard (`app/server/inventory/designs.ts` line 975) checking `cols`/`rows` only; it needed `fringeRows` too.
Proposed change in `CODING_STANDARDS.md`: "A field that changes what a stored position means (reading order, Line numbering) is added to every guard that compares dimensions before a write; grep each `saveTracker`-style check when adding one." Needs the user's approval.

### 6. Classifier refuses an Agent call sent with other calls
Category: tool economy / safety rule.
Evidence: twice, an Agent call mixed with other calls in one message was refused.
Proposed change, in `.claude/agents/matt.md`: "Send an Agent call alone in its message." Offer to the user.

### 7. The `rtk` hook rewrites `pnpm exec biome format`
Category: navigation.
Evidence: the rewrite hid or altered output; `rtk bypass pnpm exec biome check --write` works. Open since earlier retros (see [agent tooling friction](../wiki/agent-tooling-friction.md)). Proposed change: one pointer line in `docs/agents/README.md`: "To format, run `rtk bypass pnpm exec biome check --write <files>`."

### 8. develop's phone e2e test failed on develop alone
Category: automated check.
Evidence: `editor-ruler-grid.spec.ts` (menu closing race) failed with no change from this PR; one wait fixed it here (`648e93f`). A flaky test on `develop` costs every PR a rerun; CI cannot see it until a PR runs. No new rule; note for the next CI-failures review.

## Smaller notes

- Agent run sizes as relayed: builders #142 62-72k, #147 155k, #143 183k, #148 137k; review fixer 210k; standards-reviewer 167k; spec-reviewer 135k; bug-hunters 98k and 79k; test fixers 37k and 106k; translator 25k; integrators 18-34k. Builders over 150k are an open pattern (see [colourways build retro](2026-12-08-colourways-build.md)).
- Polish term "frędzel" (replacing "nitka", `c9a95ee`) awaits the user's confirmation.
