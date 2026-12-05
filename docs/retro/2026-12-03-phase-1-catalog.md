# Retro: bead designer, Phase 1 (bead catalog)

Date: 2026-12-03. Blameless. "Checked" means I looked at the file, test, commit or prompt myself. "Notes" means it comes from the chief's brief and I did not verify it. I did not see the agents' briefs or transcripts, so anything about what a brief said is a hypothesis.

This is the first retro since the 2026-12-02 proposal was applied (`docs/agents/lessons.md` and `chief.md` changed at 08:11; the first Phase 1 code file is from 08:13, checked). It is the first test of those rules.

## 1. Outcome

Shipped to `main` in four commits, 09:04 to 09:06 (checked): `77e8595` db, `c0b96be` geometry and colour, `626ba28` service and MCP, `a443cb8` routes and UI. The working tree is clean. Not pushed, not deployed. The migration `0001_talented_johnny_storm.sql` is applied locally only (notes).

What shipped (checked unless marked):
- `bead` table and `item.bead_id` (`ON DELETE set null`, unique per user). The migration adds a table and a column; it does not rebuild `item`.
- `app/server/inventory/beads.ts`: search, create, import from a shop URL, link an item, add to stock, archive. `sql.ts` holds `escapeLike` and the unique-violation check.
- `app/lib/beading/`: geometry defaults, CIEDE2000, photo colour sampling in the browser.
- `/catalog` (grid and table), `/catalog/new`, `/catalog/:id`, `/catalog/link-candidates`, `CatalogBeadChip` on the item page.
- MCP `search_catalog` and `import_to_catalog`.
- en and pl strings; `ImportError` codes with one message per code; the image body cap on POST `/catalog/:id`.

Against the plan's acceptance criteria (rev 2, 33 items):
- Verifier loop 3 passed, with 577 tests passing and 1 skipped (notes). Final security review: risk low (notes).
- **Acceptance 10 is only partly met** (checked). It says a duplicate is refused "any letter case". That holds for two creates one after the other, because of the `findByCode` pre-check. It does not hold for two creates at the same moment that differ only in case: `bead_user_brand_code_uq` compares case-sensitively. The test is `it.skip` in `test/beads.test.ts:927`, and the gap is a follow-up. The plan's own index design (§3.1) could not meet its acceptance criterion 10, and nobody noticed until verifier loop 1.
- Step 14 (e2e smoke) became a manual checklist, `e2e/catalog.smoke.md`, for the verifier to run. The plan allowed this.

Deferred follow-ups (notes): slow regex cases in `metaContent` and the JSON-LD regex in `parse.ts` (low, now run more often by the no-product check); a 500 on `already_linked` from a hand-made POST to `/items/new` (info); the item schema still accepts `imageKey` (info, checked: `app/lib/schemas.ts:53`); the case-insensitive race above.

## 2. Timeline

| # | Step | Who | When (file times, checked) |
|---|---|---|---|
| 1 | Research (Phase 0) | researcher | earlier, `docs/plans/bead-designer-research.md` |
| 2 | Plan, rev 2 | planner | 12-02 23:26 |
| 3 | UI prototype on mock data | designer | commit `452a446`, 12-02 23:52 |
| 4 | Team rules applied (proposal 2026-12-02) | improver | 12-03 08:11 |
| 5 | Code and tests in parallel from the finished plan | implementer ∥ tester | 08:13 (schema) to 08:34 (route tests) |
| 6 | Full-suite sync run | chief | notes |
| 7 | Security review: S1–S5 and the "No values to set" crash, fixed and re-checked | security-auditor, implementer | notes; plan step 15 sits before the gate |
| 8 | Verifier loop 1: FAIL (4) | verifier | notes; fixes up to 08:51 |
| 9 | Verifier loop 2: FAIL (2) | verifier | notes; fixes at 08:59 (`bead-stock.tsx`, `parse.ts`, `import-guard.test.ts`, `e2e/catalog.smoke.md`) |
| 10 | Verifier loop 3: PASS | verifier | notes |
| 11 | Final security review: risk low, 3 deferred | security-auditor | notes |
| 12 | Commits | not recorded | 09:04–09:06 |

