# Proposal 2026-12-03: lessons from Phase 2a (bead designer core)

Status: **agent prompt items applied 2026-12-03.** The chief asked the user: "Should the `improver` apply all the agent-prompt items (1–3, 7–10, 13–19), or not now?" The user's reply, quoted by the chief: "Apply all". Every before-text matched. Six `lessons.md` rows were added (none for L2, which is all user-side).
- **Applied:** 1, 2, 3, 7, 8, 9, 10, 13, 14, 15, 16, 17, 18, 19.
- **Needs the user directly** (`CLAUDE.md`): 5, 6, 12. When one lands, the chief briefs me to add its `lessons.md` row or widen the existing one.
- **User applies** (hook and settings): 4, 11.

Source: `docs/retro/2026-12-03-phase-2a-designer.md` ("the retro" below), plus two items from the chief's brief: a false positive in the secrets hook, and session cookies printed into tool output.

Line numbers were checked against the files on 2026-12-03. Each item can be approved on its own. Where two items touch the same file, the item says how they combine.

Three kinds of item:
- **Agent prompt items** (`.claude/agents/*`): I can apply these on a quoted approval from the chief.
- **Needs the user directly** (`CLAUDE.md`): items 5, 6 and 12. A relayed yes does not cover `CLAUDE.md`. Paste the diff in yourself, or tell me in your own message.
- **For the user to apply** (hooks and settings): items 4 and 11. I never change `.claude/hooks/*` or `.claude/settings.json`.

## Summary

| # | Lesson | File | Change | Status |
|---|---|---|---|---|
| 1 | L1 run log | `tester.md` L28 | Smoke mode writes each row's result into the run log as it goes, and returns only when every row has one | applied (L28) |
| 2 | L1 run log | `chief.md` L44 | The chief reads the run log, not the tester's summary, before it briefs the verifier | applied (L44) |
| 3 | L1 run log | `planner.md` L33 | The smoke checklist is also the run log, with a numbers slot for each speed or size criterion | applied (L33) |
| 4 | L2 hook | `.claude/hooks/guard-secrets.py` L39–42 | **For the user.** Match copy commands only where a command starts, so prose in a heredoc passes | user applies |
| 5 | L2 hook | `CLAUDE.md` new bullet | **Needs the user directly.** Write files with Write and Edit, not Bash heredocs | needs the user directly |
| 6 | L3 own environment | `CLAUDE.md` new bullet | **Needs the user directly.** Each agent uses only its own port and browser context; :5173 is the user's; no copies of the app | needs the user directly |
| 7 | L3 own environment | `chief.md` L40 | Before parallel browser work, the brief gives each agent a port and a browser context | applied (L40) |
| 8 | L3 own environment | `tester.md` L23, L37 | Own server and context instead of :5173; delete the scratch-copy rule | applied (L23; old L37 deleted) |
| 9 | L3 own environment | `designer.md` L31 | Own server and context; ask the chief instead of copying the app | applied (L31) |
| 10 | L3 own environment | `verifier.md` L25 | Own server on the brief's port instead of :5173 | applied (now L26, after item 14) |
| 11 | L3 own environment | `.claude/settings.json` | **For the user, optional.** Allow `pnpm --dir studio dev --port …` without a prompt | user applies |
| 12 | L4 private data | `CLAUDE.md` L24 | **Needs the user directly.** Cookies, tokens, passwords and home-folder paths never appear in tool calls, output or the repo | needs the user directly |
| 13 | L4 private data | `tester.md` Rules | Scripts use a SET ME block and relative paths; login helpers keep the session inside the browser; evidence stays git-ignored | applied (L38, last Rules bullet) |
| 14 | L4 private data | `verifier.md` L17–24 | Add a repo hygiene check to the review list | applied (L25) |
| 15 | L5 touch targets | `tester.md` Rules | Measure where a finger lands, not the element's box | applied (L36) |
| 16 | L5 touch targets | `designer.md` L27 | A size fix goes in the shared `ui/` component and must beat its `data-[size=…]` variants | applied (L27) |
| 17 | L6 navigation near miss | `tester.md` L35 | For navigation effects, the near miss is a query-only change and Back/Forward | applied (L35) |
| 18 | L7 copy outside locales | `content-i18n.md` L21 | Also check `ui/` literals and page titles | applied (L21) |
| 19 | L7 copy outside locales | `implementer.md` L22 | A display fix lists every place that shows the value | applied (L22) |

