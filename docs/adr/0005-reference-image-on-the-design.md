# Reference image: one per design, a JSON column, its own upload route, deleted with the design

A **Design** has at most one **Reference image**, stored as a nullable JSON column `design.reference_image` `{key, opacity, x, y, scale, locked}`: `key` is the R2 object, `x` and `y` are in layout millimetres (the same space as `stitchLayout`, so placement survives zoom and device), default opacity 0.6, and there is no rotation or flip. It uploads through a new route, `POST /designs/:id/reference-image`, with its own exact-path body limit at the image cap, not through the item and catalog photo routes: the browser first re-encodes the photo to a JPEG with the long side at most 1024 px (which drops EXIF and GPS), the server sniffs the type and assigns the key, a key is never read from input, and every read and write is scoped by `userId`. The column is written only by its own service methods, never through `designSaveSchema`: the placement (opacity, x, y, scale, lock) is last write wins with no revision bump and no undo entry, saved debounced like **Progress** (ADR 0003), because it is a view aid and a conflict prompt over where a photo sits costs more than a lost nudge. Deleting the **Design**, or replacing or removing its **Reference image**, deletes the R2 object, best effort after the row write, and the delete dialog says so; duplicating a **Design** copies the object to a new key, so two designs never share one. The **Reference image** stays out of the **Design file**, **Print page**, **Share image**, **Bead Mode**, list previews and MCP.

## Considered Options

- A `design_reference_image` table: dropped. One image per design needs no join, and a nullable column matches `tracker_state`.
- Several reference images per design: out for Phase 3b; it would need a table and ordering.
- Reusing the item and catalog photo upload (`UPLOAD_ROUTES` in `app/server/body-limit.ts`, the plan's first draft): dropped. Those routes are `/<prefix>/:id` form posts with other fields; an exact path keeps the 5 MB cap off every other design route.
- Uploading the original photo: dropped. A HEIC is refused by `app/server/images.ts`, a 48 MP file passes the cap, and the original keeps GPS and EXIF.
- Keeping the R2 object after the design is deleted (orphans cleaned later): dropped. Nothing would clean it up, and the user expects the photo to go with the design.
- Placement in pixels of the photo or of the screen: dropped. Layout millimetres stay right when the stitch layout or zoom changes the drawing scale.
- Placement through the design save with the revision check: dropped, for the reason above.

## Consequences

`designs.remove` must read the key before it deletes the row, and the R2 delete can fail after the row is gone, leaving an orphan object; this is accepted. Changing the JSON shape later (rotation, several images) means migrating existing rows. Exporting a design to a **Design file** and importing it back loses the **Reference image** by design.

## Confirmed by the user (2026-12-07)

- U1 schema: nullable JSON column, one per design, x/y in layout mm, no rotation or flip, default opacity 0.6.
- U2 upload: new route with its own exact-path body limit; browser JPEG ≤ 1024 px; server sniffs type and assigns the key; scoped by `userId`.
- U3 deletion: design delete and image replace or remove delete the R2 object (best effort after the row write); the delete dialog says so; duplicate copies to a new key.

## Decisions accepted automatically

- Reference image saves are their own service methods; placement is last write wins, no revision bump, not in undo, debounced. Why: a view aid, like **Progress**.
- Left out of the **Design file**, **Print page**, **Share image**, **Bead Mode**, list previews and MCP. Why: it is not part of the pattern.
- After creating a **Design** by **Photo to pattern**, "keep the photo as reference image" is offered, off by default. Why: most users want the pattern, not the photo, stored.
- Editor: add, replace, remove, opacity, scale, lock; first placement fitted and centred on the grid; a "move image" mode takes drag so drawing tools are unaffected; lock disables move and scale; drawn under the beads.
