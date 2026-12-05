# Check ids

Candidate for `docs/agents/checks.md` (item C1 of `docs/agents/proposals/2026-12-05-workstreams-optimization.md`). Each procedure moves here from `verifier.md`, `chief.md` or `chief-playbook.md` unchanged in meaning; the old place keeps a one-line pointer.

Briefs name ids (`Checks: gate, hygiene, handoff`). A reviewer runs every id its brief names, plus any whose **When** the diff hits (it marks those `added`). Each id's **Evidence** goes in the return or the file the return cites.

## check:gate
- When: every change. By: implementer (targeted tests), the chief (sync run), verifier.
- Run: `pnpm typecheck`, `pnpm test`; the verifier also runs `pnpm build`.
- Evidence: the last lines of each output; pass counts.

## check:clean-install
- When: the diff touches `package.json`, `pnpm-lock.yaml`, `.github/`, `vite.config.ts`, `vitest.config.ts`, `tsconfig*.json` or `wrangler.jsonc`. By: verifier.
- Run: reproduce CI from a clean install in a scratch install (`CLAUDE.md`). Otherwise write "clean install: not needed".
- Evidence: the CI-equivalent commands and results.

## check:coverage
- When: planned work, before every verifier loop. By: tester (writes), the chief (runs), verifier (reads).
- Run: `python3 -I docs/agents/tools/coverage.py check <plan> e2e/<slug>.coverage.md`. A missing table, or a plan case with no test, is a major finding.
- Evidence: the script's last line.

## check:probe-guards
- When: anything under `e2e/` changed since the sync run. By: the chief, tester.
- Run: `pnpm exec vitest run test/e2e-probe-guards.test.ts`.
- Evidence: pass count.

## check:hygiene
- When: every change that adds or changes committed files. By: every maker before it returns; verifier.
- Run: `python3 -I docs/agents/tools/hygiene.py --base <base>` (item X2: home paths, binaries in the diff, `leak_check.py --repo .`). Until X2 lands: `git grep -n '/Users/'`, `git diff --numstat <base>...HEAD` (a binary shows as `-	-`), and `python3 -I docs/agents/tools/leak_check.py --repo .`. Absence of secrets names is shown only this way, never by a search for them.
- Evidence: the script's summary line.

## check:sweep
- When: the brief quotes an old form (a refuted claim, a form used in more than one place). By: the fixing agent, verifier.
- Run: `grep -rn '<old form>' docs/` and `git -C <checkout> grep -n --untracked '<old form>'` in each checkout in use.
- Evidence: every hit as fixed or kept (reason). A hit not marked kept is a major finding.

## check:handoff
- When: a step produces a file another step consumes (a hand-off, a body, a table, a retro in a two-tree plan). By: verifier.
- Run: the file sits where the brief's `Writes:` row puts it, and the next step's gate accepts it there: read that gate's code, or run it read-only if it has a read-only mode.
- Evidence: path, row, the gate's result.

## check:ui
- When: the UI changed. By: tester (smoke run), designer, verifier.
- Run: `docs/agents/browser-checks.md` at 375px and 1280px; console errors, focus, keyboard. The verifier samples the run log's evidence instead of re-shooting it. Public pages: `/jury`. Speed: `web-perf`.
- Evidence: run-log rows, screenshot paths.

## check:before-router
- When: a change can answer before the router (`workers/app.ts`, middleware, a status, redirect or header that replaces a route's response). By: tester, verifier.
- Run: chief-playbook §Before the router: each UI flow with the URLs the browser really sends (`/x.data`, `/_.data`).
- Evidence: one smoke row per flow.

## check:i18n
- When: new or changed UI strings. By: content-i18n, verifier.
- Run: keys in both `app/locales/en` and `app/locales/pl` (`locales.test.ts`); `ui/` literals and page titles included.
- Evidence: key list.

## check:team
- When: `.claude/`, `docs/agents/`, `CLAUDE.md` or `.mcp.json` changed. By: improver, verifier.
- Run: `python3 -I docs/agents/tools/team_map.py --check`, `python3 -I docs/agents/tools/test_team_hooks.py`, and once they exist `plan_lint.py --changed`, `lessons_lint.py` (items P1, L1).
- Evidence: each script's last line.
