# Proposal 2026-12-02: stop the three recurring retro problems

Status: **applied 2026-12-03.** The user approved all items ("Apply all"). Items 1–15 and all 8 `lessons.md` rows are in. Every before-text matched, so nothing needed adjusting.

Why now: the user approved running this before the 5-retro trigger, because three problems came back in all three retros.

Sources:
- R1 `docs/retro/2026-12-02-low-stock-restock-cost.md`
- R2 `docs/retro/2026-12-02-fix-import-url-guard.md`
- R3 `docs/retro/2026-12-02-body-size-limit.md`
- `.claude/agent-memory/retro/MEMORY.md`

Nothing from R2 or R3 is in `docs/agents/lessons.md` yet. Line numbers below were checked against the files on 2026-12-02.

## Summary

| # | Problem | File | Change |
|---|---|---|---|
| 1 | A. No sync point | `chief.md` L40 | Parallel steps start from a finished plan; the chief runs the full suite after tester and implementer both return |
| 2 | A. No sync point | `implementer.md` Rules, Done when | In a parallel step, run only targeted tests; no failure is "flaky" |
| 3 | C. No plan for big fixes | `chief.md` L35 | Bug pipeline adds `planner` for multi-module or security fixes |
| 4 | C. No plan for big fixes | `docs/agents/README.md` L24–30 | Pipelines become a pointer to `chief.md` (they already drift) |
| 5 | B. Assumed runtime behaviour | `CLAUDE.md` Working rules | New rule: probe runtime behaviour, or mark it `unverified` |
| 6 | B. Assumed runtime behaviour | `planner.md` L32 | Risks section lists each runtime assumption with its probe |
| 7 | B. Assumed runtime behaviour | `tester.md` Rules | A JS-built Request is not network framing; flag such tests |
| 8 | D. Plan test list skipped | `tester.md` Modes, Return | Bug + plan means repro, then the plan's Tests; return a coverage table |
| 9 | D. Plan test list skipped | `chief.md` Briefs | Point the tester at the plan's Tests section; re-brief after each plan revision |
| 10 | E. Worker-level changes | `chief.md` Briefs | List affected UI flows with real `.data` URLs; implementer checks them in a browser |
| 11 | F. After-deploy checks | `planner.md` L30 | Acceptance criteria that only production can show are marked `after deploy` |
| 12 | F. After-deploy checks | `chief.md` L37 | Deploy briefs list every open after-deploy check |
| 13 | F. After-deploy checks | `deployer.md` L32 | Run the listed checks, plus a standing 411 check after Worker-entry changes |
| 14 | G. Unrequested changes | `implementer.md` L24 | Rewrite the scope line to cover briefs and proposals (no net new line) |
| 15 | H. Lessons not adopted | `chief.md` L61 | Also run `improver` when a retro names a recurring, unadopted problem |

Items 1–7 fix the three recurring problems. Items 8–15 are the extra points from the brief and can be approved on their own.

---

## A. Parallel steps with no sync point (3 times)

**Problem.** Steps run in parallel with nothing that says when one may rely on the other's work.
- R1: the implementer said done before the tester's files existed.
- R2: the plan was written while the code was being written.
- R3: the implementer ran the full suite while the tester was still editing tests, and saw 5 one-off failures.

`chief.md` L40 only keeps steps sequential when they "touch the same files". Tester and implementer don't share files, but they do share one test run.

**Evidence.** R3 §5.4 and §7; R2 §5.1; R1 §5.2.

### 1. `.claude/agents/chief.md` L40

```diff
-Run independent steps in parallel (for example `researcher` and `designer` collecting references, or `tester` writing tests from the plan while `implementer` codes). Keep steps that touch the same files sequential.
+Run independent steps in parallel (for example `researcher` and `designer` collecting references, or `tester` writing tests from the plan while `implementer` codes). Parallel steps start from one finished plan or spec: never run `planner` alongside the code it specifies. Keep steps that touch the same files sequential.
+
+`tester` and `implementer` share one test run, so they need a **sync point**. Tell the implementer in its brief that the tester works in parallel. Wait until both have returned, then run `pnpm --dir studio test` yourself before the verifier. Send a red run to the owner of the failing file.
```

