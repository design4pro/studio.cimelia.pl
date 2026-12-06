# Plan: inventory services parse their own input

Rev 1 (2026-12-06). Decisions 1 to 4 below are the user's and fixed. No DB schema change, no migration, no new i18n keys.

## 1. Goal
Each inventory module (`app/server/inventory/*`) parses its own input with one core schema per entity, so a UI route and an MCP tool that call the same method get the same rules and the same errors. Fixes the `update_item` unit reset.

Confirmed bug: `itemUpdateSchema = itemInputSchema.partial()` (`app/lib/schemas.ts:82`) keeps `unit: z.enum(UNITS).default("g")`, so `update_item {id, notes}` sets a pcs/m/spool item to "g". Probed on zod 4.6.7: `itemInputSchema.partial().parse({})` returns `{ unit: "g" }`. `beadUpdateSchema` (`:152`) has the same defect for `BEAD_UNITS`.

## 2. Scope
In: items `create`, `update`, `adjustStock`; categories `create`, `update`; locations `create`, `update`; beads `create`, `update`, `saveImported` edits; `parseOrInvalid` in `designs.ts` moved to the shared error shape; MCP tools `create_item`, `update_item`, `adjust_stock`, `create_category`, `create_location`; the `sort` enum in `search_items` (reuse `SORTS`); routes `item-new.tsx`, `item.tsx`, `categories.tsx`, `locations.tsx`, `catalog-new.tsx`, `catalog-bead.tsx`.
Out (separate candidates): the category parent-cycle check and plain `Error` in `categories.assertParent`; the image-store refactor; item import as a service method; one error-to-status mapping; moving filter parsing (`itemFilterSchema`, `beadFilterSchema`, `searchCatalogArgs`) into `search`; design schemas other than the error shape.

## 3. Decisions (fixed)
1. **Error shape.** A parse failure throws `InventoryError("invalid")` carrying every field error: `fields: Record<string, string[]>` (from `z.flattenError(e).fieldErrors`; issues with no path go under `"form"`). Form routes show all of them; MCP `guard` prints all of them. `parseOrInvalid` in `designs.ts` moves to this shape.
2. **Input type.** Service methods take the schema's input type, e.g. `items.create(input: z.input<typeof itemCreateSchema>)`, and always parse inside. Internal callers go through the same parse: `beads.addToStock` (`beads.ts:395`), `import-item.ts:87` (`adjustStock`) and `:103` (`create`).
3. **Schemas.** Per entity, one plain core schema (no preprocess, `.describe()` texts moved over from MCP `itemFields`) used by the module and given to MCP as `inputSchema`, plus one thin form adapter in `app/lib` that turns form strings into values before the module parses. No restated MCP field lists. The update schema is built from the core shape without defaults.
4. **Scope** as in §2.

## 4. Design

### JSON Schema rendering (checked, not assumed)
`@modelcontextprotocol/server` 2.4.0 renders `inputSchema` with zod's `~standard.jsonSchema.input` (zod 4.6.7, `io: "input"`) and validates tool arguments with the same schema before the handler runs (`validateToolInput`, `mcp-oHn3ureC.mjs:1638`), so handlers receive parsed output. Probe results:
- `z.preprocess(fn, inner)` renders as `inner`: it looks clean but lies, since the SDK then also accepts `"2,5"` and `""` from MCP clients. Not used in core schemas.
- `.transform()` / `.pipe()` render the input side; `.overwrite()` renders the inner type. Core schemas use `.trim()` and `.overwrite(toLowerCase)` (colorHex) only.
- `.default()` renders as `"default"` and drops the field from `required`; `.partial()` keeps the default (the bug).
- `.describe()` must come **before** `.default()`: unwrapping a `ZodDefault` drops a description set after it.
- `z.url({ protocol: /^https?$/ })` renders as `format: "uri"`; the http-only rule still holds at parse time.
**Choice:** core schemas are plain types (`z.number()`, `z.string().trim().max()`, `z.enum()`, `.nullable().optional()`); all string coercion lives in the form adapter, which MCP never sees.

