# Brief fields

From item B1 of `docs/agents/proposals/2026-12-05-workstreams-optimization.md`.

The chief fills every brief from this file. The common fields are in `chief.md` §Briefs; this file holds the extra fields per role. An agent that finds a field its row needs missing returns `STATUS: blocked — missing <field>` instead of guessing. Check ids are defined in `docs/agents/checks.md`.

| Role | Extra fields |
|---|---|
| `researcher` | `Question:` written neutral: what is true or possible, never the change you hope for; `Feeds:` the decision it settles |
| `planner` | `Request:` the user's words; `Research:` path or `none`; `Revision of:` plan path and rev, or `new` |
| `designer` | `Plan:` sections; `Port:` and context label; `Hand-off:` file under both agents' prefixes |
| `implementer` | `Plan:` sections; `Parallel:` peers running now and their files, or `none`; `Mutation:` tests to break, or `none` |
| `tester` | `Plan:` Tests section by number; `Mode:` tests, repro or smoke; `Port:` and context label for smoke; `Table:` `e2e/<slug>.coverage.md` |
| `verifier` | `Plan:` the plan path and the table's path `e2e/<slug>.coverage.md` on that one line (`chief.md` §Gates, the gate reads it), or `Plan: none`; `Loop:` n of 3 |
| `security-auditor` | `Plan:` sections; `Surface:` the risk-area files; `Verifier:` the loop it runs beside |
| `content-i18n` | `Keys:` new or changed keys, or the files to sweep |
| `deployer` | `Phase:` preflight or record; `After deploy:` the open rows (playbook §Deploy); for record: each write's result and who ran it |
| `retro` | `Corrections:` the user's words |
| `improver` | `Phase:` propose or apply; for apply, `Approval:` the user's words quoted |

## Rules

- `Writes:` lists every output file. In a plan with a "who writes where" table, it is the step's row copied verbatim.
- `Checks:` names ids, never their procedure. A maker's brief lists the ids of the first verifier brief whose `By:` names that maker, so the maker runs them first. A brief with `Checks:` names `docs/agents/checks.md` in its Inputs.
- A path in a brief that ends up in a committed file is written as `$SCRATCH`, `<brand folder>` or `$TMPDIR`.
- A brief never names a secrets file, quotes a line that lists the patterns, or asks for proof that an output names none: name `check:hygiene` instead.
