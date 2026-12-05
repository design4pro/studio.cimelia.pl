#!/usr/bin/env python3
"""Applies the small agent-prompt diffs of proposal 2026-12-04-workflow-system
(items A1, A2, A3, B1, B2, C1, D1, D2, D3) to a copy of the project rooted at
argv[1]. Used to build agents.diff and the size figures; each edit asserts its
before-text appears exactly once. chief.md is replaced from chief.candidate.md
separately. The two secrets-line removals (B2) are written by hand in the
proposal, not here.
"""
import os
import sys

S = sys.argv[1]
A = '.claude/agents/'


def ed(f, old, new):
    p = os.path.join(S, f)
    s = open(p).read()
    assert s.count(old) == 1, (f, old[:60])
    open(p, 'w').write(s.replace(old, new))


# B1, B2 planner
ed(A + 'planner.md', "- Read `studio/CLAUDE.md` and `docs/agents/lessons.md`.",
   "- Read `studio/CLAUDE.md`. Read `docs/agents/lessons.md` only to re-check an older plan: the rows adopted after its last revision.")
ed(A + 'planner.md', "runs in a scratch folder outside the project, `../cimelia-scratch/<slug>/`, copied with the excludes in `CLAUDE.md` plus `--exclude node_modules`, with its own `--store-dir`. Never under `studio/`. Only its evidence goes to `studio/e2e/`. A scratch install is not a copy of the app: it never serves the app, and nobody edits app code in it.",
   "names its scratch folder (`CLAUDE.md`), copied with `--exclude node_modules` added to the `CLAUDE.md` excludes. Only its evidence goes to `studio/e2e/`. A scratch install never serves the app, and nobody edits app code in it.")
# A3 planner
ed(A + 'planner.md', "List each runtime behaviour the design relies on, with its probe (test name or doc link) or `unverified`.",
   "List each runtime behaviour the design relies on, with its probe (test name or doc link) or `unverified`. A claim about a tool, CLI, client, MCP server or Claude Code cites its row in `docs/plans/probes.md`; add the row if it is missing.")
ed(A + 'planner.md', "Return the path and a 5-line summary.",
   "**Tool claims ledger.** You keep `docs/plans/probes.md`: one row per tool claim that more than one plan, script or prompt relies on, with its status (`unverified`, `probed: <test or quote>`, `refuted: <what is true>`) and every place it is used. When the chief sends a probe result, update the row and list its \"Used in\" places in your return.\n\nReturn the path and a 5-line summary.")
# A2 tester (R12 lesson), D2
ed(A + 'tester.md', "Start every new probe from `e2e/designer-login.js`, not from an older probe, and run `pnpm --dir studio exec vitest run test/e2e-probe-guards.test.ts` before its first use. A probe that needs its own install runs in the scratch folder the plan names, outside the project; you never run `pnpm install` under `studio/`.",
   "Start every new probe from `e2e/designer-login.js`, not from an older probe. Run `pnpm --dir studio exec vitest run test/e2e-probe-guards.test.ts` after you save a probe and before you run it, and again as the last step of any run that added or changed one; write the pass count in the run log. Installs run only in the scratch folder the plan names (`CLAUDE.md`).")
ed(A + 'tester.md', "When the brief names a plan, write the coverage table to `studio/e2e/<slug>.coverage.md`.",
   "When the brief names a plan, write the coverage table to `studio/e2e/<slug>.coverage.md`: start it with `python3 -I docs/agents/tools/coverage.py skeleton <plan>`, and before you return run `... check <plan> <table>` and quote its last line.")
# A1 verifier drift
ed(A + 'verifier.md', "7. If the change touches auth, OAuth, MCP, the URL import or R2, say that the `security-auditor` should also run.",
   "7. If the change is in a risk area (the tier table in `chief.md`: auth and OAuth, MCP, the URL import, R2, user-data queries, secrets), say that the `security-auditor` should also run.")
# A3 deployer Logs facts -> ledger
ed(A + 'deployer.md', "Before a log query that spans more than a few hours, read the oldest event the source still keeps. Query in time slices small enough to come back whole (3 hours was enough on 2026-12-04), and state in the record the window really covered. Logs arrive minutes late: a \"not seen\" needs a second read about 10 minutes after the first.",
   "Before a log query that spans more than a few hours, read the oldest event the source still keeps (`docs/plans/probes.md` T5). Query in time slices small enough to come back whole (T6), and state in the record the window really covered. A \"not seen\" needs a second read about 10 minutes after the first.")
# D1 retro
ed(A + 'retro.md', "The chief's brief: task, pipeline, number of verifier loops, FAIL findings, the user's corrections.",
   "The chief's brief: task, pipeline and tier, session id, each agent run with its tokens and wall-clock time, the verifier returns, the user's corrections.")
ed(A + 'retro.md', "3. **Metrics:** verifier loops, findings by severity, tests added, user corrections, unplanned work.",
   "3. **Metrics:** one table: tier; wall-clock from the first brief to the last gate; tokens per agent run and in total, runs over 150k marked; verifier loops; findings by severity; tests added; user corrections; unplanned work. Write \"not given\" for any number the brief lacks.")
# B1, D3 improver
ed(A + 'improver.md', "Then append to `docs/agents/lessons.md`: the date, the lesson, where it now lives, and its source retro. Update your memory.",
   "Then add the lesson to `docs/agents/lessons.md` (merge it into its topic's row when one exists; set \"Enforced by\" and \"Review by\") and its source to `docs/agents/lessons-log.md`. Run `python3 -I docs/agents/tools/team_map.py --write`, then `--check`. Update your memory.")
ed(A + 'improver.md', "3. Also look for prompt bloat: remove rules no retro has needed, and merge duplicates.",
   "3. Also look for prompt bloat: remove rules no retro has needed (start with `lessons.md` rows past their \"Review by\" date, and rules a hook now enforces), and merge duplicates.")
# C1 MCP limits (frontmatter only)
W = ("mcp__cimelia__adjust_stock, mcp__cimelia__archive_item, mcp__cimelia__create_category, "
     "mcp__cimelia__create_item, mcp__cimelia__create_location, mcp__cimelia__import_from_url, "
     "mcp__cimelia__import_to_catalog, mcp__cimelia__update_item")
for f in ['content-i18n', 'deployer', 'designer', 'implementer', 'improver', 'retro', 'tester',
          'planner', 'researcher', 'security-auditor', 'verifier']:
    p = os.path.join(S, A + f + '.md')
    lines = open(p).read().split('\n')
    extra = W + ("" if f == 'deployer' else ", mcp__cloudflare__execute")
    hit = [i for i, l in enumerate(lines) if l.startswith('disallowedTools: ')]
    if hit:
        lines[hit[0]] += ', ' + extra
    else:
        i = [i for i, l in enumerate(lines) if l.startswith('color: ')][0]
        lines.insert(i + 1, 'disallowedTools: ' + extra)
    open(p, 'w').write('\n'.join(lines))
print("ok")
