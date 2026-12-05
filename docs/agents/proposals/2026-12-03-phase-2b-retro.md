# Proposal: lessons from the Phase 2b retro

Date: 2026-12-03. Phase: propose. Nothing here is applied yet.
Source: `docs/retro/2026-12-03-bead-designer-phase-2b.md` (R6), §6 candidates 1–6. Candidates 1, 3 and 5 repeat problems from earlier retros (R6 §7).

Approve items by number, for example "apply items 1–4 and 7 of 2026-12-03-phase-2b-retro". Items marked **you apply** or **needs you directly** are not something the improver may change.

## Summary

| # | Candidate | File | Change | Who applies |
|---|---|---|---|---|
| 1 | C1 clauses (recurring) | `tester.md` L41 | The coverage table also maps each clause of each criterion to a test or smoke step | improver |
| 2 | C1 clauses (recurring) | `planner.md` L33 | Each smoke row names its criteria and has a step for every clause | improver |
| 3 | C2 silent omission | `implementer.md` L22, `designer.md` Rules | Leaving out something the plan asks for is reported first, never done quietly | improver |
| 4 | C3 shared browser (recurring) | `docs/agents/browser-checks.md` L7, `chief.md` L40 | Tag your context with a label; close only that one | improver |
| 5 | C3 probes (recurring) | `tester.md` L38 | New probes copy `designer-login.js`'s pattern and pass the guard test before first use | improver |
| 6 | C4 rerun list | `chief.md` L44, `tester.md` L28 | Rows measured before a code change are run again; only rows the brief marks "kept" are copied | improver |
| 7 | C5 secrets hook (recurring) | `.claude/hooks/guard-secrets.py` | Block secrets names used as search terms; stop blocking literal commit messages | **you apply** |
| 8 | C5 secrets rule (recurring) | `CLAUDE.md` L22 | Add "search for" and "even in build output; ask the chief" | **needs you directly** |
| 9 | C5 `ask` patterns | `.claude/settings.json` | No new diff: apply item 9 of `2026-12-03-auto-deploy-rules.md` | **you apply** (already proposed) |
| 10 | C6 disabled states | `designer.md` L27 | A disabled control says why on touch, and disabled menu triggers dim | improver |
| 11 | Sediment | `docs/agents/lessons.md` 2026-12-02 secrets row | The row says the rule lives in `tester.md`; it no longer does | improver |

---

## C1. Every clause of a criterion gets a step (recurring: 5th time the verifier saw a gap first)

**Evidence.** R6 §5.1: B13 says "with or without Shift"; smoke row 11 never pressed Shift; verifier loop 1 FAIL. Earlier: R1 §5.4, R3 §5.1, R4 §5.1, R5 §5.3. The adopted rules (smoke run by the tester, run log as the deliverable) held this time. The gap moved inside a row: a clause no step pressed.

**Why here.** The tester already writes a coverage table and the chief already sends back every unexplained "not written" row (`chief.md` L66). Adding clauses to that table reuses the existing gate, with no new chief rule.

### Item 1. `tester.md` L41 (Return)

```diff
-... When the brief names a plan, write the coverage table (each row of the plan's Tests section → test name, or "not written: reason") to `e2e/evidence/<slug>-coverage.md`, and return its path, the row counts and every "not written" row.
+... When the brief names a plan, write the coverage table to `e2e/evidence/<slug>-coverage.md`: each row of the plan's Tests section → test name, and each clause of each acceptance criterion (split at "with or without", "and", "including", "both") → the test or smoke step that checks it. Anything without one is "not written: reason". Return its path, the row counts and every "not written" row.
```

### Item 2. `planner.md` L33 (Tests)

```diff
-... With no e2e runner, the smoke list is a checklist the tester runs in a browser before the verifier. ...
+... With no e2e runner, the smoke list is a checklist the tester runs in a browser before the verifier. Each row names the criteria it checks and has a step for every clause of them ("with or without Shift" is two steps). ...
```

**Expected effect.** The Shift gap shows up as a "not written" row before the smoke run, not as a verifier FAIL.

---

## C2. Leaving out plan text is reported first (new)

**Evidence.** R6 §5.1 (b): the code skipped Shift + arrow "on purpose" against explicit plan text. The adopted rule "change only what is listed" (`lessons.md` 2026-12-02) covers additions, not omissions.

### Item 3. `implementer.md` L22 and `designer.md` Rules

Change the existing sentence in `implementer.md` L22:

```diff
-If the plan is wrong or missing something, stop and report it.
+If the plan is wrong, is missing something, or asks for something you would leave out, stop and report it before you code.
```

