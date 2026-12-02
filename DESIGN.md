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
| `--swatch-edge` / `ring-swatch-edge` | `oklch(0 0 0 / 14%)` | `oklch(1 0 0 / 22%)` | 1 px inner edge on colour swatches, so white beads on a light card and black beads on a dark card still show their outline. Draw it as an inset ring overlay, never as a border that changes the swatch size. |

## Utilities

| Utility | What it does |
|---|---|
| `tap-target` | On coarse pointers (`pointer: coarse`), sets a 44 × 44 px minimum size. It does nothing with a mouse, so dense desktop layouts stay compact. Use it on every button, link and toggle that may be tapped. For inputs, use `pointer-coarse:h-11` instead. |

## Patterns (bead catalog, `app/components/catalog/`)

- **Swatch** (`BeadSwatch`): a flat colour fill. On large tiles the photo sits in a small round inset. With no hex, the photo fills the tile. With neither, it shows a neutral placeholder icon. The swatch is the brand detail of the catalog, so keep its surroundings quiet.
- **Paint-chip card** (`BeadCard`): swatch (4:3), code, name (a stretched link over the whole card), size · finish, then the stock state. Controls sit on `relative z-10` above the stretched link.
- **Approximate values**: defaults show as "≈ value" with a "Default" badge. The user's own values show with a "Yours" badge and a reset button. The input holds only the user's value; leaving it empty means the default applies.
- **Archived**: the swatch is dimmed and an "Archived" badge is shown. Archived items are hidden by default and shown with a "Show archived" toggle. The detail page shows a banner with Restore.
- **Filters**: shown inline from `md` up. Below `md` they move into a bottom sheet behind a "Filters (n)" button. All filter state lives in the URL.
- **Wide tables**: the first column (swatch and name) is sticky inside an `overflow-x-auto` container. Its background must be solid, including on hover. `SidebarInset` needs `min-w-0`, or a wide table makes the whole page scroll sideways.
