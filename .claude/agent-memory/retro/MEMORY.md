# Retro memory

Retros so far: `docs/retro/2026-12-02-low-stock-restock-cost.md` (R1), `docs/retro/2026-12-02-fix-import-url-guard.md` (R2), `docs/retro/2026-12-02-body-size-limit.md` (R3), `docs/retro/2026-12-03-phase-1-catalog.md` (R4, bead catalog Phase 1), `docs/retro/2026-12-03-phase-2a-designer.md` (R5), `docs/retro/2026-12-03-bead-designer-phase-2b.md` (R6, Phase 2b + CI fix, token-usage apply, auto-deploy design), `docs/retro/2026-12-03-release-1-deploy.md` (R7, first deploy retro; Deploy pipeline, no verifier), `docs/retro/2026-12-03-studio-deploy-a.md` (R8, domain switch Deploy A; full pipeline + deploy, 3 verifier loops), `docs/retro/2026-12-04-oauth-revoke.md` (R9, OAuth revoke security fix + prod cleanup; code loops 2, script loop 1, 3 audits), `docs/retro/2026-12-04-studio-deploy-b.md` (R10), `docs/retro/2026-12-04-beadbrush-parity-phase-3a.md` (R11, research+plan+3a feature; verifier PASS loop 1, 146 tests added, nothing committed). A1-A18 of the 12-04 consolidated proposal were applied at 12:01 DURING R11's run: date each R11 event vs 12:01 before calling a rule broken. `docs/retro/2026-12-04-beadbrush-3a-minors.md` (R12, 3a minors; loops 2; after-3a proposal items applied 13:20 though its status line still says 'nothing applied'). R7 candidates were still not adopted at R8 (no proposal after R7). `docs/retro/2026-12-04-studio-staging.md` (R13, staging pipeline Feature+Deploy; secret-pipe 3 loops; prod 39b0907e; deployer refused every relayed yes -> chief/user ran writes).

## R13 additions
- **Fix applied in one place, not every use: now RECURRING (R4, R9, R13 runbook L58 + Y10b body missing 3 defaults already in SL Y2).** L9 says "fixed at every use", gives no method.
- **Event rows read without trigger: L27 adopted 12-04, broken R13 (chief's premature D1 reads of the user's seed).** L27 does not live in chief.md.
- **Rate limits (R11 Claude API, R13 Cloudflare 10429).** 2x.
- **Deployer vs relayed yes (R13, new, high cost):** deployer.md says execute when brief quotes the yes, but the runtime forbids agent-relayed consent. Check at R14 whether deployer.md/plan "who" column changed.
- R13 watch: user-run console script with no captured output; 1Password overlay blocks Chrome extension screenshots; tester 120k on local repro of a host-only failure; prod robots.txt 404 logs error stack.

Proposal `docs/agents/proposals/2026-12-02-recurring-retro-lessons.md` was applied 2026-12-03 08:11 (8 `lessons.md` rows from R1–R3). R4 is the first retro after it. Nothing from R4 is adopted yet.

