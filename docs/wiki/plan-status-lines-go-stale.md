# Recurring problem: plan status lines go stale

On 2026-12-06 (code at `design4pro/studio.cimelia.pl@146cf11`) two plans in `docs/plans/` carried status lines that no longer matched the code:

- `docs/plans/beadbrush-parity.md` still said "3a in progress" although the work had shipped.
- `docs/plans/oauth-revoke-tokens.md` still said "plan" although it had shipped.

Rule of thumb recorded: check git history, not the status line, to learn whether a plan shipped.
