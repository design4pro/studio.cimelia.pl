# Proposal 2026-12-03: lessons from Phase 1 (bead catalog)

Status: **applied 2026-12-03, except item 7.** The chief relayed the user's approval ("Apply all"). Items 1–6 and 8–12 are in, and every before-text matched. Item 7 (`CLAUDE.md` probe rule) is **on hold**: the improver may not change `CLAUDE.md` on a relayed approval, so it needs the user's own yes in chat. Its `lessons.md` row covers only item 8 until then. If the user says yes, apply the item 7 diff as written and widen that row to name `CLAUDE.md`.

Source: `docs/retro/2026-12-03-phase-1-catalog.md` (called "the retro" below). It is the first retro since the 2026-12-02 proposal was applied.

Goal: Phase 2 (designer core) should not repeat Phase 1's rework. 4 of the 6 verifier FAILs came from two causes: nobody clicked through the UI before the verifier, and fixes relied on guesses about React Router or the shop. Both loop-2 FAILs were regressions caused by loop-1 fixes.

Line numbers were checked against the files on 2026-12-03. Each item can be approved on its own. Where two items change the same line, the item says how they combine.

## Summary

| # | Lesson | File | Change |
|---|---|---|---|
| 1 | L1 smoke run | `chief.md` L42 | After the sync run, the tester runs the plan's smoke checklist in a browser, before the verifier |
| 2 | L1 smoke run | `chief.md` L57 | Worker-level UI flows become rows of that smoke run (merges an existing rule; no new line) |
| 3 | L1 smoke run | `planner.md` L31 | A manual smoke checklist is a tester step, never a verifier step |
| 4 | L1 smoke run | `tester.md` L28 | Smoke mode runs the plan's checklist and returns pass or fail per row |
| 5 | L2 unique index | `planner.md` L28 | Each "at most one" rule names its unique index, checks it matches the criterion, maps its error, and lists a two-writes-at-once test |
| 6 | L3 input schemas | `planner.md` L28 | Schemas list only fields a user may set; URL fields accept http(s) only |
| 7 | L4 probe rule | `CLAUDE.md` L22 | Widen the probe rule: React and React Router lifecycle, tool output, real shop responses, and fixes made in review loops |
| 8 | L4 probe rule | `tester.md` L33 | Parser fixtures are saved from the real shop page, including its missing-product page |
| 9 | L5 near-miss tests | `tester.md` Rules | Every match rule gets a near-miss test; every UI fix gets a remount smoke row |
| 10 | L5 near-miss tests | `chief.md` L61 | On FAIL, the tester writes the regression test for each finding |
| 11 | L6 re-check plans | `chief.md` L68 | Before planning, re-check unimplemented plans against lessons added since they were written |
| 12 | Bloat | `implementer.md` L20–22 | Drop what `CLAUDE.md` already says; keep only the extra detail |

---

## L1. The smoke checklist is run before the verifier, by the tester (repeat, 2nd time)

**Problem.** Plan step 14 said: if there is no e2e runner, "a manual checklist run by the verifier". So the first time anyone clicked through the catalog UI was verifier loop 1. It found the toast that never showed, the search box that kept its text, and (loop 2) the toast that showed twice. All three were already in acceptance 17 and 18.

The existing lesson ("Changes that answer before the router get a browser check…") covers only Worker-level changes. Ordinary UI has no browser step before the verifier.

**Evidence.** Retro §5.1, §7 (first bullet), candidate 1. R1 §5.4, R3 §5.1. 3 of 6 verifier FAILs.

### 1. `.claude/agents/chief.md` L42

```diff
-`tester` and `implementer` share one test run, so they need a **sync point**. Tell the implementer in its brief that the tester works in parallel. Wait until both have returned, then run `pnpm --dir studio test` yourself before the verifier. Send a red run to the owner of the failing file.
+`tester` and `implementer` share one test run, so they need a **sync point**. Tell the implementer in its brief that the tester works in parallel. Wait until both have returned, then run `pnpm --dir studio test` yourself before the verifier. Send a red run to the owner of the failing file.
+
+When the change touches UI, a green sync run is followed by a **smoke run**: brief `tester` in Smoke mode with the plan's smoke checklist. Send each failed row to its owner and repeat the smoke run. Only a passing smoke run goes on to the verifier.
```

