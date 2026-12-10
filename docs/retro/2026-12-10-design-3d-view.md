# Retro: Design 3D view build (2026-12-10)

Session `3d87ca1f`, spec #201, tickets #202-#213, PR #221, merged into `develop` as `3f5dcc2` (14:26 UTC). Times below are UTC.

## What happened

- Route: glossarist prep, grilling (auto-accept), spec, 12 tickets, builders in worktrees, an integrator after each, translator, stylist, two reviewers, one fix builder, PR.
- A 5-hour usage limit stopped the #207 builder; `SendMessage` after the reset resumed it and it committed.
- Auto mode denied that builder's `git merge` of the integration branch. The user answered "Yes, merge #207" at 13:02, 65 minutes after Matt first asked.
- Local e2e failed under load from other projects: 95 passed after 20.3 minutes with many failures at load about 186, then 116 failed and 114 passed (108 timeouts, 17 minutes). The user answered "Yes, use CI" at 14:18; CI was green on all four shards.
- The spec reviewer caught a gap at the back seam of the peyote Worn ring that a unit test had pinned.

Largest agent runs by `subagent_tokens`: T1 builder 177k, #203 builder 174k, fix builder 172k, stylist 165k, #210 builder 158k, #207 builder 152k. Reviewers: 81k and 74k.

## Candidates, by severity

### 1. #207 reached `develop` without either review

Category: coding standards / process (`.claude/agents/matt.md`).

Evidence: the only reviewer runs (12:30-12:31) covered `04ea4e2..7f0cb7a`; the spec reviewer's first finding was "The coarser mesh is not built (#207)". `e7e60c0` (5 files, 101 lines added, GL buffer sharing in `app/lib/beading/bead-gl.client.ts`) was merged afterwards as `dbc0f21`, and no reviewer ran again. It is on `develop` in `3f5dcc2`.

Proposed change, `.claude/agents/matt.md`, append to Close-out step 2:

> Start them once every ticket in the PR is merged. A ticket that lands after the review gets both reviewers again, with the tip they last saw as the fixed point.

Also offered once, now: run `standards-reviewer` and `spec-reviewer` on `git show e7e60c0` and `git show dbc0f21` before the release to `main`.

### 2. `builder.md` both orders and forbids a merge

Category: contradiction in steering.

Evidence: `.claude/agents/builder.md:23` says "Merge the integration tip into your branch before you report done"; line 39 says "pushes and merges are Matt's. Never push or merge." The #207 brief also said "Commit on your branch, no push or merge". The builder followed line 23 at 11:50 and auto mode denied `git merge --no-edit claude/bracelet-3d-view-e08120` ("Destructive or Unwanted Actions"). That the conflicting text caused the denial is an inference; builders #206 and #208 made the same merge without one.

Proposed change, `.claude/agents/builder.md`:

- Line 23, replace "Merge the integration tip into your branch before you report done." with: "The `integrator` merges your branch; report the base commit you built on."
- Line 39 stays.

The `integrator` already resolves conflicts and runs the checks on the merged tree, so the builder's merge adds nothing it can't do.

### 3. A subagent cannot wait for a long check, so full e2e never finishes inside one

Category: tool economy.

Evidence: both integrators asked to run full e2e handed back early. Each ended its turn to wait on a background run, and the harness sent `[handback-send-enforce] Your report has not been delivered. Call SubagentHandback ... now` (agent `a2d163a9`, 11:52, 12 seconds after starting e2e; agent `a3342141`, 13:15, though its brief said "do not hand back before it finishes"). A foreground command was also moved to the background after 180 s (`a3342141`, 12:52). Matt then ran e2e again himself. `integrator.md` step 3 does not list e2e; the briefs added it. Builders #207, #209 and #210 sent repeated "waiting on its own background work" notices despite `builder.md:18`.

Proposed change, `.claude/agents/matt.md`, append to Close-out step 1:

> Full `pnpm test:e2e` is yours: a subagent that ends its turn to wait for a background run is made to hand back, and the run is lost. Brief an `integrator` for lint, typecheck, unit tests and build, then run e2e yourself.

### 4. Nothing stops a local e2e run that load has already doomed