**Expected effect.** No full-suite run happens while test files are being edited. The plan exists before code starts. A real failure is not mistaken for noise.

### 2. `.claude/agents/implementer.md` Rules (new bullet after L24) and Done when (L28)

```diff
 - Stay inside the plan's scope. ...
+- **Parallel with the tester** (the brief says so): run typecheck and only the test files for your change (`pnpm --dir studio exec vitest run <files>`). Write "full suite: left to the chief's sync run" in your return. A failure you cannot explain is a finding, never "flaky": report it with the test name.
```

```diff
 ## Done when
-`pnpm --dir studio typecheck` and `pnpm --dir studio test` pass. Paste the last lines of both outputs.
+`pnpm --dir studio typecheck` and `pnpm --dir studio test` pass (in a parallel step, only the targeted files; see Rules). Paste the last lines of both outputs.
```

**Expected effect.** The implementer no longer runs into the tester's half-written files. It also never learns "flaky, re-run" as a habit.

---

## C. Bigger or security bug fixes started without a written plan (2 times)

**Problem.** The Bug pipeline (`chief.md` L35) has no planner step.
- R2: the plan was added mid-flight, in parallel with the code. 3 of the 4 loop-1 findings were differences between plan and code. Code (CIDR tables, an IPv6 parser) was written and then thrown away.
- R3: the spec lived only in briefs. The verifier had no acceptance criteria, the auditor's follow-up had no home, and the retro had to rebuild the spec from notes.

**Evidence.** R2 §5.1 and candidate 1; R3 §5.5 and candidate 4.

### 3. `.claude/agents/chief.md` L35

```diff
-4. **Bug** → `tester` reproduces it with a failing test → `implementer` fixes it → `verifier` → `retro`.
+4. **Bug** → `tester` reproduces it with a failing test → `planner`, if the fix touches more than one module or a security area (auth, OAuth/MCP, the URL import, R2, user-data queries) → `implementer` fixes it → `verifier` (+ `security-auditor` for a security area) → `retro`. With a plan, the implementer starts only once the plan file exists and has no `unverified` claim the fix depends on.
```

**Expected effect.** Fixes like R2 and R3 get a short plan first. The verifier checks against written criteria, and after-deploy items have a place to live (see item 11). Small fixes keep the fast path.

### 4. `docs/agents/README.md` L24–30

The pipelines are written out twice, and the copies already disagree: README L26 says `implementer ∥ tester`, while `chief.md` L34 says `implementer → tester`. Item 3 would add a second difference. Keep one source.

```diff
 ## Pipelines
-- **Trivial:** implementer → verifier
-- **Feature:** (researcher) → planner → (designer) → implementer ∥ tester → verifier (+ security-auditor) → (content-i18n) → retro
-- **Bug:** tester (failing test) → implementer → verifier → retro
-- **Design:** (researcher) → designer → impeccable-finish-reviewer / verifier → implementer
-- **Deploy:** deployer `preflight` → user yes → deployer `execute` → retro
-- **Team change:** improver `propose` → user yes → improver `apply`
+Pipelines are defined in one place: `.claude/agents/chief.md`, section "Triage, then pick one pipeline". The kinds are trivial, feature, bug, design, deploy and team change.
```