**Expected effect.** UI state bugs like the Phase 1 toast are found by the cheaper tester, one step before the verifier. The verifier still checks the UI (`verifier.md` step 6), but it is no longer the first to do it.

### 2. `.claude/agents/chief.md` L57 (last sentence only)

```diff
-… The tester covers those URLs. Before the verifier, the implementer opens each flow in a browser, triggers the new response, and reports what the page shows.
+… The tester covers those URLs, and adds each flow to the smoke run as a row: trigger the new response, record what the page shows.
```

**Expected effect.** One browser step before the verifier, owned by one agent, instead of two rules with two owners. The `.data` URL detail stays.

### 3. `.claude/agents/planner.md` L31

```diff
-6. **Tests:** specific test cases (unit in workerd, D1 integration, e2e smoke), with the files they go in.
+6. **Tests:** specific test cases (unit in workerd, D1 integration, e2e smoke), with the files they go in. With no e2e runner, the smoke list is a checklist the tester runs in a browser before the verifier. The verifier is never the first to run a check.
```

**Expected effect.** Plans stop giving the first run of a check to the most expensive agent. This is the exact sentence that caused the Phase 1 gap.

### 4. `.claude/agents/tester.md` L28

```diff
-- **Smoke:** walk the key flows (sign in, list, add item, adjust stock, import from fixture URL, low stock) at 375px and 1280px, and report console errors and failed requests.
+- **Smoke:** run the plan's smoke checklist row by row (with no checklist, walk the key flows: sign in, list, add item, adjust stock, import from fixture URL, low stock) at 375px and 1280px. Return pass or fail for each row, with what the page showed, plus console errors and failed requests.
```

**Expected effect.** The chief gets a per-row result it can route, and the smoke file (`e2e/catalog.smoke.md` style) gets run, not just written.

---

## L2. "At most one" rules are enforced by the database, and tested with two writes at once (new, 3 findings)

**Problem.** The service checked for a duplicate (`findByCode`) and then wrote. Two creates at the same moment both passed the check, and the index refused the second with a raw D1 error (loop 1 finding 4). `linkItem` had the same race (S2). Acceptance 10 says "any letter case", but the index compares case-sensitively, so that test is still skipped. The plan never said which one was in charge, the check or the index.

**Evidence.** Retro §5.4, candidate 2. Verifier loop 1 finding 4, S2, `test/beads.test.ts:927` (`it.skip`).

### 5. `.claude/agents/planner.md` L28 (add a sentence to Design)

```diff
-3. **Design:** modules and interfaces (keep modules deep: small interface, logic behind it), data model and migration changes, routes, MCP tools, i18n keys.
+3. **Design:** modules and interfaces (keep modules deep: small interface, logic behind it), data model and migration changes, routes, MCP tools, i18n keys.
+   - For each "at most one" rule (unique code, one link per item), name the unique index that enforces it. A check in code before the write only gives a friendlier message. Say how the index treats letter case and NULLs (a runtime claim, so probe it or mark it `unverified`) and check that this matches the acceptance criterion. Say which `InventoryError` code its error maps to, and put a test with two writes at once (`Promise.allSettled`) in Tests.
```

**Expected effect.** The Phase 2 plan has to say who enforces "one design name per user" or "one palette entry per bead", and the case-sensitivity gap shows up in the plan, not in verifier loop 1. No implementer rule is needed: the implementer follows the mapping the plan names.

---

## L3. Input schemas list only fields a user may set (new, 4 findings)

**Problem.** The plan designed schemas as "what the form sends". An item update could change `beadId` (S1). The plan itself added `beadId` to the item schema with the note "the form does not send it". `imageKey` could be written through the bead form (S3), and `sourceUrl` accepted any scheme (S4). The item schema still accepts `imageKey` today.

**Evidence.** Retro §5.5, candidate 3. S1, S3, S4, and the deferred info finding on `schemas.ts:53`.

### 6. `.claude/agents/planner.md` L28 (a second sub-bullet under Design)

```diff
+   - For each input schema, list its fields and who may set them. Fields the server owns (links to other records, image keys, owner ids) stay out of user input schemas and get their own service method. A field the form "does not send" is still a field a hand-made POST can send. URL fields accept `http:` and `https:` only.
```

If items 5 and 6 are both approved, they become two sub-bullets under step 3, in this order.

