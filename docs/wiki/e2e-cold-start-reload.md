# Recurring problem: e2e cold-start reload

On 2026-12-06 (code at `design4pro/studio.cimelia.pl@18b9c4b`) the first e2e run against a cold dev server reloaded the page mid-test (the flake seen at `categories.spec.ts:54`, see [Phase 4 build](2026-12-06-phase-4-build.md)).

- Fixed in PR #38 (`d81aa7d`) by `future.unstable_optimizeDeps`, plus a `cold-start` Playwright project.
- The flag is experimental: its name says `unstable`, so a React Router upgrade can change or remove it.

Related: [shopping-list keyed-fetcher bugs](shopping-list-keyed-fetcher-bugs.md) (another failure that showed only on CI).
