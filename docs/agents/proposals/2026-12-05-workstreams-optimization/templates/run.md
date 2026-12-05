# <slug>: run record

<!-- Candidate for docs/agents/templates/run.md (item R1). Written by .claude/hooks/run-ledger.py, never by hand: agents append nothing here. Lives at docs/runs/<slug>/run.md (git-ignored; see item R1). -->

- Plan: `docs/plans/<slug>.md` rev <n> | none
- Opened: <UTC time of the first brief>
- Tier: <from the first brief's `Tier:` line>
- Loops: <n>/3 (verifier starts since the last PASS; the brief gate blocks a 4th without `Loop override:`)
- Last verdict: PASS | FAIL | none, review point <sha or stash sha>
- Stage: planning | building | verifying | blocked | passed | deploying | done (from the last brief's agent and verdict)
- Waiting on user: <none | the `Waiting:` line of the chief's last brief, or the open item the retro names>

## Runs (append only)
| # | UTC start | Agent | Loop | Brief | Return | Tokens | Verdict |
|---|---|---|---|---|---|---|---|
| 01 | 13:50 | deployer | – | `01-deployer.brief.md` | `01-deployer.return.md` | 79,908 | – |
| 02 | 13:53 | verifier | 1 | `02-verifier.brief.md` | `02-verifier.return.md` | 90,574 | FAIL |

## Findings (append only; ids F<loop>.<k>)
| Id | Severity | Where | Finding (first line) | Decision (from the next verifier brief's `Open:` line) |
|---|---|---|---|---|
| F1.1 | major | docs/deploy/...:12 | F1 "not a blocker" has no cited decision | fix |
