# Retro: OAuth revoke fix (F5 / U18), 2026-12-03 to 2026-12-04

Pipeline: feature, then security fix. Plan `docs/plans/oauth-revoke-tokens.md` (rev 3.3). Studio commits `00c3fae..dde9cf0`, PR #4 merged as `d2e339f`, live as version `95636287`. Retro R9.

Sources:
- the chief's brief;
- the plan;
- `git -C studio log` and diff;
- `studio/e2e/oauth-revoke.coverage.md` and `studio/e2e/oauth-revoke.smoke.md`;
- `docs/deploy/2026-12-03-oauth-revoke-preflight.md` and `docs/deploy/2026-12-04-oauth-revoke.md`;
- retros R1–R8, `docs/agents/lessons.md`, `docs/agents/proposals/2026-12-03-consolidated.md`.

The verifier and auditor reports are not saved to files. Their findings come from the chief's notes and from the plan's revision notes.

## 1. Outcome

**Shipped.** In Settings, Disconnect now ends an app's access. The steps run in one D1 batch:
- `connectedAppService.revoke()` deletes the consent, the refresh tokens and the access tokens.

Other parts of the fix:
- After-hooks on the token endpoint and on consent refuse or sweep grants that no consent covers. They also refuse grants with no `resource`.
- `/mcp` checks for a consent before it serves a request.
- `/oauth2/delete-consent` and `/oauth2/update-consent` answer 404.
- `scripts/oauth-revoke-cleanup/check.sql` and `sweep.sql` are one-time production scripts.

**Acceptance criteria:**

| AC | Result |
|---|---|
| AC1–AC12, AC15–AC21 (local) | Met. The coverage table maps 35 of 35 §6.2 rows and 34 of 36 AC clauses. The 2 open clauses are AC13 and AC14, which run after the deploy. 1538 tests passed and 1 was skipped on the clean build of `d2e339f` |
| AC13 | Met, "different ids" branch. The user clicked Disconnect at 06:58:49Z. The old install then got 401 on `/mcp` (06:59:30Z) and 400 on refresh (06:59:31Z). A new client registered at 06:59:46Z, and `/mcp` returned 200 at 07:02Z. The 400's error code is not in the logs, so `invalid_grant` is not confirmed there |
| AC14 | Met in substance. `check.sql` before the deploy, after it, and last were all clean: check 1 = 0, checks 2 and 3 = 0, check 4 empty. No pair deletes were needed (order 4). The chief skipped `sweep.sql` (order 5) because it would have deleted 0 rows. The AC text says the sweep "ran", so this is a recorded departure, not a failure |
| AC2 by hand on production | Not run as its own step. The AC13 live test (a 401 on `/mcp` after the Disconnect) covers the status, not the header comparison |

Still open (not blocking):
- R25(b): `meta.changes` on a remote DELETE has not been tested.
- The new connector's first refresh, about 08:02Z (§8.2 of the preflight).
- Traces are still off.

## 2. Timeline

Commit times are local (CET). Production times are UTC (Z).

| When | Step | Who |
|---|---|---|
| 12-03, before | T10b probes refute U18: `/oauth2/delete-consent` leaves refresh tokens working (finding F5, domain-switch smoke Run 2) | tester |
| 12-03 | Plan rev 1 and rev 2. Rev-2 audit: "OK with changes", 9 items | planner, security-auditor |
| 22:37 | Probes P1–P11 and the OAuth flow fixture (`00c3fae`) | tester |
| 12-03 | Rev 3 adds the probe results, the researcher's D1 quotes (R15) and the audit | planner, researcher |
| 22:58 | Service, hooks, `/mcp` check, Settings, cleanup SQL (`b0b3816`..`1b3c4f7`). Tests and T10b pin flips (`89a20d7`). `settings.revokeFailed` | implementer, tester, content-i18n (parallel) |
| — | Sync run | chief |
| 23:09 | Coverage gaps closed, POST /settings origin checks, smoke S1–S6 (`628b51f`) | tester |
| 23:10 | The Disconnect-failed copy now says the app is already disconnected (`c9681ec`). S4 run again (`05dd620`) | content-i18n or implementer, tester |
| — | Audit: **finding 1**, `check.sql` run with `--file` prints no rows. Fixed in `758a1c6` (23:11). Rev 3.1 still has `sweep.sql` run with `--remote --file`, and the chief said that was fine | security-auditor, chief |
| — | **Verifier loop 1: FAIL.** Major finding: `--file` goes through the import API, prints only totals, and starts at once with no terminal. Fixed in `e2d189a` (23:16), rev 3.2 | verifier, implementer, planner |
| — | **Re-audit.** The id deny-list missed `!` and had no match check. The header said `--file` asks for confirmation, which is wrong. Fixed in `7140f0c` (23:23) with an allow-list and a read check (`n` ≥ 1), rev 3.3 | security-auditor, implementer, planner |
| — | Script and plan wording: 1 loop, PASS with 5 minor findings. Fixed in `dde9cf0` (23:26) | verifier, implementer |
| — | Verifier code loop 2: PASS | verifier |
| 12-03 to 12-04 | Preflight with yes 1–8. Yes 1: push and PR. Yes 2: remote reads, finished 06:33:52Z, all clean | deployer, user |
| 06:21:58Z | The user merged PR #4 (`d2e339f`), and CI on `main` passed | user |
| 06:47:32–54Z | "Merged, yes 3": clean build, deploy `95636287`, smoke E1–E8 pass, logs clean | deployer |
| 06:51Z | "Yes 4": `check.sql` after the deploy, all clean. E10 `list_locations` gets 3 × 200 | deployer, chief |
| 06:58:49Z | The user clicks Disconnect (AC13). The user asks for `list_locations`, which serves as the live test: 401, then refresh 400 | user, chief |
| 06:59:46–07:02Z | The client registers a new client id on inventory, the user consents, and `/mcp` returns 200 again, although the user had chosen "wait for B" | user, client |
| 07:02:59–07:03:17Z | Preflight yes 7, asked in chat as "Yes 5, wait for B": last `check.sql`, all clean. Release DONE | deployer |

