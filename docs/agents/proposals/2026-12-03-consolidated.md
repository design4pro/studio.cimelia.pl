# Proposal 2026-12-03: one list of every open team change

Status: **closed, superseded by `2026-12-04-consolidated.md`.** Items 1–12 were applied on 2026-12-04 as A9, A1, A10, A11, A3, A12, A13–A18 of that file (item 1 with the path `studio/e2e/<slug>.coverage.md`; items 2, 5 and 6 as rewritten there). Items 13–21 stay open as H1–H3 and C1–C6; their diffs below stay the source. Item 22 stays in `2026-12-03-auto-deploy-rules.md`.

Original status: proposed. This replaces the open items of seven earlier proposals (see "Superseded" at the end). Each item below was checked against the current files on 2026-12-03, and items that were already applied are left out.

Retros used: R1–R3 (2026-12-02), R4 `phase-1-catalog`, R5 `phase-2a-designer`, R6 `bead-designer-phase-2b`, R7 `release-1-deploy`, R8 `studio-deploy-a` (all in `docs/retro/`).

**Approve by number**, for example "apply 1–12 of 2026-12-03-consolidated". Who applies each item:
- **Items 1–12:** I apply these when the chief quotes your words.
- **Items 13–15 (settings and hooks):** you apply them. I never change `.claude/settings.json` or `.claude/hooks/*`.
- **Items 16–21 (`CLAUDE.md`):** you paste them in, or tell me in your own message. A yes passed on by the chief does not cover `CLAUDE.md`.
- **Item 22:** waits until the auto-deploy PR merges.

**One finding to read first:** `.claude/settings.json` has **no `ask` list at all**, and neither do your user settings. So today no production command (deploy, remote migration, secret, push, merge) shows a permission prompt. Only the `CLAUDE.md` rule protects them. `docs/agents/README.md` L22 says the `ask` rules exist, which is false. Item 13 fixes this.

## Summary

| # | Pri | Change | File(s) | Evidence | Applied by |
|---|---|---|---|---|---|
| 1 | high | Coverage gate before every verifier loop | `chief.md`, `tester.md`, `verifier.md`, `planner.md` | R1, R3–R8: 7 times | me |
| 2 | med | Briefs name only paths and tasks the agent may do | `chief.md` | R6, R8: 2 times | me |
| 3 | med | Implementer and designer report every departure from the plan | `implementer.md`, `designer.md`, `chief.md` | R6, R8: 2 times | me |
| 4 | med | Mutation checks: the implementer runs them, in `studio/` | `chief.md`, `implementer.md` | R8 §5.4b | me |
| 5 | med | After-deploy rows: owner, full record, production claims checked | `planner.md`, `deployer.md`, `chief.md` | R7, R8: 2 times | me |
| 6 | med | Repo name and current smoke URLs in the deployer | `deployer.md`, `lessons.md` | R7 §5.4, R8 §5.7 | me |
| 7 | med | Config that ships is tested from the real file | `planner.md` | R8 §5.2 (verifier FAIL) | me |
| 8 | med | Test passwords come from a helper | `tester.md` | R8 §5.6 | me |
| 9 | med | Label your browser context and close only it | `browser-checks.md`, `chief.md`, `tester.md` | R5, R6: 2 phases | me |
| 10 | low | Smoke rows measured before a code change run again | `chief.md`, `tester.md` | R6 §5.4 | me |
| 11 | low | Disabled controls say why on touch | `designer.md` | R6 §5.6 | me |
| 12 | low | Fix a stale "Lives in" cell | `lessons.md` | R6 sediment | me |
| 13 | high | Add the narrowed `ask` list | `.claude/settings.json` | R6 §5.9; your "Yes, narrow them" | **you** |
| 14 | high | Secrets hook: catch search terms, stop false alarms | `.claude/hooks/guard-secrets.py` | R1, R2, R5, R6, today: 5 times | **you** |
| 15 | low | Allow `dev --port` without a prompt | `.claude/settings.json` | R5 | **you** |
| 16 | high | Widen the probe rule, production claims included | `CLAUDE.md` L22 | R1–R4, R7: 5 times | **you directly** |
| 17 | high | Secrets as search terms; no cookies, passwords or home paths | `CLAUDE.md` L24 | R1, R5, R6, R8 | **you directly** |
| 18 | med | Repo name | `CLAUDE.md` L7 | R8 §5.7 | **you directly** |
| 19 | med | Write files with Write and Edit, not Bash | `CLAUDE.md` | R2, R5, today | **you directly** |
| 20 | med | One dev environment per agent | `CLAUDE.md` | R5 (5 incidents) | **you directly** |
| 21 | low | "Done" names who runs the full suite | `CLAUDE.md` L18 | token-usage item 10 | **you directly** |
| 22 | later | Auto-deploy bundle | several | `docs/deploy/auto-deploy.md` | after the auto-deploy PR merges |

