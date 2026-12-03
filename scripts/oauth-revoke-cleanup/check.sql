-- One-time production check for leftover OAuth grants (plan docs/plans/oauth-revoke-tokens.md §3.10).
-- READ ONLY. Admin job across all users, run by the deployer with the user's yes.
--
-- HOW TO RUN: one statement at a time, never the whole file.
--   pnpm --dir studio exec wrangler d1 execute cimelia-inventory --remote --json --command "<one statement>"
-- Copy the statement under each "check N of 5" label (from SELECT to its semicolon) into the quotes.
-- Each statement stands on its own: none depends on an earlier one, so any order works.
-- The statements hold no double quotes, $ or backticks, so they paste safely between double quotes.
-- Each output must show the result rows (check 4: the pairs table, even when empty). If the output shows
-- only totals and no rows, stop and report.
--
-- Do NOT use --file with --remote. In wrangler 4.170.0 `--remote --file` goes through D1's import API:
-- it starts at once with no question when there is no terminal or --json is given, the database cannot
-- serve queries while it runs, and it prints only totals, never the SELECT rows.
-- `--local --file` does print rows, so a local rehearsal hides this.
--
-- Run before the deploy and again after it. Keep both reconnected-pairs lists (check 4) and merge them.
-- Statements end with a semicolon at the end of a line (test/connected-apps.test.ts C22 runs this file statement by statement).

-- check 1 of 5: Clients that skip consent. Expected 0. If not 0, stop: the fix would lock them out (plan §3.10).
SELECT 'skip_consent_clients' AS check_name, count(*) AS n
FROM oauth_client WHERE skip_consent = 1;

-- check 2 of 5: Plain leftovers, refresh tokens: no consent for the row's (user, client), or one more than 5 s newer.
SELECT 'leftover_refresh_tokens' AS check_name, count(*) AS n
FROM oauth_refresh_token r
WHERE r.user_id IS NOT NULL
  AND r.client_id NOT IN (SELECT client_id FROM oauth_client WHERE skip_consent = 1)
  AND NOT EXISTS (
    SELECT 1 FROM oauth_consent c
    WHERE c.user_id = r.user_id AND c.client_id = r.client_id
      AND c.created_at <= r.created_at + 5000);

-- check 3 of 5: Plain leftovers, access tokens (opaque only, JWT access tokens have no rows).
SELECT 'leftover_access_tokens' AS check_name, count(*) AS n
FROM oauth_access_token r
WHERE r.user_id IS NOT NULL
  AND r.client_id NOT IN (SELECT client_id FROM oauth_client WHERE skip_consent = 1)
  AND NOT EXISTS (
    SELECT 1 FROM oauth_consent c
    WHERE c.user_id = r.user_id AND c.client_id = r.client_id
      AND c.created_at <= r.created_at + 5000);

-- check 4 of 5: Reconnected pairs: a consent plus a token row (revoked rows included) created more than 5 s before it.
--    End each listed pair as a whole (its tokens and its consents), the way Settings → Disconnect does.
--    The three deletes are in sweep.sql's header (END ONE RECONNECTED PAIR). End every pair before sweep.sql delete 1 of 2.
SELECT DISTINCT c.user_id, c.client_id
FROM oauth_consent c
WHERE EXISTS (
    SELECT 1 FROM oauth_refresh_token r
    WHERE r.user_id = c.user_id AND r.client_id = c.client_id AND r.created_at + 5000 < c.created_at)
  OR EXISTS (
    SELECT 1 FROM oauth_access_token a
    WHERE a.user_id = c.user_id AND a.client_id = c.client_id AND a.created_at + 5000 < c.created_at);

-- check 5 of 5: Grants with no `resource` (opaque access tokens, still valid). These clients get 400 invalid_target after the fix.
SELECT client_id, count(*) AS n
FROM oauth_access_token
WHERE user_id IS NOT NULL AND expires_at > CAST(strftime('%s', 'now') AS INTEGER) * 1000
GROUP BY client_id;
