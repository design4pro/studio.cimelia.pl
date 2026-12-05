# Retro: shop-link import guard (SSRF) and image hardening, plus the `inventory/` → `studio/` rename

Date: 2026-12-02. Blameless. "Checked" means I looked at the file, diff or prompt myself. "Notes" means it comes from the chief's brief and I did not verify it. I did not see the agents' briefs or transcripts, so statements about what a brief said are marked as hypotheses.

## 1. Outcome

**Fix (Bug pipeline, 3 verifier loops):** shipped to the working tree. It is uncommitted and not deployed.
- Checked: `app/server/import/url-guard.ts` is new (103 lines). It contains `assertImportableUrl`, which blocks every IP-literal host plus `localhost` and `*.localhost`, and also `safeFetch` and `readCapped`.
- Checked: `app/server/images.ts` now sniffs magic bytes, takes the user in `deleteImage(userId, key)`, and has new `serveImage` and `imageResponseHeaders` functions. `items.ts` checks `imageKey` ownership. `item-new.tsx` handles `"invalid"` and deletes a photo it just stored when the item is not created.
- Checked: `test/import-guard.test.ts` (491 lines, 43 `it`/`it.each` calls) and the new `test/images.test.ts` (412 lines, 30 calls).
- Notes: verifier PASS in loop 3. Security audit 2 said OK to ship, with 4 lows: hosts like `0x7f.1..`, no timeout on the body read, headers on the 404, and the upload size is not checked before `formData()`. A follow-up for these is running.
- Acceptance: the plan's criteria 1–21 are met according to the verifier (notes). I did not see whether step 5 was done (a manual royal-stone.pl import and a check of the headers in the browser).
- Plan exports differ from the code. The plan lists five exports for `images.ts` (§3.5). The code also exports `imageResponseHeaders` and `MAX_IMAGE_BYTES` (checked). The verifier accepted this.

**Rename (Team change pipeline):** applied, and the verifier passed it on the first try (notes). The record is `docs/agents/proposals/2026-12-02-studio-rename.md` (checked).
- The implementer also made changes nobody asked for (checked in the diff): `appName: "Cimelia Studio"` in `auth-options.ts`, the page titles in `login.tsx`, `signup.tsx` and `oauth-consent.tsx`, and `package.json` `name` → `cimelia-studio`. None of them is in the proposal's table. They do no harm, but users can see them.

**Risk for the "merge first" rule:** the plan says this fix "must be merged before" Phase 1 starts. The `studio/` working tree mixes four streams in one uncommitted state:
- the low-stock feature;
- the rename;
- this fix;
- catalog prototype files (`app/components/catalog/*`, including `mock-data.ts`, and `app/routes/catalog*.tsx`).

All of this was checked with `git status`. The fix cannot be merged on its own without someone first splitting it out.

## 2. Timeline (notes, ordered by file times where I could check them)

