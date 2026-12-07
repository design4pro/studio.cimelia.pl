import { BrushCleaningIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { countParams } from "~/lib/format";
import { type PaletteMenuAction, returnFocusToPaletteMenu } from "./palette-menu";
import type { ColorStat } from "./types";

/** "Remove unused…" (spec #75): its item in the palette tools menu, and the confirm dialog that item opens. */
export function useRemoveUnused(
  /** From `designStats`: an entry with no beads on the grid is unused. */
  stats: readonly ColorStat[],
  onRemove: () => void,
): { action: PaletteMenuAction; dialog: React.ReactNode } {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  // The count asked about, kept so the dialog does not read "0" while it closes.
  const [asked, setAsked] = useState(0);
  const unused = stats.filter((c) => c.count === 0).length;

  const action = useMemo((): PaletteMenuAction => {
    const item = {
      id: "removeUnused",
      group: "cleanup" as const,
      label: t("designs.palette.actions.removeUnused"),
      icon: BrushCleaningIcon,
      onSelect: () => {
        setAsked(unused);
        setOpen(true);
      },
    };
    return unused > 0
      ? { ...item, hint: t("designs.palette.actions.unusedCount", countParams(unused, i18n.language)) }
      : { ...item, disabled: true, hint: t("designs.palette.actions.noneUnused") };
  }, [unused, t, i18n.language]);

  const dialog = (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogContent onCloseAutoFocus={returnFocusToPaletteMenu}>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("designs.palette.removeUnusedTitle", countParams(asked, i18n.language))}</AlertDialogTitle>
          <AlertDialogDescription>{t("designs.palette.removeUnusedDescription")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("designs.settings.cancel")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onRemove}>
            {t("designs.palette.removeUnusedConfirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return { action, dialog };
}
