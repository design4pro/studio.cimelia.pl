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

export type ResetProgressDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Back to the first bead with no Done lines (the reducer's `reset`); the dialog closes. */
  onConfirm: () => void;
};

/** Confirms a Progress reset. The Start corner and the view settings stay; the description says so. */
export function ResetProgressDialog({ open, onOpenChange, onConfirm }: ResetProgressDialogProps) {
  const { t } = useTranslation();
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("beadMode.reset.title")}</AlertDialogTitle>
          <AlertDialogDescription>{t("beadMode.reset.description")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="tap-target">{t("beadMode.reset.cancel")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" className="tap-target" onClick={onConfirm}>
            {t("beadMode.reset.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
