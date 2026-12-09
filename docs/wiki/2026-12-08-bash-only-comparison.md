# Bash-only versus standard tools (2026-12-08)

On 2026-12-08 the user asked whether Philipp Schmid's approach ([code mode](https://www.philschmid.de/code-mode), [superhuman bash](https://www.philschmid.de/superhuman-bash)) saves tokens here without losing quality. The test left that open: no end-to-end or code-quality comparison exists.

## Test

On 2026-12-08, at `design4pro/studio.cimelia.pl@5c848d6`, general-purpose agents on Sonnet each did the same part of issue [#119](https://github.com/design4pro/studio.cimelia.pl/issues/119): Bead names and codes refuse control characters. One run per setup (standard tools once, Bash only twice). The issue listed that part under "To decide" when read on 2026-12-08.

Sources, outside the repo: the transcripts of Claude session `94c34c8c-cd58-45da-b10d-64ee4ded4f34`, subagents `af54f1dde2d9706c5` (standard), `a60a241e2c63640ad` (Bash run 1) and `a51b40fa89bfb69f0` (Bash run 2). The lead measured them; the token, cost, call and tool-output figures below were recomputed from the transcripts the same day and matched.

## Up to the first edit (2026-12-08)

| | Standard | Bash run 1 | Bash run 2 |
|---|---|---|---|
| Model calls | 8 | 11 | 10 |
| Tool output, characters | 178k | 76k | 71k |
| Total tokens | 816k | 978k | 913k |
| Cache-weighted cost estimate | 272k | 263k | 210k |

The cost estimate is input + 1.25 x cache write + 0.1 x cache read + 5 x output.

## How the runs ended (2026-12-08)

- The standard run finished: 14 calls, 1.83M tokens, 221 s. Its agent reported 4219 tests passing and 0 lint errors; the lead did not rerun them and nobody reviewed the change.
- Its change was left uncommitted on `experiment/119-standard`, and the lead judged it not fit to ship as is: at `5c848d6` Design text drops control characters (`cleanText`) while the change refuses them, so by the lead's reading a shop name with an inner tab would fail import.
- Both Bash runs stopped when worktree isolation refused the `python3` heredoc edit script as "too complex to verify that it stays inside the worktree"; in run 2, as the lead reported, although the script started no other program. See [agent tooling friction](agent-tooling-friction.md).
- The lead's brief to the agents wrongly said the repo already refused control characters.
- The general-purpose agents started at about 58.5k tokens. Over the standard run's 14 calls that is about 45% of its total. See [subagent starting context](2026-12-08-subagent-starting-context.md).

## Lead's recommendation (2026-12-08, not decided by the user)

Keep Read and Edit for changes, chain Bash for exploring, put recurring checks in a committed script, and do not loosen the worktree guard.