Also below: the reminder for Phase 1 item 7, `lessons.md` rows, follow-ups for the chief, and what I did not propose.

---

## L1. The run log is the deliverable (repeat, 4th time the verifier saw a gap first)

**Problem.** The tester measured rows 24 and 25 in the first run, but wrote no numbers in the run log. So the verifier could not check A29 and A30, and loop 1 failed on missing records. Rows 14a, 21a and 29 still have no result (F6). `tester.md` and the brief said "run the smoke list", not "write each result down". The chief accepted the tester's summary instead of the log.

This is the 4th time the verifier was the first to find a gap (R1 §5.4, R3 §5.1, R4 §5.1, now §5.3). The Phase 1 rule moved the *running* of checks to the tester, and that held: the smoke runs caught 10 UI bugs. Now the *record* has to move too. A rule for the tester alone is not enough, because the chief also let the summary through. So the chief gets its own check (item 2).

**Evidence.** Retro §5.3, §7 (second bullet), candidates 2 and 7. Verifier loop 1 major finding. F6.

### 1. `.claude/agents/tester.md` L28

```diff
-- **Smoke:** run the plan's smoke checklist row by row (with no checklist, walk the key flows: sign in, list, add item, adjust stock, import from fixture URL, low stock) at 375px and 1280px. Return pass or fail for each row, with what the page showed, plus console errors and failed requests.
+- **Smoke:** run the plan's smoke checklist row by row at 375px and 1280px. The checklist file is also the **run log**, and the log is your deliverable. Write each row's result into it as soon as you have it: pass or fail, viewport, build (dev or preview), what the page showed or the numbers, and the evidence file. A row you did not run says "not run" and why. Return only when every row in the brief has an entry. Your return names the log section and lists failed rows, console errors and failed requests.
```

It also drops the fallback list of key flows. Item 3 and the Phase 1 rule mean every UI plan now has a checklist, so the fallback is never used.

**Expected effect.** Numbers go on record when they are measured. A gap shows up as an empty row in the log, which the chief can see.

### 2. `.claude/agents/chief.md` L44

```diff
-When the change touches UI, a green sync run is followed by a **smoke run**: brief `tester` in Smoke mode with the plan's smoke checklist. Send each failed row to its owner and repeat the smoke run. Only a passing smoke run goes on to the verifier.
+When the change touches UI, a green sync run is followed by a **smoke run**: brief `tester` in Smoke mode with the plan's smoke checklist. Then read the run log yourself, not the tester's summary. Every row in the brief needs a result (pass, fail, or "not run" with a reason), and every speed or size criterion needs its numbers. A row without one goes back to the tester. Send each failed row to its owner and repeat the smoke run. Only a passing smoke run with a complete log goes on to the verifier, and the verifier's brief names the log.
```

**Expected effect.** The chief, not the verifier, is the first to notice a missing result. This closes the gap that let the 4th "verifier first" happen.

### 3. `.claude/agents/planner.md` L33

```diff
-6. **Tests:** specific test cases (unit in workerd, D1 integration, e2e smoke), with the files they go in. With no e2e runner, the smoke list is a checklist the tester runs in a browser before the verifier. The verifier is never the first to run a check.
+6. **Tests:** specific test cases (unit in workerd, D1 integration, e2e smoke), with the files they go in. With no e2e runner, the smoke list is a checklist the tester runs in a browser before the verifier. The verifier is never the first to run a check. The checklist file is also the run log: each row has a result slot, and each speed or size criterion has a numbers slot (build, viewport, CPU slowdown, each value against its budget).
```

**Expected effect.** The empty slot tells the tester what to fill in. Retro candidate 7 asked for this.

---

## L2. The secrets hook blocks prose in heredocs (repeat, 2nd false positive)

**Problem.** The retro agent wrote its memory file with a Bash heredoc. The text mentioned an rsync incident. `guard-secrets.py` L41 matches `rsync` after *any* whitespace, so a word in a sentence counts as a copy command. The hook blocked it as "recursive copy or archive without excluding secrets". In R2 the same hook blocked the improver twice for the same reason (heredoc text). The R2 retro said: keep the hook strict, and change the habit (write files with the Write tool). That habit was never written down for everyone, so it recurred.

There is a second reason to write files with Write and Edit: `restrict-paths.sh` only checks those tools. A file written through a Bash heredoc skips an agent's write-path limit.

