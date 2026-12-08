# Retro: three stock integrity gaps, 2026-12-08

Scope: session `2fd3ae15`, branch `fix/stock-integrity-gaps` (`a1e0906`..`aa676c2`) on PR 99's head `deb2e19`, not pushed when this was written. Sources: the diff, the reports of the six build, review and translation runs, the briefs, and the tool results in the logs.

## What happened

A small clear change: a spec in the scratchpad, one builder, standards, spec and security reviews, a fix builder, a translator check. Merges into `develop` were held (relayed by sibling sessions), so the branch started from PR 99's head. The fix builder reported lint (132 warnings), typecheck, 4043 unit tests and 134 e2e tests passing. The spec review found nothing missing or wrong. Subagent tokens as relayed: builder 207k, standards 100k, spec 107k, warden 117k, fix builder 183k, translator 99k (813k in all).

## Candidates, most severe first

### 1. Refused calls were reissued, and some went unreported
Category: safety rule.
Evidence: "gave no verdict" refusals from `rtk` rewrites: lead 1, spec reviewer 1, builder 1, fix builder 3, this retrospector 2 (each reissued once with the quoted input). The builder was briefed "When a tool call is denied, stop and report"; it went on, and neither its report nor the spec reviewer's names the refusal. Only the fix builder's does. Same as item 1 of [the number bounds retro](2026-12-08-mcp-number-bounds.md); `CLAUDE.md` at `aa676c2` has no exception.
Proposed change, `CLAUDE.md`, after "When a tool call is denied, stop and report what was denied and why you needed it.": "A "gave no verdict" refusal that says a hook changed the input, or that another call in the response was changed, is the one exception: issue that input once and name it in your report; a second refusal is a denial."
The other way removes the cause: the user turns the `rtk` rewrite off for sessions in auto mode.

### 2. A new minimum reached one reader of the stored value, not all
Category: judgement rule.
Evidence: the spec named only the inventory summary. The builder changed `app/server/inventory/items.ts` and listed `restock.ts` as a follow-up; the security and spec reviews raised it again and the fix builder closed it. At `aa676c2` two readers still round before testing: `packOf` (`app/server/inventory/stock-import.ts:169`) and `topUp` (`app/server/inventory/bulk.ts:86`), so a stored 0.0005-0.0009 is a 0.001 package there (from reading, not run). The security report says both round a tiny value to 0, which does not hold for that range. The standards review did not raise any reader.
Proposed change, `CODING_STANDARDS.md`, Data and security: "A new limit on a stored field holds in every reader of rows saved before it, through one shared predicate, with a test on a stored value just outside the limit. Stored rows keep the old values, so each reader left out still computes with them."

### 3. The rule for a floor or cap in the write is still not in the standards
Category: judgement rule.
Evidence: gap 1 of this spec was a floor checked in code only (two removals of 4 from 5 both went through, builder's red test). It is the case item 2 of [the number bounds retro](2026-12-08-mcp-number-bounds.md) named; `CODING_STANDARDS.md` at `aa676c2` still has the race rule for "at most one X" only.
Proposed change, as worded there, Data and security, after the "at most one X" bullet: "A cap or floor on a stored number holds in the `WHERE` of the write, with a test of two concurrent writes. Every path that writes the column has it or is a named exception, and a write that changes no row re-reads to name its cause. A check in code alone loses the race, and one assumed error answers for every cause."

### 4. A new UI field was not looked at in a browser
Category: route gap.
Evidence: the builder added a conditional quantity field to the edit tab (`app/routes/item.tsx`), tested it by server render with a mocked `Tabs`, and wrote "For stylist: look at the edit tab with the extra field." No stylist ran. `.claude/agents/matt.md:66` puts `stylist` before `builder` for new UI, which does not cover UI that appears during the build.
Proposed change, `.claude/agents/matt.md`, end of the "Side stages" line: "A follow-up a builder names for `stylist` is run or reported to the user as not done before the PR."

## Not a candidate

- `gh event listen` answered HTTP 403 again; already in [tooling friction](../wiki/agent-tooling-friction.md).
- The translator used 99k tokens to check two strings and changed neither, starting at 75k of context. Starting context is item 3 of [the Phase 6a retro](2026-12-08-phase-6a-palette-tools.md).
- `CLAUDE.md` still says CI runs "today typecheck and tests"; raised in the Phase 5 and 6b retros.

## Left open in the code

Not environment changes; listed in [the wiki page](../wiki/2026-12-08-stock-integrity-gaps.md), with `topUp` from item 2 added here.
