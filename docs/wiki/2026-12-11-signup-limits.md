# Closed signup, rate limits and per-user caps (2026-12-11)

Spec #130, tickets #228-#230, PR #232, merged into `develop` by the user on 2026-12-11 as `design4pro/studio.cimelia.pl@5f372b7`. Every claim about code below is as of that commit. The reasoning is in `docs/adr/0015-closed-signup-and-d1-rate-limit.md`; how the build went is in the [retro](../retro/2026-12-11-signup-limits.md).

## Signup

- On 2026-12-11 (`5f372b7`) the code closes signup in both staging and production builds: it opens only when the Worker var `SIGNUP_OPEN` is exactly `true`, and `wrangler.jsonc` sets it for neither.
- The same commit's deploy check (`.github/scripts/wrangler-config-check.mjs`) refuses a built config whose vars hold `SIGNUP_OPEN` or `AUTH_RATE_LIMIT`, whatever the value. Reopening signup therefore takes a code change, on purpose. ADR 0015 also asks for a bot check first; none was built.
- Deployment state on 2026-12-11, shortly after the merge: the staging deploy (run 48807083978) was still in progress, and `5f372b7` was not on `main`, so production signup was still open then.

## Rate limits

On 2026-12-11 (`5f372b7`, `app/server/auth-options.ts`) the limits are counted in D1 (table `rate_limit`, migration 0009), per visitor IP from `cf-connecting-ip`:

| Endpoint | Limit |
|---|---|
| `/sign-in/email` | 3 per 10 s |
| `/sign-up/email` | 3 per 10 s |
| `/change-password` | 3 per 10 s |
| `/change-email` | 3 per 10 s |
| `/oauth2/register` | 5 per 60 s |

Every other auth endpoint, OAuth token and authorize included, had no limit at that commit, because MCP clients can share one address. The registration limit goes beyond what #228 asked; security review prompted it.

## Per-user caps

- On 2026-12-11 (`5f372b7`, `app/lib/user-caps.ts`) one user can store 5,000 Items, 5,000 Beads, 100,000 Stock movements and 1,000 images.
- The caps are soft: concurrent requests can end a few over. Kept on purpose.
- At the image cap the whole record is refused, not only its photo. Kept on purpose.
- Images are counted by listing the user's prefix in R2, because there is no images table and counting rows misses objects no row names.

## Still owed

On 2026-12-11 the after-deploy check had not been done:

- Send a different forged `cf-connecting-ip` with each wrong sign-in on staging; the 4th should still be refused. That Cloudflare replaces a client-sent value was unverified.
- The 4th quick wrong sign-in is refused, and another network is not blocked.

## Update 2026-12-11: released to production

Later on 2026-12-11 the code went to production (`3e62167`, PR #236), which supersedes the "not on `main`" claim under Signup. The user ran the staging check first; the forged-header requests answered `403` rather than refusing only the 4th, and the "another network is not blocked" check was not reported. See the [production release](2026-12-11-signup-limits-production-release.md).

## Open follow-ups on 2026-12-11

- #233: a per-account sign-in limit, and limits on the other OAuth endpoints.
- #234: delete replaced images from R2, and clean codes in Stock import matching.
- #227: show Warps and the Cone Ending in the Design editor canvas (filed when #152 was closed).