Add to the end of `designer.md` Rules (after L29):

```diff
+- If you would leave out or change something the plan asks for, report it to the chief before you build.
```

**Expected effect.** A choice like the Shift skip reaches the chief as a question, one step before the verifier would find it.

---

## C3. The shared Playwright browser (recurring, 2nd phase)

**Evidence.** R6 §5.3: parallel agents closed each other's Playwright contexts. All agents run in one MCP browser process. R6 §5.5: two new probes skipped the LOCAL check and failed `test/e2e-probe-guards.test.ts` at the sync run; the tester copied an older probe. Earlier: R5 §5.1 (ports, contexts) and §5.5 (default-page cookies). The adopted 2026-12-03 row covers opening your own context, not closing it.

### Item 4. `docs/agents/browser-checks.md` L7, plus `chief.md` L40

`browser-checks.md` is read by the designer, tester and verifier, so one change covers all three.

```diff
-- Open the browser context your brief names (`page.context().browser().newContext()` in `browser_run_code_unsafe`). Close it and stop the server before you return.
+- Open the browser context your brief names (`page.context().browser().newContext()` in `browser_run_code_unsafe`) and tag it with your label (`ctx.__e2eLabel = LABEL`, as `studio/e2e/designer-login.js` does). All agents share one MCP browser: find your context by its label, work only in it, and close only it. The MCP's default page and every other context belong to someone else.
+- Stop your server before you return.
```

`chief.md` L40, end of the paragraph:

```diff
-... and tells it to open its own browser context with `page.context().browser().newContext()` in `browser_run_code_unsafe`, and to close the context and stop the server before it returns.
+... and tells it to open its own browser context with `page.context().browser().newContext()` in `browser_run_code_unsafe`, tagged with a label the brief names, and to close only that context and stop the server before it returns.
```

### Item 5. `tester.md` L38 (start of the probe rule)

```diff
-- Probe and seed scripts take `BASE` and ids from one SET ME block ...
+- Start every new probe from `e2e/designer-login.js` (its LOCAL check and its LABEL context), not from an older probe, and run `pnpm --dir studio exec vitest run test/e2e-probe-guards.test.ts` before its first use. Probe and seed scripts take `BASE` and ids from one SET ME block ...
```

**Expected effect.** No agent closes another agent's context. A new probe that skips the guards fails within minutes, not at the sync run.

