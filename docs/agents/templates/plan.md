# <Title>

<!-- Template for docs/plans/<slug>.md (item P1 of docs/agents/proposals/2026-12-05-workstreams-optimization.md). The planner copies it; `python3 -I docs/agents/tools/plan_lint.py <plan>` checks the shape. A plan split per sub-phase becomes an index: Status, `## Parts` (one row per part file) and `## 1. Goal`. A companion file that is not a plan (a rewrite list, an audit, research) ends its name in `-appendix`, `-research` or `-probes`, so plan_lint.py skips it. -->

Status: rev <n> (<yyyy-mm-dd>). <one line: what is done, what is next>. At most 5 lines above `## 1. Goal`.

## 1. Goal
<1 to 3 sentences: the user outcome.>

## 2. Scope
- In: …
- Out (non-goals): …

## 3. Design
<Modules and interfaces, data model, routes, MCP tools, i18n keys. Subsections keep their numbers across revisions.>

### 3.N Who writes where
<!-- Required when any step writes outside the main checkout (a worktree, a source folder, the brand folder). plan_lint.py reads this table. One row per writer, the retro and the verifier's notes included. -->
| Step | Writer | Tree | Path | Reaches the repo by |
|---|---|---|---|---|
| 4.1 | implementer | main checkout | `app/server/...` | commit on the task branch |

## 4. Steps
<Ordered; each names its files, its owner, its check ids (`docs/agents/checks.md`) and whether it can run in parallel.>

## 5. Acceptance criteria
<AC-1 … Ids are never renumbered. Each names the step that delivers it. `after deploy` marks what only production shows. A change to an AC after the first verifier loop cites the decision (who, date) in §8.>

## 6. Tests
<Cases with their files; the smoke checklist file and its rows.>

## 7. Risks and assumptions
<Each runtime or tool behaviour the design relies on: probe (test or quote) or `unverified` with its `docs/plans/probes.md` id (T-n, for example T12) or this plan's U-n (U1).>

## 8. Open questions and decisions

## Revision notes
<Newest first. Briefs never cite this section.>
