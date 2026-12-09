# Single-bead 3D with OGL, client-only

The **Bead preview** gets a **Bead 3D view**: one **Bead** in its shape, colour and **Finish**, drawn with WebGL. We take OGL (about 17 kB gzipped, version pinned) as a new runtime dependency, with our own shader and a fixed transparent pass (back faces first, then front faces, depth writes off), and load it only in the browser, as a lazy chunk the user asks for. The Worker never imports it. This is the first 3D in the app and the first WebGL dependency, so a later wish for whole-**Design** 3D starts from this choice. Decided on 2026-12-09 for the first slice of issue #150; the prototype branch `prototype/bead-3d` (commit b93cbfb, four renderers side by side on one scene) is the primary source and is kept, not deleted.

## Considered Options

- three.js, or three.js through react-three-fiber (both built in the prototype): rejected for one bead. They draw the same bead at many times OGL's bytes, and the scene, the shader and the transparent pass are ours either way.
- Canvas 2D sprites only (built in the prototype): kept as the fallback, not the main view. A fixed picture cannot turn, and the **Finish** shows less.
- Whole-**Design** 3D in the editor: ruled out for this slice, with the **Print page**, the **Share image** and any schema change.

## Consequences

- Budget: zero 3D bytes in the Worker bundle and in the editor's entry chunk; the lazy chunk is at most 30 kB gzipped. A build test checks both.
- Without WebGL, or when the GL context is lost, the view falls back to a fixed three-quarter Canvas 2D sprite with a visible hole and fixed metallic shading. When the chunk fails to load, the photo or colour block comes back with a short message.

## Decisions accepted automatically (2026-12-09, the user may overrule)

- Engine (Q1): OGL as above. Why: the smallest engine that drew the bead well in the prototype, and a single bead needs no scene graph.
- **Finish** to material (Q2): a typed pure `Record<Finish, ...>` in `app/lib/beading/`; a **Bead** with no **Finish** is drawn opaque; the stylist tunes the values against shop photos before the build. Why: the compiler then asks for every **Finish**, and the values can be tested without WebGL.
- Shape (Q3): the **Bead**'s own shape when it is round or cylinder, else the **Design**'s bead shape; missing mm values take the `resolveGeometry` defaults; a **Custom colour** gets no **Bead 3D view**. Why: the same geometry rules as the rest of the editor, and a **Custom colour** has no shape or **Finish** to draw.
- Opening (Q4): a "3D" toggle on the 4:3 box swaps the photo or colour block for the **Bead 3D view**, offered only in a pinned **Bead preview** or after the toggle is tapped; a **Bead preview** opened by hover never loads the chunk; a spinner shows while it loads; closing frees the GL context. Why: hovering down the palette must not load WebGL or pile up contexts.
- Fallback (Q5): as in Consequences. Why: the user always sees a bead, never an empty box.
- Motion and access (Q6): a slow turn on its own that stops at the first drag, and none under reduced motion; the canvas is `role="img"` with an `aria-label` of the name and **Finish**; the toggle has `aria-pressed`; arrow keys turn the bead. Why: the view must work for keyboard and screen-reader users and respect reduced motion.
- Drag (Q7): turning around the vertical axis only, with `touch-action: pan-y`; a check on a real tablet is an acceptance box. Why: a vertical page scroll on touch must still work over the box.
- Budget (Q8): as in Consequences. Why: the editor's load time stays as it is for users who never open the view.
- Tests (Q9): Vitest for the pure parts (the **Finish** table, the shape and size choice), e2e for the toggle, the hover rule and the fallback, and a build test for the budget. Why: WebGL itself cannot run in workerd, so the seams around it are what we test.
