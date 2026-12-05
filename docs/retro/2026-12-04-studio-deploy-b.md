# Retro: Studio domain switch, Deploy B (2026-12-04)

Pipeline: Deploy (preflight → one user yes per step → execute), after the plan's code gates (step 4.14). Plan: `docs/plans/studio-domain-switch.md` rev 4.2. Previous retro: `docs/retro/2026-12-04-oauth-revoke.md` (R9). This is R10.

Sources: the plan, `docs/deploy/2026-12-04-studio-deploy-b-preflight.md`, `docs/deploy/2026-12-04-studio-deploy-b.md`, `docs/deploy/2026-12-04-studio-deploy-b-pr-body.md`, `docs/deploy/2026-12-04-p11-mcp-paths.md`, `git -C studio log d2e339f..454b6fb`, the chief's notes. Verifier and auditor reports are not saved to files; their counts come from the PR body and the chief.

## 1. Outcome

- **Shipped:** version `b15d0558-1af3-42e0-bca7-6adf471f490a` at 100%, deployment `ff01254b`, created 08:26:09Z, from `main` `454b6fb` (merge of PR #5). `BETTER_AUTH_URL` is studio. Inventory and workers.dev answer every Worker request with a 308 to studio, path and query kept. No rollback was needed. The rollback target is `95636287`, never `86065bd5`.
- **Acceptance criteria:**
  - AC27 (the revoke fix is in the tree) and AC28 (7 files in the diff) were checked in the preflight and again at B3. The tree is `cafbb36…`, `d2e339f` is an ancestor, and CI run 47296995170 is green.
  - Rows DB1–DB17 all PASS. That covers the agent rows, the user rows (DB11, DB16, via the chief) and the rows the chief read from the logs (DB13, DB14).
  - **DB18 is open.** It needs the new connector's first refresh (`POST /api/auth/oauth2/token` 200, then `/mcp` 200). No evidence either way as of 10:46Z (see §5.3). Everything else in the plan's Deploy B scope is met.
- **Side output:** P11, the paths MCP clients use on production, an input for `docs/plans/studio-staging.md`.
- **Not done (by design):** B5 (no rollback), B6 (`check.sql`, not asked), B7 (disable the inventory `/mcp` resource row; Q6 not answered "do it", U26 not probed).

## 2. Timeline

Times in Z. Commit times in the git log are CET (Z+1).

| When | Step | Who |
|---|---|---|
| 12-03 20:38 | `0b08973` Deploy B config (vars, README, CLAUDE.md, import UA) | implementer |
| 12-04 06:47 | revoke fix `95636287` live (R9); B branch rebased onto `d2e339f` (4.12b) | deployer, implementer |
| 07:14 | `701ec1b` U20 probe (refresh across the issuer switch). The `aud` assertion and a comment were corrected from the probe | tester |
| 07:16–07:23 | `ff92dc6` README "Disconnect first" (4.12c), `808bd14` config pin tests (4.13), `e8cf3ee` rollback comment (4.12d) | implementer, tester |
| ~07:21 | plan rev 4.2 | planner |
| ~07:26 | preflight: GO | deployer |
| before B1 | step 4.14: full suite, verifier (2 PASSes, the second on `e8cf3ee` with a clean install), security audit "OK with changes", changes applied | chief, verifier, security-auditor |
| ~08:00 | PR body: first written to the session scratchpad, blocked by the path hook, redone in `docs/deploy/` | deployer, chief |
| B1 | push and PR #5 | deployer |
| 08:22:36 | B2: user merges PR #5 (`454b6fb`) | user |
| 08:25:39–08:26:15 | B3: pre-checks, inventory traffic read, deploy | deployer |
| 08:26:26–08:28:56 | DB1–DB10, DB12, DB15, DB17; 2-minute log watch | deployer |
| 08:29–08:37 | DB13 (old connector fails), DB16 part 1 (Disconnect), re-add, DB14 (register 201, token 200, `/mcp` 200). The re-add first failed because of the local-scope `claude mcp` entry (§5.2) | user, chief |
| 09:15:24–31 | 3 × `POST inventory/mcp` → 308 → studio 401 from another `claude-code` (claude-desktop) install | (seen in logs at B4) |
| 10:43 | B4 first read: no refresh yet | deployer |
| ~10:44 | chief triggers a tool call (`list_locations`, `{"items":[]}`); P11 log read (38.5 h of data, 3-hour slices) | chief, deployer |
| 10:46 | B4 re-read: no trace of the 10:44 call; DB18 left open | deployer |

## 3. Metrics

| Metric | Value |
|---|---|
| Verifier loops on the B diff | 2, both PASS (PR body). No FAIL findings reported |
| Security audit | 1, "OK with changes", applied (plan rev 4.1: Q5, S9, §3.17 corrected) |
| Plan revisions in this phase | 3 (rev 4, 4.1, 4.2) |
| Findings by severity | none from the verifier. Self-corrected: 1 wrong test assertion plus 1 wrong comment (U20) |
| Tests added | 2 `it` blocks (U20 in `probes-domain-switch.test.ts`, config cross-check in `wrangler-config.test.ts`), 11 more passing runs: 1538 → 1549 |
| Production yeses | B1, B2 (user acts), B3, B4 (used twice, as one read and its re-read under the same yes, both recorded). None reused across steps |
| Smoke rows | 18: 17 PASS, 1 open (DB18) |
| Hook blocks | 1 (deployer PR body to the scratchpad; stopped correctly) |
| User corrections / user-side friction | 2: the local-scope `claude mcp` entry (§5.2); a second install still on inventory (§5.4) |
| Unplanned work | the P11 path survey (asked for, read-only); log reads in 3-hour slices (§5.5) |

## 4. What worked

1. **One yes per production step, labels kept.** B1–B7 were set in the preflight and used under the same names in chat and in the deploy record ("Merged, yes B3", "All OK, yes B4"). No mapping paragraph was needed. R9 candidate 6 (yes labels fixed by the preflight) held without a written rule.
2. **The probe rule caught a wrong claim before code.** The auditor's S9 guess was "userinfo does not check the audience". The U20 probe (`701ec1b`) showed that `aud` is a list (`[inventory /mcp, studio userinfo]`) and that userinfo does check it (`isAudienceClaimAllowed`). The test and the comment were fixed from the probe, and plan rev 4.1 corrected §3.17 and S9. That is the CLAUDE.md probe rule working on a library claim.
3. **The preflight paid off.**
   - It pinned the exact tree to deploy (`cafbb36…`) and the rollback target (`95636287`, never `86065bd5`).
   - It compared the built config with the live version. Only the three §3.6 vars differed.
   - It found the static-asset gap (`run_worker_first: false`, so `favicon.ico` and `/assets/*` answer 200 on inventory) and wrote it into the PR body instead of hiding it.
   - It named the HTTP/3-capable curl for DB10.
4. **Smoke evidence is exact.** Every agent row has a status, the `Location` and a timestamp. DB12 counts requests per host and status. The user and chief rows were read back from the logs (DB13, DB14), not only taken from chat. That fixes the R7/R8 gap where chief-run results did not reach the record.
5. **Stop-on-denial held.** The deployer was blocked by `restrict-paths.sh` and stopped. It did not try another path.
6. **Config pin tests.** `808bd14` reads the shipped `wrangler.jsonc` (`REDIRECT_HOSTS` against `routes` and `workers_dev`, `AUTH_EXTRA_ORIGINS` empty). That closes the R8 watch item "shipped config untested".
7. **No secrets break, no hook false positive, no rule breaks on remote commands** (no D1, no DNS, no secrets under B3).

## 5. What caused rework

1. **The deployer's PR-body brief named no output path (or one outside its allowed paths).**
   - The deployer wrote to the session scratchpad. `restrict-paths.sh` allows only `studio/.github/`, `studio/wrangler.jsonc` and `docs/deploy/` (`deployer.md` frontmatter). The chief redirected it to `docs/deploy/2026-12-04-studio-deploy-b-pr-body.md`.
   - **Root cause: missing context in the brief.** The chief did not check the agent's `hooks:` prefixes when choosing where output goes. This is the same failure as R6 and R8 (the tester briefed into a scratchpad worktree). Now 3 times, and still not a rule in `lessons.md`.
2. **The re-add failed until the user removed the local-scope entry.**
   - The plan (§3.17, step 4.16), the preflight §9 and the README give `claude mcp remove cimelia` with no `-s` flag. The user's working entry was in **local** scope and still pointed at inventory. They had to run `claude mcp remove cimelia -s local`, add it again with the studio URL, sign in through `/mcp`, and restart.
   - **Root cause: a wrong assumption about a third-party client.** Everyone assumed one config entry in the default scope. Claude Code has local, project and user scopes, and a remove without `-s` does not clear every one of them. Nobody probed or documented this. Same family as R9 §5.6 (client re-registration after a 401 not modelled).
3. **DB18 is still open after two reads.**
   - Plan row DB18 and yes B4 say "about 1 h after DB14". A refresh happens only when the client **uses** the connector after its access token has expired. By 10:43Z the new connector had made no call since 08:37:14Z, so there was nothing to see.
   - The chief then triggered a call at about 10:44Z. The 10:46Z re-read showed no `/mcp` or token request on any host.
   - The chief's reading: ingestion lag. The deploy record adds a second possibility: the call went to another endpoint or server. That fits the empty `{"items":[]}` result, which nobody has checked against the user's real locations.
   - **Root cause: the runbook used a timer instead of a trigger.** It did not model (a) refresh on use, (b) log ingestion lag, or (c) proof that the triggering client points at studio production.
4. **A second install still points at inventory (09:15Z).**
   - A `claude-code/… (claude-desktop…)` client sent 3 `POST inventory/mcp` → 308 → studio 401. No data is exposed: its token cannot read `/mcp`. The user has to find and fix it.
   - **Root cause:** the plan assumed one Claude Code install (Q4: "Claude Code is the only MCP client"). The step 4.16 checklist had no step "list every install and config scope that has a `cimelia` entry".
5. **The 7-day log query returned partial results.**
   - Workers Logs keeps about 38.5 h here (data from 12-02 20:06Z), not 7 days. One 7-day query returned a 426-event subset with no clear error. The deployer had to page in 3-hour slices (4,238 events).
   - **Root cause: tool behaviour assumed.** The brief and the deployer took the retention and the result size from memory. The deployer noticed and recorded it, so the P11 numbers are honest ("about 1.6 days, not 7").
6. **The U20 assertion and comment needed correcting.** This is minor rework, and the probe is what caught it (§4.2). The wrong claim came from the auditor's guess, copied into a test comment before the probe ran.
7. **The 06:59Z reconnect to inventory after "wait for B" (chief's note 3)** is the event R9 §5.6 already recorded. It was harmless: the Disconnect at DB16 part 1 removed that grant. It is not counted again here.

## 6. Lesson candidates

Recurring items come first.

1. **chief: a brief that asks for a file names its path, and the chief checks that path against the agent's `hooks:` prefixes first** (recurring, 3rd time: R6, R8, R10).
   - The output path goes in the brief ("write to `docs/deploy/<date>-<slug>-pr-body.md`"). Never "the scratchpad" or a temp worktree for an agent with `restrict-paths.sh`.
   - Lives in: `chief.md` (brief template), with a one-line list of each agent's allowed prefixes in `docs/agents/README.md`.
   - Evidence: §5.1. The deployer was blocked writing the PR body to the scratchpad. Its allowed prefixes are `studio/.github/`, `studio/wrangler.jsonc` and `docs/deploy/`. R8: the tester was blocked in a scratchpad worktree.
2. **planner + deployer: a client-reconnect runbook gives the exact commands for every config scope and every install** (recurring: third-party client behaviour not modelled, 2nd time after R9 §5.6).
   - First `claude mcp list` (and `claude mcp get cimelia`) to see which scopes hold an entry. Then `claude mcp remove cimelia -s local`, `-s project` and `-s user` as needed. Then `claude mcp add --transport http -s <scope> cimelia https://studio.cimelia.pl/mcp`, `/mcp` to sign in, and a restart.
   - Add a step "list other installs (Claude Desktop, other machines)", and a log check for the old host after the switch (any `claude-code` user agent on inventory means an install was missed).
   - The client's behaviour is marked `unverified` until probed.
   - Lives in: `planner.md` (deploy-runbook section), `deployer.md` (preflight template), `studio/README.md` (reconnect section, through the implementer).
   - Evidence: §5.2 (local-scope entry), §5.4 (the 09:15Z claude-desktop client).
3. **planner + deployer: an after-deploy check that waits for a client event has a deliberate trigger, a lag allowance and an identity check, not a timer** (part of the recurring runtime/tool-behaviour family, 7th time).
   - The row names the trigger: "after 1 h, the user runs one cimelia tool from the re-added connector".
   - It allows for log ingestion lag: read at T+5 min and again at T+15 min before calling it "not seen".
   - It checks that the triggering client is the one under test, with a user-agent or timestamp match, and with the tool result compared against known data (an empty list is suspect).
   - Lives in: `planner.md`, `deployer.md`.
   - Evidence: §5.3. The DB18 reads at 10:43Z and 10:46Z found nothing. The 10:44Z call left no trace, and its `{"items":[]}` result is unchecked.
4. **deployer: log queries check retention and page by time window** (runtime/tool behaviour family).
   - Before a log query over more than a day, read the oldest available event. Query in slices small enough to page fully. State the real window covered in the record.
   - Lives in: `deployer.md`, and the researcher's notes on Cloudflare limits.
   - Evidence: §5.5. The 7-day query returned 426 of 4,238 events, and only about 38.5 h is kept.
5. **chief: when relaying a claim from an audit into a brief for a test, mark it `unverified` in the brief** (lower priority).
   - Lives in: `chief.md`.
   - Evidence: §5.6. The S9 guess became a test comment before the U20 probe refuted it.
6. **Follow-ups, not rules:**
   - Close DB18 with one more read-only log read under a new B4-type yes, after a trigger made by the user from the re-added connector.
   - Check the `list_locations` result against the user's data.
   - The user fixes the claude-desktop install.
   - Decide on Q6/B7.

## 7. Recurring

- **Wrong path in a brief: 3 times (R6, R8, R10). Not in `lessons.md`.** The R8 watch note said "check agent `hooks:` prefixes". Nobody adopted it, so it happened again (candidate 1).
- **Runtime or tool behaviour assumed: 7 times (R1, R2, R3, R4, R7, R9, R10).**
  - The adopted CLAUDE.md rule held for library behaviour (U20, §4.2).
  - It does not reach tools, third-party clients or production observability: Claude Code config scopes (§5.2), refresh-on-use and log lag (§5.3), Workers Logs retention (§5.5).
  - The wider wording ("tool output … and production", item at line 299 of `docs/agents/proposals/2026-12-03-consolidated.md`) still has status "proposed, nothing applied". This is the 2nd retro in a row that names it.
- **R9 candidates, checked one by one:**
  - **1 (a refuted tool behaviour is fixed everywhere; probe CLI claims):** not tested this time. No refuted tool claim came up in a review loop. Not in `lessons.md`.
  - **2 (apply the consolidated proposal):** **not applied.** The proposal status is unchanged, and `lessons.md` is last modified 12-03 18:44. Recurs through the probe family above.
  - **3 (planner: probe row for each production runbook command):** **recurred in another form.** DB18 and the log query rest on unprobed behaviour (§5.3, §5.5). Not in `lessons.md`.
  - **4 (offer a no-op step that settles an open probe):** not tested. B7 waits for U26 and Q6 by design. R25(b) (DELETE `meta.changes`) is still unverified, because B ran no DELETE.
  - **5 (allow-list for pasted ids):** not applicable (no SQL in B).
  - **6 (yes labels fixed by the preflight):** **held in practice** (§4.1), but not written down.
  - **7 (describe what a third-party client will do):** **recurred** (§5.2, §5.4). Not in `lessons.md`.
  - **8 (coverage table path):** not applicable (no new feature tests beyond 2 probes). `studio/e2e/oauth-revoke.coverage.md` is still the committed form.
- **The verifier sees a gap first: did not recur.** Both verifier runs passed. The remaining gaps all sat **after** the gates, in production and the client side (§5.2–§5.5). That fits the R4–R9 pattern: each fix moves the gap to the next unchecked artefact. This time that artefact is the user-side runbook and the observability steps.
- **Held:** one yes per step, stop-on-denial, no secrets break, after-deploy rows owned and recorded (DB13/DB14 from the logs), shipped config tested (R8 watch item closed by `808bd14`).