**Expected effect.** Pipeline changes are a one-place edit, and the human-facing map can no longer drift from what the chief actually does. (If you'd rather keep the summary in the README, the alternative is to update L26 and L27 to match `chief.md`.)

---

## B. Runtime behaviour assumed without a probe (3 times)

**Problem.** A spec, plan or test states how the runtime behaves, and nobody runs it.
- R1: a size risk was called "unlikely", with no number.
- R2: the plan said the URL parser "drops a trailing dot after an IPv4 address". `127.0.0.1..` and `0x7f.1..` showed this is not true for more than one dot. The plan also listed numeric hosts as gaps; the tester disproved that.
- R3: the 411 rule assumes how workerd frames requests. Tests built from JS Requests do not show network framing: the `signUp` helper broke, and test (b) does not match production.

R3 §7 notes that the owner is whoever writes the spec (chief, planner or tester), not only the planner. So the rule goes in `CLAUDE.md`, with a slot for it in the plan template and one concrete warning for the tester.

**Evidence.** R2 §5.3 and candidate 3; R3 §5.3 and candidate 3; R1 §5.1; R3 §7.

### 5. `CLAUDE.md`, Working rules (new bullet after the Schema changes line, L21)

```diff
 - Schema changes: edit `app/server/db/schema.ts`, then `pnpm --dir studio db:generate`. Never hand-edit applied migrations.
+- **Probe runtime behaviour before you rely on it.** A spec, plan, brief or test that depends on how workerd, the URL parser or a library behaves (URL normalisation, request framing such as Content-Length, header handling, error types) cites a probe: a test run in workerd, or the docs, quoted. Until then, mark the claim `unverified`. The chief gets each `unverified` claim probed (usually by `tester`) before code that depends on it is written.
```

**Expected effect.** Claims like "the parser drops a trailing dot" get checked or labelled before anyone builds on them. `unverified` becomes one word the chief can search for in a plan or brief.

### 6. `.claude/agents/planner.md` L32

```diff
-7. **Risks:** security (userId scoping, SSRF in the import, OAuth), migrations, performance on Workers.
+7. **Risks and assumptions:** security (userId scoping, SSRF in the import, OAuth), migrations, performance on Workers. List each runtime behaviour the design relies on, with its probe (test name or doc link) or `unverified`.
```

**Expected effect.** Every plan has a visible list of what it assumes. With item 3, the implementer does not start while something the fix depends on is still `unverified`.

### 7. `.claude/agents/tester.md` Rules (new bullet after L34)

```diff
 - Never weaken or delete an existing test to make it pass. If you think a test is wrong, report it.
+- A Request built in JS is not framed like one that arrives over the network: workerd adds no Content-Length to a body built in JS, and how a bodiless request arrives over HTTP/2 or HTTP/3 has not been probed. When the code depends on framing, set the headers explicitly, say so in the test name or a comment, and return the test as "needs an after-deploy check".
```

**Expected effect.** A green test that can't represent production gets flagged in the return, and the flag feeds the deploy check (items 12–13).

---

## D. The plan's test list is not run as written (2 times)

**Problem.**
- R2: most of the plan's §6 Tests were missing in loop 1, and about 12 were still missing in loop 2. The tester was briefed as a Bug ("smallest failing test"), and was not re-briefed after plan rev 2. The verifier, the most expensive check, found the gaps one loop at a time.
- R1: the plan's smoke list was folded into the verifier and not run as written.

**Evidence.** R2 §5.2 and candidate 2; R1 §5.4.

### 8. `.claude/agents/tester.md` L27 (Bug mode) and L38 (Return)

```diff
-- **Bug:** reproduce it first with the smallest failing test, and confirm it fails for the reported reason. Return the test and the root-cause hypothesis.
+- **Bug:** reproduce it first with the smallest failing test, and confirm it fails for the reported reason. Return the test and the root-cause hypothesis. If the brief also names a plan, then write the plan's Tests section as in "From a plan".
```

```diff
 ## Return
-Tests added or changed, the command output (pass/fail counts), the failures with their cause, and the coverage gaps you see.
+Tests added or changed, the command output (pass/fail counts), the failures with their cause, and the coverage gaps you see. When the brief names a plan, add a coverage table: each row of the plan's Tests section → test name, or "not written: reason".
```

### 9. `.claude/agents/chief.md` Briefs (new paragraph after L51)

```diff
+For `tester`, point to the plan's Tests section by number, not to a list of cases. After any plan revision, re-brief the tester with the changed section before the next verifier loop. Check its coverage table: an unexplained "not written" row goes back to the tester, not on to the verifier.
```

**Expected effect.** Missing tests are caught by a table before the verifier runs, not by verifier loops.

---

## E. Worker-level or middleware changes need a browser check of each UI flow (once, but major)

**Problem.** In R3, a Worker-level 413 replaced the route's response. The fetcher could not parse it, and the root error screen replaced the item page. The tests checked status codes only. The first tests also used `/items/<id>`, while the UI posts to `/items/<id>.data`.

**Evidence.** R3 §5.1 (major, loop 1) and §5.2 (minor, loop 1); R3 candidate 2.

### 10. `.claude/agents/chief.md` Briefs (new paragraph after item 9's paragraph)

```diff
+If a change can answer before the router runs (`workers/app.ts`, middleware, or a status, redirect or header that replaces a route's response), list in the implementer and tester briefs each UI flow that sends requests there, with the URLs the browser really sends: React Router fetchers post to `/x.data` and `/_.data`, not `/x`. The tester covers those URLs. Before the verifier, the implementer opens each flow in a browser, triggers the new response, and reports what the page shows.
```

**Expected effect.** UI breakage from a Worker-level response is found by the implementer, not in a verifier loop. The `.data` URLs reach the tester through the brief, so `tester.md` needs no separate rule.

---

## F. "After deploy" checks have no home (once, risk is high)

**Problem.** The R3 auditor asked for an edge check: a bodiless POST `/logout` and DELETE `/mcp` over HTTP/2 and HTTP/3 must not get 411. Otherwise signed-in users can't log out, and MCP clients can't close sessions. Today this lives only in the retro and the auditor's report, and nothing passes it to `deployer`.

**Evidence.** R3 §1 (open item), §5.3b and candidate 3; retro memory watch list.

### 11. `.claude/agents/planner.md` L30

```diff
-5. **Acceptance criteria:** checkable statements the verifier will test against.
+5. **Acceptance criteria:** checkable statements the verifier will test against. Mark any that only production can show as `after deploy`.
```

### 12. `.claude/agents/chief.md` L37

```diff
-6. **Deploy** → `deployer` in phase `preflight` → you show the user its report and ask for a yes → `deployer` in phase `execute` with the user's exact words quoted → `retro`.
+6. **Deploy** → `deployer` in phase `preflight` → you show the user its report and ask for a yes → `deployer` in phase `execute` with the user's exact words quoted → `retro`. Both deployer briefs list every open after-deploy check from audits, `docs/plans/` and `docs/retro/` (search for "after deploy").
```

### 13. `.claude/agents/deployer.md` L32 (execute step 3)

```diff
 3. Smoke check: `https://inventory.cimelia.pl` returns 200; the login page renders; `/.well-known/oauth-authorization-server` is valid JSON; `/mcp` without a token returns 401 with a `WWW-Authenticate` header. Check Worker logs and errors for 2 minutes through the Cloudflare MCP.
+   Then run every after-deploy check the brief lists. After any deploy that changes `workers/app.ts` or `app/server/body-limit.ts`, also send a bodiless POST `/logout` and DELETE `/mcp` with `curl --http1.1`, `--http2` and `--http3`: neither may get 411. The macOS system curl has no HTTP/3; if it rejects `--http3`, report HTTP/3 as "not run". Report each check as pass, fail or not run.
```

These requests carry no session and no body, so they change no state. The confirmation step for the deploy itself is unchanged.

**Expected effect.** The 411 risk is checked on the first deploy after the body limit, and every later audit item reaches the deployer through the brief.

---

## G. Implementer adds unrequested changes (2 times, then fixed in R3)

**Decision: a light rewrite, no new rule.** R3 shows the implementer stayed in scope and kept a pinned 400. But the current line (L24) only names "the plan's scope". In R2 the work came from a proposal table, and the extras were user-visible (app name, page titles, package name). Rewording the existing line closes that gap without adding length.

**Evidence.** R1 §5.3; R2 §5.6 and candidate 4; R3 §4 (improved).

### 14. `.claude/agents/implementer.md` L24 and L31

```diff
-- Stay inside the plan's scope. If the plan is wrong or missing something, stop and report it rather than inventing scope.
+- Change only what the plan, brief or proposal table lists, user-visible names and titles included. Put anything else you would change under "Proposed, not done" in your return. If the plan is wrong or missing something, stop and report it.
```

```diff
-Changed files (one line on each), commands run and their results, deviations from the plan and why, and follow-ups for the tester, designer or content-i18n.
+Changed files (one line on each), commands run and their results, deviations from the plan and why, "Proposed, not done", and follow-ups for the tester, designer or content-i18n.
```

**Expected effect.** Ideas still reach the chief, but as proposals the user can see and approve.

---

## H. Lessons are not adopted until they recur (process)

**Problem.** R2 §7 and R3 §7 both found that the recurring problems were earlier candidates nobody adopted. The 5-retro trigger meant the user had to start this run by hand.

**Evidence.** R2 §7 (last paragraph); R3 §7 (last paragraph); retro memory "How to check quickly".

### 15. `.claude/agents/chief.md` L61

```diff
-- When `docs/retro/` has 5 or more files newer than the last entry in `docs/agents/lessons.md`, or the user asks, run `improver` in phase `propose`.
+- Run `improver` in phase `propose` when `docs/retro/` has 5 or more files newer than the last entry in `docs/agents/lessons.md`, when a retro's Recurring section names a problem from an earlier retro that is still not in `lessons.md`, or when the user asks.
```

**Expected effect.** A problem gets a proposal the second time it shows up, not the third. Proposals still need the user's yes before anything is applied.

---

## `lessons.md` rows to append on apply

Add only the rows whose items were approved.

| Date | Lesson | Lives in | Source |
|---|---|---|---|
| 2026-12-02 | Parallel steps start from one finished plan or spec. Tester and implementer share one test run: the implementer runs only targeted tests, and the chief runs the full suite as the sync point after both return. No failure is "flaky" | `chief.md`, `implementer.md` | R3 §5.4, R2 §5.1, R1 §5.2 |
| 2026-12-02 | A bug fix that touches more than one module or a security area gets a plan before code; pipelines live only in `chief.md` | `chief.md`, `docs/agents/README.md` | R2 §5.1, R3 §5.5 |
| 2026-12-02 | Runtime behaviour a spec, plan or test relies on is probed or marked `unverified`; JS-built Requests do not show network framing | `CLAUDE.md`, `planner.md`, `tester.md` | R2 §5.3, R3 §5.3, R1 §5.1 |
| 2026-12-02 | The tester maps the plan's Tests section to test names and is re-briefed after each plan revision | `tester.md`, `chief.md` | R2 §5.2, R1 §5.4 |
| 2026-12-02 | Changes that answer before the router get a browser check of each affected UI flow, using the real `.data` URLs | `chief.md` | R3 §5.1, §5.2 |
| 2026-12-02 | After-deploy checks are marked in plans, listed in deploy briefs and run by the deployer (bodiless POST `/logout`, DELETE `/mcp` never 411) | `planner.md`, `chief.md`, `deployer.md` | R3 §1, §5.3b |
| 2026-12-02 | The implementer changes only what is listed, user-visible text included, and proposes the rest | `implementer.md` | R1 §5.3, R2 §5.6 |
| 2026-12-02 | The improver runs as soon as a retro names a recurring problem that has not been adopted | `chief.md` | R2 §7, R3 §7 |

## Considered and not proposed

- **`verifier.md`: "when an error gets louder, check that the UI shows it"** (R3 candidate 5). Item 10 already catches this earlier. Seen once.
- **`planner.md`: "list the errors that already reach a `catch`"** (R2 §5.4). Seen once.
- **A hook for the sync point.** A hook cannot tell whether the tester is still editing. A brief plus the chief's own run is enough.
- **Secrets hook false positives** (R2 §5.7). Hooks are off-limits for the improver, the cost was small, and the workaround is already in the improver's memory. Not a reason to loosen the hook.
- **Commit per pipeline / the mixed `studio/` tree** (R2 candidate 5). Still true in R3, but it is a git decision for the user, not a recurring agent error. Worth raising with the user on its own.
- **R1's remaining candidates** (extreme inputs, dev-server ownership, scratch folders, 1280px scroll). They did not recur in R2 or R3. `tester.md` already has its own scratch folder.
- **Pruning `implementer.md` L20–22**, which repeat `CLAUDE.md` rules (userId, schema, locales). It is real duplication, but cheap, and no retro shows harm. Revisit in the next bloat pass.
- **Model or effort changes.** No retro points to a model or effort problem.
