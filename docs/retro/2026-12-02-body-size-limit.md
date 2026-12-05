# Retro: request body size limit in the Worker

Date: 2026-12-02. Blameless. "Checked" means I looked at the file, test or prompt myself. "Notes" means it comes from the chief's brief and I did not verify it. I did not see the agents' briefs or transcripts, so anything about what a brief said is a hypothesis.

## 1. Outcome

Shipped to the working tree. It is uncommitted and not deployed, in the same mixed `studio/` tree as the earlier streams.

- **The problem** (notes): `formData()` and `json()` buffered request bodies of any size. This hit anonymous routes (`/login`, `/signup`, `/api/auth/*`, `/mcp`) and signed-in actions. It was an older problem, and the `security-auditor` found it while confirming the URL guard follow-up. The R2 audit had already listed one part of it as a low: "upload size is not checked before `formData()`".
- **The fix** (checked):
  - `app/server/body-limit.ts` (53 lines): `bodyLimitFor(method, path)` and `checkBodySize(request, path)`. The cap is 64 KB. POST `/items/:id` gets `MAX_IMAGE_BYTES + 64 KB`. The path is normalised for `.data`, `/_.data`, a trailing slash, case and percent-encoding, so `/items/NEW` and `/items/%6Eew` get 64 KB. A bad Content-Length gets 400. A body without Content-Length gets 411. A request with no body and no header passes. Anything over the cap gets 413 before any read.
  - `workers/app.ts` calls it before React Router runs.
  - `app/lib/images.ts` (new): `MAX_IMAGE_BYTES`, `MAX_IMAGE_MB` and `isImageTooLarge`, shared by the client and the server.
  - `app/routes/item.tsx`: the client checks the size first and shows a toast. `imageFetcher.data` errors are now shown. The backstop in the action stays at 400.
- **Acceptance:** there was no plan file, so there were no written acceptance criteria. Against the chief's spec (64 KB, the image cap on POST `/items/:id`, 411 only with a body, 400 for a bad Content-Length, 413 before any read, `/api/auth` and `/mcp` covered), each point has a test in `test/body-limit.test.ts` (checked). The verifier passed it in loop 2 and the security-auditor followed (notes).
- **Open item:** the edge smoke check (§5.3) can only run after the next deploy. Nothing tracks it yet except this retro and the auditor's report.

## 2. Timeline (notes; file times agree where I could check them)

1. `security-auditor` found the problem during the URL guard follow-up.
2. `tester` wrote failing tests that go through the real Worker `fetch` with a mocked server build (`test/body-limit.test.ts`).
3. The chief decided the spec. It lived only in the briefs.
4. `implementer` (`body-limit.ts` 23:12, `workers/app.ts` 23:12) and `tester` (gap cases (a)–(f)) worked **in parallel on the same suite**.
5. `verifier` loop 1: FAIL (one major, one minor).
6. Fix: `implementer` (client check, toast, `imageFetcher.data`) and `tester` (`bodyLimitFor` unit tests, the `.data` upload test). Files at 23:18.
7. `verifier` loop 2: PASS.
8. `security-auditor`: OK, plus the edge smoke check for after the deploy.
9. Phase 1 plan amended (23:23): POST `/catalog/:id` gets the image cap (§3.12, step 7a, acceptance 25–26).

## 3. Metrics

| | |
|---|---|
| Verifier loops | 2 (FAIL, PASS) |
| Findings | Loop 1: 1 major, 1 minor. Audit: 1 follow-up (edge smoke check) |
| Tests | `test/body-limit.test.ts`: 405 lines, 35 cases (17 `it` and 18 `it.each` rows), checked. Loop 2 added 17 of them (16 `bodyLimitFor` rows and the `.data` upload test) |
| User corrections | 0 |
| Unplanned work | Client size check and toast; `imageFetcher.data` error display (upload errors had always been silent); `bodyLimitFor` unit tests; the `signUp` helper fix; the phase 1 plan change for `/catalog/:id` |
| Unexplained test failures | 5 one-off failures in the implementer's full run, caused by the parallel tester edits |

