# Retro: studio staging pipeline (2026-12-04)

Pipeline: Feature, then Deploy. Plan `docs/plans/studio-staging.md` rev 7.6 + `docs/plans/studio-staging-appendix.md`. Setup log `docs/deploy/2026-12-04-studio-staging-setup.md` ("SL"), runbook `docs/deploy/studio-staging-runbook.md`, `docs/deploy/y12-preflight.md`. Code: worktree branch `feat/studio-staging` (4 commits `a7031e6`..`8d0a6cd`), PR #8 into `develop` (`82da757`), release PR #9 into `main` (`82ccc24`). Retro number R13.

## 1. Outcome

Shipped and live. `develop` deploys staging at https://preview-studio.cimelia.pl (Worker `cimelia-inventory-staging`, own D1/R2/auth secret, behind Access with a bypass app for MCP paths). `release-pr` opened PR #9 itself. The user's merge of #9 ran `deploy.yml` run 47430726199: staged gate ok, no migrations, production `cimelia-inventory` moved `b15d0558` → `39b0907e`. The release also shipped designer phase 3a (PRs #6, #7), which had been on `main` but never deployed; the Y12 preflight flagged this before the merge.

Acceptance criteria: met for every row run. Verified at Y10/Y12: pipeline smoke on both hosts, staged gate (AD10/P37), identity checks in both deploy logs (AD14/A31), no `X-Robots-Tag` in production (A17), AD2 bypass and near misses (P40), AD7 deployer part, 411 over HTTP/1.1/2/3, `inventory` 308. **Not yet met / not run:** AD6, AD8 (A15), AD11, G19 and the AD7 asset part (all user-owned); AD13/A30 (setup read-backs, partly Cloudflare state); P56b stays `unverified` (Y10 shows the pinned actions are allowed, not that others are blocked).

## 2. Timeline

Times are UTC from SL; commit times in git are CET.

| # | Step | Who |
|---|---|---|
| 1 | Research, desk probes 0e, local probes 0d/0h, T6 probe scripts | researcher, tester |
| 2 | Plan rev 1 → 3; security audit of rev 3 (`studio-staging-security.md`); rev 4 answers it; revs 5 → 7.6 track setup facts | planner, security-auditor |
| 3 | Y3 D1, Y4 R2 (11:31Z), Y5 Access apps via API, Y1 `develop`, Y2 rulesets | deployer (Y2 POSTs by the user) |
| 4 | Code: `wrangler.jsonc` envs, `app-env.ts`, `access-jwt.ts`, badge, scripts, `.github/` workflows and action | implementer |
| 5 | `secret-pipe.sh` + T10; review loops 1 → 3 (P48d 14:00Z, loop-3 correction 14:35Z, P48 34/34 14:39Z) | tester, verifier, security-auditor |
| 6 | Y6 auth secret (13:41Z), run in the user's terminal after the deployer declined a relayed yes | user; deployer read-backs |
| 7 | Y14 staging custom domain, ~13:45, via Cloudflare MCP | chief (deployer declined) |
| 8 | Y9 part 1: 422 on env body, 409 on workflow permissions → user ticked the org setting | chief |
| 9 | Y8: tokens made in the dashboard (1Password overlay → user pressed Copy); P30-live → 403 rule in `classify`; token rolled; store 20:22:52Z | user, chief, tester, verifier, auditor |
| 10 | Y9 part 2: allowed actions + SHA pinning (~20:33Z) | chief |
| 11 | Commits (20:38Z), PR #8, user merge 20:52Z; run 47422924945 deploys staging, opens PR #9 | implementer, user |
| 12 | Y10b: ruleset body (first version missing 3 defaults), PUT by chief on "Yes Y10b" | deployer, chief |
| 13 | Y11 seed: run 1 stops after bead 4, local repro green, run 2, Teal archived by hand | user, tester, chief |
| 14 | Y12 preflight, user merge 21:39Z, watch and checks to 21:58Z | deployer, user |

## 3. Metrics