---

## Items I apply after your approval

### 1. Coverage gate before every verifier loop (high)

**Evidence:** the verifier found a test gap first in R1, R3, R4, R5, R6, R7 (the preflight) and R8. The rule already exists (`tester.md` L41, `chief.md` L66), but in R8 it was skipped: no coverage file exists for the domain-switch plan, and loop 2 failed on missing T11–T13 cases (R8 §5.1). R6 §5.1 shows a second gap: a clause ("with or without Shift") that no step pressed. A rule that keeps being skipped needs a second gate, so the verifier now checks it too.

`chief.md` L66. The last sentence moves into Gates:
```diff
-For `tester`, point to the plan's Tests section by number, not to a list of cases. After any plan revision, re-brief the tester with the changed section before the next verifier loop. Check its coverage table: an unexplained "not written" row goes back to the tester, not on to the verifier.
+For `tester`, point to the plan's Tests section by number, not to a list of cases. After any plan revision, re-brief the tester with the changed section before the next verifier loop.
```
`chief.md` Gates, new bullet after L71:
```diff
+- **Coverage gate.** Before every verifier loop on planned work, open `studio/e2e/evidence/<slug>-coverage.md`. If it is missing, older than the plan's last revision, or has a "not written" row with no reason, re-brief `tester` first. Tests the implementer wrote must be mapped too. Name the table in the verifier's brief.
```
`tester.md` L41 (Return), the coverage sentence:
```diff
-When the brief names a plan, write the coverage table (each row of the plan's Tests section → test name, or "not written: reason") to `e2e/evidence/<slug>-coverage.md`, and return its path, the row counts and every "not written" row.
+When the brief names a plan, write the coverage table to `e2e/evidence/<slug>-coverage.md`. Map every case the plan's Tests section lists (each value in a list, not only each T-number) and each clause of each acceptance criterion (split at "with or without", "and", "including", "both") to a test name or smoke step, including tests someone else wrote. Anything without one is "not written: reason". Return its path, the row counts and every "not written" row.
```
`verifier.md` L13 (step 1), append:
```diff
+   When the brief names a plan, it also names the coverage table. Read it. A missing table, or a case the plan lists with no test, is a major finding.
```
`planner.md` L33 (Tests), after "...runs in a browser before the verifier.":
```diff
+Each smoke row names the criteria it checks and has a step for every clause of them ("with or without Shift" is two steps).
```
**Effect:** a missing case shows up as a "not written" row before the verifier runs, not as a FAIL. **Risk:** one more file read per loop for the chief and verifier.

### 2. Briefs name only paths and tasks the agent may do (medium)

**Evidence:** R8 §5.4: the tester was sent to a worktree its hook blocks. R8 §5.4b: a brief asked the tester to change app code. R6 §5.11: a path written from memory.

`chief.md` L51:
```diff
-- **Scope:** what to touch and what not to touch.
+- **Scope:** what to touch and what not to touch. Every path you name is inside the agent's write paths (the `restrict-paths.sh` line in its frontmatter), and every task fits its job. Work outside them goes to an agent whose paths cover it, or to the user.
```
**Effect:** no more blocked runs from a wrong path. **Risk:** none.

### 3. Report every departure from the plan (medium)

**Evidence:** R6 §5.1(b): the code left out Shift + arrow against plan text. R8 §5.3: the origin check ran in a different order than the plan said, and only the verifier noticed. The Return already asks for "deviations", but nothing makes the plan catch up.