The brief lists the security-auditor after the verifier. The findings show it ran both before the verifier loops and after them.

## 3. Metrics

| | |
|---|---|
| Verifier loops | 3 (FAIL, FAIL, PASS) |
| Verifier findings | Loop 1: 4 FAIL. Loop 2: 2 FAIL, both regressions from loop-1 fixes. Loop 3: none. The brief gives no severities |
| Security findings | Before the verifier: 5 (S1–S5) and 1 crash, all closed. Final: 1 low and 2 info, deferred |
| Tests | 577 passing, 1 skipped (notes). Since `452a446`: 209 new `it`/`it.each`/`it.skip` definitions in 8 files (checked; `it.each` rows add more). New files: `beads` 74, `catalog-routes` 49, `beading-geometry` 23, `beading-color` 21, `mcp-catalog` 6. Added to existing files: `import-guard` +28, `body-limit` +5, `images` +3 |
| Size | 54 files, +7196 / −251 since `452a446` (checked) |
| User corrections | 0. The user's messages were "Yes and yes", "Apply all", "Start phase 1" |
| Defaults picked without asking | 5: "Seria" for series, the "brick stitch" loanword, the price shown as "4,3", a separate already-linked message, gold-lined in the heavy-finish hint |
| Unplanned work | `AddToStockToast` and its `WeakSet`; `isNoProductPage` and its fixture; syncing the search box; mapping unique errors to `duplicate`; hand-editing the migration; the time-zone date hook (planned as step 12a, cause unknown until then) |
| Unexplained test failures | None reported |

## 4. What worked

- **The new sync rules held.** Tester and implementer started from a finished plan (rev 2, written 9 hours before the code). The chief ran the full suite once both had returned. No "flaky" failures, no full runs against half-written tests. In R1–R3 this was the most repeated problem. It did not come back.
- **The security review before the gate paid off.** Plan step 15 put the auditor ahead of the verifier. It found 6 problems, and none reached a verifier loop. The re-check after the fixes happened again (R2, R3, now here).
- **A plan detailed enough to finish a big phase.** 54 files with no rework of the design. Every FAIL was an edge case, not a misunderstanding. Writing the designer's prototype handover into the plan (§3.8) gave the implementer a checklist, and acceptance 30–33 held.
- **The migration risk was handled as planned.** The SQL is additive. The plan's "stop if it rebuilds `item`" check protected stock history.
- **Regression tests name the loop that found them.** For example, `describe("verifier loop 1: concurrent creates…")` and "Verifier loop 2: the URL rule must match a whole path segment". The skipped test explains why it is skipped and what turns it back on. This made the retro quick to check.
- **No user corrections.** The 5 defaults were reasonable and are listed in the smoke checklist (for example "4,3, decided, not a bug").
- **The work is committed.** R2 and R3 noted a mixed, uncommitted `studio/` tree. This phase ended as four themed commits on a clean tree.

## 5. What caused rework