**Expected effect.** Phase 2 stores `beadId` and `itemId` inside design palettes (Phase 1 plan §3.10). This rule makes the plan decide up front which of those a client may send, instead of leaving it to the auditor.

---

## L4. Widen the probe rule (repeat, 4th time)

**Problem.** The rule exists (`CLAUDE.md` L22), but its examples name only workerd, the URL parser and libraries. In Phase 1 it did not reach:
- React Router fetcher lifetime and component remounts, guessed twice inside verifier-loop fixes (§5.2);
- what Royal-Stone really sends for a missing product: a 200 redirect to `/noproduct.html` (§5.3);
- what `db:generate` writes for `ON DELETE set null` (§5.6).

The rule was also read as being about plans, not about fixes made in a review loop.

**Evidence.** Retro §5.2, §5.3, §5.6, §7 (second bullet), candidate 4. Earlier: R1 §5.1, R2 §5.3, R3 §5.3. Half of all verifier FAILs.

### 7. `CLAUDE.md` L22

```diff
-- **Probe runtime behaviour before you rely on it.** A spec, plan, brief or test that depends on how workerd, the URL parser or a library behaves (URL normalisation, request framing such as Content-Length, header handling, error types) cites a probe: a test run in workerd, or the docs, quoted. Until then, mark the claim `unverified`. The chief gets each `unverified` claim probed (usually by `tester`) before code that depends on it is written.
+- **Probe runtime behaviour before you rely on it.** A spec, plan, brief, test or fix that depends on how something outside our code behaves cites a probe: a test run in workerd, the docs quoted, or a saved real response. That covers workerd and the URL parser (URL normalisation, request framing such as Content-Length, headers), libraries and their error types, React and React Router lifecycle (what a fetcher still holds after its component unmounts, what a remount runs again), tool output (the SQL `db:generate` writes), and the shops we parse (what they return for a missing product or a redirect). Until then, mark the claim `unverified`. The chief gets each `unverified` claim probed (usually by `tester`) before code that depends on it is written. A fix in a review loop follows this rule too.
```

**Expected effect.** The Phase 2 designer canvas will lean hard on React state and remounts. Those guesses now get probed before a fix is built on them, not after a verifier loop.

### 8. `.claude/agents/tester.md` L33

```diff
-- No network in unit tests: use fixtures.
+- No network in unit tests: use fixtures. Parser fixtures are pages saved from the real shop, including what it returns for a missing product. Name the source URL and date in a comment at the top of the fixture.
```

**Expected effect.** A "no product" test runs against what the shop really sends, not a made-up page. (`test/fixtures/royal-stone-noproduct.html` already exists from the loop fix.)

---

## L5. Fixes come with near-miss and remount tests (new, both loop-2 FAILs)

**Problem.** The loop-1 URL fix matched `casino-products` because it had only positive tests. The loop-1 toast fix toasted again after a grid-to-table switch because nobody remounted the component. Both were caught only by verifier loop 2.

`studio/` has no component-test setup and no e2e runner (checked), so a remount check is a smoke row run in the browser.

**Evidence.** Retro §5.2, §5.3, candidate 5.

### 9. `.claude/agents/tester.md` Rules (new bullet after L34)

```diff
 - Never weaken or delete an existing test to make it pass. If you think a test is wrong, report it.
+- For every regex or match rule, add at least one **near miss**: a string that looks similar and must not match (for a path rule, `casino-products` next to `products`). For every UI fix, add a smoke row that remounts the component (switch view, or navigate away and back) and checks the fix still holds.
```

### 10. `.claude/agents/chief.md` L61

```diff
-- On `FAIL`, send the ranked findings back to the agent that owns them. Allow at most 3 loops, then stop and tell the user what is blocking.
+- On `FAIL`, send the ranked findings back to the agent that owns them, and brief `tester` for a regression test for each one (sync point and smoke run as above). Allow at most 3 loops, then stop and tell the user what is blocking.
```

**Expected effect.** Every loop fix gets a test from the agent whose rules include the near-miss bullet, so a fix that is too broad, or breaks on remount, fails before the next verifier loop. The near-miss rule lives in one place (`tester.md`).

---

## L6. Plans written before a rule change are re-checked (new)

**Problem.** The Phase 1 plan was written at 23:26, before the probe rule landed at 08:11. It has no `unverified` marker anywhere, though it relied on generator output, shop behaviour and fetcher behaviour. Nobody re-read it against the new rules.

