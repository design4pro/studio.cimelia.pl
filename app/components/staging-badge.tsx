import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Tooltip, TooltipContent, TooltipTrigger } from "~/components/ui/tooltip";

/**
 * Marks the staging copy of Studio (plan docs/plans/studio-staging.md §3.4). Render it only when
 * `useIsStaging()` (app/lib/staging.ts) is true.
 *
 * A small tab that hangs from the top edge of the page, in a spot every layout leaves empty. From `md` up it
 * is centred. Below `md` it starts at 64 px, just right of the app header's sidebar trigger (12–56 px), because
 * at 375 px a centred Polish label runs into the language switcher (and the low-stock badge left of it).
 * The login and error pages are centred lower down. It is `absolute`, not `fixed`, so it scrolls away with the
 * header and never sits over content further down the page. Dialogs and the phone sidebar sheet (z-50) cover it.
 *
 * The description is a tooltip on hover and keyboard focus. Radix tooltips ignore a tap, so a click or tap
 * opens it too; a tap outside or Escape closes it.
 */
export function StagingBadge() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <button
          type="button"
          data-slot="staging-badge"
          // Radix closes the tooltip on click after this handler; preventDefault skips that, so a tap opens it.
          onClick={(event) => {
            event.preventDefault();
            setOpen(true);
          }}
          // The button is the hit area (44 px tall on touch); the tab inside it is what you see.
          className="group/staging absolute top-0 left-16 z-40 flex cursor-default justify-center outline-none pointer-coarse:min-h-11 pointer-coarse:min-w-11 md:left-1/2 md:-translate-x-1/2 print:hidden"
        >
          <span className="flex h-5 items-center rounded-b-md bg-foreground px-2 text-xs leading-none font-medium whitespace-nowrap text-background transition-shadow group-focus-visible/staging:ring-[3px] group-focus-visible/staging:ring-ring/50">
            {t("staging.badge")}
          </span>
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={4} collisionPadding={8} className="text-pretty">
        {t("staging.badgeDescription")}
      </TooltipContent>
    </Tooltip>
  );
}
