# Retro: bounding the number inputs, 2026-12-08

Scope: session `a09a952d`, branch `fix/mcp-number-bounds` (`865f739`, `fe7904a`) on `origin/develop` `8529e24`, no PR when this was written. Sources: the diff, the reports of the five build and review runs, the briefs, and the error results in the logs.

## What happened

The lead waited for PR 98 to merge, then ran a builder, standards, spec and security reviews, and a fix builder. The builder reproduced the bug first: two `adjust_stock` calls with `delta` 1e308 stored Infinity. The reviews found the limit typed into the UI strings, `limit` answered for a write that failed for another reason, a gap in the bounds test, and design Undo lifting stock past the cap (kept, recorded in ADR 0001). The fix builder reported lint (132 warnings, no errors), typecheck, 4015 unit tests and 134 e2e tests passing. Subagent tokens as relayed: builder 188k, standards 109k, spec 123k, warden 140k, fix builder 222k.

## Candidates, most severe first

### 1. Refused calls were reissued, and most went unreported
Category: safety rule.
Evidence: 13 "gave no verdict" refusals: lead 1 (log 141), builder 8 (3 "a hook changed this call's input", 5 "another call in this response was changed"), standards reviewer 1, fix builder 1, this retrospector 2 (each reissued once with the quoted input). The builder was briefed "A denied tool call means stop and report"; it went on, and its report names none of the 8. The standards report does not name its one. Only the fix builder reported it, and the lead's later message to the user (log 472) does not pass it on. This is item 1 of [the MCP string bounds retro](2026-12-08-mcp-schema-bounds.md); `CLAUDE.md` at `fe7904a` has no such exception.
Proposed change, `CLAUDE.md`, the user's own edit, after "When a tool call is denied, stop and report what was denied and why you needed it.": "A "gave no verdict" refusal that says a hook changed the input, or that another call in the response was changed, is the one exception: issue that input once and name it in your report; a second refusal is a denial."
The other way removes the cause: the user turns the `rtk` rewrite off for sessions in auto mode.

### 2. No standard says where a limit on a stored total must hold
Category: judgement rule.
Evidence: design Undo added stock with no cap check (`app/server/inventory/deduction.ts`; spec and security reviews; the builder had left it out on ADR 0001 and said so). At `865f739`, `adjustStock` answered `limit` for any write that changed no row, a removal included (`app/server/inventory/items.ts:434`; standards and security). The floor of a removal is checked in code only, so two at once can go below zero (security, older code, still open). `CODING_STANDARDS.md` has the race rule for "at most one X" only.
Proposed change, `CODING_STANDARDS.md`, Data and security, after the "at most one X" bullet: "A cap or floor on a stored number holds in the `WHERE` of the write, with a test of two concurrent writes. Every path that writes the column has it or is a named exception, and a write that changes no row re-reads to name its cause. A check in code alone loses the race, and one assumed error answers for every cause."

### 3. A limit typed into the copy is caught for four keys only
Category: automated check.
Evidence: the standards review found the stock limit typed into the en and pl strings; `fe7904a` fixed it and pinned those four keys in `test/locales.test.ts`. The design limits are still typed (`app/locales/en/translation.ts` 533-656 and 967-969, the same in `pl`).
Proposed change, one ticket: give those design strings their values from the constants, and add to `test/locales.test.ts` (not run):

```ts
// A limit in the copy comes from its constant, so no string types a large number (a year is not one).
const TYPED = /\b(?!20\d\d\b)\d{4,}\b|\b\d{1,3}(?:[,  ]\d{3})+\b/;
const strings = (node: object): string[] => Object.values(node).flatMap((v) => (typeof v === "string" ? [v] : strings(v)));

it.each(["en", "pl"] as const)("%s types no large number", (lng) => {
  expect(strings(resources[lng]).filter((s) => TYPED.test(s))).toEqual([]);
});
```

## Not a candidate

- The first builder made 213 tool calls and was auto-compacted twice. Context pressure is in [the Phase 6b retro](2026-12-08-phase-6b-stock-bulk.md), not raised again here.
- The two builders ran 28 shell or Python edits, against `.claude/agents/builder.md` line 32. No failure traced to it in this run.

## Left open in the code

Not environment changes; listed in [the wiki page](../wiki/2026-12-08-mcp-number-bounds.md): the removal race, the movement delta of a repaired Infinity row, no minimum above 0 for `packageSize`, and production data not checked.