**Follow-ups for the chief (app work, not team changes):**
- Migrate the 12 older probes off the default page (the auditor's open item). Until then, copying one spreads the pattern.
- Ask the tester to add a guard-test case: a probe never calls `.close()` on `browser.contexts()` or on `page.context()`. That turns item 4 into a check that cannot be skipped, as the guard test did for cookies.

---

## C4. A rerun list after code changes (new)

**Evidence.** R6 §5.4: smoke rows 20 and 21 were copied from step 2b.7 into the 2b.11 log after the redraw fix changed the code. The chief's log read caught it, at the cost of a separate step.

### Item 6. `chief.md` L44 and `tester.md` L28

`chief.md` L44:

```diff
-When the change touches UI, a green sync run is followed by a **smoke run**: brief `tester` in Smoke mode with the plan's smoke checklist. ...
+When the change touches UI, a green sync run is followed by a **smoke run**: brief `tester` in Smoke mode with the plan's smoke checklist. Mark a row "kept" only when no code it covers changed since it was measured; every other row runs again. ...
```

`tester.md` L28, after "A row you did not run says "not run" and why.":

```diff
+A row the brief marks "kept" keeps its earlier result, written as "kept from <step>"; run every other row again.
```

**Expected effect.** Stale failures (or stale passes) never reach the log as current results.

---

## C5. Secrets as search terms, and hook false positives (recurring)

**Evidence.**
- Rule break, 2nd time: R6 §5.8 (a listing of `build/server` filtered for `.dev.vars`); R1 §5.9 (rsync and `test -e`).
- False positives, now confirmed: R6 §5.10 (3 hook stops), the user's bypass-mode correction (R6 §5.9), R2 §5.7 (2 stops), R5 / Phase 2a proposal L2. Today a `git commit -m` whose message named the local secrets file was blocked, which held up a legitimate commit of the `vite.config.ts` entry that denies that file.

### Item 7. `.claude/hooks/guard-secrets.py` (you apply)

The improver may not change hooks. The full candidate file and its tests are in `docs/agents/proposals/2026-12-03-phase-2b-retro/`:
- `guard-secrets.candidate.py`: the hook with this change. Its copy check is today's, unchanged.
- `test_guard_secrets.py`: 41 cases, run on command strings piped in as JSON. Nothing runs and no file is read.

**What changes.**
1. **Search terms are blocked.** Today the name must start with a dot after a space, `/`, quote, `=`, `(` or `:`. So `grep dev.vars`, `grep 'dev\.vars'`, `'[.]env'`, `'\.env'`, `find -name '*.dev.vars*'` and `rg -g '*.env*'` all pass. The new check also matches `\.`, `[.]`, a leading `*`, `^`, `{`, `,` or `|`, and any `dev.vars` / `dev\.vars` / `dev[.]vars` even with no leading dot. It ignores case, because macOS paths do. `process.env`, `process\.env` and `import.meta.env` still pass, because a letter comes before the dot.
2. **Literal commit messages are not scanned.** The command is split the way the shell splits it (`shlex`). For `git [-C dir] commit`, the text after `-m`, `-am` or `--message` is blanked before the scan, but only if the shell cannot run anything from it. That means it has no `$` and no backtick, or it is exactly `"$(cat <<'EOF' … EOF)"` with a quoted delimiter that appears once. Paths, `-F file`, and everything after `&&` or `;` are still scanned. If the split fails (unbalanced quotes), the hook scans the whole command as today. So it fails closed.
3. Quote tricks such as `.de'v.va'rs` are now caught, because the scan runs on the split words.

**Diff (lines 1–36 of today's file; everything from `# Recursive copy` on stays):**

```diff
@@ docstring
-  1. Any command that names a secrets file (.dev.vars, .env, .env.local, ...),
-     except the committed examples (.dev.vars.example, .env.example) and
-     names that appear only inside --exclude arguments.
+  1. Any command that names a secrets file (.dev.vars, .env, .env.local, ...),
+     also as a search or filter term (grep dev.vars, find -name '*.env*',
+     '\\.env', '[.]env'), except the committed examples (.dev.vars.example,
+     .env.example), names inside --exclude arguments, and names inside a
+     literal git commit message (-m '...', -m "...", or
+     -m "$(cat <<'EOF' ... EOF)"). The rest of a commit command is scanned.
@@ imports
 import json
 import re
+import shlex
 import sys
@@ scan
 scan = EXCLUDE_ARG.sub(" ", cmd)
-scan = re.sub(r"\.(?:dev\.vars|env)\.example\b", " ", scan)
+scan = re.sub(r"\.(?:dev\.vars|env)\.example\b", " ", scan, flags=re.I)
+
+# (new) SEP, HEREDOC, literal() and blank_commit_messages(): copy them from
+# guard-secrets.candidate.py, lines 34–78.
+try:
+    scan = blank_commit_messages(scan)
+except ValueError:
+    pass  # unbalanced quotes: keep the plain scan (fails closed)

-# A secrets-file name: preceded by start, whitespace, slash, quote, = or (,
-# so `process.env` and `import.meta.env` do not match.
-SECRET = re.compile(r"""(?:^|[\s/'"=(:])\.(?:dev\.vars|env)(?:[.\w-]*)?(?=$|[\s'";|&)*/])""")
-if SECRET.search(scan):
+DOT = r"""(?:\\{0,2}\.|\[\.\])"""
+SECRET = re.compile(
+    r"""(?:^|[\s/'"=(:*^{,|])""" + DOT + r"""(?:dev""" + DOT + r"""vars|env)[.\w-]*"""
+    r"""(?=$|[\s'";|&)*/$\\,}\]?+])""",
+    re.I,
+)
+DEV_VARS = re.compile(r"""dev(?:\\{0,2}\.|\[\.\]|[?*])vars""", re.I)
+if SECRET.search(scan) or DEV_VARS.search(scan):
     sys.stderr.write(
-        "Blocked: this command names a secrets file (.dev.vars / .env). "
-        "Agents never read, copy, list, test or print these files." + STOP + "\n"
+        "Blocked: this command names a secrets file (.dev.vars / .env), "
+        "as a path or as a search term. Agents never read, copy, list, "
+        "search for, test or print these files." + STOP + "\n"
     )
```

The simplest way to apply it: copy the candidate file over the hook. If you have already applied Phase 2a item 4 (copy commands matched only where a command starts), keep your new `COPY` block and take only lines 1–104 of the candidate.

**Test cases** (all 41 in `test_guard_secrets.py`; run on 2026-12-03 against the candidate: 41/41 as expected).

Blocked:

| Case | Command | Today |
|---|---|---|
| R6 §5.8 shape | `ls -la studio/build/server \| grep dev.vars` | allowed |
| escaped dot | `ls studio/build/server \| grep -c 'dev\.vars'` | allowed |
| bracket dot | `ls -a studio \| grep '[.]env'` | allowed |
| find glob | `find studio/build -name '*.dev.vars*'` | allowed |
| grep regex | `grep -rl '\.env' studio/build` | allowed |
| rg glob | `rg --files -g '*.env*' studio` | allowed |
| upper case | `cat studio/.ENV` | allowed |
| split by quotes | `cat studio/.de'v.va'rs` | allowed |
| backticks in a message | ``git -C studio commit -m "`cat .dev.vars`"`` | allowed |
| `$( )` in a message | `git -C studio commit -m "$(cat .dev.vars)"` | blocked |
| path after the message | `git -C studio commit -m 'Deny secrets' -- .dev.vars` | blocked |
| command after the commit | `git -C studio commit -m 'ok' && cat studio/.dev.vars` | blocked |
| message from the file | `git -C studio commit -F .dev.vars` | blocked |
| unquoted heredoc (can expand) | `-m "$(cat <<EOF … EOF)"` naming the file | blocked |
| a command after the heredoc | `-m "$(cat <<'EOF'` / `msg` / `EOF` / `cat .dev.vars` / `EOF` / `)"` | blocked |
| commit text inside echo | `echo 'git commit -m ' && cat .dev.vars && echo ''` | blocked |
| Vite source search (by design) | `grep -rn "'.env'" studio/node_modules/vite/dist` | blocked |
| read, test, `check-ignore`, `git log -- <file>`, `git log -S` | (5 cases) | blocked |
| copy without excludes | `rsync -a studio/ ../copy/` | blocked |

Allowed:

| Case | Command | Today |
|---|---|---|
| the blocked commit (R6) | `git -C studio commit -m 'Deny .dev.vars and .env* in Vite fs.deny' vite.config.ts` | blocked |
| double quotes | `git -C studio commit -m "Deny .dev.vars in fs.deny"` | blocked |
| Claude Code heredoc form | `git -C studio commit -m "$(cat <<'EOF'` … `EOF` `)"` naming the file | blocked |
| two `-m` paragraphs; `-am`; `--message=` | (3 cases) | blocked |
| add, then commit | `git -C studio add vite.config.ts && git -C studio commit -m 'Deny .dev.vars …'` | blocked |
| example file | `cat studio/.dev.vars.example` | allowed |
| rsync with both excludes | `rsync -a --exclude '.dev.vars*' --exclude '.env*' studio/ ../copy/` | allowed |
| code searches | `grep -rn 'process\.env' studio/app`, `grep -rn import.meta.env studio/app` | allowed |
| rg exclude glob | `rg -g '!.env*' TODO studio` | allowed |
| other | `git … commit -am 'Fix env parsing'`, `pnpm --dir studio test`, `grep -n 'fs' studio/vite.config.ts` | allowed |

**Known limits (the hook is a seatbelt; the rule in item 8 is the main line):** a bare `grep env` or `grep vars`; a regex alternation such as `\.(env|x)`; a plain `ls -a` whose output happens to list the file; a wrapper in front of `git` (`command git commit …`), which keeps the message scanned (fails closed); a message with a `$` or `"` inside the heredoc, which stays blocked (use single quotes).

**Check after you apply it:**
`python3 -I docs/agents/proposals/2026-12-03-phase-2b-retro/test_guard_secrets.py .claude/hooks/guard-secrets.py`
It should print `41/41 as expected`. Do not test it on real secrets files.

**This revises one earlier decision.** R2 §6 and the Phase 2a proposal ("Considered and not proposed") said: keep heredoc text in the SECRET scan, because a heredoc can feed a command. That still holds for every heredoc except a commit message read by `cat <<'EOF'` with a quoted delimiter that closes once. That form cannot run anything.

### Item 8. `CLAUDE.md` L22 (needs you directly)

Change the existing rule rather than add one:

```diff
-- Secrets (`.dev.vars`, `.env*`) are off limits: never read, copy, list, test for or print them. To copy the app somewhere, use `rsync --exclude '.dev.vars*' --exclude '.env*'`. `.claude/hooks/guard-secrets.py` enforces this for every Bash command.
+- Secrets (`.dev.vars`, `.env*`) are off limits: never read, copy, list, search for, test for or print them, also inside build output. If you need to know whether one is somewhere, ask the chief. To copy the app somewhere, use `rsync --exclude '.dev.vars*' --exclude '.env*'`. `.claude/hooks/guard-secrets.py` enforces this for every Bash command.
```

**Expected effect.** The question in R6 §5.8 ("is `.dev.vars` in the build output?") goes to the chief, who decides or asks you, under the existing `chief.md` denial rule.

### Item 9. `ask` patterns in `.claude/settings.json` (you apply; already proposed)

No new diff. Item 9 of `docs/agents/proposals/2026-12-03-auto-deploy-rules.md` narrows `Bash(*deploy*)` and `Bash(*wrangler*--remote*)`, which caused the bypass-mode prompts in R6 §5.9. Applying it closes that part of C5.

---

## C6. Disabled controls say why on touch (new)

**Evidence.** R6 §5.6: with one colour, the phone showed no reason why a tool was disabled (desktop tooltip only), and a disabled sub-menu trigger did not dim. Both were found in smoke step 2b.11.

### Item 10. `designer.md` L27 (Accessibility), at the end

```diff
-... Check it on a coarse pointer.
+... Check it on a coarse pointer. A disabled control says why on touch too (visible text, not only a tooltip), and a disabled menu trigger dims like a disabled item.
```

---

## Sediment

### Item 11. `docs/agents/lessons.md`, the 2026-12-02 secrets row

The row says the rule lives in "`.claude/hooks/guard-secrets.py`, `CLAUDE.md`, `tester.md`". `tester.md` no longer has it: Phase 2a item 8 deleted the scratch-copy rule, and the 2026-12-03 port row says so. Change "Lives in" to "`.claude/hooks/guard-secrets.py`, `CLAUDE.md`". No new `tester.md` line: `CLAUDE.md` is the single source for this rule.

### Bloat check

I found no rule in the touched prompts that no retro has needed. Items 1, 4 and 6 extend existing sentences, so each adds only a few words. The `chief.md` L40 and `browser-checks.md` lines say the same thing on purpose: the chief writes it into the brief, and the agent reads it in the checklist.

---

## `lessons.md` rows to append on apply

| Date | Lesson | Lives in | Source |
|---|---|---|---|
| 2026-12-03 | Each clause of an acceptance criterion maps to a test or smoke step in the tester's coverage table; smoke rows press every clause | `tester.md`, `planner.md` | R6 §5.1 (5th time the verifier saw a gap first) |
| 2026-12-03 | Leaving out something the plan asks for is reported before coding | `implementer.md`, `designer.md` | R6 §5.1 |
| 2026-12-03 | In the shared MCP browser, tag your context with a label and close only it; new probes start from `designer-login.js` and pass the guard test before use | `docs/agents/browser-checks.md`, `chief.md`, `tester.md` | R6 §5.3, §5.5; R5 §5.1, §5.5 |
| 2026-12-03 | Smoke rows measured before a code change are run again; only rows the brief marks "kept" are copied | `chief.md`, `tester.md` | R6 §5.4 |
| 2026-12-03 | Disabled controls explain themselves on touch; disabled menu triggers dim | `designer.md` | R6 §5.6 |

Items 7–9 get their rows when you apply them (item 7: widen the 2026-12-02 secrets row to "also search terms; literal commit messages pass").

## Considered and not proposed

- **The other three hook stops in R6 §5.10.** The Vite-source grep for the `.env` deny list stays blocked by design (item 7 blocks search terms). The user's "use the docs quote" was the right path. The designer writing to `test/` was blocked by its write paths, which is correct: test files belong to the tester. The auditor's `cp -R migrations` was blocked by the copy rule, and the block message names the allowed way (rsync with both excludes). Changing the hook for these would make the seatbelt looser for little gain.
- **Pending items that also cut hook false positives:** Phase 2a item 4 (copy commands only where a command starts; you apply) and item 5 (`CLAUDE.md`: write files with Write and Edit, not heredocs; needs you directly). Not repeated here.
- **R6 "also seen", lower priority:** briefs name paths checked with `ls` (§5.11); a quick speed measure on a production build before wiring (§5.2); behaviour claims about our own algorithms get a test or say "intended" (§5.7); resume an agent whose report did not arrive (§5.11). Each was seen once. If one comes back, propose it then.
- **Model or effort changes.** The tester (sonnet, medium) ran the speed gate and the smoke run well. The gaps were missing rules, not judgement.
- **Overlap with `2026-12-03-token-usage.md`.** None. Its item 10 (`CLAUDE.md` "Done" wording) still needs your own yes.
