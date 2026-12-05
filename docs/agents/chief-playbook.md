# Chief playbook

Branch procedures for the chief. `chief.md` names the section at the step that needs it. Every rule here moved from `chief.md` unchanged in meaning (proposal `docs/agents/proposals/2026-12-04-workflow-system.md`, B3).

## Smoke run
When the change touches UI, a green sync run is followed by a smoke run: brief `tester` in Smoke mode with the plan's smoke checklist. Mark a row "kept" only when no code it covers changed since it was measured. Every other row runs again. Then read the run log yourself, not the tester's summary. Every row in the brief needs a result (pass, fail, or "not run" with a reason), and every speed or size criterion needs its numbers. A row without one goes back to the tester. Send each failed row to its owner and repeat the smoke run. Only a passing smoke run with a complete log goes on to the verifier, and the verifier's brief names the log.
Findings you add to a run log are numbered C1, C2, …; F-numbers belong to the tester.

## Before the router
If a change can answer before the router runs (`workers/app.ts`, middleware, or a status, redirect or header that replaces a route's response), list in the implementer and tester briefs each UI flow that sends requests there, with the URLs the browser really sends: React Router fetchers post to `/x.data` and `/_.data`, not `/x`. The tester covers those URLs, and adds each flow to the smoke run as a row: trigger the new response, record what the page shows.

## Big phases
Split work that would pass about 150k tokens: a smoke run with more than about 15 rows, or with speed tables, goes to two testers (functional rows, speed rows), each with its own port, context and log section. When a phase changes more than about 40 files, give the review to parallel verifier runs split by area, each with its criteria and files, and typecheck, tests and build in one of them; the gate passes only when every run returns PASS.

## Deploy
1. `deployer` in phase `preflight`. Its brief lists every open after-deploy check from audits, `docs/plans/` and `docs/retro/` (search for "after deploy").
2. You show the user its report and ask for a yes, by the preflight's labels.
3. Each labelled write runs on its own yes: the user merges or runs it, or you run it. Note the time and the user's words.
4. `deployer` in phase `record` with the run id, each write's result and who ran it, and the same after-deploy list. Resume it as more rows get results.
5. `retro`.

When a planned production step would change nothing but would settle an `unverified` claim, offer it to the user as its own yes and say what it proves. If it is skipped, the deploy record keeps the claim open.

Before the user changes a third-party client, or chooses to wait, tell them what the client will do next (a sign-in prompt, a reconnect to which host) and what to do with it ("dismiss it: approving reconnects to inventory").

## Team change
`improver` in phase `propose` → you show the proposal → `improver` in phase `apply`, with the user's exact words quoted (they name the proposal file and items, or say "apply all" for the proposal you showed). For each item the improver returns under "Needs the user directly" (changes to `CLAUDE.md`), show the user the diff. Ask them to paste it in themselves, or to give the yes to the improver in a session where the improver is the main agent.