## 3. Metrics

| Measure | Value |
|---|---|
| Verifier loops, code | 2 (loop 1 FAIL, loop 2 PASS) |
| Verifier loops, scripts and plan wording | 1 (PASS, 5 minor) |
| Security audits | 3: rev-2 plan (9 items), the diff (finding 1 plus others not itemised in the notes), the re-audit (2 findings) |
| Findings by severity | Majors: 1 named (the `--file` sweep, loop 1). Minors: 5 (wording loop). Audit: 3 named (check.sql `--file`, the deny-list, the header claim). The other loop-1 FAILs were not itemised in the chief's notes |
| Plan revisions after code started | 3 (3.1, 3.2, 3.3). All three were about the production runbook, none about app code |
| Tests added | 72 `it` blocks: `connected-apps` 30, `oauth-grant-hooks` 10, `oauth-revoke-coverage` 10, `probes-oauth-revoke` 21, `domain-switch` +1. T10b pins flipped, none deleted |
| Smoke rows | S1–S6, 1280 and 375 widths, including S3 with JavaScript off. All pass. S4 run again after the copy change |
| User corrections of agent work | 0 |
| User moments | 2: the expected reconnect to `studio.cimelia.pl/mcp`, and the reconnect to inventory after "wait for B" |
| Unplanned work | Runbook hardening: 4 commits (`758a1c6`, `e2d189a`, `7140f0c`, `dde9cf0`) and 3 plan revisions. Yes labels renumbered in chat. Production incidents: 0. Rollbacks: 0. 5xx: 0 |

## 4. What worked

1. **Probe first, then plan.** T10b refuted U18 before Deploy B shipped it. P1–P11 (`00c3fae`) pinned the library's behaviour before any code was written. The planner cited each probe by line. No app-code finding came from a wrong assumption about Better Auth.
2. **The coverage table held. This is the R8 top lesson, applied.** `studio/e2e/oauth-revoke.coverage.md` maps every §6.2 row and every AC clause to a test name. No verifier finding was a missing test. Last time (R8) the verifier found the gap first. This time the code loop-1 finding was in the runbook, not in the tests.
3. **The smoke run came before the verifier, and it found something.** S4 led to the copy change in `c9681ec` and a re-run. The run log has numbers for every row, both widths, and JavaScript off.
4. **Audit before the verifier, re-audit after the fixes.** The auditor found the `check.sql` problem before any gate. The re-audit found the deny-list gap and the false header claim.
5. **Production discipline.**
   - Each step had its own yes, quoted in the deploy record with its scope.
   - Statements came from the file byte for byte through `sed -n`, with stdin closed and never `--file`.
   - Every output was checked for `results` rows and `meta`.
   - `check.sql` ran before and after the deploy.
   - The logs were read through the Cloudflare MCP, with the 3-minute clock lag noted.
6. **The live test was cheap and convincing.** The user's `list_locations` right after the Disconnect produced the 401 and the 400 on refresh in the logs. That is AC13 on production, with no extra step.
7. **The chief set expectations.** It told the user that a reconnect to `studio.cimelia.pl/mcp` would fail before Deploy B, before the user tried it.

