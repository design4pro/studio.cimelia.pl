# Brief fields

Candidate for `docs/agents/briefs.md` (item B1 of `docs/agents/proposals/2026-12-05-workstreams-optimization.md`).

The chief fills every brief from this file. The common fields are in `chief.md` §Briefs; this file holds the extra fields per role. An agent that finds a field its row needs missing returns `STATUS: blocked — missing <field>` (`CLAUDE.md`, item U4) instead of guessing. Check ids are defined in `docs/agents/checks.md`.

| Role | Extra fields |
|---|---|
| `researcher` | `Question:` written neutral: what is true or possible, never the change you hope for; `Feeds:` the decision it settles |
| `planner` | `Request:` the user's words; `Research:` path or `none`; `Revision of:` plan path and rev, or `new` |
| `designer` | `Plan:` sections; `Port:` and context label; `Hand-off:` file under both agents' prefixes |
| `implementer` | `Plan:` sections; `Parallel:` peers running now and their files, or `none`; `Mutation:` tests to break, or `none` |
| `tester` | `Plan:` Tests section by number; `Mode:` tests, repro or smoke; `Port:` and context label for smoke; `Table:` `e2e/<slug>.coverage.md` |
| `verifier` | `Plan:` and `Table:` (the gate reads both); `Loop:` n of 3; from loop 2: `Reviewed:` the last loop's review point and `Open:` finding ids with the decision on each (fix or defer) |
| `security-auditor` | `Plan:` sections; `Surface:` the risk-area files; `Verifier:` the loop it runs beside |
| `content-i18n` | `Keys:` new or changed keys, or the files to sweep |
| `deployer` | `Phase:` preflight or record; `After deploy:` the open rows (playbook §Deploy); for record: each write's result and who ran it |
| `retro` | `Run:` `docs/runs/<slug>/`; `Corrections:` the user's words; anything the run folder lacks (tokens of runs it did not record) |
| `improver` | `Phase:` propose or apply; for apply, `Approval:` the user's words quoted |

## Rules

- `Writes:` lists every output file. In a plan with a "who writes where" table, it is the step's row copied verbatim; the brief gate (item B2) compares it with the plan.
- `Checks:` names ids, never their procedure. The makers' briefs list the same ids as the first verifier brief, so the makers run them first.
- A path in a brief that ends up in a committed file is written as `$SCRATCH`, `<brand folder>` or `$TMPDIR`.
- A brief never names a secrets file, quotes a line that lists the patterns, or asks for proof that an output names none: name `check:hygiene` instead.