1. **UI flows were first used in a browser by the verifier** (loop 1: findings 1 and 3; loop 2: finding 1).
   - The toast never showed, the search box kept its text after "Clear filters", and the toast showed again after a view switch. All three are in the plan's acceptance criteria (17, 18) and in the smoke list (§6).
   - Root cause: plan step 14 said "if there is no runner, a manual checklist run by the verifier". So no step before the gate ever clicked through the UI. The tester wrote `e2e/catalog.smoke.md` but did not run it. `chief.md:21` lists "e2e smoke runs in a browser" as the tester's job. The plan moved that job to the verifier, the most expensive check.
   - The same gap as R1 §5.4 (the plan's smoke list was folded into the verifier) and close to R3 §5.1 (nobody looked at the UI before the verifier).
2. **Fixes were built on library behaviour nobody had probed** (loop 1: finding 1; loop 2: finding 1).
   - The first toast fix moved the toast into `useFetchers`, on the assumption that the fetcher's result would still be readable there after the button unmounted. It was not. The working fix mounted `AddToStockToast` in components that stay on screen. That fix in turn assumed a component that remounts would not toast again. A grid→table switch remounts it, and loop 2 found the repeat. The `WeakSet` in `bead-stock.tsx:55` closes it.
   - Root cause: React Router fetcher lifetime and remount behaviour were guessed, twice, inside a fix, and only the verifier tested the guess. The `CLAUDE.md` probe rule names workerd, the URL parser and libraries, but in practice it was applied to plans and specs, not to a fix made during a review loop.
3. **What the real shop returns for a missing product was never looked at** (loop 1: finding 2; loop 2: finding 2).
   - Royal-Stone sends a missing product to `/noproduct.html` with a 200 status. The parser read the page title "Royal-Stone" as the product name, and the import saved it as a bead. Acceptance 27 and a §6 test both say "a page with no product → `no_product`", but the test used a made-up page, not what the shop really sends.
   - The first fix's URL regex was too broad. It matched `casino-products`, and loop 2 caught it. The loop-1 fix had positive cases only, with no near-miss case.
   - Root cause: an external system's behaviour was assumed. The probe rule covers "workerd, the URL parser or a library", not the shops we parse. The second root cause: a pattern-matching fix shipped with no test for strings that look similar but must not match.
4. **Uniqueness was a check in code before the write; the database did not enforce it** (loop 1: finding 4; S2; the deferred case race).
   - Two creates at the same moment both passed `findByCode`, and the index refused the second with a raw D1 error. `linkItem` had the same check-then-write race (S2). The case-insensitive race is still open, because the index compares case-sensitively while acceptance 10 says "any letter case".
   - Root cause: plan §3.5 says the service "checks duplicates" and §3.1 adds the index. But the plan never says which one is in charge, or how the index's error is mapped. §6 has no tests for concurrent requests. Three findings in one phase have this cause.
5. **Input schemas accepted fields the server should own** (S1, S3, S4, and the deferred info on item `imageKey`).
   - An item update could change `beadId` (S1). Plan §3.6 itself added `beadId: optText(64)` to `itemInputSchema`, with the note "the item form does not send it, so updates leave it alone". That trusts the client. `imageKey` could be written through the bead form (S3). `sourceUrl` accepted any scheme (S4). The item schema still accepts `imageKey` (`schemas.ts:53`). The S1 fix then caused the "No values to set" crash for an update that held only `beadId`.
   - Root cause: the plan designed schemas as "what the form sends", not as "what a hand-made POST may change". The auditor caught it, but the planner and implementer could have avoided it, and it cost a fix round.
6. **Smaller items, each seen once.**
   - The import preview loaded its image straight from the shop, which shows the user's IP to the shop (S5). Privacy was not in the plan's risks.
   - The plan expected `db:generate` to write `ON DELETE set null` on the `ALTER TABLE ... ADD`. It did not, although `schema.ts:131` and the snapshot have it. The SQL was hand-edited before it was applied anywhere, so this was allowed, but the plan's claim about the generator's output was never marked `unverified`.
   - The hydration mismatch came from formatting dates in the server's time zone. Plan §9.1 had flagged the cause as unknown, so step 12a was planned for it.

## 6. Lesson candidates (ranked)

1. **The manual smoke checklist is run in a browser before the verifier, not by it.** *Repeat* (R1 §5.4; close to the `lessons.md` row "Changes that answer before the router get a browser check of each affected UI flow", which covers only Worker-level changes).
   - `planner.md`: "If there is no e2e runner, the smoke checklist belongs to the tester, not the verifier. Never give the verifier a step that is the first time anyone runs a check."
   - `chief.md` (sync point): "After the full-suite sync run, and before the verifier, the tester runs the plan's smoke checklist in a browser and returns pass or fail for each row. The verifier then samples it."
   - Evidence: §5.1. 3 of the 6 verifier FAILs were UI state bugs. Acceptance 17 and 18 already described them.
2. **A uniqueness or one-to-one rule is enforced by a database constraint. The plan names the constraint, how its error maps to an `InventoryError`, and a concurrent test.** *New.*
   - `planner.md` Design and Tests: "For each 'at most one' rule, name the unique index that enforces it, check that the index matches the acceptance criterion (letter case, nulls), say how its error maps to a code, and add a `Promise.allSettled` test with two writes at once."
   - `implementer.md`: "A pre-check in code is for a friendly message only. Catch the constraint error and map it."
   - Evidence: §5.4. Verifier loop 1 finding 4, S2, the skipped test for acceptance 10.
3. **Input schemas contain only fields a user may set. Server-owned fields (links, image keys, owner ids) have their own service method, and URL fields are http(s) only.** *New.*
   - `planner.md` §Schemas: "List each field with who may set it. A field the form 'does not send' is not protected; leave it out of the schema."
   - `security-auditor.md` already finds these. `implementer.md`: "An update with no fields left after filtering returns early, and does not call Drizzle `set({})`."
   - Evidence: §5.5. S1, S3, S4, the "No values to set" crash, and the deferred item `imageKey`.
4. **Probe external and library behaviour that a fix relies on, not only a plan. That includes the real response of each shop we parse, and React lifecycle questions (unmount, remount).** *Repeat* (the `lessons.md` row "Runtime behaviour … is probed or marked `unverified`", the 4th time this cause shows up).
   - `CLAUDE.md` probe rule: add "a shop's real responses (missing product, redirects)" and "framework lifecycle (fetcher after unmount, remount)" to the examples, and say it applies to fixes during review loops too.
   - `tester.md`: "Parser fixtures come from the real shop page, saved, including its missing-product page."
   - Evidence: §5.2, §5.3. Four loop findings, half of all verifier FAILs.
5. **A fix that adds a pattern or a guard comes with a near-miss test.** *New.*
   - `tester.md`: "For every regex or match rule a fix adds, add a case that looks similar and must not match (`casino-products`), and for a UI fix, a case that remounts the component or navigates away and back."
   - Evidence: both loop-2 findings were regressions from loop-1 fixes that only had positive tests.
6. **When a rule changes, plans still in progress are re-checked against it before code starts.** *New.*
   - `chief.md`: "After the improver applies a change, re-check any plan not yet implemented against the new rules (for example, `unverified` markers) before briefing the implementer."
   - Evidence: the plan (12-02 23:26) was written before the probe rule (12-03 08:11). It has no `unverified` marker anywhere (checked), although it relied on generator output (§5.6), shop behaviour (§5.3) and fetcher behaviour (§5.2).

Seen once, not proposed yet: the privacy of loading images straight from another site (S5); the slow regex in `parse.ts` (deferred).

## 7. Recurring (compared with R1–R3 and `docs/agents/lessons.md`)

- **The smoke list is left to the verifier, or nobody checks the UI before it: second time** (R1 §5.4, R3 §5.1, now §5.1). The `lessons.md` rows adopted on 2026-12-02 cover the plan's *test* list (tester coverage table) and *Worker-level* responses. Neither covers a manual smoke checklist for ordinary UI. This is the most expensive gap in this phase. Under the `chief.md` rule, it should go to the `improver` now.
- **Runtime or third-party behaviour assumed: fourth time** (R1 §5.1, R2 §5.3, R3 §5.3, now §5.2 and §5.3). The rule is in `lessons.md` and `CLAUDE.md`, but it did not reach this phase. The plan predates it, and the rule's examples do not name shops or React lifecycle. The adopted lesson needs a wider scope, not a new rule.
- **Fixed, did not recur:**
  - Parallel steps without a sync point (3 times in R1–R3). The chief's sync run worked.
  - Implementer adding unrequested changes (R1, R2). All unplanned work here came from findings.
  - The mixed, uncommitted `studio/` tree (R2, R3). Committed in four commits.
  - Bug pipeline without a plan. Not tested: this was a feature.
- **New, seen once:** the database not enforcing uniqueness (§5.4, but 3 findings in one phase); input schemas trusting the client (§5.5, 4 findings in one phase); loop fixes without near-miss tests (§5.2, §5.3); plans not re-checked after a rule change.