**Evidence.** Chief's brief (retro agent's memory edit blocked). R2 `docs/retro/2026-12-02-fix-import-url-guard.md` §5.7 and candidate 6. `.claude/settings.json` (the hook matches Bash only). Improver memory.

### 4. `.claude/hooks/guard-secrets.py` L39–42 (for the user to apply)

Today the copy pattern matches after any space. The fix matches only where a command starts: the start of a line, or after `;` `&` `|` `(` `` ` `` `$(` or `find -exec`. Wrappers such as `sudo`, `env`, `xargs`, `nohup`, `timeout`, `bash -c '…'` and `eval` are allowed in front. The rest of the hook stays as it is, including the SECRET check and the exclude check.

```diff
-# Recursive copy or archive without both excludes.
-COPY = re.compile(
-    r"""(?:^|[\s;&|(])(?:rsync\b|ditto\b|scp\s+(?:-\w*\s+)*-\w*r|cp\s+(?:-\w*\s+)*-\w*[rRa]|tar\s+(?:-?\w*c)|zip\s+(?:-\w*\s+)*-\w*r)"""
-)
+# Recursive copy or archive without both excludes. Match only where a command
+# starts (line start, ; & | ( ` $( or find -exec, then optional wrappers such
+# as sudo, env, xargs, timeout, bash -c), so the word "rsync" in prose inside a
+# heredoc is not a copy. A heredoc fed to a shell still starts its lines there.
+COPY = re.compile(
+    r"""(?:^|[;&|(`]|\$\(|\s-exec(?:dir)?\s)\s*['"]?"""
+    r"""(?:(?:sudo|env|xargs|nohup|time|nice|command|exec|eval|timeout|(?:ba|z)?sh)\b[^;&|\n]*?\s['"]?)*"""
+    r"""(?:rsync\b|ditto\b|scp\s+(?:-\w*\s+)*-\w*r|cp\s+(?:-\w*\s+)*-\w*[rRa]|tar\s+(?:-?\w*c)|zip\s+(?:-\w*\s+)*-\w*r)""",
+    re.M,
+)
```

Also update the docstring, L8:

```diff
-  2. Recursive copies or archives (rsync, cp -r/-R/-a, ditto, tar, zip -r,
-     scp -r) that do not exclude both .dev.vars* and .env*.
+  2. Recursive copies or archives (rsync, cp -r/-R/-a, ditto, tar, zip -r,
+     scp -r), where a command starts, that do not exclude both .dev.vars*
+     and .env*.
```

**Probe.** I ran the old and new patterns on 26 commands (a script in my scratchpad; the hook itself was not touched).
- **Still blocked (20 of 20):** plain `rsync`, `cp -r`, `cp -a`, `ditto`, `scp -r`, `tar -czf`, `zip -r`; after `&&` and `;`; `xargs … cp -r`; `find … -exec cp -r`; `sudo -u me rsync`; `env FOO=1 rsync`; `nohup`, `timeout 30`; `$(tar …)`; a line continued with `\`; `bash <<EOF` with `rsync` on its own line.
- **Newly blocked (the old hook let these through):** `bash -c 'rsync …'`, `sh -c "cp -R …"`, `python3 -c '…os.system("rsync …")'`.
- **Now allowed:** a heredoc into `MEMORY.md` that says "A tester rsync overwrote…"; `git commit -m '… rsync incident'`; `grep -rn rsync docs/`; `echo the time rsync took`.
- **Still blocked, known false positive:** prose where a copy command follows `;`, `|` or `(`, or a line that starts with `rsync`. Item 5 removes the habit that runs into this.

To check it after you apply it, pipe a command as JSON into the hook, for example: `echo '{"tool_input":{"command":"bash -c '"'"'rsync -a a b'"'"'"}}' | python3 -I .claude/hooks/guard-secrets.py; echo $?`. It should print the block message and `2`.

**Expected effect.** No more blocks on notes and docs that mention a copy tool. Real copies are blocked the same as today, plus three ways around the hook that it missed.

### 5. `CLAUDE.md`, new bullet after L24 (Needs the user directly)

```diff
 - Secrets (`.dev.vars`, `.env*`) are off limits: …
+- Create and change files with the Write and Edit tools, not with Bash (heredoc, `echo >`, `sed -i`). The write-path hook only sees those tools, and the secrets hook scans heredoc text. Commands that generate files (`db:generate`, `shadcn add`) are fine.
```

**Expected effect.** Retro and improver memory notes, and docs, go through the tool that the write-path hook checks. Both false positives so far came from heredocs.

---

## L3. Each agent owns its server, port and browser context (new, 5 incidents in one phase)

**Problem.** This was the first phase with parallel browser work, and there were no rules for it.
- The designer made a scratch copy of the app outside its paths, with the login check removed, linked to the real `node_modules`. The user's :5173 Vite cache broke and answered 500. Later it broke again and blocked a tester rerun.
- A tester rsync overwrote another agent's scratch copy. Runs in a scratch copy tried to reinstall packages.
- The implementer logged into the tester's Playwright browser. Cookies are shared across localhost ports, so the tester's session ended.

Today, `tester.md` L23, `designer.md` L31 and `verifier.md` L25 all point agents at :5173. `tester.md` L37 even tells the tester to make scratch copies.

**What already works (probed).** The Playwright MCP runs one browser for the whole session (`.mcp.json`: `--isolated`, one server). Inside it, `page.context().browser().newContext()` gives a separate cookie jar. The tester used this for rows 24 and 25 (`e2e/designer-probes/r25-sharp-hits.js` L28 and L140, `r25-r17-emulated.js` L9), and those rows passed. `react-router dev --help` lists `--port` and `--strictPort` (checked). `--strictPort` makes the server stop instead of quietly moving to the next port, which could be another agent's port.

**Evidence.** Retro §5.1 (incidents 1 to 5), candidate 1. Smoke log, "Dev server on :5173 … answers 500".

### 6. `CLAUDE.md`, new bullet after L24 (Needs the user directly)

```diff
 - Secrets (`.dev.vars`, `.env*`) are off limits: …
+- **One dev environment per agent.** The user's dev server on :5173 is theirs: never use, restart or write to it. Use only the server port and browser context your brief names, and stop your server before you return. Work in `studio/` itself: never copy the app elsewhere or link to its `node_modules`.
```

If items 5 and 6 are both approved, put item 5's bullet first, then item 6's.

**Expected effect.** One rule every agent reads, including the implementer, which has no browser rules of its own. Items 7–10 make the agent prompts match it, so they work even before this item lands.

### 7. `.claude/agents/chief.md` L40

```diff
-Run independent steps in parallel (for example `researcher` and `designer` collecting references, or `tester` writing tests from the plan while `implementer` codes). Parallel steps start from one finished plan or spec: never run `planner` alongside the code it specifies. Keep steps that touch the same files sequential.
+Run independent steps in parallel (for example `researcher` and `designer` collecting references, or `tester` writing tests from the plan while `implementer` codes). Parallel steps start from one finished plan or spec: never run `planner` alongside the code it specifies. Keep steps that touch the same files sequential. Every brief for browser work names the agent's own port (from 5180 up, never 5173; start with `pnpm --dir studio dev --port <port> --strictPort`) and tells it to open its own browser context with `page.context().browser().newContext()` in `browser_run_code_unsafe`, and to close the context and stop the server before it returns.
```

**Expected effect.** The "how" lives in one place, the chief, which writes it into each brief. Two agents never share a port or a login.

### 8. `.claude/agents/tester.md` L23 and L37

```diff
-- For e2e: the dev server is `pnpm --dir studio dev` on http://localhost:5173 (start it in the background if it is not running). Drive it with the Playwright MCP tools. Sign up a throwaway test user (e.g. `e2e+<timestamp>@example.test`) on localhost only.
+- For e2e: start your own dev server in the background on the port your brief names, and drive it with the Playwright MCP tools in the browser context your brief names. Never use the user's :5173. Sign up a throwaway test user (e.g. `e2e+<timestamp>@example.test`) on localhost only.
```

```diff
-- Scratch copies of the app (for mutation or probe tests) go in your own `<scratchpad>/tester/` folder, made with `rsync -a --exclude '.dev.vars*' --exclude '.env*' --exclude node_modules --exclude .git`. Delete them before you return.
```

L37 is deleted. If a check needs changed app code (a mutation test), describe it for the chief, as the tester already does for app fixes (L18).

**Expected effect.** No more tester copies that overwrite each other or reinstall packages. The tester's port and context come from the brief.

### 9. `.claude/agents/designer.md` L31

```diff
-Start the dev server (`pnpm --dir studio dev`, port 5173, in the background) or use the one already running. Take screenshots with the Playwright MCP (or the built-in browser) at 375px and 1280px, in light and dark mode, for every screen you changed. Run `pnpm --dir studio typecheck`.
+Start your own dev server in the background on the port your brief names, and use the browser context it names. Never use the user's :5173. Take screenshots with the Playwright MCP (or the built-in browser) at 375px and 1280px, in light and dark mode, for every screen you changed. Run `pnpm --dir studio typecheck`. If you need something your write paths do not allow, such as a prototype without the login check, ask the chief.
```

**Expected effect.** The designer's prototype (step 2a.0b) caused the first :5173 break. Next time it asks the chief, who can plan a dev-only route or mock data inside `studio/`.

### 10. `.claude/agents/verifier.md` L25

```diff
-6. If the UI changed: open it with the Playwright MCP at 375px and 1280px (dev server on :5173), and check console errors, focus and keyboard use. For public or marketing pages, run `/jury`. For performance concerns, use `web-perf`.
+6. If the UI changed: start your own dev server on the port your brief names (never the user's :5173), open it with the Playwright MCP at 375px and 1280px in the browser context your brief names, and check console errors, focus and keyboard use. For public or marketing pages, run `/jury`. For performance concerns, use `web-perf`.
```

### 11. `.claude/settings.json` `permissions.allow` (for the user to apply, optional)

```diff
     "Bash(pnpm --dir studio dev)",
+    "Bash(pnpm --dir studio dev --port *)",
```

Without it, each agent server start asks for permission when you are not in bypass mode. It allows only the local dev server. Skip it if you prefer the prompt.

---

## L4. Nothing private in tool output or the repo (new, 3 incidents)

**Problem.**
- The login helper put throwaway session cookies into tool output, more than once. The cause: `e2e/designer-2a-seed.mjs` L88–92 writes the cookies into `e2e/.tmp/<label>.login.js`, and the agent pastes that code into `browser_run_code_unsafe`. So the cookie values sit in the tool call.
- `e2e/.tmp/` (cookie jars) was not git-ignored until the verifier noticed.
- 9 committed probe files held absolute paths with the home folder, and 3.7 MB of screenshots was committed.

The secrets rule covers `.dev.vars` and `.env*` only. Nothing covered cookies, home-folder paths or evidence files.

**Already done (checked).** The commits were rewritten before any push: `d386da3` replaced `53d8501`. `git -C studio grep -l "/Users/" -- e2e` finds nothing. `e2e/evidence/` has 0 tracked files and is in `studio/.gitignore`, as is `e2e/.tmp/`.

**Evidence.** Retro §5.5, candidate 3. Verifier loop 1 minor (`e2e/.tmp/`). Smoke log L181: "The login helper echoes their session cookies into the tool output". Chief's brief.

### 12. `CLAUDE.md` L24 (Needs the user directly)

```diff
-- Secrets (`.dev.vars`, `.env*`) are off limits: never read, copy, list, test for or print them. To copy the app somewhere, use `rsync --exclude '.dev.vars*' --exclude '.env*'`. `.claude/hooks/guard-secrets.py` enforces this for every Bash command.
+- Secrets (`.dev.vars`, `.env*`) are off limits: never read, copy, list, test for or print them. Any recursive copy (rsync, `cp -r`, tar) excludes `.dev.vars*` and `.env*`; `.claude/hooks/guard-secrets.py` enforces this for every Bash command. Session cookies, tokens and passwords, even of throwaway local test users, never appear in a tool call, its output or the repo. Neither do absolute paths with your home folder.
```

"To copy the app somewhere" is dropped because item 6 bans app copies. The copy rule stays for any other copy, and the hook still enforces it.

### 13. `.claude/agents/tester.md` Rules (new bullet at the end, after L37 or, with item 8, after L36)

```diff
+- Probe and seed scripts take `BASE` and ids from one SET ME block at the top that throws when left unset, and use paths relative to the repo. Login helpers keep the session inside the browser: in `browser_run_code_unsafe`, sign up or sign in with your context's `request` (with a password made inside the function) and return only the user id. Cookies and passwords never go into a tool call or its output. Screenshots and other evidence go in `e2e/evidence/` (git-ignored); the run log names the files.
```

**`unverified`:** that a context's `request` keeps the session cookies for that context's pages, and that Better Auth accepts this sign-up on a port other than 5173 (the seed script sends `Origin: http://localhost:5173` because the app trusts only that origin, `e2e/designer-2a-seed.mjs` L17 and L99). Under the probe rule, the chief has the tester probe both before the next smoke run. If the probe fails, the fallback is the same rule with the seed script's Origin workaround.

**Expected effect.** The F5 fix (SET ME blocks) becomes the default for every new script. Cookies stop showing up in the transcript.

### 14. `.claude/agents/verifier.md` step 5 (new bullet after L24)

```diff
    - tests: does a test fail if the feature breaks?
+   - repo hygiene: `git -C studio grep -n '/Users/'` finds nothing new, no cookies or tokens in committed files, and no images or other binary files in the diff unless the plan asks for them;
```

**Expected effect.** A last check before a push. In Phase 2a this would have caught the 9 files and the 3.7 MB of screenshots in loop 1.

---

## L5. Touch targets: measure where a finger lands, and fix the shared component (new)

**Problem.** The first touch probe measured element boxes, not hit areas. It reported false failures and missed the real hit area (a card link hit 324×99, its box 273×19). The fix `pointer-coarse:h-11` lost to `data-[size=default]:h-8` in `ui/select.tsx`, because a class plus an attribute is more specific. It was fixed at the call site first, then once in `ui/select.tsx` with `min-h`. F2 (Palette button 34 px) is still open.

**Evidence.** Retro §5.2, candidate 4, smoke round 3, F2.

### 15. `.claude/agents/tester.md` Rules (new bullet after L35)

```diff
+- Touch targets: measure the hit area, not the element's box. Use `document.elementFromPoint` on a 2 px grid over the target, plus a real touch tap (CDP) near its far corner.
```

### 16. `.claude/agents/designer.md` L27

```diff
-- Accessibility: visible focus, contrast AA, labelled inputs, hit targets of at least 44px on touch.
+- Accessibility: visible focus, contrast AA, labelled inputs, hit targets of at least 44px on touch. Fix a size once, in the shared component in `app/components/ui/`, with `min-h`/`min-w`: a plain `h-11` loses to the component's own `data-[size=…]:h-8`. Check it on a coarse pointer.
```

**Expected effect.** F2 and the next size fix go into the shared component the first time, and the probe tests what "taps ≥ 44 px" really means.

---

## L6. Navigation effects get a query-only near miss (extends an adopted rule)

**Problem.** The mobile sidebar stayed open after a query-only change, because its effect was keyed on `pathname`. The tester's own near-miss row (29b, `?probe=a`) caught it before the verifier. The rule worked because the tester thought of it. Writing it down makes it repeat.

**Evidence.** Retro §5.4, candidate 5, row 29b.

### 17. `.claude/agents/tester.md` L35 (append one sentence)

```diff
-… For every UI fix, add a smoke row that remounts the component (switch view, or navigate away and back) and checks the fix still holds.
+… For every UI fix, add a smoke row that remounts the component (switch view, or navigate away and back) and checks the fix still holds. For an effect that runs on navigation, the near miss is a change to only the query string, and a Back/Forward move (an effect keyed on `pathname` misses both; `location.key` does not).
```

---

## L7. Copy outside the locale files (new)

**Problem.** shadcn components in `ui/` had English screen-reader strings that no locale key covered, and page titles were not translated. `locales.test.ts` only sees locale keys. Separately, a thousands-separator fix covered one place a count was shown, not the second.

**Evidence.** Retro §5.7, candidate 6, smoke rounds 1 and 2.

### 18. `.claude/agents/content-i18n.md` L21

```diff
-- Both locales change together: `studio/app/locales/en/*` and `studio/app/locales/pl/*` keep the same keys. `pnpm --dir studio exec vitest run test/locales.test.ts` must pass.
+- Both locales change together: `studio/app/locales/en/*` and `studio/app/locales/pl/*` keep the same keys. `pnpm --dir studio exec vitest run test/locales.test.ts` must pass. That test only sees locale keys, so also grep `app/components/ui/` for English text (screen-reader text, `aria-label`), and check that every route's page title comes from a locale key.
```

### 19. `.claude/agents/implementer.md` L22 (append one sentence)

```diff
-- Change only what the plan, brief or proposal table lists, user-visible names and titles included. Put anything else you would change under "Proposed, not done" in your return. If the plan is wrong or missing something, stop and report it.
+- Change only what the plan, brief or proposal table lists, user-visible names and titles included. Put anything else you would change under "Proposed, not done" in your return. If the plan is wrong or missing something, stop and report it. When you fix how a value is shown (a number format, a unit), grep for every place that shows it: fix the ones in scope and list the rest.
```

---

## Reminder: Phase 1 item 7 is still waiting (not a new item)

`docs/agents/proposals/2026-12-03-phase-1-lessons.md`, item 7, widens the `CLAUDE.md` probe rule (L22) to React and React Router lifecycle, tool output, real shop responses and fixes made in review loops. It is still on hold, because it needs your own yes. Phase 2a shows why it matters: the leftover slips were lifecycle and CSS details (StrictMode remount, the `pathname` key, Tailwind specificity), retro §7. To land it, paste its diff from that file into `CLAUDE.md` L22, or tell me directly. Item 16 covers the CSS case, so item 7 can stay as written.

If you land items 5, 6, 7 (Phase 1) and 12 together, they touch `CLAUDE.md` L22 and L24 and add two bullets after L24. None of them overlap.

---

## `lessons.md` rows to append on apply

Add only the rows whose items were approved. CLAUDE.md items get their row when they land.

| Date | Lesson | Lives in | Source |
|---|---|---|---|
| 2026-12-03 | The smoke checklist is the run log: the tester writes each row's result and numbers as it goes, and the chief reads the log, not the summary, before the verifier | `tester.md`, `chief.md`, `planner.md` | Phase 2a retro §5.3 (4th time the verifier saw a gap first) |
| 2026-12-03 | Files are written with Write and Edit, not Bash heredocs; the secrets hook matches copy commands only where a command starts | `CLAUDE.md`, `.claude/hooks/guard-secrets.py` | Phase 2a (chief's note); R2 §5.7 |
| 2026-12-03 | Each agent uses its own port and browser context from its brief; the user's :5173 is off limits; no copies of the app. This replaces the scratch-copy part of the 2026-12-02 secrets row, which no longer lives in `tester.md` | `CLAUDE.md`, `chief.md`, `tester.md`, `designer.md`, `verifier.md` | Phase 2a retro §5.1 |
| 2026-12-03 | No cookies, tokens, passwords or home-folder paths in tool calls, output or the repo; scripts use SET ME blocks; evidence stays git-ignored; the verifier checks repo hygiene | `CLAUDE.md`, `tester.md`, `verifier.md` | Phase 2a retro §5.5 |
| 2026-12-03 | Touch targets are measured at the hit area; size fixes go in the shared `ui/` component and beat its `data-[size]` variants | `tester.md`, `designer.md` | Phase 2a retro §5.2 |
| 2026-12-03 | Navigation effects get a query-only and a Back/Forward near miss | `tester.md` | Phase 2a retro §5.4 |
| 2026-12-03 | The copy pass covers `ui/` literals and page titles; a display fix lists every place the value is shown | `content-i18n.md`, `implementer.md` | Phase 2a retro §5.7 |

## Follow-ups for the chief (app work, not team changes)

- **Local auth on other ports.** The app trusts only `http://localhost:5173` as an origin in local dev (seed script L17 and L99). With item 6, agents run on other ports. A plan could make local dev trust any localhost port. That touches auth, so it needs `security-auditor`. I did not read the local config, since it lives in a secrets file.
- **Rework the seed script's sign-up** (item 13) after the tester's probe. Add it to the 2b list next to F5.

## Considered and not proposed

- **A hook that blocks cookies in tool calls** (for example, `addCookies(` in `browser_run_code_unsafe`). Item 13 removes the cause. Add a hook only if it happens again.
- **Narrowing the SECRET check in the hook.** A heredoc can feed a command, so naming `.dev.vars` in text stays blocked. Item 5 removes the habit that runs into it.
- **Test time cost of new UI libraries** (§5.6), **`probe.enable()` during render**, **unanswered user questions** carried over three steps. Each was seen once; the retro also holds them back.
- **An `implementer.md` browser rule.** Item 6 (`CLAUDE.md`) and the chief's brief (item 7) cover it. A third copy would be duplication.
- **Model or effort changes.** The tester (sonnet, medium) ran three smoke rounds and caught 10 UI bugs. Its gap was a missing rule, not judgement. This answers the question in my memory: the smoke run does catch UI bugs before the verifier.