| Metric | Value |
|---|---|
| Tier | not given (Feature + Deploy; plan has 7.6 revisions) |
| Wall-clock, first brief → last gate | not given for the first brief. First setup row 11:31Z → last Y12 log read 21:58Z ≈ 10.5 h |
| Tokens per agent run | not given, except one tester repro ≈ 120k (under the 150k mark). No run reported over 150k |
| Tokens total | not given |
| Verifier loops | `secret-pipe.sh`: 3. App code and workflows: not given (see the plan/appendix changelogs) |
| Findings by severity | not given as a count. Known: security audit of rev 3 (B1a, B1b, M2 among them, App. A4); loop findings on `secret-pipe.sh` (BASH_FUNC import, TOCTOU on four clipboard reads, `env -i` argv leak, `scrub`) |
| Tests added | 160 `it` blocks in 12 workerd test files (T8 expands to 190 cases); T10 bash test `secret-pipe.test.sh` (2940 checks on the final script); T6 probe scripts (P48 34 checks, P48c 19) |
| User corrections | 1: seed status ("No error shown") after the chief's premature reads |
| Unplanned work | 403 rule in `classify` + token roll (P30-live); Y9 env body cut to branch-policy only (422); org Actions setting (409); Y14 and Y8/Y9 writes moved from deployer to chief; Y10b body redone; runbook L58 redone; Y11 run 2 + manual Teal archive; 120k-token seed repro; 5-min wait on Cloudflare 10429; one new production finding (robots.txt 404 error log) |
| Process incidents | 2 secrets-hook blocks on a grep naming env files (chief 1, deployer 1), both stopped as required |

## 4. What worked

1. **Probes before production.** P30-live ran read-only against the real API before any real token was stored. It found that a cross-Worker token gets a 403 with no `[code:]`, which would have made `cross-production` fail. The fix was a two-line rule, pinned by T10 cases and six near misses, re-verified (PASS) and re-audited (SAFE) before the store.
2. **The probe rule corrected its own claim.** P48d's `compgen -e` / `BASH_FUNC_x()` statement was refuted in loop 3 by a scratchpad probe, and the correction is written next to the original in `RESULTS-T6.md` instead of replacing it.
3. **Fail-closed design held in production.** Staged gate printed its facts and passed; identity checks ran in both deploy jobs; `versions upload/deploy` needed no zone permission; no `X-Robots-Tag` leaked into production.
4. **Security advice taken at once.** The staging token had been copied more often than one run needs, so it was rolled before the real store. The lesson is now in A7 Y8.
5. **Denials stopped work.** Both secrets-hook blocks ended the step and were reported (L2 held). The deployer never acted on a relayed yes.
6. **The Y12 preflight caught the hidden payload.** It named designer 3a riding along with the release and gave fixed labels B1–B7 that the run kept.
7. **The record is complete.** Every row, including ones run by the user or the chief, is in SL with who ran it, the quoted yes and an undo command (R8 candidate 6 held).
8. **Planned fallbacks matched reality.** The 409 was the P55 case the plan expected; the user's tick was the planned route.

## 5. What caused rework

