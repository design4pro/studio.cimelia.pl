# Retro: single-bead 3D view, spec #170 (2026-12-09)

Scope: prototype for issue #150, spec #170, tickets #173-#184, PR #192 (branch `spec-170-bead-3d`, open, touches List L, the user merges). State at `eb71f90`, integration merge `4e29871`. Sources: the brief's facts as relayed, `scripts/check-bead-3d-budget.mjs` and `scripts/bead-3d-budget.mjs` and `.github/workflows/ci.yml` (line 63) on the branch, the repo's wiki and retros. The session log was not read line by line; token figures, the "waiting on background work" repeats, the early wait loop and the `sed` tick failure are as relayed and not checked in the log. Two greps over the agent files were refused by the rtk hook, so the claim that the builder brief has no base-reset step is unchecked.

## What happened

"implement #150" turned out to be a prototype question. Route: prototyper, stylist, glossarist, spec-writer, slicer, then 12 builders in worktrees (#173-#181), integrator merges, stylist (#182, 258k tokens), translator (#183, 29k), standards-reviewer (64k) and spec-reviewer (97k), one fix builder (159k). Builders ran 64-207k each; integrator runs 18-23k. The budget check (`scripts/check-bead-3d-budget.mjs`) runs in CI and passed; the spec reviewer, not the check, found that the mesh and turning code sat in the up-front editor chunk.

## Candidates, most severe first

### 1. The bundle budget only sees code that carries a marker
Category: automated checks.
Evidence: `scripts/bead-3d-budget.mjs` `MARKERS` lists three string literals (GLSL version line, an OGL warning, `RENDER_MARKER`). Before the third marker, the split `bead-3d.ts` (static) versus `bead-3d-render.ts` (lazy only) leaked mesh and turning code into the editor's up-front chunk and the check stayed green; the spec reviewer found it. The check is wired (`ci.yml` line 63) and works; the gap is the rule for the next lazy-only module.
Proposed change: a line in `CODING_STANDARDS.md`, under the bundle or client-code rules: "A module that must stay out of the up-front chunk gets a string literal listed in `MARKERS` in `scripts/bead-3d-budget.mjs`, and `test/bead-3d-budget.test.ts` checks the copy against the module. A new module split off a lazy chunk is not done until its marker is listed." Mechanical follow-up if the user wants it: have the check fail when a file under `app/lib/beading/` that imports `ogl` or `bead-3d-render` is found in a static chunk by name, not only by marker (a builder task, one ticket).

### 2. A builder's worktree started from main's tip, every time
Category: navigation / automated check.
Evidence: wiki `stale-worktree-base.md` has seven earlier cases (2026-12-06 to 2026-12-08); here again for each builder (as relayed), so the brief needed a reset step each time.
Proposed change: the offer in the Phase 5 retro stands (set `worktree.baseRef` to `"head"` in `.claude/settings.json`; the user edits settings). If that stays unapplied, put one fixed line at the top of `.claude/agents/builder.md`: "First command: `git checkout -B <your branch> <integration branch from the brief>`; run `git log -1 --oneline` and quote it in your first message." Then Matt's briefs stop repeating it.

### 3. Interim "waiting on background work" notices re-delivered a hand-back three times (b179)
Category: tool economy.
Evidence: as relayed, builder #179 (83k tokens) got the same final hand-back delivered three times after "waiting" notices, each costing Matt a turn.
Proposed change: one line in `.claude/agents/builder.md`: "Start no background process you must wait on; run it in the foreground with a timeout. Your only hand-back is the final message, sent once; send no interim notice." Positive wording of an existing habit; keep it short.

### 4. A wait loop on a throwaway PR exited before checks registered
Category: automated check / tool economy.
Evidence: as relayed, `gh pr checks` returns nothing until the checks register, and the loop took empty output as "finished". The probe PR #188 then went red on lint from the probe spec, not from the probe.
Proposed change: a fixed snippet in `docs/agents/issue-tracker.md` (CI waiting): "A CI wait loop exits only when `gh pr checks <n> --json state --jq 'length'` is above 0 and no check is `PENDING` or `QUEUED`. Empty output means not registered yet; keep waiting." For a throwaway PR add: "Run `pnpm lint` on the probe files before pushing; a red lint hides the signal the probe is for."

### 5. Ticking boxes by line number ticked nothing on #181
Category: mechanical mistake.
Evidence: as relayed, a ticket body with a List L paragraph shifts line numbers; `sed` by line did nothing and no error followed.
Proposed change: in `docs/agents/issue-tracker.md` **Progress**: "Tick a box by its text, never by line number, then read the body back and confirm the box shows `[x]`." If ticking recurs, a small script `scripts/tick-box.sh <issue> "<text>"` that fails when the text is not found is the deterministic form; offer it to a builder.

### 6. The accepted deviation (lined Finishes opaque) and the failure message were decided inside the build
Category: none (recorded).
Evidence: stylist decided lined Finishes draw opaque, a deviation from story 9; the failure copy "Press 3D to try again." Both are written in the wiki page, not as rules.

### 7. Stylist at 258k tokens
Category: tool economy.
Evidence: #182 is the largest run in the session. Browser screenshots are the likely cost (not checked). No change proposed without the log; if the next stylist run is as large, split it into one run per screen.
