-- One-time production cleanup of plain leftover OAuth grants (plan docs/plans/oauth-revoke-tokens.md §3.10).
-- Deletes token rows that no consent covers: the same condition as connectedApps.sweep(), for every user.
-- Run only after check.sql, after each reconnected pair was ended, and with the user's yes:
--   wrangler d1 execute <db> --remote --file scripts/oauth-revoke-cleanup/sweep.sql
-- Access tokens first. Never touches oauth_client, oauth_consent or user rows.

DELETE FROM oauth_access_token
WHERE user_id IS NOT NULL
  AND client_id NOT IN (SELECT client_id FROM oauth_client WHERE skip_consent = 1)
  AND NOT EXISTS (
    SELECT 1 FROM oauth_consent c
    WHERE c.user_id = oauth_access_token.user_id AND c.client_id = oauth_access_token.client_id
      AND c.created_at <= oauth_access_token.created_at + 5000);

DELETE FROM oauth_refresh_token
WHERE user_id IS NOT NULL
  AND client_id NOT IN (SELECT client_id FROM oauth_client WHERE skip_consent = 1)
  AND NOT EXISTS (
    SELECT 1 FROM oauth_consent c
    WHERE c.user_id = oauth_refresh_token.user_id AND c.client_id = oauth_refresh_token.client_id
      AND c.created_at <= oauth_refresh_token.created_at + 5000);
