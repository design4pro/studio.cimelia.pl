# Signup is closed behind a setting, and sign-in and signup are rate limited per visitor IP in D1

Signup was open: email and password, signed in at once, no email verification and no rate limit set, so anyone could fill the database (issue #130). We decided two things (issue #228).

1. **Strangers cannot sign up.** The email signup endpoint refuses a new account unless the Worker var `SIGNUP_OPEN` is exactly `true` (`app/server/auth-settings.ts`, Better Auth's `emailAndPassword.disableSignUp`). Closed is the default: `wrangler.jsonc` does not set the var, for production or for staging. Existing accounts sign in as before, the signup page says signup is closed, and the sign-in page does not link to it. Email signup is the only path that makes a user: no social provider is configured and no plugin creates users. Vitest (`vitest.config.ts`), e2e (`e2e/vite.config.ts`), `pnpm dev` (`vite.config.ts`) and the local smoke servers open it in their own config.
2. **Sign-in and signup are rate limited with Better Auth's limiter, stored in D1 and keyed on `cf-connecting-ip`.** `/sign-in/email` and `/sign-up/email` each allow 3 requests per visitor IP, counted until 10 seconds pass without an allowed one (an IPv6 visitor counts by /64, `test/auth-rate-limit.test.ts`). `/change-password` and `/change-email`, which Better Auth limits the same way by default, keep that limit. The counts live in the `rate_limit` table. The sign-in and signup forms call the auth handler on the server, so they pass the visitor's `cf-connecting-ip` on. Vitest and e2e switch the limiter off with `AUTH_RATE_LIMIT=off`, because they send every request from one address.

Unauthenticated OAuth client registration stays open, because MCP clients depend on it to connect. Each call stores a client row, so `/oauth2/register` allows 5 requests per visitor IP, counted until a minute passes without an allowed one. The limiter covers the paths named here only; Better Auth's own limits for every other auth endpoint, the OAuth token and authorize endpoints included, are turned off.

To reopen signup, add a bot check (Cloudflare Turnstile) to the signup form and verify it on the server, then set `SIGNUP_OPEN` to `true` in `wrangler.jsonc` for the environment. The bot check is not built.

## Per-user caps

Issue #229 caps what one user can store: 5,000 **Items**, 5,000 **Beads**, 100,000 **Stock movements** and 1,000 images (`app/lib/user-caps.ts`). Two limits of the caps are kept on purpose.

- **They are soft under concurrent requests.** A cap is a count read before the write, so writes running at the same moment can pass the same count and end a few over it, as with the cap on **Designs**. The caps are there to bound abuse, and a few over does not change what an account can fill.
- **At the image cap the whole create is refused, not only the photo.** A new **Item** or **Bead** from a shop page, **Add to stock** of a **Bead** with a photo, a bought **Shopping list** row of such a **Bead** and a copy of a **Design** with a **Reference image** all create nothing. A record saved without the photo it was asked for would look like success and lose the photo unnoticed.

## Considered Options

- Email verification instead of closing signup: not chosen. It needs a mail service, and closing signup costs nothing and removes the open door (issue #130).
- Better Auth's default limiter: rejected. It counts in memory, so each Worker isolate has its own count.
- Keying on `X-Forwarded-For`, the library's default: rejected. Cloudflare appends to what the client sent, so its entries are not trustworthy; `CF-Connecting-IP` "provides the client IP address connecting to Cloudflare to the origin web server" ([Cloudflare HTTP headers](https://developers.cloudflare.com/fundamentals/reference/http-headers/)). **Unverified:** that Cloudflare replaces a `cf-connecting-ip` the client sends. That page does not say so, and a local test cannot show it; check it after deploy by sending a different forged value on each sign-in and seeing the 4th one refused.
- A Cloudflare rate limiting product: not chosen, to add no new paid service.
- Limiting every auth endpoint: not chosen. MCP clients call the OAuth token and authorize endpoints, many users' clients can share one address, and every such request would write to D1.

## Consequences

- One new table, `rate_limit`; no existing table changes.
- A visitor behind a shared address (an office, a mobile carrier) shares one limit with the others there. The same holds for MCP clients that register from one address: the 6th within a minute gets 429.
- The deploy refuses a built config whose vars hold `SIGNUP_OPEN` or `AUTH_RATE_LIMIT`, whatever their value (`.github/scripts/wrangler-config-check.mjs`).
- Opening signup for a deployed environment is a change to `wrangler.jsonc`, which also needs the var in `e2e/wrangler.e2e.jsonc` when it goes into the top level (`test/wrangler-config.test.ts`), a change to `test/auth-settings.test.ts`, which checks that no environment opens it, and taking `SIGNUP_OPEN` off the deploy's refused vars.
