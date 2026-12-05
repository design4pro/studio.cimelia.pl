# Proposal 2026-12-03: cut the team's token use without lowering any gate

Status: **items 2–9, 11 and 12 applied 2026-12-03.** The chief quoted the user's reply: "Apply all 12". Every before-text matched. Seven `lessons.md` rows were added.
- **Applied:** 2, 3, 4, 5, 6, 7, 8, 9, 11, 12. Item 6's screenshot claim stays `unverified` in `docs/agents/browser-checks.md`, and the tester will probe it.
- **Given to the planner:** 1 (the plan split). I did not touch `docs/plans/`.
- **Needs the user directly:** 10 (`CLAUDE.md`). "Apply all 12" reached me through the chief, and a relayed yes does not cover `CLAUDE.md`.

Source: the chief's observations this session (per-run cost 90k–260k tokens; designer 191k and 260k, planner 188k, verifier 107k on a two-file config change; 34 screenshots in one designer step). There is no retro for this yet, so the evidence is those numbers plus the files below. Line numbers were checked on 2026-12-03.

How to approve: by number. Items touch different lines unless the item says otherwise.
- **Agent prompt and docs items** (1–9, 11, 12): I apply these on a quoted approval from the chief.
- **Needs the user directly** (`CLAUDE.md`): item 10. A relayed yes does not cover `CLAUDE.md`.
- **Out of scope:** the `guard-secrets.py` false positives. They are item 4 of `docs/agents/proposals/2026-12-03-phase-2a-lessons.md`, still waiting on the user.

One fact behind most estimates: anything that enters an agent's context (a file read, an image, a long report) is paid again on every later turn of that run. Cutting what goes in early saves more than its own size.

## Summary

| # | Change | File(s) | Est. saving |
|---|---|---|---|
| 1 | Split the Phase 2 plan: index, 2a archive, 2b part, probes; drop the run-log copy | `docs/plans/` (planner does it) | ~30k per agent run that reads the plan; ~250k+ per 2b pipeline |
| 2 | Plans over ~500 lines are split per sub-phase, with an index | `planner.md` | same as 1, for every future phase |
| 3 | Briefs cite plan sections or line ranges, never a whole big plan | `chief.md` L49 | 5–30k per brief |
| 4 | Return cap: 40 lines; cite files, don't repeat them | `chief.md` L53 | 2–4k per report, compounding in the chief |
| 5 | Shorter fixed return formats | `verifier.md` L33, `tester.md` L41, `content-i18n.md` L29 | 1–3k per report |
| 6 | Browser checks: measure first, screenshots to disk, at most 8 viewed | new `docs/agents/browser-checks.md`; `designer.md` L31, L34; `tester.md` L23; `verifier.md` L26 | ~40k per designer or smoke run |
| 7 | The chief lowers `effort` for Trivial and config-only work | `chief.md` new paragraph | 30–50k per Trivial verify |
| 8 | Improver default effort `high` → `medium` | `improver.md` L5 | 10–20k per propose run |
| 9 | Implementer runs targeted tests; clean install only for CI/config diffs | `implementer.md` L23, L26–27; `chief.md` L42; `verifier.md` L15 | 5–15k per loop, plus minutes |
| 10 | **Needs the user directly.** "Done" names who runs the full suite | `CLAUDE.md` L18 | none alone; keeps 9 consistent |
| 11 | Follow-ups resume the same agent with SendMessage | `chief.md` new paragraph | 20–60k per follow-up |
| 12 | Drop reads that are already loaded or already in the prompt | `implementer.md` L16, `planner.md` L21, `verifier.md` L13, `lessons.md` L3 | 2–4k per run |

Rough total for one feature pipeline the size of Phase 2b: from about 1.5–2M tokens to about 0.8–1.1M. The biggest parts are items 1, 6 and 11.

---

## 1. Split the Phase 2 plan (docs change, done by the planner)

