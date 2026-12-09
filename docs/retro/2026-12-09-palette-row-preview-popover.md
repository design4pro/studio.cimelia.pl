# Retro: palette row preview popover (#149)

Source: the brief (no session log read). PR #161, `design4pro/studio.cimelia.pl@e02ea93`, 2026-12-09.

## What happened

#149 went builder, translator, two reviewers, fix builder, PR, merge on green. The builder took 260k tokens and about 110 minutes under machine load average 150-180. Local full e2e never ran clean (sign-up timeouts, 120 s `webServer` start-up). The lead's background check chain died with its shell. CI e2e shard 4 hit its 12-minute limit after about 10 minutes of runner setup, then passed on rerun in 4m4s. Touch, screen reader and phone layout went unverified; no browser MCP.

## Candidates, by severity

1. **Automated checks: shard limit has no headroom.** Evidence: CI shard 4 cancelled at 12 minutes, rerun 4m4s (the limit was set in `3de1b6a`, see the wiki page on CI e2e shards). Proposed: raise the e2e shard `timeout-minutes` in `.github/workflows/ci.yml` to 20, or put a separate 10-minute limit on the test step so runner setup cannot eat it. Offer to the user; `.github/` may be on list L. I did not read the current value of the limit (a Bash call was blocked).
2. **Tool economy: builder at 260k tokens.** Evidence: the brief; a recurring cost in earlier retros. Proposed: cap a builder brief to one surface (here the Palette row, the picker routes and the Materials rows could have been separate briefs). Judgement call, no change written.
3. **Information access: no browser for visual checks.** Evidence: playwright and shadcn MCP timeouts. Proposed: nothing in the repo; the user retries or fixes the MCP connection. Meanwhile the PR body should list "not verified: touch, screen reader, phone layout", which it did.
4. **Navigation / Coding standards: data clumps.** Evidence: facts duplicated across `PickerBead` and the palette row; `formatStock` and `httpUrl` not shared. Proposed `CODING_STANDARDS.md` line: "When a route and a component carry the same bead facts, name one type and one formatter; do not copy fields or `formatStock`-style helpers." Judgement call for the user to approve.
5. **Agent tooling: detached check chain.** Evidence: the lead's shell ended and killed it. Already in the wiki; proposed pointer sentence for `matt.md`: "Run a long check with `run_in_background` on one command; a detached subshell dies with the shell." The user applies it.
