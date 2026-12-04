# Retro: studio domain switch, Deploy A (2026-12-03)

Plan: `docs/plans/studio-domain-switch.md` rev 3. Deploy: `docs/deploy/2026-12-03-studio-deploy-a-preflight.md`, `docs/deploy/2026-12-03-studio-deploy-a.md`. Smoke log: `studio/e2e/domain-switch.smoke.md` (Run 1, Run 2). Commits: `git -C studio log fc27fe9..86a7e9e` (13 commits plus the PR #3 merge).

Sources: the files above, git history, file times, `docs/agents/lessons.md`, the earlier retros, and the chief's notes. The verifier's and the auditor's reports are not saved to files, so their findings come from the chief's notes.

## 1. Outcome

**Shipped.** Version `86065bd5` has been live at 100% since 2026-12-03T21:28:50Z. `studio.cimelia.pl` is attached as a second custom domain, and auth, MCP and the OAuth issuer stay on `inventory.cimelia.pl`. Preview URLs are off. Deploy A also ships five things the first plan did not have: the `safeNext` fix, the `next` fix, the autosave backoff, the same-origin check on writes and `preview_urls: false`. No migrations and no rollback.

**Acceptance criteria: met.**
- Local AC1–AC10 and AC18–AC23: verifier PASS in loop 3. Typecheck passes, and the suite has 1454 passed and 1 skipped, on the preflight's clean copy and again on the deploy copy.
- After deploy: AC11 (DA1, DA2, DA10), AC12 (DA3, DA11), AC13 (DA4, DA5), AC24 (DA13) and AC25 (DA9, DA14) all passed.
  - The deployer ran DA1–DA9, DA12, DA13 and the agent part of DA14.
  - The chief ran DA11.
  - The user ran DA10 and the user part of DA14 and wrote "Both pass" in chat. These were appended to the deploy record today.
- At first, DA11's result was only in the chief's notes. It is now recorded in the deploy record as "DA11 (chief)": `list_locations` through the existing inventory connector returned `{"items":[]}`, with no auth error.

**Not done:**
- Deploy B. It is blocked by finding F5, and the fix plan is `docs/plans/oauth-revoke-tokens.md` rev 2.
- Plan step 4.9, the `auto-deploy.md` §7 edit.
- F4: no sign-out without JS at 375 px. Minor, and it predates this work.

## 2. Timeline (2026-12-03, local time; the deploy record uses UTC = local − 1 h)

| Step | Who | What |
|---|---|---|
| Probes U1–U19 | researcher, tester | U1–U6 and U14 in `test/probes-domain-switch.test.ts` (28 passed) before code. U9, U10 and U15 confirmed by smoke L6–L8. U19 confirmed by L10. U18 was **refuted** by T10b |
| Plan rev 1 → rev 3 | planner | Rev 3 adds the auditor's S1, S6 and S9 and the smoke findings F1 and F2. A later edit, after loop 2, makes §3.3 and §3.14 match the code |
| Code | implementer | 21:37 `6d6440a`, `21c8b5f`, `6e05601` (host module, wiring, config). 21:54–21:57 `fab48b1`, `7912297`, `f7e7114`, `58eb579` (rev 3 fixes), then `15090bd` and `50e96a2` (loop 1 fixes) |
| Tests and smoke | tester | 21:52 `0bfa599` Run 1 (L1–L8, found F1–F3). 22:02 `bf22f26` T10b (U18 refuted, F5). 22:09 `68960e0` Run 2 (L9, L10). 22:12 `66c4acf` T11–T13 (loop 2 fix) |
| Security review | security-auditor | OK with notes. S1: an open redirect in `safeNext` (medium, predates this work). Proposed S6, the origin check. Made revoking the old client required (S9) |
| Gate | verifier | Loop 1 FAIL, loop 2 FAIL, loop 3 PASS |
| Preflight | deployer | 22:20, GO with conditions. Recommended path (a): PR, user merges, deploy from `main` |
| Release | user, deployer | User's yes → push, PR #3 → user merged at 21:27:06Z → deploy at 21:28:34–21:28:56Z → smoke and a 2.6-minute tail |
| User rows | chief, user | DA11 (chief), DA10 and DA14 user part (user): all PASS, all now in the deploy record |
| Follow-up | planner | 22:31 `docs/plans/oauth-revoke-tokens.md` rev 2 (blocks B) |

## 3. Metrics

| Metric | Value |
|---|---|
| Verifier loops | 3 (2 FAIL) |
| Verifier findings | Loop 1: 2. The tests did not read the real `wrangler.jsonc`, and notes and comments were out of date. The chief's notes give no severity. Loop 2: 1 major (T11–T13 missing) and 1 minor (plan text vs code) |
| Security findings | S1 open redirect (medium, fixed). S6 origin check (proposed, built). S9 revoke required (it led to T10b and F5) |
| Smoke findings | F1 autosave retry storm, 26–69 POST/s (fixed, L9). F2 `next` keeps `.data` (fixed). F3 a plan correction. F4 no-JS sign-out (open). F5 revoke leaves the refresh token working (open; production bug; blocks B) |
| Tests added | About 93 `it` blocks in 7 files: hosts 23, domain-switch 29, session 11, autosave timing 6, wrangler-config 3, probes 20, probe guards 1. Suite total 1454 passed, 1 skipped |
| Smoke rows | Local L1–L10, each at 1280 and 375 (one void run, L6 1a, rerun). Production DA1–DA14, all PASS |
| User corrections | 0 |
| Unplanned work | The 5 rev 3 items in Deploy A. The T10b probe grew into a separate fix plan. `test/wrangler-config.test.ts` (loop 1) |
| Process incidents | 4. The tester was briefed onto a path its hook blocks. A brief told the tester to edit app code with Bash in throwaway worktrees (§5.4b). GitGuardian flagged test strings (false positive, not a required check). Agent files still use the repo's old GitHub name |

## 4. What worked

1. **Probing before relying held up, and it found a production bug.** U18 was an assumption, shared by the plan and the auditor, that a Settings revoke ends the client's tokens. T10b tested it in workerd before any deploy and refuted it, with a source-level cause and a probed fix. Per step 4.16 the chief stopped before B and opened a fix plan. This is the probe rule (lessons 2026-12-02) doing its job a whole step ahead of production.
2. **The local smoke run found what unit tests could not.**
   - L6 found the autosave retry storm (F1). It had been in production since the designer shipped.
   - L6 1a was correctly voided: Vite's CORS middleware made the cross-origin fetch succeed in dev, which production cannot do. Without that, the run would have shown a pass that was false.
   - L7 found the preflight limit (F3). L8 measured the 308 cache.
   - The run-log rule (lessons 2026-12-03) held: each row has numbers and evidence paths.
3. **The security review changed the scope for the better.** S1 and S6 went into the plan as rev 3 with tests (T11, T12) and smoke rows (L10, DA14), not as quick patches.
4. **Owners for signed-in rows (R7 candidate 2) were applied in practice**, though not adopted as a rule. DA10 and DA14 belonged to the user and DA11 to the chief, so every after-deploy row was run. In release 1, A28/B21 and R5 were left with no owner.
5. **The preflight and the deploy were careful:**
   - deployed from `git archive` of the merge commit, with the tree hash checked against branch A;
   - DNS re-checked minutes before the deploy (the non-TTY override risk);
   - the built `wrangler.json` diffed against the live version;
   - bodiless POST and DELETE checked over HTTP/1.1, 2 and 3;
   - the `wrangler tail` sorted by host and status, with each error-level line explained.
6. **Strong mutation evidence for the loop 2 tests.** Commit `66c4acf` records that each new test fails under a matching mutation, including swapping the redirect and the origin check in `workers/app.ts`.
7. **No user corrections, and no rollback.**

## 5. What caused rework

1. **Loop 2 (major): the plan's T11–T13 cases were missing.** The missing cases:
   - `Origin: null` and the other listed origins;
   - the body never read;
   - the redirect running before the origin check;
   - a newline or CR in `next`;
   - `/items/_.data`.

   Without the ordering test, swapping the redirect and the origin check would have broken Deploy B with every test green.
   - **Root cause: the coverage step was skipped.**
     - `tester.md` requires a coverage table (`e2e/evidence/<slug>-coverage.md`) when a brief names a plan.
     - `chief.md` requires a re-brief after each plan revision and a check of that table before the verifier.
     - No coverage file exists for this plan in `studio/e2e/evidence/`.
   - The rev 3 tests for T11–T14 arrived in the same commits as the fixes (`58eb579` +95 lines in `test/domain-switch.test.ts`, `fab48b1`, `7912297`, `f7e7114`). They covered the fix, but not every case the plan lists. After rev 3 the tester's briefs covered T10b and smoke Run 2, not a mapping of §6.2. So nobody compared the plan's case list with the test names, and the verifier did it first.
2. **Loop 1: the tests did not read the shipped `wrangler.jsonc`.** Every integration test ran with the `vitest.config.ts` overrides (`legacy.example.test`, `extra.example.test`). So the Deploy A values that would go to production (`AUTH_EXTRA_ORIGINS`, `REDIRECT_HOSTS=""`, routes, `preview_urls`) were not tested.
   - **Root cause: a gap in the plan.** §6 lists no test for the shipped config. It relies on the preflight reading `build/server/wrangler.json`, which happens after the gate. Fixed by `15090bd` (`test/wrangler-config.test.ts`).
   - The out-of-date notes and comments (`50e96a2`: `CLAUDE.md`, `auth-options.ts`, `wrangler.jsonc`) have the same cause. The rev 3 changes moved the entry order, and nobody re-read the docs and comments that describe it.
3. **Loop 2 (minor): plan text vs code.** The code runs the origin check before the OPTIONS step and only for POST, PUT, PATCH and DELETE. §3.3 and §3.14 said otherwise.
   - **Root cause:** the implementer made a sound design choice but did not report it as a departure from the plan, so the plan was fixed only after the verifier noticed.
4. **The chief's brief put the tester on a blocked path.** The tester was told to work in a git worktree under the scratchpad. `restrict-paths.sh` allows the tester only `studio/test/` and `studio/e2e/` in the main checkout, so the write was blocked. The tester stopped and reported, as the "a denial means stop" rule asks.
   - **Root cause:** the brief was written without checking the agent's hook prefixes. The same class of error came up in R6, where a path in a brief was written from memory.

   **4b. The mutation checks in `66c4acf` were outside the tester's write scope, by brief.** The chief checked the transcript. The mutations came from the first tester run (L9, L10, T10b), not from the later run that was blocked.
   - No path-hook denial happened in that run. The only blocks were two `sleep` commands.
   - The tester made detached `git worktree add` copies under a temp path and swapped the redirect and the origin check in `workers/app.ts` there with Bash, because the chief's brief asked for that swap. Nothing reached the repo.
   - So no denial was worked around. But a tester that edits app code with Bash, even in a throwaway copy, is outside the letter of "writes only under `studio/test/` and `studio/e2e/`". The hook covers only Edit and Write, so it could not catch this.
   - **Root cause:** the brief asked for a kind of check (a mutation of app code) that no agent's scope allows. No rule says who may run mutation checks, or where.
5. **Scope grew in rev 3** (5 items plus a separate revoke plan). This was justified, since each item is a real defect or hardening that the switch exposed. But it made the plan long: 708 lines in one file. The adopted rule says to split plans over about 500 lines and keep briefs to cited sections. The file times cannot show whether rev 1 came before that rule (18:44). Long single-file plans make it more likely that a case list such as §6.2 T11 gets lost between briefs (see item 1).
6. **GitGuardian false positive.** `test/domain-switch.test.ts` lines 240, 261, 272 and 337 have `` `pw-${crypto.randomUUID()}` `` and `"not-a-real-password"`. These are not real secrets, and the check is not required, but they make noise on every PR that touches the file.
7. **Stale repo name.** The GitHub repo is now `design4pro/studio.cimelia.pl`. These still name `design4pro/inventory.cimelia.pl`:
   - `deployer.md` line 21;
   - the root `CLAUDE.md` studio row;
   - the preflight's commands.

   The lessons row of 2026-12-02 says "the GitHub repo … keep[s] its name", which is now false. GitHub redirects the old name, so nothing failed this time.

## 6. Lesson candidates

Recurring items come first.

1. **chief + tester: no verifier loop without a current coverage table** (recurring: the gate sees the gap first, now 7 times). Before each verifier loop, the chief opens `e2e/evidence/<slug>-coverage.md`. If it is missing, or older than the plan's last revision, the tester is re-briefed to map the changed Tests section. This also applies when the implementer wrote tests in its own commits: the table maps every case named in the plan (for example each `Origin` in T11), not only each T-number, to a test name.
   - Lives in: `chief.md` (gate step), `tester.md` ("From a plan": tests by others count, and the case-level mapping).
   - Evidence: §5.1. No coverage file exists, and loop 2's major finding was T11–T13.
2. **chief: a brief to a path-restricted agent uses only paths its hook allows** (recurring: wrong paths in briefs, R6 and now). The tester may write only under `studio/test/` and `studio/e2e/` in the main checkout. Mutation checks or scratch copies go to an agent allowed to write there, or the chief asks the user. The chief reads the agent's `hooks:` prefixes before it names a path.
   - Lives in: `chief.md` (brief checklist).
   - Evidence: §5.4, the tester blocked and stopped.
3. **planner: config that ships gets a test that reads the real file.** When a plan changes `wrangler.jsonc` (vars, routes, `preview_urls`, `workers_dev`), §Tests lists a test that parses the committed file and checks the deploy values. Tests that use `vitest.config.ts` overrides do not count.
   - Lives in: `planner.md`.
   - Evidence: §5.2, verifier loop 1 FAIL, fixed by `test/wrangler-config.test.ts`.
4. **implementer: report every departure from the plan's design** (order, methods, names) in the return, under "Plan changes needed". The chief has the plan updated before the verifier.
   - Lives in: `implementer.md`, `chief.md`.
   - Evidence: §5.3, loop 2 minor finding.
5. **improver: update the repo name** to `design4pro/studio.cimelia.pl` in:
   - root `CLAUDE.md` (studio row), which needs the user directly;
   - `deployer.md` (`gh … -R`);
   - the 2026-12-02 rename row in `lessons.md`, which should be superseded by a new row, not edited.

   Add this to plan step 4.17.
   - Evidence: §5.7, noticed by the deployer.
4b. **chief → improver decides: who runs mutation checks, and where.** A chief brief must not ask the tester to change app code, even in a throwaway copy, until the improver settles one of two options with the user:
   - **(a)** `tester.md` and `CLAUDE.md` explicitly allow mutation checks in throwaway copies: a detached worktree outside the repo, made with the secrets exclusions, never committed, and removed afterwards, with the removal shown in the return;
   - **(b)** mutation checks move to another agent whose scope covers app code, for example the implementer in a throwaway copy, or the verifier as a read-only check that reports which mutation would go unnoticed.
   - Lives in: `chief.md` (brief rule), then `tester.md` or `implementer.md`, and `CLAUDE.md` for (a), which needs the user directly.
   - Evidence: §5.4b, commit `66c4acf`, and the chief's transcript check.
6. **deployer: the deploy record holds every row's result, including rows run by the user or the chief.** When the chief relays a result, the deployer, or the chief through the retro, appends it with the time and who ran it. The "Rows left for others" table then shows no open row.
   - Lives in: `deployer.md`, `chief.md`.
   - Evidence: DA11's result reached the deploy record only through the retro step, after the chief relayed it.
7. **tester: no literal password-like strings in tests.** Use a helper, for example `testPassword()` in a shared test util that returns `crypto.randomUUID()`, or add a `.gitguardian.yaml` with `paths-ignore: [test/**]`. The helper is better, because ignoring a folder hides real leaks.
   - Lives in: `tester.md`, `implementer.md`.
   - Evidence: §5.6, the GitGuardian flag on PR #3.
8. **Adopt R7 candidate 2 formally** (owners for signed-in rows). It worked in practice here (§4.4) but still lives only in the R7 retro.
   - Lives in: `planner.md`, `deployer.md`.
9. Lower priority:
   - **deployer:** for a new hostname, add rows checking that `/.env` and `/.git/HEAD` return 404. A scanner probed studio within 2 minutes of it going live, probably found through certificate transparency. Everything returned 404 today, but no row checked it.
   - **deployer:** state in the record whether CI was still running at deploy time, then its final result. This was done today. Keep it as a rule if "green or running" briefs continue.

## 7. Recurring

- **The gate sees the gap first (7 times: R1, R3, R4, R5, R6, R7, now).** The rule for tester mapping and a coverage table was adopted on 2026-12-02 and strengthened on 2026-12-03. This time the rule was not followed, rather than missing: no coverage file, and tests for the rev 3 cases came in with the fixes. Candidate 1 adds a hard check at the chief's gate.
- **Wrong path in a brief (2 times: R6, now).** It moves from the watch list to recurring. Candidate 2. Related, and seen once: a brief that asks an agent for work outside its scope, here the tester mutating app code (candidate 4b).
- **Runtime behaviour assumed (R1–R4, R7):** held this time. U18 was assumed and then probed before it could matter, and the probe refuted it. No new rule needed, and this is the first clean run since R4.
- **R7 candidates:**
  - candidate 1 (check the PR state before a push) did not recur: PR #3 was new;
  - candidate 2 (owners for signed-in rows) was followed without being adopted;
  - candidate 3 (production claims) did not recur: the preflight checked the live state.

  None is adopted yet, and the improver has not run since R7. Per the lessons row of 2026-12-02 ("improver runs as soon as a retro names a recurring problem"), it should run now for candidates 1 and 2.