## 5. What caused rework

1. **The chief approved `--remote --file` for `sweep.sql` without a probe (verifier loop 1, major).**
   - Audit finding 1 had already shown that `--file` behaves differently: `check.sql` printed no rows. The fix in `758a1c6` and rev 3.1 changed only `check.sql`. The same flag stayed on `sweep.sql`, and the chief called it fine.
   - **Root cause: a wrong assumption about tool behaviour, with no probe.** The CLAUDE.md probe rule lists workerd, the URL parser and libraries, not CLI tools such as wrangler. The wider rule that covers "tool output" and "production" is item text in `docs/agents/proposals/2026-12-03-consolidated.md`, whose status is "proposed, nothing applied".
   - **Second cause: the fix was not carried over.** A finding that refutes how a tool behaves for one file was applied to that file only, not to every use of the same flag. R4 had a related watch item: loop fixes without near-miss checks.
2. **The id check started as a deny-list, and the header made a false claim (re-audit).**
   - The deny-list missed `!` and had no match check.
   - The `sweep.sql` header said `--file` asks for confirmation. Without a terminal or with `--json`, it starts at once.
   - **Root cause:** the plan never fixed a rule for values pasted into SQL or shell, so the implementer picked a deny-list. The header text is the same unprobed tool assumption as item 1, written into a comment.
3. **Three plan revisions in about 15 minutes for the runbook alone (3.1 → 3.3).** Each gate found the next wrangler detail: rows, then import mode, then the exact command form and the ids.
   - **Root cause:** the §3.10 runbook was designed in prose. Its tool behaviour was taken on trust. No one probed the one command form (`--remote --json --command`) against the wrangler source until the verifier and auditor forced it. That probe is R25, later "verified from source" for the no-prompt part.
4. **Yes numbering drifted.** The preflight numbered yes 1–8. In chat, the chief relabelled the later ones after yes 5 (pair deletes) and yes 6 (sweep) fell away, so preflight yes 7 was asked as "yes 5". Each yes was asked on its own and quoted, so no approval went wrong. But the deploy record needed a paragraph to map the two numberings, and "yes 5" now means two different things in two files.
   - **Root cause:** no rule says that yes labels are fixed once the preflight sets them.
5. **R25(b) is still unverified for DELETE.**
   - The sweep was skipped as a no-op. The stop rule "no change count → stop" has therefore never been checked against a real remote DELETE output.
   - The next production DELETE (Deploy B or a later cleanup) starts from an unverified claim.
   - **Root cause:** the chief made the skip decision on cost alone. Nobody weighed the open probe, although the deploy record named it. A harmless DELETE that changes no row, such as `... WHERE 0`, under its own yes would have settled it.
6. **The client's reconnect behaviour was not modelled.**
   - Plan §7.3 and AC13 expected the old install to "stay signed out".
   - The user chose "wait for B". Yet 16 s after the 401, the client registered a new client id on inventory (`Bun/1.4.6`), and the user approved the consent page at 07:01:56Z.
   - The user had also expected `studio.cimelia.pl/mcp` to work at once.
   - **Root cause:** an assumption about a third-party client. Neither the plan nor the chief told the user that Claude would prompt for a new authorization right after the 401, or that approving it means reconnecting to inventory, not waiting for B.
7. **The improver's secrets hook false alarm on "rsync"** happened while it wrote the consolidated proposal. Test strings in a command contained the word. The improver stopped, as the denial rule asks.
   - **Root cause:** `guard-secrets.py` (unchanged since 12-02 22:28) matches `rsync` after any space, so prose and test data match too. The fix is in the consolidated proposal and has not been applied.

## 6. Lesson candidates

Recurring items come first.

1. **chief: a refuted tool behaviour is fixed everywhere, and a CLI claim in a review loop needs a probe** (recurring: runtime or tool behaviour assumed, 6th time).
   - When a finding shows that a tool, flag or API behaves differently than assumed, the chief greps the plan, the scripts and the briefs for every other use of the same tool and flag. All of them go into the same fix brief.
   - The chief never answers "that's fine" about a tool's behaviour without a probe (source, docs quote, or a run). Otherwise it marks the claim `unverified` and has it probed.
   - Lives in: `chief.md` (gate step).
   - Evidence: §5.1. Audit finding 1 fixed only `check.sql` (`758a1c6`). The chief cleared `--file` for `sweep.sql`, and the verifier's loop-1 major followed (`e2d189a`).