**Why.** `docs/plans/bead-designer-phase-2-designer.md` is 1,819 lines and 184 KB, about 46k tokens. Nearly every agent reads most of it, several in parallel. 2a is done (verifier PASS, loop 2), yet its design, steps, criteria and tests are still ~60% of the file. The 2b run-log template (L1592–1702) is a second copy of `studio/e2e/designer-2b.smoke.md`, which already says it is the run log and has more rows (154 table rows against 69).

**Not split yet.** On approval, the chief briefs the `planner` to do this as revision 6, between two 2b steps (not while an agent is mid-step).

| New file | Content (current line ranges) | Size |
|---|---|---|
| `docs/plans/bead-designer-phase-2-designer.md` (kept name, becomes the **index**) | Title and inputs (L1–10), status (L11–13), revision 5 note only (L15–17), §0 split table (L51–58), §1 goal (L60–62), "Out of scope (whole Phase 2)" (L~100–112), and a table: part → file → status | ~70 lines, ~1.5k tokens |
| `docs/plans/archive/bead-designer-phase-2a.md` | Revisions 2–4 (L19–50), §2 "In scope (2a)" (L66–83), §3.1–§3.14 design (L113–897), §4 2a (L1166–1194), §5 2a (L1272–1337), §6 2a with its smoke list (L1381–1537). Section numbers stay the same, so "§3.4" still resolves | ~1,100 lines, ~25k tokens; read only by citation |
| `docs/plans/bead-designer-phase-2b.md` | §2 "In scope (2b)" and "Out of scope (2b)" (L84–98), §3.15 (L898–1161), §4 2b (L1195–1271), §5 2b (L1338–1376), §6 2b unit tests (L1538–1591), §7 Security, Migrations, Performance (L1703–1741), §8 (L1788–1806), §9 (L1807–1819) | ~500 lines, ~15k tokens |
| `docs/plans/bead-designer-phase-2-probes.md` | §7 "Runtime behaviour the design relies on": R1–R19, R20–R27, S1–S3, "Other assumptions" (L1742–1787). Every part cites claims by ID | ~50 lines, ~3k tokens |
| (deleted) | The 2b run-log template, L1592–1702. Replaced in the 2b file by: "Smoke checklist and run log: `e2e/designer-2b.smoke.md` (the only copy). Steps 2b.2, 2b.7, 2b.11, 2b.12 write and read it." Before deleting, the planner lists any row or numbers slot that the e2e file lacks, and the chief has the tester add it (the planner cannot write `studio/e2e/`) | −110 lines |

The planner also updates cross-references (for example "§6 run log" in the rev 5 note) to "2b §6" or the e2e file.

**Expected saving.** A 2b agent that reads its part instead of the whole plan reads ~15k tokens instead of ~46k; with item 3's section citations, often 3–8k. Over the ~8–10 plan-reading runs left in 2b (planner, designer, implementer, tester ×2, verifier ×2–3, security-auditor), that is roughly 250–350k tokens, before the per-turn compounding.

**Risk and containment.** An agent misses a 2a rule that 2b relies on. Contained by: section numbers do not change; the 2b file keeps its existing "§3.x" citations, now pointing into the archive; A29 and the 2a rows 14a, 21a, 29 that 2b re-runs are cited by ID. The planner's split is a revision like any other: the chief checks it before the next brief.

## 2. `planner.md`: size rule (new paragraph after L35, before "Return the path…")

