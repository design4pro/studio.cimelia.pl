-- One-time production cleanup of plain leftover OAuth grants (plan docs/plans/oauth-revoke-tokens.md §3.10).
-- WRITES. Admin job across all users, run by the deployer. Before each DELETE, show the user the full
-- statement and get its own yes in chat. One yes covers one DELETE, never a group.
-- Its two DELETEs remove token rows that no consent covers: the same condition as connectedApps.sweep(),
-- for every user. Never touches oauth_client or user rows. Only the pair deletes below touch oauth_consent.
--
-- ORDER:
--   1. check.sql before and after the deploy (each statement on its own, see its header). Merge both check 4 lists.
--   2. End every reconnected pair from check 4 (END ONE RECONNECTED PAIR below, or Settings -> Disconnect
--      when the pair is the user's own).
--   3. Only then delete 1 of 2, then delete 2 of 2.
--   4. check.sql again: checks 2 and 3 at 0, check 4 empty.
-- Never run delete 1 or 2 before step 2: they delete the old token rows that are the only sign of a
-- reconnected pair, so check.sql can then no longer list that pair, and its leftover family stays alive.
--
-- HOW TO RUN: one DELETE at a time, never the whole file.
--   pnpm --dir studio exec wrangler d1 execute cimelia-inventory --remote --json --command "<one statement>"
-- Copy the statement under each "delete N of 2" label (from DELETE to its semicolon) into the quotes.
-- Access tokens first (delete 1 of 2).
-- The statements hold no double quotes, $ or backticks, so they paste safely between double quotes.
-- After each command, report its change count (changes in the output's meta) before running the next.
-- If an output shows no `changes` value in its meta, stop and report.
-- If a DELETE fails, stop and report. Running the deletes again from the first one is safe: each only
-- removes rows that should go.
-- That this command prints a change count is unverified (plan R25): in wrangler 4.170.0
-- `--remote --command` sends the statement to D1's query API and prints its answer as is, and locally
-- meta holds only duration. That it asks nothing is checked in wrangler 4.170.0's source: with --json it
-- never prompts. If the command asks anything, stop and report (R25 would be wrong). The stop rules above
-- are its check on the first run.
--
-- Do NOT use --file with --remote. In wrangler 4.170.0 `--remote --file` goes through D1's import API:
-- it starts at once with no question when there is no terminal or --json is given, the database cannot
-- serve queries while it runs, and it prints only totals, never the change count of each DELETE.
--
-- END ONE RECONNECTED PAIR (order step 2): the three deletes revoke() runs, for one (user_id, client_id)
-- row of check 4. They are comments, so the test never runs them.
-- First check both ids, copied from the --json output. Every character must be one of
-- `A-Z a-z 0-9 . _ ~ : / -`. If any other character is there (a quote of any kind, a backslash, `$`,
-- backtick, `!`, `;`, a space, or any non-ASCII letter), stop and ask the user; never paste it. A CIMD client
-- id is a URL the client chooses.
-- Then run this read with the ids in place, with the user's yes for a remote read, and go on only if n
-- is 1 or more:
--   SELECT count(*) AS n FROM oauth_consent WHERE user_id = '<user_id>' AND client_id = '<client_id>';
-- If n is 0, stop and report: the ids do not match, or the user already pressed Disconnect.
-- After that, for each delete in this order: copy it from DELETE to its semicolon, put the ids in place of
-- <user_id> and <client_id>, run it with its own --command, and report its change count as above.
-- The order is the one revoke() uses and keeps a half-done run harmless: a token row made in between has
-- no consent once pair delete 3 has run, so delete 1 and 2 of this file remove it.
-- pair delete 1 of 3, access tokens:
--   DELETE FROM oauth_access_token WHERE user_id = '<user_id>' AND client_id = '<client_id>';
-- pair delete 2 of 3, refresh tokens:
--   DELETE FROM oauth_refresh_token WHERE user_id = '<user_id>' AND client_id = '<client_id>';
-- pair delete 3 of 3, consents:
--   DELETE FROM oauth_consent WHERE user_id = '<user_id>' AND client_id = '<client_id>';
-- Expected change count: 1 or more. If 0, stop and report.
--
-- Statements end with a semicolon at the end of a line (test/connected-apps.test.ts C22 runs this file statement by statement).

-- delete 1 of 2: Plain leftovers, access tokens (opaque only, JWT access tokens have no rows).
DELETE FROM oauth_access_token
WHERE user_id IS NOT NULL
  AND client_id NOT IN (SELECT client_id FROM oauth_client WHERE skip_consent = 1)
  AND NOT EXISTS (
    SELECT 1 FROM oauth_consent c
    WHERE c.user_id = oauth_access_token.user_id AND c.client_id = oauth_access_token.client_id
      AND c.created_at <= oauth_access_token.created_at + 5000);

-- delete 2 of 2: Plain leftovers, refresh tokens.
DELETE FROM oauth_refresh_token
WHERE user_id IS NOT NULL
  AND client_id NOT IN (SELECT client_id FROM oauth_client WHERE skip_consent = 1)
  AND NOT EXISTS (
    SELECT 1 FROM oauth_consent c
    WHERE c.user_id = oauth_refresh_token.user_id AND c.client_id = oauth_refresh_token.client_id
      AND c.created_at <= oauth_refresh_token.created_at + 5000);
