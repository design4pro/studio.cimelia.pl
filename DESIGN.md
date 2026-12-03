# Cimelia Studio design system

Studio is a dense tool used every day, often on a phone at the workbench. It uses stock shadcn/ui (radix-nova style, lucide icons) on Tailwind v4. All tokens live in `app/app.css`; there is no Tailwind config. Light and dark themes share one set of token names.

This file is a stub. So far it records only the tokens and patterns added for the bead catalog. A full audit of the existing system (colours, type, spacing, radii) is still to do.

## Principles

- Neutral surfaces. Colour comes from the user's data (a bead's colour, a stock state), not from decoration.
- Data should be easy to scan: tabular numbers, short meta lines, and badges only for real states.
- Forms are forgiving: label every field, keep defaults visible, and accept a decimal comma in Polish.
- Polish strings are about 30% longer than English, so check every layout with Polish copy.

## Tokens

| Token | Light | Dark | Use |
|---|---|---|---|
| `--swatch-edge` / `ring-swatch-edge` | `oklch(0 0 0 / 14%)` | `oklch(1 0 0 / 22%)` | 1 px inner edge on colour swatches, so white beads on a light card and black beads on a dark card still show their outline. Draw it as an inset ring overlay, never as a border that changes the swatch size. The designer grid also uses it as the 1 px outline of each bead. |
| `--canvas` / `bg-canvas` | `oklch(0.965 0 0)` | `oklch(0.175 0 0)` | Background behind the design grid and behind design previews. One step away from `--background`, so the grid reads as a work surface. |
| `--bead-empty` / `fill-bead-empty` | `oklch(0.905 0 0)` | `oklch(0.285 0 0)` | Fill of an empty grid cell. Light enough to show the bead shape, quiet enough that painted beads stand out. |
| `--canvas-guide` | `oklch(0 0 0 / 28%)` | `oklch(1 0 0 / 30%)` | Guide lines every 10 cells on the design grid, so the user can count beads. |

## Utilities

| Utility | What it does |
|---|---|
| `tap-target` | On coarse pointers (`pointer: coarse`), sets a 44 × 44 px minimum size. It does nothing with a mouse, so dense desktop layouts stay compact. Use it on every button, link and toggle that may be tapped. For inputs, use `pointer-coarse:h-11` instead. |

## Patterns (bead catalog, `app/components/catalog/`)

- **Swatch** (`BeadSwatch`): a flat colour fill. On large tiles the photo sits in a small round inset. With no hex, the photo fills the tile. With neither, it shows a neutral placeholder icon. The swatch is the brand detail of the catalog, so keep its surroundings quiet.
- **Paint-chip card** (`BeadCard`): swatch (4:3), code, name (a stretched link over the whole card), size · finish, then the stock state. Controls sit on `relative z-10` above the stretched link.
- **Approximate values**: defaults show as "≈ value" with a "Default" badge. The user's own values show with a "Yours" badge and a reset button. The input holds only the user's value; leaving it empty means the default applies.
- **Archived**: the swatch is dimmed and an "Archived" badge is shown. Archived items are hidden by default and shown with a "Show archived" toggle. The detail page shows a banner with Restore.
- **Bead used in a design**: Delete opens a dialog instead of deleting. It says how many designs use the bead and lists up to 5 of their names in a bordered list (a grid icon, then the name on one line). If there are more, a last row shows "…". The dialog offers Archive (primary) and Cancel, with no Delete button.
- **Dialog buttons**: every button in a dialog footer gets `tap-target`. When a footer button submits a `<Form>`, give the form `className="contents"`. Then the button itself sits in the footer row, and on a phone it spans the full width like Cancel does.
- **Filters**: shown inline from `md` up. Below `md` they move into a bottom sheet behind a "Filters (n)" button. All filter state lives in the URL.
- **Wide tables**: the first column (swatch and name) is sticky inside an `overflow-x-auto` container. Its background must be solid, including on hover. `SidebarInset` needs `min-w-0`, or a wide table makes the whole page scroll sideways.

## Patterns (bead designer, `app/components/designer/`)

- **Design preview** (`DesignPreview`): a small SVG of the pattern on `bg-canvas`. A loom design is turned on its side, so it lies like a bracelet in a 2:1 card. A strand design wraps at 24 beads per line. The SVG has one `<path>` per colour, never one element per bead, so a page of cards stays light. Each bead is a rounded rectangle with a thin `--swatch-edge` outline, like on the editor grid, so white beads show on a light card and black beads on a dark one. Empty loom cells show `--bead-empty`.
- **Design card** (`DesignCard`): preview, name (a stretched link), "stitch · bead", "columns × rows · ≈ length", and the edit date. Open, Duplicate and Delete sit in a "⋯" menu. Delete asks for confirmation.
- **Grid** (`GridCanvas`): a `<canvas>` in real bead proportions. A cell is as wide as the bead's hole length and as tall as its diameter. The canvas is only as big as the visible area and stays in place (`position: sticky`) while the frame scrolls under it. A pointer move repaints only the cells that changed. A bead is a rounded rectangle inset by 6 % of its short side (round beads: corner radius 45 %, cylinders 14 %), with a 1-device-pixel outline in `--swatch-edge`, so black and white beads stay visible in both themes. Empty cells use `--bead-empty` without an outline. Below 4 device pixels a bead is a plain block. Guide lines (`--canvas-guide`) sit on a second canvas on top, 1 device pixel wide (2 at a ratio of 2). The drawing has `touch-none`, so a finger paints and does not scroll the page.
- **Grid frame**: the scrolling frame around the canvas, with 24 px of padding around the drawing (`FRAME_PAD`). A drawing smaller than the frame sits in the middle. The frame is focusable (Tab), named "Bead grid", and scrolls with the arrow keys and Page Up/Down. Its focus ring is drawn by an overlay above the canvas, because the canvas would cover the frame's own ring. The canvas has `role="img"`, the grid size as its name, and a text summary (beads, colours, empty cells) as its description. `scrollbar-gutter: stable` keeps the width steady, so "fit to width" never leaves a horizontal scroll bar.
- **Editor layout** (`DesignEditor`): the editor fills the screen below the app header. From `lg` up: a top bar, a tool rail on the left, the grid in the middle, and a side panel (Palette and Materials tabs) on the right. Below `lg`: the tools, the active colour, Materials and zoom move to a bottom bar, and the panels open in a bottom sheet.
- **Fit to width**: the grid opens scaled to fit the width of the frame, but a bead is never wider than 28 px with a mouse (`FIT_BEAD_PX`) or 44 px on a touch screen (`FIT_BEAD_PX_TOUCH`, `pointer: coarse`), so a small design does not get huge beads. On a phone the frame width is usually the limit. Zoom runs from 1 to 64 px per mm. Base zoom (100%) is 8 px per mm. Zooming keeps the middle of the view on the same spot of the design; a frame scrolled to its top or left edge stays there.
- **Palette row** (`PalettePanel`): swatch with the pattern symbol, name, code and grams, then the bead count and the stock state ("Short" as a red badge). Archived beads and beads of another size get a badge. Removing a colour that is in use asks for confirmation.
- **Save status** (`SaveStatusIndicator`): an icon and a short text in a live region. On phones, the calm states (saved, saving) show the icon only; problems always show text.
- **Conflict**: a banner at the top of the canvas with "Reload" and "Keep mine", not a dialog, so the user can still see the design before choosing.
- **Leaving with unsaved changes**: the editor saves first. If the save fails, a dialog asks "Stay" or "Leave".
