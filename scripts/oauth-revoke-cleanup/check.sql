-- One-time production check for leftover OAuth grants (plan docs/plans/oauth-revoke-tokens.md §3.10).
-- READ ONLY. Admin job across all users, run by the deployer with the user's yes:
--   wrangler d1 execute <db> --remote --file scripts/oauth-revoke-cleanup/check.sql
-- Run before the deploy and again after it. Keep both reconnected-pairs lists and merge them.
-- Statements end with a semicolon at the end of a line (test/connected-apps.test.ts C22 runs this file statement by statement).

-- 1. Clients that skip consent. Expected 0. If not 0, stop: the fix would lock them out (plan §3.10).
SELECT 'skip_consent_clients' AS check_name, count(*) AS n
FROM oauth_client WHERE skip_consent = 1;

-- 2. Plain leftovers, refresh tokens: no consent for the row's (user, client), or one more than 5 s newer.
SELECT 'leftover_refresh_tokens' AS check_name, count(*) AS n
FROM oauth_refresh_token r
WHERE r.user_id IS NOT NULL
  AND r.client_id NOT IN (SELECT client_id FROM oauth_client WHERE skip_consent = 1)
  AND NOT EXISTS (
    SELECT 1 FROM oauth_consent c
    WHERE c.user_id = r.user_id AND c.client_id = r.client_id
      AND c.created_at <= r.created_at + 5000);

-- 3. Plain leftovers, access tokens (opaque only, JWT access tokens have no rows).
SELECT 'leftover_access_tokens' AS check_name, count(*) AS n
FROM oauth_access_token r
WHERE r.user_id IS NOT NULL
  AND r.client_id NOT IN (SELECT client_id FROM oauth_client WHERE skip_consent = 1)
  AND NOT EXISTS (
    SELECT 1 FROM oauth_consent c
    WHERE c.user_id = r.user_id AND c.client_id = r.client_id
      AND c.created_at <= r.created_at + 5000);

-- 4. Reconnected pairs: a consent plus a token row (revoked rows included) created more than 5 s before it.
--    End each listed pair as a whole (its tokens and its consents), the way Settings → Disconnect does.
SELECT DISTINCT c.user_id, c.client_id
FROM oauth_consent c
WHERE EXISTS (
    SELECT 1 FROM oauth_refresh_token r
    WHERE r.user_id = c.user_id AND r.client_id = c.client_id AND r.created_at + 5000 < c.created_at)
  OR EXISTS (
    SELECT 1 FROM oauth_access_token a
    WHERE a.user_id = c.user_id AND a.client_id = c.client_id AND a.created_at + 5000 < c.created_at);

-- 5. Grants with no `resource` (opaque access tokens, still valid). These clients get 400 invalid_target after the fix.
SELECT client_id, count(*) AS n
FROM oauth_access_token
WHERE user_id IS NOT NULL AND expires_at > CAST(strftime('%s', 'now') AS INTEGER) * 1000
GROUP BY client_id;
