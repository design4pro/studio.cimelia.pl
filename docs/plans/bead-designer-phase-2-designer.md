# Bead designer, Phase 2: designer core (loom and stringing)

All paths are relative to `studio/` unless they start with `docs/`. Commands run from the repo root as `pnpm --dir studio <script>`.

Inputs:
- Roadmap: `~/.claude/plans/maj-c-aplikacj-do-zarz-dzania-bubbly-unicorn-of-7415fdb2-9f67-41de-8db8-581782a8c841.md` ("Phase 2" and the BeadBrush benchmark).
- Phase 1 plan: `docs/plans/bead-designer-phase-1-catalog.md`, cited as "P1 §n". §3.10 holds the contracts this phase must honour.
- Research: `docs/plans/bead-designer-research.md`, cited as "research §n".
- Lessons: `docs/agents/lessons.md`, including every 2026-12-03 row.

**This phase is split into 2a and 2b** (§0). Each part has its own steps, acceptance criteria, tests and smoke checklist, and goes through the verifier on its own. 2b starts only after 2a passes.

**Status (2026-12-03): 2a is done.** The verifier gave PASS on loop 2. The 2b.0 probes are done; 2b continues on revision 5.

## Revision 6 (2026-12-03)

Split into parts, so each agent reads only what it needs (item 1 of `docs/agents/proposals/2026-12-03-token-usage.md`). Text was moved, not rewritten. Section numbers, criterion ids (A, B), claim ids (R, S), follow-ups (F) and step ids are unchanged. The plan's copy of the 2b run-log template was dropped: `studio/e2e/designer-2b.smoke.md` is the only copy. The few lines that file still lacks are kept in the probes part until the tester adds them.

Fix (2026-12-03, 2b smoke): §3.15.2 gradient no longer claims colour B's share rises every row; with dithering it may dip on short gradients (measured 0, 0, 5, 0, 10, 10, 15, 10, 20, 15, 20 of 20). B2 unchanged.

## Revision 5 (2026-12-03)

After the 2b.0 probes: new ports 5280–5284 (5180 and 5182 belong to another app), sign-in only through `e2e/designer-login.js` (no cookie files), S3 result, the canvas owns arrows and Space (`onCursor`), pinch tracked on the scrolling frame, and the R12, R22, R23 and B19 probe results (§3.15.5, §3.15.6, §4 2b, §5 B13, the 2b run log in `studio/e2e/designer-2b.smoke.md`, §7).

Revisions 2–4 are in the 2a archive.

## Parts

| Part | File | What it holds | Who reads it | Status |
|---|---|---|---|---|
| Index | this file | Status, changelog (rev 5–6), §0 split, §1 goal, §2 "Out of scope (whole Phase 2)", this table | Every agent, first | – |
| 2b | `docs/plans/bead-designer-phase-2b.md` | §2 in and out of scope (2b); §3.15 design; §4 owner letters, follow-ups F1–F6, ports and sign-in, steps 2b.0a–2b.13; §5 B1–B21; §6 2b tests; §7 security, migrations, performance; §8 open questions; §9 decisions | Every 2b agent: read the sections your brief cites | In progress |
| Probes | `docs/plans/bead-designer-phase-2-probes.md` | §7 runtime claims R1–R27 and S1–S3, other assumptions; run-log lines not yet in the e2e file | Tester (probes); any agent whose code relies on a claim. Cite claims by id | Live |
| 2a archive | `docs/plans/archive/bead-designer-phase-2a.md` | Revisions 2–4; §2 in scope (2a); §3.1–§3.14 design; §4 steps 2a.0a–2a.16; §5 A1–A38; §6 2a tests and the 2a smoke list | Only by citation (for example "§3.4", "A29", "2a row 14a") | Done |
| 2b run log | `studio/e2e/designer-2b.smoke.md` | Smoke checklist and run log, numbers tables N1–N7 (the only copy) | Tester writes it; chief reads it in 2b.12; verifier samples it | Filling in |

## 0. Recommended split

| Part | What ships | Why here |
|---|---|---|
| **2a: data and a working editor** | the whole data model and its one migration; the pure modules; the design service; blocking bead delete when a design uses the bead; `/designs` list; `/designs/new` with wrist sizing; the editor drawn on a `<canvas>`, with pencil, eraser, undo/redo buttons, palette, stats and autosave; zoom buttons; the grid fitted to width on open; below `lg`, tools in a bottom bar and palette and materials in a bottom sheet | Everything else builds on the data model, the renderer and autosave. These hold the risky runtime questions (§7), so they should be proven first, on a small tool set |
| **2b: the full tool set** | fill, eyedropper, line, rectangle, ellipse, gradient, mirror H/V, repeat, mask (locked cells), select and copy/paste a block of rows, resize the grid, colour/symbol view, editing symbols, pinch zoom and pan, keyboard shortcuts and a keyboard cell cursor, collection filter on `/designs` | These are more operations behind the same `applyTool` interface (§3.4) and more UI. 2b needs **no migration**: 2a creates every column 2b uses |

One verifier cycle for all of Phase 2 would cover about twice the size of Phase 1 (54 files, 3 verifier loops). The split keeps each cycle close to Phase 1's size.

## 1. Goal

The user designs a loom bracelet or a strung bracelet in the browser. They pick a stitch, a bead size and their wrist size, and get a grid of the right length. They paint it with beads from their catalog (or custom colours) and see how many beads, about how many grams and how much thread it needs, and whether their stock covers it. The work saves itself. A catalog bead that a design uses can no longer be deleted; the user is offered "Archive" instead.

## 2. Scope

In scope (2a): the 2a archive, §2. In scope and out of scope (2b): the 2b part, §2.

**Out of scope (whole Phase 2)**
- Peyote and brick stitches, and photo to pattern (Phase 3). The data model accepts only `loom` and `stringing` for now.
- Work mode / tracker (Phase 4). Its `trackerState` column comes with Phase 4.
- Print, PDF, word chart, exports (Phase 5).
- Stock deduction, "Start work", shopping list (Phase 6). The `stockDeductedAt` column comes with Phase 6. Phase 2 only *shows* stock against need.
- MCP tools for designs (`list_designs`, `get_design_materials` are Phase 6). No MCP tool deletes beads, so the `in_use` rule needs no MCP change.
- Palette entries that point to a stock item with no catalog bead (see §9, decision 1).
- More than one strand for stringing (§9, decision 2).
- Radial symmetry, sharing, design thumbnails stored as images.
- Phase 1 follow-ups (the case-insensitive race on `bead_user_brand_code_uq`, slow regexes in `parse.ts`).
- Commits, push, deploy, remote migrations.
