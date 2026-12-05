# Bead designer, Phase 1: bead catalog and bead geometry

All paths are relative to `studio/` unless they start with `docs/`. Commands run from the repo root as `pnpm --dir studio <script>`.
Roadmap: `~/.claude/plans/maj-c-aplikacj-do-zarz-dzania-bubbly-unicorn-of-7415fdb2-9f67-41de-8db8-581782a8c841.md` (Phase 1).
Research: `docs/plans/bead-designer-research.md` (cited below as "research §n").

**Revision 2 (2026-12-02).** What changed since the first version:
- **Photo size limit:** POST `/catalog/:id` gets the same body cap as POST `/items/:id`. New §3.12, step 7a, acceptance 25–26, tests in `test/body-limit.test.ts`.
- **Import errors the user can understand:** `ImportError` gets a stable `code`. The catalog import screen shows one en/pl message per code. MCP keeps the English message. New §3.13, step 7b, acceptance 27–29.
- **Decisions from the user and the copy pass:** the field is "Seria"/"Series" (not "Linia"); sidebar groups are "Zapasy"/"Pracownia"; there is no sort control, so `sort` is removed from the filter and the service; stitch terms for later phases are recorded in §3.11; open question 3 is closed with "no bulk sampling button".
- **UI prototype:** the designer built the screens on mock data. §3.8 now lists what the implementer must wire up: the `intent` names, the extra loader data (`BeadStock.itemName`, `archivedCount`, a link-candidates route), Polish decimal commas, the lazy `sampleImageColor`, the console errors on `/catalog`, `CatalogBeadChip` on the item page, and deleting `mock-data.ts`. Acceptance 30–33.
- New risks in §7. Two more resolved questions in §8, and a new §9 with the questions still open.

**Dependency:** Phase 1 assumes `safeFetch` and hardened `assertImportableUrl` from docs/plans/fix-import-url-guard.md are merged; `import_to_catalog` and `copyImage`/`storeRemoteImage` must use `safeFetch`. In practice: `copyImage` only reads R2 and makes no network request. No code added in this phase may call `fetch` on a URL directly. Every outside fetch goes through `importFromUrl` or `storeRemoteImage`, and both use `safeFetch`.

## 1. Goal

The user keeps a catalog of beads they use or want: each bead has a photo, a colour swatch, its size and its shape geometry. Beads come from a shop link (royal-stone.pl) or are typed in by hand. From any catalog bead the user can add it to stock in one click, and stock items show which catalog bead they are. This catalog and its geometry are what the designer (Phase 2 and later) will paint with.

## 2. Scope

**In scope**
- New `bead` table (one catalog per user, with a nullable `archivedAt`) and a nullable `item.beadId` link. One migration. No backfill: existing items stay unlinked and no beads are created from them.
- `app/lib/beading/geometry.ts`: default D, H, hole and beads per gram by brand, line and size, with a fallback by shape and size. Per-bead overrides.
- `app/lib/beading/color.ts`: sRGB to Lab, CIEDE2000, nearest colour, and the photo sampling algorithm (research §6.1) as pure functions. `app/lib/beading/sample-image.client.ts`: the browser part (canvas).
- `beadService` in `app/server/inventory/beads.ts`:
  - search with filters (archived beads hidden unless asked for), facets, get;
  - create, update, archive and unarchive, remove (delete is still allowed in Phase 1, because no designs exist yet);
  - import from a parsed shop product (image copied to R2);
  - add to stock, link or unlink an existing item;
  - automatic link to an existing item with the same brand and code.
- zod schemas for bead input, update and filter.
- Routes `/catalog` (grid and table, search, filters), `/catalog/new` (import or manual), `/catalog/:id` (detail and edit, colour, geometry, stock link, photo).
- Sidebar: grouped navigation with a new "Catalog" entry.
- MCP tools `search_catalog` and `import_to_catalog`.
- en and pl strings.
- Small change in the item side: `itemService.create` links a new item to a catalog bead with the same brand and code; the item page shows the linked bead.
- *(rev 2)* Body size limit: POST `/catalog/:id` accepts a photo up to the image cap (§3.12).
- *(rev 2)* Import error codes: `ImportError.code`, and one en/pl message per code on `/catalog/new` (§3.13).
- *(rev 2)* Wiring the designer's prototype screens to real data, and deleting the mock (§3.8, "Prototype handover").

**Out of scope**
- *(rev 2)* A sort control on `/catalog`, and the `sort` filter behind it. The list is always sorted by name.
- *(rev 2)* A "Sample all missing colours" button (open question 3, closed).
- *(rev 2)* Coded import messages on `/items/new`. It keeps its generic "import failed" text. The codes make this an easy follow-up (§9, question 3).
- Anything from the designer, tracker, print or materials phases (designs, palettes, stitches, thread or size calculators). Only the contracts they need are listed in §3.10.
- A bulk seed of catalog data, CSV import, or creating beads from existing items.
- Server-side colour sampling (Workers have no canvas).
- Sorting by hue, colour search by swatch, "nearest bead to this colour" UI.
- Bulk actions on the catalog (bulk sample, bulk delete, bulk add to stock).
- An MCP tool to add a bead to stock, update or delete a bead (MCP clients can use `create_item`, which links automatically by brand and code).
- Renaming D1, R2 or the Worker. Commits, push, deploy, remote migrations.
- Hardening the URL guard (`safeFetch`, more blocked ranges). This is a separate bug fix that must be merged first: `docs/plans/fix-import-url-guard.md`.
- Blocking the delete of a bead that a design uses. This comes in Phase 2 (§3.10).

## 3. Design

### 3.1 Data model

**New table `bead`** in `app/server/db/schema.ts` (same helpers `id()`, `userId()`, `timestamps` as `item`):

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | text pk | no | uuid |
| `user_id` | text fk `user.id` on delete cascade | no | |
| `name` | text | no | e.g. "Toho Round 8/0 Transparent Cobalt" |
| `brand` | text | yes | e.g. TOHO, Miyuki |
| `series` | text | yes | Round, Delica, Aiko, Treasure. Named `series` to match `item` and the parser. Labelled "Seria"/"Series" in the UI (rev 2; not "Linia") |
| `manufacturer_code` | text | yes | e.g. TR-08-8, DB-0010 |
| `shape` | text `Shape` | yes | |
| `size_label` | text | yes | normalised to `N/0`, e.g. "11/0" |
| `finish` | text `Finish` | yes | |
| `color_name` | text | yes | |
| `color_family` | text `ColorFamily` | yes | |
| `material` | text | yes | |
| `color_hex` | text | yes | `#rrggbb`, lowercase |
| `color_source` | text `"photo" \| "manual"` | yes | where `color_hex` came from |
| `diameter_mm` | real | yes | D override. null = use default |
| `length_mm` | real | yes | H override |
| `hole_mm` | real | yes | hole override |
| `beads_per_gram` | real | yes | override |
| `unit` | text `"g" \| "pcs"` | no, default `g` | unit of `package_size` |
| `package_size` | real | yes | amount in one shop package |
| `price` | real | yes | price of one package, whole currency units |
| `currency` | text `Currency` | yes, default `PLN` | |
| `supplier` | text | yes | |
| `source_url` | text | yes | |
| `image_key` | text | yes | R2 key `users/<userId>/<uuid>.<ext>` |
| `notes` | text | yes | |
| `archived_at` | integer ms (`timestamp_ms`) | yes | null = active. Same column and meaning as `item.archived_at` |
| `created_at`, `updated_at` | integer ms | no | |

Indexes:
- `bead_user_name_idx` on `(user_id, name)`: list order.
- `bead_user_archived_idx` on `(user_id, archived_at)`: the default "active only" filter. Same pattern as `item_user_idx`.
- `bead_user_brand_code_uq` unique on `(user_id, brand, manufacturer_code) where manufacturer_code is not null`: same rule as `item_user_brand_code_uq`. Archived beads count too, so archiving a bead never allows a second copy of it. The service also checks case-insensitively before writing (as `itemService.findByCode` does); the index is a backstop.

Geometry columns store **only the user's or the shop's values**. Defaults are not copied into the row, so a better default later reaches every bead that has no override.

**Change to `item`:**
- `bead_id` text, nullable, fk `bead.id` **on delete set null**.
- `item_user_bead_uq` unique on `(user_id, bead_id) where bead_id is not null`: a bead links to at most one stock item (archived items included). The user confirmed this rule (open question 2).

**Types:** `Bead`, `NewBead` exported from `schema.ts`. `BEAD_UNITS = ["g", "pcs"] as const` and `COLOR_SOURCES = ["photo", "manual"] as const` in `app/lib/domain.ts`.

**Migration:** `pnpm --dir studio db:generate` creates `migrations/0001_*.sql`. Do not hand-edit it after it is applied anywhere. Before accepting it, read the SQL:
- It must contain only these statements:
  - `CREATE TABLE bead`, which includes the nullable `archived_at` column with no default;
  - `ALTER TABLE item ADD bead_id ... REFERENCES bead(id) ON DELETE set null`;
  - `CREATE [UNIQUE] INDEX` statements.
