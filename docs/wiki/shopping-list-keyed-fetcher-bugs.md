# Recurring problem: shopping-list keyed-fetcher bugs

On 2026-12-06 (code at `design4pro/studio.cimelia.pl@18b9c4b`, fixed in PR #39, merged) two bugs of one family hit the shopping list:

- (a) Toasts shown from a row that moves between lists lost their answer when the row unmounted, because the keyed fetcher went with it.
- (b) A 4xx fetcher answer cancelled an in-flight list reload, and React Router does not reload after a 4xx by default. The fix is `shouldRevalidate`, the same pattern `categories.tsx` uses.

Both slipped past local e2e and showed only on CI.

Follow-up (open as of 2026-12-06): audit other screens with rows that move between lists.

Related: [Phase 4 build](2026-12-06-phase-4-build.md), [e2e cold-start reload](e2e-cold-start-reload.md).
