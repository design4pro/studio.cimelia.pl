Deploy B of the studio domain switch (plan `docs/plans/studio-domain-switch.md` rev 4.2, §3.6). Config-only: the redirect and host code shipped in Deploy A.

## What B changes
- `wrangler.jsonc` vars (§3.6), nothing else in the config:
  - `BETTER_AUTH_URL`: `https://inventory.cimelia.pl` → `https://studio.cimelia.pl` (issuer, MCP resource and auth move to studio)
  - `AUTH_EXTRA_ORIGINS`: `https://studio.cimelia.pl` → `""`
  - `REDIRECT_HOSTS`: `""` → `inventory.cimelia.pl,cimelia-inventory.design4pro.workers.dev`
- Effect: `inventory.cimelia.pl` and `cimelia-inventory.design4pro.workers.dev` answer every Worker request with a 308 to the same path and query on studio, before auth or body checks run.
- `app/server/import/index.ts`: the import User-Agent names `https://studio.cimelia.pl` (test updated in `test/import-guard.test.ts`).
- Docs: `README.md` (live address, MCP commands, "first Disconnect the old entry" in the reconnect section), `CLAUDE.md` (studio is live), and the rollback comment in `wrangler.jsonc`.
- No migrations, no new bindings, no new secrets, and no change to `workers/app.ts` or `app/server/body-limit.ts`.

## Tests
- U20 probe in `test/probes-domain-switch.test.ts`: a no-`resource` refresh of an inventory-era grant, with the app's token hook, and the resulting userinfo status.
- Config cross-check in `test/wrangler-config.test.ts`: `REDIRECT_HOSTS` against `routes` and `workers_dev`, and `AUTH_EXTRA_ORIGINS` empty.
- Full suite on a clean `git archive` with `pnpm install --frozen-lockfile`: 43 files, 1549 passed, 1 skipped (1538 at `d2e339f`). Typecheck and build pass.

## Verification
- Verifier: two PASSes, the latest on `e8cf3ee` including a clean install.
- Security audit: OK with changes. The changes are applied.
- Deploy preflight: GO (`docs/deploy/2026-12-04-studio-deploy-b-preflight.md`). The built config differs from the live version only in the three vars above.

## Rollback
`pnpm --dir studio exec wrangler rollback 95636287-cbc0-4da1-97ec-fb1ecc55495a` (Deploy A plus the OAuth revoke fix). Never `86065bd5`.

## Release
- Merging does not deploy. The deploy (yes B3) needs its own yes, from the merge commit of this PR.
- After the deploy, the user's own connector steps follow (plan step 4.16): record the old connector failing, Disconnect the inventory-era Claude Code grant on studio, then `claude mcp remove cimelia` and `claude mcp add --transport http cimelia https://studio.cimelia.pl/mcp`, and approve once.

## Note: static assets
The Worker serves static files directly (`run_worker_first: false`). On inventory and workers.dev, `/favicon.ico` and the hashed `/assets/*` files answer 200 rather than a 308. Every app route, including `/`, gets the 308 (there is no HTML in the client build). Harmless, but the plan does not cover it; making inventory answer only with 308s would need `run_worker_first` and its own deploy.