**Evidence.** Retro §6 candidate 6, §7 (new, seen once).

**Why keep it, though seen once:** Phase 2 inherits decisions written before today's rules: Phase 1 plan §3.10 (palette entries with `beadId` and `itemId`, the `in_use` delete rule) and `docs/plans/bead-designer-research.md`. Item 6 changes what those decisions must say. The change widens an existing line; it adds no new one.

### 11. `.claude/agents/chief.md` L68

```diff
-- Before you plan, read `docs/agents/lessons.md` and apply what is there.
+- Before you plan, read `docs/agents/lessons.md` and apply what is there. If a plan, or a decision for a later phase, was written before the newest lessons rows and is not yet built, have `planner` re-check it against those rows before the implementer starts.
```

**Expected effect.** The Phase 2 plan is checked against items 5–7 even where it reuses Phase 1 §3.10.

---

## Bloat. `implementer.md` repeats `CLAUDE.md` (carried over from the last proposal)

**Problem.** `implementer.md` L20–22 restate three `CLAUDE.md` rules (userId, schema changes, locales). The implementer reads `CLAUDE.md` first (L16). Only two details are new: MCP tools take the user from the OAuth session, and `db:migrate:local` runs after `db:generate`. No retro shows harm from either copy, so this is optional.

**Evidence.** Last proposal, "Considered and not proposed"; improver memory.

### 12. `.claude/agents/implementer.md` L20–22

```diff
-- Every query on user data filters by `userId`. MCP tools get the user from the OAuth session, never from tool input.
-- Schema change: edit `app/server/db/schema.ts`, then `pnpm --dir studio db:generate`, then `pnpm --dir studio db:migrate:local`. Never edit a migration that is already applied.
-- New UI strings go in both `app/locales/en` and `app/locales/pl`.
+- On top of `CLAUDE.md`: MCP tools get the user from the OAuth session, never from tool input; after `db:generate`, run `pnpm --dir studio db:migrate:local`.
```

**Expected effect.** Each rule has one home, so a later change to it is a one-place edit. The implementer loses nothing it does not already read in `CLAUDE.md`.

---

## `lessons.md` rows to append on apply

Add only the rows whose items were approved.

| Date | Lesson | Lives in | Source |
|---|---|---|---|
| 2026-12-03 | UI changes get a smoke run by the tester, in a browser, after the sync run and before the verifier. Plans never give the verifier the first run of a check | `chief.md`, `planner.md`, `tester.md` | Phase 1 retro §5.1; R1 §5.4; R3 §5.1 |
| 2026-12-03 | Every "at most one" rule is enforced by a unique index whose case and NULL behaviour matches the criterion, with a mapped error and a two-writes-at-once test | `planner.md` | Phase 1 retro §5.4 |
| 2026-12-03 | Input schemas list only fields a user may set; server-owned fields get their own method; URL fields are http(s) only | `planner.md` | Phase 1 retro §5.5 |
| 2026-12-03 | The probe rule covers React and React Router lifecycle, tool output, real shop responses and fixes in review loops; parser fixtures are saved real pages | `CLAUDE.md`, `tester.md` | Phase 1 retro §5.2, §5.3, §5.6 (4th time) |
| 2026-12-03 | Every match rule gets a near-miss test, every UI fix a remount smoke row; the tester writes the regression test for each verifier finding | `tester.md`, `chief.md` | Phase 1 retro §5.2, §5.3 |
| 2026-12-03 | Plans and later-phase decisions written before the newest lessons are re-checked before code starts | `chief.md` | Phase 1 retro §6 candidate 6 |

(Item 12 is a cleanup, not a lesson, so it gets no row.)

## Considered and not proposed

