# Retro: closed signup, rate limit and per-user caps (2026-12-11)

Session `5078598b`, spec #130, tickets #228-#230, PR #232, merged into `develop` by the user as `5f372b7`. Times below are UTC, from the session logs. Log references name the agent run.

## What happened

- Route: triager (#152 closed, #227 filed), the user accepted the recommendations on #130, slicer published #228-#230, the user said implement. Three parallel builders, integrator, translator and stylist in parallel, standards and spec reviewers, warden, one fix builder, PR.
- The reviews earned their cost. The spec reviewer and warden found that `"**": false` had switched off the auth library's limits on client registration and password change; warden found that the deploy check did not refuse `SIGNUP_OPEN`. Both were fixed before the PR, the second as a deterministic check.
- Local runs fought machine load of up to 221 on 16 cores. Unit timeouts were rerun alone and passed; the full e2e suite never ran locally. All 7 CI checks passed (as Matt reported).

Agent runs by tokens (from Matt's brief): #228 builder 266k, #229 builder 229k, fix builder 202k, #230 builder 165k, stylist 131k, triager 113k, warden 112k, spec reviewer 99k, standards reviewer 96k, translator 58k, integrator 53k, slicer 37k.

## Candidates, by severity

### 1. One `pnpm test` run is enough to overload the machine

Category: automated check / config.

Evidence: fix builder log, `uptime` 5.05 at 14:08:17; it started `pnpm test` at 14:08:19; load 154.87 at 14:12:19, and the e2e load gate (limit 30) refused the run it tried next. #230 builder: load 18.7 at 12:49:10, full `pnpm test` from 12:49:12, 219.31 at 12:55:59 (two other builders were running single test files then). `sysctl -n hw.ncpu` gives 16. `vitest.config.ts` sets no worker limit. Results: timeouts in the #228 and #230 builders' runs and in two of the integrator's three full runs, and CI as the first full e2e run. Other processes on the machine were not measured. Earlier retros put such load on other projects (`docs/wiki/ci-and-test-failures.md`); these readings show the repo's own suite can cause it alone.

Proposed change, `vitest.config.ts`, inside `test:` (List L, so the user merges):

```ts
      // An uncapped local run took a 16-core machine from load 5 to 155, which times out other runs and trips the e2e gate.
      maxWorkers: process.env.CI ? undefined : 4,
```

Unverified: that the Workers pool honours `maxWorkers` in this Vitest version (the Context7 quota was exhausted), and that 4 is the best number. The builder runs the suite before and after and reports peak load and duration.

### 2. The rtk hook still gets Bash calls refused in auto mode

Category: tool economy.

Evidence: 14 "gave no verdict" refusals in this session's logs: #228 builder 3, #229 builder 3, triager 3, lead 2, spec reviewer 2, fix builder 1. The retrospector hit one more (`ls`). No hand-back mentioned them, though `CLAUDE.md` says a denial means stop and report. `.claude/agents/builder.md:38` already tells builders how to avoid it, and builders were refused 7 times anyway, so more prose will not fix it. Recorded in most sessions since 2026-12-06 (`docs/wiki/agent-tooling-friction.md`).

Proposed change, the user's own settings (no agent edits them):

> Remove the rtk `PreToolUse` hook on Bash from your user-level Claude Code settings, or run this repo outside auto mode.

### 3. Turning a library's defaults off removed protection nobody listed

Category: coding standard (judgement).

Evidence: #228 added `"**": false` to the auth rate limit rules (`9935c05`, `app/server/auth-options.ts`), with a test asserting it. That also dropped the library's limits on `/oauth2/register`, `/change-password` and `/change-email` (warden finding 1, spec reviewer finding b1). The builder reported "other auth endpoints (OAuth token, register etc.) are explicitly off" as a departure; the standards reviewer did not raise it. Fixed in `8902239`.

Proposed change, `CODING_STANDARDS.md`, Data and security:

> - An option that turns a library's defaults off (a `**` rule, a bare `false`) lists each default it removes, read from the installed source, and keeps each one or says why not. `"**": false`, meant to spare MCP calls, also removed the limits on client registration and password change.

### 4. The security fix went to the PR without a second look

Category: process (`.claude/agents/matt.md`).

Evidence: the fix builder handed back at 14:12:50 with six commits (`8902239`..`c1005b4`): new auth rate limit rules, a changed deploy check and a changed sign-in page. Matt pushed at 14:13:17. Warden, the reviewers and the stylist last saw `61dbe99`. Close-out step 4 sends only `translator` back. No defect is known to have followed.

Proposed change, `.claude/agents/matt.md`, append to Close-out step 4:

> When the fix changes auth, rate limits, a deploy check or a query on user data, resume `warden` with the tip it last saw as the fixed point before the PR.

### 5. Builders override the e2e load gate

Category: contradiction between a check and the agents' rules.

Evidence: the gate's message offers `E2E_ANY_LOAD=1`. The #228 builder set it at 13:08 (4 timeouts, then 6 passed with one worker); the #229 builder set it at 13:20 and was still on e2e at 13:31, ending with one failure it could not confirm (the integrator later saw that test pass). The #230 and fix builders left it unset and reported e2e as not run.

Proposed change, `.claude/agents/builder.md`, replace the paragraph starting "Run `uptime` before a full" with:

> Run `uptime` before a full `pnpm test` or `pnpm test:e2e`. Above load 30, run only the unit files the diff touches, leave `E2E_ANY_LOAD` unset, say in the hand-off that CI does the full run and e2e, and never report load timeouts as code failures.

### 6. Library docs are unavailable: Context7 quota exhausted

Category: information access.

Evidence: "Monthly quota exceeded" in the #229 builder log at 12:54 and again in this retro; the 2026-12-10 Design 3D view retro hit it too.

Proposed change, the user's own (it needs a key):

> Add a Context7 API key to the Context7 connector (https://context7.com/dashboard).

### 7. Builders read the whole translation file

Category: navigation / tool economy. Low.

Evidence: the #229 builder read `app/locales/en/translation.ts` whole, 69,000 characters in one result, and was compacted twice in 531 tool calls.

Proposed change, `.claude/agents/builder.md`, Repo rules:

> - `app/locales/*/translation.ts` is very long: `Grep` for the key's section, then `Read` only that range.

## Noted, no change proposed

- `matt.md` Close-out step 1 gives Matt the full e2e run. He left it to CI, which passed, and said so in the PR.
- The fix builder's limit on client registration goes beyond #228 and touches auth design; Matt reported it after opening the PR, and the user merged it.
- Translator and stylist committed in one shared worktree at the same time; nothing clashed.

## Open questions

1. Should CI be the standing e2e gate when local load is above 30? Still open from the 2026-12-10 retro. Recommended: yes. It is the user's `CLAUDE.md` edit: "Done = `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm test:e2e` pass; above load 30, the PR's CI e2e shards stand in for the local e2e run."
2. Release to `main` before the staging check? Recommended: no. First send a different forged `cf-connecting-ip` with each wrong sign-in on staging and see the 4th refused; until then the rate limit's key is unverified.
