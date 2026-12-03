-- One-time production cleanup of plain leftover OAuth grants (plan docs/plans/oauth-revoke-tokens.md §3.10).
-- Deletes token rows that no consent covers: the same condition as connectedApps.sweep(), for every user.
--
-- ORDER, with the user's yes for each remote step:
--   1. check.sql (each statement on its own, see its header), before and after the deploy.
--   2. End every reconnected pair from check 4 first (Settings -> Disconnect, or the three revoke() deletes).
--   3. Only then run this file:
--        wrangler d1 execute <db> --remote --file scripts/oauth-revoke-cleanup/sweep.sql
--   4. check.sql again: checks 2 and 3 at 0, check 4 empty.
-- Never run this file before step 2: it deletes the old token rows that are the only sign of a
-- reconnected pair, and check.sql can then no longer list that pair, so its leftover family stays alive.
--
-- `--remote --file` goes through D1's import API (wrangler 4.170.0): it warns and asks to confirm in a
-- terminal, prints only totals, and the database cannot serve queries while it runs (briefly, for these
-- two statements).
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
