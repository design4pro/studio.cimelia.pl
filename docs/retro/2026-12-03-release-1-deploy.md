# Retro: release 1 deploy of Cimelia Studio

Date: 2026-12-03. Pipeline: Deploy (deployer preflight → the user's yes → deployer execute). No verifier loop. Retro R7 (R6 = `docs/retro/2026-12-03-bead-designer-phase-2b.md`).

Sources: `docs/deploy/2026-12-03-release-1-preflight.md`, `docs/deploy/2026-12-03-release-1.md`, `git -C studio log --oneline -8`, `docs/agents/lessons.md`, `docs/plans/bead-designer-phase-2-probes.md`, the chief's notes and the chief's report of the live MCP call.

## 1. Outcome

**Shipped:** `main` at `fc27fe9` (merge of PR #2, which carries the phase 2b commits `0ffecd2`, `4a6e699`, `8e4863c`, `2e41a29`), deployed as Worker version `d6afd581-27ea-475d-b33a-e42e2f5aacf4` at 2026-12-03T20:13:48Z. Migrations `0001_talented_johnny_storm.sql` and `0002_loose_morph.sql` were applied first. A time-travel bookmark was taken before them.

**Against the preflight's conditions and checks:** PR #2 merged, CI green on `fc27fe9` (run 47192884996), migrate-then-deploy order kept, every smoke check that was run passed, and the logs were clean (29 events, all `ok`). Two plan checks are still open: A28/B21 (largest 2b design save) and R5 (browser `fetch` save over HTTP/2). Both need a signed-in user and were not run. No rollback was needed.

**MCP read call:** after the deploy, the chief called `list_locations` through the cimelia MCP server from Claude Code, a real MCP client. It returned `{"items":[]}`, with no error and no 411. The user has no locations, so the empty list is expected. This shows that an authenticated MCP request from a real client gets through the new body-size guard on `d6afd581`. It does not exercise a write or a data-bearing response.

## 2. Timeline

| Step | What | Who |
|---|---|---|
| Preflight | Typecheck, 1257 tests, build, built config vs live, secrets (names only), pending migrations, risks, rollback. Verdict GO with conditions (PR #2 merged, CI green) | deployer |
| Push | The four 2b commits pushed to `feat/studio-catalog-foundation` after the user's yes. PR #1 had already been merged by the user at 17:23, so the push did not reach it | chief |
| PR #2 | Second PR opened for the four commits | chief |
| Wait for merge | `gh event listen` failed ("Event subscriptions are not enabled for this account"). The chief asked the user to report the merge | chief, user |
| Approval | "Yes, after merge", then "Merged, go" | user |
| Execute | Pull `main`, wait for CI, typecheck and build, bookmark, `db:migrate:remote`, deploy, smoke, 2.5 min `wrangler tail` | deployer |
| Live MCP check | `list_locations` via the real MCP client | chief |

A designer agent from Phase 1 woke up with a stale offer during this stretch. It was ignored.

## 3. Metrics

| Metric | Value |
|---|---|
| Verifier loops | 0 (not part of the Deploy pipeline) |
| Findings | Preflight: 1 wrong claim in a plan doc, 2 wrong smoke URLs. Execute: 0 failures |
| Smoke checks | 10 rows run, 10 passed. 2 not run (A28/B21, R5) |
| 411 probes | Bodiless `POST /logout` and `DELETE /mcp` over HTTP/1.1, 2 and 3: no 411 |
| Tests added | 0 (deploy only) |
| User corrections | 0. The user had to report the PR #2 merge by hand |
| Unplanned work | A second PR; a manual merge wait; a rerun of the 411 probe loop after malformed URLs |

## 4. What worked

- **The preflight caught doc errors before they mattered.** It found that `bead-designer-phase-2-probes.md` R5 says "fetcher form posts already pass the same check in production", which was false: the body-size guard was new in this release. It moved R5 and A28 into the smoke list and named the 411 risk for MCP clients. It also corrected the smoke URLs: `/` returns 302, and the OAuth metadata is at `/.well-known/oauth-authorization-server/api/auth` (RFC 8414 path suffix).
- **Order and rollback were thought through.** Migrate first, because the old code ignores the additive schema. The code rollback target (`79c8ec4d`) and a fresh bookmark were written down before anything changed.
- **The R3 after-deploy 411 check held.** The watch-list item from R3 (bodiless `POST /logout`, `DELETE /mcp`) was run over all three HTTP versions, with Homebrew curl for HTTP/3, because the system curl has none.
- **Honest reporting of what was not run.** A28/R5 are marked "not run" with the reason. No production credentials were used and no account was created.
- **The deployer said when its own probes polluted the logs.** It traced the 5 error lines to its own 404 probes and the malformed first loop.
- **Approvals were explicit and scoped.** Each production step was covered by the user's quoted words.

## 5. What caused rework

1. **Push to a branch whose PR was already merged → second PR.** Root cause: a wrong assumption. The chief assumed PR #1 was still open and did not check its state before pushing. The user had merged it at 17:23. Cost: a second PR, a second CI run and a second merge by the user.
2. **No way to wait for the merge.** Root cause: a missing tool. `gh event listen` is not available on this account, and there was no fallback in place, such as polling `gh pr view <n> --json state,mergedAt`. The user had to tell the chief.
3. **Wrong claim in a plan doc.** Root cause: an unverified inference written as fact. The R5 row in the probes file said the guard "already" ran in production, without checking what was live. The probe rule (lessons row 2026-12-02) asks for `unverified`. The row did say `unverified` for R5 itself, but its supporting sentence stated a production fact that no one checked. The preflight caught it.
4. **Wrong smoke URLs in the plan's checklist.** Root cause: the plan wrote expected responses (`/` 200, root well-known path) without reading the routing or the live site. The preflight caught it.
5. **Malformed probe URLs (`/logout%20/`, `/mcp%20/`).** Root cause: a broken shell loop in the first probe run. The results were discarded and rerun. Small cost, but it put error lines into the production logs that the deployer then had to explain.
6. **A28/B21 and R5 are still open.** Root cause: the plan put checks that need a signed-in user into the deploy step, but the deployer may not use production credentials. Nobody was assigned to run them.

## 6. Lesson candidates

1. **chief: before pushing to a branch with a PR, run `gh pr view <branch> --json state,mergedAt`. If it is merged or closed, ask the user before pushing and open a new PR from the start.** Lives in: `chief.md` (and `deployer.md` for any push it does). Evidence: §5.1, PR #1 merged at 17:23 before the push, second PR #2 needed.
2. **planner and deployer: after-deploy checks that need a signed-in user are given an owner (the user, or the chief with the user present) and a "run by" line in the deploy report. They are not left in the deployer's smoke list, because the deployer cannot sign in.** Lives in: `planner.md`, `deployer.md`, the deploy report template. Evidence: §5.6, A28/B21 and R5 not run.
3. **planner: a plan that states what is live in production (a check "already passes in production", an expected status code or URL) cites the probe or the deployed version. Otherwise it is marked `unverified`, and the deploy preflight lists each such claim.** Lives in: `planner.md`, `deployer.md` (preflight step). Evidence: §5.3 and §5.4, both caught only by the preflight.

Also noted, lower priority:
- chief: when `gh event listen` is not available, wait for a merge by polling `gh pr view <n> --json state` with Monitor, or ask the user once with a clear "tell me when merged". Evidence: §5.2.
- deployer: build probe URLs from an array of full URLs and print each one before sending it. Evidence: §5.5.
- chief: stop or dismiss agents from finished phases, so that stale offers do not come up later. Evidence: the Phase 1 designer woke up.

## 7. Recurring

- **Runtime or production behaviour assumed (now 5x: R1, R2, R3, R4, R7).** The adopted rule covers workerd and library behaviour. This time it was production state ("already live in production") and live URLs. Same pattern as R4: the rule exists, but its scope is too narrow. Candidate 3 widens it to claims about production, and makes the preflight the check for them.
- **The gate sees the gap first (6x: R1, R3, R4, R5, R6, R7).** Here the gate was the deployer's preflight, not the verifier, and it worked as intended. Each error in the plan was found by a later gate, not by its author.
- **R3 watch item, held:** the deployer ran the 411 checks over HTTP/1.1, 2 and 3. It can leave the watch list.
- **New, seen once:** pushing to a merged PR's branch; no event-based merge wait; a stale agent waking from an earlier phase.
