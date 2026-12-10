# Wiki index

Dated memory for the agents working on Cimelia Studio. Every claim is dated, and a claim about code cites its commit. See `.agents/skills/mattpocock/chief-of-staff/SKILL.md` for the rules. Sources (issues, PRs, transcripts, reports) are cited, never copied in.

On 2026-12-06 the wiki started.

## Decisions

- [Phase 4 planning](2026-12-06-phase-4-planning.md): 2026-12-06, Bead Mode, Deduction, shopping list and MCP design tools specified (spec #26, tickets #27-#37, ADRs 0001-0003).
- [Phase 4 build](2026-12-06-phase-4-build.md): 2026-12-06, CSRF per-route JSON, empty Deduction refused, warning token, `full-bar`, `canAutoTurn`; PR #38 status and follow-ups; update: #38 merged, release PR next.
- [Phase 4 production release](2026-12-06-phase-4-production-release.md): 2026-12-06, Phase 4 live (PR #53, `d19d74e`); release PRs must be merged with "Create a merge commit"; #50 squash failed the staged gate; GitGuardian false positive; what is still open.
- [Auto push and merge rules](2026-12-06-auto-push-and-merge-rules.md): 2026-12-06, PR #40: Matt pushes, opens the PR and merges into `develop` on green; `main`, production, secrets, Cloudflare, force-push and data deletion still need a yes.
- [Phase 5](2026-12-07-phase-5.md): 2026-12-07, Design file v1 (ADR 0004), code match ignores case, 8 mm cell cap, CI limit 30; PR #56 merged; CI split (PR #57, `26273c1`) merged; Phase 5 live (PR #55, `50f31b1`); signed-in checks not reported.
- [Phase 3b planning](2026-12-07-phase-3b-planning.md): 2026-12-07, spec #60, tickets #61-#69, ADRs 0005 and 0006; planned, with #69 as the gate before `main`; later built and released.
- [Phase 3b build](2026-12-07-phase-3b-build.md): 2026-12-07, PR #71 (`8aaf86a`), later merged (`8c1b897`); eleven decisions accepted automatically; what was not done or verified then.
- [Phase 3b production release](2026-12-07-phase-3b-production-release.md): 2026-12-07, PR #73 (`4f7874c`) live, migration 0004 applied, smoke checks healthy, #69 passed as reported, #60-#69 closed; signed-in checks not reported.
- [Phase 6 planning](2026-12-07-phase-6-planning.md): 2026-12-07, specs #75 (palette tools, first) and #76, tickets #77-#89, ADR 0007; colourways deferred (superseded 2026-12-08); #86 the only migration; nothing built then; update 2026-12-08: Workers Paid confirmed.
- [Colourways planning](2026-12-08-colourways-planning.md): 2026-12-08, spec #105, tickets #106-#114, ADR 0008, ADR 0004 amended; #108 has the migration so the user merges it; nothing built then.
- [Colourways build](2026-12-08-colourways-build.md): 2026-12-08, spec #105 built at `0cb26a5`; decisions accepted automatically; update: PR #117 merged (`58273e6`), staging deployed, #105-#114 closed, storage cap deferred to #119, not released; a save over 64 KiB not yet tried on staging.
- [Phase 6a build](2026-12-08-phase-6a-build.md): 2026-12-08, palette tools built at `3c23fe1`, PR to follow, not released; decisions accepted automatically and open follow-ups.
- [Phase 6b build](2026-12-08-phase-6b-build.md): 2026-12-08, Stock import, Swatch made and bulk actions at `183e00a`, PR #95 open for the user to merge, not released; decisions accepted automatically and open follow-ups; update: #95 merged.
- [Applying the Phase 6b retro](2026-12-08-phase-6b-retro-apply.md): 2026-12-08, PR #96 (`0d0d3f3`); one reissue of a refused call allowed per run; no agent could apply an approved `CLAUDE.md` line; unbounded MCP strings open in another session.
- [MCP tool input bounds](2026-12-08-mcp-schema-bounds.md): 2026-12-08, tool strings bounded and tested at `98fbc3e`; templates and prompts stay empty or get covered; number limits open; #96 merged by the user.
- [Number input bounds and the stock limit](2026-12-08-mcp-number-bounds.md): 2026-12-08, numbers bounded and an Item's stock capped at 1,000,000 at `fe7904a`; Undo may exceed the cap; four follow-ups open then; update: PR 99 merged (`6b4494d`), and a read-only production count found no rows over the limits (a snapshot; limits not in `main` then).
- [Stock integrity gaps](2026-12-08-stock-integrity-gaps.md): 2026-12-08, the removal floor, repair of non-finite stock and a minimum package size at `aa676c2`, on PR 99's head; four follow-ups not done then; update: PR 100 merged into `develop` (`4b60ce8`).
- [CI e2e shards](2026-12-08-ci-e2e-shards.md): 2026-12-08, four shards, `fail-fast: false`, 15 minutes per shard at `5e4a461`; PR 121 open for the user to merge then; shard times not measured and the matrix verdict behind `check` unverified; update: shards 5.7 to 6.9 minutes, the verdict proven, limit 12 (`3de1b6a`), green run not yet seen then.
- [Bash-only versus standard tools](2026-12-08-bash-only-comparison.md): 2026-12-08, one part of #119 at `5c848d6`; less tool output with Bash, both Bash runs stopped by the worktree guard, no quality comparison; the lead's recommendation not decided by the user.
- [Subagent starting context](2026-12-08-subagent-starting-context.md): 2026-12-08, a separate session's untested estimates (role agents 73-89k; allowlists taking a builder from about 78k to 28k); main checkout 181 commits behind, then updated to `5c848d6`; update: one probe `integrator` with an allowlist used 19k against 77k, a full merge not tried.
- [Trimming subagent starting context](2026-12-09-context-trim.md): 2026-12-09, allowlists for 18 agents (PR 123, `2583c0d`) and the argent and translator trim (PR 126, `bab79fa`); bug-hunter 20.5k and stylist 30.8k against 67-77k; agent files freeze at session start; Cloudflare write tools still open.
- [Design size cap](2026-12-09-design-size-cap.md): 2026-12-09, ADR 0009 (256 KiB per Design, strip control characters), PR #129 (`fb1e6f0`) merged into develop, released via PR #124 (`e700077`, no migration); signed-in flows not verified; follow-up #130.
- [Automatic follow-up after a release merge](2026-12-09-auto-release-followup.md): 2026-12-09, PR #131 `watch-release.sh` polling watcher and rules; not yet run for real; three wait points open.
- [Palette row preview popover](2026-12-09-palette-row-preview-popover.md): 2026-12-09, #149 built and merged into develop (PR #161, `e02ea93`); Radix Popover not hover-card, info button for touch, `PickerBead` widened; touch, screen reader and phone not verified; #150 and four follow-ups open.
- [Plan 3c multi-drop](2026-12-09-plan-3c-multi-drop.md): 2026-12-09, spec #137, tickets #138-#148, ADRs 0010 and 0011 (design file v2), PR #162 open at `25c907e`; brick keeps four Start corners, Stitch-group zip, Polish terms; load, lint and merge problems.
- [Ruler and centre-guide toggles](2026-12-09-ruler-centre-guides.md): 2026-12-09, issue 151, PR 160 (`3817ccf`); plain-letter Grid key for AltGr, paint ignored under the Ruler on every drag event, "Linijka"; stylist not run; acceptance boxes not ticked.
- [Bead 3D build](2026-12-09-bead-3d-build.md): 2026-12-09, spec #170, PR #192 (`eb71f90`, open, List L): OGL 1.0.11, lazy chunk at most 30 kB gzip checked in CI, lined Finishes opaque, a module split the budget check missed until a marker was added; six process problems.
- [Loom Warps and Cone ending build](2026-12-10-loom-warps-cone-build.md): 2026-12-10, spec #153 closed at `173607f`; ADR 0012; Design file version 3; not checked in a browser.
- [Unblocking the release](2026-12-10-release-unblock.md): 2026-12-10, #197 live at `1eb5a05` with releases #159, #189 and #197 and migrations 0007 and 0008; two earlier release runs failed (apt packages; single-parent `7add88a` refused by the staged gate); PR #199 merged `main` back; stale preflights, a watcher timeout; merge-commit-only ruleset for `main` proposed, not done; #170 and #184 closed with the tablet box unticked.
- [Tablet sidebar fix](2026-12-10-tablet-sidebar-fix.md): 2026-12-10, PR #215 (`c3eca95`), session cookie `sidebar_open`, collapsed by default only on a touch portrait tablet, 3.75rem touch rail; accepted automatically; not released then; real iPad Safari not verified.

## User preferences

- [User preferences](user-preferences.md): 2026-12-08, auto-accept except hand-confirmed data-deleting rules; Bead Mode tablet first; picks the recommended option on every one-way door; prefers fewer stops, merged #38 themselves; enabled Auto-fix themselves; asked for E2E as its own CI job; confirmed the three Phase 3b one-way doors (remote migration still needs its own yes); ticket issues close after the production release (superseded 2026-12-08); confirmed the Phase 6 decisions; wants spec checkboxes ticked and issues closed as work finishes, and spec runs that start sessions and sub-agents without confirmation; chose to plan colourways and confirmed the recommended option on its four decisions; 2026-12-09 asked for automatic follow-up after a release merge and chose strip-not-refuse and a per-Design cap; 2026-12-09 no attribution lines in commits and PR bodies; 2026-12-10 Matt merges develop-flow PRs himself, by auto-merge or a CI watcher, and never asks for "merge" while only CI is pending; said again the same day (`c3eca95`): every PR gets auto-merge ticked or a watcher script.
- [Auto-merge preference](2026-12-10-auto-merge-preference.md): 2026-12-10 (`173607f`), Matt turns on auto-merge for a PR into `develop` himself, or runs a background CI watcher that merges on green or gets the failure fixed; list L and `main` limits unchanged; update: said again at `c3eca95`, the `merge-into-develop.sh` watcher covered it.

## Recurring problems

- [Squash-merged release PR fails the staged gate](2026-12-06-phase-4-production-release.md#recurring-problem-squash-merging-a-release-pr): 2026-12-06, #50 squash stopped the production deploy; always ask for "Create a merge commit". 2026-12-10: [again with #189](2026-12-10-release-unblock.md#recurring-problem-release-pr-merged-without-a-merge-commit) (single-parent `7add88a`), which also needed `main` merged back into `develop`.
- [Release preflight goes stale](2026-12-10-release-unblock.md#rules-and-cautions): 2026-12-10 (`1eb5a05`), merges into `develop` voided two merge commands; check auto-merge on open PRs first; the 45 minute watcher can time out before the user merges.
- [Playwright system packages fail to install](2026-12-10-release-unblock.md#recurring-problem-playwright-system-packages-fail-to-install): 2026-12-10, one e2e shard of a release run (`2686bfe`) failed on apt font packages; looked transient.
- [Plan status lines go stale](plan-status-lines-go-stale.md): 2026-12-06, `docs/plans/` status lines lag shipped work; check git.
- [Shopping-list keyed-fetcher bugs](shopping-list-keyed-fetcher-bugs.md): 2026-12-06, toasts lost on row unmount and a 4xx cancelling a reload; fixed in PR #39; audit other screens.
- [e2e cold-start reload](e2e-cold-start-reload.md): 2026-12-06, fixed in PR #38 with an experimental flag and a `cold-start` project.
- [Stale worktree base](stale-worktree-base.md): 2026-12-07, session and builder worktrees started at an old commit, twice running; again in Phase 3b, Phase 6 planning and the Phase 6a build.
- [List L missing from the merge rules](2026-12-06-auto-push-and-merge-rules.md#recurring-problem-the-list-l-exception-is-missing-from-the-merge-rules): 2026-12-07, `.github/list-l.txt` reserves some `develop` merges for the user; `CLAUDE.md` and `matt.md` did not say so, and the wrapper script was absent. 2026-12-08: the exception was written in `910fcdd`. 2026-12-09: a hand-typed check still missed `migrations/**` on #169.
- [Agent tooling friction](agent-tooling-friction.md): 2026-12-07, rtk rewrites (including a false "No issues found" from lint, 2026-12-08), isolation refusals (including edits to another agent's worktree), classifier denials, context overflow, auto compaction (2026-12-08), `gh event listen` 403 (2026-12-08), a retrospector run stopped on a "no verdict" (2026-12-08), builders far over 150k tokens again (2026-12-08, `0cb26a5`), no wake on CI success (2026-12-08, `5e4a461`), a foreign-worktree hook block and more rtk "no verdict" refusals (2026-12-09), no `.dev.vars` so no browser check, and a Design file version check overtaken by a release merge (2026-12-09, `173607f`).
- [CI and test failures](ci-and-test-failures.md): 2026-12-07, 15-minute cancel hid an e2e race, one unexplained test failure, a truncated merge resolution, timeouts under machine load, a canvas-size race that sharding exposed (2026-12-08, `abbf703`), a 1 s `check` failure that passed on re-run (2026-12-09), load average 200-270 making local full runs unusable (2026-12-09, `3817ccf`), an e2e shard cancelled by timeout on #187 with PR #167 still open (2026-12-09, `924ff5d`).

## Retros

- [Phase 4 retro](../retro/2026-12-06-phase-4-bead-mode.md): 2026-12-06, worktree base, lint wiring, e2e port and state, 11 candidates.
- [Phase 5 retro](../retro/2026-12-07-phase-5-print-share-design-file.md): 2026-12-07, secrets listing attempt, stale instructions, worktree base, 12 candidates.
- [Phase 3b retro](../retro/2026-12-07-phase-3b-photo-pattern.md): 2026-12-07, list L merge rule, rtk refusals, load timeouts, unwired speed budget, 9 candidates.
- [Phase 6a retro](../retro/2026-12-08-phase-6a-palette-tools.md): 2026-12-08, list L still unwritten, false lint output, 81k starting context, 10 candidates.
- [Phase 6b retro](../retro/2026-12-08-phase-6b-stock-bulk.md): 2026-12-08, unbounded request strings caught only by warden, the denial rule against the retry message, four compacted runs, 9 candidates.
- [Phase 6b retro, applying it](../retro/2026-12-08-phase-6b-retro-apply.md): 2026-12-08, approved `CLAUDE.md` changes with no applier, refused edits beside a Bash call, 3 candidates.
- [MCP tool input bounds retro](../retro/2026-12-08-mcp-schema-bounds.md): 2026-12-08, refused calls reissued without a yes, number limits, merge listener 403, 5 candidates.
- [Number input bounds retro](../retro/2026-12-08-mcp-number-bounds.md): 2026-12-08, refused calls reissued and mostly unreported, no standard for limits on stored totals, limits typed into copy, 3 candidates.
- [Stock integrity gaps retro](../retro/2026-12-08-stock-integrity-gaps.md): 2026-12-08, unreported refused calls, a new limit missing from some readers, stock write rule still unwritten, 4 candidates.
- [Colourways build retro](../retro/2026-12-08-colourways-build.md): 2026-12-08, reissued refusals, builders over 150k, strings that skipped the translator, byte caps and D1 parameter limits, 9 candidates.
- [CI e2e shards retro](../retro/2026-12-08-ci-e2e-shards.md): 2026-12-08, an unproven claim behind the required check, an unreported refusal, after-times open, a stale checkout, 4 candidates; update: the claim proven and a canvas-size race follow-up added.
- [Context trim retro](../retro/2026-12-09-context-trim.md): 2026-12-09, Cloudflare write tools on `releaser` and `matt`, a stale README line, agent files frozen at session start, 5 candidates.
- [Palette preview popover retro](../retro/2026-12-09-palette-row-preview-popover.md): 2026-12-09, shard limit headroom, builder size, no browser, data clumps, detached check chain, 5 candidates.
- [Plan 3c retro](../retro/2026-12-09-plan-3c-multi-drop.md): 2026-12-09, hook deps only a warning, full suites skipped under load, duplicate keys after merge, stale optimistic-lock guard, 8 candidates.
- [Ruler and centre guides retro](../retro/2026-12-09-ruler-centre-guides.md): 2026-12-09, local runs under load, AltGr shortcut rule, gesture-wide input rule, stylist skipped, 8 candidates.
- [Bead 3D retro](../retro/2026-12-09-bead-3d-build.md): 2026-12-09, budget markers, worktree base again, repeated hand-backs, early CI wait loop, ticking by line number, 7 candidates.
- [Loom Warps and Cone ending retro](../retro/2026-12-10-loom-warps-cone.md): 2026-12-10, hand-typed List L check, nothing wakes Matt on green CI, no browser check, shard timeout, 6 candidates.
- [Release unblock retro](../retro/2026-12-10-release-unblock.md): 2026-12-10, `main` accepts a squash, merge command lacks `--merge`, release PR body silent on the method, stale preflight, watcher timeout, 6 candidates.
- [Tablet sidebar retro](../retro/2026-12-10-tablet-sidebar.md): 2026-12-10, a touch test that ignored the existing helper failed CI twice, long commands pushed to the background, a source mutation left in the tree, `CLAUDE.md` and `matt.md` disagreeing on auto-merge, 6 candidates.

## Subsystems

_No pages yet._
