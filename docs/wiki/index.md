# Wiki index

Dated memory for the agents working on Cimelia Studio. Every claim is dated, and a claim about code cites its commit. See `.agents/skills/mattpocock/chief-of-staff/SKILL.md` for the rules. Sources (issues, PRs, transcripts, reports) are cited, never copied in.

On 2026-12-06 the wiki started.

## Decisions

- [Phase 4 planning](2026-12-06-phase-4-planning.md): 2026-12-06, Bead Mode, Deduction, shopping list and MCP design tools specified (spec #26, tickets #27-#37, ADRs 0001-0003).
- [Phase 4 build](2026-12-06-phase-4-build.md): 2026-12-06, CSRF per-route JSON, empty Deduction refused, warning token, `full-bar`, `canAutoTurn`; PR #38 status and follow-ups; update: #38 merged, release PR next.
- [Phase 4 production release](2026-12-06-phase-4-production-release.md): 2026-12-06, Phase 4 live (PR #53, `d19d74e`); release PRs must be merged with "Create a merge commit"; #50 squash failed the staged gate; GitGuardian false positive; what is still open.
- [Auto push and merge rules](2026-12-06-auto-push-and-merge-rules.md): 2026-12-06, PR #40: Matt pushes, opens the PR and merges into `develop` on green; `main`, production, secrets, Cloudflare, force-push and data deletion still need a yes.

## User preferences

- [User preferences](user-preferences.md): 2026-12-06, auto-accept except hand-confirmed data-deleting rules; Bead Mode tablet first; picks the recommended option on every one-way door; prefers fewer stops, merged #38 themselves.

## Recurring problems

- [Squash-merged release PR fails the staged gate](2026-12-06-phase-4-production-release.md#recurring-problem-squash-merging-a-release-pr): 2026-12-06, #50 squash stopped the production deploy; always ask for "Create a merge commit".
- [Plan status lines go stale](plan-status-lines-go-stale.md): 2026-12-06, `docs/plans/` status lines lag shipped work; check git.
- [Shopping-list keyed-fetcher bugs](shopping-list-keyed-fetcher-bugs.md): 2026-12-06, toasts lost on row unmount and a 4xx cancelling a reload; fixed in PR #39; audit other screens.
- [e2e cold-start reload](e2e-cold-start-reload.md): 2026-12-06, fixed in PR #38 with an experimental flag and a `cold-start` project.

## Retros

- [Phase 4 retro](../retro/2026-12-06-phase-4-bead-mode.md): 2026-12-06, worktree base, lint wiring, e2e port and state, 11 candidates.

## Subsystems

_No pages yet._
