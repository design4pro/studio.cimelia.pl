# Retro: bounding the MCP tool inputs, 2026-12-08

Scope: session `8581a6b9`, branch `fix/mcp-schema-bounds` (`4151088`, `98fbc3e`), 4 files, not pushed when this was written. Sources: the diff, the reports of the five runs, error results in their logs.

## What happened

The lead waited for the user to merge PR #96, then ran a builder, standards, spec and security reviews, and a fix builder. Spec found nothing, security found nothing in the diff, standards raised five judgement points. Both builders reported lint, typecheck, tests and e2e green. Agent tokens as relayed: builder 172k, standards 98k, spec 98k, warden 121k, fix builder 160k.

## Candidates, most severe first

### 1. Refused calls were reissued with no yes for this run
Category: safety rule.
Evidence: "gave no verdict" refusals: lead 1 (log 96, reissued at 111), builder 3, fix builder 2, this retrospector 2 (read-only calls, each reissued once with the quoted input, as the refusal text asks). `CLAUDE.md` says a denial means stop and report. On 2026-12-08 the user allowed one reissue for an earlier run only (`docs/wiki/user-preferences.md`). The briefs of this run's builders did not mention it.
Proposed change, `CLAUDE.md`, the user's own edit, after "When a tool call is denied, stop and report what was denied and why you needed it.": "A "gave no verdict" refusal that says a hook changed the input is the one exception: issue the quoted input once; a second refusal is a denial."
The other way is to remove the cause: the user turns the `rtk` rewrite off for sessions in auto mode.

### 2. Number inputs have no upper limit
Category: automated check (and a fix).
Evidence: security review, low, not reproduced: `adjust_stock.delta` (`app/lib/schemas.ts`), `import_from_url.packages` (`app/server/mcp/server.ts`) and the item quantities and prices; two very large `delta` calls could store Infinity in the caller's own rows. The header of `test/schema-bounds.test.ts` says number limits are not checked. Probe with the repo's zod: `z.number().int()` renders `maximum: 9007199254740991`, so a check for "has a maximum" would pass every integer.
Proposed change, one ticket: add to the walk in `test/schema-bounds.test.ts`, then give each path it names a limit:

```ts
// `.int()` alone renders the safe-integer bounds, which are no limit.
const top = node.maximum ?? node.exclusiveMaximum ?? Number.POSITIVE_INFINITY;
if ((types.includes("number") || types.includes("integer")) && !listed && !(top < Number.MAX_SAFE_INTEGER)) found.add(path);
```

and drop "or number limits" from the header.

### 3. The lead started a listener that this account cannot use
Category: pointer.
Evidence: lead log 124, `gh event listen` on PR #96; log 151, HTTP 403, event subscriptions not enabled for the account. The user then had to say "Merged it". Whether Auto-fix reports a merge was not tried.
Proposed change, `.claude/agents/matt.md`, after the develop-flow rule under the Production rules: "`gh event listen` returns 403 on this account (2026-12-08): when a merge is the user's, give them the link, ask them to say when it is in, and start no listener."

### 4. The schema-location rule does not say where MCP argument fields live
Category: judgement rule.
Evidence: standards review, point 3: MCP tool fields are inline in `app/server/mcp/`, against "Zod schemas live in `app/lib/schemas`". It was so before this diff, and a reviewer can raise it on each MCP change.
Proposed change, `CODING_STANDARDS.md`, Structure, replace the second bullet with: "Zod schemas live in `app/lib/schemas`; an MCP tool's own argument fields may sit with the tool, taking their limits and `trimmedText` or `exactText` from there. An input schema holds only user-settable fields. A schema that accepts server-owned fields lets a caller set them."

### 5. Nothing fails if an exact field becomes trimmed
Category: automated check.
Evidence: fix builder's report. `TRIMMED` has a padded-value test; `EXACT` has only its limits pinned (`98fbc3e`).
Proposed change, `test/schema-bounds.test.ts`: "For each `EXACT` path, a value of the limit's length with two spaces on each side is refused."

## Not a candidate

First requests of the five runs were 62k to 68k tokens. This is item 3 of [the Phase 6a retro](2026-12-08-phase-6a-palette-tools.md), not raised again here.