2. **improver → user: apply the consolidated proposal's wider probe rule** (item text at line 299: "tool output … and production") **and its `guard-secrets.py` fix** (copy commands matched only at a command start).
   - Both are recurring: the probe lesson for the 6th time, hook false positives for the 4th time (R2, R6, the improver, and this cycle).
   - The `CLAUDE.md` change needs the user directly.
   - Lives in: `CLAUDE.md`, `.claude/hooks/guard-secrets.py`.
   - Evidence: §5.1, §5.7. The proposal status is "proposed, nothing applied". The hook mtime is 12-02 22:28.
3. **planner: every production runbook command gets a probe row at plan time.** For each remote command, §7 lists the outputs the stop rules depend on (rows shown, `meta.changes`, prompts, blocking), each with a probe or marked `unverified`. If a probe can only run on production, the plan names the safest form under its own yes: a read, or a DELETE that changes no row (`WHERE 0`).
   - Lives in: `planner.md`.
   - Evidence: §5.3 (3 runbook revisions in one evening) and §5.5 (R25(b) still open).
4. **chief: don't skip a no-op step that would settle an open probe without asking.** When a planned production step would change nothing but would verify an `unverified` claim, the chief offers it to the user as its own yes, saying what it would prove. If it is skipped, the deploy record keeps the claim open, and the next plan that needs it inherits it.
   - Lives in: `chief.md`, `deployer.md`.
   - Evidence: §5.5. The sweep was skipped, and R25(b) is still open.
5. **planner + security-auditor: values pasted into SQL or a shell use an allow-list and a match check from the first revision.** The allowed characters are named, and a read shows that the ids match a real row before any write. A deny-list is a finding in itself.
   - Lives in: `planner.md` (security section template), `security-auditor.md` (checklist).
   - Evidence: §5.2, the re-audit (`!` missing, no match check, fixed in `7140f0c`).
6. **deployer + chief: yes labels are fixed by the preflight.**
   - In chat, ask with the preflight label and step letter: "Yes 7 (step I)".
   - Steps that fall away are named as skipped ("yes 5 and 6 not needed: list empty"), never renumbered.
   - Lives in: `deployer.md` (preflight numbering), `chief.md` (asking for a yes).
   - Evidence: §5.4. The preflight had yes 1–8 and chat had yes 1–5, so the deploy record needed a mapping paragraph.
7. **planner + chief: after-deploy steps that involve a third-party client describe what the client will do.** This covers re-registration or a re-authorization prompt after a 401, and the host it will reconnect to. The client's behaviour is marked `unverified`. When the user picks "wait", the chief says which prompt will appear and what to do with it ("dismiss it; approving reconnects to inventory").
   - Lives in: `planner.md`, `chief.md`.
   - Evidence: §5.6. The client registered a new client id at 06:59:46Z, the user consented at 07:01:56Z after choosing "wait for B", and plan §7.3 expected the install to stay signed out.
8. **tester: write the coverage table where this run wrote it** (lower priority).
   - The table was committed as `studio/e2e/<slug>.coverage.md`, not git-ignored in `e2e/evidence/` as `tester.md` says. A committed table is better: the verifier and the retro can read it from the diff.
   - Make `tester.md` and the `chief.md` gate name that path.
   - Lives in: `tester.md`, `chief.md`.
   - Evidence: §4.2.

## 7. Recurring

- **Runtime or tool behaviour assumed, now 6 times (R1, R2, R3, R4, R7, R9).**
  - The adopted rule (CLAUDE.md, 2026-12-02) names workerd, the URL parser and libraries. This time the tool was wrangler's CLI, and the person making the claim was the chief, in a review loop.
  - The wider wording already exists in `docs/agents/proposals/2026-12-03-consolidated.md` and has not been applied. Candidates 1 and 2 cover this.
- **Hook false positives, now 4 times (R2, R6, the improver's "rsync" alarm, and this cycle's report of it).** The fix is written in the consolidated proposal but not applied (candidate 2).
- **The verifier sees a gap first, now 8 times, but the gap moved.** The coverage table held: no test gap reached the verifier. The gap moved to the production runbook, which no agent checks before the gates (candidate 3). This repeats the pattern from R4–R8: each adopted fix moves the gap to the next unchecked artefact.
- **Loop fixes not carried over (R4 watch item, now 2 times).** R4: a fix without a near-miss test. R9: a fix applied to one file, not to every use of the same flag (candidate 1).
- **After-deploy rows owned by the user or the chief (R7, R8).** Held in practice: the deploy record took in the Disconnect and the reconnect from the logs. The rule is still not written down.
- **Held, no recurrence:**
  - the coverage table (R8 candidate 1);
  - smoke before the verifier;
  - one yes per production step;
  - no wrong paths in briefs (R6, R8), none reported this time;
  - no secrets rule break.