1. The planner was writing the Phase 1 plan (bead catalog) and found gaps in the guard. The user chose "a separate bug fix first".
2. The tester wrote failing tests. Early on it noted that numeric hosts (`2130706433`, `0x7f.1`) were not real gaps, because the URL parser rewrites them. So the planner's first list of gaps was partly wrong.
3. **The planner (plan rev 1) and the implementer worked in parallel.** The code was written while the plan was still being written.
4. Verifier loop 1 returned FAIL. Security audit 1 said OK to ship, with findings. The chief decided to block every IP-literal host.
5. The planner wrote **plan rev 2** (the plan file's mtime is 22:51, checked). Then the implementer reworked the code (`url-guard.ts` at 22:56, checked).
6. Verifier loop 2 returned FAIL.
7. Fixes, then more tests (`images.test.ts` at 23:02, checked). Test blocks in both files are labelled "plan §6 cases added in review loop 3" (checked: `import-guard.test.ts:376,409,444`, `images.test.ts:227,271,334`).
8. Verifier loop 3 returned PASS. Security audit 2 said OK to ship, with 4 lows. The follow-up is running.

Rename: improver propose → the user said "Yes, apply all" → the implementer (folder move plus settings, launch and hook paths) and the improver (team docs) worked in parallel, split by the owner column in the proposal → verifier PASS.

## 3. Metrics

- **Verifier loops:** 3 of the allowed 3. FAIL findings: 4 in loop 1 and 4 in loop 2.
- **Security:**
  - Audit 1: 1 medium (the body was read fully before the cap, a memory risk from a zip bomb) and 5 others: gaps with IPv4 embedded in IPv6, image bytes and headers not checked, an existing bug that let one user delete another user's `imageKey`, network errors not mapped, and missing tests.
  - Audit 2: 4 lows.
- **Tests:** 2 files, 903 lines, 73 test calls before `it.each` expansion (checked). I did not count the expanded cases.
- **User corrections:** 0. The user took the default answer to every question.
- **Chief decisions:** 1, which mattered (block every IP literal).
- **Unplanned work:**
  - plan rev 2;
  - rewriting the guard: the CIDR tables and the IPv6 parser were written in rev 1 and then deleted;
  - the orphan-photo cleanup and field-level errors in `/items/new` (from loop 2);
  - the follow-up for audit 2.
- **Rename:** 0 verifier loops, 2 false blocks by the secrets hook, 3 unrequested changes.

## 4. What worked

- **Finding the bug while planning.** The Phase 1 planner noticed that it was about to build on a weak guard. It stopped and asked instead of folding a security fix into a feature plan.
- **The tester checked the planner's claims.** It showed that numeric hosts were not gaps, so no work went into them. This is the reproduce-first rule paying off.
- **The chief's IP-literal decision.** It turned an open list of cases into a rule that fails closed. The rule removed a whole class of findings:
  - Audit 1's gaps (IPv6 with embedded IPv4, mapped addresses, 6to4 and NAT64 forms) were closed by deleting code, not by adding more.
  - The guard is now a few lines of rule plus a parser pin test (`import-guard.test.ts:54`), instead of CIDR tables and a home-made IPv6 parser.
  - The cost is that a shop served from a bare IP can no longer be imported. That cost was stated and accepted in plan §7.
  - Audit 2's remaining lows are not in IPv6 at all. They sit in edge cases of how the parser normalises IPv4, which is the single assumption the rule still depends on.
- **The re-audit after the fixes.** Audit 2 ran on the final code. In the last retro (§5.5) the audit ran before the final fix and was never repeated. This time that did not happen.
- **The plan's rev 2 header** lists what changed from rev 1. That gave the verifier a clear target in loops 2 and 3.
- **The rename:** an owner column per file meant two agents could work in parallel without collisions, and the verifier passed it on the first try.

## 5. What caused rework

1. **The plan was written alongside the code, and the code was then judged against it.**
   - In loop 1, three of the four findings were drift between the plan and the code, not defects found by testing: `[::ffff:8.8.8.8]` allowed "vs plan", a 3xx without `Location` returned instead of thrown, and the signature not matching the plan.
   - The implementer could not follow a §3 that did not exist yet. Then rev 2 changed the design, and the CIDR tables and IPv6 parser were thrown away.
   - Root cause: the Bug pipeline in `chief.md:35` has no planner step, so the plan was added mid-flight and run in parallel. The parallel rule in `chief.md:40` is about the tester and implementer working from one plan. It does not cover the plan and the code being written at the same time.
   - For a bug fix that touches more than one module, the plan is the spec, so it has to exist before the code.
2. **The plan's §6 tests were left out for two loops.** Most §6 tests were missing in loop 1, and about 12 were still missing in loop 2. They arrived in loop 3, and the test file headings say so.
   - Contributing causes (the first two are hypotheses, because I did not see the briefs):
     - a. `tester.md:26–27` has two modes. "Bug" asks for "the smallest failing test". "From a plan" asks for "the test list from the plan's Tests section". A tester briefed as a Bug pipeline writes a minimal reproduction, and that is what happened.
     - b. When rev 2 rewrote §6, nobody re-briefed the tester against the new §6. If later briefs listed cases from the FAIL findings instead of pointing to §6, each loop added only the cases named in that loop.
     - c. Nobody owns §6 coverage before the verifier. No agent returns "§6 row → test name". So the verifier, the most expensive check, was the one that found missing tests, one loop at a time.
3. **The planner stated parser behaviour as fact without checking it.**
   - Rev 1's list of gaps included numeric hosts, which the tester disproved.
   - Rev 2 §3.2 says the parser "drops a trailing dot after an IPv4 address". `127.0.0.1..` (loop 2) and `0x7f.1..` (audit 2) show that this is not true for more than one dot.
   - Root cause: the plan relied on how workerd's URL parser behaves, and nobody ran it. One probe test before the plan was finished would have settled it. The plan did include a parser pin test (good), but only for the cases the planner already believed.
4. **`/items/new` sent every invalid reference to `imageKey`, showed no message, and left the photo orphaned in R2** (loop 2).
   - The plan's §3.6 specified `errors: { imageKey: ["invalid"] }` for every `"invalid"`. But `assertRefs` already threw `"invalid"` for a bad category or location as well.
   - Root cause: the plan was wrong, not the implementer. It did not check which other `"invalid"` errors already went through that `catch`. Loop 3 added `e.field` (checked, `images.test.ts:334`).
5. **An unused `_claimedType` parameter** was left over after `contentType` was removed (loop 2). This is minor. The signature in plan §3.5 changed in rev 2 and the code only partly followed.
6. **Rename: unrequested user-visible changes** (`appName`, page titles, package name). The proposal said "Changes beyond that are shown as diffs", and these were not in it. The brief said what to rename but not "nothing else". This is the same pattern as the last retro's §5.3.
7. **Rename: the secrets hook blocked the improver twice on harmless commands** (notes; I checked the hook).
   - `guard-secrets.py` scans the full command string, including heredoc bodies. So a memory note that mentions `.dev.vars` in text is blocked by the SECRET regex.
   - Its COPY rule blocks any `cp -r` without both excludes, even for `.claude/agents/`, where there are no secrets.
   - Cost: two blocked calls. The improver skipped its before/after backups and wrote memory with the Write tool (this is in its memory). No work was lost.
   - The hook did what the last retro asked for: it fails closed. These false positives are the price of that, and the price is small.

## 6. Lesson candidates for the improver (ranked)

1. **The Bug pipeline gets plan-first for multi-module or security fixes.**
   - Rule for `chief.md:35`: "If the fix touches more than one module or a security area, run `planner` first. `tester` and `implementer` start only once `docs/plans/<slug>.md` exists. Never run the plan and the code in parallel."
   - Also amend `chief.md:40`: parallel means the tester and implementer working from one finished plan.
   - Evidence: §5.1. In loop 1, 3 of 4 FAIL findings were plan-vs-code drift, and the CIDR and IPv6 code was thrown away.
2. **The tester returns a §6 coverage table, and the chief re-briefs it whenever the plan changes.**
   - `tester.md` Return: "When a plan exists, return a table: each §6 row → test name, or 'not written: reason'."
   - `tester.md` Modes: "If the brief says Bug but names a plan, write the Bug repro and then the plan's §6."
   - `chief.md` Briefs: "Point the tester to the plan's section number, not a list of cases. After every plan revision, re-brief the tester with the changed §6 before the next verifier loop."
   - Evidence: §5.2. Missing §6 tests were found by the verifier in loops 1 and 2, and the test file headings say "added in review loop 3".
3. **The planner probes runtime behaviour it relies on.**
   - `planner.md` Design or Risks: "Any claim about parser, runtime or library behaviour that the design relies on (URL normalisation, header handling, error types) is checked with a probe (a quick workerd test from the tester, or the researcher), or marked 'unverified' in the plan."
   - Also: "Before you specify error handling in a `catch`, list the errors that already reach it."
   - Evidence: §5.3 (numeric hosts, trailing dots, `0x7f.1..`) and §5.4 (the `imageKey` mapping).
4. **The implementer makes nothing outside the brief or proposal table, user-visible text included.** Put this in `implementer.md`: "Renames and refactors change only what the brief lists. Propose anything else (titles, app names, package names) in the return; do not apply it."
   - Evidence: §5.6 and the last retro §5.3. **Recurring.**
5. **Commit per pipeline when a plan says "merge before X".** In `chief.md` Reporting: "If the plan says it must be merged before other work, ask the user at the end of the pipeline whether to commit it on its own branch. Do not start the dependent work while the tree is mixed."
   - Evidence: §1. Four streams are uncommitted together in `studio/`.
6. **Hook false positives: keep the hook strict and change the habit.**
   - In `docs/agents/README.md` (shared rules): "Write files with the Write tool, not heredocs. Do not back up with `cp -r`; git and the proposal file are the record."
   - An optional, low-priority change to the hook: let `cp -r` through when every source path is under `.claude/` or `docs/`. Do not strip heredocs from the SECRET scan, because a heredoc can feed a command.
   - Evidence: §5.7.
7. **The chief writes down the IP-literal decision as a pattern.** In `security-auditor.md` (SSRF section): "Prefer a rule that fails closed and cuts the input space (block every IP literal, use the parser's normal form) over a list of ranges. Pin the parser behaviour it relies on with tests."
   - Evidence: §4. The decision closed audit 1's IPv6 gaps by deleting code.

## 7. Recurring (compared with `docs/retro/2026-12-02-low-stock-restock-cost.md`)

- **Unrequested extras from the implementer:** last retro §5.3 (an overflow guard), and here §5.6 (the app name, titles and package name). This is the second time, so it is confirmed. The last retro's candidate 6 ("no code the brief did not ask for") is not in `lessons.md`, so it was never adopted. Adopt it now (candidate 4).
- **The plan's test or check list was not run as written:** last retro §5.4 (the tester's smoke step was folded into the verifier), and here §5.2 (§6 left out for two loops). This is the second time. Last retro's candidate 8 (record plan deviations) was not adopted either.
- **Parallel steps without a sync point:** last retro §5.2 (the implementer reported done before the tester's files existed), and here §5.1 (the plan was written in parallel with the code). This is the second time. Last retro's candidate 6 was not adopted.
- **The planner states facts it has not checked:** last retro §5.1 (a risk called "unlikely" with no number), and here §5.3 (parser behaviour). This is the second time. Last retro's candidate 4 (extreme-input cases) was not adopted.
- **Things that did improve:** the re-audit after fixes (last retro §5.5) happened this time, and secrets handling held (the hook fired, the agent stopped and adapted, and nothing was worked around). The secrets lesson now costs some false positives. Watch them, but they are not a reason to loosen the hook.

Of the 10 candidates from the last retro, 3 were adopted (secrets, deny means stop, constraints override checklists). The 4 recurring items above are among the ones not adopted. The improver should take up last retro's candidates 4, 6 and 8 together with this retro's candidates 1–4.