- It must **not** rebuild `item` (`__new_item`, `INSERT INTO ... SELECT`, `DROP TABLE item`). D1 enforces foreign keys, and `stock_movement.item_id` cascades on delete, so dropping `item` would delete all stock history. If drizzle-kit produces a rebuild, stop and report to the chief; do not edit the SQL by hand.
- No data backfill. Existing rows get `bead_id = NULL`.
- The migration is additive, so the old code keeps working after it is applied. Remote order later (with the user's yes): migrate remote, then deploy.

### 3.2 Geometry module: `app/lib/beading/geometry.ts`

Pure, no imports from server code. The interface is small; the table and the matching rules stay inside.

```ts
export type GeometryField = "diameterMm" | "lengthMm" | "holeMm" | "beadsPerGram";

export type BeadGeometry = {
  diameterMm: number | null;   // D
  lengthMm: number | null;     // H, along the hole
  holeMm: number | null;
  beadsPerGram: number | null;
  /** Per field: "custom" = the bead's own value, "default" = from the table, "none" = unknown. */
  source: Record<GeometryField, "custom" | "default" | "none">;
  /** Which table row matched: brand + line + size, a generic shape + size row, or nothing. */
  match: "line" | "generic" | "none";
  /** Display ranges from the research, e.g. lengthMm [2.2, 2.7]. Only for default values. */
  ranges: Partial<Record<GeometryField, [number, number]>>;
  /** True when the research marks the default as uncertain (Miyuki 6/0 bpg, Toho Aiko bpg). */
  uncertain: GeometryField[];
};

type GeometryInput = {
  brand?: string | null; series?: string | null; manufacturerCode?: string | null;
  sizeLabel?: string | null; shape?: Shape | null;
  diameterMm?: number | null; lengthMm?: number | null; holeMm?: number | null; beadsPerGram?: number | null;
};

/** Bead values where set, table defaults for the rest. Never throws. */
export function resolveGeometry(bead: GeometryInput): BeadGeometry;

/** "11/0", "11/o", "11o", "11 / 0", "size 11" → "11/0"; anything else → null. */
export function normalizeSizeLabel(raw: string | null | undefined): string | null;

/** Converters for later phases. Return null when beadsPerGram is unknown. Grams rounded to 0.1, beads to whole numbers. */
export function beadsToGrams(count: number, g: Pick<BeadGeometry, "beadsPerGram">): number | null;
export function gramsToBeads(grams: number, g: Pick<BeadGeometry, "beadsPerGram">): number | null;

/** Finishes the research says are heavier (metallic, galvanized, *-lined). UI shows a hint, values are not changed. */
export function isHeavyFinish(finish: Finish | null | undefined): boolean;
```

Inside (not exported): the table from research §1.1, one row per brand + line + size, storing the middle of each range for calculations plus the range. Matching rules:
1. Brand is compared case-insensitively (`TOHO` = `Toho`).
2. Line: `series` lowercased (`round`, `delica`, `aiko`, `treasure`). Miyuki codes `DB-`, `DBM-`, `DBL-` mean Delica 11/0, 10/0, 8/0 even when `series` is empty.
3. Size: `normalizeSizeLabel(sizeLabel)`.
4. No line match: generic row by shape (`round` or `cylinder`; null shape counts as round) and size. Generic round = average of the Miyuki and Toho rows; generic cylinder = Delica rows (research §1.2).
5. No size: `match: "none"`, every non-custom field `null`, `source` `"none"`.

### 3.3 Colour module: `app/lib/beading/color.ts` (pure) and `sample-image.client.ts` (browser)

```ts
export type Lab = { l: number; a: number; b: number };

export function hexToRgb(hex: string): [number, number, number] | null;  // accepts #rgb and #rrggbb
export function rgbToHex(rgb: [number, number, number]): string;          // lowercase #rrggbb
export function rgbToLab(rgb: [number, number, number]): Lab;             // sRGB, D65
export function labToRgb(lab: Lab): [number, number, number];             // clamped, for medians
export function deltaE2000(x: Lab, y: Lab): number;
/** Index of the closest candidate by ΔE00, or -1 for an empty list. Candidates are pre-converted Lab (Phase 3 calls this per pixel). */
export function nearestColor(target: Lab, candidates: readonly Lab[]): number;

export type Pixels = { data: Uint8ClampedArray; width: number; height: number }; // RGBA, like ImageData
export type ColorSample = {
  hex: string;              // median colour, research §6.1 steps 2–5
  alternatives: string[];   // up to 3 k-means colours, largest cluster first (step 6)
  usedPixels: number;       // pixels left after filtering; 0 means "could not sample"
};
/** Pure version of research §6.1. Deterministic (k-means starts from fixed seeds). */
export function sampleBeadColor(pixels: Pixels): ColorSample | null;
```

`sample-image.client.ts` exports one function, `sampleImageColor(src: string): Promise<ColorSample | null>`. It loads a same-origin `/images/...` URL with `fetch` + `createImageBitmap`, draws it on a canvas about 200 px on the long side, reads the pixels and calls `sampleBeadColor`. It refuses any `src` that is not a relative `/images/` path, so a shop image is never drawn (canvas taint). The `.client.ts` suffix keeps it out of the server bundle.

`alternatives` are always computed (cheap on 200 px) and the UI offers them for every finish. For metallic and AB beads the median is often a dull grey, and the user then picks one of the alternatives.

### 3.4 Decision: hand-written CIEDE2000, no `culori`

Hand-write `rgbToLab` and `deltaE2000` (about 120 lines with conversion and nearest).
- The roadmap rule is to add a dependency only when a phase proves it is needed. Phase 1 needs four functions, and the formula is fixed, so there is nothing to maintain.
- Correctness can be checked: the tester puts all 34 pairs from Sharma, Wu and Dalal (2005) in a test, to 4 decimals.
- Phase 3 (photo to pattern) runs `nearestColor` for every pixel against a palette converted to Lab once. Plain functions on `{l, a, b}` objects keep that loop simple.
- Fallback: if the implementation cannot pass the 34 pairs within the step, switch to `culori/fn` (`differenceCiede2000`, `lab65`) behind the same exports. The rest of the app does not change, because callers only see the interface above.

### 3.5 Service: `app/server/inventory/beads.ts`

Closure service, same pattern as `itemService`: `const own = eq(bead.userId, userId)` on every query; errors are `InventoryError` with codes `not_found`, `duplicate`, `invalid`.

```ts
/** itemName (rev 2): the stock panel on /catalog/:id shows it. It comes from the same join, so no extra query. */
export type BeadStock = { itemId: string; itemName: string; quantity: number; unit: Unit; lowStock: boolean; archived: boolean };
/** An item offered in "Link existing item" (rev 2). Same shape as `LinkCandidate` in components/catalog/types.ts. */
export type LinkCandidate = { id: string; name: string; manufacturerCode: string | null; imageKey: string | null };
export type BeadWithStock = Bead & { stock: BeadStock | null; geometry: BeadGeometry };

type Deps = { storeRemoteImage: (userId: string, url: string) => Promise<string>; copyImage: (userId: string, key: string) => Promise<string> };

export function beadService(db: Db, userId: string, deps: Deps = defaultDeps) {
  return {
    /** Paged list with filters; one left join to the linked item. */
    search(filter: BeadFilter): Promise<{ total: number; beads: BeadWithStock[] }>;
    /** Distinct brands and size labels in this user's catalog, for filter menus, and how many beads are archived (rev 2). */
    facets(): Promise<{ brands: string[]; sizes: string[]; archivedCount: number }>;
    get(id: string): Promise<BeadWithStock | null>;
    findByCode(code: string, brand?: string | null): Promise<Bead | null>;
    /** Normalises sizeLabel, lowercases colorHex, checks duplicates, then links an unlinked item with the same brand + code. */
    create(input: BeadInput): Promise<Bead>;
    update(id: string, input: BeadUpdate): Promise<Bead>;
    /** Archive (true) or unarchive (false). Same shape as itemService.setArchived. Nothing else changes: stock link, image and geometry stay. */
    setArchived(id: string, archived: boolean): Promise<Bead>;
    /** Deletes the bead and its R2 image. Linked items keep their data; their beadId becomes null. Phase 2 adds the in_use check (§3.10). */
    remove(id: string): Promise<void>;
    /** Saves a parsed shop product. Existing bead with the same brand + code: returned unchanged. Else: image copied to R2 (failure = saved without photo), bead created, item auto-linked. */
    saveImported(product: ImportedProduct): Promise<{ created: boolean; bead: Bead; linkedItemId: string | null; imageStored: boolean }>;
    /** Preview data for an import: draft input, existing bead, matching unlinked item. No writes. */
    previewImport(product: ImportedProduct): Promise<{ draft: BeadInput; existingBead: Bead | null; matchingItem: Item | null }>;
    /** One-click "Add to stock". See rules below. */
    addToStock(id: string, opts?: { quantity?: number; locationId?: string | null; categoryId?: string | null }): Promise<{ created: boolean; item: Item }>;
    /** Link an existing item to this bead, or unlink with null. Both must belong to the user. */
    linkItem(id: string, itemId: string | null): Promise<BeadWithStock>;
    /** Rev 2. The user's items that have no bead and are not archived, matching `q` on name or code. Sorted by name, at most 20. */
    linkCandidates(q?: string): Promise<LinkCandidate[]>;
  };
}
```

Rules behind the interface:
- **search filter:** `q` matches name, code, brand, series, colour name (LIKE with `escapeLike`, which moves from `items.ts` to a shared `app/server/inventory/sql.ts`). Filters: `brand` (case-insensitive equal), `sizeLabel`, `finish`, `colorFamily`, `shape`, `inStock` (linked item exists, not archived, `quantity > 0`), `showArchived` (default false: only beads with `archived_at is null`; true: active and archived together). Order is always name, then `id`, so paging is stable. There is no sort option (rev 2: the user decided against a sort control). `limit` 1–200, default 60.
- **facets:** brands and sizes from all the user's beads, archived ones included, so the filter menus still work with "Show archived" on. `archivedCount` counts the user's archived beads. The list page uses it to keep the toolbar (and "Show archived") on screen when every bead is archived, instead of showing the "catalog is empty" state.
- **linkCandidates:** scoped by `item.userId = userId`, `item.beadId is null`, `item.archivedAt is null`. `q` uses `escapeLike` on name and code.
- **Archived beads otherwise act like active ones:** `get`, `update`, `addToStock`, `linkItem` and auto-link all work on them. `saveImported` and `previewImport` return an archived bead as `existingBead` / `created: false`, unchanged. The UI then offers "Restore". `update` never touches `archivedAt` (it is not in `beadInputSchema`); only `setArchived` does.
- **Duplicates:** `findByCode` compares `lower(manufacturer_code)` and, when a brand is given, `lower(brand)`, like `itemService.findByCode`. `create` and `update` throw `duplicate` on a clash.
- **Auto-link on create and import:** if an item with the same brand + code exists and has no `beadId`, set its `beadId`. Never relink an item that already points to another bead.
- **addToStock:**
  1. Bead already has a linked item: return it, `created: false`, no stock change.
  2. An unlinked item with the same brand + code exists: link it, return it, `created: false`, no stock change.
  3. Otherwise create an item through `itemService.create` with the bead's fields (name, brand, series, code, size label, `sizeMm` = bead `diameterMm`, `holeMm`, shape, finish, colour name and family, material, unit, package size, price, currency, supplier, source URL, notes empty), `beadId`, a suggested category (`suggestCategoryId` with brand + series), and a **copy** of the photo under a new R2 key (`copyImage`). Each row owns its own image key, so deleting a bead never removes an item's photo. Quantity: `opts.quantity ?? bead.packageSize ?? 0`, so one shop package by default (confirmed by the user, open question 1). It is recorded as a `purchase` movement when above 0.
- **linkItem:** item must exist and belong to the user (`not_found`); an item already linked to another bead is `invalid`; the bead's previous item (if any) is unlinked in the same `db.batch`.
- **Import mapping:** `importedToBeadInput(product)` next to `importedToItemInput` in `import-item.ts`: `sizeMm` → `diameterMm`, `holeMm` → `holeMm`, everything else by name; `sizeLabel` normalised.

Wiring:
- `app/server/inventory/index.ts`: add `beads: beadService(db, userId)`.
- `itemService.create` (in `items.ts`): when `input.beadId` is undefined and the input has a code, look up the user's bead with the same brand + code and set `beadId` if that bead has no item yet. `assertRefs` also checks that a given `beadId` belongs to the user (`invalid` otherwise).
- `itemInputSchema` gets `beadId: optText(64)`. The item form does not send it, so updates leave it alone.
- `suggestCategoryId` takes `Pick<ImportedProduct, "brand" | "series" | "categoryPath">` instead of the full product.
- `app/server/images.ts`: new `copyImage(userId, key)`: checks `ownsImage`, reads the R2 object, writes it to a new key with the same content type, returns the new key. It reads R2 only and never fetches a URL. `storeRemoteImage` already uses `safeFetch` after the URL guard fix.

### 3.6 Schemas: `app/lib/schemas.ts`

- `beadInputSchema`: same helpers as `itemInputSchema` (`optText`, `optNumber`, `optEnum`). `name` required. `colorHex`: optional, `^#[0-9a-fA-F]{6}$`, stored lowercase. `colorSource`: `optEnum(COLOR_SOURCES)`. Geometry: `diameterMm` and `lengthMm` 0 < x ≤ 30, `holeMm` 0 < x ≤ 10, `beadsPerGram` 0 < x ≤ 5000 (positive, not just nonnegative, because 0 breaks the converters). `unit`: `z.enum(BEAD_UNITS).default("g")`. `sourceUrl`: `z.url()`. `imageKey`: `optText(300)`.
- `beadUpdateSchema = beadInputSchema.partial()`.
- `beadFilterSchema`: `q`, `brand`, `sizeLabel`, `finish`, `colorFamily`, `shape`, `inStock` and `showArchived` (both use the same preprocess as `lowStock`), `limit`, `offset`. No `sort` and no `BEAD_SORTS` (rev 2).
- Number fields: `optNumber` already turns the first comma into a dot, so "2,5" parses as 2.5. Every bead number field (geometry, package size, price) uses `optNumber`. Do not add a second parser.

### 3.7 URL guard

This section moved out of Phase 1. See the dependency note at the top and `docs/plans/fix-import-url-guard.md`. The section number stays so references in other notes still match.

### 3.8 Routes and UI

Register in `app/routes.ts` inside the `app-layout` layout:
`route("catalog", "routes/catalog.tsx")`, `route("catalog/new", "routes/catalog-new.tsx")`, `route("catalog/link-candidates", "routes/catalog-link-candidates.ts")` (rev 2), `route("catalog/:id", "routes/catalog-bead.tsx")`.

**`/catalog`** (`routes/catalog.tsx`)
- Loader: `beadFilterSchema.safeParse(searchParams)`, then `beads.search` and `beads.facets` in parallel. Returns `{ beads, total, facets: { brands, sizes }, archivedCount, limit }`, the props of `CatalogListView`.
- Action intent `addToStock` (`id`): calls `beads.addToStock`, returns `{ itemId, created }`. The grid button uses a fetcher; a toast says "Added to stock" or "Already in stock" with a link to the item.
- Header: title, count, buttons "Import from shop" and "Add bead" (both to `/catalog/new`).
- Toolbar: search box, filters brand, size, finish, colour family, "In stock only", "Show archived" (`?showArchived=1`), grid/table toggle (`?view=table`), "Clear filters". Same URL-driven pattern as `routes/inventory.tsx`. No sort control (rev 2).
- Archived beads (only visible with "Show archived"): card and row dimmed, with an "Archived" badge. "Add to stock" still works.
- Grid card: big colour swatch (`colorHex`) with the photo as a small inset; no hex → photo fills the swatch area; neither → placeholder. Below: code, name, size + finish. Stock badge (quantity + unit, low-stock style from `StockBadge`) or an "Add to stock" button.
- Table: swatch, code, name, brand, size, finish, D × H, ≈ beads/g, stock, action.
- Paging: "Show more" raises `limit`, like the inventory list.

**`/catalog/new`** (`routes/catalog-new.tsx`)
- Two tabs: "From shop link" and "Manual".
- Intent `import` (URL): `importFromUrl` → `beads.previewImport`. Shows the prefilled form, the shop photo as a plain `<img>` preview (display only, never sampled), a notice if the bead already exists (link to it; if it is archived, the notice says so and links to the bead page, where "Restore" is), and a notice if a stock item will be linked.
- Intent `saveImport` (URL + edited fields): re-fetches the page server-side and calls `beads.saveImported` with the user's edits applied to the parsed product, so the image URL never comes from the form. (`/items/new` takes `importImageUrl` from the form today; the catalog does not copy that.) Redirect to `/catalog/:id?sample=1`.
- Import failure (both `import` and `saveImport`, rev 2): catch `ImportError` and return status 422 with `{ intent, ok: false, url, error: { code, status? } }`. The view shows the message for that code under the URL field (§3.13). Any other error is not caught here.
- Intent `create` (manual): `beadInputSchema`, `beads.create`, redirect to `/catalog/:id`. Duplicate → 409 with a link to the existing bead.
- Form fields grouped: identity (name, brand, line, code), bead (shape, size, finish, colour name, colour family, material), purchase (package size + unit, price + currency, supplier, link), notes. Geometry and colour are edited on the detail page, where the defaults are visible.

**`/catalog/:id`** (`routes/catalog-bead.tsx`)
- Loader: `beads.get` (404 if null) and the first `beads.linkCandidates()` page. Returns `{ bead, heavyFinish: isHeavyFinish(bead.finish), linkCandidates }`. Action intents: `update`, `color` (`colorHex`, `colorSource`), `geometry` (four overrides; an empty field means "use default"; "2,5" is accepted), `image` / `removeImage` (same code as `routes/item.tsx`, including its `content-length` backstop with `IMAGE_BODY_LIMIT`; see §3.12), `addToStock`, `linkItem` (`itemId`), `unlinkItem`, `archive` / `unarchive` (`beads.setArchived`), `delete` (confirm dialog, redirect to `/catalog`).
- Header actions: "Archive" (no confirm, because it can be undone) and "Delete" (confirm). For an archived bead: a banner "This bead is archived and hidden from the catalog" with a "Restore" button.
- Layout: photo and colour panel on the left, details form on the right; one column below `md`.
- **Colour panel:** swatch, hex, "Sample from photo" button (disabled without a stored photo, with a hint why), colour picker (`<input type="color">` plus hex text field), up to 3 alternative chips after sampling. With `?sample=1` and no `colorHex` yet, the page samples once on load and saves with `colorSource: "photo"`, then removes the parameter. Otherwise sampling only fills the picker; the user saves.
- **Geometry panel:** four rows (D, H, hole, beads per gram). Each shows the value in effect, "≈" and the range for defaults, a "default"/"custom" label, an input to override, and a reset. Heavy finish → hint. `match: "none"` → "No default for this size; enter values to use this bead in designs".
- **Stock panel:** linked item: name, quantity, low-stock badge, link to `/items/:id`, "Unlink". No link: "Add to stock" button, and "Link existing item" combobox. Rev 2 settles how the combobox searches: a loader-only resource route, `GET /catalog/link-candidates?q=` (`routes/catalog-link-candidates.ts`), returns `beads.linkCandidates(q)` as JSON. The stock panel calls it with `fetcher.load` as the user types.
- **Item page** (`routes/item.tsx`): if `beadId` is set, a "Catalog bead" chip with swatch and link to `/catalog/:id`. The designer already built it: `components/catalog/catalog-bead-chip.tsx` (`CatalogBeadChip`). The item loader adds `bead: { id, name, colorHex, imageKey, manufacturerCode } | null`, read with the user's id.

**Sidebar** (`routes/app-layout.tsx`): `NAV` becomes groups with labels: **Stock** (Inventory, Add item, Low stock, Categories, Locations), **Studio** (Catalog; Designs arrives in Phase 2), and Settings outside groups. Polish labels are "Zapasy" and "Pracownia" (rev 2, decided). The designer already built this with `SwatchBookIcon`. Active state for `/catalog/*` with `startsWith`.

**Prototype handover (rev 2).** The designer built every catalog screen on mock data. The views in `app/components/catalog/` are done. The routes `catalog.tsx`, `catalog-new.tsx` and `catalog-bead.tsx` are thin shells with `TODO(implementer)` notes. The implementer must:
1. **Replace the mock.** Give each route a real `loader` and `action` and pass the results to the views. Then delete `components/catalog/mock-data.ts`. Nothing may import it afterwards.
2. **Use the real types.** In `components/catalog/types.ts`, make `BeadGeometryView`, `BeadStockView`, `ColorSampleView` and `LinkCandidate` aliases of the service and `beading` types (`BeadGeometry`, `BeadStock`, `ColorSample`, `LinkCandidate`), so the two cannot drift apart. `BeadListItem` and `BeadDetail` stay as the view's needs; a `BeadWithStock` must type-check against both.
3. **Match the `intent` names the views already post:**

   | Route | Intents |
   |---|---|
   | `/catalog` | `addToStock` (field `id`) |
   | `/catalog/new` | `import`, `saveImport`, `create` |
   | `/catalog/:id` | `color`, `geometry`, `image`, `removeImage`, `linkItem` (field `itemId`), `unlinkItem`, `archive`, `unarchive`, `delete`, `update`, plus `addToStock` (from the stock panel) |

   An unknown intent returns 400, as in `routes/item.tsx`. The action result for `/catalog/new` must match the `NewBeadActionData` type in `components/catalog/bead-new-view.tsx`, extended with the import error from §3.13.
4. **Provide the extra loader data the views need:** `BeadStock.itemName` (§3.5), `archivedCount` (from `facets`), and the link-candidates route above.
5. **Polish decimal commas.** Number inputs (geometry, package size, price) show the current value with the user's decimal separator: "2,5" in Polish, "2.5" in English. Put a small `formatDecimalInput(value, lang)` in `components/catalog/format.ts`. On save, the action accepts both "2,5" and "2.5" (`optNumber`, §3.6).
6. **Load the colour sampler lazily.** Pass `sampler = (src) => import("~/lib/beading/sample-image.client").then((m) => m.sampleImageColor(src))` to `BeadDetailView`. Never import `sample-image.client.ts` at the top of a route module: it must stay out of the server bundle.
7. **Fix the console errors.** The verifier saw a hydration mismatch and an "Invalid hook call" in the browser console on `/catalog`. Find the cause first, then fix it. Do not hide the warning (no `suppressHydrationWarning` unless the cause is a value that really differs between server and browser, such as a date in the user's time zone). Afterwards, `/catalog`, `/catalog/new` and `/catalog/:id` load with no errors in the console (acceptance 32).
8. **Item page chip.** Render `CatalogBeadChip` on `routes/item.tsx` (see above).

**UI states** (designer specifies, verifier checks):
| State | Behaviour |
|---|---|
| Empty catalog | `Empty` component: short explanation, primary "Import from shop", secondary "Add manually" |
| No results | "No beads match" + "Clear filters" |
| Loading | Navigation pending: list keeps old results, dimmed (`aria-busy`). Import submitting: button spinner, inputs disabled. Sampling: spinner on the button |
| Import error | Inline message under the URL field that says what went wrong, one message per `ImportError.code` (§3.13). The form keeps the URL |
| Photo too large | Over 5 MB: the photo panel refuses it in the browser with the existing `item.errors.imageTooLarge` toast. Up to 5 MB: upload works (§3.12) |
| Image not stored | Bead saved; warning toast "Saved without photo"; colour panel hint |
| Sampling failed | `usedPixels` 0 or decode error: inline message, picker stays usable |
| Duplicate | Alert with link to the existing bead (also when it is archived) |
| Archived | Hidden from the list by default; with "Show archived" dimmed with a badge; detail page banner with "Restore" |
| Add to stock | Toast with link; button becomes the stock badge |
| 375 px | Grid 2 columns; filters move into a `Sheet` behind a "Filters" button with an active-filter count; table view scrolls sideways with the swatch and name columns visible first; detail page one column, colour panel first; tap targets at least 44 px |
| Dark mode | Swatch has a 1 px border so black and white beads stay visible on both themes |

### 3.9 MCP tools: `app/server/mcp/catalog-tools.ts`

Handlers live in their own module so tests can call them without an MCP transport; `server.ts` only registers them.

```ts
export function catalogTools(inv: Inventory, baseUrl: string, deps = { fetchProduct: importFromUrl }) {
  return {
    searchCatalog(args: SearchCatalogArgs): Promise<{ total: number; beads: SerializedBead[] }>;
    importToCatalog(args: { url: string; save: boolean }): Promise<unknown>;
  };
}
```

- `search_catalog` (read-only): `query`, `brand`, `sizeLabel`, `finish`, `colorFamily`, `shape`, `inStockOnly`, `includeArchived` (default false, maps to `showArchived`), `limit`, `offset`; parsed again with `beadFilterSchema`. Each bead: fields without `userId` and `archivedAt`, plus `archived: boolean` (same as `serializeItem`), `colorHex`, `geometry` (resolved values, `source`, `approximate: true`), `stock`, `imageUrl` (absolute), `appUrl` (`/catalog/:id`).
- `import_to_catalog`: `url`, `save` (default false). Without save: `{ product, existingBead, matchingItem }`. With save: `{ created, bead, linkedItemId, imageStored }`. Colour is not set by this tool (sampling needs a browser); the description says so. The page is fetched only through `importFromUrl` (the default `deps.fetchProduct`) and the image only through `storeRemoteImage`. Both use `safeFetch`, so this tool has no fetch of its own.
- Errors go through the existing `guard` (`InventoryError`, `ImportError`, `ZodError`). For `ImportError`, MCP clients still get the English `message`, not the `code` (rev 2, §3.13). The existing messages stay as they are.
- Update the server `instructions` string: the catalog is separate from stock, `search_catalog` before `import_to_catalog`, `create_item` links to a catalog bead with the same brand + code.
- Update the MCP tool list in `README.md`.

### 3.10 Contracts for later phases (not built now)

- **Phase 2 palette entry** `{ beadId?, itemId?, hex, code, symbol, label }` keeps its own copy of `hex`, `code` and `label`, so unlinking a bead never breaks a saved design. `beadId` and `itemId` sit in JSON (no foreign key), so `designService` must check they belong to the user when saving (Phase 6 security check).
- **Phase 2 delete rule (user decision):** `beads.remove` must refuse with `InventoryError` code `in_use` (a new code in the `InventoryError` union) when any of the user's design palettes references the bead. It finds them with a `json_each` query over the user's designs, scoped by `userId`. The UI and the MCP error message point the user to archive instead. The delete dialog shows how many designs use the bead and offers "Archive". Archived beads stay usable in existing designs and are hidden from the palette picker by default. Phase 1 already has everything archive needs (`archivedAt`, `setArchived`, `showArchived`).
- **Phase 2 geometry:** stitch code calls `resolveGeometry(bead)` and uses `diameterMm` and `lengthMm`. Custom colours with no bead use `resolveGeometry({ sizeLabel, shape })` from the design's bead size. Phase 2 adds `beads.getMany(ids)` when it needs it.
- **Phase 3:** `hexToRgb`, `rgbToLab`, `nearestColor` for photo to pattern.
- **Phase 6:** `beadsToGrams` / `gramsToBeads` for need vs stock; `item.beadId` and `BeadStock` for the stock side.

### 3.11 i18n keys (en and pl, `app/locales/*/translation.ts`)

`nav.catalog`, `nav.groupStock`, `nav.groupStudio`, and a new `catalog` block:
- list: `title`, `description`, `count` (plural), `searchPlaceholder`, `allBrands`, `allSizes`, `allFinishes`, `allColors`, `inStockOnly`, `showArchived`, `archivedBadge`, `clearFilters`, `filters`, `activeFilters` (plural), `viewGrid`, `viewTable`, `showMore`, `empty.title`, `empty.description`, `noResults`
- columns: `code`, `name`, `brand`, `size`, `finish`, `dimensions`, `beadsPerGram`, `stock`
- actions: `import`, `addManual`, `addToStock`, `inStock`, `addedToStock`, `alreadyInStock`, `openItem`, `linkItem`, `linkItemPlaceholder`, `unlinkItem`, `archive`, `unarchive`, `archived`, `archivedNotice`, `unarchived`, `delete`, `deleteConfirm`, `save`, `saved`
- new: `new.title`, `new.fromShop`, `new.manual`, `new.urlLabel`, `new.fetch`, `new.exists`, `new.existsArchived`, `new.willLink`, `new.importFailed` (kept as the fallback for an unknown code), `new.savedWithoutPhoto`, `new.duplicate`
- import errors (rev 2), one key per `ImportErrorCode` from §3.13: `new.importErrors.invalid_url`, `.blocked_host`, `.redirect`, `.http_status` (takes `{{status}}`), `.not_html`, `.too_large`, `.timeout`, `.unreachable`, `.no_product`. Each says what happened and what to do next, for example "This page is too large to read. Check that the link opens a single product." The keys copy the code names on purpose, so the code-to-key map is checked by the type system.
- form groups and fields: `form.identity`, `form.bead`, `form.purchase`, `form.notes` (reuse existing `item.*` field labels where they exist; do not duplicate them). Rev 2: drop `form.line`. The series field uses the existing `item.fields.series` ("Seria"/"Series").
- colour: `color.title`, `color.sample`, `color.sampling`, `color.sampleFailed`, `color.noPhoto`, `color.pick`, `color.hex`, `color.alternatives`, `color.fromPhoto`, `color.manual`
- geometry: `geometry.title`, `geometry.diameter`, `geometry.length`, `geometry.hole`, `geometry.beadsPerGram`, `geometry.default`, `geometry.custom`, `geometry.reset`, `geometry.approx`, `geometry.noDefault`, `geometry.heavyFinish`, `geometry.uncertain`
- stock: `stock.title`, `stock.linked`, `stock.notLinked`
- item page: `item.catalogBead`
- `app.name` already changed to Cimelia Studio by the rename; not part of this phase.

Polish terms to settle with content-i18n: "katalog koralików", "koralik", "na stanie", "dodaj do magazynu", "średnica", "długość (wzdłuż otworu)", "otwór", "szt./g", "archiwizuj" / "przywróć" / "pokaż zarchiwizowane" (reuse the item wording if it exists). Grams always with "≈" ("≈ 38 szt./g").

**Terms already decided (rev 2, user and copy pass).** Use these exactly:

| Concept | en | pl | Note |
|---|---|---|---|
| `series` field | Series | Seria | Not "Linia" |
| Sidebar group, stock | Stock | Zapasy | |
| Sidebar group, studio | Studio | Pracownia | |
| Brick stitch | brick stitch | brick stitch | Loanword, until the user says otherwise |
| Peyote stitch | peyote stitch | ścieg peyote | |
| Loom weaving | loom weaving | tkanie na krośnie | |
| Stringing | stringing | nawlekanie | |

The four stitch terms are not used in Phase 1. They are listed here so Phase 2 (stitches) uses the same words.

### 3.12 Body size limit for the bead photo (rev 2)

**Today.** The Worker checks every request's declared size before anything reads the body: `checkBodySize` in `app/server/body-limit.ts`, called from `workers/app.ts`. The cap is 64 KB for every body. The one exception is POST `/items/:id`, which may be `MAX_IMAGE_BYTES` (5 MB, `app/lib/images.ts`) + 64 KB. Without a change here, every catalog photo over 64 KB gets a 413, and the user sees an error screen.

**Change.** `bodyLimitFor(method, pathname)` keeps its interface. Inside, it gives the image cap to a POST on either of two routes:
- `/items/:id`, except `id` = `new`;
- `/catalog/:id`, except `id` = `new` or `link-candidates`.

Every other request keeps 64 KB, including `/catalog`, `/catalog/new` and `/catalog/link-candidates`. The rules that already apply to `/items/:id` apply to `/catalog/:id` in the same way:
- the single-fetch suffixes `.data` and `/_.data`, and a trailing slash, name the same route;
- the reserved segment is compared after `decodeURIComponent` and case-insensitively, so `/catalog/NEW` and `/catalog/%6Eew` count as `new`;
- PUT, PATCH and DELETE keep 64 KB;
- a deeper path (`/catalog/x/extra`) keeps 64 KB.

Inside the module, a small list of `{ prefix, reserved }` pairs replaces the single `/items/` regex. Adding a third upload route later is then one line.

**Name.** Rename `ITEM_BODY_LIMIT` to `IMAGE_BODY_LIMIT`, since it now covers two routes. Update its one user, `routes/item.tsx`. `routes/catalog-bead.tsx` uses it for the same in-action backstop: if `content-length` is over `IMAGE_BODY_LIMIT`, return 400 before `request.formData()`.

**In the browser.** The photo panel already refuses a file over 5 MB with the `item.errors.imageTooLarge` toast (`isImageTooLarge`). Keep that, so a too-large photo never reaches the 413.

### 3.13 Import error codes (rev 2)

**Today.** `ImportError` (`app/server/import/url-guard.ts`) only carries an English message. `importFromUrl` (`app/server/import/index.ts`) adds more English messages. The catalog import screen can only show one generic "Couldn't read this page". There are also two gaps:
- A network failure (`TypeError` from `fetch`) is not an `ImportError`.
- A timeout before the response headers arrive (`TimeoutError` from `AbortSignal.timeout`) is not an `ImportError` either.

Both escape the route's `catch`, so the user gets an error screen instead of a message.

**Change.** `ImportError` gets a stable `code`, plus an optional HTTP `status`:

```ts
export type ImportErrorCode =
  | "invalid_url"   // not a URL, or not http(s)
  | "blocked_host"  // IP literal, localhost, empty label; also on a redirect hop
  | "redirect"      // redirect without Location, invalid Location, too many redirects
  | "http_status"   // the page answered non-2xx; `status` is set
  | "not_html"      // content-type is not HTML
  | "too_large"     // page over the size cap (declared or while reading)
  | "timeout"       // the 10 s deadline passed (headers or body)
  | "unreachable"   // network failure: DNS, connection refused, TLS
  | "no_product";   // HTML read, but no product name found

export class ImportError extends Error {
  constructor(readonly code: ImportErrorCode, message: string, readonly status?: number);
}
```

- Every existing `throw new ImportError(...)` gets its code. The English messages stay exactly as they are, because MCP clients and the existing tests read them.
- `importFromUrl` wraps its whole fetch:
  - if the signal has aborted, throw `ImportError("timeout")`;
  - if `fetch` threw a `TypeError`, throw `ImportError("unreachable", "The page could not be reached")`;
  - an `ImportError` passes through unchanged.
- `safeFetch` stays as it is and still passes a `TypeError` through. The existing test "passes a fetch TypeError through unchanged" stays green.
- `storeRemoteImage` (`app/server/images.ts`) currently checks the message with `/too large/i`. Change it to check `e.code === "too_large"`, so rewording a message can never change behaviour.
- **UI (`/catalog/new`):** the action returns `error: { code, status }`. The view looks up `catalog.new.importErrors.<code>` (§3.11) and passes `status` for `http_status`. If the code is unknown, it falls back to `catalog.new.importFailed`. The message is shown under the URL field with `aria-describedby`, as in the prototype.
- **MCP:** no change. `guard` still returns `e.message` in English.
- **`/items/new`:** no change in this phase (it still shows its generic message). It does stop showing an error screen on a network failure or an early timeout, because those are now `ImportError`s and its existing `catch` returns 422.

## 4. Steps

Owners: **I** implementer, **D** designer, **T** tester, **C** content-i18n, **S** security-auditor, **V** verifier. "∥" marks steps that can run at the same time.

| # | Step | Files | Owner | Depends on |
|---|---|---|---|---|
| 0 | Check that `docs/plans/fix-import-url-guard.md` is merged (`safeFetch` exported from `app/server/import`). If not, stop and report to the chief | – | I | – |
| 1 | Schema: `bead` table (with `archived_at`), `item.beadId`, indexes, types; domain constants. Run `db:generate`; read the SQL against §3.1 | `app/server/db/schema.ts`, `app/lib/domain.ts`, `migrations/0001_*.sql`, `migrations/meta/*` | I | 0 |
| 2 ∥ | Geometry module | `app/lib/beading/geometry.ts` | I | – |
| 3 ∥ | Colour module + browser sampler | `app/lib/beading/color.ts`, `app/lib/beading/sample-image.client.ts` | I | – |
| 4 ∥ | Pure tests from this plan (red first) | `test/beading-geometry.test.ts`, `test/beading-color.test.ts` | T | – (interfaces in §3.2–3.3) |
| 5 ∥ | UI spec and presentational components: swatch, bead card, colour panel, geometry rows, filter bar (incl. mobile sheet), sidebar groups. **Done (rev 2)**, on mock data; see §3.8 "Prototype handover" | `app/components/catalog/*.tsx`, `app/routes/app-layout.tsx` | D | – |
| 6 | Schemas | `app/lib/schemas.ts` | I | 1 |
| 7 | Images: `copyImage` (reads R2 only, no fetch) | `app/server/images.ts` | I | 0 |
| 7a ∥ | Body limit for POST `/catalog/:id` (§3.12): `bodyLimitFor` route list, rename `ITEM_BODY_LIMIT` to `IMAGE_BODY_LIMIT`, update `routes/item.tsx` | `app/server/body-limit.ts`, `app/routes/item.tsx` | I | – |
| 7b ∥ | Import error codes (§3.13): `ImportErrorCode`, codes on every throw, wrap timeout and network errors in `importFromUrl`, `storeRemoteImage` checks the code | `app/server/import/{url-guard,index}.ts`, `app/server/images.ts` | I | 0 |
| 7c ∥ | Tests for 7a and 7b (red first). The Worker and backstop tests for `/catalog/:id` need the route from step 12, so add those after it | `test/body-limit.test.ts`, `test/import-guard.test.ts`, `test/images.test.ts` | T | interfaces in §3.12–3.13 |
| 8 | Service: `beads.ts` (incl. `setArchived` and the `showArchived` filter), shared `sql.ts` (`escapeLike`), `importedToBeadInput`, `suggestCategoryId` signature, `itemService` auto-link + `assertRefs`, wiring in `index.ts` | `app/server/inventory/{beads,sql,items,import-item,index}.ts` | I | 1, 2, 6, 7 |
| 9 ∥ | Service tests | `test/beads.test.ts` | T | interface §3.5; run after 8 |
| 10 | MCP handlers and registration; README tool list | `app/server/mcp/catalog-tools.ts`, `app/server/mcp/server.ts`, `README.md` | I | 8 |
| 11 ∥ | MCP tool tests | `test/mcp-catalog.test.ts` | T | 10 |
| 12 | Routes: loaders and actions for `/catalog`, `/catalog/new`, `/catalog/:id`, the `/catalog/link-candidates` resource route, route config, `CatalogBeadChip` on the item page. Follow every point of §3.8 "Prototype handover": intent names, real types, `itemName` / `archivedCount` / link candidates, decimal commas, lazy sampler, import error codes, delete `mock-data.ts`. en keys plus a first pl draft so `locales.test.ts` passes | `app/routes/{catalog,catalog-new,catalog-bead,item}.tsx`, `app/routes/catalog-link-candidates.ts`, `app/routes.ts`, `app/components/catalog/{types,format}.ts`, `app/components/catalog/mock-data.ts` (delete), `app/locales/{en,pl}/translation.ts` | I | 5, 7a, 7b, 8 |
| 12a | Console errors on `/catalog` (hydration mismatch, "Invalid hook call"): reproduce in the dev server, find the cause, fix it, then check all three catalog pages show a clean console | whatever the cause is in | I | 12 |
| 13 | Copy pass: Polish and English wording, terminology, plurals, the nine `importErrors` messages. Apply the decided terms in §3.11 | `app/locales/{en,pl}/translation.ts` | C | 12 |
| 14 ∥ | e2e smoke, plus route tests for the catalog actions | `e2e/catalog.smoke.*` (follow whatever runner `e2e/` already uses; if none, a manual checklist run by the verifier), `test/catalog-routes.test.ts` | T | 12 |
| 15 ∥ | Security review: userId scoping in `beads.ts` (incl. `setArchived`, `linkCandidates`), `items.ts` auto-link, the link-candidates route, MCP handlers; `copyImage`; no direct `fetch` in new code (all outside fetches go through `importFromUrl` / `storeRemoteImage`); `?sample=1` write path; the wider body cap only on POST `/catalog/:id`; import error codes reveal nothing the English messages did not | read-only | S | 10, 12 |
| 16 | Gate: typecheck, tests, build, browser check at 375 and 1280 px, light and dark, browser console clean on the three catalog pages, a 1–5 MB photo uploads on `/catalog/:id` | – | V | 12a, 13, 14, 15 |

## 5. Acceptance criteria

Data and migration
1. `migrations/0001_*.sql` contains only these statements:
   - `CREATE TABLE bead`, with a nullable `archived_at integer` column and no default;
   - `ALTER TABLE item ADD bead_id`;
   - index statements, including `bead_user_archived_idx`.

   No `DROP TABLE`, no `__new_`, no `INSERT`.
2. Migrations apply in the vitest setup and existing tests still pass unchanged.
3. A user's existing items all have `beadId = null` after the migration and no `bead` rows exist. A newly created bead has `archivedAt = null`.

Geometry and colour
4. `resolveGeometry({ brand: "TOHO", series: "Round", sizeLabel: "8/0" })` gives D 3.0, H 2.5, hole 0.95, bpg 42, `match: "line"`, every `source` `"default"`.
5. A bead with only `sizeLabel: "11/0"` and no shape gets the generic round row (`match: "generic"`); `{ sizeLabel: "11/0", shape: "cylinder" }` gets the Delica 11/0 values.
6. Per-field overrides win and are marked `"custom"`; other fields keep their defaults.
7. `deltaE2000` matches all 34 Sharma 2005 pairs to 4 decimals.
8. `sampleBeadColor` on a synthetic image (white background, cobalt centre, a few white highlight pixels) returns a hex within ΔE00 < 2 of the cobalt.

Service and isolation
9. Every `beadService` method and both MCP handlers return or change only the caller's rows; another user's bead id gives `not_found` and another user's item id gives `not_found` or `invalid`.
10. Creating a bead with the same brand + code (any letter case) as an existing bead of the same user throws `duplicate`; another user can create it.
11. Importing the royal-stone fixture creates a bead with brand TOHO, series Round, code TR-08-8, size 8/0, `diameterMm` 3, `holeMm` 1, price 4.3 PLN, package 10 g. Importing it again returns `created: false` and the same bead.
12. If the user already has an unlinked item TOHO TR-08-8, importing or creating that bead links the item. Creating the item after the bead links it too.
13. `addToStock` on a bead with package size 10 g creates one item linked to the bead with quantity 10 and one `purchase` movement, with its own image key (different from the bead's when the bead has a photo). A second call returns the same item and does not change stock.
14. Deleting a bead sets the linked item's `beadId` to null, keeps the item and its photo, and deletes only the bead's R2 object.
15. Archiving a bead hides it from `search` (and `search_catalog`) unless `showArchived` / `includeArchived` is set. Unarchiving brings it back. Its stock link, image and fields stay the same. A duplicate of an archived bead (same brand + code) is still refused, and importing it again returns the archived bead with `created: false`.

Fetching
16. No new file in this phase calls `fetch` directly. `import_to_catalog` and the `/catalog/new` import fetch only through `importFromUrl` and `storeRemoteImage` (both on `safeFetch` from `docs/plans/fix-import-url-guard.md`).

UI
17. `/catalog` shows the empty state for a new user; after one import it shows the bead with swatch and stock state; every filter changes the URL and the result list; "Clear filters" resets them.
18. "Add to stock" from the grid works without leaving the page and the card then shows the stock badge.
19. After import, `/catalog/:id?sample=1` fills `colorHex` from the R2 photo once; the swatch appears in the grid.
20. The geometry panel shows "≈" for every default value and for beads per gram; overriding and resetting a value persists.
21. At 375 px: no horizontal page scroll, filters open in a sheet, detail page is one column. Dark mode: black and white swatches are visible.
22. Sidebar shows the Stock and Studio groups in both languages; `/catalog/...` highlights Catalog.
23. "Archive" on `/catalog/:id` removes the bead from `/catalog`. "Show archived" lists it dimmed with a badge. "Restore" on its page brings it back. "Delete" still works in Phase 1.

Quality
24. `pnpm --dir studio typecheck` and `pnpm --dir studio test` pass; en and pl keys match.

Photo size limit (rev 2)
25. `bodyLimitFor("POST", path)` gives `MAX_IMAGE_BYTES` + 64 KB for `/catalog/x`, `/catalog/x.data`, `/catalog/x/_.data` and `/catalog/x/`. It gives 64 KB for `/catalog/new` (and `.data`, `/_.data`, `NEW`, `%6Eew`, trailing slash), `/catalog/link-candidates`, `/catalog`, `/catalog/x/extra`, and for PUT, PATCH and DELETE on `/catalog/x`. Every existing `/items/...` case keeps its current result.
26. Through the Worker, POST `/catalog/<id>.data` with an `intent=image` multipart body of exactly the cap is not refused (no 411 or 413), and the whole body reaches the action. One byte over the cap gets 413 with 0 bytes read. In the browser, a 1–5 MB photo uploads on `/catalog/:id` and shows up in the photo panel.

Import errors (rev 2)
27. Every `ImportError` thrown by `assertImportableUrl`, `safeFetch`, `readCapped` and `importFromUrl` has one of the nine codes in §3.13, and `http_status` errors carry the HTTP status. The English messages are unchanged.
28. `importFromUrl` never lets a raw `TypeError` or `TimeoutError` escape: a network failure becomes `unreachable`, and a deadline that passes before or after the headers becomes `timeout`.
29. On `/catalog/new`, a failed import shows the en or pl message for its code under the URL field (for example, an HTTP 404 shows a message that includes 404), and the URL stays in the field. The MCP tool `import_to_catalog` still returns the English message. `storeRemoteImage` decides "Image is too large" by the code, not by the message text.

Prototype handover (rev 2)
30. `app/components/catalog/mock-data.ts` no longer exists, and nothing imports it. The three catalog routes and the link-candidates route read only real data, scoped to the signed-in user.
31. Every `intent` in the table in §3.8 does what §3.8 says. An unknown intent returns 400. The stock panel shows the linked item's name. With every bead archived, `/catalog` shows the toolbar (so "Show archived" can be turned on), not the empty state.
32. `/catalog`, `/catalog/new` and `/catalog/:id` load and hydrate with no errors in the browser console. No hydration mismatch, no "Invalid hook call".
33. In Polish, the geometry, package size and price inputs show "2,5" and accept "2,5" and "2.5". In English they show "2.5". `sample-image.client.ts` is not in the server build output. The item page shows `CatalogBeadChip` for a linked item and nothing for an unlinked one. The series field is labelled "Seria"/"Series". The sidebar groups read "Zapasy"/"Pracownia" in Polish. There is no sort control on `/catalog`.

## 6. Tests

All Vitest tests run in workerd (`pnpm --dir studio test`).

**`test/beading-geometry.test.ts`** (pure)
- Each table row from research §1.1 resolves to its listed values (table-driven).
- Brand case: `TOHO`, `Toho`, `toho` give the same row.
- Delica by code: `{ brand: "Miyuki", manufacturerCode: "DB-0010", sizeLabel: null }` resolves to Delica 11/0; `DBM-` to 10/0; `DBL-` to 8/0.
- Generic fallback: round 11/0, cylinder 11/0, null shape treated as round.
- Unknown size (`"3mm"`, null): `match: "none"`, fields null, `source` `"none"`; custom fields still returned.
- Overrides: one field custom, three default.
- Ranges and `uncertain`: Miyuki 8/0 `lengthMm` range `[2.2, 2.7]`; Miyuki 6/0 and Toho Aiko list `beadsPerGram` as uncertain.
- `normalizeSizeLabel`: `"11/0"`, `"11/o"`, `"11o"`, `"11 / 0"`, `"size 11"` → `"11/0"`; `"8.0"` → `"8/0"`; `"3mm"`, `""`, null → null.
- `beadsToGrams(1000, { beadsPerGram: 42 })` → 23.8; `gramsToBeads(10, { beadsPerGram: 42 })` → 420; null bpg → null.
- `isHeavyFinish`: metallic, galvanized, silver-lined true; transparent, matte false.

**`test/beading-color.test.ts`** (pure)
- `hexToRgb` for `#fff`, `#FFFFFF`, `#1a2b3c`; invalid strings → null. `rgbToHex` round trip, lowercase output.
- `rgbToLab`: white → (100, 0, 0) ± 0.01; black → (0, 0, 0); `#ff0000` → (53.24, 80.09, 67.20) ± 0.05.
- `deltaE2000`: all 34 pairs from Sharma, Wu, Dalal (2005), copied from the paper's supplementary table, to 4 decimals. Symmetry: d(x, y) = d(y, x). Identity: d(x, x) = 0.
- `nearestColor`: picks the expected index; empty list → -1; ties → first.
- `sampleBeadColor`:
  - white background, cobalt disc in the centre → cobalt within ΔE00 < 2;
  - same with 5% pure-white highlight pixels inside the disc → still within ΔE00 < 2 (L* > 92 dropped);
  - black background, dark bead → background removed, not returned as the colour;
  - image that is all background → `null` or `usedPixels: 0`;
  - two-colour bead (half gold, half blue) → `alternatives` contains both, within ΔE00 < 5;
  - same input twice → identical output (deterministic k-means).

**`test/beads.test.ts`** (D1 integration, `makeUser` pattern from `test/inventory.test.ts`; pass a fake `Deps` so no network is used)
- create: normalises `sizeLabel` (`"11o"` → `"11/0"`) and lowercases `colorHex`; rejects an invalid hex via the schema.
- duplicate by brand + code, case-insensitive; another user may create the same bead.
- search: `q` on name, code, colour name; each filter alone; `inStock` (linked item with quantity > 0 yes; quantity 0 no; archived no); always sorted by name, and two beads with the same name keep a stable order across pages; paging total. (Rev 2: the "sort by code" test is dropped, since `sort` is gone.)
- facets: only the user's own brands and sizes, distinct, sorted. `archivedCount` is 0 for a new user, then counts archived beads only, and never counts another user's beads.
- get: returns `stock` (with `itemName`) and `geometry`; null for an unknown id.
- linkCandidates (rev 2): returns only the user's items with no bead; leaves out archived items and items linked to any bead; `q` matches name and code (a `%` or `_` in `q` is matched literally); at most 20 results.
- update: geometry override set and cleared (null); duplicate clash on code change.
- remove: linked item keeps its data, `beadId` null; bead image deleted from R2 (put a small object first), item image still there.
- setArchived:
  - archive sets `archivedAt`; unarchive clears it; the linked item and `imageKey` do not change;
  - `search` hides the archived bead by default and shows it with `showArchived: true`; `total` counts match;
  - `facets` still include the archived bead's brand and size;
  - `update` with an `archivedAt` key in the input has no effect (the schema strips it);
  - `create` with the same brand + code as an archived bead → `duplicate`;
  - `saveImported` of an archived bead → `created: false`, still archived;
  - `addToStock` works on an archived bead.
- saveImported with the royal-stone fixture (`parseProductPage(fixture, URL_)`): fields as in acceptance 11; fake `storeRemoteImage` called once with the fixture image URL; second call `created: false`. Fake that throws `ImageError` → bead saved, `imageStored: false`, `imageKey` null.
- previewImport: returns `existingBead` and `matchingItem` without writing (row counts unchanged).
- auto-link: item first then bead; bead first then item (`items.create`); an item already linked to bead A is not relinked to bead B.
- addToStock: the three cases in §3.5; quantity from `opts.quantity` wins over package size; package size null → quantity 0 and no movement; photo copied to a new key (real `copyImage` on local R2).
- linkItem: link, relink (previous item unlinked), unlink; item linked to another bead → `invalid`.
- **Cross-user isolation:** Bob cannot `get`, `update`, `setArchived`, `remove`, `addToStock`, `linkItem` Alice's bead (`not_found`); Alice cannot link Bob's item; Bob's `search`, `facets` and `linkCandidates` never contain Alice's rows; `items.create` with `beadId` of Alice's bead as Bob → `invalid`; `items.create` by Bob with TOHO TR-08-8 does not link to Alice's bead.

URL guard tests (`test/import-guard.test.ts`) belong to `docs/plans/fix-import-url-guard.md` and must already pass before this phase starts.

**`test/mcp-catalog.test.ts`** (D1 integration through `catalogTools`)
- `searchCatalog` as Alice returns only Alice's beads, with `imageUrl` absolute, no `userId` or `archivedAt` field, and `archived: false`. An archived bead is left out unless `includeArchived: true`.
- `importToCatalog({ save: false })` with a fake `fetchProduct` returning the fixture product: no rows written; `existingBead` set when Alice already has it, null for Bob.
- `importToCatalog({ save: true })` as Bob creates Bob's own bead even when Alice has the same one.

**`test/body-limit.test.ts`** (rev 2; add to the existing file, mirroring lines 361–405)
- Add the catalog bead route module to the `routes` map at the top of the file, next to `~/routes/item`, so the Worker tests can reach `/catalog/:id`.
- In `describe("bodyLimitFor(method, path) ...")`, rename it to say "image cap" instead of "item image cap", and add:
  - image cap: `POST /catalog/x`, `/catalog/x.data`, `/catalog/x/_.data`, `/catalog/x/`;
  - 64 KB: `POST /catalog/new`, `/catalog/new.data`, `/catalog/new/_.data`, `/catalog/NEW`, `/catalog/%6Eew`, `/catalog/new/`, `/catalog/link-candidates`, `/catalog/link-candidates.data`, `/catalog`, `/catalog/x/extra`; `PUT`, `PATCH`, `DELETE /catalog/x`.
  - Keep the literals independent of the code (64 × 1024, and 5 × 1024 × 1024 + 64 × 1024), as the existing test does.
- New `describe("Worker: catalog photo upload")`, copying the single-fetch test at lines 393–405:
  - sign up, create a bead for that user, POST `/catalog/<id>.data` with `intent=image` and a body of exactly the cap: status is not 411 or 413, and `meter.pulled` equals the body length;
  - the same with one byte more: 413, and `meter.pulled` is 0;
  - POST `/catalog/new.data` with a 65 KB body: 413.
- The in-action backstop is tested in `test/images.test.ts` (the `item.tsx image upload refuses an oversize Content-Length` block, near line 462). Add the same test for the `/catalog/:id` action: a `content-length` over `IMAGE_BODY_LIMIT` → 400, and the body is not read.

**`test/import-guard.test.ts`** (rev 2; add `describe("ImportError codes")`)
- `assertImportableUrl`: `"not a url"` and `"ftp://x.example/"` → `invalid_url`; `"http://127.0.0.1/"`, `"http://localhost/"`, `"http://[::1]/"` → `blocked_host`.
- `safeFetch`: a redirect to `http://127.0.0.1/` → `blocked_host`; a 302 without Location, an invalid Location, and 4 redirects → `redirect`. A raw `TypeError` still passes through (the existing test stays).
- `importFromUrl`:
  - a 404 page → `http_status` with `status: 404`;
  - a PDF → `not_html`;
  - an oversize Content-Length, and an endless page → `too_large`;
  - a page with no product → `no_product`;
  - `fetch` rejecting with `TypeError` → `unreachable`;
  - headers that never arrive (use `fastTimeouts()` and a `fetch` that waits for the signal) → `timeout`;
  - a body that stalls (the existing stalled-body test) → `timeout`.
- Every case above also checks that `message` equals today's English text, so MCP output does not change.
- `storeRemoteImage`: a too-large image is still `ImageError("Image is too large")`, and a blocked host is still "Image URL not allowed".

**`test/catalog-routes.test.ts`** (rev 2; D1 integration. Call the route `loader` and `action` directly with a signed-in context, the way `test/images.test.ts` calls the item action with `runAction` and `sessionFor`. Fake `importFromUrl` with `vi.mock`)
- `/catalog/new` action `import`: an `ImportError("http_status", ..., 404)` → status 422 and `{ ok: false, url, error: { code: "http_status", status: 404 } }`; an `ImportError("blocked_host")` → `error.code` is `blocked_host`. `saveImport` with a failing re-fetch → the same shape.
- `/catalog/:id` action: each intent in the §3.8 table changes what it should; `geometry` with `diameterMm=2,5` stores 2.5, and an empty field stores null; an unknown intent → 400; another user's bead id → 404.
- `/catalog` loader returns `archivedCount`; a user whose only bead is archived gets `total: 0` and `archivedCount: 1`.
- `/catalog/link-candidates?q=` returns only the signed-in user's unlinked items.
- No test file and no route imports `~/components/catalog/mock-data`. The import fails to resolve, which proves the file is gone.

**e2e smoke** (tester, `e2e/`): sign up, open `/catalog` (empty state), add a bead manually, set a colour with the picker, override D (type "2,5" in Polish), upload a photo between 1 and 5 MB, add to stock, open the linked item, see the catalog chip, archive the bead (gone from the list), turn on "Show archived" (listed with a badge), restore it, delete the bead, item still listed. Try an import with a link that returns 404 and check the message. Fail the run on any browser console error. Run at 375 px and 1280 px.

## 7. Risks

- **Data loss in the migration (high):** if drizzle-kit rebuilds `item`, the `stock_movement` cascade wipes history. Mitigated by acceptance 1; the implementer stops if the SQL is a rebuild.
- **userId scoping:** every bead query has `own`; the item join must also match `item.userId = userId` (not just `item.beadId = bead.id`). Auto-link in `items.create` must look up beads with the user's id only. `linkItem` and `assertRefs` check both sides. Covered by the isolation tests and step 15.
- **SSRF in import:** the guard gaps are fixed separately, before this phase (`docs/plans/fix-import-url-guard.md`, checked in step 0). In this phase, the risk is new code that fetches a URL outside `safeFetch`. Acceptance 16 and step 15 cover it. The catalog import fetches the page again on the server, so the image URL never comes from the form.
- **Archived vs deleted in Phase 2:** if Phase 2 forgets the `in_use` check, deleting a bead could leave designs with a `beadId` that points nowhere. The palette's copied `hex` and `code` keep the design readable, and §3.10 makes the check a Phase 2 requirement.
- **R2 image ownership:** shared keys between bead and item would let one delete break the other; `copyImage` gives every row its own key. `copyImage` must check `ownsImage` on the source key so a user cannot copy another user's object by guessing a key.
- **Canvas taint and privacy:** sampling only reads same-origin `/images/` URLs; the `/images` route already checks the owner, so no new exposure.
- **`?sample=1` auto-save:** writes only when `colorHex` is empty and only through the normal `color` intent with the session user; no GET writes on the server.
- **MCP OAuth:** no change to auth; new tools use the same `inventory(db, userId)` from the token's user.
- **Workers performance:** catalog sizes are small (hundreds of rows per user). `search` is one join query plus one count, limit ≤ 200. `copyImage` reads up to 5 MB into memory once; fine within Worker limits. Colour sampling runs in the browser on a 200 px image.
- **Approximate geometry:** values differ by batch and finish; the UI marks defaults with "≈" and lets every value be overridden. Heavy finishes only get a hint. There is no measured data for them (the user confirmed), so the per-bead `beadsPerGram` override is the way to correct them.
- **Rename in progress:** the folder is now `studio/`. Old paths in team files are the rename task's concern, not this phase.
- **Bigger bodies on one more route (rev 2):** the size check runs before sign-in is checked, so anyone can now send up to about 5 MB to POST `/catalog/:id`, as they already can to POST `/items/:id`. To keep that cheap, the `/catalog/:id` action must run `requireUser` and the `IMAGE_BODY_LIMIT` backstop **before** `request.formData()`. A signed-out request is then redirected without its body being read. The verifier checks the order. Any new static POST route under `/catalog/<name>` must be added to the reserved list in §3.12, or it gets the image cap by mistake.
- **Import error codes (rev 2):** the codes say no more than today's English messages (for example, `blocked_host` matches "Private addresses are not allowed"). No resolved IP, header or response body is passed to the browser. `http_status` passes only the status number.
- **Behaviour change from wrapping network errors (rev 2):** a network failure or an early timeout used to escape as a raw error. On `/items/new` that meant an error screen; in the MCP `import_from_url` tool it meant a server error. Now both get a normal `ImportError`: `/items/new` returns its 422 message, and MCP returns text. This is better, but it is a change. The existing tests for `/items/new` and MCP must still pass.
- **Console errors with an unknown cause (rev 2):** "Invalid hook call" often means two copies of React in the bundle, or a hook called outside a component. If the cause is outside the catalog files (for example, Vite dependency pre-bundling), the fix could touch `vite.config.ts` or `package.json`. Step 12a stops and reports to the chief before changing build config or dependencies.
- **Mock removal (rev 2):** making the view types aliases of the service types may show small mismatches, for example `Date` fields after loader serialisation, or `itemName` being optional in the view and required in the service. Fix the view type, not the service type. The service interface is the contract the later phases use.

## 8. Open questions: resolved (user answers, 2026-12-02)

1. **Quantity on one-click "Add to stock".** Resolved: one shop package, recorded as a purchase; 0 and no movement when the package size is unknown. Kept as planned (§3.5).
2. **One stock item per catalog bead.** Resolved: yes. The unique index `item_user_bead_uq` stays (§3.1).
3. **Auto-sample after import.** Closed (rev 2): sample once after a shop import (`?sample=1`). No "Sample all missing colours" button. This was the default, and the copy pass kept it.
4. **Bead deletion when designs exist.** Resolved: block it and offer archive.
   - Phase 1 adds `bead.archivedAt`, `beads.setArchived`, the `showArchived` filter and the UI (§3.1, §3.5, §3.8).
   - Delete stays allowed in Phase 1, because no designs exist yet.
   - Phase 2 must make `beads.remove` refuse with `in_use` (§3.10).
5. **Own measurements for heavier finishes.** Resolved: no data. Keep the per-bead `beadsPerGram` override, the "≈" display and the heavy-finish hint. The default table does not change.
6. **URL guard hardening.** Resolved: a separate bug fix, done first (`docs/plans/fix-import-url-guard.md`). It is removed from this phase. Step 0 checks that it is merged.
7. **Sort control.** Resolved (rev 2): none. `sort` is removed from `beadFilterSchema` and `beads.search`. The list is always sorted by name.
8. **Series label and sidebar groups.** Resolved (rev 2): "Seria"/"Series"; "Zapasy"/"Pracownia".

## 9. Open questions: still open (rev 2)

1. **What exactly the console errors were.** The plan only knows that the verifier saw a hydration mismatch and an "Invalid hook call" on `/catalog`. The chief should give the implementer the verifier's console output: the message, the component stack, and whether it happened on first load or after navigating. This saves a round of guessing in step 12a. Also: does the same error appear on `/catalog/new` and `/catalog/:id`, or only on the list?
2. **Polish term for brick stitch.** It stays as the loanword "brick stitch" until the user decides. It does not block Phase 1, since no stitch text ships in this phase. It must be settled before Phase 2.
3. **Coded import messages on `/items/new`.** This plan keeps the generic message there (out of scope). Should a small follow-up give `/items/new` the same per-code messages? It would reuse the same i18n keys, moved to a shared `import.errors.*` block. Default: a follow-up after Phase 1, not in it.
4. **A `code` field in MCP errors.** Today MCP clients get only the English text. Default: no change, as decided. Adding a machine-readable code later is easy, because it already exists on `ImportError`.
