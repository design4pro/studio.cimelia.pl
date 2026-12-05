# Check ids

From item C1 of `docs/agents/proposals/2026-12-05-workstreams-optimization.md`. The procedures from `verifier.md` and `chief.md` moved here unchanged in meaning; those places keep a one-line pointer. Copies remain, for now, in `deployer.md`, `planner.md` and `tester.md` (a later batch points them here); where a copy and this file differ, this file wins.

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
- Run: `python3 -I docs/agents/tools/hygiene.py --base <base>` (`<base>` is usually `origin/develop`; item X2). It checks what git would commit for home-folder paths, binaries changed since the merge base, and `leak_check.py --repo` hits; cookies or tokens are `leak_check.py`'s patterns. Known hits, each with its reason, are in `docs/agents/tools/hygiene-baseline.txt` (only the improver edits it). Absence of secrets names is shown only this way, never by a search for them.
- Output: a line per hit, `new <hit>` or `known <hit>`, where `<hit>` is `<kind> <path>[:<line>] <hash12>` (kind `home`, `binary`, `large` or `leak:<pattern>`; the hash pins the line or file, never its text); a `stale baseline entry: <hit>` line per baseline entry that matches no hit; then the last stdout line:
  - `hygiene: ok`, exit 0;
  - `hygiene: <n> new`, `hygiene: <m> stale` or `hygiene: <n> new, <m> stale`, exit 1.
  - Exit 2, with no stdout and one stderr line starting `hygiene: `: a base git cannot resolve (`base '<ref>' not found ...`), no merge base with HEAD (`no merge base ...`), a baseline line not in `<hit> — <reason>` form, a `leak_check.py` run that does not parse (`leak_check.py failed (exit ...)`), or a failed git call. A missing `--base` is argparse's usage error, also exit 2.
  - `--candidates` prints only the new hits, bare, with no last line, and exits 0.
- Evidence: the script's `new`/`known`/`stale` lines (they carry no secret text) and its last line, or its exit code and stderr line on exit 2. Exit 1 or 2 fails the check, except a `new binary` the plan asks for, which the return names as expected. A stale entry goes to the improver, who edits the baseline.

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
- Run: `python3 -I docs/agents/tools/team_map.py --check`, `python3 -I docs/agents/tools/test_team_hooks.py`, `python3 -I docs/agents/tools/test_team_tools.py`, `python3 -I docs/agents/tools/plan_lint.py --changed --base <base>` and `python3 -I docs/agents/tools/lessons_lint.py` (items P1, L1).
- Evidence: each script's last line.
