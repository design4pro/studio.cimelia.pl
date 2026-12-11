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

None yet. `docs/agents/README.md` says every result, rejected changes included, goes on one wiki page.