`implementer.md` L22:
```diff
-If the plan is wrong or missing something, stop and report it.
+If the plan is wrong, is missing something, or asks for something you would leave out, stop and report it before you code.
```
`implementer.md` L30 (Return):
```diff
-... deviations from the plan and why, ...
+... every departure from the plan's design (order, methods, names), even one you think is better, and why, ...
```
`designer.md` Rules, new last bullet after L28:
```diff
+- If you would leave out or change something the plan asks for, report it to the chief before you build.
```
`chief.md` L42, append:
```diff
+If the implementer reports a departure from the plan, have `planner` update the plan before the verifier.
```
**Risk:** an extra planner step now and then.

### 4. Mutation checks: who and where (medium, needs your choice)

**Evidence:** R8 §5.4b. A mutation check means breaking app code on purpose to prove a test fails. The tester did one in a throwaway worktree, outside its "test files only" scope, because a brief asked for it. The hook could not see it (Bash, not Edit).

**Options:**
- **(A) Recommended: the implementer runs them, in `studio/` itself,** in a step where no other agent is running. It already may edit app code, so nobody's scope widens, and nothing is copied (which item 20 forbids).
- (B) The tester may run them in a throwaway worktree. This needs a `CLAUDE.md` exception to "no copies of the app" (lessons 2026-12-03), and a worktree has no `node_modules`.

Diffs for (A). `chief.md` Briefs, after L55:
```diff
+A mutation check (breaking app code on purpose to show a test fails) goes to `implementer`, in a step when no other agent is running. The tester never edits app code, even in a copy.
```
`implementer.md` Rules, new bullet after L23:
```diff
+- Mutation checks, when the brief asks for them: change the line, run the named tests and record that they fail, then restore the exact line with Edit. Show `git -C studio diff -- <file>` matching what it was before.
```
**Risk:** a restore that goes wrong would leave broken code. The diff check in the return catches it.

### 5. After-deploy rows: owner, full record, production claims (medium)

**Evidence:** R7 §5.6: two rows needed a signed-in user and nobody owned them, so they were never run. R8 §4.4: owners were given in practice and every row ran, but DA11's result reached the deploy record only through the retro (R8 §1). R7 §5.3–5.4: a plan claimed something was "already" live, and two smoke URLs were wrong. Only the preflight caught them.

`planner.md` L32:
```diff
-... Mark any that only production can show as `after deploy`.
+... Mark any that only production can show as `after deploy`. If one needs a signed-in user, name its owner: the user, or the chief with the user. The deployer cannot sign in.
```
`deployer.md` preflight, new step after L25:
```diff
+6. Production claims: for each statement in the plan about what is live (a check that "already passes", an expected URL or status), check it with a read-only request and report any that are wrong.
```
`deployer.md` L33, after "Report each check as pass, fail or not run.":
```diff
+The deploy record lists every after-deploy row with its owner. When the chief sends you a result from the user or the chief, add it to the record with the time and who ran it. The record ends with no row left without a result.
```
`chief.md` L37 (pipeline 6):
```diff
-... `deployer` in phase `execute` with the user's exact words quoted → `retro`.
+... `deployer` in phase `execute` with the user's exact words quoted → once the rows owned by the user or you have results, resume `deployer` to add them to the deploy record → `retro`.
```
**Risk:** one short extra deployer turn per deploy.

### 6. Repo name and current smoke URLs in the deployer (medium)

**Evidence:** R8 §5.7: the repo is now `design4pro/studio.cimelia.pl` (`git -C studio remote -v`). GitHub redirects the old name, so nothing broke yet. R7 §5.4 and the "Production endpoints today" table in `docs/deploy/auto-deploy.md`: `/` returns 302, and `/.well-known/oauth-authorization-server` returns 404. The live path ends in `/api/auth`.