## 4. What worked

- **Tests through the real Worker `fetch`, with a meter on the body.** Each 413 test asserts `pulled === 0`, so "refused before any read" is proven and not assumed. Preconditions like `expect(request.headers.get("content-length")).toBeNull()` make every test say what it really sent.
- **A short, explicit spec from the chief.** Six decisions, each one testable. No one had to guess, and both loops were about the UI, not about the spec.
- **The verifier caught a UI regression that the tests could not see.** The root error screen only showed up in a browser.
- **The fix went further than the regression.** The silent upload errors were older than this change, and loop 2 fixed them too.
- **The auditor did not accept the green test as proof.** It saw that test (b) builds a JS Request and that this is not how production requests arrive.
- **Forward-looking.** The `/catalog/:id` image cap went into the phase 1 plan before that route exists.
- **The implementer stayed in scope.** It kept the `item.tsx` backstop at 400 because an existing test pins it, instead of changing behaviour it was not asked to change. In R1 and R2 the implementer added things nobody asked for, so this is a change.

## 5. What caused rework

1. **A Worker-level 413 replaced the route's response, and nobody checked the UI before the verifier** (loop 1, major).
   - Before the fix, a photo over ~5.06 MB reached the action and got a 400 with `{ error }`. Now the Worker answers with plain text. React Router's fetcher cannot parse that as single-fetch data, so it threw, and the root error screen replaced the item page.
   - Root cause: the spec and the tests looked at the HTTP layer only (status codes, bytes pulled). A Worker answer that runs before the router also changes what the client receives, and no brief said "check the UI flow that posts here". The tests could not catch it, because they assert statuses, not what the page renders.
   - Contributing cause: `imageFetcher.data` was never read, so upload errors had always been silent. The new 413 was just the first error loud enough to notice.
2. **No tests for the `.data` paths that the real UI posts** (loop 1, minor).
   - The UI's fetcher posts to `/items/<id>.data`, not `/items/<id>`. The first tests used the HTML route paths. The code handled `.data`, but nothing proved it.
   - Root cause: the brief described the routes as route patterns, not as the URLs that browsers actually send. A tester has to know about React Router's single-fetch suffixes to think of this.
3. **Tests built from JS Requests do not match network framing.**
   - a. The tester's `signUp` helper broke under the new 411 rule, because workerd does not add Content-Length to a `new Request(...)` with a body built in JS. The helper now sets the header itself (checked, line 175).
   - b. The reverse case is not covered. Test (b) builds a bodiless JS Request (`body === null`, no header) and passes. In production, a bodiless POST `/logout` or DELETE `/mcp` arrives over HTTP/1.1, HTTP/2 or HTTP/3, and the 411 rule assumes workerd then shows `content-length: 0` or a null body. Nobody has checked that at the edge.
   - Root cause: the spec relied on how workerd frames requests, and nobody probed it. This is the same kind of gap as R2 §5.3 (URL parser behaviour assumed, not checked). If the assumption is wrong, signed-in users cannot log out, and MCP clients cannot close their sessions.
4. **Parallel tester and implementer on the same suite, with no sync point.**
   - The implementer saw 5 one-off failures in a full run while the tester was editing test files. Notes say this has happened before.
   - Cost: a re-run, and time spent deciding whether the failures were real. The risk is worse: an implementer that learns "flaky, re-run" can miss a real failure.
   - Root cause: `chief.md:40` (checked) still says the tester may write tests "while `implementer` codes", and only asks to keep steps sequential when they "touch the same files". Here they did not share files, but they shared one test run. The rule does not cover that.
5. **The spec lived only in briefs.**
   - The fix touched four modules (Worker entry, a server module, a route, a client lib) and is a security fix. R2's candidate 1 ("plan-first for multi-module or security fixes") was not adopted, and `chief.md:35` (checked) still has no planner step in the Bug pipeline.
   - This time the cost was low, because the chief's spec was short and exact. But the verifier had no acceptance criteria to check against, the auditor's follow-up has no place to live, and this retro had to rebuild the spec from notes.