Category: automated check.

Evidence: the two runs above cost about 37 minutes and proved nothing. `.claude/agents/builder.md:44` has the "above load 30" rule, but only builders read it. `playwright.config.ts` has no load check. The same problem is recorded on 2026-12-07 and three times on 2026-12-09 (`docs/wiki/ci-and-test-failures.md`).

Proposed change, new file `e2e/load-gate.ts`:

```ts
import { loadavg } from "node:os";

/** A local run above load 30 fails on timeouts, not on the code. CI runs the suite either way. */
export default function loadGate() {
	const load = loadavg()[0];
	if (process.env.CI || process.env.E2E_ANY_LOAD || load <= 30) return;
	throw new Error(`Load average ${Math.round(load)} is above 30: run e2e later or let CI run it (E2E_ANY_LOAD=1 overrides).`);
}
```

and in `playwright.config.ts`, inside `defineConfig`: `globalSetup: "./e2e/load-gate.ts",`

Unverified: that `globalSetup` runs early enough to save the dev-server start (Context7 quota was exhausted). The builder checks it. Neither file is on List L.

### 5. The lint warning baseline is prose, and `develop` is already past it

Category: automated check.

Evidence: `pnpm lint:count` on 2026-12-10 at `3f5dcc2`: "Found 133 warnings." `CLAUDE.md` says 132. The extra one is `noDangerouslySetInnerHtml` at `app/components/sidebar-default.tsx:20` (`biome lint` on that file reports exactly that one; the file arrived with `3b71027`, PR #215). Neither parent of the merge was linted to prove nothing else moved. CI runs `pnpm lint` (`.github/workflows/ci.yml:47`), which passes on any number of warnings.

Proposed change, two parts:

1. `app/components/sidebar-default.tsx`, above the `return` on line 20: `// biome-ignore lint/security/noDangerouslySetInnerHtml: a constant script, no user input` (the builder confirms the placement silences it).
2. `.github/workflows/ci.yml`, after the Lint step (List L, so the user merges):

```yaml
      # The warning count may fall, never rise. Lower the number here and in CLAUDE.md when it does.
      - name: Lint warning baseline
        run: |
          count=$(pnpm exec biome check . --reporter=summary 2>&1 | sed -nE 's/^Found ([0-9]+) warnings?\.$/\1/p')
          if [ -z "$count" ] || [ "$count" -gt 132 ]; then
            echo "::error::Biome warnings: ${count:-unknown}, baseline 132"
            exit 1
          fi
```

### 6. A test pinned the output of the code, so the peyote seam gap passed

Category: coding standard (judgement). Low: the spec reviewer caught it.

Evidence: spec #201 asks for "first and last rows one row pitch apart across the seam". At `7f0cb7a` the seam test (`test/design-3d.test.ts:308-316`) covered loom only, and line 305 expected the peyote radius with the extra half bead. Fixed in `4874f8f`.

Proposed change, `CODING_STANDARDS.md`, Tests:

> - A geometry rule the spec states for several Stitches gets a case per Stitch, with the expected value worked out from the spec's words, not read off the layout code. An expectation copied from the output keeps the bug: the peyote Worn ring passed with a half-bead gap.

## Noted, no change proposed

- Usage limit: resuming the same agent with `SendMessage` worked.
- 24 "gave no verdict" refusals from the rtk hook across the other subagents' logs, plus 3 worktree-isolation refusals. Already recorded in `docs/wiki/agent-tooling-friction.md`; the hook is the user's.
- Six runs passed 150k tokens, as in earlier builds.
- The screenshot boxes on #206 and #212 were closed with the pictures not attached to PR #221 (Matt's brief to the closing integrator says so).

## Open questions

1. Should CI be the standing e2e gate when local load is above 30? Recommended: yes, since `develop` requires `check`, which includes all four e2e shards. It changes "Done = ... `pnpm test:e2e` pass" in `CLAUDE.md`, so it is the user's edit: "Done = `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm test:e2e` pass; above load 30, the PR's CI e2e shards stand in for the local e2e run."
2. Review #207 after the fact? Recommended: yes, before the release to `main`.
