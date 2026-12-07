import type { LucideIcon } from "lucide-react";
import { Fragment } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { cn } from "~/lib/utils";

/**
 * Where an action sits in a palette menu. Groups show in this order, with a separator between them:
 * change the colour (Replace, Similar colours, Match to beads), then order (Move up/down, Sort), then clean up
 * (Remove unused).
 */
export const PALETTE_MENU_GROUPS = ["colour", "order", "cleanup"] as const;
export type PaletteMenuGroup = (typeof PALETTE_MENU_GROUPS)[number];

/**
 * One item in a palette menu (a palette row's "⋯" menu or the palette tools menu). A tool adds itself by adding one
 * of these to the list `DesignEditor` passes to `PalettePanel`; a menu with no items is not rendered at all.
 *
 * Leave an action out when it can never apply to this row (Move up on the first row). Disable it only when the user
 * can change why, and then `hint` is required: it is shown under the label, because touch has no tooltip.
 */
export type PaletteMenuAction = {
  /** Stable React key, e.g. "replace". */
  id: string;
  group: PaletteMenuGroup;
  /** Translated. A label that opens a dialog ends with "…". */
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
} & ({ disabled?: false; hint?: string } | { disabled: true; hint: string });

/** The actions in group order, insertion order inside a group, split into the groups that have items. */
function grouped(actions: readonly PaletteMenuAction[]): PaletteMenuAction[][] {
  return PALETTE_MENU_GROUPS.map((g) => actions.filter((a) => a.group === g)).filter((g) => g.length > 0);
}

/** The `id` of the palette tools menu; a row's menu is `row-{index}`. */
export const PALETTE_TOOLS_MENU = "tools";

/** The menu the last item was picked from, so the dialog it opened can give focus back to it (see below). */
let pickedFrom: string | null = null;

/**
 * `onCloseAutoFocus` for a dialog opened from a palette menu (Replace, Similar colours, Sort, Match to beads, Remove
 * unused). The dialog opens while the menu closes, so on its own it gives focus back to the page body. This puts it
 * on the menu's trigger instead, found again by its `id` because a Replace re-keys the row. When that row is gone (it
 * joined another colour), focus goes to the palette tools trigger.
 */
export function returnFocusToPaletteMenu(event: Event) {
  const id = pickedFrom;
  pickedFrom = null;
  if (id == null) return;
  // Below `lg` the panel is drawn twice (the hidden side column and the sheet): take the one on screen.
  const shown = (menu: string) =>
    [...document.querySelectorAll<HTMLElement>(`[data-palette-menu="${menu}"]`)].find((el) => el.getClientRects().length > 0);
  const trigger = shown(id) ?? shown(PALETTE_TOOLS_MENU);
  if (!trigger) return;
  event.preventDefault();
  trigger.focus();
}

/**
 * A dropdown of palette actions behind `trigger`. Renders nothing when `actions` is empty, so no menu ever opens
 * on nothing. Rows are 44 px on touch through `DropdownMenuItem`.
 */
export function PaletteMenu({
  id,
  trigger,
  actions,
  label,
}: {
  /** Names the trigger (`data-palette-menu`), so a dialog opened from this menu can focus it again on close. */
  id: string;
  /** A `Button` (it takes the trigger's ref and aria-expanded through `asChild`). */
  trigger: React.ReactNode;
  actions: readonly PaletteMenuAction[];
  /** Optional heading inside the menu, e.g. the colour's name for a row menu. */
  label?: string;
}) {
  const groups = grouped(actions);
  if (groups.length === 0) return null;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild data-palette-menu={id}>
        {trigger}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto max-w-[min(20rem,calc(100vw-2rem))] min-w-48">
        {label && <DropdownMenuLabel className="truncate">{label}</DropdownMenuLabel>}
        {groups.map((items, gi) => (
          <Fragment key={items[0].group}>
            {gi > 0 && <DropdownMenuSeparator />}
            <DropdownMenuGroup>
              {items.map((a) => (
                <DropdownMenuItem
                  key={a.id}
                  disabled={a.disabled}
                  onSelect={() => {
                    pickedFrom = id;
                    a.onSelect();
                  }}
                  // A disabled item keeps its reason readable: only the icon and label are dimmed. With a hint the
                  // icon lines up with the label, not the middle of the two lines.
                  className={cn("data-disabled:opacity-100 data-disabled:[&>svg]:opacity-50", a.hint && "items-start [&>svg]:mt-0.5")}
                >
                  <a.icon />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="group-data-disabled/dropdown-menu-item:opacity-50">{a.label}</span>
                    {a.hint && <span className="text-xs text-pretty text-muted-foreground">{a.hint}</span>}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