### Modules
- `app/lib/schemas.ts`: core schemas `itemCreateSchema`, `itemUpdateSchema`, `adjustStockSchema`, `categoryInputSchema`, `locationInputSchema`, `beadCreateSchema`, `beadUpdateSchema`. Helper `updateOf(schema)`: unwrap every `ZodDefault` in the shape, then `.partial()`. `adjustStockSchema.delta` becomes `z.number().finite().refine(≠ 0)` (no `coerce`). Old `optText` / `optNumber` / `optHttpUrl` / `optEnum` lose their preprocess; tags become `z.array(z.string().trim().min(1).max(40)).max(30)`. Filter and design schemas keep their preprocess (out of scope).
- `app/lib/form-input.ts` (new), the form adapter: `formInput<S extends z.ZodObject>(schema: S, values: Record<string, string | undefined>): z.input<S>`. Driven by the core shape, so one adapter serves every entity: unwrap optional/nullable/default; number field: `""` → null (or undefined when not nullable), `"2,5"` → 2.5; `string[]` field: split on commas, trim, drop empties; nullable field: `""` → null; field with a default: `""` → undefined; keys not in the shape are dropped. It never validates; the module does.
- `app/server/inventory/parse.ts` (new): `parseInput<S>(schema: S, input: unknown): z.output<S>`; on failure throws `InventoryError("invalid", "Invalid input", firstField, fields)`.
- `app/server/inventory/items.ts`: `InventoryError` gains `fields?: Record<string, string[]>`; `field` stays (first failing field) so `design-save.ts:78`, `design-new.tsx:28` and `refErrors(e.field)` keep working. `create`, `update`, `adjustStock` call `parseInput` first.
- `categories.ts`, `locations.ts`: `create` / `update` parse with `categoryInputSchema` / `locationInputSchema` (full replace, as today).
- `beads.ts`: `create`, `update`, `saveImported(product, edits)` parse (`beadCreateSchema`, `beadUpdateSchema`); `pickWritable` keeps the size-label normalisation; `addToStock` passes its object through `items.create` unchanged (now parsed there).
- `designs.ts`: delete local `parseOrInvalid`, use `parseInput`.
- `app/server/mcp/server.ts`: delete `itemFields`. `create_item`: `itemCreateSchema.omit({ imageKey: true, beadId: true })`; `update_item`: `z.object({ id: z.string() }).extend(itemUpdateSchema.omit({ imageKey: true, beadId: true, quantity: true }).shape)`; `adjust_stock`: `z.object({ id }).extend(adjustStockSchema.shape)`; `create_category` / `create_location`: the core schemas. Handlers pass args straight to the module, no `.parse`. `sort: z.enum(SORTS)`. `guard`: for `InventoryError` with `fields`, print `Invalid input: name: …; unit: …`. Keep the `ZodError` branch (filters still `.parse`).
- `app/server/mcp/catalog-tools.ts`: no bead-input change (see §8 R1); comment at `:53` updated.
- Routes: replace `xSchema.safeParse(values)` with `inv.….create(formInput(schema, values))`; catch `InventoryError("invalid")` and return `errors: e.fields ?? refErrors(e.field)` with the same status and `values` as today. `catalog-bead.tsx`: delete `colorSchema`, `geometrySchema`; the `color` and `geometry` intents pass the picked form fields through `formInput(beadUpdateSchema, …)` to `beads.update` (the outer catch already answers `{ error: "invalid" }` 400). `item.tsx` `adjust`: keep the amount/direction sign logic, drop the redundant `MOVEMENT_REASONS.includes` check.

Depth: the seam moves from each caller to the module interface. Callers learn one fact (pass values, catch `invalid` with `fields`); validation, defaults and coercion rules have one home each, so a rule change is local and both adapters (form, MCP) get it.

## 5. Steps
| # | Owner | Files | After | Parallel |
|---|---|---|---|---|
| 1 | tester | failing tests of §7 (new files only) | none | no |
| 2 | implementer | `app/lib/schemas.ts`, `app/lib/form-input.ts` | 1 | with 3 |
| 3 | implementer | `app/server/inventory/parse.ts`, `InventoryError.fields` in `items.ts`, `designs.ts` | 1 | with 2 |
| 4 | implementer | `items.ts`, `categories.ts`, `locations.ts`, `beads.ts`, `import-item.ts` | 2, 3 | no |
| 5a | implementer | routes in §2 | 4 | with 5b |
| 5b | implementer | `app/server/mcp/server.ts`, `catalog-tools.ts` | 4 | with 5a |
| 6 | tester | update and prune existing tests (§7), run `pnpm test:e2e` | 5a, 5b | no |
| 7 | verifier | read-only: checks, diff against this plan | 6 | no |
designer and content-i18n: no work (no UI or copy change; field errors use existing keys).