## Recurring patterns (confirmed when seen 2+ times)
- **Nobody runs the UI / smoke list before the verifier (R1 §5.4, R3 §5.1, R4 §5.1).** R4: plan step 14 said "manual checklist run by the verifier"; 3 of 6 verifier FAILs were UI state bugs already in acceptance criteria. Adopted rows cover only the unit-test list and Worker-level responses. NOT adopted for general UI. Top R4 candidate.
- **Runtime / tool behaviour assumed (6x; R9: chief OK'd `wrangler --remote --file` for sweep.sql in a review loop with no probe, right after audit had refuted --file for check.sql; also client re-registration after 401 not modelled). Wider rule = item at line 299 of `docs/agents/proposals/2026-12-03-consolidated.md`, status 'proposed, nothing applied' at R9. (earlier: 5x, R7 adds production state: plan said guard "already" live in prod; wrong smoke URLs; caught by deploy preflight) (4x: R1 §5.1, R2 §5.3, R3 §5.3, R4 §5.2–5.3).** Rule IS adopted (CLAUDE.md, lessons row 2026-12-02), but R4 plan predated it and the rule's examples miss shops' real responses and React lifecycle (fetcher after unmount, remount). Also applies to fixes in review loops. Needs a wider scope, not a new rule.
- **Bug pipeline without a plan (R2, R3).** Adopted. Not tested in R4 (feature).
- **Implementer adds unrequested things (R1, R2).** Adopted; did not recur in R3 or R4.

- **Verifier sees a gap first (8x; R9: coverage table HELD (committed at `studio/e2e/<slug>.coverage.md`, not e2e/evidence), gap moved to the prod runbook: 3 plan revs on wrangler flags). Earlier (7x: R1, R3, R4, R5, R6, R7, R8).** R8: plan T11-T13 cases missing (loop 2 major); coverage-table rule existed but no `e2e/evidence/<slug>-coverage.md` was written; rev-3 tests came inside implementer fix commits. Check for the coverage file first next time. Each adopted fix moved the gap: run moved to tester (held), log as deliverable (held, R6). R6 form: smoke row skipped a clause of the criterion (B13 "with or without Shift"). Candidate: map every clause to a smoke step.
- **Shared env between parallel agents (R5, R6).** R6: agents closed each other's contexts in the shared Playwright MCP browser; new probes used the default page. `test/e2e-probe-guards.test.ts` (R6) is the mechanical check; 12 older probes still use the default page.
- **Secrets rule break (R1, R6).** R6: tester listed `build/server` filtered for `.dev.vars`; hook did not block a filter term.
- **Hook / `ask` false positives (R2, R6, improver 'rsync' in test strings 12-03), confirmed.** Hook fix in consolidated proposal, unapplied at R9 (guard-secrets.py mtime 12-02 22:28). R6: 3 hook hits + `Bash(*deploy*)` prompting in bypass mode (user correction). Fix proposed as item 9 of `docs/agents/proposals/2026-12-03-auto-deploy-rules.md`.

- **Shared env across SESSIONS (R11, 4th phase of shared-env family).** Another session's staging install rewrote `studio/node_modules/.modules.yaml` -> `e2e/.tmp/staging-probe-0d`; all pnpm scripts failed 12:09-12:14. No rule covers two sessions on one `studio/`. R11 candidate 1 (needs CLAUDE.md).
- **Parallel 'red first' + copies of the app (R5, R8, R11).** Tester ∥ implementer with red-first tests: implementer finishes first, tests never red, tester rsync-copies studio/ to break code. A11 (mutation = implementer, in studio/) adopted 12-04 12:01; parallel red-first step itself not covered. R11 candidate 2.
- **Path outside restrict-paths prefixes: 4x (R6, R8, R10, R11 designer hand-off to docs/plans/).** A1 adopted 12-04 (briefs); plan-defined hand-offs not covered.
- **Rule adopted mid-run not applied (R4, R11: A9 coverage table missing at verifier).**
- **New probe without LOCAL guard (R11, R12), rule adopted but timing fails.** tester.md:38 says guard test 'before its first use'; R12 tester ran it before saving the probe (98 passed), chief's sync run precedes the smoke run that writes probes, verifier loop 1 FAIL. R12 candidate 1: run after last probe write + chief gate re-run.
- R12: items 1 (one session in studio/) and 2 (no parallel red first; implementer mutation checks) HELD on first use.

## Fixed (adopted and held)
- R11: verifier did NOT see a real gap first (speed gate + run log caught N2, Row 3). Watch whether it holds in Phase 4.
- Parallel steps without a sync point (R1–R3): held in R4, chief's sync run worked, no "flaky" failures.
- Mixed uncommitted `studio/` tree (R2, R3): R4 ended in 4 themed commits, clean tree.
- Re-audit after fixes: R2, R3, R4. Auditor before the verifier gate (plan step) caught 6 issues in R4.

## Watch list (seen once)
- R11: agent claimed typecheck with `tsc --noEmit` instead of `pnpm --dir studio typecheck` (designer).
- R11: speed budgets without sample size (N3 p95 of 2-8 frames = noise); cost placed in the wrong phase (fill vs redraw).
- R11: agents >150k tokens even with fresh agents per follow-up (tester 201k, designer 218k, verifier 228k).
- R11: plan assigns files to steps but not criteria to steps (G10 hint missed in hand-off).
- R9: fix applied to one file, not to every use of the same flag (2x with R4 loop-fix item).
- R9: yes labels renumbered in chat vs preflight (1-8 vs 1-5).
- R9: no-op prod step (sweep) skipped although it would settle an open probe (R25 DELETE meta.changes still unverified).
- R9: deny-list for ids pasted into SQL/shell (re-audit); allow-list + read check fix.
- R9: user chose 'wait for B' but approved the client's re-auth prompt; nobody told them what the prompt would be.
- R6: silent omission of explicit plan text by implementer/designer ("on purpose"); adopted row covers additions only.
- R6: results carried over in the run log after code changed (rows 20/21); chief's log read caught it.
- R6: disabled controls explain why only in a desktop tooltip.
- R6: agent reports not arriving.
- **Wrong path in a brief (2x: R6, R8), now recurring.** R8: chief briefed the tester into a scratchpad worktree; restrict-paths.sh blocked it. Check agent `hooks:` prefixes. Also R8: brief asked tester to mutate app code via Bash in temp worktrees (hook covers Edit/Write only); no rule on who runs mutation checks; improver to decide (allow in throwaway copies or move to another agent).
- R4: uniqueness checked in code, not enforced/mapped from the DB constraint (3 findings in one phase: concurrent create, linkItem race S2, case-insensitive race deferred with `it.skip`).
- R4: input schemas trust the client: server-owned fields (`beadId`, `imageKey`), any-scheme URL (S1, S3, S4, deferred item `imageKey`). 4 findings in one phase.
- R4: loop fixes without near-miss tests caused both loop-2 regressions (regex too broad, toast on remount).
- R4: plans written before a rule change are not re-checked against the new rule.
- R4: hotlinked third-party images leak the user's IP (S5).
- R3: Worker-level response changes the UI error path; `.data` URLs in tests (adopted as rows, watch whether they hold).
- R3 after-deploy 411 checks: HELD in R7 (HTTP/1.1/2/3).
- R7: pushed to branch of an already-merged PR (#1) -> second PR. Check PR state before push.
- R7: signed-in after-deploy checks have no owner. R8: owners assigned in practice (user DA10/DA14, chief DA11), not yet a rule. Result of chief-run rows may not reach the deploy record (DA11 added only at retro time).
- R7: `gh event listen` unavailable on this account; merge wait needs polling or the user.
- R7: stale agent from earlier phase woke with old offer.
- R2: secrets hook false positives.

- R8 seen once: shipped config untested (tests use vitest overrides only); implementer departs from plan design without reporting; GitGuardian false positive on `pw-${uuid}` test strings; GitHub repo renamed to design4pro/studio.cimelia.pl but CLAUDE.md, deployer.md, lessons row still say inventory.cimelia.pl; scanner hit new host within 2 min.
- R8 held: probe rule (U18 refuted by T10b before deploy); run-log smoke rule.

## How to check quickly
- Proposal status line (line 3 of each proposal) + hook/agent mtimes tell whether a fix was applied.
- Deploy records hold the production timeline (Z times) incl. Worker log tables; commit times are local CET.
- Test headings record which loop added them: grep -n "loop" studio/test/*.ts.
- File times: `stat -f "%Sm %N" -t "%m-%d %H:%M"` on plan, code, tests, `lessons.md`, `chief.md`; sort to get the order and to see whether a rule predates the work.
- The user may commit while the retro runs (R4: commits at 09:04–09:06 mid-retro). Re-check `git log` before counting diffs; `git diff` against the old HEAD then shows nothing.
- `git diff --stat` output can be condensed by rtk; use `command git --no-pager ... | cat` for exact numstat/show.
- Count tests since a base commit: for each changed test file, grep -cE "^\s*it(\.skip|\.each)?\(" at base (`git show base:file`) and now.
- Before writing "Recurring", compare `docs/agents/lessons.md` with the previous retro's candidates; candidates not adopted tend to recur.
- Chief's notes may describe file states that changed since (R6: probes-file section "deleted" but present at retro time). Check the file before stating it.
- Coverage tables: `find studio/e2e/evidence -iname '*coverage*'`. Missing file = chief gate skipped.
- File birth times (`stat -f %SB`) equal mtime for files rewritten with Write; cannot date plan rev 1 that way.
- Verifier/auditor reports are not saved to files; rely on the chief's notes and say so in Sources.

## R14/R15 (team-into-studio; R14 = step 6 retro, R15 = `docs/retro/2026-12-05-team-into-studio-steps7-9.md`)
- **Wrong path in a brief: now 3x (R6, R8, R15).** R15: step 7 PR body briefed into the worktree; plan section 3.9 said brand folder. Inside the agent's prefix, so the hook did not block. 2 verifier majors, 3-loop stop, user override. Plan with a source folder needs a "writes where" row for every agent incl. retro; this retro also sits untracked in the worktree (open for chief).
- **Verifier finds one gap per loop (R15: loops 2 and 3 each a new major, same root).** Candidate: verifier lists all open hand-off/location issues in loop 1 and reads the next step's gate.
- **Pasted commands wrap: 3x (R14 MS1, R15 twice) plus a glob that matched a tracked file.** Chief: exact filename, `ls` the pattern, short lines.
- **Hook blocks a verification grep naming secrets files: 4x (R14 tester, R15 deployer, verifier, retro itself).** Brief criterion "no secrets-file name" invites it. Agents stopped correctly. Check at R16 whether chief.md/deployer.md now say "verify by reading + leak_check.py, never a grep for the names".
- R15 held: 3-loop stop, yes per label S1-S4, Events rule two reads (MS19), L18 coverage gate, home-path scrub.
- New facts: `gh pr view --json files` caps at 100; staging 302 to Cloudflare Access for unauthenticated GET; PR body commit table lacks K6 SHA.

## R16 (`docs/retro/2026-12-05-workstreams-batches-1-2.md`, team change, batches 1-2 + CI, PR #14)
- Retros now use L-ids in Recurring (lessons_lint --stale counts them) and classes `brief`/`plan`/`assumption`/`tool`/`agent` in the rework table (metrics.py counts `brief`). Metrics rows must start with a number ("Verifier loops", "Total tokens"); findings row as "loop N: X major, Y minor;" so metrics.py parses majors. Verify with metrics.py after writing.
- Token figures: transcript queue-operation records carry `<usage>subagent_tokens/duration_ms</usage>` per run; a resumed agent's figure is cumulative context.
- **Wrong path in a brief: 4x (R6, R8, R15, R16).** R16 form: chief retyped a verifier finding's paths (dropped `probes/`) right after B1 landed. B1/L12 cover plan "writes where" only; candidate "relay findings verbatim".
- **Resume past 150k (L30) broken: R11 watch, R16 five resumes 156k-243k; 9 runs >150k.** Candidate: a check (B2/R1 hook) not a prompt rule.
- **Auditor after verifier for a security control (R16):** hygiene.py passed 2 verifier loops, then 3 medium audit findings used loop 3. R4 had auditor before verifier (good). Candidate: auditor parallel with loop 1.
- **Shell quoting in the chief's own loops (R16 2x) extends the paste-wrap family (R14, R15).** Candidate: `team_checks.py` runner.
- Stale gate command in a brief within one pipeline (R16: leak_check --repo after S1 moved the baseline to hygiene.py). Watch.
- R16 held: L4, L31, L33, L17/I1 first use, L39/E1, L18, L2.
