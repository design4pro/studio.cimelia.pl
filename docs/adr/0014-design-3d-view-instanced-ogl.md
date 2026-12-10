# Design 3D view: the whole Design in 3D with instanced OGL, a second lazy chunk

The editor gets a **Design 3D view**: every filled cell of a **Design** drawn as a bead in 3D, **Flat** or **Worn**, as beadbrush.app shows it. This reverses the roadmap's "3D preview: never by default" (`docs/plans/beadbrush-parity.md` §4, its Q4), because the user asked for it on 2026-12-10 ("add a 3D view of the whole bracelet, like beadbrush.app"). It extends ADR 0013: the same OGL, client only and loaded lazily, with no schema change. Each **Palette entry** becomes one instanced mesh (up to 62 draws, not 30 000). The view gets its own lazy chunk and its own budget, so the single-bead chunk stays as it is. The trade-off is a heavy GPU load on a tablet: up to 30 000 instances, about 4 M triangles at the coarsest mesh. Nobody has measured it yet, so a frame-rate check on the user's real tablet blocks the release.

## Considered Options

- Draw the downsampled stored preview, as the prototype did (`prototype/bead-3d`, 48x48): rejected. Each bead is about 3 px at that size, and the user wants to see the real beads.
- Put the whole Design into the single-bead chunk: rejected. Users who only open the **Bead 3D view** would load the whole-Design code too, and ADR 0013's 30 kB budget would break.
- three.js: rejected for the same reasons as in ADR 0013. OGL already ships and supports instanced attributes.

## Consequences

- `scripts/bead-3d-budget.mjs` expects exactly one lazy chunk today. It must learn a second chunk, `design-3d.client`, with a budget of at most 35 kB gzip. OGL may be shared with `bead-3d.client`. Zero 3D bytes may still reach the Worker or the editor's entry chunk.
- The bead shader needs an instanced variant. The one-bead mesh, Finish table and context handling in `bead-3d*.ts` are reused.
- The tablet check is a ready-for-human ticket. The release waits for it.

## Decisions accepted automatically (2026-12-10, the user may overrule)

- Name (Q2): "Design 3D view", with the modes **Flat** and **Worn** (Polish: widok 3D wzoru, płasko, na ręce). Why: "3D preview" is a word the glossary avoids, and "Finished" would clash with **Finish**.
- Stitches (Q3): both modes for loom, peyote and brick. Flat only for brick with **Fringe**. Stringing in Worn is a closed strand. Why: earrings with a Fringe are not worn round the wrist, and every other Design is a bracelet.
- Worn shape (Q4): the beadwork length is the full circumference and the two ends meet. No clasp gap and no clasp is drawn. Why: it matches beadbrush.app and the way the user pictures a bracelet, and a clasp has no geometry in the app.
- Peyote seam (review of #201, a deviation from Q4's "circumference = beadwork length"): peyote's circumference is rows × bead height, without the stagger's extra half bead, so the first and last rows are one row pitch apart and the staggered ends interlock.
- Loom extras (Q5): **Warps** and the **Cone ending** are not drawn in v1. Why: beads are what the user wants to see. Threads add geometry and cost and can follow later.
- Beads (Q6): one instanced mesh per **Palette entry**, in the Design's bead shape and size. Each entry keeps its own colour and **Finish**, and a **Custom colour** is drawn opaque. See-through **Finishes** go in a second blended pass with depth writes off, without sorting each bead. Why: few draw calls, and the beads line up with the grid's geometry. Sorting 30 000 beads per frame costs too much on a tablet.
- Performance (Q7): a coarser bead mesh above a cell count (for example 6 segments above 5 000 cells), plus the real-tablet frame-rate check that blocks the release. Why: #150 and #184 were closed without a tablet measurement.
- Controls (Q8): drag to orbit (yaw and tilt). The wheel, a pinch, or + and - zoom. The arrow keys turn the view. A Reset view button. No automatic turning. `touch-action: none` inside the dialog. Why: a whole piece needs tilt and zoom, which a single bead did not, and the full-screen dialog has no page scroll to protect.
- Entry and data (Q9): a "3D view" item in the editor's ⋮ menu, next to Share image, opens a full-screen dialog. The view draws the editor's live grid in the **Current colourway**. There is no **Colourway** switcher in v1. The view is not in **Bead Mode**, the **Print page** or the **Share image**, and there is no schema change. Why: this needs the least new UI and no migration, and it shows unsaved edits.
- Bundle and fallback (Q10): a second lazy chunk `design-3d.client` of at most 35 kB gzip. Without WebGL2, or when the GL context is lost, the dialog shows only the message that 3D needs WebGL2. Why: the editor's load time stays the same, and a still sprite of 30 000 beads would add little over the editor's own grid.