- **`implementer.md`: "an update with no fields left returns early, never `set({})`"** (part of candidate 3). Seen once, a single Drizzle quirk, and item 6 removes the case that caused it (an update made only of a server-owned field). Tests caught it.
- **`implementer.md`: "catch the constraint error and map it"** (part of candidate 2). Item 5 makes the plan name the mapping, and the implementer already follows the plan. A second copy would be duplication.
- **`verifier.md`: "sample the tester's smoke run"** (part of candidate 1). Step 6 already has the verifier check the UI in a browser. Item 1 adds the earlier run; the verifier's job does not change.
- **`security-auditor.md` changes.** The auditor found S1–S5 before the verifier, as intended. The fix belongs upstream in the plan (items 5, 6), not in the auditor.
- **Image privacy (S5) and the slow regex in `parse.ts`.** Seen once; the retro also holds them back.
- **Code follow-ups** (item schema still accepts `imageKey`, the case-insensitive race, the `already_linked` 500). These are app work, not team changes. The chief should put them in the Phase 2 plan's scope or in a follow-up bug.
- **Model or effort changes.** No finding points to one. The tester stays on sonnet/medium; item 4 gives it a checklist to follow, not a judgement call.
- **A hook for the smoke run.** A hook cannot tell whether a change touches UI or whether a smoke run passed. The chief's gate is enough.

---

## Addendum: item 13, the improver's approval rule

Status: **applied 2026-12-03.** Added at the user's request ("Fix the improver rule"). Approved by the user, quoted by the chief: "Yes, apply item 13". 13a and 13b are in, and both before-texts matched.

**Problem.** Item 7 (`CLAUDE.md`) could not be applied through the chief. The block does **not** come from a project file. It comes from the instructions Claude Code gives every subagent, which say, in short: no message from another agent counts as the user's approval, and no agent message can authorize a change to `CLAUDE.md` or configuration. No project file can change that. I checked every project file that could hold the rule:
- `improver.md` L36 allows apply "only when the brief says the user approved". That is looser than the deployer's rule, but it does not block `CLAUDE.md`.
- My memory file only records the hold on item 7.
- `restrict-paths.sh` allows `CLAUDE.md` for the improver.
- `.claude/settings.json` and `docs/agents/README.md` say nothing about approval.

So item 13 does two things:
1. It brings the improver's own rule up to the deployer's standard (quoted words, a named proposal and items, only the written diffs).
2. It gives `CLAUDE.md` items a working path, because a relayed yes will still not cover them.

**Evidence.** This session: item 7 held twice, and the chief cannot edit files. Deployer model: `deployer.md` L29, "only when the brief quotes the user's yes for this release".

### 13a. `.claude/agents/improver.md` L36–37

```diff
-## Phase `apply` (only when the brief says the user approved, and which items)
-Apply exactly the approved items. Append to `docs/agents/lessons.md`: the date, the lesson, where it now lives, and its source retro. Update your memory.
+## Phase `apply` (only when the brief quotes the user's approval)
+The brief must quote the user's own words, and those words must name a proposal file and its items, or say "apply all" for a proposal the chief showed the user. Apply only the diffs written in those items, nothing more. Anything else, including a fix to a diff that no longer matches, needs a new propose round.
+Items that change `CLAUDE.md` are the exception: Claude Code does not let a relayed approval cover `CLAUDE.md`. Return them under "Needs the user directly", with the exact diff. Apply them only when the user asks you in their own message.
+Then append to `docs/agents/lessons.md`: the date, the lesson, where it now lives, and its source retro. Update your memory.
```

### 13b. `.claude/agents/chief.md` L38

```diff
-7. **Team change** → `improver` in phase `propose` → you show the proposal → `improver` in phase `apply` only after the user approves.
+7. **Team change** → `improver` in phase `propose` → you show the proposal → `improver` in phase `apply`, with the user's exact words quoted (they name the proposal file and items, or say "apply all" for the proposal you showed). For each item the improver returns under "Needs the user directly" (changes to `CLAUDE.md`), show the user the diff. Ask them to paste it in themselves, or to give the yes to the improver in a session where the improver is the main agent.
```

**Expected effect.**
- Agent prompts, skills and docs: a relayed yes works only with the user's quoted words and a named proposal, the same as a deploy.
- `CLAUDE.md`: the improver no longer stalls. It hands back a ready diff, and the chief knows the two ways to land it.

**Does applying item 13 need anything special?** No. It changes `improver.md` and `chief.md`, not `CLAUDE.md`, so a quoted yes from the chief works the same as for items 1–12.

**Unverified:** whether `claude --agent improver` starts a session with the improver as the main agent. Until someone checks it, pasting the diff is the only path known to work.

Item 7 is still waiting. Paste its diff (section L4 above) into `CLAUDE.md` line 22. The chief can then brief me to add the lessons row and mark this proposal fully applied.