```diff
 8. **Open questions.**
 
+**Size.** When a plan grows past about 500 lines, split it per sub-phase. `docs/plans/<slug>.md` becomes a short index (goal, the split table, status, one line per part with its file). Each part gets its own file with its own design, steps, acceptance criteria and Tests. Runtime claims and their probes go in one `<slug>-probes.md` that the parts cite by ID. The smoke checklist lives only in its `e2e/*.smoke.md` file: the plan names the file and the rows, and holds no copy. Keep section numbers stable across revisions, so briefs can cite them. When a part passes the verifier, move it to `docs/plans/archive/` with its section numbers unchanged, and keep only the newest revision note in the live files.
+
 Return the path and a 5-line summary.
```

**Expected saving.** Prevents the next 1,800-line plan: about the same as item 1 for each future phase. Phase 1's plan was already 676 lines.

**Risk and containment.** More files to keep in step. Contained by one index per plan, stable section numbers, and one probes file as the single place for runtime claims.

## 3. `chief.md` L49: briefs cite sections

```diff
-- **Inputs:** the plan path, the relevant files, decisions already made, and what was ruled out.
+- **Inputs:** the plan path with the sections or line ranges the step needs (for example "2b §3.15.4, §5 B9–B12"), the relevant files, decisions already made, and what was ruled out. Never send a plan over 500 lines whole. The verifier gets the part's acceptance criteria and Tests sections plus the design sections of the changed files.
```

**Expected saving.** 5–30k tokens per brief, depending on how much of the plan the agent used to read.

**Risk and containment.** An agent misses context the chief did not think to cite. Contained by: agents may still follow a citation inside a cited section; the planner and the verifier get whole parts (not whole plans); the verifier stays the independent check.

## 4. `chief.md` L53: return cap in every brief

```diff
-- **Return:** the format you want back.
+- **Return:** the format you want back, in at most 40 lines: verdict, changed files, numbers, blockers. What is already in a file (plan, run log, diff) is cited by path and section, not repeated. Longer detail goes in a file the agent may write to; open it only when you need it. Blocker and major findings are never cut to fit.
```

**Why only here, not in all 12 prompts.** Every brief already has a Return line, and the chief writes it. One sentence here reaches every agent, so the rule lives in one place. Item 5 fixes the three agents whose own fixed formats force long returns.

**Expected saving.** Reports of 100+ lines are about 3–5k tokens; at 40 lines, about 1–1.5k. A feature pipeline has ~15 returns, all of which stay in the chief's context for the rest of the session: roughly 30–60k less in the chief's context, paid again on each later chief turn.

**Risk and containment.** A cut report hides a finding. Contained by: findings are exempt from the cap; read-only agents (verifier, security-auditor, researcher) cannot write a detail file, so their findings stay in the return in full.

## 5. Shorter fixed return formats (three diffs)

**5a. `verifier.md` L33** (inside the Return block), and one line after L38:

```diff
-Acceptance criteria: <each one: met / not met + evidence>
+Acceptance criteria: met: <IDs, as ranges, e.g. B1–B8, B10>; not met: <each one + evidence>
```
```diff
 FAIL if any blocker or major finding exists, or any check or criterion fails. Do not pass work "with notes" when it has a major problem.
+Keep the return under 40 lines. Findings are never cut to fit.
```

**5b. `tester.md` L41:**

```diff
-Tests added or changed, the command output (pass/fail counts), the failures with their cause, and the coverage gaps you see. When the brief names a plan, add a coverage table: each row of the plan's Tests section → test name, or "not written: reason".
+Tests added or changed, the command output (pass/fail counts), the failures with their cause, and the coverage gaps you see. When the brief names a plan, write the coverage table (each row of the plan's Tests section → test name, or "not written: reason") to `e2e/evidence/<slug>-coverage.md`, and return its path, the row counts and every "not written" row.
```

**5c. `content-i18n.md` L29:**

```diff
-Keys added or changed (en | pl, side by side), the parity test result, and any copy questions for the user.
+Keys added or changed (en | pl, side by side; past 20 keys, write the table to `docs/content/<slug>-keys.md` and return its path), the parity test result, and any copy questions for the user.
```

**Expected saving.** 1–3k tokens per verifier or tester report; Phase 2b has ~40 criteria and ~60 test rows that today come back in full.

**Risk and containment.** The chief cannot see "met" evidence. Contained by: the verifier still checks every criterion (step 4 is unchanged) and must give evidence for every "not met"; `chief.md` L57 still sends back any unexplained "not written" row, and those rows are still in the return.

## 6. Browser checks: measure first, screenshots to disk

**Why.** 34 viewed screenshots in one designer step are ~50k tokens (~1.5k each), and every one is paid again on each later turn. Most checks are numbers (size, overflow, hit area, contrast) that the page can return as text. The port and context rules are also repeated in `designer.md` L31, `tester.md` L23 and `verifier.md` L26; this item puts them in one place.

**Why a doc and not a skill.** A preloaded skill costs the same tokens as inline text, and a model-invoked skill adds a description to every session's context. A doc that the three prompts point to costs nothing for the other nine agents.

**6a. New file `docs/agents/browser-checks.md`:**

```markdown
# Browser checks

For the designer, tester and verifier. Read this before you open a browser.

## Setup
- Start your own dev server in the background on the port your brief names: `pnpm --dir studio dev --port <port> --strictPort`. The user's :5173 is never used.
- Open the browser context your brief names (`page.context().browser().newContext()` in `browser_run_code_unsafe`). Close it and stop the server before you return.

## Measure first
Most checks are numbers. Get them from the page as text:
- structure and text: `browser_snapshot`;
- sizes, overflow, alignment, colours: `getBoundingClientRect()`, `scrollWidth > clientWidth`, `getComputedStyle()`;
- hit areas: `document.elementFromPoint` on a 2 px grid;
- console errors and failed requests: `browser_console_messages`, `browser_network_requests`.
Look at an image only when the question is how something looks: balance, hierarchy, a rendering glitch.

## Screenshots
- Save evidence with `await page.screenshot({ path: 'studio/e2e/evidence/<name>.png', scale: 'css' })` inside `browser_run_code_unsafe`. The file is written and no image comes back to you (`unverified` until the probe below passes). Saved files cost nothing, so save every viewport and theme the brief or the acceptance criteria name.
- Use `browser_take_screenshot` only for an image you mean to look at, clipped to the region in question where you can.
- View at most 8 images per run. Your return lists the ones you viewed.
```

Probe before relying on it (the `CLAUDE.md` probe rule): the chief has the tester run one `page.screenshot({ path })` in `browser_run_code_unsafe` and confirm the tool result holds no image. If it does, the doc says so and the cap of 8 viewed images still applies.

**6b. `designer.md` L31:**

```diff
-Start your own dev server in the background on the port your brief names, and use the browser context it names. Never use the user's :5173. Take screenshots with the Playwright MCP (or the built-in browser) at 375px and 1280px, in light and dark mode, for every screen you changed. Run `pnpm --dir studio typecheck`. If you need something your write paths do not allow, such as a prototype without the login check, ask the chief.
+Follow `docs/agents/browser-checks.md`. Save screenshots at 375px and 1280px, in light and dark mode, for every screen you changed; check sizes and spacing by measuring, and look only at what a number cannot tell you. Run `pnpm --dir studio typecheck`. If you need something your write paths do not allow, such as a prototype without the login check, ask the chief.
```

**6c. `designer.md` L34:**

```diff
-What you changed (files), the screenshots (paths), what still needs implementer or copy work, and any DESIGN.md changes.
+What you changed (files), the screenshots (paths, and which ones you viewed), what still needs implementer or copy work, and any DESIGN.md changes.
```

**6d. `tester.md` L23:**

```diff
-- For e2e: start your own dev server in the background on the port your brief names, and drive it with the Playwright MCP tools in the browser context your brief names. Never use the user's :5173. Sign up a throwaway test user (e.g. `e2e+<timestamp>@example.test`) on localhost only.
+- For e2e: follow `docs/agents/browser-checks.md` (own server, own context, measure first, screenshots to disk). Sign up a throwaway test user (e.g. `e2e+<timestamp>@example.test`) on localhost only.
```

**6e. `verifier.md` L26:**

```diff
-6. If the UI changed: start your own dev server on the port your brief names (never the user's :5173), open it with the Playwright MCP at 375px and 1280px in the browser context your brief names, and check console errors, focus and keyboard use. For public or marketing pages, run `/jury`. For performance concerns, use `web-perf`.
+6. If the UI changed: follow `docs/agents/browser-checks.md` at 375px and 1280px, and check console errors, focus and keyboard use. Sample the run log's evidence files instead of re-shooting what the log already covers. For public or marketing pages, run `/jury`. For performance concerns, use `web-perf`.
```

**Note on the chief's suggestion.** The chief proposed shooting only the viewports the acceptance criteria name. This item keeps the designer's full set (375/1280, light/dark) as saved files, because files on disk cost no tokens, and limits what is viewed instead. Evidence stays as broad as today.

**Expected saving.** ~40k tokens per designer step like the 34-image one; ~10–30k per smoke or verifier run.

**Risk and containment.** A visual flaw that only an image shows gets missed. Contained by: every viewport and theme is still saved; the designer may view up to 8 images, clipped to the area in question; the smoke run, the verifier and `impeccable-finish-reviewer` still look at the UI.

## 7. `chief.md`: lower `effort` only for small work (new paragraph after L55)

```diff
 Never ask an agent to check, show or confirm a secrets file by name, even to verify a cleanup. Ask for the outcome ("the scratch copy is deleted") instead. If an agent reports a denial, decide yourself or ask the user. Never tell it to find another way.
 
+**Effort.** Each agent's frontmatter sets its model and effort. Pass `effort` in the Agent call only to lower it, and only here:
+| Case | Agent | `effort` |
+|---|---|---|
+| Trivial pipeline (one string, a one-line fix, a config value) | `implementer`, `content-i18n` | `low` |
+| Verifying a Trivial change, or a diff that touches only config or docs (no app logic, schema, migrations, `workers/app.ts`, auth or user-data queries) | `verifier` | `medium` |
+Everything else runs at its default. Never lower `planner` or `security-auditor`. When unsure, leave `effort` out.
+
```

**Per-agent defaults, checked.** No other default changes except item 8:
- `verifier`, `security-auditor`, `planner`: stay opus/high. They are the gates and the plans; a missed finding or a weak plan costs a whole loop (Phase 1 needed 3 verifier loops).
- `designer`: stays opus/high. Its cost comes from plan reads and images (items 1, 6), not from thinking; lowering effort would cut quality for little saving.
- `chief`: stays opus/high. Catching gaps in the run log before the verifier is its weak spot in four retros.
- `implementer` (sonnet/high), `tester`, `researcher`, `retro`, `content-i18n`, `deployer` (sonnet/medium): already right-sized; the Trivial case is covered by the table above.

**Expected saving.** About 30–50k tokens on a Trivial verify like the 107k config change (less thinking, fewer extra checks).

**Risk and containment.** A "config" change that is really risky gets a lighter review. Contained by: the case list excludes schema, migrations, `workers/app.ts`, auth and user-data queries; the verifier keeps opus and runs every check; "when unsure, leave it out".

## 8. `improver.md` L5: default effort `medium`

```diff
-effort: high
+effort: medium
```

**Why.** The improver runs rarely, writes proposals that the user reviews item by item, and applies only written diffs. A second reader (the user) checks all its output.

**Expected saving.** 10–20k tokens per propose run.

**Risk and containment.** A weaker proposal. Contained by: the user approves each item, and the improver applies only the written diffs.

## 9. Test runs: one full suite per gate, clean install only when needed

**Why.** The implementer, the chief's sync run and the verifier each run the full suite, plus a clean-copy install. The gate needs the full suite to pass on the final tree, not three times.

**9a. `implementer.md` L23:**

```diff
-- **Parallel with the tester** (the brief says so): run typecheck and only the test files for your change (`pnpm --dir studio exec vitest run <files>`). Write "full suite: left to the chief's sync run" in your return. A failure you cannot explain is a finding, never "flaky": report it with the test name.
+- **Tests:** run typecheck and the test files for your change (`pnpm --dir studio exec vitest run <files>`). Also run the full suite when you change the schema, migrations, test setup (`vitest.config.ts`, `test/apply-migrations.ts`) or dependencies; otherwise write "full suite: left to the chief's sync run" in your return. A failure you cannot explain is a finding, never "flaky": report it with the test name.
```

**9b. `implementer.md` L26–27:**

```diff
 ## Done when
-`pnpm --dir studio typecheck` and `pnpm --dir studio test` pass (in a parallel step, only the targeted files; see Rules). Paste the last lines of both outputs.
+`pnpm --dir studio typecheck` and the tests named in Rules pass. Paste the last lines of both outputs.
```

**9c. `chief.md` L42** (the sync point now follows every implementer step, not only parallel ones):

```diff
-`tester` and `implementer` share one test run, so they need a **sync point**. Tell the implementer in its brief that the tester works in parallel. Wait until both have returned, then run `pnpm --dir studio test` yourself before the verifier. Send a red run to the owner of the failing file.
+The implementer runs only the tests for its change, so every implementer step ends at a **sync point**. When the tester works in parallel, say so in the implementer's brief. Wait until both have returned, then run `pnpm --dir studio test` yourself before the verifier. Send a red run to the owner of the failing file.
```

**9d. `verifier.md` L15:**

```diff
-3. Run `pnpm --dir studio typecheck`, `pnpm --dir studio test` and `pnpm --dir studio build`.
+3. Run `pnpm --dir studio typecheck`, `pnpm --dir studio test` and `pnpm --dir studio build`. Reproduce CI from a clean install only when the diff touches `package.json`, `pnpm-lock.yaml`, `studio/.github/`, or build, test or TypeScript config (`vite.config.ts`, `vitest.config.ts`, `tsconfig*.json`, `wrangler.jsonc`); otherwise write "clean install: not needed".
```

**The gate is kept.** The full suite still passes twice on the final tree before "done": the chief's sync run and the verifier. CI still runs on push.

**Expected saving.** One full run fewer per implementer loop (output plus wait time), and no clean install on ordinary diffs: roughly 5–15k tokens per loop, and several minutes.

**Risk and containment.** The implementer breaks an unrelated test and only learns at the sync run, one round trip later. Contained by: the full suite is still required for changes to shared ground (schema, migrations, test setup, dependencies); the chief's sync run is cheap and comes before the opus verifier.

## 10. `CLAUDE.md` L18: who runs the full suite (Needs the user directly)

```diff
-- Done = `pnpm --dir studio typecheck` and `pnpm --dir studio test` both pass.
+- Done = `pnpm --dir studio typecheck` and the full `pnpm --dir studio test` both pass on the final tree. The implementer runs typecheck and the tests for its change; the full suite runs in the chief's sync run and in the verifier.
```

**Why.** Item 9 works without this, since the rule is about when a change is done, not which agent runs what. This line makes the split explicit, so no agent reads the old wording as "every agent runs the full suite".

**Expected saving.** None on its own. **Risk:** none; the gate's wording gets stricter ("full", "final tree").

## 11. `chief.md`: resume agents for follow-ups (new paragraph after item 7's paragraph, or after L55 if 7 is not approved)

```diff
+**Follow-ups.** When an agent has returned and its next task follows from the last one (a FAIL fix, a re-brief after a plan revision, a repeated smoke run, the next verifier loop), continue that agent with SendMessage (load it with ToolSearch `select:SendMessage` if it is deferred) and send only what changed. Start a fresh agent instead when its last run reported more than about 150k tokens, or when the task is different. A resumed verifier still runs every step and re-checks every criterion, not only its earlier findings.
+
```

**Expected saving.** A fresh agent re-reads its prompt, the plan sections, the code and the tests: 20–60k tokens per follow-up. Phase 1 had 3 verifier loops and several fix rounds.

**Risk and containment.** A resumed verifier anchors on its earlier findings and misses a new regression. Contained by: the last sentence (every step, every criterion); the verifier still never sees the implementer's story; the 150k limit avoids resuming bloated contexts.

## 12. Drop reads that are already loaded or already in the prompt

`CLAUDE.md` is loaded into every agent's context automatically (it appears in each subagent's system context, including this one), so reading it again pays for it twice. Each `lessons.md` row also names the prompt file where the rule lives; the implementer and the verifier already have their rules in their own prompts. The chief and the planner keep reading `lessons.md`, because they apply lessons across agents and re-check older plans.

**12a. `implementer.md` L16:**

```diff
-- Read the plan (`docs/plans/...`) or the brief, `CLAUDE.md`, `studio/CLAUDE.md` and `docs/agents/lessons.md`.
+- Read the plan sections your brief cites (or the brief) and `studio/CLAUDE.md`.
```

**12b. `planner.md` L21:**

```diff
-- Read `CLAUDE.md`, `studio/CLAUDE.md` and `docs/agents/lessons.md`.
+- Read `studio/CLAUDE.md` and `docs/agents/lessons.md`.
```

**12c. `verifier.md` L13:**

```diff
-1. Read the plan or brief, `CLAUDE.md`, `studio/CLAUDE.md` and `docs/agents/lessons.md`.
+1. Read the brief, the plan sections it cites (at least the acceptance criteria and Tests of the part under review), and `studio/CLAUDE.md`.
```

**12d. `docs/agents/lessons.md` L3:**

```diff
-Lessons the team has adopted, newest last. Only the `improver` appends here, after the user approves. Every agent reads this file before it starts work.
+Lessons the team has adopted, newest last. Only the `improver` appends here, after the user approves. Each rule also lives in the file named under "Lives in", which is where agents get it. The chief and the planner read this file before planning.
```

**Expected saving.** 2–4k tokens per implementer, planner and verifier run.

**Risk and containment.** A lesson that lives only in `lessons.md` is missed. Checked: every row names a home file (agent prompt, `CLAUDE.md` or a hook), so none lives only here.

---

## `lessons.md` rows to append on apply

| Item | Row |
|---|---|
| 1, 2, 3 | Plans over ~500 lines are split per sub-phase with an index, a probes file and the smoke list only in `e2e/`; finished parts go to `docs/plans/archive/`; briefs cite sections, not whole plans · `planner.md`, `chief.md` · this proposal |
| 4, 5 | Returns stay within 40 lines and cite files instead of repeating them; findings are never cut · `chief.md`, `verifier.md`, `tester.md`, `content-i18n.md` · this proposal |
| 6 | Browser checks measure first and save screenshots to disk; at most 8 viewed images per run · `docs/agents/browser-checks.md`, `designer.md`, `tester.md`, `verifier.md` · this proposal |
| 7, 8 | The chief lowers `effort` only for Trivial and config-only work; gates and plans keep opus/high · `chief.md`, `improver.md` · this proposal |
| 9 (10) | The implementer runs targeted tests; the full suite runs at the sync point and in the verifier; clean installs only for CI or config diffs · `implementer.md`, `chief.md`, `verifier.md` (and `CLAUDE.md` once item 10 lands) · this proposal |
| 11 | Follow-ups resume the same agent with SendMessage, unless its last run passed ~150k tokens · `chief.md` · this proposal |
| 12 | Agents do not re-read `CLAUDE.md`; only the chief and the planner read `lessons.md` · `implementer.md`, `planner.md`, `verifier.md`, `lessons.md` · this proposal |

## Considered and not proposed

- **A return-cap line in all 12 agent prompts.** Item 4 puts it in the one place every brief passes through; repeating it 12 times would cost tokens and drift.
- **A `CLAUDE.md` return-cap rule.** Same reach as item 4 for briefed agents, but needs the user directly and loads for everyone, including the main session.
- **Moving the verifier or designer to sonnet.** The verifier is the last gate and the designer's cost is images and plan reads, not the model; items 1, 6 and 7 cut most of their spend without that risk.
- **Lowering the chief's effort.** See item 7, "Per-agent defaults".
- **A preloaded `browser-checks` skill.** See item 6, "Why a doc and not a skill".