## 6. Acceptance criteria
- `update_item {id, notes}` on a `pcs` item leaves `unit` "pcs" (through `buildMcpServer`).
- `tools/list` for `create_item` shows `name.maxLength` 200, the moved descriptions, `unit.default` "g"; no `inputSchema` contains a field list written in `server.ts` or `catalog-tools.ts` other than `id` and the filter tools.
- `create_item` with `sourceUrl: "javascript:alert(1)"`, a 201-character name or a `"  "` name is refused; `create_category` / `create_location` with a blank name and `adjust_stock` with a 501-character note are refused.
- A form-shaped and an MCP-shaped call with the same meaning store the same row.
- A parse failure with two bad fields yields `InventoryError` with both in `fields`; the item form shows both.
- No `.safeParse` / `.parse` of item, bead, category, location or adjust-stock schemas remains in `app/routes` or `app/server/mcp`.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e` pass.

## 7. Tests
New (step 1, red first):
- `test/mcp-inventory.test.ts`: through `buildMcpServer` + `createMcpHandler` as in `test/low-stock-report.test.ts`: the unit regression; the refusals of §6; `tools/list` shapes; all field errors in one message.
- `test/service-input.test.ts`: per entity, the module called with raw MCP-shaped values and with `formInput(...)` of form strings (`"2,5"`, `""`, `"a, b"`): same row; `fields` holds every failing field; `beads.update(id, { colorHex: "#1A2B3C" })` keeps `unit`; `saveImported` / `addToStock` go through the parse.
- `test/form-input.test.ts`: the adapter alone (comma decimal, empty → null/undefined, tags split, unknown keys dropped).
Changed or redundant (step 6):
- `test/beads.test.ts:129-149` ("the schema rejects colorHex", "rejects %s = %s", "Polish decimal comma") test string coercion on the core schema: rejections move to `service-input.test.ts`, the comma case to `form-input.test.ts`; then delete.
- Fixture builders that `.parse` only to build input (`inventory.test.ts:29`, `beads.test.ts:36,40`, `mcp-catalog.test.ts:38`, `catalog-routes.test.ts:106,108`) pass plain values; `inventory.test.ts` `cobalt()` uses numbers, not `"10"`.
- `test/designs.test.ts:49` (`.field`) still holds; add one `fields` assertion.
- e2e: `e2e/tests/inventory.spec.ts`, `stock.spec.ts`, `catalog.spec.ts` unchanged; they guard the form adapter end to end.

## 8. Risks and open questions
- **R1, brief vs code:** `catalog-tools.ts` does not parse `beadInputSchema` / `beadUpdateSchema` / `colorSchema` / `geometrySchema`; it parses only `beadFilterSchema` and calls `beads.saveImported(product)` with no edits. `colorSchema` / `geometrySchema` live in `catalog-bead.tsx:20-21`. No MCP tool writes bead fields today, so bead scope is routes plus `beads.ts`.
- **R2, internal callers now validated:** `saveImported` (`import-item.ts:87`) writes the note `Import: ${sourceUrl}`; a URL over 492 characters breaks the 500 limit. `importedToItemInput` sends `name: ""` when a page has no name, and shop strings may exceed the length limits. Today they are stored; after this change the import fails with `invalid`. Proposal: clip the note in `saveImported`; accept the refusal for bad names. Needs the user's call.
- **R3:** the SDK validates MCP args before `guard`, so most MCP refusals come back as the SDK's `Input validation error: …` text (all issues, comma-joined), not via `guard`. Both list every field; tests should match on field names, not the prefix.
- **R4:** MCP args are parsed twice (SDK, then module). Core schemas must stay idempotent (`trim`, `overwrite`, defaults): no transform that changes type.
- **R5:** `formInput` reads zod's class shape (`ZodOptional`, `ZodNullable`, `ZodDefault`, `ZodNumber`, `ZodArray`); a zod upgrade could change it. `form-input.test.ts` runs it on every core schema.
- **Q1:** should `categories.update` / `locations.update` become partial like items? Kept full replace (routes send whole forms; no MCP update tool for them).