## 6. Lesson candidates for the improver (ranked)

1. **Parallel steps that share a test run need a sync point.** (Recurring, third time.)
   - `chief.md:40`: "Parallel means the tester and implementer work from one finished spec or plan. The implementer runs the full suite only after the tester reports its files are done. Before that it runs only its own tests (`vitest run <file>`)."
   - `implementer.md`: "A failure in a test file someone else is editing is not 'flaky'. Re-run once after the tester reports done, and report it if it fails again."
   - Evidence: §5.4 (5 one-off failures). R1 §5.2 and R2 §5.1.
2. **A change that answers before the router runs (Worker entry, middleware, headers) needs a browser check of each affected UI flow before the verifier.**
   - `chief.md` Briefs: "If the change can replace a route's response (a Worker-level status, a redirect, a header), list the UI flows that post to those routes, with the real URLs (`.data` included). The implementer, or the designer if the UI changes, opens each flow in a browser, triggers the new response, and reports what the page shows."
   - `tester.md`: "For routes that the UI calls through a fetcher, test the single-fetch URL (`/x.data`, `/x/_.data`) as well as the HTML path."
   - Evidence: §5.1 (major, loop 1) and §5.2 (minor, loop 1).
3. **Mark tests that rely on how workerd builds a JS Request, and add an edge check to the deploy.** (Recurring with R2 §5.3: runtime behaviour assumed and not probed.)
   - `tester.md`: "A test that builds a Request in JS does not show how a request arrives over the network (Content-Length, Transfer-Encoding, null body). When the code depends on that framing, say so in the test name or a comment, and return it as 'needs an edge check'."
   - `deployer.md` smoke checks: "After a deploy that touches `workers/app.ts`, POST `/logout` and DELETE `/mcp` with no body over HTTP/2 and HTTP/3 (`curl --http2`, `curl --http3`). Neither may get 411."
   - `chief.md`: every "after deploy" item from an audit goes into the deploy brief, not only into a report.
   - Evidence: §5.3a (`signUp` broke), §5.3b (test (b) does not represent production).
4. **Adopt R2's candidate 1 now: a written spec for multi-module or security bug fixes.** A short `docs/plans/<slug>.md` is enough (the chief's six decisions, acceptance criteria, and any open item such as the edge check). Evidence: §5.5.
5. **When a change makes an existing error louder, check that the UI reads it.** `verifier.md`: "If a change adds or changes an error status, check that the page that sends the request shows it (`fetcher.data`, `actionData`)." Evidence: §5.1, the silent `imageFetcher.data`.

## 7. Recurring (compared with R1 `2026-12-02-low-stock-restock-cost.md` and R2 `2026-12-02-fix-import-url-guard.md`)

- **Parallel steps without a sync point: third time.** R1 §5.2 (the implementer said done before the tester's files existed), R2 §5.1 (the plan was written alongside the code), and now §5.4. It was a candidate in both earlier retros and is not in `docs/agents/lessons.md`. `chief.md:40` is unchanged. This is now the most repeated problem on the team.
- **Runtime behaviour assumed, not probed: third time, in a broader form.** R1 §5.1 (a risk size with no number), R2 §5.3 (URL parser behaviour), and now §5.3 (workerd request framing). In R1 and R2 it was the planner. Here there was no planner, and the assumption sat in the spec and in a test. The pattern belongs to whoever writes the spec, not only to `planner.md`.
- **Bug pipeline without a plan for a multi-module security fix: second time.** R2 §5.1, and now §5.5. R2 candidate 1 was not adopted.
- **Improved:**
  - The implementer added nothing unrequested (R1 §5.3, R2 §5.6). It kept a pinned behaviour.
  - The re-audit after fixes happened again (missing in R1, present in R2 and here).
- **New, seen once:**
  - A Worker-level response changing the UI error path (§5.1).
  - Single-fetch `.data` URLs missing from tests (§5.2).

Of R2's 7 candidates, none is in `lessons.md`. The improver should take this retro's candidates 1–3 together with R2's candidates 1–3. Those cover all three recurring items.
