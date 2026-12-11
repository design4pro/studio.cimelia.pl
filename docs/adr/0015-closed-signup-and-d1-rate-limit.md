# Signup is closed behind a setting, and sign-in and signup are rate limited per visitor IP in D1

Signup was open: email and password, signed in at once, no email verification and no rate limit set, so anyone could fill the database (issue #130). We decided two things (issue #228).

1. **Strangers cannot sign up.** The email signup endpoint refuses a new account unless the Worker var `SIGNUP_OPEN` is exactly `true` (`app/server/auth-settings.ts`, Better Auth's `emailAndPassword.disableSignUp`). Closed is the default: `wrangler.jsonc` does not set the var, for production or for staging. Existing accounts sign in as before, and the signup page says signup is closed. Email signup is the only path that makes a user: no social provider is configured and no plugin creates users. Vitest (`vitest.config.ts`), e2e (`e2e/vite.config.ts`), `pnpm dev` (`vite.config.ts`) and the local smoke servers open it in their own config.
2. **Sign-in and signup are rate limited with Better Auth's limiter, stored in D1 and keyed on `cf-connecting-ip`.** `/sign-in/email` and `/sign-up/email` each allow 3 requests per visitor IP, counted until 10 seconds pass without an allowed one (an IPv6 visitor counts by /64). The counts live in the `rate_limit` table. The sign-in and signup forms call the auth handler on the server, so they pass the visitor's `cf-connecting-ip` on. Vitest and e2e switch the limiter off with `AUTH_RATE_LIMIT=off`, because they send every request from one address.

Unauthenticated OAuth client registration stays open, because MCP clients depend on it to connect. The limiter covers the two paths above only; Better Auth's own limits for every other auth endpoint, the OAuth ones included, are turned off.

To reopen signup, add a bot check (Cloudflare Turnstile) to the signup form and verify it on the server, then set `SIGNUP_OPEN` to `true` in `wrangler.jsonc` for the environment. The bot check is not built.

## Considered Options

- Email verification instead of closing signup: not chosen. It needs a mail service, and closing signup costs nothing and removes the open door (issue #130).
- Better Auth's default limiter: rejected. It counts in memory, so each Worker isolate has its own count.
- Keying on `X-Forwarded-For`, the library's default: rejected. A client can send that header; Cloudflare sets `cf-connecting-ip` itself.
- A Cloudflare rate limiting product: not chosen, to add no new paid service.
- Limiting every auth endpoint: not chosen. MCP clients call the OAuth endpoints, many users' clients can share one address, and every such request would write to D1.

## Consequences

- One new table, `rate_limit`; no existing table changes.
- A visitor behind a shared address (an office, a mobile carrier) shares one limit with the others there.
- Opening signup for a deployed environment is a change to `wrangler.jsonc`, which also needs the var in `e2e/wrangler.e2e.jsonc` when it goes into the top level (`test/wrangler-config.test.ts`), and a change to `test/auth-settings.test.ts`, which checks that no environment opens it.