1. **The deployer refused approvals the chief relayed** (Y6, Y14, Y9, Y8, Y10b). Root cause: a conflict between `deployer.md` ("only after the user's explicit yes, passed in by the chief"; execute "when the brief quotes the user's yes") and the runtime rule that no agent message is ever the user's consent. The plan's "who" column assigned writes to the deployer, so each row was re-routed at run time: the user ran Y6 in a terminal, the chief ran Y14, Y9, Y8 and the Y10b PUT. Cost: extra round trips and a mismatch between plan "who" and SL "who" in every row.
2. **`secret-pipe.sh` took 3 review loops.** Root cause: the threat model for a script that holds a secret in a shell (env-var import, function import through `BASH_FUNC_*`, `BASH_ENV`, `SHELLOPTS`, argv exposure of `env -i`) was discovered in review, not written in the plan. Loop 1 found the `env -i` argv leak and the allow-list; loop 3 found function import, which needed `#!/bin/bash -p` and a start check. The script also changed form between Y6 (run through `bash`, mode 644) and rev 7.5 (direct only, mode 755).
3. **Y9 hit a 422 and a 409.** The 422 (`team` plan on a private repo refuses required reviewers, `wait_timer`, `prevent_self_review`) was an unprobed assumption about the GitHub plan: `env.json` was written for features the billing plan lacks. The 409 was expected (P55) and needed the user.
4. **P48d made a wrong claim.** It said `compgen -e` lists `BASH_FUNC_x()`. That held only for a non-function value. Root cause: the probe tested one input shape and the claim generalised it. The claim fed the start check, which then passed a real function body.
5. **P30-live: 403 with no `[code:]`.** `classify` was built from documented error codes; the live wrangler output for a cross-Worker token is two plain lines. The first staging run failed with "fail cross-production other". Root cause: the classifier's inputs were assumed from docs, not captured from a live negative call before the classifier was written.
6. **1Password overlay in Chrome** blocked the extension's screenshots at the Copy step. Workaround: `find`/`form_input` refs, and the user pressed Copy. Root cause: a missing tool fact (browser extensions draw over the page); no fallback was in the runbook.
7. **Cloudflare 10429.** Repeated fake-token self-test runs hit the API rate limit; about 5 minutes lost. Root cause: probe self-tests made real API calls with no spacing or local stub for the self-test half.
8. **Runbook L58 had the wrong call form** ("mode 644, call through bash") after rev 7.5 had made that form refused. Sent back. Root cause: a refuted fact (the `bash` form) was fixed in the appendix and SL but not in every place that names it (L9 "fixed at every use").
9. **Y10b ruleset JSON v1 left out 3 live default fields** (`dismissal_restriction`, `required_reviewers`, `require_extra_approval_for_unattributed_changes`), although SL Y2 had recorded them. A PUT without them would have changed the live ruleset beyond the intended `required_status_checks`. Root cause: the body was built from the committed file, not from the live read; the known drift was not carried forward.
10. **Y11 seed.**
    - Run 1 stopped after the 4th bead; no console line was captured, so the cause is unknown (ranked guesses: WAF/rate limit on the staging zone, Access session expiry). Root cause: a user-run console script with no instruction to copy its last lines, and a `post()` that does not print the failing status and body.
    - The chief reported "stopped", then "still running", both from D1 counts read before the user said the run had ended. Root cause: an event row (the user's run) read without a trigger (L27, adopted 12-04, not applied here).
    - A tester spent about 120k tokens on a local repro that came out green. Root cause: the suspected causes (zone rules, Access session) do not exist locally, so the repro could not reproduce them. No read-only staging evidence (Workers Logs for the window) was gathered first.
    - Run 2 reused the beads from run 1 and did not archive Teal, because `toArchive` only collects beads created in the same run. Root cause: the seed was not written to be rerun.
11. **Secrets hook blocked a grep whose pattern named env files** (chief once, deployer once). The hook worked as designed; the rule L1 says secrets files are never named or searched. Root cause: agents still build "check nothing leaked" greps that name the files.
12. **New finding at Y12:** production answers `/robots.txt` with 404 and React Router logs an `error`-level stack trace (`getInternalRouterError` … `handleDocumentRequest`). Every crawler hit adds an error event. Root cause: the plan kept production "byte-for-byte unchanged" (out of scope) and did not ask what the 404 path logs.

## 6. Lesson candidates

1. **deployer + chief + planner: the agent that hears the user runs the production write.** Since the deployer cannot accept a relayed yes, the deployer does preflight, read-only checks and the record; each write row in a plan's yes list names the chief (or the user) as runner from the start. Fix the contradicting text in `deployer.md` ("passed in by the chief", "brief quotes the user's yes"). Lives in: `deployer.md`, `chief.md`, `planner.md` (§9 "who" column). Evidence: SL Y6, Y14, Y9 parts 1–2, Y8, Y10b all say "the deployer declines a yes that an agent passes on".
2. **planner + tester: capture a live negative before writing a classifier for it.** Any script that branches on tool error text gets one live (read-only) run of each failure class it must recognise, recorded verbatim, before the matching code. Lives in: `planner.md`, `tester.md`. Evidence: P30-live 403 had no `[code:]`; first staging store failed "fail cross-production other".
3. **deployer: a PUT body starts from the live read, not the committed file.** Before a full-replace PUT (rulesets, environments), read live, diff against the body, and carry every server-added field unless the change removes it on purpose. Lives in: `deployer.md`. Evidence: Y10b v1 missed 3 defaults already listed in SL Y2.
4. **planner + deployer: when a call form or fact is refuted, grep every doc for it** (plan, appendix, runbook, SL, scripts' headers) and list the hits in the revision note. Lives in: `planner.md`, `deployer.md` (widens L9). Evidence: runbook L58 kept "call through bash" after rev 7.5 refused it; also the `p48c-config.sh` header comment left open by the path hook.
5. **chief: read event state only after the trigger, and gather read-only evidence before a local repro.** For a user-run step, wait for the user's "done" (or a fixed end marker) before reading D1. For a failure seen only on a deployed host, first read Workers Logs / Access logs for the window; cap a local repro at a stated budget and only for causes that exist locally. Lives in: `chief.md`, `chief-playbook.md` (extends L27). Evidence: Y11 "stopped" then "still running"; 120k-token green repro.
6. **planner: user-run console scripts are rerunnable and loud.** They print one summary line per step and the failing status + body, end with a fixed "DONE"/"FAILED at" line, and are idempotent (rerun reaches the same end state, archiving included). The runbook tells the user to copy the last 20 console lines on any stop. Lives in: `planner.md`, runbook template. Evidence: Y11 run 1 cause unknown; run 2 left Teal active.
7. **planner + security-auditor: scripts that hold a secret get a shell threat model in the plan** (env import, `BASH_FUNC_*`, `BASH_ENV`, `SHELLOPTS`, argv exposure, `set -x`, child env), with a T10 case each, before the first review. Lives in: `planner.md`, `security-auditor.md`. Evidence: 3 review loops on `secret-pipe.sh`; P48d claim corrected in loop 3.
8. **tester: a probe claim names the inputs it covered.** "PASS for value shape X" instead of a general statement; a claim beyond the inputs is `unverified`. Lives in: `tester.md`. Evidence: P48d `compgen -e` claim.
9. **tester: live probe self-tests space their API calls or stub them.** Self-test runs that only check redaction use a 127.0.0.1 stub; live calls wait between runs. Lives in: `tester.md`. Evidence: Cloudflare 10429, ~5 min wait.
10. **planner: probe the account plan before writing settings bodies** (GitHub plan features, org-level Actions settings) with one read-only call. Lives in: `planner.md`, probe rows. Evidence: Y9 422 on `team` plan.
11. **browser-checks: password-manager overlays block extension screenshots.** Use `find`/`form_input` refs; secret-copy buttons stay with the user. Lives in: `docs/agents/browser-checks.md`. Evidence: Y8 Copy step.
12. **planner: env-specific routes state what the other env does with the path, including its log level.** Lives in: `planner.md`. Evidence: Y12 `/robots.txt` 404 logs an error-level stack trace in production. (Follow-up task: serve a plain `robots.txt` in production or downgrade the unmatched-route log.)

## 7. Recurring

Recurring problems first.

1. **Runtime / tool behaviour assumed (8th time; L9 adopted, "none: recurred 7 times").** Here: P48d over-general claim, `classify` built from docs (P30-live), GitHub plan features (422). The probe rule caught all three before damage, so L9 holds at the gate, but claims are still written wider than the probe. Candidates 2, 8, 10 narrow it.
2. **A fix or refuted fact applied in one place, not every use (3rd: R4 loop fixes, R9 one file per flag, now runbook L58 and Y10b defaults).** Previously on the watch list; now recurring. Candidates 3 and 4. L9 says "a refuted claim is fixed at every use" but gives no method.
3. **Event rows read without a trigger (R10 candidate 3 → L27 adopted 12-04; broken here).** Y11: two premature D1 reads. L27 lives in `planner.md`, `deployer.md`, `chief-playbook.md`; the reads were the chief's. Candidate 5.
4. **Secrets-file names in tool calls (4th: R1, R6, R2/hook family, now 2 greps).** L1 prompt part breaks again; the hook enforcement held both times and agents stopped (L2 held). Consider making the "check nothing leaked" pattern a provided script so nobody writes the grep.
5. **Verifier/review finds the design gap (9th, L18 family).** `secret-pipe.sh` 3 loops; the gap was the shell threat model, not a coverage table. Candidate 7.
6. **Rate limits interrupt runs (2nd: R11 API rate limit on the smoke run; now Cloudflare 10429).** Different services, same shape: retries without spacing. Candidate 9.

**New this time (watch list):** relayed yes refused by the deployer (prompt contradicts runtime; high cost, candidate 1); user-run scripts without captured output (candidate 6); 1Password overlay; robots.txt error log in production; tester repro of a host-only failure (120k).

**Held:** L2 stop on denial; L4 yes per action with fixed labels (B1–B7, Y-labels); R8 candidate "record holds every row incl. user/chief rows"; L5 scratch installs in `../cimelia-scratch/` (cleanup still open).

## 8. Still open

- Seed fixes: rerun archives reused archive-flagged beads; `post()` prints status and body on failure.
- User rows: AD6, AD8 (A15), AD11, G19, AD7 asset part.
- AD13 / A30 setup read-backs.
- P56b unverified.
- T10 cases for 10429 and 5xx in `classify`; `p48c-config.sh` header comment (A8, tester).
- `/robots.txt` 404 error log in production.
- Clean up `../cimelia-scratch/` (`p48`, `p48-secret-pipe`, `staging-redcheck`, `t10-classify`).

## Sources

SL (all Y rows), plan rev 7.6 §3.11 and §9, appendix A5/A7/A8, `RESULTS-T6.md` (P30-live, P48, P48d, 10429 note) in `.worktrees/studio-staging/e2e/staging/probes/`, runbook rows Y6–Y12, `y12-preflight.md`, `git log` of the worktree (`959860b..8d0a6cd`, merge `82da757`), `.claude/agents/deployer.md`, `docs/agents/lessons.md`, R1–R12. Verifier and auditor reports are not saved to files; loop counts and the seed events come from the chief's brief. No remote command was run for this retro.
