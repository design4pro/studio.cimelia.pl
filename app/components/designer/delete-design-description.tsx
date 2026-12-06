import { TriangleAlertIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { AlertDialogDescription } from "~/components/ui/alert-dialog";

/**
 * The text of the "Delete this design?" dialog, on the design list and in the designer. A design that has a Deduction
 * (ticket #35) adds a warning callout under it: deleting also removes the subtraction for good. The callout is inside
 * the dialog's description, so a screen reader reads it with the question.
 */
export function DeleteDesignDescription({ name, deducted }: { name: string; deducted: boolean }) {
  const { t } = useTranslation();
  if (!deducted) return <AlertDialogDescription>{t("designs.list.deleteDescription", { name })}</AlertDialogDescription>;
  return (
    <AlertDialogDescription asChild>
      <div className="flex flex-col gap-3">
        <p>{t("designs.list.deleteDescription", { name })}</p>
        {/* role="note": the dialog already announces itself; an inner role="alert" would be read twice. */}
        <Alert variant="warning" role="note">
          <TriangleAlertIcon aria-hidden />
          <AlertDescription>{t("deduction.deleteWarning")}</AlertDescription>
        </Alert>
      </div>
    </AlertDialogDescription>
  );
}
