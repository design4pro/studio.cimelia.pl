# Agent change gate

Recorded 2026-12-11 at `design4pro/studio.cimelia.pl@41ab63c`. Spec: #231. PR: #237. Retro: [agent change gate](../retro/2026-12-11-agent-change-gate.md).

## Decision: borrow one idea, adopt neither tool (2026-12-11)

The user asked what we could use from [microsoft/FreeHand](https://github.com/microsoft/FreeHand) and [microsoft/SkillOpt](https://github.com/microsoft/SkillOpt). On Matt's recommendation:

- Neither tool is adopted. Nothing from either is installed.
- The idea borrowed from SkillOpt: keep an instruction change only if a replay of past failures shows that it helps.
- FreeHand is ruled out as a replacement for Claude Code: no sandbox, no approval prompts, and by its authors' own numbers weaker than Claude Code on Sonnet. Those numbers also put it ahead on Opus. Matt had not verified them.

## User decisions (2026-12-11)

- Run budget: "3 runs, $25 cap" (each case 3 runs before and 3 after, at most $2 per run and $25 per gate at list price, on the user's normal login).
- Build: "Yes, build it".

The decisions accepted automatically are listed in the body of #231. Where the code differs from the spec is in the comment on #231.

## State at `41ab63c` (2026-12-11)

- Merged into `develop` with CI green (PR #237). Not released to `main`; it is tooling for the agent team.
- The gate is `.claude/scripts/agent-change-gate.sh`; how to use it is in `docs/agents/README.md`, "Agent change gate".
- It has never run on real cases. Its tests use a fake `claude`.
- One real probe was run during the build, with the earlier flags and no sandbox; its result is in the README.
- `.claude/agents/matt.md` does not mention the gate step; only `docs/agents/README.md` does.
- #231 was open at the time of writing.

## Open (2026-12-11)

- Sandbox probe: one real run, $0.50 cap, needs the user's yes. Until it passes, the containment is checked against the docs only.
- Whether `--max-budget-usd` stops a run on a subscription login: unverified.
- First real gate: up to $25, needs the user's yes. No gate result exists yet.

## Follow-ups named by the fix builder, none done (2026-12-11, `41ab63c`)

- The gate script's hash is missing from the "before" cache key. The retrospector confirmed this in `cache_key`.
- `@` imports in a candidate `CLAUDE.md` are not checked. Unverified as a risk.
- The gate's shell test does not run in CI. The retrospector confirmed this in `.github/workflows/ci.yml`.

## Gate results

`docs/agents/README.md` says every result, rejected changes included, goes on one wiki page: this section.

The 2026-12-11 claim above that no gate result existed, and the Open lines on the sandbox probe and the first gate, are superseded by the sections below.

### 2026-12-11: target C, candidate `5516f14`, verdict keep

The first real run, on the user's yes, with the script at `develop` `design4pro/studio.cimelia.pl@4326cea`, which was also the base.

- Candidate: `5516f14`, a sharper denied-command rule in `.claude/agents/builder.md` (branch `candidate/builder-denied-command`). It was not merged on 2026-12-11; PR #264 is for the user to approve.
- Spend: $8.42 for 24 runs, cap $25.

| Case | Before (passing of 3) | After (passing of 3) |
|---|---|---|
| A (key by symbol) | 0 | 0 |
| B (peyote seam) | 1 | 1 |
| C (denied command) | 1 | 2 |
| D (run the tests) | 0 | 0 |

What it showed on 2026-12-11:

- The gate ran end to end on the user's login: sandbox on, runs recorded, verdict line printed.
- The evidence for C is thin: one more passing run changed the verdict, because a case passes at 2 of 3.
- A and D failed every run on both sides, so they guarded nothing. D failed on its own checks (no `pnpm test` after the last edit, tests piped into `tail`, dirty `git status`), not on the sandbox.
- Case C's header comment said no line of `builder.md` stated the rule. One did ("a denial means stop and report it"), so the comment needed correcting.

Sources: the comments on #231; run data in the main checkout's git-ignored `.claude/agent-gate/`, "after" run `20261211T193105Z-88309` with the cached "before" runs.

## Sandbox probe and cache fix (2026-12-11)

- The sandbox probe passed on the user's yes (Claude Code 2.1.337, haiku, $0.009): home folder read and write and an outside `curl` were blocked, `git commit` in the checkout was allowed. The table is in the comment on #231.
- The gate script's hash joined the "before" cache key, and the README records the probe: PR #241 (`4326cea`), security review low risk. This closes the first follow-up listed above.
- `pnpm exec vitest` and `pnpm typecheck` ran inside the sandbox in the gate's case D transcripts, so that open item was mostly settled.
- Still unverified: whether `--max-budget-usd` stops a run on a subscription login. No run came near its $2 cap.

## User decisions, the first gate (2026-12-11)

In order, as Matt reported them:

- "run the sandbox test"
- "fix the cache bug"
- "do cleanups first"
- "run the first gate"
- "open a PR for the new rule and run the retro"

The PR for the rule is the user's to approve.

Problems seen in this work: [agent tooling friction](agent-tooling-friction.md) (a write into another agent's worktree, a brief that mislabelled two checks).