`deployer.md` L21:
```diff
-... (`gh run list -R design4pro/inventory.cimelia.pl`).
+... (`gh run list -R design4pro/studio.cimelia.pl`).
```
`deployer.md` L32:
```diff
-3. Smoke check: `https://inventory.cimelia.pl` returns 200; the login page renders; `/.well-known/oauth-authorization-server` is valid JSON; `/mcp` without a token ...
+3. Smoke check: `https://inventory.cimelia.pl/` returns 200 or 302 and the login page renders; `/.well-known/oauth-authorization-server/api/auth` is JSON with `issuer` = `https://inventory.cimelia.pl/api/auth`; `/mcp` without a token ...
```
`lessons.md`: a new row corrects the 2026-12-02 rename row instead of editing it (see "lessons.md rows" below). **Risk:** none.

### 7. Config that ships is tested from the real file (medium)

**Evidence:** R8 §5.2, verifier loop 1 FAIL. Every test ran with `vitest.config.ts` overrides, so the `wrangler.jsonc` values going to production were never tested. Fixed by `test/wrangler-config.test.ts`.

`planner.md` L33 (Tests), append (it combines with item 1's sentence):
```diff
+When the plan changes `wrangler.jsonc` or other config that ships, Tests lists a test that parses the committed file and checks the production values. Tests that run on `vitest.config.ts` overrides do not count.
```

### 8. Test passwords come from a helper (medium)

**Evidence:** R8 §5.6: GitGuardian flags `"not-a-real-password"` and `` `pw-${crypto.randomUUID()}` `` on every PR that touches those files. Today these sit in `test/body-limit.test.ts`, `test/domain-switch.test.ts`, `test/probes-domain-switch.test.ts` and `test/oauth-fixtures.ts`.

`tester.md` L38, after "Cookies and passwords never go into a tool call or its output.":
```diff
+In test code, passwords come from one helper (`testPassword()` in `test/`), never from a string literal.
```
**Follow-up for the chief (app work, not a team change):** have the tester add `testPassword()` and replace those literals. `unverified`: that GitGuardian does not flag `password: testPassword()`. Check it on the next PR.

### 9. Label your browser context and close only it (medium)

**Evidence:** R6 §5.3: parallel agents closed each other's Playwright contexts, because all agents share one MCP browser. R6 §5.5: two new probes skipped the LOCAL check and failed the guard test at the sync run. Earlier: R5 §5.1, §5.5. `studio/e2e/designer-login.js` already has the label pattern (L5–L7, L23).

`docs/agents/browser-checks.md` L7:
```diff
-- Open the browser context your brief names (`page.context().browser().newContext()` in `browser_run_code_unsafe`). Close it and stop the server before you return.
+- Open the browser context your brief names (`page.context().browser().newContext()` in `browser_run_code_unsafe`) and tag it with your label (`ctx.__e2eLabel = LABEL`, as `studio/e2e/designer-login.js` does). All agents share one MCP browser: work only in your context and close only it. Stop your server before you return.
```
`chief.md` L40, the end:
```diff
-... and tells it to open its own browser context with `page.context().browser().newContext()` in `browser_run_code_unsafe`, and to close the context and stop the server before it returns.
+... and tells it to open its own browser context with `page.context().browser().newContext()` in `browser_run_code_unsafe`, tagged with a label the brief names, and to close only that context and stop the server before it returns.
```
`tester.md` L38, at the start:
```diff
-- Probe and seed scripts take `BASE` ...
+- Start every new probe from `e2e/designer-login.js`, not from an older probe, and run `pnpm --dir studio exec vitest run test/e2e-probe-guards.test.ts` before its first use. Probe and seed scripts take `BASE` ...
```

### 10. Smoke rows measured before a code change run again (low)

**Evidence:** R6 §5.4: rows 20 and 21 were copied into a later log after the code they cover changed.

`chief.md` L44, after "...with the plan's smoke checklist.":
```diff
+Mark a row "kept" only when no code it covers changed since it was measured. Every other row runs again.
```
`tester.md` L28, after "A row you did not run says "not run" and why.":
```diff
+A row the brief marks "kept" keeps its earlier result, written as "kept from <step>". Run every other row again.
```

### 11. Disabled controls say why on touch (low)

**Evidence:** R6 §5.6 (found in smoke step 2b.11).

`designer.md` L27, the end:
```diff
-... Check it on a coarse pointer.
+... Check it on a coarse pointer. A disabled control says why on touch too (visible text, not only a tooltip), and a disabled menu trigger dims like a disabled item.
```

### 12. Fix a stale "Lives in" cell (low)

`lessons.md` L8 (2026-12-02 secrets row): "Lives in" becomes `.claude/hooks/guard-secrets.py`, `CLAUDE.md`. `tester.md` lost that rule in Phase 2a (lessons L28 says so).

---

## Items you apply (settings and hooks)

### 13. Add the narrowed `ask` list (high)

You said "Yes, narrow them". Since no `ask` list exists today, this **adds** the whole list, with the two broad patterns already narrowed. The old `Bash(*deploy*)` prompted on every `cat` of `docs/deploy/*`. The old `Bash(*wrangler*--remote*)` prompted on the read-only `migrations list --remote` (R6 §5.9). `ask` rules prompt even in bypass mode.

In `.claude/settings.json`, add `"ask"` inside `"permissions"`, between `"allow"` and `"deny"`:
```json
    "ask": [
      "Bash(*pnpm* deploy)",
      "Bash(*pnpm* deploy *)",
      "Bash(*wrangler deploy*)",
      "Bash(*wrangler versions deploy*)",
      "Bash(*db:migrate:remote*)",
      "Bash(*wrangler d1 migrations apply*--remote*)",
      "Bash(*wrangler d1 execute*--remote*)",
      "Bash(*wrangler d1 time-travel restore*)",
      "Bash(*wrangler r2 object put*)",
      "Bash(*wrangler secret*)",
      "Bash(*wrangler*delete*)",
      "Bash(*wrangler rollback*)",
      "Bash(git push*)",
      "Bash(git -C * push*)",
      "Bash(gh pr merge*)",
      "mcp__cloudflare"
    ],
```
What each pattern catches, and what it lets through, is in the table in `2026-12-03-auto-deploy-rules.md` item 9. `unverified`: that Claude Code's `*` matches like Python `fnmatch`, which that table used.

**Check:** in a new session, open `/permissions` and confirm the list. `cat docs/deploy/auto-deploy.md` should not prompt. Do not test with a real deploy.
**Risk:** an extra prompt on read-only `wrangler d1 execute --remote --command "SELECT ..."`. That is on purpose.

### 14. Secrets hook: catch search terms, stop false alarms (high)

**Evidence:** false alarms in R2 §5.7, R5 (L2), R6 §5.10 and today; a rule break in R6 §5.8 (`grep dev.vars` on build output, which the hook let through). **Today:** while writing this proposal, the hook blocked my command because test strings in it contained the word "rsync". I stopped there, as the denial rule asks.

The merged file is `docs/agents/proposals/2026-12-03-consolidated/guard-secrets.candidate.py`:
- Lines 1–104 are the Phase 2b candidate (search terms blocked, literal commit messages allowed, fails closed).
- The copy block is Phase 2a item 4: it matches copy commands only where a command starts, so the word "rsync" in prose passes, and `bash -c 'rsync …'` is now caught.

Apply: copy the file over `.claude/hooks/guard-secrets.py`. **Check:**
`python3 -I docs/agents/proposals/2026-12-03-phase-2b-retro/test_guard_secrets.py .claude/hooks/guard-secrets.py`
It should print `41/41 as expected`. I ran it on the merged file: 41/41. The 26 copy-command cases from Phase 2a were run on that copy block alone, not on the merged file. I could not add them to the test file, because the hook blocked that command (see above).
**Risk:** known gaps (a bare `grep env`, a script file) are listed in the 2b proposal, item 7. The `CLAUDE.md` rule stays the main protection.

### 15. Allow `dev --port` without a prompt (low, optional)

Add to `permissions.allow`, after `"Bash(pnpm --dir studio dev)"`:
```json
      "Bash(pnpm --dir studio dev --port *)",
```
Each agent starts its own server on its own port (R5). Without this rule, each start prompts when you are not in bypass mode.

---

## Items that need you directly (`CLAUDE.md`)

Each diff is against today's `CLAUDE.md`. Items 17, 19 and 20 touch the area around L24. If you take more than one, the order is: 17, then 19, then 20.

### 16. Widen the probe rule, production claims included (high)

**Evidence:** runtime or production behaviour assumed in R1, R2, R3, R4 and R7. On hold since Phase 1 (item 7). R7 adds claims about what is live. R8 shows the rule working when it is followed: probe U18 found a production bug before Deploy B.
```diff
-- **Probe runtime behaviour before you rely on it.** A spec, plan, brief or test that depends on how workerd, the URL parser or a library behaves (URL normalisation, request framing such as Content-Length, header handling, error types) cites a probe: a test run in workerd, or the docs, quoted. Until then, mark the claim `unverified`. The chief gets each `unverified` claim probed (usually by `tester`) before code that depends on it is written.
+- **Probe runtime behaviour before you rely on it.** A spec, plan, brief, test or fix that depends on how something outside our code behaves cites a probe: a test run in workerd, the docs quoted, or a saved real response. That covers workerd and the URL parser (URL normalisation, request framing such as Content-Length, headers), libraries and their error types, React and React Router lifecycle (what a fetcher holds after unmount, what a remount runs again), tool output (the SQL `db:generate` writes), the shops we parse, and production (what is live, an expected URL or status: cite the deployed version or a read-only check). Until then, mark the claim `unverified`. The chief gets each `unverified` claim probed (usually by `tester`) before code that depends on it is written. A fix in a review loop follows this rule too.
```

### 17. Secrets as search terms; no cookies, passwords or home paths (high)

Merges Phase 2a item 12 and Phase 2b item 8. **Evidence:** R1 §5.9, R6 §5.8 (searching build output for the file), R5 §5.5 (cookies in tool output, home paths committed), R8 §5.6 (password literals).
```diff
-- Secrets (`.dev.vars`, `.env*`) are off limits: never read, copy, list, test for or print them. To copy the app somewhere, use `rsync --exclude '.dev.vars*' --exclude '.env*'`. `.claude/hooks/guard-secrets.py` enforces this for every Bash command.
+- Secrets (`.dev.vars`, `.env*`) are off limits: never read, copy, list, search for, test for or print them, also inside build output. If you need to know whether one is somewhere, ask the chief. Any recursive copy (rsync, `cp -r`, tar) excludes `.dev.vars*` and `.env*`. `.claude/hooks/guard-secrets.py` enforces this for every Bash command.
+- Session cookies, tokens and passwords, even of throwaway local test users, never appear in a tool call, its output or the repo. Neither do absolute paths with your home folder.
```

### 18. Repo name (medium)

True today, so it can go in on its own.
```diff
-... (own git repo: github.com/design4pro/inventory.cimelia.pl) ...
+... (own git repo: github.com/design4pro/studio.cimelia.pl) ...
```

### 19. Write files with Write and Edit, not Bash (medium)

**Evidence:** heredoc text set off the secrets hook in R2 and R5, and in this session. The write-path hook only checks Write and Edit, so a Bash-written file skips it. New bullet after the secrets bullet:
```diff
+- Create and change files with the Write and Edit tools, not with Bash (heredoc, `echo >`, `sed -i`). The write-path hook only sees those tools, and the secrets hook scans heredoc text. Commands that generate files (`db:generate`, `shadcn add`) are fine.
```

### 20. One dev environment per agent (medium)

**Evidence:** R5 (5 incidents: a broken :5173, overwritten copies, a shared login). The agent prompts already have this. `CLAUDE.md` also reaches the implementer, which has no browser rules of its own.
```diff
+- **One dev environment per agent.** The user's dev server on :5173 is theirs: never use, restart or write to it. Use only the server port and browser context your brief names, and stop your server before you return. Work in `studio/` itself: never copy the app elsewhere or link to its `node_modules`.
```

### 21. "Done" names who runs the full suite (low)

```diff
-- Done = `pnpm --dir studio typecheck` and `pnpm --dir studio test` both pass.
+- Done = `pnpm --dir studio typecheck` and the full `pnpm --dir studio test` both pass on the final tree. The implementer runs typecheck and the tests for its change; the full suite runs in the chief's sync run and in the verifier.
```

---

## 22. Later: the auto-deploy bundle

These stay in `2026-12-03-auto-deploy-rules.md`. They are not copied here, because they describe a workflow that does not exist yet: `studio/.github/workflows/` has only `ci.yml`, and `auto-deploy.md` says "draft, not active".
- **Still open there:** item 1 (the production-actions and CI parts; the repo name moved to item 18), items 3, 4, 5, 6 (the `guard-github.py` hook), 7 and 10. Item 2 is decided: "B: no yes needed" for bot pushes to feature branches.
- **When:** in the same sitting as the auto-deploy PR merge. Items 6 and 7 go in once the bot account exists.
- **Before applying:** item 4's before-text will no longer match once item 6 of this proposal is in. Ask me for a fresh propose round on it then. Item 6's regexes are `unverified` and should be probed by `tester` first.

---

## `lessons.md` rows to add on apply

| Item | Lesson | Lives in |
|---|---|---|
| 1 | No verifier loop without a current coverage table that maps every listed case and every criterion clause, tests by others included; the verifier checks it too | `chief.md`, `tester.md`, `verifier.md`, `planner.md` |
| 2 | Briefs name only paths inside the agent's write paths, and tasks inside its job | `chief.md` |
| 3 | Every departure from the plan, including a left-out part, is reported, and the plan is updated before the verifier | `implementer.md`, `designer.md`, `chief.md` |
| 4 | Mutation checks are the implementer's, in `studio/`, with the restore shown | `chief.md`, `implementer.md` |
| 5 | Signed-in after-deploy rows have an owner; the deploy record holds every row's result; the preflight checks production claims | `planner.md`, `deployer.md`, `chief.md` |
| 6 | Correction to the 2026-12-02 rename row: the GitHub repo is now `design4pro/studio.cimelia.pl`; the domain and Cloudflare names are unchanged | `deployer.md` (+ `CLAUDE.md` with item 18) |
| 7 | Config that ships gets a test that reads the committed file | `planner.md` |
| 8 | Test passwords come from `testPassword()` | `tester.md` |
| 9 | In the shared MCP browser, label your context and close only it; new probes start from `designer-login.js` | `browser-checks.md`, `chief.md`, `tester.md` |
| 10 | Smoke rows rerun after code changes unless marked "kept" | `chief.md`, `tester.md` |
| 11 | Disabled controls explain themselves on touch | `designer.md` |

Items 13–21 get a row (or widen an existing one) when you tell me they are in.

## Considered and not proposed

- **R7: check the PR state before a push.** It did not happen again in R8. Watch for it after auto-deploy, when the implementer pushes.
- **R8: rows checking that `/.env` and `/.git/HEAD` return 404 on a new hostname.** The secrets hook blocks any command that names `/.env`, today and after item 14. Only you could run it. Seen once.
- **R7, seen once:** polling for a merge, probe URLs built from an array, stale agents from finished phases.
- **R8 §5.5, the 708-line plan.** The split rule exists, and the retro cannot show it was broken.
- **Removing rules (bloat check).** I found no rule that no retro has needed. Item 1 moves a `chief.md` sentence instead of adding one, and item 17 rewrites the secrets bullet instead of adding a second rule. If you decline item 13, I will propose fixing `docs/agents/README.md` L22, which claims the `ask` rules exist.

## Superseded

| Old proposal | Status |
|---|---|
| `2026-12-02-recurring-retro-lessons.md` | Fully applied. Closed |
| `2026-12-02-studio-rename.md` | Applied. Its "the GitHub repo keeps its name" is now wrong: items 6 and 18 correct it |
| `2026-12-03-phase-1-lessons.md` | Only item 7 was open → item 16 |
| `2026-12-03-phase-2a-lessons.md` | Open items: 4 → 14, 5 → 19, 6 → 20, 11 → 15, 12 → 17 |
| `2026-12-03-phase-2b-retro.md` (+ folder) | Every item: 1, 2 → 1; 3 → 3; 4, 5 → 9; 6 → 10; 7 → 14; 8 → 17; 9 → 13; 10 → 11; 11 → 12. Its test file is still used by item 14 |
| `2026-12-03-token-usage.md` | Item 1 was done by the planner (`docs/plans/archive/`). Item 10 → 21. Closed |
| `2026-12-03-auto-deploy-rules.md` | **Partly.** Item 9 → 13. The repo-name part of item 1 → 18. Item 4's repo and smoke-URL fixes → 6. The rest stays open as item 22 |
