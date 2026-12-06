import { Trash2Icon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Form } from "react-router";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";

export function ConfirmDelete({ id, label, description }: { id: string; label: string; description: string }) {
  const { t } = useTranslation();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="icon-sm" className="tap-target" aria-label={label}>
          <Trash2Icon />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{label}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="tap-target">{t("item.cancel")}</AlertDialogCancel>
          {/* `contents`: the button, not the form, is the footer's flex item, so it spans the width on a phone like Cancel. */}
          <Form method="post" className="contents">
            <input type="hidden" name="id" value={id} />
            <AlertDialogAction type="submit" name="intent" value="delete" variant="destructive" className="tap-target">
              {label}
            </AlertDialogAction>
          </Form>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
