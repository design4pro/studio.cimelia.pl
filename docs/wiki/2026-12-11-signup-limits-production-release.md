# Signup limits production release (2026-12-11)

On 2026-12-11 the user merged release PR #236 (head `81c1908`) into `main` as `design4pro/studio.cimelia.pl@3e62167`, and it deployed to production as Worker version `c34d6557-a9ab-485d-94b4-c24db0462162`. Closed signup, the D1 rate limit (migration 0009) and the per-user caps from [the build](2026-12-11-signup-limits.md) went live with it. Checks, evidence and rollback are in the [deploy record](../deploy/2026-12-11-signup-limits-production.md). The releaser run used about 112k tokens (Matt's figure).

## What was and was not verified

- On 2026-12-11, signed out on production (`3e62167`): `/signup` said signup was closed and the smoke checks passed.
- On 2026-12-11 production sign-in with an existing account was not verified. The rate limit and the caps were not exercised on production either.
- On 2026-12-11, before the merge, the user ran the staging check: signup answered `400 EMAIL_PASSWORD_SIGN_UP_DISABLED`, and four wrong sign-ins answered `401, 401, 401, 429`.

## Forged `cf-connecting-ip` got 403

On 2026-12-11, four staging sign-ins with a client-set `cf-connecting-ip` header each answered `403`. The forged values did not get a sign-in attempt past the limit, but which layer sent the 403 was not established. ADR 0015 still marked the header replacement as unverified at `3e62167`. A comment on #233 records this. Matt's go message to the user in session `5078598b` read the 403 as proof that a fake header cannot get around the limit, which is more than the check showed.

## Recurring problem: Cloudflare Access blocks agents from staging

On 2026-12-11 the release preflight (session `5078598b`) came back NO-GO with nothing failed: staging sits behind Cloudflare Access, so the signed-in checks needed the user's browser.

What worked that day: Matt gave the user one script to paste into the browser console, with a table of the expected output per line and the result that should stop the release. The user pasted the console output back, and Matt gave the merge command in the next message.

## The release head moved after the preflight

On 2026-12-11 the preflight looked at head `0a83238`. PRs #237 and #238, from another session, landed on `develop` before the merge and moved the release PR to `81c1908`. Re-checking the head before handing over the merge command caught it: the added commits held agent scripts, docs and `.gitignore` lines, so the staging results still applied, and the command pinned `--match-head-commit 81c1908...`. Earlier case of the same problem: [stale preflights](2026-12-10-release-unblock.md#rules-and-cautions).
